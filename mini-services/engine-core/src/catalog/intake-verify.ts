/**
 * TicketHive engine-core — catalog intake parser verification (task 2-d).
 * TH-CATALOG-INGEST-UX-01-LR01-R2.
 *
 * Runnable: cd mini-services/engine-core && bun src/catalog/intake-verify.ts
 *
 * Verifies src/catalog/intake.ts against the directive-derived demonstration
 * fixture (fixtures/README.md — NOT the Google workbook snapshot): parses
 * BOTH delivery shapes (xlsx + flattened CSV), asserts row-count and
 * content-hash parity between them, the 16 directive EVT ids, the contract
 * §6 edge-case matrix, and prints a per-tab summary + PASS/FAIL.
 */
import { readFileSync } from "node:fs";
import {
  parseIntakeXlsx,
  parseIntakeCsv,
  normalizeRow,
  planRows,
  neutralizeCell,
  type NormalizedRow,
  type RowPlan,
} from "./intake";

const FIXTURE_XLSX = new URL("../../fixtures/catalog-fixture-r2.xlsx", import.meta.url);
const FIXTURE_CSV = new URL("../../fixtures/catalog-fixture-r2.csv", import.meta.url);

/** Expected per-tab row counts (fixtures/README.md + data contract §1). */
const EXPECTED_TAB_ROWS: Record<string, number> = {
  "Read me": 9, "Master events": 20, "Organizations": 14, "Editions": 18,
  "Pricing": 12, "Venues": 12, "Contacts": 6, "Outreach": 14,
  "Demo catalogue": 10, "Engine staging": 10, "OCR intake": 10, "Sources": 12,
  "Research queue": 8, "Repo mapping": 15, "Dictionary": 20,
};

/** The 16 directive-named EVT records (directive §4, verbatim ids). */
const DIRECTIVE_EVT_IDS = [
  "EVT-0001", "EVT-0002", "EVT-0003", "EVT-0004", "EVT-0010", "EVT-0011",
  "EVT-0014", "EVT-0030", "EVT-0103", "EVT-0104", "EVT-0110", "EVT-0138",
  "EVT-0141", "EVT-0142", "EVT-0154", "EVT-0165",
];

const failures: string[] = [];
let checks = 0;

function check(name: string, cond: boolean, detail?: string): void {
  checks += 1;
  if (cond) {
    console.log(`  ok  ${name}`);
  } else {
    const msg = `  FAIL ${name}${detail ? ` — ${detail}` : ""}`;
    console.log(msg);
    failures.push(msg);
  }
}

function byId(rows: NormalizedRow[], id: string): NormalizedRow | undefined {
  return rows.find((r) => r.externalId === id);
}

function reasonsOf(row: NormalizedRow | undefined): string[] {
  return row?.validationReasons ?? [];
}

/* ---------- parse both delivery shapes ---------- */

console.log("catalog intake verification — fixture catalog-fixture-r2 (NOT the workbook snapshot)\n");
console.log("[1] parse both formats");
const rawXlsx = parseIntakeXlsx(new Uint8Array(readFileSync(FIXTURE_XLSX)));
const rawCsv = parseIntakeCsv(readFileSync(FIXTURE_CSV, "utf8"));
console.log(`  xlsx rows: ${rawXlsx.length}  csv rows: ${rawCsv.length}`);

check("row counts identical across formats (190)", rawXlsx.length === rawCsv.length && rawXlsx.length === 190,
  `xlsx=${rawXlsx.length} csv=${rawCsv.length}`);

/* ---------- per-tab counts (both formats + expected) ---------- */

console.log("\n[2] per-tab row counts");
const tabCounts = (rows: typeof rawXlsx): Map<string, number> => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.tab, (m.get(r.tab) ?? 0) + 1);
  return m;
};
const xlsxTabs = tabCounts(rawXlsx);
const csvTabs = tabCounts(rawCsv);
let tabsMatch = true;
for (const [tab, expected] of Object.entries(EXPECTED_TAB_ROWS)) {
  const x = xlsxTabs.get(tab) ?? 0;
  const c = csvTabs.get(tab) ?? 0;
  if (x !== expected || c !== expected) {
    tabsMatch = false;
    failures.push(`  FAIL tab count ${tab}: expected=${expected} xlsx=${x} csv=${c}`);
  }
}
check("all 15 tab counts match README expectations in BOTH formats", tabsMatch);
check("tab name sets identical", new Set([...xlsxTabs.keys()]).size === new Set([...csvTabs.keys()]).size
  && [...xlsxTabs.keys()].every((t) => csvTabs.has(t)));

/* ---------- normalize + plan (xlsx path authoritative, csv parity) ---------- */

