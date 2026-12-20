package squad10.group20.account.service.directory;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.RegistrationFields;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.repository.AccountRepository;
import squad10.group20.account.repository.AccountRouteCache;

import java.util.Locale;
import java.util.Optional;
import java.time.Instant;

import org.springframework.stereotype.Service;
import squad10.group20.account.service.LoginCircuitBreakers;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.FieldValidationException;
import squad10.group20.account.service.ShardResolver;

@Service
public class AccountDirectoryServiceImpl implements AccountDirectoryService {
	private final AccountRepository repository;
	private final AccountRouteCache routeCache;
	private final LoginCircuitBreakers circuitBreakers;
	private final ShardResolver shardResolver;

	public AccountDirectoryServiceImpl(
			AccountRepository repository,
			AccountRouteCache routeCache,
			LoginCircuitBreakers circuitBreakers,
			ShardResolver shardResolver) {
		this.repository = repository;
		this.routeCache = routeCache;
		this.circuitBreakers = circuitBreakers;
		this.shardResolver = shardResolver;
	}

	@Override
	public Optional<AccountRoute> findRoute(String identifierType, String identifier) {
		String normalized = normalize(identifierType, identifier);
		Optional<AccountRoute> cached = routeCache.get(identifierType, normalized);
		if (cached.isPresent()) {
			return cached;
		}
		Optional<AccountRoute> route = circuitBreakers.call(
				"directory",
				() -> repository.findRoute(identifierType, normalized));
		route.ifPresent(value -> routeCache.put(identifierType, normalized, value));
		return route;
	}

	@Override
	public Optional<AccountRecord> findAccountByIdentifier(String identifierType, String identifier) {
		String normalized = normalize(identifierType, identifier);
		Optional<AccountRoute> route = findRoute(identifierType, normalized);
		if (route.isEmpty()) {
			return Optional.empty();
		}
		Optional<AccountRecord> account = route.flatMap(this::findAccount);
		if (account.filter(value -> matches(value, identifierType, normalized)).isPresent()) {
			return account;
		}
		route.ifPresent(value -> routeCache.delete(identifierType, normalized));
		Optional<AccountRoute> authoritative = circuitBreakers.call(
				"directory",
				() -> repository.findRoute(identifierType, normalized));
		authoritative.ifPresent(value -> routeCache.put(identifierType, normalized, value));
		return authoritative.flatMap(this::findAccount)
				.filter(value -> matches(value, identifierType, normalized));
	}

	@Override
	public Optional<AccountRoute> findSsoRoute(String provider, String subject) {
		return circuitBreakers.call("directory", () -> repository.findSsoRoute(provider, subject));
	}

	@Override
	public Optional<AccountRoute> findRouteByProviderId(String providerId) {
		return circuitBreakers.call("directory", () -> repository.findRouteByProviderId(providerId));
	}

	@Override
	public Optional<AccountRecord> findAccount(AccountRoute route) {
		return circuitBreakers.call(route.shardId(), () -> repository.findAccount(route));
	}

	@Override
	public AccountRoute createSsoAccount(SsoIdentity identity, RegistrationFields fields) {
		return repository.createSsoAccount(identity, fields);
	}

	@Override
	public AccountRoute createLocalAccount(
			RegistrationFields fields, String passwordHash, String activationTokenHash) {
		return repository.createLocalAccount(fields, passwordHash, activationTokenHash);
	}

	@Override
	public boolean activateLocalAccount(String activationTokenHash) {
		return repository.activateLocalAccount(activationTokenHash);
	}

	@Override
	public boolean refreshLocalActivation(String email, String activationTokenHash, Instant expiresAt) {
		return repository.refreshLocalActivation(email, activationTokenHash, expiresAt);
	}

	@Override
	public boolean hasPendingLocalAccount(String email) {
		return repository.hasPendingLocalAccount(email);
	}

	@Override
	public void updateProfile(String providerId, String companyName, String phone, String address) {
		AccountRoute route = findRouteByProviderId(providerId)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		AccountRecord current = findAccount(route)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		String normalizedPhone = phone.trim();
		repository.updateProfile(providerId, companyName.trim(), normalizedPhone, address.trim());
		if (!current.phone().equals(normalizedPhone)) {
			routeCache.delete("PHONE", current.phone());
			AccountRoute updatedRoute = findRouteByProviderId(providerId)
					.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
			routeCache.put("PHONE", normalizedPhone, updatedRoute);
		}
	}

	@Override
	public void changeCountry(String providerId, String countryCode) {
		String normalizedCountry = countryCode.trim().toUpperCase(Locale.ROOT);
		if (!java.util.Arrays.asList(Locale.getISOCountries()).contains(normalizedCountry)) {
			throw new FieldValidationException("countryCode");
		}
		String targetShard = shardResolver.resolve(normalizedCountry);
		AccountRoute currentRoute = findRouteByProviderId(providerId)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		AccountRecord current = findAccount(currentRoute)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		if (current.countryCode().equals(normalizedCountry)) {
			return;
		}
		AccountRoute updatedRoute = repository.changeCountry(providerId, normalizedCountry, targetShard);
		routeCache.delete("EMAIL", current.email());
		routeCache.delete("PHONE", current.phone());
		routeCache.put("EMAIL", current.email(), updatedRoute);
		routeCache.put("PHONE", current.phone(), updatedRoute);
	}

	@Override
	public void cacheRoute(String identifierType, String identifier, AccountRoute route) {
		routeCache.put(identifierType, normalize(identifierType, identifier), route);
	}

	private static boolean matches(AccountRecord account, String type, String identifier) {
		return switch (type) {
			case "EMAIL" -> account.email().equalsIgnoreCase(identifier);
			case "PHONE" -> account.phone().equals(identifier);
			default -> false;
		};
	}

	private static String normalize(String type, String value) {
		return switch (type) {
			case "EMAIL" -> value.trim().toLowerCase(Locale.ROOT);
			case "PHONE" -> value.trim();
			default -> throw new IllegalArgumentException("Unsupported login identifier type");
		};
	}

}
