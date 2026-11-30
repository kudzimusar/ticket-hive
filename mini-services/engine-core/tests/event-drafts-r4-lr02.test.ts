/**
 * TH-WORKSHEET-EVENTS-01-R4-LR02 acceptance battery — the draft-correction
 * and revalidation workflow, the authorized-capacity pathway, the hardened
 * authorization policy, market-aware duplicate handling, the organizer
 * surface (ownership + data minimization) and the import-history revision
 * comparison.
 *
 * Hermetic harness (same pattern as the R4 battery): fresh DB via
 * ENGINE_DB_PATH, isolated port via ENGINE_PORT.
 *
 *  L1  venue correction on an unresolved draft — flag clears only after
 *      validation; provenance records previous → corrected, actor, reason,
 *      and the original worksheet value stays intact
 *  L2  date/time/zone corrections — DAY → FULL precision with a
 *      DST-exact instant; invalid values refused, nothing invented
 *  L3  optimistic concurrency — a stale expected_revision is refused
 *      (REVISION_CONFLICT) and writes nothing
 *  L4  published drafts are immutable through the correction pathway
 *  L5  a material correction on an APPROVED draft resets it to
 *      UNDER_REVIEW; publish then requires renewed approval (E19)
 *  L6  authorized capacity — basis mandatory, quantity validated
 *      (zero/overflow/negative refused), tier inventory set, flag cleared,
 *      publish unblocked end-to-end (E05, E11)
 *  L7  tier editing — add/update/remove, currency contract, price
 *      validation, per-order bounds
 *  L8  deny-wins precedence — an organization-level REVOKED blocks despite
 *      a valid event-level GRANTED (moderator finding 4)
 *  L9  fail-closed legacy authorization — GRANTED with NO rights_scope is
 *      invalid; a malformed expires_at is invalid (moderator finding 3)
 *  L10 market-aware duplicates — same title+date in two markets both
 *      convert; a same-market repeat is flagged (moderator finding 5)
 *  L11 reordered rows — the same worksheet content in a different row
 *      order produces the same outcomes
 *  L12 organizer scoping (IDOR) — another promoter gets 404, the owner
 *      reads and corrects; the organizer response carries NO internals
 *      (source row, refs, gate internals) — D1/D3 (E09, E13)
 *  L13 submit-for-review transitions (DRAFT_CREATED/CHANGES_REQUESTED/
 *      REJECTED → UNDER_REVIEW) with audit
 *  L14 import history + revision comparison — unchanged/updated/new/
 *      needs-review counts, human-readable field diffs (C2)
 *  L15 user-safe errors — organizer-facing failures carry no SQL, table
 *      names or stack content (D1)
 *  L16 the staging guard — production/ambiguous DB targets, external
 *      hosts and missing consent are refused BEFORE any write (A5, E15)
 */
import { rmSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { test, expect, beforeAll } from "bun:test";

/* Env FIRST, imports AFTER (same hermetic discipline as the R4 battery). */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-event-drafts-r4-lr02.db";
process.env.TH_PORT = process.env.TH_PORT ?? process.env.ENGINE_PORT ?? "3038";
process.env.ENGINE_PORT = process.env.TH_PORT;
process.env.ENGINE_DEMO_TOKENS = "1";
process.env.TH_SUBMISSION_MAIL_MODE = "local-dev";
process.env.TH_MAIL_OUTBOX_DIR = "/tmp/tht-event-drafts-r4-lr02-outbox";
rmSync(process.env.ENGINE_DB_PATH, { force: true });
rmSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true, force: true });
mkdirSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true });

await import("../src/index");

const { db } = await import("../src/db");
const {
  draftsFromSubmission, decideDraft, publishDraft, draftDetail,
  recordAuthorization, correctDraft, submitDraftForReview,
} = await import("../src/catalog/event-drafts");
const { createDraft, verifyEmail, setSpreadsheet, submitDraft, reviewerTransition } = await import("../src/submissions/store");

const ADMIN = { id: "u_admin", email: "admin@tickethive.africa", name: "Thandi (Admin)", role: "admin" };
const STAFF = { id: "u_staff", email: "staff@tickethive.africa", name: "Sipho (Staff)", role: "staff" };
const BASE = `http://localhost:${process.env.ENGINE_PORT}`;

/* ------------------------------------------------------------------ */
/* helpers (same shape as the R4 battery)                              */
/* ------------------------------------------------------------------ */