const normXlsx = rawXlsx.map(normalizeRow);
const normCsv = rawCsv.map(normalizeRow);
const { plans, summary } = planRows(normXlsx);
const planCsv = planRows(normCsv);

console.log("\n[3] xlsx ↔ csv normalization parity (content hashes)");
const hashMultiset = (rows: NormalizedRow[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.contentHash, (m.get(r.contentHash) ?? 0) + 1);
  return m;
};
const hx = hashMultiset(normXlsx);
const hc = hashMultiset(normCsv);
let hashParity = hx.size === hc.size;
for (const [h, count] of hx) {
  if (hc.get(h) !== count) { hashParity = false; break; }
}
check("content-hash multisets identical (every row normalizes to the same content in both formats)", hashParity,
  `xlsx distinct=${hx.size} csv distinct=${hc.size}`);
check("plan summaries identical across formats",
  JSON.stringify(summary) === JSON.stringify(planCsv.summary));

/* ---------- directive ids ---------- */

console.log("\n[4] directive records");
const masterIds = new Set(normXlsx.filter((r) => r.tab === "Master events").map((r) => r.externalId));
const missingIds = DIRECTIVE_EVT_IDS.filter((id) => !masterIds.has(id));
check("all 16 directive EVT ids present in Master events (both formats)", missingIds.length === 0,
  `missing: ${missingIds.join(", ") || "none"}`);
const masterIdsCsv = new Set(normCsv.filter((r) => r.tab === "Master events").map((r) => r.externalId));
check("16 directive EVT ids present in CSV path too",
  DIRECTIVE_EVT_IDS.every((id) => masterIdsCsv.has(id)));

/* ---------- edge cases (contract §6) ---------- */

console.log("\n[5] edge cases");
// (a) exact duplicate pair collapses to DUPLICATE
const dupPlans = plans.filter((p: RowPlan) => p.disposition === "DUPLICATE");
check("OCR-0009 exact duplicate pair collapses to exactly one DUPLICATE row",
  dupPlans.length === 1 && dupPlans[0].externalId === "OCR-0009" && dupPlans[0].dispositionReason === "DUPLICATE_ROW",
  `duplicates=${dupPlans.length} summary.duplicates=${summary.duplicates}`);
check("summary.duplicates === 1", summary.duplicates === 1);
const ocr0009First = plans.find((p) => p.externalId === "OCR-0009" && p.disposition !== "DUPLICATE");
check("first OCR-0009 occurrence kept (ACCEPTED, not collapsed)",
  ocr0009First !== undefined && ocr0009First.disposition === "ACCEPTED");

// (b) invalid currency ZWL99
const prc0011 = byId(normXlsx, "PRC-0011");
check("PRC-0011 currency 'ZWL99' → CURRENCY_INVALID + INVALID",
  prc0011?.validationStatus === "INVALID" && reasonsOf(prc0011).includes("CURRENCY_INVALID"),
  `status=${prc0011?.validationStatus} reasons=${reasonsOf(prc0011).join(",")}`);
check("PRC-0011 minor_unit_exponent null (not derivable)",
  prc0011?.normalized.minor_unit_exponent === null);

// (c) formula-injection neutralization
const evt9003 = byId(normXlsx, "EVT-9003");
check("EVT-9003 formula cell neutralized (FORMULA_NEUTRALIZED reason, row stays valid)",
  reasonsOf(evt9003).includes("FORMULA_NEUTRALIZED") && evt9003?.validationStatus === "VALID",
  `status=${evt9003?.validationStatus} reasons=${reasonsOf(evt9003).join(",")}`);
check("EVT-9003 normalized notes carry the apostrophe-escaped form",
  typeof evt9003?.normalized.notes === "string" && String(evt9003.normalized.notes).startsWith("'=HYPERLINK("));
check("neutralizeCell('=HYPERLINK(…)') prefixes the apostrophe",
  neutralizeCell('=HYPERLINK("http://evil.example","click")') === "'=HYPERLINK(\"http://evil.example\",\"click\")");
const evt9003Csv = byId(normCsv, "EVT-9003");
check("CSV path (pre-neutralized '=… form) flags FORMULA_NEUTRALIZED too",
  reasonsOf(evt9003Csv).includes("FORMULA_NEUTRALIZED")
  && String(evt9003Csv?.normalized.notes) === String(evt9003?.normalized.notes));

// (d) unsupported market country
const evt9002 = byId(normXlsx, "EVT-9002");
check("EVT-9002 country BR → MARKET_UNSUPPORTED + INVALID",
  evt9002?.validationStatus === "INVALID" && reasonsOf(evt9002).includes("MARKET_UNSUPPORTED"),
  `status=${evt9002?.validationStatus} reasons=${reasonsOf(evt9002).join(",")}`);
