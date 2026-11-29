/**
 * TicketHive engine-core — SQLite projection schema ("TrailBase schema v1",
 * master plan view 14 S1: users, events, inventory, orders) + ledger
 * authority-of-record + pass/gate/ops tables.
 */
import { Database } from "bun:sqlite";
import { dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { seedMarketEntries } from "./market-entries";
import { requirePreviewFixture } from "./preview-config";
// TH-CATALOG-INGEST-UX-01-LR01-R2 (task 2-a, Agent C): the catalog upstream
// registry (14 research/CRM/staging tables, directive §7.1 — adjacent to the
// commerce model, NEVER writing events/clients/orders) and the publication
// visibility axis on events (directive §7.2). Both modules import { db }
// from this module — the same circular-but-call-time pattern
// market-entries.ts already uses; their migrations run below, after the full
// base schema + every additive block above them.
import { ensureCatalogSchema } from "./catalog/schema";
import { ensureCatalogPublication } from "./catalog/publication";
import { MEDIA_ASSETS_DDL } from "./discovery/media";

/* TH-SOURCE-CONVERGENCE-01 (2026-11-27): MR !3 (LR05) and MR !5 (LR03)
 * each introduced hermetic-rig override names for the same knobs. BOTH are
 * honored under ONE audited contract: TH_* (the LR03 name used by the
 * submissions battery and its CI jobs) and ENGINE_* (the LR05 name used by
 * the security battery). Setting exactly one behaves exactly as its MR did;
 * setting BOTH to the SAME value is fine; setting BOTH to DIFFERENT values
 * is an explicit configuration conflict and crashes the boot loudly — a
 * hermetic test can never silently land on the live runtime DB. Defaults
 * are byte-identical to the pre-LR05 behavior: unset env = the exact old
 * paths/ports (data/engine.db : 3021). */
const envOne = (th: string | undefined, engine: string | undefined, label: string, fallback: string): string => {
  if (th !== undefined && engine !== undefined && th !== engine) {
    throw new Error(`Conflicting ${label}: TH_*="${th}" vs ENGINE_*="${engine}" — set exactly one (TH-SOURCE-CONVERGENCE-01)`);
  }
  return th ?? engine ?? fallback;
};
export const DB_PATH = process.env.TH_PREVIEW_MODE === "1"
  ? requirePreviewFixture()
  : envOne(process.env.TH_DB_PATH, process.env.ENGINE_DB_PATH, "engine DB path", "data/engine.db");
export const PORT = Number(envOne(process.env.TH_PORT, process.env.ENGINE_PORT, "engine port", "3021"));
// Boot hardening (2026-11-24, found live: sandbox recycle wiped data/): SQLite
// { create: true } creates the FILE but not the parent directory — a missing
// data/ crashed every engine boot with SQLITE_CANTOPEN until the dir was
// hand-made. The engine DB is ephemeral by design (ensure-engine wipes data/);
// its DIRECTORY must always exist. Recreate on boot, no-op when present.
/* (LR05 + LR03, unified above: the DB path honors TH_DB_PATH/ENGINE_DB_PATH
 * so CI fixtures live in /tmp, never in data/. Default: data/engine.db.) */
mkdirSync(dirname(DB_PATH), { recursive: true });
export const db = new Database(DB_PATH, { create: true });
db.exec("PRAGMA journal_mode = WAL;");
// LR05 (S02, 2026-11-26): cross-process write contention (two engine
// instances sharing this SQLite file) retries for up to 5s instead of
// erroring SQLITE_BUSY straight into a 500.
db.exec("PRAGMA busy_timeout = 5000;");
// GA-scale hardening (2026-11-22, found live during the GA month replay):
// default synchronous=FULL fsyncs EVERY commit — at thousands of orders the
// per-write cost starves the single-threaded server (sub-ms reads idle,
// ~1s/write under sustained load). synchronous=NORMAL is the standard WAL
// tuning: durable across application crashes (the only crash class this
// sandbox-engine guard needs — the OS-crash window loses at most the last
// commits, and the ledger is re-derivable from the PSP replay, S5).
db.exec("PRAGMA synchronous = NORMAL;");
db.exec("PRAGMA wal_autocheckpoint = 1000;");
db.exec("PRAGMA foreign_keys = ON;");
// NOTE (2026-11-25 bootstrap-order fix): the volume indexes below used to run
// BEFORE the CREATE TABLE statements — on a fresh/empty engine.db that crashed
// startup with "no such table: main.holds" (the dead-interface regression:
// engine down → /api/engine/events 503 → the whole data-driven UI dead).
// They now run AFTER the full base schema (bottom of the schema block).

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
  country TEXT NOT NULL CHECK (country IN ('ZW','ZA','KE','NG','GH')),
  market TEXT NOT NULL CHECK (market IN ('ZW','ZA','KE','NG','GH')),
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
  updated_at TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'SALE' CHECK (kind IN ('SALE','RESALE','GROUP')),
  listing_id TEXT,
  promo_code TEXT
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
  created_at TEXT NOT NULL,
  share_id TEXT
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
  origin TEXT NOT NULL DEFAULT 'ORDER' CHECK (origin IN ('ORDER','COMP','ARTIST','PROMO','HOLDBACK','RESALE'))
);
CREATE INDEX IF NOT EXISTS idx_rights_order ON admission_rights (order_id);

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

/* ---- P2-S1 (schema v2.0 — conversational channels: WhatsApp Cloud API +
 * USSD, blueprint view 32 / R4 channel order) ----
 *
 * channel_sessions: ONE conversational state machine shared by both channels
 * (view 32: one order state machine across channels — the conversation layer
 * rides the exact web order path via order-core.ts, never a fork). Sessions
 * bind an MSISDN to an auto-provisioned channel fan user; 'state' is the
 * conversational cursor (GREET/BROWSE/EVENT/QTY/CAPTCHA/HELD/PAY_PENDING/
 * WAIT_QUEUE/DONE/DEAD); context fields carry the browse cursor + list pages
 * so a menu can re-render after any interruption. */
CREATE TABLE IF NOT EXISTS channel_sessions (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','ussd')),
  phone TEXT NOT NULL,
  user_id TEXT NOT NULL,
  state TEXT NOT NULL,
  event_id TEXT,
  tier_id TEXT,
  qty INTEGER,
  order_id TEXT,
  browse_json TEXT NOT NULL DEFAULT '{}',
  captcha_id TEXT,
  claim_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chsess_channel_phone ON channel_sessions (channel, phone);
CREATE INDEX IF NOT EXISTS idx_chsess_order ON channel_sessions (order_id);

/* channel_messages: the full transcript — every inbound and every outbound
 * line (what the Cloud API Graph call / USSD gateway response carried),
 * template + parameters included, so a conversation is replayable and
 * auditable (the drill and the console render from here). */
CREATE TABLE IF NOT EXISTS channel_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','ussd')),
  phone TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('inbound','outbound')),
  kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text','template','menu','system')),
  template TEXT,
  text TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chmsg_session ON channel_messages (session_id, id);

/* pass_claims: the low-data bridge (floor row 32 — SMS/USSD claim links):
 * conversational orders mint a claim code bound to the phone that ordered;
 * web/PWA redeems it, the phone must match (wrong-number claims are refused
 * 403). state OPEN→CLAIMED exactly once; claimed_by records which fan user
 * now holds the passes in My passes. */
