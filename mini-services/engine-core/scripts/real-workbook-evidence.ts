/**
 * TH-WORKSHEET-EVENTS-01-R4-LR01 — real-workbook importer evidence run.
 *
 * Drives the ACTUAL import pipeline at the corrected head against the REAL
 * authorized 15-tab master workbook (and its documented re-export):
 *
 *   preview → row-level validation (per-tab matrix) → accept → reconcile
 *   → idempotent re-import (duplicate detection) → re-export re-import
 *   (changed-content conflict surface) → authorization checks on the
 *   accepted editions (registry → draft conversion gates) → commerce
 *   boundary assertions.
 *
 * Hermetic: fresh scratch DB + isolated port. Nothing here touches the live
 * engine DB, and the workbook bytes are never committed (owner-supplied
 * runtime input).
 */
process.env.ENGINE_DB_PATH = "/tmp/tht-r4lr01-realwb.db";
process.env.TH_PORT = "3038";
process.env.ENGINE_PORT = "3038";
process.env.ENGINE_DEMO_TOKENS = "1";
process.env.TH_SUBMISSION_MAIL_MODE = "local-dev";
process.env.TH_MAIL_OUTBOX_DIR = "/tmp/tht-r4lr01-realwb-outbox";

import { rmSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

rmSync(process.env.ENGINE_DB_PATH, { force: true });
rmSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true, force: true });
mkdirSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true });

const ORIGINAL = "/home/z/my-project/upload/TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2.xlsx";
const REEXPORT = "/home/z/my-project/upload/TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2 (1).xlsx";

await import("../src/index");

const { db } = await import("../src/db");
const { runPreviewPipeline, runAcceptPipeline, runReconcilePipeline } = await import("../src/catalog/store");
const { draftsFromEditions, recordAuthorization, draftDetail } = await import("../src/catalog/event-drafts");

const sha256 = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
const counts = (sql: string) => (db.query(sql).get() as any);

const ADMIN = { id: "u_admin", email: "admin@tickethive.africa", name: "Thandi (Admin)", role: "admin" };

const evidence: any = {
  started_at: new Date().toISOString(),
  head: process.env.R4LR01_HEAD ?? "(set R4LR01_HEAD to the exact commit SHA at run time)",
  originals: {
    "15-tab original": { path: ORIGINAL, sha256: sha256(ORIGINAL) },
    "15-tab re-export": { path: REEXPORT, sha256: sha256(REEXPORT) },
    "23-tab expanded (required)": { sha256_required: "01eb8bcd38705a28b6007b157b2921dc908735ad3cd4b45e9410b9c5514bcfed", status: "NOT PRESENT in the executing environment — Owner delivery required" },
  },
  steps: [],
};
const step = (name: string, data: any) => { evidence.steps.push({ name, ...data }); console.log(`— ${name}`); console.log(JSON.stringify(data, null, 1).slice(0, 1200)); };

/* ---- 0. baseline commerce boundary ---- */
const eventsBefore = counts("SELECT COUNT(*) c, SUM(publication_status='PUBLISHED') p, SUM(publication_status='UNPUBLISHED') u FROM events");
step("baseline events table (before import)", eventsBefore);

/* ---- 1. preview the REAL original ---- */
const bytes = new Uint8Array(readFileSync(ORIGINAL));
const preview = runPreviewPipeline({ format: "xlsx", filename: "TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2.xlsx", sourceSystem: "r4lr01-real-original", sourceLabel: "r4lr01", requestedBy: "r4lr01-agent", bytes });
const run: any = preview.run;
const stats = JSON.parse(run.stats_json ?? "{}");
step("preview: real 15-tab original", {
  run_id: run.id, created: preview.created, status: run.status,
  counters: stats.counters ?? run.counters,
  tab_manifest: stats.tabManifest ?? run.tab_manifest,
});

