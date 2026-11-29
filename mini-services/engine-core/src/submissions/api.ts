/**
 * TicketHive engine-core — submissions API: public submission routes +
 * the reviewer (BOH) surface. TH-CATALOG-INGEST-UX-01.
 *
 * PUBLIC ROUTES (/api/submissions/*) — anonymous by design, secured in the
 * handlers themselves (rate limits, manage-token possession, verification
 * tokens). The Next proxy forwards Authorization so the submitter's bearer
 * reaches us. /api/submissions/* is NOT under the /api/catalog default-deny
 * prefix, so the RBAC matrix passes it open exactly like /api/events —
 * every sensitive action re-authenticates via the hashed manage token.
 *
 * REVIEWER ROUTES (/api/catalog/submissions/*) — default-deny prefix, with
 * explicit REQUIRED_ROLE grants added in auth.ts (reads staff, transitions
 * staff with admin-only targets enforced in the handler, linkage admin).
 *
 * CONTRACT: response shapes mirror src/lib/submission-client.ts exactly.
 */
import * as XLSX from "xlsx";
import { createHash } from "node:crypto";
import { resolveClientIp } from "../client-ip";
import { MAIL_MODE, MailError, deliverVerificationEmail, outboxForSubmission } from "./mail";
import {
  SubmissionError,
  SUBMISSION_PATHS,
  addAttachment,
  attachmentBytes,
  auditFeed,
  consumeUploadRate,
  createDraft,
  linkIdentities,
  resendVerification,
  reviewDetail,
  reviewList,
  reviewerTransition,
  saveDraft,
  setSpreadsheet,
  submitDraft,
  submitterView,
  verifyEmail,
  withdraw,
  normalizeCurrency,
  normalizeDateCell,
  LIMITS,
  TIMEZONES,
  CURRENCIES,
  ensureSubmissionBootstrap,
} from "./store";

interface Ctx {
  url: URL;
  req: Request;
  body: any;
  user: any;
  routeKey: string;
  params: Record<string, string>;
  /** Socket address the server observed for THIS request (Bun server.requestIP), or null. */
  remoteAddr: string | null;
}

export interface SubmissionRoute {
  method: "GET" | "POST";
  path: string;
  handler: (ctx: Ctx) => Response;
}

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

const err = (code: string, message: string, status: number, extra?: Record<string, unknown>): Response =>
  json({ error: code, message, ...(extra ?? {}) }, status);

function guard(fn: () => Response): Response {
  try {
    return fn();
  } catch (e) {
    if (e instanceof SubmissionError) return err(e.code, e.message, e.status, e.extra);
    console.error("[submissions] handler failure:", e);
    return err("INTERNAL", "unexpected server error", 500);
  }
}

const bearer = (req: Request): string | null => {
  const h = req.headers.get("authorization") ?? "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : null;
};

/** LR03 §3 rate-limiting repair: identity ONLY via trusted-proxy config
 * (TH_TRUSTED_PROXY_DEPTH) or the server-observed socket address. Arbitrary
 * caller-supplied X-Forwarded-For values are never consulted at depth 0. */
const clientIp = (req: Request, remoteAddr: string | null): string =>
  resolveClientIp(req, remoteAddr);

/* ================================================================== */
/* The public spreadsheet template (Section 4)                           */
/* ================================================================== */

const TEMPLATE_EVENTS_COLS = [
  "event_name*", "series_name", "start_date*", "start_time", "end_date", "timezone*",
  "city*", "country*", "venue_name*", "category", "genre", "admission_kind",
  "expected_capacity", "organizer_name", "public_url", "evidence_url",
  "artwork_url", "rights_confirmation*", "notes",
] as const;

const TEMPLATE_ADMISSIONS_COLS = [
  "event_name*", "tier_name*", "currency*", "price*", "quantity*", "description",
] as const;

const TEMPLATE_VENUES_COLS = [
  "venue_name*", "city*", "country*", "address", "capacity", "website", "notes",
] as const;

const TEMPLATE_ORGANIZATIONS_COLS = [
  "organizer_name*", "organizer_kind", "city", "country", "website",
  "public_email", "public_phone", "source_url",
] as const;

const TEMPLATE_CONTACTS_COLS = [
  "organizer_name*", "contact_name*", "email*", "phone", "role", "public_source_url",
] as const;

