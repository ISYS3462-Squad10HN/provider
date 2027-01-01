package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Redis is off, one copy of property is off, and a service is too slow. Needs no Redis. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
		"ACCOUNT_JWE_KEY=" + "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=", "spring.data.redis.port=1",
		"spring.data.redis.host=127.0.0.1", "spring.cloud.gateway.server.webflux.httpclient.response-timeout=1s"})
@ActiveProfiles("local")
class GatewayOutageTest {
	private static final StandInService ACCOUNT = new StandInService("account");
	private static final StandInService PROPERTY = new StandInService("property");

	@LocalServerPort
	int port;
	private Calls gateway;

	@DynamicPropertySource
	static void services(DynamicPropertyRegistry settings) {
		settings.add("ACCOUNT_URL", ACCOUNT::url);
		String copies = "spring.cloud.discovery.client.simple.instances.provider-property";
		settings.add(copies + "[0].uri", PROPERTY::url);
		settings.add(copies + "[1].uri", () -> "http://127.0.0.1:1");
	}

	@BeforeEach
	void start() {
		gateway = new Calls(port);
		ACCOUNT.reset();
		PROPERTY.reset();
	}

	@AfterAll
	static void stop() {
		ACCOUNT.stop();
		PROPERTY.stop();
	}

	@Test
	void withoutTheSignOutListNobodyGetsInWithAToken() {
		long before = System.nanoTime();
		HttpResponse<String> answer = gateway.send("GET", "/api/providers/me", Calls.signedIn(TestTokens.valid("1")));

		assertThat(answer.statusCode()).isEqualTo(503);
		assertThat(answer.body()).contains("Sign-in can't be checked right now.");
		assertThat(answer.headers().firstValue("Retry-After")).hasValue("10");
		assertThat((System.nanoTime() - before) / 1_000_000).isLessThan(3_000);
		assertThat(ACCOUNT.seen).isEmpty();
		assertThat(gateway.send("GET", "/api/providers/me", Calls.signedIn("nonsense")).statusCode()).isEqualTo(401);
	}

	@Test
	void openAddressesKeepWorkingUncounted() {
		for (int i = 0; i < 25; i++) {
			assertThat(gateway.send("POST", "/api/auth/login").statusCode()).isEqualTo(200);
		}
	}

	@Test
	void readsMoveToTheCopyThatWorks() {
		for (int i = 0; i < 6; i++) {
			assertThat(gateway.send("GET", "/api/catalogue-media/JP/1").statusCode()).isEqualTo(200);
		}
		assertThat(PROPERTY.seen).hasSize(6);
	}

	@Test
	void aSlowServiceAnswers504() {
		ACCOUNT.delayMillis = 1_500;
		HttpResponse<String> answer = gateway.send("GET", "/api/provider-logos/1");
		assertThat(answer.statusCode()).isEqualTo(504);
		assertThat(answer.body()).contains("\"message\":\"This is taking too long.");
	}

	@Test
	void healthDoesNotDependOnRedis() {
		assertThat(gateway.send("GET", "/actuator/health").statusCode()).isEqualTo(200);
	}
}
