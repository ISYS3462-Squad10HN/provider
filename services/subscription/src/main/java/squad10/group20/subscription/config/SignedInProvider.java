package squad10.group20.subscription.config;

import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/** Every call needs a valid access token that wasn't signed out. Controllers get the provider from {@link #ID}. */
@Component
public class SignedInProvider implements HandlerInterceptor, WebMvcConfigurer {
	public static final String ID = "providerId";
	/** The account service writes these on sign-out ({@code RedisLoginSecurityRepository}). */
	static final String SIGNED_OUT_PREFIX = "account:revoked-access:";
	private static final String SCHEME = "Bearer ";

	private final AccessTokens tokens;
	private final StringRedisTemplate redis;

	SignedInProvider(AccessTokens tokens, StringRedisTemplate redis) {
		this.tokens = tokens;
		this.redis = redis;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(this).addPathPatterns("/api/**");
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		AccessTokens.Token token = header != null && header.regionMatches(true, 0, SCHEME, 0, SCHEME.length())
				? tokens.open(header.substring(SCHEME.length()).trim()).orElse(null)
				: null;
		if (token == null || isSignedOut(token)) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to continue.");
		}
		request.setAttribute(ID, token.providerId());
		return true;
	}

	private boolean isSignedOut(AccessTokens.Token token) {
		try {
			return !Boolean.FALSE.equals(redis.hasKey(SIGNED_OUT_PREFIX + token.id()));
		} catch (DataAccessException exception) {
			// Without the list we can't tell whether the token was signed out, so nobody gets in.
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
					"Sign-in can't be checked right now. Try again shortly.", exception);
		}
	}
}
