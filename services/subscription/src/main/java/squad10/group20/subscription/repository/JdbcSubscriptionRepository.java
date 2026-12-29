package squad10.group20.subscription.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import squad10.group20.subscription.model.Payment;
import squad10.group20.subscription.model.Subscription;

@Repository
class JdbcSubscriptionRepository implements SubscriptionRepository {
	private static final String SUBSCRIPTION = "SELECT subscription_id, started_on, valid_until FROM pms_subscription ";
	private static final String PAYMENT = """
			SELECT p.* FROM pms_subscription_payment p JOIN pms_subscription s USING (subscription_id)
			""";

	private final JdbcClient db;

	JdbcSubscriptionRepository(JdbcClient db) {
		this.db = db;
	}

	@Override
	public Optional<Subscription> find(String providerId) {
		return db.sql(SUBSCRIPTION + "WHERE provider_id = ?").param(providerId)
				.query(JdbcSubscriptionRepository::subscription).optional();
	}

	@Override
	public Subscription lock(String providerId) {
		db.sql("INSERT INTO pms_subscription (subscription_id, provider_id) VALUES (?, ?) ON CONFLICT DO NOTHING")
				.params(UUID.randomUUID(), providerId).update();
		return db.sql(SUBSCRIPTION + "WHERE provider_id = ? FOR UPDATE").param(providerId)
				.query(JdbcSubscriptionRepository::subscription).single();
	}

	@Override
	public Subscription lock(UUID subscriptionId) {
		return db.sql(SUBSCRIPTION + "WHERE subscription_id = ? FOR UPDATE").param(subscriptionId)
				.query(JdbcSubscriptionRepository::subscription).single();
	}

	@Override
	public void extend(UUID subscriptionId, LocalDate startedOn, LocalDate validUntil) {
		db.sql("UPDATE pms_subscription SET started_on = ?, valid_until = ? WHERE subscription_id = ?")
				.params(startedOn, validUntil, subscriptionId).update();
	}

	@Override
	public Payment addPayment(UUID subscriptionId, long amountMinor, String currency, Instant createdAt) {
		return db.sql("""
				INSERT INTO pms_subscription_payment
				    (subscription_payment_id, subscription_id, status, amount_minor, currency, created_at)
				VALUES (?, ?, 'OPEN', ?, ?, ?) RETURNING *
				""").params(UUID.randomUUID(), subscriptionId, amountMinor, currency, Timestamp.from(createdAt))
				.query(JdbcSubscriptionRepository::payment).single();
	}

	@Override
	public Optional<Payment> findPayment(UUID paymentId) {
		return db.sql(PAYMENT + "WHERE p.subscription_payment_id = ?").param(paymentId)
				.query(JdbcSubscriptionRepository::payment).optional();
	}

	@Override
	public Optional<Payment> findPayment(String providerId, String sessionId) {
		return db.sql(PAYMENT + "WHERE s.provider_id = ? AND p.external_payment_reference = ?")
				.params(providerId, sessionId).query(JdbcSubscriptionRepository::payment).optional();
	}

	@Override
	public Optional<Payment> findUnfinished(UUID subscriptionId) {
		return db.sql(PAYMENT + "WHERE p.subscription_id = ? AND p.status IN ('OPEN', 'CONFIRMING')")
				.param(subscriptionId).query(JdbcSubscriptionRepository::payment).optional();
	}

	@Override
	public List<Payment> findUnfinished() {
		return db.sql(PAYMENT + "WHERE p.status IN ('OPEN', 'CONFIRMING') ORDER BY p.created_at")
				.query(JdbcSubscriptionRepository::payment).list();
	}

	@Override
	public List<Payment> findPaid(String providerId) {
		return db.sql(PAYMENT + "WHERE s.provider_id = ? AND p.status = 'PAID' ORDER BY p.period_start DESC")
				.param(providerId).query(JdbcSubscriptionRepository::payment).list();
	}

	@Override
	public boolean saveSession(UUID paymentId, String sessionId, String checkoutUrl) {
		return db.sql("""
				UPDATE pms_subscription_payment SET external_payment_reference = ?, checkout_url = ?
				WHERE subscription_payment_id = ? AND status = 'OPEN'
				""").params(sessionId, checkoutUrl, paymentId).update() == 1;
	}

	@Override
	public void markConfirming(UUID paymentId) {
		db.sql("UPDATE pms_subscription_payment SET status = 'CONFIRMING' WHERE subscription_payment_id = ?")
				.param(paymentId).update();
	}

	@Override
	public void markPaid(UUID paymentId, Instant paidAt, LocalDate periodStart, LocalDate periodEnd,
			String receiptUrl) {
		db.sql("""
				UPDATE pms_subscription_payment
				SET status = 'PAID', paid_at = ?, period_start = ?, period_end = ?, receipt_url = ?
				WHERE subscription_payment_id = ?
				""").params(Timestamp.from(paidAt), periodStart, periodEnd, receiptUrl, paymentId).update();
	}

	@Override
	public void close(UUID paymentId) {
		db.sql("UPDATE pms_subscription_payment SET status = 'CLOSED' WHERE subscription_payment_id = ?")
				.param(paymentId).update();
	}

	@Override
	public void closeUnopened(UUID paymentId) {
		db.sql("""
				UPDATE pms_subscription_payment SET status = 'CLOSED'
				WHERE subscription_payment_id = ? AND status = 'OPEN' AND external_payment_reference IS NULL
				""").param(paymentId).update();
	}

	private static Subscription subscription(ResultSet row, int index) throws SQLException {
		return new Subscription(row.getObject("subscription_id", UUID.class),
				row.getObject("started_on", LocalDate.class), row.getObject("valid_until", LocalDate.class));
	}

	private static Payment payment(ResultSet row, int index) throws SQLException {
		Timestamp paidAt = row.getTimestamp("paid_at");
		return new Payment(row.getObject("subscription_payment_id", UUID.class),
				row.getObject("subscription_id", UUID.class), Payment.Status.valueOf(row.getString("status")),
				row.getLong("amount_minor"), row.getString("currency"), row.getString("external_payment_reference"),
				row.getString("checkout_url"), row.getString("receipt_url"),
				row.getObject("period_start", LocalDate.class), row.getObject("period_end", LocalDate.class),
				row.getTimestamp("created_at").toInstant(), paidAt == null ? null : paidAt.toInstant());
	}
}
