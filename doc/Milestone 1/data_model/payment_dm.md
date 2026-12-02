# Provider Portal — quotes, reservations and payments

Logical design updated 2 December 2026 using squad10-proposal2.md revision 0.5 as Team 20's internal modeling reference, with the supplied CP review corrections. Revision 0.5 remains a working draft for Squad 10 review; cross-squad agreement and shared-contract acceptance are still open. Internal modeling adoption is not cross-squad approval, implementation ownership, or evidence of deployed integration.

Stack: Spring Boot, Kafka, React. PP database: PostgreSQL / MongoDB / MySQL — TBD. Types are logical; FK marks across service boundaries are references, not cross-database constraints. IDs received from another system remain opaque strings. Datetime values are UTC instants; stay dates and cutoffs use the branch IANA timezone.

Money uses integer `*_minor` fields and a stored currency exponent. These are internal model names, not changes to existing API payloads. Local USD cents map to minor units with exponent 2. Shared quotes retain the owning PP currency, amount and returned `expiresAt`; never assume two decimal places or a shared ten-minute lifetime.

## ERD

```mermaid
erDiagram
  %% Logical PP model; database TBD
  ROOM_IDENTITY ||--o{ ROOM_INVENTORY_DAY : capacity_for
  RESERVATION ||--o{ RESERVATION_STATUS_HISTORY : records
  ROOM_IDENTITY ||--o{ BOOKING_QUOTE : "priced by"
  BOOKING_QUOTE ||--o| RESERVATION : "accepted as"
  ROOM_IDENTITY ||--o{ RESERVATION : "reserved by"
  RESERVATION_PAYMENT ||--o{ RESERVATION_PAYMENT_STEP : "records"
  BOOKING_QUOTE o|--o{ BOOKING_ATTEMPT : submitted_with
  ROOM_IDENTITY o|--o{ BOOKING_ATTEMPT : requested_for
  BOOKING_ATTEMPT ||--o| RESERVATION : may_create
  BOOKING_ATTEMPT ||--o{ RESERVATION_PAYMENT : records_capture
  RESERVATION_PAYMENT_STEP ||--o{ PAYMENT_SETTLEMENT : reported_as
  BOOKING_ATTEMPT o|--o{ INTEGRATION_REQUEST : reconciles
  BOOKING_ATTEMPT ||--o{ BOOKING_OUTCOME : persists
  BOOKING_ATTEMPT ||--o{ REFUND_AUTHORIZATION : authorises
  RESERVATION_PAYMENT o|--o{ REFUND_AUTHORIZATION : original_capture
  REFUND_AUTHORIZATION o|--o{ RESERVATION_PAYMENT_STEP : refund_report
  RESERVATION ||--o| PARTNER_SETTLEMENT : partner_collected
  PARTNER_SETTLEMENT ||--o{ SETTLEMENT_ADJUSTMENT : adjusts
  BOOKING_OUTCOME ||--o{ SETTLEMENT_ADJUSTMENT : justified_by

  ROOM_IDENTITY {
    varchar room_id PK
    varchar branch_id FK
    datetime created_at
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
    bigint nightly_price_minor "PP authoritative rate snapshot"
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency "local USD; shared owner currency"
    bigint base_subtotal_minor
    bigint discount_minor
    bigint total_minor
    datetime created_at
    datetime expires_at "local 10 minutes; shared owner expiresAt"
    varchar integration_scope "LOCAL or SHARED_PMS"
    varchar branch_address_snapshot
    varchar branch_timezone_snapshot "authoritative IANA zone"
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
    int nightly_price_minor_snapshot
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency "copied from quote"
    date check_in_date "establishes CP review eligibility"
    date check_out_date
    int room_quantity "must be <= adults + children"
    int adults
    int children
    varchar applied_discount_policy_id "nullable snapshot"
    decimal discount_percentage_snapshot "copied from accepted quote"
    bigint base_subtotal_minor
    bigint discount_minor
    bigint total_minor
    varchar booking_status "PENDING_APPROVAL, CONFIRMED, CANCELLED_BY_CUSTOMER, CANCELLED_BY_PROVIDER"
    boolean is_workflow_archived "hides from active receptionist queue"
    int outcome_revision
    datetime created_at
    datetime decided_at
  }

  RESERVATION_PAYMENT {
    uuid payment_id PK
    uuid attempt_id FK
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency "verified capture currency; reservation may not exist"
    varchar flow_type "SIMULATED, DIRECT_SANDBOX, ESCROW, PARTNER_COLLECTED"
    varchar incoming_payment_ref "CP capture/payment reference"
    varchar collection_status "UNKNOWN, CAPTURED, CAPTURED_HELD, FAILED"
    bigint amount_minor
    varchar failure_code "nullable gateway error"
    datetime updated_at
    datetime captured_at "verified processor evidence"
    varchar capture_owner_squad_id "CP executes original-charge refunds"
  }

  RESERVATION_PAYMENT_STEP {
    uuid step_id PK
    varchar payment_action_id UK "nullable for capture observations"
    uuid payment_id FK
    varchar observation_key UK "nullable; deduplicates capture observations"
    varchar step "CAPTURE_RECEIVED, HOLD, RELEASE, RETURN_PAYOUT, REFUND"
    varchar result "PENDING, SUCCEEDED, FAILED"
    bigint amount_minor
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency
    int latest_settlement_revision
    varchar gateway_reference
    varchar failure_code
    datetime occurred_at
    varchar refund_action_id FK "nullable; refund reports reference stable authorisation"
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
    varchar integration_scope "LOCAL or SHARED_PMS"
    varchar pms_booking_id "nullable; owner-side key"
    datetime original_deadline_at
    varchar reconciliation_state "PENDING, DEFINITIVE; never infer from timeout"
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

  BOOKING_ATTEMPT {
    uuid attempt_id PK
    varchar origin_squad_id "composite unique with cp_order_id"
    varchar cp_order_id "original requester order; never replaced"
    varchar integration_scope "LOCAL or SHARED_PMS"
    varchar hotel_squad_id "owner squad"
    varchar pms_booking_id UK "nullable local; opaque stable shared owner key"
    varchar quote_id FK "nullable for cancel-before-create"
    varchar room_id FK "nullable for cancel-before-create"
    varchar request_fingerprint "nullable until create; rejects conflicting reuse"
    varchar decision "RECEIVED, PENDING_APPROVAL, CONFIRMED, CANCELLED, REJECTED"
    boolean key_closed "durable terminal guard against late create"
    datetime closed_at "nullable"
    datetime original_deadline_at "nullable local; shared original deadline"
    datetime accepted_at "nullable; first durable create acceptance"
    int outcome_revision "monotonic per original business key"
    varchar decided_by_role
    varchar failure_code
    date review_eligible_from "nullable; no review eligibility from closure alone"
    datetime created_at
    datetime updated_at
  }

  PAYMENT_SETTLEMENT {
    uuid settlement_id PK
    uuid step_id FK
    int settlement_revision "unique with step_id"
    varchar result "PENDING, SUCCEEDED, FAILED"
    bigint amount_minor
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency
    varchar gateway_reference
    varchar customer_refund_status "NOT_APPLICABLE, PENDING, SUCCEEDED, FAILED"
    bigint customer_refund_minor
    varchar customer_refund_reference
    varchar provider_recovery_status "NOT_APPLICABLE, PENDING, SUCCEEDED, FAILED"
    bigint provider_recovery_minor
    varchar provider_recovery_reference
    varchar failure_code
    datetime received_at
  }

  BOOKING_OUTCOME {
    varchar outcome_id PK "stable across replay"
    uuid attempt_id FK
    int outcome_revision "unique with attempt_id"
    varchar result "authoritative terminal or pending decision"
    boolean key_closed
    varchar refund_action_id "nullable; stable refund authorisation reference"
    datetime created_at
  }

  REFUND_AUTHORIZATION {
    varchar refund_action_id PK "stable for original order and refund purpose"
    uuid attempt_id FK
    uuid payment_id FK "nullable until verified capture is correlated"
    varchar reason
    varchar status "AWAITING_CAPTURE, READY, REPORTED_SUCCEEDED, REPORTED_FAILED"
    datetime created_at
    datetime updated_at
  }

  PARTNER_SETTLEMENT {
    uuid partner_settlement_id PK
    varchar booking_id FK, UK
    varchar requesting_squad_id
    varchar owning_squad_id
    bigint amount_minor
    varchar currency
    int currency_exponent
    varchar status "UNPAID, STOPPED, EXPORTED, PAID"
    datetime updated_at
  }

  SETTLEMENT_ADJUSTMENT {
    uuid adjustment_id PK
    uuid partner_settlement_id FK
    varchar outcome_id FK
    bigint adjustment_minor "signed amount in settlement currency"
    varchar reason
    datetime created_at
  }

```

