package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.IssuedAccessToken;
import squad10.group20.account.model.VerifiedAccessToken;

import java.util.Base64;

import org.junit.jupiter.api.Test;

class AccessTokenServiceTest {
	@Test
	void encryptsProviderIdentityAndApplicationRoleInAccessJwe() {
		AccessTokenService service = serviceWithKey(new byte[32]);
		AccountSession session = new AccountSession(
				"provider-123",
				"PROVIDER_RECEPTIONIST",
				"contact@example.com",
				"google",
				"google-subject",
				"identity@example.com",
				"Provider Name");

		IssuedAccessToken issued = service.issue(session);
		VerifiedAccessToken verified = service.verify(issued.compactToken());

		assertEquals(5, issued.compactToken().split("\\.").length);
		assertFalse(issued.compactToken().contains("contact@example.com"));
		assertEquals(session, verified.session());
		assertTrue(verified.expiresAt().isAfter(issued.expiresAt().minusSeconds(1)));
	}

	@Test
	void rejectsModifiedJwe() {
		AccessTokenService service = serviceWithKey(new byte[32]);
		String token = service.issue(new AccountSession(
				"provider-123", "PROVIDER_RECEPTIONIST", "contact@example.com", "local", null, null, null))
				.compactToken();
		String[] parts = token.split("\\.");
		parts[3] = (parts[3].startsWith("A") ? "B" : "A") + parts[3].substring(1);

		assertThrows(InvalidCredentialsException.class, () -> service.verify(String.join(".", parts)));
	}

	private static AccessTokenService serviceWithKey(byte[] key) {
		AccountProperties properties = new AccountProperties();
		properties.setJweKey(Base64.getEncoder().encodeToString(key));
		return new AccessTokenService(properties);
	}
}
