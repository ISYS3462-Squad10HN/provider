BEGIN;;
SELECT pg_advisory_xact_lock(hashtextextended(current_schema() || ':booking-schema', 0));;

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM information_schema.columns
        WHERE table_schema=current_schema() AND table_name='booking_outbox' AND column_name='booking_id'
    ) THEN
        ALTER TABLE booking_outbox RENAME TO booking_draft_outbox;
        ALTER TABLE booking_draft_outbox RENAME CONSTRAINT booking_outbox_pkey TO booking_draft_outbox_pkey;
    END IF;
END;
$$;;

CREATE TABLE IF NOT EXISTS booking_room (
    provider_id text NOT NULL,
    room_id text NOT NULL,
    closed boolean NOT NULL DEFAULT false,
    PRIMARY KEY(provider_id,room_id)
);;

CREATE TABLE IF NOT EXISTS booking_workflow (
    booking_id text PRIMARY KEY,
    provider_id text NOT NULL,
    room_id text NOT NULL,
    branch_id text NOT NULL,
    status text NOT NULL CHECK(status IN ('PENDING','CONFIRMED','CANCELLED')),
    archived boolean NOT NULL DEFAULT false CHECK(NOT archived OR status <> 'PENDING'),
    created_at timestamptz NOT NULL,
    snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
    FOREIGN KEY(provider_id,room_id) REFERENCES booking_room(provider_id,room_id)
);;

CREATE INDEX IF NOT EXISTS booking_workflow_provider_order ON booking_workflow(provider_id,created_at DESC,booking_id DESC);;
CREATE INDEX IF NOT EXISTS booking_workflow_pending_room ON booking_workflow(provider_id,room_id) WHERE status='PENDING';;

CREATE OR REPLACE FUNCTION check_booking_room() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='UPDATE' THEN
        IF NEW.provider_id=OLD.provider_id AND NEW.room_id=OLD.room_id AND NEW.status <> 'PENDING' THEN RETURN NEW; END IF;
    END IF;
    INSERT INTO booking_room(provider_id,room_id) VALUES (NEW.provider_id, NEW.room_id) ON CONFLICT DO NOTHING;
    IF (SELECT closed FROM booking_room WHERE provider_id=NEW.provider_id AND room_id=NEW.room_id FOR UPDATE) THEN
        RAISE EXCEPTION 'Room is archived' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;;
CREATE OR REPLACE TRIGGER check_booking_room_on_write BEFORE INSERT OR UPDATE OF provider_id,room_id,status ON booking_workflow
FOR EACH ROW EXECUTE FUNCTION check_booking_room();;

CREATE TABLE IF NOT EXISTS reservation_order (
    origin text NOT NULL,
    order_id text NOT NULL,
    quote jsonb,
    payment jsonb,
    payment_id text UNIQUE,
    customer_id text,
    booking_id text UNIQUE REFERENCES booking_workflow(booking_id),
    state text,
    revision integer NOT NULL DEFAULT 0,
    decision jsonb,
    PRIMARY KEY(origin,order_id)
);;

CREATE TABLE IF NOT EXISTS booking_outbox (
    event_id text PRIMARY KEY,
    origin text NOT NULL,
    order_id text NOT NULL,
    kind text NOT NULL CHECK(kind IN ('BOOKING_OUTCOME','INVENTORY_RELEASE')),
    revision integer NOT NULL,
    payload jsonb NOT NULL,
    try_at timestamptz NOT NULL DEFAULT now(),
    delivered_at timestamptz,
    UNIQUE(origin,order_id,kind,revision)
);;
CREATE INDEX IF NOT EXISTS booking_outbox_pending ON booking_outbox(try_at) WHERE delivered_at IS NULL;;

ALTER TABLE reservation_order ADD COLUMN IF NOT EXISTS rejection_code text;;
ALTER TABLE reservation_order ADD COLUMN IF NOT EXISTS payment_reference text;;
CREATE UNIQUE INDEX IF NOT EXISTS reservation_payment_reference ON reservation_order(payment_reference);;

CREATE TABLE IF NOT EXISTS booking_payment_action (
    action_id text PRIMARY KEY,
    origin text NOT NULL,
    order_id text NOT NULL,
    booking_id text,
    action text NOT NULL,
    amount_minor bigint NOT NULL,
    currency text NOT NULL,
    revision bigint NOT NULL DEFAULT 0,
    payload jsonb,
    FOREIGN KEY(origin,order_id) REFERENCES reservation_order(origin,order_id)
);;

CREATE TABLE IF NOT EXISTS booking_draft (
    booking_id varchar(64) PRIMARY KEY,
    customer_id varchar(128) NOT NULL,
    order_id varchar(64) NOT NULL,
    payload text NOT NULL,
    UNIQUE(customer_id, order_id)
);;
CREATE TABLE IF NOT EXISTS booking_draft_outbox (
    booking_id varchar(64) PRIMARY KEY REFERENCES booking_draft(booking_id),
    payload text NOT NULL,
    published boolean NOT NULL DEFAULT false
);;

COMMIT;;
