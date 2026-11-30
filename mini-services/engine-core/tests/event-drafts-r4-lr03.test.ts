/**
 * TH-WORKSHEET-EVENTS-01-R4-LR03 corrective-closeout battery — the two
 * functional defects from the independent exact-head review of c9ee01e.
 *
 *  M1  DEFECT 1 (engine side): the COMPLETE organizer upload pathway —
 *      create → GENUINE server-side email verification (the code lives
 *      ONLY in the delivered message, never in any API response) →
 *      durable spreadsheet bind → submission into the EXISTING review
 *      workflow, where the submission lands in the staff review queue.
 *      Submission without verification is refused (428) and nothing
 *      enters the queue.
 *  M2  DEFECT 2: recurring-edition identity in the revision comparison —
 *      events are keyed by name + start date + market (country), the same
 *      identity the conversion path uses, so every date and every market
 *      of a recurring event stays a distinct comparison unit. Keying by
 *      event name alone collapsed same-name editions into one map slot
 *      and misreported tours/fixture lists as updates/removals.
 *
 * Hermetic harness (same pattern as the R4/LR02 batteries): fresh DB via
 * ENGINE_DB_PATH, isolated port, isolated mail outbox.
 */
import { rmSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test, expect, beforeAll } from "bun:test";
import * as XLSX from "xlsx";

/* Env FIRST, imports AFTER (same hermetic discipline as the R4 battery). */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-event-drafts-r4-lr03.db";
process.env.TH_PORT = process.env.TH_PORT ?? process.env.ENGINE_PORT ?? "3039";
process.env.ENGINE_PORT = process.env.TH_PORT;
process.env.ENGINE_DEMO_TOKENS = "1";
process.env.TH_SUBMISSION_MAIL_MODE = "local-dev";
process.env.TH_MAIL_OUTBOX_DIR = "/tmp/tht-event-drafts-r4-lr03-outbox";
rmSync(process.env.ENGINE_DB_PATH, { force: true });
rmSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true, force: true });
mkdirSync(process.env.TH_MAIL_OUTBOX_DIR, { recursive: true });

await import("../src/index");

const { db } = await import("../src/db");
const {
  createDraft, verifyEmail, setSpreadsheet, submitDraft,
} = await import("../src/submissions/store");

const BASE = `http://localhost:${process.env.ENGINE_PORT}`;
const OUTBOX = process.env.TH_MAIL_OUTBOX_DIR!;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const http = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: res.status, json };
};

/** The verification code for a reference, read from the local-dev outbox —
 * the intended mailbox in this rig. Proves the code was DELIVERED
 * server-side rather than handed to the caller. */
function outboxCodeFor(reference: string): { code: string; eml: string } | null {
  const files = readdirSync(OUTBOX).filter((f) => f.startsWith(`${reference}-`) && f.endsWith(".eml"));
  if (files.length === 0) return null;
  const eml = readFileSync(`${OUTBOX}/${files[files.length - 1]}`, "utf8");
  const m = eml.match(/enter this verification code:\s*\r?\n\s*\r?\n\s+(\S+)/);
  return m ? { code: m[1], eml } : null;
}

/** Build a genuine organizer-template workbook (.xlsx bytes) — the same
 * sheet vocabulary the public template uses. */
function organizerWorkbook(events: {
  name: string; date: string; venue?: string; city?: string; country?: string; organizer: string;
}[], admissions: { event: string; tier: string; currency: string; price: string; qty: string }[]): Buffer {
  const wb = XLSX.utils.book_new();
  const eventsAoa: (string | null)[][] = [[
    "event_name*", "series_name", "start_date*", "start_time", "end_date", "timezone*",
    "city*", "country*", "venue_name*", "category", "genre", "admission_kind",
    "expected_capacity", "organizer_name", "public_url", "evidence_url",
    "artwork_url", "rights_confirmation*", "notes",
  ]];
  for (const e of events) {
    eventsAoa.push([
      e.name, "", e.date, "19:00", "", "Africa/Harare",
      e.city ?? "Harare", e.country ?? "ZW", e.venue ?? "Kwekwe Amphitheatre", "music", "", "paid",
      "800", e.organizer, "https://fictional.example/e", "https://fictional.example/e",
      "", "yes", "",
    ]);
  }
  const admissionsAoa: (string | null)[][] = [["event_name*", "tier_name*", "currency*", "price*", "quantity*", "description"]];
  for (const a of admissions) admissionsAoa.push([a.event, a.tier, a.currency, a.price, a.qty, ""]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(eventsAoa), "Events");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(admissionsAoa), "Admissions");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** An owned, SUBMITTED worksheet submission with hand-built rows (the
 * same in-process pattern the LR02 battery uses) — for the comparison
 * route, which reads the durably stored spreadsheet state. The org name
 * is CONSTANT across calls so "identical edition" fixtures stay identical
 * (only the rows themselves differ). */
