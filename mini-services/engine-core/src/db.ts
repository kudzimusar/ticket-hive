/**
 * TicketHive engine-core — SQLite projection schema ("TrailBase schema v1",
 * master plan view 14 S1: users, events, inventory, orders) + ledger
 * authority-of-record + pass/gate/ops tables.
 */
import { Database } from "bun:sqlite";

export const PORT = 3021;

export const db = new Database("data/engine.db", { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('fan','promoter','staff','admin')),
  token TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country IN ('ZW','ZA')),
  market TEXT NOT NULL CHECK (market IN ('ZW','ZA')),
  venue TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  organizer TEXT NOT NULL,
  cover TEXT NOT NULL,
  description TEXT NOT NULL,
  currency TEXT NOT NULL,
  transfer_enabled INTEGER NOT NULL DEFAULT 1,
  artist_share_bps INTEGER NOT NULL DEFAULT 0,
  venue_share_bps INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ON_SALE'
);

CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tiers (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  zone_id TEXT NOT NULL REFERENCES zones(id),
  name TEXT NOT NULL,
  price_minor INTEGER NOT NULL,
  remaining INTEGER NOT NULL,
  per_order_limit INTEGER NOT NULL DEFAULT 4
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  correlation_id TEXT NOT NULL,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL REFERENCES tiers(id),
  qty INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('NEW','HELD','PAYMENT_PENDING','PAID_ISSUED','EXPIRED','REVERSED')),
  device_token TEXT NOT NULL,
  fingerprint TEXT,
  fan_user_id TEXT NOT NULL,
  total_minor INTEGER,
  quote_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS holds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  event_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('ACTIVE','EXPIRED','RELEASED','CONSUMED')),
  fencing_token INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intents (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  rail TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  provider_txn_id TEXT UNIQUE NOT NULL,
  amount_minor INTEGER NOT NULL,
  ccy TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('LIVE','CAPTURED','FAILED','EXPIRED')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_receipts (
  rail TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  receipt_hash TEXT NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (rail, provider_event_id)
);

CREATE TABLE IF NOT EXISTS ledger_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_postings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_seq INTEGER NOT NULL REFERENCES ledger_events(seq),
  account TEXT NOT NULL,
  dr INTEGER NOT NULL DEFAULT 0,
  cr INTEGER NOT NULL DEFAULT 0
);

/* S7 (floor views 29/30): comp rights are REAL admission rights — one
 * rotating-code credential per guest, scannable at every lane, reconcilable
 * against scans — they simply have no sale behind them (order_id NULL,
 * origin names the pool kind). Paid tickets keep origin 'ORDER'. */
CREATE TABLE IF NOT EXISTS admission_rights (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id),
  event_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  holder_seed TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','REVOKED','CONSUMED','TRANSFERRED')),
  holder_label TEXT NOT NULL,
  chain_count INTEGER NOT NULL DEFAULT 0,
  issued_at TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'ORDER' CHECK (origin IN ('ORDER','COMP','ARTIST','PROMO','HOLDBACK'))
);

CREATE TABLE IF NOT EXISTS revocations (
  right_id TEXT PRIMARY KEY REFERENCES admission_rights(id),
  reason TEXT NOT NULL,
  revoked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  right_id TEXT NOT NULL,
  lane TEXT NOT NULL,
  steward_id TEXT NOT NULL,
  result TEXT NOT NULL,
  classification TEXT,
  scanned_at TEXT NOT NULL,
  event_id TEXT
);

