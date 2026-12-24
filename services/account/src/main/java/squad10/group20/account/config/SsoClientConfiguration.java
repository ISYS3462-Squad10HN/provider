package squad10.group20.account.config;

import java.util.ArrayList;
import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.ClientRegistrations;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;

@Configuration
public class SsoClientConfiguration {
	@Bean
	ClientRegistrationRepository clientRegistrationRepository(AccountProperties properties) {
		List<ClientRegistration> registrations = new ArrayList<>();
		addOidc(registrations, "google", "Google", "https://accounts.google.com",
				properties.getSso().getGoogle());
		addOidc(registrations, "microsoft", "Microsoft",
				"https://login.microsoftonline.com/common/v2.0", properties.getSso().getMicrosoft());
		addFacebook(registrations, properties.getSso().getFacebook());
		if (registrations.isEmpty()) {
			throw new IllegalStateException("Configure at least one Google, Microsoft, or Facebook OAuth client");
		}
		return new InMemoryClientRegistrationRepository(registrations);
	}

	private static void addOidc(
			List<ClientRegistration> registrations,
			String id,
			String name,
			String issuer,
			AccountProperties.Client client) {
		if (!configured(client, id)) {
			return;
		}
		ClientRegistration registration = ClientRegistrations.fromIssuerLocation(issuer)
				.registrationId(id)
				.clientId(client.getClientId())
				.clientSecret(client.getClientSecret())
				.redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
				.scope("openid", "profile", "email")
				.clientName(name)
				.build();
		registrations.add(registration);
	}

	private static void addFacebook(List<ClientRegistration> registrations, AccountProperties.Client client) {
		if (!configured(client, "facebook")) {
			return;
		}
		registrations.add(ClientRegistration.withRegistrationId("facebook")
				.clientId(client.getClientId())
				.clientSecret(client.getClientSecret())
				.clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
				.authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
				.redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
				.scope("email", "public_profile")
				.authorizationUri("https://www.facebook.com/dialog/oauth")
				.tokenUri("https://graph.facebook.com/oauth/access_token")
				.userInfoUri("https://graph.facebook.com/me?fields=id,name,email")
				.userNameAttributeName("id")
				.clientName("Facebook")
				.build());
	}

	private static boolean configured(AccountProperties.Client client, String provider) {
		boolean hasId = client.getClientId() != null && !client.getClientId().isBlank();
		boolean hasSecret = client.getClientSecret() != null && !client.getClientSecret().isBlank();
		if (hasId != hasSecret) {
			throw new IllegalStateException("Configure both client ID and secret for SSO provider: " + provider);
		}
		return hasId;
	}
}
