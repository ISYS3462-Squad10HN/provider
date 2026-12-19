package squad10.group20.account.controller;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.ActivationRequest;
import squad10.group20.account.model.ActivationResendRequest;
import squad10.group20.account.model.ActivationResendResponse;
import squad10.group20.account.model.CountryOption;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoExchangeResult;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicketRequest;
import squad10.group20.account.service.auth.AuthService;
import squad10.group20.account.service.InvalidCredentialsException;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.time.Duration;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
	private static final String REFRESH_COOKIE = "refresh_token";
	private static final String REFRESH_COOKIE_PATH = "/api/auth";

	private final AuthService authService;
	private final Duration refreshTokenTtl;

	public AuthController(AuthService authService, AccountProperties properties) {
		this.authService = authService;
		this.refreshTokenTtl = properties.getRefreshTokenTtl();
	}

	@GetMapping("/sso/providers")
	public List<String> providers() {
		return authService.providers();
	}

	@GetMapping("/countries")
	public List<CountryOption> countries() {
		return Arrays.stream(Locale.getISOCountries())
				.map(code -> new CountryOption(code, Locale.of("", code).getDisplayCountry(Locale.ENGLISH)))
				.sorted((left, right) -> left.name().compareToIgnoreCase(right.name()))
				.toList();
	}

	@PostMapping("/login")
	public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
		return withRefreshCookie(authService.login(request));
	}

	@PostMapping("/register/local")
	public LocalRegistrationResponse registerLocal(@Valid @RequestBody LocalRegistrationRequest request) {
		return authService.registerLocal(request);
	}

	@PostMapping("/activate")
	public void activateLocal(@Valid @RequestBody ActivationRequest request) {
		authService.activateLocal(request.activationToken());
	}

	@PostMapping("/activation/resend")
	public ActivationResendResponse resendActivation(@Valid @RequestBody ActivationResendRequest request) {
		authService.resendActivation(request);
		return new ActivationResendResponse("ACTIVATION_EMAIL_SENT");
	}

	@PostMapping("/logout")
	public ResponseEntity<Void> logout(
			@RequestHeader(name = HttpHeaders.AUTHORIZATION, required = false) String authorization,
			@CookieValue(name = REFRESH_COOKIE, required = false) String refreshToken) {
		authService.logout(optionalBearerToken(authorization), requiredRefreshToken(refreshToken));
		return ResponseEntity.noContent()
				.header(HttpHeaders.SET_COOKIE, refreshCookie("", Duration.ZERO).toString())
				.build();
	}

	@PostMapping("/refresh")
	public ResponseEntity<AuthResponse> refresh(
			@CookieValue(name = REFRESH_COOKIE, required = false) String refreshToken) {
		return withRefreshCookie(authService.refresh(requiredRefreshToken(refreshToken)));
	}

	@PostMapping("/sso/exchange")
	public ResponseEntity<SsoExchangeResponse> exchangeSsoTicket(@Valid @RequestBody SsoTicketRequest request) {
		SsoExchangeResult result = authService.exchangeSsoTicket(request);
		ResponseEntity.BodyBuilder response = ResponseEntity.ok();
		if (result.refreshToken() != null) {
			response.header(HttpHeaders.SET_COOKIE, refreshCookie(result.refreshToken(), refreshTokenTtl).toString());
		}
		return response.body(result.response());
	}

	@PostMapping("/sso/register")
	public ResponseEntity<AuthResponse> registerSso(@Valid @RequestBody SsoRegistrationRequest request) {
		return withRefreshCookie(authService.registerSso(request));
	}

	private ResponseEntity<AuthResponse> withRefreshCookie(IssuedAuthResult result) {
		return ResponseEntity.ok()
				.header(HttpHeaders.SET_COOKIE, refreshCookie(result.refreshToken(), refreshTokenTtl).toString())
				.body(result.response());
	}

	private static ResponseCookie refreshCookie(String value, Duration maxAge) {
		return ResponseCookie.from(REFRESH_COOKIE, value)
				.httpOnly(true)
				.secure(true)
				.sameSite("Strict")
				.path(REFRESH_COOKIE_PATH)
				.maxAge(maxAge)
				.build();
	}

	private static String requiredRefreshToken(String refreshToken) {
		if (refreshToken == null || refreshToken.isBlank()) {
			throw new InvalidCredentialsException();
		}
		return refreshToken;
	}

	private static String optionalBearerToken(String authorization) {
		if (authorization == null || !authorization.startsWith("Bearer ")) {
			return null;
		}
		String token = authorization.substring(7);
		return token.isBlank() ? null : token;
	}
}
