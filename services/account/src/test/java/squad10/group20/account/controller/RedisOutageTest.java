package squad10.group20.account.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.config.AccountSecurityConfiguration;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.repository.RedisLoginSecurityRepository;
import squad10.group20.account.service.AccessTokenService;
import squad10.group20.account.service.auth.AuthService;

/** Real HTTP requests and the real settings, with a Redis that accepts connections and never answers. */
@SpringBootTest(classes = RedisOutageTest.TestApplication.class, webEnvironment = WebEnvironment.RANDOM_PORT)
class RedisOutageTest {
	private static final ServerSocket SILENT_REDIS = silentRedis();

	@MockitoBean
	private AuthService authService;

	@MockitoBean
	private ClientRegistrationRepository registrations;

	@Autowired
	private AccessTokenService accessTokens;

	@Value("${local.server.port}")
	private int port;

	@DynamicPropertySource
	static void settings(DynamicPropertyRegistry registry) {
		registry.add("spring.data.redis.host", () -> "127.0.0.1");
		registry.add("spring.data.redis.port", SILENT_REDIS::getLocalPort);
		registry.add("spring.docker.compose.enabled", () -> "false");
		registry.add("account.jwe-key", () -> "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=");
	}

	@AfterAll
	static void close() throws IOException {
		SILENT_REDIS.close();
	}

	@Test
	void answersUnavailableWithinSecondsInsteadOfSignedOut() {
		String token = accessTokens.issue(new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null)).compactToken();

		HttpResponse<String> response = assertTimeoutPreemptively(
				Duration.ofSeconds(10), () -> get("/api/providers/me", token));

		assertEquals(503, response.statusCode());
		assertEquals("10", response.headers().firstValue("Retry-After").orElse(null));
		assertTrue(response.body().contains("temporarily unavailable"), response.body());
	}

	@Test
	void stillRefusesATokenThatIsNotOurs() throws Exception {
		for (String token : new String[] {null, "not-a-token"}) {
			var response = get("/api/providers/me", token);
			assertEquals(401, response.statusCode());
			var body = new tools.jackson.databind.ObjectMapper().readTree(response.body());
			assertEquals("Invalid credentials", body.path("message").asString());
		}
	}

	@Test
	void answersAnUnexpectedErrorWith500Not401() throws Exception {
		HttpResponse<String> response = get("/api/auth/unexpected-error", null);

		assertEquals(500, response.statusCode());
		assertTrue(!response.body().contains("private detail"), response.body());
	}

	private HttpResponse<String> get(String path, String token) throws IOException, InterruptedException {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
		if (token != null) {
			request.header("Authorization", "Bearer " + token);
		}
		try (HttpClient client = HttpClient.newHttpClient()) {
			return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
		}
	}

	private static ServerSocket silentRedis() {
		try {
			return new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
		} catch (IOException exception) {
			throw new IllegalStateException(exception);
		}
	}

	@SpringBootConfiguration
	@EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
	@EnableConfigurationProperties(AccountProperties.class)
	@Import({ AccountSecurityConfiguration.class, BearerJweFilter.class, AccountExceptionHandler.class,
			SsoAuthenticationSuccessHandler.class, SsoAuthenticationFailureHandler.class, AccessTokenService.class,
			RedisLoginSecurityRepository.class, FailingController.class })
	static class TestApplication {
	}

	@RestController
	static class FailingController {
		@GetMapping("/api/auth/unexpected-error")
		String fail() {
			throw new IllegalStateException("private detail");
		}
	}
}
