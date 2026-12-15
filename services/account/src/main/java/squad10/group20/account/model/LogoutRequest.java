package squad10.group20.account.model;

import jakarta.validation.constraints.NotBlank;

public record LogoutRequest(
		@NotBlank String accessToken,
		@NotBlank String refreshToken) {
}
