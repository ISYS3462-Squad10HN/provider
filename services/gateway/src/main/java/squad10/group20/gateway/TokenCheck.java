package squad10.group20.gateway;

import java.time.Duration;
import java.util.Optional;

import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.cloud.gateway.route.Route;
import org.springframework.cloud.gateway.support.ServerWebExchangeUtils;
import org.springframework.core.Ordered;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;

import reactor.core.publisher.Mono;

/**
 * Lets a request through only with a valid access token that wasn't signed out. A route is open to everyone only
 * when its metadata says {@code access: public}, so a new route is protected unless someone decides otherwise.
 */
@Component
class TokenCheck implements GlobalFilter, Ordered {
	static final int ORDER = Ordered.HIGHEST_PRECEDENCE + 100;
	static final String PROVIDER_ID = TokenCheck.class.getName() + ".providerId";
	/** The account service writes these on sign-out ({@code RedisLoginSecurityRepository}). */
	static final String SIGNED_OUT_PREFIX = "account:revoked-access:";
	private static final Duration REDIS_TIMEOUT = Duration.ofSeconds(2);
	private static final String SCHEME = "Bearer ";

	private final AccessTokens tokens;
	private final ReactiveStringRedisTemplate redis;

	TokenCheck(AccessTokens tokens, ReactiveStringRedisTemplate redis) {
		this.tokens = tokens;
		this.redis = redis;
	}

	@Override
	public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
		if (isPublic(exchange)) {
			return chain.filter(exchange);
		}
		AccessTokens.Token token = bearerToken(exchange).flatMap(tokens::open).orElse(null);
		if (token == null) {
			return Mono.error(signInNeeded());
		}
		return redis.hasKey(SIGNED_OUT_PREFIX + token.id())
				.timeout(REDIS_TIMEOUT)
				// Without the list we can't tell whether the token was signed out, so nobody gets in.
				.onErrorMap(failure -> new GatewayProblem(HttpStatus.SERVICE_UNAVAILABLE,
						"Sign-in can't be checked right now. Try again shortly.", GatewayErrors.RETRY_AFTER))
				.flatMap(signedOut -> {
					if (signedOut) {
						return Mono.error(signInNeeded());
					}
					exchange.getAttributes().put(PROVIDER_ID, token.providerId());
					return chain.filter(exchange);
				});
	}

	@Override
	public int getOrder() {
		return ORDER;
	}

	static boolean isPublic(ServerWebExchange exchange) {
		return "public".equals(metadata(exchange, "access"));
	}

	static Object metadata(ServerWebExchange exchange, String name) {
		Route route = exchange.getRequiredAttribute(ServerWebExchangeUtils.GATEWAY_ROUTE_ATTR);
		return route.getMetadata().get(name);
	}

	private static Optional<String> bearerToken(ServerWebExchange exchange) {
		String header = exchange.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
		return header != null && header.regionMatches(true, 0, SCHEME, 0, SCHEME.length())
				? Optional.of(header.substring(SCHEME.length()).trim())
				: Optional.empty();
	}

	private static GatewayProblem signInNeeded() {
		return new GatewayProblem(HttpStatus.UNAUTHORIZED, "Sign in to continue.");
	}
}
