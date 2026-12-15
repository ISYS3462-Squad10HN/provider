package squad10.group20.account.repository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Repository;

@Repository
public class RedisRefreshSessionRepository implements RefreshSessionRepository {
	private static final String PREFIX = "account:refresh:";
	private static final DefaultRedisScript<Long> ROTATE_SCRIPT = new DefaultRedisScript<>("""
			local owner = redis.call('GET', KEYS[1])
			if owner == ARGV[1] then
			  redis.call('DEL', KEYS[1])
			  redis.call('SET', KEYS[2], ARGV[1], 'EX', ARGV[2])
			  return 1
			end
			return 0
			""", Long.class);

	private final StringRedisTemplate redis;

	public RedisRefreshSessionRepository(StringRedisTemplate redis) {
		this.redis = redis;
	}

	@Override
	public void create(String token, String providerId, Duration ttl) {
		redis.opsForValue().set(key(token), providerId, ttl);
	}

	@Override
	public Optional<String> findOwner(String token) {
		return Optional.ofNullable(redis.opsForValue().get(key(token)));
	}

	@Override
	public void delete(String token) {
		redis.delete(key(token));
	}

	@Override
	public boolean rotate(String oldToken, String newToken, String providerId, Duration ttl) {
		Long rotated = redis.execute(
				ROTATE_SCRIPT,
				List.of(key(oldToken), key(newToken)),
				providerId,
				Long.toString(ttl.getSeconds()));
		return Long.valueOf(1).equals(rotated);
	}

	private static String key(String token) {
		try {
			byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
			return PREFIX + HexFormat.of().formatHex(digest);
		} catch (NoSuchAlgorithmException exception) {
			throw new IllegalStateException("SHA-256 is required by the Java runtime", exception);
		}
	}
}
