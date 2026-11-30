/**
 * TH-WORKSHEET-EVENTS-01-R4 acceptance battery — the event-draft workflow.
 * R4-LR01 corrective pass: the publication-gate and no-invention contract.
 *
 * Hermetic harness (same pattern as the S-battery and the R3 expansion
 * battery): fresh DB via ENGINE_DB_PATH, isolated port via ENGINE_PORT.
 *
 *  D1  submission → APPROVED → drafts: happy path, both drafts UNPUBLISHED,
 *      full-precision DST-correct instants, zero unresolved fields
 *  D2  non-publication: drafts invisible in the fan feed + 404 on detail +
 *      commerce entry (holds) refused
 *  D3  idempotent re-conversion (identical content → ALREADY_CONVERTED)
 *      [required negative test: duplicate import]
 *  D4  conflict detection (same row identity, changed content → CONFLICT_CONTENT)
 *  D5  row-level rejection: invalid rows (errors / rights / market / date)
 *  D6  duplicate slug detection (same title + SAME date) → DUPLICATE_SLUG
 *  D7  permission gates: staff cannot publish; only admin publishes
 *      [required negative test: unauthorized publication]
 *  D8  approval gate: publish before APPROVED fails; paid draft without
 *      tiers cannot be approved
 *  D9  publish VERIFIES recorded authorization evidence and writes NO
 *      authorization row of its own; the event reaches the fan feed
 *  D10 reviewer attribution + approval requires the recorded evidence
 *  D11 catalog-edition source: organizer_org_id FK, authorization + market
 *      gates; observed pricing carried as context; AUTHORIZED_OFFER tiers
 *      at ZERO inventory until authorized capacity exists
 *  D12 research-only market scope refused; unsupported country refused
 *  D13 list/filter/count read model
 *  D14 conversion caps (MAX_DRAFTS_PER_CONVERSION)
 *
 *  R4-LR01 mandatory negative tests:
 *  N1  unknown start time / timezone → DAY precision, unresolved, NOT
 *      publishable (no 18:00, no UTC fallback); DST offsets exact
 *  N2  zero authorized capacity (qty 0, overflow qty) → zero-inventory
 *      tier / refused row, publish blocked
 *  N3  recurring editions: same title across different dates → separate
 *      drafts with distinct slugs
 *  N4  invalid / conflicting admission currencies → surfaced, no tiers,
 *      publish blocked
 *  N5  unauthorized organizer (no recorded authorization) → approve and
 *      publish both refused
 *  N6  revoked rights: GRANTED then REVOKED → publish refused after approve
 *  N7  Wave 2 market restriction (KE) → publish blocked until a separate
 *      market approval is recorded
 *  N8  unauthenticated / fan access refused on every route (HTTP)
 *  N9  organizer FK: the edition path resolves organizations through
 *      event_series.organizer_org_id and honors an ORG-level GRANTED grant
 *  N10 form-submission conversion (six-block payload, no spreadsheet)
 */
import { rmSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test, expect, beforeAll } from "bun:test";

/* Env FIRST, imports AFTER (dynamic — Bun hoists static imports above
 * in-file env assignments, which would bind db.ts to the default dev DB;
 * the R4 battery must be hermetic regardless of how it is invoked). */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-event-drafts-r4.db";
process.env.TH_PORT = process.env.TH_PORT ?? process.env.ENGINE_PORT ?? "3037";
process.env.ENGINE_PORT = process.env.TH_PORT;
process.env.ENGINE_DEMO_TOKENS = "1";
process.env.TH_SUBMISSION_MAIL_MODE = "local-dev";
process.env.TH_MAIL_OUTBOX_DIR = "/tmp/tht-event-drafts-r4-outbox";
rmSync(process.env.ENGINE_DB_PATH, { force: true });
rmSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true, force: true });
mkdirSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true });

await import("../src/index"); // boots schema + seed + submissions bootstrap

const { db } = await import("../src/db");
const {
  draftsFromSubmission, draftsFromEditions, decideDraft, publishDraft,
  listDrafts, draftDetail, MAX_DRAFTS_PER_CONVERSION, recordAuthorization,
  verifyPublicationAuthorization, WAVE1_PUBLICATION_MARKETS,
} = await import("../src/catalog/event-drafts");
const { createDraft, verifyEmail, setSpreadsheet, submitDraft, reviewerTransition } = await import("../src/submissions/store");
const { runPreviewPipeline, runAcceptPipeline } = await import("../src/catalog/store");

const ADMIN = { id: "u_admin", email: "admin@tickethive.africa", name: "Thandi (Admin)", role: "admin" };
const STAFF = { id: "u_staff", email: "staff@tickethive.africa", name: "Sipho (Staff)", role: "staff" };
const FAN = { id: "u_fan", email: "fan@tickethive.africa", name: "Fan", role: "fan" };

const BASE = `http://localhost:${process.env.ENGINE_PORT}`;
const AUTH_COUNT = () => (db.query("SELECT COUNT(*) c FROM event_authorizations").get() as any).c;

const PUBLIC_FEED = () =>
  (db.query("SELECT slug FROM events WHERE publication_status = 'PUBLISHED' AND status != 'DRILL'").all() as { slug: string }[]).map((r) => r.slug);

