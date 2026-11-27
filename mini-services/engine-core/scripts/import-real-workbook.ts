/**
 * LR03 §4 — real master workbook import (preview + accept) against a
 * HERMETIC scratch engine DB. Proves the full importer path on the real
 * data: parse → profile-adapt → normalize → plan → durable run rows →
 * reviewer accept → registry linkage. Never touches the dev engine DB
 * (TH_DB_PATH points at a scratch file) and never writes commerce.
 *
 * Usage:
 *   TH_DB_PATH=/tmp/th-import/engine.db bun scripts/import-real-workbook.ts
 */
import { readFileSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const DB = process.env.TH_DB_PATH;
if (!DB || DB === "data/engine.db") {
  console.error("refusing to run against the default engine DB — set TH_DB_PATH to a scratch file");
  process.exit(2);
}
mkdirSync(dirname(DB), { recursive: true });

/* Import the engine AFTER the env is set (db.ts binds at module load). */
const { runPreviewPipeline, runAcceptPipeline, runReconcilePipeline } = await import("../src/catalog/store");
const { ensureSubmissionBootstrap } = await import("../src/submissions/store");

ensureSubmissionBootstrap();

const path = process.argv[2] ?? "/home/z/my-project/private/master-catalogue-v2.xlsx";
const bytes = new Uint8Array(readFileSync(path));

const t0 = Date.now();
const preview = runPreviewPipeline({
  format: "xlsx",
  filename: "master-catalogue-v2.xlsx",
  sourceSystem: "gdrive:master-catalogue-v2",
  sourceLabel: "TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2 (authenticated export)",
  requestedBy: "lr03-importer",
  bytes,
});
const run: any = preview.run;
console.log(`preview: run=${run.id} created=${preview.created} in ${Date.now() - t0}ms`);
console.log("counters:", JSON.stringify(run.stats_json ? JSON.parse(run.stats_json).summary : preview.summary));

/* idempotency proof: the same bytes again must NOT create a second run */
const again = runPreviewPipeline({
  format: "xlsx",
  filename: "master-catalogue-v2.xlsx",
  sourceSystem: "gdrive:master-catalogue-v2",
  sourceLabel: "same",
  requestedBy: "lr03-importer",
  bytes,
});
console.log(`idempotency: second preview created=${again.created} (must be false)`);

/* reviewer accept pass — links entities into the registry */
const outcome = runAcceptPipeline(run.id, "lr03-reviewer");
const run2: any = outcome.run;
console.log("accept:", JSON.stringify({ ok: outcome.ok, code: outcome.code, rows_accepted: run2?.rows_accepted, rows_linked: run2?.rows_linked, rows_quarantined: run2?.rows_quarantined, status: run2?.status }));

/* reconcile pass */
const recon = runReconcilePipeline(run.id);
const run3: any = recon.run;
console.log("reconcile:", JSON.stringify({ ok: recon.ok, rows_linked: run3?.rows_linked, status: run3?.status }));

/* Registry counts after accept (the private catalogue state). */
const { db } = await import("../src/db");
for (const [label, sql] of [
  ["crm_organizations", "SELECT COUNT(*) c FROM crm_organizations"],
  ["crm_contacts", "SELECT COUNT(*) c FROM crm_contacts"],
  ["crm_outreach", "SELECT COUNT(*) c FROM crm_outreach"],
  ["event_series", "SELECT COUNT(*) c FROM event_series"],
  ["venues_catalog", "SELECT COUNT(*) c FROM venues_catalog"],
  ["event_editions_staged", "SELECT COUNT(*) c FROM event_editions_staged"],
  ["staged_pricing", "SELECT COUNT(*) c FROM staged_pricing"],
  ["catalog_sources", "SELECT COUNT(*) c FROM catalog_sources"],
  ["external_refs", "SELECT COUNT(*) c FROM external_refs"],
  ["events (commerce — MUST be untouched by import)", "SELECT COUNT(*) c FROM events"],
] as const) {
  console.log(`registry ${label}:`, (db.query(sql).get() as any).c);
}
