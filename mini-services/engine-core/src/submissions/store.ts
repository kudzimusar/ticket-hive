/**
 * TicketHive engine-core — public submissions store: lifecycle, validation,
 * security. TH-CATALOG-INGEST-UX-01 (public submission experience).
 *
 * PURE-ish data layer (SQLite writes + fs for attachments; no HTTP here —
 * api.ts owns route skins). Everything the ticket's Section 5 demands is
 * enforced HERE, server-side, regardless of what any UI does:
 *
 *  - lifecycle state machine (single source of truth, append-only audit);
 *  - email verification gate: DRAFT may not become SUBMITTED until the
 *    submitter proved control of the stated email (token, hashed, expiring);
 *  - rate limits: durable windows per hashed IP (create/upload) and hashed
 *    email (submit), plus a resend cap per reference;
 *  - payload validation: per-path required blocks, field types, IANA
 *    timezones, ISO currency normalization, date sanity, tiers sanity;
 *  - PROHIBITED CONTENT: TicketHive never asks for and will not store bank
 *    credentials, PINs, passwords, card data or ID photos — a pattern scan
 *    rejects payloads carrying them (the form never requests them either);
 *  - submitter isolation: every submitter-facing read/write requires the
 *    manage token (sha256-hashed at rest); references are unguessable;
 *  - attachment safety: extension + magic-byte sniffing, 2 MiB cap, five
 *    files max, random server-side names under data/submission-attachments,
 *    sha256 recorded, served only to authenticated reviewers;
 *  - anti-impersonation: verified-email gate + reviewer-visible provenance
 *    (IP hash, user agent, first-seen) + dedup (content hash) + similar-org
 *    hints so a reviewer can catch someone submitting "as" an org they do
 *    not represent; linkage to an existing identity is a reviewer decision
 *    recorded in the audit trail, never automatic.
 *
 * WRITE BOUNDARY (by construction): this module writes ONLY the four
 * submission tables + attachment files. Never events, tiers, orders,
 * catalog_* — an APPROVED_FOR_PUBLICATION row authorizes; it does not
 * publish. The public predicate (/api/events) is untouched.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { db, now } from "../db";
import { ensureSubmissionSchema } from "./schema";
import { deliverVerificationEmail } from "./mail";

/* ================================================================== */
/* Lifecycles, paths, vocabularies                                      */
/* ================================================================== */

export type SubmissionStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "VALIDATING"
  | "NEEDS_CORRECTION"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "APPROVED_FOR_PUBLICATION"
  | "REJECTED"
  | "WITHDRAWN";

/** The single source of truth for legal transitions (ticket Section 5). */
export const STATE_MACHINE: Record<SubmissionStatus, SubmissionStatus[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["VALIDATING", "WITHDRAWN"],
  VALIDATING: ["NEEDS_CORRECTION", "UNDER_REVIEW", "WITHDRAWN"],
  NEEDS_CORRECTION: ["VALIDATING", "WITHDRAWN"],
  UNDER_REVIEW: ["NEEDS_CORRECTION", "VERIFIED", "REJECTED", "WITHDRAWN"],
  VERIFIED: ["APPROVED_FOR_PUBLICATION", "REJECTED", "NEEDS_CORRECTION"],
  APPROVED_FOR_PUBLICATION: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export const TERMINAL_STATUSES: SubmissionStatus[] = [
  "APPROVED_FOR_PUBLICATION",
  "REJECTED",
  "WITHDRAWN",
];

export const SUBMITTER_STATUSES: SubmissionStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "VALIDATING",
  "NEEDS_CORRECTION",
  "UNDER_REVIEW",
];

export type SubmissionPath =
  | "organizer_event"
  | "promoter_tour"
  | "venue_season"
  | "partner_program"
  | "public_recommendation";

export interface PathDef {
  id: SubmissionPath;
  label: string;
  blurb: string;
  /** form blocks rendered, in order (ticket Section 3) */
  blocks: string[];
  /** bulk spreadsheet expected? */
  bulk: boolean;
}

export const SUBMISSION_PATHS: PathDef[] = [
  {
    id: "organizer_event",
    label: "Organize an event",
    blurb: "You are organizing a single event — concert, game, festival, convention — and want it listed and on sale.",
    blocks: ["organization", "event", "admissions", "mediaLegal", "review"],
    bulk: false,
  },
  {
    id: "promoter_tour",
    label: "Promote a tour or run of shows",
    blurb: "You promote multiple events — a tour, a residency, a season of shows — and want to submit them together.",
    blocks: ["organization", "event", "admissions", "mediaLegal", "review"],
    bulk: true,
  },
  {
    id: "venue_season",
    label: "Run a venue or fixture schedule",
    blurb: "You operate a venue, league or sports body and want to publish a schedule of fixtures or editions.",
    blocks: ["organization", "venue", "event", "admissions", "mediaLegal", "review"],
    bulk: true,
  },
  {
    id: "partner_program",
    label: "Verified business or client partner",
    blurb: "You are an existing corporate client or partner allocating tickets to a programme (hospitality, staff, guests).",
    blocks: ["organization", "event", "admissions", "mediaLegal", "review"],
    bulk: false,
  },
  {
    id: "public_recommendation",
    label: "Recommend an event",
    blurb: "You are not the organizer — you know an event, artist or scene that should be on TicketHive. Tell our research team.",
    blocks: ["event", "review"],
    bulk: false,
  },
];

export const CURRENCIES = ["USD", "ZAR", "ZiG", "KES", "NGN", "GHS"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

const CURRENCY_ALIASES: Record<string, CurrencyCode> = {
  usd: "USD", $: "USD", "us dollar": "USD", dollar: "USD",
  zar: "ZAR", r: "ZAR", rand: "ZAR",
  zig: "ZiG", zwl: "ZiG", "zimbabwe gold": "ZiG",
  kes: "KES", ksh: "KES", shilling: "KES",
  ngn: "NGN", "₦": "NGN", naira: "NGN",
  ghs: "GHS", cedi: "GHS", "gh¢": "GHS",
};

/** Curated IANA zones (the five operating markets + common sources). */
export const TIMEZONES = [
  "Africa/Harare", "Africa/Johannesburg", "Africa/Cairo", "Africa/Lagos",
  "Africa/Nairobi", "Africa/Accra", "Africa/Dar_es_Salaam", "Africa/Kampala",
  "Africa/Lusaka", "Africa/Windhoek", "Africa/Maputo", "Africa/Kigali",
  "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Dublin",
  "America/New_York", "America/Chicago", "America/Los_Angeles", "America/Toronto",
  "Australia/Sydney", "Asia/Dubai", "Asia/Singapore", "Asia/Tokyo",
];

const COUNTRIES = ["ZW", "ZA", "KE", "NG", "GH", "TZ", "UG", "ZM", "MW", "BW", "NA", "MZ", "RW", "US", "GB", "AU", "CA", "AE", "SG", "JP", "DE", "FR", "IE"];

const EVENT_CATEGORIES = ["music", "festivals", "comedy", "sports", "faith", "arts"];
const ADMISSION_KINDS = ["paid", "free_registration", "informational"];
const ORG_KINDS = ["company", "individual", "venue", "league", "sports_body", "church", "promoter", "agency", "other"];

/* ================================================================== */
/* Security constants                                                   */
/* ================================================================== */

export const LIMITS = {
  verifyTokenTtlSec: 48 * 3600,
  payloadMaxBytes: 64 * 1024,
  notesMaxChars: 2000,
  attachmentsMaxFiles: 5,
  attachmentMaxBytes: 2 * 1024 * 1024,
  spreadsheetMaxBytes: 4 * 1024 * 1024,
  rate: {
    create_per_hour_per_ip: 5,
    submit_per_hour_per_email: 10,
    upload_per_day_per_ip: 20,
    resend_per_hour_per_ref: 3,
  },
} as const;

const ATTACHMENT_KINDS = ["logo", "poster", "supporting_document"] as const;

/** Magic-byte sniffing — the extension may lie; the bytes may not. */
function sniffMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  return null;
}

