package squad10.group20.subscription.service;

/** Stripe didn't answer, refused the request, or isn't set up. */
public class PaymentsUnavailableException extends RuntimeException {
	PaymentsUnavailableException(String message) {
		super(message);
	}

	PaymentsUnavailableException(Throwable cause) {
		super(cause.getMessage(), cause);
	}
}