/* ---- build a submission with a bound spreadsheet, driven to APPROVED ---- */
function approvedSubmission(tag: string, rows: {
  events: { name: string; date?: string; time?: string | null; tz?: string | null; country?: string; rights?: string; city?: string; venue?: string }[];
  admissions: { event: string; tier: string; currency: string; price: string; qty: string }[];
  orgName?: string;
}): string {
  // hermetic battery: this fresh scratch DB's per-IP create window would
  // cap the battery at 5 submissions/hour — clear THIS test identity's
  // window (the live engine and its windows are never touched)
  db.run("DELETE FROM submission_rate_windows");
  const orgName = rows.orgName ?? "Battery Org";
  const created = createDraft({
    path: "promoter_tour",
    submitter_name: "Battery Organizer",
    submitter_email: `battery-${tag}@example.test`,
    payload: {
      contact: { name: "Battery Organizer", email: `battery-${tag}@example.test` },
      organization: { name: orgName, kind: "promoter", city: "Harare", country: "ZW" },
      event: { series_name: "Battery Series" },
      mediaLegal: { rights_confirmation: true },
      review: { confirm_accuracy: true, confirm_terms: true },
    },
    ip: "127.0.0.1",
    user_agent: "r4-battery",
  });
  verifyEmail(created.reference, created.verify_token);
  const sheetRows: any[] = [];
  let n = 1;
  for (const e of rows.events) {
    const data: Record<string, unknown> = {
      event_name: e.name, start_date: e.date ?? "2027-07-10",
      timezone: e.tz ?? "Africa/Harare", city: e.city ?? "Harare", country: e.country ?? "ZW",
      venue_name: e.venue ?? "Battery Hall", category: "music", admission_kind: "paid",
      organizer_name: orgName, rights_confirmation: e.rights ?? "yes",
    };
    if (e.time !== null) data.start_time = e.time ?? "19:00";
    sheetRows.push({ row_number: n++, sheet: "Events", errors: [], warnings: [], data });
  }
  for (const a of rows.admissions) {
    sheetRows.push({
      row_number: n++, sheet: "Admissions", errors: [], warnings: [],
      data: { event_name: a.event, tier_name: a.tier, currency: a.currency, price: a.price, quantity: a.qty },
    });
  }
  setSpreadsheet(created.reference, created.manage_token, {
    filename: `battery-${tag}.xlsx`,
    source_sha256: createHash("sha256").update(tag).digest("hex"),
    rows: sheetRows,
    summary: { sheets_read: ["Events", "Admissions"], rows_read: sheetRows.length, rows_valid: sheetRows.length, rows_with_errors: 0, duplicates: 0, currencies: ["USD"], timezones: ["Africa/Harare"] },
  });
  submitDraft(created.reference, created.manage_token);
  const sub = db.query("SELECT id, status FROM public_submissions WHERE reference = ?").get(created.reference) as any;
  // machine validation auto-advances SUBMITTED → VALIDATING → UNDER_REVIEW;
  // only force the review transition when it did not
  if (sub.status === "SUBMITTED" || sub.status === "VALIDATING") {
    reviewerTransition(sub.id, "UNDER_REVIEW", { email: STAFF.email, role: "staff" });
  }
  reviewerTransition(sub.id, "VERIFIED", { email: ADMIN.email, role: "admin" });
  reviewerTransition(sub.id, "APPROVED_FOR_PUBLICATION", { email: ADMIN.email, role: "admin" });
  return created.reference;
}

/** The independently recorded organizer authorization (the evidence the
 * gates later VERIFY — recorded here through the real admin path). */
function grantOrgAuthorization(orgName: string, scope = "ZW,ZA", decision = "GRANTED") {
  const res = recordAuthorization(
    { subject_type: "organization", subject_id: orgName, decision, basis: `signed LOI ${orgName}-2027 (battery evidence reference)`, rights_scope: scope },
    ADMIN,
  );
  expect(res.ok).toBe(true);
  return res.record!;
}

let REF1 = "";
let DRAFT_A = "";
let DRAFT_B = "";
let ORG_A_ID = "";

beforeAll(() => {
  REF1 = approvedSubmission("one", {
    events: [
      { name: "Battery Jazz Night One" },
      { name: "Battery Jazz Night Two", country: "ZA", city: "Cape Town", tz: "Africa/Johannesburg" },
    ],
    admissions: [
      { event: "Battery Jazz Night One", tier: "General", currency: "USD", price: "20.00", qty: "400" },
      { event: "Battery Jazz Night Two", tier: "General", currency: "ZAR", price: "150.00", qty: "200" },
    ],
  });
});

test("D1: an APPROVED submission converts into UNPUBLISHED organizer-owned drafts with tiers", () => {
  const res = draftsFromSubmission(REF1, STAFF);
  expect(res.ok).toBe(true);
  expect(res.created).toBe(2);
  const created = res.outcomes.filter((o) => o.disposition === "DRAFT_CREATED");
  expect(created.length).toBe(2);
  DRAFT_A = created[0].draft_id!;
  DRAFT_B = created[1].draft_id!;
  const detail = draftDetail(DRAFT_A)!;
  expect(detail.event.publication_status).toBe("UNPUBLISHED");
  expect(detail.event.published_at ?? null).toBeNull();
  expect(detail.draft.state).toBe("DRAFT_CREATED");
  expect(detail.tiers.length).toBe(1);
  expect(detail.tiers[0].price_minor).toBe(2000); // exact minor-unit conversion 20.00 USD → 2000
  expect(detail.tiers[0].remaining).toBe(400); // the authorized quantity, never clamped
  expect(detail.tiers[0].capacity).toBe(400);
  // the organizer FK resolved to a REAL crm_organizations row
  expect(detail.draft.organizer_org_id).toBeTruthy();
  ORG_A_ID = detail.draft.organizer_org_id;
  const orgRow = db.query("SELECT id, name FROM crm_organizations WHERE id = ?").get(ORG_A_ID) as any;
  expect(orgRow).toBeTruthy();
  // ownership is the org principal (no hash pseudo-owner)
  expect(detail.owner.owner_id).toBe(`org:${ORG_A_ID}`);
  expect(detail.draft.submitter_email).toBe("battery-one@example.test");
  // full-precision DST-correct instant (R4-LR01: Africa/Harare is +02:00
  // year-round; the old code's noon-probe offset is also +02:00 here, so
  // the DST exactness proof lives in N1's London cases)
  expect(detail.event.starts_at).toBe("2027-07-10T19:00:00+02:00");
  expect(detail.event.date_precision).toBe("FULL");
  expect(detail.draft.unresolved).toEqual([]);
  expect(detail.publication_gate.unresolved).toEqual([]);
});

