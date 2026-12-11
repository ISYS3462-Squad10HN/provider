package squad10.group20.account.repository;

import squad10.group20.account.model.AccountRoute;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class RedisAccountRouteCache implements AccountRouteCache {
	private static final Logger LOGGER = LoggerFactory.getLogger(RedisAccountRouteCache.class);
	private static final String PREFIX = "account:identifier-route:";
	private static final Duration TTL = Duration.ofMinutes(30);

	private final StringRedisTemplate redis;

	public RedisAccountRouteCache(StringRedisTemplate redis) {
		this.redis = redis;
	}

	@Override
	public Optional<AccountRoute> get(String identifierType, String normalizedIdentifier) {
		String key = key(identifierType, normalizedIdentifier);
		try {
			String value = redis.opsForValue().get(key);
			if (value == null) {
				return Optional.empty();
			}
			int separator = value.indexOf(':');
			if (separator < 1 || separator == value.length() - 1) {
				redis.delete(key);
				return Optional.empty();
			}
			return Optional.of(new AccountRoute(value.substring(separator + 1), value.substring(0, separator)));
		} catch (RedisConnectionFailureException exception) {
			LOGGER.warn("Redis route cache unavailable; using the account directory database");
			return Optional.empty();
		}
	}

	@Override
	public void put(String identifierType, String normalizedIdentifier, AccountRoute route) {
		try {
			redis.opsForValue().set(
					key(identifierType, normalizedIdentifier),
					route.shardId() + ":" + route.providerId(),
					TTL);
		} catch (RedisConnectionFailureException exception) {
			LOGGER.warn("Redis route cache unavailable; account routing remains backed by the directory database");
		}
	}

	@Override
	public void delete(String identifierType, String normalizedIdentifier) {
		try {
			redis.delete(key(identifierType, normalizedIdentifier));
		} catch (RedisConnectionFailureException exception) {
			LOGGER.warn("Could not clear stale Redis account route; directory lookup will be authoritative");
		}
	}

	private static String key(String type, String value) {
		try {
			byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
			return PREFIX + type.toLowerCase(Locale.ROOT) + ":" + HexFormat.of().formatHex(digest);
		} catch (NoSuchAlgorithmException exception) {
			throw new IllegalStateException("SHA-256 is required by the Java runtime", exception);
		}
	}
}
