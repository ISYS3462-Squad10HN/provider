package squad10.group20.account.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import squad10.group20.account.model.AccountRecord;
import squad10.group20.account.model.AccountRoute;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.ProviderCountryUpdateRequest;
import squad10.group20.account.model.ProviderProfile;
import squad10.group20.account.model.ProviderProfileUpdateRequest;
import squad10.group20.account.service.directory.AccountDirectoryService;

class ProviderProfileControllerTest {
	@Test
	void profileIncludesCategoryLogoAndAuthenticationMethod() {
		AccountDirectoryService directory = Mockito.mock(AccountDirectoryService.class);
		AccountRoute route = new AccountRoute("provider-1", "shard-0");
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Hotel", "Address",
				"PROVIDER_RECEPTIONIST", "SSO", null, "google", "subject-1",
				"provider@example.com", "Provider", "hotel", "https://example.test/logo.png", Instant.now());
		when(directory.findRouteByProviderId("provider-1")).thenReturn(Optional.of(route));
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		ProviderProfileController controller = new ProviderProfileController(directory);

		ProviderProfile profile = controller.me(new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "google", "subject-1", null, null));

		assertEquals("hotel", profile.category());
		assertEquals("https://example.test/logo.png", profile.logoUrl());
		assertEquals("SSO", profile.authMethod());
	}

	@Test
	void updatesOnlyEditableFieldsAndCountrySeparately() {
		AccountDirectoryService directory = Mockito.mock(AccountDirectoryService.class);
		AccountRoute route = new AccountRoute("provider-1", "shard-0");
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Hotel", "Address",
				"PROVIDER_RECEPTIONIST", "LOCAL", "password-hash", null, null, null, null,
				null, null, Instant.now());
		when(directory.findRouteByProviderId("provider-1")).thenReturn(Optional.of(route));
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		ProviderProfileController controller = new ProviderProfileController(directory);
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);

		controller.update(session, new ProviderProfileUpdateRequest("Hotel", "+821012345678", "New address"));
		controller.changeCountry(session, new ProviderCountryUpdateRequest("JP"));

		verify(directory).updateProfile("provider-1", "Hotel", "+821012345678", "New address");
		verify(directory).changeCountry("provider-1", "JP");
	}
}
