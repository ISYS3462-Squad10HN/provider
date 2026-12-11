package squad10.group20.account.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SsoRegistrationRequest(
		@NotBlank @Size(max = 320) String ticket,
		@Size(max = 320) String email,
		@NotBlank @Pattern(regexp = "^\\+[1-9][0-9]{1,14}$") String phone,
		@NotBlank @Pattern(regexp = "^[A-Za-z]{2}$") String countryCode,
		@NotBlank @Size(max = 200) String companyName,
		@NotBlank @Size(max = 500) String address) {
}