check("EVT-9002 disposition QUARANTINED",
  plans.find((p) => p.externalId === "EVT-9002")?.disposition === "QUARANTINED");
check("EVT-9002 quarantine reason is exactly MARKET_UNSUPPORTED (BRL is shape-valid → CURRENCY_UNSUPPORTED review, not INVALID)",
  plans.find((p) => p.externalId === "EVT-9002")?.dispositionReason === "MARKET_UNSUPPORTED");

// (e) missing date
const evt9001 = byId(normXlsx, "EVT-9001");
check("EVT-9001 date_status MISSING + blank date → DATE_MISSING flagged (NEEDS_REVIEW, warn-level)",
  evt9001?.validationStatus === "NEEDS_REVIEW" && reasonsOf(evt9001).includes("DATE_MISSING"),
  `status=${evt9001?.validationStatus} reasons=${reasonsOf(evt9001).join(",")}`);

// (f) year-only date
const prc0012 = byId(normXlsx, "PRC-0012");
check("PRC-0012 observed_at '2025' → date_precision YEAR + AMBIGUOUS_DATE",
  prc0012?.normalized.observed_at_precision === "YEAR" && reasonsOf(prc0012).includes("AMBIGUOUS_DATE")
  && prc0012?.normalized.observed_at === "2025",
  `precision=${String(prc0012?.normalized.observed_at_precision)} reasons=${reasonsOf(prc0012).join(",")}`);

// (g) historical past-dated edition
const edt0001 = byId(normXlsx, "EDT-0001");
check("EDT-0001 (2024-09-27) identified as historical edition",
  edt0001?.normalized.status === "HISTORICAL" && edt0001?.normalized.date_local === "2024-09-27"
  && reasonsOf(edt0001).includes("HISTORICAL_EDITION"),
  `status=${String(edt0001?.normalized.status)} reasons=${reasonsOf(edt0001).join(",")}`);

/* ---------- contract rules (bonus coverage) ---------- */

console.log("\n[6] contract rule spot checks");
const evt9004 = byId(normXlsx, "EVT-9004");
check("EVT-9004 undated future series flagged UNDATED_FUTURE_SERIES (advisory, no invented editions)",
  reasonsOf(evt9004).includes("UNDATED_FUTURE_SERIES") && evt9004?.normalized.date_local === null
  && evt9004?.validationStatus === "VALID");
const org0004 = byId(normXlsx, "ORG-0004");
check("ORG-0004/ORG-0008 alias variants flagged ALIAS_REVIEW (advisory, never auto-merged)",
  reasonsOf(org0004).includes("ALIAS_REVIEW") && reasonsOf(byId(normXlsx, "ORG-0008")).includes("ALIAS_REVIEW"));
const evt0138 = byId(normXlsx, "EVT-0138");
check("EVT-0138 (GB) → market_scope RESEARCH_ONLY with MARKET_RESEARCH_ONLY (row VALID)",
  evt0138?.normalized.market_scope === "RESEARCH_ONLY" && reasonsOf(evt0138).includes("MARKET_RESEARCH_ONLY")
  && evt0138?.validationStatus === "VALID");
const evt0001 = byId(normXlsx, "EVT-0001");
check("EVT-0001 (ZW) → market_scope OPERATIONAL (schema vocabulary; workbook cell OPERATIONAL_MARKET)",
  evt0001?.normalized.market_scope === "OPERATIONAL");
const edt0015 = byId(normXlsx, "EDT-0015");
check("EDT-0015 FULL precision + Europe/London → DST-correct utc_derived 2027-07-31T11:00:00Z",
  edt0015?.normalized.date_precision === "FULL" && edt0015?.normalized.utc_derived === "2027-07-31T11:00:00Z",
  `precision=${String(edt0015?.normalized.date_precision)} utc=${String(edt0015?.normalized.utc_derived)}`);
const edt0003 = byId(normXlsx, "EDT-0003");
check("EDT-0003 (date, no observed time) → precision DAY, utc_derived null (never inferred)",
  edt0003?.normalized.date_precision === "DAY" && edt0003?.normalized.utc_derived === null);
const stg0001 = byId(normXlsx, "STG-0001");
check("STG-0001 commerce_blocked TRUE (no COMMERCE_NOT_BLOCKED) + PRIVATE_DEMO visibility",
  stg0001?.normalized.commerce_blocked === true && !reasonsOf(stg0001).includes("COMMERCE_NOT_BLOCKED"));
const prc0001 = byId(normXlsx, "PRC-0001");
check("PRC-0001 integer minor units preserved (amount_min 2000, exponent 2, SOURCE_OBSERVED)",
  prc0001?.normalized.amount_min === 2000 && prc0001?.normalized.minor_unit_exponent === 2
  && prc0001?.normalized.observation_type === "SOURCE_OBSERVED");