/* ---- 2. the per-tab PREVIEW matrix (validation_status view) ---- */
const previewRows = db.query("SELECT source_tab AS tab, validation_status, COUNT(*) n FROM catalog_import_rows WHERE run_id = ? GROUP BY source_tab, validation_status ORDER BY source_tab, validation_status").all(run.id) as any[];
const previewMatrix: Record<string, Record<string, number>> = {};
for (const r of previewRows) (previewMatrix[r.tab] ??= {})[r.validation_status] = r.n;
step("preview: tab-by-tab validation-status matrix", { tabs: previewMatrix, tab_count: Object.keys(previewMatrix).length });

/* ---- 3. accept + reconcile ---- */
const accept = runAcceptPipeline(run.id, "r4lr01-agent");
step("accept", { ok: accept.ok, code: accept.code, message: accept.message?.slice(0, 300) });
const reconcile = runReconcilePipeline(run.id);
step("reconcile", { ok: reconcile.ok, code: reconcile.code, message: reconcile.message?.slice(0, 300) });

/* ---- 3b. the FINAL tab-by-tab disposition matrix + explained exceptions ---- */
const rows = db.query("SELECT source_tab AS tab, disposition, COUNT(*) n FROM catalog_import_rows WHERE run_id = ? GROUP BY source_tab, disposition ORDER BY source_tab, disposition").all(run.id) as any[];
const tabMatrix: Record<string, Record<string, number>> = {};
for (const r of rows) (tabMatrix[r.tab] ??= {})[r.disposition] = r.n;
step("final tab-by-tab disposition matrix (after accept+reconcile)", { tabs: tabMatrix, tab_count: Object.keys(tabMatrix).length });

const exceptions = db.query(
  "SELECT source_tab AS tab, external_id, disposition, disposition_reason FROM catalog_import_rows WHERE run_id = ? AND disposition NOT IN ('ACCEPTED','LINKED') ORDER BY source_tab, external_id LIMIT 400",
).all(run.id) as any[];
const exceptionSummary: Record<string, number> = {};
for (const e of exceptions) exceptionSummary[`${e.tab}:${e.disposition}`] = (exceptionSummary[`${e.tab}:${e.disposition}`] ?? 0) + 1;
step("exceptions (non-accepted rows, after accept)", { count: exceptions.length, summary: exceptionSummary, sample: exceptions.slice(0, 20) });

const registry = {
  organizations: counts("SELECT COUNT(*) c FROM crm_organizations")?.c,
  contacts: counts("SELECT COUNT(*) c FROM crm_contacts")?.c,
  series: counts("SELECT COUNT(*) c FROM event_series")?.c,
  editions: counts("SELECT COUNT(*) c FROM event_editions_staged")?.c,
  editions_operational: counts("SELECT COUNT(*) c FROM event_editions_staged WHERE market_scope='OPERATIONAL'")?.c,
  editions_research_only: counts("SELECT COUNT(*) c FROM event_editions_staged WHERE market_scope='RESEARCH_ONLY'")?.c,
  venues: counts("SELECT COUNT(*) c FROM venues_catalog")?.c,
  staged_pricing: counts("SELECT COUNT(*) c FROM staged_pricing")?.c,
  staged_pricing_authorized_offer: counts("SELECT COUNT(*) c FROM staged_pricing WHERE kind='AUTHORIZED_OFFER'")?.c,
  sources: counts("SELECT COUNT(*) c FROM catalog_sources")?.c,
  external_refs: counts("SELECT COUNT(*) c FROM external_refs")?.c,
};
step("registry after accept+reconcile", registry);

/* ---- 5. idempotent re-import (duplicate import test, real bytes) ---- */
const rePreview = runPreviewPipeline({ format: "xlsx", filename: "same.xlsx", sourceSystem: "r4lr01-real-original", sourceLabel: "r4lr01", requestedBy: "r4lr01-agent", bytes });
step("idempotent re-import of identical bytes", { run_id: rePreview.run.id, created: rePreview.created, same_run: rePreview.run.id === run.id });

