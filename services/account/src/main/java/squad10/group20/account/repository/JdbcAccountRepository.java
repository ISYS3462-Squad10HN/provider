package squad10.group20.account.repository;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.ProviderLogo;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.ProviderProfileConflictException;
import squad10.group20.account.service.ShardResolver;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Repository
public class JdbcAccountRepository implements AccountRepository {
	private static final Logger LOGGER = LoggerFactory.getLogger(JdbcAccountRepository.class);
	private final AccountDataSourceRegistry databases;
	private final ShardResolver shardResolver;

	public JdbcAccountRepository(AccountDataSourceRegistry databases, ShardResolver shardResolver) {
		this.databases = databases;
		this.shardResolver = shardResolver;
	}

	@Override
	public Optional<AccountRoute> findRoute(String identifierType, String identifier) {
		return databases.directory().query("""
				SELECT provider_id, shard_id
				FROM provider_login_identifier
				WHERE identifier_type = ?
				  AND normalized_value = ?
				  AND EXISTS (
				    SELECT 1 FROM provider_account_route route
				    WHERE route.provider_id = provider_login_identifier.provider_id
				      AND route.status = 'ACTIVE'
				  )
				""", (rs, rowNum) -> new AccountRoute(rs.getString("provider_id"), rs.getString("shard_id")),
				identifierType, identifier).stream().findFirst();
	}

	@Override
	public boolean isCurrentRoute(String identifierType, String identifier, AccountRoute route) {
		return Boolean.TRUE.equals(databases.directory().queryForObject("""
				SELECT EXISTS (
				  SELECT 1
				  FROM provider_account_route account_route
				  JOIN provider_login_identifier login ON login.provider_id = account_route.provider_id
				    AND login.shard_id = account_route.shard_id
				  WHERE account_route.provider_id = ? AND account_route.shard_id = ?
				    AND account_route.status = 'ACTIVE'
				    AND login.identifier_type = ? AND login.normalized_value = ?
				)
				""", Boolean.class, route.providerId(), route.shardId(), identifierType, identifier));
	}

	@Override
	public Optional<AccountRoute> findSsoRoute(String provider, String subject) {
		return findRoute("SSO", ssoIdentifier(provider, subject));
	}

	@Override
	public Optional<AccountRoute> findRouteByProviderId(String providerId) {
		var routes = databases.directory().query("""
				SELECT provider_id, shard_id, relocation_from_shard
				FROM provider_account_route
				WHERE provider_id = ? AND status = 'ACTIVE'
				""", (rs, rowNum) -> new RelocationRoute(
						new AccountRoute(rs.getString("provider_id"), rs.getString("shard_id")),
						rs.getString("relocation_from_shard")),
				providerId);
		if (routes.isEmpty()) {
			return Optional.empty();
		}
		RelocationRoute route = routes.getFirst();
		if (route.oldShardId() != null) {
			finishRelocation(providerId, route.oldShardId());
		}
		return Optional.of(route.route());
	}

	@Override
	public Optional<AccountRecord> findAccount(AccountRoute route) {
		return databases.shard(route.shardId()).query("""
				SELECT provider_id, email, phone, country_code, company_name, address, role,
				       auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name,
				       category, logo_version, created_at
				FROM provider_account
				WHERE provider_id = ?
				""", JdbcAccountRepository::mapAccount, route.providerId()).stream().findFirst();
	}

