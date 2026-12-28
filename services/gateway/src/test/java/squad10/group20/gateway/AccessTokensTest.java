package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;

class AccessTokensTest {
	private final AccessTokens tokens = new AccessTokens(new GatewaySettings(TestTokens.KEY, Map.of()));

	@Test
	void opensATokenOfTheAccountService() {
		JWTClaimsSet claims = TestTokens.claims("provider-1").build();
		assertThat(tokens.open(TestTokens.token(claims)))
				.contains(new AccessTokens.Token(claims.getJWTID(), "provider-1"));
	}

	@Test
	void refusesATokenThatIsNotOurs() {
		JWTClaimsSet good = TestTokens.claims("provider-1").build();
		String token = TestTokens.token(good);
		assertThat(tokens.open(TestTokens.token(good, "another-key-another-key-another!".getBytes()))).isEmpty();
		assertThat(tokens.open(new PlainJWT(good).serialize())).isEmpty();
		assertThat(tokens.open(TestTokens.token(TestTokens.claims("provider-1").issuer("someone-else").build()))).isEmpty();
		for (int i = 0; i < token.length(); i += 7) {
			char other = token.charAt(i) == 'A' ? 'B' : 'A';
			assertThat(tokens.open(token.substring(0, i) + other + token.substring(i + 1)))
					.as("character %d changed", i).isEmpty();
		}
	}

	@Test
	void refusesATokenThatExpiredOrMissesAClaim() {
		assertThat(tokens.open(TestTokens.token(
				TestTokens.claims("provider-1").expirationTime(Date.from(Instant.now().minusSeconds(1))).build()))).isEmpty();
		assertThat(tokens.open(TestTokens.token(TestTokens.claims("provider-1").expirationTime(null).build()))).isEmpty();
		assertThat(tokens.open(TestTokens.token(TestTokens.claims("provider-1").jwtID(null).build()))).isEmpty();
		assertThat(tokens.open(TestTokens.token(TestTokens.claims("provider-1").claim("role", null).build()))).isEmpty();
		assertThat(tokens.open(TestTokens.token(TestTokens.claims("provider-1").claim("role", 5).build()))).isEmpty();
		assertThat(tokens.open(TestTokens.token(TestTokens.claims(" ").build()))).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(strings = {"", " ", "abc", "a.b.c", "a.b.c.d.e", "....", "null"})
	void refusesText(String text) {
		assertThat(tokens.open(text)).isEmpty();
	}

	@ParameterizedTest
	@NullAndEmptySource
	@ValueSource(strings = {"not base64!", "c2hvcnQ="})
	void doesNotStartWithoutAProperKey(String key) {
		assertThatThrownBy(() -> new AccessTokens(new GatewaySettings(key, Map.of())))
				.isInstanceOf(IllegalStateException.class).hasMessageStartingWith("ACCOUNT_JWE_KEY");
	}

	@Test
	void aLimitNeedsRequestsAndAWindow() {
		assertThatThrownBy(() -> new GatewaySettings.Limit(0, Duration.ofMinutes(1)))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new GatewaySettings.Limit(1, null)).isInstanceOf(IllegalArgumentException.class);
	}
}
