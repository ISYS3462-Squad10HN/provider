# Provider Booking service

Booking owns local reservation workflow state and payment decisions. Property owns daily capacity and the inventory allocation ledger. The browser uses the existing booking list, approval, cancellation, and archive routes on port 8083.

## Run with Customer Portal

Start Property and Booking with the same private `BOOKING_INTERNAL_KEY`. Point `BOOKING_PROPERTY_URL` at Property and `BOOKING_URL` at the Booking edge. The edge forwards browser and internal Booking traffic to the primary, with the standby as backup. Both instances use the same database and Kafka consumer group. Keep the internal routes reachable only on the trusted service network.

Both instances can start independently. PostgreSQL serializes schema initialization, so simultaneous startup is safe. If the edge cannot reach either instance, HTTP requests return `503` with `Retry-After`. Kafka reassigns request partitions to the remaining instance on failure. If both consumers are offline, requests stay on the broker and CP follows its normal timeout and replay rules. Replay uses the same order and correlation IDs. Both instances read the same reservation and payment decisions from PostgreSQL.

Set `BOOKING_KAFKA_ENABLED=true` only with the configured Customer Portal broker and allowed squad ID. Use the partner's TLS/SCRAM configuration and topic ACLs. Broker provisioning requires the following topics and the `.dlq` companion for each request and settlement input:

| Operation | Input | Output |
|---|---|---|
| Quote | `rs.cp.pp.booking-quote.request` | `rs.pp.cp.booking-quote.reply` |
| Create | `rs.cp.pp.booking-create.request` | `rs.pp.cp.booking-create.reply` |
| Status | `rs.cp.pp.booking-status.request` | `rs.pp.cp.booking-status.reply` |
| Cancel | `rs.cp.pp.booking-cancel.request` | `rs.pp.cp.booking-cancel.reply` |
| Decision | Receptionist HTTP action or durable rejection | `rs.pp.cp.booking-outcome` |
| Settlement | `rs.cp.pp.payment-settlement` | Persisted payment status |

Contract reference is `ISYS3462-Squad10HN/api-contract` at `ed4c9951f8fface43e290078b5e51efe6af1b484`. Customer Portal verifies and captures funds in the sandbox, then reports the capture on the trusted Kafka channel. Booking authorizes release or refund and records each reported result. Retry the same order after an uncertain response. A timeout alone provides no refund authority.

For a local quote, Property supplies the room's assigned, active policy using its market date. Booking multiplies the USD nightly price by the room count and number of nights, excluding checkout. It applies the package percentage to that subtotal, rounded half up to cents, only if CP reports Premium membership that remains valid when the quote is issued. A discounted quote expires at the earlier of ten minutes or membership expiry. A policy edit or cancellation applies to new quotes. Replaying an issued quote returns its original price, discount, and expiry, and accepted bookings retain their original pricing.

For deployment acceptance, exercise quote/create replay, overlapping stays, approval, cancellation, refund settlement, and primary failover with the actual Customer Portal. A delayed inventory release stays in the outbox until Property accepts it.

## Partner premium draft workflow

Enable with `BOOKING_DRAFTS_ENABLED=true` after agreeing the draft membership endpoint and PMS submission with the partner. Drafts use their own route, table and outbox. The local paid booking workflow keeps its existing routes and database records.

### Draft configuration

| Variable | Purpose |
| --- | --- |
| `BOOKING_JDBC_URL`, `BOOKING_DB_USER`, `BOOKING_DB_PASSWORD` | Booking PostgreSQL connection. Schema is initialized at startup. |
| `BOOKING_MEMBERSHIP_URL` | Customer Portal authenticated order/membership endpoint. No default. |
| `BOOKING_DRAFT_POLICY_URL` | Full Property endpoint URL ending in `/internal/room-policy`. No default. |
| `PROPERTY_INTERNAL_TOKEN` | Shared service credential for Property and Booking. No default. |
| `BOOKING_SUBMISSION_TOPIC` | Kafka submission topic. Default `rs.pp.pms.booking.create`. |
| `KAFKA_BOOTSTRAP_SERVERS` and `KAFKA_*` security settings | Kafka connection and authentication. |

