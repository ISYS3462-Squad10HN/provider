package squad10.group20.subscription.model;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One payment for one year. The session, address and receipt are Stripe's; the period is known once it is paid. */
public record Payment(UUID id, UUID subscriptionId, Status status, long amountMinor, String currency,
		String sessionId, String checkoutUrl, String receiptUrl, LocalDate periodStart, LocalDate periodEnd,
		Instant createdAt, Instant paidAt) {
	public enum Status {
		/** The payment page is open, nothing is paid. */
		OPEN,
		/** The page was completed, but Stripe hasn't confirmed the money yet. */
		CONFIRMING,
		PAID,
		/** The page has closed without a payment. */
		CLOSED
	}

	public boolean isUnfinished() {
		return status == Status.OPEN || status == Status.CONFIRMING;
	}
}
