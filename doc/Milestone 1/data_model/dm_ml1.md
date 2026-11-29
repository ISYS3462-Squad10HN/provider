```mermaid
erDiagram
    %% ==========================================
    %% 1. IDENTITY & ACCOUNT SERVICE (Sharded by Account Shard Key)
    %% ==========================================
    PROVIDER_ACCOUNT {
        string providerId PK "Shard Key / Opaque Account ID"
        string email UK "Unique, validated (local)"
        string phoneNumber UK "Intl code + digits (<13)"
        string countryOfResidence "ISO Country Code"
        string companyName "Public/Business Name"
        string address "Registered business address"
        string passwordHash "Nullable (Forbidden for SSO)"
        string authType "LOCAL | SSO"
        string ssoProvider "GOOGLE | MICROSOFT | FACEBOOK"
        string ssoSubjectId "Provider-derived identity"
        string category "RESORT | HOTEL | MOTEL_HOSTEL | HOMESTAY"
        string logoUrl "Resized & compressed avatar"
        boolean isActivated "Email activation status"
        int failedLoginAttempts "Lockout after 5 in 60s"
        datetime lockedUntil "Lockout recovery timestamp"
        datetime createdAt
        datetime updatedAt
    }

    AUTH_SESSION_TOKEN {
        string tokenId PK "JWE jti / Refresh Token ID"
        string providerId FK
        string tokenType "ACCESS_JWE | REFRESH"
        boolean isRevoked "Synced with Redis blacklist"
        datetime expiresAt
    }

    PROVIDER_ACCOUNT ||--o{ AUTH_SESSION_TOKEN : "issues"

    %% ==========================================
    %% 2. CATALOGUE & INVENTORY SERVICE (Sharded by Country/City Market)
    %% ==========================================
    BRANCH {
        string branchId PK "Opaque stable ID"
        string providerId FK "Logical ref to Account"
        string countryCode "JP | KR (ISO 3166-1 alpha-2)"
        string cityCode "Shard Key e.g. JP-TYO, KR-SEL"
        string cityName "PMS catalogue display name"
        string timeZone "IANA e.g. Asia/Tokyo"
        string officialAdminCode "Local JP/KR registry ID (PP private)"
        string branchAddress "Full verified public address"
        string districtName "Ward/district e.g. Shinjuku"
        string areaName "Locality e.g. Nishi-Shinjuku"
        datetime createdAt
    }

    ROOM_LISTING {
        string roomId PK "Opaque stable ID (unique per squad)"
        string branchId FK
        string providerId FK
        string discountPackageId FK "Nullable active policy"
        string roomName
        string roomDescription
        string roomType "BUNK_BED | SINGLE_TWIN_BED | DOUBLE_BED"
        string[] amenities "FREE_WIFI, KITCHEN, WASHING_MACHINE, PETS_ALLOWED, PRIVATE_BATHROOM, AIR_CONDITIONING, DISABLED_GUEST_FACILITIES"
        int nightlyPriceMinor "Non-negative integer minor units"
        string currency "USD | JPY | KRW"
        int totalRoomQuantity "Static listed capacity"
        int listingVersion "Monotonic version for PMS sync"
        boolean isPmsPublished "Cross-platform visibility flag"
        datetime updatedAt
    }

    ROOM_IMAGE {
        string imageId PK
        string roomId FK
        string imageUrl
        int displayOrder
    }

    ARCHIVED_ROOM_LISTING {
        string archiveId PK
        string originalRoomId UK "Retains identity & references"
        string branchId
        string providerId
        string roomSnapshotJson "Preserved listing state"
        int finalListingVersion "Withdrawal marker for PMS"
        datetime archivedAt
    }

    DISCOUNT_PACKAGE {
        string discountPackageId PK
        string providerId FK
        string packageName
        decimal discountPercentage "Applies to Premium customers"
        boolean isActive "Remains active until cancelled"
        datetime createdAt
        datetime cancelledAt
    }

    PROVIDER_ACCOUNT ||--o{ BRANCH : "owns (logical)"
    PROVIDER_ACCOUNT ||--o{ DISCOUNT_PACKAGE : "defines"
    BRANCH ||--o{ ROOM_LISTING : "contains"
    DISCOUNT_PACKAGE ||--o{ ROOM_LISTING : "applied to"
    ROOM_LISTING ||--o{ ROOM_IMAGE : "displays"
    ROOM_LISTING ||--o| ARCHIVED_ROOM_LISTING : "soft-deleted to"

    %% ==========================================
    %% 3. RESERVATION SERVICE (Primary Resource, Sharded & Redundant)
    %% ==========================================
    RESERVATION {
        string reservationId PK "Authoritative PP Booking ID"
        string originSquadId "Shard/Route Key (CP Squad)"
        string orderId UK "CP Order ID"
        string quoteId "Verified Quote Reference"
        string providerId FK
        string branchId FK
        string roomId FK
        string customerDisplayName "Agreed PM7 guest field"
        string customerEmail "If agreed in PM7"
        string customerPhone "If agreed in PM7"
        string customerMembershipTier "STANDARD | PREMIUM"
        string bookedBranchAddressSnapshot "Immutable snapshot"
        string bookedTimeZoneSnapshot "Immutable IANA TZ"
        date checkInDate "YYYY-MM-DD (hotel local)"
        date checkOutDate "YYYY-MM-DD (checkout excluded)"
        int roomQuantity "Enforced <= adults + children"
        int adults
        int children
        int totalAmountMinor "Quoted minor units"
        int discountAmountMinor "Applied Premium discount"
        string currency "USD | JPY | KRW"
        string cpPaymentCaptureRef "Verified CP payment/escrow ref"
        string cpSettlementStatus "CAPTURED_AT_CP | RELEASED | REFUND_REQUESTED | REFUNDED | FAILED"
        string cpSettlementFailureReason "Reported by CP when failed"
        string status "PENDING_APPROVAL | CONFIRMED | CANCELLED | REJECTED"
        boolean isWorkflowArchived "Hidden from active receptionist UI"
        int revision "Monotonic outcome revision"
        datetime reviewEligibleFrom "First day of stay"
        datetime createdAt
        datetime updatedAt
    }

    OUTBOX_EVENT {
        string eventId PK "Transactional Outbox"
        string aggregateId "reservationId / roomId"
        string operationKey UK "Idempotency / deduplication key"
        string correlationId "Kafka request-reply correlation"
        string targetTopic "CP or Shared PMS Kafka topic"
        string payloadJson
        string publishStatus "PENDING | PUBLISHED | DLQ"
        int retryCount
        datetime createdAt
    }

    ROOM_LISTING ||--o{ RESERVATION : "reserved in (logical)"
    RESERVATION ||--o{ OUTBOX_EVENT : "emits reliably via"

    %% ==========================================
    %% 4. PMS ENTITLEMENT & EXTERNAL READ PROJECTIONS
    %% ==========================================
    PMS_SUBSCRIPTION {
        string subscriptionId PK
        string providerId FK
        int annualFeeMinor "20000 (200 USD)"
        string currency "USD"
        string status "ACTIVE | EXPIRED | PAYMENT_FAILED"
        string paymentGatewayRef "Third-party sandbox ref"
        datetime startsAt "UTC"
        datetime expiresAt "UTC"
    }

    PROVIDER_RATING_SNAPSHOT {
        string snapshotId PK
        string providerId FK
        decimal overallScore "1.0 - 5.0 (CP calculated)"
        int overallCount
        decimal serviceScore
        decimal friendlinessScore
        decimal roomScore
        string presetOptionStatsJson "Counts & percentages from CP"
        string lastCorrelationId "On-demand Kafka correlation"
        datetime fetchedAt
    }

    REGIONAL_EVENT_NOTIFICATION_LOG {
        string notificationId PK
        string cpEventId "CP-administered event ID"
        string cityCode "Target market e.g. JP-TYO"
        string kafkaTopic "CP-created event topic"
        string topProvidersJson "Top 2 rated providers payload"
        string triggerType "IMMEDIATE | TWO_MONTH_MILESTONE"
        datetime publishedAt
    }

    PROVIDER_ACCOUNT ||--o{ PMS_SUBSCRIPTION : "subscribes via"
    PROVIDER_ACCOUNT ||--o| PROVIDER_RATING_SNAPSHOT : "caches on-demand"
