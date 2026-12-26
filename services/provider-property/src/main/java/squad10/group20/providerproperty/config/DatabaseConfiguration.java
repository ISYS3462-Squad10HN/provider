package squad10.group20.providerproperty.config;

import com.zaxxer.hikari.HikariDataSource;
import java.nio.charset.StandardCharsets;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.IOException;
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
        // The default is 30 seconds, for every request while a database is down.
        source.setConnectionTimeout(3_000);
        try {
            new ResourceDatabasePopulator(new ClassPathResource(schema)).execute(source);
            if (currency == null) {
                try (var reader = new BufferedReader(new InputStreamReader(
                        new ClassPathResource("markets.tsv").getInputStream(), StandardCharsets.UTF_8))) {
                    var rows = reader.lines().map(line -> line.split("\t", -1)).toList();
                    new JdbcTemplate(source).batchUpdate("""
                            INSERT INTO market(country_code,city_code,name,time_zone) VALUES (?,?,?,?)
                            ON CONFLICT (city_code) DO UPDATE SET country_code=EXCLUDED.country_code,
                            name=EXCLUDED.name,time_zone=EXCLUDED.time_zone
                            """, rows, 500, (statement, row) -> {
                        statement.setString(1, row[0].substring(0, 2));
                        statement.setString(2, row[0]);
                        statement.setString(3, row[1]);
                        statement.setString(4, row[2]);
                    });
                } catch (IOException exception) {
                    throw new IllegalStateException("Cannot load markets.tsv", exception);
                }
            }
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
