package squad10.group20.account.service.auth;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.ActivationResendRequest;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.PhoneNumber;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoExchangeResult;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicket;
import squad10.group20.account.model.SsoTicketRequest;
import squad10.group20.account.repository.SsoTicketRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Locale;
import java.util.Arrays;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.mail.MailException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.stereotype.Service;
import squad10.group20.account.service.*;
import squad10.group20.account.service.directory.AccountDirectoryService;
import squad10.group20.account.service.refresh.RefreshSessionService;
import squad10.group20.account.repository.LoginSecurityRepository;
import squad10.group20.account.service.AccessTokenService;
import squad10.group20.account.model.VerifiedAccessToken;

@Service
public class AuthServiceImpl implements AuthService {
	private static final Logger LOGGER = LoggerFactory.getLogger(AuthServiceImpl.class);
	private static final Set<String> SUPPORTED_PROVIDERS = Set.of("google", "microsoft", "facebook");
	private static final int ACTIVATION_RESEND_LIMIT = 3;
	private static final Duration ACTIVATION_RESEND_WINDOW = Duration.ofHours(1);
	private static final SecureRandom TOKEN_RANDOM = new SecureRandom();

	private final AccountDirectoryService directory;
	private final SsoTicketRepository tickets;
	private final RefreshSessionService refreshSessions;
	private final PasswordEncoder passwordEncoder;
	private final ClientRegistrationRepository registrations;
	private final LoginSecurityRepository loginSecurity;
	private final AccessTokenService accessTokens;
	private final ActivationEmailSender activationEmails;

	public AuthServiceImpl(
			AccountDirectoryService directory,
			SsoTicketRepository tickets,
			RefreshSessionService refreshSessions,
			PasswordEncoder passwordEncoder,
			ClientRegistrationRepository registrations,
			LoginSecurityRepository loginSecurity,
			AccessTokenService accessTokens,
			ActivationEmailSender activationEmails) {
		this.directory = directory;
		this.tickets = tickets;
		this.refreshSessions = refreshSessions;
		this.passwordEncoder = passwordEncoder;
		this.registrations = registrations;
		this.loginSecurity = loginSecurity;
		this.accessTokens = accessTokens;
		this.activationEmails = activationEmails;
	}

	@Override
	public List<String> providers() {
		return SUPPORTED_PROVIDERS.stream()
				.filter(provider -> {
					ClientRegistration registration = registrations.findByRegistrationId(provider);
					return registration != null
							&& registration.getClientId() != null
							&& !registration.getClientId().isBlank()
							&& registration.getClientSecret() != null
							&& !registration.getClientSecret().isBlank();
				})
				.sorted()
				.toList();
	}

	@Override
	public String beginSso(SsoAuthenticationRequest request) {
		SsoIdentity identity = new SsoIdentity(request.provider(), request.subject(), request.email(), request.name());
		if (!SUPPORTED_PROVIDERS.contains(identity.provider())
				|| identity.subject() == null
				|| identity.subject().isBlank()) {
			throw new InvalidCredentialsException();
		}
		Optional<AccountRoute> route = directory.findSsoRoute(identity.provider(), identity.subject());
		return tickets.put(new SsoTicket(
				route.isPresent() ? "LOGIN" : "REGISTER",
				identity,
				route.map(AccountRoute::providerId).orElse(null)));
	}

	@Override
	public IssuedAuthResult login(LoginRequest request) {
		String identifier = request.identifier().trim();
		String identifierType = identifier.indexOf('@') >= 0 ? "EMAIL" : "PHONE";
		AccountRecord account = directory.findAccountByIdentifier(identifierType, identifier)
				.orElseThrow(InvalidCredentialsException::new);
		if (loginSecurity.isLocked(account.providerId())) {
			throw new AccountLockedException();
		}
		if (!"LOCAL".equals(account.authMethod())
				|| account.passwordHash() == null
				|| !passwordEncoder.matches(request.password(), account.passwordHash())) {
			if (loginSecurity.recordFailure(account.providerId(), Duration.ofSeconds(60), Duration.ofMinutes(5))) {
				throw new AccountLockedException();
			}
			throw new InvalidCredentialsException();
		}
		loginSecurity.clearFailures(account.providerId());
		return refreshSessions.issue(sessionFor(account));
	}

	@Override
	public LocalRegistrationResponse registerLocal(LocalRegistrationRequest request) {
		validateLocalRegistration(request);
		String activationToken = randomToken();
		RegistrationFields fields = new RegistrationFields(
				request.email(), request.phone(), request.countryCode(),
				request.companyName(), request.address());
		directory.createLocalAccount(fields, passwordEncoder.encode(request.password()), hash(activationToken));
		try {
			activationEmails.sendActivationEmail(request.email().trim(), activationToken);
		} catch (MailException exception) {
			LOGGER.warn("Activation email delivery failed after local registration; user may request a new link");
		}
		return new LocalRegistrationResponse("ACTIVATION_REQUIRED");
	}