	@Override
	public AccountRoute createSsoAccount(SsoIdentity identity, RegistrationFields fields) {
		String countryCode = fields.countryCode().toUpperCase(Locale.ROOT);
		String shardId = shardResolver.resolve(countryCode);
		String email = fields.email().trim().toLowerCase(Locale.ROOT);
		String phone = fields.phone().trim();
		Optional<AccountRoute> recovered = recoverPendingSsoAccount(
				identity, fields, email, phone, countryCode);
		if (recovered.isPresent()) {
			return recovered.get();
		}
		String providerId = UUID.randomUUID().toString();
		Instant createdAt = Instant.now();
		String subjectIdentifier = ssoIdentifier(identity.provider(), identity.subject());
		JdbcTemplate directory = databases.directory();

		try {
			databases.inDirectoryTransaction(transaction -> {
				directory.update("""
						INSERT INTO provider_account_route(provider_id, shard_id, country_code, status, created_at)
						VALUES (?, ?, ?, 'PENDING', ?)
						""", providerId, shardId, countryCode, Timestamp.from(createdAt));
				insertIdentifier(directory, "EMAIL", email, providerId, shardId);
				insertIdentifier(directory, "PHONE", phone, providerId, shardId);
				insertIdentifier(directory, "SSO", subjectIdentifier, providerId, shardId);
				return null;
			});
			insertAccount(databases.shard(shardId), providerId, identity, fields, email, phone, countryCode, createdAt);
			int activated = directory.update(
					"UPDATE provider_account_route SET status = 'ACTIVE' WHERE provider_id = ? AND status = 'PENDING'",
					providerId);
			if (activated != 1) {
				throw new DataAccessResourceFailureException("New account route could not be activated");
			}
			return new AccountRoute(providerId, shardId);
		} catch (DuplicateKeyException exception) {
			cleanupPartialRegistration(directory, providerId, shardId, exception);
			throw new AccountConflictException("An account already uses one of these identifiers");
		} catch (DataAccessException exception) {
			cleanupPartialRegistration(directory, providerId, shardId, exception);
			throw exception;
		}
	}

	@Override
	public AccountRoute createLocalAccount(
			RegistrationFields fields, String passwordHash, String activationTokenHash) {
		String countryCode = fields.countryCode().toUpperCase(Locale.ROOT);
		String shardId = shardResolver.resolve(countryCode);
		String email = fields.email().trim().toLowerCase(Locale.ROOT);
		String phone = fields.phone().trim();
		Optional<AccountRoute> recovered = recoverPendingLocalAccount(
				fields, email, phone, passwordHash, activationTokenHash);
		if (recovered.isPresent()) {
			return recovered.get();
		}
		String providerId = UUID.randomUUID().toString();
		Instant createdAt = Instant.now();
		JdbcTemplate directory = databases.directory();
		try {
			databases.inDirectoryTransaction(transaction -> {
				directory.update("""
						INSERT INTO provider_account_route(provider_id, shard_id, country_code, status, created_at)
						VALUES (?, ?, ?, 'PENDING', ?)
						""", providerId, shardId, countryCode, Timestamp.from(createdAt));
				insertIdentifier(directory, "EMAIL", email, providerId, shardId);
				insertIdentifier(directory, "PHONE", phone, providerId, shardId);
				insertActivation(directory, providerId, activationTokenHash, createdAt.plus(Duration.ofHours(24)));
				return null;
			});
			databases.shard(shardId).update("""
					INSERT INTO provider_account(
						provider_id, email, phone, country_code, company_name, address, role,
						auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name,
						category, logo_url, created_at
					) VALUES (?, ?, ?, ?, ?, ?, 'PROVIDER_RECEPTIONIST', 'LOCAL', ?, NULL, NULL, NULL, NULL, NULL, NULL, ?)
					""",
					providerId, email, phone, countryCode, fields.companyName().trim(),
					fields.address().trim(), passwordHash, Timestamp.from(createdAt));
			return new AccountRoute(providerId, shardId);
		} catch (DuplicateKeyException exception) {
			cleanupPartialRegistration(directory, providerId, shardId, exception);
			throw localRegistrationConflict(directory, email, phone);
		} catch (DataAccessException exception) {
			cleanupPartialRegistration(directory, providerId, shardId, exception);
			throw exception;
		}
	}

	@Override
	public boolean activateLocalAccount(String activationTokenHash) {
		JdbcTemplate directory = databases.directory();
		var activation = directory.query("""
				SELECT provider_id, expires_at
				FROM provider_account_activation
				WHERE activation_token_hash = ?
				""", (rs, rowNum) -> new ActivationRecord(
						rs.getString("provider_id"),
						rs.getTimestamp("expires_at").toInstant()),
				activationTokenHash);
		if (activation.isEmpty()) {
			return false;
		}
		ActivationRecord record = activation.getFirst();
		if (record.expiresAt().isBefore(Instant.now())) {
			directory.update(
					"DELETE FROM provider_account_activation WHERE activation_token_hash = ?",
					activationTokenHash);
			return false;
		}
		int activated = directory.update(
				"UPDATE provider_account_route SET status = 'ACTIVE' WHERE provider_id = ? AND status = 'PENDING'",
				record.providerId());
		if (activated == 1) {
			directory.update(
					"DELETE FROM provider_account_activation WHERE activation_token_hash = ?",
					activationTokenHash);
		}
		return activated == 1;
	}

