package squad10.group20.account.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LocalRegistrationRequest(
		@NotBlank @Size(max = 320) String email,
		@NotBlank @Size(max = 32) String phone,
		@NotBlank @Size(min = 2, max = 2) String countryCode,
		@NotBlank @Size(max = 200) String companyName,
		@NotBlank @Size(max = 500) String address,
		@NotBlank @Size(max = 200) String password,
		@NotBlank @Size(max = 200) String repeatPassword) {
}
