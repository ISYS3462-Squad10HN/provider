package squad10.group20.subscription.service;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import squad10.group20.subscription.model.CheckoutResult;
import squad10.group20.subscription.model.CheckoutStart;
import squad10.group20.subscription.model.PartnerNetwork;
import squad10.group20.subscription.model.PartnerPayment;
import squad10.group20.subscription.model.Payment;
import squad10.group20.subscription.model.Subscription;
import squad10.group20.subscription.repository.SubscriptionRepository;

/**
 * The yearly Partner network subscription (PP-PMS-S01). A year is only added by {@link #confirm}, which asks Stripe
 * and can safely run any number of times for the same payment.
 */
@Service
public class SubscriptionService {
	static final long FEE_MINOR = 20_000;
	static final String CURRENCY = "USD";
	/** Renewing opens this long before the last paid day. */
	static final int RENEWAL_DAYS = 30;
	/** Our branches are in Japan and South Korea, which share this time. */
	static final ZoneOffset MARKET_TIME = ZoneOffset.ofHours(9);
	/** A payment without a page after this long was interrupted. Its page, if any, was never given to anyone. */
	private static final Duration OPENING_TIME = Duration.ofMinutes(10);
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMM uuuu", Locale.UK);

	private final SubscriptionRepository repository;
	private final PaymentPages pages;
	private final TransactionTemplate transaction;
	private final Clock clock;

	SubscriptionService(SubscriptionRepository repository, PaymentPages pages, TransactionTemplate transaction,
			Clock clock) {
		this.repository = repository;
		this.pages = pages;
		this.transaction = transaction;
		this.clock = clock;
	}

	public PartnerNetwork partnerNetwork(String providerId) {
		Subscription subscription = repository.find(providerId).orElse(new Subscription(null, null, null));
		boolean active = subscription.isActiveOn(today());
		boolean confirming = subscription.id() != null && repository.findUnfinished(subscription.id())
				.filter(payment -> payment.status() == Payment.Status.CONFIRMING).isPresent();
		PartnerNetwork.Status status = confirming ? PartnerNetwork.Status.PROCESSING
				: active ? PartnerNetwork.Status.ACTIVE
				: subscription.validUntil() != null ? PartnerNetwork.Status.EXPIRED : PartnerNetwork.Status.NONE;
		return new PartnerNetwork(status, active, noon(subscription.startedOn()), noon(subscription.validUntil()),
				major(FEE_MINOR), CURRENCY, active ? noon(renewFrom(subscription)) : null);
	}

	public List<PartnerPayment> payments(String providerId) {
		return repository.findPaid(providerId).stream()
				.map(payment -> new PartnerPayment(payment.id(), payment.paidAt(), noon(payment.periodStart()),
						noon(payment.periodEnd()), major(payment.amountMinor()), payment.currency(),
						payment.status().name(), payment.receiptUrl()))
				.toList();
	}

	/** Gives the page to pay on. While one is open it is the only one, however often this is called. */
	public CheckoutStart startCheckout(String providerId) {
		Payment payment = transaction.execute(status -> unfinishedOrNew(providerId));
		if (payment.sessionId() == null) {
			return new CheckoutStart(openPage(payment));
		}
		return switch (confirm(payment).status()) {
			case OPEN -> new CheckoutStart(payment.checkoutUrl());
			case CONFIRMING -> throw new SubscriptionConflictException("Your last payment is still being confirmed.");
			case PAID -> throw new SubscriptionConflictException("Your payment went through. Reload the page.");
			case CLOSED -> new CheckoutStart(openPage(transaction.execute(status -> unfinishedOrNew(providerId))));
		};
	}

	/** How a payment ended. Empty when this provider has no such payment. */
	public Optional<CheckoutResult> checkoutResult(String providerId, String sessionId) {
		return repository.findPayment(providerId, sessionId).map(this::confirm).map(payment -> {
			CheckoutResult.Status status = switch (payment.status()) {
				case OPEN, CONFIRMING -> CheckoutResult.Status.PENDING;
				case PAID -> CheckoutResult.Status.PAID;
				case CLOSED -> CheckoutResult.Status.CANCELLED;
			};
			return new CheckoutResult(status, major(payment.amountMinor()), payment.currency(),
					noon(payment.periodEnd()));
		});
	}

