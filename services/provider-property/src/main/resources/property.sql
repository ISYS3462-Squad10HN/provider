CREATE TABLE IF NOT EXISTS property_provider (
    provider_id varchar(64) PRIMARY KEY,
    provider_name text NOT NULL,
    category varchar(32) NOT NULL,
    logo_url text,
    archived boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS property_branch (
    branch_id varchar(64) PRIMARY KEY,
    provider_id varchar(64) NOT NULL REFERENCES property_provider(provider_id),
    city_code varchar(6) NOT NULL,
    address text,
    archived boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS property_branch_market ON property_branch(city_code, provider_id);
CREATE TABLE IF NOT EXISTS discount_policy (
    policy_id varchar(64) PRIMARY KEY,
    provider_id varchar(64) NOT NULL REFERENCES property_provider(provider_id),
    package_name text NOT NULL,
    percentage numeric(7,4) NOT NULL CHECK (percentage > 0 AND percentage <= 100),
    active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS property_room (
    room_id varchar(64) PRIMARY KEY,
    branch_id varchar(64) NOT NULL REFERENCES property_branch(branch_id),
    room_name text NOT NULL,
    room_type varchar(32) NOT NULL,
    listed_quantity integer NOT NULL CHECK (listed_quantity >= 0),
    max_guests integer NOT NULL CHECK (max_guests > 0),
    nightly_usd numeric(14,2) NOT NULL CHECK (nightly_usd >= 0),
    policy_id varchar(64) REFERENCES discount_policy(policy_id),
    archived boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS property_room_branch ON property_room(branch_id);
CREATE TABLE IF NOT EXISTS room_inventory_day (
    room_id varchar(64) NOT NULL REFERENCES property_room(room_id),
    stay_date date NOT NULL,
    available_quantity integer NOT NULL CHECK (available_quantity >= 0),
    PRIMARY KEY (room_id, stay_date)
);
CREATE TABLE IF NOT EXISTS room_amenity (
    room_id varchar(64) NOT NULL REFERENCES property_room(room_id),
    amenity varchar(32) NOT NULL,
    PRIMARY KEY (room_id, amenity)
);
CREATE TABLE IF NOT EXISTS room_image (
    room_id varchar(64) NOT NULL REFERENCES property_room(room_id),
    display_order integer NOT NULL,
    image_url text NOT NULL,
    PRIMARY KEY (room_id, display_order)
);

ALTER TABLE property_branch ADD COLUMN IF NOT EXISTS branch_name text;
ALTER TABLE property_branch ADD COLUMN IF NOT EXISTS currency varchar(3);
UPDATE property_branch SET branch_name=COALESCE(address, branch_id) WHERE branch_name IS NULL;
ALTER TABLE property_room ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE property_room ADD COLUMN IF NOT EXISTS shared_on_partner_sites boolean NOT NULL DEFAULT false;
ALTER TABLE property_room ADD COLUMN IF NOT EXISTS nightly_amount numeric(18,4);
ALTER TABLE property_room ADD COLUMN IF NOT EXISTS currency varchar(3);
UPDATE property_room SET nightly_amount=nightly_usd, currency='USD' WHERE nightly_amount IS NULL;
ALTER TABLE property_room ALTER COLUMN nightly_usd DROP NOT NULL;
ALTER TABLE property_room ALTER COLUMN nightly_amount SET NOT NULL;
ALTER TABLE property_room ALTER COLUMN currency SET NOT NULL;
ALTER TABLE discount_policy ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE discount_policy ADD COLUMN IF NOT EXISTS starts_on date;
ALTER TABLE discount_policy ADD COLUMN IF NOT EXISTS ends_on date;
ALTER TABLE room_image ADD COLUMN IF NOT EXISTS image_id text;
ALTER TABLE room_image ADD COLUMN IF NOT EXISTS caption text;
ALTER TABLE room_image ADD COLUMN IF NOT EXISTS content bytea;
ALTER TABLE room_image ADD COLUMN IF NOT EXISTS content_type varchar(32);
UPDATE room_image SET image_id=room_id || ':' || display_order WHERE image_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS room_image_id ON room_image(image_id);

CREATE TABLE IF NOT EXISTS property_room_archive (
    room_id varchar(64) PRIMARY KEY REFERENCES property_room(room_id),
    archived_at timestamptz NOT NULL DEFAULT now(),
    snapshot jsonb NOT NULL
);

ALTER TABLE discount_policy ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE discount_policy ADD COLUMN IF NOT EXISTS ended_at timestamptz;
UPDATE discount_policy SET ended_at=created_at WHERE NOT active AND ended_at IS NULL;

CREATE TABLE IF NOT EXISTS property_room_identity (room_id varchar(64) PRIMARY KEY);
INSERT INTO property_room_identity SELECT room_id FROM property_room ON CONFLICT DO NOTHING;
ALTER TABLE room_inventory_day DROP CONSTRAINT IF EXISTS room_inventory_day_room_id_fkey;
ALTER TABLE room_inventory_day ADD CONSTRAINT room_inventory_day_room_id_fkey FOREIGN KEY (room_id) REFERENCES property_room_identity(room_id);
ALTER TABLE room_amenity DROP CONSTRAINT IF EXISTS room_amenity_room_id_fkey;
ALTER TABLE room_amenity ADD CONSTRAINT room_amenity_room_id_fkey FOREIGN KEY (room_id) REFERENCES property_room_identity(room_id);
ALTER TABLE room_image DROP CONSTRAINT IF EXISTS room_image_room_id_fkey;
ALTER TABLE room_image ADD CONSTRAINT room_image_room_id_fkey FOREIGN KEY (room_id) REFERENCES property_room_identity(room_id);
ALTER TABLE property_room_archive DROP CONSTRAINT IF EXISTS property_room_archive_room_id_fkey;
ALTER TABLE property_room_archive ADD CONSTRAINT property_room_archive_room_id_fkey FOREIGN KEY (room_id) REFERENCES property_room_identity(room_id);
INSERT INTO property_room_archive(room_id,snapshot)
SELECT room_id,to_jsonb(r) FROM property_room r WHERE archived ON CONFLICT DO NOTHING;
DELETE FROM property_room WHERE archived;
ALTER TABLE room_image ALTER COLUMN image_url DROP NOT NULL;
UPDATE room_image SET image_url=NULL WHERE content IS NOT NULL AND image_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS room_allocation (
    allocation_id text PRIMARY KEY,
    provider_id varchar(64) NOT NULL,
    room_id varchar(64) NOT NULL REFERENCES property_room_identity(room_id),
    check_in date NOT NULL,
    check_out date NOT NULL CHECK(check_out > check_in),
    quantity integer NOT NULL CHECK(quantity > 0),
    released boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS room_allocation_active ON room_allocation(room_id,check_in,check_out) WHERE NOT released;

CREATE TABLE IF NOT EXISTS room_allocation_release (allocation_id text PRIMARY KEY);
ALTER TABLE discount_policy ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS discount_policy_revision (
    policy_id varchar(64) NOT NULL REFERENCES discount_policy(policy_id),
    revision bigint NOT NULL,
    provider_id varchar(64) NOT NULL,
    package_name text NOT NULL,
    description text,
    percentage numeric(7,4) NOT NULL,
    starts_on date,
    ends_on date,
    active boolean NOT NULL,
    effective_at timestamptz NOT NULL,
    PRIMARY KEY (policy_id, revision)
);
INSERT INTO discount_policy_revision(policy_id,revision,provider_id,package_name,description,percentage,starts_on,ends_on,active,effective_at)
SELECT policy_id,revision,provider_id,package_name,description,percentage,starts_on,ends_on,active,COALESCE(ended_at,created_at)
FROM discount_policy ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS room_policy_history (
    history_id bigserial PRIMARY KEY,
    room_id varchar(64) NOT NULL REFERENCES property_room_identity(room_id),
    policy_id varchar(64) REFERENCES discount_policy(policy_id),
    effective_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS room_policy_history_lookup ON room_policy_history(room_id,effective_at DESC,history_id DESC);
INSERT INTO room_policy_history(room_id,policy_id,effective_at)
SELECT r.room_id,r.policy_id,'-infinity'::timestamptz FROM property_room r
WHERE NOT EXISTS (SELECT 1 FROM room_policy_history h WHERE h.room_id=r.room_id);

ALTER TABLE room_policy_history ADD COLUMN IF NOT EXISTS city_code varchar(6);
UPDATE room_policy_history h SET city_code=b.city_code
FROM property_room r JOIN property_branch b ON b.branch_id=r.branch_id
WHERE h.room_id=r.room_id AND h.city_code IS NULL;

ALTER TABLE property_room_archive ALTER COLUMN archived_at SET DEFAULT clock_timestamp();

-- Keep receipts even after a photo is removed so a delayed retry cannot recreate it.
CREATE TABLE IF NOT EXISTS room_image_upload (
    room_id varchar(64) NOT NULL REFERENCES property_room_identity(room_id),
    upload_id uuid NOT NULL,
    image_id text NOT NULL UNIQUE,
    replaces_image_id text,
    PRIMARY KEY (room_id, upload_id)
);