export function buildTemplateXlsx(): Buffer {
  const wb = XLSX.utils.book_new();

  const readMe: string[][] = [
    ["TicketHive — event submission template"],
    [""],
    ["HOW TO USE THIS FILE"],
    ["1. Fill the Events sheet (one row per event). Required columns are marked * in the header row below each sheet's data columns."],
    ["2. For paid events, fill the Admissions sheet — one row per ticket tier. Match event_name to the Events sheet exactly."],
    ["3. If your venue is new to TicketHive, add it to the Venues sheet."],
    ["4. Add each organizing organization to the Organizations sheet (publicly evidenced details only)."],
    ["5. Add your public contact in the Contacts sheet (publicly evidenced contacts only)."],
    ["6. Save the file and upload it at the TicketHive submission page, or email it to listings@tickethive.africa."],
    [""],
    ["FORMAT RULES (validated on upload — errors are reported per row)"],
    ["Dates: YYYY-MM-DD (2027-03-14). Ambiguous formats (03/04/2027) are rejected, never guessed."],
    ["Times: HH:MM 24-hour, local to the venue's timezone."],
    ["Timezone: IANA zone, e.g. Africa/Harare, Africa/Johannesburg, Europe/London."],
    ["Currency: USD, ZAR, ZiG, KES, NGN or GHS. Prices are MAJOR units (25.00, not 2500 cents)."],
    ["Country: ISO code (ZW, ZA, KE, NG, GH, ...)."],
    ["Category: music, festivals, comedy, sports, faith or arts."],
    ["Admission kind: paid, free_registration or informational."],
    ["Rights confirmation: yes (you have the right to sell tickets for the event) or no."],
    ["Evidence URL: a public page (listing, announcement, organizer site) that supports the event's details."],
    [""],
    ["WHAT WE NEVER ASK FOR (and will not store)"],
    ["Bank account numbers, SWIFT codes, card numbers, PINs or passwords — payouts are onboarded separately, after verification."],
    ["ID photos or passport scans — identity is verified through the review process, not by document upload."],
    ["Private CRM notes, outreach statuses or internal research fields — this template is organizer-facing only."],
    [""],
    ["REVIEW PROCESS"],
    ["Submitted schedules are machine-validated (row rules + cross-sheet references), then reviewed by the TicketHive catalogue team. You will be notified of the outcome."],
    ["Nothing goes on sale until an authorized organizer confirms inventory. This template submits information for review — it does not create listings."],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(readMe), "Read me");

  const headerRow = (cols: readonly string[]) => [...cols];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headerRow(TEMPLATE_EVENTS_COLS)]), "Events");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headerRow(TEMPLATE_ADMISSIONS_COLS)]), "Admissions");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headerRow(TEMPLATE_VENUES_COLS)]), "Venues");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headerRow(TEMPLATE_ORGANIZATIONS_COLS)]), "Organizations");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headerRow(TEMPLATE_CONTACTS_COLS)]), "Contacts");

  const examples: string[][] = [
    ["EXAMPLE ROWS — this sheet is for reference only; it is not read on upload"],
    ["Events:"],
    ["event_name", "series_name", "start_date", "start_time", "end_date", "timezone", "city", "country", "venue_name", "category", "genre", "admission_kind", "expected_capacity", "organizer_name", "public_url", "evidence_url", "artwork_url", "rights_confirmation", "notes"],
    ["Harare Jazz Nights — Example Edition", "Harare Jazz Nights", "2027-04-10", "19:00", "2027-04-10", "Africa/Harare", "Harare", "ZW", "Example Arena", "music", "jazz", "paid", "800", "Example Promotions", "https://example.com", "https://example.com/event", "", "yes", "example row — delete before submitting"],
    ["Admissions:"],
    ["event_name", "tier_name", "currency", "price", "quantity", "description"],
    ["Harare Jazz Nights — Example Edition", "General", "USD", "25.00", "500", "standing"],
    ["Venues:"],
    ["venue_name", "city", "country", "address", "capacity", "website", "notes"],
    ["Example Arena", "Harare", "ZW", "12 Example Street", "1200", "https://example.com", ""],
    ["Organizations:"],
    ["organizer_name", "organizer_kind", "city", "country", "website", "public_email", "public_phone", "source_url"],
    ["Example Promotions", "promoter", "Harare", "ZW", "https://example.com", "bookings@example.com", "+263 77 000 0000", "https://example.com/contact"],
    ["Contacts:"],
    ["organizer_name", "contact_name", "email", "phone", "role", "public_source_url"],
    ["Example Promotions", "Tariro Example", "bookings@example.com", "+263 77 000 0000", "bookings", "https://example.com/contact"],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(examples), "Examples");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/* ================================================================== */