	/** Asks Stripe about an unfinished payment and saves the answer. The first time it is paid, it adds the year. */
	Payment confirm(Payment payment) {
		if (!payment.isUnfinished()) {
			return payment;
		}
		if (payment.sessionId() == null) {
			if (wasInterrupted(payment)) {
				repository.closeUnopened(payment.id());
			}
			return payment;
		}
		Optional<PaymentPages.Page> page = pages.find(payment);
		return transaction.execute(status -> {
			Subscription subscription = repository.lock(payment.subscriptionId());
			Payment current = repository.findPayment(payment.id()).orElseThrow();
			if (!current.isUnfinished()) {
				return current;
			}
			switch (page.map(PaymentPages.Page::state).orElse(PaymentPages.State.CLOSED)) {
				case OPEN -> {
				}
				case CONFIRMING -> repository.markConfirming(current.id());
				case CLOSED -> repository.close(current.id());
				case PAID -> addYear(subscription, current, page.orElseThrow());
			}
			return repository.findPayment(payment.id()).orElseThrow();
		});
	}

	private void addYear(Subscription subscription, Payment payment, PaymentPages.Page page) {
		Instant paidAt = page.paidAt() == null ? clock.instant() : page.paidAt();
		LocalDate paidOn = LocalDate.ofInstant(paidAt, MARKET_TIME);
		// Renewing early loses no days: the new year starts when the current one ends.
		boolean renewal = subscription.isActiveOn(paidOn);
		LocalDate start = renewal ? subscription.validUntil().plusDays(1) : paidOn;
		LocalDate end = start.plusYears(1).minusDays(1);
		repository.markPaid(payment.id(), paidAt, start, end, page.receiptUrl());
		repository.extend(subscription.id(), renewal ? subscription.startedOn() : start, end);
	}

	private Payment unfinishedOrNew(String providerId) {
		Subscription subscription = repository.lock(providerId);
		Optional<Payment> unfinished = repository.findUnfinished(subscription.id());
		if (unfinished.isPresent() && !wasInterrupted(unfinished.get())) {
			return unfinished.get();
		}
		unfinished.ifPresent(payment -> repository.closeUnopened(payment.id()));
		if (subscription.isActiveOn(today()) && today().isBefore(renewFrom(subscription))) {
			throw new SubscriptionConflictException(
					"You can renew from " + DAY.format(renewFrom(subscription)) + ".");
		}
		return repository.addPayment(subscription.id(), FEE_MINOR, CURRENCY, clock.instant());
	}

	private String openPage(Payment payment) {
		PaymentPages.Page page;
		try {
			page = pages.open(payment);
		} catch (RuntimeException exception) {
			// Nobody got an address from this try, so the next one starts clean. A page that another tab opened for
			// the same payment stays open.
			repository.closeUnopened(payment.id());
			throw exception;
		}
		if (!repository.saveSession(payment.id(), page.sessionId(), page.url())) {
			throw new PaymentsUnavailableException("Payment " + payment.id() + " was closed while its page opened");
		}
		return page.url();
	}

	private boolean wasInterrupted(Payment payment) {
		return payment.sessionId() == null && payment.createdAt().plus(OPENING_TIME).isBefore(clock.instant());
	}

	private LocalDate today() {
		return LocalDate.ofInstant(clock.instant(), MARKET_TIME);
	}

	private static LocalDate renewFrom(Subscription subscription) {
		return subscription.validUntil().minusDays(RENEWAL_DAYS);
	}

	private static Instant noon(LocalDate day) {
		return day == null ? null : day.atTime(LocalTime.NOON).toInstant(ZoneOffset.UTC);
	}

	private static BigDecimal major(long minor) {
		return BigDecimal.valueOf(minor, 2);
	}
}