/* ---- 6. re-export re-import (different snapshot hash → duplicate/conflict surface) ---- */
const bytes2 = new Uint8Array(readFileSync(REEXPORT));
const rePreview2 = runPreviewPipeline({ format: "xlsx", filename: "reexport.xlsx", sourceSystem: "r4lr01-real-original", sourceLabel: "r4lr01", requestedBy: "r4lr01-agent", bytes: bytes2 });
const run2: any = rePreview2.run;
const dupRows = db.query("SELECT disposition, COUNT(*) n FROM catalog_import_rows WHERE run_id = ? GROUP BY disposition").all(run2.id) as any[];
step("re-export re-import (changed content)", { run_id: run2.id, created: rePreview2.created, dispositions: dupRows });
if (rePreview2.created) {
  const acc2 = runAcceptPipeline(run2.id, "r4lr01-agent");
  step("re-export accept", { ok: acc2.ok, code: acc2.code });
  const registry2 = { organizations: counts("SELECT COUNT(*) c FROM crm_organizations")?.c, series: counts("SELECT COUNT(*) c FROM event_series")?.c, editions: counts("SELECT COUNT(*) c FROM event_editions_staged")?.c, venues: counts("SELECT COUNT(*) c FROM venues_catalog")?.c };
  step("registry after re-export accept (multiplication check)", registry2);
}

/* ---- 7. authorization checks: OPERATIONAL editions → draft conversion gates ---- */
const operationalIds = (db.query("SELECT id FROM event_editions_staged WHERE market_scope = 'OPERATIONAL' LIMIT 25").all() as any[]).map((r) => r.id);
const noAuth = draftsFromEditions({ editionIds: operationalIds }, { id: "u_staff", email: "staff@tickethive.africa", name: "S", role: "staff" });
const byDisp: Record<string, number> = {};
for (const o of noAuth.outcomes) byDisp[o.disposition] = (byDisp[o.disposition] ?? 0) + 1;
step("edition conversion WITHOUT recorded authorization", { editions_tried: operationalIds.length, dispositions: byDisp });

/* record an org authorization for one organizing organization and convert one edition */
const ed = db.query(
  "SELECT e.id, e.external_id, s.organizer_org_id FROM event_editions_staged e LEFT JOIN event_series s ON s.id = e.series_id WHERE e.market_scope='OPERATIONAL' AND s.organizer_org_id IS NOT NULL LIMIT 1",
).get() as any;
let authorizedConversion: any = null;
if (ed) {
  const rec = recordAuthorization({ subject_type: "organization", subject_id: ed.organizer_org_id, decision: "GRANTED", basis: "real-binary evidence run: org-level grant (battery basis, not a real organizer claim)", rights_scope: "ALL" }, ADMIN);
  const conv = draftsFromEditions({ editionIds: [ed.id] }, { id: "u_staff", email: "staff@tickethive.africa", name: "S", role: "staff" });
  authorizedConversion = { recorded: rec.ok, outcomes: conv.outcomes.map((o) => ({ disposition: o.disposition, reasons: o.reasons })) };
  const created = conv.outcomes.find((o) => o.disposition === "DRAFT_CREATED");
  if (created) {
    const d = draftDetail(created.draft_id!);
    authorizedConversion.draft = {
      publication_status: d.event.publication_status,
      unresolved: d.draft.unresolved,
      tiers: d.tiers.map((t: any) => ({ name: t.name, price_minor: t.price_minor, remaining: t.remaining, capacity: t.capacity })),
      market: d.event.market,
      owner_id: d.owner?.owner_id,
    };
  }
} else {
  authorizedConversion = { note: "no OPERATIONAL edition with an organizer_org_id link present in this dataset" };
}
step("edition conversion WITH a recorded org authorization (zero-inventory tiers, UNPUBLISHED)", authorizedConversion);

/* ---- 8. commerce boundary after everything ---- */
const eventsAfter = counts("SELECT COUNT(*) c, SUM(publication_status='PUBLISHED') p, SUM(publication_status='UNPUBLISHED') u FROM events");
step("events table after the whole run", eventsAfter);
const drafts = db.query("SELECT COUNT(*) c FROM event_draft_meta").get() as any;
step("event_draft_meta rows (only from the authorized conversion above)", drafts);

evidence.finished_at = new Date().toISOString();
writeFileSync("/home/z/my-project/download/r4lr01-real-workbook-evidence.json", JSON.stringify(evidence, null, 2));
console.log("\nevidence written to download/r4lr01-real-workbook-evidence.json");
process.exit(0);
