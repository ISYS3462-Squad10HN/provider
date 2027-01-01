package squad10.group20.account.repository;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.dao.DataIntegrityViolationException;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.ProviderLogo;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.CountryChangeCooldownException;
import squad10.group20.account.service.LoginCircuitBreakers;
import squad10.group20.account.service.ProviderProfileConflictException;
import squad10.group20.account.service.ShardResolver;
import squad10.group20.account.service.directory.AccountDirectoryServiceImpl;

@Tag("postgres-integration")
@EnabledIfSystemProperty(named = "postgres.integration", matches = "true")
class PostgresAccountRepositoryIntegrationTest {
	private static final String SHARD_0 = "account_shard_0_" + UUID.randomUUID().toString().replace("-", "");
	private static final String SHARD_1 = "account_shard_1_" + UUID.randomUUID().toString().replace("-", "");
	private static String url;
	private static String user;
	private static String password;

	private static AccountDataSourceRegistry databases;
	private static JdbcAccountRepository repository;

	@BeforeAll
	static void initializeDatabases() throws Exception {
		url = Objects.requireNonNull(System.getenv("ACCOUNT_TEST_JDBC_URL"));
		if (!url.endsWith("/account_directory")) {
			throw new IllegalArgumentException("ACCOUNT_TEST_JDBC_URL must end with /account_directory");
		}
		user = Objects.requireNonNull(System.getenv("ACCOUNT_TEST_DB_USER"));
		password = Objects.requireNonNull(System.getenv("ACCOUNT_TEST_DB_PASSWORD"));
		try (var connection = DriverManager.getConnection(url, user, password);
				Statement statement = connection.createStatement()) {
			statement.execute("CREATE DATABASE " + SHARD_0);
			statement.execute("CREATE DATABASE " + SHARD_1);
		}

		AccountProperties properties = new AccountProperties();
		properties.getDatasource().getDirectory().setUrl(url);
		properties.getDatasource().getDirectory().setUsername(user);
		properties.getDatasource().getDirectory().setPassword(password);
		properties.getDatasource().getShards().put("shard-0", database(SHARD_0));
		properties.getDatasource().getShards().put("shard-1", database(SHARD_1));
		databases = new AccountDataSourceRegistry(properties);
		new AccountSchemaInitializer(databases).run(null);
		repository = new JdbcAccountRepository(databases, new ShardResolver(databases));
	}

	@AfterAll
	static void closeDatabases() throws Exception {
		if (databases != null) {
			databases.close();
		}
		if (url != null && user != null && password != null) {
			try (var connection = DriverManager.getConnection(url, user, password);
					Statement statement = connection.createStatement()) {
				statement.execute("DROP DATABASE IF EXISTS " + SHARD_0);
				statement.execute("DROP DATABASE IF EXISTS " + SHARD_1);
			}
		}
	}