	@Override
	public void activateLocal(String activationToken) {
		if (activationToken == null || activationToken.isBlank()
				|| !directory.activateLocalAccount(hash(activationToken))) {
			throw new InvalidCredentialsException();
		}
	}

	@Override
	public void resendActivation(ActivationResendRequest request) {
		String email = request.email().trim().toLowerCase(Locale.ROOT);
		if (!directory.hasPendingLocalAccount(email)
				|| !loginSecurity.allowActivationResend(email, ACTIVATION_RESEND_LIMIT, ACTIVATION_RESEND_WINDOW)) {
			return;
		}
		String activationToken = randomToken();
		if (directory.refreshLocalActivation(
				email, hash(activationToken), Instant.now().plus(Duration.ofHours(24)))) {
			try {
				activationEmails.sendActivationEmail(email, activationToken);
			} catch (MailException exception) {
				LOGGER.warn("Activation email resend failed; user may request another link");
			}
		}
	}

	@Override
	public void logout(String accessTokenValue, String refreshToken) {
		String refreshOwner = refreshSessions.findOwner(refreshToken)
				.orElseThrow(InvalidCredentialsException::new);
		VerifiedAccessToken accessToken = null;
		if (accessTokenValue != null && !accessTokenValue.isBlank()) {
			try {
				accessToken = accessTokens.verify(accessTokenValue);
			} catch (InvalidCredentialsException ignored) {
				// The valid refresh session remains sufficient authority to log out.
				accessToken = null;
			}
		}
		if (accessToken != null && !accessToken.session().providerId().equals(refreshOwner)) {
			throw new InvalidCredentialsException();
		}
		refreshSessions.delete(refreshToken);
		if (accessToken != null) {
			Duration remaining = Duration.between(Instant.now(), accessToken.expiresAt());
			loginSecurity.revokeAccessToken(
					accessToken.tokenId(),
					remaining.isNegative() || remaining.isZero() ? Duration.ofSeconds(1) : remaining);
		}
	}

	@Override
	public IssuedAuthResult refresh(String refreshToken) {
		String providerId = refreshSessions.findOwner(refreshToken)
				.orElseThrow(InvalidCredentialsException::new);
		AccountRoute route = directory.findRouteByProviderId(providerId)
				.orElseThrow(InvalidCredentialsException::new);
		AccountRecord account = directory.findAccount(route).orElseThrow(InvalidCredentialsException::new);
		return refreshSessions.rotate(refreshToken, sessionFor(account));
	}

	@Override
	public SsoExchangeResult exchangeSsoTicket(SsoTicketRequest request) {
		SsoTicket ticket = tickets.get(request.ticket()).orElseThrow(InvalidCredentialsException::new);
		if ("REGISTER".equals(ticket.type())) {
			List<String> missing = missingFields(ticket.identity());
			return new SsoExchangeResult(new SsoExchangeResponse(
					"REGISTRATION_REQUIRED",
					request.ticket(),
					missing,
					null,
					ticket.identity().email(),
					ticket.identity().name(),
					ticket.identity().provider()), null);
		}
		if (!"LOGIN".equals(ticket.type())) {
			throw new InvalidCredentialsException();
		}
		AccountRoute route = directory.findRouteByProviderId(ticket.providerId())
				.orElseThrow(InvalidCredentialsException::new);
		AccountRecord account = directory.findAccount(route).orElseThrow(InvalidCredentialsException::new);
		verifySsoIdentity(account, ticket.identity());
		IssuedAuthResult issued = issueForTicket(request.ticket(), sessionFor(account, ticket.identity()));
		return new SsoExchangeResult(new SsoExchangeResponse(
				"AUTHENTICATED",
				null,
				List.of(),
				issued.response(),
				null,
				null,
				null), issued.refreshToken());
	}

