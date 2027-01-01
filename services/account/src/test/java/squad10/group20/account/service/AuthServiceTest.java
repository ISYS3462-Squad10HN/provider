package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.ActivationResendRequest;
import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicket;
import squad10.group20.account.model.SsoTicketRequest;
import squad10.group20.account.model.VerifiedAccessToken;
import squad10.group20.account.repository.SsoTicketRepository;
import squad10.group20.account.repository.LoginSecurityRepository;
import squad10.group20.account.service.AccessTokenService;

import java.time.Instant;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.mail.MailSendException;
import squad10.group20.account.service.auth.AuthServiceImpl;
import squad10.group20.account.service.auth.ActivationEmailSender;
import squad10.group20.account.service.directory.AccountDirectoryService;
import squad10.group20.account.service.refresh.RefreshSessionService;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {
	@Mock
	private AccountDirectoryService directory;

	@Mock
	private SsoTicketRepository tickets;

	@Mock
	private RefreshSessionService refreshSessions;

	@Mock
	private PasswordEncoder passwordEncoder;

	@Mock
	private ClientRegistrationRepository registrations;

	@Mock
	private LoginSecurityRepository loginSecurity;

	@Mock
	private AccessTokenService accessTokens;

	@Mock
	private ActivationEmailSender activationEmails;

	private AuthServiceImpl service;

	@BeforeEach
	void setUp() {
		service = new AuthServiceImpl(
				directory, tickets, refreshSessions, passwordEncoder, registrations,
				loginSecurity, accessTokens, activationEmails);
	}

	@Test
	void ssoAccountCannotUseLocalPasswordLogin() {
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "SSO", null, "google", "google-subject",
				"provider@example.com", "Provider", null, null, Instant.now());
		when(directory.findAccountByIdentifier("EMAIL", "provider@example.com")).thenReturn(Optional.of(account));

		assertThrows(InvalidCredentialsException.class,
				() -> service.login(new LoginRequest("provider@example.com", "not-a-password")));
		verify(passwordEncoder, never()).matches(any(CharSequence.class), anyString());
	}

	@Test
	void ssoExchangeReturnsMissingProfileFieldsBeforeAccountCreation() {
		SsoIdentity identity = new SsoIdentity("google", "subject-1", "provider@example.com", "Provider");
		when(tickets.get("ticket-1")).thenReturn(Optional.of(new SsoTicket("REGISTER", identity, null)));

		SsoExchangeResponse response = service.exchangeSsoTicket(new SsoTicketRequest("ticket-1")).response();

		assertEquals("REGISTRATION_REQUIRED", response.status());
		assertEquals("provider@example.com", response.email());
		assertEquals(java.util.List.of("phone", "countryCode", "companyName", "address"), response.missingFields());
	}

	@Test
	void requiresEmailOnlyWhenSsoProviderDoesNotSupplyOne() {
		SsoIdentity identity = new SsoIdentity("facebook", "subject-2", null, "Provider");
		when(tickets.get("ticket-2")).thenReturn(Optional.of(new SsoTicket("REGISTER", identity, null)));

		assertThrows(AccountConflictException.class, () -> service.registerSso(new SsoRegistrationRequest(
				"ticket-2", null, "+821012345678", "KR", "Company", "Address")));
	}

	@Test
	void persistsSsoAccountAndIssuesSessionWithoutLocalPassword() {
		SsoIdentity identity = new SsoIdentity("google", "subject-3", "provider@example.com", "Provider");
		SsoTicket ticket = new SsoTicket("REGISTER", identity, null);
		AccountRoute route = new AccountRoute("provider-3", "shard-0");
		AccountRecord account = new AccountRecord(
				"provider-3", "provider@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "SSO", null, "google", "subject-3",
				"provider@example.com", "Provider", null, null, Instant.now());
		AuthResponse authResponse = new AuthResponse("access", "Bearer", Instant.now().plusSeconds(600));
		IssuedAuthResult expected = new IssuedAuthResult(authResponse, "refresh");
		when(tickets.get("ticket-3")).thenReturn(Optional.of(ticket));
		when(directory.createSsoAccount(any(), any())).thenReturn(route);
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		when(tickets.consume("ticket-3")).thenReturn(Optional.of(ticket));
		when(refreshSessions.issue(any())).thenReturn(expected);

		IssuedAuthResult response = service.registerSso(new SsoRegistrationRequest(
				"ticket-3", "provider@example.com", "+821012345678", "KR", "Company", "Address"));

		assertSame(expected, response);
		ArgumentCaptor<AccountSession> session = ArgumentCaptor.forClass(AccountSession.class);
		verify(refreshSessions).issue(session.capture());
		assertEquals("google", session.getValue().authProvider());
		assertEquals("subject-3", session.getValue().identitySubject());
		verify(passwordEncoder, never()).encode(any(CharSequence.class));
	}

	@Test
	void retriedSsoRegistrationCachesThePersistedIdentifiers() {
		var identity = new SsoIdentity("google", "subject-retry", "original@example.com", "Provider");
		var ticket = new SsoTicket("REGISTER", identity, null);
		var route = new AccountRoute("provider-retry", "shard-0");
		var account = new AccountRecord(
				"provider-retry", "original@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "SSO", null, "google", "subject-retry",
				"original@example.com", "Provider", null, null, Instant.now());
		when(tickets.get("retry-ticket")).thenReturn(Optional.of(ticket));
		when(directory.findSsoRoute("google", "subject-retry")).thenReturn(Optional.of(route));
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		when(tickets.consume("retry-ticket")).thenReturn(Optional.of(ticket));
		when(refreshSessions.issue(any())).thenReturn(new IssuedAuthResult(null, "refresh"));

		service.registerSso(new SsoRegistrationRequest(
				"retry-ticket", null, "+819012345678", "JP", "Edited company", "Edited address"));

		verify(directory, never()).createSsoAccount(any(), any());
		verify(directory).cacheRoute("EMAIL", account.email(), route);
		verify(directory).cacheRoute("PHONE", account.phone(), route);
		verify(directory, never()).cacheRoute("PHONE", "+819012345678", route);
	}

	@Test
	void rejectsInvalidLocalPasswordAndEmailBeforeRegistration() {
		FieldValidationException exception = assertThrows(FieldValidationException.class, () -> service.registerLocal(
				new LocalRegistrationRequest(
						"invalid email", "+821012345678", "KR", "Company", "Address",
						"weak", "weak")));
		assertEquals("password", exception.getField());
		verify(directory, never()).createLocalAccount(any(), anyString(), anyString());
	}

	@Test
	void localRegistrationSendsActivationTokenWithoutReturningIt() {
		AccountRoute route = new AccountRoute("provider-local", "shard-0");
		when(directory.createLocalAccount(any(), anyString(), anyString())).thenReturn(route);
		when(passwordEncoder.encode("Password1!")).thenReturn("argon2-hash");

		LocalRegistrationResponse response = service.registerLocal(
				new LocalRegistrationRequest(
						"provider@example.com", "+821012345678", "KR", "Company", "Address",
						"Password1!", "Password1!"));

		assertEquals("ACTIVATION_REQUIRED", response.status());
		ArgumentCaptor<String> activationTokenHash = ArgumentCaptor.forClass(String.class);
		ArgumentCaptor<String> activationToken = ArgumentCaptor.forClass(String.class);
		verify(directory).createLocalAccount(any(), anyString(), activationTokenHash.capture());
		verify(activationEmails).sendActivationEmail(eq("provider@example.com"), activationToken.capture());
		assertEquals(64, activationTokenHash.getValue().length());
		assertEquals(43, activationToken.getValue().length());
	}

	@Test
	void localRegistrationRemainsActivationRequiredWhenEmailDeliveryFails() {
		when(directory.createLocalAccount(any(), anyString(), anyString()))
				.thenReturn(new AccountRoute("provider-local", "shard-0"));
		when(passwordEncoder.encode("Password1!")).thenReturn("argon2-hash");
		org.mockito.Mockito.doThrow(new MailSendException("SMTP unavailable"))
				.when(activationEmails).sendActivationEmail(anyString(), anyString());

		LocalRegistrationResponse response = service.registerLocal(new LocalRegistrationRequest(
				"provider@example.com", "+821012345678", "KR", "Company", "Address",
				"Password1!", "Password1!"));

		assertEquals("ACTIVATION_REQUIRED", response.status());
		verify(directory).createLocalAccount(any(), anyString(), anyString());
		verify(activationEmails).sendActivationEmail(eq("provider@example.com"), anyString());
	}

	@Test
	void resendReplacesPendingTokenAndEmailsTheNewToken() {
		when(directory.hasPendingLocalAccount("provider@example.com")).thenReturn(true);
		when(loginSecurity.allowActivationResend(
				eq("provider@example.com"), eq(3), eq(java.time.Duration.ofHours(1)))).thenReturn(true);
		when(directory.refreshLocalActivation(eq("provider@example.com"), anyString(), any())).thenReturn(true);

		service.resendActivation(new ActivationResendRequest("Provider@Example.com"));

		ArgumentCaptor<String> activationTokenHash = ArgumentCaptor.forClass(String.class);
		ArgumentCaptor<java.time.Instant> expiresAt = ArgumentCaptor.forClass(java.time.Instant.class);
		ArgumentCaptor<String> activationToken = ArgumentCaptor.forClass(String.class);
		verify(directory).refreshLocalActivation(
				eq("provider@example.com"), activationTokenHash.capture(), expiresAt.capture());
		verify(activationEmails).sendActivationEmail(eq("provider@example.com"), activationToken.capture());
		assertEquals(64, activationTokenHash.getValue().length());
		assertEquals(43, activationToken.getValue().length());
		org.junit.jupiter.api.Assertions.assertTrue(
				expiresAt.getValue().isAfter(Instant.now().plusSeconds(86_000)));
	}

	@Test
	void resendRemainsGenericWhenEmailDeliveryFails() {
		when(directory.hasPendingLocalAccount("provider@example.com")).thenReturn(true);
		when(loginSecurity.allowActivationResend(
				eq("provider@example.com"), eq(3), eq(java.time.Duration.ofHours(1)))).thenReturn(true);
		when(directory.refreshLocalActivation(eq("provider@example.com"), anyString(), any())).thenReturn(true);
		org.mockito.Mockito.doThrow(new MailSendException("SMTP unavailable"))
				.when(activationEmails).sendActivationEmail(anyString(), anyString());

		service.resendActivation(new ActivationResendRequest("provider@example.com"));

		verify(activationEmails).sendActivationEmail(eq("provider@example.com"), anyString());
	}

	@Test
	void resendDoesNotRevealOrSendForNonPendingAccounts() {
		when(directory.hasPendingLocalAccount("unknown@example.com")).thenReturn(false);

		service.resendActivation(new ActivationResendRequest("unknown@example.com"));

		verify(activationEmails, never()).sendActivationEmail(anyString(), anyString());
		verify(loginSecurity, never()).allowActivationResend(
				anyString(), org.mockito.ArgumentMatchers.anyInt(), any());
	}

	@Test
	void resendDoesNotRotateTokenOrSendWhenRateLimited() {
		when(directory.hasPendingLocalAccount("provider@example.com")).thenReturn(true);
		when(loginSecurity.allowActivationResend(
				eq("provider@example.com"), eq(3), eq(java.time.Duration.ofHours(1)))).thenReturn(false);

		service.resendActivation(new ActivationResendRequest("provider@example.com"));

		verify(directory, never()).refreshLocalActivation(anyString(), anyString(), any());
		verify(activationEmails, never()).sendActivationEmail(anyString(), anyString());
	}

	@Test
	void fifthFailedLoginLocksAccount() {
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "LOCAL", "argon2-hash", null, null, null, null, null, null, Instant.now());
		when(directory.findAccountByIdentifier("EMAIL", "provider@example.com"))
				.thenReturn(Optional.of(account));
		when(passwordEncoder.matches("Wrong1!", "argon2-hash")).thenReturn(false);
		when(loginSecurity.recordFailure(anyString(), any(), any())).thenReturn(true);

		assertThrows(AccountLockedException.class,
				() -> service.login(new LoginRequest("provider@example.com", "Wrong1!")));
		verify(loginSecurity).recordFailure(
				eq("provider-1"), eq(java.time.Duration.ofSeconds(60)), eq(java.time.Duration.ofMinutes(5)));
		verify(refreshSessions, never()).issue(any());
	}

	@Test
	void logoutDeletesOnlyRefreshSessionOwnedByAccessTokenAccount() {
		Instant expiry = Instant.now().plusSeconds(600);
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);
		when(accessTokens.verify("access")).thenReturn(new VerifiedAccessToken(session, "token-id", expiry));
		when(refreshSessions.findOwner("refresh")).thenReturn(Optional.of("provider-1"));

		service.logout("access", "refresh");

		verify(loginSecurity).revokeAccessToken(eq("token-id"), any());
		verify(refreshSessions).delete("refresh");
	}

	@Test
	void logoutRejectsRefreshSessionOwnedByAnotherAccount() {
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);
		when(accessTokens.verify("access"))
				.thenReturn(new VerifiedAccessToken(session, "token-id", Instant.now().plusSeconds(600)));
		when(refreshSessions.findOwner("refresh")).thenReturn(Optional.of("provider-2"));

		assertThrows(InvalidCredentialsException.class,
				() -> service.logout("access", "refresh"));
		verify(refreshSessions, never()).delete(anyString());
		verify(loginSecurity, never()).revokeAccessToken(anyString(), any());
	}

	@Test
	void logoutDeletesRefreshSessionWhenAccessTokenCannotBeVerified() {
		when(accessTokens.verify("expired")).thenThrow(new InvalidCredentialsException());
		when(refreshSessions.findOwner("refresh")).thenReturn(Optional.of("provider-1"));

		service.logout("expired", "refresh");

		verify(refreshSessions).delete("refresh");
		verify(loginSecurity, never()).revokeAccessToken(anyString(), any());
	}

	@Test
	void logoutCanUseRefreshSessionWithoutAnAccessToken() {
		when(refreshSessions.findOwner("refresh")).thenReturn(Optional.of("provider-1"));

		service.logout(null, "refresh");

		verify(refreshSessions).delete("refresh");
		verify(accessTokens, never()).verify(anyString());
		verify(loginSecurity, never()).revokeAccessToken(anyString(), any());
	}
}
