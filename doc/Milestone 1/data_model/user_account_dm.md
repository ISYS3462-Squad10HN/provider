# Provider Portal — accounts and subscriptions

Logical design updated 2 December 2026 using squad10-proposal2.md revision 0.5 as Team 20's internal modeling reference, with the supplied CP review corrections. Revision 0.5 remains a working draft for Squad 10 review; cross-squad agreement and shared-contract acceptance are still open. Internal modeling adoption is not cross-squad approval, implementation ownership, or evidence of deployed integration.

Stack: Spring Boot, Kafka, React. PP database: PostgreSQL / MongoDB / MySQL — TBD. Types are logical; FK marks across service boundaries are references, not cross-database constraints. IDs received from another system remain opaque strings. Datetime values are UTC instants; stay dates and cutoffs use the branch IANA timezone.

Money uses integer `*_minor` fields and a stored currency exponent. These are internal model names, not changes to existing API payloads. Local USD cents map to minor units with exponent 2. Shared quotes retain the owning PP currency, amount and returned `expiresAt`; never assume two decimal places or a shared ten-minute lifetime.

## ERD

```mermaid
erDiagram
  %% Logical PP model; database TBD
  COUNTRY ||--o{ PROVIDER_ACCOUNT : residence
  PROVIDER_ACCOUNT ||--o| PROVIDER_PROFILE : has
  PROVIDER_ACCOUNT ||--o{ PMS_SUBSCRIPTION : purchases
  PMS_SUBSCRIPTION ||--o{ PMS_SUBSCRIPTION_PAYMENT : paid_by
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

  PMS_SUBSCRIPTION {
    uuid subscription_id PK
    varchar provider_id FK
    varchar status
    datetime started_at
    datetime valid_until
    bigint annual_fee_minor "20000 minor units; USD 200 per annual period"
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency
    datetime created_at
    varchar cutoff_policy "branch-local next midnight; see publication snapshot"
  }

  PMS_SUBSCRIPTION_PAYMENT {
    uuid subscription_payment_id PK
    uuid subscription_id FK
    varchar payment_provider
    varchar external_payment_reference UK
    varchar status
    bigint amount_minor
    int currency_exponent "snapshot; USD 2, KRW 0"
    varchar currency
    text failure_message
    datetime paid_at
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

```

## Identity and entitlement rules

Retain the existing country-of-residence account routing design. The login directory enforces canonical email/full-phone/SSO uniqueness across shards; country migration updates routing consistently. Hash passwords and one-time/refresh tokens, keep account secrets out of search responses, and preserve account ownership checks at every provider operation.

Subscription history is one-to-many per provider; retain payment history rather than replacing it on renewal. The local annual fee is USD 200 (`annual_fee_minor=20000`, exponent 2). Successful verified subscription payment grants entitlement according to the subscription policy; a pending/failed payment does not. Publication records retain branch-specific cutoff snapshots. Check live entitlement on new shared quotes and first creates, independent of catalogue caches. Existing reservations follow their own lifecycle; unresolved lecturer interpretation of post-expiry access is not claimed resolved by these files.
