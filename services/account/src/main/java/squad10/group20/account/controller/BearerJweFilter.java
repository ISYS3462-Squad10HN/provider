package squad10.group20.account.controller;

import squad10.group20.account.model.VerifiedAccessToken;
import squad10.group20.account.service.AccessTokenService;
import squad10.group20.account.service.InvalidCredentialsException;

import java.io.IOException;
import java.util.List;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class BearerJweFilter extends OncePerRequestFilter {
	private final AccessTokenService accessTokens;

	public BearerJweFilter(AccessTokenService accessTokens) {
		this.accessTokens = accessTokens;
	}

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		return "/api/auth/logout".equals(request.getServletPath());
	}

	@Override
	protected void doFilterInternal(
			HttpServletRequest request,
			HttpServletResponse response,
			FilterChain filterChain) throws ServletException, IOException {
		String authorization = request.getHeader("Authorization");
		if (authorization != null && authorization.startsWith("Bearer ")) {
			try {
				VerifiedAccessToken token = accessTokens.verify(authorization.substring(7));
				UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
						token.session(),
						null,
						List.of(new SimpleGrantedAuthority("ROLE_" + token.session().role())));
				SecurityContextHolder.getContext().setAuthentication(authentication);
			} catch (InvalidCredentialsException exception) {
				SecurityContextHolder.clearContext();
				response.sendError(HttpServletResponse.SC_UNAUTHORIZED);
				return;
			}
		}
		filterChain.doFilter(request, response);
	}
}