CREATE TABLE IF NOT EXISTS scan_keys (
  right_id TEXT PRIMARY KEY,
  first_lane TEXT NOT NULL,
  first_scanned_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS captcha (
  id TEXT PRIMARY KEY,
  answer TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS queue_tickets (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('WAITING','ADMITTED','CANCELLED')),
  position INTEGER NOT NULL,
  enqueued_at TEXT NOT NULL,
  admitted_at TEXT,
  lottery_key REAL
);

/* S3 (floor view 28, row "Holds, allocations & comp blocks"): promoter/artist
 * holdback pools, removed from the saleable inventory by a guarded move.
 * A row's live pool is qty - released - issued (releases return seats to
 * saleable; "issued" counts seats that left the pool as issued comp rights —
 * S7 door lists). Comp ISSUANCE from these pools is dual-control (S7).
 * S8 adds kind 'POS': walk-up inventory reserved for an offline POS lane —
 * the offline device sells ONLY what it owns, so the house can never be
 * oversold from two channels at once (zero oversell by construction). */
CREATE TABLE IF NOT EXISTS allocations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL REFERENCES tiers(id),
  kind TEXT NOT NULL CHECK (kind IN ('COMP','ARTIST','PROMO','HOLDBACK','POS')),
  qty INTEGER NOT NULL,
  released INTEGER NOT NULL DEFAULT 0,
  issued INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

/* ---- S7 (schema v1.6 — promoter console: door lists, dual-control comps,
 * settlement sheets; Phase 1 plan view 8 / floor views 29–30) ----
 *
 * comp_requests: the dual-control state machine. A promoter+ user REQUESTS
 * (authorizer A: guests + written reason, drawn from a named allocation
 * pool); a DISTINCT user decides (authorizer B) — the requester can never
 * authorize their own request (409 DUAL_CONTROL_REQUIRED). Only the B-side
 * authorization issues rights: nothing moves at request time.
 * guests_json: [{name, note}] — the door-list rows this request will mint. */
CREATE TABLE IF NOT EXISTS comp_requests (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL REFERENCES tiers(id),
  allocation_id TEXT NOT NULL REFERENCES allocations(id),
  kind TEXT NOT NULL CHECK (kind IN ('COMP','ARTIST','PROMO','HOLDBACK')),
  qty INTEGER NOT NULL,
  guests_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ISSUED','DENIED','CANCELLED')),
  requested_by TEXT NOT NULL,
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);

/* door_list_entries: one row per issued comp guest (the named-entry ledger
 * for the door). right_id links the minted admission right; check-in state
 * is derived from the right's scan history (never stored twice — the scans
 * table is the authority, the door list reconciles AGAINST it). */
CREATE TABLE IF NOT EXISTS door_list_entries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL,
  comp_request_id TEXT,
  right_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('COMP','ARTIST','PROMO','HOLDBACK')),
  guest_name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  requested_by TEXT NOT NULL,
  decided_by TEXT,
  issued_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS psp_report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rail TEXT NOT NULL,
  day TEXT NOT NULL,
  provider_txn_id TEXT NOT NULL,
  gross_minor INTEGER NOT NULL,
  fees_minor INTEGER NOT NULL,
  net_minor INTEGER NOT NULL,
  ccy TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bank_statement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rail TEXT NOT NULL,
  day TEXT NOT NULL,
  net_minor INTEGER NOT NULL,
  ccy TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rails_state (
  rail TEXT PRIMARY KEY,
  captures INTEGER NOT NULL DEFAULT 0,
  deduped_webhooks INTEGER NOT NULL DEFAULT 0,
  intents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS drill_runs (
  run_id TEXT PRIMARY KEY,
  drill_id TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('PASS','FAIL')),
  steps_json TEXT NOT NULL,
  summary TEXT NOT NULL,
  runbook TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL
);

/* ---- S5 (schema v1.4 — refunds at sprint depth + daily three-way recon) ----
 * refunds: the projection over refund_issued ledger facts (the journal stays
 * the authority). source = who initiated (PLATFORM admin/fan path · EXTERNAL
 * a PSP-side refund confirmed only by its signed webhook — Stripe/PayPal
 * dashboards genuinely allow out-of-band refunds · LATE_MONEY the S4
 * auto-refund). state: ISSUED when the money-out fact is recorded (sandbox
 * PSP executes platform refunds synchronously), SETTLED when the rail's
 * signed refund webhook confirms with provider_event_id as proof. */
CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL,
  order_id TEXT,
  rail TEXT NOT NULL,
  ccy TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  partial INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('PLATFORM','EXTERNAL','LATE_MONEY')),
  state TEXT NOT NULL CHECK (state IN ('ISSUED','SETTLED')),
  provider_event_id TEXT,
  reversal_exact INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  settled_at TEXT
);

/* Daily three-way recon evidence vault (like drill_runs: immune to reseed —
 * an immutable record of what the recon SAID when it filed). The live index
 * (GET /api/admin/recon) is always recomputed from current tables; these
 * rows are the dated proof that the job ran and what it found (view 11
 * RECONCILE: daily, per rail × day, refund-aware). */
CREATE TABLE IF NOT EXISTS recon_runs (
  run_id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  ok INTEGER NOT NULL,
  rows_json TEXT NOT NULL,
  discrepancies_json TEXT NOT NULL,
  triggered_by TEXT NOT NULL CHECK (triggered_by IN ('job','admin')),
  filed_at TEXT NOT NULL
);

/* ---- field kit (view 13 field side — mirrors platform/edge) ---- */

CREATE TABLE IF NOT EXISTS field_devices (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  lane TEXT NOT NULL,
  steward_id TEXT NOT NULL,
  device_key TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  state_digest TEXT NOT NULL DEFAULT '',
  bootstrapped_at TEXT NOT NULL,
  last_sync_at TEXT
);

CREATE TABLE IF NOT EXISTS field_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL REFERENCES field_devices(id),
  seq INTEGER NOT NULL,
  prev_hash TEXT NOT NULL,
  state_digest TEXT NOT NULL,
  signature TEXT NOT NULL,
  records INTEGER NOT NULL,
  uploaded_at TEXT NOT NULL,
  UNIQUE (device_id, seq)
);

CREATE TABLE IF NOT EXISTS field_exceptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  right_id TEXT NOT NULL,
  lane_a TEXT NOT NULL,
  lane_b TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ADJUDICATED')),
  adjudication TEXT,
  adjudicated_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cash_floats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  lane TEXT NOT NULL,
  serial_start INTEGER NOT NULL,
  serial_next INTEGER NOT NULL,
  manifest_signature TEXT NOT NULL,
  assigned_at TEXT NOT NULL,
  UNIQUE (event_id, lane)
);

