package squad10.group20.account.repository;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.ShardResolver;

class JdbcAccountRepositoryTest {
	@Test
	void localRegistrationConflictIdentifiesEmailCollision() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcTemplate shard = mock(JdbcTemplate.class);
		ShardResolver shardResolver = mock(ShardResolver.class);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, shardResolver);
		stubLocalRegistrationDuplicate(databases, directory, shard, shardResolver, true, false);

		var exception = assertThrows(AccountConflictException.class, () -> repository.createLocalAccount(
				new RegistrationFields("provider@example.com", "+821012345678", "KR", "Company", "Address"),
				"password-hash",
				"activation-hash"));

		assertEquals("email", exception.getField());
	}

	@Test
	void localRegistrationConflictIdentifiesPhoneCollision() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcTemplate shard = mock(JdbcTemplate.class);
		ShardResolver shardResolver = mock(ShardResolver.class);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, shardResolver);
		stubLocalRegistrationDuplicate(databases, directory, shard, shardResolver, false, true);

		var exception = assertThrows(AccountConflictException.class, () -> repository.createLocalAccount(
				new RegistrationFields("provider@example.com", "+821012345678", "KR", "Company", "Address"),
				"password-hash",
				"activation-hash"));

		assertEquals("phone", exception.getField());
	}

	@Test
	void logoWritesUseTheShardSelectedUnderTheDirectoryLock() {
		var databases = mock(AccountDataSourceRegistry.class);
		var directory = mock(JdbcTemplate.class);
		var target = mock(JdbcTemplate.class);
		var repository = new JdbcAccountRepository(databases, mock(ShardResolver.class));
		when(databases.directory()).thenReturn(directory);
		when(databases.shard("shard-0")).thenReturn(target);
		doReturn(List.of(new AccountRoute("provider-1", "shard-0"))).when(directory).query(
				ArgumentMatchers.contains("FOR UPDATE"), ArgumentMatchers.<RowMapper<AccountRoute>>any(),
				ArgumentMatchers.eq("provider-1"));
		doAnswer(invocation -> invocation.<TransactionCallback<?>>getArgument(0).doInTransaction(null))
				.when(databases).inDirectoryTransaction(any());
		when(target.update(anyString(), any(Object[].class))).thenReturn(1);
		byte[] content = {1, 2, 3};

		repository.saveLogo("provider-1", content, "image/png");
		repository.deleteLogo("provider-1");

		verify(target).update(ArgumentMatchers.contains("SET logo_content = ?"), ArgumentMatchers.eq(content),
				ArgumentMatchers.eq("image/png"), anyString(), ArgumentMatchers.eq("provider-1"));
		verify(target).update(ArgumentMatchers.contains("SET logo_content = NULL"), ArgumentMatchers.eq("provider-1"));
	}

	@Test
	void countryChangeCopiesAccountSwitchesRouteAndRemovesSourceRecord() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcTemplate source = mock(JdbcTemplate.class);
		JdbcTemplate target = mock(JdbcTemplate.class);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, mock(ShardResolver.class));
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "LOCAL", "password-hash", null, null, null, null,
				"hotel", "https://example.test/logo.png", java.time.Instant.now());

		when(databases.directory()).thenReturn(directory);
		when(databases.shard("shard-1")).thenReturn(source);
		when(databases.shard("shard-0")).thenReturn(target);
		doReturn(List.of(new MigrationRoute("provider-1", "shard-1", "KR", null, null)))
				.when(directory).query(
						anyString(), ArgumentMatchers.<RowMapper<MigrationRoute>>any(), any(Object[].class));
		doReturn(List.of(new AccountSnapshot(account, null, null, null))).when(source).query(
				anyString(), ArgumentMatchers.<RowMapper<AccountSnapshot>>any(), any(Object[].class));
		doAnswer(invocation -> {
			TransactionCallback<?> callback = invocation.getArgument(0);
			return callback.doInTransaction(null);
		}).when(databases).inDirectoryTransaction(any());
		when(directory.update(anyString(), any(Object[].class))).thenReturn(1);
		when(target.update(anyString(), any(Object[].class))).thenReturn(1);
		when(source.update(anyString(), any(Object[].class))).thenReturn(1);

		AccountRoute moved = repository.changeCountry("provider-1", "JP", "shard-0");

		assertEquals(new AccountRoute("provider-1", "shard-0"), moved);
		verify(target).update(
				org.mockito.ArgumentMatchers.contains("ON CONFLICT (provider_id) DO UPDATE"),
				any(Object[].class));
		verify(directory).update(
				org.mockito.ArgumentMatchers.contains("SET shard_id = ?, country_code = ?"),
				any(Object[].class));
		verify(directory).update(
				org.mockito.ArgumentMatchers.contains("UPDATE provider_login_identifier SET shard_id = ?"),
				any(Object[].class));
		verify(source).update(
				org.mockito.ArgumentMatchers.eq("DELETE FROM provider_account WHERE provider_id = ?"),
				org.mockito.ArgumentMatchers.eq("provider-1"));
	}

	@Test
	void countryChangeEnforcesTwoCalendarMonthCooldown() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, mock(ShardResolver.class));
		java.time.Instant changedAt = java.time.Instant.now().minus(java.time.Duration.ofDays(30));

		when(databases.directory()).thenReturn(directory);
		doReturn(List.of(new MigrationRoute("provider-1", "shard-1", "KR", changedAt, null)))
				.when(directory).query(
						anyString(), ArgumentMatchers.<RowMapper<MigrationRoute>>any(), any(Object[].class));
		doAnswer(invocation -> {
			TransactionCallback<?> callback = invocation.getArgument(0);
			return callback.doInTransaction(null);
		}).when(databases).inDirectoryTransaction(any());

		assertThrows(squad10.group20.account.service.CountryChangeCooldownException.class,
				() -> repository.changeCountry("provider-1", "JP", "shard-0"));
		verify(directory, org.mockito.Mockito.never()).update(anyString(), any(Object[].class));
	}

	private static void stubLocalRegistrationDuplicate(
			AccountDataSourceRegistry databases,
			JdbcTemplate directory,
			JdbcTemplate shard,
			ShardResolver shardResolver,
			boolean emailExists,
			boolean phoneExists) {
		when(databases.directory()).thenReturn(directory);
		when(databases.shard("shard-0")).thenReturn(shard);
		when(shardResolver.resolve("KR")).thenReturn("shard-0");
		doReturn(List.of()).when(directory).query(
				anyString(), ArgumentMatchers.<RowMapper<PendingAccountRoute>>any(), any(Object[].class));
		org.mockito.Mockito.doThrow(new org.springframework.dao.DuplicateKeyException("duplicate"))
				.when(databases).inDirectoryTransaction(any());
		when(shard.update(anyString(), any(Object[].class))).thenReturn(1);
		when(directory.update(anyString(), any(Object[].class))).thenReturn(1);
		when(directory.queryForObject(
				anyString(), ArgumentMatchers.eq(Boolean.class), any(Object[].class)))
				.thenReturn(emailExists, phoneExists);
	}

	@Test
	void retryAfterInterruptedLocalRegistrationRefreshesActivationForPendingAccount() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcTemplate shard = mock(JdbcTemplate.class);
		ShardResolver shardResolver = mock(ShardResolver.class);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, shardResolver);
		AccountRoute pendingRoute = new AccountRoute("provider-local", "shard-0");
		AccountRecord account = new AccountRecord(
				"provider-local", "provider@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "LOCAL", "password-hash", null, null, null, null,
				null, null,
				java.time.Instant.now().minusSeconds(900));

		when(databases.directory()).thenReturn(directory);
		when(databases.shard("shard-0")).thenReturn(shard);
		doReturn(List.of(new PendingAccountRoute(
				pendingRoute.providerId(), pendingRoute.shardId(), java.time.Instant.now().minusSeconds(900))))
				.when(directory).query(
						anyString(),
						ArgumentMatchers.<RowMapper<PendingAccountRoute>>any(),
						any(Object[].class));
		doReturn(List.of(account)).when(shard).query(
				anyString(), ArgumentMatchers.<RowMapper<AccountRecord>>any(), any(Object[].class));
		doAnswer(invocation -> {
			TransactionCallback<?> callback = invocation.getArgument(0);
			return callback.doInTransaction(null);
		}).when(databases).inDirectoryTransaction(any());
		when(directory.update(anyString(), any(Object[].class))).thenReturn(1);

		AccountRoute recovered = repository.createLocalAccount(
				new RegistrationFields("provider@example.com", "+821012345678", "KR", "Company", "Address"),
				"new-password-hash",
				"new-activation-hash");

		assertEquals(pendingRoute, recovered);
		verify(directory).update(
				org.mockito.ArgumentMatchers.contains("ON CONFLICT (provider_id) DO UPDATE"),
				any(Object[].class));
		verify(shard).update(
				org.mockito.ArgumentMatchers.contains("SET password_hash"),
				org.mockito.ArgumentMatchers.eq("new-password-hash"), org.mockito.ArgumentMatchers.eq("provider-local"));
	}

	@Test
	void localRegistrationWritesRouteIdentifiersAndActivationInOneDirectoryTransaction() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcTemplate shard = mock(JdbcTemplate.class);
		ShardResolver shardResolver = mock(ShardResolver.class);
		PlatformTransactionManager transactionManager = mock(PlatformTransactionManager.class);
		TransactionTemplate transactionTemplate = new TransactionTemplate(transactionManager);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, shardResolver);
		AtomicBoolean transactionActive = new AtomicBoolean();
		List<Boolean> directoryWritesInTransaction = new ArrayList<>();

		when(databases.directory()).thenReturn(directory);
		when(databases.shard("shard-0")).thenReturn(shard);
		when(shardResolver.resolve("KR")).thenReturn("shard-0");
		when(transactionManager.getTransaction(any())).thenAnswer(ignored -> {
			transactionActive.set(true);
			return new SimpleTransactionStatus();
		});
		doAnswer(invocation -> {
			transactionActive.set(false);
			return null;
		}).when(transactionManager).rollback(any());
		doAnswer(invocation -> {
			transactionActive.set(false);
			return null;
		}).when(transactionManager).commit(any());
		doAnswer(invocation -> {
			TransactionCallback<?> callback = invocation.getArgument(0);
			return transactionTemplate.execute(callback);
		}).when(databases).inDirectoryTransaction(any());
		doReturn(List.of()).when(directory).query(
				anyString(), ArgumentMatchers.<RowMapper<PendingAccountRoute>>any(), any(Object[].class));
		when(directory.update(anyString(), any(Object[].class))).thenAnswer(invocation -> {
			directoryWritesInTransaction.add(transactionActive.get());
			return 1;
		});
		when(shard.update(anyString(), any(Object[].class))).thenReturn(1);

		repository.createLocalAccount(
				new RegistrationFields("provider@example.com", "+821012345678", "KR", "Company", "Address"),
				"password-hash",
				"activation-hash");

		assertEquals(4, directoryWritesInTransaction.size());
		assertTrue(directoryWritesInTransaction.stream().allMatch(Boolean::booleanValue));
		verify(transactionManager).commit(any(TransactionStatus.class));
	}

	@Test
	void retryAfterInterruptionDuringDirectoryReservationCanCreateSsoAccount() {
		AccountDataSourceRegistry databases = mock(AccountDataSourceRegistry.class);
		JdbcTemplate directory = mock(JdbcTemplate.class);
		JdbcTemplate shard = mock(JdbcTemplate.class);
		ShardResolver shardResolver = mock(ShardResolver.class);
		PlatformTransactionManager transactionManager = mock(PlatformTransactionManager.class);
		TransactionTemplate transactionTemplate = new TransactionTemplate(transactionManager);
		JdbcAccountRepository repository = new JdbcAccountRepository(databases, shardResolver);
		AtomicBoolean interruptSsoIdentifierInsert = new AtomicBoolean(true);
		AtomicBoolean transactionActive = new AtomicBoolean();
		List<Boolean> reservationWritesInTransaction = new ArrayList<>();

		when(databases.directory()).thenReturn(directory);
		when(databases.shard("shard-0")).thenReturn(shard);
		when(shardResolver.resolve("KR")).thenReturn("shard-0");
		when(transactionManager.getTransaction(any())).thenAnswer(ignored -> {
			transactionActive.set(true);
			return new SimpleTransactionStatus();
		});
		doAnswer(invocation -> {
			transactionActive.set(false);
			return null;
		}).when(transactionManager).rollback(any());
		doAnswer(invocation -> {
			transactionActive.set(false);
			return null;
		}).when(transactionManager).commit(any());
		doAnswer(invocation -> {
			TransactionCallback<?> callback = invocation.getArgument(0);
			return transactionTemplate.execute(callback);
		}).when(databases).inDirectoryTransaction(any());
		doReturn(List.of()).when(directory).query(
				anyString(), ArgumentMatchers.<RowMapper<PendingAccountRoute>>any(), any(Object[].class));
		when(directory.update(anyString(), any(Object[].class))).thenAnswer(invocation -> {
			String sql = invocation.getArgument(0);
			Object[] invocationArguments = invocation.getArguments();
			Object[] parameters = invocationArguments.length == 2
					&& invocationArguments[1] instanceof Object[] values
							? values
							: Arrays.copyOfRange(invocationArguments, 1, invocationArguments.length);
			if (sql.startsWith("INSERT INTO provider_account_route")
					|| sql.contains("INSERT INTO provider_login_identifier")) {
				reservationWritesInTransaction.add(transactionActive.get());
			}
			if (sql.contains("INSERT INTO provider_login_identifier")
					&& "SSO".equals(parameters[0])
					&& interruptSsoIdentifierInsert.compareAndSet(true, false)) {
				throw new DataAccessResourceFailureException("Simulated interruption");
			}
			return 1;
		});
		when(shard.update(anyString(), any(Object[].class))).thenReturn(1);

		SsoIdentity identity = new SsoIdentity("google", "subject-1", "provider@example.com", "Provider");
		RegistrationFields fields = new RegistrationFields(
				"provider@example.com", "+821012345678", "KR", "Company", "Address");
		assertThrows(DataAccessResourceFailureException.class,
				() -> repository.createSsoAccount(identity, fields));
		verify(transactionManager).rollback(any(TransactionStatus.class));

		AccountRoute recovered = repository.createSsoAccount(identity, fields);

		assertEquals("shard-0", recovered.shardId());
		assertEquals(8, reservationWritesInTransaction.size());
		assertTrue(reservationWritesInTransaction.stream().allMatch(Boolean::booleanValue));
		verify(transactionManager).commit(any(TransactionStatus.class));
	}
}