Configure the Customer Portal endpoint before use. The proposed adapter contract uses GET with the customer's bearer token and an optional `orderId` query parameter. When supplied, Customer Portal must verify order ownership and return that order ID. The response contains `customerId`, `orderId`, `membershipTier` (`STANDARD` or `PREMIUM`) and `membershipValidUntil` (UTC instant for Premium). Reject inaccessible orders with 401 or 403. Booking fails closed when dependencies or configuration are unavailable. Agree this adapter contract with Customer Portal before deployment.

Use TLS and service authentication for internal traffic. Set the same strong secret on Property and Booking. Restrict internal endpoints and Kafka topics to authorized services. Keep clocks synchronized.

### Draft API

All requests require a Customer Portal bearer token.

- `POST /api/booking-drafts` creates or retrieves a draft for the authenticated customer's order. Input includes `orderId`, `country`, `roomId`, `checkIn`, `checkOut` and `quantity`. Reusing an order ID with different details returns 409.
- `GET /api/booking-drafts/{id}` refreshes the draft discount and returns the current version.
- `POST /api/booking-drafts/{id}/confirm` accepts `{"version":1,"acceptCurrentPrice":true}`. A changed price or stale version returns 409 with the updated draft. The customer must accept the returned version. Retrying a sent booking returns its original snapshot.

Prices use the room's authoritative nightly rate at draft creation multiplied by nights and quantity. Checkout is excluded. The discount is subtotal times percentage divided by 100, rounded half up to currency minor units. JPY and KRW use zero decimal places, USD uses two. Booking does not accept a client discount amount.

Eligibility uses the submission timestamp in the property's market timezone. Start and end dates are inclusive. Drafts lose their previous discount on policy edits, reassignment, cancellation, expiry or loss of Premium membership. Responses include an explicit notification and updated totals. Removed discounts are not automatically replaced. New drafts use the current policy.

Confirmation stores the immutable snapshot and outbox message in one database transaction. The recorded `sentAt` is the instant sampled for the submission validation. The outbox retries publication with the booking ID as the idempotency key. Delivery is at least once. Consumers must deduplicate by that key. Sent bookings retain the original price and membership evidence.

### Draft integration boundaries

Property exposes `POST /internal/room-policy` and `POST /internal/room-policy/history` with a service bearer token. Both accept `country`, `roomId` and ISO instant `at`. The history endpoint returns the assigned policy revision as of that instant, including percentage, dates and timezone. A receiver should compare this evidence with the trusted submitted snapshot and evaluate dates at `sentAt`. Membership evidence comes from Booking's trusted Customer Portal response.

The Kafka submission schema and Customer Portal adapter require agreement with their owners. PMS reservation, payment execution and downstream deduplication remain external integrations. The outbox records submission, not a confirmed inventory reservation or payment.

### Draft verification

Run `mvn test` for discount boundaries and lifecycle tests. Property's optional PostgreSQL tests cover policy history, cancellation and archival. Run them using the instructions in the Property README. Verify Customer Portal authentication, Kafka ACLs, outbox recovery and PMS contract in an integration environment before activation.

#### Docker verification

From `services/booking`, run `./test-discount-docker.sh` with Java 25, Maven and Docker Compose. The isolated stack exposes PostgreSQL on 55439 and Redis on 56379. Booking and Property PostgreSQL tests run against the container. Redis checks a temporary Premium snapshot and TTL via `redis-cli`. Booking does not currently use Redis as a runtime dependency or eligibility authority.

Stop the test stack with `docker compose -p booking-discount-test -f compose.test.yaml down`. PostgreSQL test data is stored in tmpfs.

### Provider Booking workflow queries

`GET /api/bookings` accepts the optional `country` (`JP` or `KR`) and inclusive `from` and
`to` check-in dates (ISO dates). The `sort` values are `requested-desc` (default),
`requested-asc`, `check-in-asc` and `check-in-desc`. Continue paging with the supplied
`nextCursor` and the same filters and sort. `GET /api/bookings/counts` accepts `country`
alongside `branchId`.

The authenticated provider owns the returned bookings. Earlier records use their original
reservation quote for `countryCode` when the snapshot has no country. Refund details
include `refundAmount` in booking currency, `refundUpdatedAt` for the latest accepted
refund settlement, and a failure reason when supplied. An older failed refund can read
its amount from the currently authorized payment action. Older rows did not store the
Kafka event time. An exact replay of that settlement can restore it from `occurredAt`.
The timestamp is omitted when the original time is unavailable.
