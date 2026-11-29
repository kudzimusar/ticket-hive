/**
 * TicketHive engine-core — catalog upstream registry schema.
 * TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-a (Agent C — Engine Safety, RBAC
 * and Data-Lifecycle Specialist).
 *
 * The bounded upstream registry of directive §7.1: import runs/rows, sources,
 * CRM organizations/contacts/outreach, event series, staged editions, venue
 * catalog, observed pricing, asset rights, organizer authorizations,
 * publication audit and external refs. Fourteen tables, ADJACENT to the
 * commerce model — this module NEVER writes events, clients, orders, tiers,
 * zones, holds or any commerce table (directive §7.1; research data is
 * incapable of entering commerce by construction, which is the acceptance
 * contract of this task).
 *
 * Conventions (data contract, catalog-ingest-data-contract-2026-11-26.md):
 *  - all ids TEXT (surrogate keys minted at acceptance; workbook external
 *    ids ride the external_id columns verbatim, §2.1);
 *  - timestamps TEXT, ISO-8601 UTC;
 *  - content_hash TEXT, sha256 hex of the canonical normalized row (§2.3);
 *  - market_scope OPERATIONAL (ZW/ZA) vs RESEARCH_ONLY (diaspora/demo
 *    markets) — never conflated with sale state (directive §7.4);
 *  - staged_pricing.kind SOURCE_OBSERVED vs AUTHORIZED_OFFER — a worksheet
 *    price is an observation about the past, never an offer.
 *
 * Idempotency + forward migration: every statement is presence-guarded
 * (CREATE TABLE IF NOT EXISTS, PRAGMA table_info column guards, CREATE INDEX
 * IF NOT EXISTS). Safe to run on the live engine DB AND a fresh empty one,
 * on every `bun --hot` reload, and re-run at any time. Additive only —
 * nothing here drops or rewrites existing rows, except two guarded table
 * REBUILDS (external_refs, publication_audit) that reconcile legacy shapes
 * left in the persistent engine DB by the superseded prior-attempt branch
 * (feat/th-catalog-ingest-ux-01-lr01) while preserving every row — the same
 * copy/drop/rename pattern db.ts already uses for admission_rights (s7) and
 * events (v21). That branch's code is disavowed; its leftover table SHAPES
 * are reconciled here so the live DB and fresh DBs converge on one schema.
 *
 * NOTE on SQLite limits: PRIMARY KEY and UNIQUE constraints cannot be added
 * by ALTER TABLE. On a fresh DB the CREATE below carries them; on the live
 * DB the legacy tables predate them, so dedup integrity there rests on the
 * ingest layer's dedup key (data contract §2.3) rather than table
 * constraints. The column guards still guarantee every spec column EXISTS
 * everywhere, which is what the ingestion API (Agent D) writes against.
 */
import { db } from "../db";

/** One registry table: ordered [column, DDL fragment] pairs. The first
 * column is the TEXT PRIMARY KEY (never ALTER-guarded — SQLite cannot add a
 * PK; it is created by the CREATE on fresh DBs and reconciled by the guarded
 * rebuilds where a legacy shape lacks it). Remaining fragments are used both
 * to assemble the CREATE and as ALTER ADD COLUMN definitions. */
interface CatalogTableDef {
  name: string;
  columns: [string, string][];
  /** Table-level constraints that only apply at CREATE time (UNIQUE). */
  tableConstraints?: string[];
}