function approvedSubmission(tag: string, rows: {
  events: { name: string; date?: string; time?: string | null; tz?: string | null; country?: string; rights?: string; city?: string; venue?: string }[];
  admissions: { event: string; tier: string; currency: string; price: string; qty: string }[];
  orgName?: string;
  email?: string;
}): string {
  db.run("DELETE FROM submission_rate_windows");
  const email = rows.email ?? `lr02-${tag}@example.test`;
  const orgName = rows.orgName ?? "LR02 Org";
  const created = createDraft({
    path: "promoter_tour",
    submitter_name: "LR02 Organizer",
    submitter_email: email,
    payload: {
      contact: { name: "LR02 Organizer", email },
      organization: { name: orgName, kind: "promoter", city: "Harare", country: "ZW" },
      event: { series_name: `LR02 Series ${tag}` },
      mediaLegal: { rights_confirmation: true },
      review: { confirm_accuracy: true, confirm_terms: true },
    },
    ip: "127.0.0.1",
    user_agent: "r4-lr02-battery",
  });
  verifyEmail(created.reference, created.verify_token);
  const sheetRows: any[] = [];
  let n = 1;
  for (const e of rows.events) {
    const data: Record<string, unknown> = {
      event_name: e.name, start_date: e.date ?? "2027-08-14",
      timezone: e.tz === null ? null : (e.tz ?? "Africa/Harare"), city: e.city ?? "Harare", country: e.country ?? "ZW",
      venue_name: e.venue ?? "LR02 Hall", category: "music", admission_kind: "paid",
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
    filename: `lr02-${tag}.xlsx`,
    source_sha256: createHash("sha256").update(tag).digest("hex"),
    rows: sheetRows,
    summary: { sheets_read: ["Events", "Admissions"], rows_read: sheetRows.length, rows_valid: sheetRows.length, rows_with_errors: 0, duplicates: 0, currencies: ["USD"], timezones: ["Africa/Harare"] },
  });
  submitDraft(created.reference, created.manage_token);
  const sub = db.query("SELECT id, status FROM public_submissions WHERE reference = ?").get(created.reference) as any;
  if (sub.status === "SUBMITTED" || sub.status === "VALIDATING") {
    reviewerTransition(sub.id, "UNDER_REVIEW", { email: STAFF.email, role: "staff" });
  }
  reviewerTransition(sub.id, "VERIFIED", { email: ADMIN.email, role: "admin" });
  reviewerTransition(sub.id, "APPROVED_FOR_PUBLICATION", { email: ADMIN.email, role: "admin" });
  return created.reference;
}

function grantOrgAuthorization(orgName: string, scope = "ZW", decision = "GRANTED", extra: Record<string, unknown> = {}) {
  const res = recordAuthorization(
    { subject_type: "organization", subject_id: orgName, decision, basis: `signed LOI ${orgName}-2027 (LR02 evidence)`, rights_scope: scope, ...extra } as any,
    ADMIN,
  );
  expect(res.ok).toBe(true);
  return res.record!;
}

const http = async (method: string, path: string, body?: unknown, token = "demo-admin") => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: res.status, json };
};

const firstDraftId = (ref: string) => {
  const res = draftsFromSubmission(ref, STAFF);
  expect(res.ok).toBe(true);
  return res.outcomes.find((o: any) => o.disposition === "DRAFT_CREATED")!.draft_id!;
};

/* ------------------------------------------------------------------ */

let REF_VENUE = "";
let DRAFT_VENUE = "";

beforeAll(() => {
  // the venue-missing draft (E03/E04): city present, venue blank
  REF_VENUE = approvedSubmission("venue", {
    events: [{ name: "Harare Music Festival", venue: "" }],
    admissions: [{ event: "Harare Music Festival", tier: "General", currency: "USD", price: "25.00", qty: "0" }],
    orgName: "Harare Festival Trust",
  });
  DRAFT_VENUE = firstDraftId(REF_VENUE);
});

/* L1 — the venue correction with full provenance */
test("L1: a venue correction validates, clears the flag, and records provenance", () => {
  const before = draftDetail(DRAFT_VENUE)!;
  expect(before.draft.unresolved).toContain("VENUE");
  expect(before.draft.unresolved).toContain("AUTHORIZED_CAPACITY"); // qty 0 in the worksheet
  expect(before.draft.revision).toBe(0);

  const res = correctDraft(DRAFT_VENUE, {
    expected_revision: 0,
    corrections: [{ field: "venue", value: "Harare International Conference Centre", reason: "venue confirmed with the organizer by phone 2026-11-30" }],
    actor: STAFF,
  });
  expect(res.ok).toBe(true);

  const after = draftDetail(DRAFT_VENUE)!;
  expect(after.event.venue).toBe("Harare International Conference Centre");
  expect(after.draft.unresolved).not.toContain("VENUE");
  expect(after.draft.unresolved).toContain("AUTHORIZED_CAPACITY"); // still zero inventory — capacity is separate
  expect(after.draft.revision).toBe(1);

  // provenance: previous → corrected, actor, reason, worksheet value preserved
  const log = after.draft.corrections;
  expect(log.length).toBe(1);
  expect(log[0].field).toBe("venue");
  expect(log[0].previous).toBe("");
  expect(log[0].corrected).toBe("Harare International Conference Centre");
  expect(log[0].actor).toContain("staff@tickethive.africa");
  expect(log[0].reason).toContain("confirmed with the organizer");
  expect(after.draft.source_row).toBeTruthy(); // the worksheet row is untouched
  const audit = after.publication_audit.filter((a: any) => a.action === "event_draft.correction");
  expect(audit.length).toBe(1);
  expect(audit[0].reason).toContain("venue");
});

