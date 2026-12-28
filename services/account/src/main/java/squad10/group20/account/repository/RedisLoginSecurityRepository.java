package squad10.group20.account.repository;

import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Repository;

@Repository
public class RedisLoginSecurityRepository implements LoginSecurityRepository {
	private static final String FAILURE_PREFIX = "account:login-failure-times:";
	private static final String LOCK_PREFIX = "account:login-lock:";
	private static final String ACCESS_PREFIX = "account:revoked-access:";
	private static final String ACTIVATION_RESEND_PREFIX = "account:activation-resend:";
	// Keeps the times of the last five failures, so any five within the window lock the account (PP-LOGIN-M02).
	private static final DefaultRedisScript<Long> FAILURE_SCRIPT = new DefaultRedisScript<>("""
			local time = redis.call('TIME')
			local now = time[1] * 1000 + math.floor(time[2] / 1000)
			redis.call('LPUSH', KEYS[1], now)
			redis.call('LTRIM', KEYS[1], 0, 4)
			redis.call('PEXPIRE', KEYS[1], ARGV[1])
			local fifthLast = redis.call('LINDEX', KEYS[1], 4)
			if fifthLast and now - fifthLast <= tonumber(ARGV[1]) then
			  redis.call('SET', KEYS[2], '1', 'PX', ARGV[2])
			  redis.call('DEL', KEYS[1])
			  return 1
			end
			return 0
			""", Long.class);
	private static final DefaultRedisScript<Long> ACTIVATION_RESEND_SCRIPT = new DefaultRedisScript<>("""
			local count = tonumber(redis.call('GET', KEYS[1]) or '0')
			if count >= tonumber(ARGV[1]) then
			  return 0
			end
			count = redis.call('INCR', KEYS[1])
			if count == 1 then
			  redis.call('EXPIRE', KEYS[1], ARGV[2])
			end
			return 1
			""", Long.class);

	private final StringRedisTemplate redis;

	public RedisLoginSecurityRepository(StringRedisTemplate redis) {
		this.redis = redis;
	}

	@Override
	public boolean isLocked(String providerId) {
		return Boolean.TRUE.equals(redis.hasKey(LOCK_PREFIX + providerId));
	}

	@Override
	public boolean recordFailure(String providerId, Duration attemptWindow, Duration lockDuration) {
		Long locked = redis.execute(FAILURE_SCRIPT,
				List.of(FAILURE_PREFIX + providerId, LOCK_PREFIX + providerId),
				Long.toString(attemptWindow.toMillis()),
				Long.toString(lockDuration.toMillis()));
		return Long.valueOf(1).equals(locked);
	}

	@Override
	public boolean allowActivationResend(String normalizedEmail, int limit, Duration window) {
		Long allowed = redis.execute(
				ACTIVATION_RESEND_SCRIPT,
				List.of(ACTIVATION_RESEND_PREFIX + digest(normalizedEmail)),
				Integer.toString(limit),
				Long.toString(window.getSeconds()));
		return Long.valueOf(1).equals(allowed);
	}

	@Override
	public void clearFailures(String providerId) {
		redis.delete(List.of(FAILURE_PREFIX + providerId, LOCK_PREFIX + providerId));
	}

	@Override
	public void revokeAccessToken(String tokenId, Duration ttl) {
		redis.opsForValue().set(ACCESS_PREFIX + tokenId, "1", ttl);
	}

	@Override
	public boolean isAccessTokenRevoked(String tokenId) {
		return Boolean.TRUE.equals(redis.hasKey(ACCESS_PREFIX + tokenId));
	}

	private static String digest(String value) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
					.digest(value.getBytes(StandardCharsets.UTF_8)));
		} catch (NoSuchAlgorithmException exception) {
			throw new IllegalStateException("SHA-256 is required by the Java runtime", exception);
		}
	}

}
