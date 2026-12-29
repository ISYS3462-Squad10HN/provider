package squad10.group20.subscription.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.Date;

import org.junit.jupiter.api.Test;

import squad10.group20.subscription.TestTokens;

class AccessTokensTest {
	private final AccessTokens tokens = new AccessTokens(settings(TestTokens.KEY));

	@Test
	void readsTheProviderFromAnAccountToken() {
		assertThat(tokens.open(TestTokens.of("p-1"))).contains(new AccessTokens.Token("token-p-1", "p-1"));
	}

	@Test
	void refusesTokensItCannotTrust() {
		var expired = TestTokens.claims("p-1").expirationTime(Date.from(Instant.now().minusSeconds(1))).build();
		var otherIssuer = TestTokens.claims("p-1").issuer("someone-else").build();
		var otherRole = TestTokens.claims("p-1").claim("role", "CUSTOMER").build();
		var nobody = TestTokens.claims(" ").build();

		assertThat(tokens.open(TestTokens.of(TestTokens.KEY, expired))).isEmpty();
		assertThat(tokens.open(TestTokens.of(TestTokens.KEY, otherIssuer))).isEmpty();
		assertThat(tokens.open(TestTokens.of(TestTokens.KEY, otherRole))).isEmpty();
		assertThat(tokens.open(TestTokens.of(TestTokens.KEY, nobody))).isEmpty();
		assertThat(tokens.open(TestTokens.of(TestTokens.OTHER_KEY, TestTokens.claims("p-1").build()))).isEmpty();
		assertThat(tokens.open("not-a-token")).isEmpty();
	}

	@Test
	void doesNotStartWithoutAUsableKey() {
		assertThatThrownBy(() -> new AccessTokens(settings(null))).hasMessageContaining("ACCOUNT_JWE_KEY");
		assertThatThrownBy(() -> new AccessTokens(settings("c2hvcnQ="))).hasMessageContaining("ACCOUNT_JWE_KEY");
		assertThatThrownBy(() -> new AccessTokens(settings("%%%"))).hasMessageContaining("ACCOUNT_JWE_KEY");
	}

	private static SubscriptionSettings settings(String key) {
		return new SubscriptionSettings(key, "http://web.test", null, null);
	}
}