	@Override
	public boolean refreshLocalActivation(String email, String activationTokenHash, Instant expiresAt) {
		JdbcTemplate directory = databases.directory();
		var pending = directory.query("""
				SELECT route.provider_id, route.shard_id
				FROM provider_account_route route
				JOIN provider_login_identifier identifier ON identifier.provider_id = route.provider_id
				WHERE identifier.identifier_type = 'EMAIL'
				  AND identifier.normalized_value = ?
				  AND route.status = 'PENDING'
				""", (rs, rowNum) -> new AccountRoute(rs.getString("provider_id"), rs.getString("shard_id")),
				email.trim().toLowerCase(Locale.ROOT));
		if (pending.isEmpty()) {
			return false;
		}

		AccountRoute route = pending.getFirst();
		Boolean localAccount = databases.shard(route.shardId()).queryForObject("""
				SELECT EXISTS (
					SELECT 1 FROM provider_account
					WHERE provider_id = ? AND auth_method = 'LOCAL'
				)
				""", Boolean.class, route.providerId());
		if (!Boolean.TRUE.equals(localAccount)) {
			return false;
		}
		return directory.update("""
				INSERT INTO provider_account_activation(activation_token_hash, provider_id, expires_at)
				SELECT ?, provider_id, ?
				FROM provider_account_route
				WHERE provider_id = ? AND status = 'PENDING'
				FOR UPDATE
				ON CONFLICT (provider_id) DO UPDATE
				SET activation_token_hash = EXCLUDED.activation_token_hash,
				    expires_at = EXCLUDED.expires_at
				""", activationTokenHash, Timestamp.from(expiresAt), route.providerId()) == 1;
	}

	@Override
	public boolean hasPendingLocalAccount(String email) {
		JdbcTemplate directory = databases.directory();
		var pending = directory.query("""
				SELECT route.provider_id, route.shard_id
				FROM provider_account_route route
				JOIN provider_login_identifier identifier ON identifier.provider_id = route.provider_id
				WHERE identifier.identifier_type = 'EMAIL'
				  AND identifier.normalized_value = ?
				  AND route.status = 'PENDING'
				""", (rs, rowNum) -> new AccountRoute(rs.getString("provider_id"), rs.getString("shard_id")),
				email.trim().toLowerCase(Locale.ROOT));
		if (pending.isEmpty()) {
			return false;
		}
		AccountRoute route = pending.getFirst();
		Boolean localAccount = databases.shard(route.shardId()).queryForObject("""
				SELECT EXISTS (
					SELECT 1 FROM provider_account
					WHERE provider_id = ? AND auth_method = 'LOCAL'
				)
				""", Boolean.class, route.providerId());
		return Boolean.TRUE.equals(localAccount);
	}

	@Override
	public void updateProfile(String providerId, String companyName, String phone, String address, String category) {
		String normalizedPhone = phone.trim();
		JdbcTemplate directory = databases.directory();
		try {
			databases.inDirectoryTransaction(transaction -> {
				AccountRoute route = lockActiveRoute(providerId);
				int identifierUpdated = directory.update("""
						UPDATE provider_login_identifier
						SET normalized_value = ?
						WHERE identifier_type = 'PHONE' AND provider_id = ?
						""", normalizedPhone, providerId);
				if (identifierUpdated != 1) {
					throw new AccountUnavailableException("Provider phone identifier is unavailable");
				}
				int accountUpdated = databases.shard(route.shardId()).update("""
						UPDATE provider_account
						SET company_name = ?, phone = ?, address = ?, category = COALESCE(?, category)
						WHERE provider_id = ?
						""", companyName.trim(), normalizedPhone, address.trim(), category, providerId);
				if (accountUpdated != 1) {
					throw new AccountUnavailableException("Provider account is unavailable");
				}
				return null;
			});
		} catch (DuplicateKeyException exception) {
			throw new ProviderProfileConflictException("phone");
		}
	}

