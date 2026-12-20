package squad10.group20.account.service;

import java.time.Duration;
import java.time.Instant;

public class CountryChangeCooldownException extends RuntimeException {
	private final Instant nextAllowedAt;

	public CountryChangeCooldownException(Instant nextAllowedAt) {
		super("Country of residence can only be changed once every two months");
		this.nextAllowedAt = nextAllowedAt;
	}

	public long retryAfterSeconds() {
		return Math.max(1, Duration.between(Instant.now(), nextAllowedAt).getSeconds());
	}
}
