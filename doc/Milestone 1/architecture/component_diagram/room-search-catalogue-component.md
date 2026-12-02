# PP Room Search and Catalogue — backend components

Logical design updated 2 December 2026 using squad10-proposal2.md revision 0.5 as Team 20's internal modeling reference, with the supplied CP review corrections. Revision 0.5 remains a working draft for Squad 10 review; cross-squad agreement and shared-contract acceptance are still open. Internal modeling adoption is not cross-squad approval, implementation ownership, or evidence of deployed integration.

Stack: Spring Boot, Kafka, React. PP database: PostgreSQL / MongoDB / MySQL — TBD. Types are logical; FK marks across service boundaries are references, not cross-database constraints. IDs received from another system remain opaque strings. Datetime values are UTC instants; stay dates and cutoffs use the branch IANA timezone.

Money uses integer `*_minor` fields and a stored currency exponent. These are internal model names, not changes to existing API payloads. Local USD cents map to minor units with exponent 2. Shared quotes retain the owning PP currency, amount and returned `expiresAt`; never assume two decimal places or a shared ten-minute lifetime.

```mermaid
flowchart TB
  frontend["Provider Portal frontend | React | provider room search"]
  gateway["API gateway | Spring Cloud | authenticates and routes"]
  cp["Customer Portal | Partner subsystem | local search, direct PMS discovery, canonical local reviews"]
  broker["Own squad Kafka broker | Apache Kafka | routes local and PMS messages"]
  pms["Shared PMS | External system, Machine 5 | catalogue, booking relay; proposed aggregate ratings"]
  booking["PP Booking service | Spring Boot | dated availability, inventory and authoritative quotes"]
  subscription["PP Account and Subscription service | Spring Boot | live entitlement"]
  db["Catalogue datastore | PostgreSQL / MongoDB / MySQL TBD | catalogue and projections"]
  subgraph catalogue["PP Room Search and Catalogue microservice | Spring Boot"]
    controller["Search Controller | Spring MVC | validates provider REST requests"]
    consumer["Local Search Consumer | Spring Kafka | validates CP requests"]
    service["Search Service | Java | filters local rooms and composes public results"]
    dependencies["Dependency Client | Java | local availability; pending local rating-statistics integration"]
    response["Response Mapper | Java | CP public fields; provider ratings and comments required; integration pending"]
    repo["Catalogue Repository | Java persistence adapter | catalogue and rating reads"]
    publication["Publication Service | Java | entitlement, stable listing ID and increasing version"]
    outbox["Publication Outbox | Java persistence adapter | durable listing changes"]
    publisher["Kafka Publisher | Spring Kafka | search replies and listing publication or withdrawal"]
    snapshot["Partner Rating Consumer | Proposed Spring Kafka component | pending feed; newer asOf only"]
  end
  frontend -->|"REST / HTTPS request"| gateway
  gateway -->|"REST / HTTPS"| controller
  controller -->|"Java call"| service
  cp -->|"Kafka: local search request"| broker
  broker -->|"Kafka: local search request"| consumer
  consumer -->|"Java call"| service
  service -->|"Java call"| repo
  repo -->|"Database driver"| db
  service -->|"Java call"| dependencies
  dependencies <-->|"REST / HTTPS: local dated availability"| booking
  dependencies -.->|"PENDING: local rating-statistics request; contract transport to confirm"| cp
  cp -.->|"PENDING: local rating-statistics reply; aggregate only, no comments"| dependencies
  commentsRequirement["Provider comments requirement | PENDING separate authorised route and contract; no REST endpoint assumed"]
  commentsRequirement -.->|"Unresolved requirement; not a communication route"| response
  service -->|"Java call"| response
  response -->|"Result to REST caller"| controller
  controller -->|"REST response via gateway"| frontend
  response -->|"Java call: CP reply"| publisher
  publisher -->|"Kafka: local search reply"| broker
  broker -->|"Kafka: local search reply"| cp
  cp -->|"Kafka: pms.search requests directly"| broker
  broker -->|"Kafka: pms.search requests"| pms
  pms -->|"Kafka: pms.search replies"| broker
  broker -->|"Kafka: pms.search replies"| cp
  publication <-->|"REST / HTTPS: live subscription"| subscription
  publication -->|"Java call: read authorised listing"| repo
  publication -->|"Java call: persist publication change"| outbox
  outbox -->|"Database driver: atomic publication state and outbox"| db
  outbox -->|"Durable pending records"| publisher
  publisher -->|"Kafka: owner listing publication or withdrawal"| broker
  broker -->|"Kafka: owner listing publication or withdrawal"| pms
  pms -.->|"PENDING proposed Kafka feed: pms.rating.snapshot"| broker
  broker -.->|"PENDING proposed Kafka feed: pms.rating.snapshot"| snapshot
  snapshot -->|"Java call: ordered aggregate upsert"| repo
```

