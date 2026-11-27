/**
 * TicketHive engine-core — catalogue registry backup/restore.
 * TH-CATALOG-INGEST-UX-01-LR02 task 5 (importer durability).
 *
 * WHAT: deterministic, privacy-aware snapshot of the catalogue research
 * registry to a single .jsonl.gz bundle, plus restore/verify modes.
 *
 * BOUNDARIES (binding):
 *  - NEVER touches events/tiers/orders/holds/sessions/users — commerce and
 *    the financial surface are the PostgreSQL ledger's authority (Rule R3)
 *    and are not part of this backup.
 *  - The submission tables (public_submissions etc.) carry submitters' PII
 *    and hashed tokens — deliberately EXCLUDED; their custody runs under
 *    the submissions privacy posture, and a full-engine backup is a
 *    filesystem snapshot of data/, not this tool.
 *  - Backups carry private research evidence (crm_contacts channels, crm_
 *    outreach notes). Store them under data/catalog-backups/ (gitignored,
 *    0600) and never commit them to the public repository.
 *
 * Usage (from mini-services/engine-core/):
 *   TH_DB_PATH=data/engine.db bun scripts/catalog-backup.ts backup  [path]
 *   TH_DB_PATH=data/engine.db bun scripts/catalog-backup.ts restore <path>
 *   TH_DB_PATH=data/engine.db bun scripts/catalog-backup.ts verify <path>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { Database } from "bun:sqlite";

const DB = process.env.TH_DB_PATH ?? "data/engine.db";

/* The registry surface — exactly the tables the importer owns. */
const REGISTRY_TABLES = [
  "catalog_import_runs",
  "catalog_import_rows",
  "catalog_sources",
  "crm_organizations",
  "crm_contacts",
  "crm_outreach",
  "event_series",
  "venues_catalog",
  "event_editions_staged",
  "staged_pricing",
  "asset_rights",
  "event_authorizations",
  "publication_audit",
  "external_refs",
] as const;

interface Bundle {
  kind: "catalog-backup";
  created_at: string;
  db_path: string;
  tables: Array<{ table: string; count: number; rows: Record<string, unknown>[] }>;
}

function open(readonly: boolean): Database {
  if (!existsSync(DB) && !readonly) mkdirSync(dirname(DB), { recursive: true });
  return readonly ? new Database(DB, { readonly: true }) : new Database(DB, { create: true });
}

function readAll(db: Database, table: string): Record<string, unknown>[] {
  try {
    return db.query(`SELECT * FROM "${table}"`).all() as Record<string, unknown>[];
  } catch {
    return []; // table absent on a fresh DB
  }
}

function backup(outPath?: string): void {
  const db = open(true);
  const bundle: Bundle = {
    kind: "catalog-backup",
    created_at: new Date().toISOString(),
    db_path: DB,
    tables: REGISTRY_TABLES.map((table) => {
      const rows = readAll(db, table);
      return { table, count: rows.length, rows };
    }),
  };
  db.close();
  const out = outPath ?? `data/catalog-backups/catalog-${bundle.created_at.replace(/[:.]/g, "-")}.jsonl.gz`;
  mkdirSync(dirname(out), { recursive: true });
  const gz = gzipSync(Buffer.from(JSON.stringify(bundle), "utf8"));
  writeFileSync(out, gz, { mode: 0o600 });
  const summary = bundle.tables.map((t) => `${t.table}=${t.count}`).join(" ");
  console.log(`[catalog-backup] wrote ${out} (${gz.length} bytes)`);
  console.log(`[catalog-backup] ${summary}`);
}

function parseBundle(path: string): Bundle {
  if (!existsSync(path)) throw new Error(`backup not found: ${path}`);
  const parsed = JSON.parse(gunzipSync(readFileSync(path)).toString("utf8")) as Bundle;
  if (parsed.kind !== "catalog-backup") throw new Error("not a catalog-backup bundle");
  return parsed;
}

function restore(path: string): void {
  const bundle = parseBundle(path);
  const db = open(false);
  db.exec("PRAGMA foreign_keys = OFF"); // restore in dependency order handled by INSERT OR REPLACE
  let restored = 0;
  for (const t of bundle.tables) {
    if (t.rows.length === 0) continue;
    const master = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(t.table);
    if (!master) {
      console.warn(`[catalog-restore] SKIP ${t.table}: table does not exist yet — boot the engine once, then re-run`);
      continue;
    }
    const cols = Object.keys(t.rows[0]);
    const sql =
      `INSERT OR REPLACE INTO "${t.table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES ` +
      `(${cols.map(() => "?").join(",")})`;
    const stmt = db.prepare(sql);
    for (const r of t.rows) stmt.run(...cols.map((c) => r[c] ?? null));
    restored += t.rows.length;
    console.log(`[catalog-restore] ${t.table}: ${t.rows.length} row(s)`);
  }
  db.exec("PRAGMA foreign_keys = ON");
  db.close();
  console.log(`[catalog-restore] done — ${restored} row(s) restored from ${path} (snapshot ${bundle.created_at})`);
}

function verify(path: string): void {
  const bundle = parseBundle(path);
  let declared = 0;
  let actual = 0;
  for (const t of bundle.tables) {
    declared += t.count;
    actual += t.rows.length;
    if (t.count !== t.rows.length) {
      console.error(`[catalog-verify] MISMATCH ${t.table}: declared ${t.count}, carried ${t.rows.length}`);
      process.exit(1);
    }
  }
  console.log(`[catalog-verify] tables=${bundle.tables.length} declared=${declared} carried=${actual} — MATCH`);
  console.log(`[catalog-verify] snapshot ${bundle.created_at} from ${bundle.db_path}`);
}

const [name, arg] = process.argv.slice(2);
if (!name) {
  console.log("usage: bun scripts/catalog-backup.ts backup|restore|verify [path]");
  process.exit(2);
}
if (name === "backup") backup(arg);
else if (name === "restore") restore(arg!);
else if (name === "verify") verify(arg!);
else {
  console.error(`unknown command "${name}" — use backup|restore|verify`);
  process.exit(2);
}
