package squad10.group20.account.repository;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.ProviderLogo;

import java.util.Optional;
import java.time.Instant;

public interface AccountRepository {
	Optional<AccountRoute> findRoute(String identifierType, String identifier);
	boolean isCurrentRoute(String identifierType, String identifier, AccountRoute route);

	Optional<AccountRoute> findSsoRoute(String provider, String subject);

	Optional<AccountRoute> findRouteByProviderId(String providerId);

	Optional<AccountRecord> findAccount(AccountRoute route);

	AccountRoute createSsoAccount(SsoIdentity identity, RegistrationFields fields);

	AccountRoute createLocalAccount(RegistrationFields fields, String passwordHash, String activationTokenHash);

	boolean activateLocalAccount(String activationTokenHash);

	boolean refreshLocalActivation(String email, String activationTokenHash, Instant expiresAt);

	boolean hasPendingLocalAccount(String email);

	void updateProfile(String providerId, String companyName, String phone, String address, String category);

	void saveLogo(String providerId, byte[] content, String contentType);

	void deleteLogo(String providerId);

	Optional<ProviderLogo> findLogo(AccountRoute route);

	AccountRoute changeCountry(String providerId, String countryCode, String targetShardId);

	void finishRelocation(String providerId, String oldShardId);
}
