package squad10.group20.subscription.service;

/** Paying isn't possible now. The message is written for the person at the screen. */
public class SubscriptionConflictException extends RuntimeException {
	SubscriptionConflictException(String message) {
		super(message);
	}
}
