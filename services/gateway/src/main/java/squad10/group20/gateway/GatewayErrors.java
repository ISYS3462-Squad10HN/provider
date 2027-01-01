package squad10.group20.gateway;

import java.io.IOException;
import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.URI;
import java.net.UnknownHostException;
import java.time.Duration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.webflux.error.ErrorWebExceptionHandler;
import org.springframework.cloud.gateway.support.ServiceUnavailableException;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebExchange;

import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

/**
 * Every answer the gateway makes itself, in the same problem format as the services: unknown address, not signed in,
 * too many requests, and a service that is down, too slow or breaks off (BE-U07).
 */
@Component
@Order(-2)
class GatewayErrors implements ErrorWebExceptionHandler {
	static final Duration RETRY_AFTER = Duration.ofSeconds(10);
	private static final Logger LOG = LoggerFactory.getLogger(GatewayErrors.class);
	private final JsonMapper json;

	GatewayErrors(JsonMapper json) {
		this.json = json;
	}

	@Override
	public Mono<Void> handle(ServerWebExchange exchange, Throwable failure) {
		ServerHttpResponse response = exchange.getResponse();
		if (response.isCommitted()) {
			return Mono.error(failure);
		}
		GatewayProblem problem = problem(failure);
		if (problem.status().is5xxServerError()) {
			LOG.warn("{} {} answered {}: {}", exchange.getRequest().getMethod(), exchange.getRequest().getPath(),
					problem.status().value(), failure.toString(),
					problem.status() == HttpStatus.INTERNAL_SERVER_ERROR ? failure : null);
		}
		ProblemDetail body = ProblemDetail.forStatusAndDetail(problem.status(), problem.getMessage());
		body.setProperty("message", problem.getMessage());
		body.setInstance(URI.create(exchange.getRequest().getPath().value()));
		response.setStatusCode(problem.status());
		HttpHeaders headers = response.getHeaders();
		headers.setContentType(MediaType.APPLICATION_PROBLEM_JSON);
		headers.setCacheControl("no-store");
		if (problem.status() == HttpStatus.UNAUTHORIZED) {
			headers.set(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
		}
		if (problem.retryAfter() != null) {
			// Whole seconds, rounded up: a caller who waits that long is never early.
			headers.set(HttpHeaders.RETRY_AFTER, String.valueOf((problem.retryAfter().toMillis() + 999) / 1000));
		}
		DataBuffer buffer = response.bufferFactory().wrap(json.writeValueAsBytes(body));
		return response.writeWith(Mono.just(buffer));
	}

	private static GatewayProblem problem(Throwable failure) {
		if (failure instanceof GatewayProblem known) {
			return known;
		}
		// The last one: the sign-in breaker is open.
		if (neverReached(failure) || failure instanceof ServiceUnavailableException) {
			return unavailable();
		}
		if (failure instanceof ResponseStatusException answer) {
			HttpStatus status = HttpStatus.resolve(answer.getStatusCode().value());
			if (status == HttpStatus.SERVICE_UNAVAILABLE) {
				return unavailable();
			}
			if (status == HttpStatus.GATEWAY_TIMEOUT) {
				return new GatewayProblem(status, "This is taking too long. Try again shortly.", RETRY_AFTER);
			}
			if (status == HttpStatus.NOT_FOUND) {
				return new GatewayProblem(status, "There is nothing at this address.");
			}
			if (status != null && status.is4xxClientError()) {
				return new GatewayProblem(status, "This request can't be handled.");
			}
		}
		if (causedBy(failure, IOException.class)) {
			return new GatewayProblem(HttpStatus.BAD_GATEWAY, "The connection broke off. Try again shortly.");
		}
		return new GatewayProblem(HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong. Try again shortly.");
	}

	private static GatewayProblem unavailable() {
		return new GatewayProblem(HttpStatus.SERVICE_UNAVAILABLE,
				"This part of RoomScanner is temporarily unavailable. Try again shortly.", RETRY_AFTER);
	}

	/** A stopped container refuses, has no route any more, or lost its name. */
	private static boolean neverReached(Throwable failure) {
		return causedBy(failure, ConnectException.class) || causedBy(failure, NoRouteToHostException.class)
				|| causedBy(failure, UnknownHostException.class);
	}

	private static boolean causedBy(Throwable failure, Class<? extends Throwable> type) {
		for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
			if (type.isInstance(cause)) {
				return true;
			}
		}
		return false;
	}
}
