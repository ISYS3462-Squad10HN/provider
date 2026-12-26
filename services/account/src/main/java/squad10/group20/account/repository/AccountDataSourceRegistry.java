package squad10.group20.account.repository;

import squad10.group20.account.config.AccountProperties;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

import jakarta.annotation.PreDestroy;

@Component
public class AccountDataSourceRegistry {
	private final HikariDataSource directoryDataSource;
	private final JdbcTemplate directory;
	private final TransactionTemplate directoryTransaction;
	private final Map<String, HikariDataSource> shardDataSources = new LinkedHashMap<>();
	private final Map<String, JdbcTemplate> shards = new LinkedHashMap<>();

	public AccountDataSourceRegistry(AccountProperties properties) {
		this.directoryDataSource = createDataSource("account-directory", properties.getDatasource().getDirectory());
		this.directory = new JdbcTemplate(directoryDataSource);
		this.directoryTransaction = new TransactionTemplate(new DataSourceTransactionManager(directoryDataSource));
		properties.getDatasource().getShards().forEach((shardId, database) -> {
			HikariDataSource dataSource = createDataSource("account-" + shardId, database);
			shardDataSources.put(shardId, dataSource);
			shards.put(shardId, new JdbcTemplate(dataSource));
		});
		if (shards.isEmpty()) {
			throw new IllegalStateException("At least one account shard must be configured");
		}
	}

	public JdbcTemplate directory() {
		return directory;
	}

	public <T> T inDirectoryTransaction(TransactionCallback<T> action) {
		return directoryTransaction.execute(action);
	}

	public JdbcTemplate shard(String shardId) {
		JdbcTemplate shard = shards.get(shardId);
		if (shard == null) {
			throw new IllegalArgumentException("Unknown account shard: " + shardId);
		}
		return shard;
	}

	public Map<String, JdbcTemplate> shards() {
		return Map.copyOf(shards);
	}

	private HikariDataSource createDataSource(String poolName, AccountProperties.Database database) {
		if (database.getUrl() == null || database.getUrl().isBlank()) {
			throw new IllegalStateException("Missing JDBC URL for " + poolName);
		}
		if (database.getUsername() == null || database.getUsername().isBlank()
				|| database.getPassword() == null || database.getPassword().isBlank()) {
			throw new IllegalStateException("Database username and password must be configured for " + poolName);
		}
		HikariConfig config = new HikariConfig();
		config.setPoolName(poolName);
		config.setJdbcUrl(database.getUrl());
		config.setUsername(database.getUsername());
		config.setPassword(database.getPassword());
		// The default is 30 seconds, for every request while a database is down (PP-LOGIN-U06: fail fast).
		config.setConnectionTimeout(3_000);
		return new HikariDataSource(config);
	}

	@PreDestroy
	public void close() {
		directoryDataSource.close();
		shardDataSources.values().forEach(HikariDataSource::close);
	}
}
