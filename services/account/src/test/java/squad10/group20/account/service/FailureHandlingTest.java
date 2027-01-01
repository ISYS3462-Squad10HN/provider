package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.config.SsoClientConfiguration;
import squad10.group20.account.controller.SsoAuthenticationSuccessHandler;
import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.SsoTicket;
import squad10.group20.account.model.SsoTicketRequest;
import squad10.group20.account.repository.AccountRepository;
import squad10.group20.account.repository.AccountRouteCache;
import squad10.group20.account.repository.LoginSecurityRepository;
import squad10.group20.account.repository.RedisAccountRouteCache;
import squad10.group20.account.repository.SsoTicketRepository;
import squad10.group20.account.service.auth.ActivationEmailSender;
import squad10.group20.account.service.auth.AuthService;
import squad10.group20.account.service.auth.AuthServiceImpl;
import squad10.group20.account.service.directory.AccountDirectoryService;
import squad10.group20.account.service.directory.AccountDirectoryServiceImpl;
import squad10.group20.account.service.refresh.RefreshSessionService;

/** What the parts do when something they depend on fails, or answers in an unusual way. */
class FailureHandlingTest {
	private static final Instant START = Instant.parse("2027-01-01T00:00:00Z");
	private static final AccountSession SESSION = new AccountSession(
			"provider-1", "PROVIDER_RECEPTIONIST", "p@example.jp", "local", null, null, null);

	private Instant now = START;

