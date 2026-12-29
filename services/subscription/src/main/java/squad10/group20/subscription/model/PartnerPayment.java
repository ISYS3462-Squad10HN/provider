package squad10.group20.subscription.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PartnerPayment(UUID id, Instant paidAt, Instant periodStart, Instant periodEnd, BigDecimal amount,
		String currency, String status, String receiptUrl) {
}
