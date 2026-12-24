package squad10.group20.account.service.directory;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.ProviderLogo;

import java.util.Optional;
import java.time.Instant;

public interface AccountDirectoryService {
	Optional<AccountRoute> findRoute(String identifierType, String identifier);

	Optional<AccountRecord> findAccountByIdentifier(String identifierType, String identifier);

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

	Optional<ProviderLogo> findLogo(String providerId);

	void changeCountry(String providerId, String countryCode);

	void cacheRoute(String identifierType, String identifier, AccountRoute route);
}