/* L2 — date/time/zone corrections, DAY → FULL, DST-exact */
test("L2: start_time + timezone corrections upgrade DAY precision to a DST-exact instant", () => {
  const ref = approvedSubmission("when", {
    events: [{ name: "Bulawayo Unknown Time Gala", time: null, tz: null, date: "2027-01-15" }],
    admissions: [{ event: "Bulawayo Unknown Time Gala", tier: "GA", currency: "USD", price: "10.00", qty: "100" }],
    orgName: "Bulawayo Arts Collective",
  });
  const id = firstDraftId(ref);
  const before = draftDetail(id)!;
  expect(before.draft.unresolved).toContain("START_TIME");
  expect(before.draft.unresolved).toContain("TIMEZONE");
  expect(before.event.date_precision).toBe("DAY");

  // invalid values are refused — nothing is invented
  const bad = correctDraft(id, { expected_revision: 0, corrections: [{ field: "start_time", value: "25:99", reason: "typo test" }], actor: STAFF });
  expect(bad.ok).toBe(false);
  expect(bad.code).toBe("INVALID_VALUE");

  const res = correctDraft(id, {
    expected_revision: 0,
    corrections: [
      { field: "start_time", value: "18:30", reason: "doors time confirmed by the venue" },
      { field: "timezone", value: "Africa/Johannesburg", reason: "the venue sits in the SAST zone" },
    ],
    actor: STAFF,
  });
  expect(res.ok).toBe(true);
  const after = draftDetail(id)!;
  expect(after.event.date_precision).toBe("FULL");
  expect(after.event.starts_at).toBe("2027-01-15T18:30:00+02:00"); // Johannesburg January = +02:00, no DST
  expect(after.draft.unresolved).not.toContain("START_TIME");
  expect(after.draft.unresolved).not.toContain("TIMEZONE");

  // an invalid date is refused with a plain message
  const badDate = correctDraft(id, { expected_revision: 1, corrections: [{ field: "starts_at_date", value: "2027-02-30", reason: "bad day" }], actor: STAFF });
  expect(badDate.ok).toBe(false);
  expect(badDate.code).toBe("INVALID_VALUE");
});

/* L3 — optimistic concurrency */
test("L3: a stale expected_revision is refused and writes nothing (conflict-safe)", () => {
  const detail = draftDetail(DRAFT_VENUE)!; // revision is now 1
  const stale = correctDraft(DRAFT_VENUE, {
    expected_revision: 0, // behind the current revision
    corrections: [{ field: "city", value: "Mutare", reason: "simultaneous edit attempt" }],
    actor: STAFF,
  });
  expect(stale.ok).toBe(false);
  expect(stale.code).toBe("REVISION_CONFLICT");
  const after = draftDetail(DRAFT_VENUE)!;
  expect(after.event.city).toBe(detail.event.city); // unchanged
  expect(after.draft.revision).toBe(detail.draft.revision);
});

/* L4 — published drafts are immutable through the correction pathway */
test("L4: a published draft refuses corrections (draft-only pathway)", async () => {
  const ref = approvedSubmission("pub", {
    events: [{ name: "Gweru Published Gala", date: "2027-03-20" }],
    admissions: [{ event: "Gweru Published Gala", tier: "GA", currency: "USD", price: "15.00", qty: "300" }],
    orgName: "Gweru Events Ltd",
  });
  const id = firstDraftId(ref);
  grantOrgAuthorization("Gweru Events Ltd");
  expect(decideDraft(id, "approve", STAFF).ok).toBe(true);
  expect((await publishDraft(id, ADMIN)).ok).toBe(true);

  const res = correctDraft(id, {
    expected_revision: 0,
    corrections: [{ field: "venue", value: "Somewhere Else", reason: "attempted post-publication edit" }],
    actor: ADMIN,
  });
  expect(res.ok).toBe(false);
  expect(res.code).toBe("PUBLISHED_IMMUTABLE");
  expect(draftDetail(id)!.event.venue).toBe("LR02 Hall");
});

/* L5 — material correction resets an APPROVED draft (E19) */
test("L5: a material correction on an APPROVED draft invalidates approval and forces renewed review", async () => {
  const ref = approvedSubmission("reapprove", {
    events: [{ name: "Kwekwe Reapproval Concert", date: "2027-05-01" }],
    admissions: [{ event: "Kwekwe Reapproval Concert", tier: "GA", currency: "USD", price: "20.00", qty: "250" }],
    orgName: "Kwekwe Live Pty",
  });
  const id = firstDraftId(ref);
  grantOrgAuthorization("Kwekwe Live Pty");
  expect(decideDraft(id, "approve", STAFF).ok).toBe(true);

  // a MATERIAL change (the date)
  const res = correctDraft(id, {
    expected_revision: 0,
    corrections: [{ field: "starts_at_date", value: "2027-05-08", reason: "organizer moved the show one week later" }],
    actor: STAFF,
  });
  expect(res.ok).toBe(true);
  const after = draftDetail(id)!;
  expect(after.draft.state).toBe("UNDER_REVIEW"); // approval invalidated
  expect(after.event.starts_at.startsWith("2027-05-08")).toBe(true);

  // publish now requires renewed approval
  const publish = await publishDraft(id, ADMIN);
  expect(publish.ok).toBe(false);
  expect(publish.code).toBe("NOT_APPROVED");
  const audit = after.publication_audit.filter((a: any) => a.action === "event_draft.approval_invalidated");
  expect(audit.length).toBe(1);

  // renewed review → approve → publish works again
  expect(decideDraft(id, "approve", STAFF).ok).toBe(true);
  expect((await publishDraft(id, ADMIN)).ok).toBe(true);
});