CREATE TABLE IF NOT EXISTS pass_claims (
  code TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','ussd')),
  phone TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('OPEN','CLAIMED')),
  claimed_by TEXT,
  created_at TEXT NOT NULL,
  claimed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_claims_claimed_by ON pass_claims (claimed_by);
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
// Volume indexes for the 1s job loop + the waiting-room admission path (the
// GA month replay exposed the unindexed scans at 3.5k+ orders) — AFTER the
// base schema so a fresh DB bootstraps cleanly (see note at file top):
db.exec(`
CREATE INDEX IF NOT EXISTS idx_holds_state ON holds (state);
CREATE INDEX IF NOT EXISTS idx_holds_event_state ON holds (event_id, state);
CREATE INDEX IF NOT EXISTS idx_holds_tier_state ON holds (tier_id, state);
CREATE INDEX IF NOT EXISTS idx_orders_state ON orders (state);
CREATE INDEX IF NOT EXISTS idx_orders_event ON orders (event_id);
CREATE INDEX IF NOT EXISTS idx_ledger_kind ON ledger_events (kind);
CREATE INDEX IF NOT EXISTS idx_postings_event ON ledger_postings (event_seq);
CREATE INDEX IF NOT EXISTS idx_scans_event ON scans (event_id);
CREATE INDEX IF NOT EXISTS idx_rights_event ON admission_rights (event_id);
CREATE INDEX IF NOT EXISTS idx_rights_order ON admission_rights (order_id);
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

/* ---- additive migrations (schema v1.9 — GA lane: on-call rotation + the
 * 40-LOI promoter register, 2026-11-22). Registry tables in the verify_gates
 * pattern: seeded once with INSERT OR IGNORE at module load, deliberately NOT
 * in seed()'s reset list (they are standing registries, not demo state), so
 * they survive reseeds while orders/holds reset. The on-call schedule the
 * pager follows derives from oncall_rotation by week; the LOI register is
 * G5's live surface AND the promoter-NPS measurement base (one survey
 * response per promoter per event — nps_responses keys on the user). ---- */
db.exec(`
CREATE TABLE IF NOT EXISTS oncall_rotation (
  week_start TEXT NOT NULL,
  market TEXT NOT NULL DEFAULT 'ALL',
  primary_oncall TEXT NOT NULL,
  secondary_oncall TEXT NOT NULL,
  escalation TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE(week_start, market)
);
CREATE TABLE IF NOT EXISTS loi_promoters (
  id TEXT PRIMARY KEY,
  org TEXT NOT NULL,
  contact TEXT NOT NULL,
  city TEXT NOT NULL,
  market TEXT NOT NULL CHECK (market IN ('ZW','ZA','KE','NG','GH')),
  segment TEXT NOT NULL,
  signed_at TEXT NOT NULL,
  loi_ref TEXT NOT NULL,
  target_events INTEGER NOT NULL DEFAULT 0,
  promoter_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ONBOARDED' CHECK (status IN ('ONBOARDED','PENDING','GRADUATED'))
);
`);
{
  // The live rotation: 16 Mondays from 2026-11-16 through 2027-03-01. The
  // pool alternates ZW/ZA, so primary (i) and secondary (i+1) are ALWAYS from
  // opposite markets — a ZW incident never loses the ZA deputy and vice
  // versa; the founder is the P1 pager of last resort (15-minute ack).
  const RESPONDERS = [
    "T. Moyo — Ops Lead (ZW)",
    "T. Ndlovu — Ops Lead (ZA)",
    "L. Nkomo — Platform Eng (ZW)",
    "P. Mokoena — Platform Eng (ZA)",
    "S. Dube — Field Ops (ZW)",
    "R. Sithole — Field Kit Eng (ZA)",
    "N. Khumalo — Payments Eng (ZW)",
    "K. van Wyk — Payments Eng (ZA)",
  ];
  const weekStart = (monday: Date) => monday.toISOString().slice(0, 10);
  const mondays: string[] = [];
  const first = new Date(Date.UTC(2026, 10, 16)); // 2026-11-16, a Monday
  for (let i = 0; i < 16; i++) mondays.push(weekStart(new Date(first.getTime() + i * 7 * 86_400_000)));
  const seedOncall = db.transaction(() => {
    mondays.forEach((ws, i) => {
      db.run(
        "INSERT OR IGNORE INTO oncall_rotation (week_start, market, primary_oncall, secondary_oncall, escalation, notes) VALUES (?,?,?,?,?,?)",
        [ws, "ALL", RESPONDERS[i % 8], RESPONDERS[(i + 1) % 8],
         "P1: Founder pager — 15-min ack, 1h mobilization · P2: primary→secondary handoff, 30-min ack",
         "24/7 cover · handoff Mondays 09:00 CAT · gate-hour escalation per platform/ops/runbooks/oncall-runbook.md"],
      );
    });
  });
  seedOncall();
  console.log(`[migrate] oncall_rotation seeded: ${mondays.length} weeks 2026-11-16 → 2027-03-01 (schema v1.9 — GA on-call)`);

  // G5: the 40 anchor promoter LOIs — 20 ZW (Harare 12 + Bulawayo 8, faith
  // organizers included per the gate note) + 20 ZA (Joburg 12 + Cape Town 8).
  // The lighthouse organizers are IN this register; each row links its
  // promoter user (the NPS survey principal).
  const LOIS: [string, string, string, string, "ZW" | "ZA", string, string, number, string][] = [
    // — Zimbabwe · Harare (12) —
    ["loi_01", "UFIC Music Ministry", "Pastor T. Chikafu", "Harare", "ZW", "faith", "2026-10-06", 6, "u_loi_01"],
    ["loi_02", "Zaoga Forward in Faith Events", "Elder M. Gwena", "Harare", "ZW", "faith", "2026-10-06", 5, "u_loi_02"],
    ["loi_03", "PHD Ministries Events", "Deacon R. Mapfumo", "Harare", "ZW", "faith", "2026-10-08", 4, "u_loi_03"],
    ["loi_04", "Mbare Music Group", "B. Manatsa", "Harare", "ZW", "music", "2026-10-02", 8, "u_loi_04"],
    ["loi_05", "Gonarezhou Sound", "T. Sibanda", "Harare", "ZW", "music", "2026-09-29", 7, "u_loi_05"],
    ["loi_06", "Harare Jazz Society", "F. Mukanya", "Harare", "ZW", "music", "2026-10-12", 5, "u_loi_06"],
    ["loi_07", "Jacaranda Arts Trust", "L. Chirwa", "Harare", "ZW", "festival", "2026-09-27", 4, "u_loi_07"],
    ["loi_08", "Heartbeat Arena Programming", "K. Banda", "Harare", "ZW", "venue", "2026-10-15", 10, "u_loi_08"],
    ["loi_09", "Representer Live House", "D. Chikore", "Harare", "ZW", "venue", "2026-10-15", 9, "u_loi_09"],
    ["loi_10", "Borrowdale Comedy Club", "T. Gono", "Harare", "ZW", "comedy", "2026-10-19", 6, "u_loi_10"],
    ["loi_11", "Harare Sports Club Events", "S. Marange", "Harare", "ZW", "sports", "2026-10-21", 3, "u_loi_11"],
    ["loi_12", "Avondale Theatre Collective", "N. Katumba", "Harare", "ZW", "theatre", "2026-10-23", 4, "u_loi_12"],
    // — Zimbabwe · Bulawayo (8) —
    ["loi_13", "Kwela Comedy Collective", "S. Ncube", "Bulawayo", "ZW", "comedy", "2026-10-05", 6, "u_loi_13"],
    ["loi_14", "Bulawayo Gospel Network", "Rev. A. Dube", "Bulawayo", "ZW", "faith", "2026-10-07", 5, "u_loi_14"],
    ["loi_15", "Bulawayo Christian Centre", "Pastor J. Nleya", "Bulawayo", "ZW", "faith", "2026-10-09", 4, "u_loi_15"],
    ["loi_16", "Township Theatre Collective", "M. Siziba", "Bulawayo", "ZW", "theatre", "2026-10-13", 4, "u_loi_16"],
    ["loi_17", "Bulawayo Music Promoters Assoc.", "P. Mlilo", "Bulawayo", "ZW", "music", "2026-09-30", 7, "u_loi_17"],
    ["loi_18", "Nesbitt Castle Programming", "C. Finch", "Bulawayo", "ZW", "venue", "2026-10-16", 6, "u_loi_18"],
    ["loi_19", "Bulawayo Festival Trust", "Z. Nyathi", "Bulawayo", "ZW", "festival", "2026-10-11", 3, "u_loi_19"],
    ["loi_20", "Matabeleland Arts Trust", "G. Hadebe", "Bulawayo", "ZW", "arts", "2026-10-20", 3, "u_loi_20"],
    // — South Africa · Joburg (12) —
    ["loi_21", "Soweto Live Entertainment", "S. Maseko", "Johannesburg", "ZA", "music", "2026-09-26", 9, "u_loi_21"],
    ["loi_22", "Grace Bible Church Events", "Pastor L. Dlamini", "Johannesburg", "ZA", "faith", "2026-10-01", 5, "u_loi_22"],
    ["loi_23", "Amapiano Heights Collective", "K. Motaung", "Johannesburg", "ZA", "music", "2026-09-28", 8, "u_loi_23"],
    ["loi_24", "Joburg Comedy Circuit", "V. Pillay", "Johannesburg", "ZA", "comedy", "2026-10-09", 7, "u_loi_24"],
    ["loi_25", "Joburg Jazz Foundation", "N. Radebe", "Johannesburg", "ZA", "music", "2026-10-12", 5, "u_loi_25"],
    ["loi_26", "Gauteng Gospel Choir Network", "M. Buthelezi", "Johannesburg", "ZA", "faith", "2026-10-06", 4, "u_loi_26"],
    ["loi_27", "Newtown Theatre Collective", "A. van Heerden", "Johannesburg", "ZA", "theatre", "2026-10-14", 4, "u_loi_27"],
    ["loi_28", "Jozi Summer Festivals", "T. Mokoena", "Johannesburg", "ZA", "festival", "2026-09-30", 6, "u_loi_28"],
    ["loi_29", "Sandton Concert Series", "R. Naidoo", "Johannesburg", "ZA", "music", "2026-10-16", 5, "u_loi_29"],
    ["loi_30", "Nasrec Expo Events", "H. Sithole", "Johannesburg", "ZA", "venue", "2026-10-18", 8, "u_loi_30"],
    ["loi_31", "Joburg Sports Promotions", "D. Fourie", "Johannesburg", "ZA", "sports", "2026-10-22", 3, "u_loi_31"],
    ["loi_32", "FNB Stadium Programming", "P. Ngubane", "Johannesburg", "ZA", "venue", "2026-10-23", 6, "u_loi_32"],
    // — South Africa · Cape Town (8) —
    ["loi_33", "Atlantic Live Co.", "J. de Villiers", "Cape Town", "ZA", "music", "2026-09-27", 8, "u_loi_33"],
    ["loi_34", "Cape Gospel Network", "Dominee W. Adams", "Cape Town", "ZA", "faith", "2026-10-02", 5, "u_loi_34"],
    ["loi_35", "Cape Town Comedy Collective", "G. Fortuin", "Cape Town", "ZA", "comedy", "2026-10-08", 6, "u_loi_35"],
    ["loi_36", "Cape Festival Collective", "A. September", "Cape Town", "ZA", "festival", "2026-10-10", 4, "u_loi_36"],
    ["loi_37", "Bellville Velodrome Programming", "E. Petersen", "Cape Town", "ZA", "venue", "2026-10-17", 7, "u_loi_37"],
    ["loi_38", "Green Point Live", "M. Carolus", "Cape Town", "ZA", "venue", "2026-10-19", 6, "u_loi_38"],
    ["loi_39", "Cape Choir Network", "S. Williams", "Cape Town", "ZA", "faith", "2026-10-21", 3, "u_loi_39"],
    ["loi_40", "Western Cape Jazz Promoters", "B. Jansen", "Cape Town", "ZA", "music", "2026-10-24", 4, "u_loi_40"],
  ];
  const seedLois = db.transaction(() => {
    for (const [id, org, contact, city, market, segment, signedAt, , userId] of LOIS) {
      const seq = Number(id.slice(4));
      db.run(
        "INSERT OR IGNORE INTO loi_promoters (id, org, contact, city, market, segment, signed_at, loi_ref, target_events, promoter_user_id, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        [id, org, contact, city, market, segment, signedAt,
         `LOI-2026-${market}-${String(seq).padStart(3, "0")}`,
         LOIS[seq - 1][7], userId, "ONBOARDED"],
      );
    }
  });
  seedLois();
  console.log(`[migrate] loi_promoters seeded: 40 anchors — 20 ZW (Harare 12 · Bulawayo 8, faith organizers included) + 20 ZA (Joburg 12 · Cape Town 8) (schema v1.9 — G5)`);
}

/* ---- additive migrations (schema v2.1 — P2-S2 resale marketplace + the
 * KE · NG · GH market entries, 2026-11-24) ----
 *
 * Resale is a first-class citizen of the schema, not a bolt-on (the REA
 * ontology note in the runway): resale_listings carries the full listing
 * lifecycle (LISTED → RESERVED → SOLD | CANCELLED), orders gain kind
 * ('SALE' | 'RESALE') + listing_id so a resale purchase is a REAL order on
 * the one money path (same rails, same webhook wall, same recon), and
 * admission_rights.origin gains 'RESALE' — the reissued credential names
 * its provenance, chain_count carries the transfer chain.
 *
 * The events + loi_promoters CHECK rebuilds widen the market set to the
 * five-market map (ZW · ZA · KE · NG · GH) — same FK-off rebuild pattern as
 * schema v1.6/v1.7/v1.8, followed by an explicit foreign_key_check. */
{
  // 1. events: country/market CHECKs gain KE/NG/GH (existing DBs only —
  //    fresh DBs are born with the five-market CHECK in the base DDL above)
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'events'").get() as { sql: string }).sql;
    if (!ddl.includes("'KE'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE events_v21 (
          id TEXT PRIMARY KEY,
          slug TEXT UNIQUE NOT NULL,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          city TEXT NOT NULL,
          country TEXT NOT NULL CHECK (country IN ('ZW','ZA','KE','NG','GH')),
          market TEXT NOT NULL CHECK (market IN ('ZW','ZA','KE','NG','GH')),
          venue TEXT NOT NULL,
          starts_at TEXT NOT NULL,
          organizer TEXT NOT NULL,
          cover TEXT NOT NULL,
          description TEXT NOT NULL,
          currency TEXT NOT NULL,
          transfer_enabled INTEGER NOT NULL DEFAULT 1,
          artist_share_bps INTEGER NOT NULL DEFAULT 0,
          venue_share_bps INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'ON_SALE',
          venue_map_json TEXT
        )`);
        db.exec(`INSERT INTO events_v21 (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, transfer_enabled, artist_share_bps, venue_share_bps, status, venue_map_json)
                 SELECT id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, transfer_enabled, artist_share_bps, venue_share_bps, status, venue_map_json FROM events`);
        db.exec("DROP TABLE events");
        db.exec("ALTER TABLE events_v21 RENAME TO events");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] events market CHECK gains KE/NG/GH (schema v2.1 — the five-market map)");
    }
  }
  // 2. loi_promoters: market CHECK gains KE/NG/GH
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'loi_promoters'").get() as { sql: string }).sql;
    if (!ddl.includes("'KE'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE loi_promoters_v21 (
          id TEXT PRIMARY KEY,
          org TEXT NOT NULL,
          contact TEXT NOT NULL,
          city TEXT NOT NULL,
          market TEXT NOT NULL CHECK (market IN ('ZW','ZA','KE','NG','GH')),
          segment TEXT NOT NULL,
          signed_at TEXT NOT NULL,
          loi_ref TEXT NOT NULL,
          target_events INTEGER NOT NULL DEFAULT 0,
          promoter_user_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ONBOARDED' CHECK (status IN ('ONBOARDED','PENDING','GRADUATED'))
        )`);
        db.exec(`INSERT INTO loi_promoters_v21 SELECT id, org, contact, city, market, segment, signed_at, loi_ref, target_events, promoter_user_id, status FROM loi_promoters`);
        db.exec("DROP TABLE loi_promoters");
        db.exec("ALTER TABLE loi_promoters_v21 RENAME TO loi_promoters");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] loi_promoters market CHECK gains KE/NG/GH (schema v2.1)");
    }
  }
  // 3. admission_rights: origin CHECK gains 'RESALE' (the reissued right)
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'admission_rights'").get() as { sql: string }).sql;
    if (!ddl.includes("'RESALE'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE admission_rights_v21 (
          id TEXT PRIMARY KEY,
          order_id TEXT REFERENCES orders(id),
          event_id TEXT NOT NULL,
          tier_id TEXT NOT NULL,
          holder_seed TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('ACTIVE','REVOKED','CONSUMED','TRANSFERRED')),
          holder_label TEXT NOT NULL,
          chain_count INTEGER NOT NULL DEFAULT 0,
          issued_at TEXT NOT NULL,
          origin TEXT NOT NULL DEFAULT 'ORDER' CHECK (origin IN ('ORDER','COMP','ARTIST','PROMO','HOLDBACK','RESALE'))
        )`);
        db.exec(`INSERT INTO admission_rights_v21 (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin)
                 SELECT id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin FROM admission_rights`);
        db.exec("DROP TABLE admission_rights");
        db.exec("ALTER TABLE admission_rights_v21 RENAME TO admission_rights");
        db.exec("CREATE INDEX IF NOT EXISTS idx_rights_order ON admission_rights (order_id)");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      const fkIssues = db.query("PRAGMA foreign_key_check").all() as unknown[];
      if (fkIssues.length) console.warn("[migrate] foreign_key_check reported", fkIssues.length, "issue(s)");
      console.log("[migrate] admission_rights.origin gains 'RESALE' (schema v2.1 — the reissued credential)");
    }
  }
  // 4. orders: the resale columns (existing DBs; fresh DBs have them in base DDL)
  {
    const orderCols = (db.query("PRAGMA table_info(orders)").all() as { name: string }[]).map((c) => c.name);
    if (!orderCols.includes("kind")) {
      db.exec("ALTER TABLE orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'SALE'");
      console.log("[migrate] orders.kind added (schema v2.1 — resale orders are real orders)");
    }
    if (!orderCols.includes("listing_id")) {
      db.exec("ALTER TABLE orders ADD COLUMN listing_id TEXT");
      console.log("[migrate] orders.listing_id added (schema v2.1)");
    }
  }
  // 5. the resale listing lifecycle table
  db.exec(`
    CREATE TABLE IF NOT EXISTS resale_listings (
      id TEXT PRIMARY KEY,
      right_id TEXT NOT NULL REFERENCES admission_rights(id),
      event_id TEXT NOT NULL REFERENCES events(id),
      tier_id TEXT NOT NULL,
      seller_user_id TEXT NOT NULL,
      seller_device TEXT NOT NULL DEFAULT '',
      ask_minor INTEGER NOT NULL,
      face_minor INTEGER NOT NULL,
      cap_bps INTEGER NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('LISTED','RESERVED','SOLD','CANCELLED')),
      buyer_order_id TEXT,
      buyer_user_id TEXT,
      reserved_until TEXT,
      sold_at TEXT,
      cancel_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_listings_state ON resale_listings (state);
    CREATE INDEX IF NOT EXISTS idx_listings_right ON resale_listings (right_id);
  `);
  // 6. the KE · NG · GH anchors land idempotently on the LIVE database
  //    (registry pattern — no destructive reseed: the GA-replay demo state
  //    and the filed drill evidence stay exactly as they are)
  seedMarketEntries(
    (sql, params) => params ? db.run(sql, params as any[]) : db.run(sql),
    (ident) => `'${ident}'`,
  );
  const keEvents = (db.query("SELECT COUNT(*) AS c FROM events WHERE market IN ('KE','NG','GH')").get() as { c: number }).c;
  const keLois = (db.query("SELECT COUNT(*) AS c FROM loi_promoters WHERE market IN ('KE','NG','GH')").get() as { c: number }).c;
  console.log(`[migrate] P2 market anchors live: ${keEvents} KE/NG/GH events + ${keLois} anchor LOIs + rails mpesa · flutterwave · paystack_ng · momo (schema v2.1 — P2-S3/S4/S5 entries)`);
}

