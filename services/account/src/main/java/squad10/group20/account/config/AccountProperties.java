package squad10.group20.account.config;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "account")
public class AccountProperties {
	private String frontendCallback;
	private String frontendOrigin;
	private String publicUrl;
	private String jweKey;
	private String activationUrl;
	private String mailFrom;
	private Duration accessTokenTtl = Duration.ofMinutes(10);
	private Duration refreshTokenTtl = Duration.ofDays(30);
	private Duration ssoTicketTtl = Duration.ofMinutes(10);
	private final Sso sso = new Sso();
	private final Datasource datasource = new Datasource();
	private final CircuitBreaker circuitBreaker = new CircuitBreaker();

	public String getFrontendCallback() {
		return frontendCallback;
	}

	public void setFrontendCallback(String frontendCallback) {
		this.frontendCallback = frontendCallback;
	}

	public String getFrontendOrigin() {
		return frontendOrigin;
	}

	public void setFrontendOrigin(String frontendOrigin) {
		this.frontendOrigin = frontendOrigin;
	}

	public String getPublicUrl() {
		return publicUrl;
	}

	public void setPublicUrl(String publicUrl) {
		this.publicUrl = publicUrl;
	}

	public String getJweKey() {
		return jweKey;
	}

	public void setJweKey(String jweKey) {
		this.jweKey = jweKey;
	}

	public String getActivationUrl() {
		return activationUrl;
	}

	public void setActivationUrl(String activationUrl) {
		this.activationUrl = activationUrl;
	}

	public String getMailFrom() {
		return mailFrom;
	}

	public void setMailFrom(String mailFrom) {
		this.mailFrom = mailFrom;
	}

	public Duration getAccessTokenTtl() {
		return accessTokenTtl;
	}

	public void setAccessTokenTtl(Duration accessTokenTtl) {
		this.accessTokenTtl = accessTokenTtl;
	}

	public Duration getRefreshTokenTtl() {
		return refreshTokenTtl;
	}

	public void setRefreshTokenTtl(Duration refreshTokenTtl) {
		this.refreshTokenTtl = refreshTokenTtl;
	}

	public Duration getSsoTicketTtl() {
		return ssoTicketTtl;
	}

	public void setSsoTicketTtl(Duration ssoTicketTtl) {
		this.ssoTicketTtl = ssoTicketTtl;
	}

	public Datasource getDatasource() {
		return datasource;
	}

	public CircuitBreaker getCircuitBreaker() {
		return circuitBreaker;
	}

	public Sso getSso() {
		return sso;
	}

	public static class Sso {
		private final Client google = new Client();
		private final Client microsoft = new Client();
		private final Client facebook = new Client();

		public Client getGoogle() {
			return google;
		}

		public Client getMicrosoft() {
			return microsoft;
		}

		public Client getFacebook() {
			return facebook;
		}
	}

	public static class Client {
		private String clientId;
		private String clientSecret;

		public String getClientId() {
			return clientId;
		}

		public void setClientId(String clientId) {
			this.clientId = clientId;
		}

		public String getClientSecret() {
			return clientSecret;
		}

		public void setClientSecret(String clientSecret) {
			this.clientSecret = clientSecret;
		}
	}

	public static class Datasource {
		private final Database directory = new Database();
		private final Map<String, Database> shards = new LinkedHashMap<>();

		public Database getDirectory() {
			return directory;
		}

		public Map<String, Database> getShards() {
			return shards;
		}
	}

	public static class Database {
		private String url;
		private String username;
		private String password;

		public String getUrl() {
			return url;
		}

		public void setUrl(String url) {
			this.url = url;
		}

		public String getUsername() {
			return username;
		}

		public void setUsername(String username) {
			this.username = username;
		}

		public String getPassword() {
			return password;
		}

		public void setPassword(String password) {
			this.password = password;
		}
	}

	public static class CircuitBreaker {
		private int failureThreshold = 3;
		private Duration openDuration = Duration.ofSeconds(10);

		public int getFailureThreshold() {
			return failureThreshold;
		}

		public void setFailureThreshold(int failureThreshold) {
			this.failureThreshold = failureThreshold;
		}

		public Duration getOpenDuration() {
			return openDuration;
		}

		public void setOpenDuration(Duration openDuration) {
			this.openDuration = openDuration;
		}
	}
}
