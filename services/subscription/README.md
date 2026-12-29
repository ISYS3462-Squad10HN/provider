# Subscription service

The yearly Partner network subscription (`PP-PMS-S01`): a provider pays 200 USD through Stripe's test mode, and the service keeps the paid year and the past payments. It is a service of its own because it is the only one that takes payments (Milestone 1 report, 4.2.1).

## API

Through the [gateway](../gateway/README.md), with an access token. A provider only sees its own data. Errors are `{"message": "…"}`.

| Method | Address under `/api/subscriptions` | Answer |
| --- | --- | --- |
| GET | `/partner-network` | Status (`NONE`, `ACTIVE`, `EXPIRED`, `PROCESSING`), first and last paid day, fee, day renewing opens |
| GET | `/partner-network/payments` | Past payments with Stripe's receipt, newest first |
| POST | `/partner-network/checkout` | The Stripe page to pay on. 409 when it's too early to renew or a payment is being confirmed, 503 when Stripe can't be reached |
| GET | `/checkouts/{sessionId}` | How a payment ended: `PAID`, `PENDING` or `CANCELLED`. 404 for another provider's payment |

## How a payment works

1. `checkout` saves a payment and opens a Stripe page for it. The page stays open for an hour, and until it is paid or closed every press of the button gives the same page. So nobody can pay twice for one year.
2. Stripe sends the person back to `/subscription/return` in the web app, which asks how the payment ended.
3. The service asks Stripe itself. The address in the browser is never proof of a payment. It checks the amount, the currency and that the page belongs to this payment, and adds the year in one transaction. Asking again changes nothing.
4. Unfinished payments are also looked up every minute, for people who close the page after paying.

**Paid years** are whole days in Japan and South Korea (UTC+9), and the end date is the last paid day. Renewing opens 30 days before it, and the new year starts the day after it. In the answers a day is sent as 12:00 UTC, so it is the same day in every time zone.

Card details are typed on Stripe's page only. The service never sees or stores them.

## Code layout

- `controller`: the endpoints and error answers.
- `service`: the rules for years and payments, `PaymentPages` (the only class that talks to Stripe) and the check every minute.
- `repository`: the queries.
- `model`: records for the database rows and the answers.
- `config`: settings and the access token check.

## Run locally

Start the account service first: this one uses its Redis and its key.

1. Copy `.env.example` to `.env`. Set a database password, the account service's `ACCOUNT_JWE_KEY`, and `STRIPE_SECRET_KEY`. Only test keys (`sk_test_`, `rk_test_`) are accepted. Without one everything works except starting a payment.
2. From the repository root:

```sh
docker compose --env-file services/subscription/.env -f services/subscription/compose.yaml up -d
mvn -f services/subscription/pom.xml spring-boot:run
```

It listens on port 8084. To be found by the gateway, set `EUREKA_ENABLED=true` and `EUREKA_PASSWORD`, see the [registry](../discovery/README.md). Pay with Stripe's test card `4242 4242 4242 4242`, any future date and any three digits.

## Test

The payment tests need an empty PostgreSQL database and use a stand-in for Stripe:

```sh
SUBSCRIPTION_TEST_JDBC_URL=jdbc:postgresql://localhost:5432/subscription_test \
SUBSCRIPTION_TEST_DB_USER=subscription SUBSCRIPTION_TEST_DB_PASSWORD=subscription \
mvn -f services/subscription/pom.xml test
```

Without `SUBSCRIPTION_TEST_JDBC_URL` those tests are skipped.