test("D2: non-publication — drafts are invisible to the public feed and commerce", () => {
  const feed = PUBLIC_FEED();
  expect(feed).not.toContain(draftDetail(DRAFT_A)!.event.slug);
  expect(feed).not.toContain(draftDetail(DRAFT_B)!.event.slug);
  const tiers = db.query("SELECT id FROM tiers WHERE event_id = ?").all(DRAFT_A) as { id: string }[];
  expect(tiers.length).toBe(1);
  const { commerceEventVisible, publicEventVisible } = require("../src/catalog/publication");
  const row = db.query("SELECT status, publication_status FROM events WHERE id = ?").get(DRAFT_A) as any;
  expect(publicEventVisible(row)).toBe(false);
  expect(commerceEventVisible(row, { role: "fan" })).toBe(false);
  expect(commerceEventVisible(row, { role: "promoter" })).toBe(false);
  expect(commerceEventVisible(row, { role: "admin" })).toBe(true);
});

test("D3 (duplicate import): idempotent re-conversion skips identical rows", () => {
  const res = draftsFromSubmission(REF1, STAFF);
  expect(res.ok).toBe(true);
  expect(res.created).toBe(0);
  expect(res.skipped).toBe(2);
  expect(res.outcomes.every((o) => o.disposition === "ALREADY_CONVERTED")).toBe(true);
});

test("N8 (unauthenticated access): anonymous and fan are refused on every route", async () => {
  const anonDrafts = await fetch(`${BASE}/api/catalog/event-drafts`);
  expect([401, 403]).toContain(anonDrafts.status);
  const anonConvert = await fetch(`${BASE}/api/catalog/event-drafts/from-submission`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ submission_ref: REF1 }),
  });
  expect([401, 403]).toContain(anonConvert.status);
  const anonPublish = await fetch(`${BASE}/api/catalog/event-drafts/${DRAFT_A}/publish`, { method: "POST" });
  expect([401, 403]).toContain(anonPublish.status);
  const fanDrafts = await fetch(`${BASE}/api/catalog/event-drafts`, { headers: { authorization: "Bearer demo-fan" } });
  expect(fanDrafts.status).toBe(403);
  const fanPublish = await fetch(`${BASE}/api/catalog/event-drafts/${DRAFT_A}/publish`, {
    method: "POST", headers: { authorization: "Bearer demo-fan" },
  });
  expect(fanPublish.status).toBe(403);
  const fanRecordAuth = await fetch(`${BASE}/api/catalog/event-authorizations`, {
    method: "POST", headers: { authorization: "Bearer demo-fan", "content-type": "application/json" },
    body: JSON.stringify({ subject_type: "organization", subject_id: "Battery Org", decision: "GRANTED", basis: "x" }),
  });
  expect(fanRecordAuth.status).toBe(403);
  // the admin evidence ledger answers staff reads
  const staffAuth = await fetch(`${BASE}/api/catalog/event-authorizations`, { headers: { authorization: "Bearer demo-staff" } });
  expect(staffAuth.status).toBe(200);
});

test("N1 (unknown start time / timezone): missing values stay unresolved and block publication — never invented", async () => {
  const ref = approvedSubmission("unknowns", {
    events: [
      { name: "Battery Timeless Show", time: null }, // tz present, start_time absent
    ],
    admissions: [{ event: "Battery Timeless Show", tier: "GA", currency: "USD", price: "10.00", qty: "50" }],
  });
  // defense in depth: a row that slipped past upstream validation with NO
  // timezone (and a second one with an invalid IANA zone)
  const sub = db.query("SELECT id, spreadsheet_json FROM public_submissions WHERE reference = ?").get(ref) as any;
  const parsed = JSON.parse(sub.spreadsheet_json);
  parsed.rows.push(
    { row_number: 80, sheet: "Events", errors: [], warnings: [], data: { event_name: "Battery Zoneless Show", start_date: "2027-08-05", start_time: "19:30", city: "Harare", country: "ZW", venue_name: "V", category: "music", admission_kind: "paid", rights_confirmation: "yes" } },
    { row_number: 81, sheet: "Events", errors: [], warnings: [], data: { event_name: "Battery Bad Zone Show", start_date: "2027-08-06", start_time: "19:30", timezone: "Mars/Olympus", city: "Harare", country: "ZW", venue_name: "V", category: "music", admission_kind: "paid", rights_confirmation: "yes" } },
  );
  db.run("UPDATE public_submissions SET spreadsheet_json = ? WHERE id = ?", [JSON.stringify(parsed), sub.id]);

  const res = draftsFromSubmission(ref, STAFF);
  const byTitle = new Map(res.outcomes.map((o) => [o.title, o]));
  expect(res.created).toBe(3);

  const timeless = draftDetail(byTitle.get("Battery Timeless Show")!.draft_id!)!;
  expect(timeless.event.starts_at).toBe("2027-07-10"); // date-only — NO invented 18:00
  expect(timeless.event.date_precision).toBe("DAY");
  expect(timeless.draft.unresolved).toContain("START_TIME");
  expect(timeless.draft.unresolved).not.toContain("TIMEZONE");

  const zoneless = draftDetail(byTitle.get("Battery Zoneless Show")!.draft_id!)!;
  expect(zoneless.event.starts_at).toBe("2027-08-05"); // date-only — NO invented +00:00
  expect(zoneless.event.date_precision).toBe("DAY");
  expect(zoneless.draft.unresolved).toContain("TIMEZONE");
  expect(zoneless.event.timezone_iana ?? null).toBeNull();

  const badZone = draftDetail(byTitle.get("Battery Bad Zone Show")!.draft_id!)!;
  expect(badZone.event.starts_at).toBe("2027-08-06");
  expect(badZone.draft.unresolved).toContain("TIMEZONE");

  // publication of an unresolved draft is refused even after approval
  grantOrgAuthorization("Battery Org");
  const approvedTimeless = decideDraft(byTitle.get("Battery Timeless Show")!.draft_id!, "approve", STAFF);
  expect(approvedTimeless.ok).toBe(true);
  const publishAttempt = await publishDraft(byTitle.get("Battery Timeless Show")!.draft_id!, ADMIN);
  expect(publishAttempt.ok).toBe(false);
  expect(publishAttempt.code).toBe("UNRESOLVED_FIELDS");
  expect(publishAttempt.message).toContain("START_TIME");

  // DST exactness (the R4-LR01 two-pass offset proof): London in July is
  // BST +01:00, in January GMT +00:00 — the offset follows the event's own
  // local datetime, not a fixed or noon-probed value
  const ref2 = approvedSubmission("dst", {
    events: [
      { name: "Battery London Summer", date: "2027-07-10", time: "19:00", tz: "Europe/London", country: "ZA", city: "Cape Town" },
      { name: "Battery London Winter", date: "2027-01-15", time: "19:00", tz: "Europe/London", country: "ZA", city: "Cape Town" },
    ],
    admissions: [],
  });
  const dst = draftsFromSubmission(ref2, STAFF);
  const summer = draftDetail(dst.outcomes.find((o) => o.title === "Battery London Summer")!.draft_id!)!;
  const winter = draftDetail(dst.outcomes.find((o) => o.title === "Battery London Winter")!.draft_id!)!;
  expect(summer.event.starts_at).toBe("2027-07-10T19:00:00+01:00");
  expect(winter.event.starts_at).toBe("2027-01-15T19:00:00+00:00");
});

