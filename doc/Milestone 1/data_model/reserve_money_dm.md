```mermaid
erDiagram
  ROOM ||--o{ RESERVATION : "reserved by"
  RESERVATION ||--o{ RESERVATION_PAYMENT : "settled by"
  RESERVATION_PAYMENT ||--o{ RESERVATION_PAYMENT_STEP : "records"

  RESERVATION {
    varchar booking_id PK
    uuid cp_order_id UK "external CP BOOKING_ORDER.order_id"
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
    varchar booking_id FK
    varchar flow_type "SIMULATED, DIRECT_SANDBOX, ESCROW"
    varchar incoming_payment_ref "CP capture/payment reference"
    varchar return_payout_ref "nullable, separate provider-to-customer payout ref"
    varchar status "HELD, RELEASED, REFUNDED, PAYOUT_PENDING, PAYOUT_SUCCEEDED, PAYOUT_FAILED"
    int amount_cents
    int refunded_cents
    varchar failure_code "nullable gateway error"
    timestamptz updated_at
  }
  RESERVATION_PAYMENT_STEP {
    uuid step_id PK
    uuid payment_id FK
    varchar step "CAPTURE_RECEIVED, HOLD, RELEASE, RETURN_PAYOUT, REFUND"
    varchar result "SUCCEEDED, FAILED"
    varchar gateway_reference
    varchar failure_code
    timestamptz occurred_at
  }