/* The public upload parser (Section 4: validation + row-level errors)   */
/* ================================================================== */

interface ParsedRow {
  row_number: number;
  sheet: string;
  data: Record<string, unknown>;
  errors: { field: string; message: string }[];
  warnings: { field: string; message: string }[];
  duplicate_of?: number;
}

/* TH-WORKSHEET-EVENTS-01-R4: an UNDERSTANDABLE upload interface — when the
 * bytes are a master-catalogue workbook (the staff research vocabulary:
 * "Master events"/"Editions"/… tabs) rather than the organizer template,
 * say so in one clear error instead of drowning the organizer in hundreds
 * of per-row vocabulary errors. The master catalogue is staff intake
 * (/api/catalog/imports/preview); the public path wants the template. */
function looksLikeMasterCatalogue(bytes: Buffer): boolean {
  try {
    const wb = XLSX.read(bytes, { type: "buffer", cellDates: false });
    const names = new Set(wb.SheetNames);
    return names.has("Master events") || names.has("Editions") || names.has("Engine staging");
  } catch {
    return false;
  }
}

const normKey = (k: string) =>
  k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

function sheetRows(wb: XLSX.WorkBook, name: string): Record<string, unknown>[] {
  const ws = wb.Sheets[name];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: false });
}

export function parseSubmissionSpreadsheet(bytes: Buffer): {
  ok: boolean;
  rows: ParsedRow[];
  summary: { sheets_read: string[]; rows_read: number; rows_valid: number; rows_with_errors: number; duplicates: number; currencies: string[]; timezones: string[] };
} {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, { type: "buffer", cellDates: false });
  } catch {
    throw new SubmissionError("BAD_SPREADSHEET", "could not read the file as .xlsx or .csv", 422);
  }
  const rows: ParsedRow[] = [];
  const seen = new Map<string, number>();
  const currencies = new Set<string>();
  const timezones = new Set<string>();
  const sheetsRead: string[] = [];

  const push = (sheet: string, data: Record<string, unknown>, rowNumber: number) => {
    const normalized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) normalized[normKey(k)] = v;
    const errors: { field: string; message: string }[] = [];
    const warnings: { field: string; message: string }[] = [];
    const get = (k: string) => normalized[k];

    const txt = (v: unknown) => (typeof v === "string" ? v.trim() : v === null || v === undefined ? null : String(v).trim());

    if (sheet === "Events") {
      if (!txt(get("event_name"))) errors.push({ field: "event_name", message: "required" });
      const date = normalizeDateCell(txt(get("start_date")));
      if (!txt(get("start_date"))) errors.push({ field: "start_date", message: "required (YYYY-MM-DD)" });
      else if (!date.iso) errors.push({ field: "start_date", message: date.reason ?? "unparseable date" });
      else normalized.start_date = date.iso;
      if (txt(get("end_date"))) {
        const end = normalizeDateCell(txt(get("end_date")));
        if (!end.iso) errors.push({ field: "end_date", message: end.reason ?? "unparseable date" });
        else if (date.iso && end.iso < date.iso) errors.push({ field: "end_date", message: "ends before it starts" });
        else normalized.end_date = end.iso;
      }
      if (txt(get("start_time"))) {
        const t = txt(get("start_time"))!;
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) errors.push({ field: "start_time", message: "must be HH:MM (24h)" });
      }
      const tz = txt(get("timezone"));
      if (!tz) errors.push({ field: "timezone", message: "required IANA zone (e.g. Africa/Harare)" });
      else if (!TIMEZONES.includes(tz)) errors.push({ field: "timezone", message: `"${tz}" is not in the supported zone list (e.g. Africa/Harare)` });
      else timezones.add(tz);
      if (!txt(get("city"))) errors.push({ field: "city", message: "required" });
      const country = txt(get("country"))?.toUpperCase();
      if (!country) errors.push({ field: "country", message: "required ISO code (ZW, ZA, ...)" });
      else if (!/^[A-Z]{2}$/.test(country)) errors.push({ field: "country", message: `"${country}" is not a 2-letter ISO code` });
      if (!txt(get("venue_name"))) errors.push({ field: "venue_name", message: "required" });
      const category = txt(get("category"))?.toLowerCase();
      if (category && !["music", "festivals", "comedy", "sports", "faith", "arts"].includes(category)) {
        errors.push({ field: "category", message: `"${category}" is not one of music, festivals, comedy, sports, faith, arts` });
      }
      const kind = txt(get("admission_kind"))?.toLowerCase();
      if (kind && !["paid", "free_registration", "informational"].includes(kind)) {
        errors.push({ field: "admission_kind", message: `"${kind}" is not one of paid, free_registration, informational` });
      }
      const cap = txt(get("expected_capacity"));
      if (cap && !/^\d+$/.test(cap)) errors.push({ field: "expected_capacity", message: "must be a whole number" });
    }

    if (sheet === "Admissions") {
      if (!txt(get("event_name"))) errors.push({ field: "event_name", message: "required — must match a row in Events" });
      if (!txt(get("tier_name"))) errors.push({ field: "tier_name", message: "required" });
      const cur = normalizeCurrency(txt(get("currency")));
      if (!txt(get("currency"))) errors.push({ field: "currency", message: `required (${CURRENCIES.join(", ")})` });
      else if (!cur) errors.push({ field: "currency", message: `"${txt(get("currency"))}" is not a supported currency (${CURRENCIES.join(", ")})` });
      else { currencies.add(cur); normalized.currency = cur; }
      const price = txt(get("price"));
      if (!price) errors.push({ field: "price", message: "required (major units, e.g. 25.00)" });
      else if (!/^\d+(\.\d{1,2})?$/.test(price)) errors.push({ field: "price", message: `"${price}" is not a plain amount (use 25.00, no symbols)` });
      const qty = txt(get("quantity"));
      if (!qty) errors.push({ field: "quantity", message: "required whole number" });
      else if (!/^\d+$/.test(qty)) errors.push({ field: "quantity", message: "must be a whole number" });
    }

    if (sheet === "Venues") {
      if (!txt(get("venue_name"))) errors.push({ field: "venue_name", message: "required" });
      if (!txt(get("city"))) errors.push({ field: "city", message: "required" });
      const country = txt(get("country"))?.toUpperCase();
      if (!country) errors.push({ field: "country", message: "required ISO code" });
      else if (!/^[A-Z]{2}$/.test(country)) errors.push({ field: "country", message: `"${country}" is not a 2-letter ISO code` });
      const cap = txt(get("capacity"));
      if (cap && !/^\d+$/.test(cap)) errors.push({ field: "capacity", message: "must be a whole number" });
      const site = txt(get("website"));
      if (site && !/^https?:\/\//i.test(site)) errors.push({ field: "website", message: "must be an http(s) URL" });
    }

    if (sheet === "Organizations") {
      if (!txt(get("organizer_name"))) errors.push({ field: "organizer_name", message: "required" });
      const kind = txt(get("organizer_kind"))?.toLowerCase();
      if (kind && !["company", "individual", "venue", "league", "sports_body", "church", "promoter", "agency", "other"].includes(kind)) {
        errors.push({ field: "organizer_kind", message: `"${kind}" is not a recognized organizer kind` });
      }
      const country = txt(get("country"))?.toUpperCase();
      if (country && !/^[A-Z]{2}$/.test(country)) errors.push({ field: "country", message: `"${country}" is not a 2-letter ISO code` });
      const site = txt(get("website"));
      if (site && !/^https?:\/\//i.test(site)) errors.push({ field: "website", message: "must be an http(s) URL" });
      const email = txt(get("public_email"))?.toLowerCase();
      if (email && !/^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/.test(email)) errors.push({ field: "public_email", message: `"${email}" is not a valid email` });
    }

    if (sheet === "Contacts") {
      if (!txt(get("organizer_name"))) errors.push({ field: "organizer_name", message: "required" });
      if (!txt(get("contact_name"))) errors.push({ field: "contact_name", message: "required" });
      const email = txt(get("email"))?.toLowerCase();
      if (!email) errors.push({ field: "email", message: "required" });
      else if (!/^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/.test(email)) errors.push({ field: "email", message: `"${email}" is not a valid email` });
    }

    /* prohibited-content scan per row (same rules as the form) */
    for (const [k, v] of Object.entries(normalized)) {
      if (typeof v === "string" && /\b(bank\s*account|swift|cvv|pin|password)\b\s*[:\-]/i.test(v)) {
        errors.push({ field: k, message: "TicketHive never asks for and does not store bank credentials, PINs or passwords — remove this" });
      }
    }

    /* exact-duplicate detection within the upload */
    const canon = JSON.stringify(Object.entries(normalized).filter(([, v]) => v !== null && v !== "").sort());
    let duplicateOf: number | undefined;
    if (errors.length === 0) {
      const key = `${sheet}:${canon}`;
      if (seen.has(key)) {
        duplicateOf = seen.get(key);
        warnings.push({ field: "row", message: `exact duplicate of row ${duplicateOf} in ${sheet}` });
      } else {
        seen.set(key, rowNumber);
      }
    }

    rows.push({ row_number: rowNumber, sheet, data: normalized, errors, warnings, duplicate_of: duplicateOf });
  };

  let counter = 0;
  for (const sheet of ["Events", "Admissions", "Venues", "Organizations", "Contacts"]) {
    const dataRows = sheetRows(wb, sheet);
    if (dataRows.length > 0) sheetsRead.push(sheet);
    for (const r of dataRows) push(sheet, r, ++counter);
  }
  if (sheetsRead.length === 0) {
    throw new SubmissionError(
      "EMPTY_SPREADSHEET",
      'no data found — expected sheets "Events", "Admissions", "Venues", "Organizations" and/or "Contacts" (download the template for the column layout)',
      422,
    );
  }
  const totalDataRows = rows.length;
  if (totalDataRows > 500) {
    throw new SubmissionError("TOO_MANY_ROWS", "a single upload is capped at 500 data rows — split larger schedules", 413);
  }

  const withErrors = rows.filter((r) => r.errors.length > 0).length;
  const dupes = rows.filter((r) => r.duplicate_of !== undefined).length;
  return {
    ok: withErrors === 0,
    rows,
    summary: {
      sheets_read: sheetsRead,
      rows_read: totalDataRows,
      rows_valid: rows.filter((r) => r.errors.length === 0).length,
      rows_with_errors: withErrors,
      duplicates: dupes,
      currencies: [...currencies],
      timezones: [...timezones],
    },
  };
}