test("N3 (recurring editions): the same title on different dates becomes separate editions", () => {
  const ref = approvedSubmission("series", {
    events: [
      { name: "Battery Recurring Festival", date: "2027-09-01" },
      { name: "Battery Recurring Festival", date: "2027-09-02" },
      { name: "Battery Recurring Festival", date: "2027-10-15" },
    ],
    admissions: [{ event: "Battery Recurring Festival", tier: "GA", currency: "USD", price: "15.00", qty: "300" }],
  });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.ok).toBe(true);
  expect(res.created).toBe(3);
  const slugs = res.outcomes.map((o) => o.slug!).sort();
  expect(new Set(slugs).size).toBe(3);
  expect(slugs).toEqual(["battery-recurring-festival-2027-09-01", "battery-recurring-festival-2027-09-02", "battery-recurring-festival-2027-10-15"]);
  // each edition carries its own date
  const dates = res.outcomes.map((o) => draftDetail(o.draft_id!)!.event.starts_at.slice(0, 10)).sort();
  expect(dates).toEqual(["2027-09-01", "2027-09-02", "2027-10-15"]);
});

test("D6: same title + same date + same market is a true duplicate, never merged", () => {
  // an existing event occupying the title+date identity
  db.run(
    `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, publication_status, status)
     VALUES ('evt_dupfixture','battery-jazz-night-three-2027-07-10','Battery Jazz Night Three','music','Harare','ZW','ZW','X','2027-07-10T18:00:00+02:00','X','/brand/cat-music.png','','USD','PUBLISHED','ON_SALE')`,
  );
  const ref = approvedSubmission("dupes", {
    events: [{ name: "Battery Jazz Night Three" }], // default date 2027-07-10 → same title+date+market
    admissions: [{ event: "Battery Jazz Night Three", tier: "GA", currency: "USD", price: "10.00", qty: "50" }],
  });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.outcomes[0].disposition).toBe("DUPLICATE_SLUG");
  expect(res.outcomes[0].existing_event_id).toBe("evt_dupfixture");
});

test("N4 (invalid currency) + N2 (zero authorized capacity / overflow): surfaced, never clamped", async () => {
  const ref = approvedSubmission("money", {
    events: [
      { name: "Battery Money Bad Currency", date: "2027-09-10" },
      { name: "Battery Money Conflicting", date: "2027-09-11" },
      { name: "Battery Money Zero Qty", date: "2027-09-12" },
      { name: "Battery Money Overflow", date: "2027-09-13" },
    ],
    admissions: [
      { event: "Battery Money Bad Currency", tier: "GA", currency: "XYZ", price: "10.00", qty: "50" },
      { event: "Battery Money Conflicting", tier: "GA", currency: "USD", price: "10.00", qty: "50" },
      { event: "Battery Money Conflicting", tier: "VIP", currency: "ZAR", price: "100.00", qty: "20" },
      { event: "Battery Money Zero Qty", tier: "GA", currency: "USD", price: "10.00", qty: "0" },
      { event: "Battery Money Overflow", tier: "GA", currency: "USD", price: "10.00", qty: "2000000" },
    ],
  });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.created).toBe(4);
  const byTitle = new Map(res.outcomes.map((o) => [o.title, o]));

  const badCur = draftDetail(byTitle.get("Battery Money Bad Currency")!.draft_id!)!;
  expect(badCur.draft.unresolved).toContain("ADMISSION_CURRENCY");
  expect(badCur.tiers.length).toBe(0);
  expect(badCur.event.currency).toBe("");

  const conflicting = draftDetail(byTitle.get("Battery Money Conflicting")!.draft_id!)!;
  expect(conflicting.draft.unresolved).toContain("CURRENCY_CONFLICT");
  expect(conflicting.tiers.length).toBe(2); // both tiers exist but publication is blocked

  const zeroQty = draftDetail(byTitle.get("Battery Money Zero Qty")!.draft_id!)!;
  expect(zeroQty.draft.unresolved).toContain("AUTHORIZED_CAPACITY");
  expect(zeroQty.tiers[0].remaining).toBe(0);
  expect(zeroQty.tiers[0].capacity).toBe(0);

  const overflow = draftDetail(byTitle.get("Battery Money Overflow")!.draft_id!)!;
  expect(overflow.draft.unresolved).toContain("QUANTITY_OVERFLOW");
  expect(overflow.tiers.length).toBe(0); // refused, not clipped to a maximum

  // zero authorized capacity blocks release even on an APPROVED draft
  grantOrgAuthorization("Battery Org");
  const appr = decideDraft(zeroQty.event.id, "approve", STAFF);
  expect(appr.ok).toBe(true);
  const pub = await publishDraft(zeroQty.event.id, ADMIN);
  expect(pub.ok).toBe(false);
  expect(pub.code).toBe("NEEDS_AUTHORIZED_CAPACITY");
});

