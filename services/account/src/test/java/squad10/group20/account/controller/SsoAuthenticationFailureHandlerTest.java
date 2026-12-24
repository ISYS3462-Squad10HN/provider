package squad10.group20.account.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;

import squad10.group20.account.config.AccountProperties;

class SsoAuthenticationFailureHandlerTest {
	@Test
	void redirectsToFrontendCallbackWithSafeErrorValue() throws Exception {
		AccountProperties properties = new AccountProperties();
		properties.setFrontendCallback("https://frontend.example/auth/callback?flow=register");
		SsoAuthenticationFailureHandler handler = new SsoAuthenticationFailureHandler(properties);
		MockHttpServletResponse response = new MockHttpServletResponse();
		OAuth2AuthenticationException failure = new OAuth2AuthenticationException(
				new OAuth2Error("access_denied", "provider supplied sensitive details", null));

		handler.onAuthenticationFailure(new MockHttpServletRequest(), response, failure);

		assertEquals(
				"https://frontend.example/auth/callback?flow=register&error=oauth_failed",
				response.getRedirectedUrl());
		assertFalse(response.getRedirectedUrl().contains("sensitive"));
	}
}
