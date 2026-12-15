package squad10.group20.account.repository;

import java.time.Duration;
import java.util.Optional;

public interface RefreshSessionRepository {
	void create(String token, String providerId, Duration ttl);

	Optional<String> findOwner(String token);

	void delete(String token);

	boolean rotate(String oldToken, String newToken, String providerId, Duration ttl);
}
