package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.cloud.circuitbreaker.resilience4j.ReactiveResilience4JCircuitBreakerFactory;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.nimbusds.jwt.JWTClaimsSet;

import io.github.resilience4j.circuitbreaker.CircuitBreaker;

/** The whole gateway over HTTP, with a real Redis and stand-ins for the services. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
		"ACCOUNT_JWE_KEY=" + "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
		// Stopping a stand-in should test a refused new connection, not a pooled connection closing.
		"spring.cloud.gateway.server.webflux.httpclient.pool.type=disabled",
		"gateway.limits.public.requests=5", "gateway.limits.public.window=1s"})
@ActiveProfiles("local")
@EnabledIfSystemProperty(named = "redis.integration", matches = "true")
class GatewayAppTest {
	private static final StandInService ACCOUNT = new StandInService("account");
	private static final StandInService PROPERTY = new StandInService("property");
	private static final StandInService BOOKING = new StandInService("booking");
	private static final AtomicInteger ADDRESSES = new AtomicInteger();
	private static final int RUN = (int) (System.currentTimeMillis() / 1000 % 60_000);

	@LocalServerPort
	int port;
	@Autowired
	ReactiveStringRedisTemplate redis;
	@Autowired
	ReactiveResilience4JCircuitBreakerFactory breakers;
	private Calls gateway;

	@DynamicPropertySource
	static void services(DynamicPropertyRegistry settings) {
		settings.add("ACCOUNT_URL", ACCOUNT::url);
		settings.add("PROPERTY_URL", PROPERTY::url);
		settings.add("BOOKING_URL", BOOKING::url);
	}

	@BeforeEach
	void start() {
		gateway = new Calls(port);
		ACCOUNT.reset();
		PROPERTY.reset();
		BOOKING.reset();
		breakers.getCircuitBreakerRegistry().find(SignInBreaker.NAME).ifPresent(CircuitBreaker::reset);
	}

	@AfterAll
	static void stop() {
		ACCOUNT.stop();
		PROPERTY.stop();
		BOOKING.stop();
	}

	/** Each test is another caller, so they don't use up each other's limit. */
	private static String newAddress() {
		return "10." + RUN / 256 + "." + RUN % 256 + "." + ADDRESSES.incrementAndGet();
	}

	private CircuitBreaker breaker() {
		return breakers.getCircuitBreakerRegistry().find(SignInBreaker.NAME).orElseThrow();
	}

	private HttpResponse<String> open(String method, String path) {
		return gateway.send(method, path, "X-Forwarded-For", newAddress());
	}

	private static String newProvider() {
		return UUID.randomUUID().toString();
	}

	private static void isProblem(HttpResponse<String> answer, int status, String message) {
		assertThat(answer.statusCode()).as(answer.body()).isEqualTo(status);
		assertThat(answer.headers().firstValue("Content-Type")).hasValue("application/problem+json");
		assertThat(answer.body()).contains("\"status\":" + status).contains("\"detail\":\"" + message);
	}

	@ParameterizedTest
	@CsvSource({"GET,/api/providers/me,account", "PUT,/api/providers/me/country,account",
			"GET,/api/catalogue/JP/branches,property", "DELETE,/api/catalogue/KR/rooms/1,property",
            "GET,/api/search/rooms,property", "GET,/api/search/ratings,property",
            "GET,/api/search/providers/1/comments,property", "GET,/api/branches,property", "GET,/api/cities,property",
            "GET,/api/rooms/archived,property", "GET,/api/bookings,booking", "POST,/api/bookings/1/approval,booking"})
	void protectedAddressesNeedAToken(String method, String path, String service) {
		HttpResponse<String> refused = gateway.send(method, path);
		isProblem(refused, 401, "Sign in to continue.");
		assertThat(refused.body()).contains("\"instance\":\"" + path + "\"");
		isProblem(gateway.send(method, path, "Authorization", "Bearer nonsense"), 401, "Sign in to continue.");
		isProblem(gateway.send(method, path, "Authorization", "Basic dXNlcjpwYXNz"), 401, "Sign in to continue.");
		assertThat(ACCOUNT.seen).isEmpty();
		assertThat(PROPERTY.seen).isEmpty();
		assertThat(BOOKING.seen).isEmpty();

		String token = TestTokens.valid(newProvider());
		HttpResponse<String> answer = gateway.send(method, path + "?cursor=a%20b", Calls.signedIn(token));

		assertThat(answer.statusCode()).isEqualTo(200);
		assertThat(answer.body()).isEqualTo(service);
		StandInService destination = switch (service) {
            case "account" -> ACCOUNT;
            case "booking" -> BOOKING;
            default -> PROPERTY;
        };
        StandInService.Seen seen = destination.seen.getFirst();
		assertThat(seen.method()).isEqualTo(method);
		assertThat(seen.path()).isEqualTo(path + "?cursor=a%20b");
		assertThat(seen.headers().getFirst("Authorization")).isEqualTo("Bearer " + token);
	}

	@ParameterizedTest
	@CsvSource({"POST,/api/auth/login,account", "POST,/api/auth/refresh,account", "POST,/api/auth/logout,account",
			"GET,/api/auth/countries,account", "GET,/oauth2/authorization/google,account",
			"GET,/login/oauth2/code/google,account", "GET,/api/provider-logos/1,account",
			"GET,/api/catalogue-media/JP/1,property"})
	void openAddressesNeedNoToken(String method, String path, String service) {
		HttpResponse<String> answer = open(method, path);
		assertThat(answer.statusCode()).isEqualTo(200);
		assertThat(answer.body()).isEqualTo(service);
		assertThat(answer.headers().firstValue("Set-Cookie")).hasValue("from=" + service);
	}

	@Test
	void aSignedOutTokenIsRefused() {
		JWTClaimsSet claims = TestTokens.claims(newProvider()).build();
		String[] signedIn = Calls.signedIn(TestTokens.token(claims));
		assertThat(gateway.send("GET", "/api/providers/me", signedIn).statusCode()).isEqualTo(200);

		redis.opsForValue().set("account:revoked-access:" + claims.getJWTID(), "1", Duration.ofMinutes(1)).block();

		isProblem(gateway.send("GET", "/api/providers/me", signedIn), 401, "Sign in to continue.");
	}

	@ParameterizedTest
	@ValueSource(strings = {"/", "/api", "/api/booking-drafts", "/internal/room-archive", "/api/catalogues", "/actuator/env", "/eureka/apps"})
	void unknownAddressesAnswer404(String path) {
		isProblem(gateway.send("GET", path), 404, "There is nothing at this address.");
	}

	@ParameterizedTest
	@ValueSource(strings = {"/api/catalogue-media/..%2Fcatalogue/JP/rooms/1", "/api/catalogue-media/../catalogue/JP",
			"/api/catalogue-media/%2e%2e/catalogue/JP", "/api/auth/..;/providers/me", "/api//catalogue/JP",
			"/api/auth/./login", "/api/catalogue-media/.."})
	void addressesThatHideAnotherOneAreRefused(String path) {
		isProblem(gateway.send("GET", path), 400, "This address is not valid.");
		assertThat(ACCOUNT.seen).isEmpty();
		assertThat(PROPERTY.seen).isEmpty();
	}

	@Test
	void signInIsLimitedByAddress() {
		String address = newAddress();
		for (int i = 0; i < 20; i++) {
			// The caller can put anything in front; the web server adds the real address at the end.
			assertThat(gateway.send("POST", "/api/auth/login", "X-Forwarded-For", "1.2.3." + i + ", " + address)
					.statusCode()).isEqualTo(200);
		}
		HttpResponse<String> refused = gateway.send("POST", "/api/auth/login", "X-Forwarded-For", "9.9.9.9, " + address);

		isProblem(refused, 429, "Too many requests.");
		assertThat(Integer.parseInt(refused.headers().firstValue("Retry-After").orElseThrow())).isBetween(1, 60);
		assertThat(ACCOUNT.seen).hasSize(20);
		assertThat(gateway.send("POST", "/api/auth/sso/register", "X-Forwarded-For", address).statusCode()).isEqualTo(429);
		assertThat(gateway.send("POST", "/api/auth/refresh", "X-Forwarded-For", address).statusCode()).isEqualTo(200);
		assertThat(open("POST", "/api/auth/login").statusCode()).isEqualTo(200);
	}

	@Test
	void aProviderIsLimitedAcrossServicesTokensAndParallelRequests() {
		String provider = newProvider();
		long allowed = IntStream.range(0, 130).parallel().mapToObj(i -> gateway.send("GET",
				i % 2 == 0 ? "/api/providers/me" : "/api/catalogue/JP/branches",
				Calls.signedIn(TestTokens.valid(provider)))).filter(answer -> answer.statusCode() == 200).count();

		assertThat(allowed).isEqualTo(100);
		assertThat(ACCOUNT.seen.size() + PROPERTY.seen.size()).isEqualTo(100);
		assertThat(gateway.send("GET", "/api/providers/me", Calls.signedIn(TestTokens.valid(newProvider()))).statusCode())
				.isEqualTo(200);
	}

	@Test
	void aLimitEndsWithItsWindow() throws InterruptedException {
		String[] from = {"X-Forwarded-For", newAddress()};
		while (gateway.send("GET", "/api/auth/countries", from).statusCode() == 200) {
			assertThat(ACCOUNT.seen).hasSizeLessThanOrEqualTo(50);
		}
		Thread.sleep(1_100);
		assertThat(gateway.send("GET", "/api/auth/countries", from).statusCode()).isEqualTo(200);
	}

	@Test
	void aServiceThatIsDownAnswers503AndOthersKeepWorking() {
		PROPERTY.stop();
		BOOKING.stop();
		String[] signedIn = Calls.signedIn(TestTokens.valid(newProvider()));

		for (String method : new String[] {"GET", "POST"}) {
			HttpResponse<String> answer = gateway.send(method, "/api/catalogue/JP/branches", signedIn);
			isProblem(answer, 503, "This part of RoomScanner is temporarily unavailable.");
			assertThat(answer.headers().firstValue("Retry-After")).hasValue("10");
		}
		assertThat(gateway.send("GET", "/api/providers/me", signedIn).statusCode()).isEqualTo(200);
	}

	@Test
	void accountBookingRatingsAndCommentsErrorsReachTheBrowserUnchanged() {
		String[] signedIn = Calls.signedIn(TestTokens.valid(newProvider()));
		ACCOUNT.errorContentType = "application/problem+json";
		assertForwardedError(ACCOUNT, "POST", "/api/auth/activate", 410,
				"{\"type\":\"about:blank\",\"title\":\"Gone\",\"status\":410,"
						+ "\"message\":\"Activation link is no longer valid\",\"detail\":\"Activation link is no longer valid\"}",
				new String[] {"X-Forwarded-For", newAddress()});
		assertForwardedError(BOOKING, "POST", "/api/bookings/1/cancellation", 400,
				"{\"message\":\"Validation failed.\",\"errors\":[{\"field\":\"reason\",\"message\":\"Too long.\"}]}",
				signedIn);
		assertForwardedError(PROPERTY, "GET", "/api/search/ratings?providerIds=provider-1", 503,
				"{\"message\":\"Partner feedback unavailable.\"}", signedIn);
		assertForwardedError(PROPERTY, "GET", "/api/search/providers/00000000-0000-0000-0000-000000000001/comments", 403,
				"{\"message\":\"Review scope is restricted to the signed-in provider.\"}", signedIn);
	}

	private void assertForwardedError(StandInService service, String method, String path, int status,
			String body, String[] headers) {
		service.status = status;
		service.errorBody = body;
		var answer = gateway.send(method, path, headers);
		assertThat(answer.statusCode()).isEqualTo(status);
		assertThat(answer.headers().firstValue("Content-Type")).hasValue(service.errorContentType);
		assertThat(answer.body()).isEqualTo(body);
	}

	@Test
	void aServiceThatBreaksOffAnswers502() {
		PROPERTY.breakOff = true;
		isProblem(gateway.send("PUT", "/api/catalogue/JP/branches/1", Calls.signedIn(TestTokens.valid(newProvider()))),
				502, "The connection broke off.");
	}

	@Test
	void theServicesOwnErrorsPassUnchanged() {
		PROPERTY.status = 409;
		HttpResponse<String> answer = gateway.send("PUT", "/api/catalogue/JP/branches/1",
				Calls.signedIn(TestTokens.valid(newProvider())));
		assertThat(answer.statusCode()).isEqualTo(409);
		assertThat(answer.body()).isEqualTo("property");
	}

	@Test
	void signInFailsFastWhileAccountIsDownAndRecovers() {
		ACCOUNT.stop();
		for (int i = 0; i < 5; i++) {
			isProblem(open("POST", "/api/auth/login"), 503, "This part of RoomScanner is temporarily unavailable.");
		}
		ACCOUNT.reset();
		assertThat(breaker().getState()).isEqualTo(CircuitBreaker.State.OPEN);
		isProblem(open("POST", "/api/auth/login"), 503, "This part of RoomScanner is temporarily unavailable.");
		assertThat(ACCOUNT.seen).as("nobody asks account while the breaker is open").isEmpty();

		// What happens by itself after ten seconds.
		breaker().transitionToHalfOpenState();

		assertThat(open("POST", "/api/auth/login").statusCode()).isEqualTo(200);
		assertThat(open("POST", "/api/auth/refresh").statusCode()).isEqualTo(200);
		assertThat(breaker().getState()).isEqualTo(CircuitBreaker.State.CLOSED);
	}

	@Test
	void oneCountryDownDoesNotStopSignInForTheOther() {
		ACCOUNT.status = 503;
		for (int i = 0; i < 10; i++) {
			assertThat(open("POST", "/api/auth/login").body()).isEqualTo("account");
		}
		ACCOUNT.status = 200;
		assertThat(open("POST", "/api/auth/login").statusCode()).isEqualTo(200);
	}

	@Test
	void accountLearnsThePublicAddress() {
		gateway.send("GET", "/oauth2/authorization/google", "X-Forwarded-For", newAddress(), "X-Forwarded-Proto", "https",
				"X-Forwarded-Host", "portal.example", "Forwarded", "host=evil.example;proto=http");

		StandInService.Seen seen = ACCOUNT.seen.getFirst();
		assertThat(seen.headers().getFirst("X-Forwarded-Proto")).startsWith("https");
		assertThat(seen.headers().getFirst("X-Forwarded-Host")).startsWith("portal.example");
		assertThat(seen.headers().get("X-Forwarded-Port")).isNull();
		assertThat(seen.headers().get("Forwarded")).isNull();
	}

	@Test
	void aLargePhotoGetsThrough() {
		HttpResponse<String> answer = gateway.send("POST", "/api/catalogue/JP/rooms/1/images", new byte[6 * 1024 * 1024],
				Calls.signedIn(TestTokens.valid(newProvider())));
		assertThat(answer.statusCode()).isEqualTo(200);
		assertThat(PROPERTY.seen.getFirst().bodySize()).isEqualTo(6 * 1024 * 1024);
	}

	@Test
	void onlyHealthIsVisible() {
		assertThat(gateway.send("GET", "/actuator/health").statusCode()).isEqualTo(200);
	}
}
