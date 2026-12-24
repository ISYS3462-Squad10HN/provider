package squad10.group20.account.controller;

import java.io.IOException;

import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import squad10.group20.account.config.AccountProperties;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class SsoAuthenticationFailureHandler implements AuthenticationFailureHandler {
	private final AccountProperties properties;

	public SsoAuthenticationFailureHandler(AccountProperties properties) {
		this.properties = properties;
	}

	@Override
	public void onAuthenticationFailure(
			HttpServletRequest request,
			HttpServletResponse response,
			AuthenticationException exception) throws IOException, ServletException {
		String redirect = UriComponentsBuilder.fromUriString(properties.getFrontendCallback())
				.queryParam("error", "oauth_failed")
				.build()
				.encode()
				.toUriString();
		response.sendRedirect(redirect);
	}
}
