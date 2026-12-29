package squad10.group20.subscription.config;

import java.text.ParseException;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.nimbusds.jose.EncryptionMethod;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWEAlgorithm;
import com.nimbusds.jose.crypto.DirectDecrypter;
import com.nimbusds.jwt.EncryptedJWT;
import com.nimbusds.jwt.JWTClaimsSet;

/**
 * Opens the access tokens the account service issues, as the gateway does. The key, algorithm, issuer and claims
 * must match the account service's {@code AccessTokenService}. This is the only class that knows the key.
 */
@Component
class AccessTokens {
	static final String ISSUER = "roomscanner-provider-account";
	static final String ROLE = "PROVIDER_RECEPTIONIST";
	private final byte[] key;

	record Token(String id, String providerId) {
	}

	AccessTokens(SubscriptionSettings settings) {
		try {
			key = Base64.getDecoder().decode(settings.jweKey() == null ? "" : settings.jweKey());
		} catch (IllegalArgumentException exception) {
			throw new IllegalStateException("ACCOUNT_JWE_KEY must be base64-encoded", exception);
		}
		if (key.length != 32) {
			throw new IllegalStateException("ACCOUNT_JWE_KEY must be set and decode to exactly 32 bytes");
		}
	}

	/** The token's identity, or empty when it is damaged, expired or not made by the account service. */
	Optional<Token> open(String compactToken) {
		try {
			EncryptedJWT encrypted = EncryptedJWT.parse(compactToken);
			if (!JWEAlgorithm.DIR.equals(encrypted.getHeader().getAlgorithm())
					|| !EncryptionMethod.A256GCM.equals(encrypted.getHeader().getEncryptionMethod())) {
				return Optional.empty();
			}
			encrypted.decrypt(new DirectDecrypter(key));
			JWTClaimsSet claims = encrypted.getJWTClaimsSet();
			Date expiresAt = claims.getExpirationTime();
			if (!ISSUER.equals(claims.getIssuer()) || expiresAt == null || !expiresAt.toInstant().isAfter(Instant.now())
					|| isBlank(claims.getSubject()) || isBlank(claims.getJWTID())
					|| !ROLE.equals(claims.getStringClaim("role"))) {
				return Optional.empty();
			}
			return Optional.of(new Token(claims.getJWTID(), claims.getSubject()));
		} catch (ParseException | JOSEException | RuntimeException exception) {
			// Whatever is wrong with it, it is not a token we can trust.
			return Optional.empty();
		}
	}

	private static boolean isBlank(String value) {
		return value == null || value.isBlank();
	}
}
