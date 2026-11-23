# Provider Portal — Draft Data Model

Proposed data model for the **Provider Portal (PP)** subsystem, aligning with the Provider Portal requirements. 
References to the Customer Portal (CP) are stored as plain IDs with no cross-database foreign keys. This may change when CP and PP workout toghether.
Money is stored as integer cents in USD.

## 1. Identity, Account & Profile

Accounts are sharded by `country_of_residence` across shards with a small routing directory and Redis email-to-shard cache (matching the Ultimo sharding and migration design).

```mermaid
erDiagram
  PROVIDER_ACCOUNT_ROUTE ||--|| PROVIDER_ACCOUNT : "points to"
  PROVIDER_LOGIN_IDENTIFIER }o--|| PROVIDER_ACCOUNT_ROUTE : "resolves to"
  PROVIDER_ACCOUNT ||--o| PROVIDER_PROFILE : "has"
  PROVIDER_ACCOUNT ||--o| PROVIDER_SSO_IDENTITY : "linked by"
  PROVIDER_ACCOUNT ||--o{ PROVIDER_ONE_TIME_TOKEN : "receives"
  PROVIDER_ACCOUNT ||--o{ PROVIDER_REFRESH_SESSION : "holds"
  PROVIDER_ACCOUNT ||--o| PMS_SUBSCRIPTION : "subscribes to"

  PROVIDER_ACCOUNT_ROUTE {
    varchar provider_id PK
    varchar shard_id "A or B"
    int routing_version
    timestamptz moved_at
  }
  PROVIDER_LOGIN_IDENTIFIER {
    varchar identifier_type PK "EMAIL, PHONE, SSO"
    varchar normalized_value PK "lowercase email, dial code + number, or issuer:subject"
    varchar provider_id FK
  }
  PROVIDER_ACCOUNT {
    varchar provider_id PK
    varchar email UK "254 max"
    varchar dial_code
    varchar phone_number UK "with dial_code"
    char2 country_of_residence "shard key"
    varchar password_hash "nullable, Argon2id, null for SSO"
    varchar auth_method "LOCAL, GOOGLE, MICROSOFT, FACEBOOK"
    varchar role "PROVIDER_RECEPTIONIST"
    varchar status "PENDING_ACTIVATION, ACTIVE"
    timestamptz created_at
    int version "optimistic lock"
  }
  PROVIDER_PROFILE {
    varchar provider_id PK
    varchar provider_name "companyName"
    varchar category "RESORT, HOTEL, MOTEL_HOSTEL, HOMESTAY"
    varchar address
    varchar logo_url "resized standard display image"
    timestamptz updated_at
  }
  PROVIDER_SSO_IDENTITY {
    varchar issuer PK
    varchar subject PK
    varchar provider_id FK
    varchar email_at_provider
  }
  PROVIDER_ONE_TIME_TOKEN {
    varchar token_hash PK
    varchar provider_id FK
    varchar purpose "ACTIVATION, PASSWORD_RESET"
    timestamptz expires_at
    timestamptz used_at
  }
  PROVIDER_REFRESH_SESSION {
    uuid session_id PK
    varchar provider_id FK
    varchar token_hash
    uuid family_id "reuse detection"
    timestamptz expires_at
    timestamptz revoked_at
  }
  PMS_SUBSCRIPTION {
    varchar subscription_id PK
    varchar provider_id FK
    int annual_fee_cents "20000 ($200 USD)"
    varchar payment_reference
    varchar status "ACTIVE, EXPIRED, INACTIVE"
    timestamptz started_at
    timestamptz valid_until "started_at + 1 year"
  }
