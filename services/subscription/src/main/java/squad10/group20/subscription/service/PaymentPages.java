package squad10.group20.subscription.service;

import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.stripe.StripeClient;
import com.stripe.exception.InvalidRequestException;
import com.stripe.exception.StripeException;
import com.stripe.model.Charge;
import com.stripe.model.PaymentIntent;
import com.stripe.model.checkout.Session;
import com.stripe.net.RequestOptions;
import com.stripe.param.checkout.SessionCreateParams;
import com.stripe.param.checkout.SessionCreateParams.LineItem;
import com.stripe.param.checkout.SessionCreateParams.LineItem.PriceData;
import com.stripe.param.checkout.SessionRetrieveParams;

import squad10.group20.subscription.config.SubscriptionSettings;
import squad10.group20.subscription.model.Payment;

/** Stripe's hosted payment pages, test mode only. The only class that talks to Stripe. */
@Component
class PaymentPages {
	/** How long a page stays open. Stripe allows 30 minutes to 24 hours. */
	static final Duration OPEN_FOR = Duration.ofHours(1);
	private static final String LATEST_CHARGE = "payment_intent.latest_charge";

	/** What Stripe says about a page. {@code paidAt} and {@code receiptUrl} only when it is paid. */
	record Page(State state, String sessionId, String url, Instant paidAt, String receiptUrl) {
	}

	enum State {
		OPEN, CONFIRMING, PAID, CLOSED
	}

	private final StripeClient stripe;
	private final String webUrl;

	PaymentPages(SubscriptionSettings settings) {
		String key = settings.stripe().secretKey();
		if (key == null || key.isBlank()) {
			stripe = null;
		} else if (key.matches("(sk|rk)_test_\\w+")) {
			stripe = StripeClient.builder().setApiKey(key).setApiBase(settings.stripe().apiBase())
					// Two tries fit in the gateway's 30 seconds.
					.setConnectTimeout(3_000).setReadTimeout(8_000).setMaxNetworkRetries(1).build();
		} else {
			throw new IllegalStateException("STRIPE_SECRET_KEY must be a test key (sk_test_ or rk_test_)");
		}
		webUrl = settings.webUrl().replaceAll("/+$", "");
	}

	/** Opens the page for a payment. Asking again for the same payment gives the same page. */
	Page open(Payment payment) {
		var price = PriceData.builder().setCurrency(payment.currency().toLowerCase())
				.setUnitAmount(payment.amountMinor())
				.setProductData(PriceData.ProductData.builder().setName("Partner network, one year").build());
		var params = SessionCreateParams.builder().setMode(SessionCreateParams.Mode.PAYMENT)
				// Cards are confirmed at once; other ways to pay can take days.
				.addAllowedPaymentMethodType(SessionCreateParams.AllowedPaymentMethodType.CARD)
				.addLineItem(LineItem.builder().setQuantity(1L).setPriceData(price.build()).build())
				.setClientReferenceId(payment.id().toString())
				.setExpiresAt(payment.createdAt().plus(OPEN_FOR).getEpochSecond())
				.setSuccessUrl(webUrl + "/subscription/return?session_id={CHECKOUT_SESSION_ID}")
				.setCancelUrl(webUrl + "/subscription/return?result=cancelled").build();
		var options = RequestOptions.builder().setIdempotencyKey("partner-network-" + payment.id()).build();
		try {
			return page(payment, client().v1().checkout().sessions().create(params, options));
		} catch (StripeException exception) {
			throw new PaymentsUnavailableException(exception);
		}
	}

	/** Looks a payment's page up. Empty when Stripe doesn't know it. */
	Optional<Page> find(Payment payment) {
		var params = SessionRetrieveParams.builder().addExpand(LATEST_CHARGE).build();
		try {
			return Optional.of(page(payment, client().v1().checkout().sessions().retrieve(payment.sessionId(), params)));
		} catch (InvalidRequestException exception) {
			if ("resource_missing".equals(exception.getCode())) {
				return Optional.empty();
			}
			throw new PaymentsUnavailableException(exception);
		} catch (StripeException exception) {
			throw new PaymentsUnavailableException(exception);
		}
	}

	private static Page page(Payment payment, Session session) {
		if (!payment.id().toString().equals(session.getClientReferenceId())
				|| !Objects.equals(payment.amountMinor(), session.getAmountTotal())
				|| !payment.currency().equalsIgnoreCase(session.getCurrency())) {
			throw new IllegalStateException("Stripe's session doesn't match payment " + payment.id());
		}
		State state = switch (session.getStatus()) {
			case "complete" -> "paid".equals(session.getPaymentStatus()) ? State.PAID : State.CONFIRMING;
			case "expired" -> State.CLOSED;
			default -> State.OPEN;
		};
		Charge charge = state == State.PAID ? charge(session.getPaymentIntentObject()) : null;
		return new Page(state, session.getId(), session.getUrl(),
				charge == null || charge.getCreated() == null ? null : Instant.ofEpochSecond(charge.getCreated()),
				charge == null ? null : charge.getReceiptUrl());
	}

	private static Charge charge(PaymentIntent intent) {
		return intent == null ? null : intent.getLatestChargeObject();
	}

	private StripeClient client() {
		if (stripe == null) {
			throw new PaymentsUnavailableException("STRIPE_SECRET_KEY isn't set");
		}
		return stripe;
	}
}