## Booking keys, cancellation and replay

- Enforce one `BOOKING_ATTEMPT` per `(origin_squad_id, cp_order_id)`. For shared bookings also enforce a unique non-null `pms_booking_id`. Requester order, Relay key and PP reservation ID are different identifiers. Validate their mapping rather than overwriting one with another.
- Quote, room and reservation can all be absent when a verified local cancellation arrives first. Atomically persist the closed attempt, its monotonic outcome revision, stable outcome/refund authorisation and outbox record. A late create must read/lock the same business key before validating or allocating inventory and replay its terminal result. Cancellation and create must serialize on this key; inbox message deduplication alone is insufficient.
- A refund authorisation is not an executed refund. Keep its capture reference nullable until authentic payment evidence can be correlated. CP refunds its own original capture, deduplicating the stable action; PP records the outcome. No invented room, quote, payment or reservation IDs. Retry failures reuse the action rather than authorising another refund. For a full cancellation enforce one refund purpose per original order and no more than its verified captured amount.
- Shared PMS is separate: a bare `BOOKING_NOT_FOUND`, timeout, acknowledgement or `OUTCOME_UNKNOWN` stays pending with no refund authorisation. If already forwarded, cancel-before-create is definitive only after the owner durably closes the same `pmsBookingId` and returns `keyClosed: true`. Relay may close locally only if it proves create was never forwarded. Existing booking `CANCELLED` is definitive without that flag. Never fabricate a closure flag to satisfy this model.
- Persist/replay the original outcome ID and revision; cancellation dominates a late create or confirmation. The shared outstanding create resolves as `FAILED/CANCELLED`, not `NOT_CREATED`. The model's outcome/refund fields are internal design choices mapped to existing contracts, not newly mandated wire fields.

