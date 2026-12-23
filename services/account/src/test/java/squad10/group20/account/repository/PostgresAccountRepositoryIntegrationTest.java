package squad10.group20.account.repository;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.containers.PostgreSQLContainer;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.ProviderLogo;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.service.CountryChangeCooldownException;
import squad10.group20.account.service.ShardResolver;

@Tag("postgres-integration")
@EnabledIfSystemProperty(named = "postgres.integration", matches = "true")
@Testcontainers
class PostgresAccountRepositoryIntegrationTest {
	@Container
	private static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:17-alpine")
			.withDatabaseName("account_directory")
			.withUsername("provider")
			.withPassword("provider");

	private static AccountDataSourceRegistry databases;
	private static JdbcAccountRepository repository;

	@BeforeAll
	static void initializeDatabases() throws Exception {
		try (var connection = DriverManager.getConnection(
				POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
				Statement statement = connection.createStatement()) {
			statement.execute("CREATE DATABASE account_shard_0");
			statement.execute("CREATE DATABASE account_shard_1");
		}

		AccountProperties properties = new AccountProperties();
		properties.getDatasource().getDirectory().setUrl(POSTGRES.getJdbcUrl());
		properties.getDatasource().getDirectory().setUsername(POSTGRES.getUsername());
		properties.getDatasource().getDirectory().setPassword(POSTGRES.getPassword());
		properties.getDatasource().getShards().put("shard-0", database("account_shard_0"));
		properties.getDatasource().getShards().put("shard-1", database("account_shard_1"));
		databases = new AccountDataSourceRegistry(properties);
		new AccountSchemaInitializer(databases).run(null);
		repository = new JdbcAccountRepository(databases, new ShardResolver(databases));
	}

	@AfterAll
	static void closeDatabases() {
		if (databases != null) {
			databases.close();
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
		String logoUrl = "https://account.example.test/api/provider-logos/" + pending.providerId();
		repository.saveLogo(pending, png, "image/png", logoUrl);
		assertArrayEquals(png, repository.findLogo(pending).orElseThrow().content());

		repository.updateProfile(pending.providerId(), "Updated Provider", "+821099999999", "Updated address");
		AccountRoute moved = repository.changeCountry(pending.providerId(), "JP", "shard-0");
		assertEquals(new AccountRoute(pending.providerId(), "shard-0"), moved);
		var account = repository.findAccount(moved).orElseThrow();
		assertEquals(email, account.email());
		assertEquals("JP", account.countryCode());
		assertEquals("Updated Provider", account.companyName());
		assertEquals(logoUrl, account.logoUrl());
		assertArrayEquals(png, repository.findLogo(moved).orElseThrow().content());

		CountryChangeCooldownException cooldown = assertThrows(
				CountryChangeCooldownException.class,
				() -> repository.changeCountry(pending.providerId(), "US", "shard-0"));
		assertTrue(cooldown.nextAllowedAt().isAfter(Instant.now()));

		repository.deleteLogo(moved);
		assertTrue(repository.findLogo(moved).isEmpty());
		assertNull(repository.findAccount(moved).orElseThrow().logoUrl());
	}

	private static AccountProperties.Database database(String name) {
		AccountProperties.Database database = new AccountProperties.Database();
		database.setUrl(POSTGRES.getJdbcUrl().replace("/account_directory", "/" + name));
		database.setUsername(POSTGRES.getUsername());
		database.setPassword(POSTGRES.getPassword());
		return database;
	}
}