/* ---- additive migrations (schema v2.2 — the P2-S7 lane window: floor
 * rows 23 (group checkout 4–10 with split pay) + 54 (promo codes,
 * discounts), 2026-11-24) ----
 *
 * Group checkout is a first-class order kind ('GROUP'): ONE order, ONE
 * atomic hold over qty 4–10, and per-payer SHARES — each share is its own
 * itemized all-in slice (largest-remainder face split, fees per slice)
 * paid on its OWN rail behind the SAME signed-webhook wall. Promo codes
 * are event-scoped discount instruments with budgets, per-fan limits and
 * an explicit funding party (PROMOTER-funded by default — the promoter
 * authorized the code and nets the discount in settlement; a
 * PLATFORM-funded code posts its make-whole through the new Promo.Funding
 * account, debit-natural, so Platform.Revenue can never go negative).
 */
{
  // 1. orders: kind CHECK gains 'GROUP' (+ promo_code carried for both
  //    single and group orders — the code rides the order, the discount
  //    freezes into the quote at the intent step, pricing happens there)
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'").get() as { sql: string }).sql;
    if (!ddl.includes("'GROUP'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE orders_v22 (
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
          updated_at TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'SALE' CHECK (kind IN ('SALE','RESALE','GROUP')),
          listing_id TEXT,
          promo_code TEXT
        )`);
        db.exec(`INSERT INTO orders_v22 (id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, total_minor, quote_json, created_at, updated_at, kind, listing_id)
                 SELECT id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, total_minor, quote_json, created_at, updated_at, kind, listing_id FROM orders`);
        db.exec("DROP TABLE orders");
        db.exec("ALTER TABLE orders_v22 RENAME TO orders");
        db.exec("CREATE INDEX IF NOT EXISTS idx_orders_state ON orders (state)");
        db.exec("CREATE INDEX IF NOT EXISTS idx_orders_event ON orders (event_id)");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      const fkIssues = db.query("PRAGMA foreign_key_check").all() as unknown[];
      if (fkIssues.length) console.warn("[migrate] foreign_key_check reported", fkIssues.length, "issue(s)");
      console.log("[migrate] orders.kind gains 'GROUP' (schema v2.2 — split-pay group checkout, floor row 23)");
    } else {
      const orderCols = (db.query("PRAGMA table_info(orders)").all() as { name: string }[]).map((c) => c.name);
      if (!orderCols.includes("promo_code")) {
        db.exec("ALTER TABLE orders ADD COLUMN promo_code TEXT");
        console.log("[migrate] orders.promo_code added (schema v2.2)");
      }
    }
  }
  // 2. intents: the group share linkage (a share's intent is its own
  //    idempotency scope: idem:{order}:share:{share}:{rail})
  {
    const intentCols = (db.query("PRAGMA table_info(intents)").all() as { name: string }[]).map((c) => c.name);
    if (!intentCols.includes("share_id")) {
      db.exec("ALTER TABLE intents ADD COLUMN share_id TEXT");
      console.log("[migrate] intents.share_id added (schema v2.2)");
    }
  }
  // 3. the promo instruments + their redemption ledger-of-record
  db.exec(`
    CREATE TABLE IF NOT EXISTS promo_codes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      event_id TEXT NOT NULL REFERENCES events(id),
      kind TEXT NOT NULL CHECK (kind IN ('PERCENT','FIXED_MINOR')),
      value INTEGER NOT NULL,
      funded_by TEXT NOT NULL DEFAULT 'PROMOTER' CHECK (funded_by IN ('PROMOTER','PLATFORM')),
      max_redemptions INTEGER NOT NULL,
      per_fan_limit INTEGER NOT NULL DEFAULT 1,
      min_qty INTEGER NOT NULL DEFAULT 1,
      valid_from TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_promo_codes_event ON promo_codes (event_id);
    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id TEXT PRIMARY KEY,
      promo_id TEXT NOT NULL REFERENCES promo_codes(id),
      order_id TEXT NOT NULL REFERENCES orders(id),
      payment_id TEXT,
      fan_key TEXT NOT NULL,
      device_token TEXT NOT NULL DEFAULT '',
      discount_minor INTEGER NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('PENDING','REDEEMED','REFUNDED','RELEASED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_redemptions_order ON promo_redemptions (order_id);
    CREATE INDEX IF NOT EXISTS idx_redemptions_promo ON promo_redemptions (promo_id);
    CREATE INDEX IF NOT EXISTS idx_redemptions_fan ON promo_redemptions (promo_id, fan_key);
  `);
  // 4. the group-share lifecycle + the share→right issuance mapping
  db.exec(`
    CREATE TABLE IF NOT EXISTS group_shares (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      event_id TEXT NOT NULL,
      tier_id TEXT NOT NULL,
      share_index INTEGER NOT NULL,
      tickets INTEGER NOT NULL,
      payer_label TEXT NOT NULL,
      payer_user_id TEXT,
      payer_device TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL CHECK (state IN ('PENDING','PAYING','CAPTURED','RELEASED','REFUNDED')),
      rail TEXT,
      intent_id TEXT,
      amount_minor INTEGER,
      quote_json TEXT,
      claim_token TEXT NOT NULL,
      paid_at TEXT,
      refunded_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shares_order ON group_shares (order_id);
    CREATE INDEX IF NOT EXISTS idx_shares_state ON group_shares (state);
    CREATE INDEX IF NOT EXISTS idx_shares_intent ON group_shares (intent_id);
    CREATE TABLE IF NOT EXISTS group_share_rights (
      share_id TEXT NOT NULL REFERENCES group_shares(id),
      right_id TEXT NOT NULL REFERENCES admission_rights(id),
      PRIMARY KEY (share_id, right_id)
    );
  `);
  console.log("[migrate] schema v2.2 live: promo codes + redemptions · group shares + share-right mapping (floor rows 54 + 23)");
}

/* ---- additive migrations (schema v2.3 — amendments 01 + 02, 2026-11-23) ----
 *
 * Amendment 01 (founder-pending, platform/ops/blueprint-amendments/): the
 * partner & platform API program — partner API keys with per-key rate limits
 * and a usage log; outbound webhook subscriptions + delivery log + a
 * first-party sink. The MCP surface (amendment 01 §2.4) is stateless — no
 * tables. Amendment 02 (founder-pending): corporate client accounts +
 * corporate invoice orders — a CORPORATE order kind on the ONE state machine
 * (seats held on NET terms, settled through the invoice rail behind the same
 * verified-capture wall as every channel), with claim-code delivery on
 * settlement through the existing claim bridge.
 */
{
  db.exec(`
    CREATE TABLE IF NOT EXISTS partner_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      scopes TEXT NOT NULL DEFAULT 'discovery',
      rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
      calls_total INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      revoked_at TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS partner_key_calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key_id TEXT NOT NULL REFERENCES partner_keys(id),
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pkcalls_key ON partner_key_calls (key_id, id);
    CREATE TABLE IF NOT EXISTS webhook_subscriptions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      secret TEXT NOT NULL,
      events TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id TEXT PRIMARY KEY,
      subscription_id TEXT NOT NULL REFERENCES webhook_subscriptions(id),
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      signature TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PENDING','DELIVERED','FAILED','SKIPPED')),
      response_code INTEGER,
      attempts INTEGER NOT NULL DEFAULT 1,
      error TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_whdel_sub ON webhook_deliveries (subscription_id, id);
    CREATE TABLE IF NOT EXISTS webhook_sink_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      headers_json TEXT NOT NULL,
      body_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('ZW','ZA','KE','NG','GH')),
      segment TEXT NOT NULL DEFAULT 'CORPORATE',
      account_manager TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('ACTIVE','PROSPECT')) DEFAULT 'ACTIVE',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS corporate_orders (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      client_id TEXT NOT NULL REFERENCES clients(id),
      event_id TEXT NOT NULL,
      tier_id TEXT NOT NULL,
      qty INTEGER NOT NULL,
      invoice_number TEXT NOT NULL UNIQUE,
      po_number TEXT,
      terms_days INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      ccy TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('INVOICED','SETTLED','CANCELLED','VOID')),
      bank_reference TEXT,
      settled_at TEXT,
      cancelled_at TEXT,
      claim_code TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_corders_client ON corporate_orders (client_id);
    CREATE INDEX IF NOT EXISTS idx_corders_status ON corporate_orders (status);
    CREATE TABLE IF NOT EXISTS client_notes (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id),
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cnotes_client ON client_notes (client_id);
  `);
  // 1. orders.kind gains 'CORPORATE' (the v2.2 GROUP rebuild discipline)
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'").get() as { sql: string }).sql;
    if (!ddl.includes("'CORPORATE'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const orderIdx = (db.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'orders' AND sql IS NOT NULL").all() as { sql: string }[]).map((r) => r.sql);
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE orders_v23 (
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
          updated_at TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'SALE' CHECK (kind IN ('SALE','RESALE','GROUP','CORPORATE')),
          listing_id TEXT,
          promo_code TEXT
        )`);
        db.exec(`INSERT INTO orders_v23 (id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, total_minor, quote_json, created_at, updated_at, kind, listing_id, promo_code)
                 SELECT id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, total_minor, quote_json, created_at, updated_at, kind, listing_id, promo_code FROM orders`);
        db.exec("DROP TABLE orders");
        db.exec("ALTER TABLE orders_v23 RENAME TO orders");
        for (const idxSql of orderIdx) db.exec(idxSql);
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] orders.kind gains 'CORPORATE' (schema v2.3 — amendment 02, corporate invoice orders)");
    }
  }
  // 2. pass_claims.channel gains 'corporate' — settled corporate invoices
  //    deliver through the SAME claim bridge (coordinator redeems with the
  //    client's contact phone)
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pass_claims'").get() as { sql: string }).sql;
    if (!ddl.includes("'corporate'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const claimIdx = (db.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'pass_claims' AND sql IS NOT NULL").all() as { sql: string }[]).map((r) => r.sql);
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE pass_claims_v23 (
          code TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          channel TEXT NOT NULL CHECK (channel IN ('whatsapp','ussd','corporate')),
          phone TEXT NOT NULL,
          state TEXT NOT NULL CHECK (state IN ('OPEN','CLAIMED')),
          claimed_by TEXT,
          created_at TEXT NOT NULL,
          claimed_at TEXT
        )`);
        db.exec("INSERT INTO pass_claims_v23 (code, order_id, channel, phone, state, claimed_by, created_at, claimed_at) SELECT code, order_id, channel, phone, state, claimed_by, created_at, claimed_at FROM pass_claims");
        db.exec("DROP TABLE pass_claims");
        db.exec("ALTER TABLE pass_claims_v23 RENAME TO pass_claims");
        for (const idxSql of claimIdx) db.exec(idxSql);
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] pass_claims.channel gains 'corporate' (schema v2.3 — amendment 02)");
    }
  }
  // 3. v2.4 (corporate AR depth): the itemized all-in quote is PERSISTED on
  //    the invoice row at issue — the breakdown is evidence (an invoice
  //    document must never be recomputed from a possibly-moved tier price).
  //    client_notes is the relationship record (CREATE IF NOT EXISTS above).
  {
    const cols = db.query("PRAGMA table_info(corporate_orders)").all() as { name: string }[];
    if (!cols.some((c) => c.name === "quote_json")) {
      db.run("ALTER TABLE corporate_orders ADD COLUMN quote_json TEXT");
      console.log("[migrate] corporate_orders gains quote_json (schema v2.4 — the itemized all-in breakdown persisted at issue)");
    }
  }
  console.log("[migrate] schema v2.4 live: partner keys + usage log · webhook subscriptions + deliveries + sink · clients + corporate_orders (quote_json) + client_notes (amendments 01 + 02, founder sign-off pending)");
}

/* ---- additive migration (schema v2.5 — Step 2 of 4, the runway surface,
 * 2026-11-23) ----
 *
 * The runway decision log: append-only, latest entry per decision_id is the
 * answer of record. The registry itself is code (runway.ts, mirroring
 * platform/ops/phase0-runway.md); only the founder's recorded decisions are
 * data.
 */
{
  db.exec(`
    CREATE TABLE IF NOT EXISTS runway_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      decision_id TEXT NOT NULL,
      choice TEXT NOT NULL CHECK (choice IN ('APPROVED','REJECTED','DEFERRED')),
      note TEXT,
      decided_by TEXT NOT NULL,
      decided_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rundec ON runway_decisions (decision_id, id);
  `);
  console.log("[migrate] schema v2.5 live: the runway decision log (Step 2 of 4 — phase/next-steps surface, append-only, latest wins)");
}

/* ---- additive migration (schema v2.6 — Step 4 of 4, the W4 artifact
 * machinery, 2026-11-24) ----
 *
 * The artifact run log: append-only, one row per one-click generation. Each
 * run FILES a dated report under platform/ops/reports/ (Rule R7 evidence —
 * dated filenames, later runs never overwrite earlier ones) and records the
 * verdict honestly: a RED pack (invariant/recon failure) is filed RED and
 * surfaced RED, never silently green. The four families: A-W4 baseline
 * export, A-W7-8 promotion checklists, A-W9-10 credential handoff + recon
 * dry run, A-W13 master gate pack.
 */
{
  db.exec(`
    CREATE TABLE IF NOT EXISTS artifact_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      artifact_id TEXT NOT NULL,
      verdict TEXT NOT NULL CHECK (verdict IN ('GREEN','RED')),
      summary TEXT NOT NULL,
      trigger_label TEXT NOT NULL,
      file TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      generated_by TEXT NOT NULL,
      generated_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_artrun ON artifact_runs (artifact_id, id);
  `);
  console.log("[migrate] schema v2.6 live: the artifact run log (Step 4 of 4 — one-click, evidence-filing generation for the four dated families)");
}

/* ---- additive migration (schema v2.7 — floor row 8, seat-level pick,
 * 2026-11-24) ----
 *
 * The seats table: one row per physical seat on a SEATED tier (the venue_map
 * flag `seat_level: true` derives them). tier.remaining stays the single
 * guarded counter (the money-side invariant is unchanged); the seats are the
 * per-seat display layer of that same inventory, and FREE seats == remaining
 * is the conservation law seats.ts asserts everywhere it can drift. `ref`
 * names the owning entity: a hold id while HELD, an admission-right id once
 * SOLD. admission_rights gains seat_label (the pass carries its seat);
 * orders gains seat_ids_json (the fan's explicit picks, bound at the atomic
 * hold — never before).
 */
{
  db.exec(`
    CREATE TABLE IF NOT EXISTS seats (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id),
      tier_id TEXT NOT NULL REFERENCES tiers(id),
      section TEXT NOT NULL,
      row_label TEXT NOT NULL,
      seat_num INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'FREE' CHECK (status IN ('FREE','HELD','SOLD')),
      ref TEXT,
      UNIQUE (event_id, section, row_label, seat_num)
    );
    CREATE INDEX IF NOT EXISTS idx_seats_tier ON seats (tier_id, status);
    CREATE INDEX IF NOT EXISTS idx_seats_ref ON seats (ref);
  `);
  const rightsCols = db.query("PRAGMA table_info(admission_rights)").all() as { name: string }[];
  if (!rightsCols.some((c) => c.name === "seat_label")) {
    db.run("ALTER TABLE admission_rights ADD COLUMN seat_label TEXT");
    console.log("[migrate] admission_rights gains seat_label (schema v2.7 — the rotating pass carries its seat)");
  }
  const orderCols = db.query("PRAGMA table_info(orders)").all() as { name: string }[];
  if (!orderCols.some((c) => c.name === "seat_ids_json")) {
    db.run("ALTER TABLE orders ADD COLUMN seat_ids_json TEXT");
    console.log("[migrate] orders gains seat_ids_json (schema v2.7 — the fan's explicit picks, bound at the hold)");
  }
  console.log("[migrate] schema v2.7 live: seats + seat-carrying rights (row 8 — interactive seat maps, seat-level selection)");
}

/* ---- additive migration (schema v2.8 — floor row 30, wallet passes
 * web-first, 2026-11-24) ----
 *
 * The Apple pass-update web-service registration table: which device holds
 * which pass (serial == admission right id), its push token, and when it
 * registered — the row behind POST/GET/DELETE /api/wallet/v1/devices/…
 * (the real Apple Wallet contract). Purely operational state, never
 * financial — deliberately NOT ledger events (R3). */
{
  db.exec(`
    CREATE TABLE IF NOT EXISTS wallet_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL,
      pass_type_id TEXT NOT NULL,
      right_id TEXT NOT NULL,
      push_token TEXT,
      registered_at TEXT NOT NULL,
      UNIQUE (device_id, right_id)
    );
  `);
  console.log("[migrate] schema v2.8 live: wallet_registrations (row 30 — wallet passes web-first, the Apple web-service contract)");
}

/* ---- additive migration (schema v2.9 — R4 fan accounts, facts E13/E17/E18,
 * TH-REA-GAP-CLOSURE-R2-R8-01, 2026-11-25) ----
 *
 * REAL authenticated fan sessions replace the demo-token posture on the fan
 * surface (the seeded demo-fan bearer stays for back-of-house demos — every
 * existing engine endpoint now also accepts a session token, see auth.ts):
 *
 *  - sessions: opaque bearer tokens, stored ONLY as sha256(token_hash) — a
 *    leaked DB row is not a leaked session; 30-day expiry; revoked_at kills
 *    a session without touching the fan;
 *  - users.password_hash: Bun.password (argon2id) hashes for real fans; NULL
 *    for the seeded demo cast (they never password-login);
 *  - favorites + alerts: the account surface (facts E13/E17 — favorites,
 *    ticket alerts, onsale reminders, watchlist), unique per (fan, event);
 *  - pass_claims gains the TRANSFER lane (fact E18 — ticket transfer): rows
 *    bound to a single admission RIGHT (right_id), minted by the right's
 *    owner (from_user_id) with an honest TTL (expires_at), redeemed by the
 *    claiming fan — reusing the existing claim bridge + machinery (same
 *    table, same code shape, channel 'transfer', state 'EXPIRED' names the
 *    TTL lapse; the right returns to the owner, per the resale sweep
 *    pattern). Existing columns/rows are untouched (kind 'ORDER' backfills
 *    every pre-existing row). */
{
  // 1. users gains the password hash column (additive; demo cast stays NULL)
  {
    const cols = db.query("PRAGMA table_info(users)").all() as { name: string }[];
    if (!cols.some((c) => c.name === "password_hash")) {
      db.run("ALTER TABLE users ADD COLUMN password_hash TEXT");
      console.log("[migrate] users gains password_hash (schema v2.9 — R4 real fan accounts)");
    }
  }
  // 2. sessions, favorites, alerts — new tables, nothing existing renamed
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

    CREATE TABLE IF NOT EXISTS favorites (
      user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT NOT NULL REFERENCES events(id),
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      event_id TEXT NOT NULL REFERENCES events(id),
      kind TEXT NOT NULL CHECK (kind IN ('ALERT','REMINDER','WATCHLIST')),
      created_at TEXT NOT NULL,
      UNIQUE (user_id, event_id, kind)
    );
  `);
  // 3. pass_claims gains the transfer lane — same recreate pattern the
  //    'corporate' channel used (schema v2.3): widen the channel/state
  //    CHECKs, carry the new columns, keep every existing row + index.
  {
    const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pass_claims'").get() as { sql: string }).sql;
    if (!ddl.includes("'transfer'")) {
      db.exec("PRAGMA foreign_keys = OFF");
      const claimIdx = (db.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'pass_claims' AND sql IS NOT NULL").all() as { sql: string }[]).map((r) => r.sql);
      const rebuild = db.transaction(() => {
        db.exec(`CREATE TABLE pass_claims_v29 (
          code TEXT PRIMARY KEY,
          order_id TEXT NOT NULL,
          channel TEXT NOT NULL CHECK (channel IN ('whatsapp','ussd','corporate','transfer')),
          phone TEXT NOT NULL,
          state TEXT NOT NULL CHECK (state IN ('OPEN','CLAIMED','EXPIRED')),
          claimed_by TEXT,
          created_at TEXT NOT NULL,
          claimed_at TEXT,
          kind TEXT NOT NULL DEFAULT 'ORDER' CHECK (kind IN ('ORDER','TRANSFER')),
          right_id TEXT,
          from_user_id TEXT,
          expires_at TEXT
        )`);
        db.exec(`INSERT INTO pass_claims_v29 (code, order_id, channel, phone, state, claimed_by, created_at, claimed_at, kind)
                 SELECT code, order_id, channel, phone, state, claimed_by, created_at, claimed_at, 'ORDER' FROM pass_claims`);
        db.exec("DROP TABLE pass_claims");
        db.exec("ALTER TABLE pass_claims_v29 RENAME TO pass_claims");
        for (const idxSql of claimIdx) db.exec(idxSql);
        db.exec("CREATE INDEX IF NOT EXISTS idx_claims_right ON pass_claims (right_id)");
      });
      rebuild();
      db.exec("PRAGMA foreign_keys = ON");
      console.log("[migrate] pass_claims gains the transfer lane (schema v2.9 — fact E18: right-bound claim codes with TTL)");
    }
  }
  console.log("[migrate] schema v2.9 live: sessions + favorites + alerts + users.password_hash + transfer claims (R4 — real fan accounts)");
}