	@Override
	public void saveLogo(String providerId, byte[] content, String contentType) {
		databases.inDirectoryTransaction(transaction -> {
			AccountRoute route = lockActiveRoute(providerId);
			int updated = databases.shard(route.shardId()).update("""
					UPDATE provider_account
					SET logo_content = ?, logo_content_type = ?, logo_version = ?, logo_url = NULL
					WHERE provider_id = ?
					""", content, contentType, java.util.UUID.randomUUID().toString(), route.providerId());
			if (updated != 1) {
				throw new AccountUnavailableException("Provider account is unavailable");
			}
			return null;
		});
	}

	@Override
	public void deleteLogo(String providerId) {
		databases.inDirectoryTransaction(transaction -> {
			AccountRoute route = lockActiveRoute(providerId);
			int updated = databases.shard(route.shardId()).update("""
					UPDATE provider_account
					SET logo_content = NULL, logo_content_type = NULL, logo_url = NULL, logo_version = NULL
					WHERE provider_id = ?
					""", route.providerId());
			if (updated != 1) {
				throw new AccountUnavailableException("Provider account is unavailable");
			}
			return null;
		});
	}

	@Override
	public Optional<ProviderLogo> findLogo(AccountRoute route) {
		return databases.shard(route.shardId()).query("""
				SELECT logo_content, logo_content_type
				FROM provider_account
				WHERE provider_id = ? AND logo_content IS NOT NULL
				""", (rs, rowNum) -> new ProviderLogo(
						rs.getBytes("logo_content"), rs.getString("logo_content_type")),
				route.providerId()).stream().findFirst();
	}

	private AccountRoute lockActiveRoute(String providerId) {
		var routes = databases.directory().query("""
				SELECT provider_id, shard_id
				FROM provider_account_route
				WHERE provider_id = ? AND status = 'ACTIVE'
				FOR UPDATE
				""", (rs, rowNum) -> new AccountRoute(
						rs.getString("provider_id"), rs.getString("shard_id")),
				providerId);
		if (routes.isEmpty()) {
			throw new AccountUnavailableException("Provider account is unavailable");
		}
		return routes.getFirst();
	}

	@Override
	public AccountRoute changeCountry(String providerId, String countryCode, String targetShardId) {
		JdbcTemplate directory = databases.directory();
		Instant now = Instant.now();
		MigrationResult result = databases.inDirectoryTransaction(transaction -> {
			var routes = directory.query("""
					SELECT provider_id, shard_id, country_code, country_changed_at, relocation_from_shard
					FROM provider_account_route
					WHERE provider_id = ? AND status = 'ACTIVE'
					FOR UPDATE
					""", (rs, rowNum) -> new MigrationRoute(
							rs.getString("provider_id"),
							rs.getString("shard_id"),
							rs.getString("country_code").trim(),
							rs.getTimestamp("country_changed_at") == null
									? null
									: rs.getTimestamp("country_changed_at").toInstant(),
							rs.getString("relocation_from_shard")),
					providerId);
			if (routes.isEmpty()) {
				throw new AccountUnavailableException("Provider account is unavailable");
			}
			MigrationRoute current = routes.getFirst();
			if (current.countryCode().equals(countryCode)) {
				return new MigrationResult(new AccountRoute(providerId, current.shardId()), current.oldShardId());
			}
			if (current.countryChangedAt() != null
					&& now.isBefore(current.countryChangedAt().atZone(ZoneOffset.UTC).plusMonths(2).toInstant())) {
				throw new squad10.group20.account.service.CountryChangeCooldownException(
						current.countryChangedAt().atZone(ZoneOffset.UTC).plusMonths(2).toInstant());
			}

			boolean moving = !current.shardId().equals(targetShardId);
			String oldShardId = moving ? current.shardId() : current.oldShardId();
			if (moving) {
				AccountSnapshot snapshot = databases.shard(current.shardId()).query("""
						SELECT * FROM provider_account WHERE provider_id = ?
						""", (rs, rowNum) -> new AccountSnapshot(mapAccount(rs, rowNum), rs.getBytes("logo_content"),
								rs.getString("logo_content_type"), rs.getString("logo_url")),
						providerId).stream().findFirst()
						.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
				insertAccountSnapshot(databases.shard(targetShardId), snapshot, countryCode);
			}
			int updated = directory.update("""
					UPDATE provider_account_route
					SET shard_id = ?, country_code = ?, country_changed_at = ?, relocation_from_shard = ?
					WHERE provider_id = ? AND status = 'ACTIVE'
					""",
					targetShardId,
					countryCode,
					Timestamp.from(now),
					oldShardId,
					providerId);
			if (updated != 1) {
				throw new AccountUnavailableException("Provider route could not be updated");
			}
			if (moving) {
				directory.update(
						"UPDATE provider_login_identifier SET shard_id = ? WHERE provider_id = ?",
						targetShardId, providerId);
			} else if (databases.shard(targetShardId).update(
					"UPDATE provider_account SET country_code = ? WHERE provider_id = ?",
					countryCode, providerId) != 1) {
				throw new AccountUnavailableException("Provider account is unavailable");
			}
			return new MigrationResult(new AccountRoute(providerId, targetShardId), oldShardId);
		});
		if (result.oldShardId() != null) {
			finishRelocation(providerId, result.oldShardId());
		}
		return result.route();
	}

