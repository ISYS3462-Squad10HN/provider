package squad10.group20.account.service.auth;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.LogoutRequest;
import squad10.group20.account.model.RefreshRequest;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.model.SsoExchangeResponse;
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
import java.util.Base64;
import java.util.Locale;
import java.util.Arrays;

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
	private static final Set<String> SUPPORTED_PROVIDERS = Set.of("google", "microsoft", "facebook");

	private final AccountDirectoryService directory;
	private final SsoTicketRepository tickets;
	private final RefreshSessionService refreshSessions;
	private final PasswordEncoder passwordEncoder;
	private final ClientRegistrationRepository registrations;
	private final LoginSecurityRepository loginSecurity;
	private final AccessTokenService accessTokens;

	public AuthServiceImpl(
			AccountDirectoryService directory,
			SsoTicketRepository tickets,
			RefreshSessionService refreshSessions,
			PasswordEncoder passwordEncoder,
			ClientRegistrationRepository registrations,
			LoginSecurityRepository loginSecurity,
			AccessTokenService accessTokens) {
		this.directory = directory;
		this.tickets = tickets;
		this.refreshSessions = refreshSessions;
		this.passwordEncoder = passwordEncoder;
		this.registrations = registrations;
		this.loginSecurity = loginSecurity;
		this.accessTokens = accessTokens;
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
	public AuthResponse login(LoginRequest request) {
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
		AccountRoute route = directory.createLocalAccount(
				fields, passwordEncoder.encode(request.password()), hash(activationToken));
		return new LocalRegistrationResponse("ACTIVATION_REQUIRED", activationToken);
	}

	@Override
	public void activateLocal(String activationToken) {
		if (activationToken == null || activationToken.isBlank()
				|| !directory.activateLocalAccount(hash(activationToken))) {
			throw new InvalidCredentialsException();
		}
	}

	@Override
	public void logout(LogoutRequest request) {
		VerifiedAccessToken accessToken = accessTokens.verify(request.accessToken());
		String refreshOwner = refreshSessions.findOwner(request.refreshToken())
				.orElseThrow(InvalidCredentialsException::new);
		if (!accessToken.session().providerId().equals(refreshOwner)) {
			throw new InvalidCredentialsException();
		}
		Duration remaining = Duration.between(java.time.Instant.now(), accessToken.expiresAt());
		refreshSessions.delete(request.refreshToken());
		loginSecurity.revokeAccessToken(
				accessToken.tokenId(),
				remaining.isNegative() || remaining.isZero() ? Duration.ofSeconds(1) : remaining);
	}

	@Override
	public AuthResponse refresh(RefreshRequest request) {
		String providerId = refreshSessions.findOwner(request.refreshToken())
				.orElseThrow(InvalidCredentialsException::new);
		AccountRoute route = directory.findRouteByProviderId(providerId)
				.orElseThrow(InvalidCredentialsException::new);
		AccountRecord account = directory.findAccount(route).orElseThrow(InvalidCredentialsException::new);
		return refreshSessions.rotate(request.refreshToken(), sessionFor(account));
	}

	@Override
	public SsoExchangeResponse exchangeSsoTicket(SsoTicketRequest request) {
		SsoTicket ticket = tickets.get(request.ticket()).orElseThrow(InvalidCredentialsException::new);
		if ("REGISTER".equals(ticket.type())) {
			List<String> missing = missingFields(ticket.identity());
			return new SsoExchangeResponse(
					"REGISTRATION_REQUIRED",
					request.ticket(),
					missing,
					null,
					ticket.identity().email(),
					ticket.identity().name(),
					ticket.identity().provider());
		}
		if (!"LOGIN".equals(ticket.type())) {
			throw new InvalidCredentialsException();
		}
		AccountRoute route = directory.findRouteByProviderId(ticket.providerId())
				.orElseThrow(InvalidCredentialsException::new);
		AccountRecord account = directory.findAccount(route).orElseThrow(InvalidCredentialsException::new);
		verifySsoIdentity(account, ticket.identity());
		tickets.consume(request.ticket()).orElseThrow(InvalidCredentialsException::new);
		return new SsoExchangeResponse(
				"AUTHENTICATED",
				null,
				List.of(),
				refreshSessions.issue(sessionFor(account, ticket.identity())),
				null,
				null,
				null);
	}

	@Override
	public AuthResponse registerSso(SsoRegistrationRequest request) {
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
		RegistrationFields fields = new RegistrationFields(
				accountEmail,
				request.phone(),
				request.countryCode(),
				request.companyName(),
				request.address());
		AccountRoute route = directory.createSsoAccount(ticket.identity(), fields);
		directory.cacheRoute("EMAIL", fields.email(), route);
		directory.cacheRoute("PHONE", fields.phone(), route);
		tickets.consume(request.ticket()).orElseThrow(InvalidCredentialsException::new);
		AccountRecord account = directory.findAccount(route).orElseThrow(
				() -> new AccountUnavailableException("New account could not be read from its shard"));
		return refreshSessions.issue(sessionFor(account, ticket.identity()));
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
		String email = request.email().trim();
		if (email.length() >= 255 || email.indexOf('@') != email.lastIndexOf('@')
				|| !email.matches("^[A-Za-z0-9_-]+@[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)+$")) {
			throw new FieldValidationException("email");
		}
		if (!request.phone().matches("^\\+[1-9][0-9]{1,11}$")) {
			throw new FieldValidationException("phone");
		}
		String countryCode = request.countryCode().toUpperCase(Locale.ROOT);
		if (!Arrays.asList(Locale.getISOCountries()).contains(countryCode)) {
			throw new FieldValidationException("countryCode");
		}
	}

	private static String randomToken() {
		byte[] bytes = new byte[32];
		new SecureRandom().nextBytes(bytes);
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