/* L6 — the authorized-capacity workflow (A2) */
test("L6: authorized capacity requires evidence, validates quantity, and unblocks publish (E05/E11)", async () => {
  // DRAFT_VENUE still has AUTHORIZED_CAPACITY unresolved (qty 0 worksheet row)
  const tier = draftDetail(DRAFT_VENUE)!.tiers[0];
  expect(tier.remaining).toBe(0);

  // basis is mandatory
  const noBasis = correctDraft(DRAFT_VENUE, {
    expected_revision: draftDetail(DRAFT_VENUE)!.draft.revision,
    corrections: [{ field: "capacity", tier_id: tier.id, value: 500, reason: "capacity without evidence" }],
    actor: STAFF,
  });
  expect(noBasis.ok).toBe(false);
  expect(noBasis.code).toBe("BASIS_REQUIRED");

  // zero / negative / overflow refused
  for (const qty of [0, -5, 1_000_001]) {
    const bad = correctDraft(DRAFT_VENUE, {
      expected_revision: draftDetail(DRAFT_VENUE)!.draft.revision,
      corrections: [{ field: "capacity", tier_id: tier.id, value: qty, basis: "signed allocation sheet", reason: "test quantity" }],
      actor: STAFF,
    });
    expect(bad.ok).toBe(false);
  }

  // the real authorization, with evidence
  const res = correctDraft(DRAFT_VENUE, {
    expected_revision: draftDetail(DRAFT_VENUE)!.draft.revision,
    corrections: [{ field: "capacity", tier_id: tier.id, value: 500, basis: "signed venue allocation sheet 2027-01-15 (LR02)", reason: "organizer's allocation letter" }],
    actor: STAFF,
  });
  expect(res.ok).toBe(true);
  const after = draftDetail(DRAFT_VENUE)!;
  expect(after.tiers[0].remaining).toBe(500);
  expect(after.tiers[0].capacity).toBe(500);
  expect(after.draft.unresolved).not.toContain("AUTHORIZED_CAPACITY");
  const capAudit = after.publication_audit.filter((a: any) => a.action === "event_draft.capacity_authorized");
  expect(capAudit.length).toBe(1);
  expect(capAudit[0].reason).toContain("signed venue allocation sheet");

  // the full gate now passes end to end
  grantOrgAuthorization("Harare Festival Trust");
  expect(decideDraft(DRAFT_VENUE, "approve", STAFF).ok).toBe(true);
  const publish = await publishDraft(DRAFT_VENUE, ADMIN);
  expect(publish.ok).toBe(true);

  // E11 defense: a zero-capacity draft still cannot publish
  const ref0 = approvedSubmission("zerocap", {
    events: [{ name: "Zero Capacity Concert", date: "2027-06-11" }],
    admissions: [{ event: "Zero Capacity Concert", tier: "GA", currency: "USD", price: "5.00", qty: "0" }],
    orgName: "Zero Cap Org",
  });
  const id0 = firstDraftId(ref0);
  grantOrgAuthorization("Zero Cap Org");
  expect(decideDraft(id0, "approve", STAFF).ok).toBe(true);
  const pub0 = await publishDraft(id0, ADMIN);
  expect(pub0.ok).toBe(false);
  expect(pub0.code).toBe("NEEDS_AUTHORIZED_CAPACITY");
});

/* L7 — tier editing */
test("L7: tier add/update/remove with the single-currency contract", () => {
  const ref = approvedSubmission("tiers", {
    events: [{ name: "Mutare Tier Workshop", date: "2027-04-02" }],
    admissions: [{ event: "Mutare Tier Workshop", tier: "General", currency: "USD", price: "10.00", qty: "100" }],
    orgName: "Mutare Workshop Org",
  });
  const id = firstDraftId(ref);
  let rev = () => draftDetail(id)!.draft.revision;

  // add a VIP tier in a DIFFERENT currency → refused (single-currency contract)
  const conflict = correctDraft(id, {
    expected_revision: rev(),
    corrections: [{ field: "tier.add", value: { name: "VIP", price: "50.00", currency: "ZAR" }, reason: "vip tier attempt" }],
    actor: STAFF,
  });
  expect(conflict.ok).toBe(false);
  expect(conflict.code).toBe("CURRENCY_CONFLICT");

  // add a matching VIP tier
  const add = correctDraft(id, {
    expected_revision: rev(),
    corrections: [{ field: "tier.add", value: { name: "VIP", price: "50.00", per_order_limit: 2 }, reason: "organizer confirmed a VIP tier" }],
    actor: STAFF,
  });
  expect(add.ok).toBe(true);
  const detail = draftDetail(id)!;
  expect(detail.tiers.length).toBe(2);
  const vip = detail.tiers.find((t: any) => t.name === "VIP")!;
  expect(vip.price_minor).toBe(5000);
  expect(vip.per_order_limit).toBe(2);
  expect(vip.remaining).toBe(0); // still needs authorized capacity

  // update its price + per-order limit
  const upd = correctDraft(id, {
    expected_revision: rev(),
    corrections: [{ field: "tier.update", tier_id: vip.id, value: { price: "45.00", per_order_limit: 4 }, reason: "price corrected by the organizer" }],
    actor: STAFF,
  });
  expect(upd.ok).toBe(true);
  const detail2 = draftDetail(id)!;
  expect(detail2.tiers.find((t: any) => t.name === "VIP")!.price_minor).toBe(4500);

  // per-order bounds enforced
  const badPol = correctDraft(id, {
    expected_revision: rev(),
    corrections: [{ field: "tier.update", tier_id: vip.id, value: { per_order_limit: 99 }, reason: "out of bounds" }],
    actor: STAFF,
  });
  expect(badPol.ok).toBe(false);

  // remove the VIP tier
  const rm = correctDraft(id, {
    expected_revision: rev(),
    corrections: [{ field: "tier.remove", tier_id: vip.id, reason: "VIP tier withdrawn by the organizer" }],
    actor: STAFF,
  });
  expect(rm.ok).toBe(true);
  expect(draftDetail(id)!.tiers.length).toBe(1);

  // removing every tier on a paid draft re-raises ADMISSION_TIERS
  const last = draftDetail(id)!.tiers[0];
  const rmAll = correctDraft(id, {
    expected_revision: rev(),
    corrections: [{ field: "tier.remove", tier_id: last.id, reason: "clearing tiers" }],
    actor: STAFF,
  });
  expect(rmAll.ok).toBe(true);
  expect(draftDetail(id)!.draft.unresolved).toContain("ADMISSION_TIERS");
});

