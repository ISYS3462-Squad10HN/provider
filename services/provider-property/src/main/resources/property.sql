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