### M1 design example 1: verified local cancel before create

Verified cancellation arrives for `(S10, ORDER-42)` before its create. PP inserts attempt A with `quote_id=null`, `room_id=null`, no reservation, `decision=CANCELLED`, `key_closed=true`, revision 1; outcome O1 and refund authorisation R1 are stored with the outbox in the same transaction. If capture details are not available, R1 remains `AWAITING_CAPTURE` and no money moves. A later create for `(S10, ORDER-42)` finds A, returns O1/revision 1/R1 and allocates no inventory. CP uses R1 only against the authenticated original capture; duplicate replies do not produce another refund. A shared bare miss for a different order remains pending and creates no R1-equivalent authorisation.

## Quotes and money

- PP prices person count, stay dates/duration, room type and quantity using authoritative rates and a validated applicable premium discount. Store all applied prices and discount values as snapshots. Dates determine calendar nights; quantity and guest capacity must be checked. A quote does not reserve inventory.
- **Local rule:** USD, exponent 2; local quote policy is ten minutes. **Shared rule:** use owner currency, integer minor amount, currency scale and returned expiry; no fixed shared duration. An exponent is internal validated currency metadata, not an invented wire requirement.
- Require explicit quote acceptance before CP starts payment. Do not start a new payment at/after expiry. Shared verified `capturedAt <= expiresAt` can arrive later, subject to independent first-write guards below; preserve verified capture time rather than using delivery time.
- At first shared create acceptance, check live subscription and original `deadlineAt` plus five seconds. No first acceptance at/after branch subscription expiry, or after that deadline tolerance. A resend extends neither. Already durably accepted keys replay their stored result even after expiry. This guard must not prevent recording a cancellation closure or processing an existing booking lifecycle.
- Original check-in and authoritative branch timezone travel with the quote/order even while a result is unknown. CP durably accepts a new shared customer self-service cancellation strictly before the branch-local start of check-in day. Missing timezone goes to support; retries of an already accepted cancellation do not reapply that cutoff. PP retains its reservation-state checks and receptionist path.

### M1 design example 2: local USD versus shared KRW

Local quote: `total_minor=12500`, currency USD, exponent 2, created 10:00Z, expires 10:10Z: display USD 125.00. Shared owner quote: `total_minor=125000`, currency KRW, exponent 0, returned `expiresAt=10:07Z`: display KRW 125,000 and preserve 10:07Z. Do not divide KRW by 100 or replace its expiry with 10:10Z. A verified capture at 10:07Z may be delivered later; a new payment cannot start then. These are illustrative fixtures, not executed tests.

## Payment and settlement ownership

Local escrow observations/actions remain distinct from shared `PARTNER_COLLECTED`. Neither owning PP nor PMS charges a shared customer again. A shared settlement is recorded per reservation; no cross-squad sandbox transfer is implied. Definitive cancellation stops an unpaid settlement independently of customer refund progress. Already exported/paid settlements receive an append-only adjustment, deduplicated by settlement and authoritative outcome, rather than rewriting history.

## Delivery and consistency

Shared requester exchanges allow at most four attempts: a fresh messageId, same correlationId/business key, incremented attempt. Retry only no reply or retryable ERROR. Explicit OK/OUTCOME_UNKNOWN ends requester resends and leaves Relay reconciliation. This requester policy is documented for interoperability, not a new PP retry rule or a change to the local contract. There is no shared status-lookup API.

Commit decisions and outbox atomically; deduplicate inbox messages and independently enforce business keys and payload fingerprints. Available dated inventory derives from daily capacity minus active allocations, including pending approval; reserve/release all stay nights atomically. Archiving does not erase a reservation or release stock by itself. External customer details are limited to the authorised operational projection.
