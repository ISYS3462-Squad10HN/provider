# Provider Portal — catalogue, search and publication

Logical design updated 2 December 2026 using squad10-proposal2.md revision 0.5 as Team 20's internal modeling reference, with the supplied CP review corrections. Revision 0.5 remains a working draft for Squad 10 review; cross-squad agreement and shared-contract acceptance are still open. Internal modeling adoption is not cross-squad approval, implementation ownership, or evidence of deployed integration.

Stack: Spring Boot, Kafka, React. PP database: PostgreSQL / MongoDB / MySQL — TBD. Types are logical; FK marks across service boundaries are references, not cross-database constraints. IDs received from another system remain opaque strings. Datetime values are UTC instants; stay dates and cutoffs use the branch IANA timezone.

Money uses integer `*_minor` fields and a stored currency exponent. These are internal model names, not changes to existing API payloads. Local USD cents map to minor units with exponent 2. Shared quotes retain the owning PP currency, amount and returned `expiresAt`; never assume two decimal places or a shared ten-minute lifetime.

## ERD

```mermaid
erDiagram
  %% Logical PP model; database TBD
  COUNTRY ||--o{ PROVIDER_ACCOUNT : residence
  COUNTRY ||--o{ CITY : contains
  CITY ||--o{ BRANCH : locates
  PROVIDER_ACCOUNT ||--o{ BRANCH : operates
  BRANCH ||--o{ ROOM_IDENTITY : owns
  ROOM_IDENTITY ||--o| ROOM : active_record
  ROOM_IDENTITY ||--o| ROOM_ARCHIVE : archived_record
  ROOM_IDENTITY ||--o{ ROOM_IMAGE : has
  ROOM_IDENTITY ||--o{ ROOM_AMENITY : classified_by
  AMENITY ||--o{ ROOM_AMENITY : assigned_through
  PROVIDER_ACCOUNT ||--o{ DISCOUNT_POLICY : defines
  DISCOUNT_POLICY o|--o{ ROOM : selected_for
  PROVIDER_ACCOUNT ||--o{ RATING_RESPONSE_CACHE : summarized_by
  PROVIDER_ACCOUNT ||--o{ ROOM_ARCHIVE : archived_by
  ROOM_IDENTITY ||--o| PMS_LISTING_PUBLICATION : publication_state
  PROVIDER_ACCOUNT ||--o{ PARTNER_RATING_SNAPSHOT : receives

  COUNTRY {
    varchar country_code PK
    varchar name
    varchar subregion_code
    boolean is_supported_destination
  }

  PROVIDER_ACCOUNT {
    varchar provider_id PK
    varchar email "unique through login directory"
    varchar dial_code
    varchar phone_number "unique as dial_code plus phone_number"
    varchar country_of_residence FK "mutable shard key"
    varchar password_hash "nullable; Argon2id; null for SSO"
    varchar auth_method "LOCAL or the one selected SSO provider"
    varchar role "PROVIDER_RECEPTIONIST"
    varchar status "PENDING_ACTIVATION, ACTIVE"
    datetime created_at
    int version "optimistic lock"
  }

  CITY {
    uuid city_id PK
    varchar country_code FK
    varchar pms_city_code "unique with country_code"
    varchar status "ACTIVE or RETIRED"
    varchar name
    varchar region_name
    varchar timezone
  }

  BRANCH {
    varchar branch_id PK
    varchar provider_id FK
    uuid city_id FK
    varchar branch_name
    varchar address
    varchar administrative_source
    varchar administrative_source_code
    varchar parent_area_code
    varchar district_name "nullable"
    varchar area_name "nullable"
    varchar status
    varchar timezone "authoritative branch IANA zone"
  }

  ROOM_IDENTITY {
    varchar room_id PK
    varchar branch_id FK
    datetime created_at
  }

  ROOM {
    varchar room_id PK, FK
    varchar room_name
    text description
    varchar room_type "BUNK_BED, SINGLE_TWIN_BED, DOUBLE_BED"
    int total_quantity
    int max_guests_per_unit
    bigint price_per_night_minor
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency
    varchar discount_policy_id FK "nullable"
    varchar status
    datetime updated_at
  }

  ROOM_ARCHIVE {
    varchar room_id PK, FK
    varchar room_name
    text description
    varchar room_type
    int total_quantity
    int max_guests_per_unit
    bigint price_per_night_minor
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency
    varchar discount_policy_id "preserved reference"
    varchar status
    datetime listing_updated_at
    datetime archived_at
    varchar archived_by_provider_id FK
    text archive_reason
  }

  ROOM_IMAGE {
    uuid image_id PK
    varchar room_id FK
    varchar image_url
    varchar alt_text
    int display_order
  }

  AMENITY {
    varchar amenity_code PK
    varchar name
  }

  ROOM_AMENITY {
    varchar room_id PK, FK
    varchar amenity_code PK, FK
  }

  RATING_RESPONSE_CACHE {
    varchar source_squad_id PK
    varchar provider_id PK, FK
    varchar scope PK
    json statistics "LOCAL CP path only"
    json public_comments "reserved for future agreed comments route; currently unavailable"
    datetime fetched_at
    datetime expires_at
  }

  OUTBOX_MESSAGE {
    uuid message_id PK
    varchar aggregate_type
    varchar aggregate_id
    varchar destination
    json payload
    varchar status
    datetime created_at
    datetime published_at
  }

  INBOX_MESSAGE {
    varchar consumer_id PK
    uuid message_id PK
    json processing_outcome
    datetime processed_at
  }

  EVENT_PUBLICATION_JOB {
    uuid job_id PK
    varchar origin_squad_id
    varchar cp_event_id "external CP event reference"
    varchar cp_favourite_id "opaque external reference"
    int schedule_revision
    varchar city_reference
    json event_snapshot
    varchar cp_topic
    varchar search_url
    uuid delivery_correlation_id
    datetime scheduled_at
    varchar status
  }

  PMS_LISTING_PUBLICATION {
    varchar room_id PK, FK
    varchar source_squad_id "immutable listing owner"
    bigint listing_version "monotonic; survives archival"
    varchar publication_state "PUBLISHED or WITHDRAWN"
    varchar delivery_status "PENDING, ACKNOWLEDGED, FAILED"
    datetime subscription_expires_at "publication snapshot"
    datetime withdrawn_at "nullable"
    datetime updated_at
    varchar pms_listing_id UK "stable across withdrawal and renewal"
    date subscription_valid_to "last entitled local calendar date"
    varchar branch_timezone_snapshot "IANA zone used for cutoff conversion"
  }

  DISCOUNT_POLICY {
    varchar policy_id PK
    varchar provider_id FK
    varchar policy_name
    decimal discount_percentage
    varchar status
    datetime created_at
    datetime cancelled_at
  }

  PARTNER_RATING_SNAPSHOT {
    varchar provider_id PK, FK
    varchar partner_squad_id PK "review-owning source CP"
    decimal average_rating "null when verified count is zero"
    int review_count "nonnegative; missing snapshot is not zero"
    datetime as_of "ordering from source snapshot"
    datetime received_at
  }

```

