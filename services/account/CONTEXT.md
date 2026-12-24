# Account service context

Code-based guide for frontend and backend work that uses `services/account`. Follow the current Java implementation and DTOs; this file does not describe planned behavior.

## What it owns

Spring Boot service for provider account registration, activation, local and SSO login, token refresh/logout, and the authenticated provider profile. It owns account persistence and routing. Other services should use its HTTP interface, not read its databases.

## Where implementation lives

All Java packages are under `src/main/java/squad10/group20/account/`.

| Area | Source |
| --- | --- |
| Application startup | `AccountApplication.java` |
| HTTP API, validation boundary, exception-to-HTTP mapping | `controller/AuthController.java`, `ProviderProfileController.java`, `AccountExceptionHandler.java` |
| OAuth callback and access-token filter | `controller/SsoAuthenticationSuccessHandler.java`, `SsoAuthenticationFailureHandler.java`, `BearerJweFilter.java` |
| Request/response DTOs and account/session records | `model/` |
| Business flow and validation | `service/auth/AuthService.java`, `service/auth/AuthServiceImpl.java` |
| Access-token encryption and verification | `service/AccessTokenService.java` |
| Refresh-token issue/rotation | `service/refresh/RefreshSessionService.java`, `service/refresh/RefreshSessionServiceImpl.java` |
| Account lookup and profile assembly | `service/directory/AccountDirectoryService.java`, `service/directory/AccountDirectoryServiceImpl.java` |
| Persistence contracts and PostgreSQL/Redis implementations | `repository/` |
| Security, CORS, OAuth, and runtime properties | `config/AccountSecurityConfiguration.java`, `SsoClientConfiguration.java`, `AccountProperties.java`; `src/main/resources/application.yaml` |
| Tests | `src/test/java/squad10/group20/account/` |

Keep changes in the existing flow: controller -> service interface -> implementation -> repository interface -> repository implementation. Controllers use DTOs and should not call repositories.

## HTTP contract for the frontend

Base URL defaults to `http://localhost:8081`. The allowed browser origin defaults to `http://localhost:5173`; runtime values are configured in `application.yaml` or environment. Browser calls that use the refresh cookie need `credentials: "include"`. CORS allows only the configured frontend origin, credentials, and `GET`, `POST`, `PUT`, `OPTIONS`; allowed request headers are `Authorization` and `Content-Type`.

| Endpoint | Use | Request / response |
| --- | --- | --- |
| `GET /api/auth/sso/providers` | Show configured SSO choices | JSON string array of configured provider IDs. |
| `GET /api/auth/countries` | Country selector | Array of `{ "code": "JP", "name": "Japan" }`. |
| `POST /api/auth/register/local` | Begin local registration | Send `email`, `phone`, `countryCode`, `companyName`, `address`, `password`, `repeatPassword`. Returns `{"status":"ACTIVATION_REQUIRED"}` and sends an activation email when SMTP is available. If SMTP fails after creating the account, it still returns `ACTIVATION_REQUIRED`. |
| `POST /api/auth/activate` | Finish local registration | Send `{"activationToken":"..."}` using the value from the activation link's `token` query parameter. Success has an empty response body. |
| `POST /api/auth/activation/resend` | Resend activation email | Send `{"email":"..."}`. At most three messages per normalized email address are sent each hour. Response is `{"status":"ACTIVATION_EMAIL_SENT"}` for pending, active, unknown, and rate-limited addresses. |
| `POST /api/auth/login` | Local login | Send `{"identifier":"email-or-phone","password":"..."}`. Success returns `accessToken`, `tokenType` (`Bearer`), and `accessTokenExpiresAt`; response also sets the refresh cookie. |
| `POST /api/auth/logout` | End session | Send refresh cookie; optional bearer access token in the `Authorization` header. Success is `204` and clears the cookie. |
| `POST /api/auth/refresh` | Rotate session tokens | No body. Send refresh cookie. Returns the access-token response and replaces the refresh cookie. |
| `POST /api/auth/sso/exchange` | Exchange SSO callback ticket | Send `{"ticket":"..."}`. Response is `AUTHENTICATED` with `tokens` when linked, or `REGISTRATION_REQUIRED` with `missingFields`, provider details, and ticket. |
| `POST /api/auth/sso/register` | Complete new SSO registration | Send `ticket`, `phone`, `countryCode`, `companyName`, `address`, and `email` only if the SSO provider supplied none. Returns the access-token response and sets refresh cookie. |
| `GET /api/providers/me` | Load signed-in provider profile | Send the access token as a bearer token in the `Authorization` header. Returns `id`, `email`, `companyName`, `phone`, `countryCode`, `address`, `role`, `category`, `logoUrl`, and `authMethod`. |
| `PUT /api/providers/me` | Save provider profile | Send `companyName`, `phone`, `address`, and optional `category` (`RESORT`, `HOTEL`, `MOTEL_HOSTEL`, or `HOMESTAY`; without it the saved category stays). Email, country, and `logoUrl` are not editable here. Unknown fields such as `email` are rejected. A duplicate phone returns `409` with `errors: [{ "field": "phone", "message": "Already in use" }]`. |
| `POST /api/providers/me/logo` / `DELETE /api/providers/me/logo` | Upload or remove provider logo | Multipart field `file`; PNG or JPEG up to 5 MiB, at least 48 px on each side. The public logo URL is returned by the profile endpoint. |
| `GET /api/provider-logos/{providerId}` | Serve public provider logo | Returns stored image bytes with a validated image content type. |
| `PUT /api/providers/me/country` | Change country of residence | Send `{"countryCode":"JP"}`. The account is moved to the shard selected by `ShardResolver`. Country changes have a two-month cooldown; early attempts return `409` with code `COUNTRY_CHANGE_COOLDOWN` and `nextAllowedAt`. |

