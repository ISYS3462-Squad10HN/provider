package squad10.group20.account.model;

import java.time.Instant;

public record AuthResponse(String accessToken, String tokenType, Instant accessTokenExpiresAt) {
}
