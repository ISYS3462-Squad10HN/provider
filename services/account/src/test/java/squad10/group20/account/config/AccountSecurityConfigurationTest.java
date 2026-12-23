package squad10.group20.account.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class AccountSecurityConfigurationTest {
	@Test
	void corsAllowsCredentialsOnlyForConfiguredFrontendOrigin() {
		AccountProperties properties = new AccountProperties();
		properties.setFrontendOrigin("https://frontend.example");
		MockHttpServletRequest request = new MockHttpServletRequest("OPTIONS", "/api/auth/login");

		var configuration = new AccountSecurityConfiguration()
				.corsConfigurationSource(properties)
				.getCorsConfiguration(request);

		assertTrue(configuration.getAllowCredentials());
		assertEquals(List.of("https://frontend.example"), configuration.getAllowedOrigins());
		assertTrue(configuration.getAllowedMethods().contains("PUT"));
		assertTrue(configuration.getAllowedMethods().contains("DELETE"));
	}
}
