package squad10.group20.gateway;

import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.UUID;

import com.nimbusds.jose.EncryptionMethod;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWEAlgorithm;
import com.nimbusds.jose.JWEHeader;
import com.nimbusds.jose.crypto.DirectEncrypter;
import com.nimbusds.jwt.EncryptedJWT;
import com.nimbusds.jwt.JWTClaimsSet;

/** Makes tokens the way the account service's {@code AccessTokenService} does. */
final class TestTokens {
	static final byte[] KEY_BYTES = "0123456789abcdef0123456789abcdef".getBytes();
	static final String KEY = Base64.getEncoder().encodeToString(KEY_BYTES);

	private TestTokens() {
	}

	static JWTClaimsSet.Builder claims(String providerId) {
		Instant now = Instant.now();
		return new JWTClaimsSet.Builder().issuer("roomscanner-provider-account").subject(providerId)
				.issueTime(Date.from(now)).expirationTime(Date.from(now.plusSeconds(600)))
				.jwtID(UUID.randomUUID().toString()).claim("role", "PROVIDER_RECEPTIONIST");
	}

	static String token(JWTClaimsSet claims) {
		return token(claims, KEY_BYTES);
	}

	static String token(JWTClaimsSet claims, byte[] key) {
		try {
			EncryptedJWT token = new EncryptedJWT(
					new JWEHeader.Builder(JWEAlgorithm.DIR, EncryptionMethod.A256GCM).contentType("JWT").build(), claims);
			token.encrypt(new DirectEncrypter(key));
			return token.serialize();
		} catch (JOSEException exception) {
			throw new IllegalStateException(exception);
		}
	}

	static String valid(String providerId) {
		return token(claims(providerId).build());
	}
}
