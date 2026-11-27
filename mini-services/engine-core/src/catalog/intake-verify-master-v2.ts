/**
 * MASTER_V2 profile fixture verification — the CI-hermetic proof that the
 * real-workbook adapter (intake-profiles.ts) maps the master catalogue's
 * column names, ID formats and value vocabularies correctly, WITHOUT the
 * Owner's private workbook ever entering the repository.
 *
 * Fixture: fixtures/catalog-fixture-master-v2.xlsx (synthetic values, real
 * schema + vocabulary). Run: bun src/catalog/intake-verify-master-v2.ts
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseIntakeXlsx,
  normalizeRow,
  planRows,
  type RowPlan,
} from "./intake";
import { adaptRowsForProfile, detectSourceProfile } from "./intake-profiles";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "../../fixtures/catalog-fixture-master-v2.xlsx");

let pass = 0;
let fail = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (ok) {
    pass += 1;
    console.log(`  ok    ${label}${detail ? ` (${detail})` : ""}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ""}`);
  }
};

const bytes = new Uint8Array(readFileSync(FIXTURE));
const raw = parseIntakeXlsx(bytes);

check("profile detection: MASTER_V2", detectSourceProfile(raw) === "MASTER_V2");
const { rows: adapted, profile } = adaptRowsForProfile(raw);
check("adaptation applied", profile === "MASTER_V2");

const norm = adapted.map(normalizeRow);
const { plans } = planRows(norm);

const by = (tab: string): RowPlan[] => plans.filter((p) => p.tab === tab);
const reasonsOf = (p: RowPlan): string[] => p.validationReasons;

/* --- Master events (series) --- */
const ev = by("Master events");
check("8 series rows read", ev.length === 8, String(ev.length));
const evAccepted = ev.filter((p) => p.disposition === "ACCEPTED");
check("all series ACCEPTED (0 quarantined)", evAccepted.length === ev.length, `${evAccepted.length}/${ev.length}`);
const evt1 = ev.find((p) => p.externalId === "EVT-0001")!;
check("EVT-0001 name mapped from event_name", evt1.normalized.name === "Fixture Festival Harare");
check("EVT-0001 sector from suggested_engine_category", evt1.normalized.sector === "festival");
check("EVT-0001 date_status Upcoming listing → DATED", evt1.normalized.date_status === "DATED");
check("EVT-0001 market gate → OPERATIONAL_MARKET", evt1.normalized.market_scope === "OPERATIONAL");
check("EVT-0001 evidence Official web inspected → VERIFIED_FACT", evt1.normalized.evidence_class === "VERIFIED_FACT");
check("EVT-0001 source ref normalized to SRC-F1", evt1.normalized.source_id === "SRC-F1");
check("EVT-0001 VOCAB_MAPPED advisory present", reasonsOf(evt1).includes("VOCAB_MAPPED"));
check("EVT-0001 SOURCE_PROFILE_MASTER_V2 advisory", reasonsOf(evt1).includes("SOURCE_PROFILE_MASTER_V2"));
const evt3 = ev.find((p) => p.externalId === "EVT-0003")!;
check("EVT-0003 diaspora GB → market RESEARCH_ONLY", evt3.normalized.market_scope === "RESEARCH_ONLY");
check("EVT-0003 MARKET_RESEARCH_ONLY advisory", reasonsOf(evt3).includes("MARKET_RESEARCH_ONLY"));
check("EVT-0003 Date unconfirmed → UNDATED_FUTURE", evt3.normalized.date_status === "UNDATED_FUTURE");
check("EVT-0003 non-URL source → URL_INVALID review tier", reasonsOf(evt3).includes("URL_INVALID"));
const evt4 = ev.find((p) => p.externalId === "EVT-0004")!;
check("EVT-0004 Historical closed → MISSING + DISCONTINUED",
  evt4.normalized.date_status === "MISSING" && evt4.normalized.status === "DISCONTINUED");
check("EVT-0004 DATE_MISSING review tier (not quarantine)",
  evt4.validationStatus === "NEEDS_REVIEW" && reasonsOf(evt4).includes("DATE_MISSING"));

