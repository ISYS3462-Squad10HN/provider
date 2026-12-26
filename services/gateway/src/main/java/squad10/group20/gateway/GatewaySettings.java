package squad10.group20.gateway;

import java.time.Duration;
import java.util.Map;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param jweKey the key the account service encrypts access tokens with (base64, 32 bytes)
 * @param limits how many requests one caller may send, by the name a route gives in its {@code limit} metadata
 */
@ConfigurationProperties("gateway")
public record GatewaySettings(String jweKey, Map<String, Limit> limits) {
	public record Limit(int requests, Duration window) {
		public Limit {
			if (requests < 1 || window == null || window.toMillis() < 1) {
				throw new IllegalArgumentException("A limit needs at least 1 request and a time window");
			}
		}
	}
}
