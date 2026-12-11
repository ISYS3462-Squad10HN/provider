package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicket;
import squad10.group20.account.model.SsoTicketRequest;
import squad10.group20.account.repository.SsoTicketRepository;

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
import squad10.group20.account.service.auth.AuthServiceImpl;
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

	private AuthServiceImpl service;

	@BeforeEach
	void setUp() {
		service = new AuthServiceImpl(directory, tickets, refreshSessions, passwordEncoder, registrations);
	}

	@Test
	void ssoAccountCannotUseLocalPasswordLogin() {
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Company", "Address",
				"PROVIDER_RECEPTIONIST", "SSO", null, "google", "google-subject",
				"provider@example.com", "Provider", Instant.now());
		when(directory.findAccountByIdentifier("EMAIL", "provider@example.com")).thenReturn(Optional.of(account));

		assertThrows(InvalidCredentialsException.class,
				() -> service.login(new LoginRequest("provider@example.com", "not-a-password")));
		verify(passwordEncoder, never()).matches(any(CharSequence.class), anyString());
	}

	@Test
	void ssoExchangeReturnsMissingProfileFieldsBeforeAccountCreation() {
		SsoIdentity identity = new SsoIdentity("google", "subject-1", "provider@example.com", "Provider");
		when(tickets.get("ticket-1")).thenReturn(Optional.of(new SsoTicket("REGISTER", identity, null)));

		SsoExchangeResponse response = service.exchangeSsoTicket(new SsoTicketRequest("ticket-1"));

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
				"provider@example.com", "Provider", Instant.now());
		AuthResponse expected = new AuthResponse("access", "refresh", "Bearer", Instant.now().plusSeconds(600));
		when(tickets.get("ticket-3")).thenReturn(Optional.of(ticket));
		when(directory.createSsoAccount(any(), any())).thenReturn(route);
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		when(tickets.consume("ticket-3")).thenReturn(Optional.of(ticket));
		when(refreshSessions.issue(any())).thenReturn(expected);

		AuthResponse response = service.registerSso(new SsoRegistrationRequest(
				"ticket-3", "provider@example.com", "+821012345678", "KR", "Company", "Address"));

		assertSame(expected, response);
		ArgumentCaptor<AccountSession> session = ArgumentCaptor.forClass(AccountSession.class);
		verify(refreshSessions).issue(session.capture());
		assertEquals("google", session.getValue().authProvider());
		assertEquals("subject-3", session.getValue().identitySubject());
		verify(passwordEncoder, never()).encode(any(CharSequence.class));
	}
}
