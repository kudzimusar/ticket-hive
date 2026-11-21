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

CREATE TABLE IF NOT EXISTS admission_rights (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  event_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  holder_seed TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','REVOKED','CONSUMED','TRANSFERRED')),
  holder_label TEXT NOT NULL,
  chain_count INTEGER NOT NULL DEFAULT 0,
  issued_at TEXT NOT NULL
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
  scanned_at TEXT NOT NULL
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
  admitted_at TEXT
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