	@Override
	public void finishRelocation(String providerId, String oldShardId) {
		if (oldShardId == null) {
			return;
		}
		try {
			databases.inDirectoryTransaction(transaction -> {
				// Lock and recheck the route so a delayed cleanup cannot delete the active account.
				int claimed = databases.directory().update("""
						UPDATE provider_account_route
						SET relocation_from_shard = NULL
						WHERE provider_id = ? AND relocation_from_shard = ? AND shard_id <> ?
						""", providerId, oldShardId, oldShardId);
				if (claimed == 1) {
					databases.shard(oldShardId).update("DELETE FROM provider_account WHERE provider_id = ?", providerId);
				}
				return null;
			});
		} catch (DataAccessException | org.springframework.transaction.TransactionException exception) {
			LOGGER.warn("Account shard relocation cleanup will be retried");
		}
	}

	private Optional<AccountRoute> recoverPendingLocalAccount(
			RegistrationFields fields,
			String email,
			String phone,
			String passwordHash,
			String activationTokenHash) {
		JdbcTemplate directory = databases.directory();
		var pending = directory.query("""
				SELECT route.provider_id, route.shard_id, route.created_at
				FROM provider_account_route route
				JOIN provider_login_identifier email
				  ON email.provider_id = route.provider_id
				 AND email.identifier_type = 'EMAIL'
				 AND email.normalized_value = ?
				JOIN provider_login_identifier phone
				  ON phone.provider_id = route.provider_id
				 AND phone.identifier_type = 'PHONE'
				 AND phone.normalized_value = ?
				WHERE route.status = 'PENDING'
				""",
				(rs, rowNum) -> new PendingAccountRoute(
						rs.getString("provider_id"),
						rs.getString("shard_id"),
						rs.getTimestamp("created_at").toInstant()),
				email,
				phone);
		if (pending.isEmpty()) {
			return Optional.empty();
		}

		PendingAccountRoute candidate = pending.getFirst();
		if (candidate.createdAt().plus(Duration.ofMinutes(10)).isAfter(Instant.now())) {
			throw new AccountConflictException("Local registration is already in progress; retry shortly");
		}

		AccountRoute route = new AccountRoute(candidate.providerId(), candidate.shardId());
		Optional<AccountRecord> existing = findAccount(route);
		if (existing.isEmpty()) {
			directory.update(
					"DELETE FROM provider_account_route WHERE provider_id = ? AND status = 'PENDING'",
					candidate.providerId());
			return Optional.empty();
		}
		AccountRecord account = existing.get();
		if (!"LOCAL".equals(account.authMethod())
				|| !account.email().equals(email)
				|| !account.phone().equals(phone)
				|| !account.countryCode().equals(fields.countryCode().toUpperCase(Locale.ROOT))
				|| !account.companyName().equals(fields.companyName().trim())
				|| !account.address().equals(fields.address().trim())) {
			throw new AccountConflictException("Local registration already exists; use its activation email");
		}

		databases.inDirectoryTransaction(transaction -> {
			// Locked, so that the password of an account activated at this moment is never replaced.
			int pendingStill = directory.update(
					"UPDATE provider_account_route SET status = 'PENDING' WHERE provider_id = ? AND status = 'PENDING'",
					candidate.providerId());
			if (pendingStill != 1) {
				throw new AccountConflictException("Local registration already exists; use its activation email");
			}
			// The password typed last is the one the provider will sign in with.
			databases.shard(candidate.shardId()).update(
					"UPDATE provider_account SET password_hash = ? WHERE provider_id = ?",
					passwordHash, candidate.providerId());
			insertActivation(
					directory, candidate.providerId(), activationTokenHash, Instant.now().plus(Duration.ofHours(24)));
			return null;
		});
		return Optional.of(route);
	}

