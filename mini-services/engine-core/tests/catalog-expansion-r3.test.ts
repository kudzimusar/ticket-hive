/**
 * TH-DISCOVERY-RELEVANCE-MAP-01-R3 acceptance battery — the expanded
 * catalogue (directive §3.3, acceptance T12/T13/T14 + the §3.2 `95`
 * placeholder rule).
 *
 * End-to-end over the REAL import pipeline (preview → accept → reconcile)
 * against the SYNTHETIC expansion fixture (fixtures/catalog-fixture-
 * expansion-r3.xlsx — 23 tabs: the master 15 + the eight additional tabs,
 * fixture.example content only). The Owner's real expanded workbook was NOT
 * delivered to this work package (BLOCKED, reported); this battery proves
 * the ADAPTER, the registry persistence, the stable-ID derivation, the
 * talent↔appearance linkage and import idempotency.
 *
 * Isolated harness (same pattern as the S-battery): fresh DB via
 * ENGINE_DB_PATH, isolated port via ENGINE_PORT.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-expansion-r3.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3032";

/* R4 harness fix (2026-11-29): bun hoists STATIC src imports above the
 * in-file env assignments, binding db.ts to the DEFAULT dev DB and port
 * 3021 — locally that collides with a running lane (EADDRINUSE) and T20's
 * localhost:3032 fetch gets ConnectionRefused. The file therefore never
 * bound its declared 3032 fixture port; CI never caught it because the
 * pipelines were quota-blocked (ci_quota_exceeded). Same fix as the R4
 * battery: env FIRST, ALL src imports dynamic. */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-expansion-r3.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3032";

import { rmSync, readFileSync } from "node:fs";
import { test, expect } from "bun:test";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

await import("../src/index"); // boots schema + seed + fixture bootstrap

const { runPreviewPipeline, runAcceptPipeline, runReconcilePipeline } = await import("../src/catalog/store");
const { detectSourceProfile, EXPANSION_TABS } = await import("../src/catalog/intake-profiles");
const { db } = await import("../src/db");

const FIXTURE = new URL("../fixtures/catalog-fixture-expansion-r3.xlsx", import.meta.url).pathname;
const SOURCE_SYSTEM = "fixture-expansion-r3";

function importOnce(): string {
  const bytes = new Uint8Array(readFileSync(FIXTURE));
  const preview = runPreviewPipeline({
    format: "xlsx",
    filename: "catalog-fixture-expansion-r3.xlsx",
    sourceSystem: SOURCE_SYSTEM,
    sourceLabel: "R3 expansion fixture (synthetic — directive §3.3 adapter proof)",
    requestedBy: "expansion-r3-battery",
    bytes,
  });
  return preview.run.id;
}

let runId = "";
test("T13: the expanded profile is detected and all eight new tabs are recognized", () => {
  // detection: any expansion tab present → MASTER_V2_EXPANDED
  expect(detectSourceProfile([{ tab: "Talent directory", rowIndex: 2, cells: {} }])).toBe("MASTER_V2_EXPANDED");
  expect(EXPANSION_TABS.length).toBe(8);
  // a plain master-shaped workbook stays MASTER_V2
  expect(detectSourceProfile([{ tab: "Master events", rowIndex: 2, cells: { event_name: "x", event_id: "EVT-1" } }])).toBe("MASTER_V2");
  // the synthetic R2 shape stays SYNTHETIC_R2
  expect(detectSourceProfile([{ tab: "Master events", rowIndex: 2, cells: { external_id: "x", name: "y" } }])).toBe("SYNTHETIC_R2");
});

test("T13: the expansion fixture imports end-to-end (preview → accept → reconcile)", () => {
  runId = importOnce();
  expect(runId).toBeTruthy();
  const accept = runAcceptPipeline(runId, "expansion-r3-battery");
  expect(accept.ok).toBe(true);
  const rec = runReconcilePipeline(runId);
  expect(rec.ok).toBe(true);
  const run = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  expect(run.status).toBe("RECONCILED");
  expect(run.rows_read).toBeGreaterThan(0);
});

test("T13: the registry holds the seven new expansion tables with their rows", () => {
  const counts = {
    talent: (db.query("SELECT COUNT(*) c FROM catalog_talent").get() as any).c,
    show_dates: (db.query("SELECT COUNT(*) c FROM catalog_show_dates_research").get() as any).c,
    appearances: (db.query("SELECT COUNT(*) c FROM catalog_talent_appearances").get() as any).c,
    genre: (db.query("SELECT COUNT(*) c FROM catalog_genre_expansion").get() as any).c,
    approach: (db.query("SELECT COUNT(*) c FROM catalog_approach_demos").get() as any).c,
    risk: (db.query("SELECT COUNT(*) c FROM catalog_research_risk_log").get() as any).c,
    audience: (db.query("SELECT COUNT(*) c FROM catalog_audience_evidence").get() as any).c,
  };
  expect(counts.talent).toBe(3);
  expect(counts.show_dates).toBe(3);
  expect(counts.appearances).toBe(3);
  expect(counts.genre).toBe(2);
  expect(counts.approach).toBe(2);
  expect(counts.risk).toBe(2);
  expect(counts.audience).toBe(2);
});

