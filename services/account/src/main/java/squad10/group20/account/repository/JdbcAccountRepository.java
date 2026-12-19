package squad10.group20.account.repository;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.ShardResolver;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcAccountRepository implements AccountRepository {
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
	public Optional<AccountRoute> findSsoRoute(String provider, String subject) {
		return findRoute("SSO", ssoIdentifier(provider, subject));
	}

	@Override
	public Optional<AccountRoute> findRouteByProviderId(String providerId) {
		return databases.directory().query("""
				SELECT provider_id, shard_id
				FROM provider_account_route
				WHERE provider_id = ? AND status = 'ACTIVE'
				""", (rs, rowNum) -> new AccountRoute(rs.getString("provider_id"), rs.getString("shard_id")),
				providerId).stream().findFirst();
	}

	@Override
	public Optional<AccountRecord> findAccount(AccountRoute route) {
		return databases.shard(route.shardId()).query("""
				SELECT provider_id, email, phone, country_code, company_name, address, role,
				       auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name, created_at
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
				fields, email, phone, activationTokenHash);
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
						auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name, created_at
					) VALUES (?, ?, ?, ?, ?, ?, 'PROVIDER_RECEPTIONIST', 'LOCAL', ?, NULL, NULL, NULL, NULL, ?)
					""",
					providerId, email, phone, countryCode, fields.companyName().trim(),
					fields.address().trim(), passwordHash, Timestamp.from(createdAt));
			return new AccountRoute(providerId, shardId);
		} catch (DuplicateKeyException exception) {
			cleanupPartialRegistration(directory, providerId, shardId, exception);
			throw new AccountConflictException("Email or phone is already registered");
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
				""",
				activationTokenHash, Timestamp.from(expiresAt), route.providerId()) == 1;
	}

	private Optional<AccountRoute> recoverPendingLocalAccount(
			RegistrationFields fields,
			String email,
			String phone,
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
					auth_method, password_hash, sso_provider, sso_subject, sso_email, sso_display_name, created_at
				) VALUES (?, ?, ?, ?, ?, ?, 'PROVIDER_RECEPTIONIST', 'SSO', NULL, ?, ?, ?, ?, ?)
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
				rs.getString("country_code"),
				rs.getString("company_name"),
				rs.getString("address"),
				rs.getString("role"),
				rs.getString("auth_method"),
				rs.getString("password_hash"),
				rs.getString("sso_provider"),
				rs.getString("sso_subject"),
				rs.getString("sso_email"),
				rs.getString("sso_display_name"),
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
