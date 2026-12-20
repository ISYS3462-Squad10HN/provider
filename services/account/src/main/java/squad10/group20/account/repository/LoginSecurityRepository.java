package squad10.group20.account.repository;

import java.time.Duration;

public interface LoginSecurityRepository {
	boolean isLocked(String providerId);

	boolean recordFailure(String providerId, Duration attemptWindow, Duration lockDuration);

	boolean allowActivationResend(String normalizedEmail, int limit, Duration window);

	void clearFailures(String providerId);

	void revokeAccessToken(String tokenId, Duration ttl);

	boolean isAccessTokenRevoked(String tokenId);

}
