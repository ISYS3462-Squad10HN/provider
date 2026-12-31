package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.AccountSession;
import squad10.group20.account.model.IssuedAccessToken;
import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.repository.RefreshSessionRepository;

import java.time.Instant;
import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import squad10.group20.account.service.refresh.RefreshSessionService;
import squad10.group20.account.service.refresh.RefreshSessionServiceImpl;

@ExtendWith(MockitoExtension.class)
class RefreshSessionServiceTest {
	@Mock
	private RefreshSessionRepository repository;

	@Mock
	private AccessTokenService accessTokens;

	@Test
	void rejectsRefreshExpiryThatDoesNotOutlastTheAccessToken() {
		AccountProperties properties = new AccountProperties();
		properties.setRefreshTokenTtl(properties.getAccessTokenTtl());
		assertThrows(IllegalStateException.class,
				() -> new RefreshSessionServiceImpl(repository, properties, accessTokens));
	}

	@Test
	void issuesRefreshTokenSeparatelyFromSerializableResponse() {
		AccountProperties properties = new AccountProperties();
		RefreshSessionService service = new RefreshSessionServiceImpl(repository, properties, accessTokens);
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);
		when(accessTokens.issue(session)).thenReturn(
				new IssuedAccessToken("encrypted", "token-id", Instant.now().plusSeconds(600)));

		IssuedAuthResult result = service.issue(session);

		assertEquals("encrypted", result.response().accessToken());
		org.junit.jupiter.api.Assertions.assertNotNull(result.refreshToken());
		verify(repository).create(result.refreshToken(), "provider-1", properties.getRefreshTokenTtl());
	}

	@Test
	void rejectsRefreshTokenWhenRepositoryCannotRotateIt() {
		AccountProperties properties = new AccountProperties();
		RefreshSessionService service = new RefreshSessionServiceImpl(repository, properties, accessTokens);
		AccountSession session = new AccountSession(
				"provider-1", "PROVIDER_RECEPTIONIST", "provider@example.com", "local", null, null, null);
		when(accessTokens.issue(session)).thenReturn(
				new IssuedAccessToken("encrypted", "token-id", Instant.now().plusSeconds(600)));
		when(repository.rotate(anyString(), anyString(), anyString(), any())).thenReturn(false);

		assertThrows(InvalidCredentialsException.class,
				() -> service.rotate("expired-refresh-token", session));

		verify(repository, never()).create(anyString(), anyString(), any());
	}

	@Test
	void deletesRefreshSessionFromRepository() {
		RefreshSessionService service = new RefreshSessionServiceImpl(
				repository, new AccountProperties(), accessTokens);

		service.delete("refresh-token");

		verify(repository).delete("refresh-token");
	}
}