const ATTACHMENT_MIME_OK = ["image/png", "image/jpeg", "image/webp", "application/pdf"];

/** Prohibited-content patterns (Section 5: we never ask for, never store). */
const PROHIBITED_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /\b(bank\s*account\s*(number)?|account\s*no\.?)\b\s*[:\-]?\s*[0-9]{6,}/i, label: "bank account numbers" },
  { re: /\b(swift|bic)\s*(code)?\s*[:\-]?\s*[a-z]{4}(gb|za|us)?[a-z0-9]{2}([a-z0-9]{3})?\b/i, label: "SWIFT/BIC codes" },
  { re: /\b(card|credit|debit)\s*(number|no\.?)\b\s*[:\-]?\s*[0-9]{12,19}/i, label: "card numbers" },
  { re: /\b(cvv|cvc|security\s*code)\b\s*[:\-]?\s*[0-9]{3,4}\b/i, label: "card security codes" },
  { re: /\b(pin|password|passphrase|secret)\b\s*[:\-]\s*\S+/i, label: "PINs or passwords" },
  { re: /\b(ecocash|onemoney|innbucks|zimswitch)\b\s*(pin|password|code)?\s*[:\-]\s*\S+/i, label: "mobile-money credentials" },
];

/* ================================================================== */
/* Errors + hashing + ids                                               */
/* ================================================================== */

export class SubmissionError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Canonical JSON (sorted keys, no whitespace) — the dedup hash input. */
function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined && o[k] !== null && o[k] !== "")
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(",")}}`;
}

function mintReference(): string {
  const d = new Date();
  const ym = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 8; attempt++) {
    let suffix = "";
    const rnd = randomBytes(6);
    for (let i = 0; i < 6; i++) suffix += alphabet[rnd[i] % alphabet.length];
    const candidate = `THS-${ym}-${suffix}`;
    if (!db.query("SELECT 1 FROM public_submissions WHERE reference = ?").get(candidate)) return candidate;
  }
  return `THS-${ym}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

/* ================================================================== */
/* Durable rate windows                                                 */
/* ================================================================== */

function windowStartIso(windowSec: number): string {
  const t = Date.now();
  return new Date(t - (t % (windowSec * 1000))).toISOString().replace(/\.\d+Z$/, "Z");
}

/** Public wrapper: the upload route's durable per-IP daily window. */
export function consumeUploadRate(ip: string): void {
  rateConsume("upload", ip, LIMITS.rate.upload_per_day_per_ip, 86400);
}

function rateConsume(kind: string, principal: string, max: number, windowSec: number): void {
  const key = `${kind}:${sha256(principal)}`;
  const ws = windowStartIso(windowSec);
  const row = db
    .query("SELECT count, window_start FROM submission_rate_windows WHERE key = ?")
    .get(key) as { count: number; window_start: string } | undefined;
  if (!row || row.window_start !== ws) {
    db.query("INSERT OR REPLACE INTO submission_rate_windows (key, count, window_start) VALUES (?, 1, ?)").run(key, ws);
    return;
  }
  if (row.count >= max) {
    const retry = Math.max(1, Math.ceil((new Date(ws).getTime() + windowSec * 1000 - Date.now()) / 1000));
    throw new SubmissionError("RATE_LIMITED", `too many ${kind} requests — try again in ${retry}s`, 429, { retry_after_sec: retry });
  }
  db.query("UPDATE submission_rate_windows SET count = count + 1 WHERE key = ?").run(key);
}

/* ================================================================== */
/* Validation (the VALIDATING stage, and pre-flight for drafts)          */
/* ================================================================== */

export interface ValidationReason {
  field: string;
  message: string;
  severity: "error" | "warning";
}

const isStr = (v: unknown): v is string => typeof v === "string";
const str = (v: unknown): string | null => (isStr(v) && v.trim() ? v.trim() : null);
const strLen = (v: unknown, min: number, max: number): string | null => {
  const s = str(v);
  return s && s.length >= min && s.length <= max ? s : null;
};
const urlOk = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return (u.protocol === "http:" || u.protocol === "https:") && s.length <= 500 ? s : null;
  } catch {
    return null;
  }
};
const emailOk = (v: unknown): string | null => {
  const s = str(v)?.toLowerCase();
  return s && /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/.test(s) && s.length <= 254 ? s : null;
};
const isoDateOk = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) ? s : null;
};
const timeOk = (v: unknown): string | null => {
  const s = str(v);
  return s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null;
};
const posInt = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
};

/** Normalizes a currency-ish cell to a supported code; null when unknown. */
export function normalizeCurrency(v: unknown): CurrencyCode | null {
  const s = str(v)?.replace(/\s+/g, "");
  if (!s) return null;
  const alias = CURRENCY_ALIASES[s.toLowerCase()];
  if (alias) return alias;
  const upper = s.toUpperCase();
  if (upper === "ZIG") return "ZiG";
  return (CURRENCIES as readonly string[]).includes(upper) ? (upper as CurrencyCode) : null;
}

/** Normalizes date cells: ISO passthrough; DD/MM/YYYY and YYYY/MM/DD ok;
 * MM/DD/YYYY is ambiguous and is reported, never guessed. */
export function normalizeDateCell(v: unknown): { iso: string | null; reason?: string } {
  const s = str(v);
  if (!s) return { iso: null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isoDateOk(s) ? { iso: s } : { iso: null, reason: "invalid calendar date" };
  let m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s);
  if (m) return { iso: isoDateOk(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null, reason: "expected YYYY-MM-DD" };
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    const [, a, b, y] = m;
    if (Number(a) > 12 && Number(b) <= 12) return { iso: isoDateOk(`${y}-${b.padStart(2, "0")}-${a.padStart(2, "0")}`) ? `${y}-${b.padStart(2, "0")}-${a.padStart(2, "0")}` : null };
    if (Number(b) > 12 && Number(a) <= 12) return { iso: isoDateOk(`${y}-${a.padStart(2, "0")}-${b.padStart(2, "0")}`) ? `${y}-${a.padStart(2, "0")}-${b.padStart(2, "0")}` : null };
    return { iso: null, reason: `ambiguous date "${s}" — use YYYY-MM-DD` };
  }
  return { iso: null, reason: `unparseable date "${s}" — use YYYY-MM-DD` };
}

/** Scans every string value for prohibited credential-like content. */
function scanProhibited(payload: unknown, reasons: ValidationReason[], prefix = "payload"): void {
  const walk = (v: unknown, path: string) => {
    if (isStr(v)) {
      for (const p of PROHIBITED_PATTERNS) {
        if (p.re.test(v)) {
          reasons.push({
            field: path,
            message: `TicketHive never asks for and does not store ${p.label}. Remove it from this field — banking details are collected only through the verified payout onboarding, never in a submission.`,
            severity: "error",
          });
        }
      }
    } else if (v !== null && typeof v === "object") {
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, `${path}.${k}`);
    }
  };
  walk(payload, prefix);
}

