package squad10.group20.subscription.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import squad10.group20.subscription.service.PaymentsUnavailableException;
import squad10.group20.subscription.service.SubscriptionConflictException;

/** Every error answer is {@code {"message": "…"}}, as in the API contract. */
@RestControllerAdvice
class SubscriptionErrors {
	private static final Logger log = LoggerFactory.getLogger(SubscriptionErrors.class);

	record Error(String message) {
	}

	@ExceptionHandler
	ResponseEntity<Error> status(ResponseStatusException exception) {
		return answer(HttpStatus.valueOf(exception.getStatusCode().value()), exception.getReason());
	}

	@ExceptionHandler
	ResponseEntity<Error> conflict(SubscriptionConflictException exception) {
		return answer(HttpStatus.CONFLICT, exception.getMessage());
	}

	@ExceptionHandler
	ResponseEntity<Error> stripe(PaymentsUnavailableException exception) {
		log.warn("Stripe unavailable: {}", exception.getMessage());
		return answer(HttpStatus.SERVICE_UNAVAILABLE, "Payments aren't available right now. Try again shortly.");
	}

	@ExceptionHandler({ DataAccessException.class, TransactionException.class })
	ResponseEntity<Error> database(Exception exception) {
		log.error("Database unavailable", exception);
		return answer(HttpStatus.SERVICE_UNAVAILABLE, "Your subscription can't be loaded right now. Try again shortly.");
	}

	@ExceptionHandler
	ResponseEntity<Error> other(Exception exception) {
		if (exception instanceof ErrorResponse refused) {
			HttpStatus status = HttpStatus.valueOf(refused.getStatusCode().value());
			return answer(status, status.getReasonPhrase() + ".");
		}
		log.error("Unexpected error", exception);
		return answer(HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong. Try again shortly.");
	}

	private static ResponseEntity<Error> answer(HttpStatus status, String message) {
		return ResponseEntity.status(status).body(new Error(message));
	}
}