const TABLES: CatalogTableDef[] = [
  {
    name: "catalog_import_runs",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"], // e.g. 'google-workbook' / 'admin-upload' (contract §2.2)
      ["source_label", "TEXT"],
      ["snapshot_hash", "TEXT"], // sha256 of the uploaded snapshot (re-import = no-op key)
      ["mode", "TEXT CHECK (mode IN ('PREVIEW','EXECUTE'))"],
      ["status", "TEXT"], // PREVIEWED → ACCEPTED → RECONCILED / ROLLED_BACK / FAILED
      ["format", "TEXT"], // xlsx | csv | …
      ["filename", "TEXT"],
      ["rows_read", "INTEGER"],
      ["rows_accepted", "INTEGER"],
      ["rows_quarantined", "INTEGER"],
      ["rows_duplicates", "INTEGER"],
      ["rows_linked", "INTEGER"],
      ["started_at", "TEXT"],
      ["finished_at", "TEXT"],
      ["requested_by", "TEXT"],
      ["stats_json", "TEXT"],
      // TH-CATALOG-INGEST-UX-01 fresh-boot fix (found live 2026-11-27): the
      // accept pipeline writes accepted_at/accepted_by, but they were only
      // present on the live DB (legacy lr01 shapes reconciled by the guarded
      // rebuilds). A FRESH database CREATEd from this definition lacked
      // them, so ensureFixtureBootstrap failed with "no such column:
      // accepted_at" and the BOH workspace booted without fixture data.
      // Additive columns; the presence guard no-ops the live DB.
      ["accepted_at", "TEXT"],
      ["accepted_by", "TEXT"],
    ],
  },
  {
    name: "catalog_import_rows",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["run_id", "TEXT REFERENCES catalog_import_runs(id)"],
      ["row_index", "INTEGER"],
      ["source_tab", "TEXT"], // worksheet name / CSV tab column
      ["external_id", "TEXT"], // workbook id preserved verbatim (EVT-/ORG-/EDT-/… §2.1)
      ["raw_json", "TEXT"], // original row, formula cells raw+neutralized pairs (§3.5)
      ["normalized_json", "TEXT"],
      ["content_hash", "TEXT"], // sha256(canonical_json(normalized_row)) — dedup key part
      ["validation_status", "TEXT CHECK (validation_status IN ('VALID','NEEDS_REVIEW','INVALID'))"],
      ["validation_reasons_json", "TEXT"],
      ["entity_type", "TEXT"], // linkage: which registry entity this row became
      ["entity_ref", "TEXT"], // that entity's id
      ["disposition", "TEXT CHECK (disposition IN ('PENDING','ACCEPTED','LINKED','DUPLICATE','QUARANTINED','CONFLICT'))"],
      ["disposition_reason", "TEXT"],
      ["reviewed_by", "TEXT"],
      ["reviewed_at", "TEXT"],
    ],
  },
  {
    name: "catalog_sources",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["label", "TEXT"],
      ["kind", "TEXT"],
      ["url", "TEXT"],
      ["rights_note", "TEXT"], // what may be reused from this source, and on what basis (§7.5)
      ["first_seen_run", "TEXT"],
      ["created_at", "TEXT"],
    ],
  },
  {
    name: "crm_organizations",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // ORG-… verbatim
      ["name", "TEXT"],
      ["aliases_json", "TEXT"], // alias/probable-duplicate notes; merges are reviewer decisions only
      ["sector", "TEXT"],
      ["market", "TEXT"],
      ["city", "TEXT"],
      ["country", "TEXT"],
      ["priority", "TEXT"],
      ["lead_stage", "TEXT"], // RESEARCH → CONTACTED → QUALIFIED → PROPOSED → CLIENT_CANDIDATE
      ["public_contact_evidence", "TEXT"], // only recorded public evidence; never scraped claims
      ["verified", "INTEGER DEFAULT 0"],
      ["notes", "TEXT"],
      ["first_seen_run", "TEXT"],
      ["last_seen_at", "TEXT"],
      ["content_hash", "TEXT"],
    ],
    tableConstraints: ["UNIQUE (source_system, external_id)"],
  },
  {
    name: "crm_contacts",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["org_id", "TEXT REFERENCES crm_organizations(id)"],
      ["name", "TEXT"],
      ["role", "TEXT"],
      ["channel", "TEXT"],
      ["value", "TEXT"],
      // contact observations only: PUBLIC_EVIDENCE rows are backed by
      // recorded evidence; everything else is STAFF_ONLY (never public)
      ["visibility", "TEXT CHECK (visibility IN ('PUBLIC_EVIDENCE','STAFF_ONLY'))"],
      ["evidence", "TEXT"],
      ["source_run", "TEXT"],
      ["created_at", "TEXT"],
    ],
  },
  {
    name: "crm_outreach",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["org_id", "TEXT REFERENCES crm_organizations(id)"],
      ["stage", "TEXT"],
      ["status", "TEXT"], // UNCONTACTED/ATTEMPTED/IN_CONVERSATION/DECLINED/ONBOARDED
      ["owner", "TEXT"],
      ["occurred_at", "TEXT"],
      ["summary", "TEXT"],
      ["next_action", "TEXT"],
      ["source_run", "TEXT"],
      ["created_at", "TEXT"],
    ],
  },
  {
    name: "event_series",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // EVT-… verbatim
      ["name", "TEXT"],
      ["kind", "TEXT"],
      ["organizer_org_id", "TEXT REFERENCES crm_organizations(id)"],
      ["market", "TEXT"],
      // ZW/ZA = OPERATIONAL; diaspora research markets = RESEARCH_ONLY (§3.4)
      ["market_scope", "TEXT CHECK (market_scope IN ('OPERATIONAL','RESEARCH_ONLY')) DEFAULT 'RESEARCH_ONLY'"],
      ["cadence", "TEXT"],
      ["notes", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
    tableConstraints: ["UNIQUE (source_system, external_id)"],
  },
  {
    // venues_catalog (not `venues`): the engine already owns an operational
    // `venues` table — this is the research registry a verified venue
    // graduates FROM, distinct by name from day one.
    name: "venues_catalog",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // VEN-… verbatim
      ["name", "TEXT"],
      ["city", "TEXT"],
      ["country", "TEXT"],
      ["tz", "TEXT"], // IANA zone name, validated at import (§3.2)
      ["capacity_observed", "INTEGER"], // observed only — capacity is inference-forbidden
      ["verified", "INTEGER DEFAULT 0"],
      ["notes", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
    tableConstraints: ["UNIQUE (source_system, external_id)"],
  },
  {
    name: "event_editions_staged",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["series_id", "TEXT REFERENCES event_series(id)"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // EDT-… verbatim
      ["title", "TEXT"],
      ["local_date", "TEXT"], // original local date (verbatim-derived ISO)
      ["date_precision", "TEXT CHECK (date_precision IN ('FULL','DAY','MONTH','YEAR','UNKNOWN'))"],
      ["time_local", "TEXT"], // HH:MM 24h — only when observed, never inferred
      ["tz", "TEXT"], // IANA zone; unknown stays NULL (§3.2)
      ["city", "TEXT"],
      ["country", "TEXT"],
      ["venue_id", "TEXT REFERENCES venues_catalog(id)"],
      ["status", "TEXT CHECK (status IN ('HISTORICAL','PROSPECTIVE','UNDATED'))"],
      ["price_from_minor", "INTEGER"], // observed range floor, minor units (no inventory implied)
      ["price_to_minor", "INTEGER"],
      ["currency", "TEXT"], // ISO-4217 alpha-3
      ["readiness", "TEXT CHECK (readiness IN ('RESEARCH','STAGED','REVIEWED'))"],
      ["market_scope", "TEXT CHECK (market_scope IN ('OPERATIONAL','RESEARCH_ONLY')) DEFAULT 'RESEARCH_ONLY'"],
      ["edition_key", "TEXT"], // series+date identity key for cross-source linkage
      ["notes", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
    tableConstraints: ["UNIQUE (source_system, external_id)"],
  },
  {
    name: "staged_pricing",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["edition_id", "TEXT REFERENCES event_editions_staged(id)"],
      // every worksheet price is SOURCE_OBSERVED; AUTHORIZED_OFFER exists
      // only with a recorded organizer authorization behind it (§3.3)
      ["kind", "TEXT CHECK (kind IN ('SOURCE_OBSERVED','AUTHORIZED_OFFER'))"],
      ["currency", "TEXT"],
      ["amount_minor_from", "INTEGER"],
      ["amount_minor_to", "INTEGER"],
      ["observed_at", "TEXT"],
      ["source_run", "TEXT"],
      ["notes", "TEXT"],
    ],
  },
  {
    name: "asset_rights",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["subject_type", "TEXT"], // series | edition | organization (polymorphic)
      ["subject_id", "TEXT"],
      ["asset_kind", "TEXT"], // poster | logo | artwork | media
      ["rights_status", "TEXT CHECK (rights_status IN ('UNKNOWN','CLAIMED','VERIFIED','RESTRICTED'))"],
      ["basis", "TEXT"], // the recorded basis (SRC- evidence reference)
      ["source_run", "TEXT"],
      ["notes", "TEXT"],
    ],
  },
  {
    // The gate before any publication action: an AUTHORIZED state on the
    // publication axis is only reachable through a recorded decision here.
    name: "event_authorizations",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["subject_type", "TEXT"],
      ["subject_id", "TEXT"],
      ["org_id", "TEXT REFERENCES crm_organizations(id)"],
      ["decision", "TEXT CHECK (decision IN ('GRANTED','DENIED','REVOKED','PENDING'))"],
      ["decided_by", "TEXT"],
      ["decided_at", "TEXT"],
      ["basis", "TEXT"],
      // R4-LR01 correction 6: the recorded evidence carries its own rights
      // scope (market list or ALL) and optional expiry, so approval/release
      // can VERIFY scope + expiry + revocation without inventing anything
      ["rights_scope", "TEXT"],
      ["expires_at", "TEXT"],
      ["notes", "TEXT"],
    ],
  },
  {
    // Append-only audit of publication-axis transitions (subject_type +
    // subject_id identify the domain row; e.g. events rows at publication).
    name: "publication_audit",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["subject_type", "TEXT"],
      ["subject_id", "TEXT"],
      ["action", "TEXT"],
      ["from_state", "TEXT"],
      ["to_state", "TEXT"],
      ["actor", "TEXT"],
      ["at", "TEXT"],
      ["reason", "TEXT"],
    ],
  },
  {
    // Polymorphic line-of-sight from any domain row to its upstream identity
    // (source_system + external_id), plus the lineage extras carried from
    // the data contract envelope (§2.2 source_version_hash → content_hash;
    // first_seen/last_confirmed → created_at/updated_at).
    name: "external_refs",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["entity_type", "TEXT"],
      ["entity_id", "TEXT"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"],
      ["url", "TEXT"],
      ["kind", "TEXT"],
      ["first_seen_run", "TEXT"],
      ["content_hash", "TEXT"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"],
    ],
  },
  /* ---- R3 expansion tables (TH-DISCOVERY-RELEVANCE-MAP-01-R3 §3.3) ----
   * Seven research tables for the expanded 2027 workbook's new tabs, same
   * conventions as the core registry (additive, presence-guarded, external_id
   * verbatim, research-only — none of these can reach commerce). Talent
   * identities are kept SEPARATE from organizer identities (directive §9
   * integration rule 9); appearances link talent ↔ event/edition without
   * implying a contract exists. */
  {
    name: "catalog_talent",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // TAL-… verbatim or derived (ID_DERIVED stamp)
      ["name", "TEXT"],
      ["talent_kind", "TEXT"], // COMEDIAN | MUSICIAN | GOSPEL_ARTIST | …
      ["country", "TEXT"],
      ["base_city", "TEXT"],
      ["market_scope", "TEXT CHECK (market_scope IN ('OPERATIONAL','RESEARCH_ONLY')) DEFAULT 'RESEARCH_ONLY'"],
      ["genre", "TEXT"],
      ["management_org_id", "TEXT"], // crm_organizations link, when evidenced
      ["website", "TEXT"],
      ["evidence_class", "TEXT"],
      ["notes", "TEXT"],
      ["extras_json", "TEXT"], // unmapped source columns preserved verbatim
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
    tableConstraints: ["UNIQUE (source_system, external_id)"],
  },
  {
    name: "catalog_show_dates_research",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // SDR-…
      ["event_id", "TEXT"], // EVT-…
      ["talent_id", "TEXT"], // TAL-…
      ["date_local", "TEXT"],
      ["date_precision", "TEXT CHECK (date_precision IN ('FULL','DAY','MONTH','YEAR','UNKNOWN'))"],
      ["status", "TEXT"], // CONFIRMED | TENTATIVE | HISTORICAL | CANCELLED | RUMOURED
      ["venue_hint", "TEXT"],
      ["city", "TEXT"],
      ["country", "TEXT"],
      ["source_ref", "TEXT"],
      ["source_url", "TEXT"],
      ["evidence_class", "TEXT"],
      ["notes", "TEXT"],
      ["extras_json", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
  },
  {
    name: "catalog_talent_appearances",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // TAP-…
      ["talent_id", "TEXT"],
      ["event_id", "TEXT"],
      ["edition_id", "TEXT"],
      ["role", "TEXT"], // HEADLINER | SUPPORT | GUEST | HOST | PERFORMER | SPEAKER
      ["source_ref", "TEXT"],
      ["evidence_class", "TEXT"],
      ["notes", "TEXT"],
      ["extras_json", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
  },
  {
    name: "catalog_genre_expansion",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // GEX-…
      ["proposed_genre", "TEXT"],
      ["parent_category", "TEXT"],
      ["keywords", "TEXT"],
      ["rationale", "TEXT"],
      ["status", "TEXT"], // PROPOSED | APPROVED | REJECTED (staff decision only)
      ["source_ref", "TEXT"],
      ["extras_json", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
  },
  {
    name: "catalog_approach_demos",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // APD-…
      ["event_id", "TEXT"],
      ["org_id", "TEXT"],
      ["talent_id", "TEXT"],
      ["candidate_title", "TEXT"],
      ["priority", "TEXT"], // P1 | P2 | P3
      ["demo_scope", "TEXT CHECK (demo_scope IN ('PRIVATE_PREVIEW_ONLY'))"],
      ["market_gate", "TEXT"],
      ["asset_requirements", "TEXT"],
      ["authorization_status", "TEXT"],
      ["source_ref", "TEXT"],
      ["notes", "TEXT"],
      ["extras_json", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
  },
  {
    name: "catalog_research_risk_log",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // RRL-…
      ["risk_area", "TEXT"],
      ["subject_ref", "TEXT"],
      ["severity", "TEXT"], // HIGH | MEDIUM | LOW
      ["status", "TEXT"], // OPEN | MITIGATED | ACCEPTED | ESCALATED
      ["opened_at", "TEXT"],
      ["opened_at_precision", "TEXT"],
      ["mitigation", "TEXT"],
      ["owner", "TEXT"],
      ["source_ref", "TEXT"],
      ["notes", "TEXT"],
      ["extras_json", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
  },
  {
    name: "catalog_audience_evidence",
    columns: [
      ["id", "TEXT PRIMARY KEY"],
      ["source_system", "TEXT"],
      ["external_id", "TEXT"], // AUE-…
      ["event_id", "TEXT"],
      ["talent_id", "TEXT"],
      ["org_id", "TEXT"],
      ["kind", "TEXT"], // ATTENDANCE_REPORTED | VENUE_CAPACITY | …
      ["value_observed", "TEXT"], // preserved verbatim — the legacy `95` token lands here untouched
      ["unit", "TEXT"],
      ["observed_at", "TEXT"],
      ["observed_at_precision", "TEXT"],
      ["source_ref", "TEXT"],
      ["source_url", "TEXT"],
      ["evidence_class", "TEXT"],
      ["notes", "TEXT"],
      ["extras_json", "TEXT"],
      ["content_hash", "TEXT"],
      ["first_seen_run", "TEXT"],
    ],
  },
];

const INDEXES: string[] = [
  // import row lineage lookups (run drill-downs, dedup checks, entity linkage)
  "CREATE INDEX IF NOT EXISTS idx_catimprow_run ON catalog_import_rows (run_id)",
  "CREATE INDEX IF NOT EXISTS idx_catimprow_extid ON catalog_import_rows (external_id)",
  "CREATE INDEX IF NOT EXISTS idx_catimprow_entity ON catalog_import_rows (entity_ref)",
  "CREATE INDEX IF NOT EXISTS idx_catimprun_status ON catalog_import_runs (status)",
  // CRM drill-downs
  "CREATE INDEX IF NOT EXISTS idx_crmcontact_org ON crm_contacts (org_id)",
  "CREATE INDEX IF NOT EXISTS idx_crmoutreach_org ON crm_outreach (org_id)",
  "CREATE INDEX IF NOT EXISTS idx_eventseries_org ON event_series (organizer_org_id)",
  // staged editions: series/venue drill-downs + edition identity key
  "CREATE INDEX IF NOT EXISTS idx_edition_series ON event_editions_staged (series_id)",
  "CREATE INDEX IF NOT EXISTS idx_edition_venue ON event_editions_staged (venue_id)",
  "CREATE INDEX IF NOT EXISTS idx_edition_key ON event_editions_staged (edition_key)",
  "CREATE INDEX IF NOT EXISTS idx_stagedprice_edition ON staged_pricing (edition_id)",
  // polymorphic subjects (rights / authorizations / publication audit)
  "CREATE INDEX IF NOT EXISTS idx_assetrights_subject ON asset_rights (subject_type, subject_id)",
  "CREATE INDEX IF NOT EXISTS idx_eventauthz_subject ON event_authorizations (subject_type, subject_id)",
  "CREATE INDEX IF NOT EXISTS idx_eventauthz_org ON event_authorizations (org_id)",
  "CREATE INDEX IF NOT EXISTS idx_pubaudit_subject ON publication_audit (subject_type, subject_id)",
  "CREATE INDEX IF NOT EXISTS idx_pubaudit_at ON publication_audit (at)",
  // external identity lookups (both directions)
  "CREATE INDEX IF NOT EXISTS idx_extrefs_entity ON external_refs (entity_type, entity_id)",
  "CREATE INDEX IF NOT EXISTS idx_extrefs_source ON external_refs (source_system, external_id)",
  // R3 expansion lookups (directive §3.3)
  "CREATE INDEX IF NOT EXISTS idx_talent_external ON catalog_talent (source_system, external_id)",
  "CREATE INDEX IF NOT EXISTS idx_showdates_event ON catalog_show_dates_research (event_id)",
  "CREATE INDEX IF NOT EXISTS idx_showdates_talent ON catalog_show_dates_research (talent_id)",
  "CREATE INDEX IF NOT EXISTS idx_appearances_talent ON catalog_talent_appearances (talent_id)",
  "CREATE INDEX IF NOT EXISTS idx_appearances_event ON catalog_talent_appearances (event_id)",
  "CREATE INDEX IF NOT EXISTS idx_approach_org ON catalog_approach_demos (org_id)",
  "CREATE INDEX IF NOT EXISTS idx_audience_event ON catalog_audience_evidence (event_id)",
];

/** The registry's table names, exported for the ingestion API (Agent D) and
 * the QA battery (Agent H) to reference without stringly duplicating. */
export const CATALOG_TABLES: string[] = TABLES.map((t) => t.name);

function tableColumns(table: string): { name: string; type: string; pk: number }[] {
  return db.query(`PRAGMA table_info(${table})`).all() as { name: string; type: string; pk: number }[];
}

/** Guarded rebuild of publication_audit when a legacy shape is present: the
 * superseded prior attempt left an INTEGER-rowid `id` + entity_type/entity_id
 * column set (incompatible with the spec's TEXT ids — SQLite rejects TEXT
 * inserts into INTEGER PRIMARY KEY with "datatype mismatch"). The rebuild
 * only fires while the table is EMPTY, so no row is ever at risk; if a
 * non-empty legacy table is ever found it is left in place (additive column
 * guards below still apply) and the deviation is logged loudly. */
function reconcilePublicationAudit(): boolean {
  const cols = tableColumns("publication_audit");
  if (cols.length === 0 || cols.some((c) => c.name === "subject_type")) return false; // spec shape (or absent — CREATE handles it)
  const count = (db.query("SELECT COUNT(*) AS c FROM publication_audit").get() as { c: number }).c;
  if (count > 0) {
    console.warn("[migrate] publication_audit holds legacy-shaped rows — left untouched (additive columns only); TEXT ids require a manual reconcile before audit inserts");
    return false;
  }
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    db.exec(`
      CREATE TABLE publication_audit_c2 (
        id TEXT PRIMARY KEY,
        subject_type TEXT,
        subject_id TEXT,
        action TEXT,
        from_state TEXT,
        to_state TEXT,
        actor TEXT,
        at TEXT,
        reason TEXT
      );
      INSERT INTO publication_audit_c2 (id, subject_type, subject_id, action, from_state, to_state, actor, at)
        SELECT id, entity_type, entity_id, action, from_state, to_state, actor, at FROM publication_audit;
      DROP TABLE publication_audit;
      ALTER TABLE publication_audit_c2 RENAME TO publication_audit;
    `);
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
  console.log("[migrate] publication_audit rebuilt to the catalog spec shape (legacy prior-attempt table was empty — zero rows touched)");
  return true;
}

/** Guarded rebuild of external_refs when the legacy prior-attempt shape is
 * present (no `id` column at all). Every legacy row is PRESERVED with a
 * deterministic minted id ('xref_legacy_<rowid>') and its carried columns
 * (entity_type, entity_id, source_system, external_id, content_hash,
 * created_at, updated_at); the legacy-only columns all have spec homes, so
 * nothing is dropped. Same copy/drop/rename pattern db.ts uses for its own
 * guarded rebuilds. Idempotent: once `id` exists, this never fires again. */
function reconcileExternalRefs(): boolean {
  const cols = tableColumns("external_refs");
  if (cols.length === 0 || cols.some((c) => c.name === "id")) return false; // spec shape (or absent — CREATE handles it)
  const count = (db.query("SELECT COUNT(*) AS c FROM external_refs").get() as { c: number }).c;
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    db.exec(`
      CREATE TABLE external_refs_c2 (
        id TEXT PRIMARY KEY,
        entity_type TEXT,
        entity_id TEXT,
        source_system TEXT,
        external_id TEXT,
        url TEXT,
        kind TEXT,
        first_seen_run TEXT,
        content_hash TEXT,
        created_at TEXT,
        updated_at TEXT
      );
      INSERT INTO external_refs_c2 (id, entity_type, entity_id, source_system, external_id, content_hash, created_at, updated_at)
        SELECT 'xref_legacy_' || rowid, entity_type, entity_id, source_system, external_id, content_hash, created_at, updated_at
        FROM external_refs;
      DROP TABLE external_refs;
      ALTER TABLE external_refs_c2 RENAME TO external_refs;
    `);
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
  console.log(`[migrate] external_refs rebuilt to the catalog spec shape — ${count} prior-attempt lineage row(s) preserved with minted ids`);
  return true;
}

export interface CatalogSchemaResult {
  tables: string[];
  columnsAdded: string[];
  rebuilt: string[];
}

/**
 * Idempotent, additive migration of the catalog upstream registry. Called
 * from db.ts on every boot/hot-reload AFTER the base commerce schema (and
 * safe to call again from anywhere — every step is presence-guarded).
 *
 * Ordering: (1) CREATE TABLE IF NOT EXISTS for all 14 tables — a fresh DB
 * gets the exact spec including PK/UNIQUE/FK/CHECK; (2) the two guarded
 * legacy-shape rebuilds (live DB reconciliation, before column guards so
 * their triggers still observe the legacy shapes); (3) per-table PRAGMA
 * table_info column guards — additive ALTER ADD COLUMN for any spec column
 * missing from an existing table (this is how the live DB's legacy catalog
 * tables converge to the spec column set without touching their rows);
 * (4) CREATE INDEX IF NOT EXISTS.
 */
export function ensureCatalogSchema(): CatalogSchemaResult {
  const columnsAdded: string[] = [];
  const rebuilt: string[] = [];

  // (1) fresh-DB creation (and no-op presence guard on existing tables);
  // column fragments are emitted in order — the first is the TEXT PRIMARY KEY
  for (const t of TABLES) {
    const body = t.columns.map(([name, frag]) => `  ${name} ${frag}`).join(",\n") + (t.tableConstraints?.length ? ",\n  " + t.tableConstraints.join(",\n  ") : "");
    db.exec(`CREATE TABLE IF NOT EXISTS ${t.name} (\n${body}\n)`);
  }

  // (2) legacy-shape reconciliation (guarded, row-preserving)
  if (reconcilePublicationAudit()) rebuilt.push("publication_audit");
  if (reconcileExternalRefs()) rebuilt.push("external_refs");

  // (3) column guards — every spec column must EXIST, whatever shape the
  // table arrived in. PK (first) columns are skipped: SQLite cannot ALTER a
  // PRIMARY KEY in; fresh CREATEs always define them and the rebuilds above
  // reconcile the two legacy shapes that lacked a compatible one.
  for (const t of TABLES) {
    const existing = new Set(tableColumns(t.name).map((c) => c.name));
    for (const [name, frag] of t.columns.slice(1)) {
      if (existing.has(name)) continue;
      db.exec(`ALTER TABLE ${t.name} ADD COLUMN ${name} ${frag}`);
      columnsAdded.push(`${t.name}.${name}`);
    }
  }

  // (4) indexes
  for (const ddl of INDEXES) db.exec(ddl);

  if (columnsAdded.length || rebuilt.length) {
    console.log(
      `[migrate] catalog registry (task 2-a): ${TABLES.length} tables present` +
        (rebuilt.length ? `; rebuilt: ${rebuilt.join(", ")}` : "") +
        (columnsAdded.length ? `; columns added: ${columnsAdded.join(", ")}` : ""),
    );
  }
  return { tables: CATALOG_TABLES, columnsAdded, rebuilt };
}
