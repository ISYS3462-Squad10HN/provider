package squad10.group20.subscription.model;

import java.math.BigDecimal;
import java.time.Instant;

/** The subscription as the web app shows it. Days are sent at 12:00 UTC, so every time zone shows the same day. */
public record PartnerNetwork(Status status, boolean active, Instant startedAt, Instant endsAt, BigDecimal annualFee,
		String currency, Instant renewFrom) {
	public enum Status {
		NONE, ACTIVE, EXPIRED, PROCESSING
	}
}
