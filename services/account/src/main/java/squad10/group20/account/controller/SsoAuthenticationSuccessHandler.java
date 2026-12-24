package squad10.group20.account.controller;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.service.auth.AuthService;
import squad10.group20.account.service.InvalidCredentialsException;

import java.io.IOException;
import java.util.Locale;

import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class SsoAuthenticationSuccessHandler implements AuthenticationSuccessHandler {
	private final AuthService authService;
	private final AccountProperties properties;

	public SsoAuthenticationSuccessHandler(
			AuthService authService,
			AccountProperties properties) {
		this.authService = authService;
		this.properties = properties;
	}

	@Override
	public void onAuthenticationSuccess(
			HttpServletRequest request,
			HttpServletResponse response,
			Authentication authentication) throws IOException, ServletException {
		OAuth2AuthenticationToken oauth = (OAuth2AuthenticationToken) authentication;
		String provider = oauth.getAuthorizedClientRegistrationId().toLowerCase(Locale.ROOT);
		OAuth2User principal = oauth.getPrincipal();
		String email = first(principal, "email", "preferred_username", "upn");
		String name = first(principal, "name", "displayName");
		String subject = principal.getName();
		if (subject == null || subject.isBlank()) {
			throw new InvalidCredentialsException();
		}
		String ticket = authService.beginSso(new SsoAuthenticationRequest(provider, subject, email, name));
		if (request.getSession(false) != null) {
			request.getSession(false).invalidate();
		}
		String redirect = UriComponentsBuilder.fromUriString(properties.getFrontendCallback())
				.queryParam("ticket", ticket)
				.build()
				.encode()
				.toUriString();
		response.sendRedirect(redirect);
	}

	private static String first(OAuth2User principal, String... attributes) {
		for (String attribute : attributes) {
			Object value = principal.getAttributes().get(attribute);
			if (value != null && !value.toString().isBlank()) {
				return value.toString();
			}
		}
		return null;
	}
}
