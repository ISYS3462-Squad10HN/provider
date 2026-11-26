```mermaid
erDiagram
  ROOM ||--o{ RESERVATION : "reserved by"
  RESERVATION o|--o| RESERVATION_PAYMENT : "matched to"
  RESERVATION_PAYMENT ||--o{ PAYMENT_DECISION : "has"

  RESERVATION {
    varchar booking_id PK
    varchar origin_squad_id
    varchar cp_order_id "unique with origin_squad_id"
    uuid customer_id "external CP CUSTOMER_ACCOUNT.customer_id"
    varchar provider_id "indexed"
    varchar branch_id "indexed"
    varchar room_id FK
    varchar customer_name "display snapshot"
    varchar customer_email "display snapshot"
    varchar customer_membership_tier "at booking time"
    date check_in_date "establishes CP review eligibility"
    date check_out_date
    int room_quantity "must be <= adults + children"
    int adults
    int children
    varchar applied_discount_policy_id "nullable snapshot"
    int base_subtotal_cents
    int discount_cents
    int total_cents
    varchar booking_status "PENDING_APPROVAL, CONFIRMED, CANCELLED_BY_CUSTOMER, CANCELLED_BY_PROVIDER"
    boolean is_workflow_archived "hides from active receptionist queue"
    int outcome_revision
    timestamptz created_at
    timestamptz decided_at
  }
  RESERVATION_PAYMENT {
    uuid payment_id PK
    varchar booking_id FK "nullable before reservation creation"
    varchar origin_squad_id
    varchar cp_order_id "unique with origin_squad_id"
    varchar capture_ref "CP capture reference"
    bigint captured_amount_minor
    char currency
  }
  PAYMENT_DECISION {
    uuid payment_action_id PK "stable PP decision identifier"
    uuid payment_id FK
    varchar action "RELEASE, REFUND"
    bigint amount_minor
    bigint settlement_revision "last CP snapshot applied to this action"
    varchar release_status "PENDING, SUCCEEDED, FAILED"
    varchar customer_refund_status "PENDING, SUCCEEDED, FAILED"
    varchar provider_recovery_status "NOT_REQUIRED, PENDING, SUCCEEDED, FAILED"
  }
```

In the selected escrow flow, PP decides whether to release or refund and records the decision once under a stable action ID. CP executes the action with the payment provider. CP also reverses eligible hotel transfers and follows up on unresolved or failed recovery. PP accepts newer settlement snapshots per action and displays the reported status read-only to receptionists.

A captured order can be terminally rejected before PP assigns a booking ID. PP keeps the decision and the terminal result under the origin squad and CP order ID so replays and status requests return the same refund authorization. PP keeps the reservation lifecycle separate from payment settlement.