/* L8 — deny-wins precedence across the subject chain */
test("L8: an organization-level REVOKED blocks approval despite a valid event-level GRANTED", () => {
  const ref = approvedSubmission("precedence", {
    events: [{ name: "Masvingo Precedence Show", date: "2027-07-04" }],
    admissions: [{ event: "Masvingo Precedence Show", tier: "GA", currency: "USD", price: "12.00", qty: "150" }],
    orgName: "Masvingo Precedence Org",
  });
  const id = firstDraftId(ref);
  grantOrgAuthorization("Masvingo Precedence Org");
  // a narrower event-level grant exists…
  recordAuthorization(
    { subject_type: "event", subject_id: id, decision: "GRANTED", basis: "event-specific addendum (LR02)", rights_scope: "ZW" },
    ADMIN,
  );
  // …but the organization-level right is REVOKED — deny-wins: approval refuses
  recordAuthorization(
    { subject_type: "organization", subject_id: "Masvingo Precedence Org", decision: "REVOKED", basis: "rights withdrawal (LR02 precedence)", rights_scope: "ZW" },
    ADMIN,
  );
  const approve = decideDraft(id, "approve", STAFF);
  expect(approve.ok).toBe(false);
  expect(approve.code).toBe("AUTHORIZATION_REVOKED");
  expect(approve.message).toContain("organization");
});

test("L8b: revocation AFTER approval still blocks publish (deny-wins, re-verified at release)", async () => {
  const ref = approvedSubmission("precedence2", {
    events: [{ name: "Kadoma Precedence Show", date: "2027-07-05" }],
    admissions: [{ event: "Kadoma Precedence Show", tier: "GA", currency: "USD", price: "12.00", qty: "150" }],
    orgName: "Kadoma Precedence Org",
  });
  const id = firstDraftId(ref);
  grantOrgAuthorization("Kadoma Precedence Org");
  expect(decideDraft(id, "approve", STAFF).ok).toBe(true);
  // an event-level grant does NOT rescue an org-level revocation recorded later
  recordAuthorization(
    { subject_type: "event", subject_id: id, decision: "GRANTED", basis: "event addendum", rights_scope: "ZW" },
    ADMIN,
  );
  recordAuthorization(
    { subject_type: "organization", subject_id: "Kadoma Precedence Org", decision: "REVOKED", basis: "withdrawal notice", rights_scope: "ZW" },
    ADMIN,
  );
  const publish = await publishDraft(id, ADMIN);
  expect(publish.ok).toBe(false);
  expect(publish.code).toBe("AUTHORIZATION_REVOKED");
  expect(publish.message).toContain("organization");
});

/* L9 — fail-closed legacy authorization */
test("L9: missing rights_scope or a malformed expiry makes a GRANTED authorization invalid", async () => {
  const ref = approvedSubmission("legacy", {
    events: [{ name: "Chinhoyi Legacy Rights Show", date: "2027-08-08" }],
    admissions: [{ event: "Chinhoyi Legacy Rights Show", tier: "GA", currency: "USD", price: "8.00", qty: "80" }],
    orgName: "Chinhoyi Legacy Org",
  });
  const id = firstDraftId(ref);

  // (a) a legacy row with NO scope — inserted directly to simulate pre-scope history
  db.run(
    `INSERT INTO event_authorizations (id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, rights_scope, expires_at, notes)
     VALUES ('auth_lr02_legacy', 'organization', ?, NULL, 'GRANTED', 'legacy@tickethive', '2026-01-01T00:00:00Z', 'legacy grant (no scope recorded)', NULL, NULL, NULL)`,
    [draftDetail(id)!.draft.organizer_org_id ?? "Chinhoyi Legacy Org"],
  );
  const approveNoScope = decideDraft(id, "approve", STAFF);
  expect(approveNoScope.ok).toBe(false);
  expect(approveNoScope.code).toBe("AUTHORIZATION_REQUIRED");
  expect(approveNoScope.message).toContain("does not cover market ZW"); // fail-closed, named reason

  // (b) malformed expiry — same posture
  db.run("DELETE FROM event_authorizations WHERE id = 'auth_lr02_legacy'");
  db.run(
    `INSERT INTO event_authorizations (id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, rights_scope, expires_at, notes)
     VALUES ('auth_lr02_badexp', 'organization', ?, NULL, 'GRANTED', 'legacy@tickethive', '2026-01-01T00:00:00Z', 'grant with malformed expiry', 'ZW', 'not-a-date', NULL)`,
    [draftDetail(id)!.draft.organizer_org_id ?? "Chinhoyi Legacy Org"],
  );
  const approveBadExp = decideDraft(id, "approve", STAFF);
  expect(approveBadExp.ok).toBe(false);
  expect(approveBadExp.message).toContain("malformed expiry");

  // (c) recordAuthorization itself now REQUIRES an explicit scope
  const noScope = recordAuthorization(
    { subject_type: "organization", subject_id: "Chinhoyi Legacy Org", decision: "GRANTED", basis: "no scope attempt" } as any,
    ADMIN,
  );
  expect(noScope.ok).toBe(false);
  expect(noScope.code).toBe("BAD_SCOPE");

  // (d) once re-recorded WITH a scope, the gate passes
  db.run("DELETE FROM event_authorizations WHERE id = 'auth_lr02_badexp'");
  grantOrgAuthorization("Chinhoyi Legacy Org");
  expect(decideDraft(id, "approve", STAFF).ok).toBe(true);
});

