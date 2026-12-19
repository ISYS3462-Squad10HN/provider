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
import squad10.group20.account.service.ShardResolver;

class JdbcAccountRepositoryTest {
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
		verify(shard, org.mockito.Mockito.never()).update(anyString(), any(Object[].class));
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
