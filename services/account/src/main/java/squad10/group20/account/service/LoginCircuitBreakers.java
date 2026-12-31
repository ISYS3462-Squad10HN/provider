package squad10.group20.account.service;

import squad10.group20.account.config.AccountProperties;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.stereotype.Component;

@Component
public class LoginCircuitBreakers {
	private final ConcurrentHashMap<String, Breaker> breakers = new ConcurrentHashMap<>();
	private final int failureThreshold;
	private final Duration openDuration;
	private final Clock clock;

	@Autowired
	public LoginCircuitBreakers(AccountProperties properties) {
		this(properties, Clock.systemUTC());
	}

	LoginCircuitBreakers(AccountProperties properties, Clock clock) {
		this.failureThreshold = properties.getCircuitBreaker().getFailureThreshold();
		this.openDuration = properties.getCircuitBreaker().getOpenDuration();
		this.clock = clock;
		if (failureThreshold < 1 || openDuration.isNegative() || openDuration.isZero()) {
			throw new IllegalArgumentException("Invalid login circuit-breaker configuration");
		}
	}

	public <T> T call(String destination, Supplier<T> operation) {
		Breaker breaker = breakers.computeIfAbsent(destination, ignored -> new Breaker());
		long generation = breaker.acquire(clock.instant());
		try {
			T result = operation.get();
			breaker.succeed(generation);
			return result;
		} catch (RuntimeException exception) {
			if (isUnavailable(exception)) {
				breaker.fail(generation, clock.instant(), failureThreshold, openDuration);
				throw new AccountUnavailableException("Login destination is temporarily unavailable", exception);
			}
			breaker.succeed(generation);
			throw exception;
		} catch (Error error) {
			// Without this a check that ends in an Error would never be followed by another one.
			breaker.fail(generation, clock.instant(), failureThreshold, openDuration);
			throw error;
		}
	}

	private boolean isUnavailable(RuntimeException exception) {
		return exception instanceof CannotGetJdbcConnectionException
				|| exception instanceof DataAccessResourceFailureException
				|| exception instanceof TransientDataAccessResourceException
				|| exception instanceof QueryTimeoutException;
	}

	private static final class Breaker {
		private int failures;
		private Instant openUntil;
		private boolean probeInFlight;
		private long generation;

		synchronized long acquire(Instant now) {
			if (openUntil == null) {
				return generation;
			}
			if (now.isBefore(openUntil)) {
				throw new CircuitOpenException("Login destination is temporarily unavailable");
			}
			if (probeInFlight) {
				throw new CircuitOpenException("Login destination recovery is being checked");
			}
			probeInFlight = true;
			return generation;
		}

		synchronized void succeed(long attemptGeneration) {
			if (attemptGeneration != generation) {
				return;
			}
			failures = 0;
			openUntil = null;
			probeInFlight = false;
		}

		synchronized void fail(long attemptGeneration, Instant now, int threshold, Duration duration) {
			if (attemptGeneration != generation) {
				return;
			}
			probeInFlight = false;
			if (openUntil != null || ++failures >= threshold) {
				generation++;
				openUntil = now.plus(duration);
			}
		}
	}
}
