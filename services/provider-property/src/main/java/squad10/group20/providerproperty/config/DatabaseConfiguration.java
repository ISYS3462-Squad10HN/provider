package squad10.group20.providerproperty.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.jdbc.core.JdbcTemplate;

@Configuration
public class DatabaseConfiguration {
    private final String username;
    private final String password;

    public DatabaseConfiguration(@Value("${property.database.username}") String username,
                                 @Value("${property.database.password}") String password) {
        this.username = username;
        this.password = password;
    }

    @Bean(destroyMethod = "close")
    @Primary
    HikariDataSource directoryDataSource(@Value("${property.database.directory}") String url) {
        return database(url, "directory.sql", null);
    }

    @Bean(destroyMethod = "close")
    HikariDataSource jpDataSource(@Value("${property.database.jp}") String url) {
        return database(url, "property.sql", "JPY");
    }

    @Bean(destroyMethod = "close")
    HikariDataSource krDataSource(@Value("${property.database.kr}") String url) {
        return database(url, "property.sql", "KRW");
    }

    private HikariDataSource database(String url, String schema, String currency) {
        HikariDataSource source = new HikariDataSource();
        source.setJdbcUrl(url);
        source.setUsername(username);
        source.setPassword(password);
        source.setMaximumPoolSize(5);
        try {
            new ResourceDatabasePopulator(new ClassPathResource(schema)).execute(source);
            if (currency != null) {
                new JdbcTemplate(source).update("UPDATE property_branch SET currency=? WHERE currency IS NULL", currency);
            }
            return source;
        } catch (RuntimeException exception) {
            source.close();
            throw exception;
        }
    }
}
