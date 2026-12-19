package squad10.group20.account.model;

import java.time.Instant;

public record IssuedAccessToken(String compactToken, String tokenId, Instant expiresAt) {
}
