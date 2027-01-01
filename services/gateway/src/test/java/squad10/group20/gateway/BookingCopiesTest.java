package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.cloud.gateway.filter.ReactiveLoadBalancerClientFilter;
import org.springframework.cloud.loadbalancer.core.ReactorServiceInstanceLoadBalancer;
import org.springframework.cloud.loadbalancer.support.LoadBalancerClientFactory;
import org.springframework.context.annotation.Import;
import org.springframework.core.Ordered;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/** Two copies of booking (PP-BOOK-U01). A stopped one stays listed for some seconds, so the gateway must cope with it. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
		"ACCOUNT_JWE_KEY=" + "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
		// What is left of a stopped container: a name nobody knows.
		"PROPERTY_URL=http://stopped.invalid:8082"})
@ActiveProfiles("local")
@Import(BookingCopiesTest.OtherRequests.class)
@EnabledIfSystemProperty(named = "redis.integration", matches = "true")
class BookingCopiesTest {
	private static final StandInService FIRST = new StandInService("first");
	private static final StandInService SECOND = new StandInService("second");

	/** Another request for booking that gets its copy just before each try of the one that is tested. */
	@TestComponent
	static class OtherRequests implements GlobalFilter, Ordered {
		@Autowired
		LoadBalancerClientFactory copies;
		volatile boolean inBetween;

		void takeATurn() {
			Mono.from(copies.getInstance("provider-booking", ReactorServiceInstanceLoadBalancer.class).choose())
					.block(Duration.ofSeconds(5));
		}

		@Override
		public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
			return inBetween ? Mono.fromRunnable(this::takeATurn).subscribeOn(Schedulers.boundedElastic())
					.then(chain.filter(exchange)) : chain.filter(exchange);
		}

		@Override
		public int getOrder() {
			return ReactiveLoadBalancerClientFilter.LOAD_BALANCER_CLIENT_FILTER_ORDER - 1;
		}
	}

	@LocalServerPort
	int port;
	@Autowired
	OtherRequests others;
	private Calls gateway;
	private String[] signedIn;

	@DynamicPropertySource
	static void copies(DynamicPropertyRegistry settings) {
		String copies = "spring.cloud.discovery.client.simple.instances.provider-booking";
		settings.add(copies + "[0].uri", FIRST::url);
		settings.add(copies + "[1].uri", SECOND::url);
	}

	@BeforeEach
	void start() {
		gateway = new Calls(port);
		signedIn = Calls.signedIn(TestTokens.valid(UUID.randomUUID().toString()));
		others.inBetween = false;
		FIRST.reset();
		SECOND.reset();
	}

	@AfterAll
	static void stop() {
		FIRST.stop();
		SECOND.stop();
	}

	@Test
	void bothCopiesGetRequests() {
		for (int i = 0; i < 6; i++) {
			assertThat(gateway.send("GET", "/api/bookings", signedIn).statusCode()).isEqualTo(200);
		}
		assertThat(FIRST.seen).hasSize(3);
		assertThat(SECOND.seen).hasSize(3);
	}

	@ParameterizedTest
	@CsvSource({"GET,/api/bookings", "POST,/api/bookings/1/approval", "POST,/api/bookings/1/cancellation"})
	void theOtherCopyTakesOver(String method, String path) {
		FIRST.stop();
		byte[] body = method.equals("GET") ? new byte[0] : "{\"reason\":\"No rooms\"}".getBytes();
		for (int i = 0; i < 6; i++) {
			HttpResponse<String> answer = gateway.send(method, path, body, signedIn);
			assertThat(answer.statusCode()).isEqualTo(200);
			assertThat(answer.body()).isEqualTo("second");
		}
		assertThat(SECOND.seen).hasSize(6).allMatch(seen -> seen.bodySize() == body.length);
	}

	/** The copies are given out in turn, over all requests: with another one in between, every try got the stopped copy. */
	@ParameterizedTest
	@CsvSource({"GET,/api/bookings", "POST,/api/bookings/1/approval", "POST,/api/bookings/1/cancellation"})
	void theOtherCopyTakesOverWithOtherRequestsInBetween(String method, String path) {
		FIRST.stop();
		others.inBetween = true;
		for (int i = 0; i < 4; i++) {
			// So that the first try of every second request goes to the stopped copy.
			others.takeATurn();
			assertThat(gateway.send(method, path, signedIn).statusCode()).as("request " + i).isEqualTo(200);
		}
		assertThat(SECOND.seen).hasSize(4);
	}

	@Test
	void aDecisionThatReachedOneCopyIsNotSentToTheOther() {
		FIRST.breakOff = true;
		SECOND.breakOff = true;
		assertThat(gateway.send("POST", "/api/bookings/1/approval", signedIn).statusCode()).isEqualTo(502);
		assertThat(FIRST.seen.size() + SECOND.seen.size()).isEqualTo(1);
	}

	@Test
	void withoutAnyCopyTheAnswerIs503() {
		FIRST.stop();
		SECOND.stop();
		for (String method : new String[] {"GET", "POST"}) {
			assertThat(gateway.send(method, "/api/bookings/1/approval", signedIn).statusCode()).isEqualTo(503);
		}
	}

	@Test
	void aServiceWhoseNameIsGoneAnswers503() {
		HttpResponse<String> answer = gateway.send("POST", "/api/catalogue/JP/branches", signedIn);
		assertThat(answer.statusCode()).as(answer.body()).isEqualTo(503);
		assertThat(answer.headers().firstValue("Retry-After")).hasValue("10");
	}
}
