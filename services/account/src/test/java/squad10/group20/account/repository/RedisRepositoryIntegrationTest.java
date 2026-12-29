package squad10.group20.account.repository;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.util.UUID;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;

@Tag("redis-integration")
@EnabledIfSystemProperty(named = "redis.integration", matches = "true")
@SpringBootTest(classes = RedisRepositoryIntegrationTest.TestApplication.class)
class RedisRepositoryIntegrationTest {
	@Autowired
	private RedisLoginSecurityRepository loginSecurity;

	@Autowired
	private RedisRefreshSessionRepository refreshSessions;

	@Autowired
	private StringRedisTemplate redis;

	@Test
	void persistsLockoutAndRevocationInRedis() {
		String providerId = UUID.randomUUID().toString();
		String tokenId = UUID.randomUUID().toString();

		assertFalse(loginSecurity.isLocked(providerId));
		for (int attempt = 1; attempt < 5; attempt++) {
			assertFalse(loginSecurity.recordFailure(
					providerId, Duration.ofMinutes(1), Duration.ofMinutes(5)));
		}
		assertTrue(loginSecurity.recordFailure(
				providerId, Duration.ofMinutes(1), Duration.ofMinutes(5)));
		assertTrue(loginSecurity.isLocked(providerId));

		loginSecurity.revokeAccessToken(tokenId, Duration.ofMinutes(1));
		assertTrue(loginSecurity.isAccessTokenRevoked(tokenId));

		loginSecurity.clearFailures(providerId);
		redis.delete("account:revoked-access:" + tokenId);
		assertFalse(loginSecurity.isLocked(providerId));
	}

	@Test
	void locksOnFiveFailuresWithinAnyWindowNotOnlyFromTheFirstOne() throws InterruptedException {
		String providerId = UUID.randomUUID().toString();
		Duration window = Duration.ofSeconds(2);

		assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMinutes(5)));
		Thread.sleep(1500);
		for (int attempt = 0; attempt < 3; attempt++) {
			assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMinutes(5)));
		}
		Thread.sleep(700); // the first failure is now outside the window, the last three are inside
		assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMinutes(5)));
		assertTrue(loginSecurity.recordFailure(providerId, window, Duration.ofMinutes(5)));
		assertTrue(loginSecurity.isLocked(providerId));

		loginSecurity.clearFailures(providerId);
	}

	@Test
	void doesNotLockWhenFiveFailuresAreSpreadWiderThanTheWindow() throws InterruptedException {
		String providerId = UUID.randomUUID().toString();
		Duration window = Duration.ofSeconds(1);

		assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMinutes(5)));
		for (int attempt = 0; attempt < 5; attempt++) {
			Thread.sleep(300); // never idle for a whole window, and never five failures inside one
			assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMinutes(5)));
		}
		assertFalse(loginSecurity.isLocked(providerId));

		loginSecurity.clearFailures(providerId);
	}

	@Test
	void startsCountingAgainAfterALockAndUnlocksByItself() throws InterruptedException {
		String providerId = UUID.randomUUID().toString();
		Duration window = Duration.ofMinutes(1);

		for (int attempt = 1; attempt < 5; attempt++) {
			assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMillis(500)));
		}
		assertTrue(loginSecurity.recordFailure(providerId, window, Duration.ofMillis(500)));
		Thread.sleep(800);
		assertFalse(loginSecurity.isLocked(providerId));
		assertFalse(loginSecurity.recordFailure(providerId, window, Duration.ofMillis(500)));

		loginSecurity.clearFailures(providerId);
	}

	@Test
	void limitsActivationResendsPerNormalizedEmail() {
		String email = UUID.randomUUID() + "@example.com";

		assertTrue(loginSecurity.allowActivationResend(email, 3, Duration.ofHours(1)));
		assertTrue(loginSecurity.allowActivationResend(email, 3, Duration.ofHours(1)));
		assertTrue(loginSecurity.allowActivationResend(email, 3, Duration.ofHours(1)));
		assertFalse(loginSecurity.allowActivationResend(email, 3, Duration.ofHours(1)));
		assertTrue(loginSecurity.allowActivationResend(
				"other-" + email, 3, Duration.ofHours(1)));
	}

	@Test
	void persistsAndAtomicallyRotatesRefreshSessions() {
		String oldToken = UUID.randomUUID().toString();
		String newToken = UUID.randomUUID().toString();
		String providerId = UUID.randomUUID().toString();

		refreshSessions.create(oldToken, providerId, Duration.ofMinutes(5));
		assertEquals(providerId, refreshSessions.findOwner(oldToken).orElseThrow());
		assertTrue(refreshSessions.rotate(oldToken, newToken, providerId, Duration.ofMinutes(5)));
		assertFalse(refreshSessions.rotate(oldToken, UUID.randomUUID().toString(),
				providerId, Duration.ofMinutes(5)));
		assertTrue(refreshSessions.findOwner(oldToken).isEmpty());
		assertEquals(providerId, refreshSessions.findOwner(newToken).orElseThrow());

		refreshSessions.delete(newToken);
		assertTrue(refreshSessions.findOwner(newToken).isEmpty());
	}

	@SpringBootConfiguration
	static class TestApplication {
		@Bean
		LettuceConnectionFactory redisConnectionFactory() {
			return new LettuceConnectionFactory("localhost", Integer.getInteger("redis.integration.port", 6379));
		}

		@Bean
		StringRedisTemplate stringRedisTemplate(RedisConnectionFactory connectionFactory) {
			return new StringRedisTemplate(connectionFactory);
		}

		@Bean
		RedisLoginSecurityRepository redisLoginSecurityRepository(StringRedisTemplate redis) {
			return new RedisLoginSecurityRepository(redis);
		}

		@Bean
		RedisRefreshSessionRepository redisRefreshSessionRepository(StringRedisTemplate redis) {
			return new RedisRefreshSessionRepository(redis);
		}
	}
}