/* ================================================================== */
/* Route registrations                                                   */
/* ================================================================== */

export const SUBMISSION_ROUTES: SubmissionRoute[] = [
  /* ---- the five-path metadata + limits (public, read-only) ---- */
  route("GET", "/api/submissions/meta", () =>
    json({
      paths: SUBMISSION_PATHS,
      currencies: CURRENCIES,
      timezones: TIMEZONES,
      limits: LIMITS,
      lifecycle: {
        states: ["DRAFT", "SUBMITTED", "VALIDATING", "NEEDS_CORRECTION", "UNDER_REVIEW", "VERIFIED", "APPROVED_FOR_PUBLICATION", "REJECTED", "WITHDRAWN"],
      },
    }),
  ),

  /* ---- the template download (Section 4) ---- */
  route("GET", "/api/submissions/template", () => {
    const buf = buildTemplateXlsx();
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": 'attachment; filename="tickethive-submission-template.xlsx"',
        "cache-control": "no-store",
      },
    });
  }),

  /* ---- draft creation (rate-limited per resolved client identity) ---- */
  route("POST", "/api/submissions", ({ body, req, remoteAddr }) =>
    guard(() => {
      const r = createDraft({
        path: String(body?.path ?? ""),
        submitter_name: String(body?.submitter_name ?? ""),
        submitter_email: String(body?.submitter_email ?? ""),
        submitter_org: body?.submitter_org ? String(body.submitter_org) : undefined,
        payload: body?.payload,
        ip: clientIp(req, remoteAddr),
        user_agent: req.headers.get("user-agent") ?? "",
      });
      /* LR03 §3 email verification: the token is delivered SERVER-SIDE to
       * the stated address (local-dev outbox / approved provider). It is
       * NEVER in the response — possession of the mailbox is the only way
       * to learn it. */
      let delivery: { delivery: string; expires_at: string };
      try {
        delivery = deliverVerificationEmail({
          submission_id: r.submission_id,
          reference: r.reference,
          to_email: r.submitter_email,
          token: r.verify_token,
          expires_at: r.verify_expires_at,
        });
      } catch (e) {
        if (e instanceof MailError) return err(e.code, e.message, e.status);
        throw e;
      }
      return json({
        reference: r.reference,
        manage_token: r.manage_token,
        verification: {
          delivery: delivery.delivery,
          mode: MAIL_MODE,
          expires_at: delivery.expires_at,
        },
        status: "DRAFT",
      }, 201);
    }),
  ),

  /* ---- draft save ---- */
  route("POST", "/api/submissions/:ref/save", ({ params, body, req }) =>
    guard(() => json(saveDraft(params.ref, bearer(req), body?.payload))),
  ),

  /* ---- email verification ---- */
  route("POST", "/api/submissions/:ref/verify", ({ params, body }) =>
    guard(() => json(verifyEmail(params.ref, String(body?.token ?? "")))),
  ),

  route("POST", "/api/submissions/:ref/resend-verification", ({ params, req }) =>
    guard(() => json(resendVerification(params.ref, bearer(req)))),
  ),

  /* ---- submit (the pipeline runs inside) ---- */
  route("POST", "/api/submissions/:ref/submit", ({ params, req, remoteAddr }) =>
    guard(() => json(submitDraft(params.ref, bearer(req), clientIp(req, remoteAddr)))),
  ),

  /* ---- withdraw ---- */
  route("POST", "/api/submissions/:ref/withdraw", ({ params, req }) =>
    guard(() => json(withdraw(params.ref, bearer(req)))),
  ),

  /* ---- submitter status (manage token required) ---- */
  route("GET", "/api/submissions/:ref", ({ params, req }) =>
    guard(() => json(submitterView(params.ref, bearer(req)))),
  ),

  /* ---- attachments (manage token required) ---- */
  route("POST", "/api/submissions/:ref/attachments", ({ params, body, req }) =>
    guard(() =>
      json(
        addAttachment(
          params.ref,
          bearer(req),
          String(body?.kind ?? "supporting_document"),
          String(body?.filename ?? "file"),
          String(body?.content_base64 ?? ""),
        ),
        201,
      ),
    ),
  ),

  /* ---- spreadsheet VALIDATION PREVIEW (unbound, anonymous, rate-limited) ----
   * Parses and validates an upload BEFORE a draft exists so the submitter
   * can fix rows before creating anything. Nothing is persisted here — the
   * durable binding is the authenticated :ref/spreadsheet route below. */
  route("POST", "/api/submissions/upload", ({ body, req, remoteAddr }) =>
    guard(() => {
      const filename = String(body?.filename ?? "upload");
      const b64 = String(body?.content_base64 ?? "");
      let bytes: Buffer;
      try {
        bytes = Buffer.from(b64, "base64");
      } catch {
        return err("BAD_BASE64", "upload body is not valid base64", 422);
      }
      if (bytes.length === 0) return err("EMPTY_FILE", "the uploaded file is empty", 422);
      if (bytes.length > LIMITS.spreadsheetMaxBytes) {
        return err("FILE_TOO_LARGE", `uploads are capped at ${LIMITS.spreadsheetMaxBytes / 1024 / 1024} MiB`, 413);
      }
      if (!/\.(xlsx|csv)$/i.test(filename)) {
        return err("UNSUPPORTED_TYPE", "uploads must be .xlsx or .csv (download the template for the layout)", 415);
      }
      if (looksLikeMasterCatalogue(bytes)) {
        return err(
          "WRONG_TEMPLATE",
          "this looks like the TicketHive master prospect catalogue (staff research workbook), not the organizer event template — download the template for the expected Events/Admissions/Venues layout, or ask the TicketHive team to ingest the master catalogue through the staff intake",
          422,
        );
      }
      /* durable per-identity daily window (anti-spam, Section 5) */
      consumeUploadRate(clientIp(req, remoteAddr));
      const parsed = parseSubmissionSpreadsheet(bytes);
      return json({
        filename,
        persisted: false,
        ok: parsed.ok,
        summary: parsed.summary,
        rows: parsed.rows,
      });
    }),
  ),

  /* ---- spreadsheet BINDING (manage token required — LR03 §5) ----
   * Durable, reviewer-visible storage of the accepted upload structure and
   * its source checksum. Re-upload on a DRAFT/NEEDS_CORRECTION submission
   * replaces the previous upload atomically (no duplicate records). */
  route("POST", "/api/submissions/:ref/spreadsheet", ({ params, body, req, remoteAddr }) =>
    guard(() => {
      const filename = String(body?.filename ?? "upload");
      const b64 = String(body?.content_base64 ?? "");
      let bytes: Buffer;
      try {
        bytes = Buffer.from(b64, "base64");
      } catch {
        return err("BAD_BASE64", "upload body is not valid base64", 422);
      }
      if (bytes.length === 0) return err("EMPTY_FILE", "the uploaded file is empty", 422);
      if (bytes.length > LIMITS.spreadsheetMaxBytes) {
        return err("FILE_TOO_LARGE", `uploads are capped at ${LIMITS.spreadsheetMaxBytes / 1024 / 1024} MiB`, 413);
      }
      if (!/\.(xlsx|csv)$/i.test(filename)) {
        return err("UNSUPPORTED_TYPE", "uploads must be .xlsx or .csv (download the template for the layout)", 415);
      }
      if (looksLikeMasterCatalogue(bytes)) {
        return err(
          "WRONG_TEMPLATE",
          "this looks like the TicketHive master prospect catalogue (staff research workbook), not the organizer event template — download the template for the expected Events/Admissions/Venues layout",
          422,
        );
      }
      consumeUploadRate(clientIp(req, remoteAddr));
      const parsed = parseSubmissionSpreadsheet(bytes);
      const state = setSpreadsheet(params.ref, bearer(req), {
        filename,
        source_sha256: createHash("sha256").update(bytes).digest("hex"),
        rows: parsed.rows,
        summary: parsed.summary,
      });
      return json({ persisted: true, spreadsheet: state }, 201);
    }),
  ),
];