Local registration requires a matching password and repeat password; password must be at least 8 characters and contain an uppercase letter, a digit, and a non-alphanumeric character. Local phone format is `+` followed by 2–12 digits; SSO and profile phone validation allows 2–15 digits. Country code must be an ISO 3166-1 alpha-2 code. Validation failures return `400` with `errors: [{field, message}]`. Invalid credentials return a generic `401`; registration conflicts return `409` with a generic detail and, when an email or phone collision is identified, `errors: [{field: "email" | "phone"}]`.

Activation resends are limited to three messages per normalized email address per hour. Pending, active, unknown, and rate-limited addresses receive the same response.

### Frontend flow

1. For local signup, collect the registration fields and POST to `/api/auth/register/local`. Route the email link to the frontend activation page, read `token` from its query string, then POST it as `activationToken` to `/api/auth/activate`. If no email arrives, use the check-email page's resend action.
2. For local login, POST credentials to `/api/auth/login`. Keep `accessToken` in memory and send it as a bearer token. Do not store it in local storage. Browser requests must include credentials so the browser stores/sends `refresh_token`.
3. For SSO, navigate the browser to `/oauth2/authorization/{provider}`. The backend redirects to `ACCOUNT_FRONTEND_CALLBACK` with a one-time `ticket`; POST it to `/api/auth/sso/exchange`. If status is `REGISTRATION_REQUIRED`, collect `missingFields` and POST the registration to `/api/auth/sso/register`.
4. On access-token expiry, POST `/api/auth/refresh` with credentials included, replace the in-memory access token, and retry as appropriate. On logout, POST `/api/auth/logout` with credentials included, then clear the in-memory token.
5. OAuth failure redirects to the same callback with `error=oauth_failed`. Handle this fixed value; provider error details are not sent to the frontend.

The refresh cookie is `HttpOnly`, `Secure`, `SameSite=Strict`, scoped to `/api/auth`, and expires according to the configured refresh-token TTL. Use HTTPS for browser testing/deployment. A cross-origin frontend/API deployment must also be same-site for this cookie policy to work.

## Use from another backend service

- Call `GET /api/providers/me` with the user's access token when that service needs the current provider profile. The endpoint authenticates the token and resolves the profile from account storage.
- Do not accept a provider ID, role, or profile from frontend input as proof of identity. Enforce authorization in the consuming service too.
- Account access tokens are encrypted JWE values, not ordinary readable JWTs. `AccessTokenService` verifies them using the configured symmetric `ACCOUNT_JWE_KEY`; `BearerJweFilter` applies verified role as `ROLE_<role>` inside this service.
- This code has no JWKS, introspection, or cross-service token-validation endpoint. Before another backend validates tokens locally or relies on roles, agree and document a service/gateway verification contract. Do not copy account databases or distribute the JWE key ad hoc.
- The account API is not a generic service-to-service credential mechanism. Keep user-delegated calls distinct from backend-owned machine authentication.

## Persistence and runtime

`application.yaml` defines PostgreSQL directory and shard data sources, Redis-backed sessions/refresh state, SMTP, OAuth clients, token TTLs, frontend URLs, and circuit-breaker settings. `ShardResolver` and the directory route records select the account shard; use `AccountDirectoryService` rather than choosing a shard in a controller or another service. Country migration copies the account, switches its directory route, then removes the source-shard record; the route records pending cleanup so a later lookup can retry it. The account service also owns its login-security, activation-resend throttle, and SSO-ticket state.

Key runtime settings include `ACCOUNT_FRONTEND_ORIGIN`, `ACCOUNT_FRONTEND_CALLBACK`, `ACCOUNT_ACTIVATION_URL`, `ACCOUNT_JWE_KEY`, `ACCOUNT_REFRESH_TOKEN_TTL`, `ACCOUNT_ACCESS_TOKEN_TTL`, `ACCOUNT_DIRECTORY_*`, `ACCOUNT_SHARD_*`, `ACCOUNT_REDIS_*`, SMTP settings, and provider OAuth client IDs/secrets. Do not commit `.env` or secret values.

## Tests and change checks

Run account tests with `mvn -f services/account/pom.xml test`. Redis-backed integration tests need Redis and the test configuration described in `README.md`. When changing a DTO, endpoint, cookie, CORS rule, token behavior, or SSO flow, update its controller/service tests and this frontend contract together.