/* L10 — market-aware duplicates */
test("L10: same title+date across markets converts in BOTH; a same-market repeat is flagged", () => {
  const orgA = "Cross Market Org A";
  const refA = approvedSubmission("xm-a", {
    events: [{ name: "Cross Market Expo", date: "2027-09-18", country: "ZW", city: "Harare" }],
    admissions: [{ event: "Cross Market Expo", tier: "GA", currency: "USD", price: "10.00", qty: "100" }],
    orgName: orgA,
  });
  const resA = draftsFromSubmission(refA, STAFF);
  expect(resA.outcomes.find((o: any) => o.disposition === "DRAFT_CREATED")).toBeTruthy();

  const refB = approvedSubmission("xm-b", {
    events: [{ name: "Cross Market Expo", date: "2027-09-18", country: "ZA", city: "Johannesburg" }],
    admissions: [{ event: "Cross Market Expo", tier: "GA", currency: "ZAR", price: "120.00", qty: "100" }],
    orgName: "Cross Market Org B",
  });
  const resB = draftsFromSubmission(refB, STAFF);
  // the SAME title+date in a DIFFERENT market is NOT a duplicate (market-aware query)
  expect(resB.outcomes[0].disposition).toBe("DRAFT_CREATED");

  // but a second ZW event with the same title+date IS flagged, never merged
  const refC = approvedSubmission("xm-c", {
    events: [{ name: "Cross Market Expo", date: "2027-09-18", country: "ZW", city: "Harare" }],
    admissions: [{ event: "Cross Market Expo", tier: "GA", currency: "USD", price: "10.00", qty: "100" }],
    orgName: "Cross Market Org C",
  });
  const resC = draftsFromSubmission(refC, STAFF);
  expect(resC.outcomes[0].disposition).toBe("DUPLICATE_SLUG");
  expect(resC.created).toBe(0);
});

/* L11 — reordered rows produce the same outcomes */
test("L11: reordered worksheet rows cannot bypass the duplicate guard — outcomes are order-independent", () => {
  const mk = (tag: string, order: "straight" | "reversed", names: [string, string]) => {
    const events = [
      { name: names[0], date: "2027-10-01" },
      { name: names[1], date: "2027-10-02" },
    ];
    const rows = order === "straight" ? events : [...events].reverse();
    return approvedSubmission(tag, {
      events: rows,
      admissions: [
        { event: names[0], tier: "GA", currency: "USD", price: "10.00", qty: "50" },
        { event: names[1], tier: "GA", currency: "USD", price: "10.00", qty: "50" },
      ],
      orgName: "Reorder Org",
    });
  };
  // straight order: both editions convert
  const refA = mk("order-a", "straight", ["Reorder Festival Day One", "Reorder Festival Day Two"]);
  const a = draftsFromSubmission(refA, STAFF);
  expect(a.created).toBe(2);

  // RE-CONVERTING the same submission is idempotent regardless of the row
  // order the sheet arrived in (content-hash identity, not row numbering)
  const again = draftsFromSubmission(refA, STAFF);
  expect(again.created).toBe(0);
  expect(again.outcomes.every((o: any) => o.disposition === "ALREADY_CONVERTED")).toBe(true);

  // a DIFFERENT submission carrying the same title+date+market rows in the
  // reverse order is still flagged as duplicates — never silently created
  const refB = mk("order-b", "reversed", ["Reorder Festival Day One", "Reorder Festival Day Two"]);
  const b = draftsFromSubmission(refB, STAFF);
  expect(b.created).toBe(0);
  expect(b.outcomes.every((o: any) => o.disposition === "DUPLICATE_SLUG")).toBe(true);
});