export function validatePayload(path: SubmissionPath, payload: any, opts: { requireVerifiedContact?: boolean; spreadsheet?: SpreadsheetState | null } = {}): {
  ok: boolean;
  reasons: ValidationReason[];
} {
  const reasons: ValidationReason[] = [];
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, reasons: [{ field: "payload", message: "payload must be an object", severity: "error" }] };
  }
  const p = payload as Record<string, any>;
  const def = SUBMISSION_PATHS.find((d) => d.id === path);
  if (!def) return { ok: false, reasons: [{ field: "path", message: `unknown submission path "${path}"`, severity: "error" }] };

  scanProhibited(p, reasons);

  const need = (cond: boolean, field: string, message: string) => {
    if (!cond) reasons.push({ field, message, severity: "error" });
  };

  /* contact — every path */
  const c = p.contact ?? {};
  need(!!strLen(c.name, 2, 120), "contact.name", "contact name is required (2-120 characters)");
  need(!!emailOk(c.email), "contact.email", "a valid contact email is required");
  if (str(c.phone) && !/^[+0-9()\s-]{6,25}$/.test(str(c.phone)!)) {
    reasons.push({ field: "contact.phone", message: "phone must be 6-25 digits (may include +, spaces, dashes)", severity: "error" });
  }

  if (path !== "public_recommendation") {
    /* organization */
    const o = p.organization ?? {};
    need(!!strLen(o.name, 2, 160), "organization.name", "organization name is required (2-160 characters)");
    need(ORG_KINDS.includes(str(o.kind) ?? ""), "organization.kind", `organization kind must be one of: ${ORG_KINDS.join(", ")}`);
    need(!!str(o.city), "organization.city", "organization city is required");
    need(COUNTRIES.includes((str(o.country) ?? "").toUpperCase()), "organization.country", `country must be a supported ISO code (${COUNTRIES.slice(0, 6).join(", ")} …)`);
    if (o.website && !urlOk(o.website)) reasons.push({ field: "organization.website", message: "website must be a valid http(s) URL", severity: "error" });
    if (o.description && o.description.length > LIMITS.notesMaxChars) {
      reasons.push({ field: "organization.description", message: `description must be ≤ ${LIMITS.notesMaxChars} characters`, severity: "error" });
    }
  }

  /* event (single) — all paths incl. recommendation (its core block).
   * LR03 §5: the bulk data contract. A bulk path satisfies its schedule
   * block through the DURABLY ATTACHED spreadsheet (bound server-side with
   * its source checksum) — not through an ad-hoc `payload.events` array
   * and not through a client-embedded `payload.spreadsheet` copy. */
  const e = p.event ?? {};
  const bulkPath = def.bulk;
  const sheet = opts.spreadsheet ?? null;
  if (bulkPath && sheet) {
    need(!!strLen(e.name, 2, 200) || !!str(e.series_name), "event.name", "a title or series name for the submission is required");
    if (!sheet.ok) {
      const rowErrs = sheet.summary?.rows_with_errors ?? 0;
      const relErrs = sheet.relationships?.errors?.length ?? 0;
      need(false, "spreadsheet", `the attached spreadsheet has ${rowErrs} row(s) with errors and ${relErrs} cross-sheet problem(s) — correct and re-upload before submitting`);
    } else if ((sheet.summary?.rows_read ?? 0) === 0) {
      need(false, "spreadsheet", "the attached spreadsheet contains no data rows");
    } else if ((sheet.summary?.rows_read ?? 0) > 500) {
      reasons.push({ field: "spreadsheet", message: "a single submission may carry at most 500 schedule rows — split larger seasons", severity: "error" });
    }
    if (sheet.ok && str(e.admission_kind) && !ADMISSION_KINDS.includes(str(e.admission_kind) ?? "")) {
      reasons.push({ field: "event.admission_kind", message: `admission kind must be one of: ${ADMISSION_KINDS.join(", ")}`, severity: "error" });
    }
  } else if (path === "public_recommendation") {
    need(!!str(e.city), "event.city", "which city is the event in?");
    need(COUNTRIES.includes((str(e.country) ?? "").toUpperCase()), "event.country", `country must be a supported ISO code (${COUNTRIES.slice(0, 6).join(", ")} …)`);
    if (e.start_date && !isoDateOk(e.start_date)) reasons.push({ field: "event.start_date", message: "date must be YYYY-MM-DD", severity: "warning" });
    if (e.public_url && !urlOk(e.public_url)) reasons.push({ field: "event.public_url", message: "link must be a valid http(s) URL", severity: "warning" });
  } else {
    need(!!strLen(e.name, 2, 200) || !bulkPath, "event.name", "event name is required (2-200 characters)");
    need(!!str(e.series_name) || path !== "promoter_tour" || Array.isArray(p.events), "event.series_name", "a tour or run needs either a series name or an uploaded schedule");
    if (!Array.isArray(p.events) || p.events.length === 0) {
      need(EVENT_CATEGORIES.includes(str(e.category) ?? ""), "event.category", `category must be one of: ${EVENT_CATEGORIES.join(", ")}`);
      need(ADMISSION_KINDS.includes(str(e.admission_kind) ?? ""), "event.admission_kind", `admission kind must be one of: ${ADMISSION_KINDS.join(", ")}`);
      const sd = isoDateOk(e.start_date);
      need(!!sd, "event.start_date", "start date is required (YYYY-MM-DD)");
      const ed = isoDateOk(e.end_date);
      if (sd && ed && ed < sd) reasons.push({ field: "event.end_date", message: "end date is before the start date", severity: "error" });
      if (e.start_time && !timeOk(e.start_time)) reasons.push({ field: "event.start_time", message: "start time must be HH:MM (24h, local to the venue)", severity: "error" });
      need(TIMEZONES.includes(str(e.timezone) ?? ""), "event.timezone", `timezone must be an IANA zone from the list (e.g. Africa/Harare, Africa/Johannesburg)`);
      need(!!str(e.city), "event.city", "event city is required");
      need(COUNTRIES.includes((str(e.country) ?? "").toUpperCase()), "event.country", `country must be a supported ISO code (${COUNTRIES.slice(0, 6).join(", ")} …)`);
      need(!!strLen(e.venue_name, 2, 160), "event.venue_name", "venue name is required");
      if (e.expected_capacity && !posInt(e.expected_capacity, 500_000)) {
        reasons.push({ field: "event.expected_capacity", message: "expected capacity must be a positive whole number", severity: "error" });
      }
      if (e.public_url && !urlOk(e.public_url)) reasons.push({ field: "event.public_url", message: "event link must be a valid http(s) URL", severity: "error" });
      if (str(e.description) && e.description.length > LIMITS.notesMaxChars) {
        reasons.push({ field: "event.description", message: `description must be ≤ ${LIMITS.notesMaxChars} characters`, severity: "error" });
      }
    } else {
      /* bulk: rows were validated at upload; re-assert count bounds here */
      if (p.events.length > 500) reasons.push({ field: "events", message: "a single submission may carry at most 500 schedule rows — split larger seasons", severity: "error" });
    }
  }

  /* venue block (venue_season) */
  if (path === "venue_season" && def.blocks.includes("venue")) {
    const v = p.venue ?? {};
    need(!!strLen(v.name, 2, 160), "venue.name", "venue name is required");
    need(!!str(v.city), "venue.city", "venue city is required");
    need(COUNTRIES.includes((str(v.country) ?? "").toUpperCase()), "venue.country", `country must be a supported ISO code (${COUNTRIES.slice(0, 6).join(", ")} …)`);
    if (v.capacity && !posInt(v.capacity, 500_000)) reasons.push({ field: "venue.capacity", message: "capacity must be a positive whole number", severity: "error" });
    if (v.website && !urlOk(v.website)) reasons.push({ field: "venue.website", message: "website must be a valid http(s) URL", severity: "error" });
  }

  /* admissions (paid paths) — on a bulk path with a CLEAN attached
   * spreadsheet the tiers live in the Admissions sheet (row-validated at
   * upload + cross-sheet referenced), so the form block relaxes to the
   * sheet's verdict (LR03 §5). */
  if (path !== "public_recommendation" && !(bulkPath && sheet && sheet.ok)) {
    const a = p.admissions ?? {};
    const kind = str((p.event ?? {}).admission_kind) ?? "paid";
    if (kind === "paid") {
      need((CURRENCIES as readonly string[]).includes(str(a.currency) ?? ""), "admissions.currency", `currency must be one of: ${CURRENCIES.join(", ")}`);
      const tiers = Array.isArray(a.tiers) ? a.tiers : [];
      need(tiers.length >= 1, "admissions.tiers", "at least one ticket tier is required for a paid event");
      need(tiers.length <= 12, "admissions.tiers", "at most 12 tiers per submission — contact us for complex maps");
      const seen = new Set<string>();
      for (const [i, t] of tiers.entries()) {
        const nm = strLen(t?.name, 2, 60);
        need(!!nm, `admissions.tiers[${i}].name`, `tier ${i + 1}: name is required (2-60 characters)`);
        if (nm && seen.has(nm.toLowerCase())) reasons.push({ field: `admissions.tiers[${i}].name`, message: `duplicate tier name "${nm}"`, severity: "error" });
        if (nm) seen.add(nm.toLowerCase());
        const price = typeof t?.price === "number" ? t.price : typeof t?.price === "string" && t.price.trim() !== "" ? Number(t.price) : NaN;
        need(Number.isFinite(price) && price >= 0 && price < 1_000_000, `admissions.tiers[${i}].price`, `tier ${i + 1}: price must be 0 to 999,999 in ${str(a.currency) ?? "your currency"} (major units, e.g. 25.00)`);
        need(!!posInt(t?.quantity, 1_000_000), `admissions.tiers[${i}].quantity`, `tier ${i + 1}: quantity must be a positive whole number`);
      }
    } else if (kind === "free_registration" && Array.isArray(a.tiers) && a.tiers.length > 0) {
      reasons.push({ field: "admissions", message: "a free-registration event takes no paid tiers — remove them or switch the admission kind to paid", severity: "warning" });
    }
  }

  /* media & legal */
  if (path !== "public_recommendation") {
    const m = p.mediaLegal ?? {};
    if (m.logo_url && !urlOk(m.logo_url)) reasons.push({ field: "mediaLegal.logo_url", message: "logo link must be a valid http(s) URL", severity: "error" });
    if (m.poster_url && !urlOk(m.poster_url)) reasons.push({ field: "mediaLegal.poster_url", message: "poster link must be a valid http(s) URL", severity: "error" });
    if (Array.isArray(m.supporting_urls)) {
      for (const [i, u] of m.supporting_urls.entries()) {
        if (u && !urlOk(u)) reasons.push({ field: `mediaLegal.supporting_urls[${i}]`, message: "supporting links must be valid http(s) URLs", severity: "error" });
      }
      if (m.supporting_urls.length > 8) reasons.push({ field: "mediaLegal.supporting_urls", message: "at most 8 supporting links", severity: "error" });
    }
    need(m.rights_confirmation === true, "mediaLegal.rights_confirmation", "you must confirm you hold or are authorized to use the media and rights submitted");
  }

  /* review block */
  const r = p.review ?? {};
  need(r.confirm_accuracy === true, "review.confirm_accuracy", "you must confirm the submission is accurate");
  need(r.confirm_terms === true, "review.confirm_terms", "you must accept the submission terms (review, honesty, no resale of data)");

  return { ok: reasons.every((x) => x.severity !== "error"), reasons };
}

