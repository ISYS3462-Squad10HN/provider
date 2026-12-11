package squad10.group20.account.repository;

import squad10.group20.account.model.AccountRoute;

import java.util.Optional;

public interface AccountRouteCache {
	Optional<AccountRoute> get(String identifierType, String normalizedIdentifier);

	void put(String identifierType, String normalizedIdentifier, AccountRoute route);

	void delete(String identifierType, String normalizedIdentifier);
}