CREATE TABLE IF NOT EXISTS pos_sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  lane TEXT NOT NULL,
  float_serial INTEGER NOT NULL,
  tier_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  amount_minor INTEGER NOT NULL,
  ccy TEXT NOT NULL,
  device_id TEXT NOT NULL,
  sold_at TEXT NOT NULL,
  batch_id INTEGER,
  UNIQUE (event_id, lane, float_serial)
);

/* ---- S8 (schema v1.7 — POS + ESC/POS, T+3 payouts, fraud v1) ----
 *
 * payouts: the T+3 promoter payout state machine. A payout line is PREPARED
 * from the live settlement sheet (the match evidence snapshot rides the row:
 * sheet payable == ledger posting balance == payout amount, to the cent) and
 * moves under DUAL CONTROL like comps: approver A prepares/first-approves, a
 * DISTINCT user releases. dry_run rows record the full computation + dual
 * approval WITHOUT posting (the rehearsal); EXECUTED appends payout_executed
 * (Dr Promoter.Payable / Cr Safeguarded.Bank) and the settlement sheet nets
 * it — outstanding payable drops to exactly 0, both equalities still hold.
 * payout_date = starts_at + 3 BUSINESS days (weekends skipped; public
 * holidays are the named GA refinement, honestly out of v1 scope). */
CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  payee TEXT NOT NULL,
  account_ref TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  ccy TEXT NOT NULL,
  payout_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','APPROVED_A','DRY_RUN','EXECUTED')),
  dry_run INTEGER NOT NULL DEFAULT 0,
  approver_a TEXT,
  approver_b TEXT,
  match_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_at TEXT,
  executed_at TEXT
);

/* fraud_events: the fraud v1 audit trail (velocity + blocklist + captcha
 * abuse). The online order path consults it BEFORE creating an order; POS is
 * the supervised staff channel and bypasses it (a busy box office is not a
 * bot). Action BLOCKED lands the device token on the cooldown blocklist. */
CREATE TABLE IF NOT EXISTS fraud_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('VELOCITY','BLOCKLIST','CAPTCHA_ABUSE','PER_EVENT_CAP','FINGERPRINT','REVIEW_QUEUED','REVIEW_REJECTED')),
  device_token TEXT NOT NULL,
  fan_user_id TEXT,
  detail TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('FLAGGED','BLOCKED')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fraud_token_time ON fraud_events (device_token, action, created_at);
