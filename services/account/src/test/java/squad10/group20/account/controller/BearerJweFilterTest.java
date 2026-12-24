package squad10.group20.account.controller;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.HandlerExceptionResolver;

import squad10.group20.account.service.AccessTokenService;

class BearerJweFilterTest {
	@Test
	void letsLogoutValidateItsOwnRefreshAndAccessCredentials() throws Exception {
		AccessTokenService accessTokens = Mockito.mock(AccessTokenService.class);
		BearerJweFilter filter = new BearerJweFilter(
				accessTokens, Mockito.mock(HandlerExceptionResolver.class));
		MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/logout");
		request.setServletPath("/api/auth/logout");
		request.addHeader("Authorization", "Bearer expired-token");
		MockHttpServletResponse response = new MockHttpServletResponse();
		java.util.concurrent.atomic.AtomicBoolean chainInvoked = new java.util.concurrent.atomic.AtomicBoolean();

		filter.doFilter(request, response, (servletRequest, servletResponse) -> chainInvoked.set(true));

		assertTrue(chainInvoked.get());
		verify(accessTokens, never()).verify("expired-token");
	}
}
