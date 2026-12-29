-- ERD: PMS_SUBSCRIPTION and PMS_SUBSCRIPTION_PAYMENT. The dates are whole days in Japan and South Korea (UTC+9),
-- and valid_until is the last day that is paid for.
CREATE TABLE IF NOT EXISTS pms_subscription (
    subscription_id UUID PRIMARY KEY,
    provider_id VARCHAR(64) NOT NULL UNIQUE,
    started_on DATE,
    valid_until DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((started_on IS NULL) = (valid_until IS NULL)),
    CHECK (valid_until >= started_on)
);

CREATE TABLE IF NOT EXISTS pms_subscription_payment (
    subscription_payment_id UUID PRIMARY KEY,
    subscription_id UUID NOT NULL REFERENCES pms_subscription,
    status VARCHAR(16) NOT NULL CHECK (status IN ('OPEN', 'CONFIRMING', 'PAID', 'CLOSED')),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency CHAR(3) NOT NULL,
    -- Stripe's Checkout Session.
    external_payment_reference VARCHAR(255) UNIQUE,
    checkout_url TEXT,
    receipt_url TEXT,
    period_start DATE,
    period_end DATE,
    created_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    CHECK (status <> 'PAID' OR (paid_at IS NOT NULL AND period_start IS NOT NULL AND period_end IS NOT NULL))
);

-- One unfinished payment per provider, so nobody can pay for the same year twice.
CREATE UNIQUE INDEX IF NOT EXISTS pms_subscription_payment_unfinished
    ON pms_subscription_payment (subscription_id) WHERE status IN ('OPEN', 'CONFIRMING');