function worksheetSubmission(tag: string, email: string, eventRows: {
  name: string; date: string; city?: string; country?: string; venue?: string; errors?: { field: string; message: string }[];
}[]): string {
  db.run("DELETE FROM submission_rate_windows");
  const org = "LR03 Tour Org";
  const created = createDraft({
    path: "promoter_tour",
    submitter_name: "LR03 Tour Organizer",
    submitter_email: email,
    payload: {
      contact: { name: "LR03 Tour Organizer", email },
      /* tagged org name keeps the submission content-hash distinct per
       * upload (the active-duplicate guard) — the ROW data below stays
       * constant so identical editions compare identical */
      organization: { name: `${org} (${tag})`, kind: "promoter", city: "Harare", country: "ZW" },
      event: { series_name: `LR03 Tour Series ${tag}` },
      mediaLegal: { rights_confirmation: true },
      review: { confirm_accuracy: true, confirm_terms: true },
    },
    ip: "127.0.0.1",
    user_agent: "r4-lr03-battery",
  });
  verifyEmail(created.reference, created.verify_token);
  const rows: any[] = eventRows.map((e, i) => ({
    row_number: i + 1,
    sheet: "Events",
    errors: e.errors ?? [],
    warnings: [],
    data: {
      event_name: e.name, start_date: e.date, start_time: "19:00", timezone: "Africa/Harare",
      city: e.city ?? "Harare", country: e.country ?? "ZW", venue_name: e.venue ?? "Kwekwe Amphitheatre",
      category: "music", admission_kind: "paid", organizer_name: org, rights_confirmation: "yes",
    },
  }));
  setSpreadsheet(created.reference, created.manage_token, {
    filename: `lr03-${tag}.xlsx`,
    source_sha256: createHash("sha256").update(tag).digest("hex"),
    rows,
    summary: { sheets_read: ["Events"], rows_read: rows.length, rows_valid: rows.length, rows_with_errors: 0, duplicates: 0, currencies: ["USD"], timezones: ["Africa/Harare"] },
  });
  submitDraft(created.reference, created.manage_token);
  return created.reference;
}

/* ================================================================== */
/* M1 — the complete upload → verification → submission → review-queue  */
/* pathway over the real HTTP surface                                   */
/* ================================================================== */