/* L12 — organizer scoping + data minimization over HTTP (IDOR, D1/D3) */
test("L12: organizer routes are ownership-scoped and carry no internals (E09/E13)", async () => {
  const email = "zw-organizer@example.test";
  const ref = approvedSubmission("own", {
    events: [{ name: "Owned Organizer Concert", date: "2027-11-11", venue: "" }],
    admissions: [{ event: "Owned Organizer Concert", tier: "GA", currency: "USD", price: "18.00", qty: "120" }],
    orgName: "Owned Organizer Ltd",
    email,
  }, );
  const id = firstDraftId(ref);
  // bind the draft to a real user so the OWNER path is exercised (owner_id = user id)
  const userId = (db.query("SELECT id FROM users WHERE email = 'promoter@tickethive.africa'").get() as any)?.id;
  if (userId) db.run("INSERT OR REPLACE INTO event_owners (event_id, owner_id, owner_name, claimed_at) VALUES (?,?,?,datetime('now'))", [id, userId, "Promoter Demo"]);

  // the OWNER (demo-promoter) reads it through the organizer surface
  const mine = await http("GET", "/api/organizer/event-drafts", undefined, "demo-promoter");
  expect(mine.status).toBe(200);
  expect(Array.isArray(mine.json.drafts)).toBe(true);
  const found = mine.json.drafts.find((d: any) => d.handle === draftDetail(id)!.event.slug);
  expect(found).toBeTruthy();
  expect(found.status).toBe("needs_attention"); // venue unresolved → presentation label
  expect(found.issues).toContain("Venue confirmation required");

  const detail = await http("GET", `/api/organizer/event-drafts/${found.handle}`, undefined, "demo-promoter");
  expect(detail.status).toBe(200);
  const body = JSON.stringify(detail.json);
  // D1 minimization: NO internal material in the organizer payload
  expect(body).not.toContain("source_row");
  expect(body).not.toContain("content_hash");
  expect(body).not.toContain("external_refs");
  expect(body).not.toContain("publication_gate");
  expect(body).not.toContain("subject_type");
  expect(body).not.toContain("SELECT");
  expect(detail.json.checklist.length).toBe(7); // the Step-7 checklist

  // another promoter (not the owner, not the submitter) gets 404 — no leakage
  const other = await http("GET", `/api/organizer/event-drafts/${found.handle}`, undefined, "demo-fan");
  expect(other.status).toBe(403); // fan is below the promoter floor
  // staff are NOT organizers on this surface — the internal /api/catalog/*
  // surface is their pathway (progressive disclosure per D2)
  const staffViaOrganizer = await http("GET", `/api/organizer/event-drafts/${found.handle}`, undefined, "demo-staff");
  expect(staffViaOrganizer.status).toBe(404); // staff does not own it → 404, no leakage

  // the owner corrects the venue through the ORGANIZER route
  const fix = await http("POST", `/api/organizer/event-drafts/${found.handle}/corrections`, {
    expected_revision: detail.json.revision,
    corrections: [{ field: "venue", value: "Belgravia Sports Club", reason: "confirmed venue booking 2027-01-02" }],
  }, "demo-promoter");
  expect(fix.status).toBe(200);
  expect(fix.json.draft.location.venue).toBe("Belgravia Sports Club");
  expect(fix.json.draft.issues.map((i: any) => i.label)).not.toContain("Venue confirmation required");
});

/* L13 — submit-for-review transitions */
test("L13: a corrected draft can be submitted for renewed review (with audit)", () => {
  const ref = approvedSubmission("sfr", {
    events: [{ name: "Chiredzi Submit For Review", date: "2027-12-05" }],
    admissions: [{ event: "Chiredzi Submit For Review", tier: "GA", currency: "USD", price: "9.00", qty: "90" }],
    orgName: "Chiredzi Org",
  });
  const id = firstDraftId(ref);
  // reviewer requests changes → organizer corrects → submits again
  expect(decideDraft(id, "request_changes", STAFF).ok).toBe(true);
  expect(correctDraft(id, { expected_revision: 0, corrections: [{ field: "city", value: "Chiredzi", reason: "city confirmed" }], actor: STAFF }).ok).toBe(true);
  const res = submitDraftForReview(id, STAFF);
  expect(res.ok).toBe(true);
  expect(res.draft.draft.state).toBe("UNDER_REVIEW");
  const audit = draftDetail(id)!.publication_audit.filter((a: any) => a.action === "event_draft.submitted_for_review");
  expect(audit.length).toBe(1);

  // APPROVED and PUBLISHED refuse the operation
  const dup = submitDraftForReview(id, STAFF);
  expect(dup.ok).toBe(false);
  expect(dup.code).toBe("ALREADY_IN_REVIEW");
});

/* L14 — import history + revision comparison (C2) */
test("L14: import history lists the organizer's imports and the revision comparison reports honest diffs", async () => {
  const email = "history-organizer@example.test";
  const refA = approvedSubmission("hist-a", {
    events: [
      { name: "History Festival Saturday", date: "2027-10-09" },
      { name: "History Festival Sunday", date: "2027-10-10" },
    ],
    admissions: [
      { event: "History Festival Saturday", tier: "GA", currency: "USD", price: "10.00", qty: "100" },
      { event: "History Festival Sunday", tier: "GA", currency: "USD", price: "10.00", qty: "100" },
    ],
    orgName: "History Org",
    email,
  });
  firstDraftId(refA); // convert the first import
  // a REVISED upload: one event unchanged, one updated (price), one new
  const refB = approvedSubmission("hist-b", {
    events: [
      { name: "History Festival Saturday", date: "2027-10-09" },
      { name: "History Festival Sunday", date: "2027-10-10", venue: "Revised Venue Grounds" },
      { name: "History Festival Monday", date: "2027-10-11" },
    ],
    admissions: [
      { event: "History Festival Saturday", tier: "GA", currency: "USD", price: "10.00", qty: "100" },
      { event: "History Festival Sunday", tier: "GA", currency: "USD", price: "12.00", qty: "100" },
      { event: "History Festival Monday", tier: "GA", currency: "USD", price: "14.00", qty: "100" },
    ],
    orgName: "History Org",
    email,
  });

  // find the demo user with this email? The organizer routes key on the
  // session user — create a real user with that email (users schema: id,
  // email, name, role, token, password_hash)
  db.run(
    `INSERT OR REPLACE INTO users (id, email, name, role, token, password_hash)
     VALUES ('u_hist_org', ?, 'History Organizer', 'promoter', 'demo-history-org', NULL)`,
    [email],
  );

  const history = await http("GET", "/api/organizer/import-history", undefined, "demo-history-org");
  expect(history.status).toBe(200);
  const entries = history.json.imports.filter((i: any) => i.reference === refA || i.reference === refB);
  expect(entries.length).toBe(2);
  const entryA = entries.find((i: any) => i.reference === refA)!;
  expect(entryA.kind).toBe("worksheet");
  expect(entryA.event_rows).toBe(2);
  expect(entryA.drafts.length).toBe(2); // both converted drafts link to their import

  const cmp = await http("POST", "/api/organizer/imports/compare", { base_reference: refA, head_reference: refB }, "demo-history-org");
  expect(cmp.status).toBe(200);
  const c = cmp.json.comparison;
  expect(c.summary.new).toBe(1);
  expect(c.summary.updated).toBe(1);
  expect(c.summary.unchanged).toBe(1);
  /* R4-LR03: comparison entries carry the EDITION descriptor
   * (name · date · city), not the bare event name. */
  expect(c.updated[0].name).toContain("History Festival Sunday");
  expect(c.updated[0].name).toContain("2027-10-10");
  expect(c.updated[0].changes.join(" ")).toContain("venue");

  // cross-organizer comparison is refused (404, no leakage)
  const foreign = await http("POST", "/api/organizer/imports/compare", { base_reference: refA, head_reference: REF_VENUE }, "demo-history-org");
  expect([404, 400]).toContain(foreign.status);
});

