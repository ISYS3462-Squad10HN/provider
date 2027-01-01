package squad10.group20.account.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockMultipartFile;

import squad10.group20.account.config.AccountProperties;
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
				"provider@example.com", "Provider", "HOTEL", "2", Instant.now());
		when(directory.findRouteByProviderId("provider-1")).thenReturn(Optional.of(route));
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		ProviderProfileController controller = new ProviderProfileController(directory, properties());

		ProviderProfile profile = controller.me(new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "google", "subject-1", null, null));

		assertEquals("HOTEL", profile.category());
		assertEquals("https://account.example.test/api/provider-logos/provider-1?v=2", profile.logoUrl());
		assertEquals("SSO", profile.authMethod());
	}

	@Test
	void readsTheNewShardIfRelocationRemovesTheAccountDuringTheRead() {
		AccountDirectoryService directory = Mockito.mock(AccountDirectoryService.class);
		AccountRoute source = new AccountRoute("provider-1", "shard-1");
		AccountRoute target = new AccountRoute("provider-1", "shard-0");
		AccountRecord moved = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "JP", "Hotel", "Address",
				"PROVIDER_RECEPTIONIST", "LOCAL", "password-hash", null, null, null, null,
				"HOTEL", null, Instant.now());
		when(directory.findRouteByProviderId("provider-1")).thenReturn(Optional.of(source), Optional.of(target));
		when(directory.findAccount(source)).thenReturn(Optional.empty());
		when(directory.findAccount(target)).thenReturn(Optional.of(moved));
		var controller = new ProviderProfileController(directory, properties());
		var session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);

		assertEquals("JP", controller.me(session).countryCode());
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
		ProviderProfileController controller = new ProviderProfileController(directory, properties());
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);

		controller.update(session, new ProviderProfileUpdateRequest("Hotel", "+821012345678", "New address", "HOTEL"));
		controller.changeCountry(session, new ProviderCountryUpdateRequest("JP"));

		verify(directory).updateProfile("provider-1", "Hotel", "+821012345678", "New address", "HOTEL");
		verify(directory).changeCountry("provider-1", "JP");
	}

	@Test
	void rejectsEmailAsAnUnknownProfileUpdateField() {
		ProviderProfileUpdateRequest request = new ProviderProfileUpdateRequest(
				"Hotel", "+821012345678", "Address", null);

		assertThrows(IllegalArgumentException.class,
				() -> request.rejectNonEditableField("email", "new@example.com"));
	}

	@Test
	void uploadsAndRemovesLogoForTheAuthenticatedProvider() throws Exception {
		AccountDirectoryService directory = Mockito.mock(AccountDirectoryService.class);
		AccountRoute route = new AccountRoute("provider-1", "shard-0");
		AccountRecord account = new AccountRecord(
				"provider-1", "provider@example.com", "+821012345678", "KR", "Hotel", "Address",
				"PROVIDER_RECEPTIONIST", "LOCAL", "password-hash", null, null, null, null,
				null, "2", Instant.now());
		when(directory.findRouteByProviderId("provider-1")).thenReturn(Optional.of(route));
		when(directory.findAccount(route)).thenReturn(Optional.of(account));
		ProviderProfileController controller = new ProviderProfileController(directory, properties());
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);
		byte[] png = {(byte) 137, 80, 78, 71, 13, 10, 26, 10, 1};
		MockMultipartFile file = new MockMultipartFile("file", "logo.png", "image/png", png);

		ProviderProfile response = controller.uploadLogo(session, file);
		controller.deleteLogo(session);

		assertEquals("https://account.example.test/api/provider-logos/provider-1?v=2", response.logoUrl());
		verify(directory).saveLogo(
				"provider-1", png, "image/png");
		verify(directory).deleteLogo("provider-1");
	}

	private static AccountProperties properties() {
		AccountProperties properties = new AccountProperties();
		properties.setPublicUrl("https://account.example.test");
		return properties;
	}
}
