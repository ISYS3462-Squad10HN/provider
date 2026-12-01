# Booking quotes, reservations and payment coordination

Updated 1 December 2026. Part of the Provider Portal logical data model, aligned with the complete PP ERD.

**Stack:** Spring Boot, Kafka and React. **Database:** PostgreSQL / MongoDB / MySQL — not yet confirmed. Types are logical. Datetime values use UTC; stay dates use the hotel's timezone. Cross-service FK markers are validated references, not shared-database foreign keys.

## ERD

```mermaid
erDiagram
  BOOKING_ATTEMPT o|--o{ INTEGRATION_REQUEST : reconciles
  %% Logical model; PostgreSQL / MongoDB / MySQL - TBD
  %% UTC datetime fields; cross-service FK markers are logical references
  ROOM_IDENTITY ||--o{ ROOM_INVENTORY_DAY : capacity_for
  RESERVATION ||--o{ RESERVATION_STATUS_HISTORY : records
  ROOM_IDENTITY ||--o{ BOOKING_QUOTE : "priced by"
  BOOKING_QUOTE ||--o| RESERVATION : "accepted as"
  ROOM_IDENTITY ||--o{ RESERVATION : "reserved by"
  RESERVATION_PAYMENT ||--o{ RESERVATION_PAYMENT_STEP : "records"
  BOOKING_QUOTE ||--o{ BOOKING_ATTEMPT : submitted_with
  ROOM_IDENTITY ||--o{ BOOKING_ATTEMPT : requested_for
  BOOKING_ATTEMPT ||--o| RESERVATION : may_create
  BOOKING_ATTEMPT ||--o{ RESERVATION_PAYMENT : records_capture
  RESERVATION_PAYMENT_STEP ||--o{ PAYMENT_SETTLEMENT : reported_as

  ROOM_IDENTITY {
    varchar room_id PK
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
```

## Rules and constraints

- CP provides selected room ID/type, adults, children, quantity, dates and membership information, plus optional policy/rate under the updated local quote contract. PP validates them against its own room and discount data. A supplied invalid discount is rejected; no requested discount means a null policy and zero deduction. External PMS adapters must map the jointly agreed eligibility fields rather than assume an identical payload.

- nights = checkout - check-in in the hotel local calendar, checkout exclusive. Require nights > 0, adults >= 1, children >= 0 and quantity > 0 with quantity <= adults + children; also check occupancy capacity. No per-person surcharge is introduced.

- base_subtotal_cents = nightly_price_cents x room_quantity x nights. discount_cents = ROUND_HALF_UP(base_subtotal_cents x percentage / 100) using decimal arithmetic rounded to an integer cent. total_cents = base_subtotal_cents - discount_cents. Current currency is USD; non-USD precision requires a separate agreement.

- Quotes expire after 10 minutes and do not reserve inventory or charge money. PP returns quote ID, priced inputs, base/discount/final amounts, currency and expiry. API USD values equal cents divided by 100. Example: 4500 x 1 x 3 = 13500; 15% discount = 2025; total = 11475 cents (USD 114.75).

- Each accepted reservation references one required unique quote and one room listing; room_quantity supports multiple equivalent units. At creation, verify quote scope, inputs, membership, expiry, capture evidence and live inventory. Copy quote snapshots and booked branch address/market/timezone into the reservation. Price/policy edits affect new quotes, not accepted quote terms or bookings.

- BOOKING_ATTEMPT is unique by (origin_squad_id, cp_order_id) and retains terminal rejection even without a reservation. origin identifies the order's squad; hotel/source identifies the room owner's squad. RESERVATION.attempt_id and quote_id are unique. Update duplicated decision/revision fields consistently. Reject quote reuse for another accepted reservation and return the original outcome for identical order retries.

- This PP stores authoritative reservations for its own rooms. Partner rooms remain owned by the partner PP; outgoing booking routing belongs in PMS/adapter records, not fabricated local room/reservation records. Customer references and permitted name/email snapshots remain subject to the agreed guest-field allowlist; CP owns customer accounts and confirmation-email delivery.

- Per-night availability is sellable capacity minus overlapping pending/confirmed reservations. Lock and check every night atomically before reserving. Pending reservations have no automatic expiry. Cancellation releases inventory independently of refund completion. Review eligibility is revoked on cancellation.

- CP executes booking capture, release and refund. PP owns approval/cancellation, sends stable payment_action_id instructions and stores verified outcomes. RESERVATION_PAYMENT is PP evidence linked to BOOKING_ATTEMPT, allowing refunds for rejected requests with no reservation.

- A payment action is deduplicated by its non-null unique action ID; a capture observation without a PP action uses observation_key. Retries do not create another execution. PAYMENT_SETTLEMENT is unique by (step_id, settlement_revision); ignore stale/duplicate revisions. A step's latest status is derived from the newest accepted result. Unknown execution stays pending.

- Customer refund and provider-fund recovery are independent outcomes with separate amounts, references and statuses. A successful refund does not prove transfer reversal succeeded. Keep original capture evidence. PARTNER_COLLECTED, escrow and simulated modes are alternatives, not all required implementations; the cross-squad payment mode is still an open decision.

- Booking writes use unique (origin_squad_id, cp_order_id, operation, operation_key). Store a request fingerprint and response; changed payload under the same key is a conflict. Correlation ID is not an idempotency key. Inbox uniqueness is (consumer_id, message_id). Persist decisions and outgoing messages atomically. Outbox aggregate references and integration payloads are not artificial FKs to every entity.

Supporting message records apply to each owning microservice. State changes and their outbox records must be committed within that service's database; this does not introduce cross-service database access. The payment currency must match the accepted quote even if no reservation was created.

## Related models

- [user_account_dm.md](user_account_dm.md)
- [business_rule_dm.md](business_rule_dm.md)

## Open decisions

Confirm the database and applicable feature tiers with the team. Cross-squad payment mode, permitted guest fields, partner review routing, dated availability operations, recovery of requests that never reach PP, and existing-order access after PMS expiry remain subject to the shared contract. These diagrams do not finalize those decisions.
