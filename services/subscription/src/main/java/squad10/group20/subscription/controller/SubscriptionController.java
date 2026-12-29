package squad10.group20.subscription.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import squad10.group20.subscription.config.SignedInProvider;
import squad10.group20.subscription.model.CheckoutResult;
import squad10.group20.subscription.model.CheckoutStart;
import squad10.group20.subscription.model.PartnerNetwork;
import squad10.group20.subscription.model.PartnerPayment;
import squad10.group20.subscription.service.SubscriptionService;

@RestController
@RequestMapping("/api/subscriptions")
class SubscriptionController {
	private final SubscriptionService service;

	SubscriptionController(SubscriptionService service) {
		this.service = service;
	}

	@GetMapping("/partner-network")
	PartnerNetwork partnerNetwork(@RequestAttribute(SignedInProvider.ID) String providerId) {
		return service.partnerNetwork(providerId);
	}

	@GetMapping("/partner-network/payments")
	List<PartnerPayment> payments(@RequestAttribute(SignedInProvider.ID) String providerId) {
		return service.payments(providerId);
	}

	@PostMapping("/partner-network/checkout")
	CheckoutStart startCheckout(@RequestAttribute(SignedInProvider.ID) String providerId) {
		return service.startCheckout(providerId);
	}

	@GetMapping("/checkouts/{sessionId}")
	CheckoutResult checkoutResult(@RequestAttribute(SignedInProvider.ID) String providerId,
			@PathVariable String sessionId) {
		return service.checkoutResult(providerId, sessionId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Payment not found."));
	}
}
