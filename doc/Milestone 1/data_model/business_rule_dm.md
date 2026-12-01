# Catalogue, discounts, PMS publication and events

Updated 1 December 2026. Part of the Provider Portal logical data model, aligned with the complete PP ERD.

**Stack:** Spring Boot, Kafka and React. **Database:** PostgreSQL / MongoDB / MySQL — not yet confirmed. Types are logical. Datetime values use UTC; stay dates use the hotel's timezone. Cross-service FK markers are validated references, not shared-database foreign keys.

## ERD

```mermaid
erDiagram
  PROVIDER_ACCOUNT ||--o{ RATING_RESPONSE_CACHE : summarized_by
  %% Logical model; PostgreSQL / MongoDB / MySQL - TBD
  %% UTC datetime fields; cross-service FK markers are logical references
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
  PROVIDER_ACCOUNT ||--o{ ROOM_ARCHIVE : archived_by
  ROOM_IDENTITY ||--o| PMS_LISTING_PUBLICATION : publication_state

  COUNTRY {
    varchar country_code PK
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

  PROVIDER_ACCOUNT {
    varchar provider_id PK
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
    int price_per_night_cents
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
    int price_per_night_cents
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

  DISCOUNT_POLICY {
    varchar policy_id PK
    varchar provider_id FK
    varchar policy_name
    decimal discount_percentage
    varchar status
    datetime created_at
    datetime cancelled_at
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
  }

  RATING_RESPONSE_CACHE {
    varchar source_squad_id PK
    varchar provider_id PK, FK
    varchar scope PK
    json statistics "CP-calculated data only"
    json public_comments "approved projection; optional cache"
    datetime fetched_at
    datetime expires_at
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
```

## Rules and constraints

- A ROOM_IDENTITY has exactly one complete active ROOM or ROOM_ARCHIVE record. Move it transactionally; images, amenities, quotes and reservations retain the permanent room ID. Ordinary search excludes archive storage. Preserve all room fields and related media/amenity records. Do not archive while applicable pending/future confirmed reservations exist.

- A room's discount_policy_id must belong to the provider owning its branch. Policies are retained after cancellation. Percentage is 0..100. All quantities and monetary amounts are nonnegative; room type and amenity codes use the agreed controlled vocabulary.

- CITY maps a local location to a PMS search market. Enforce unique (country_code, pms_city_code) and validate against the shared market catalogue. It may represent a rural municipality or grouped market, not only a literal city. Retain retired market-code history without reassignment. Branch administrative-source fields support address resolution; district_name and area_name are optional verified labels.

- ROOM.total_quantity is listed capacity, not live available quantity. PMS_LISTING_PUBLICATION is PP's local tracking record, not the shared PublishedRoom table. It survives room archival. Every publish/update/withdrawal uses a newer listing_version; preserve withdrawal markers and send via a transactional outbox so old messages cannot restore a listing. A shared-visibility flag alone is insufficient.

- Before publishing, quoting or creating a cross-squad booking, check authoritative PMS entitlement. The publication's subscription expiry is a snapshot, not an independent source of entitlement. Shared PMS owns its market catalogue, published-room projection and booking-route records.

- PP serves two room-search clients. CP receives room/provider data without needing ratings/comments. Accommodation Provider searches include CP-owned ratings/comments. RATING_RESPONSE_CACHE is optional and stores only approved returned data for local providers; partner reviews use the agreed source-CP/PMS route. Do not create authoritative PP review tables.

- EVENT_PUBLICATION_JOB retains opaque CP event/favourite IDs. Enforce unique (origin_squad_id, cp_favourite_id, schedule_revision); newer revisions supersede pending jobs, unfavourite cancels jobs, and delivery is deduplicated. CP owns events/favourites and rechecks active Premium recipients. PP owns scheduling/publication under the squad proposal.

The generic inbox/outbox records documented in [payment_dm.md](payment_dm.md) also apply to catalogue publication and event delivery. They are a per-service reliability pattern, not a shared database owned by the payment component.

## Related models

- [user_account_dm.md](user_account_dm.md)
- [payment_dm.md](payment_dm.md)

## Open decisions

Confirm the database and applicable feature tiers with the team. Cross-squad payment mode, permitted guest fields, partner review routing, dated availability operations, recovery of requests that never reach PP, and existing-order access after PMS expiry remain subject to the shared contract. These diagrams do not finalize those decisions.
