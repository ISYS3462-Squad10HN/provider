package squad10.group20.subscription.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param jweKey the key the account service encrypts access tokens with (base64, 32 bytes)
 * @param webUrl where the web app runs; Stripe sends people back there
 * @param checkEvery how often unfinished payments are looked up at Stripe
 */
@ConfigurationProperties("subscription")
public record SubscriptionSettings(String jweKey, String webUrl, Duration checkEvery, Stripe stripe) {
	public record Stripe(String secretKey, String apiBase) {
	}
}