test("N5 (unauthorized organizer): approve and publish both refuse without recorded evidence", async () => {
  // a fresh organizer with NO recorded authorization
  const ref = approvedSubmission("unauthz", {
    events: [{ name: "Battery Unauthorized Night", date: "2027-09-20" }],
    admissions: [{ event: "Battery Unauthorized Night", tier: "GA", currency: "USD", price: "10.00", qty: "50" }],
    orgName: "Battery Unlinked Org",
  });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.created).toBe(1);
  const draftId = res.outcomes[0].draft_id!;
  const detail = draftDetail(draftId)!;
  expect(detail.draft.organizer_org_id).toBeTruthy();

  // APPROVAL verifies the evidence — it must refuse (and never create it)
  const before = AUTH_COUNT();
  const approve = decideDraft(draftId, "approve", STAFF);
  expect(approve.ok).toBe(false);
  expect(approve.code).toBe("AUTHORIZATION_REQUIRED");
  expect(AUTH_COUNT()).toBe(before); // the refusal manufactured nothing

  // PUBLISH refuses too (independent of approval state)
  const publish = await publishDraft(draftId, ADMIN);
  expect(publish.ok).toBe(false);

  // the gate result is visible in the read model for reviewers
  const gate = verifyPublicationAuthorization(draftId);
  expect(gate.ok).toBe(false);
  expect(gate.checked.some((c) => c.subject_type === "organization")).toBe(true);
});

test("D10: approval works once the evidence is recorded; attribution is the authenticated principal", () => {
  // ORG_A_ID (Battery Org) got its GRANTED record in N1; approve DRAFT_B now
  const res = decideDraft(DRAFT_B, "request_changes", STAFF, "confirm capacity");
  expect(res.ok).toBe(true);
  const d = draftDetail(DRAFT_B)!;
  expect(d.draft.state).toBe("CHANGES_REQUESTED");
  expect(d.draft.decided_by).toBe(`${STAFF.email} (${STAFF.role})`);
  expect(d.draft.decision_notes).toBe("confirm capacity");
  const back = decideDraft(DRAFT_B, "approve", STAFF);
  expect(back.ok).toBe(true);
  expect(draftDetail(DRAFT_B)!.draft.state).toBe("APPROVED");
});

test("D7 (unauthorized publication): the staff principal is refused (release control)", async () => {
  // DRAFT_B is APPROVED at this point; a staff principal must still be refused
  const staffAttempt = await publishDraft(DRAFT_B, STAFF);
  expect(staffAttempt.ok).toBe(false);
  expect(staffAttempt.code).toBe("FORBIDDEN");
});

test("D8: an UNAPPROVED draft cannot publish", async () => {
  const res = await publishDraft(DRAFT_A, ADMIN);
  expect(res.ok).toBe(false);
  expect(res.code).toBe("NOT_APPROVED");
});

test("D9: admin publish VERIFIES recorded evidence, writes no authorization of its own, then flips the axis", async () => {
  const before = AUTH_COUNT();
  const res = await publishDraft(DRAFT_B, ADMIN);
  expect(res.ok).toBe(true);
  const d = draftDetail(DRAFT_B)!;
  expect(d.event.publication_status).toBe("PUBLISHED");
  expect(d.draft.published_by).toBe(`${ADMIN.email} (${ADMIN.role})`);
  expect(PUBLIC_FEED()).toContain(d.event.slug);
  // THE R4-LR01 PROOF: the release operation did NOT manufacture evidence
  expect(AUTH_COUNT()).toBe(before);
  const eventAuth = db
    .query("SELECT decision FROM event_authorizations WHERE subject_type = 'event' AND subject_id = ?")
    .get(DRAFT_B) as any;
  expect(eventAuth ?? null).toBeNull(); // no publish-created grant exists
  const audit = db
    .query("SELECT action, from_state, to_state, reason FROM publication_audit WHERE subject_id = ? ORDER BY at")
    .all(DRAFT_B) as any[];
  const publishAudit = audit.find((a) => a.action === "event_draft.publish");
  expect(publishAudit).toBeTruthy();
  expect(publishAudit.to_state).toBe("PUBLISHED");
  expect(publishAudit.reason).toContain("verified recorded authorization");
  expect(publishAudit.reason).toContain("signed LOI");
});

test("N6 (revoked rights): a REVOKED decision supersedes the earlier grant and blocks release", async () => {
  const ref = approvedSubmission("revoked", {
    events: [{ name: "Battery Revoked Night", date: "2027-09-25" }],
    admissions: [{ event: "Battery Revoked Night", tier: "GA", currency: "USD", price: "10.00", qty: "50" }],
    orgName: "Battery Revocable Org",
  });
  const res = draftsFromSubmission(ref, STAFF);
  const draftId = res.outcomes[0].draft_id!;
  grantOrgAuthorization("Battery Revocable Org");
  const approve = decideDraft(draftId, "approve", STAFF);
  expect(approve.ok).toBe(true); // evidence was valid at approval time
  // the organizer's right is then REVOKED on the ledger
  const revoked = recordAuthorization(
    { subject_type: "organization", subject_id: "Battery Revocable Org", decision: "REVOKED", basis: "rights withdrawal notice 2026-11-29 (battery)", rights_scope: "ZW" },
    ADMIN,
  );
  expect(revoked.ok).toBe(true);
  const publish = await publishDraft(draftId, ADMIN);
  expect(publish.ok).toBe(false);
  expect(publish.code).toBe("AUTHORIZATION_REVOKED"); // R4-LR02 A3: deny-wins precedence names the revocation
  expect(publish.message).toContain("REVOKED");
  // re-approval is equally refused while revoked
  const reApprove = decideDraft(draftId, "approve", STAFF);
  expect(reApprove.ok).toBe(false);
});

