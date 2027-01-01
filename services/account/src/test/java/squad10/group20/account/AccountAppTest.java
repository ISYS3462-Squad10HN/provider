package squad10.group20.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

import javax.imageio.ImageIO;

import com.zaxxer.hikari.HikariDataSource;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.repository.AccountDataSourceRegistry;
import squad10.group20.account.repository.AccountRepository;
import squad10.group20.account.repository.RefreshSessionRepository;
import squad10.group20.account.service.auth.ActivationEmailSender;
import squad10.group20.account.service.auth.AuthService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** The whole service over real HTTP, PostgreSQL and Redis. Only the email and the visit to the SSO provider are left out. */
@EnabledIfSystemProperty(named = "postgres.integration", matches = "true")
@EnabledIfSystemProperty(named = "redis.integration", matches = "true")
@SpringBootTest(classes = AccountApplication.class, webEnvironment = WebEnvironment.RANDOM_PORT)
class AccountAppTest {
	private static final String RUN = UUID.randomUUID().toString().replace("-", "");
	private static final String PASSWORD = "Passw0rd!";
	private static final AtomicLong NUMBERS = new AtomicLong(System.nanoTime() % 100_000_000L);
	private static final ObjectMapper JSON = new ObjectMapper();
	private static final HttpClient HTTP = HttpClient.newHttpClient();

	@Value("${local.server.port}")
	private int port;

	@Autowired
	private AuthService auth;

	@Autowired
	private AccountDataSourceRegistry databases;

	@MockitoBean
	private ActivationEmailSender emails;

	@MockitoSpyBean
	private AccountRepository accounts;

	@MockitoSpyBean
	private RefreshSessionRepository sessions;

	record Answer(int status, JsonNode body, HttpResponse<byte[]> raw) {
		String text(String field) {
			return body.path(field).asString();
		}

		String field() {
			return body.path("errors").path(0).path("field").asString();
		}

		String cookie() {
			String header = raw.headers().firstValue("Set-Cookie").orElse("");
			return header.startsWith("refresh_token=") ? header.substring(14, header.indexOf(';')) : null;
		}
	}

	record Provider(String email, String phone, String id, String token, String refresh) {
	}

	@DynamicPropertySource
	static void settings(DynamicPropertyRegistry registry) {
		String user = System.getenv("ACCOUNT_TEST_DB_USER");
		String password = System.getenv("ACCOUNT_TEST_DB_PASSWORD");
		String server = System.getenv("ACCOUNT_TEST_JDBC_URL").replaceAll("/[^/]*$", "/");
		for (String part : List.of("directory", "shards.shard-0", "shards.shard-1")) {
			String name = database(part);
			admin().execute("CREATE DATABASE " + name);
			registry.add("account.datasource." + part + ".url", () -> server + name);
			registry.add("account.datasource." + part + ".username", () -> user);
			registry.add("account.datasource." + part + ".password", () -> password);
		}
		registry.add("spring.docker.compose.enabled", () -> "false");
		registry.add("account.circuit-breaker.open-duration", () -> "PT2S");
		registry.add("account.jwe-key", () -> "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=");
		// Facebook needs no lookup on the internet at start, Google does.
		registry.add("account.sso.facebook.client-id", () -> "test");
		registry.add("account.sso.facebook.client-secret", () -> "test");
		Runtime.getRuntime().addShutdownHook(new Thread(() -> {
			for (String part : List.of("directory", "shards.shard-0", "shards.shard-1")) {
				admin().execute("DROP DATABASE IF EXISTS " + database(part) + " WITH (FORCE)");
			}
		}));
	}

	private static String database(String part) {
		return "app_" + part.replaceAll("[^a-z0-9]", "_") + "_" + RUN;
	}

	private static JdbcTemplate admin() {
		return new JdbcTemplate(new DriverManagerDataSource(System.getenv("ACCOUNT_TEST_JDBC_URL"),
				System.getenv("ACCOUNT_TEST_DB_USER"), System.getenv("ACCOUNT_TEST_DB_PASSWORD")));
	}

