package squad10.group20.account.controller;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.ProviderProfile;
import squad10.group20.account.model.ProviderProfileUpdateRequest;
import squad10.group20.account.model.ProviderCountryUpdateRequest;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.directory.AccountDirectoryService;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import jakarta.validation.Valid;

@RestController
public class ProviderProfileController {
	private final AccountDirectoryService directory;

	public ProviderProfileController(AccountDirectoryService directory) {
		this.directory = directory;
	}

	@GetMapping("/api/providers/me")
	public ProviderProfile me(@AuthenticationPrincipal AccountSession session) {
		AccountRoute route = directory.findRouteByProviderId(session.providerId())
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		AccountRecord account = directory.findAccount(route)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		return new ProviderProfile(
				account.providerId(),
				account.email(),
				account.companyName(),
				account.phone(),
				account.countryCode(),
				account.address(),
				account.role(),
				account.category(),
				account.logoUrl(),
				account.authMethod());
	}

	@PutMapping("/api/providers/me")
	public ProviderProfile update(
			@AuthenticationPrincipal AccountSession session,
			@Valid @RequestBody ProviderProfileUpdateRequest request) {
		directory.updateProfile(
				session.providerId(), request.companyName(), request.phone(), request.address());
		return me(session);
	}

	@PutMapping("/api/providers/me/country")
	public ProviderProfile changeCountry(
			@AuthenticationPrincipal AccountSession session,
			@Valid @RequestBody ProviderCountryUpdateRequest request) {
		directory.changeCountry(session.providerId(), request.countryCode());
		return me(session);
	}
}
