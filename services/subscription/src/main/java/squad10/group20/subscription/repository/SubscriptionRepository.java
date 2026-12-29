package squad10.group20.subscription.repository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import squad10.group20.subscription.model.Payment;
import squad10.group20.subscription.model.Subscription;

public interface SubscriptionRepository {
	Optional<Subscription> find(String providerId);

	/** The provider's subscription, created when missing and locked until the transaction ends. */
	Subscription lock(String providerId);

	/** Locked until the transaction ends. */
	Subscription lock(UUID subscriptionId);

	void extend(UUID subscriptionId, LocalDate startedOn, LocalDate validUntil);

	Payment addPayment(UUID subscriptionId, long amountMinor, String currency, Instant createdAt);

	Optional<Payment> findPayment(UUID paymentId);

	/** Only when it belongs to this provider. */
	Optional<Payment> findPayment(String providerId, String sessionId);

	Optional<Payment> findUnfinished(UUID subscriptionId);

	/** Every provider's unfinished payments, oldest first. */
	List<Payment> findUnfinished();

	/** Newest first. */
	List<Payment> findPaid(String providerId);

	/** Keeps the payment page's address; false when the payment is no longer open. */
	boolean saveSession(UUID paymentId, String sessionId, String checkoutUrl);

	void markConfirming(UUID paymentId);

	void markPaid(UUID paymentId, Instant paidAt, LocalDate periodStart, LocalDate periodEnd, String receiptUrl);

	/** The page has closed unpaid. */
	void close(UUID paymentId);

	/** Closes a payment whose page was never given to anyone. Changes nothing once it has one. */
	void closeUnopened(UUID paymentId);
}
