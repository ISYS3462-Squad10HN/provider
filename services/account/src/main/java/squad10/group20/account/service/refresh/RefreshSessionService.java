package squad10.group20.account.service.refresh;

import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.IssuedAuthResult;

import java.util.Optional;

public interface RefreshSessionService {
	IssuedAuthResult issue(AccountSession session);

	Optional<String> findOwner(String refreshToken);

	void delete(String refreshToken);

	IssuedAuthResult rotate(String oldToken, AccountSession session);
}
