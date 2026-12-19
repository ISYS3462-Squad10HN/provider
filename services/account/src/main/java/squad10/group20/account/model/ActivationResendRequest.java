package squad10.group20.account.model;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ActivationResendRequest(
		@NotBlank @Email @Size(max = 320) String email) {
}
