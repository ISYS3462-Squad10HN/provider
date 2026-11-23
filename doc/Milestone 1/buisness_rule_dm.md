```mermaid
erDiagram
  PROVIDER_PROFILE ||--o{ BRANCH : "operates"
  PROVIDER_PROFILE ||--o{ DISCOUNT_POLICY : "defines"
  BRANCH ||--o{ ROOM : "offers"
  ROOM }o--o| DISCOUNT_POLICY : "may have"
  ROOM ||--o{ ROOM_IMAGE : "displays"
  ROOM ||--o{ ROOM_AMENITY : "includes"

  BRANCH {
    varchar branch_id PK
    varchar provider_id FK
    varchar branch_name
    varchar city "indexed for search & regional events"
    char2 country "within assigned sub-region"
    varchar address
    timestamptz created_at
  }
  DISCOUNT_POLICY {
    varchar policy_id PK
    varchar provider_id FK
    varchar policy_name
    decimal discount_percentage
    boolean is_active
    timestamptz created_at
  }
  ROOM {
    varchar room_id PK
    varchar branch_id FK
    varchar discount_policy_id FK "nullable"
    varchar room_name
    varchar room_type "BUNK_BED, SINGLE_TWIN_BED, DOUBLE_BED"
    int quantity "total available room inventory"
    int price_per_night_cents
    boolean is_shared_on_pms "cross-platform visibility"
    timestamptz created_at
    timestamptz updated_at
  }
  ROOM_IMAGE {
    uuid image_id PK
    varchar room_id FK
    varchar image_url
    int display_order
  }
  ROOM_AMENITY {
    varchar room_id PK
    varchar amenity_code PK "FREE_WIFI, KITCHEN, WASHING_MACHINE, PETS_ALLOWED, PRIVATE_BATHROOM, AIR_CONDITIONING, DISABLED_FACILITIES"
  }
  ROOM_ARCHIVE {
    varchar room_id PK
    varchar branch_id
    varchar provider_id
    jsonb snapshot "room_name, room_type, price, amenities, images"
    timestamptz archived_at
  }
