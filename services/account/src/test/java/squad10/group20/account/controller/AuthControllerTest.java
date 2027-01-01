package squad10.group20.account.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoExchangeResult;
import squad10.group20.account.service.ActivationLinkGoneException;
import squad10.group20.account.service.InvalidCredentialsException;
import squad10.group20.account.service.auth.AuthService;

@ExtendWith(MockitoExtension.class)
class AuthControllerTest {
	private static final String REFRESH_TOKEN = "private-refresh-token";
	private static final Duration REFRESH_TTL = Duration.ofDays(30);

	@Mock
	private AuthService authService;

	private MockMvc mockMvc;

	@BeforeEach
	void setUp() {
		AccountProperties properties = new AccountProperties();
		properties.setRefreshTokenTtl(REFRESH_TTL);
		mockMvc = MockMvcBuilders.standaloneSetup(new AuthController(authService, properties))
				.setControllerAdvice(new AccountExceptionHandler()).build();
	}

	@Test
	void unavailableActivationLinkIsGoneWhileInvalidLoginIsUnauthorized() throws Exception {
		doThrow(new ActivationLinkGoneException()).when(authService).activateLocal("stale-link");
		when(authService.login(org.mockito.ArgumentMatchers.any())).thenThrow(new InvalidCredentialsException());

		mockMvc.perform(post("/api/auth/activate").contentType(MediaType.APPLICATION_JSON)
				.content("{\"activationToken\":\"stale-link\"}"))
				.andExpect(status().isGone())
				.andExpect(jsonPath("$.message").value("Activation link is no longer valid"))
				.andExpect(jsonPath("$.detail").value("Activation link is no longer valid"));
		mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content("{\"identifier\":\"user@example.com\",\"password\":\"WrongPassword1!\"}"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.message").value("Invalid credentials"))
				.andExpect(jsonPath("$.detail").value("Invalid credentials"));
	}

	@Test
	void invalidFormHasMessageAndFieldErrors() throws Exception {
		mockMvc.perform(post("/api/auth/activate").contentType(MediaType.APPLICATION_JSON)
				.content("{\"activationToken\":\"\"}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value("Invalid request"))
				.andExpect(jsonPath("$.errors[0].field").value("activationToken"))
				.andExpect(jsonPath("$.errors[0].message").value("Invalid value"));
	}

	@Test
	void loginSetsSecureRefreshCookieAndOmitsTokenFromJson() throws Exception {
		when(authService.login(org.mockito.ArgumentMatchers.any()))
				.thenReturn(issuedAuthResult());

		mockMvc.perform(post("/api/auth/login")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"identifier":"user@example.com","password":"Password1!"}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").value("access-token"))
				.andExpect(jsonPath("$.refreshToken").doesNotExist())
				.andExpect(header().string(HttpHeaders.SET_COOKIE,
						org.hamcrest.Matchers.allOf(
								org.hamcrest.Matchers.containsString("refresh_token=" + REFRESH_TOKEN),
								org.hamcrest.Matchers.containsString("HttpOnly"),
								org.hamcrest.Matchers.containsString("Secure"),
								org.hamcrest.Matchers.containsString("SameSite=Strict"),
								org.hamcrest.Matchers.containsString("Path=/api/auth"),
								org.hamcrest.Matchers.containsString("Max-Age=2592000"))));
	}

	@Test
	void refreshUsesCookieWithoutRequestBodyAndRotatesCookie() throws Exception {
		when(authService.refresh(REFRESH_TOKEN)).thenReturn(issuedAuthResult());

		mockMvc.perform(post("/api/auth/refresh").cookie(new jakarta.servlet.http.Cookie(
				"refresh_token", REFRESH_TOKEN)))
				.andExpect(status().isOk())
				.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
				.andExpect(jsonPath("$.refreshToken").doesNotExist())
				.andExpect(header().string(HttpHeaders.SET_COOKIE,
						org.hamcrest.Matchers.containsString("refresh_token=" + REFRESH_TOKEN)));

		verify(authService).refresh(REFRESH_TOKEN);
	}

	@Test
	void logoutUsesBearerAndCookieWithoutRequestBodyAndClearsCookie() throws Exception {
		mockMvc.perform(post("/api/auth/logout")
				.header(HttpHeaders.AUTHORIZATION, "Bearer access-token")
				.cookie(new jakarta.servlet.http.Cookie("refresh_token", REFRESH_TOKEN)))
				.andExpect(status().isNoContent())
				.andExpect(content().string(""))
				.andExpect(header().string(HttpHeaders.SET_COOKIE,
						org.hamcrest.Matchers.allOf(
								org.hamcrest.Matchers.containsString("refresh_token="),
								org.hamcrest.Matchers.containsString("HttpOnly"),
								org.hamcrest.Matchers.containsString("Secure"),
								org.hamcrest.Matchers.containsString("SameSite=Strict"),
								org.hamcrest.Matchers.containsString("Path=/api/auth"),
								org.hamcrest.Matchers.containsString("Max-Age=0"))));

		verify(authService).logout("access-token", REFRESH_TOKEN);
	}

	@Test
	void logoutAcceptsValidRefreshCookieWithoutAccessToken() throws Exception {
		mockMvc.perform(post("/api/auth/logout")
				.cookie(new jakarta.servlet.http.Cookie("refresh_token", REFRESH_TOKEN)))
				.andExpect(status().isNoContent());

		verify(authService).logout(null, REFRESH_TOKEN);
	}

	@Test
	void authenticatedSsoExchangeSetsCookieButRegistrationExchangeDoesNot() throws Exception {
		when(authService.exchangeSsoTicket(org.mockito.ArgumentMatchers.any()))
				.thenReturn(new SsoExchangeResult(
						new SsoExchangeResponse("REGISTRATION_REQUIRED", "registration-ticket",
								java.util.List.of("phone"), null, "user@example.com", "User", "google"),
						null))
				.thenReturn(new SsoExchangeResult(
						new SsoExchangeResponse("AUTHENTICATED", null, java.util.List.of(),
								new AuthResponse("access-token", "Bearer", Instant.now().plusSeconds(600)),
								null, null, null),
						REFRESH_TOKEN));

		mockMvc.perform(post("/api/auth/sso/exchange")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"ticket\":\"registration-ticket\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("REGISTRATION_REQUIRED"))
				.andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));

		mockMvc.perform(post("/api/auth/sso/exchange")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"ticket\":\"login-ticket\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.tokens.accessToken").value("access-token"))
				.andExpect(jsonPath("$.tokens.refreshToken").doesNotExist())
				.andExpect(header().string(HttpHeaders.SET_COOKIE,
						org.hamcrest.Matchers.containsString("refresh_token=" + REFRESH_TOKEN)));
	}

	@Test
	void ssoRegistrationSetsCookieAndKeepsRefreshTokenOutOfJson() throws Exception {
		when(authService.registerSso(org.mockito.ArgumentMatchers.any()))
				.thenReturn(issuedAuthResult());

		mockMvc.perform(post("/api/auth/sso/register")
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{"ticket":"registration-ticket","email":"user@example.com","phone":"+821012345678",
						 "countryCode":"KR","companyName":"Company","address":"Address"}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.accessToken").value("access-token"))
				.andExpect(jsonPath("$.refreshToken").doesNotExist())
				.andExpect(header().string(HttpHeaders.SET_COOKIE,
						org.hamcrest.Matchers.containsString("refresh_token=" + REFRESH_TOKEN)));
	}

	private static IssuedAuthResult issuedAuthResult() {
		return new IssuedAuthResult(
				new AuthResponse("access-token", "Bearer", Instant.now().plusSeconds(600)),
				REFRESH_TOKEN);
	}
}