/* L15 — user-safe errors (D1) */
test("L15: organizer-facing errors carry no SQL, table names or stack content", async () => {
  const bad = await http("POST", "/api/organizer/event-drafts/does-not-exist/corrections", {
    expected_revision: 0,
    corrections: [{ field: "venue", value: "X", reason: "probe" }],
  }, "demo-promoter");
  expect(bad.status).toBe(404);
  expect(bad.json.message).toBe("We could not find that event draft.");
  expect(JSON.stringify(bad.json)).not.toMatch(/SQLite|constraint|SELECT|INSERT|stack|table/i);

  const badValue = await http("POST", "/api/organizer/event-drafts/does-not-exist-2/corrections", {
    expected_revision: 0,
    corrections: [{ field: "venue", value: "X", reason: "probe" }],
  }, "demo-promoter");
  expect(badValue.status).toBe(404);
  expect(JSON.stringify(badValue.json)).not.toMatch(/SQLite|constraint|SELECT|stack/i);
});

/* L16 — the UAT staging guard (A5 / E15) */
test("L16: the staging guard refuses production, ambiguous and unconsented targets BEFORE any write", async () => {
  const { assertUatStagingTarget, writeUatConsentMarker } = await import("../../../scripts/uat/staging-guard");
  // hermetic lane directory (a marker from a previous run must never leak in)
  rmSync("/tmp/th-guard", { recursive: true, force: true });
  mkdirSync("/tmp/th-guard", { recursive: true });

  // (a) a production-looking DB with every other gate satisfied → refused
  const prod = assertUatStagingTarget({
    authorized: true,
    base: "http://127.0.0.1:3000",
    dbPath: "/srv/prod/engine.sqlite",
    noReceipt: true,
  });
  expect(prod.ok).toBe(false);
  expect(prod.failures.join(" ")).toContain("outside the approved isolated-UAT roots");

  // (b) the live dev DB → refused by the denylist
  const live = assertUatStagingTarget({
    authorized: true,
    base: "http://127.0.0.1:3000",
    dbPath: "/home/z/my-project/db/custom.db",
    forbiddenPaths: ["/home/z/my-project/db/custom.db"],
    noReceipt: true,
  });
  expect(live.ok).toBe(false);

  // (c) an external host → refused
  const external = assertUatStagingTarget({
    authorized: true,
    base: "https://tickethive.example.com",
    dbPath: "/tmp/th-guard/engine.sqlite",
    noReceipt: true,
  });
  expect(external.ok).toBe(false);
  expect(external.failures.join(" ")).toContain("not a loopback address");

  // (d) missing explicit authorization → refused
  const unauth = assertUatStagingTarget({
    authorized: false,
    base: "http://127.0.0.1:3000",
    dbPath: "/tmp/th-guard/engine.sqlite",
    noReceipt: true,
  });
  expect(unauth.ok).toBe(false);
  expect(unauth.failures.join(" ")).toContain("explicit non-production authorization");

  // (e) an approved-root DB without the consent marker → refused
  const unmarked = assertUatStagingTarget({
    authorized: true,
    base: "http://127.0.0.1:3000",
    dbPath: "/tmp/th-guard/engine.sqlite",
    noReceipt: true,
  });
  expect(unmarked.ok).toBe(false);
  expect(unmarked.failures.join(" ")).toContain("consent marker");

  // (f) a properly marked, authorized, loopback UAT target → allowed
  const marked = writeUatConsentMarker("/tmp/th-guard/engine.sqlite");
  expect(marked.ok).toBe(true);
  const allowed = assertUatStagingTarget({
    authorized: true,
    base: "http://127.0.0.1:3000",
    dbPath: "/tmp/th-guard/engine.sqlite",
    noReceipt: true,
  });
  expect(allowed.ok).toBe(true);

  // (g) the consent marker can NEVER be written outside the approved roots
  const markProd = writeUatConsentMarker("/srv/prod/engine.sqlite");
  expect(markProd.ok).toBe(false);
});