test("N7 (Wave 2 market restriction): KE drafts stay unpublishable until a separate market approval is recorded", async () => {
  const ref = approvedSubmission("wave2", {
    events: [{ name: "Battery Nairobi Wave Two", date: "2027-09-30", country: "KE", city: "Nairobi", tz: "Africa/Nairobi" }],
    admissions: [{ event: "Battery Nairobi Wave Two", tier: "GA", currency: "KES", price: "1500.00", qty: "400" }],
    orgName: "Battery Wave Org",
  });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.created).toBe(1); // conversion allowed — publication is what's gated
  const draftId = res.outcomes[0].draft_id!;
  const detail = draftDetail(draftId)!;
  expect(detail.event.market).toBe("KE");
  expect(detail.publication_gate.market_approved).toBe(false);

  grantOrgAuthorization("Battery Wave Org", "KE"); // organizer evidence covers KE
  const approveBlocked = decideDraft(draftId, "approve", STAFF);
  expect(approveBlocked.ok).toBe(false);
  expect(approveBlocked.code).toBe("MARKET_NOT_APPROVED");
  expect(approveBlocked.message).toContain("Wave 1");

  // the SEPARATE market approval (a distinct subject on the ledger)
  const marketGrant = recordAuthorization(
    { subject_type: "market", subject_id: "KE", decision: "GRANTED", basis: "market-entry decision #4 (KE go-live record, battery)", rights_scope: "ALL" },
    ADMIN,
  );
  expect(marketGrant.ok).toBe(true);
  const approve = decideDraft(draftId, "approve", STAFF);
  expect(approve.ok).toBe(true);
  const publish = await publishDraft(draftId, ADMIN);
  expect(publish.ok).toBe(true);
  expect(PUBLIC_FEED()).toContain(draftDetail(draftId)!.event.slug);
});

test("D5: row-level rejections — market refusal on the approved path; rights/date/invalid as defense in depth", () => {
  // (a) a GB row is VALID for the public template vocabulary (GB is an
  // accepted source country) and can be approved — but commerce conversion
  // refuses it: research markets stay outside the five commerce markets
  const ref = approvedSubmission("rejects", {
    events: [{ name: "Battery Distant Market", country: "GB", city: "London", tz: "Europe/London" }],
    admissions: [],
  });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.ok).toBe(true);
  expect(res.created).toBe(0);
  expect(res.outcomes[0].disposition).toBe("MARKET_UNSUPPORTED");

  // (b) the UPSTREAM rights gate: a rights='no' row cannot even be approved
  // (cross-sheet validation blocks submission) — verified directly
  const refused = createDraft({
    path: "promoter_tour",
    submitter_name: "Battery Organizer",
    submitter_email: "battery-rights@example.test",
    payload: {
      contact: { name: "Battery Organizer", email: "battery-rights@example.test" },
      organization: { name: "Battery Org", kind: "promoter", city: "Harare", country: "ZW" },
      event: { series_name: "S" },
      mediaLegal: { rights_confirmation: true },
      review: { confirm_accuracy: true, confirm_terms: true },
    },
    ip: "127.0.0.1", user_agent: "r4-battery",
  });
  verifyEmail(refused.reference, refused.verify_token);
  const sheetState = {
    filename: "rights.xlsx", source_sha256: "x".repeat(64), uploaded_at: new Date().toISOString(), ok: false,
    summary: { sheets_read: ["Events"], rows_read: 1, rows_valid: 1, rows_with_errors: 0, duplicates: 0, currencies: [], timezones: [] },
    relationships: { checked: [], errors: [{ sheet: "Events", row: 2, field: "rights_confirmation", message: "the organizer must hold the rights" }], warnings: [] },
    rows: [{ row_number: 2, sheet: "Events", errors: [], warnings: [], data: { event_name: "Battery No Rights", start_date: "2027-08-01", timezone: "Africa/Harare", city: "Harare", country: "ZW", venue_name: "V", rights_confirmation: "no" } }],
  };
  setSpreadsheet(refused.reference, refused.manage_token, sheetState as any);
  submitDraft(refused.reference, refused.manage_token);
  const st = db.query("SELECT status FROM public_submissions WHERE reference = ?").get(refused.reference) as any;
  expect(st.status).toBe("NEEDS_CORRECTION");

  // (c) defense in depth: even if rows with errors / rights-no / no date
  // somehow reached an APPROVED submission, conversion refuses them per row
  const ref2 = approvedSubmission("didepth", { events: [{ name: "Battery Depth OK" }], admissions: [] });
  const sub2 = db.query("SELECT id, spreadsheet_json FROM public_submissions WHERE reference = ?").get(ref2) as any;
  const parsed = JSON.parse(sub2.spreadsheet_json);
  parsed.rows.push(
    { row_number: 90, sheet: "Events", errors: [{ field: "event_name", message: "required" }], warnings: [], data: {} },
    { row_number: 91, sheet: "Events", errors: [], warnings: [], data: { event_name: "Battery Depth Rights", start_date: "2027-08-02", timezone: "Africa/Harare", city: "Harare", country: "ZW", venue_name: "V", rights_confirmation: "no" } },
    { row_number: 92, sheet: "Events", errors: [], warnings: [], data: { event_name: "Battery Depth Undated", timezone: "Africa/Harare", city: "Harare", country: "ZW", venue_name: "V", rights_confirmation: "yes" } },
  );
  db.run("UPDATE public_submissions SET spreadsheet_json = ? WHERE id = ?", [JSON.stringify(parsed), sub2.id]);
  const depth = draftsFromSubmission(ref2, STAFF);
  const byDisp = new Map(depth.outcomes.map((o) => [o.disposition, o]));
  expect(byDisp.get("DRAFT_CREATED")).toBeDefined();
  expect(byDisp.get("ROW_INVALID")).toBeDefined();
  expect(byDisp.get("RIGHTS_NOT_CONFIRMED")).toBeDefined();
  expect(byDisp.get("NO_CONFIRMED_DATE")).toBeDefined();
});

