package squad10.group20.account.service;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.IssuedAccessToken;
import squad10.group20.account.model.VerifiedAccessToken;

import java.text.ParseException;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import squad10.group20.account.repository.LoginSecurityRepository;

import com.nimbusds.jose.EncryptionMethod;
import com.nimbusds.jose.JWEAlgorithm;
import com.nimbusds.jose.JWEHeader;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.crypto.DirectDecrypter;
import com.nimbusds.jose.crypto.DirectEncrypter;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.EncryptedJWT;

@Service
public class AccessTokenService {
	private static final String ISSUER = "roomscanner-provider-account";
	private final byte[] key;
	private final Duration ttl;
	private LoginSecurityRepository loginSecurity;

	public AccessTokenService(AccountProperties properties) {
		if (properties.getJweKey() == null || properties.getJweKey().isBlank()) {
			throw new IllegalStateException("ACCOUNT_JWE_KEY must be configured");
		}
		try {
			this.key = Base64.getDecoder().decode(properties.getJweKey());
		} catch (IllegalArgumentException exception) {
			throw new IllegalStateException("ACCOUNT_JWE_KEY must be base64-encoded", exception);
		}
		if (key.length != 32) {
			throw new IllegalStateException("ACCOUNT_JWE_KEY must decode to exactly 32 bytes");
		}
		this.ttl = properties.getAccessTokenTtl();
		if (ttl.isNegative() || ttl.isZero()) {
			throw new IllegalStateException("Access-token TTL must be positive");
		}
	}

	@Autowired
	public AccessTokenService(AccountProperties properties, LoginSecurityRepository loginSecurity) {
		this(properties);
		this.loginSecurity = loginSecurity;
	}

	public IssuedAccessToken issue(AccountSession session) {
		Instant issuedAt = Instant.now();
		Instant expiresAt = issuedAt.plus(ttl);
		String tokenId = UUID.randomUUID().toString();
		Map<String, Object> identity = new LinkedHashMap<>();
		putIfPresent(identity, "provider", session.authProvider());
		putIfPresent(identity, "email", session.identityEmail());
		putIfPresent(identity, "subject", session.identitySubject());
		putIfPresent(identity, "name", session.identityName());

		JWTClaimsSet claims = new JWTClaimsSet.Builder()
				.issuer(ISSUER)
				.subject(session.providerId())
				.issueTime(Date.from(issuedAt))
				.expirationTime(Date.from(expiresAt))
				.jwtID(tokenId)
				.claim("email", session.profileEmail())
				.claim("role", session.role())
				.claim("identity", identity)
				.build();
		try {
			EncryptedJWT encrypted = new EncryptedJWT(
					new JWEHeader.Builder(JWEAlgorithm.DIR, EncryptionMethod.A256GCM).contentType("JWT").build(),
					claims);
			encrypted.encrypt(new DirectEncrypter(key));
			return new IssuedAccessToken(encrypted.serialize(), tokenId, expiresAt);
		} catch (JOSEException exception) {
			throw new IllegalStateException("Could not encrypt application access token", exception);
		}
	}

	public VerifiedAccessToken verify(String compactToken) {
		try {
			EncryptedJWT encrypted = EncryptedJWT.parse(compactToken);
			if (!JWEAlgorithm.DIR.equals(encrypted.getHeader().getAlgorithm())
					|| !EncryptionMethod.A256GCM.equals(encrypted.getHeader().getEncryptionMethod())) {
				throw new InvalidCredentialsException();
			}
			encrypted.decrypt(new DirectDecrypter(key));
			JWTClaimsSet claims = encrypted.getJWTClaimsSet();
			Date expiresAt = claims.getExpirationTime();
			if (!ISSUER.equals(claims.getIssuer()) || expiresAt == null || !expiresAt.toInstant().isAfter(Instant.now())) {
				throw new InvalidCredentialsException();
			}
			String subject = claims.getSubject();
			String role = claims.getStringClaim("role");
			Map<String, Object> identity = claims.getJSONObjectClaim("identity");
			String email = claims.getStringClaim("email");
			String provider = stringClaim(identity, "provider");
			String identitySubject = stringClaim(identity, "subject");
			String name = stringClaim(identity, "name");
			String tokenId = claims.getJWTID();
			if (isBlank(subject) || isBlank(role) || isBlank(provider) || isBlank(tokenId)) {
				throw new InvalidCredentialsException();
			}
			if (loginSecurity != null && loginSecurity.isAccessTokenRevoked(tokenId)) {
				throw new InvalidCredentialsException();
			}
			return new VerifiedAccessToken(
					new AccountSession(subject, role, email, provider, identitySubject,
							stringClaim(identity, "email"), name),
					tokenId,
					expiresAt.toInstant());
		} catch (ParseException | JOSEException exception) {
			throw new InvalidCredentialsException();
		}
	}

	private static void putIfPresent(Map<String, Object> claims, String key, String value) {
		if (value != null) {
			claims.put(key, value);
		}
	}

	private static String stringClaim(Map<String, Object> claims, String key) {
		if (claims == null) {
			return null;
		}
		Object value = claims.get(key);
		return value == null ? null : value.toString();
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}

	public Duration ttl() {
		return ttl;
	}
}
