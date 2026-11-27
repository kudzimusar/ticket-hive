/**
 * LR03 §4 — real workbook convergence report (parse + adapt + plan only,
 * no DB): prints the per-tab disposition plan for the real master workbook
 * export. The workbook bytes stay in /home/z/my-project/private (never in
 * the repo tree).
 *
 * Usage: bun scripts/run-real-workbook.ts [path-to-xlsx]
 */
import { readFileSync } from "node:fs";
import {
  parseIntakeXlsx, normalizeRow, planRows,
} from "../src/catalog/intake";
import { adaptRowsForProfile, detectSourceProfile } from "../src/catalog/intake-profiles";

const path = process.argv[2] ?? "/home/z/my-project/private/master-catalogue-v2.xlsx";
const bytes = new Uint8Array(readFileSync(path));

const t0 = Date.now();
const raw = parseIntakeXlsx(bytes);
console.log("detected profile:", detectSourceProfile(raw));
const { rows: adapted, profile } = adaptRowsForProfile(raw);
console.log("adapted profile:", profile);
const norm = adapted.map(normalizeRow);
const { plans, summary } = planRows(norm);

const byTab: Record<string, Record<string, number>> = {};
for (const p of plans) {
  byTab[p.tab] ??= { read: 0, ACCEPTED: 0, DUPLICATE: 0, QUARANTINED: 0, CONFLICT: 0, NEEDS_REVIEW: 0, INVALID: 0, VALID: 0 };
  byTab[p.tab].read++;
  byTab[p.tab][p.disposition] = (byTab[p.tab][p.disposition] ?? 0) + 1;
  byTab[p.tab][p.validationStatus] = (byTab[p.tab][p.validationStatus] ?? 0) + 1;
}

console.log(`parsed ${raw.length} raw rows in ${Date.now() - t0}ms`);
console.log("tab\tread\tACCEPTED\tDUPLICATE\tQUARANTINED\tCONFLICT\tNEEDS_REVIEW\tINVALID");
for (const [tab, s] of Object.entries(byTab)) {
  console.log([tab, s.read, s.ACCEPTED, s.DUPLICATE, s.QUARANTINED, s.CONFLICT, s.NEEDS_REVIEW, s.INVALID].join("\t"));
}
console.log("\nsummary:", JSON.stringify(summary));

const reasons: Record<string, number> = {};
for (const p of plans) {
  if (p.disposition !== "ACCEPTED") {
    for (const r of p.validationReasons) reasons[r] = (reasons[r] ?? 0) + 1;
    if (p.dispositionReason) reasons[p.dispositionReason] = (reasons[p.dispositionReason] ?? 0) + 1;
  }
}
console.log("\nreason codes:", JSON.stringify(reasons, null, 1));
