# Provider Portal — Backend container diagram

**Status:** draft for team review · **Owner:** Nguyen Khong Cong Minh · **Diagram file:** [`backend-container.drawio.svg`](backend-container.drawio.svg) (open in draw.io to edit)
**Requirements:** ARCH-D01, ARCH-D04, ARCH-D05, ARCH-D06, BE-U01–U09, INT-U01–U03, DEP-U01–U05

This view shows the whole Provider Portal (PP) backend on one page: every microservice, its own data stores, the shared infrastructure, the partner Customer Portal (CP) and the external systems PP uses directly. The inside of each microservice is left to the component diagrams.

Architecture level: **Ultimo microservices**. Stack follows the CP team's choices so both teams share Machine 4 (Spring Boot, Spring Cloud Gateway, Eureka, Kafka, PostgreSQL, Redis, Docker).

## 1. Containers inside the PP backend boundary

| Container | Type · technology | Responsibility | SRS features | Instances · machine (spec-fixed only) |
|---|---|---|---|---|
| **API gateway** | Edge service · Spring Cloud Gateway, Resilience4j | Single backend entry point; all browser traffic, the Stripe webhook and the Google callback arrive from the Machine 3 ingress on `/api`. Route table: `/api/auth`, `/api/providers` → Identity & Profile; `/api/branches`, `/api/rooms`, `/api/discount-packages` → Catalogue & Search; `/api/bookings` → Booking; `/api/ratings` → Ratings; `/api/subscriptions` → Subscription. Routes REST to healthy instances found in the registry. Checks the JWE access token and its revocation. Rate-limits requests. Circuit breaker on the login route: fails fast, probes recovery, returns a controlled `503` when no instance is healthy. | BE-U04, BE-U05, BE-U07, BE-U08, PP-LOGIN-U06 | 1 · Machine 4 (shared) |
| **Service registry** | Platform service · Netflix Eureka | Keeps the list of running service instances. Services must log in to register; the gateway must log in to read routes. | BE-U06, BE-U07 | 1 · Machine 4 (shared) |
| **Identity & Profile service** | Microservice · Spring Boot | Provider registration and activation, local and Google SSO login, JWE access + refresh tokens, lockout after 5 failures in 60 s, logout/revocation, profile edits, logo upload and resize, shard routing and account migration. | PP 2.1, 2.2, 2.3 | 2 · backend machines |
| **Catalogue & Search service** | Microservice · Spring Boot | Branches, room listings, images, amenities, discount packages, room archive. Answers CP's search and provider-room requests from the relevant shard only. Picks the top 2 rated providers for an event city. Publishes subscribed rooms to the shared PMS. Blocks archiving a room that still has pending or future confirmed reservations, using the counts in Booking's availability events (PP-ROOM-S04). | PP 2.4, 2.5, 2.8, 2.10, PP-PMS-S02 (publishing) | 1 · backend machines |
| **Booking service** | Microservice · Spring Boot | **Primary resource.** Quotes, reservations held until the receptionist decides, approval, cancellation, release/refund decisions (no money movement), booking workflow lists and archive, review-eligibility data. Also serves cross-squad bookings arriving through the PMS and answers the PMS's live availability reads for PP rooms. Refuses new quotes for archived rooms. | PP 2.6, PP-BOOK-U01 | 2 (primary + redundant) · backend machines |
| **Ratings service** | Microservice · Spring Boot | Sends on-demand rating-statistics requests to CP, matches replies by correlation ID, resends failed requests, keeps the last statistics for display. Never calculates statistics itself. | PP 2.7 | 1 · backend machines |
| **Subscription service** | Microservice · Spring Boot | USD 200 annual PMS subscription paid through Stripe test mode. Stores the active period and announces entitlement changes to other PP services. | PP 2.9 | 1 · backend machines |

## 1a. Why these five services

