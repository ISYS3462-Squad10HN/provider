package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.ConnectException;
import java.time.Duration;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.web.server.MethodNotAllowedException;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.json.JsonMapper;

class GatewayErrorsTest {
	private final GatewayErrors errors = new GatewayErrors(JsonMapper.builder().build());

	private MockServerWebExchange answer(Throwable failure) {
		var exchange = MockServerWebExchange.from(MockServerHttpRequest.get("/api/bookings?q=secret"));
		errors.handle(exchange, failure).block();
		return exchange;
	}

	static Stream<Arguments> failures() {
		return Stream.of(
				Arguments.of(new RuntimeException("jdbc:postgresql://10.0.0.3 password=hidden"), 500, null),
				Arguments.of(new RuntimeException(new IOException("reset by 10.0.0.3")), 502, null),
				Arguments.of(new RuntimeException(new ConnectException("10.0.0.3 hidden")), 503, "10"),
				Arguments.of(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "hidden"), 503, "10"),
				Arguments.of(new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "hidden"), 504, "10"),
				Arguments.of(new MethodNotAllowedException(HttpMethod.PATCH, null), 405, null),
				Arguments.of(new GatewayProblem(HttpStatus.TOO_MANY_REQUESTS, "Wait.", Duration.ofMillis(1001)), 429, "2"),
				Arguments.of(new GatewayProblem(HttpStatus.UNAUTHORIZED, "Sign in to continue."), 401, null));
	}

	@ParameterizedTest
	@MethodSource("failures")
	void everyAnswerIsAProblemWithoutDetailsFromInside(Throwable failure, int status, String retryAfter) {
		var response = answer(failure).getResponse();
		assertThat(response.getStatusCode().value()).isEqualTo(status);
		assertThat(response.getHeaders().getFirst("Content-Type")).isEqualTo("application/problem+json");
		assertThat(response.getHeaders().getFirst("Cache-Control")).isEqualTo("no-store");
		assertThat(response.getHeaders().getFirst("Retry-After")).isEqualTo(retryAfter);
		assertThat(response.getHeaders().containsHeader("WWW-Authenticate")).isEqualTo(status == 401);
		assertThat(response.getBodyAsString().block()).contains("\"status\":" + status).contains("\"message\":\"")
				.contains("\"instance\":\"/api/bookings\"").doesNotContain("hidden", "10.0.0.3", "secret");
	}

	@Test
	void anAnswerThatHasStartedIsNotMixedWithAnError() {
		var exchange = MockServerWebExchange.from(MockServerHttpRequest.get("/"));
		exchange.getResponse().setComplete().block();
		var failure = new IllegalStateException("late");
		assertThatThrownBy(() -> errors.handle(exchange, failure).block()).isSameAs(failure);
	}
}
