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
