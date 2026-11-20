-- TicketHive ledger — PostgreSQL sole financial authority (Rule R3).
-- Master plan view 10. Append-only by trigger; single writer via advisory lock.

CREATE TABLE IF NOT EXISTS ledger_events (
    seq          BIGSERIAL PRIMARY KEY,
    event_key    TEXT        NOT NULL UNIQUE,      -- idempotency key ("fires once", view 10)
    kind         TEXT        NOT NULL,
    payload      JSONB       NOT NULL,
    receipt_hash TEXT,                               -- immutable webhook receipt hash
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by   TEXT
);

CREATE TABLE IF NOT EXISTS ledger_postings (
    id         BIGSERIAL PRIMARY KEY,
    event_seq  BIGINT      NOT NULL REFERENCES ledger_events (seq),
    account    TEXT        NOT NULL,
    dr         BIGINT      NOT NULL DEFAULT 0,
    cr         BIGINT      NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ledger_postings_event ON ledger_postings (event_seq);
CREATE INDEX IF NOT EXISTS idx_ledger_events_kind ON ledger_events (kind);

-- Events are immutable facts: reversals append compensating events.
CREATE OR REPLACE FUNCTION ledger_reject_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'ledger is append-only (view 10)';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ledger_immutable_events ON ledger_events;
CREATE TRIGGER ledger_immutable_events
    BEFORE UPDATE OR DELETE ON ledger_events
    FOR EACH ROW EXECUTE FUNCTION ledger_reject_mutation();

DROP TRIGGER IF EXISTS ledger_immutable_postings ON ledger_postings;
CREATE TRIGGER ledger_immutable_postings
    BEFORE UPDATE OR DELETE ON ledger_postings
    FOR EACH ROW EXECUTE FUNCTION ledger_reject_mutation();
