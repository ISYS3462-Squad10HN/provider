package squad10.group20.account.controller;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.ProviderProfile;
import squad10.group20.account.model.ProviderProfileUpdateRequest;
import squad10.group20.account.model.ProviderCountryUpdateRequest;
import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.directory.AccountDirectoryService;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.ResponseStatus;
import jakarta.validation.Valid;

@RestController
public class ProviderProfileController {
	private final AccountDirectoryService directory;
	private final String publicUrl;

	public ProviderProfileController(AccountDirectoryService directory, AccountProperties properties) {
		this.directory = directory;
		if (properties.getPublicUrl() == null || properties.getPublicUrl().isBlank()) {
			throw new IllegalStateException("ACCOUNT_PUBLIC_URL must be configured");
		}
		this.publicUrl = properties.getPublicUrl().replaceAll("/+$", "");
	}

	@GetMapping("/api/providers/me")
	public ProviderProfile me(@AuthenticationPrincipal AccountSession session) {
		AccountRoute route = directory.findRouteByProviderId(session.providerId())
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		AccountRecord account = directory.findAccount(route)
				.or(() -> directory.findRouteByProviderId(session.providerId())
						.filter(current -> !current.equals(route))
						.flatMap(directory::findAccount))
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
				account.logoVersion() == null ? null : publicUrl + "/api/provider-logos/" + account.providerId() + "?v=" + account.logoVersion(),
				account.authMethod());
	}

	@PutMapping("/api/providers/me")
	public ProviderProfile update(
			@AuthenticationPrincipal AccountSession session,
			@Valid @RequestBody ProviderProfileUpdateRequest request) {
		directory.updateProfile(
				session.providerId(), request.companyName(), request.phone(), request.address(), request.category());
		return me(session);
	}

	@PostMapping(value = "/api/providers/me/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ProviderProfile uploadLogo(
			@AuthenticationPrincipal AccountSession session,
			@RequestParam("file") MultipartFile file) throws java.io.IOException {
		directory.saveLogo(
				session.providerId(),
				file.getBytes(),
				file.getContentType());
		return me(session);
	}

	@DeleteMapping("/api/providers/me/logo")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteLogo(@AuthenticationPrincipal AccountSession session) {
		directory.deleteLogo(session.providerId());
	}

	@PutMapping("/api/providers/me/country")
	public ProviderProfile changeCountry(
			@AuthenticationPrincipal AccountSession session,
			@Valid @RequestBody ProviderCountryUpdateRequest request) {
		directory.changeCountry(session.providerId(), request.countryCode());
		return me(session);
	}
}