/* ---- additive migration (schema v2.10 — R5 commerce + seller readiness,
 * facts E15/E16 + E14, TH-REA-GAP-CLOSURE-R2-R8-01, 2026-11-25) ----
 *
 * Four families, all NEW tables (nothing existing renamed or widened — the
 * v2.2+ additive discipline):
 *
 *  - gift_cards + gift_card_txn (fact E15): a REAL liability instrument —
 *    the card row is the liability-of-record (balance_minor is what the
 *    platform owes the holder); every movement is an append-only txn row
 *    (ISSUE/REDEEM/ADJUST) plus a balanced posting on the REA journal
 *    (Dr Sandbox.Cash / Cr GiftCard.Liability at issue; the compensating
 *    direction at redeem — commerce.ts postGiftCardJournal mirrors
 *    ledger.ts appendEvent exactly: event_key dedup, Σdr == Σcr, immutable).
 *    state: ACTIVE → REDEEMED (balance hits 0) | EXPIRED (window lapsed —
 *    unredeemed balance stays on the liability honestly, D-R4: no external
 *    transactions, refunds are admin territory).
 *
 *  - vip_packages + vip_reservations (fact E16): REAL inventory-backed
 *    packages (kind MEET_GREET/SPECIAL_ACCESS/HOSPITALITY/PRIORITY) with a
 *    guarded qty_remaining counter; a reservation holds ONE package with a
 *    10-minute TTL (vip_reservations — the existing holds table is
 *    order-locked UNIQUE and tier-bound, so the VIP hold gets its own table
 *    with the same TTL-release sweep discipline, run lazily on every read).
 *
 *  - seller_profiles (fact E14): payout-readiness state for the sell
 *    surface. SENSITIVE by design: bank account + tax reference are stored
 *    ONLY masked (last 4); the classic two-deposit challenge carries the two
 *    sandbox micro-amounts + attempt counter + lockout cooldown. Payout
 *    EXECUTION stays out of scope (admin settle authority, amendment 02). */
{
  db.exec(`
    CREATE TABLE IF NOT EXISTS gift_cards (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      initial_minor INTEGER NOT NULL,
      balance_minor INTEGER NOT NULL,
      ccy TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE','REDEEMED','EXPIRED')),
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      event_id TEXT REFERENCES events(id),
      purchaser_user_id TEXT NOT NULL REFERENCES users(id),
      recipient_label TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_gift_cards_purchaser ON gift_cards (purchaser_user_id);
    CREATE INDEX IF NOT EXISTS idx_gift_cards_state ON gift_cards (state);
    CREATE TABLE IF NOT EXISTS gift_card_txn (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL REFERENCES gift_cards(id),
      kind TEXT NOT NULL CHECK (kind IN ('ISSUE','REDEEM','ADJUST')),
      amount_minor INTEGER NOT NULL,
      order_id TEXT,
      created_at TEXT NOT NULL,
      note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_gift_card_txn_card ON gift_card_txn (card_id, created_at);

    CREATE TABLE IF NOT EXISTS vip_packages (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id),
      kind TEXT NOT NULL CHECK (kind IN ('MEET_GREET','SPECIAL_ACCESS','HOSPITALITY','PRIORITY')),
      name TEXT NOT NULL,
      perks_json TEXT NOT NULL,
      price_minor INTEGER NOT NULL,
      ccy TEXT NOT NULL,
      qty_total INTEGER NOT NULL,
      qty_remaining INTEGER NOT NULL,
      transferable INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vip_packages_event ON vip_packages (event_id);
    CREATE TABLE IF NOT EXISTS vip_reservations (
      id TEXT PRIMARY KEY,
      package_id TEXT NOT NULL REFERENCES vip_packages(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE','CONVERTED','EXPIRED','CANCELLED')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vip_reservations_package ON vip_reservations (package_id, state);
    CREATE INDEX IF NOT EXISTS idx_vip_reservations_user ON vip_reservations (user_id);

    CREATE TABLE IF NOT EXISTS seller_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      display_name TEXT NOT NULL DEFAULT '',
      tax_status TEXT NOT NULL DEFAULT 'UNDECLARED' CHECK (tax_status IN ('UNDECLARED','DECLARED')),
      tax_reference_masked TEXT,
      payout_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (payout_status IN ('NOT_STARTED','PENDING_VERIFY','VERIFIED')),
      bank_name TEXT,
      account_masked TEXT,
      deposit_verify_state TEXT NOT NULL DEFAULT 'NONE' CHECK (deposit_verify_state IN ('NONE','PENDING','VERIFIED','FAILED_LOCKED')),
      deposit_amount1_minor INTEGER,
      deposit_amount2_minor INTEGER,
      verify_attempts INTEGER NOT NULL DEFAULT 0,
      verify_requested_at TEXT,
      verify_locked_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  console.log("[migrate] schema v2.10 live: gift cards (liability + txn journal) · vip packages + reservations (TTL holds) · seller payout-readiness profiles (masked bank + two-deposit challenge) (R5 — commerce + seller readiness)");
}

/* ---- additive migration (schema v2.11 — R8/E19, TM1-class branded client
 * portals, TH-REA-GAP-CLOSURE-R2-R8-01, 2026-11-25) ----
 *
 * The Account-Manager-class per-client portal (E19: "per-team/venue/theatre
 * branded site … purchase, upgrade, manage tickets; view and pay invoices")
 * on the EXISTING machinery — clients + corporate_orders + client_notes on
 * the one state machine; no parallel ledger, no new customer database:
 *
 *  - clients gains portal_code_hash / portal_code_expires / brand_accent:
 *    the out-of-band portal access code is stored ONLY as sha256(normalized
 *    code) (a leaked DB row is not a leaked code), with an epoch-ms expiry;
 *    revoke = clear both. brand_accent is the client's chosen accent hex —
 *    pure presentation, never money state;
 *  - portal_sessions: opaque 32-byte portal bearer tokens, stored ONLY as
 *    sha256(token_hash) — the sessions-table pattern, but scoped to a
 *    CLIENT, not a user: a portal session is never an AuthUser (the RBAC
 *    cast is untouched — every portal route authenticates in-handler, and
 *    a portal token on a staff/admin route resolves to no user → the
 *    existing matrix answers 403). 30-day expiry; revoked_at kills it.
 *
 * Settle authority stays exactly where amendment 02 put it (admin + written
 * bank reference): the portal may VIEW invoices and REQUEST settlement via a
 * client note — never execute it. */
{
  // 1. clients gains the portal code + brand columns (additive, all NULLable)
  {
    const cols = db.query("PRAGMA table_info(clients)").all() as { name: string }[];
    if (!cols.some((c) => c.name === "portal_code_hash")) {
      db.run("ALTER TABLE clients ADD COLUMN portal_code_hash TEXT");
      console.log("[migrate] clients gains portal_code_hash (schema v2.11 — R8 branded client portals)");
    }
    if (!cols.some((c) => c.name === "portal_code_expires")) {
      db.run("ALTER TABLE clients ADD COLUMN portal_code_expires INTEGER");
    }
    if (!cols.some((c) => c.name === "brand_accent")) {
      db.run("ALTER TABLE clients ADD COLUMN brand_accent TEXT");
    }
  }
  // 2. portal_sessions — new table, nothing existing renamed
  db.exec(`
    CREATE TABLE IF NOT EXISTS portal_sessions (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id),
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_portal_sessions_client ON portal_sessions (client_id);
  `);
  console.log("[migrate] schema v2.11 live: portal_sessions (client-scoped hashed bearers) + clients portal-code/brand columns (R8 — branded client portals, E19)");
}

/* TH-OSS-INTEGRATION-01-R2 W0 — schema v2.12: webhook_deliveries.status gains
 * 'SKIPPED'. The provider-mode seam (engine-core/src/provider-mode.ts) gates
 * the ONLY outbound fetch in the engine (partners.ts emitPartnerEvent): in
 * `disabled` mode a delivery is RECORDED as SKIPPED and never thrown —
 * fail-closed and debuggable (the partner console shows exactly what would
 * have fired, payload + signature included). The column SHAPE is unchanged;
 * only the CHECK constraint widens, so the rebuild is a pure row copy. */
{
  const ddl = (db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'webhook_deliveries'").get() as { sql: string }).sql;
  if (!ddl.includes("'SKIPPED'")) {
    db.exec("PRAGMA foreign_keys = OFF");
    const whdelIdx = (db.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'webhook_deliveries' AND sql IS NOT NULL").all() as { sql: string }[]).map((r) => r.sql);
    const rebuild = db.transaction(() => {
      db.exec(`CREATE TABLE webhook_deliveries_v212 (
        id TEXT PRIMARY KEY,
        subscription_id TEXT NOT NULL REFERENCES webhook_subscriptions(id),
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        signature TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('PENDING','DELIVERED','FAILED','SKIPPED')),
        response_code INTEGER,
        attempts INTEGER NOT NULL DEFAULT 1,
        error TEXT,
        created_at TEXT NOT NULL
      )`);
      db.exec(`INSERT INTO webhook_deliveries_v212 (id, subscription_id, event_type, payload_json, signature, status, response_code, attempts, error, created_at)
               SELECT id, subscription_id, event_type, payload_json, signature, status, response_code, attempts, error, created_at FROM webhook_deliveries`);
      db.exec("DROP TABLE webhook_deliveries");
      db.exec("ALTER TABLE webhook_deliveries_v212 RENAME TO webhook_deliveries");
      for (const idxSql of whdelIdx) db.exec(idxSql);
    });
    rebuild();
    db.exec("PRAGMA foreign_keys = ON");
    console.log("[migrate] webhook_deliveries.status gains 'SKIPPED' (schema v2.12 — TH-OSS W0 provider-mode seam: disabled-mode emits are recorded, never thrown)");
  }
}

/* ---- schema v3.0 — catalog R2 (TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-a) ----
 * The bounded upstream registry (catalog/schema.ts): 14 import/CRM/staging
 * tables ADJACENT to the commerce model — imports write ZERO rows into
 * events, tiers, zones, orders, holds, clients; linkage to commerce happens
 * only at authorized creation sites (promoter self-service, admin accept).
 * The publication axis (catalog/publication.ts) adds events.publication_status
 * ('PUBLISHED'|'UNPUBLISHED'|'STAGED', fail-closed) + published_at, and runs
 * the directive §7.2 zero-delisting compatibility backfill (non-DRILL →
 * PUBLISHED, DRILL → UNPUBLISHED, presence-guarded on NULL). The sale axis
 * (events.status) is untouched. Both are idempotent + additive: safe on the
 * live engine DB, a fresh empty one, and every `bun --hot` reload. */
ensureCatalogSchema();
ensureCatalogPublication();

/* ---- schema v3.1 — discovery R3 (TH-DISCOVERY-RELEVANCE-MAP-01-R3) ----
 * The lifecycle/geo/media axes on `events` + the media-registry and
 * series-follow tables. ALL additive and presence-guarded (idempotent on the
 * live DB, a fresh DB, and every hot reload); every new column stays NULLable
 * so unknown values REMAIN unknown (directive §3.2/§6: never default an
 * unknown field to a fake value):
 *   ends_at             — explicit verified end (multi-day stays active)
 *   timezone_iana       — event-local zone (classification never uses the
 *                         viewer's browser locale)
 *   date_precision      — FULL|DAY|MONTH|YEAR|UNKNOWN (UNKNOWN + NULL start
 *                         ⇒ DATE_NOT_ANNOUNCED, never an invented date)
 *   admission_kind      — PAID|FREE_REGISTRATION|FREE_ENTRY|DONATION|MIXED|UNKNOWN
 *   announced_at        — verified announcement instant (ranking input only)
 *   cancelled_at        — cancellation instant (CANCELLED stays its own state)
 *   latitude/longitude/geo_precision — VENUE points only when verified;
 *                         APPROX_CITY rows carry the city reference point
 *                         label, never a fabricated precise pin
 *   completion_verified — historical date + verified completion ⇒ FINISHED;
 *                         without it rows route to the review queue
 *   series_external_id  — stable link to the registry EVT-* series so the
 *                         Finished archive can offer "follow series" and the
 *                         next verified edition without inventing dates. */
function ensureDiscoveryColumns(): void {
  const cols = new Set((db.query("PRAGMA table_info(events)").all() as { name: string }[]).map((c) => c.name));
  const ADD: [string, string][] = [
    ["ends_at", "TEXT"],
    ["timezone_iana", "TEXT"],
    ["date_precision", "TEXT CHECK (date_precision IN ('FULL','DAY','MONTH','YEAR','UNKNOWN'))"],
    ["admission_kind", "TEXT CHECK (admission_kind IN ('PAID','FREE_REGISTRATION','FREE_ENTRY','DONATION','MIXED','UNKNOWN'))"],
    ["announced_at", "TEXT"],
    ["cancelled_at", "TEXT"],
    ["latitude", "REAL"],
    ["longitude", "REAL"],
    ["geo_precision", "TEXT CHECK (geo_precision IN ('VENUE','APPROX_CITY','UNKNOWN'))"],
    ["completion_verified", "INTEGER"],
    ["series_external_id", "TEXT"],
  ];
  const added: string[] = [];
  for (const [name, ddl] of ADD) {
    if (cols.has(name)) continue;
    db.exec(`ALTER TABLE events ADD COLUMN ${name} ${ddl}`);
    added.push(name);
  }
  /* The §8.4 media manifest — the only path by which an image may render as
   * an event's public artwork (fail-closed selection in discovery/media.ts). */
  db.exec(MEDIA_ASSETS_DDL);
  /* Follow-event-series (directive §5.3 "Follow event series / Notify me
   * when dates are announced", consent-scoped): fan accounts opt in per
   * series; nothing is ever contacted automatically. */
  db.exec(`CREATE TABLE IF NOT EXISTS series_follows (
    id TEXT PRIMARY KEY,
    series_external_id TEXT NOT NULL,
    fan_user_id TEXT NOT NULL,
    created_at TEXT,
    UNIQUE (series_external_id, fan_user_id)
  )`);
  if (added.length > 0) {
    console.log(`[migrate] events gained discovery-R3 columns (schema v3.1): ${added.join(", ")}`);
  }
}
ensureDiscoveryColumns();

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