	@Test
	void persistsRegistrationResendCountryMoveAndProviderLogoInPostgres() {
		String suffix = UUID.randomUUID().toString();
		String email = suffix + "@example.test";
		String originalActivation = "activation-" + suffix;
		String resentActivation = "resent-" + suffix;
		RegistrationFields fields = new RegistrationFields(
				email, "+821012345678", "KR", "Provider", "Address");

		AccountRoute pending = repository.createLocalAccount(fields, "password-hash", originalActivation);
		assertEquals("shard-1", pending.shardId());
		assertTrue(repository.hasPendingLocalAccount(email));
		assertTrue(repository.refreshLocalActivation(
				email, resentActivation, Instant.now().plusSeconds(86_400)));
		assertFalse(repository.activateLocalAccount(originalActivation));
		assertTrue(repository.activateLocalAccount(resentActivation));
		assertFalse(repository.hasPendingLocalAccount(email));

		byte[] png = {(byte) 137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3};
		repository.saveLogo(pending.providerId(), png, "image/png");
		assertArrayEquals(png, repository.findLogo(pending).orElseThrow().content());

		repository.updateProfile(pending.providerId(), "Updated Provider", "+821099999999", "Updated address", "HOTEL");
		AccountRoute moved = repository.changeCountry(pending.providerId(), "JP", "shard-0");
		assertEquals(new AccountRoute(pending.providerId(), "shard-0"), moved);
		var account = repository.findAccount(moved).orElseThrow();
		assertEquals(email, account.email());
		assertEquals("password-hash", account.passwordHash());
		assertEquals("JP", account.countryCode());
		assertEquals("Updated Provider", account.companyName());
		org.junit.jupiter.api.Assertions.assertNotNull(account.logoVersion());
		assertEquals("HOTEL", account.category());
		assertArrayEquals(png, repository.findLogo(moved).orElseThrow().content());

		CountryChangeCooldownException cooldown = assertThrows(
				CountryChangeCooldownException.class,
				() -> repository.changeCountry(pending.providerId(), "US", "shard-0"));
		assertTrue(cooldown.nextAllowedAt().isAfter(Instant.now()));

		repository.deleteLogo(moved.providerId());
		assertTrue(repository.findLogo(moved).isEmpty());
		assertNull(repository.findAccount(moved).orElseThrow().logoVersion());
	}

	@Test
	void retriesInterruptedMoveAndIgnoresStaleRoutesWhileCleanupIsPending() {
		String email = "moving-" + UUID.randomUUID() + "@example.test";
		String phone = "+821055555555";
		String activation = UUID.randomUUID().toString();
		AccountRoute source = repository.createLocalAccount(
				new RegistrationFields(email, phone, "KR", "Provider", "Address"), "password-hash", activation);
		assertTrue(repository.activateLocalAccount(activation));
		repository.saveLogo(source.providerId(), new byte[] {1, 2, 3}, "image/png");

		var directory = databases.directory();
		directory.execute("""
				ALTER TABLE provider_account_route ADD CONSTRAINT test_block_country_move
				CHECK (provider_id <> '%s' OR country_code <> 'JP')
				""".formatted(source.providerId()));
		try {
			assertThrows(DataIntegrityViolationException.class,
					() -> repository.changeCountry(source.providerId(), "JP", "shard-0"));
			assertEquals(source, repository.findRoute("EMAIL", email).orElseThrow());
			assertEquals(source, repository.findRoute("PHONE", phone).orElseThrow());
			assertTrue(repository.findLogo(source).isPresent());
		} finally {
			directory.execute("ALTER TABLE provider_account_route DROP CONSTRAINT test_block_country_move");
		}

		repository.deleteLogo(source.providerId());
		var sourceShard = databases.shard(source.shardId());
		sourceShard.execute("""
				CREATE TABLE test_hold_source_account (
					provider_id VARCHAR(36) REFERENCES provider_account(provider_id)
				)
				""");
		AccountRoute target;
		try {
			sourceShard.update("INSERT INTO test_hold_source_account VALUES (?)", source.providerId());
			target = repository.changeCountry(source.providerId(), "JP", "shard-0");
			assertEquals(new AccountRoute(source.providerId(), "shard-0"), target);
			assertTrue(repository.findAccount(source).isPresent());
			assertTrue(repository.findLogo(target).isEmpty());
			assertNull(repository.findAccount(target).orElseThrow().logoVersion());

			var cache = mock(AccountRouteCache.class);
			when(cache.get("EMAIL", email)).thenReturn(Optional.of(source));
			when(cache.get("PHONE", phone)).thenReturn(Optional.of(source));
			var service = new AccountDirectoryServiceImpl(repository, cache,
					new LoginCircuitBreakers(new AccountProperties()), new ShardResolver(databases));
			assertEquals("JP", service.findAccountByIdentifier("EMAIL", email).orElseThrow().countryCode());
			assertEquals("JP", service.findAccountByIdentifier("PHONE", phone).orElseThrow().countryCode());
			verify(cache).put("EMAIL", email, target);
			verify(cache).put("PHONE", phone, target);
			assertTrue(repository.isCurrentRoute("EMAIL", email, target));
			assertFalse(repository.isCurrentRoute("EMAIL", email, source));
			assertFalse(repository.isCurrentRoute("EMAIL", "different-" + email, target));
		} finally {
			sourceShard.execute("DROP TABLE test_hold_source_account");
		}
		assertEquals(target, repository.changeCountry(source.providerId(), "JP", "shard-0"));
		assertTrue(repository.findAccount(source).isEmpty());
		repository.finishRelocation(target.providerId(), target.shardId());
		assertTrue(repository.findAccount(target).isPresent());
	}

