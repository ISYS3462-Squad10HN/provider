package squad10.group20.account.service.refresh;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.IssuedAccessToken;
import squad10.group20.account.repository.RefreshSessionRepository;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;

import org.springframework.stereotype.Service;
import squad10.group20.account.service.AccessTokenService;
import squad10.group20.account.service.InvalidCredentialsException;

@Service
public class RefreshSessionServiceImpl implements RefreshSessionService {
	private static final SecureRandom RANDOM = new SecureRandom();

	private final RefreshSessionRepository repository;
	private final Duration ttl;
	private final AccessTokenService accessTokens;

	public RefreshSessionServiceImpl(
			RefreshSessionRepository repository,
			AccountProperties properties,
			AccessTokenService accessTokens) {
		this.repository = repository;
		this.ttl = properties.getRefreshTokenTtl();
		this.accessTokens = accessTokens;
		if (ttl.isNegative() || ttl.isZero() || ttl.getSeconds() < 1) {
			throw new IllegalStateException("Refresh-token TTL must be at least one second");
		}
		if (Duration.ofSeconds(ttl.getSeconds()).compareTo(properties.getAccessTokenTtl()) <= 0) {
			throw new IllegalStateException("Refresh-token TTL must be longer than the access-token TTL");
		}
	}

	@Override
	public IssuedAuthResult issue(AccountSession session) {
		String refreshToken = generateToken();
		IssuedAccessToken accessToken = accessTokens.issue(session);
		repository.create(refreshToken, session.providerId(), ttl);
		return response(accessToken, refreshToken);
	}

	@Override
	public Optional<String> findOwner(String refreshToken) {
		return repository.findOwner(refreshToken);
	}

	@Override
	public void delete(String refreshToken) {
		repository.delete(refreshToken);
	}

	@Override
	public IssuedAuthResult rotate(String oldToken, AccountSession session) {
		String newRefreshToken = generateToken();
		IssuedAccessToken accessToken = accessTokens.issue(session);
		if (!repository.rotate(oldToken, newRefreshToken, session.providerId(), ttl)) {
			throw new InvalidCredentialsException();
		}
		return response(accessToken, newRefreshToken);
	}

	private IssuedAuthResult response(IssuedAccessToken accessToken, String refreshToken) {
		return new IssuedAuthResult(
				new AuthResponse(accessToken.compactToken(), "Bearer", accessToken.expiresAt()),
				refreshToken);
	}

	private static String generateToken() {
		byte[] value = new byte[32];
		RANDOM.nextBytes(value);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
	}
}