We split services the same way the Customer Portal team did ([CP ADR-002](https://github.com/ISYS3462-Group10HN/customer/blob/main/docs/decisions/ADR-002-customer-service-boundaries.md)), so both teams explain their boundaries with one set of rules:

1. **A service owns one business capability and its data** (BE-U01, BE-U03).
2. **Partner and payment adapters live inside the service that owns the use case**; there is no separate adapter service.
3. **Data that must change in one transaction stays in one service.**
4. **A wider boundary is acceptable when its limitation is stated.**

| Service | Rule applied | CP counterpart |
|---|---|---|
| Identity & Profile | Rule 1: one capability (SRS 2.1–2.3). Two instances so the login circuit breaker has somewhere to fail over. | Identity and Profile |
| Catalogue & Search | Rules 1 and 4: PP owns the rooms and performs "authoritative search over its owned rooms" (SRS 2.5), so reads and writes of the same catalogue shards stay together. Discounts (2.8) are room attributes; the event top-2 (2.10) is a city search; PMS publishing is another public view of the same rooms. | Like CP Reviews (owns its data, serves reads and writes) rather than CP Discovery (caches someone else's data) |
| Booking | Rule 3: quote, reservation, per-night inventory and the release/refund decision change together. Two instances for PP-BOOK-U01. | Commerce |
| Ratings | Rules 1 and 2: owns the receptionist's rating use case (SRS 2.7) and the only conversation with CP about ratings (request, correlate, resend). CP's statistics stay authoritative. | Reviews, seen from the other side |
| Subscription | Rule 1: owns the USD 200 PMS subscription and entitlement (SRS 2.9) and the Stripe adapter. CP merged Premium into Commerce because both share one payment ledger; PP Booking moves no money, so that reason does not apply. | Premium part of Commerce |

**Alternatives considered**

| Option | Result | Reason |
|---|---|---|
| Fold Ratings into Catalogue & Search (4 services) | Rejected | That service would hold five SRS feature groups. CP rating retries would share resources with search, and the public search service would gain access to CP rating topics. |
| Split Catalogue (writes) from Discovery (search, events, PMS publishing) — 6 services | Deferred | Better independent scaling, but adds a synchronised read copy and makes PP the largest service count in the squad (6 services, 4 people). CP keeps reads and writes of data it owns together. This is the documented next step if search load grows. |
| Coarse split (3 services) | Rejected | One "inventory" service mixing catalogue, search and booking; the redundant booking instance would duplicate everything. |
| Fine split (8 services, e.g. separate Events and PMS adapter) | Rejected | Several services with almost no logic, many more Kafka hops, and adapters outside the services that own the use case. |

**Stated limitations**

- Catalogue & Search is the widest PP service; heavy CP search traffic shares resources with room editing. Mitigation: search cache (≤ 120 s), country shards, more instances.
- Ratings is small. It is justified by owning the CP integration and the receptionist dashboard, and it keeps CP outages away from search.
- Booking carries the most logic and risk (concurrency, quotes, escrow decisions, redundancy, reconciliation).

## 2. Data stores (10, each owned by exactly one service)

| Data store | Technology | Owner | What it holds |
|---|---|---|---|
| Account DB | PostgreSQL | Identity & Profile | Account directory (login identifier → provider ID → shard ID, used on a Redis miss and for phone login) plus account shards A (JP) and B (KR): accounts, profiles, SSO links, activation tokens, refresh sessions. Shard key: country of residence (same rule as CP). Drawn as one store, as CP does. |
| Session Redis (dedicated) | Redis | Identity & Profile (gateway reads it) | Revoked token IDs until expiry, failed-login counters and lock state (PP-LOGIN-M04 requires a dedicated instance). |
| Route Redis | Redis | Identity & Profile | Email → shard ID cache for login routing, not authentication (PP-LOGIN-U04). |
| Logo storage | MinIO (S3 API) | Identity & Profile | Resized, compressed provider logos; public-read URLs used by the PP frontend, CP search results and the PMS. |
| Catalogue DB | PostgreSQL | Catalogue & Search | Shards A (JP) and B (KR): branches, rooms, room archive table, image metadata, amenities, discount packages, local copies of availability and ratings for search. Shard key: branch country. |
| Search cache | Redis | Catalogue & Search | Search result pages, max 120 s, cleared when a room, price or availability changes. |
| Room images | MinIO (S3 API) | Catalogue & Search | Room photos; public-read URLs used by the PP frontend, CP search results and the PMS. |
| Reservation DB | PostgreSQL | Booking (both instances) | Shards A (JP) and B (KR): reservations, booking items, per-night inventory, quotes, status history, payment action decisions and settlement results, outbox/inbox. Shard key: branch country. |
| Ratings DB | PostgreSQL | Ratings | Pending requests with correlation IDs and retry state, last statistics received from CP. |
| Subscription DB | PostgreSQL | Subscription | Subscription periods, Stripe payment references, entitlement status. |

## 3. Shared infrastructure and the frontend

| Container | Technology | Shared with | Note |
|---|---|---|---|
| Kafka broker | Apache Kafka (KRaft), SCRAM-SHA-512 over TLS, topic ACLs | CP (Machine 4); drawn inside the PP boundary, as CP does | Carries every PP service-to-service message and every PP ↔ CP message. 3 partitions per topic, 7-day retention, DLQ owned by the consumer. |
| PP frontend | HTTPS ingress + 2 static web servers (nginx), React SPA in the browser | — | Drawn as one box here ("PP frontend, Machine 3"); its inside is the frontend container diagram (`frontend-container.md`). |

## 4. Partner and external systems (plain boxes, no inside shown)

| System | Kind | What PP exchanges with it |
|---|---|---|
| **Customer Portal** | Partner subsystem (Team 19) | Search and room requests, quotes, booking create/cancel/status, booking outcomes, payment settlement results, rating statistics, event suggestions. All over Kafka. |
| **Shared PMS** | External cross-squad system (Machine 5, with Squad 9) | PP publishes subscribed rooms; partner squads' quotes, bookings, status and cancellations arrive for PP rooms; PP returns outcomes. Over Kafka. |
| **Stripe (test mode)** | External payment provider | Checkout for the USD 200 PMS subscription; signed webhook back with the payment result. Booking money is handled by CP, not PP. |
| **Google Identity** | External SSO provider | OpenID Connect sign-up and sign-in for providers. |
| **Email service** | External SMTP relay | Activation emails for new provider accounts. |

## 5. Connections (arrow labels: "purpose · protocol")

### 5a. Into and around the boundary

| From | To | Purpose | Protocol |
|---|---|---|---|
| PP frontend (Machine 3 ingress) | API gateway | All receptionist actions, forwarded on `/api` | REST (JWE bearer) |
| Stripe | PP frontend ingress → API gateway → Subscription | Report subscription payment result | HTTPS signed webhook |
| Google Identity | PP frontend ingress → API gateway → Identity & Profile | Return the SSO authorization code | HTTPS browser redirect |
| API gateway | Service registry | Find healthy instances | Eureka HTTP, credentials |
| API gateway | Identity, Catalogue & Search, Booking, Ratings, Subscription | Route requests | REST |
| API gateway | Session Redis | Checks token revocation | Redis |
| Every service | Service registry | Register and send heartbeats | Eureka HTTP, credentials |
| Every service | Kafka broker | Publish and consume messages | Kafka |
| Each service | Its own stores (section 2) | Read and write its data | JDBC / Redis / S3 API |
| Identity & Profile | Google Identity | Verify the provider's Google identity | OpenID Connect over HTTPS |
| Identity & Profile | Email service | Send activation email | SMTP |
| Subscription | Stripe | Create subscription checkout, verify payment | HTTPS |

### 5b. PP ↔ Customer Portal (all Kafka; names from the squad AsyncAPI)

| Exchange | Request topic → reply topic | PP service | SRS |
|---|---|---|---|
| Provider search | `rs.cp.pp.room-search.request` → `rs.pp.cp.room-search.reply` | Catalogue & Search | PP-SEARCH-S01–S02, M02, U01–U02 |
| Provider rooms and details | `rs.cp.pp.provider-rooms.request` → `rs.pp.cp.provider-rooms.reply` | Catalogue & Search | PP-SEARCH-S03, PP-DISCOUNT-S02 |
| Quote before payment | `rs.cp.pp.booking-quote.request` → `rs.pp.cp.booking-quote.reply` | Booking | PP-DISCOUNT-S02, PP-MONEY |
| Create reservation | `rs.cp.pp.booking-create.request` → `rs.pp.cp.booking-create.reply` | Booking | PP-BOOK-S01–S02 |
| Customer cancellation | `rs.cp.pp.booking-cancel.request` → `rs.pp.cp.booking-cancel.reply` | Booking | PP-BOOK-S02 |
| Status after a timeout | `rs.cp.pp.booking-status.request` → `rs.pp.cp.booking-status.reply` | Booking | INT-U02–U03 |
| Receptionist decision, release/refund decision | `rs.pp.cp.booking-outcome` (event) | Booking | PP-MONEY-S01, U01 |
| Refund and release results from CP | `rs.cp.pp.payment-settlement` (event) | Booking | PP-MONEY-U01 |
| Rating statistics | `rs.pp.cp.rating-statistics.request` → `rs.cp.pp.rating-statistics.reply` | Ratings | PP-RATING-S01, M01, U01–U02 |
| Event top-2 suggestions | `rs.cp.pp.event-suggestion.request` → `rs.pp.cp.event-suggestion.reply` | Catalogue & Search | PP-EVENT-S02, U01–U02 (bonus) |

`booking-quote` is in contract PR #6 (`docs/booking-kafka-m1-proposal`); the rest are on `main`.

### 5c. PP ↔ Shared PMS (Kafka; names still being agreed with Squad 9)

| Exchange | Topics (proposed) | PP service |
|---|---|---|
| Publish / withdraw a room | `pms.listing.publish`, `pms.listing.withdraw` | Catalogue & Search |
| Cross-squad quote, create, status, cancel | `pms.reservation.quote` / `.create` / `.status` / `.cancel` | Booking |
| Cross-squad outcome | `pms.reservation.outcome` | Booking |
| Live availability for a partner's room list (dated read, proposed in the PMS data model) | name not agreed yet; carried by `pms.search.rooms` | Booking |

### 5d. Kafka topics between PP services

| Topic | Producer | Consumers | Why |
|---|---|---|---|
| `pp.identity.provider-events` | Identity & Profile | Catalogue & Search | Public name, category and logo changes for search results |
| `pp.catalogue.room-events` | Catalogue & Search | Booking | Room price, capacity, discount and archive changes for quotes and reservations; archived rooms get no new quotes |
| `pp.booking.availability-events` | Booking | Catalogue & Search | Available quantities after reserve, approve or cancel, for search results; active-reservation counts per room for the archive check (PP-ROOM-S04) |
| `pp.ratings.summary-events` | Ratings | Catalogue & Search | Latest overall rating per provider for search and top-2 ranking |
| `pp.subscription.entitlement-events` | Subscription | Catalogue & Search, Booking | PMS entitlement started or expired: gate publishing and cross-squad bookings |

## 6. Resilience and security notes to show on the diagram

- **Booking redundancy (PP-BOOK-U01):** two Booking instances in the same Kafka consumer group and behind the gateway. If the primary stops, the gateway routes REST to the other instance and Kafka hands its partitions over, so both the PP frontend and CP keep working.
- **Login circuit breaker (PP-LOGIN-U06):** on the gateway's route to Identity; wrong password and "service unavailable" return different responses.
- **Rate limit (BE-U04):** proposed same values as CP — 120 requests/min per signed-in provider, 60/min per anonymous IP, 10/min per IP on `/auth`; over the limit → `429` with `Retry-After`.
- **Database per service (BE-U03):** no service connects to another service's store; each has its own connection string.
- **Kafka security:** SCRAM-SHA-512 over TLS with one shared CA; topic ACLs per service.

## 7. Deployment (Ultimo, five machines)

Only the spec-fixed placements go on the diagram (Common Requirements 6.3): backend services on Machines 1–2 (DEP-U02), frontend on Machine 3 (DEP-U03), Kafka + gateway + registry on Machine 4, shared with CP (DEP-U04), and the shared PMS on Machine 5 (DEP-U05). The Deployment stage is exempt for Milestone 1.

**Proposed split across Machines 1 and 2, to be finalised in Milestone 2 (not drawn):** put the second Identity and Booking instances on the other machine from the first, so one machine failing leaves a working instance of each.

| Machine | PP containers (proposed) |
|---|---|
| 1 · Backend A | Identity #1, Catalogue & Search, Booking (primary), Account DB shard A, Catalogue DB shard A, Reservation DB shard A, Route Redis, Search cache, Room images |
| 2 · Backend B | Identity #2, Booking (redundant), Ratings, Subscription, Account DB directory + shard B, Catalogue DB shard B, Reservation DB shard B, Session Redis, Ratings DB, Subscription DB, Logo storage |
| 3 · Frontend | HTTPS ingress + 2 static web servers (nginx); the SPA runs in the receptionist's browser |
| 4 · Shared with CP | Kafka, PP API gateway, PP service registry |
| 5 · Shared with Squad 9 | Shared PMS |

## 8. How the diagram is drawn

- **Template:** draw.io C4 objects (Person, Container, Software System, Relationship, ContainerScopeBoundary), the same templates and palette as our RentXe v11 diagrams. Edit text through *Edit Data* so the format stays consistent.
- **Sizes:** every container, external system, gateway, registry and service is 240 × 120; data stores are 170 × 110 cylinders; Kafka is a 320 × 120 horizontal queue (the C4 queue shape, not a database cylinder); the person is 200 × 170.
- **Colours:** navy = person; `#0F4C8A` = PP containers and data stores (cylinders); indigo `#55689E` = supporting infrastructure (gateway, registry, Kafka); brown-grey = partner subsystem (CP); grey-purple = external systems.
- **Layout (CP-style):** one boundary "Provider Portal backend" holding the gateway and registry at the top, the five services in a row, each service's stores directly below it with a plain arrow, and Kafka as a horizontal queue below them. Services sit on an even 360 px column grid in the order Identity, Booking, Catalogue & Search (centre, under the gateway), Ratings, Subscription, so the two services with several stores are not side by side, and each Kafka arrow enters the queue at its own evenly spaced point. Left side in two evenly spaced groups: receptionist, frontend, Google and email (top), then CP and the PMS (level with Kafka); Stripe and the legend on the right. All boxes are normal size.
- **Labels:** bold verb phrase + `[technology]` on every arrow. Kafka arrows are dashed. Detailed topics and routes stay in this file, not on the drawing.

## 9. Open decisions for the team

1. Confirm the five services and the rationale in section 1a.
2. Confirm shard keys: accounts by country of residence, catalogue and reservations by branch country (JP → A, KR → B).
3. Confirm Google as the SSO provider and MinIO for logos and room images.
4. PMS topic names and payment mode are still open with Squad 9 (they change labels, not boxes).
