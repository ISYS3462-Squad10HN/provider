# Provider Portal backend: container diagram

The Provider Portal (PP) backend is a group of containers built as Ultimo microservices. Five Spring Boot services each own their data and communicate through Kafka. An API gateway is the single entry point for REST traffic, and a service registry tracks running instances. The diagram also shows the PP frontend as a single container group, the partner Customer Portal (CP), and the external systems PP uses directly.

![Provider Portal backend container diagram](backend-container.drawio.svg)

Diagram file: [backend-container.drawio.svg](backend-container.drawio.svg)

## Containers

| Container | Responsibility | Technology | Communicates over |
|---|---|---|---|
| API gateway | Single entry point for REST traffic. Checks the JWE access token and its revocation, rate-limits requests, routes to healthy instances, and applies a circuit breaker on login | Spring Cloud Gateway, Resilience4j | REST in, REST to services |
| Service registry | Lists running service instances. Services and the gateway need credentials to register or look up | Netflix Eureka | HTTP |
| Identity & Profile (2 instances) | Registration and activation, local and Google sign-in, JWE access and refresh tokens, login lockout, profile and logo, account sharding | Spring Boot | REST in, Kafka, OIDC, SMTP |
| Booking (primary and redundant) | Quotes, reservations, room inventory, receptionist approval and cancellation, release and refund decisions. Also serves cross-squad bookings from the PMS | Spring Boot | REST in, Kafka |
| Catalogue & Search | Branches, rooms, images, amenities, discount packages and room archive. Answers CP search and room requests from the relevant shard, finds the top two providers for an event city, and publishes subscribed rooms to the PMS | Spring Boot | REST in, Kafka |
| Ratings | Requests rating statistics from CP on demand, matches each reply to its request, resends failed requests, and shows the statistics to the receptionist | Spring Boot | REST in, Kafka |
| Subscription | USD 200 yearly PMS subscription through Stripe, and provider entitlement | Spring Boot | REST in, Kafka, HTTPS to Stripe |
| Kafka broker | Carries all messages between PP services and between PP, CP and the PMS | Apache Kafka, SCRAM-SHA-512 over TLS | Kafka |

## Data stores

Each store belongs to one service. No service reads another service's store.

| Store | Owner | Technology | Holds |
|---|---|---|---|
| Account DB | Identity & Profile | PostgreSQL | Login directory and provider accounts in two shards, A (JP) and B (KR), keyed by country of residence |
| Session Redis | Identity & Profile | Redis | Revoked tokens and login lockouts. A dedicated instance, as PP-LOGIN-M04 requires |
| Route Redis | Identity & Profile | Redis | Which shard holds each email, used to route login |
| Logo storage | Identity & Profile | MinIO | Provider logos |
| Reservation DB | Booking | PostgreSQL | Reservations, inventory and quotes in shards A (JP) and B (KR), keyed by branch country |
| Catalogue DB | Catalogue & Search | PostgreSQL | Branches, rooms, discounts and archived rooms in shards A (JP) and B (KR), keyed by branch country |
| Search cache | Catalogue & Search | Redis | Search results, kept for up to 120 seconds |
| Room images | Catalogue & Search | MinIO | Room photos |
| Ratings DB | Ratings | PostgreSQL | Pending rating requests and the latest statistics from CP |
| Subscription DB | Subscription | PostgreSQL | Subscription periods and payments |

## External systems

| System | Used for |
|---|---|
| Customer Portal | Partner subsystem. Exchanges search, booking, payment outcome, rating and event messages with PP over Kafka |
| Shared PMS | Shares listings and bookings with Squad 9 over Kafka. The two squads are still agreeing the interface |
| Stripe (test mode) | Hosted checkout for the PMS subscription, with a signed webhook back to PP |
| Google Identity | Single sign-on through OpenID Connect |
| Email service | Delivers account activation emails over SMTP |

## Gateway routes

| Path | Service |
|---|---|
| `/api/auth`, `/api/providers` | Identity & Profile |
| `/api/bookings` | Booking |
| `/api/branches`, `/api/rooms`, `/api/discount-packages` | Catalogue & Search |
| `/api/ratings` | Ratings |
| `/api/subscriptions` | Subscription |

Browser requests, the Stripe webhook and the Google sign-in callback reach the gateway through the HTTPS ingress on Machine 3.

## Kafka topics

Exchanges with Customer Portal follow the [squad API contract](https://github.com/ISYS3462-Group10HN/api-contract), which defines the message formats.

| Exchange | Topics | PP service |
|---|---|---|
| Provider search | `rs.cp.pp.room-search.request` → `rs.pp.cp.room-search.reply` | Catalogue & Search |
| Provider rooms | `rs.cp.pp.provider-rooms.request` → `rs.pp.cp.provider-rooms.reply` | Catalogue & Search |
| Price quote | `rs.cp.pp.booking-quote.request` → `rs.pp.cp.booking-quote.reply` | Booking |
| Create booking | `rs.cp.pp.booking-create.request` → `rs.pp.cp.booking-create.reply` | Booking |
| Cancel booking | `rs.cp.pp.booking-cancel.request` → `rs.pp.cp.booking-cancel.reply` | Booking |
| Booking status | `rs.cp.pp.booking-status.request` → `rs.pp.cp.booking-status.reply` | Booking |
| Booking outcome | `rs.pp.cp.booking-outcome` | Booking |
| Payment settlement | `rs.cp.pp.payment-settlement` | Booking |
| Rating statistics | `rs.pp.cp.rating-statistics.request` → `rs.cp.pp.rating-statistics.reply` | Ratings |
| Event suggestions | `rs.cp.pp.event-suggestion.request` → `rs.pp.cp.event-suggestion.reply` | Catalogue & Search |

The price quote topics are proposed in contract pull request #6. PMS topics will be listed once the two squads agree them.

Topics between PP services:

| Topic | From | To | Purpose |
|---|---|---|---|
| `pp.identity.provider-events` | Identity & Profile | Catalogue & Search | Provider name, category and logo changes |
| `pp.catalogue.room-events` | Catalogue & Search | Booking | Room price, capacity, discount and archive changes |
| `pp.booking.availability-events` | Booking | Catalogue & Search | Room availability after each booking change |
| `pp.ratings.summary-events` | Ratings | Catalogue & Search | Latest overall rating per provider |
| `pp.subscription.entitlement-events` | Subscription | Catalogue & Search, Booking | PMS subscription started or ended |

## Design notes

**Service boundaries.** Each service owns one business capability and its data, following the same rules as the Customer Portal team.
- Catalogue and search stay together because both read and write the same room data.
- Ratings is separate because CP owns the statistics. Keeping that exchange in one small service keeps CP delays away from search.
- Subscription is separate because it is the only service that takes payments.

**Resilience.**
- Booking runs a primary and a redundant instance (PP-BOOK-U01). If the primary fails, the gateway and Kafka route requests to the other instance.
- Identity runs two instances behind the gateway's login circuit breaker (PP-LOGIN-U06).

**Security.**
- The gateway checks every access token against Session Redis.
- Kafka clients authenticate with SCRAM-SHA-512 over TLS.
- Each service has its own database credentials.

**Deployment (Milestone 2).** Services run on Machines 1–2, the frontend on Machine 3, the gateway, registry and Kafka on Machine 4 (shared with CP), and the PMS on Machine 5.
