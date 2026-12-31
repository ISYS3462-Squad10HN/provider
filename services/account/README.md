# Account service

Implements Ultimo provider SSO registration and login (`PP-REG-U01`–`U03`, `PP-LOGIN-U01`–`U04`, `U06`).

## Code layout

- `controller`: HTTP endpoints, exception mapping, and OAuth/JWE web handlers.
- `model`: API DTOs and account/session records.
- `repository`: persistence interfaces and PostgreSQL/Redis implementations.
- `service`: business services, shard resolution, and circuit breakers.
- `config`: Spring and OAuth configuration.
- `squad10.group20.account`: application entry point and shared exceptions.

## Run locally

Requires Docker Compose, PostgreSQL credentials, at least one configured OAuth client, and an application JWE key. Register each configured provider callback as `http://localhost:8081/login/oauth2/code/{registrationId}`.

Create `services/account/.env` from the safe template:

```sh
cp services/account/.env.example services/account/.env
```

Set these values in `services/account/.env`:

```properties
ACCOUNT_POSTGRES_USER=provider
ACCOUNT_POSTGRES_PASSWORD=<local-dev-password>
ACCOUNT_JWE_KEY=<generated-key>
GOOGLE_CLIENT_ID=<google-client-id>
GOOGLE_CLIENT_SECRET=<google-client-secret>
ACCOUNT_SMTP_HOST=<smtp-host>
ACCOUNT_SMTP_PORT=587
ACCOUNT_SMTP_USERNAME=<smtp-username>
ACCOUNT_SMTP_PASSWORD=<smtp-password>
ACCOUNT_SMTP_AUTH=true
ACCOUNT_SMTP_STARTTLS=true
```

Generate a valid 32-byte key and replace the placeholder:

```sh
openssl rand -base64 32
```

Spring imports this file for local runs. Compose reads it with `--env-file`; do not commit it. Set `ACCOUNT_ACTIVATION_URL` to the frontend route that reads the `token` query parameter; it defaults to `http://localhost:5173/activate`. Set `ACCOUNT_MAIL_FROM` to a sender accepted by the SMTP provider.
If SMTP delivery fails after registration, the account remains pending and registration still returns `ACTIVATION_REQUIRED`; the user can request another link through the resend endpoint. Resends send at most three emails per normalized email address per hour. The response remains generic for pending, active, unknown, and rate-limited addresses.

Redis persistence integration tests cover lockout, access-token revocation, refresh-token rotation, and the per-email activation resend limit. PostgreSQL integration tests exercise local registration, activation resend, logo persistence, shard relocation on country change, and the cooldown against real PostgreSQL databases against a dedicated PostgreSQL test server. Set `ACCOUNT_TEST_JDBC_URL` (ending in `/account_directory`), `ACCOUNT_TEST_DB_USER`, and `ACCOUNT_TEST_DB_PASSWORD` to a test database user with CREATE DATABASE permission. Run `mvn -f services/account/pom.xml -Dredis.integration=true -Dpostgres.integration=true test` with Redis on localhost:6379.

```sh
docker compose --env-file services/account/.env -f services/account/compose.yaml up --build -d
docker compose --env-file services/account/.env -f services/account/compose.yaml logs -f account
```

Set the Google OAuth callback to `http://localhost:8081/login/oauth2/code/google` in Google Cloud. Compose starts the account service, PostgreSQL directory and shards, and Redis. Redis has persistent storage and binds only to localhost for local source runs; the containerized account app uses its private Compose network. The same Redis stores login controls, refresh sessions, and shared OAuth HTTP sessions across account replicas. Check the API with `curl -i http://localhost:8081/api/auth/countries`.

For local source runs, start dependencies with `docker compose --env-file services/account/.env -f services/account/compose.yaml up -d account-directory account-shard-0 account-shard-1 redis`, then run `SPRING_DOCKER_COMPOSE_ENABLED=false mvn -f services/account/pom.xml spring-boot:run`. Set `ACCOUNT_PUBLIC_URL` to the externally reachable Account service URL so provider profile responses contain working public logo URLs. For multiple account replicas, point every instance at the same Redis and databases, and use the same OAuth client configuration, session namespace, frontend settings, and JWE key. No sticky routing is required. Set `ACCOUNT_SESSION_COOKIE_SECURE=true` behind HTTPS.

Do not expose unauthenticated Redis or use sample credentials in production. Remove the local Redis host-port mapping when deploying Compose, or use managed/private Redis with authentication and TLS. Store OAuth secrets and the JWE key in a secret manager. Only configured providers appear in the provider list.

## API