test("M1: upload → genuine email verification → submission → the staff review queue (the corrected pathway)", async () => {
  const email = "genuine-organizer@example.test";
  const events = [
    { name: "Gweru Arts Gala Friday", date: "2027-09-03", organizer: "Gweru Arts Trust" },
    { name: "Gweru Arts Gala Saturday", date: "2027-09-04", organizer: "Gweru Arts Trust" },
  ];
  const admissions = [
    { event: "Gweru Arts Gala Friday", tier: "General", currency: "USD", price: "20.00", qty: "400" },
    { event: "Gweru Arts Gala Saturday", tier: "General", currency: "USD", price: "20.00", qty: "400" },
  ];
  const workbookBytes = organizerWorkbook(events, admissions);

  /* (1) preview upload (anonymous, nothing persisted) */
  const preview = await http("POST", "/api/submissions/upload", {
    filename: "gweru-gala.xlsx",
    content_base64: workbookBytes.toString("base64"),
  });
  expect(preview.status).toBe(200);
  expect(preview.json.ok).toBe(true);
  expect(preview.json.summary.rows_valid).toBeGreaterThanOrEqual(4);

  /* (2) create the submission — the verification code is delivered
   * SERVER-SIDE; the response must not carry it anywhere. */
  const created = await http("POST", "/api/submissions", {
    path: "promoter_tour",
    submitter_name: "Genuine Organizer",
    submitter_email: email,
  });
  expect(created.status).toBe(201);
  const ref = created.json.reference as string;
  const manage = created.json.manage_token as string;
  expect(ref).toBeTruthy();
  expect(manage).toBeTruthy();
  expect(created.json.verification?.delivery).toBeTruthy();
  expect(created.json.verification?.expires_at).toBeTruthy();
  const delivered = outboxCodeFor(ref);
  expect(delivered).not.toBeNull();
  const deliveredCode = delivered!.code;
  expect(deliveredCode.length).toBeGreaterThanOrEqual(16);
  /* the delivered message is addressed to the submitter's real address and
   * never to a fabricated placeholder */
  expect(delivered!.eml).toContain(`To: <${email}>`);
  expect(delivered!.eml).not.toMatch(/staging\.invalid/i);
  /* the code itself never rides the create response */
  expect(JSON.stringify(created.json)).not.toContain(deliveredCode);

  /* (3) bind the workbook durably (manage token) */
  const bound = await http("POST", `/api/submissions/${encodeURIComponent(ref)}/spreadsheet`, {
    filename: "gweru-gala.xlsx",
    content_base64: workbookBytes.toString("base64"),
  }, manage);
  expect(bound.status).toBe(201);
  expect(bound.json.persisted).toBe(true);
  expect(bound.json.spreadsheet.ok).toBe(true);

  /* (4) submission WITHOUT verification is refused (428) and nothing
   * enters the review workflow — the gate the old UI bypassed by never
   * submitting at all. */
  const early = await http("POST", `/api/submissions/${encodeURIComponent(ref)}/submit`, {}, manage);
  expect(early.status).toBe(428);
  expect(early.json.error).toBe("EMAIL_NOT_VERIFIED");
  const earlyRow = db.query("SELECT status, submitted_at, email_verified_at FROM public_submissions WHERE reference = ?").get(ref) as any;
  expect(earlyRow.status).toBe("DRAFT");
  expect(earlyRow.submitted_at).toBeNull();
  expect(earlyRow.email_verified_at).toBeNull();

  /* (5) a wrong code is refused */
  const wrong = await http("POST", `/api/submissions/${encodeURIComponent(ref)}/verify`, { token: "not-the-code-at-all" });
  expect(wrong.status).toBe(403);

  /* (6) the code FROM THE EMAIL verifies the address */
  const verified = await http("POST", `/api/submissions/${encodeURIComponent(ref)}/verify`, { token: deliveredCode });
  expect(verified.status).toBe(200);
  expect(verified.json.verified).toBe(true);

  /* (7) save the submission details the review workflow requires —
   * exactly what the corrected UI assembles from the organizer's own
   * inputs (no fabricated blocks) */
  const saved = await http("POST", `/api/submissions/${encodeURIComponent(ref)}/save`, {
    payload: {
      contact: { name: "Genuine Organizer", email },
      organization: { name: "Gweru Arts Trust", kind: "promoter", city: "Harare", country: "ZW" },
      event: { series_name: "gweru-gala" },
      mediaLegal: { rights_confirmation: true },
      review: { confirm_accuracy: true, confirm_terms: true },
    },
  }, manage);
  expect(saved.status).toBe(200);

  /* (8) SUBMIT — the step the old code never performed. The submission
   * runs SUBMITTED → VALIDATING → UNDER_REVIEW and lands in the queue. */
  const submitted = await http("POST", `/api/submissions/${encodeURIComponent(ref)}/submit`, {}, manage);
  expect(submitted.status).toBe(200);
  expect(submitted.json.status).toBe("UNDER_REVIEW");
  const chain = (submitted.json.events as { to_status: string }[]).map((e) => e.to_status);
  expect(chain).toContain("SUBMITTED");
  expect(chain).toContain("VALIDATING");
  expect(chain).toContain("UNDER_REVIEW");

  /* (9) the submission is IN the staff review queue, with the attached
   * workbook visible to the reviewer */
  const queue = await http("GET", "/api/catalog/submissions?status=UNDER_REVIEW", undefined, "demo-admin");
  expect(queue.status).toBe(200);
  const queued = (queue.json.submissions as any[]).find((s) => s.reference === ref);
  expect(queued).toBeTruthy();
  expect(queued.email_verified_at).toBeTruthy();
  expect(queued.submitter_email).toBe(email);
  const detail = await http("GET", `/api/catalog/submissions/${encodeURIComponent(ref)}`, undefined, "demo-admin");
  expect(detail.status).toBe(200);
  expect(detail.json.submission.spreadsheet?.filename).toBe("gweru-gala.xlsx");
  expect(detail.json.submission.spreadsheet?.source_sha256).toBeTruthy();

  /* (10) the single-use verification token is consumed and the stored
   * email is exactly the organizer's address */
  const finalRow = db.query("SELECT submitter_email, verify_token_hash, email_verified_at FROM public_submissions WHERE reference = ?").get(ref) as any;
  expect(finalRow.submitter_email).toBe(email);
  expect(finalRow.verify_token_hash).toBeNull();
  expect(finalRow.email_verified_at).toBeTruthy();
});

