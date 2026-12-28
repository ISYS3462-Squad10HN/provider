package squad10.group20.gateway;

import java.net.InetSocketAddress;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;

/**
 * The address a request came from. Behind the web server every connection has the web server's address, and the
 * caller's is in {@code X-Forwarded-For}. Anyone can send that header, so it only counts when a proxy of ours sent
 * it, and only the last address that isn't a proxy: that one was added by the proxy, not by the caller.
 */
@Component
class CallerAddress {
	private final Pattern trustedProxies;

	CallerAddress(@Value("${spring.cloud.gateway.server.webflux.trusted-proxies}") String trustedProxies) {
		this.trustedProxies = Pattern.compile(trustedProxies);
	}

	String of(ServerHttpRequest request) {
		InetSocketAddress remote = request.getRemoteAddress();
		String address = remote == null ? "unknown" : remote.getAddress().getHostAddress();
		List<String> forwarded = request.getHeaders().getValuesAsList("X-Forwarded-For");
		for (int i = forwarded.size() - 1; i >= 0 && trustedProxies.matcher(address).matches(); i--) {
			address = forwarded.get(i);
		}
		return address;
	}
}
