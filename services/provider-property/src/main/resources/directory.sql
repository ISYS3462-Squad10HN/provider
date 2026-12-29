CREATE TABLE IF NOT EXISTS market (
    country_code varchar(2) NOT NULL,
    city_code varchar(6) PRIMARY KEY,
    name text NOT NULL,
    time_zone text NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_route (
    provider_id varchar(64) NOT NULL,
    country_code varchar(2) NOT NULL,
    PRIMARY KEY (provider_id, country_code)
);

CREATE TABLE IF NOT EXISTS request_binding (
    operation varchar(32) NOT NULL,
    idempotency_key varchar(128) NOT NULL,
    payload_hash varchar(64) NOT NULL,
    PRIMARY KEY (operation, idempotency_key)
);

CREATE TABLE IF NOT EXISTS pms_listing (
    room_id varchar(64) PRIMARY KEY,
    provider_id varchar(64) NOT NULL,
    country_code varchar(2) NOT NULL,
    listing_version bigint NOT NULL
);

ALTER TABLE pms_listing ADD COLUMN IF NOT EXISTS next_check_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS pms_listing_request (
    correlation_id uuid PRIMARY KEY,
    room_id varchar(64) NOT NULL REFERENCES pms_listing(room_id),
    listing_version bigint NOT NULL,
    topic text NOT NULL,
    input jsonb NOT NULL,
    payload jsonb NOT NULL,
    attempt integer NOT NULL DEFAULT 0,
    next_send_at timestamptz NOT NULL DEFAULT now(),
    response jsonb,
    UNIQUE (room_id, listing_version)
);

ALTER TABLE pms_listing_request ADD COLUMN IF NOT EXISTS local_error text;