/* ================================================================== */
/* M2 — recurring-edition identity in the revision comparison            */
/* ================================================================== */

test("M2: the revision comparison keeps every date and market of a recurring event distinct", async () => {
  const email = "tour-organizer@example.test";
  db.run(
    `INSERT OR REPLACE INTO users (id, email, name, role, token, password_hash)
     VALUES ('u_tour_org', ?, 'Tour Organizer', 'promoter', 'demo-tour-org', NULL)`,
    [email],
  );

  const TOUR = "Kwekwe Jazz Nights"; // one recurring name across every edition
  const baseRef = worksheetSubmission("tour-base", email, [
    { name: TOUR, date: "2027-03-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },
    { name: TOUR, date: "2027-04-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },
    { name: TOUR, date: "2027-05-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },
    { name: TOUR, date: "2027-03-05", city: "Johannesburg", country: "ZA", venue: "Johannesburg Jazz Club" },
  ]);
  const headRef = worksheetSubmission("tour-head", email, [
    { name: TOUR, date: "2027-03-05", city: "Harare", country: "ZW", venue: "Kwekwe Civic Centre" },   // venue updated
    { name: TOUR, date: "2027-04-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },   // identical
    // 2027-05-05 dropped from the head upload
    { name: TOUR, date: "2027-06-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },   // new edition
    { name: TOUR, date: "2027-03-05", city: "Johannesburg", country: "ZA", venue: "JHB Jazz Loft" },   // SAME name+date, other market, distinct change
    { name: TOUR, date: "2027-07-05", city: "Harare", country: "ZW", errors: [{ field: "start_date", message: "required" }] }, // broken row
  ]);

  const cmp = await http("POST", "/api/organizer/imports/compare", { base_reference: baseRef, head_reference: headRef }, "demo-tour-org");
  expect(cmp.status).toBe(200);
  const c = cmp.json.comparison;

  /* With the OLD name-only keying every edition of this tour collapsed
   * into a single map slot (base: the last row; head: the broken row) and
   * the comparison reported nothing but needs-review. Edition identity
   * (name + date + market) must report the true picture: */
  expect(c.summary).toEqual({ unchanged: 1, updated: 2, new: 1, needs_review: 1, removed: 1 });

  /* the two same-name/same-date editions in DIFFERENT markets both
   * survived as distinct comparison units — each with its own change */
  const updatedNames: string[] = c.updated.map((u: any) => u.name);
  expect(updatedNames.some((n) => n.includes(TOUR) && n.includes("2027-03-05") && n.includes("Harare"))).toBe(true);
  expect(updatedNames.some((n) => n.includes(TOUR) && n.includes("2027-03-05") && n.includes("Johannesburg"))).toBe(true);
  /* edition descriptors carry date + city so same-name editions stay
   * tellable apart in the UI */
  for (const n of [...c.new_names, ...c.removed_names, ...c.needs_review_names] as string[]) {
    expect(n).toContain(TOUR);
    expect(/\d{4}-\d{2}-\d{2}/.test(n)).toBe(true);
  }
  expect((c.new_names as string[]).some((n) => n.includes("2027-06-05"))).toBe(true);
  expect((c.removed_names as string[]).some((n) => n.includes("2027-05-05"))).toBe(true);
  expect((c.needs_review_names as string[]).some((n) => n.includes("2027-07-05"))).toBe(true);

  /* the updated diffs are the field changes of the RIGHT editions */
  const harareEdition = c.updated.find((u: any) => u.name.includes("Harare"));
  expect(harareEdition.changes.join(" ")).toContain("Kwekwe Civic Centre");
  const jhbEdition = c.updated.find((u: any) => u.name.includes("Johannesburg"));
  expect(jhbEdition.changes.join(" ")).toContain("JHB Jazz Loft");

  /* order independence: the same rows in reverse order compare identically */
  const headRefReversed = worksheetSubmission("tour-head-rev", email, [
    { name: TOUR, date: "2027-07-05", city: "Harare", country: "ZW", errors: [{ field: "start_date", message: "required" }] },
    { name: TOUR, date: "2027-03-05", city: "Johannesburg", country: "ZA", venue: "JHB Jazz Loft" },
    { name: TOUR, date: "2027-06-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },
    { name: TOUR, date: "2027-04-05", city: "Harare", country: "ZW", venue: "Kwekwe Amphitheatre" },
    { name: TOUR, date: "2027-03-05", city: "Harare", country: "ZW", venue: "Kwekwe Civic Centre" },
  ]);
  const cmp2 = await http("POST", "/api/organizer/imports/compare", { base_reference: baseRef, head_reference: headRefReversed }, "demo-tour-org");
  expect(cmp2.status).toBe(200);
  expect(cmp2.json.comparison.summary).toEqual(c.summary);
});

/* ------------------------------------------------------------------ */
/* The LR02 battery's core guarantees stay green at the corrected head  */
/* (spot re-assertions: the correction pathway and the organizer       */
/* surface are untouched by this round's changes).                     */
/* ------------------------------------------------------------------ */

test("M3: the organizer import-history still scopes to the owner and the corrected L14 pathway still passes", async () => {
  const email = "history-owner-lr03@example.test";
  db.run(
    `INSERT OR REPLACE INTO users (id, email, name, role, token, password_hash)
     VALUES ('u_hist_lr03', ?, 'History Owner LR03', 'promoter', 'demo-hist-lr03', NULL)`,
    [email],
  );
  const refA = worksheetSubmission("hist-lr03-a", email, [
    { name: "Chinhoyi Choir Concert", date: "2027-10-09", city: "Chinhoyi", country: "ZW" },
  ]);
  const refB = worksheetSubmission("hist-lr03-b", email, [
    { name: "Chinhoyi Choir Concert", date: "2027-10-09", city: "Chinhoyi", country: "ZW", venue: "Chinhoyi Town Hall" },
    { name: "Chinhoyi Choir Concert", date: "2027-10-10", city: "Chinhoyi", country: "ZW" },
  ]);

  const history = await http("GET", "/api/organizer/import-history", undefined, "demo-hist-lr03");
  expect(history.status).toBe(200);
  const refs = (history.json.imports as any[]).map((i) => i.reference);
  expect(refs).toContain(refA);
  expect(refs).toContain(refB);

  /* same-name different-date editions stay distinct in history counts */
  const entryB = (history.json.imports as any[]).find((i) => i.reference === refB);
  expect(entryB.event_rows).toBe(2);

  const cmp = await http("POST", "/api/organizer/imports/compare", { base_reference: refA, head_reference: refB }, "demo-hist-lr03");
  expect(cmp.status).toBe(200);
  expect(cmp.json.comparison.summary.new).toBe(1);
  expect(cmp.json.comparison.summary.updated).toBe(1);

  /* another promoter cannot compare or even see these uploads (IDOR → 404) */
  const foreign = await http("POST", "/api/organizer/imports/compare", { base_reference: refA, head_reference: refB }, "demo-promoter");
  expect(foreign.status).toBe(404);
});