	private void insertActivation(
			JdbcTemplate directory, String providerId, String activationTokenHash, Instant expiresAt) {
		directory.update("""
				INSERT INTO provider_account_activation(activation_token_hash, provider_id, expires_at)
				VALUES (?, ?, ?)
				ON CONFLICT (provider_id) DO UPDATE
				SET activation_token_hash = EXCLUDED.activation_token_hash,
				    expires_at = EXCLUDED.expires_at
				""", activationTokenHash, providerId, Timestamp.from(expiresAt));
	}

	private Optional<AccountRoute> recoverPendingSsoAccount(
			SsoIdentity identity,
			RegistrationFields fields,
			String email,
			String phone,
			String countryCode) {
		String subjectIdentifier = ssoIdentifier(identity.provider(), identity.subject());
		JdbcTemplate directory = databases.directory();
		var pending = directory.query("""
				SELECT route.provider_id, route.shard_id, route.created_at
				FROM provider_account_route route
				JOIN provider_login_identifier identifier ON identifier.provider_id = route.provider_id
				WHERE identifier.identifier_type = 'SSO'
				  AND identifier.normalized_value = ?
				  AND route.status = 'PENDING'
				""",
				(rs, rowNum) -> new PendingAccountRoute(
						rs.getString("provider_id"),
						rs.getString("shard_id"),
						rs.getTimestamp("created_at").toInstant()),
				subjectIdentifier);
		if (pending.isEmpty()) {
			return Optional.empty();
		}

		PendingAccountRoute candidate = pending.getFirst();
		if (candidate.createdAt().plus(Duration.ofMinutes(10)).isAfter(Instant.now())) {
			throw new AccountConflictException("SSO registration is already in progress; retry shortly");
		}
		AccountRoute route = new AccountRoute(candidate.providerId(), candidate.shardId());
		Optional<AccountRecord> existing = findAccount(route);
		if (existing.isEmpty()) {
			directory.update(
					"DELETE FROM provider_account_route WHERE provider_id = ? AND status = 'PENDING'",
					candidate.providerId());
			return Optional.empty();
		}
		AccountRecord account = existing.get();
		if (!account.email().equals(email)
				|| !account.phone().equals(phone)
				|| !account.countryCode().equals(countryCode)
				|| !account.companyName().equals(fields.companyName().trim())
				|| !account.address().equals(fields.address().trim())) {
			throw new AccountConflictException("SSO registration already exists; sign in with this identity");
		}
		int activated = directory.update(
				"UPDATE provider_account_route SET status = 'ACTIVE' WHERE provider_id = ? AND status = 'PENDING'",
				candidate.providerId());
		if (activated != 1) {
			throw new AccountUnavailableException("Pending account route could not be recovered");
		}
		return Optional.of(route);
	}

	private void insertIdentifier(JdbcTemplate directory, String type, String value, String providerId, String shardId) {
		directory.update("""
				INSERT INTO provider_login_identifier(identifier_type, normalized_value, provider_id, shard_id)
				VALUES (?, ?, ?, ?)
				""", type, value, providerId, shardId);
	}

	private void insertAccount(
			JdbcTemplate shard,
			String providerId,
			SsoIdentity identity,
			RegistrationFields fields,
			String email,
			String phone,
			String countryCode,
			Instant createdAt) {
		shard.update("""
				INSERT INTO provider_account(
					provider_id, email, phone, country_code, company_name, address, role,
					auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name,
					category, logo_url, created_at
				) VALUES (?, ?, ?, ?, ?, ?, 'PROVIDER_RECEPTIONIST', 'SSO', NULL, ?, ?, ?, ?, NULL, NULL, ?)
				""",
				providerId,
				email,
				phone,
				countryCode,
				fields.companyName().trim(),
				fields.address().trim(),
				identity.provider(),
				identity.subject(),
				identity.email(),
				identity.name(),
				Timestamp.from(createdAt));
	}

