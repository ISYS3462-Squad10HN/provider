package squad10.group20.subscription.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import squad10.group20.subscription.config.SubscriptionSettings;
import squad10.group20.subscription.model.Payment;

class PaymentPagesTest {
	@ParameterizedTest
	@ValueSource(strings = { "sk_live_abc123", "rk_live_abc123", "pk_test_abc123", "abc" })
	void onlyStartsWithASecretTestKey(String key) {
		assertThatThrownBy(() -> pages(key)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("test key").hasMessageNotContaining(key);
	}

	@Test
	void withoutAKeyPaymentsAreUnavailable() {
		var payment = new Payment(UUID.randomUUID(), UUID.randomUUID(), Payment.Status.OPEN, 20_000, "USD", null, null,
				null, null, null, Instant.now(), null);

		assertThatThrownBy(() -> pages("").open(payment)).isInstanceOf(PaymentsUnavailableException.class);
	}

	private static PaymentPages pages(String key) {
		return new PaymentPages(new SubscriptionSettings(null, "http://web.test", null,
				new SubscriptionSettings.Stripe(key, "http://stripe.test")));
	}
}
