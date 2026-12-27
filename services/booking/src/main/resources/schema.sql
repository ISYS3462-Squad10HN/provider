CREATE TABLE IF NOT EXISTS booking_draft (
    booking_id varchar(64) PRIMARY KEY,
    customer_id varchar(128) NOT NULL,
    order_id varchar(64) NOT NULL,
    payload text NOT NULL,
    UNIQUE(customer_id, order_id)
);
CREATE TABLE IF NOT EXISTS booking_outbox (
    booking_id varchar(64) PRIMARY KEY REFERENCES booking_draft(booking_id),
    payload text NOT NULL,
    published boolean NOT NULL DEFAULT false
);