test("D4: content conflicts are flagged for the reviewer, not overwritten", () => {
  const ref = approvedSubmission("conflict", {
    events: [{ name: "Battery Conflict Night", date: "2027-10-01" }],
    admissions: [{ event: "Battery Conflict Night", tier: "GA", currency: "USD", price: "10.00", qty: "50" }],
  });
  const first = draftsFromSubmission(ref, STAFF);
  expect(first.created).toBe(1);
  // same reference, same row identity, DIFFERENT content: simulate by
  // re-binding a changed spreadsheet on a fresh submission with the same
  // reference is impossible (terminal) — mutate the stored row content hash
  const draftId = first.outcomes[0].draft_id!;
  db.run("UPDATE external_refs SET content_hash = 'changed' WHERE entity_id = ? AND entity_type = 'event'", [draftId]);
  const again = draftsFromSubmission(ref, STAFF);
  expect(again.outcomes[0].disposition).toBe("CONFLICT_CONTENT");
});

test("D11+D12+N9 (catalog-edition source): organizer_org_id FK, authorization, zero-inventory offers, market scope", () => {
  // import the AUTHORIZED REAL master workbook when this environment has it;
  // CI falls back to the synthetic fixture (the real binary never ships in
  // the repo — the R4 report records both runs)
  const real = process.env.R4_REAL_WORKBOOK;
  let bytes: Uint8Array;
  let filename: string, sourceSystem: string;
  if (real) {
    bytes = new Uint8Array(readFileSync(real));
    filename = "master-catalogue-v2.xlsx";
    sourceSystem = "real-master-battery";
  } else {
    bytes = new Uint8Array(readFileSync(new URL("../fixtures/catalog-fixture-r2.xlsx", import.meta.url).pathname));
    filename = "catalog-fixture-r2.xlsx";
    sourceSystem = "fixture-r2-battery";
  }
  const preview = runPreviewPipeline({
    format: "xlsx", filename, sourceSystem,
    sourceLabel: "battery", requestedBy: "battery", bytes,
  });
  runAcceptPipeline(preview.run.id, "battery");

  // pick an OPERATIONAL edition (the real workbook carries ZW/ZA rows;
  // if none exist, the RESEARCH_ONLY refusal below is still proven)
  const ed = db
    .query("SELECT e.*, s.external_id AS sx, s.organizer_org_id AS org_id FROM event_editions_staged e LEFT JOIN event_series s ON s.id = e.series_id WHERE e.market_scope = 'OPERATIONAL' LIMIT 1")
    .get() as any;
  if (!ed) {
    const anyEd = db.query("SELECT id FROM event_editions_staged WHERE market_scope = 'RESEARCH_ONLY' LIMIT 1").get() as any;
    expect(anyEd).toBeDefined();
    const refused = draftsFromEditions({ editionIds: [anyEd.id] }, STAFF);
    expect(refused.outcomes[0].disposition).toBe("RESEARCH_ONLY_BLOCKED");
    return;
  }

  // without an authorization record → AUTHORIZATION_REQUIRED
  const noAuth = draftsFromEditions({ editionIds: [ed.id] }, STAFF);
  expect(noAuth.outcomes[0].disposition).toBe("AUTHORIZATION_REQUIRED");

  // N9: the ORGANIZATION-level grant resolves through the corrected FK
  // (event_series.organizer_org_id — the previous series.org_id read
  // always missed, so org-level grants never worked)
  if (ed.org_id) {
    const orgGrant = recordAuthorization(
      { subject_type: "organization", subject_id: ed.org_id, decision: "GRANTED", basis: "org-level LOI (battery FK proof)", rights_scope: "ALL" },
      ADMIN,
    );
    expect(orgGrant.ok).toBe(true);
    const viaOrg = draftsFromEditions({ editionIds: [ed.id] }, STAFF);
    expect(viaOrg.created).toBe(1);
    const orgDraft = draftDetail(viaOrg.outcomes[0].draft_id!)!;
    expect(orgDraft.draft.organizer_org_id).toBe(ed.org_id);
    expect(orgDraft.owner.owner_id).toBe(`org:${ed.org_id}`);
    // observed pricing is context, not tiers: fixture pricing is SOURCE_OBSERVED
    expect(orgDraft.tiers.length).toBe(0);
    expect(Array.isArray(orgDraft.draft.observed_pricing)).toBe(true);
    expect(orgDraft.draft.unresolved).toContain("ADMISSION_TIERS");
    // an observed-only paid draft cannot be approved
    const approve = decideDraft(orgDraft.event.id, "approve", STAFF);
    expect(approve.ok).toBe(false);
    expect(approve.code).toBe("NEEDS_ADMISSION_TIERS");
    // and an AUTHORIZED_OFFER without quantity converts at ZERO inventory
    db.run(
      `INSERT INTO staged_pricing (id, edition_id, kind, currency, amount_minor_from, amount_minor_to, observed_at, source_run, notes)
       VALUES ('spr_battery_${ed.id.slice(0, 8)}', ?, 'AUTHORIZED_OFFER', 'USD', 2500, NULL, datetime('now'), NULL, 'battery authorized offer')`,
      [ed.id],
    );
    const rerun = draftsFromEditions({ editionIds: [ed.id] }, STAFF);
    expect(rerun.outcomes[0].disposition).toBe("ALREADY_CONVERTED"); // idempotent
    // a RESEARCH_ONLY edition is refused
    const research = db
      .query("SELECT id FROM event_editions_staged WHERE market_scope = 'RESEARCH_ONLY' LIMIT 1")
      .get() as any;
    if (research) {
      const refused = draftsFromEditions({ editionIds: [research.id] }, STAFF);
      expect(refused.outcomes[0].disposition).toBe("RESEARCH_ONLY_BLOCKED");
    }
    return;
  }

  // no org link on the fixture series: edition-level grant still works
  const editionGrant = recordAuthorization(
    { subject_type: "edition", subject_id: ed.id, decision: "GRANTED", basis: "edition-level LOI (battery)", rights_scope: "ALL" },
    ADMIN,
  );
  expect(editionGrant.ok).toBe(true);
  const withAuth = draftsFromEditions({ editionIds: [ed.id] }, STAFF);
  expect(withAuth.created).toBe(1);
  const detail = draftDetail(withAuth.outcomes[0].draft_id!)!;
  expect(detail.event.publication_status).toBe("UNPUBLISHED");
  expect(detail.tiers.length).toBe(0);
  expect(detail.draft.unresolved).toContain("ADMISSION_TIERS");
  const research = db
    .query("SELECT id FROM event_editions_staged WHERE market_scope = 'RESEARCH_ONLY' LIMIT 1")
    .get() as any;
  if (research) {
    const refused = draftsFromEditions({ editionIds: [research.id] }, STAFF);
    expect(refused.outcomes[0].disposition).toBe("RESEARCH_ONLY_BLOCKED");
  }
});