	private Answer send(String method, String path, String type, byte[] body, String token, String cookie) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
				.method(method, body == null ? BodyPublishers.noBody() : BodyPublishers.ofByteArray(body))
				.header("Content-Type", type);
		if (token != null) {
			request.header("Authorization", "Bearer " + token);
		}
		if (cookie != null) {
			request.header("Cookie", "refresh_token=" + cookie);
		}
		HttpResponse<byte[]> response = HTTP.send(request.build(), BodyHandlers.ofByteArray());
		boolean json = response.headers().firstValue("Content-Type").orElse("").contains("json");
		return new Answer(response.statusCode(), JSON.readTree(json ? response.body() : "{}".getBytes()), response);
	}

	private Answer send(String method, String path, Object body, String token) throws Exception {
		return send(method, path, "application/json", body == null ? null : JSON.writeValueAsBytes(body), token, null);
	}

	private Answer refresh(String cookie) throws Exception {
		return send("POST", "/api/auth/refresh", "application/json", null, null, cookie);
	}

	private Answer login(String identifier, String password) throws Exception {
		return send("POST", "/api/auth/login", Map.of("identifier", identifier, "password", password), null);
	}

	private static String number() {
		return "%09d".formatted(NUMBERS.incrementAndGet() % 1_000_000_000L);
	}

	private static Map<String, String> signUp(String number) {
		return new java.util.HashMap<>(Map.of("email", "p" + number + "@example.jp", "phone", "+81" + number, "countryCode", "JP",
				"companyName", "Sakura", "address", "1 Street", "password", PASSWORD, "repeatPassword", PASSWORD));
	}

	private static Map<String, String> with(Map<String, String> values, String field, String value) {
		Map<String, String> changed = new java.util.HashMap<>(values);
		changed.put(field, value);
		return changed;
	}

	private Answer register(Map<String, String> values) throws Exception {
		return send("POST", "/api/auth/register/local", values, null);
	}

	private String link(String email) {
		ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
		verify(emails, atLeastOnce()).sendActivationEmail(eq(email), token.capture());
		return token.getValue();
	}

	private Answer activate(String token) throws Exception {
		return send("POST", "/api/auth/activate", Map.of("activationToken", token), null);
	}

	private Provider signedIn() throws Exception {
		Map<String, String> values = signUp(number());
		assertEquals(200, register(values).status());
		assertEquals(200, activate(link(values.get("email"))).status());
		Answer login = login(values.get("email"), PASSWORD);
		assertEquals(200, login.status());
		String token = login.text("accessToken");
		return new Provider(values.get("email"), values.get("phone"),
				send("GET", "/api/providers/me", null, token).text("id"), token, login.cookie());
	}

	private Map<String, String> profile(Provider provider) {
		return new java.util.HashMap<>(Map.of("companyName", "Sakura", "phone", provider.phone(), "address", "1 Street", "category", "HOTEL"));
	}

	private Answer upload(String token, String type, byte[] content) throws Exception {
		ByteArrayOutputStream body = new ByteArrayOutputStream();
		body.write(("--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a\"\r\nContent-Type: " + type + "\r\n\r\n").getBytes());
		body.write(content);
		body.write("\r\n--b--\r\n".getBytes());
		return send("POST", "/api/providers/me/logo", "multipart/form-data; boundary=b", body.toByteArray(), token, null);
	}

	private static byte[] picture(int size, String format) throws IOException {
		ByteArrayOutputStream output = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB), format, output);
		return output.toByteArray();
	}

	private static <T> List<T> atOnce(int times, Callable<T> action) throws Exception {
		try (var threads = Executors.newFixedThreadPool(times)) {
			List<T> results = new ArrayList<>();
			for (var result : threads.invokeAll(java.util.Collections.nCopies(times, action))) {
				results.add(result.get());
			}
			return results;
		}
	}

	// ---- Signing up and in

	@Test
	void aLocalAccountWorksFromSignUpToSignOut() throws Exception {
		Map<String, String> values = signUp(number());
		assertEquals("ACTIVATION_REQUIRED", register(values).text("status"));
		assertEquals(401, login(values.get("email"), PASSWORD).status());
		String link = link(values.get("email"));
		assertEquals(200, activate(link).status());
		assertEquals(410, activate(link).status());
		assertEquals(401, login(values.get("email"), "WrongPassword1!").status());

		assertEquals(200, login(values.get("phone"), PASSWORD).status());
		Answer login = login(" " + values.get("email").toUpperCase() + " ", PASSWORD);
		String token = login.text("accessToken");
		assertFalse(new String(login.raw().body(), StandardCharsets.UTF_8).contains(login.cookie()));
		assertEquals("Sakura", send("GET", "/api/providers/me", null, token).text("companyName"));

		Answer refreshed = refresh(login.cookie());
		assertEquals(200, refreshed.status());
		assertEquals(401, refresh(login.cookie()).status());
		String newest = refreshed.text("accessToken");
		assertEquals(204, send("POST", "/api/auth/logout", "application/json", null, newest, refreshed.cookie()).status());
		assertEquals(401, send("GET", "/api/providers/me", null, newest).status());
		assertEquals(401, refresh(refreshed.cookie()).status());
	}

	@Test
	void onlyTheNewestActivationLinkWorksAndOnlyForADay() throws Exception {
		Map<String, String> values = signUp(number());
		register(values);
		String first = link(values.get("email"));
		assertEquals(200, send("POST", "/api/auth/activation/resend", Map.of("email", values.get("email").toUpperCase()), null).status());
		String second = link(values.get("email"));
		assertNotEquals(first, second);
		assertEquals(410, activate(first).status());
		databases.directory().update("UPDATE provider_account_activation SET expires_at=now()-interval '1 second'");
		assertEquals(410, activate(second).status());
		send("POST", "/api/auth/activation/resend", Map.of("email", values.get("email")), null);
		assertEquals(200, activate(link(values.get("email"))).status());
	}

	@Test
	void anEmailOrPhoneBelongsToOneAccount() throws Exception {
		Provider first = signedIn();
		Answer sameEmail = register(with(signUp(number()), "email", first.email().toUpperCase()));
		assertEquals(409, sameEmail.status());
		assertEquals("email", sameEmail.field());
		Map<String, String> refused = with(signUp(number()), "phone", first.phone());
		Answer samePhone = register(refused);
		assertEquals(409, samePhone.status());
		assertEquals("phone", samePhone.field());
		// The refused try leaves nothing behind.
		assertEquals(200, register(with(refused, "phone", "+81" + number())).status());

		Map<String, String> values = signUp(number());
		List<Integer> answers = atOnce(8, () -> register(values).status());
		assertEquals(1, answers.stream().filter(status -> status == 200).count(), answers.toString());
		assertEquals(7, answers.stream().filter(status -> status == 409).count(), answers.toString());
	}

	@ParameterizedTest
	@CsvSource({
			"email,no-at.example.jp", "email,a@b@example.jp", "email,a b@example.jp", "email,a.b@example.jp", "email,a@localhost",
			"phone,0312345678", "phone,+0312345678", "phone,+81 90 1234 5678", "phone,+8112345678901234",
			"countryCode,ZZ",
			"password,Sh0rt!", "password,passw0rd!", "password,Password!", "password,Passw0rds", "repeatPassword,Passw0rd?"})
	void aSignUpWithABadValueIsRefusedAndNamed(String field, String value) throws Exception {
		// The two password fields must match, or the wrong one is named.
		Map<String, String> values = with(signUp(number()), field, value);
		if (field.equals("password")) {
			values.put("repeatPassword", value);
		}
		Answer answer = register(values);
		assertEquals(400, answer.status());
		assertEquals(field, answer.field());
		assertFalse(new String(answer.raw().body(), StandardCharsets.UTF_8).contains(PASSWORD));
	}

	@Test
	void wrongPasswordsByEmailAndPhoneLockOneAccountOnly() throws Exception {
		Provider provider = signedIn();
		Provider neighbour = signedIn();
		Answer unknown = login("nobody" + number() + "@example.jp", PASSWORD);
		for (int i = 0; i < 5; i++) {
			Answer refused = login(i % 2 == 0 ? provider.email() : provider.phone(), "Wrong0ne!");
			assertEquals(401, refused.status());
			// The answer doesn't say whether the account exists.
			assertEquals(unknown.body(), refused.body());
		}
		assertEquals(401, login(provider.email(), PASSWORD).status());
		assertEquals(200, login(neighbour.email(), PASSWORD).status());
		assertEquals(200, send("GET", "/api/providers/me", null, provider.token()).status());
	}

	@Test
	void aRefreshCookieWorksOnceEvenWhenUsedTwiceAtTheSameMoment() throws Exception {
		Provider provider = signedIn();
		List<Integer> answers = atOnce(6, () -> refresh(provider.refresh()).status());
		assertEquals(1, answers.stream().filter(status -> status == 200).count(), answers.toString());
		assertEquals(5, answers.stream().filter(status -> status == 401).count(), answers.toString());
		assertEquals(401, refresh(null).status());
		assertEquals(401, refresh("made-up").status());
	}

	@Test
	void signingOutNeedsOnesOwnSession() throws Exception {
		Provider provider = signedIn();
		Provider other = signedIn();
		assertEquals(401, send("POST", "/api/auth/logout", "application/json", null, other.token(), provider.refresh()).status());
		assertEquals(200, refresh(provider.refresh()).status());
		assertEquals(200, send("GET", "/api/providers/me", null, other.token()).status());
	}

	@ParameterizedTest
	@ValueSource(strings = {"x", "....", "eyJlbmMiOiJBMjU2R0NNIiwiYWxnIjoiZGlyIn0....", "eyJlbmMiOiJBMjU2R0NNIiwiYWxnIjoiZGlyIn0..AAAA.AAAA.AAAA",
			"eyJhbGciOiJub25lIn0.eyJzdWIiOiJhIn0."})
	void aTokenThatIsNotOursIsRefused(String token) throws Exception {
		assertEquals(401, send("GET", "/api/providers/me", null, token).status());
		assertEquals(401, send("PUT", "/api/providers/me", Map.of(), token).status());
		assertEquals(401, send("GET", "/api/providers/me", null, null).status());
	}

	@ParameterizedTest
	@CsvSource({"GET,/api/auth/login,application/json,405", "POST,/api/auth/login,text/plain,415", "POST,/api/auth/login,application/json,400",
			"POST,/api/auth/register/local,application/json,400", "GET,/api/auth/nothing,application/json,404"})
	void aRequestThatMakesNoSenseGetsAProblemNotAnError(String method, String path, String type, int status) throws Exception {
		Answer answer = send(method, path, type, "{".getBytes(), null, null);
		assertEquals(status, answer.status());
		assertEquals(status, answer.body().path("status").asInt());
	}

	// ---- The profile

	@Test
	void profileChangesAreSavedAndKeepWhatWasNotSent() throws Exception {
		Provider provider = signedIn();
		Map<String, String> profile = profile(provider);
		assertEquals("HOTEL", send("PUT", "/api/providers/me", profile, provider.token()).text("category"));
		profile.remove("category");
		profile.put("companyName", " New name ");
		Answer saved = send("PUT", "/api/providers/me", profile, provider.token());
		assertEquals("HOTEL", saved.text("category"));
		assertEquals("New name", saved.text("companyName"));
		assertEquals(saved.body(), send("GET", "/api/providers/me", null, provider.token()).body());

		Answer refused = send("PUT", "/api/providers/me", with(profile, "email", "new@example.jp"), provider.token());
		assertEquals(400, refused.status());
		for (String field : List.of("companyName", "phone", "address")) {
			Answer blank = send("PUT", "/api/providers/me", with(profile, field, " "), provider.token());
			assertEquals(400, blank.status());
			assertEquals(field, blank.field());
		}
		assertEquals(saved.body(), send("GET", "/api/providers/me", null, provider.token()).body());
	}

	@Test
	void aNewPhoneNumberReplacesTheOldOneAtSignIn() throws Exception {
		Provider provider = signedIn();
		Provider other = signedIn();
		assertEquals(200, login(provider.phone(), PASSWORD).status());
		String phone = "+81" + number();
		assertEquals(200, send("PUT", "/api/providers/me", with(profile(provider), "phone", phone), provider.token()).status());
		assertEquals(200, login(phone, PASSWORD).status());
		assertEquals(401, login(provider.phone(), PASSWORD).status());

		Answer taken = send("PUT", "/api/providers/me", with(profile(provider), "phone", other.phone()), provider.token());
		assertEquals(409, taken.status());
		assertEquals("phone", taken.field());
		assertEquals(phone, send("GET", "/api/providers/me", null, provider.token()).text("phone"));
	}

	@Test
	void movingToAnotherCountryTakesTheWholeAccountAlong() throws Exception {
		Provider provider = signedIn();
		upload(provider.token(), "image/png", picture(64, "png"));
		send("PUT", "/api/providers/me", profile(provider), provider.token());
		assertEquals(400, send("PUT", "/api/providers/me/country", Map.of("countryCode", "ZZ"), provider.token()).status());

		Answer moved = send("PUT", "/api/providers/me/country", Map.of("countryCode", "kr"), provider.token());

		assertEquals("KR", moved.text("countryCode"));
		assertEquals("HOTEL", moved.text("category"));
		assertEquals(0, rows("shard-0", provider.id()));
		assertEquals(1, rows("shard-1", provider.id()));
		assertEquals(200, login(provider.email(), PASSWORD).status());
		assertEquals(200, login(provider.phone(), PASSWORD).status());
		assertEquals(200, send("GET", "/api/provider-logos/" + provider.id(), null, null).status());
		assertEquals(200, send("PUT", "/api/providers/me/country", Map.of("countryCode", "KR"), provider.token()).status());
		Answer again = send("PUT", "/api/providers/me/country", Map.of("countryCode", "JP"), provider.token());
		assertEquals(409, again.status());
		assertEquals("COUNTRY_CHANGE_COOLDOWN", again.text("code"));
		assertTrue(java.time.Instant.parse(again.text("nextAllowedAt")).isAfter(java.time.Instant.now().plusSeconds(58 * 86400)));
	}

	private int rows(String shard, String provider) {
		return databases.shard(shard).queryForObject("SELECT count(*) FROM provider_account WHERE provider_id=?", Integer.class, provider);
	}

	@Test
	void aLogoIsShownUntilItIsRemoved() throws Exception {
		Provider provider = signedIn();
		assertEquals(404, send("GET", "/api/provider-logos/" + provider.id(), null, null).status());
		String first = upload(provider.token(), "image/png", picture(64, "png")).text("logoUrl");
		String second = upload(provider.token(), "image/jpeg", picture(1200, "jpeg")).text("logoUrl");
		assertNotEquals(first, second);
		Answer logo = send("GET", "/api/provider-logos/" + provider.id(), null, null);
		assertEquals("image/jpeg", logo.raw().headers().firstValue("Content-Type").orElse(null));
		assertEquals("nosniff", logo.raw().headers().firstValue("X-Content-Type-Options").orElse(null));
		assertEquals(512, ImageIO.read(new java.io.ByteArrayInputStream(logo.raw().body())).getWidth());

		assertEquals(400, upload(provider.token(), "image/svg+xml", "<svg/>".getBytes()).status());
		assertEquals(400, upload(provider.token(), "image/jpeg", picture(64, "png")).status());
		assertEquals(second, send("GET", "/api/providers/me", null, provider.token()).text("logoUrl"));

		assertEquals(204, send("DELETE", "/api/providers/me/logo", null, provider.token()).status());
		assertEquals(404, send("GET", "/api/provider-logos/" + provider.id(), null, null).status());
		assertTrue(send("GET", "/api/providers/me", null, provider.token()).body().path("logoUrl").isMissingNode());
	}

	@Test
	void logoUploadErrorsHaveMessagesAndIdentifyTheMissingFile() throws Exception {
		Provider provider = signedIn();
		byte[] withoutFile = ("--b\r\nContent-Disposition: form-data; name=\"description\""
				+ "\r\n\r\nLogo\r\n--b--\r\n").getBytes(java.nio.charset.StandardCharsets.UTF_8);
		Answer missing = send("POST", "/api/providers/me/logo", "multipart/form-data; boundary=b",
				withoutFile, provider.token(), null);
		assertEquals(400, missing.status());
		assertEquals("Missing upload part", missing.text("message"));
		assertEquals("file", missing.body().path("errors").path(0).path("field").asString());
		assertEquals("Required", missing.body().path("errors").path(0).path("message").asString());

		Answer oversized = upload(provider.token(), "image/png", new byte[5 * 1024 * 1024 + 1]);
		assertEquals(413, oversized.status());
		assertEquals("Logo file must be 5 MiB or smaller", oversized.text("message"));
	}

	// ---- Signing up and in with another provider's account

	private Map<String, String> ssoFields(String ticket) {
		return new java.util.HashMap<>(Map.of("ticket", ticket, "phone", "+82" + number(), "countryCode", "KR", "companyName", "Hanok", "address", "1 Gil"));
	}

	private Answer exchange(String ticket) throws Exception {
		return send("POST", "/api/auth/sso/exchange", Map.of("ticket", ticket), null);
	}

	@Test
	void anSsoAccountIsMadeOnceAndNeverHasAPassword() throws Exception {
		String subject = "subject-" + number();
		String email = "s" + number() + "@example.kr";
		String ticket = auth.beginSso(new SsoAuthenticationRequest("google", subject, email, "Hanok"));
		Answer first = exchange(ticket);
		assertEquals("REGISTRATION_REQUIRED", first.text("status"));
		assertNull(first.cookie());
		// Filling in the form can take several tries with the same ticket.
		assertEquals(400, send("POST", "/api/auth/sso/register", with(ssoFields(ticket), "phone", "010"), null).status());
		assertEquals(409, send("POST", "/api/auth/sso/register", with(ssoFields(ticket), "email", "other@example.kr"), null).status());

		Answer registered = send("POST", "/api/auth/sso/register", ssoFields(ticket), null);
		assertEquals(200, registered.status());
		Answer me = send("GET", "/api/providers/me", null, registered.text("accessToken"));
		assertEquals(email, me.text("email"));
		assertEquals("SSO", me.text("authMethod"));
		assertEquals(1, rows("shard-1", me.text("id")));
		assertEquals(401, exchange(ticket).status());
		assertEquals(401, login(email, PASSWORD).status());

		String again = auth.beginSso(new SsoAuthenticationRequest("google", subject, email, "Hanok"));
		Answer signedIn = exchange(again);
		assertEquals("AUTHENTICATED", signedIn.text("status"));
		String token = signedIn.body().path("tokens").path("accessToken").asString();
		assertEquals(me.text("id"), send("GET", "/api/providers/me", null, token).text("id"));
		assertEquals(200, refresh(signedIn.cookie()).status());
		assertEquals(401, exchange(again).status());
		// The same subject at another provider is another person.
		assertEquals("REGISTRATION_REQUIRED", exchange(auth.beginSso(new SsoAuthenticationRequest("facebook", subject, email, "Hanok"))).text("status"));
	}

	@Test
	void anSsoSignUpCannotTakeOverAnExistingAccount() throws Exception {
		Provider provider = signedIn();
		String ticket = auth.beginSso(new SsoAuthenticationRequest("google", "s-" + number(), provider.email(), "X"));
		assertEquals("REGISTRATION_REQUIRED", exchange(ticket).text("status"));
		assertEquals(409, send("POST", "/api/auth/sso/register", ssoFields(ticket), null).status());
		assertEquals(200, login(provider.email(), PASSWORD).status());
	}

	// ---- An outage is not a sign-out

	@Test
	void aDatabaseOutageKeepsTheSession() throws Exception {
		Provider provider = signedIn();
		assertEquals("KR", send("PUT", "/api/providers/me/country", Map.of("countryCode", "KR"), provider.token()).text("countryCode"));
		Provider elsewhere = signedIn();
		doThrow(new DataAccessResourceFailureException("down")).when(accounts)
				.findAccount(argThat(route -> route != null && route.shardId().equals("shard-1")));
		for (int i = 0; i < 5; i++) {
			Answer refresh = refresh(provider.refresh());
			assertEquals(503, refresh.status());
			assertNull(refresh.cookie());
		}
		assertEquals(503, login(provider.email(), PASSWORD).status());
		Answer me = send("GET", "/api/providers/me", null, provider.token());
		assertEquals(503, me.status());
		assertEquals("10", me.raw().headers().firstValue("Retry-After").orElse(null));
		// The other country is not affected.
		assertEquals(200, login(elsewhere.email(), PASSWORD).status());

		reset(accounts);
		Answer back = refresh(provider.refresh());
		for (int i = 0; back.status() == 503 && i < 20; i++) {
			Thread.sleep(500);
			back = refresh(provider.refresh());
		}
		assertEquals(200, back.status());
	}

	// ---- Bugs found by the stress test of 24 December

	@ParameterizedTest
	@ValueSource(strings = {"register", "login", "profile"})
	void textTheDatabaseCannotStoreIsABadRequest(String where) throws Exception {
		String text = "a\0b";
		Provider provider = signedIn();
		int status = switch (where) {
			case "register" -> register(with(signUp(number()), "companyName", text)).status();
			case "login" -> login(text, PASSWORD).status();
			default -> send("PUT", "/api/providers/me", with(profile(provider), "address", text), provider.token()).status();
		};
		assertTrue(status >= 400 && status < 500, "answered " + status);
	}

	@Test
	void aDatabaseThatIsDownIsNoticedWithinSeconds() {
		databases.shards().forEach((name, shard) ->
				assertTrue(((HikariDataSource) shard.getDataSource()).getConnectionTimeout() <= 5_000, name));
	}

	@Test
	void signingUpAgainUsesTheNewPassword() throws Exception {
		Map<String, String> values = signUp(number());
		register(values);
		databases.directory().update("UPDATE provider_account_route SET created_at=now()-interval '11 minutes' WHERE status='PENDING'");
		Map<String, String> again = with(with(values, "password", "Newpass1!"), "repeatPassword", "Newpass1!");
		assertEquals(200, register(again).status());
		assertEquals(200, activate(link(values.get("email"))).status());
		assertEquals(200, login(values.get("email"), "Newpass1!").status());
		assertEquals(401, login(values.get("email"), PASSWORD).status());
		// Once it is active, nobody changes its password by signing up again.
		assertEquals(409, register(values).status());
		assertEquals(200, login(values.get("email"), "Newpass1!").status());
	}

	@ParameterizedTest
	@ValueSource(strings = {"+8613800", "+4915112"})
	void longPhoneNumbersCanSignUp(String start) throws Exception {
		assertEquals(200, register(with(signUp(number()), "phone", start + number().substring(3))).status());
	}

	@Test
	void aPhoneNumberNeedsMoreThanACallingCode() throws Exception {
		Provider provider = signedIn();
		for (String phone : List.of("+81", "+81123", "+819012345678901", "+886091", "+28912345678")) {
			assertEquals("phone", register(with(signUp(number()), "phone", phone)).field(), phone);
			assertEquals("phone", send("PUT", "/api/providers/me", with(profile(provider), "phone", phone), provider.token()).field(), phone);
		}
	}

	@ParameterizedTest
	@CsvSource({"companyName,' '", "address,''", "countryCode,JPN", "email,''"})
	void everyRefusedFieldIsNamed(String field, String value) throws Exception {
		Answer answer = register(with(signUp(number()), field, value));
		assertEquals(400, answer.status());
		assertEquals(field, answer.field());
	}

	@Test
	void anEmailTypedAtAnSsoSignUpIsChecked() throws Exception {
		String ticket = auth.beginSso(new SsoAuthenticationRequest("facebook", "s-" + number(), null, "X"));
		assertEquals(400, send("POST", "/api/auth/sso/register", with(ssoFields(ticket), "email", "not an email " + number()), null).status());
		assertEquals(200, send("POST", "/api/auth/sso/register", with(ssoFields(ticket), "email", "typed" + number() + "@example.kr"), null).status());
		// An email that comes from the provider is kept, whatever it looks like.
		String dotted = auth.beginSso(new SsoAuthenticationRequest("google", "s-" + number(), "first.last" + number() + "@example.kr", "X"));
		assertEquals(200, send("POST", "/api/auth/sso/register", ssoFields(dotted), null).status());
	}

	@Test
	void anSsoSignUpThatFailedAtTheLastStepCanBeTriedAgain() throws Exception {
		String ticket = auth.beginSso(new SsoAuthenticationRequest("google", "s-" + number(), "r" + number() + "@example.kr", "X"));
		Map<String, String> fields = ssoFields(ticket);
		doThrow(new RedisConnectionFailureException("down")).when(sessions).create(any(), any(), any());
		assertEquals(503, send("POST", "/api/auth/sso/register", fields, null).status());
		reset(sessions);
		Answer again = send("POST", "/api/auth/sso/register", fields, null);
		assertEquals(200, again.status());
		assertEquals(fields.get("phone"), send("GET", "/api/providers/me", null, again.text("accessToken")).text("phone"));
		assertEquals(401, send("POST", "/api/auth/sso/register", fields, null).status());
	}
}
