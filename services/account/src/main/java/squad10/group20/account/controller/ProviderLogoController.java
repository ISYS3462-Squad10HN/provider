package squad10.group20.account.controller;

import squad10.group20.account.model.ProviderLogo;
import squad10.group20.account.service.directory.AccountDirectoryService;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProviderLogoController {
	private final AccountDirectoryService directory;

	public ProviderLogoController(AccountDirectoryService directory) {
		this.directory = directory;
	}

	@GetMapping("/api/provider-logos/{providerId}")
	public ResponseEntity<byte[]> logo(@PathVariable String providerId) {
		return directory.findLogo(providerId)
				.map(ProviderLogoController::response)
				.orElseGet(() -> ResponseEntity.notFound().build());
	}

	private static ResponseEntity<byte[]> response(ProviderLogo logo) {
		return ResponseEntity.ok()
				.contentType(MediaType.parseMediaType(logo.contentType()))
				.header("X-Content-Type-Options", "nosniff")
				.cacheControl(CacheControl.noStore())
				.body(logo.content());
	}
}