- `GET /api/auth/sso/providers` returns supported choices. Start SSO at `/oauth2/authorization/{google|microsoft|facebook}`.
- `GET /api/auth/countries` returns ISO country codes and names for the residence-country selector.
- OAuth callback redirects to `ACCOUNT_FRONTEND_CALLBACK` with a short-lived, one-time ticket. The frontend posts it to `POST /api/auth/sso/exchange`.
- OAuth authentication failures, including provider cancellation, redirect to `ACCOUNT_FRONTEND_CALLBACK` with the fixed `error=oauth_failed` value; provider error details are not forwarded.
- A new provider identity receives `REGISTRATION_REQUIRED` with missing fields. Submit the ticket and missing fields to `POST /api/auth/sso/register`; use the provider's email when available.
- `POST /api/auth/login` authenticates `LOCAL` accounts by email or international phone and password. Five failed attempts within 60 seconds lock the account for five minutes. Invalid and locked attempts share the same generic 401 response.
- `POST /api/auth/register/local` creates a pending local account and emails a one-time activation link. Its response contains only `{"status":"ACTIVATION_REQUIRED"}`; the token is never returned by the API. If SMTP delivery fails after account creation, it still returns `ACTIVATION_REQUIRED` so the user can use the resend flow. The email link uses the frontend's `token` query parameter; post its value as `{"activationToken":"..."}` to `POST /api/auth/activate`.
- Local route, identifier, and activation records are reserved in one directory transaction. Shard persistence is separate; an interrupted pending registration can be retried after its recovery window.
- `POST /api/auth/activation/resend` with `{"email":"..."}` replaces the pending account's token and sends a fresh 24-hour link, subject to a limit of three emails per normalized email address per hour. It returns `{"status":"ACTIVATION_EMAIL_SENT"}` for pending, active, unknown, and rate-limited addresses to avoid account enumeration.
- `POST /api/auth/logout` revokes the refresh session identified by a valid refresh-token cookie even when the access token has expired or cannot be verified. A verified access token must belong to that refresh session and is revoked too; on success the cookie expires.
- `POST /api/auth/refresh` rotates the refresh-token cookie and returns a new access token. Access tokens are encrypted JWE; refresh tokens are opaque, stored by hash in Redis, single-use, and never included in JSON responses. Login, authenticated SSO exchange, SSO registration, and refresh set the cookie.
- `GET /api/providers/me` returns the authenticated provider's profile. Send the access JWE as `Authorization: Bearer <accessToken>`.
- `GET /api/providers/me` also returns `category`, `logoUrl`, and `authMethod`; category is nullable. Email is immutable through the profile API, including for local accounts.
- `PUT /api/providers/me` updates `companyName`, `phone`, `address`, and optional `category` (`RESORT`, `HOTEL`, `MOTEL_HOSTEL`, or `HOMESTAY`). Duplicate phone numbers return `409` with a message and field error.
- `POST /api/providers/me/logo` uploads the provider logo as multipart field `file` (PNG or JPEG up to 5 MiB, at least 48 px on each side). Images up to 512 px on the longest side are stored unchanged; larger images are resized to 512 px in their original format. `DELETE /api/providers/me/logo` removes it. Logo bytes are persisted with the account in its PostgreSQL shard; `GET /api/provider-logos/{providerId}` serves the public image URL returned in `logoUrl`.
- `PUT /api/providers/me/country` moves the account to the shard selected for its new country. Country changes have a two-month cooldown; early attempts return `409` with `code: "COUNTRY_CHANGE_COOLDOWN"` and the ISO-8601 `nextAllowedAt` timestamp.
- Invalid login and registration requests return generic messages. Validation responses include `errors: [{field, message}]` without exposing whether an account exists.
- Phone numbers follow one rule at sign-up, SSO sign-up and in the profile (`PhoneNumber`): a calling code, then 4 to 12 digits.
- Signing up again before activation replaces the password with the one typed last. An SSO ticket is used up only once the session exists, so a failed last step can be repeated.

The refresh cookie is `refresh_token` with `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/auth`, and `Max-Age` matching `ACCOUNT_REFRESH_TOKEN_TTL`. The access token remains in the JSON response and should be kept in memory and sent as a bearer token. Login body: `{"identifier":"user@example.com","password":"..."}`. Refresh has no JSON body; logout has no JSON body and requires the refresh cookie; its access-token header is optional, but a verified token must belong to the same session. Registration uses the SSO email when provided; otherwise, the request must include an email. SSO email values have no format validation. Phone must use `+` followed by 2–15 digits. Country must be an ISO 3166-1 alpha-2 code.

Browser requests from a separate frontend origin must include credentials (for example, `fetch(..., { credentials: "include" })`) so the browser stores and sends the refresh cookie; the account service allows credentialed CORS only for `ACCOUNT_FRONTEND_ORIGIN`. `SameSite=Strict` requires the frontend and API gateway to be same-site. A future API gateway must route `/api/auth` without changing the cookie path, preserve incoming `Cookie` and outgoing `Set-Cookie` headers, and expose the service over HTTPS. Local browser testing should also use HTTPS or a trusted local TLS proxy because the refresh cookie is always `Secure`.

## Sharding and routing

`countryCode` (country of residence) is the shard key. Placement is explicit: JP uses `shard-0`, KR uses `shard-1`, and other supported countries use `shard-0`. A country change within one shard updates the record in place. A move copies the complete record, including any logo, before committing the account and login routes together in the directory. The provider ID stays the same. Country changes have a two-month cooldown, and repeating a request for the current country leaves the cooldown unchanged.

If a move stops before the directory commits, the source is still authoritative. A retry overwrites any unfinished destination copy. After the directory commits, the old row can be deleted. If deletion fails, the directory retains the cleanup marker so a profile read or repeat country request can retry it. Cleanup locks the route and checks that the old shard is still retired before deleting.

The directory enforces unique email, phone, and provider-subject identifiers. Email and phone sign-in first look up the route in Redis using a hashed identifier key. The directory verifies that a cached identifier, provider, and shard still match the active route before sign-in reads that shard. A cache miss or stale mapping is resolved from the directory. Login circuit breakers protect both directory and shard database calls.

The country-of-residence key is required during account onboarding and groups related account records without relying on mutable login identifiers. The default login breaker opens after three destination failures for ten seconds, then lets one request probe recovery. Redis calls and connections give up after `ACCOUNT_REDIS_TIMEOUT` (2 seconds by default); without Redis, requests that need it answer `503` with `Retry-After`.

The account service owns its directory and shard databases. API gateway routing and system-wide rate limiting belong to the [gateway](../gateway/README.md). To be found by it, set `EUREKA_ENABLED=true` and `EUREKA_PASSWORD`, see the [registry](../discovery/README.md).
