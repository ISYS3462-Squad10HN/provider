package squad10.group20.account.service.refresh;

import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.AuthResponse;

import java.util.Optional;

public interface RefreshSessionService {
	AuthResponse issue(AccountSession session);

	Optional<String> findOwner(String refreshToken);

	void delete(String refreshToken);

	AuthResponse rotate(String oldToken, AccountSession session);
}