const out0011 = byId(normXlsx, "OUT-0011");
check("OUT-0011 CONTACTED carries last_attempt_date (no CONTACTED_WITHOUT_DATE)",
  out0011?.normalized.last_attempt_date === "2026-11-18" && !reasonsOf(out0011).includes("CONTACTED_WITHOUT_DATE"));
const rsq0006 = byId(normXlsx, "RSQ-0006");
check("RSQ-0006 BLOCKED carries blocked_reason (no BLOCKED_WITHOUT_REASON)",
  rsq0006?.normalized.blocked_reason !== null && !reasonsOf(rsq0006).includes("BLOCKED_WITHOUT_REASON"));
const dem0009 = byId(normXlsx, "DEM-0009");
check("DEM-0009 demo_status UNSUPPORTED_MARKET passes through the six-status enum (VALID)",
  dem0009?.normalized.demo_status === "UNSUPPORTED_MARKET" && dem0009?.validationStatus === "VALID");

/* ---------- summary consistency ---------- */

console.log("\n[7] summary consistency");
check("read = accepted + duplicates + quarantined (no row silently disappears)",
  summary.read === summary.accepted + summary.duplicates + summary.quarantined,
  JSON.stringify(summary));
check("valid + needsReview + invalid = read",
  summary.valid + summary.needsReview + summary.invalid === summary.read,
  `valid=${summary.valid} review=${summary.needsReview} invalid=${summary.invalid}`);
check("plan pass emits zero CONFLICT (DB-state decision is Agent D's)",
  summary.conflicts === 0 && plans.every((p) => p.disposition !== "CONFLICT"));

/* ---------- per-tab summary table ---------- */

console.log("\n[8] per-tab summary (xlsx path)");
const TAB_ORDER = Object.keys(EXPECTED_TAB_ROWS);
const perTab = new Map<string, { rows: number; valid: number; review: number; invalid: number; acc: number; dup: number; quar: number }>();
for (const tab of TAB_ORDER) {
  perTab.set(tab, { rows: 0, valid: 0, review: 0, invalid: 0, acc: 0, dup: 0, quar: 0 });
}
for (const p of plans) {
  const t = perTab.get(p.tab);
  if (!t) continue;
  t.rows += 1;
  if (p.validationStatus === "VALID") t.valid += 1;
  else if (p.validationStatus === "INVALID") t.invalid += 1;
  else t.review += 1;
  if (p.disposition === "ACCEPTED") t.acc += 1;
  else if (p.disposition === "DUPLICATE") t.dup += 1;
  else if (p.disposition === "QUARANTINED") t.quar += 1;
}
const header = `${"Tab".padEnd(17)}${"rows".padStart(5)}${"valid".padStart(7)}${"review".padStart(8)}${"invalid".padStart(8)}${"accept".padStart(8)}${"dup".padStart(5)}${"quar".padStart(6)}`;
console.log("  " + header);
console.log("  " + "-".repeat(header.length));
for (const tab of TAB_ORDER) {
  const t = perTab.get(tab)!;
  console.log("  " + tab.padEnd(17) + String(t.rows).padStart(5) + String(t.valid).padStart(7)
    + String(t.review).padStart(8) + String(t.invalid).padStart(8) + String(t.acc).padStart(8)
    + String(t.dup).padStart(5) + String(t.quar).padStart(6));
}
console.log("  " + "-".repeat(header.length));
console.log("  " + "TOTAL".padEnd(17) + String(summary.read).padStart(5) + String(summary.valid).padStart(7)
  + String(summary.needsReview).padStart(8) + String(summary.invalid).padStart(8) + String(summary.accepted).padStart(8)
  + String(summary.duplicates).padStart(5) + String(summary.quarantined).padStart(6));

/* ---------- quarantine detail ---------- */

console.log("\n[9] quarantined rows");
for (const p of plans.filter((q) => q.disposition === "QUARANTINED")) {
  console.log(`  ${p.externalId} [${p.tab}] → ${p.dispositionReason}`);
}
console.log("\n[10] needs-review rows");
for (const p of plans.filter((q) => q.validationStatus === "NEEDS_REVIEW")) {
  console.log(`  ${p.externalId} [${p.tab}] → ${p.validationReasons.join(", ")}`);
}

/* ---------- verdict ---------- */

console.log(`\n${"-".repeat(64)}`);
console.log(`checks: ${checks}  failures: ${failures.length}`);
if (failures.length === 0) {
  console.log("PASS — intake parser satisfies the fixture contract (both formats).");
} else {
  console.log("FAIL — failing checks:");
  for (const f of failures) console.log(f);
  process.exit(1);
}