	private void insertAccountSnapshot(JdbcTemplate shard, AccountSnapshot snapshot, String countryCode) {
		AccountRecord account = snapshot.account();
		shard.update("""
				INSERT INTO provider_account(
					provider_id, email, phone, country_code, company_name, address, role,
					auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name,
					category, logo_version, created_at, logo_content, logo_content_type, logo_url
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT (provider_id) DO UPDATE SET
					email = EXCLUDED.email,
					phone = EXCLUDED.phone,
					country_code = EXCLUDED.country_code,
					company_name = EXCLUDED.company_name,
					address = EXCLUDED.address,
					role = EXCLUDED.role,
					auth_method = EXCLUDED.auth_method,
					password_hash = EXCLUDED.password_hash,
					sso_provider = EXCLUDED.sso_provider,
					sso_subject = EXCLUDED.sso_subject,
					sso_email = EXCLUDED.sso_email,
					sso_display_name = EXCLUDED.sso_display_name,
					category = EXCLUDED.category,
					logo_version = EXCLUDED.logo_version,
					created_at = EXCLUDED.created_at,
					logo_content = EXCLUDED.logo_content,
					logo_content_type = EXCLUDED.logo_content_type,
					logo_url = EXCLUDED.logo_url
				""",
				account.providerId(),
				account.email(),
				account.phone(),
				countryCode,
				account.companyName(),
				account.address(),
				account.role(),
				account.authMethod(),
				account.passwordHash(),
				account.ssoProvider(),
				account.ssoSubject(),
				account.ssoEmail(),
				account.ssoDisplayName(),
				account.category(),
				account.logoVersion(),
				Timestamp.from(account.createdAt()),
				snapshot.logoContent(),
				snapshot.logoContentType(),
				snapshot.logoUrl());
	}

	private static AccountConflictException localRegistrationConflict(
			JdbcTemplate directory, String email, String phone) {
		if (identifierExists(directory, "EMAIL", email)) {
			return new AccountConflictException("Email is already registered", "email");
		}
		if (identifierExists(directory, "PHONE", phone)) {
			return new AccountConflictException("Phone is already registered", "phone");
		}
		return new AccountConflictException("Registration could not be completed");
	}

	private static boolean identifierExists(JdbcTemplate directory, String type, String value) {
		Boolean exists = directory.queryForObject("""
				SELECT EXISTS (
					SELECT 1 FROM provider_login_identifier
					WHERE identifier_type = ? AND normalized_value = ?
				)
				""", Boolean.class, type, value);
		return Boolean.TRUE.equals(exists);
	}

	private void cleanupPartialRegistration(
			JdbcTemplate directory,
			String providerId,
			String shardId,
			DataAccessException cause) {
		try {
			databases.shard(shardId).update("DELETE FROM provider_account WHERE provider_id = ?", providerId);
		} catch (DataAccessException cleanupFailure) {
			cause.addSuppressed(cleanupFailure);
		}
		try {
			directory.update("DELETE FROM provider_account_route WHERE provider_id = ?", providerId);
		} catch (DataAccessException cleanupFailure) {
			cause.addSuppressed(cleanupFailure);
		}
	}

	private static AccountRecord mapAccount(ResultSet rs, int rowNum) throws SQLException {
		return new AccountRecord(
				rs.getString("provider_id"),
				rs.getString("email"),
				rs.getString("phone"),
				rs.getString("country_code").trim(),
				rs.getString("company_name"),
				rs.getString("address"),
				rs.getString("role"),
				rs.getString("auth_method"),
				rs.getString("password_hash"),
				rs.getString("sso_provider"),
				rs.getString("sso_subject"),
				rs.getString("sso_email"),
				rs.getString("sso_display_name"),
				rs.getString("category"),
				rs.getString("logo_version"),
				rs.getTimestamp("created_at").toInstant());
	}

	private static String ssoIdentifier(String provider, String subject) {
		return provider.toLowerCase(Locale.ROOT) + ":" + subject;
	}
}

record PendingAccountRoute(String providerId, String shardId, Instant createdAt) {
}

record ActivationRecord(String providerId, Instant expiresAt) {
}

record MigrationRoute(String providerId, String shardId, String countryCode, Instant countryChangedAt, String oldShardId) {
}

record AccountSnapshot(AccountRecord account, byte[] logoContent, String logoContentType, String logoUrl) {
}

record MigrationResult(AccountRoute route, String oldShardId) {
}

record RelocationRoute(AccountRoute route, String oldShardId) {
}
