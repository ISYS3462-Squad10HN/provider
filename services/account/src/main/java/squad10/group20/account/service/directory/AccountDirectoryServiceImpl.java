package squad10.group20.account.service.directory;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.ProviderLogo;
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
	public void updateProfile(String providerId, String companyName, String phone, String address, String category) {
		AccountRoute route = findRouteByProviderId(providerId)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		AccountRecord current = findAccount(route)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		String normalizedPhone = phone.trim();
		repository.updateProfile(providerId, companyName.trim(), normalizedPhone, address.trim(), category);
		if (!current.phone().equals(normalizedPhone)) {
			routeCache.delete("PHONE", current.phone());
			AccountRoute updatedRoute = findRouteByProviderId(providerId)
					.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
			routeCache.put("PHONE", normalizedPhone, updatedRoute);
		}
	}

	@Override
	public void saveLogo(String providerId, byte[] content, String contentType) {
		if (!validLogo(content, contentType)) {
			throw new FieldValidationException("file");
		}
		AccountRoute route = findRouteByProviderId(providerId)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		ProviderLogo logo = resizeLogo(content, contentType);
		repository.saveLogo(route, logo.content(), logo.contentType());
	}

	@Override
	public void deleteLogo(String providerId) {
		AccountRoute route = findRouteByProviderId(providerId)
				.orElseThrow(() -> new AccountUnavailableException("Provider account is unavailable"));
		repository.deleteLogo(route);
	}

	@Override
	public Optional<ProviderLogo> findLogo(String providerId) {
		return findRouteByProviderId(providerId).flatMap(repository::findLogo);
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

	static ProviderLogo resizeLogo(byte[] content, String contentType) {
		try (var input = javax.imageio.ImageIO.createImageInputStream(new java.io.ByteArrayInputStream(content))) {
			var readers = javax.imageio.ImageIO.getImageReaders(input);
			if (!readers.hasNext()) throw new FieldValidationException("file");
			var reader = readers.next();
			try {
				reader.setInput(input);
				int width = reader.getWidth(0), height = reader.getHeight(0);
				if (Math.min(width, height) < 48 || (long) width * height > 25_000_000)
					throw new FieldValidationException("file");
				var source = reader.read(0);
				if (Math.max(width, height) <= 512) return new ProviderLogo(content, contentType);
				double scale = 512.0 / Math.max(width, height);
				var image = new java.awt.image.BufferedImage(Math.max(1, (int) Math.round(width * scale)),
						Math.max(1, (int) Math.round(height * scale)), "image/jpeg".equals(contentType)
						? java.awt.image.BufferedImage.TYPE_INT_RGB : java.awt.image.BufferedImage.TYPE_INT_ARGB);
				var graphics = image.createGraphics();
				try {
					graphics.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION,
							java.awt.RenderingHints.VALUE_INTERPOLATION_BICUBIC);
					graphics.drawImage(source, 0, 0, image.getWidth(), image.getHeight(), null);
				} finally {
					graphics.dispose();
				}
				var output = new java.io.ByteArrayOutputStream();
				javax.imageio.ImageIO.write(image, "image/jpeg".equals(contentType) ? "jpeg" : "png", output);
				return new ProviderLogo(output.toByteArray(), contentType);
			} finally {
				reader.dispose();
			}
		} catch (java.io.IOException exception) {
			throw new FieldValidationException("file");
		}
	}

	private static boolean validLogo(byte[] bytes, String contentType) {
		if (bytes == null || bytes.length == 0 || bytes.length > 5 * 1024 * 1024) {
			return false;
		}
		boolean png = bytes.length >= 8 && (bytes[0] & 255) == 137 && bytes[1] == 80
				&& bytes[2] == 78 && bytes[3] == 71 && bytes[4] == 13
				&& bytes[5] == 10 && bytes[6] == 26 && bytes[7] == 10;
		boolean jpeg = bytes.length >= 3 && (bytes[0] & 255) == 255
				&& (bytes[1] & 255) == 216 && (bytes[2] & 255) == 255;
		return png && "image/png".equals(contentType)
				|| jpeg && "image/jpeg".equals(contentType);
	}

}