	@Test
	void usesTheCachedEmailRouteOnlyWhenItStillMatchesTheDirectory() {
		String email = "p@example.jp";
		AccountRoute cached = new AccountRoute("provider-1", "shard-0");
		AccountRoute moved = new AccountRoute("provider-1", "shard-1");
		AccountRepository repository = mock(AccountRepository.class);
		AccountRouteCache cache = mock(AccountRouteCache.class);
		var directory = new AccountDirectoryServiceImpl(repository, cache,
				new LoginCircuitBreakers(new AccountProperties()), mock(ShardResolver.class));
		when(cache.get("EMAIL", email)).thenReturn(Optional.of(cached));
		when(repository.isCurrentRoute("EMAIL", email, cached)).thenReturn(true, false);

		assertEquals(Optional.of(cached), directory.findRoute("EMAIL", " P@Example.jp "));
		verify(repository, never()).findRoute("EMAIL", email);

		when(repository.findRoute("EMAIL", email)).thenReturn(Optional.of(moved));
		assertEquals(Optional.of(moved), directory.findRoute("EMAIL", email));
		verify(cache).put("EMAIL", email, moved);
	}
	private final LoginCircuitBreakers breakers = new LoginCircuitBreakers(new AccountProperties(), new Clock() {
		@Override
		public java.time.ZoneId getZone() {
			return java.time.ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(java.time.ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}
	});

	// ---- Circuit breaker

	private void fail(String destination) {
		assertThrows(AccountUnavailableException.class, () -> breakers.call(destination, () -> {
			throw new DataAccessResourceFailureException("down");
		}));
	}

	@Test
	void oneShardThatIsDownDoesNotStopTheOthers() {
		for (int i = 0; i < 3; i++) {
			fail("shard-0");
		}
		assertThrows(CircuitOpenException.class, () -> breakers.call("shard-0", () -> "x"));
		assertEquals("x", breakers.call("shard-1", () -> "x"));
	}

	@Test
	void aFailedCheckKeepsTheCircuitOpenForAnotherRound() {
		for (int i = 0; i < 3; i++) {
			fail("shard-0");
		}
		now = now.plusSeconds(10);
		fail("shard-0");
		assertThrows(CircuitOpenException.class, () -> breakers.call("shard-0", () -> "x"));
		now = now.plusSeconds(10);
		assertEquals("x", breakers.call("shard-0", () -> "x"));
	}

	@Test
	void onlyOutagesInARowCount() {
		for (int i = 0; i < 6; i++) {
			fail("shard-0");
			fail("shard-0");
			// "Not found" is an answer: the database works.
			assertThrows(EmptyResultDataAccessException.class, () -> breakers.call("shard-0", () -> {
				throw new EmptyResultDataAccessException(1);
			}));
		}
	}

	@Test
	void theCircuitRecoversAfterAnyKindOfFailure() {
		for (int i = 0; i < 3; i++) {
			fail("shard-0");
		}
		now = now.plusSeconds(10);
		assertThrows(OutOfMemoryError.class, () -> breakers.call("shard-0", () -> {
			throw new OutOfMemoryError("test");
		}));
		now = now.plusSeconds(3600);
		assertDoesNotThrow(() -> breakers.call("shard-0", () -> "x"));
	}

	// ---- Route cache

	@SuppressWarnings("unchecked")
	private final ValueOperations<String, String> values = mock(ValueOperations.class);
	private final StringRedisTemplate redis = mock(StringRedisTemplate.class);
	private final RedisAccountRouteCache cache = new RedisAccountRouteCache(redis);

	@Test
	void withoutTheCacheTheDatabaseStillAnswers() {
		when(redis.opsForValue()).thenThrow(new RedisConnectionFailureException("down"));
		when(redis.delete(anyString())).thenThrow(new RedisConnectionFailureException("down"));
		assertTrue(cache.get("EMAIL", "p@example.jp").isEmpty());
		assertDoesNotThrow(() -> cache.put("EMAIL", "p@example.jp", new AccountRoute("p", "shard-0")));
		assertDoesNotThrow(() -> cache.delete("EMAIL", "p@example.jp"));
	}

	@ParameterizedTest
	@ValueSource(strings = {"", ":", "shard-0:", ":p", "nothing"})
	void aRouteThatCannotBeReadIsThrownAway(String stored) {
		when(redis.opsForValue()).thenReturn(values);
		when(values.get(any())).thenReturn(stored);
		assertTrue(cache.get("EMAIL", "p@example.jp").isEmpty());
		verify(redis).delete(anyString());
	}

	@Test
	void aSlowCacheIsTreatedLikeAMissingOne() {
		when(redis.opsForValue()).thenThrow(new QueryTimeoutException("slow"));
		when(redis.delete(anyString())).thenThrow(new QueryTimeoutException("slow"));
		assertDoesNotThrow(() -> cache.delete("PHONE", "+81"));
		assertDoesNotThrow(() -> cache.put("PHONE", "+81", new AccountRoute("p", "shard-0")));
	}

	// ---- Tokens

	private static AccessTokenService tokens(int key, Duration ttl, LoginSecurityRepository revoked) {
		AccountProperties properties = new AccountProperties();
		byte[] bytes = new byte[32];
		bytes[0] = (byte) key;
		properties.setJweKey(Base64.getEncoder().encodeToString(bytes));
		properties.setAccessTokenTtl(ttl);
		return new AccessTokenService(properties, revoked);
	}

	@Test
	void onlyACurrentTokenMadeWithOurKeyIsAccepted() throws Exception {
		LoginSecurityRepository revoked = mock(LoginSecurityRepository.class);
		AccessTokenService ours = tokens(1, Duration.ofMinutes(10), revoked);
		String token = ours.issue(SESSION).compactToken();
		assertEquals(SESSION, ours.verify(token).session());
		assertThrows(InvalidCredentialsException.class, () -> tokens(2, Duration.ofMinutes(10), revoked).verify(token));
		String shortLived = tokens(1, Duration.ofMillis(1), revoked).issue(SESSION).compactToken();
		Thread.sleep(1100);
		assertThrows(InvalidCredentialsException.class, () -> ours.verify(shortLived));
		when(revoked.isAccessTokenRevoked(any())).thenReturn(true);
		assertThrows(InvalidCredentialsException.class, () -> ours.verify(token));
	}

	@Test
	void anUnreadableRevocationListIsAnOutageNotARefusal() {
		LoginSecurityRepository revoked = mock(LoginSecurityRepository.class);
		AccessTokenService ours = tokens(1, Duration.ofMinutes(10), revoked);
		String token = ours.issue(SESSION).compactToken();
		when(revoked.isAccessTokenRevoked(any())).thenThrow(new QueryTimeoutException("slow"));
		assertThrows(QueryTimeoutException.class, () -> ours.verify(token));
	}

	@Test
	void theServiceDoesNotStartWithAnUnsafeKey() {
		for (String key : new String[] {null, " ", "not base64!", Base64.getEncoder().encodeToString(new byte[16])}) {
			AccountProperties properties = new AccountProperties();
			properties.setJweKey(key);
			assertThrows(IllegalStateException.class, () -> new AccessTokenService(properties));
		}
		assertThrows(IllegalStateException.class, () -> tokens(1, Duration.ZERO, null));
	}

	// ---- SSO

	@Test
	void theWayBackFromTheProviderKeepsTheWholeAddress() throws Exception {
		AuthService auth = mock(AuthService.class);
		AccountProperties properties = new AccountProperties();
		properties.setFrontendCallback("https://portal.example/auth/callback?flow=register");
		when(auth.beginSso(new SsoAuthenticationRequest("google", "s-1", "p@example.jp", "P"))).thenReturn("t+/=1");
		MockHttpServletRequest request = new MockHttpServletRequest();
		MockHttpSession session = new MockHttpSession();
		request.setSession(session);
		MockHttpServletResponse response = new MockHttpServletResponse();
		new SsoAuthenticationSuccessHandler(auth, properties).onAuthenticationSuccess(request, response,
				signedInAt("Google", Map.of("id", "s-1", "email", " ", "preferred_username", "p@example.jp", "name", "P")));
		assertTrue(response.getRedirectedUrl().startsWith("https://portal.example/auth/callback?flow=register&ticket=t"));
		assertTrue(session.isInvalid());

		assertThrows(InvalidCredentialsException.class, () -> new SsoAuthenticationSuccessHandler(auth, properties)
				.onAuthenticationSuccess(request, response, signedInAt("google", Map.of("id", " "))));
	}

	private static OAuth2AuthenticationToken signedInAt(String provider, Map<String, Object> attributes) {
		var authorities = AuthorityUtils.createAuthorityList("ROLE_USER");
		return new OAuth2AuthenticationToken(new DefaultOAuth2User(authorities, attributes, "id"), authorities, provider);
	}

	@Test
	void onlyCompleteSsoSettingsAreAccepted() throws Exception {
		AccountProperties none = new AccountProperties();
		assertThrows(IllegalStateException.class, () -> registrations(none));
		AccountProperties half = new AccountProperties();
		half.getSso().getFacebook().setClientId("id");
		assertThrows(IllegalStateException.class, () -> registrations(half));
		half.getSso().getFacebook().setClientSecret("secret");
		ClientRegistrationRepository facebook = registrations(half);
		assertNotNull(facebook.findByRegistrationId("facebook"));
	}

	private static ClientRegistrationRepository registrations(AccountProperties properties) throws Exception {
		var method = SsoClientConfiguration.class.getDeclaredMethod("clientRegistrationRepository", AccountProperties.class);
		method.setAccessible(true);
		try {
			return (ClientRegistrationRepository) method.invoke(new SsoClientConfiguration(), properties);
		} catch (java.lang.reflect.InvocationTargetException exception) {
			throw (RuntimeException) exception.getCause();
		}
	}

	private final AccountDirectoryService directory = mock(AccountDirectoryService.class);
	private final SsoTicketRepository tickets = mock(SsoTicketRepository.class);
	private final RefreshSessionService sessions = mock(RefreshSessionService.class);
	private final AuthServiceImpl auth = new AuthServiceImpl(directory, tickets, sessions, mock(PasswordEncoder.class),
			mock(ClientRegistrationRepository.class), mock(LoginSecurityRepository.class), mock(AccessTokenService.class),
			mock(ActivationEmailSender.class));

	@Test
	void anUnknownProviderOrAnEmptySubjectIsRefused() {
		assertThrows(InvalidCredentialsException.class, () -> auth.beginSso(new SsoAuthenticationRequest("github", "s", "e", "n")));
		assertThrows(InvalidCredentialsException.class, () -> auth.beginSso(new SsoAuthenticationRequest("google", " ", "e", "n")));
		assertThrows(InvalidCredentialsException.class, () -> auth.beginSso(new SsoAuthenticationRequest("google", null, "e", "n")));
		verify(tickets, never()).put(any());
	}

	/** Two tries at the same moment: only one of them gets a session. */
	@Test
	void aTicketGivesOneSessionOnly() {
		SsoIdentity identity = new SsoIdentity("google", "s-1", "p@example.jp", "P");
		AccountRoute route = new AccountRoute("provider-1", "shard-0");
		when(tickets.get("t")).thenReturn(Optional.of(new SsoTicket("LOGIN", identity, "provider-1")));
		when(tickets.consume("t")).thenReturn(Optional.empty());
		when(directory.findRouteByProviderId("provider-1")).thenReturn(Optional.of(route));
		when(directory.findAccount(route)).thenReturn(Optional.of(new AccountRecord("provider-1", "p@example.jp", "+81900000000",
				"JP", "C", "A", "PROVIDER_RECEPTIONIST", "SSO", null, "google", "s-1", "p@example.jp", "P", null, null, START)));
		when(sessions.issue(any())).thenReturn(new IssuedAuthResult(null, "second"));
		assertThrows(InvalidCredentialsException.class, () -> auth.exchangeSsoTicket(new SsoTicketRequest("t")));
		verify(sessions).delete("second");
	}
}