/* ================================================================== */
/* Row-level write helpers                                               */
/* ================================================================== */

interface SubmissionRow {
  id: string;
  reference: string;
  path: string;
  status: string;
  payload_json: string | null;
  content_hash: string | null;
  submitter_name: string | null;
  submitter_email: string | null;
  submitter_org: string | null;
  email_verified_at: string | null;
  verify_token_hash: string | null;
  verify_expires_at: string | null;
  manage_token_hash: string | null;
  submitter_ip_hash: string | null;
  user_agent: string | null;
  validation_json: string | null;
  spreadsheet_json: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision_notes: string | null;
  linked_org_id: string | null;
  linked_series_id: string | null;
  created_at: string | null;
  updated_at: string | null;
  submitted_at: string | null;
  withdrawn_at: string | null;
}

const SUBMISSION_COLS = "id, reference, path, status, payload_json, content_hash, submitter_name, submitter_email, submitter_org, email_verified_at, verify_token_hash, verify_expires_at, manage_token_hash, submitter_ip_hash, user_agent, validation_json, spreadsheet_json, reviewed_by, reviewed_at, decision_notes, linked_org_id, linked_series_id, created_at, updated_at, submitted_at, withdrawn_at";

function byRef(ref: string): SubmissionRow | null {
  return (db.query(`SELECT ${SUBMISSION_COLS} FROM public_submissions WHERE reference = ?`).get(ref) as SubmissionRow | undefined) ?? null;
}

