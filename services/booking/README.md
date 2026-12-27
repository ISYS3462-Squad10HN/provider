# Booking discount workflow

Java 25, PostgreSQL and Kafka. Run from this directory with `mvn test` or `mvn spring-boot:run`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `BOOKING_DB_URL`, `BOOKING_DB_USER`, `BOOKING_DB_PASSWORD` | Booking PostgreSQL connection. Schema is initialized at startup. |
| `BOOKING_MEMBERSHIP_URL` | Customer Portal authenticated order/membership endpoint. No default. |
| `BOOKING_PROPERTY_URL` | Full Property endpoint URL ending in `/internal/room-policy`. No default. |
| `PROPERTY_INTERNAL_TOKEN` | Shared service credential for Property and Booking. No default. |
| `BOOKING_SUBMISSION_TOPIC` | Kafka submission topic. Default `rs.pp.pms.booking.create`. |
| `KAFKA_BOOTSTRAP_SERVERS` and `KAFKA_*` security settings | Kafka connection and authentication. |

Configure the Customer Portal endpoint before use. The proposed adapter contract uses GET with the customer's bearer token and an optional `orderId` query parameter. When supplied, Customer Portal must verify order ownership and return that order ID. The response contains `customerId`, `orderId`, `membershipTier` (`STANDARD` or `PREMIUM`) and `membershipValidUntil` (UTC instant for Premium). Reject inaccessible orders with 401 or 403. Booking fails closed when dependencies or configuration are unavailable. Agree this adapter contract with Customer Portal before deployment.

Use TLS and service authentication for internal traffic. Set the same strong secret on Property and Booking. Restrict internal endpoints and Kafka topics to authorized services. Keep clocks synchronized.

## API

All requests require a Customer Portal bearer token.

- `POST /api/bookings` creates or retrieves a draft for the authenticated customer's order. Input includes `orderId`, `country`, `roomId`, `checkIn`, `checkOut` and `quantity`. Reusing an order ID with different details returns 409.
- `GET /api/bookings/{id}` refreshes the draft discount and returns the current version.
- `POST /api/bookings/{id}/confirm` accepts `{"version":1,"acceptCurrentPrice":true}`. A changed price or stale version returns 409 with the updated draft. The customer must accept the returned version. Retrying a sent booking returns its original snapshot.

Prices use the room's authoritative nightly rate at draft creation multiplied by nights and quantity. Checkout is excluded. The discount is subtotal times percentage divided by 100, rounded half up to currency minor units. JPY and KRW use zero decimal places, USD uses two. Booking does not accept a client discount amount.

Eligibility uses the submission timestamp in the property's market timezone. Start and end dates are inclusive. Drafts lose their previous discount on policy edits, reassignment, cancellation, expiry or loss of Premium membership. Responses include an explicit notification and updated totals. Removed discounts are not automatically replaced. New drafts use the current policy.

Confirmation stores the immutable snapshot and outbox message in one database transaction. The recorded `sentAt` is the instant sampled for the submission validation. The outbox retries publication with the booking ID as the idempotency key. Delivery is at least once. Consumers must deduplicate by that key. Sent bookings retain the original price and membership evidence.

## Integration boundaries

Property exposes `POST /internal/room-policy` and `POST /internal/room-policy/history` with a service bearer token. Both accept `country`, `roomId` and ISO instant `at`. The history endpoint returns the assigned policy revision as of that instant, including percentage, dates and timezone. A receiver should compare this evidence with the trusted submitted snapshot and evaluate dates at `sentAt`. Membership evidence comes from Booking's trusted Customer Portal response.

The Kafka submission schema and Customer Portal adapter require agreement with their owners. PMS reservation, payment execution and downstream deduplication remain external integrations. The outbox records submission, not a confirmed inventory reservation or payment.

## Verification

Run `mvn test` for discount boundaries and lifecycle tests. Property's optional PostgreSQL tests cover policy history, cancellation and archival. Run them using the instructions in the Property README. Verify Customer Portal authentication, Kafka ACLs, outbox recovery and PMS contract in an integration environment before activation.

### Docker verification

From `services/booking`, run `./test-discount-docker.sh` with Java 25, Maven and Docker Compose. The isolated stack exposes PostgreSQL on 55439 and Redis on 56379. Booking and Property PostgreSQL tests run against the container. Redis checks a temporary Premium snapshot and TTL via `redis-cli`. Booking does not currently use Redis as a runtime dependency or eligibility authority.

Stop the test stack with `docker compose -p booking-discount-test -f compose.test.yaml down`. PostgreSQL test data is stored in tmpfs.
