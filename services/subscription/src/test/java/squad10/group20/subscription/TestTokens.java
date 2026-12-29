package squad10.group20.subscription;

import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;

import com.nimbusds.jose.EncryptionMethod;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWEAlgorithm;
import com.nimbusds.jose.JWEHeader;
import com.nimbusds.jose.crypto.DirectEncrypter;
import com.nimbusds.jwt.EncryptedJWT;
import com.nimbusds.jwt.JWTClaimsSet;

/** Access tokens as the account service makes them. */
public final class TestTokens {
	public static final String KEY = Base64.getEncoder().encodeToString("subscription-test-key-32-bytes!!".getBytes());
	public static final String OTHER_KEY = Base64.getEncoder()
			.encodeToString("another-test-key-with-32-bytes!!".getBytes());

	private TestTokens() {
	}

	public static String of(String providerId) {
		return of(KEY, claims(providerId).build());
	}

	/** Valid for ten minutes. The token's own ID is "token-" and the provider's. */
	public static JWTClaimsSet.Builder claims(String providerId) {
		return new JWTClaimsSet.Builder().issuer("roomscanner-provider-account").subject(providerId)
				.jwtID("token-" + providerId).claim("role", "PROVIDER_RECEPTIONIST")
				.expirationTime(Date.from(Instant.now().plus(Duration.ofMinutes(10))));
	}

	public static String of(String key, JWTClaimsSet claims) {
		try {
			EncryptedJWT token = new EncryptedJWT(new JWEHeader(JWEAlgorithm.DIR, EncryptionMethod.A256GCM), claims);
			token.encrypt(new DirectEncrypter(Base64.getDecoder().decode(key)));
			return token.serialize();
		} catch (JOSEException exception) {
			throw new IllegalStateException(exception);
		}
	}
}
