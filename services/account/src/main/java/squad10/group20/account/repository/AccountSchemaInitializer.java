package squad10.group20.account.repository;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class AccountSchemaInitializer implements ApplicationRunner {
	private final AccountDataSourceRegistry databases;

	public AccountSchemaInitializer(AccountDataSourceRegistry databases) {
		this.databases = databases;
	}

	@Override
	public void run(ApplicationArguments args) {
		JdbcTemplate directory = databases.directory();
		directory.execute("""
				CREATE TABLE IF NOT EXISTS provider_account_route (
					provider_id VARCHAR(36) PRIMARY KEY,
					shard_id VARCHAR(100) NOT NULL,
					country_code CHAR(2) NOT NULL,
					status VARCHAR(20) NOT NULL,
					created_at TIMESTAMP WITH TIME ZONE NOT NULL,
					country_changed_at TIMESTAMP WITH TIME ZONE,
					relocation_from_shard VARCHAR(100)
				)
				""");
		directory.execute("""
				ALTER TABLE provider_account_route
				ADD COLUMN IF NOT EXISTS country_changed_at TIMESTAMP WITH TIME ZONE
				""");
		directory.execute("""
				ALTER TABLE provider_account_route
				ADD COLUMN IF NOT EXISTS relocation_from_shard VARCHAR(100)
				""");
		directory.execute("""
				CREATE TABLE IF NOT EXISTS provider_login_identifier (
					identifier_type VARCHAR(20) NOT NULL,
					normalized_value VARCHAR(512) NOT NULL,
					provider_id VARCHAR(36) NOT NULL REFERENCES provider_account_route(provider_id) ON DELETE CASCADE,
					shard_id VARCHAR(100) NOT NULL,
					PRIMARY KEY (identifier_type, normalized_value)
				)
				""");
		directory.execute("""
				CREATE INDEX IF NOT EXISTS idx_provider_login_identifier_provider
				ON provider_login_identifier(provider_id)
				""");
		directory.execute("""
				CREATE TABLE IF NOT EXISTS provider_account_activation (
					activation_token_hash VARCHAR(64) PRIMARY KEY,
					provider_id VARCHAR(36) NOT NULL REFERENCES provider_account_route(provider_id) ON DELETE CASCADE,
					expires_at TIMESTAMP WITH TIME ZONE NOT NULL
				)
				""");
		directory.execute("""
				CREATE UNIQUE INDEX IF NOT EXISTS idx_provider_account_activation_provider
				ON provider_account_activation(provider_id)
				""");
		databases.shards().values().forEach(this::initializeAccountShard);
	}

	private void initializeAccountShard(JdbcTemplate shard) {
		shard.execute("""
				CREATE TABLE IF NOT EXISTS provider_account (
					provider_id VARCHAR(36) PRIMARY KEY,
					email VARCHAR(320) NOT NULL,
					phone VARCHAR(32) NOT NULL,
					country_code CHAR(2) NOT NULL,
					company_name VARCHAR(200) NOT NULL,
					address VARCHAR(500) NOT NULL,
					role VARCHAR(50) NOT NULL,
					auth_method VARCHAR(20) NOT NULL,
					password_hash VARCHAR(255),
					sso_provider VARCHAR(20),
					sso_subject VARCHAR(255),
					sso_email TEXT,
					sso_display_name TEXT,
					category VARCHAR(100),
					logo_url VARCHAR(2000),
					logo_content BYTEA,
					logo_content_type VARCHAR(50),
					created_at TIMESTAMP WITH TIME ZONE NOT NULL
				)
				""");
		shard.execute("ALTER TABLE provider_account ADD COLUMN IF NOT EXISTS category VARCHAR(100)");
		shard.execute("ALTER TABLE provider_account ADD COLUMN IF NOT EXISTS logo_url VARCHAR(2000)");
		shard.execute("ALTER TABLE provider_account ADD COLUMN IF NOT EXISTS logo_version VARCHAR(100)");

		shard.execute("ALTER TABLE provider_account ADD COLUMN IF NOT EXISTS logo_content BYTEA");
		shard.execute("ALTER TABLE provider_account ADD COLUMN IF NOT EXISTS logo_content_type VARCHAR(50)");
		shard.execute("UPDATE provider_account SET logo_version = '1' WHERE logo_content IS NOT NULL AND logo_version IS NULL");
	}
}
