/**
 * TicketHive engine-core — catalog store: domain read/write helpers.
 * TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-b (Agent D — Ingestion API and
 * Reconciliation Specialist).
 *
 * The persistence layer behind src/catalog/api.ts. Two halves:
 *
 *  WRITE (the idempotent import pipeline)
 *   - runPreviewPipeline: bytes/text → Agent B's pure parser
 *     (parseIntakeXlsx/parseIntakeCsv/normalizeRow/planRows) → ONE
 *     catalog_import_runs row (mode PREVIEW, status PREVIEWED) + one
 *     catalog_import_rows row per plan (raw_json = verbatim cells,
 *     normalized_json = the neutralized payload, content_hash, validation,
 *     mapped disposition). NOTHING is written to any domain table at preview
 *     time. Snapshot-hash idempotent: re-uploading identical content returns
 *     the existing run unchanged (contract §5.3).
 *   - runAcceptPipeline: executes a run's PENDING plans into the 14-table
 *     registry (task 2-a schema). Phase-ordered for the FK graph
 *     (sources → orgs → venues → series → editions → pricing → contacts →
 *     outreach → OCR/research/demo/staging lineage). Dedup key: same
 *     (source_system, external_id) + same content_hash → DUPLICATE (no-op);
 *     different content_hash → CONFLICT (ID_COLLISION_CONFLICT, quarantined,
 *     never overwritten — directive §7.3). Every domain insert records
 *     first_seen_run + external_refs lineage; every edition RESEARCH→STAGED
 *     transition writes publication_audit. BY CONSTRUCTION this module
 *     writes only the catalog registry tables — events, tiers, zones,
 *     orders, holds, clients, passes and payments are never touched
 *     (directive §7.1).
 *   - runReconcilePipeline: recomputes the still-PENDING rows' dispositions
 *     against current DB state; already-applied rows never flip.
 *
 *  READ (the contract-shaped projections)
 *   Client payloads mirror src/lib/catalog-client.ts EXACTLY (field names,
 *   nullability, casing). The registry's contract vocabulary (lead_stage,
 *   evidence_class, date_precision DAY|MONTH|YEAR, MarketScope
 *   OPERATIONAL_MARKET|RESEARCH_ONLY …) lives in the accepted import-row
 *     payloads; the domain tables carry the CRM/staging projection,
 *     aggregates and lineage. Prior-attempt (lr01) legacy rows have NULL
 *     spec provenance columns: they are PRESERVED in the DB but never
 *     surfaced through these reads — no provenance is synthesized for them.
 */
import { createHash, randomUUID } from "node:crypto";
import { db, now } from "../db";
import {
  parseIntakeCsv,
  parseIntakeXlsx,
  normalizeRow,
  planRows,
  type EntityType,
} from "./intake";
import { adaptRowsForProfile } from "./intake-profiles";

/* ================================================================== */
/* Shared shapes (engine-side mirrors of src/lib/catalog-client.ts)     */
/* ================================================================== */

export type ClientMarketScope = "OPERATIONAL_MARKET" | "RESEARCH_ONLY";
export type ClientDatePrecision = "DAY" | "MONTH" | "YEAR";

/** DB market_scope (schema vocabulary) → client MarketScope. */
export function toClientMarket(scope: unknown): ClientMarketScope {
  return scope === "OPERATIONAL" ? "OPERATIONAL_MARKET" : "RESEARCH_ONLY";
}

/** DB/intake date_precision → client DatePrecision (FULL surfaces the time
 * separately via time_local; UNKNOWN stays null — never guessed). */
export function toClientPrecision(p: unknown): ClientDatePrecision | null {
  if (p === "FULL" || p === "DAY") return "DAY";
  if (p === "MONTH") return "MONTH";
  if (p === "YEAR") return "YEAR";
  return null;
}

/** intake validationStatus → client ImportRowValidation. */
function toClientValidation(v: unknown): "VALID" | "WARN" | "INVALID" {
  if (v === "VALID") return "VALID";
  if (v === "NEEDS_REVIEW") return "WARN";
  return "INVALID";
}

/** DB row disposition → client ImportRowDisposition. */
export function toClientDisposition(d: unknown): string {
  switch (d) {
    case "PENDING": return "PENDING";
    case "ACCEPTED": return "ACCEPT";
    case "LINKED": return "LINK";
    case "DUPLICATE": return "DUPLICATE_ROW";
    case "QUARANTINED": return "QUARANTINE";
    case "CONFLICT": return "CONFLICT";
    default: return "PENDING";
  }
}

/** client ImportRowDisposition → DB row disposition. */
export function fromClientDisposition(d: unknown): string | null {
  switch (d) {
    case "PENDING": return "PENDING";
    case "ACCEPT": return "ACCEPTED";
    case "LINK": return "LINKED";
    case "DUPLICATE_ROW": return "DUPLICATE";
    case "QUARANTINE": return "QUARANTINED";
    case "CONFLICT": return "CONFLICT";
    default: return null;
  }
}

/** client ImportRowValidation → DB validation_status. */
export function fromClientValidation(v: unknown): string | null {
  if (v === "VALID" || v === "INVALID") return v;
  if (v === "WARN") return "NEEDS_REVIEW";
  return null;
}

const ENTITY_TYPE_LABEL: Record<string, string> = {
  ORGANIZATION: "catalog_org",
  CONTACT: "catalog_contact",
  OUTREACH: "catalog_outreach",
  SERIES: "catalog_series",
  EDITION: "catalog_edition",
  PRICING: "catalog_pricing",
  VENUE: "catalog_venue",
  OCR: "catalog_ocr",
  SOURCE: "catalog_source",
  RESEARCH: "catalog_research",
  DEMO_CANDIDATE: "catalog_demo_candidate",
  ENGINE_STAGING: "catalog_staging",
  // R3 expansion entities (directive §3.3) — dedicated registry tables
  TALENT: "catalog_talent",
  SHOW_DATE_RESEARCH: "catalog_show_dates_research",
  TALENT_APPEARANCE: "catalog_talent_appearances",
  GENRE_EXPANSION: "catalog_genre_expansion",
  APPROACH_DEMO: "catalog_approach_demos",
  RISK_LOG: "catalog_research_risk_log",
  AUDIENCE_EVIDENCE: "catalog_audience_evidence",
  UNKNOWN: "catalog_documentation",
};