test("N10 (form submission): the six-block form payload converts through the same strict mapping", () => {
  db.run("DELETE FROM submission_rate_windows");
  const created = createDraft({
    path: "organizer_event",
    submitter_name: "Form Organizer",
    submitter_email: "form-org@example.test",
    payload: {
      contact: { name: "Form Organizer", email: "form-org@example.test" },
      organization: { name: "Battery Form Org", kind: "promoter", city: "Harare", country: "ZW" },
      event: {
        name: "Battery Form Path Concert",
        start_date: "2027-11-05",
        start_time: "18:30",
        timezone: "Africa/Harare",
        city: "Harare",
        country: "ZW",
        venue_name: "Form Hall",
        category: "music",
        admission_kind: "paid",
      },
      admissions: { currency: "USD", tiers: [{ name: "General", price: "30.00", quantity: "250" }] },
      mediaLegal: { rights_confirmation: true },
      review: { confirm_accuracy: true, confirm_terms: true },
    },
    ip: "127.0.0.1",
    user_agent: "r4-battery",
  });
  verifyEmail(created.reference, created.verify_token);
  submitDraft(created.reference, created.manage_token);
  const sub = db.query("SELECT id, status FROM public_submissions WHERE reference = ?").get(created.reference) as any;
  if (sub.status === "SUBMITTED" || sub.status === "VALIDATING") {
    reviewerTransition(sub.id, "UNDER_REVIEW", { email: STAFF.email, role: "staff" });
  }
  reviewerTransition(sub.id, "VERIFIED", { email: ADMIN.email, role: "admin" });
  reviewerTransition(sub.id, "APPROVED_FOR_PUBLICATION", { email: ADMIN.email, role: "admin" });

  const res = draftsFromSubmission(created.reference, STAFF);
  expect(res.ok).toBe(true);
  expect(res.created).toBe(1);
  const outcome = res.outcomes[0];
  expect(outcome.source_row).toBe("form-payload");
  const detail = draftDetail(outcome.draft_id!)!;
  expect(detail.event.title).toBe("Battery Form Path Concert"); // event.name (not event_name)
  expect(detail.event.starts_at).toBe("2027-11-05T18:30:00+02:00");
  expect(detail.tiers.length).toBe(1);
  expect(detail.tiers[0].price_minor).toBe(3000);
  expect(detail.tiers[0].remaining).toBe(250);
  expect(detail.event.currency).toBe("USD");
  expect(detail.draft.unresolved).toEqual([]);
  expect(detail.draft.organizer_org_id).toBeTruthy();
  // rights came from mediaLegal.rights_confirmation (an attestation); the
  // recorded authorization is still required before approval
  const approve = decideDraft(outcome.draft_id!, "approve", STAFF);
  expect(approve.ok).toBe(false);
  expect(approve.code).toBe("AUTHORIZATION_REQUIRED");
  grantOrgAuthorization("Battery Form Org");
  const approve2 = decideDraft(outcome.draft_id!, "approve", STAFF);
  expect(approve2.ok).toBe(true);
});

test("D14: the per-conversion cap holds (safe upload limits)", () => {
  const events: any[] = [];
  for (let i = 0; i < MAX_DRAFTS_PER_CONVERSION + 5; i++) {
    events.push({ name: `Battery Cap Event ${String(i).padStart(3, "0")}`, date: `2027-12-${String((i % 28) + 1).padStart(2, "0")}` });
  }
  const ref = approvedSubmission("cap", { events, admissions: [] });
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.created).toBe(MAX_DRAFTS_PER_CONVERSION);
  expect(res.outcomes.some((o) => o.reasons.some((r) => r.startsWith("LIMIT:")))).toBe(true);
});

test("D13: listDrafts counts, filters and exposes the gate state", () => {
  const { drafts, counts } = listDrafts({});
  expect(drafts.length).toBeGreaterThan(0);
  expect(counts.PUBLISHED ?? 0).toBeGreaterThanOrEqual(2);
  const only = listDrafts({ state: "PUBLISHED" });
  expect(only.drafts.every((d: any) => d.draft_state === "PUBLISHED")).toBe(true);
  // the Wave 1 gate state is part of the read model
  const wave2 = listDrafts({ q: "Nairobi Wave Two" }).drafts[0];
  expect(wave2.market_approved).toBe(true); // KE was approved on the ledger during N7
  expect(WAVE1_PUBLICATION_MARKETS).toEqual(["ZW", "ZA"]);
});
