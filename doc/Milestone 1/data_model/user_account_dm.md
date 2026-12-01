# Provider accounts, identity and PMS subscriptions

Updated 1 December 2026. Part of the Provider Portal logical data model, aligned with the complete PP ERD.

**Stack:** Spring Boot, Kafka and React. **Database:** PostgreSQL / MongoDB / MySQL — not yet confirmed. Types are logical. Datetime values use UTC; stay dates use the hotel's timezone. Cross-service FK markers are validated references, not shared-database foreign keys.

## ERD

```mermaid
erDiagram
  %% Logical model; PostgreSQL / MongoDB / MySQL - TBD
  %% UTC datetime fields; cross-service FK markers are logical references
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
```

## Rules and constraints

- PROVIDER_PROFILE.provider_id is the same provider identity as PROVIDER_ACCOUNT.provider_id. Branches and discount policies reference that identity; profile creation does not create another owner.

- The durable login directory enforces unique (identifier_type, normalized_value) across all account shards. Email is normalized consistently. Phone uniqueness applies to the full dial-code-plus-number value, not the national number alone. SSO issuer/subject pairs must be encoded unambiguously. Local shard indexes alone cannot enforce global uniqueness.

- country_of_residence remains your chosen mutable shard key. An allowed country change that changes shard placement must copy the complete account/profile/authentication state, update route/version consistently and preserve all provider references. During migration, coordinate or reject competing changes; both email and phone login must keep locating the correct account without scanning unrelated shards. Redis is a cache of the durable directory, not the source of identity truth.

- Choose one SSO provider. Enforce unique (issuer, subject) and one SSO identity per provider under this design. SSO accounts have no local-password access. Activation/password-reset tokens and refresh tokens are stored only as hashes. Redis failed-attempt counters, revocation and routing caches remain runtime data stores outside the relational ERD.

- Each provider can have multiple historical PMS_SUBSCRIPTION periods but at most one active entitlement at a time. Activation requires successful payment and started_at <= now < valid_until. Subscription payments are separate attempts; failed payments grant no entitlement. The supplied PMS proposal assigns provider annual-fee collection to PP; this is distinct from CP's customer booking payments.

## Related models

- [business_rule_dm.md](business_rule_dm.md)
- [payment_dm.md](payment_dm.md)

## Open decisions

Confirm the database and applicable feature tiers with the team. Cross-squad payment mode, permitted guest fields, partner review routing, dated availability operations, recovery of requests that never reach PP, and existing-order access after PMS expiry remain subject to the shared contract. These diagrams do not finalize those decisions.