	@Test
	void updatesCountryInPlaceWhenTheDestinationShardIsUnchanged() {
		String email = "same-shard-" + UUID.randomUUID() + "@example.test";
		String phone = "+819044444444";
		String activation = UUID.randomUUID().toString();
		AccountRoute route = repository.createLocalAccount(
				new RegistrationFields(email, phone, "JP", "Provider", "Address"), "password-hash", activation);
		assertTrue(repository.activateLocalAccount(activation));

		assertEquals(route, repository.changeCountry(route.providerId(), "US", "shard-0"));
		assertEquals("US", repository.findAccount(route).orElseThrow().countryCode());
		assertEquals(route, repository.findRoute("EMAIL", email).orElseThrow());
		assertEquals(route, repository.findRoute("PHONE", phone).orElseThrow());
		assertTrue(repository.findAccount(new AccountRoute(route.providerId(), "shard-1")).isEmpty());

		var cache = mock(AccountRouteCache.class);
		when(cache.get("EMAIL", email)).thenReturn(Optional.of(route));
		var observedRepository = spy(repository);
		var service = new AccountDirectoryServiceImpl(observedRepository, cache,
				new LoginCircuitBreakers(new AccountProperties()), new ShardResolver(databases));
		assertEquals(route.providerId(), service.findAccountByIdentifier("EMAIL", email).orElseThrow().providerId());
		assertEquals(route.providerId(), service.findAccountByIdentifier("PHONE", phone).orElseThrow().providerId());
		verify(observedRepository, never()).findRoute("EMAIL", email);
		verify(cache).put("PHONE", phone, route);
	}

	private static RegistrationFields fields(String name, String country) {
		return new RegistrationFields(name + "@example.test", phone(name), country, "Provider", "Address");
	}

	/** Another phone number for every name, with a valid length. */
	private static String phone(String name) {
		return "+8210" + (10_000_000 + Math.floorMod(name.hashCode(), 90_000_000));
	}

	private static int copies(String providerId) {
		int found = 0;
		for (String shard : new String[] {"shard-0", "shard-1"}) {
			found += databases.shard(shard).queryForObject(
					"SELECT count(*) FROM provider_account WHERE provider_id = ?", Integer.class, providerId);
		}
		return found;
	}

	@Test
	void aGoogleSignUpThatStoppedHalfwayIsFinishedByTheNextTry() {
		String name = "sso-" + UUID.randomUUID();
		SsoIdentity identity = new SsoIdentity("google", name, name + "@example.test", "Provider");
		AccountRoute first = repository.createSsoAccount(identity, fields(name, "KR"));
		String stopped = "UPDATE provider_account_route SET status = 'PENDING', created_at = now() - ?::interval WHERE provider_id = ?";

		databases.directory().update(stopped, "9 minutes", first.providerId());
		// The first try may still be running.
		assertThrows(AccountConflictException.class, () -> repository.createSsoAccount(identity, fields(name, "KR")));

		databases.directory().update(stopped, "11 minutes", first.providerId());
		assertThrows(AccountConflictException.class, () -> repository.createSsoAccount(identity,
				new RegistrationFields(name + "@example.test", phone(name), "KR", "Another company", "Address")));
		assertTrue(repository.findSsoRoute("google", name).isEmpty());
		assertEquals(first, repository.createSsoAccount(identity, fields(name, "KR")));
		assertEquals(first, repository.findSsoRoute("google", name).orElseThrow());
		assertEquals(1, copies(first.providerId()));
	}

