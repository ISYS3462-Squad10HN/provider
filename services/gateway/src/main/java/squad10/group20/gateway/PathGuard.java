package squad10.group20.gateway;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import reactor.core.publisher.Mono;

/**
 * Refuses addresses that a service could read differently from the gateway, such as
 * {@code /api/catalogue-media/..%2Fcatalogue}: the gateway would see an open address and the service a protected
 * one. None of our addresses need these characters.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class PathGuard implements WebFilter {
	@Override
	public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
		String path = exchange.getRequest().getURI().getRawPath();
		if (path.contains("%") || path.contains(";") || path.contains("\\") || path.contains("//")
				|| (path + "/").contains("/./") || (path + "/").contains("/../")) {
			return Mono.error(new GatewayProblem(HttpStatus.BAD_REQUEST, "This address is not valid."));
		}
		return chain.filter(exchange);
	}
}
