package squad10.group20.gateway;

import java.time.Duration;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;

import reactor.core.publisher.Mono;

/**
 * Limits how many requests one caller sends in a time window (BE-U04). A signed-in provider is counted by provider
 * ID, everyone else by address. The count is in Redis, so all copies of the gateway share it.
 */
@Component
class RateLimit implements GlobalFilter, Ordered {
	static final String PROVIDER_LIMIT = "provider";
	private static final Logger LOG = LoggerFactory.getLogger(RateLimit.class);
	private static final Duration REDIS_TIMEOUT = Duration.ofSeconds(2);
	/**
	 * Counts one request; the first of a window starts its clock. Answers 0, or for a request over the limit the
	 * milliseconds until the window ends. Redis runs a script as one step, so a counter always gets its end.
	 */
	private static final RedisScript<Long> COUNT = RedisScript.of("""
			local count = redis.call('INCR', KEYS[1])
			if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
			if count <= tonumber(ARGV[1]) then return 0 end
			return math.max(redis.call('PTTL', KEYS[1]), 1)
			""", Long.class);

	private final GatewaySettings settings;
	private final ReactiveStringRedisTemplate redis;
	private final CallerAddress addresses;

	RateLimit(GatewaySettings settings, ReactiveStringRedisTemplate redis, CallerAddress addresses) {
		this.settings = settings;
		this.redis = redis;
		this.addresses = addresses;
	}

	@Override
	public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
		String providerId = exchange.getAttribute(TokenCheck.PROVIDER_ID);
		String name = providerId == null ? String.valueOf(TokenCheck.metadata(exchange, "limit")) : PROVIDER_LIMIT;
		String caller = providerId == null ? addresses.of(exchange.getRequest()) : providerId;
		GatewaySettings.Limit limit = settings.limits().get(name);
		if (limit == null) {
			return Mono.error(new IllegalStateException("No limit named " + name));
		}
		return redis.execute(COUNT, List.of("gateway:requests:" + name + ":" + caller),
						List.of(String.valueOf(limit.requests()), String.valueOf(limit.window().toMillis())))
				.next()
				.timeout(REDIS_TIMEOUT)
				.onErrorResume(failure -> {
					// Not counting for a while is better than turning everyone away.
					LOG.warn("Requests are not counted, Redis failed: {}", failure.toString());
					return Mono.just(0L);
				})
				.flatMap(waitMillis -> waitMillis == 0 ? chain.filter(exchange) : Mono.error(new GatewayProblem(
						HttpStatus.TOO_MANY_REQUESTS, "Too many requests. Try again in a moment.",
						Duration.ofMillis(waitMillis))));
	}

	@Override
	public int getOrder() {
		return TokenCheck.ORDER + 100;
	}
}
