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
  admitted_at TEXT,
  lottery_key REAL
);

/* S3 (floor view 28, row "Holds, allocations & comp blocks"): promoter/artist
 * holdback pools, removed from the saleable inventory by a guarded move.
 * A row's live pool is qty - released (releases return seats to saleable).
 * Comp ISSUANCE from these pools is S7 (door lists + comps); S3 delivers the
 * inventory-side model + the conservation invariant it must satisfy. */
CREATE TABLE IF NOT EXISTS allocations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL REFERENCES tiers(id),
  kind TEXT NOT NULL CHECK (kind IN ('COMP','ARTIST','PROMO','HOLDBACK')),
  qty INTEGER NOT NULL,
  released INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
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

/** Standing inventory-conservation invariant (S3): for every tier,
 * capacity == remaining (saleable) + allocated (live comp/holdback pools)
 * + sold (holds CONSUMED by completed sales) + held (ACTIVE holds — seats
 * taken from saleable but not yet paid) — EXACTLY, or drift exists. */
export function inventoryIntegrity(): {
  tiers_checked: number;
  violations: { tier_id: string; name: string; capacity: number; expected: number; remaining: number; allocated: number; sold: number; held: number }[];
} {
  const soldByTier = new Map<string, number>();
  for (const r of db.query("SELECT tier_id, COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'CONSUMED' GROUP BY tier_id").all() as { tier_id: string; q: number }[]) soldByTier.set(r.tier_id, r.q);
  const heldByTier = new Map<string, number>();
  for (const r of db.query("SELECT tier_id, COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'ACTIVE' GROUP BY tier_id").all() as { tier_id: string; q: number }[]) heldByTier.set(r.tier_id, r.q);
  const allocByTier = new Map<string, number>();
  for (const r of db.query("SELECT tier_id, COALESCE(SUM(qty - released),0) AS q FROM allocations GROUP BY tier_id").all() as { tier_id: string; q: number }[]) allocByTier.set(r.tier_id, r.q);
  const tiers = db.query("SELECT id, name, remaining, capacity FROM tiers").all() as { id: string; name: string; remaining: number; capacity: number | null }[];
  const violations = tiers
    .filter((t) => t.capacity == null || t.capacity !== t.remaining + (allocByTier.get(t.id) ?? 0) + (soldByTier.get(t.id) ?? 0) + (heldByTier.get(t.id) ?? 0))
    .map((t) => ({
      tier_id: t.id, name: t.name, capacity: t.capacity ?? -1,
      expected: t.remaining + (allocByTier.get(t.id) ?? 0) + (soldByTier.get(t.id) ?? 0) + (heldByTier.get(t.id) ?? 0),
      remaining: t.remaining, allocated: allocByTier.get(t.id) ?? 0, sold: soldByTier.get(t.id) ?? 0, held: heldByTier.get(t.id) ?? 0,
    }));
  return { tiers_checked: tiers.length, violations };
}