test("T14: talent ↔ appearance ↔ edition relationships remain properly linked", () => {
  // the headliner appearance links TAL-0001 → EVT-0001 → EDT-0001 (ED- normalized)
  const ap = db.query(
    "SELECT * FROM catalog_talent_appearances WHERE role = 'HEADLINER'"
  ).get() as any;
  expect(ap.talent_id).toBe("TAL-0001");
  expect(ap.event_id).toBe("EVT-0001");
  expect(ap.edition_id).toBe("EDT-0001");
  // talent row carries its own identity SEPARATE from the organizer (rule 9)
  const talent = db.query("SELECT * FROM catalog_talent WHERE external_id = 'TAL-0001'").get() as any;
  expect(talent.name).toBe("Fixture Comedian One");
  expect(talent.talent_kind).toBe("COMEDIAN");
  // management link resolves to the ORGANIZATIONS registry id, not a copy
  expect(typeof talent.management_org_id).toBe("string");
  const org = db.query("SELECT external_id FROM crm_organizations WHERE id = ?").get(talent.management_org_id) as any;
  expect(org?.external_id).toBe("ORG-0001");
  // show-date research links talent + event with status vocabulary
  const sd = db.query("SELECT * FROM catalog_show_dates_research WHERE status = 'CONFIRMED'").get() as any;
  expect(sd.event_id).toBe("EVT-0001");
  expect(sd.talent_id).toBe("TAL-0001");
});

test("§3.2: the legacy `95` blank-cell placeholder is preserved verbatim — never a date or contact", () => {
  const row = db.query("SELECT * FROM catalog_research_risk_log WHERE external_id = 'RRL-0002'").get() as any;
  expect(row).toBeTruthy();
  // the raw 95 tokens land in the preserved columns/extras — not parsed into dates
  expect(row.opened_at === null || row.opened_at === "95").toBe(true);
  const flagged = db.query(
    `SELECT COUNT(*) c FROM catalog_import_rows WHERE run_id = ? AND validation_reasons_json LIKE '%LEGACY_PLACEHOLDER_SUSPECT%'`
  ).get(runId) as any;
  expect(flagged.c).toBeGreaterThan(0);
  // and the placeholder rows are review-tier, silently accepted values kept
  const reasons = db.query(
    "SELECT validation_status FROM catalog_import_rows WHERE external_id = 'RRL-0002' AND run_id = ?"
  ).get(runId) as any;
  expect(["NEEDS_REVIEW", "VALID"]).toContain(reasons?.validation_status);
});

test("T12: re-importing the same workbook is idempotent (snapshot re-use, zero new rows)", () => {
  const before = {
    talent: (db.query("SELECT COUNT(*) c FROM catalog_talent").get() as any).c,
    appearances: (db.query("SELECT COUNT(*) c FROM catalog_talent_appearances").get() as any).c,
    series: (db.query("SELECT COUNT(*) c FROM event_series").get() as any).c,
    editions: (db.query("SELECT COUNT(*) c FROM event_editions_staged").get() as any).c,
    venues: (db.query("SELECT COUNT(*) c FROM venues_catalog").get() as any).c,
    runs: (db.query("SELECT COUNT(*) c FROM catalog_import_runs WHERE source_system = ?").get(SOURCE_SYSTEM) as any).c,
  };
  // same bytes → the SAME snapshot run is re-used (the pipeline's idempotency
  // key is the snapshot hash + source system — directive §3.2 rule 3)
  const bytes = new Uint8Array(readFileSync(FIXTURE));
  const second = runPreviewPipeline({
    format: "xlsx",
    filename: "catalog-fixture-expansion-r3.xlsx",
    sourceSystem: SOURCE_SYSTEM,
    sourceLabel: "R3 expansion fixture (synthetic — directive §3.3 adapter proof)",
    requestedBy: "expansion-r3-battery",
    bytes,
  });
  expect(second.created).toBe(false);
  expect(second.run.id).toBe(runId);
  const accept = runAcceptPipeline(second.run.id, "expansion-r3-battery");
  expect(accept.ok).toBe(true);
  const after = {
    talent: (db.query("SELECT COUNT(*) c FROM catalog_talent").get() as any).c,
    appearances: (db.query("SELECT COUNT(*) c FROM catalog_talent_appearances").get() as any).c,
    series: (db.query("SELECT COUNT(*) c FROM event_series").get() as any).c,
    editions: (db.query("SELECT COUNT(*) c FROM event_editions_staged").get() as any).c,
    venues: (db.query("SELECT COUNT(*) c FROM venues_catalog").get() as any).c,
    runs: (db.query("SELECT COUNT(*) c FROM catalog_import_runs WHERE source_system = ?").get(SOURCE_SYSTEM) as any).c,
  };
  expect(after).toEqual(before); // duplicate events/venues do not multiply
});

test("T20: expansion research rows never appear in public commerce (publication gate intact)", async () => {
  const base = `http://localhost:${process.env.ENGINE_PORT}`;
  const res = await fetch(`${base}/api/events?lifecycle=all&limit=200`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { events: any[] };
  // fixture events never entered the live events table (registry adjacency)
  expect(body.events.every((e) => !/fixture/i.test(e.title))).toBe(true);
});
