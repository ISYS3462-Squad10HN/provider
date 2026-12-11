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

Requires Java 25, Docker Compose, PostgreSQL credentials, at least one configured OAuth client, and an application JWE key. Register each configured provider callback as `http://localhost:8081/login/oauth2/code/{registrationId}`.

Set these values in `services/account/.env`:

```properties
ACCOUNT_POSTGRES_USER=provider
ACCOUNT_POSTGRES_PASSWORD=<local-dev-password>
ACCOUNT_JWE_KEY=<generated-key>
```

Generate a valid 32-byte key:

```sh
openssl rand -base64 32
```

Spring Boot imports this file. Git ignores `.env`; do not commit it.

```sh
export GOOGLE_CLIENT_ID=...
export GOOGLE_CLIENT_SECRET=...
# Set Microsoft and/or Facebook client credentials only when enabling those providers.
mvn -f services/account/pom.xml spring-boot:run
```

Spring Boot starts the PostgreSQL containers from `services/account/compose.yaml` when the account app starts. It stops them when the app exits. Redis is not started by Compose; Redis-backed features need a separate Redis instance.

Do not use the sample password or local Compose ports in production. Keep OAuth client secrets and the JWE key in a secret manager. Only configured providers appear in the provider list.

## API

- `GET /api/auth/sso/providers` returns supported choices. Start SSO at `/oauth2/authorization/{google|microsoft|facebook}`.
- `GET /api/auth/countries` returns ISO country codes and names for the residence-country selector.
- OAuth callback redirects to `ACCOUNT_FRONTEND_CALLBACK` with a short-lived, one-time ticket. The frontend posts it to `POST /api/auth/sso/exchange`.
- A new provider identity receives `REGISTRATION_REQUIRED` with missing fields. Submit the ticket and missing fields to `POST /api/auth/sso/register`; use the provider's email when available.
- `POST /api/auth/login` authenticates existing `LOCAL` accounts by email or international phone and password. Ultimo registration creates SSO-only accounts; it does not expose local-password registration.
- `POST /api/auth/refresh` rotates a refresh token. Access tokens are encrypted JWE; refresh tokens are opaque, stored by hash in Redis, and single-use.

Requests use JSON. Login body: `{"identifier":"user@example.com","password":"..."}`. Refresh body: `{"refreshToken":"..."}`. Registration uses the SSO email when provided; otherwise, the request must include an email. SSO email values have no format validation. Phone must use `+` followed by 2–15 digits. Country must be an ISO 3166-1 alpha-2 code.

## Sharding and routing

`countryCode` (country of residence) is the shard key. New accounts go to the shard selected by `floorMod(countryCode.hashCode(), sortedShardIds.size())`; the route directory stores the selected shard for later lookups. Keep shard IDs stable and sorted. Changing shard topology or a provider's country requires an explicit migration.

The directory database enforces unique email, phone, and provider-subject identifiers. Redis caches hashed email/phone lookup keys; cache misses query the directory and then only the selected account shard. A route is never treated as authentication. Login circuit breakers protect both directory and shard database calls.

The country-of-residence key is required during account onboarding and groups related account records without relying on mutable login identifiers. The default login breaker opens after three destination failures for ten seconds, then lets one request probe recovery.

The account service owns its directory and shard databases. API gateway routing, system-wide rate limiting, and authenticated service discovery belong to the deployment/gateway layer and are not implemented here.