## Catalogue, search and publication rules

One stable room identity survives active/archive transitions. Exactly one active or archived representation exists after each transition; images and amenities remain attached to that identity. Archive snapshots preserve historical values. Enforce that a selected discount belongs to the room's provider and valid percentages are 0–100. Account/profile references must use consistent provider IDs.

PP owns local catalogue and dated inventory. CP cross-squad search goes directly through its own Kafka broker to Shared PMS; local PP does not proxy or merge that search. Shared catalogue price/quantity is indicative; the owning PP quote is authoritative. Keep original owner squad/provider/room IDs in deep links. Local search must distinguish an unavailable dependency from a genuine empty result.

CP local search returns applicable quantity, provider icon, services and room types without unrelated private account information. Provider-facing search must satisfy the ratings/comments requirement, but its integration is pending. The local `rating-statistics` reply is aggregate-only; it does not establish a REST comments endpoint. Comment retrieval requires a separately agreed authorised route and fields; the optional comments cache field is reserved and must remain unpopulated until that agreement. CP retains canonical reviews. The shared `pms.rating.snapshot` feed and PARTNER_RATING_SNAPSHOT projection are proposed, pending route/contract agreement; their intended payload is provider/partner average, count and asOf, never comment text or customer/payment details. Latest asOf wins, older snapshots cannot undo an archive; verified zero count has null average, missing data is not zero. Keep local and partner summaries separate unless an agreed aggregation prevents double counting.

Publication preserves `pmsListingId` across withdrawal/renewal and increases listingVersion. Send authorised full listing snapshots, not private profile fields. Convert `subscriptionValidTo` to midnight of the next calendar day in the branch IANA timezone; the resulting UTC instant must equal subscriptionExpiresAt. Do not add a fixed 24 hours or guess a timezone. For providers with multiple branch timezones, derive each branch's published date/cutoff consistently with authoritative entitlement. Withdrawal/stale catalogue never grants new quote/create access.

Listing publication adapter and outbox belong to this PP design. Ownership of the shared Listing Publication implementation is not assigned to Team 20 by this diagram. Review is not implementation ownership.

## Diagram boundaries and channels

Only the selected PP Catalogue microservice is expanded; other services, CP, broker and PMS remain abstract containers. Java calls are in-process; REST and Kafka mark container boundaries. Database traffic uses the chosen database driver, not REST/Kafka. Publication Service is invoked by authorised catalogue/subscription changes within the catalogue workflow; its durable outbox supplies the publisher. This view expands the catalogue's search and publication responsibilities, not the shared PMS internals.

Dashed ratings paths are pending integration, not settled communication routes. The local rating-statistics reply is aggregate-only and does not define a REST comments endpoint. Its integration transport and mapping must be checked against the local contract. The shared pms.rating.snapshot route is a proposed Kafka aggregate feed, pending agreement. The comments requirement remains visible as an unresolved requirement, without an invented endpoint. The local availability REST connector is a proposed internal adapter choice; its exact route and DTO must match the local contract. No new shared synchronous availability API or shared review-text endpoint is introduced. Listing operation labels deliberately do not invent unprovided topic names. Broker security follows the project's TLS/SCRAM baseline; deployed connectivity and ACLs still require verification.

The CP-to-PMS arrows provide routing context: they do not pass through this PP service. Authoritative owner quotes/create/cancel belong to Booking and its separate component diagram. Provider views require ratings and comments, but comments retrieval remains unresolved. If agreed, the shared feed supplies only separately labelled partner aggregates, never partner comments.
