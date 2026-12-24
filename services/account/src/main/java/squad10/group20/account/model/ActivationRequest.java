package squad10.group20.account.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ActivationRequest(@NotBlank @Size(max = 128) String activationToken) {
}