function appendEvent(sub: SubmissionRow, to: string, actor: string, note: string): void {
  db.query(
    "INSERT INTO submission_events (id, submission_id, from_status, to_status, actor, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(randomUUID(), sub.id, sub.status, to, actor, note.slice(0, 2000), now());
}

function requireManageToken(sub: SubmissionRow, bearer: string | null | undefined): void {
  if (!bearer || !sub.manage_token_hash || sha256(bearer) !== sub.manage_token_hash) {
    throw new SubmissionError("FORBIDDEN", "invalid submission key for this reference", 403);
  }
}

function touch(sub: SubmissionRow, patch: Record<string, unknown>): void {
  const sets = Object.keys(patch).map((k) => `${k} = ?`);
  db.query(`UPDATE public_submissions SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).run(
    ...(Object.values(patch) as (string | number | null)[]), now(), sub.id,
  );
}

/* ================================================================== */
/* Bulk spreadsheet binding (LR03 §5 — durable storage + cross-sheet)    */
/* ================================================================== */

/** The durable, reviewer-visible spreadsheet state (spreadsheet_json). */
export interface SpreadsheetState {
  filename: string;
  source_sha256: string; // sha256 of the uploaded BYTES (provenance)
  uploaded_at: string;
  ok: boolean; // zero row errors AND zero cross-sheet relationship errors
  summary: {
    sheets_read: string[];
    rows_read: number;
    rows_valid: number;
    rows_with_errors: number;
    duplicates: number;
    currencies: string[];
    timezones: string[];
  };
  relationships: {
    checked: string[];
    errors: { sheet: string; row: number; field: string; message: string }[];
    warnings: { sheet: string; row: number; field: string; message: string }[];
  };
  rows: Array<{
    row_number: number;
    sheet: string;
    data: Record<string, unknown>;
    errors: { field: string; message: string }[];
    warnings: { field: string; message: string }[];
    duplicate_of?: number;
  }>;
}

/**
 * Cross-sheet relationship validation (LR03 §5): organization → event →
 * edition/venue → admissions/ticket tiers, including duplicates and
 * invalid references. Pure: derived entirely from the parsed rows.
 */
export function validateCrossSheet(rows: SpreadsheetState["rows"]): SpreadsheetState["relationships"] {
  const errors: SpreadsheetState["relationships"]["errors"] = [];
  const warnings: SpreadsheetState["relationships"]["warnings"] = [];
  const checked: string[] = [];
  const txt = (r: SpreadsheetState["rows"][number], k: string) => {
    const v = r.data[k];
    return typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v).trim();
  };
  const clean = (s: string) => s.toLowerCase().replace(/\s+/g, " ");

  const events = rows.filter((r) => r.sheet === "Events" && r.errors.length === 0);
  const admissions = rows.filter((r) => r.sheet === "Admissions" && r.errors.length === 0);
  const venues = rows.filter((r) => r.sheet === "Venues" && r.errors.length === 0);
  const orgs = rows.filter((r) => r.sheet === "Organizations" && r.errors.length === 0);

  /* admissions → events (every tier must reference a declared event) */
  if (admissions.length > 0) {
    checked.push("admissions→events");
    const eventNames = new Set(events.map((r) => clean(txt(r, "event_name"))));
    for (const a of admissions) {
      const ref = clean(txt(a, "event_name"));
      if (ref && !eventNames.has(ref)) {
        errors.push({
          sheet: "Admissions", row: a.row_number, field: "event_name",
          message: `references "${txt(a, "event_name")}" which is not in the Events sheet (match the name exactly)`,
        });
      }
    }
  }

  /* events: in-file duplicate identity (same name + same date) */
  if (events.length > 0) {
    checked.push("events-identity");
    const seen = new Map<string, number>();
    for (const ev of events) {
      const key = `${clean(txt(ev, "event_name"))}|${txt(ev, "start_date")}`;
      if (key !== "|") {
        const first = seen.get(key);
        if (first !== undefined) {
          errors.push({
            sheet: "Events", row: ev.row_number, field: "event_name",
            message: `duplicate event — same name and date as row ${first}`,
          });
        } else {
          seen.set(key, ev.row_number);
        }
      }
      /* paid events should carry at least one tier (warning, not error:
       * free-form schedules may add tiers during review) */
      const kind = txt(ev, "admission_kind").toLowerCase();
      if (kind === "paid") {
        const ref = clean(txt(ev, "event_name"));
        const hasTier = admissions.some((a) => clean(txt(a, "event_name")) === ref);
        if (!hasTier) {
          warnings.push({
            sheet: "Events", row: ev.row_number, field: "admission_kind",
            message: "marked paid but no Admissions row references this event — add ticket tiers or change the admission kind",
          });
        }
      }
      /* rights confirmation required on the event schedule */
      const rights = txt(ev, "rights_confirmation").toLowerCase();
      if (rights === "") {
        errors.push({
          sheet: "Events", row: ev.row_number, field: "rights_confirmation",
          message: "required — confirm (yes) that the organizer has the right to sell tickets for this event",
        });
      } else if (rights !== "yes" && rights !== "no") {
        errors.push({ sheet: "Events", row: ev.row_number, field: "rights_confirmation", message: "must be yes or no" });
      } else if (rights === "no") {
        errors.push({
          sheet: "Events", row: ev.row_number, field: "rights_confirmation",
          message: "this schedule cannot be reviewed for publication without ticket-selling rights — contact listings@tickethive.africa",
        });
      }
    }
  }

  /* events → venues (when a Venues sheet is present, names must resolve;
   * undeclared venues on a schedule without a Venues sheet are a warning) */
  if (events.length > 0 && venues.length > 0) {
    checked.push("events→venues");
    const venueNames = new Set(venues.map((r) => clean(txt(r, "venue_name"))));
    for (const ev of events) {
      const ref = clean(txt(ev, "venue_name"));
      if (ref && !venueNames.has(ref)) {
        errors.push({
          sheet: "Events", row: ev.row_number, field: "venue_name",
          message: `"${txt(ev, "venue_name")}" is not declared in the Venues sheet — add it there or fix the name`,
        });
      }
    }
  } else if (events.length > 0) {
    checked.push("events→venues");
    for (const ev of events) {
      if (txt(ev, "venue_name") === "") {
        warnings.push({ sheet: "Events", row: ev.row_number, field: "venue_name", message: "no venue named — review will ask for it" });
      }
    }
  }

  /* contacts → organizations (when present) */
  const contacts = rows.filter((r) => r.sheet === "Contacts" && r.errors.length === 0);
  if (contacts.length > 0 && orgs.length > 0) {
    checked.push("contacts→organizations");
    const orgNames = new Set(orgs.map((r) => clean(txt(r, "organizer_name"))));
    for (const c of contacts) {
      const ref = clean(txt(c, "organizer_name"));
      if (ref && !orgNames.has(ref)) {
        errors.push({
          sheet: "Contacts", row: c.row_number, field: "organizer_name",
          message: `"${txt(c, "organizer_name")}" is not in the Organizations sheet (match the name exactly)`,
        });
      }
    }
  }

  return { checked, errors, warnings };
}

/**
 * Bind an uploaded spreadsheet to a submission DURABLY (LR03 §5): store the
 * accepted structure + source checksum in spreadsheet_json. Re-upload on a
 * DRAFT/NEEDS_CORRECTION submission REPLACES the previous upload atomically
 * — correction loops can never accumulate duplicate records. The parsed
 * rows come from the API layer's parseSubmissionSpreadsheet (single parse
 * path, single validation vocabulary).
 */
export function setSpreadsheet(
  ref: string,
  bearer: string | null,
  input: {
    filename: string;
    source_sha256: string;
    rows: SpreadsheetState["rows"];
    summary: SpreadsheetState["summary"];
  },
): SpreadsheetState {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  if (!["DRAFT", "NEEDS_CORRECTION"].includes(sub.status)) {
    throw new SubmissionError("NOT_EDITABLE", `this submission can no longer be edited (current status: ${sub.status})`, 409);
  }
  const relationships = validateCrossSheet(input.rows);
  const state: SpreadsheetState = {
    filename: input.filename,
    source_sha256: input.source_sha256,
    uploaded_at: now(),
    ok: input.summary.rows_with_errors === 0 && relationships.errors.length === 0,
    summary: input.summary,
    relationships,
    rows: input.rows,
  };
  const text = JSON.stringify(state);
  if (text.length > 2 * LIMITS.payloadMaxBytes) {
    throw new SubmissionError("SPREADSHEET_TOO_LARGE", "the parsed upload is too large to store — split the schedule", 413);
  }
  touch(sub, { spreadsheet_json: text });
  appendEvent(
    sub, sub.status, "submitter",
    `spreadsheet attached: ${input.filename} (sha256 ${input.source_sha256.slice(0, 12)}…, ${input.summary.rows_read} rows, ${relationships.errors.length} cross-sheet error(s))`,
  );
  return state;
}

/** Parse the stored spreadsheet state (null when none attached). */
export function spreadsheetStateOf(sub: SubmissionRow): SpreadsheetState | null {
  if (!sub.spreadsheet_json) return null;
  try {
    return JSON.parse(sub.spreadsheet_json) as SpreadsheetState;
  } catch {
    return null;
  }
}

/** Strip the legacy client-embedded spreadsheet copy from a payload (the
 * durable server-side binding replaces it — client copies would bloat the
 * 64 KiB payload cap and desynchronize from the reviewed record). */
function stripEmbeddedSpreadsheet(payload: unknown): unknown {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return payload;
  const p = { ...(payload as Record<string, unknown>) };
  delete p.spreadsheet;
  delete p.events; // legacy ad-hoc bulk shape — replaced by the binding
  return p;
}

/* ================================================================== */
/* Public actions                                                        */
/* ================================================================== */

export interface CreateDraftInput {
  path: string;
  submitter_name: string;
  submitter_email: string;
  submitter_org?: string;
  payload?: unknown;
  ip: string;
  user_agent?: string;
}

export function createDraft(input: CreateDraftInput): {
  reference: string;
  manage_token: string;
  verify_expires_at: string;
  /* LR03 §3: exposed for the API layer's delivery call — NEVER leaves the
   * server except inside the delivered message. */
  submission_id: string;
  submitter_email: string;
  verify_token: string;
} {
  rateConsume("create", input.ip, LIMITS.rate.create_per_hour_per_ip, 3600);
  const path = input.path as SubmissionPath;
  if (!SUBMISSION_PATHS.some((d) => d.id === path)) {
    throw new SubmissionError("BAD_PATH", `unknown submission path "${input.path}"`, 422);
  }
  const email = emailOk(input.submitter_email);
  if (!email) throw new SubmissionError("BAD_EMAIL", "a valid submitter email is required", 422);
  const name = strLen(input.submitter_name, 2, 120);
  if (!name) throw new SubmissionError("BAD_NAME", "submitter name is required (2-120 characters)", 422);

  const cleanPayload = stripEmbeddedSpreadsheet(input.payload);
  const payloadText = input.payload === undefined ? JSON.stringify({}) : JSON.stringify(cleanPayload);
  if (payloadText.length > LIMITS.payloadMaxBytes) {
    throw new SubmissionError("PAYLOAD_TOO_LARGE", `payload exceeds ${LIMITS.payloadMaxBytes} bytes`, 413);
  }
  const hash = sha256(canonicalJson({ path, email, payload: cleanPayload ?? {} }));
  const dup = db
    .query("SELECT reference FROM public_submissions WHERE submitter_email = ? AND content_hash = ? AND status NOT IN ('WITHDRAWN','REJECTED')")
    .get(email, hash) as { reference: string } | undefined;
  if (dup) {
    throw new SubmissionError("DUPLICATE", `an active submission with identical content already exists (${dup.reference})`, 409, { existing_reference: dup.reference });
  }

  const id = randomUUID();
  const reference = mintReference();
  const manageToken = randomBytes(24).toString("base64url");
  const verifyToken = randomBytes(24).toString("base64url");
  const verifyExpires = new Date(Date.now() + LIMITS.verifyTokenTtlSec * 1000).toISOString();

  db.query(
    `INSERT INTO public_submissions (id, reference, path, status, payload_json, content_hash, submitter_name, submitter_email, submitter_org,
       verify_token_hash, verify_expires_at, manage_token_hash, submitter_ip_hash, user_agent, created_at, updated_at)
     VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id, reference, path, payloadText, hash, name, email, str(input.submitter_org ?? "") ?? null,
    sha256(verifyToken), verifyExpires, sha256(manageToken), sha256(input.ip), (input.user_agent ?? "").slice(0, 200),
    now(), now(),
  );
  const sub = byRef(reference)!;
  appendEvent(sub, "DRAFT", "submitter", `draft created on the ${path} path`);

  /* LR03 §3 email verification: the token is NOT returned to the caller.
   * The API layer hands it to the delivery contract (local-dev outbox or
   * the approved provider); the DB keeps only its sha256 either way. */
  return { reference, manage_token: manageToken, verify_token: verifyToken, verify_expires_at: verifyExpires, submission_id: id, submitter_email: email };
}

export function saveDraft(ref: string, bearer: string | null, payload: unknown): { status: string; saved_at: string } {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  /* editable while DRAFT (first pass) AND while NEEDS_CORRECTION (the
   * fix-and-resubmit loop — found by the battery 2026-11-27: a submitter
   * whose submission came back for correction must be able to save the
   * fixed payload before resubmitting). */
  if (!["DRAFT", "NEEDS_CORRECTION"].includes(sub.status)) {
    throw new SubmissionError("NOT_EDITABLE", `this submission can no longer be edited (current status: ${sub.status})`, 409);
  }
  const cleanPayload = stripEmbeddedSpreadsheet(payload);
  const text = JSON.stringify(cleanPayload ?? {});
  if (text.length > LIMITS.payloadMaxBytes) {
    throw new SubmissionError("PAYLOAD_TOO_LARGE", `payload exceeds ${LIMITS.payloadMaxBytes} bytes`, 413);
  }
  const hash = sha256(canonicalJson({ path: sub.path, email: sub.submitter_email, payload: cleanPayload ?? {} }));
  touch(sub, { payload_json: text, content_hash: hash });
  appendEvent(sub, sub.status, "submitter", "draft saved");
  return { status: sub.status, saved_at: now() };
}

export function verifyEmail(ref: string, token: string): { verified: boolean; reference: string } {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  if (sub.email_verified_at) return { verified: true, reference: ref };
  if (!token || !sub.verify_token_hash || sha256(token) !== sub.verify_token_hash) {
    throw new SubmissionError("BAD_TOKEN", "invalid verification token", 403);
  }
  if (sub.verify_expires_at && sub.verify_expires_at < now()) {
    throw new SubmissionError("TOKEN_EXPIRED", "verification token expired — request a new one", 410);
  }
  touch(sub, { email_verified_at: now(), verify_token_hash: null, verify_expires_at: null });
  appendEvent(sub, sub.status, "submitter", "email verified");
  return { verified: true, reference: ref };
}

export function resendVerification(ref: string, bearer: string | null): { delivery: string; expires_at: string } {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  rateConsume("resend", ref, LIMITS.rate.resend_per_hour_per_ref, 3600);
  if (sub.email_verified_at) throw new SubmissionError("ALREADY_VERIFIED", "email is already verified", 409);
  const token = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + LIMITS.verifyTokenTtlSec * 1000).toISOString();
  touch(sub, { verify_token_hash: sha256(token), verify_expires_at: expires });
  /* LR03 §3: server-side delivery only — the raw token never appears in
   * any API response. */
  const d = deliverVerificationEmail({
    submission_id: sub.id,
    reference: ref,
    to_email: sub.submitter_email ?? "",
    token,
    expires_at: expires,
  });
  return { delivery: d.delivery, expires_at: expires };
}

