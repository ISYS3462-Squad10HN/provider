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
```

Generate a valid 32-byte key and replace the placeholder:

```sh
openssl rand -base64 32
```

Spring imports this file for local runs. Compose reads it with `--env-file`; do not commit it.

```sh
docker compose --env-file services/account/.env -f services/account/compose.yaml up --build -d
docker compose --env-file services/account/.env -f services/account/compose.yaml logs -f account
```

Set the Google OAuth callback to `http://localhost:8081/login/oauth2/code/google` in Google Cloud. Compose starts the account service, PostgreSQL directory and shards, and Redis. Redis has persistent storage and binds only to localhost for local source runs; the containerized account app uses its private Compose network. The same Redis stores login controls, refresh sessions, and shared OAuth HTTP sessions across account replicas. Check the API with `curl -i http://localhost:8081/api/auth/countries`.

For local source runs, start dependencies with `docker compose --env-file services/account/.env -f services/account/compose.yaml up -d account-directory account-shard-0 account-shard-1 redis`, then run `SPRING_DOCKER_COMPOSE_ENABLED=false mvn -f services/account/pom.xml spring-boot:run`. For multiple account replicas, point every instance at the same Redis and databases, and use the same OAuth client configuration, session namespace, frontend settings, and JWE key. No sticky routing is required. Set `ACCOUNT_SESSION_COOKIE_SECURE=true` behind HTTPS.

Do not expose unauthenticated Redis or use sample credentials in production. Remove the local Redis host-port mapping when deploying Compose, or use managed/private Redis with authentication and TLS. Store OAuth secrets and the JWE key in a secret manager. Only configured providers appear in the provider list.

## API

- `GET /api/auth/sso/providers` returns supported choices. Start SSO at `/oauth2/authorization/{google|microsoft|facebook}`.
- `GET /api/auth/countries` returns ISO country codes and names for the residence-country selector.
- OAuth callback redirects to `ACCOUNT_FRONTEND_CALLBACK` with a short-lived, one-time ticket. The frontend posts it to `POST /api/auth/sso/exchange`.
- A new provider identity receives `REGISTRATION_REQUIRED` with missing fields. Submit the ticket and missing fields to `POST /api/auth/sso/register`; use the provider's email when available.
- `POST /api/auth/login` authenticates `LOCAL` accounts by email or international phone and password. Five failed attempts within 60 seconds lock the account for five minutes. Invalid and locked attempts share the same generic 401 response.
- `POST /api/auth/register/local` creates a pending local account and returns a one-time activation token. `POST /api/auth/activate` with `{"activationToken":"..."}` activates it for password login.
- `POST /api/auth/logout` with the access and matching refresh tokens revokes the access JWE and deletes the refresh session from Redis.
- `POST /api/auth/refresh` rotates a refresh token. Access tokens are encrypted JWE; refresh tokens are opaque, stored by hash in Redis, and single-use.
- `GET /api/providers/me` returns the authenticated provider's profile. Send the access JWE as `Authorization: Bearer <accessToken>`.
- Invalid login and registration requests return generic messages. Validation responses include `errors: [{field, message}]` without exposing whether an account exists.

Requests use JSON. Login body: `{"identifier":"user@example.com","password":"..."}`. Refresh body: `{"refreshToken":"..."}`. Registration uses the SSO email when provided; otherwise, the request must include an email. SSO email values have no format validation. Phone must use `+` followed by 2–15 digits. Country must be an ISO 3166-1 alpha-2 code.

## Sharding and routing

`countryCode` (country of residence) is the shard key. Placement is explicit: JP uses `shard-0`, KR uses `shard-1`, and other supported countries use `shard-0`. The route directory stores the selected shard for later lookups. Existing account routes are unchanged. Changing shard topology or a provider's country requires an explicit migration.

The directory database enforces unique email, phone, and provider-subject identifiers. Redis caches hashed email/phone lookup keys; cache misses query the directory and then only the selected account shard. A route is never treated as authentication. Login circuit breakers protect both directory and shard database calls.

The country-of-residence key is required during account onboarding and groups related account records without relying on mutable login identifiers. The default login breaker opens after three destination failures for ten seconds, then lets one request probe recovery.

The account service owns its directory and shard databases. API gateway routing, system-wide rate limiting, and authenticated service discovery belong to the deployment/gateway layer and are not implemented here.
