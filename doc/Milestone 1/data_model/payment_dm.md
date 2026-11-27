```mermaid
erDiagram
  ROOM ||--o{ BOOKING_QUOTE : "priced by"
  BOOKING_QUOTE ||--o| RESERVATION : "accepted as"
  ROOM ||--o{ RESERVATION : "reserved by"
  RESERVATION ||--o{ RESERVATION_PAYMENT : "settled by"
  RESERVATION_PAYMENT ||--o{ RESERVATION_PAYMENT_STEP : "records"

  BOOKING_QUOTE {
    uuid quote_id PK
    varchar source_platform_id "authenticated requesting CP squad"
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
    timestamptz membership_valid_until "required for PREMIUM"
    varchar applied_discount_policy_id "nullable validated policy snapshot"
    decimal discount_percentage_snapshot "validated 0 to 100; zero if none"
    int nightly_price_cents "PP authoritative rate snapshot"
    varchar currency "USD under current API"
    int base_subtotal_cents
    int discount_cents
    int total_cents
    timestamptz created_at
    timestamptz expires_at "created_at plus 10 minutes"
  }

  RESERVATION {
    varchar booking_id PK
    uuid quote_id FK, UK "required accepted quote; one reservation per quote"
    uuid cp_order_id UK "external CP BOOKING_ORDER.order_id"
    uuid customer_id "external CP CUSTOMER_ACCOUNT.customer_id"
    varchar provider_id "indexed"
    varchar branch_id "indexed"
    varchar room_id FK
    varchar customer_name "display snapshot"
    varchar customer_email "display snapshot"
    varchar customer_membership_tier "at booking time"
    timestamptz membership_valid_until_snapshot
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
