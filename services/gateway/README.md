# Gateway

The one address the web app talks to (Spring Cloud Gateway, BE-U04 to BE-U08). It checks the access token, limits how many requests a caller sends, and passes each request to the service that owns it.

## Run

With only the services you need, without the registry:

```sh
ACCOUNT_JWE_KEY=<same as account> mvn -f services/gateway/pom.xml spring-boot:run -Dspring-boot.run.profiles=local
```

It expects account on 8081, property on 8082, booking on 8083 and account's Redis on 6379. Without the `local` profile it finds the services through the [registry](../discovery/README.md) instead. The web app's `npm run dev` already sends its calls to port 8080.

| Setting | Default | Meaning |
| --- | --- | --- |
| `ACCOUNT_JWE_KEY` | none | Required, the same value as in the account service. It is also read from `services/account/.env` |
| `ACCOUNT_REDIS_HOST`, `_PORT`, `_PASSWORD` | `localhost`, `6379`, empty | Account's Redis, for the sign-out list and the request counts |
| `EUREKA_PASSWORD`, `EUREKA_USER`, `EUREKA_HOST` | none, `roomscanner`, `localhost:8761` | The registry. Not used with the `local` profile |
| `GATEWAY_PORT` | `8080` | Port |
| `GATEWAY_TRUSTED_PROXIES` | this computer | Pattern for the address of the web server in front. Set it when nginx runs somewhere else: otherwise all callers share one limit and Google sign-in gets a wrong return address |
| `GATEWAY_PROVIDER_LIMIT`, `GATEWAY_CREDENTIALS_LIMIT`, `GATEWAY_PUBLIC_LIMIT` | `100`, `20`, `300` | Requests a minute, see below |
| `ACCOUNT_URL`, `PROPERTY_URL`, `BOOKING_URL` | `http://localhost:8081`, `:8082`, `:8083` | Only with the `local` profile |

## Routes

They are in [`application.yaml`](src/main/resources/application.yaml). **A route needs a token unless it says `access: public`**, so a new one is protected by default.

| Address | Service | Token |
| --- | --- | --- |
| `/api/auth/**`, `/oauth2/**`, `/login/oauth2/**`, `/api/provider-logos/**` | account | no |
| `/api/providers/**` | account | yes |
| `/api/catalogue-media/**` | property | no |
| `/api/catalogue/**`, `/api/search/**`, `/api/branches/**`, `/api/cities`, `/api/rooms/archived` | property | yes |
| `/api/bookings/**` | booking | yes |

To add a service, add its route there; nothing else changes. Kafka messages between services don't go through the gateway. Booking's drafts and internal addresses have no route on purpose, so they answer 404.

## Token check

Access tokens are encrypted (JWE) with one key that account and the gateway share. The gateway opens the token itself, checks who issued it and when it expires, and looks up the sign-out list in Redis, so checking needs no call to account. The token is passed on unchanged and the services still check it too.

- **The key** is set at deployment and never committed. Whoever has it can make tokens for any provider. If the two values differ, every signed-in request answers 401.
- **If Redis is down**, protected routes answer a valid token with 503: we couldn't tell whether the token was signed out.
- **A stricter design** would have account sign each token with a private key and then encrypt it, so the gateway could check tokens but not make them. It costs changes to how account issues tokens and two or three keys instead of one. Only `AccessTokens` would change here.

## Request limits (BE-U04)

| Limit | Counted by | Requests | Window |
| --- | --- | --- | --- |
| `provider`: every route that needs a token | provider ID, across all services | 100 | 1 minute |
| `credentials`: sign-in, sign-up, activation | caller's address | 20 | 1 minute |
| `public`: every other public route, such as pictures and session refresh | caller's address | 300 | 1 minute |

The window starts with the caller's first request. Over the limit the answer is 429, and `Retry-After` says how many seconds are left. The counts are in Redis, so several gateways share them. A public route counts by address even when the request carries a token. If Redis fails, public routes stay open and aren't counted.

This limit is separate from the account lock after five wrong passwords, which account does itself.

## When something is wrong

The gateway's own errors use `application/problem+json`, like the services. Errors from a service pass through unchanged.

| Status | When |
| --- | --- |
| 400 | The address contains encoded or `..` parts that a service could read differently from the gateway |
| 401 | No token, or one that is damaged, expired or signed out |
| 404 | No service has this address |
| 429 | Over a limit |
| 502 | The service broke off in the middle |
| 503 | The service is down or none is registered, or sign-in can't be checked. `Retry-After: 10` |
| 504 | No answer within 30 seconds (15 for sign-in) |

- **Reads try another copy** when the first can't be reached, never one that the same request already tried. For booking, which has two (PP-BOOK-U01), approving, cancelling and archiving do too. Only a request that never arrived is sent again: when a copy breaks off in the middle, the answer is 502.
- **Sign-in fails fast (BE-U08).** After five failures in a row to reach account, callers get 503 at once. After ten seconds the next two requests are let through as a test, and if they work everyone gets through again. A 503 that account sends itself, because one country's database is down, doesn't count, so the other country keeps working.

## HTTPS

The gateway itself speaks plain HTTP. HTTPS is in front of the web app, see [Deployment](../../deploy/README.md).

## Test

`mvn -f services/gateway/pom.xml test` runs the tests that need nothing else. Add `-Dredis.integration=true` with a Redis on `localhost:6379` for the rest.
