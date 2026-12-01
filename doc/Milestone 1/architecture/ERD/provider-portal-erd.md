# Provider Portal ERD

Complete logical ERD for the Provider Portal. Database selection: PostgreSQL / MongoDB / MySQL — not yet confirmed.

```mermaid
erDiagram
  %% Logical model; PostgreSQL / MongoDB / MySQL - TBD
  %% UTC datetime fields; cross-service FK markers are logical references
  COUNTRY ||--o{ PROVIDER_ACCOUNT : residence
  PROVIDER_ACCOUNT ||--o| PROVIDER_PROFILE : has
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
  ROOM_IDENTITY ||--o{ ROOM_INVENTORY_DAY : capacity_for
  RESERVATION ||--o{ RESERVATION_STATUS_HISTORY : records
  ROOM_IDENTITY ||--o{ BOOKING_QUOTE : "priced by"
  BOOKING_QUOTE ||--o| RESERVATION : "accepted as"
  ROOM_IDENTITY ||--o{ RESERVATION : "reserved by"
  RESERVATION_PAYMENT ||--o{ RESERVATION_PAYMENT_STEP : "records"
  PROVIDER_ACCOUNT ||--o{ PMS_SUBSCRIPTION : purchases
  PMS_SUBSCRIPTION ||--o{ PMS_SUBSCRIPTION_PAYMENT : paid_by
  PROVIDER_ACCOUNT ||--o{ RATING_RESPONSE_CACHE : summarized_by
  PROVIDER_ACCOUNT ||--o{ ROOM_ARCHIVE : archived_by
  ROOM_IDENTITY ||--o| PMS_LISTING_PUBLICATION : publication_state
  BOOKING_QUOTE ||--o{ BOOKING_ATTEMPT : submitted_with
  ROOM_IDENTITY ||--o{ BOOKING_ATTEMPT : requested_for
  BOOKING_ATTEMPT ||--o| RESERVATION : may_create
  BOOKING_ATTEMPT ||--o{ RESERVATION_PAYMENT : records_capture
  RESERVATION_PAYMENT_STEP ||--o{ PAYMENT_SETTLEMENT : reported_as
  BOOKING_ATTEMPT o|--o{ INTEGRATION_REQUEST : reconciles
  PROVIDER_ACCOUNT_ROUTE ||--|| PROVIDER_ACCOUNT : locates
  PROVIDER_ACCOUNT_ROUTE ||--o{ PROVIDER_LOGIN_IDENTIFIER : resolved_by
  PROVIDER_ACCOUNT ||--o| PROVIDER_SSO_IDENTITY : linked_by
  PROVIDER_ACCOUNT ||--o{ PROVIDER_ONE_TIME_TOKEN : receives
  PROVIDER_ACCOUNT ||--o{ PROVIDER_REFRESH_SESSION : holds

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

  PROVIDER_PROFILE {
    varchar provider_id PK, FK
    varchar provider_name "companyName"
    varchar category "RESORT, HOTEL, MOTEL_HOSTEL, HOMESTAY"
    varchar address
    varchar logo_url "resized display image"
    datetime updated_at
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

  BOOKING_QUOTE {
    varchar quote_id PK
    varchar origin_squad_id "authenticated ordering squad"
    varchar hotel_squad_id "room owner squad"
    varchar provider_id "validated against selected room"
    varchar branch_id "validated against selected room"
    varchar room_id FK
    varchar room_type_snapshot "must match ROOM type"
    date check_in_date
    date check_out_date
    int nights "derived calendar nights"
    int room_quantity "positive and <= adults + children"
    int adults "at least 1"
    int children "at least 0"
    varchar customer_membership_tier "STANDARD or PREMIUM"
    datetime membership_valid_until "required for PREMIUM"
    varchar applied_discount_policy_id "nullable validated policy snapshot"
    decimal discount_percentage_snapshot "validated 0 to 100; zero if none"
    int nightly_price_cents "PP authoritative rate snapshot"
    varchar currency "USD under current API"
    int base_subtotal_cents
    int discount_cents
    int total_cents
    datetime created_at
    datetime expires_at "created_at plus 10 minutes"
  }

  RESERVATION {
    varchar booking_id PK
    varchar quote_id FK, UK "required accepted quote; one reservation per quote"
    varchar origin_squad_id "unique with cp_order_id"
    varchar hotel_squad_id "immutable room owner squad"
    uuid attempt_id FK, UK
    varchar cp_order_id "external CP order reference"
    varchar customer_id "optional permitted opaque CP reference"
    varchar provider_id "indexed"
    varchar branch_id "indexed"
    varchar room_id FK
    varchar customer_name "display snapshot"
    varchar customer_email "display snapshot"
    varchar customer_membership_tier "at booking time"
    datetime membership_valid_until_snapshot
    varchar branch_address_snapshot
    varchar country_code_snapshot
    varchar city_code_snapshot
    varchar timezone_snapshot
    varchar room_type_snapshot
    int nightly_price_cents_snapshot
    varchar currency "copied from quote"
    date check_in_date "establishes CP review eligibility"
    date check_out_date
    int room_quantity "must be <= adults + children"
    int adults
    int children
    varchar applied_discount_policy_id "nullable snapshot"
    decimal discount_percentage_snapshot "copied from accepted quote"
    int base_subtotal_cents
    int discount_cents
    int total_cents
    varchar booking_status "PENDING_APPROVAL, CONFIRMED, CANCELLED_BY_CUSTOMER, CANCELLED_BY_PROVIDER"
    boolean is_workflow_archived "hides from active receptionist queue"
    int outcome_revision
    datetime created_at
    datetime decided_at
  }

  RESERVATION_PAYMENT {
    uuid payment_id PK
    uuid attempt_id FK
    varchar currency "matches reservation currency"
    varchar flow_type "SIMULATED, DIRECT_SANDBOX, ESCROW, PARTNER_COLLECTED"
    varchar incoming_payment_ref "CP capture/payment reference"
    varchar collection_status "UNKNOWN, CAPTURED, CAPTURED_HELD, FAILED"
    int amount_cents
    varchar failure_code "nullable gateway error"
    datetime updated_at
  }

  RESERVATION_PAYMENT_STEP {
    uuid step_id PK
    varchar payment_action_id UK "nullable for capture observations"
    uuid payment_id FK
    varchar observation_key UK "nullable; deduplicates capture observations"
    varchar step "CAPTURE_RECEIVED, HOLD, RELEASE, RETURN_PAYOUT, REFUND"
    varchar result "PENDING, SUCCEEDED, FAILED"
    int amount_cents
    varchar currency
    int latest_settlement_revision
    varchar gateway_reference
    varchar failure_code
    datetime occurred_at
  }

  ROOM_INVENTORY_DAY {
    varchar room_id PK, FK
    date stay_date PK
    int sellable_quantity
  }

  RESERVATION_STATUS_HISTORY {
    uuid history_id PK
    varchar booking_id FK
    varchar from_status
    varchar to_status
    varchar actor_type
    varchar actor_reference
    text reason
    datetime occurred_at
  }

  PMS_SUBSCRIPTION {
    uuid subscription_id PK
    varchar provider_id FK
    varchar status
    datetime started_at
    datetime valid_until
    int annual_fee_cents "20000 USD per annual period"
    varchar currency
    datetime created_at
  }

  PMS_SUBSCRIPTION_PAYMENT {
    uuid subscription_payment_id PK
    uuid subscription_id FK
    varchar payment_provider
    varchar external_payment_reference UK
    varchar status
    int amount_cents
    varchar currency
    text failure_message
    datetime paid_at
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

  INTEGRATION_REQUEST {
    uuid request_id PK
    varchar partner
    varchar operation
    uuid correlation_id
    varchar origin_squad_id
    varchar hotel_squad_id
    varchar operation_key "unique with origin order and operation"
    varchar request_fingerprint
    uuid attempt_id FK "nullable for non-booking exchanges"
    varchar cp_order_id "nullable external reference"
    varchar payment_reference "nullable recovery evidence"
    varchar request_channel
    varchar response_channel
    json payload
    json response
    varchar status
    varchar compensation_status
    int attempts
    datetime next_retry_at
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
  }

  BOOKING_ATTEMPT {
    uuid attempt_id PK
    varchar origin_squad_id "unique with cp_order_id"
    varchar cp_order_id "opaque external order ID"
    varchar hotel_squad_id "immutable listing owner"
    varchar quote_id FK
    varchar room_id FK
    varchar decision "RECEIVED, PENDING_APPROVAL, CONFIRMED, CANCELLED, REJECTED"
    int outcome_revision
    varchar decided_by_role
    varchar failure_code "nullable safe reason"
    date review_eligible_from "nullable; only when eligible"
    datetime created_at
    datetime updated_at
  }

  PAYMENT_SETTLEMENT {
    uuid settlement_id PK
    uuid step_id FK
    int settlement_revision "unique with step_id"
    varchar result "PENDING, SUCCEEDED, FAILED"
    int amount_cents
    varchar currency
    varchar gateway_reference
    varchar customer_refund_status "NOT_APPLICABLE, PENDING, SUCCEEDED, FAILED"
    int customer_refund_cents
    varchar customer_refund_reference
    varchar provider_recovery_status "NOT_APPLICABLE, PENDING, SUCCEEDED, FAILED"
    int provider_recovery_cents
    varchar provider_recovery_reference
    varchar failure_code
    datetime received_at
  }

  PROVIDER_ACCOUNT_ROUTE {
    varchar provider_id PK
    varchar shard_id
    int routing_version
    datetime moved_at
  }

  PROVIDER_LOGIN_IDENTIFIER {
    varchar identifier_type PK "EMAIL, PHONE or SSO"
    varchar normalized_value PK "canonical email, full phone or issuer-subject"
    varchar provider_id FK
  }

  PROVIDER_SSO_IDENTITY {
    varchar issuer PK
    varchar subject PK
    varchar provider_id FK, UK
    varchar email_at_provider
  }

  PROVIDER_ONE_TIME_TOKEN {
    varchar token_hash PK
    varchar provider_id FK
    varchar purpose "ACTIVATION; PASSWORD_RESET if implemented"
    datetime expires_at
    datetime used_at
  }

  PROVIDER_REFRESH_SESSION {
    uuid session_id PK
    varchar provider_id FK
    varchar token_hash UK
    uuid family_id "refresh-token reuse detection"
    datetime expires_at
    datetime revoked_at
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
```