	@Override
	public IssuedAuthResult registerSso(SsoRegistrationRequest request) {
		SsoTicket ticket = tickets.get(request.ticket()).orElseThrow(InvalidCredentialsException::new);
		if (!"REGISTER".equals(ticket.type())) {
			throw new InvalidCredentialsException();
		}
		String accountEmail = ticket.identity().email();
		if (accountEmail != null && request.email() != null
				&& !accountEmail.equalsIgnoreCase(request.email().trim())) {
			throw new AccountConflictException("Registration email must match the authenticated SSO identity");
		}
		if (accountEmail == null || accountEmail.isBlank()) {
			accountEmail = request.email();
		}
		if (accountEmail == null || accountEmail.isBlank()) {
			throw new AccountConflictException("Email is required when the SSO provider does not supply one");
		}
		if (ticket.identity().email() == null || ticket.identity().email().isBlank()) {
			validateEmail(accountEmail);
		}
		RegistrationFields fields = new RegistrationFields(
				accountEmail,
				request.phone(),
				request.countryCode(),
				request.companyName(),
				request.address());
		// Already there when an earlier try made the account but failed after it: this one only signs in.
		AccountRoute route = directory.findSsoRoute(ticket.identity().provider(), ticket.identity().subject())
				.orElseGet(() -> directory.createSsoAccount(ticket.identity(), fields));
		AccountRecord account = directory.findAccount(route).orElseThrow(
				() -> new AccountUnavailableException("New account could not be read from its shard"));
		verifySsoIdentity(account, ticket.identity());
		directory.cacheRoute("EMAIL", account.email(), route);
		directory.cacheRoute("PHONE", account.phone(), route);
		return issueForTicket(request.ticket(), sessionFor(account, ticket.identity()));
	}

	/** Uses the ticket up last, so a failure before that can be tried again. It still gives one session only. */
	private IssuedAuthResult issueForTicket(String ticket, AccountSession session) {
		IssuedAuthResult issued = refreshSessions.issue(session);
		if (tickets.consume(ticket).isEmpty()) {
			refreshSessions.delete(issued.refreshToken());
			throw new InvalidCredentialsException();
		}
		return issued;
	}

	private static List<String> missingFields(SsoIdentity identity) {
		List<String> missing = new ArrayList<>();
		if (identity.email() == null || identity.email().isBlank()) {
			missing.add("email");
		}
		missing.add("phone");
		missing.add("countryCode");
		missing.add("companyName");
		missing.add("address");
		return List.copyOf(missing);
	}

	private static void verifySsoIdentity(AccountRecord account, SsoIdentity identity) {
		if (!"SSO".equals(account.authMethod())
				|| !identity.provider().equals(account.ssoProvider())
				|| !identity.subject().equals(account.ssoSubject())) {
			throw new InvalidCredentialsException();
		}
	}

	private static void validateLocalRegistration(LocalRegistrationRequest request) {
		if (!request.password().equals(request.repeatPassword())) {
			throw new FieldValidationException("repeatPassword");
		}
		if (request.password().length() < 8
				|| !request.password().matches(".*[0-9].*")
				|| !request.password().matches(".*[^A-Za-z0-9].*")
				|| !request.password().matches(".*[A-Z].*")) {
			throw new FieldValidationException("password");
		}
		validateEmail(request.email());
		if (!request.phone().matches(PhoneNumber.PATTERN)) {
			throw new FieldValidationException("phone");
		}
		String countryCode = request.countryCode().toUpperCase(Locale.ROOT);
		if (!Arrays.asList(Locale.getISOCountries()).contains(countryCode)) {
			throw new FieldValidationException("countryCode");
		}
	}

	/** For an email somebody typed. One that comes from Google, Microsoft or Facebook is kept as it is. */
	private static void validateEmail(String value) {
		String email = value.trim();
		if (email.length() >= 255 || !email.matches("^[A-Za-z0-9_-]+@[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)+$")) {
			throw new FieldValidationException("email");
		}
	}

	private static String randomToken() {
		byte[] bytes = new byte[32];
		TOKEN_RANDOM.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	private static String hash(String value) {
		try {
			byte[] digest = MessageDigest.getInstance("SHA-256")
					.digest(value.getBytes(StandardCharsets.UTF_8));
			return java.util.HexFormat.of().formatHex(digest);
		} catch (NoSuchAlgorithmException exception) {
			throw new IllegalStateException("SHA-256 is required", exception);
		}
	}

	private static AccountSession sessionFor(AccountRecord account) {
		if (account.role() == null || account.role().isBlank() || account.email() == null || account.email().isBlank()) {
			throw new AccountUnavailableException("Stored account identity is incomplete");
		}
		if ("LOCAL".equals(account.authMethod())) {
			return new AccountSession(
					account.providerId(), account.role(), account.email(), "local", null, null, null);
		}
		if (!"SSO".equals(account.authMethod())
				|| account.ssoProvider() == null
				|| account.ssoSubject() == null) {
			throw new AccountUnavailableException("Stored account authentication method is invalid");
		}
		return new AccountSession(
				account.providerId(),
				account.role(),
				account.email(),
				account.ssoProvider(),
				account.ssoSubject(),
				account.ssoEmail(),
				account.ssoDisplayName());
	}

	private static AccountSession sessionFor(AccountRecord account, SsoIdentity identity) {
		verifySsoIdentity(account, identity);
		return new AccountSession(
				account.providerId(),
				account.role(),
				account.email(),
				identity.provider(),
				identity.subject(),
				identity.email(),
				identity.name());
	}
}
