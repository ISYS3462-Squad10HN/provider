package squad10.group20.account.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record ProviderCountryUpdateRequest(
		@NotBlank @Pattern(regexp = "^[A-Za-z]{2}$") String countryCode) {
}