## Catalogue, search and publication rules

One stable room identity survives active/archive transitions. Exactly one active or archived representation exists after each transition; images and amenities remain attached to that identity. Archive snapshots preserve historical values. Enforce that a selected discount belongs to the room's provider and valid percentages are 0–100. Account/profile references must use consistent provider IDs.

PP owns local catalogue and dated inventory. CP cross-squad search goes directly through its own Kafka broker to Shared PMS; local PP does not proxy or merge that search. Shared catalogue price/quantity is indicative; the owning PP quote is authoritative. Keep original owner squad/provider/room IDs in deep links. Local search must distinguish an unavailable dependency from a genuine empty result.

CP local search returns applicable quantity, provider icon, services and room types without unrelated private account information. Provider-facing search must satisfy the ratings/comments requirement, but its integration is pending. The local `rating-statistics` reply is aggregate-only; it does not establish a REST comments endpoint. Comment retrieval requires a separately agreed authorised route and fields; the optional comments cache field is reserved and must remain unpopulated until that agreement. CP retains canonical reviews. The shared `pms.rating.snapshot` feed and PARTNER_RATING_SNAPSHOT projection are proposed, pending route/contract agreement; their intended payload is provider/partner average, count and asOf, never comment text or customer/payment details. Latest asOf wins, older snapshots cannot undo an archive; verified zero count has null average, missing data is not zero. Keep local and partner summaries separate unless an agreed aggregation prevents double counting.

Publication preserves `pmsListingId` across withdrawal/renewal and increases listingVersion. Send authorised full listing snapshots, not private profile fields. Convert `subscriptionValidTo` to midnight of the next calendar day in the branch IANA timezone; the resulting UTC instant must equal subscriptionExpiresAt. Do not add a fixed 24 hours or guess a timezone. For providers with multiple branch timezones, derive each branch's published date/cutoff consistently with authoritative entitlement. Withdrawal/stale catalogue never grants new quote/create access.

Listing publication adapter and outbox belong to this PP design. Ownership of the shared Listing Publication implementation is not assigned to Team 20 by this diagram. Review is not implementation ownership.
