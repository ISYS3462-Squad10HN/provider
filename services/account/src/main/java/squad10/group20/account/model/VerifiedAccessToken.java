package squad10.group20.account.model;

import java.time.Instant;

public record VerifiedAccessToken(AccountSession session, String tokenId, Instant expiresAt) {
}