/** SUBMITTED → VALIDATING → (NEEDS_CORRECTION | UNDER_REVIEW), machine-run. */
export function submitDraft(ref: string, bearer: string | null, ip: string): SubmitResult {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  if (!["DRAFT", "NEEDS_CORRECTION"].includes(sub.status)) {
    throw new SubmissionError("NOT_SUBMITTABLE", `current status ${sub.status} cannot be (re)submitted`, 409);
  }
  if (!sub.email_verified_at) {
    throw new SubmissionError("EMAIL_NOT_VERIFIED", "verify the submitter email before submitting", 428);
  }
  rateConsume("submit", sub.submitter_email ?? "", LIMITS.rate.submit_per_hour_per_email, 3600);

  const payload = JSON.parse(sub.payload_json ?? "{}");
  const validation = validatePayload(sub.path as SubmissionPath, payload, {
    spreadsheet: spreadsheetStateOf(sub),
  });
  const validationJson = JSON.stringify(validation);

  const from = sub.status;
  db.query("UPDATE public_submissions SET status = 'SUBMITTED', submitted_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), sub.id);
  sub.status = "SUBMITTED";
  appendEvent(sub, "SUBMITTED", "submitter", from === "NEEDS_CORRECTION" ? "corrected and resubmitted" : "submitted for review");
  const s2 = byRef(ref)!;
  db.query("UPDATE public_submissions SET status = 'VALIDATING', updated_at = ? WHERE id = ?").run(now(), sub.id);
  s2.status = "VALIDATING";
  appendEvent(s2, "VALIDATING", "system:validation", "machine validation started");

  const s3 = byRef(ref)!;
  if (validation.ok) {
    db.query("UPDATE public_submissions SET status = 'UNDER_REVIEW', validation_json = ?, updated_at = ? WHERE id = ?").run(validationJson, now(), sub.id);
    appendEvent(s3, "UNDER_REVIEW", "system:validation", `validation passed (${validation.reasons.filter((r) => r.severity === "warning").length} warning(s)) — queued for review`);
  } else {
    db.query("UPDATE public_submissions SET status = 'NEEDS_CORRECTION', validation_json = ?, updated_at = ? WHERE id = ?").run(validationJson, now(), sub.id);
    appendEvent(s3, "NEEDS_CORRECTION", "system:validation", `validation found ${validation.reasons.filter((r) => r.severity === "error").length} error(s)`);
  }
  void ip;
  return submitterView(ref, bearer);
}

export function withdraw(ref: string, bearer: string | null): SubmitResult {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  if (!SUBMITTER_STATUSES.includes(sub.status as SubmissionStatus)) {
    throw new SubmissionError("NOT_WITHDRAWABLE", `current status ${sub.status} cannot be withdrawn`, 409);
  }
  appendEvent(sub, "WITHDRAWN", "submitter", "withdrawn by the submitter");
  db.query("UPDATE public_submissions SET status = 'WITHDRAWN', withdrawn_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), sub.id);
  return submitterView(ref, bearer);
}

/* ================================================================== */
/* Attachments                                                           */
/* ================================================================== */

export function addAttachment(
  ref: string,
  bearer: string | null,
  kind: string,
  filename: string,
  contentBase64: string,
): { id: string; filename: string; content_type: string; size_bytes: number; sha256: string } {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  if (!["DRAFT", "NEEDS_CORRECTION"].includes(sub.status)) {
    throw new SubmissionError("NOT_EDITABLE", "attachments can only be added to drafts or corrections", 409);
  }
  if (!ATTACHMENT_KINDS.includes(kind as (typeof ATTACHMENT_KINDS)[number])) {
    throw new SubmissionError("BAD_KIND", `attachment kind must be one of: ${ATTACHMENT_KINDS.join(", ")}`, 422);
  }
  const existing = (db
    .query("SELECT COUNT(*) AS n FROM submission_attachments WHERE submission_id = ?")
    .get(sub.id) as { n: number }).n;
  if (existing >= LIMITS.attachmentsMaxFiles) {
    throw new SubmissionError("TOO_MANY_FILES", `at most ${LIMITS.attachmentsMaxFiles} attachments per submission`, 413);
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(contentBase64, "base64");
  } catch {
    throw new SubmissionError("BAD_BASE64", "attachment body is not valid base64", 422);
  }
  if (bytes.length === 0) throw new SubmissionError("EMPTY_FILE", "attachment is empty", 422);
  if (bytes.length > LIMITS.attachmentMaxBytes) {
    throw new SubmissionError("FILE_TOO_LARGE", `attachments are capped at ${LIMITS.attachmentMaxBytes / 1024 / 1024} MiB`, 413);
  }
  const sniffed = sniffMime(new Uint8Array(bytes));
  if (!sniffed || !ATTACHMENT_MIME_OK.includes(sniffed)) {
    throw new SubmissionError(
      "UNSUPPORTED_TYPE",
      "attachments must be real PNG, JPEG, WebP images or PDF documents (content inspected)",
      415,
    );
  }
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "application/pdf": "pdf" }[sniffed]!;
  /* filename: basename only, hostile characters stripped, length-bounded */
  const safeName = (filename ?? "file")
    .split(/[\\/]/)
    .pop()!
    .replace(/[^A-Za-z0-9._ -]/g, "_")
    .replace(/\.{2,}/g, ".")
    .slice(0, 120) || `attachment.${ext}`;

  const id = randomUUID();
  const stored = `${id}.${ext}`;
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../data/submission-attachments");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, stored), bytes);

  const digest = createHash("sha256").update(bytes).digest("hex");
  db.query(
    "INSERT INTO submission_attachments (id, submission_id, kind, filename, content_type, size_bytes, sha256, stored_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(id, sub.id, kind, safeName, sniffed, bytes.length, digest, stored, now());
  appendEvent(sub, sub.status, "submitter", `attachment added: ${safeName} (${kind}, ${bytes.length} bytes, sha256 ${digest.slice(0, 12)}…)`);
  return { id, filename: safeName, content_type: sniffed, size_bytes: bytes.length, sha256: digest };
}

export interface SubmissionAttachmentMeta {
  id: string;
  kind: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
}

export function listAttachments(submissionId: string): SubmissionAttachmentMeta[] {
  return db
    .query("SELECT id, kind, filename, content_type, size_bytes, sha256, created_at FROM submission_attachments WHERE submission_id = ? ORDER BY created_at")
    .all(submissionId) as SubmissionAttachmentMeta[];
}

export function attachmentBytes(ref: string, attachmentId: string): { bytes: Buffer; content_type: string; filename: string } {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  const row = db
    .query("SELECT filename, content_type, stored_path FROM submission_attachments WHERE id = ? AND submission_id = ?")
    .get(attachmentId, sub.id) as { filename: string; content_type: string; stored_path: string } | undefined;
  if (!row) throw new SubmissionError("NOT_FOUND", "no such attachment on this submission", 404);
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../data/submission-attachments");
  if (!existsSync(join(dir, row.stored_path))) {
    throw new SubmissionError("GONE", "attachment bytes are missing from storage", 410);
  }
  /* re-verify the bytes still sniff to the recorded type (tamper tripwire) */
  const bytes = readFileSync(join(dir, row.stored_path));
  const sniffed = sniffMime(new Uint8Array(bytes));
  if (!sniffed || sniffed !== row.content_type) {
    throw new SubmissionError("INTEGRITY", "attachment content no longer matches its recorded type", 409);
  }
  return { bytes, content_type: row.content_type, filename: row.filename };
}

/* ================================================================== */
/* Read models                                                           */
/* ================================================================== */

export interface SubmitResult {
  reference: string;
  path: string;
  status: SubmissionStatus;
  email_verified: boolean;
  validation: { ok: boolean; reasons: ValidationReason[] } | null;
  payload: unknown;
  events: { from_status: string | null; to_status: string; actor: string; note: string; created_at: string }[];
  attachments: { id: string; kind: string; filename: string; content_type: string; size_bytes: number }[];
  updated_at: string | null;
}

export function submitterView(ref: string, bearer: string | null): SubmitResult {
  const sub = byRef(ref);
  if (!sub) throw new SubmissionError("NOT_FOUND", "no submission with that reference", 404);
  requireManageToken(sub, bearer);
  return {
    reference: sub.reference,
    path: sub.path,
    status: sub.status as SubmissionStatus,
    email_verified: !!sub.email_verified_at,
    validation: sub.validation_json ? JSON.parse(sub.validation_json) : null,
    payload: sub.payload_json ? JSON.parse(sub.payload_json) : {},
    events: (db
      .query("SELECT from_status, to_status, actor, note, created_at FROM submission_events WHERE submission_id = ? ORDER BY created_at")
      .all(sub.id) as { from_status: string | null; to_status: string; actor: string; note: string; created_at: string }[]),
    attachments: listAttachments(sub.id),
    updated_at: sub.updated_at,
  };
}

/** Reviewer list + counters (Section 6 workspace). */
export function reviewList(filters: { status?: string; path?: string; q?: string }) {
  const where: string[] = [];
  const args: (string)[] = [];
  if (filters.status) { where.push("status = ?"); args.push(filters.status); }
  if (filters.path) { where.push("path = ?"); args.push(filters.path); }
  if (filters.q) { where.push("(reference LIKE ? OR submitter_email LIKE ? OR submitter_org LIKE ?)"); const like = `%${filters.q}%`; args.push(like, like, like); }
  const rows = db
    .query(
      `SELECT id, reference, path, status, submitter_name, submitter_email, submitter_org, email_verified_at,
              content_hash, created_at, updated_at, submitted_at, reviewed_by, reviewed_at, linked_org_id, linked_series_id,
              (payload_json IS NOT NULL) AS has_payload,
              (SELECT COUNT(*) FROM submission_attachments a WHERE a.submission_id = public_submissions.id) AS attachment_count
       FROM public_submissions ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY CASE status
          WHEN 'SUBMITTED' THEN 0 WHEN 'VALIDATING' THEN 1 WHEN 'NEEDS_CORRECTION' THEN 2 WHEN 'UNDER_REVIEW' THEN 3
          WHEN 'VERIFIED' THEN 4 WHEN 'APPROVED_FOR_PUBLICATION' THEN 5 WHEN 'REJECTED' THEN 6 WHEN 'WITHDRAWN' THEN 7 ELSE 8 END,
         updated_at DESC`,
    )
    .all(...args);
  const counts: Record<string, number> = {};
  for (const r of db.query("SELECT status, COUNT(*) AS n FROM public_submissions GROUP BY status").all() as { status: string; n: number }[]) {
    counts[r.status] = r.n;
  }
  return { submissions: rows, counts };
}

/** Reviewer detail — adds provenance + similar-identity hints (anti-impersonation). */
export function reviewDetail(idOrRef: string) {
  const sub = (db.query(`SELECT ${SUBMISSION_COLS} FROM public_submissions WHERE id = ? OR reference = ?`).get(idOrRef, idOrRef) as SubmissionRow | undefined) ?? null;
  if (!sub) throw new SubmissionError("NOT_FOUND", "no such submission", 404);
  const payload = sub.payload_json ? JSON.parse(sub.payload_json) : {};
  const orgName = str((payload as any)?.organization?.name) ?? str((payload as any)?.event?.venue_name);
  let similarOrgs: { id: string; name: string; market: string | null; city: string | null; verified: number }[] = [];
  if (orgName) {
    const needle = orgName.toLowerCase().replace(/\s+/g, "");
    similarOrgs = (db
      .query("SELECT id, name, market, city, verified FROM crm_organizations")
      .all() as { id: string; name: string; market: string | null; city: string | null; verified: number }[])
      .filter((o) => {
        const hay = o.name.toLowerCase().replace(/\s+/g, "");
        return hay.includes(needle) || needle.includes(hay);
      })
      .slice(0, 5);
  }
  const linkedOrg = sub.linked_org_id
    ? (db.query("SELECT id, name, market, city FROM crm_organizations WHERE id = ?").get(sub.linked_org_id) as { id: string; name: string; market: string | null; city: string | null } | undefined) ?? null
    : null;
  return {
    submission: {
      id: sub.id,
      reference: sub.reference,
      path: sub.path,
      status: sub.status,
      payload,
      content_hash: sub.content_hash,
      submitter_name: sub.submitter_name,
      submitter_email: sub.submitter_email,
      submitter_org: sub.submitter_org,
      email_verified_at: sub.email_verified_at,
      submitter_ip_hash: sub.submitter_ip_hash,
      user_agent: sub.user_agent,
      validation: sub.validation_json ? JSON.parse(sub.validation_json) : null,
      spreadsheet: sub.spreadsheet_json ? JSON.parse(sub.spreadsheet_json) : null,
      reviewed_by: sub.reviewed_by,
      reviewed_at: sub.reviewed_at,
      decision_notes: sub.decision_notes,
      linked_org_id: sub.linked_org_id,
      linked_series_id: sub.linked_series_id,
      created_at: sub.created_at,
      submitted_at: sub.submitted_at,
      updated_at: sub.updated_at,
    },
    events: db
      .query("SELECT from_status, to_status, actor, note, created_at FROM submission_events WHERE submission_id = ? ORDER BY created_at")
      .all(sub.id),
    attachments: listAttachments(sub.id),
    similar_orgs: similarOrgs,
    linked_org: linkedOrg,
  };
}

/** Reviewer transitions (Section 5 role rules). */
export function reviewerTransition(
  idOrRef: string,
  to: string,
  actor: { email: string; role: string },
  note?: string,
): ReturnType<typeof reviewDetail> {
  const sub = (db.query(`SELECT ${SUBMISSION_COLS} FROM public_submissions WHERE id = ? OR reference = ?`).get(idOrRef, idOrRef) as SubmissionRow | undefined) ?? null;
  if (!sub) throw new SubmissionError("NOT_FOUND", "no such submission", 404);
  const target = to as SubmissionStatus;
  const allowed = STATE_MACHINE[sub.status as SubmissionStatus] ?? [];
  if (!allowed.includes(target)) {
    throw new SubmissionError("ILLEGAL_TRANSITION", `${sub.status} → ${to} is not a legal transition`, 409, { from: sub.status, allowed });
  }
  /* role rules: staff drive the review queue; VERIFIED and the publication
   * authorization are admin decisions, and only an admin may pull a
   * VERIFIED submission back (release-control posture). */
  const adminOnly: SubmissionStatus[] = ["VERIFIED", "APPROVED_FOR_PUBLICATION"];
  if (adminOnly.includes(target) && actor.role !== "admin") {
    throw new SubmissionError("ADMIN_REQUIRED", `${to} is an admin decision (release control)`, 403);
  }
  if (sub.status === "VERIFIED" && target !== "APPROVED_FOR_PUBLICATION" && actor.role !== "admin") {
    throw new SubmissionError("ADMIN_REQUIRED", `only an admin can move a VERIFIED submission back to ${to}`, 403);
  }
  const reviewerTargets: SubmissionStatus[] = ["UNDER_REVIEW", "NEEDS_CORRECTION", "VERIFIED", "APPROVED_FOR_PUBLICATION", "REJECTED"];
  if (!reviewerTargets.includes(target)) {
    throw new SubmissionError("NOT_REVIEWER_TARGET", `reviewers cannot move a submission to ${to}`, 403);
  }
  appendEvent(sub, target, `${actor.email} (${actor.role})`, note?.slice(0, 2000) ?? `moved to ${target}`);
  db.query("UPDATE public_submissions SET status = ?, reviewed_by = ?, reviewed_at = ?, decision_notes = COALESCE(?, decision_notes), updated_at = ? WHERE id = ?")
    .run(target, actor.email, now(), note ?? null, now(), sub.id);
  return reviewDetail(sub.id);
}

/** Link an approved submission to existing catalog identities (admin). */
export function linkIdentities(
  idOrRef: string,
  actor: { email: string; role: string },
  link: { org_id?: string; series_id?: string },
): ReturnType<typeof reviewDetail> {
  const sub = (db.query(`SELECT ${SUBMISSION_COLS} FROM public_submissions WHERE id = ? OR reference = ?`).get(idOrRef, idOrRef) as SubmissionRow | undefined) ?? null;
  if (!sub) throw new SubmissionError("NOT_FOUND", "no such submission", 404);
  if (actor.role !== "admin") throw new SubmissionError("ADMIN_REQUIRED", "identity linkage is an admin decision", 403);
  if (sub.status !== "APPROVED_FOR_PUBLICATION" && sub.status !== "VERIFIED") {
    throw new SubmissionError("NOT_LINKABLE", "linkage applies to VERIFIED or APPROVED_FOR_PUBLICATION submissions", 409);
  }
  if (link.org_id) {
    const org = db.query("SELECT id, name FROM crm_organizations WHERE id = ?").get(link.org_id);
    if (!org) throw new SubmissionError("BAD_ORG", "no catalog organization with that id", 422);
  }
  if (link.series_id) {
    const series = db.query("SELECT id FROM event_series WHERE id = ?").get(link.series_id);
    if (!series) throw new SubmissionError("BAD_SERIES", "no catalog series with that id", 422);
  }
  appendEvent(
    sub, sub.status, `${actor.email} (${actor.role})`,
    `identity linkage: org ${link.org_id ?? "—"} · series ${link.series_id ?? "—"}`,
  );
  touch(sub, { linked_org_id: link.org_id ?? sub.linked_org_id, linked_series_id: link.series_id ?? sub.linked_series_id });
  return reviewDetail(sub.id);
}

/** The full audit feed (workspace Audit tab). */
export function auditFeed(limit = 200) {
  return db
    .query(
      `SELECT e.from_status, e.to_status, e.actor, e.note, e.created_at, s.reference, s.path
       FROM submission_events e JOIN public_submissions s ON s.id = e.submission_id
       ORDER BY e.created_at DESC LIMIT ?`,
    )
    .all(limit);
}

/* ================================================================== */
/* Bootstrap                                                             */
/* ================================================================== */

export function ensureSubmissionBootstrap(): void {
  ensureSubmissionSchema();
}