	@Test
	void aGoogleSignUpThatNeverReachedItsShardStartsAgain() {
		String name = "sso-" + UUID.randomUUID();
		SsoIdentity identity = new SsoIdentity("google", name, name + "@example.test", "Provider");
		AccountRoute lost = repository.createSsoAccount(identity, fields(name, "KR"));
		databases.shard("shard-1").update("DELETE FROM provider_account WHERE provider_id = ?", lost.providerId());
		databases.directory().update("UPDATE provider_account_route SET status = 'PENDING', created_at = now() - interval '11 minutes' WHERE provider_id = ?",
				lost.providerId());

		AccountRoute second = repository.createSsoAccount(identity, fields(name, "JP"));
		assertEquals("shard-0", second.shardId());
		assertEquals(second, repository.findSsoRoute("google", name).orElseThrow());
		assertEquals(second, repository.findRoute("EMAIL", name + "@example.test").orElseThrow());
	}

	@Test
	void oneEmailMakesOneAccountEvenInTwoCountriesAtTheSameMoment() throws Exception {
		String name = "race-" + UUID.randomUUID();
		var made = new java.util.ArrayList<AccountRoute>();
		int refused = 0;
		try (var pool = java.util.concurrent.Executors.newFixedThreadPool(6)) {
			var start = new java.util.concurrent.CountDownLatch(1);
			var tries = new java.util.ArrayList<java.util.concurrent.Future<AccountRoute>>();
			for (int i = 0; i < 6; i++) {
				String country = i % 2 == 0 ? "JP" : "KR";
				String phone = phone(name + i);
				String activation = name + "-" + i;
				tries.add(pool.submit(() -> {
					start.await();
					return repository.createLocalAccount(new RegistrationFields(name + "@example.test", phone, country, "Provider", "Address"),
							"password-hash", activation);
				}));
			}
			start.countDown();
			for (var tried : tries) {
				try {
					made.add(tried.get(30, java.util.concurrent.TimeUnit.SECONDS));
				} catch (java.util.concurrent.ExecutionException failure) {
					assertEquals(AccountConflictException.class, failure.getCause().getClass(), failure.toString());
					refused++;
				}
			}
		}
		assertEquals(1, made.size());
		assertEquals(5, refused);
		// The refused ones leave nothing behind, so their phone numbers can still be used.
		int accounts = 0;
		for (String shard : new String[] {"shard-0", "shard-1"}) {
			accounts += databases.shard(shard).queryForObject("SELECT count(*) FROM provider_account WHERE email = ?", Integer.class, name + "@example.test");
		}
		assertEquals(1, accounts);
		assertEquals(1, databases.directory().queryForObject(
				"SELECT count(*) FROM provider_account_activation WHERE activation_token_hash LIKE ?", Integer.class, name + "%"));
	}

	@Test
	void aSignUpThatFailsHalfwayLeavesTheEmailAndPhoneFree() {
		for (boolean google : new boolean[] {false, true}) {
			String name = "halfway-" + UUID.randomUUID();
			java.util.function.Supplier<AccountRoute> signUp = () -> google
					? repository.createSsoAccount(new SsoIdentity("google", name, name + "@example.test", "Provider"), fields(name, "KR"))
					: repository.createLocalAccount(fields(name, "KR"), "password-hash", name);
			databases.shard("shard-1").execute("ALTER TABLE provider_account ADD CONSTRAINT test_no_sign_up CHECK (email <> '" + name + "@example.test')");
			try {
				assertThrows(DataIntegrityViolationException.class, signUp::get);
			} finally {
				databases.shard("shard-1").execute("ALTER TABLE provider_account DROP CONSTRAINT test_no_sign_up");
			}
			assertTrue(repository.findAccount(signUp.get()).isPresent(), google ? "Google" : "password");
		}
	}