function rid(): string {
  return randomUUID().replace(/-/g, "").slice(0, 16);
}

function sha256Hex(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function parseJson<T>(text: unknown): T | null {
  if (typeof text !== "string" || text === "") return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function nullIfBlank(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s === "" ? null : s;
}

/* ================================================================== */
/* Run / row serialization (client shapes)                              */
/* ================================================================== */

export interface ClientImportRun {
  id: string;
  source_system: string;
  filename: string;
  file_sha256: string;
  format: string;
  status: string;
  started_by: string | null;
  started_at: string;
  completed_at: string | null;
  counters: {
    rows_read: number;
    accepted: number;
    linked: number;
    quarantined: number;
    duplicates: number;
    conflicts: number;
    warned: number;
  };
  tab_manifest: { tab: string; rows: number }[];
  warnings: string[];
  error: string | null;
}

/** catalog_import_runs DB row → the client ImportRun shape. Stats with no
 * dedicated column (conflicts/warned/tab_manifest/warnings/error + the plan
 * summary) ride stats_json; counters are the run's live accounting, never
 * fabricated. Legacy lr01 runs (NULL spec provenance) return null — they are
 * preserved in the DB but cannot be shaped into the contract honestly. */
export function toClientRun(row: any): ClientImportRun | null {
  if (!row || !row.id || !row.source_system) return null;
  const stats = parseJson<any>(row.stats_json) ?? {};
  return {
    id: row.id,
    source_system: String(row.source_system),
    filename: nullIfBlank(row.filename) ?? "",
    file_sha256: nullIfBlank(row.snapshot_hash) ?? "",
    format: nullIfBlank(row.format) ?? "",
    status: nullIfBlank(row.status) ?? "PREVIEWED",
    started_by: nullIfBlank(row.requested_by),
    started_at: nullIfBlank(row.started_at) ?? now(),
    completed_at: nullIfBlank(row.finished_at),
    counters: {
      rows_read: row.rows_read ?? stats.rows_read ?? 0,
      accepted: row.rows_accepted ?? stats.accepted ?? 0,
      linked: row.rows_linked ?? stats.linked ?? 0,
      quarantined: row.rows_quarantined ?? stats.quarantined ?? 0,
      duplicates: row.rows_duplicates ?? stats.duplicates ?? 0,
      conflicts: stats.conflicts ?? 0,
      warned: stats.warned ?? 0,
    },
    tab_manifest: Array.isArray(stats.tab_manifest) ? stats.tab_manifest : [],
    warnings: Array.isArray(stats.warnings) ? stats.warnings : [],
    error: nullIfBlank(stats.error),
  };
}

export interface ClientImportRow {
  id: string;
  run_id: string;
  tab: string;
  row_index: number;
  external_id: string | null;
  entity_type: string;
  disposition: string;
  validation_status: string;
  validation_reasons: string[];
  raw_json: Record<string, string> | null;
  normalized_json: Record<string, unknown> | null;
  content_hash: string;
  linked_entity_id: string | null;
  reviewer: string | null;
  reviewed_at: string | null;
}

/** catalog_import_rows DB row → the client ImportRow shape. */
export function toClientRow(row: any): ClientImportRow | null {
  if (!row || !row.id) return null;
  return {
    id: row.id,
    run_id: nullIfBlank(row.run_id) ?? "",
    tab: nullIfBlank(row.source_tab) ?? nullIfBlank(row.tab) ?? "",
    row_index: row.row_index ?? 0,
    external_id: nullIfBlank(row.external_id),
    entity_type: ENTITY_TYPE_LABEL[row.entity_type] ?? String(row.entity_type ?? "catalog_documentation"),
    disposition: toClientDisposition(row.disposition),
    validation_status: toClientValidation(row.validation_status),
    validation_reasons: parseJson<string[]>(row.validation_reasons_json) ?? [],
    raw_json: parseJson<Record<string, string>>(row.raw_json),
    normalized_json: parseJson<Record<string, unknown>>(row.normalized_json),
    content_hash: nullIfBlank(row.content_hash) ?? "",
    linked_entity_id: nullIfBlank(row.entity_ref),
    reviewer: nullIfBlank(row.reviewed_by),
    reviewed_at: nullIfBlank(row.reviewed_at),
  };
}

/* ================================================================== */
/* Accepted entity payloads (the contract-shaped registry reads)        */
/* ================================================================== */

export interface EntityPayload {
  /** Registry row id (catalog_import_rows.id). */
  rowId: string;
  externalId: string;
  payload: Record<string, any>;
  /** Run provenance envelope. */
  sourceSystem: string;
  runId: string;
  contentHash: string;
  validationReasons: string[];
}

/**
 * All accepted entity payloads of one EntityType across ACCEPTED/RECONCILED
 * runs, deduplicated by external_id (latest run wins; a DUPLICATE row only
 * surfaces when no earlier accepted occurrence exists, carrying identical
 * content). QUARANTINED/CONFLICT rows never surface. Legacy lr01 rows have
 * entity_type NULL and are excluded by the filter itself.
 */
export function acceptedEntities(entityType: EntityType): EntityPayload[] {
  const rows = db
    .query(
      `SELECT r.id AS row_id, r.external_id, r.normalized_json, r.content_hash,
              r.validation_reasons_json, r.run_id, ru.source_system
         FROM catalog_import_rows r
         JOIN catalog_import_runs ru ON ru.id = r.run_id
        WHERE r.entity_type = ?
          AND ru.status IN ('ACCEPTED','RECONCILED')
          AND r.disposition IN ('ACCEPTED','LINKED','DUPLICATE')
        ORDER BY ru.started_at DESC, r.row_index ASC`,
    )
    .all(entityType) as any[];
  const byExternal = new Map<string, EntityPayload>();
  for (const r of rows) {
    const externalId = String(r.external_id ?? "");
    if (externalId === "" || byExternal.has(externalId)) continue;
    byExternal.set(externalId, {
      rowId: r.row_id,
      externalId,
      payload: parseJson<Record<string, any>>(r.normalized_json) ?? {},
      sourceSystem: String(r.source_system ?? ""),
      runId: String(r.run_id ?? ""),
      contentHash: String(r.content_hash ?? ""),
      validationReasons: parseJson<string[]>(r.validation_reasons_json) ?? [],
    });
  }
  return [...byExternal.values()];
}

/* ================================================================== */
/* Domain lookups (surrogate ids by external id — spec rows only)       */
/* ================================================================== */

function domainIdByExternal(table: string, externalId: string): string | null {
  const row = db
    .query(`SELECT id FROM ${table} WHERE external_id = ? AND source_system IS NOT NULL LIMIT 1`)
    .get(externalId) as { id: string } | undefined;
  return row ? row.id : null;
}

export const orgIdByExternal = (e: string): string | null => domainIdByExternal("crm_organizations", e);
export const seriesIdByExternal = (e: string): string | null => domainIdByExternal("event_series", e);
export const editionIdByExternal = (e: string): string | null => domainIdByExternal("event_editions_staged", e);
export const venueIdByExternal = (e: string): string | null => domainIdByExternal("venues_catalog", e);

/** catalog_sources carries no external_id column — lineage resolves via external_refs. */
export function sourceIdByExternal(externalId: string): string | null {
  const row = db
    .query(
      `SELECT entity_id FROM external_refs
        WHERE entity_type = 'catalog_sources' AND external_id = ? AND source_system IS NOT NULL
        ORDER BY created_at DESC LIMIT 1`,
    )
    .get(externalId) as { entity_id: string } | undefined;
  return row ? row.entity_id : null;
}

/* ================================================================== */
/* WRITE: the preview pipeline (parse → plan → persist; no domain rows) */
/* ================================================================== */

export interface PreviewInput {
  format: "xlsx" | "csv";
  filename: string;
  sourceSystem: string;
  sourceLabel: string | null;
  requestedBy: string | null;
  /** Raw file bytes (xlsx, or the csv text encoded utf8). */
  bytes: Uint8Array;
  /** Decoded text (csv only). */
  text?: string;
}

export interface PreviewResult {
  run: any;
  created: boolean;
  summary: Record<string, number>;
}

/** plan disposition → the DB disposition a fresh preview row starts at. */
const PLAN_DISPOSITION: Record<string, string> = {
  ACCEPTED: "PENDING", // awaits the reviewer accept pass
  DUPLICATE: "DUPLICATE",
  QUARANTINED: "QUARANTINED",
};

export function runPreviewPipeline(input: PreviewInput): PreviewResult {
  const snapshotHash = sha256Hex(input.bytes);
  // Idempotency (contract §5.3): identical content never creates a second run.
  const existing = db
    .query("SELECT * FROM catalog_import_runs WHERE snapshot_hash = ? AND source_system IS NOT NULL")
    .get(snapshotHash) as any;
  if (existing) {
    const stats = parseJson<any>(existing.stats_json) ?? {};
    return { run: existing, created: false, summary: stats.summary ?? {} };
  }

  const rawRows = input.format === "xlsx"
    ? parseIntakeXlsx(input.bytes)
    : parseIntakeCsv(input.text ?? Buffer.from(input.bytes).toString("utf8"));
  /* LR02/LR03 §4: adapt the detected source profile (the real master
   * workbook translates to the contract vocabulary; the synthetic fixture
   * passes through untouched) BEFORE normalization. */
  const { rows: adaptedRows, profile } = adaptRowsForProfile(rawRows);
  const normalized = adaptedRows.map(normalizeRow);
  const { plans, summary } = planRows(normalized);

  const warned = normalized.filter((r) => r.validationStatus === "NEEDS_REVIEW").length;
  const tabManifest = new Map<string, number>();
  for (const p of plans) tabManifest.set(p.tab, (tabManifest.get(p.tab) ?? 0) + 1);

  // Aggregated warning lines for the reviewer pass: one line per reason code
  // observed on non-VALID rows (deduplicated, insertion-ordered).
  const codeCounts = new Map<string, number>();
  for (const p of plans) {
    if (p.validationStatus === "VALID") continue;
    for (const code of p.validationReasons) codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
  }
  const warnings = [...codeCounts.entries()].map(([code, n]) => `${code} ×${n}`);

  const runId = `run_${rid()}`;
  const stamp = now();

  const tx = db.transaction(() => {
    db.run(
      `INSERT INTO catalog_import_runs
         (id, source_system, source_label, snapshot_hash, mode, status, format, filename,
          rows_read, rows_accepted, rows_quarantined, rows_duplicates, rows_linked,
          started_at, finished_at, requested_by, stats_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        runId,
        input.sourceSystem,
        input.sourceLabel,
        snapshotHash,
        "PREVIEW",
        "PREVIEWED",
        input.format,
        input.filename,
        summary.read,
        summary.accepted,
        summary.quarantined,
        summary.duplicates,
        0,
        stamp,
        stamp,
        input.requestedBy,
        JSON.stringify({
          summary,
          warned,
          conflicts: 0,
          source_profile: profile, // provenance: SYNTHETIC_R2 fixture vs MASTER_V2 real workbook
          tab_manifest: [...tabManifest.entries()].map(([tab, rows]) => ({ tab, rows })),
          warnings,
          error: null,
        }),
      ],
    );
    const insertRow = db.query(
      `INSERT INTO catalog_import_rows
         (id, run_id, row_index, source_tab, external_id, raw_json, normalized_json,
          content_hash, validation_status, validation_reasons_json, entity_type,
          entity_ref, disposition, disposition_reason, reviewed_by, reviewed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    for (let i = 0; i < plans.length; i++) {
      const p = plans[i];
      const raw = rawRows[i]; // plans preserve input order 1:1
      insertRow.run(
        `crow_${rid()}`,
        runId,
        p.rowIndex,
        p.tab,
        p.externalId,
        JSON.stringify(raw ? raw.cells : {}),
        JSON.stringify(p.normalized),
        p.contentHash,
        p.validationStatus,
        JSON.stringify(p.validationReasons),
        p.entityType,
        null,
        PLAN_DISPOSITION[p.disposition] ?? "PENDING",
        p.dispositionReason,
        null,
        null,
      );
    }
  });
  tx();

  const run = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  return { run, created: true, summary: summary as unknown as Record<string, number> };
}

/* ================================================================== */
/* WRITE: the accept pipeline (idempotent domain execution)             */
/* ================================================================== */

/** FK-graph phase order — parents strictly before children. */
const ACCEPT_PHASES: EntityType[] = [
  "SOURCE", "ORGANIZATION", "VENUE", "SERIES", "EDITION", "PRICING",
  "CONTACT", "OUTREACH", "OCR", "RESEARCH", "DEMO_CANDIDATE", "ENGINE_STAGING",
  // R3 expansion entities (directive §3.3) — dedicated registry tables
  "TALENT", "SHOW_DATE_RESEARCH", "TALENT_APPEARANCE", "GENRE_EXPANSION",
  "APPROACH_DEMO", "RISK_LOG", "AUDIENCE_EVIDENCE",
];

/** Domain tables that carry (source_system, external_id) columns and can be
 * dedup-checked directly. SOURCE/CONTACT/OUTREACH/PRICING have no external_id
 * column in the schema (their identity rides external_refs, which every
 * accepted entity write creates) — they dedup via external_refs instead. */
const DOMAIN_TABLE: Partial<Record<EntityType, string>> = {
  ORGANIZATION: "crm_organizations",
  VENUE: "venues_catalog",
  SERIES: "event_series",
  EDITION: "event_editions_staged",
  // R3 expansion entities: dedicated tables with external_id columns —
  // direct (source_system, external_id) dedup (directive §3.2 rule 3/4).
  TALENT: "catalog_talent",
  SHOW_DATE_RESEARCH: "catalog_show_dates_research",
  TALENT_APPEARANCE: "catalog_talent_appearances",
  GENRE_EXPANSION: "catalog_genre_expansion",
  APPROACH_DEMO: "catalog_approach_demos",
  RISK_LOG: "catalog_research_risk_log",
  AUDIENCE_EVIDENCE: "catalog_audience_evidence",
};

/** external_refs entity_type per entity type (lineage + linkage-only dedup). */
const REF_ENTITY: Record<string, string> = {
  SOURCE: "catalog_sources",
  ORGANIZATION: "crm_organizations",
  VENUE: "venues_catalog",
  SERIES: "event_series",
  EDITION: "event_editions_staged",
  PRICING: "staged_pricing",
  CONTACT: "crm_contacts",
  OUTREACH: "crm_outreach",
  OCR: "ocr_queue",
  RESEARCH: "research_queue",
  DEMO_CANDIDATE: "demo_candidate",
  ENGINE_STAGING: "staging_item",
  // R3 expansion entities (external_refs lineage for the dedicated tables)
  TALENT: "catalog_talent",
  SHOW_DATE_RESEARCH: "catalog_show_dates_research",
  TALENT_APPEARANCE: "catalog_talent_appearances",
  GENRE_EXPANSION: "catalog_genre_expansion",
  APPROACH_DEMO: "catalog_approach_demos",
  RISK_LOG: "catalog_research_risk_log",
  AUDIENCE_EVIDENCE: "catalog_audience_evidence",
};

export interface AcceptOutcome {
  ok: boolean;
  code?: string;
  message?: string;
  run?: any;
}

function existingDomainRow(table: string, sourceSystem: string, externalId: string): any | null {
  return (
    db.query(`SELECT id, content_hash FROM ${table} WHERE source_system = ? AND external_id = ? LIMIT 1`)
      .get(sourceSystem, externalId) ?? null
  );
}

function existingRef(sourceSystem: string, externalId: string, entityType: string): any | null {
  return (
    db.query(
      `SELECT id, content_hash FROM external_refs
        WHERE source_system = ? AND external_id = ? AND entity_type = ? LIMIT 1`,
    )
    .get(sourceSystem, externalId, entityType) ?? null
  );
}

function writeExternalRef(
  entityType: string, entityId: string, run: any, externalId: string,
  contentHash: string, url: string | null,
): string {
  const id = `xref_${rid()}`;
  db.run(
    `INSERT INTO external_refs
       (id, entity_type, entity_id, source_system, external_id, url, kind,
        first_seen_run, content_hash, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [id, entityType, entityId, run.source_system, externalId, url, "workbook-row", run.id, contentHash, now(), now()],
  );
  return id;
}

function writePublicationAudit(
  subjectId: string, actor: string, reason: string,
): void {
  db.run(
    `INSERT INTO publication_audit (id, subject_type, subject_id, action, from_state, to_state, actor, at, reason)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [`pa_${rid()}`, "event_editions_staged", subjectId, "accept", "RESEARCH", "STAGED", actor, now(), reason],
  );
}

/**
 * Execute one run's PENDING plans into the registry. Idempotent by
 * construction: inserts are presence-checked on (source_system, external_id)
 * first; re-accepting an ACCEPTED/RECONCILED run finds zero PENDING rows and
 * is a no-op. Nothing outside the 14 catalog tables is written.
 */
export function runAcceptPipeline(runId: string, reviewer: string): AcceptOutcome {
  const run = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  if (!run || !run.source_system) return { ok: false, code: "NOT_FOUND", message: "import run not found" };
  if (run.status === "ROLLED_BACK" || run.status === "FAILED") {
    return { ok: false, code: "RUN_NOT_EXECUTABLE", message: `run status ${run.status} cannot be accepted` };
  }
  if (run.status === "ACCEPTED" || run.status === "RECONCILED") {
    return { ok: true, run }; // idempotent re-accept: no PENDING rows remain
  }
  if (run.status !== "PREVIEWED") {
    return { ok: false, code: "RUN_NOT_PREVIEWED", message: `run status ${run.status} has no preview pass to accept` };
  }

  const rows = (db
    .query("SELECT * FROM catalog_import_rows WHERE run_id = ? ORDER BY row_index")
    .all(runId) as any[]).map((r) => ({
    ...r,
    normalized: parseJson<Record<string, any>>(r.normalized_json) ?? {},
  }));

  const setDisposition = db.query(
    `UPDATE catalog_import_rows
        SET disposition = ?, disposition_reason = ?, entity_ref = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ?`,
  );
  /** Apply a disposition in the DB AND keep the in-memory row in step (the
   * documentation/residual/derived-rights passes below re-read these
   * values — a stale view would overwrite the phase loop's decisions). */
  const apply = (row: any, disposition: string, reason: string, entityRef: string | null): void => {
    setDisposition.run(disposition, reason, entityRef, reviewer, now(), row.id);
    row.disposition = disposition;
  };

  const tx = db.transaction(() => {
    for (const phase of ACCEPT_PHASES) {
      for (const row of rows) {
        if (row.entity_type !== phase || row.disposition !== "PENDING") continue;
        const externalId = nullIfBlank(row.external_id);
        if (!externalId) {
          // An entity row without identity cannot be executed — quarantine
          // (the plan pass already flagged ID_MISSING; never dropped).
          apply(row, "QUARANTINED", row.disposition_reason || "ID_MISSING", null);
          continue;
        }

        // ---- dedup decision (never overwrite: directive §7.3) ----
        const domainTable = DOMAIN_TABLE[phase];
        const existing = domainTable
          ? existingDomainRow(domainTable, run.source_system, externalId)
          : existingRef(run.source_system, externalId, REF_ENTITY[phase]);
        if (existing) {
          if (existing.content_hash === row.content_hash) {
            apply(row, "DUPLICATE", "DUPLICATE_ROW", existing.id ?? null);
          } else {
            apply(row, "CONFLICT", "ID_COLLISION_CONFLICT", existing.id ?? null);
          }
          continue;
        }

        // ---- insert (phase order guarantees FK parents) ----
        const entityRef = insertDomainEntity(phase, run, row, row.normalized, externalId);
        if (entityRef === null) {
          // Defensive: unsupported entity shape — quarantine, never drop (§5.2).
          apply(row, "QUARANTINED", "UNSUPPORTED_ENTITY_TYPE", null);
          continue;
        }
        apply(row, "ACCEPTED", "", entityRef);
      }
    }

    // Documentation rows: run metadata only (Agent B §4.1/§4.14/§4.15) —
    // linked to the run, never domain tables.
    for (const row of rows) {
      if (row.entity_type !== "UNKNOWN" || row.disposition !== "PENDING") continue;
      apply(row, "LINKED", "DOCUMENTATION_ROW", runId);
    }
    // Any residual PENDING row (should not exist): accounted, never dropped.
    for (const row of rows) {
      if (row.disposition === "PENDING") {
        apply(row, "QUARANTINED", "UNPLACED_ROW", null);
      }
    }

    // Derived rights: the fixture's RIGHTS_RESTRICTED demo rows carry an
    // explicit rights limitation for their event — recorded as asset_rights
    // (subject = the series, asset_kind ARTWORK, basis = the SRC- evidence ref).
    for (const row of rows) {
      if (row.entity_type !== "DEMO_CANDIDATE" || row.disposition !== "ACCEPTED") continue;
      if (row.normalized.demo_status !== "RIGHTS_RESTRICTED") continue;
      const subjectExternal = nullIfBlank(row.normalized.event_id);
      db.run(
        `INSERT INTO asset_rights (id, subject_type, subject_id, asset_kind, rights_status, basis, source_run, notes)
         VALUES (?,?,?,?,?,?,?,?)`,
        [
          `ar_${rid()}`,
          "SERIES",
          subjectExternal ?? "",
          "ARTWORK",
          "RESTRICTED",
          nullIfBlank(row.normalized.source_id),
          runId,
          nullIfBlank(row.normalized.status_reason),
        ],
      );
    }

    // Live counters from the rows themselves (single source of truth).
    const counts = countDispositions(runId);
    const stats = parseJson<any>(run.stats_json) ?? {};
    db.run(
      `UPDATE catalog_import_runs
          SET status = 'ACCEPTED', rows_accepted = ?, rows_linked = ?, rows_duplicates = ?,
              rows_quarantined = ?, finished_at = ?, accepted_at = ?, accepted_by = ?, stats_json = ?
        WHERE id = ?`,
      [
        counts.accepted, counts.linked, counts.duplicates, counts.quarantined,
        now(), now(), reviewer,
        JSON.stringify({ ...stats, ...counts, warned: counts.warned }),
        runId,
      ],
    );
  });
  tx();

  const updated = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  return { ok: true, run: updated };
}

/**
 * Insert one entity row; returns the surrogate id the row linked to (domain
 * table id, or the import-row id for linkage-only entities), null when the
 * entity type has no writer (defensive — quarantined by the caller).
 */
function insertDomainEntity(
  phase: EntityType, run: any, row: any, payload: Record<string, any>, externalId: string,
): string | null {
  const url = nullIfBlank(payload.source_url) ?? nullIfBlank(payload.website);
  switch (phase) {
    case "SOURCE": {
      const id = `csrc_${rid()}`;
      db.run(
        `INSERT INTO catalog_sources (id, source_system, label, kind, url, rights_note, first_seen_run, created_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        [id, run.source_system, nullIfBlank(payload.source_name), nullIfBlank(payload.source_type), nullIfBlank(payload.url), nullIfBlank(payload.rights_note), run.id, now()],
      );
      writeExternalRef("catalog_sources", id, run, externalId, row.content_hash, nullIfBlank(payload.url));
      return id;
    }
    case "ORGANIZATION": {
      const id = `corg_${rid()}`;
      db.run(
        `INSERT INTO crm_organizations
           (id, source_system, external_id, name, aliases_json, sector, market, city, country,
            priority, lead_stage, public_contact_evidence, verified, notes, first_seen_run,
            last_seen_at, content_hash)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.name),
          nullIfBlank(payload.alias_of) ? JSON.stringify({ alias_of: nullIfBlank(payload.alias_of) }) : null,
          nullIfBlank(payload.sector), nullIfBlank(payload.country), nullIfBlank(payload.city),
          nullIfBlank(payload.country), nullIfBlank(payload.priority), nullIfBlank(payload.lead_stage),
          null, payload.evidence_class === "VERIFIED_FACT" ? 1 : 0, nullIfBlank(payload.notes),
          run.id, now(), row.content_hash,
        ],
      );
      writeExternalRef("crm_organizations", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "VENUE": {
      const id = `cven_${rid()}`;
      db.run(
        `INSERT INTO venues_catalog
           (id, source_system, external_id, name, city, country, tz, capacity_observed,
            verified, notes, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.name), nullIfBlank(payload.city),
          nullIfBlank(payload.country), nullIfBlank(payload.timezone),
          payload.capacity_observed ?? null, payload.evidence_class === "VERIFIED_FACT" ? 1 : 0,
          nullIfBlank(payload.notes), row.content_hash, run.id,
        ],
      );
      writeExternalRef("venues_catalog", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "SERIES": {
      const id = `cser_${rid()}`;
      const organizerExternal = nullIfBlank(payload.organizer_org_id);
      const organizerId = organizerExternal ? orgIdByExternal(organizerExternal) : null;
      db.run(
        `INSERT INTO event_series
           (id, source_system, external_id, name, kind, organizer_org_id, market, market_scope,
            cadence, notes, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.name), nullIfBlank(payload.entity_type),
          organizerId, nullIfBlank(payload.country), toSchemaMarket(payload.market_scope),
          nullIfBlank(payload.date_status), nullIfBlank(payload.notes), row.content_hash, run.id,
        ],
      );
      writeExternalRef("event_series", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "EDITION": {
      const seriesExternal = nullIfBlank(payload.event_id);
      const seriesId = seriesExternal ? seriesIdByExternal(seriesExternal) : null;
      const venueExternal = nullIfBlank(payload.venue_id);
      const venueId = venueExternal ? venueIdByExternal(venueExternal) : null;
      const id = `cedt_${rid()}`;
      db.run(
        `INSERT INTO event_editions_staged
           (id, series_id, source_system, external_id, title, local_date, date_precision,
            time_local, tz, city, country, venue_id, status, price_from_minor, price_to_minor,
            currency, readiness, market_scope, edition_key, notes, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, seriesId, run.source_system, externalId, nullIfBlank(payload.edition_label),
          nullIfBlank(payload.date_local), nullIfBlank(payload.date_precision),
          nullIfBlank(payload.time_local), nullIfBlank(payload.timezone), nullIfBlank(payload.city),
          nullIfBlank(payload.country), venueId, editionStatusToSchema(payload),
          null, null, null, "STAGED", toSchemaMarket(payload.market_scope),
          nullIfBlank(payload.edition_key), nullIfBlank(payload.notes), row.content_hash, run.id,
        ],
      );
      writePublicationAudit(id, "catalog-import", `import run ${run.id} accepted edition ${externalId}`);
      writeExternalRef("event_editions_staged", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "PRICING": {
      const editionExternal = nullIfBlank(payload.edition_id);
      const editionId = editionExternal ? editionIdByExternal(editionExternal) : null;
      const id = `cprc_${rid()}`;
      db.run(
        `INSERT INTO staged_pricing (id, edition_id, kind, currency, amount_minor_from, amount_minor_to, observed_at, source_run, notes)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          id, editionId, nullIfBlank(payload.observation_type) ?? "SOURCE_OBSERVED",
          nullIfBlank(payload.currency), payload.amount_min ?? null, payload.amount_max ?? null,
          nullIfBlank(payload.observed_at), run.id, nullIfBlank(payload.notes),
        ],
      );
      writeExternalRef("staged_pricing", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "CONTACT": {
      const orgExternal = nullIfBlank(payload.org_id);
      const orgId = orgExternal ? orgIdByExternal(orgExternal) : null;
      const channel = nullIfBlank(payload.public_email) ? "email" : nullIfBlank(payload.public_phone) ? "phone" : null;
      const value = nullIfBlank(payload.public_email) ?? nullIfBlank(payload.public_phone);
      const id = `ccon_${rid()}`;
      db.run(
        `INSERT INTO crm_contacts (id, org_id, name, role, channel, value, visibility, evidence, source_run, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [
          id, orgId, nullIfBlank(payload.contact_point), nullIfBlank(payload.role), channel, value,
          "PUBLIC_EVIDENCE", nullIfBlank(payload.evidence), run.id, now(),
        ],
      );
      writeExternalRef("crm_contacts", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "OUTREACH": {
      const orgExternal = nullIfBlank(payload.org_id);
      const orgId = orgExternal ? orgIdByExternal(orgExternal) : null;
      const stage = orgExternal ? orgLeadStageByExternal(orgExternal) : null;
      const id = `cout_${rid()}`;
      db.run(
        `INSERT INTO crm_outreach (id, org_id, stage, status, owner, occurred_at, summary, next_action, source_run, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [
          id, orgId, stage ?? "NEW", nullIfBlank(payload.status), nullIfBlank(payload.owner),
          nullIfBlank(payload.last_attempt_date), nullIfBlank(payload.notes),
          nullIfBlank(payload.next_action), run.id, now(),
        ],
      );
      writeExternalRef("crm_outreach", id, run, externalId, row.content_hash, url);
      return id;
    }
    /* ---- R3 expansion entities (directive §3.3) ---- Each lands in its
     * dedicated research table; external_refs carries lineage + dedup.
     * extras_json preserves every unmapped source column verbatim — the
     * legacy `95` placeholder included (never reinterpreted). */
    case "TALENT": {
      const id = `ctal_${rid()}`;
      const mgmtExternal = nullIfBlank(payload.management_org_id);
      const mgmtId = mgmtExternal ? orgIdByExternal(mgmtExternal) : null;
      db.run(
        `INSERT INTO catalog_talent
           (id, source_system, external_id, name, talent_kind, country, base_city, market_scope,
            genre, management_org_id, website, evidence_class, notes, extras_json, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.name), nullIfBlank(payload.talent_kind),
          nullIfBlank(payload.country), nullIfBlank(payload.base_city), toSchemaMarket(payload.market_scope),
          nullIfBlank(payload.genre), mgmtId, nullIfBlank(payload.website), nullIfBlank(payload.evidence_class),
          nullIfBlank(payload.notes), payload.extras ? JSON.stringify(payload.extras) : null,
          row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_talent", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "SHOW_DATE_RESEARCH": {
      const id = `csdr_${rid()}`;
      db.run(
        `INSERT INTO catalog_show_dates_research
           (id, source_system, external_id, event_id, talent_id, date_local, date_precision, status,
            venue_hint, city, country, source_ref, source_url, evidence_class, notes, extras_json,
            content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.event_id), nullIfBlank(payload.talent_id),
          nullIfBlank(payload.date_local), nullIfBlank(payload.date_precision), nullIfBlank(payload.status),
          nullIfBlank(payload.venue_hint), nullIfBlank(payload.city), nullIfBlank(payload.country),
          nullIfBlank(payload.source_id), nullIfBlank(payload.source_url), nullIfBlank(payload.evidence_class),
          nullIfBlank(payload.notes), payload.extras ? JSON.stringify(payload.extras) : null,
          row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_show_dates_research", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "TALENT_APPEARANCE": {
      const id = `ctap_${rid()}`;
      db.run(
        `INSERT INTO catalog_talent_appearances
           (id, source_system, external_id, talent_id, event_id, edition_id, role, source_ref,
            evidence_class, notes, extras_json, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.talent_id), nullIfBlank(payload.event_id),
          nullIfBlank(payload.edition_id), nullIfBlank(payload.role), nullIfBlank(payload.source_id),
          nullIfBlank(payload.evidence_class), nullIfBlank(payload.notes),
          payload.extras ? JSON.stringify(payload.extras) : null, row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_talent_appearances", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "GENRE_EXPANSION": {
      const id = `cgex_${rid()}`;
      db.run(
        `INSERT INTO catalog_genre_expansion
           (id, source_system, external_id, proposed_genre, parent_category, keywords, rationale,
            status, source_ref, extras_json, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.proposed_genre), nullIfBlank(payload.parent_category),
          nullIfBlank(payload.keywords), nullIfBlank(payload.rationale), nullIfBlank(payload.status),
          nullIfBlank(payload.source_id), payload.extras ? JSON.stringify(payload.extras) : null,
          row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_genre_expansion", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "APPROACH_DEMO": {
      const id = `capd_${rid()}`;
      db.run(
        `INSERT INTO catalog_approach_demos
           (id, source_system, external_id, event_id, org_id, talent_id, candidate_title, priority,
            demo_scope, market_gate, asset_requirements, authorization_status, source_ref, notes,
            extras_json, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.event_id), nullIfBlank(payload.org_id),
          nullIfBlank(payload.talent_id), nullIfBlank(payload.candidate_title), nullIfBlank(payload.priority),
          nullIfBlank(payload.demo_scope) ?? "PRIVATE_PREVIEW_ONLY", nullIfBlank(payload.market_gate),
          nullIfBlank(payload.asset_requirements), nullIfBlank(payload.authorization_status),
          nullIfBlank(payload.source_id), nullIfBlank(payload.notes),
          payload.extras ? JSON.stringify(payload.extras) : null, row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_approach_demos", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "RISK_LOG": {
      const id = `crrl_${rid()}`;
      db.run(
        `INSERT INTO catalog_research_risk_log
           (id, source_system, external_id, risk_area, subject_ref, severity, status, opened_at,
            opened_at_precision, mitigation, owner, source_ref, notes, extras_json, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.risk_area), nullIfBlank(payload.subject_ref),
          nullIfBlank(payload.severity), nullIfBlank(payload.status), nullIfBlank(payload.opened_at),
          nullIfBlank(payload.opened_at_precision), nullIfBlank(payload.mitigation), nullIfBlank(payload.owner),
          nullIfBlank(payload.source_id), nullIfBlank(payload.notes),
          payload.extras ? JSON.stringify(payload.extras) : null, row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_research_risk_log", id, run, externalId, row.content_hash, url);
      return id;
    }
    case "AUDIENCE_EVIDENCE": {
      const id = `caue_${rid()}`;
      db.run(
        `INSERT INTO catalog_audience_evidence
           (id, source_system, external_id, event_id, talent_id, org_id, kind, value_observed, unit,
            observed_at, observed_at_precision, source_ref, source_url, evidence_class, notes,
            extras_json, content_hash, first_seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id, run.source_system, externalId, nullIfBlank(payload.event_id), nullIfBlank(payload.talent_id),
          nullIfBlank(payload.org_id), nullIfBlank(payload.kind), nullIfBlank(payload.value_observed),
          nullIfBlank(payload.unit), nullIfBlank(payload.observed_at), nullIfBlank(payload.observed_at_precision),
          nullIfBlank(payload.source_id), nullIfBlank(payload.source_url), nullIfBlank(payload.evidence_class),
          nullIfBlank(payload.notes), payload.extras ? JSON.stringify(payload.extras) : null,
          row.content_hash, run.id,
        ],
      );
      writeExternalRef("catalog_audience_evidence", id, run, externalId, row.content_hash, url);
      return id;
    }
    default: {
      // Linkage-only entities (OCR queue / research queue / demo candidates /
      // engine staging): the accepted import row IS the registry record —
      // external_refs carries the identity + the dedup key.
      writeExternalRef(REF_ENTITY[phase], row.id, run, externalId, row.content_hash, url);
      return row.id;
    }
  }
}

function toSchemaMarket(scope: unknown): string {
  // Client/workbook MarketScope OPERATIONAL_MARKET → schema OPERATIONAL.
  return scope === "OPERATIONAL_MARKET" || scope === "OPERATIONAL" ? "OPERATIONAL" : "RESEARCH_ONLY";
}

/** Edition status → the schema's staged-status vocabulary (HISTORICAL |
 * PROSPECTIVE | UNDATED), derived only from observed data. The contract's
 * own status vocabulary (HISTORICAL/CONFIRMED/PROVISIONAL/UNCONFIRMED) is
 * preserved in the import payload and is what the read surfaces serve. */
function editionStatusToSchema(payload: Record<string, any>): string {
  if (payload.status === "HISTORICAL") return "HISTORICAL";
  return nullIfBlank(payload.date_local) ? "PROSPECTIVE" : "UNDATED";
}

function orgLeadStageByExternal(externalId: string): string | null {
  const row = db
    .query("SELECT lead_stage FROM crm_organizations WHERE external_id = ? AND source_system IS NOT NULL LIMIT 1")
    .get(externalId) as { lead_stage: string } | undefined;
  return row ? row.lead_stage : null;
}

/* ================================================================== */
/* WRITE: the reconcile pipeline                                        */
/* ================================================================== */

/**
 * Recompute the still-PENDING rows' dispositions against current DB state
 * (which rows would now be DUPLICATE/CONFLICT). Already-applied rows
 * (ACCEPTED/LINKED/QUARANTINED/DUPLICATE/CONFLICT) never flip — reconciling
 * an accepted run is a no-op beyond the status transition. Updates run
 * counters + status RECONCILED.
 */
export function runReconcilePipeline(runId: string): AcceptOutcome {
  const run = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  if (!run || !run.source_system) return { ok: false, code: "NOT_FOUND", message: "import run not found" };
  if (run.status === "ROLLED_BACK" || run.status === "FAILED") {
    return { ok: false, code: "RUN_NOT_RECONCILEABLE", message: `run status ${run.status} cannot be reconciled` };
  }

  const rows = db.query("SELECT * FROM catalog_import_rows WHERE run_id = ? ORDER BY row_index").all(runId) as any[];
  const setDisposition = db.query(
    "UPDATE catalog_import_rows SET disposition = ?, disposition_reason = ?, entity_ref = ?, reviewed_at = ? WHERE id = ?",
  );

  const tx = db.transaction(() => {
    for (const row of rows) {
      if (row.disposition !== "PENDING") continue;
      const externalId = nullIfBlank(row.external_id);
      if (!externalId) continue;
      const domainTable = DOMAIN_TABLE[row.entity_type as EntityType];
      const existing = domainTable
        ? existingDomainRow(domainTable, run.source_system, externalId)
        : existingRef(run.source_system, externalId, REF_ENTITY[row.entity_type] ?? "unknown");
      if (!existing) continue;
      if (existing.content_hash === row.content_hash) {
        setDisposition.run("DUPLICATE", "DUPLICATE_ROW", existing.id ?? null, now(), row.id);
      } else {
        setDisposition.run("CONFLICT", "ID_COLLISION_CONFLICT", existing.id ?? null, now(), row.id);
      }
    }
    const counts = countDispositions(runId);
    const stats = parseJson<any>(run.stats_json) ?? {};
    db.run(
      `UPDATE catalog_import_runs
          SET status = 'RECONCILED', rows_accepted = ?, rows_linked = ?, rows_duplicates = ?,
              rows_quarantined = ?, finished_at = ?, stats_json = ?
        WHERE id = ?`,
      [
        counts.accepted, counts.linked, counts.duplicates, counts.quarantined, now(),
        JSON.stringify({ ...stats, ...counts, warned: counts.warned }),
        runId,
      ],
    );
  });
  tx();

  const updated = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  return { ok: true, run: updated };
}

export function countDispositions(runId: string): {
  rows_read: number; accepted: number; linked: number; duplicates: number;
  quarantined: number; conflicts: number; warned: number;
} {
  const rows = db.query("SELECT disposition, validation_status FROM catalog_import_rows WHERE run_id = ?").all(runId) as any[];
  const out = { rows_read: rows.length, accepted: 0, linked: 0, duplicates: 0, quarantined: 0, conflicts: 0, warned: 0 };
  for (const r of rows) {
    if (r.disposition === "ACCEPTED") out.accepted += 1;
    else if (r.disposition === "LINKED") out.linked += 1;
    else if (r.disposition === "DUPLICATE") out.duplicates += 1;
    else if (r.disposition === "QUARANTINED") out.quarantined += 1;
    else if (r.disposition === "CONFLICT") out.conflicts += 1;
    if (r.validation_status === "NEEDS_REVIEW") out.warned += 1;
  }
  return out;
}

/* ================================================================== */
/* WRITE: staff outreach log                                            */
/* ================================================================== */

export interface OutreachLogInputInternal {
  orgExternalId: string;
  stage: string;
  status: string;
  summary: string;
  nextAction: string | null;
  owner: string;
}

export function logStaffOutreach(input: OutreachLogInputInternal): { ok: boolean; code?: string; message?: string; record?: any } {
  const org = db
    .query("SELECT id, name, external_id FROM crm_organizations WHERE external_id = ? AND source_system IS NOT NULL LIMIT 1")
    .get(input.orgExternalId) as any;
  if (!org) return { ok: false, code: "ORG_NOT_FOUND", message: `organization ${input.orgExternalId} not found in the registry` };
  const id = `cout_${rid()}`;
  const stamp = now();
  db.run(
    `INSERT INTO crm_outreach (id, org_id, stage, status, owner, occurred_at, summary, next_action, source_run, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [id, org.id, input.stage, input.status, input.owner, stamp, input.summary, input.nextAction, null, stamp],
  );
  // Lineage: the staff action gets a minted OUT- identity in external_refs
  // (source_system "staff-console") — no SRC- evidence reference is invented.
  db.run(
    `INSERT INTO external_refs
       (id, entity_type, entity_id, source_system, external_id, url, kind,
        first_seen_run, content_hash, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [
      `xref_${rid()}`, "crm_outreach", id, "staff-console", `OUT-${rid().slice(0, 8)}`,
      null, "staff-log", null, null, stamp, stamp,
    ],
  );
  const row = db.query("SELECT * FROM crm_outreach WHERE id = ?").get(id) as any;
  return { ok: true, record: { ...row, org_external_id: org.external_id, org_name: org.name } };
}