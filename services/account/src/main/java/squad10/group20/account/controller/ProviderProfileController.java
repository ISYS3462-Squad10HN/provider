package squad10.group20.account.controller;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.ProviderProfile;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.directory.AccountDirectoryService;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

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
				account.role());
	}
}