/* --- Organizations --- */
const org = by("Organizations");
check("6 org rows read", org.length === 6, String(org.length));
const org1 = org.find((p) => p.externalId === "ORG-0001")!;
check("ORG-0001 name from organization column", org1.normalized.name === "Fixture Promotions");
check("ORG-0001 P1 → HIGH priority", org1.normalized.priority === "HIGH");
check("ORG-0001 Uncontacted → UNCONTACTED", org1.normalized.lead_stage === "UNCONTACTED");
const org4 = org.find((p) => p.externalId === "ORG-0004")!;
check("ORG-0004 Historical closed → CLOSED lead stage", org4.normalized.lead_stage === "CLOSED");
const org3 = org.find((p) => p.externalId === "ORG-0003")!;
check("ORG-0003 diaspora GB → RESEARCH_ONLY", org3.normalized.market_scope === "RESEARCH_ONLY");
check("ORG-0004 Expo sector → exhibition", org4.normalized.sector === "exhibition");

/* --- Editions --- */
const ed = by("Editions");
check("6 edition rows read", ed.length === 6, String(ed.length));
check("all editions ACCEPTED", ed.every((p) => p.disposition === "ACCEPTED"));
const ed1 = ed.find((p) => p.externalId === "EDT-0001")!;
check("ED-0001 normalized to EDT-0001", ed1.externalId === "EDT-0001");
check("EDT-0001 ID_NORMALIZED advisory", reasonsOf(ed1).includes("ID_NORMALIZED"));
check("EDT-0001 Upcoming listing → CONFIRMED", ed1.normalized.status === "CONFIRMED");
check("EDT-0001 date from start_date_iso", ed1.normalized.date_local === "2027-06-12");
check("EDT-0001 time from start_time", ed1.normalized.time_local === "14:00");
const ed6 = ed.find((p) => p.externalId === "EDT-0006")!;
check("EDT-0006 Past date listed → HISTORICAL + advisory", ed6.normalized.status === "HISTORICAL" && reasonsOf(ed6).includes("HISTORICAL_EDITION"));

/* --- Pricing --- */
const pr = by("Pricing");
check("4 pricing rows read", pr.length === 4, String(pr.length));
const pr1 = pr.find((p) => p.externalId === "PRC-0001")!;
check("PR-0001 normalized to PRC-0001", pr1.externalId === "PRC-0001");
check("PRC-0001 tier from observation_or_tier", pr1.normalized.tier_label === "Range");
check("PRC-0001 amount 15.0 USD → 1500 minor", pr1.normalized.amount_min === 1500);
check("PRC-0001 observation status preserved in notes",
  String(pr1.normalized.notes ?? "").includes("observation status: Not current quote"));
const pr4 = pr.find((p) => p.externalId === "PRC-0004")!;
check("PRC-0004 blank currency + decimals → QUARANTINED UNPARSEABLE_AMOUNT",
  pr4.disposition === "QUARANTINED" && reasonsOf(pr4).includes("UNPARSEABLE_AMOUNT"),
  pr4.dispositionReason);

/* --- Venues / Contacts / Outreach --- */
const vn = by("Venues");
check("4 venue rows, all accepted", vn.length === 4 && vn.every((p) => p.disposition === "ACCEPTED"));
const vn1 = vn.find((p) => p.externalId === "VEN-0001")!;
check("VEN-0001 name from venue_name, city from city_hint",
  vn1.normalized.name === "Fixture Grounds" && vn1.normalized.city === "Harare");
const ct = by("Contacts");
check("3 contact rows, keyless → CON-<org> derived ids",
  ct.length === 3 && ct.every((p) => p.disposition === "ACCEPTED" && reasonsOf(p).includes("ID_DERIVED")));
check("CON-0001 derived for ORG-0001", ct.some((p) => p.externalId === "CON-0001"));
const ou = by("Outreach");
check("6 outreach rows, keyless → OUT-<org> derived ids",
  ou.length === 6 && ou.every((p) => p.disposition === "ACCEPTED"));
const ou4 = ou.find((p) => p.externalId === "OUT-0004")!;
check("OUT-0004 Historical closed → CLOSED status", ou4.normalized.status === "CLOSED");
const ou2 = ou.find((p) => p.externalId === "OUT-0002")!;
check("OUT-0002 Discovery only → UNCONTACTED (mapped)", ou2.normalized.status === "UNCONTACTED" && reasonsOf(ou2).includes("VOCAB_MAPPED"));