`);

export const now = () => new Date().toISOString();

/* ---- additive migrations (schema v1.1 — S2: venue-map JSON, view 28) ----
 * Clean venue-map JSON format from day one: {version, sections:[{id,name,
 * kind:ga|seated, rows?, seats_per_row?, zone_id}]} — stored per event. */
const eventCols = (db.query("PRAGMA table_info(events)").all() as { name: string }[]).map((c) => c.name);
if (!eventCols.includes("venue_map_json")) {
  db.exec("ALTER TABLE events ADD COLUMN venue_map_json TEXT");
  console.log("[migrate] events.venue_map_json added (schema v1.1)");
}

/* ---- additive migrations (schema v1.2 — S3) ----
 * tiers.capacity: the immutable per-tier house size, making inventory
 * conservation a STANDING invariant (capacity == remaining + allocated + sold)
 * instead of a per-run fixture check.
 * queue_tickets.lottery_key: randomized entry (view 28 Smart Queue row —
 * arrival order ≠ admission order; bots gain nothing by arriving first).
 * allocations: comp/holdback pools (see table DDL above). */
const tierCols = (db.query("PRAGMA table_info(tiers)").all() as { name: string }[]).map((c) => c.name);
if (!tierCols.includes("capacity")) {
  db.exec("ALTER TABLE tiers ADD COLUMN capacity INTEGER");
  // backfill: remaining + seats already consumed by sales (expired holds
  // returned their seats to remaining, so they are already counted)
  db.exec(`UPDATE tiers SET capacity = remaining + COALESCE(
    (SELECT SUM(h.qty) FROM holds h WHERE h.tier_id = tiers.id AND h.state = 'CONSUMED'), 0)`);
  console.log("[migrate] tiers.capacity added + backfilled (schema v1.2)");
}
const queueCols = (db.query("PRAGMA table_info(queue_tickets)").all() as { name: string }[]).map((c) => c.name);
if (!queueCols.includes("lottery_key")) {
  db.exec("ALTER TABLE queue_tickets ADD COLUMN lottery_key REAL");
  db.exec("UPDATE queue_tickets SET lottery_key = random()"); // per-row backfill
  console.log("[migrate] queue_tickets.lottery_key added + backfilled (schema v1.2)");
}
if (!queueCols.includes("event_id")) {
  // denormalized event scope for the fan-facing hot path (the queue-page status
  // poll) — found in the S3 5k run: ~1,200 polls/s joined queue↔orders for
  // event scoping; a single-table indexed scan keeps the endpoint cheap at
  // crowd scale (what the CDN-served queue page hammers in production)
  db.exec("ALTER TABLE queue_tickets ADD COLUMN event_id TEXT");
  db.exec(`UPDATE queue_tickets SET event_id = (SELECT event_id FROM orders WHERE orders.id = queue_tickets.order_id)`);
  console.log("[migrate] queue_tickets.event_id added + backfilled (schema v1.2.1)");
}
db.exec("CREATE INDEX IF NOT EXISTS idx_queue_state_lottery ON queue_tickets (state, lottery_key)");

/* ---- additive migrations (schema v1.3 — S4: payments at sprint depth) ----
 * intents: engine-measured webhook timing (webhook_received_at → captured_at;
 * the atomic commit IS the ISSUED moment, so capture_latency_ms is the S4
 * acceptance metric "webhook→ISSUED ≤ 5s"), late_money (capture landed after
 * the hold TTL reclaimed the seats — recorded honestly + auto-refunded, NEVER
 * issued), attempt (decline → retry mints a FRESH provider transaction; the
 * idem key dedups LIVE intents only — a dead intent is history).
 * rails_state: rejected_webhooks (forged signatures — the ops-visible counter),
 * declines (verified decline webhooks). */
const intentCols = (db.query("PRAGMA table_info(intents)").all() as { name: string }[]).map((c) => c.name);
if (!intentCols.includes("webhook_received_at")) {
  db.exec("ALTER TABLE intents ADD COLUMN webhook_received_at TEXT");
  console.log("[migrate] intents.webhook_received_at added (schema v1.3)");
}
if (!intentCols.includes("captured_at")) {
  db.exec("ALTER TABLE intents ADD COLUMN captured_at TEXT");
  console.log("[migrate] intents.captured_at added (schema v1.3)");
}
if (!intentCols.includes("capture_latency_ms")) {
  db.exec("ALTER TABLE intents ADD COLUMN capture_latency_ms INTEGER");
  console.log("[migrate] intents.capture_latency_ms added (schema v1.3)");
}
if (!intentCols.includes("late_money")) {
  db.exec("ALTER TABLE intents ADD COLUMN late_money INTEGER NOT NULL DEFAULT 0");
  console.log("[migrate] intents.late_money added (schema v1.3)");
}
if (!intentCols.includes("attempt")) {
  db.exec("ALTER TABLE intents ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1");
  console.log("[migrate] intents.attempt added (schema v1.3)");
}
db.exec("CREATE INDEX IF NOT EXISTS idx_intents_order ON intents (order_id)");
const railsStateCols = (db.query("PRAGMA table_info(rails_state)").all() as { name: string }[]).map((c) => c.name);
if (!railsStateCols.includes("rejected_webhooks")) {
  db.exec("ALTER TABLE rails_state ADD COLUMN rejected_webhooks INTEGER NOT NULL DEFAULT 0");
  console.log("[migrate] rails_state.rejected_webhooks added (schema v1.3)");
}
if (!railsStateCols.includes("declines")) {
  db.exec("ALTER TABLE rails_state ADD COLUMN declines INTEGER NOT NULL DEFAULT 0");
  console.log("[migrate] rails_state.declines added (schema v1.3)");
}

/* ---- additive migrations (schema v1.4 — S5) ----
 * psp_report/bank_statement gain `kind` (CAPTURE | REFUND — refunds are
 * money-OUT rows: PSP returns gross to the fan, fees_minor pinned 0, bank
 * net negative) and psp_report gains `planted` (the recon-dry-run
 * discrepancy fixture flag — planted rows are deletable, real rows never).
 * Then the S4→S5 convention upgrade: late-money refunds existed in the
 * journal without money-out rows (S4 kept PSP/bank gross-symmetric — named
 * in the S4 report as S5's recon depth); every refund_issued event without
 * its REFUND rows gets them backfilled FROM THE LEDGER ITSELF, so the
 * refund-aware reconcile() is green across the upgrade, not just after it. */
const pspCols = (db.query("PRAGMA table_info(psp_report)").all() as { name: string }[]).map((c) => c.name);
if (!pspCols.includes("kind")) {
  db.exec("ALTER TABLE psp_report ADD COLUMN kind TEXT NOT NULL DEFAULT 'CAPTURE'");
  console.log("[migrate] psp_report.kind added (schema v1.4)");
}
if (!pspCols.includes("planted")) {
  db.exec("ALTER TABLE psp_report ADD COLUMN planted INTEGER NOT NULL DEFAULT 0");
  console.log("[migrate] psp_report.planted added (schema v1.4)");
}
const bankCols = (db.query("PRAGMA table_info(bank_statement)").all() as { name: string }[]).map((c) => c.name);
if (!bankCols.includes("kind")) {
  db.exec("ALTER TABLE bank_statement ADD COLUMN kind TEXT NOT NULL DEFAULT 'CAPTURE'");
  console.log("[migrate] bank_statement.kind added (schema v1.4)");
}
{
  // refunds.partial landed after the table's first hot-reload creation on
  // some in-flight DBs — same additive treatment as every other column
  const refundCols = (db.query("PRAGMA table_info(refunds)").all() as { name: string }[]).map((c) => c.name);
  if (!refundCols.includes("partial")) {
    db.exec("ALTER TABLE refunds ADD COLUMN partial INTEGER NOT NULL DEFAULT 0");
    console.log("[migrate] refunds.partial added (schema v1.4.1)");
  }
}
{
  // backfill: refund_issued ledger facts missing their money-out rows
  const missing = db
    .query(
      `SELECT json_extract(payload_json, '$.refund_id') AS refund_id,
              json_extract(payload_json, '$.rail') AS rail,
              json_extract(payload_json, '$.ccy') AS ccy,
              json_extract(payload_json, '$.amount') AS amount,
              substr(created_at, 1, 10) AS day
       FROM ledger_events WHERE kind = 'refund_issued'
         AND json_extract(payload_json, '$.refund_id') NOT IN
           (SELECT provider_txn_id FROM psp_report WHERE kind = 'REFUND')`,
    )
    .all() as { refund_id: string; rail: string; ccy: string; amount: number; day: string }[];
  if (missing.length) {
    const backfill = db.transaction(() => {
      for (const r of missing) {
        db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy, kind) VALUES (?,?,?,?,?,?,?,'REFUND')",
          [r.rail, r.day, r.refund_id, r.amount, 0, r.amount, r.ccy]);
        db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy, kind) VALUES (?,?,?,?,'REFUND')",
          [r.rail, r.day, -r.amount, r.ccy]);
      }
    });
    backfill();
    console.log(`[migrate] backfilled ${missing.length} refund money-out row pair(s) from the ledger (S4 late-money convention → S5 refund rows)`);
  }
  // refunds projection backfill from the journal (order linkage via the
  // capture's intent; source inferred from the recorded reason)
  const orphans = db
    .query(
      `SELECT json_extract(payload_json, '$.refund_id') AS id,
              json_extract(payload_json, '$.payment_id') AS payment_id,
              json_extract(payload_json, '$.rail') AS rail,
              json_extract(payload_json, '$.ccy') AS ccy,
              json_extract(payload_json, '$.amount') AS amount,
              json_extract(payload_json, '$.reason') AS reason,
              created_at
       FROM ledger_events WHERE kind = 'refund_issued'
         AND json_extract(payload_json, '$.refund_id') NOT IN (SELECT id FROM refunds)`,
    )
    .all() as { id: string; payment_id: string; rail: string; ccy: string; amount: number; reason: string; created_at: string }[];
  if (orphans.length) {
    const backfillRefunds = db.transaction(() => {
      for (const r of orphans) {
        const order = db
          .query(
            `SELECT o.id AS order_id FROM orders o JOIN intents i ON i.order_id = o.id
             JOIN ledger_events e ON json_extract(e.payload_json, '$.intent_id') = i.id
             WHERE e.kind = 'payment_captured' AND json_extract(e.payload_json, '$.payment_id') = ?`,
          )
          .get(r.payment_id) as { order_id: string } | undefined;
        db.run(
          "INSERT INTO refunds (id, payment_id, order_id, rail, ccy, amount_minor, reason, source, state, reversal_exact, created_at, settled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
          [r.id, r.payment_id, order?.order_id ?? null, r.rail, r.ccy, r.amount, r.reason,
           r.reason.startsWith("late_money") ? "LATE_MONEY" : "PLATFORM", "SETTLED", 1, r.created_at, r.created_at],
        );
      }
    });
    backfillRefunds();
    console.log(`[migrate] backfilled ${orphans.length} refunds projection row(s) from the journal`);
  }
}

/* ---- additive migrations (schema v1.5 — S6: event-scoped gate scans) ---- */
{
  // Closeout counted scans by LANE NAME ONLY — colliding lane names across
  // events cross-counted (found live in the S6 browser demo: D3's drill
  // lane-a bled into the demo event's closeout). Every scan row now carries
  // its event: engine scans inherit the matched right's event; device
  // uploads carry the provisioning device's event. Unknown-code engine
  // scans (right_id = '') stay NULL — closeout counts admit/dup/conflict/
  // paper rows only, all of which are attributable.
  const scanCols = (db.query("PRAGMA table_info(scans)").all() as { name: string }[]).map((c) => c.name);
  if (!scanCols.includes("event_id")) {
    db.exec("ALTER TABLE scans ADD COLUMN event_id TEXT");
    db.run(
      `UPDATE scans SET event_id = (SELECT event_id FROM admission_rights WHERE admission_rights.id = scans.right_id)
       WHERE right_id != '' AND event_id IS NULL`,
    );
    console.log("[migrate] scans.event_id added + backfilled (schema v1.5)");
  }
}

/* ---- additive migrations (schema v1.6 — S7: door lists + dual-control comps) ----
 * allocations.issued: seats that left the pool as issued comp rights. Live
 * pool becomes qty - released - issued; conservation extends to
 * capacity == remaining + allocated_live + sold + held + comp_issued.
 * admission_rights: order_id relaxes to NULLABLE + gains `origin` — comp
 * guests hold the same rotating-code credentials as paid fans, with no sale
 * behind them. Existing rows backfill to origin 'ORDER'. The parent rebuild
 * runs with FKs off (no in-flight requests at module load) and is followed
 * by an explicit foreign_key_check. */
{
  const allocCols = (db.query("PRAGMA table_info(allocations)").all() as { name: string }[]).map((c) => c.name);
  if (!allocCols.includes("issued")) {
    db.exec("ALTER TABLE allocations ADD COLUMN issued INTEGER NOT NULL DEFAULT 0");
    console.log("[migrate] allocations.issued added (schema v1.6 — S7 comp issuance)");
  }
  const rightCols = (db.query("PRAGMA table_info(admission_rights)").all() as { name: string }[]).map((c) => c.name);
  if (!rightCols.includes("origin")) {
    db.exec("PRAGMA foreign_keys = OFF");
    const rebuild = db.transaction(() => {
      db.exec(`CREATE TABLE admission_rights_s7 (
        id TEXT PRIMARY KEY,
        order_id TEXT REFERENCES orders(id),
        event_id TEXT NOT NULL,
        tier_id TEXT NOT NULL,
        holder_seed TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('ACTIVE','REVOKED','CONSUMED','TRANSFERRED')),
        holder_label TEXT NOT NULL,
        chain_count INTEGER NOT NULL DEFAULT 0,
        issued_at TEXT NOT NULL,
        origin TEXT NOT NULL DEFAULT 'ORDER' CHECK (origin IN ('ORDER','COMP','ARTIST','PROMO','HOLDBACK'))
      )`);
      db.exec(`INSERT INTO admission_rights_s7 (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin)
               SELECT id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, 'ORDER' FROM admission_rights`);
      db.exec("DROP TABLE admission_rights");
      db.exec("ALTER TABLE admission_rights_s7 RENAME TO admission_rights");
    });
    rebuild();
    db.exec("PRAGMA foreign_keys = ON");
    const fkIssues = db.query("PRAGMA foreign_key_check").all() as unknown[];
    if (fkIssues.length) console.warn("[migrate] foreign_key_check reported", fkIssues.length, "issue(s)");
    console.log("[migrate] admission_rights: order_id nullable + origin column (schema v1.6 — comps mint rights without orders)");
  }
}

/* ---- additive migrations (schema v1.7 — S8: POS + ESC/POS · T+3 payouts · fraud v1) ----
 * cash_floats gains the POS shift surface (reserved walk-up pool link +
 * pos_seats + open/close stamps); pos_sales gains tender/change/receipt
 * columns (the ESC/POS receipt's sha256 + anti-forgery HMAC code + order
 * link); captcha gains an attempt counter (three wrong answers on one
 * challenge = scripted abuse → the challenge is invalidated). */
{
  const floatCols = (db.query("PRAGMA table_info(cash_floats)").all() as { name: string }[]).map((c) => c.name);
  if (!floatCols.includes("allocation_id")) {
    db.exec("ALTER TABLE cash_floats ADD COLUMN allocation_id TEXT");
    console.log("[migrate] cash_floats.allocation_id added (schema v1.7 — POS pool link)");
  }
  if (!floatCols.includes("pos_seats")) {
    db.exec("ALTER TABLE cash_floats ADD COLUMN pos_seats INTEGER NOT NULL DEFAULT 0");
    console.log("[migrate] cash_floats.pos_seats added (schema v1.7)");
  }
  if (!floatCols.includes("opened_at")) {
    db.exec("ALTER TABLE cash_floats ADD COLUMN opened_at TEXT");
    console.log("[migrate] cash_floats.opened_at added (schema v1.7 — shift stamps)");
  }
  if (!floatCols.includes("closed_at")) {
    db.exec("ALTER TABLE cash_floats ADD COLUMN closed_at TEXT");
    console.log("[migrate] cash_floats.closed_at added (schema v1.7)");
  }
  const posCols = (db.query("PRAGMA table_info(pos_sales)").all() as { name: string }[]).map((c) => c.name);
  if (!posCols.includes("tender")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN tender TEXT NOT NULL DEFAULT 'CASH'");
    console.log("[migrate] pos_sales.tender added (schema v1.7)");
  }
  if (!posCols.includes("tendered_minor")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN tendered_minor INTEGER");
    console.log("[migrate] pos_sales.tendered_minor added (schema v1.7)");
  }
  if (!posCols.includes("change_minor")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN change_minor INTEGER");
    console.log("[migrate] pos_sales.change_minor added (schema v1.7)");
  }
  if (!posCols.includes("receipt_code")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN receipt_code TEXT");
    console.log("[migrate] pos_sales.receipt_code added (schema v1.7)");
  }
  if (!posCols.includes("receipt_sha")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN receipt_sha TEXT");
    console.log("[migrate] pos_sales.receipt_sha added (schema v1.7)");
  }
  if (!posCols.includes("order_id")) {
    db.exec("ALTER TABLE pos_sales ADD COLUMN order_id TEXT");
    console.log("[migrate] pos_sales.order_id added (schema v1.7 — POS sale = real order)");
  }
  const captchaCols = (db.query("PRAGMA table_info(captcha)").all() as { name: string }[]).map((c) => c.name);
  if (!captchaCols.includes("attempts")) {
    db.exec("ALTER TABLE captcha ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0");
    console.log("[migrate] captcha.attempts added (schema v1.7 — fraud v1)");
  }
  // allocations.kind CHECK gains 'POS' (walk-up pools for offline POS lanes).
  // Same rebuild pattern as v1.6's admission_rights: FKs off, recreate, copy,
  // swap, FKs back on + foreign_key_check. Old DBs only — fresh DBs are born
  // with the POS kind in the base DDL above.
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'allocations'").get() as { sql: string }).sql;
    if (!ddl.includes("'POS'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE allocations_s8 (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL REFERENCES events(id),
          tier_id TEXT NOT NULL REFERENCES tiers(id),
          kind TEXT NOT NULL CHECK (kind IN ('COMP','ARTIST','PROMO','HOLDBACK','POS')),
          qty INTEGER NOT NULL,
          released INTEGER NOT NULL DEFAULT 0,
          issued INTEGER NOT NULL DEFAULT 0,
          note TEXT NOT NULL DEFAULT '',
          created_by TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`);
        db.exec(`INSERT INTO allocations_s8 SELECT id, event_id, tier_id, kind, qty, released, issued, note, created_by, created_at FROM allocations`);
        db.exec("DROP TABLE allocations");
        db.exec("ALTER TABLE allocations_s8 RENAME TO allocations");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] allocations.kind gains 'POS' (schema v1.7 — offline POS walk-up pools)");
    }
  }
  // the cash "rail" state row (POS captures bump it like any other rail)
  db.run("INSERT OR IGNORE INTO rails_state (rail) VALUES ('cash')");

  /* ---- schema v1.8 (GA lane, 2026-11-22) — fraud v2 + the exit-criteria
   * measurement rig + the VERIFY gate registry (MVP-cut register §5). ---- */
  db.exec(`
CREATE TABLE IF NOT EXISTS device_fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_token TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  UNIQUE(device_token, fingerprint)
);
CREATE TABLE IF NOT EXISTS chargeback_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_token TEXT NOT NULL,
  fingerprint TEXT,
  order_id TEXT,
  amount_minor INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('EXTERNAL_REFUND','LATE_MONEY_REVERSAL','MANUAL_REFUND')),
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fraud_review_queue (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  device_token TEXT NOT NULL,
  fingerprint TEXT,
  score INTEGER NOT NULL,
  signals_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS monitor_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  window_start TEXT NOT NULL,
  probe TEXT NOT NULL,
  ok INTEGER NOT NULL,
  latency_ms INTEGER,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS nps_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  promoter_user_id TEXT NOT NULL,
  event_id TEXT,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 10),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(promoter_user_id, event_id)
);
CREATE TABLE IF NOT EXISTS verify_gates (
  id TEXT PRIMARY KEY,
  gate TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  blocks TEXT NOT NULL,
  owner TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','WAIVED')),
  evidence_ref TEXT,
  confirmed_at TEXT
);
`);
  {
    const orderCols = (db.query("PRAGMA table_info(orders)").all() as { name: string }[]).map((c) => c.name);
    if (!orderCols.includes("fingerprint")) {
      db.exec("ALTER TABLE orders ADD COLUMN fingerprint TEXT");
      console.log("[migrate] orders.fingerprint added (schema v1.8 — fraud v2)");
    }
  }
  // the 9 VERIFY gates (Phase 1 plan view 20) — PENDING until a written
  // confirmation lands in the evidence vault; the registry is the live
  // surface for the owner-side confirmations (first among them: Stripe ZA MoR)
  const VERIFY_GATES: [string, string, string, string, string][] = [
    ["V1", "Stripe ZA extended network", "Does onboarding run through Paystack? Written PSP merchant-of-record + ZAR settlement confirmation required before claiming direct processing (view 22)", "Card checkout claims in ZA; diaspora rail posture", "CFO"],
    ["V2", "PayPal receive/withdraw scope per merchant entity", "The diaspora rail depends on entity-level receive + withdraw scope", "S5 PayPal rail; buy-for-family", "CFO"],
    ["V3", "Paynow callback/API capabilities + currency terms", "Partner-contract dependent; USD vs ZiG settlement terms must be settled in writing", "S4 promotion; ZW settlement ops", "CFO"],
    ["V4", "SIM-swap telco API availability (ZW/ZA)", "Controls apply where legal & available; the step-up fallback must be defined where the API is absent", "Trust controls (view 14)", "CTO"],
    ["V5", "Church network LOIs → contracts (UFIC/PHD/ZAOGA-class)", "Lighthouse conventions need signed inventory, not LOIs", "ZW lighthouse calendar (view 9)", "Head of Supply"],
    ["V6", "Mobile app framework decision (React Native / KMP / Flutter)", "Due at Phase 1 build start (view 51 CTO decision); Android <30MB budget", "Android app capability (view 14)", "CTO"],
    ["V7", "Computicket final status", "Orphaned promoter base sizing in the ZA competitive plan depends on the outcome", "ZA supply sequencing", "Head of Supply"],
    ["V8", "TrailBase edge/offline sync at production scale", "CTO architecture proof: retries, conflict handling at lighthouse load", "S6 drill posture; closeout SLAs", "CTO"],
    ["V9", "Multi-currency FX margin — licensed path per market", "FX margin booked at sale requires a lawful path; no implicit FX", "Multi-currency checkout (view 11)", "CFO"],
  ];
  for (const [id, gate, why, blocks, owner] of VERIFY_GATES) {
    db.run("INSERT OR IGNORE INTO verify_gates (id, gate, why_it_matters, blocks, owner) VALUES (?,?,?,?,?)", [id, gate, why, blocks, owner]);
  }
  // fraud_events.kind CHECK gains the v2 kinds (GA lane) — same rebuild
  // pattern as v1.6/v1.7: FKs off, recreate, copy, swap, FKs back on.
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'fraud_events'").get() as { sql: string }).sql;
    if (!ddl.includes("'REVIEW_REJECTED'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE fraud_events_ga (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kind TEXT NOT NULL CHECK (kind IN ('VELOCITY','BLOCKLIST','CAPTCHA_ABUSE','PER_EVENT_CAP','FINGERPRINT','REVIEW_QUEUED','REVIEW_REJECTED')),
          device_token TEXT NOT NULL,
          fan_user_id TEXT,
          detail TEXT NOT NULL,
          action TEXT NOT NULL CHECK (action IN ('FLAGGED','BLOCKED')),
          created_at TEXT NOT NULL
        )`);
        db.exec("INSERT INTO fraud_events_ga SELECT id, kind, device_token, fan_user_id, detail, action, created_at FROM fraud_events");
        db.exec("DROP TABLE fraud_events");
        db.exec("ALTER TABLE fraud_events_ga RENAME TO fraud_events");
        db.exec("CREATE INDEX IF NOT EXISTS idx_fraud_token_time ON fraud_events (device_token, action, created_at)");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] fraud_events.kind gains the v2 kinds (schema v1.8 — fraud v2)");
    }
  }
}

/** Standing inventory-conservation invariant (S3, extended S7): for every
 * tier, capacity == remaining (saleable) + allocated (live comp/holdback
 * pools) + sold (holds CONSUMED by completed sales) + held (ACTIVE holds)
 * + comp_issued (seats that left the pools as issued comp rights) —
 * EXACTLY, or drift exists. */
export function inventoryIntegrity(): {
  tiers_checked: number;
  violations: { tier_id: string; name: string; capacity: number; expected: number; remaining: number; allocated: number; sold: number; held: number; comp_issued: number }[];
} {
  const soldByTier = new Map<string, number>();
  for (const r of db.query("SELECT tier_id, COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'CONSUMED' GROUP BY tier_id").all() as { tier_id: string; q: number }[]) soldByTier.set(r.tier_id, r.q);
  const heldByTier = new Map<string, number>();
  for (const r of db.query("SELECT tier_id, COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'ACTIVE' GROUP BY tier_id").all() as { tier_id: string; q: number }[]) heldByTier.set(r.tier_id, r.q);
  const allocByTier = new Map<string, number>();
  const compIssuedByTier = new Map<string, number>();
  // comp_issued counts seats that left COMP/ARTIST/PROMO/HOLDBACK pools as
  // issued credentials; POS-pool draws (S8) count as SOLD instead — those
  // seats carry paid orders with CONSUMED holds, and counting both buckets
  // would double-count them (found by the S8 drill's at-rest step)
  for (const r of db.query("SELECT tier_id, COALESCE(SUM(qty - released - issued),0) AS q, COALESCE(SUM(CASE WHEN kind != 'POS' THEN issued ELSE 0 END),0) AS c FROM allocations GROUP BY tier_id").all() as { tier_id: string; q: number; c: number }[]) {
    allocByTier.set(r.tier_id, r.q);
    compIssuedByTier.set(r.tier_id, r.c);
  }
  const tiers = db.query("SELECT id, name, remaining, capacity FROM tiers").all() as { id: string; name: string; remaining: number; capacity: number | null }[];
  const violations = tiers
    .filter((t) => t.capacity == null || t.capacity !== t.remaining + (allocByTier.get(t.id) ?? 0) + (compIssuedByTier.get(t.id) ?? 0) + (soldByTier.get(t.id) ?? 0) + (heldByTier.get(t.id) ?? 0))
    .map((t) => ({
      tier_id: t.id, name: t.name, capacity: t.capacity ?? -1,
      expected: t.remaining + (allocByTier.get(t.id) ?? 0) + (compIssuedByTier.get(t.id) ?? 0) + (soldByTier.get(t.id) ?? 0) + (heldByTier.get(t.id) ?? 0),
      remaining: t.remaining, allocated: allocByTier.get(t.id) ?? 0, sold: soldByTier.get(t.id) ?? 0, held: heldByTier.get(t.id) ?? 0,
      comp_issued: compIssuedByTier.get(t.id) ?? 0,
    }));
  return { tiers_checked: tiers.length, violations };
}
