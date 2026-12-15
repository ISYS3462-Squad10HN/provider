package squad10.group20.account.controller;

import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.CountryOption;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.LogoutRequest;
import squad10.group20.account.model.RefreshRequest;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicketRequest;
import squad10.group20.account.service.auth.AuthService;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
	private final AuthService authService;

	public AuthController(AuthService authService) {
		this.authService = authService;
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
	public AuthResponse login(@Valid @RequestBody LoginRequest request) {
		return authService.login(request);
	}

	@PostMapping("/register/local")
	public LocalRegistrationResponse registerLocal(@Valid @RequestBody LocalRegistrationRequest request) {
		return authService.registerLocal(request);
	}

	@PostMapping("/activate")
	public void activateLocal(@Valid @RequestBody java.util.Map<String, String> request) {
		authService.activateLocal(request.get("activationToken"));
	}

	@PostMapping("/logout")
	public void logout(@Valid @RequestBody LogoutRequest request) {
		authService.logout(request);
	}

	@PostMapping("/refresh")
	public AuthResponse refresh(@Valid @RequestBody RefreshRequest request) {
		return authService.refresh(request);
	}

	@PostMapping("/sso/exchange")
	public SsoExchangeResponse exchangeSsoTicket(@Valid @RequestBody SsoTicketRequest request) {
		return authService.exchangeSsoTicket(request);
	}

	@PostMapping("/sso/register")
	public AuthResponse registerSso(@Valid @RequestBody SsoRegistrationRequest request) {
		return authService.registerSso(request);
	}
}
