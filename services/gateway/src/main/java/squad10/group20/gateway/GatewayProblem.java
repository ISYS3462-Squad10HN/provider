package squad10.group20.gateway;

import java.time.Duration;

import org.springframework.http.HttpStatus;

/** A request the gateway refuses itself. {@link GatewayErrors} turns it into the answer. */
class GatewayProblem extends RuntimeException {
	private final HttpStatus status;
	private final Duration retryAfter;

	GatewayProblem(HttpStatus status, String message) {
		this(status, message, null);
	}

	GatewayProblem(HttpStatus status, String message, Duration retryAfter) {
		super(message, null, false, false);
		this.status = status;
		this.retryAfter = retryAfter;
	}

	HttpStatus status() {
		return status;
	}

	Duration retryAfter() {
		return retryAfter;
	}
}