/* ---- reviewer (BOH) routes — RBAC-granted in auth.ts ---- */

export const SUBMISSION_REVIEW_ROUTES: SubmissionRoute[] = [
  route("GET", "/api/catalog/submissions", ({ url }) =>
    guard(() =>
      json(
        reviewList({
          status: url.searchParams.get("status") ?? undefined,
          path: url.searchParams.get("path") ?? undefined,
          q: url.searchParams.get("q") ?? undefined,
        }),
      ),
    ),
  ),

  route("GET", "/api/catalog/submissions/audit", () => guard(() => json({ events: auditFeed() }))),

  route("GET", "/api/catalog/submissions/:id", ({ params }) =>
    guard(() => {
      const detail = reviewDetail(params.id);
      /* LR03 §3: reviewer-visible delivery history (no secrets). */
      return json({ ...detail, mail: outboxForSubmission(detail.submission.id) });
    }),
  ),

  route("POST", "/api/catalog/submissions/:id/transition", ({ params, body, user }) =>
    guard(() => {
      if (!user) return err("UNAUTHORIZED", "authentication required", 401);
      return json(
        reviewerTransition(
          params.id,
          String(body?.to ?? ""),
          { email: user.email, role: user.role },
          body?.note ? String(body.note) : undefined,
        ),
      );
    }),
  ),

  route("POST", "/api/catalog/submissions/:id/link", ({ params, body, user }) =>
    guard(() => {
      if (!user) return err("UNAUTHORIZED", "authentication required", 401);
      return json(
        linkIdentities(
          params.id,
          { email: user.email, role: user.role },
          { org_id: body?.org_id ? String(body.org_id) : undefined, series_id: body?.series_id ? String(body.series_id) : undefined },
        ),
      );
    }),
  ),

  route("GET", "/api/catalog/submissions/:id/attachments/:att", ({ params }) =>
    guard(() => {
      const { bytes, content_type, filename } = attachmentBytes(params.id, params.att);
      return new Response(new Uint8Array(bytes), {
        status: 200,
        headers: {
          "content-type": content_type,
          "content-disposition": `attachment; filename="${filename.replace(/"/g, "")}"`,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }),
  ),
];

function route(method: "GET" | "POST", path: string, handler: (ctx: Ctx) => Response): SubmissionRoute {
  return { method, path, handler };
}

export { ensureSubmissionBootstrap };
