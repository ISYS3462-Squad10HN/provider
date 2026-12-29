package squad10.group20.subscription.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import squad10.group20.subscription.model.Payment;
import squad10.group20.subscription.repository.SubscriptionRepository;

/** Looks up unfinished payments, for people who paid and closed the page before coming back to the web app. */
@Component
class UnfinishedPayments {
	private static final Logger log = LoggerFactory.getLogger(UnfinishedPayments.class);

	private final SubscriptionRepository repository;
	private final SubscriptionService service;

	UnfinishedPayments(SubscriptionRepository repository, SubscriptionService service) {
		this.repository = repository;
		this.service = service;
	}

	@Scheduled(fixedDelayString = "${subscription.check-every}", initialDelayString = "${subscription.check-every}")
	void check() {
		for (Payment payment : repository.findUnfinished()) {
			try {
				service.confirm(payment);
			} catch (PaymentsUnavailableException exception) {
				log.warn("Can't look up unfinished payments, trying again later: {}", exception.getMessage());
				return;
			} catch (RuntimeException exception) {
				// One payment with a problem must not stop the others.
				log.error("Can't confirm payment {}", payment.id(), exception);
			}
		}
	}
}