/* --- Demo catalogue + Engine staging join --- */
const dc = by("Demo catalogue");
check("4 demo candidates read", dc.length === 4, String(dc.length));
const dc1 = dc.find((p) => p.externalId === "DEM-0001")!;
check("DEM-0001 derived from EVT-0001", dc1.externalId === "DEM-0001");
check("DEM-0001 missing staging fields → INCOMPLETE", dc1.normalized.demo_status === "INCOMPLETE");
check("DEM-0001 demo_scope PRIVATE_PREVIEW_ONLY", dc1.normalized.demo_scope === "PRIVATE_PREVIEW_ONLY");
check("DEM-0001 status_reason carries the label",
  String(dc1.normalized.status_reason ?? "").includes("Illustrative only"));
const dc3 = dc.find((p) => p.externalId === "DEM-0003")!;
check("DEM-0003 research-market → UNSUPPORTED_MARKET", dc3.normalized.demo_status === "UNSUPPORTED_MARKET");
const st = by("Engine staging");
check("4 staging rows read", st.length === 4, String(st.length));
const st1 = st.find((p) => p.externalId === "STG-0001")!;
check("STG-0001 derived from EVT-0001", st1.externalId === "STG-0001");
check("state BLOCKED → commerce_blocked true", st1.normalized.commerce_blocked === true);
check("staging entity DEMO_EVENT, visibility PRIVATE_DEMO",
  st1.normalized.staging_entity === "DEMO_EVENT" && st1.normalized.visibility === "PRIVATE_DEMO");
check("missing_required_fields carried into notes",
  String(st1.normalized.notes ?? "").includes("Set real ISO timestamp"));

/* --- OCR / Sources / Research queue --- */
const oc = by("OCR intake");
check("3 OCR rows, Find original flyer → QUEUED",
  oc.length === 3 && oc.every((p) => p.normalized.queue_status === "QUEUED"));
const oc1 = oc.find((p) => p.externalId === "OCR-0001")!;
check("OCR-0001 poster basename as artifact, type POSTER",
  oc1.normalized.artifact_filename === "OCR-0001.jpg" && oc1.normalized.artifact_type === "POSTER");
const src = by("Sources");
check("4 source rows, mnemonic ids → SRC-<m>",
  src.length === 4 && src.every((p) => p.disposition !== "QUARANTINED"));
const srcF3 = src.find((p) => p.externalId === "SRC-F3")!;
check("SRC-F3 non-URL reference → URL_INVALID review tier", reasonsOf(srcF3).includes("URL_INVALID"));
check("SRC-F3 rights from quality_or_provenance",
  String(srcF3.normalized.rights_note ?? "").includes("Report-derived"));
const rq = by("Research queue");
check("3 research rows, keyless → RSQ-### derived ids",
  rq.length === 3 && rq.every((p) => reasonsOf(p).includes("ID_DERIVED")));
check("research Open → OPEN, P2 → MEDIUM, P3 → LOW",
  rq.every((p) => p.normalized.status === "OPEN")
  && rq.filter((p) => p.normalized.priority === "MEDIUM").length === 2
  && rq.filter((p) => p.normalized.priority === "LOW").length === 1);

/* --- global invariants --- */
const quarantined = plans.filter((p) => p.disposition === "QUARANTINED");
check("exactly 1 quarantined row (the blank-currency pricing edge)",
  quarantined.length === 1 && quarantined[0].tab === "Pricing",
  quarantined.map((q) => `${q.tab}:${q.externalId}`).join(",") || "none");
const noTokenLeak = !JSON.stringify(plans).includes("authorization_ref");
check("no private CRM columns leak into normalized payloads", noTokenLeak);
const profileRows = plans.filter((p) => reasonsOf(p).includes("SOURCE_PROFILE_MASTER_V2")).length;
check("every data-tab row carries the profile stamp", profileRows >= 74, String(profileRows));

console.log("----------------------------------------------------------------");
console.log(`checks: ${pass + fail}  failures: ${fail}`);
if (fail > 0) {
  console.log("FAIL — MASTER_V2 adapter does not satisfy the fixture contract");
  process.exit(1);
}
console.log("PASS — MASTER_V2 adapter satisfies the real-workbook fixture contract");
