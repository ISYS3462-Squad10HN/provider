package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import squad10.group20.account.config.AccountProperties;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

class LoginCircuitBreakersTest {
	@Test
	void opensFastFailsAndAllowsOneRecoveryProbe() {
		AccountProperties properties = new AccountProperties();
		MutableClock clock = new MutableClock();
		LoginCircuitBreakers breakers = new LoginCircuitBreakers(properties, clock);

		for (int failure = 0; failure < properties.getCircuitBreaker().getFailureThreshold(); failure++) {
			assertThrows(AccountUnavailableException.class, () -> breakers.call(
					"shard-0",
					() -> {
						throw new DataAccessResourceFailureException("database unavailable");
					}));
		}
		assertThrows(CircuitOpenException.class, () -> breakers.call("shard-0", () -> "unreachable"));

		clock.advance(properties.getCircuitBreaker().getOpenDuration());
		assertEquals("recovered", breakers.call("shard-0", () -> "recovered"));
		assertEquals("healthy", breakers.call("shard-0", () -> "healthy"));
	}

	@Test
	void anEarlierSuccessDoesNotCloseAnOpenCircuit() {
		AccountProperties properties = new AccountProperties();
		properties.getCircuitBreaker().setFailureThreshold(1);
		MutableClock clock = new MutableClock();
		LoginCircuitBreakers breakers = new LoginCircuitBreakers(properties, clock);

		// The outer call started first, but another request fails and opens the circuit before it returns.
		assertEquals("earlier result", breakers.call("shard-0", () -> {
			assertThrows(AccountUnavailableException.class, () -> breakers.call("shard-0", () -> {
				throw new DataAccessResourceFailureException("database unavailable");
			}));
			return "earlier result";
		}));

		assertThrows(CircuitOpenException.class, () -> breakers.call("shard-0", () -> "unreachable"));
		assertEquals("healthy", breakers.call("shard-1", () -> "healthy"));
		clock.advance(properties.getCircuitBreaker().getOpenDuration());
		assertEquals("recovered", breakers.call("shard-0", () -> {
			assertThrows(CircuitOpenException.class, () -> breakers.call("shard-0", () -> "second probe"));
			return "recovered";
		}));
	}

	private static final class MutableClock extends Clock {
		private final AtomicReference<Instant> instant = new AtomicReference<>(Instant.parse("2026-01-01T00:00:00Z"));

		void advance(Duration duration) {
			instant.updateAndGet(current -> current.plus(duration));
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return instant.get();
		}
	}
}
