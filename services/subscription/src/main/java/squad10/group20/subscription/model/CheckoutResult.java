package squad10.group20.subscription.model;

import java.math.BigDecimal;
import java.time.Instant;

public record CheckoutResult(Status status, BigDecimal amount, String currency, Instant validUntil) {
	public enum Status {
		PAID, PENDING, CANCELLED
	}
}