	@Test
	void aMoveThatFailsLeavesTheAccountWhereItWas() {
		String name = "stay-" + UUID.randomUUID();
		AccountRoute route = repository.createLocalAccount(fields(name, "KR"), "password-hash", name);
		assertTrue(repository.activateLocalAccount(name));
		databases.shard("shard-0").execute("ALTER TABLE provider_account ADD CONSTRAINT test_no_room CHECK (provider_id <> '" + route.providerId() + "')");
		try {
			assertThrows(org.springframework.dao.DataAccessException.class,
					() -> repository.changeCountry(route.providerId(), "JP", "shard-0"));
		} finally {
			databases.shard("shard-0").execute("ALTER TABLE provider_account DROP CONSTRAINT test_no_room");
		}
		assertEquals(route, repository.findRouteByProviderId(route.providerId()).orElseThrow());
		assertEquals(route, repository.findRoute("EMAIL", name + "@example.test").orElseThrow());
		assertEquals("KR", repository.findAccount(route).orElseThrow().countryCode());
		// It doesn't count as a change, so the two months haven't started.
		assertEquals("shard-0", repository.changeCountry(route.providerId(), "JP", "shard-0").shardId());
		assertEquals(1, copies(route.providerId()));
	}

	@Test
	void theOldCopyOfAMovedAccountIsRemovedAtTheNextVisitIfItWasLeft() {
		String name = "copy-" + UUID.randomUUID();
		AccountRoute route = repository.createLocalAccount(fields(name, "KR"), "password-hash", name);
		assertTrue(repository.activateLocalAccount(name));
		AccountRoute moved = repository.changeCountry(route.providerId(), "JP", "shard-0");
		// As if the old shard had been down when the account moved.
		databases.shard("shard-1").update("""
				INSERT INTO provider_account(provider_id, email, phone, country_code, company_name, address, role, auth_method, password_hash, created_at)
				VALUES (?, ?, ?, 'KR', 'Provider', 'Address', 'PROVIDER_RECEPTIONIST', 'LOCAL', 'password-hash', now())
				""", route.providerId(), name + "@example.test", phone(name));
		databases.directory().update("UPDATE provider_account_route SET relocation_from_shard = 'shard-1' WHERE provider_id = ?", route.providerId());

		assertEquals(moved, repository.findRouteByProviderId(route.providerId()).orElseThrow());
		assertEquals(1, copies(route.providerId()));
		assertTrue(repository.findAccount(moved).isPresent());
	}

	@Test
	void aPhoneNumberOfAnotherProviderChangesNothing() {
		String name = "mine-" + UUID.randomUUID();
		String other = "theirs-" + UUID.randomUUID();
		AccountRoute mine = repository.createLocalAccount(fields(name, "KR"), "password-hash", name);
		repository.createLocalAccount(fields(other, "JP"), "password-hash", other);
		assertTrue(repository.activateLocalAccount(name));
		assertThrows(ProviderProfileConflictException.class,
				() -> repository.updateProfile(mine.providerId(), "New name", phone(other), "New address", "HOTEL"));
		var account = repository.findAccount(mine).orElseThrow();
		assertEquals("Provider", account.companyName());
		assertEquals(phone(name), account.phone());
		assertEquals(mine, repository.findRoute("PHONE", phone(name)).orElseThrow());
	}

	private static AccountProperties.Database database(String name) {
		AccountProperties.Database database = new AccountProperties.Database();
		database.setUrl(url.replace("/account_directory", "/" + name));
		database.setUsername(user);
		database.setPassword(password);
		return database;
	}
}
