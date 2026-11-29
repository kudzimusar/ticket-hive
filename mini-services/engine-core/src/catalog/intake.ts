/**
 * TicketHive engine-core — catalog intake parser (PURE functions).
 * TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-d (Agent B — Data Intelligence &
 * Workbook Normalization Specialist).
 *
 * Parses the Owner-exported workbook (.xlsx) or its flattened CSV twin
 * (leading `tab` column, union column set) into normalized, validated,
 * content-hashed rows plus a deterministic disposition plan — implementing
 * platform/ops/research/catalog-ingest-data-contract-2026-11-26.md.
 *
 * PURITY CONTRACT (binding for Agent D's route wiring):
 *  - No imports from ./db (or any DB layer), no route handlers, no side
 *    effects, no wall-clock reads. Every output is a pure function of the
 *    input bytes/text. `bun --hot` safe: this module imports nothing that
 *    touches the running engine.
 *  - Nothing here writes commerce, publication or payment paths. A parsed
 *    price is a SOURCE_OBSERVED fact about the past, never an offer.
 *
 * PROVENANCE (contract §0): the demonstration fixture
 * (mini-services/engine-core/fixtures/catalog-fixture-r2.xlsx) is
 * directive-derived demo data, NOT the Google workbook snapshot (which
 * returned 401 and was never accessed). When the Owner exports the real
 * workbook it is a drop-in replacement for these same functions.
 *
 * Notable implementation decisions (deviations/extensions vs the contract,
 * full list in the task report):
 *  - date_precision vocabulary uses the engine schema's FULL|DAY|MONTH|YEAR|
 *    UNKNOWN (schema.ts CHECK constraint) — FULL = date + observed local
 *    time. The UI client type narrows this (DAY|MONTH|YEAR); Agent D maps
 *    FULL→DAY when surfacing time separately (time_local is carried too).
 *  - market_scope vocabulary uses schema values OPERATIONAL|RESEARCH_ONLY
 *    (the workbook cell says OPERATIONAL_MARKET; contract §3.4 name).
 *  - utc_derived is derived ONLY when date_precision=FULL and the timezone
 *    is in the verified allowlist; derivation uses Intl (DST-correct), never
 *    a second stored local time. Otherwise null (+ reason UTC_NOT_DERIVED
 *    when a FULL-precision row was blocked by an unverified/missing tz).
 *  - Formula-injection defense (§3.5): EVERY cell is neutralized in the
 *    normalized payload (leading ' escape for = + - @); the raw text is
 *    preserved in RawRow for Agent D's raw_json. Cells that arrive already
 *    neutralized (the CSV export form `'=…`) are detected and flagged too,
 *    so the xlsx and CSV paths converge on identical payloads/hashes.
 *  - SheetJS 0.18.5 DROPS formula cells whose cached value is empty
 *    (`<c><f>…</f><v></v></c>` parses to a stub that sheet_to_json omits —
 *    verified against the fixture's EVT-9003 cell). parseIntakeXlsx reads
 *    with sheetStubs+cellFormula and overlays `"=" + cell.f` from the cell
 *    map so the raw formula string form survives parsing.
 */
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { PROFILE_KEY, FLAGS_KEY } from "./intake-profiles";

/* ================================================================== */
/* Public types                                                        */
/* ================================================================== */

/** One raw worksheet row: every cell coerced to text, tab + position kept. */
export interface RawRow {
  /** Worksheet name (xlsx) or leading `tab` column value (CSV). */
  tab: string;
  /** 1-based physical row number in the source (header row = 1). */
  rowIndex: number;
  /** Column name → raw cell text (NOT yet injection-neutralized). */
  cells: Record<string, string>;
}

/** Registry entity a tab maps to (documentation tabs → UNKNOWN).
 * R3 expansion (directive §3.3): the eight additional tabs of the expanded
 * 2027 workbook get first-class entity types — never silently dropped. */
export type EntityType =
  | "ORGANIZATION" | "CONTACT" | "OUTREACH" | "SERIES" | "EDITION"
  | "PRICING" | "VENUE" | "OCR" | "SOURCE" | "RESEARCH"
  | "DEMO_CANDIDATE" | "ENGINE_STAGING"
  | "TALENT" | "SHOW_DATE_RESEARCH" | "TALENT_APPEARANCE" | "GENRE_EXPANSION"
  | "APPROACH_DEMO" | "RISK_LOG" | "AUDIENCE_EVIDENCE"
  | "UNKNOWN";

/** Date observability of a date-bearing field (schema.ts vocabulary). */
export type DatePrecision = "FULL" | "DAY" | "MONTH" | "YEAR" | "UNKNOWN";

export interface NormalizedRow {
  tab: string;
  rowIndex: number;
  /** Workbook id preserved verbatim (EVT-/ORG-/…), null when absent. */
  externalId: string | null;
  entityType: EntityType;
  /** Typed payload per entity; field names aligned to schema.ts / contract §4. */
  normalized: Record<string, unknown>;
  /** sha256 hex of the canonical JSON of { tab, normalized } (rowIndex excluded). */
  contentHash: string;
  validationStatus: "VALID" | "NEEDS_REVIEW" | "INVALID";
  /** Machine-stable reason codes, insertion-ordered, de-duplicated. */
  validationReasons: string[];
}

export interface RowPlan extends NormalizedRow {
  disposition: "ACCEPTED" | "DUPLICATE" | "QUARANTINED" | "CONFLICT";
  /** Joined reason codes for QUARANTINED rows; "DUPLICATE_ROW"; "" for ACCEPTED. */
  dispositionReason: string;
}

export interface PlanSummary {
  read: number;
  valid: number;
  invalid: number;
  needsReview: number;
  duplicates: number;
  quarantined: number;
  accepted: number;
  /** Always 0 in the plan pass — conflicts need DB state (Agent D). */
  conflicts: number;
}

/* ================================================================== */
/* Validation vocabulary (contract §3, §4; Dictionary tab)              */
/* ================================================================== */

const TZ_ALLOWLIST: readonly string[] = [
  "Africa/Harare", "Africa/Johannesburg", "Europe/London", "Australia/Perth",
  "Asia/Dubai", "UTC", "Africa/Lagos", "Africa/Nairobi",
  "America/New_York", "America/Los_Angeles", "Europe/Berlin",
];
const TZ_SHAPE = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/;

/**
 * ISO-4217 minor-unit exponent map (never guessed, §3.3). The task's nine
 * supported currencies plus the three the data contract names explicitly
 * (KWD/BHD = 3, JPY = 0). A shape-valid code outside this map (e.g. BRL)
 * → CURRENCY_UNSUPPORTED (review tier): a real ISO code this engine cannot
 * yet price; a shape-invalid value (e.g. "ZWL99") → CURRENCY_INVALID.
 */
const CURRENCY_EXPONENT: Record<string, number> = {
  USD: 2, ZAR: 2, GBP: 2, AUD: 2, AED: 2, EUR: 2, KES: 2, NGN: 2, GHS: 2,
  KWD: 3, BHD: 3, JPY: 0,
};
const ISO_CURRENCY_SHAPE = /^[A-Z]{3}$/;

/** Country → market_scope matrix (contract §3.4, binding). */
const MARKET_MATRIX: Record<string, "OPERATIONAL" | "RESEARCH_ONLY"> = {
  ZW: "OPERATIONAL", ZA: "OPERATIONAL",
  GB: "RESEARCH_ONLY", AU: "RESEARCH_ONLY", AE: "RESEARCH_ONLY", US: "RESEARCH_ONLY",
  CA: "RESEARCH_ONLY", // MASTER_V2: the workbook's CA diaspora rows are market_extension research
};

/* Suffix 1..12: MASTER_V2 source rows use short mnemonic ids (SRC-R,
 * SRC-ZITF) after prefix normalization — see intake-profiles.ts.
 * R3 expansion prefixes (directive §3.3): talent, show-date research,
 * appearances, genre expansion, approach demos, risk log, audience
 * evidence. */
const EXTERNAL_ID_SHAPE = /^(EVT|ORG|EDT|PRC|VEN|CON|OUT|DEM|STG|OCR|SRC|RSQ|TAL|SDR|TAP|GEX|APD|RRL|AUE)-[A-Za-z0-9]{1,12}$/;

const TAB_ENTITY: Record<string, EntityType> = {
  "Master events": "SERIES",
  "Organizations": "ORGANIZATION",
  "Editions": "EDITION",
  "Pricing": "PRICING",
  "Venues": "VENUE",
  "Contacts": "CONTACT",
  "Outreach": "OUTREACH",
  "Demo catalogue": "DEMO_CANDIDATE",
  "Engine staging": "ENGINE_STAGING",
  "OCR intake": "OCR",
  "Sources": "SOURCE",
  "Research queue": "RESEARCH",
  // R3 expansion tabs (directive §3.3 — the expanded 2027 workbook)
  "Talent directory": "TALENT",
  "Show dates research": "SHOW_DATE_RESEARCH",
  "Talent appearances": "TALENT_APPEARANCE",
  "Genre expansion": "GENRE_EXPANSION",
  "Approach and demos": "APPROACH_DEMO",
  "Research & risk log": "RISK_LOG",
  "Audience evidence": "AUDIENCE_EVIDENCE",
};
const TAB_ID_PREFIX: Record<string, string> = {
  "Master events": "EVT", "Organizations": "ORG", "Editions": "EDT",
  "Pricing": "PRC", "Venues": "VEN", "Contacts": "CON", "Outreach": "OUT",
  "Demo catalogue": "DEM", "Engine staging": "STG", "OCR intake": "OCR",
  "Sources": "SRC", "Research queue": "RSQ",
  // R3 expansion (deterministic prefixes; IDs derive when the sheet carries none)
  "Talent directory": "TAL", "Show dates research": "SDR",
  "Talent appearances": "TAP", "Genre expansion": "GEX",
  "Approach and demos": "APD", "Research & risk log": "RRL",
  "Audience evidence": "AUE",
};
/** Documentation tabs: fixed logical columns (never domain rows, §4.1/§4.14/§4.15). */
const DOC_TAB_COLUMNS: Record<string, string[]> = {
  "Read me": ["key", "value", "notes"],
  "Repo mapping": ["workbook_tab", "target_entity", "proposed_table", "proposed_api_route", "owner_agent", "notes"],
  "Dictionary": ["term", "allowed_values", "definition", "notes"],
  // R3: the expanded workbook's guide tab is documentation — passthrough rows
  "EXPANSION GUIDE": ["section", "guidance", "notes"],
};

/* MASTER_V2 convergence (LR03 §4): the real workbook's own classification
 * vocabulary — the Owner's suggested_engine_category values (festival,
 * music, sports, gospel, family, comedy, theatre) plus the Organizations
 * tab's sector values — join the enum as-is. Nothing is force-mapped
 * (Gospel stays gospel, never "music"); unmapped values keep the
 * out-of-enum review tier. */
const SECTORS = [
  "music", "festival", "sports", "exhibition", "awards", "gala",
  "gospel", "family", "comedy", "theatre",
  "football", "cricket", "rugby", "golf", "running", "motorsport",
  "church", "culture", "arts", "community", "education", "business",
  "conference", "charity", "lifestyle", "agricultural_show", "venue",
];
const SERIES_ENTITY_TYPES = ["SERIES", "BRAND", "LEAGUE"];
const SERIES_STATUSES = ["ACTIVE", "DISCONTINUED"];
const SERIES_DATE_STATUSES = ["DATED", "RECURRING", "UNDATED_FUTURE", "MISSING"];
const EDITION_STATUSES = ["HISTORICAL", "CONFIRMED", "PROVISIONAL", "UNCONFIRMED"];
const EVIDENCE_CLASSES = ["VERIFIED_FACT", "OBSERVATION", "LEGACY_OBSERVATION"];
const OBSERVATION_TYPES = ["SOURCE_OBSERVED", "AUTHORIZED_OFFER"];
const PRICE_BASES = ["ADVANCE", "DOOR", "VIP", "TABLE", "UNSPECIFIED"];
const ORG_TYPES = ["PROMOTER", "FOUNDATION", "ASSOCIATION", "GOVERNING_BODY", "LEAGUE_BODY", "VENUE_OPERATOR"];
const PRIORITIES = ["HIGH", "MEDIUM", "LOW"];
const LEAD_STAGES = ["NEW", "RESEARCHING", "UNCONTACTED", "CONTACTED", "QUALIFIED", "CLOSED"]; // CLOSED: MASTER_V2 "Historical closed"
const VENUE_TYPES = ["STADIUM", "GROUND", "ARENA", "HALL", "OPEN_AIR", "CONVENTION_CENTRE", "EXHIBITION_PARK", "BALLROOM"];
const CONTACT_EVIDENCE = ["PUBLISHED_OFFICIAL", "PUBLIC_DIRECTORY"];
const OUTREACH_CHANNELS = ["EMAIL", "WHATSAPP", "PHONE", "IN_PERSON", "NONE"];
const OUTREACH_STATUSES = ["UNCONTACTED", "CONTACTED", "RESPONDED", "BOUNCED", "CLOSED"]; // CLOSED: MASTER_V2 "Historical closed"
const DEMO_STATUSES = ["READY", "INCOMPLETE", "RIGHTS_RESTRICTED", "HISTORICAL_ONLY", "UNSUPPORTED_MARKET", "DEFERRED"];
const STAGING_ENTITIES = ["DEMO_EVENT", "DEMO_ORG", "DEMO_VENUE", "REFERENCE_EDITION"];
const VISIBILITIES = ["PRIVATE_DEMO", "STAFF_ONLY"];
const OCR_ARTIFACT_TYPES = ["POSTER", "FLYER", "BROCHURE"];
const OCR_QUEUE_STATUSES = ["QUEUED", "FAILED", "EXTRACTED_PENDING_REVIEW"];
const SOURCE_TYPES = ["OFFICIAL_SITE", "NEWS", "SOCIAL", "PUBLIC_DIRECTORY", "PRIMARY_EMAIL", "ARCHIVE"];
const SOURCE_RELIABILITIES = ["HIGH", "MEDIUM", "LOW"];
const RESEARCH_STATUSES = ["OPEN", "IN_PROGRESS", "BLOCKED", "DONE"];

/* R3 expansion vocabularies (directive §3.3/§9). These describe OBSERVED
 * research facts; nothing here authorizes contact or commerce. Talent kinds
 * separate performer identities from organizer identities (directive §9,
 * integration rule 9). */
const TALENT_KINDS = ["COMEDIAN", "MUSICIAN", "GOSPEL_ARTIST", "CHOIR", "DANCE", "ACTOR", "POET", "DANCEHALL", "SUNGURA", "HIP_HOP", "AMAPIANO", "JAZZ", "MBIRA", "AFRO_JAZZ", "WORSHIP_LEADER", "PREACHER", "HOST", "DJ", "OTHER"];
const APPEARANCE_ROLES = ["HEADLINER", "SUPPORT", "GUEST", "HOST", "PERFORMER", "SPEAKER"];
const SHOW_DATE_STATUSES = ["CONFIRMED", "TENTATIVE", "HISTORICAL", "CANCELLED", "RUMOURED"];
const RISK_SEVERITIES = ["HIGH", "MEDIUM", "LOW"];
const RISK_STATUSES = ["OPEN", "MITIGATED", "ACCEPTED", "ESCALATED"];
const AUDIENCE_EVIDENCE_KINDS = ["ATTENDANCE_REPORTED", "VENUE_CAPACITY", "SOCIAL_FOLLOWING", "TICKET_SALES_REPORTED", "PRESS_REPORT", "STREAMING_STATS"];
const APPROACH_PRIORITIES = ["P1", "P2", "P3"];
const GENRE_PROPOSAL_STATUSES = ["PROPOSED", "APPROVED", "REJECTED"]; // staff decisions only

/** Reason codes that hard-quarantine a row (contract quarantine conditions). */
const INVALID_REASONS = new Set([
  "ID_MISSING", "MALFORMED_EXTERNAL_ID",
  "CURRENCY_INVALID", "UNPARSEABLE_AMOUNT", "INVERTED_RANGE",
  "MARKET_UNSUPPORTED", "MARKET_SCOPE_MISMATCH",
  "TZ_INVALID", "CONTACTED_WITHOUT_DATE", "BLOCKED_WITHOUT_REASON",
  "COMMERCE_NOT_BLOCKED", "EDITION_WITHOUT_DATE", "PERSONAL_DATA_SUSPECTED",
  "DEMO_STATUS_OUT_OF_ENUM", "DEMO_SCOPE_INVALID",
  "SECTOR_OUT_OF_ENUM", "SERIES_ENTITY_TYPE_OUT_OF_ENUM", "SERIES_STATUS_OUT_OF_ENUM",
  "SERIES_DATE_STATUS_OUT_OF_ENUM", "EDITION_STATUS_OUT_OF_ENUM", "EVIDENCE_CLASS_OUT_OF_ENUM",
  "OBSERVATION_TYPE_OUT_OF_ENUM", "PRICE_BASIS_OUT_OF_ENUM", "ORG_TYPE_OUT_OF_ENUM",
  "PRIORITY_OUT_OF_ENUM", "LEAD_STAGE_OUT_OF_ENUM", "VENUE_TYPE_OUT_OF_ENUM",
  "CONTACT_EVIDENCE_OUT_OF_ENUM", "OUTREACH_CHANNEL_OUT_OF_ENUM", "OUTREACH_STATUS_OUT_OF_ENUM",
  "STAGING_ENTITY_OUT_OF_ENUM", "VISIBILITY_OUT_OF_ENUM", "QUEUE_STATUS_OUT_OF_ENUM",
  "ARTIFACT_TYPE_OUT_OF_ENUM", "SOURCE_TYPE_OUT_OF_ENUM", "RELIABILITY_OUT_OF_ENUM",
  "RESEARCH_STATUS_OUT_OF_ENUM",
]);

/** Advisory reason codes: surfaced to the reviewer, row stays VALID. */
const ADVISORY_REASONS = new Set([
  "FORMULA_NEUTRALIZED", "MARKET_RESEARCH_ONLY", "UTC_NOT_DERIVED",
  "ALIAS_REVIEW", "UNDATED_FUTURE_SERIES", "HISTORICAL_EDITION",
  "DOCUMENTATION_ROW", "UNKNOWN_TAB", "NO_RIGHTS_RECORDED", "EXPONENT_MISMATCH",
  /* source-profile adapter stamps (intake-profiles.ts) */
  "SOURCE_PROFILE_MASTER_V2", "VOCAB_MAPPED", "ID_DERIVED", "ID_NORMALIZED", "EVIDENCE_MAPPED",
  /* R3 expansion advisories (directive §3.2/§3.3) */
  "LEGACY_PLACEHOLDER_SUSPECT", // the `95` blank-cell token: preserved, never a date/contact
  "SOURCE_PROFILE_MASTER_V2_EXPANDED",
]);

/* ================================================================== */
/* Small pure helpers                                                  */
/* ================================================================== */

/** Trimmed cell text, or null when absent/blank. */
function pick(cells: Record<string, string>, key: string): string | null {
  const raw = cells[key];
  if (raw === undefined) return null;
  const t = raw.trim();
  return t === "" ? null : t;
}

/** Enum field: trimmed, optional upper-casing, out-of-enum → reason code. */
function enumVal(
  cells: Record<string, string>, key: string, allowed: readonly string[],
  reason: string, reasons: string[], upper = true,
): string | null {
  const raw = pick(cells, key);
  if (raw === null) return null;
  const v = upper ? raw.toUpperCase() : raw;
  if (!allowed.includes(v)) reasons.push(reason);
  return v;
}

/** Integer cell; non-numeric non-blank → reason code (row flagged). */
function parseIntCell(raw: string | null, reason: string, reasons: string[]): number | null {
  if (raw === null) return null;
  if (!/^-?\d+$/.test(raw)) {
    reasons.push(reason);
    return null;
  }
  return Number(raw);
}

/** ISO-3166 alpha-2 country, upper-cased. */
function normCountry(raw: string | null): string | null {
  return raw === null ? null : raw.toUpperCase();
}

/* ---------- formula-injection defense (contract §3.5) ---------- */

const INJECTION_PREFIXES = ["=", "+", "-", "@"] as const;

/** Contract §3.5 neutralization: untrusted leading char → `'` escape. */
export function neutralizeCell(v: string): string {
  const t = v.trimStart();
  for (const p of INJECTION_PREFIXES) {
    if (t.startsWith(p)) return "'" + v;
  }
  return v;
}

/**
 * True when a cell is (or was) formula-injection material: its raw trimmed
 * form starts with `= + - @`, or it arrives already neutralized (`'=…` —
 * the CSV export form). Exposed so Agent D can re-check raw_json cells.
 */
export function detectFormulaInjection(v: string): boolean {
  const t = v.trim();
  if (t === "") return false;
  for (const p of INJECTION_PREFIXES) {
    if (t.startsWith(p)) return true;
    if (t.startsWith("'" + p)) return true;
  }
  return false;
}

/* ---------- dates (contract §3.1 — original local, never invented) ---------- */

interface ParsedDate {
  /** Original local date string, kept verbatim (trimmed), null when blank. */
  value: string | null;
  precision: DatePrecision;
  /** Observed local time HH:MM 24h (only when observed, never inferred). */
  timeLocal: string | null;
  timeUnparseable: boolean;
}

function validCalendarDate(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function validMonth(ym: string): boolean {
  const mo = Number(ym.slice(5));
  return mo >= 1 && mo <= 12;
}

function parseTimeCell(t: string | null): { timeLocal: string | null; unparseable: boolean } {
  if (t === null) return { timeLocal: null, unparseable: false };
  if (/^\d{2}:\d{2}$/.test(t)) {
    const [hh, mm] = t.split(":").map(Number);
    if (hh <= 23 && mm <= 59) return { timeLocal: t, unparseable: false };
  }
  return { timeLocal: null, unparseable: true };
}

/**
 * Derive date_precision from the ORIGINAL cell shape — never converts the
 * value, never invents a time or end date (§3.6 inference-forbidden).
 * FULL = YYYY-MM-DD + observed HH:MM (embedded `YYYY-MM-DDTHH:MM` or a
 * separate time column); DAY = YYYY-MM-DD; MONTH = YYYY-MM; YEAR = YYYY.
 */
function parseDateCell(dateCell: string | null, timeCell?: string | null): ParsedDate {
  const time = parseTimeCell(timeCell ?? null);
  const d = dateCell;
  if (d === null) {
    return { value: null, precision: "UNKNOWN", timeLocal: time.timeLocal, timeUnparseable: time.unparseable };
  }
  let datePart = d;
  let embeddedTime: string | null = null;
  const embedded = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(d);
  if (embedded) {
    datePart = embedded[1];
    embeddedTime = embedded[2];
  }
  const timeLocal = time.timeLocal ?? embeddedTime;
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    if (!validCalendarDate(datePart)) {
      return { value: d, precision: "UNKNOWN", timeLocal, timeUnparseable: time.unparseable };
    }
    return { value: datePart, precision: timeLocal ? "FULL" : "DAY", timeLocal, timeUnparseable: time.unparseable };
  }
  if (/^\d{4}-\d{2}$/.test(datePart)) {
    if (!validMonth(datePart)) {
      return { value: d, precision: "UNKNOWN", timeLocal, timeUnparseable: time.unparseable };
    }
    return { value: datePart, precision: "MONTH", timeLocal, timeUnparseable: time.unparseable };
  }
  if (/^\d{4}$/.test(datePart)) {
    return { value: datePart, precision: "YEAR", timeLocal, timeUnparseable: time.unparseable };
  }
  // Unrecognized shape: keep the original verbatim, precision UNKNOWN (flagged).
  return { value: d, precision: "UNKNOWN", timeLocal, timeUnparseable: time.unparseable };
}

/** Contract §3.1 flag rules for any parsed date field. */
function flagDateIssues(field: ParsedDate, reasons: string[]): void {
  if (field.timeUnparseable) reasons.push("TIME_UNPARSEABLE");
  if (field.precision === "UNKNOWN" && field.value !== null) reasons.push("DATE_UNPARSEABLE");
  if (field.precision === "YEAR") reasons.push("AMBIGUOUS_DATE");
}

/* ---------- UTC derivation (only when fully determined, §3.1/§3.2) ---------- */

function tzOffsetMinutes(dateUtcMs: number, timeZone: string): number | null {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone, hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    const parts = dtf.formatToParts(new Date(dateUtcMs));
    const get = (type: string): number =>
      Number(parts.find((p) => p.type === type)?.value ?? "0");
    const asUtc = Date.UTC(
      get("year"), get("month") - 1, get("day"),
      get("hour") % 24, get("minute"), get("second"),
    );
    return (asUtc - dateUtcMs) / 60000;
  } catch {
    return null;
  }
}

/**
 * DST-correct UTC instant for an original local date+time in a VERIFIED
 * IANA zone. Pure: depends only on the inputs (two-pass offset refinement
 * around DST boundaries). Returns null when not derivable.
 */
function deriveUtcInstant(dateIso: string, timeLocal: string, timeZone: string): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const tm = /^(\d{2}):(\d{2})$/.exec(timeLocal);
  if (!dm || !tm) return null;
  const guess = Date.UTC(
    Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]),
    Number(tm[1]), Number(tm[2]),
  );
  const offset = tzOffsetMinutes(guess, timeZone);
  if (offset === null) return null;
  let utc = guess - offset * 60000;
  const offset2 = tzOffsetMinutes(utc, timeZone);
  if (offset2 !== null && offset2 !== offset) utc = guess - offset2 * 60000;
  return new Date(utc).toISOString().replace(".000Z", "Z");
}

/* ---------- timezone / currency / market validation ---------- */

function tzCheck(tz: string | null, reasons: string[]): { tz: string | null; verified: boolean } {
  if (tz === null) return { tz: null, verified: false };
  if (TZ_ALLOWLIST.includes(tz)) return { tz, verified: true };
  if (TZ_SHAPE.test(tz)) {
    reasons.push("TZ_UNVERIFIED"); // shape-valid but outside the allowlist → review
    return { tz, verified: false };
  }
  reasons.push("TZ_INVALID");
  return { tz, verified: false };
}

function currencyCheck(cur: string | null, reasons: string[]): { currency: string | null; exponent: number | null } {
  if (cur === null) return { currency: null, exponent: null };
  if (!ISO_CURRENCY_SHAPE.test(cur)) {
    reasons.push("CURRENCY_INVALID"); // e.g. "ZWL99" — not an ISO-4217 alpha-3 code
    return { currency: cur, exponent: null };
  }
  if (CURRENCY_EXPONENT[cur] !== undefined) {
    return { currency: cur, exponent: CURRENCY_EXPONENT[cur] };
  }
  reasons.push("CURRENCY_UNSUPPORTED"); // valid ISO shape, no known exponent → review
  return { currency: cur, exponent: null };
}

/**
 * Market matrix (§3.4): ZW/ZA → OPERATIONAL; GB/AU/AE/US → RESEARCH_ONLY
 * (advisory MARKET_RESEARCH_ONLY, row stays VALID); anything else →
 * MARKET_UNSUPPORTED. A declared workbook scope that disagrees with the
 * country-derived scope → MARKET_SCOPE_MISMATCH.
 */
function marketCheck(
  country: string | null, declaredScope: string | null, reasons: string[],
): "OPERATIONAL" | "RESEARCH_ONLY" | null {
  if (country === null) return null;
  const derived = MARKET_MATRIX[country];
  if (!derived) {
    reasons.push("MARKET_UNSUPPORTED");
    return null;
  }
  if (derived === "RESEARCH_ONLY") reasons.push("MARKET_RESEARCH_ONLY");
  const declared = declaredScope === "OPERATIONAL_MARKET" ? "OPERATIONAL" : declaredScope;
  if (declared !== null && declared !== derived) reasons.push("MARKET_SCOPE_MISMATCH");
  return derived;
}

/* ---------- money (§3.3 — integer minor units, never guessed) ---------- */

function shiftDecimalToMinor(text: string, exponent: number): number | null {
  const m = /^(-?)(\d+)\.(\d+)$/.exec(text);
  if (!m) return null;
  const [, sign, intPart, fracPart] = m;
  if (fracPart.length > exponent) return null; // more decimals than the minor unit
  const minor = Number(intPart + fracPart.padEnd(exponent, "0"));
  return sign === "-" ? -minor : minor;
}

/**
 * Amount cell → integer minor units. Integer cells already carry minor
 * units (fixture + contract §3.3 storage form); decimal-point cells are
 * major units rescaled by 10^exponent. Unparseable → flagged by caller.
 */
function parseAmountCell(raw: string | null, exponent: number | null): { minor: number | null; unparseable: boolean } {
  if (raw === null) return { minor: null, unparseable: false };
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return { minor: null, unparseable: true };
  if (raw.includes(".")) {
    if (exponent === null) return { minor: null, unparseable: true };
    const minor = shiftDecimalToMinor(raw, exponent);
    return { minor, unparseable: minor === null };
  }
  return { minor: Number(raw), unparseable: false };
}

/* ---------- canonical JSON + content hash (§2.3) ---------- */

/** JSON with sorted keys, no whitespace, nulls preserved, undefined dropped. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(rec[k])).join(",") + "}";
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/* ================================================================== */
/* XLSX parsing (SheetJS)                                              */
/* ================================================================== */

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v);
}

/**
 * Extract the row grid from a worksheet.
 *
 * Primary path is `sheet_to_json(header:1)` per the task spec; two guards
 * repair what SheetJS cannot represent:
 *  1. row-count guard — sheet_to_json drops fully-blank rows (shifting row
 *     indices), so on mismatch the grid is rebuilt deterministically from
 *     the cell map;
 *  2. formula recovery — SheetJS drops formula cells whose cached value is
 *     empty (the fixture's real `=HYPERLINK(…)` cell parses to a dropped
 *     stub). Any cell carrying `.f` is restored to its RAW string form
 *     `"=" + f` (contract §3.5: the raw string form is the untrusted input;
 *     cached results are never trusted).
 */
function sheetGrid(ws: XLSX.WorkSheet): unknown[][] {
  const ref = ws["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  let grid = XLSX.utils.sheet_to_json(ws, {
    header: 1, raw: true, defval: "",
  }) as unknown[][];
  const expected = range.e.r - range.s.r + 1;
  if (grid.length !== expected) {
    grid = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row: unknown[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
        row.push(cell && cell.v !== undefined ? cell.v : "");
      }
      grid.push(row);
    }
  }
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = grid[r - range.s.r];
    if (!row) continue;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (cell && typeof cell.f === "string" && cell.f) {
        const j = c - range.s.c;
        while (row.length < j) row.push("");
        row[j] = "=" + cell.f;
      }
    }
  }
  return grid;
}

/**
 * Parse an .xlsx workbook into RawRows. Every cell is coerced to string;
 * sheets are preserved via tab name; the first row of each sheet is the
 * header; fully-empty rows are skipped.
 */
export function parseIntakeXlsx(bytes: Uint8Array): RawRow[] {
  const wb = XLSX.read(bytes, { type: "array", sheetStubs: true, cellFormula: true });
  const rows: RawRow[] = [];
  for (const tab of wb.SheetNames) {
    const ws = wb.Sheets[tab];
    if (!ws || !ws["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const grid = sheetGrid(ws);
    if (grid.length === 0) continue;
    const header = grid[0].map((v, i) => {
      const t = cellText(v).trim();
      return t === "" ? `col_${i + 1}` : t;
    });
    for (let r = 1; r < grid.length; r++) {
      const values = grid[r] ?? [];
      if (values.every((v) => cellText(v).trim() === "")) continue; // empty row skip
      const cells: Record<string, string> = {};
      for (let c = 0; c < header.length; c++) {
        cells[header[c]] = cellText(values[c]);
      }
      rows.push({ tab, rowIndex: range.s.r + r + 1, cells });
    }
  }
  return rows;
}

/* ================================================================== */
/* CSV parsing (own RFC4180 parser)                                    */
/* ================================================================== */

/** RFC4180 records: quoted fields, embedded commas/quotes/newlines, CRLF/LF/CR. */
function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"') { inQuotes = true; i++; continue; }
    if (ch === ",") { record.push(field); field = ""; i++; continue; }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field); field = "";
      records.push(record); record = [];
      i++; continue;
    }
    field += ch; i++;
  }
  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records.filter((r) => !(r.length === 1 && r[0] === ""));
}

/**
 * Parse the flattened intake CSV (leading `tab` column, union column set —
 * the exact shape catalog-fixture-r2.csv / the real export produces).
 * First record is the header; the `tab` column selects the target tab;
 * fully-empty records are skipped. Formula cells arrive pre-neutralized
 * (`'=…`) and are detected by detectFormulaInjection downstream.
 */
export function parseIntakeCsv(text: string): RawRow[] {
  const clean = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const records = parseCsvRecords(clean);
  if (records.length === 0) return [];
  const header = records[0].map((f) => f.trim());
  if (header.length === 0 || header[0] !== "tab") {
    throw new Error("catalog intake CSV: missing leading `tab` column in header row");
  }
  const rows: RawRow[] = [];
  for (let i = 1; i < records.length; i++) {
    const rec = records[i];
    if (rec.every((f) => f.trim() === "")) continue; // empty row skip
    const cells: Record<string, string> = {};
    for (let c = 1; c < header.length; c++) {
      cells[header[c]] = rec[c] ?? "";
    }
    rows.push({ tab: (rec[0] ?? "").trim(), rowIndex: i + 1, cells });
  }
  return rows;
}

/* ================================================================== */
/* Per-tab normalization (contract §4)                                 */
/* ================================================================== */

function urlCheck(raw: string | null, reasons: string[]): string | null {
  if (raw !== null && !/^https?:\/\//i.test(raw)) reasons.push("URL_INVALID");
  return raw;
}

function emailCheck(raw: string | null, reasons: string[]): string | null {
  if (raw === null) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
    reasons.push("EMAIL_INVALID");
    return raw;
  }
  // Public-domain rule (§4.7): personal-pattern addresses are quarantined.
  if (/^[a-z]+\.[a-z]+@/i.test(raw)) reasons.push("PERSONAL_DATA_SUSPECTED");
  return raw;
}

type Cells = Record<string, string>;
type Reasons = string[];

function seriesPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const country = normCountry(pick(cells, "country"));
  const tz = tzCheck(pick(cells, "timezone"), reasons);
  const cur = currencyCheck(pick(cells, "primary_currency"), reasons);
  const date = parseDateCell(pick(cells, "date_local"));
  flagDateIssues(date, reasons);
  const dateStatus = enumVal(cells, "date_status", SERIES_DATE_STATUSES, "SERIES_DATE_STATUS_OUT_OF_ENUM", reasons);
  if (dateStatus === "MISSING" && date.value === null) reasons.push("DATE_MISSING");
  if (dateStatus === "UNDATED_FUTURE") reasons.push("UNDATED_FUTURE_SERIES");
  return {
    external_id: externalId,
    name: pick(cells, "name"),
    sector: enumVal(cells, "sector", SECTORS, "SECTOR_OUT_OF_ENUM", reasons, false),
    entity_type: enumVal(cells, "entity_type", SERIES_ENTITY_TYPES, "SERIES_ENTITY_TYPE_OUT_OF_ENUM", reasons),
    city: pick(cells, "city"),
    country,
    timezone: tz.tz,
    primary_currency: cur.currency,
    organizer_org_id: pick(cells, "organizer_org_id"),
    market_scope: marketCheck(country, pick(cells, "market_scope"), reasons),
    date_status: dateStatus,
    date_local: date.value,
    date_precision: date.precision,
    series_parent_id: pick(cells, "series_parent_id"),
    status: enumVal(cells, "status", SERIES_STATUSES, "SERIES_STATUS_OUT_OF_ENUM", reasons),
    source_id: pick(cells, "source_id"),
    source_url: urlCheck(pick(cells, "source_url"), reasons),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pick(cells, "notes"),
  };
}

function organizationPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const country = normCountry(pick(cells, "country"));
  const aliasOf = pick(cells, "alias_of");
  if (aliasOf !== null) reasons.push("ALIAS_REVIEW"); // advisory: reviewer merge decision only
  return {
    external_id: externalId,
    name: pick(cells, "name"),
    legal_name: pick(cells, "legal_name"),
    alias_of: aliasOf,
    org_type: enumVal(cells, "org_type", ORG_TYPES, "ORG_TYPE_OUT_OF_ENUM", reasons),
    sector: enumVal(cells, "sector", SECTORS, "SECTOR_OUT_OF_ENUM", reasons, false),
    city: pick(cells, "city"),
    country,
    market_scope: marketCheck(country, null, reasons),
    priority: enumVal(cells, "priority", PRIORITIES, "PRIORITY_OUT_OF_ENUM", reasons),
    lead_stage: enumVal(cells, "lead_stage", LEAD_STAGES, "LEAD_STAGE_OUT_OF_ENUM", reasons),
    website: urlCheck(pick(cells, "website"), reasons),
    source_id: pick(cells, "source_id"),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pick(cells, "notes"),
  };
}

function editionPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const country = normCountry(pick(cells, "country"));
  const tz = tzCheck(pick(cells, "timezone"), reasons);
  const date = parseDateCell(pick(cells, "date_local"), pick(cells, "time_local"));
  const endDate = parseDateCell(pick(cells, "end_date_local"));
  flagDateIssues(date, reasons);
  flagDateIssues(endDate, reasons);
  const eventId = pick(cells, "event_id");
  const editionLabel = pick(cells, "edition_label");
  const status = enumVal(cells, "status", EDITION_STATUSES, "EDITION_STATUS_OUT_OF_ENUM", reasons);
  if (status === "HISTORICAL") reasons.push("HISTORICAL_EDITION");
  if (date.value === null && status !== "PROVISIONAL") reasons.push("EDITION_WITHOUT_DATE");
  // UTC derived ONLY when fully determined: FULL precision + verified tz.
  const utcDerived =
    date.precision === "FULL" && tz.verified && tz.tz !== null && date.value !== null && date.timeLocal !== null
      ? deriveUtcInstant(date.value, date.timeLocal, tz.tz)
      : null;
  if (date.precision === "FULL" && utcDerived === null) reasons.push("UTC_NOT_DERIVED");
  const editionKey = date.value !== null
    ? `${eventId ?? ""}|${date.value}|${editionLabel ?? ""}`
    : null;
  return {
    external_id: externalId,
    event_id: eventId,
    edition_label: editionLabel,
    date_local: date.value,
    date_precision: date.precision,
    time_local: date.timeLocal,
    end_date_local: endDate.value,
    end_date_precision: endDate.precision,
    timezone: tz.tz,
    venue_id: pick(cells, "venue_id"),
    city: pick(cells, "city"),
    country,
    market_scope: marketCheck(country, null, reasons),
    status,
    edition_key: editionKey,
    price_ref: pick(cells, "price_ref"),
    capacity_observed: parseIntCell(pick(cells, "capacity_observed"), "CAPACITY_UNPARSEABLE", reasons),
    utc_derived: utcDerived,
    source_id: pick(cells, "source_id"),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pick(cells, "notes"),
  };
}

function pricingPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const cur = currencyCheck(pick(cells, "currency"), reasons);
  const declaredExp = parseIntCell(pick(cells, "minor_unit_exponent"), "EXPONENT_UNPARSEABLE", reasons);
  if (declaredExp !== null && cur.exponent !== null && declaredExp !== cur.exponent) {
    reasons.push("EXPONENT_MISMATCH"); // lookup is authoritative ("never guessed")
  }
  const amountMin = parseAmountCell(pick(cells, "amount_min"), cur.exponent);
  const amountMax = parseAmountCell(pick(cells, "amount_max"), cur.exponent);
  if (amountMin.unparseable || amountMax.unparseable) reasons.push("UNPARSEABLE_AMOUNT");
  if (amountMin.minor !== null && amountMax.minor !== null && amountMin.minor > amountMax.minor) {
    reasons.push("INVERTED_RANGE");
  }
  const observedAt = parseDateCell(pick(cells, "observed_at"));
  flagDateIssues(observedAt, reasons);
  const observationType = enumVal(cells, "observation_type", OBSERVATION_TYPES, "OBSERVATION_TYPE_OUT_OF_ENUM", reasons)
    ?? "SOURCE_OBSERVED"; // §3.3: worksheet pricing is SOURCE_OBSERVED by default
  return {
    external_id: externalId,
    edition_id: pick(cells, "edition_id"),
    event_id: pick(cells, "event_id"),
    tier_label: pick(cells, "tier_label"),
    observation_type: observationType,
    currency: cur.currency,
    minor_unit_exponent: cur.exponent,
    amount_min: amountMin.minor,
    amount_max: amountMax.minor,
    observed_at: observedAt.value,
    observed_at_precision: observedAt.precision,
    price_basis: enumVal(cells, "price_basis", PRICE_BASES, "PRICE_BASIS_OUT_OF_ENUM", reasons),
    source_id: pick(cells, "source_id"),
    notes: pick(cells, "notes"),
  };
}

function venuePayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const tz = tzCheck(pick(cells, "timezone"), reasons);
  const country = normCountry(pick(cells, "country"));
  marketCheck(country, null, reasons); // country matrix applies; scope not stored for venues
  return {
    external_id: externalId,
    name: pick(cells, "name"),
    venue_type: enumVal(cells, "venue_type", VENUE_TYPES, "VENUE_TYPE_OUT_OF_ENUM", reasons),
    city: pick(cells, "city"),
    country,
    timezone: tz.tz,
    capacity_observed: parseIntCell(pick(cells, "capacity_observed"), "CAPACITY_UNPARSEABLE", reasons),
    address_observed: pick(cells, "address_observed"),
    source_id: pick(cells, "source_id"),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pick(cells, "notes"),
  };
}

function contactPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  return {
    external_id: externalId,
    org_id: pick(cells, "org_id"),
    contact_point: pick(cells, "contact_point"),
    role: pick(cells, "role"),
    public_email: emailCheck(pick(cells, "public_email"), reasons),
    public_phone: pick(cells, "public_phone"), // never fabricated (§4.7)
    evidence: enumVal(cells, "evidence", CONTACT_EVIDENCE, "CONTACT_EVIDENCE_OUT_OF_ENUM", reasons),
    source_id: pick(cells, "source_id"),
    notes: pick(cells, "notes"),
  };
}

function outreachPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const status = enumVal(cells, "status", OUTREACH_STATUSES, "OUTREACH_STATUS_OUT_OF_ENUM", reasons);
  const lastAttempt = parseDateCell(pick(cells, "last_attempt_date"));
  flagDateIssues(lastAttempt, reasons);
  if (status === "CONTACTED" && lastAttempt.value === null) {
    reasons.push("CONTACTED_WITHOUT_DATE"); // §4.8: CONTACTED requires a dated attempt
  }
  return {
    external_id: externalId,
    org_id: pick(cells, "org_id"),
    event_id: pick(cells, "event_id"),
    channel: enumVal(cells, "channel", OUTREACH_CHANNELS, "OUTREACH_CHANNEL_OUT_OF_ENUM", reasons),
    status,
    last_attempt_date: lastAttempt.value,
    last_attempt_date_precision: lastAttempt.precision,
    next_action: pick(cells, "next_action"),
    owner: pick(cells, "owner"),
    source_id: pick(cells, "source_id"),
    notes: pick(cells, "notes"),
  };
}

function demoCandidatePayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const demoStatus = enumVal(cells, "demo_status", DEMO_STATUSES, "DEMO_STATUS_OUT_OF_ENUM", reasons);
  const demoScope = pick(cells, "demo_scope");
  if (demoScope !== null && demoScope !== "PRIVATE_PREVIEW_ONLY") reasons.push("DEMO_SCOPE_INVALID");
  const preparedAt = parseDateCell(pick(cells, "prepared_at"));
  flagDateIssues(preparedAt, reasons);
  return {
    external_id: externalId,
    event_id: pick(cells, "event_id"),
    candidate_title: pick(cells, "candidate_title"),
    demo_status: demoStatus, // classification passthrough (§3.7) — preview gates enforce downstream
    status_reason: pick(cells, "status_reason"),
    demo_scope: demoScope,
    prepared_at: preparedAt.value,
    prepared_at_precision: preparedAt.precision,
    source_id: pick(cells, "source_id"),
    notes: pick(cells, "notes"),
  };
}

function stagingPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const cbRaw = pick(cells, "commerce_blocked");
  let commerceBlocked: boolean | null = null;
  if (cbRaw !== null) {
    const up = cbRaw.toUpperCase();
    if (up === "TRUE" || up === "1") commerceBlocked = true;
    else if (up === "FALSE" || up === "0") commerceBlocked = false;
    else reasons.push("COMMERCE_BLOCKED_UNPARSEABLE");
  }
  if (commerceBlocked !== true) reasons.push("COMMERCE_NOT_BLOCKED"); // §4.10 hard quarantine
  const payloadText = pick(cells, "normalized_payload");
  if (payloadText !== null) {
    try { JSON.parse(payloadText); } catch { reasons.push("STAGING_PAYLOAD_INVALID"); }
  }
  const stagedAt = parseDateCell(pick(cells, "staged_at"));
  flagDateIssues(stagedAt, reasons);
  return {
    external_id: externalId,
    source_tab: pick(cells, "source_tab"),
    source_external_id: pick(cells, "source_external_id"),
    staging_entity: enumVal(cells, "staging_entity", STAGING_ENTITIES, "STAGING_ENTITY_OUT_OF_ENUM", reasons),
    visibility: enumVal(cells, "visibility", VISIBILITIES, "VISIBILITY_OUT_OF_ENUM", reasons),
    commerce_blocked: commerceBlocked,
    normalized_payload: payloadText,
    staged_at: stagedAt.value,
    staged_at_precision: stagedAt.precision,
    notes: pick(cells, "notes"),
  };
}

function ocrPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const queuedAt = parseDateCell(pick(cells, "queued_at"));
  flagDateIssues(queuedAt, reasons);
  return {
    external_id: externalId,
    artifact_filename: pick(cells, "artifact_filename"), // basename only (§4.11)
    artifact_type: enumVal(cells, "artifact_type", OCR_ARTIFACT_TYPES, "ARTIFACT_TYPE_OUT_OF_ENUM", reasons),
    event_ref: pick(cells, "event_ref"),
    source_id: pick(cells, "source_id"),
    queue_status: enumVal(cells, "queue_status", OCR_QUEUE_STATUSES, "QUEUE_STATUS_OUT_OF_ENUM", reasons),
    queued_at: queuedAt.value,
    queued_at_precision: queuedAt.precision,
    extraction_error: pick(cells, "extraction_error"),
    confidence: pick(cells, "confidence"), // untrusted label (§3.8)
    notes: pick(cells, "notes"),
  };
}

function sourcePayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const accessedAt = parseDateCell(pick(cells, "accessed_at"));
  flagDateIssues(accessedAt, reasons);
  const rightsNote = pick(cells, "rights_note");
  if (rightsNote === null) reasons.push("NO_RIGHTS_RECORDED"); // displayed limitation (§3.4)
  return {
    external_id: externalId,
    source_name: pick(cells, "source_name"),
    source_type: enumVal(cells, "source_type", SOURCE_TYPES, "SOURCE_TYPE_OUT_OF_ENUM", reasons),
    url: urlCheck(pick(cells, "url"), reasons),
    publisher: pick(cells, "publisher"),
    accessed_at: accessedAt.value,
    accessed_at_precision: accessedAt.precision,
    reliability: enumVal(cells, "reliability", SOURCE_RELIABILITIES, "RELIABILITY_OUT_OF_ENUM", reasons),
    rights_note: rightsNote,
    notes: pick(cells, "notes"),
  };
}

function researchPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const status = enumVal(cells, "status", RESEARCH_STATUSES, "RESEARCH_STATUS_OUT_OF_ENUM", reasons);
  const blockedReason = pick(cells, "blocked_reason");
  if (status === "BLOCKED" && blockedReason === null) reasons.push("BLOCKED_WITHOUT_REASON"); // §4.13
  const openedAt = parseDateCell(pick(cells, "opened_at"));
  flagDateIssues(openedAt, reasons);
  return {
    external_id: externalId,
    topic: pick(cells, "topic"),
    target_ref: pick(cells, "target_ref"),
    priority: enumVal(cells, "priority", PRIORITIES, "PRIORITY_OUT_OF_ENUM", reasons),
    status,
    opened_at: openedAt.value,
    opened_at_precision: openedAt.precision,
    blocked_reason: blockedReason,
    owner: pick(cells, "owner"),
    notes: pick(cells, "notes"),
  };
}

/** Documentation tabs (§4.1/§4.14/§4.15): fixed logical columns, passthrough. */
function docPayload(tab: string, cells: Cells): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const col of DOC_TAB_COLUMNS[tab]) out[col] = pick(cells, col);
  return out;
}

/* ================================================================== */
/* R3 expansion payloads (directive §3.3 — the eight new tabs)          */
/* ================================================================== */

/* Design note: the expanded workbook binary was NOT delivered to this work
 * package (BLOCKED — see the reconciliation report), so these payloads map
 * the documented entity semantics with ALIAS-TOLERANT column lookup and
 * preserve every unmapped column verbatim in the payload's `extras` (never
 * dropped, never guessed). Once the Owner supplies the workbook, only the
 * alias tables need adjusting — the pipeline, ids, dedup and registry
 * persistence are already exercised by the synthetic expansion fixture
 * (fixtures/catalog-fixture-expansion-r3.xlsx). */

/** first present alias among candidates (case/spacing-tolerant) */
function pickAlias(cells: Cells, aliases: string[]): string | null {
  const keys = Object.keys(cells);
  for (const a of aliases) {
    const hit = keys.find((k) => k.toLowerCase().replace(/[\s_-]+/g, "") === a.toLowerCase().replace(/[\s_-]+/g, ""));
    if (hit !== undefined) {
      const v = cells[hit];
      if (v !== undefined && v.trim() !== "") return v.trim();
    }
  }
  return null;
}

/** The legacy blank-cell placeholder token documented for the Research &
 * risk log (directive §3.2): the value `95` appears where the source meant
 * an empty cell. It must NEVER become a date or contact detail, and genuine
 * numerical values must survive. Advisory-stamped, value preserved as-is. */
function placeholderSuspect(raw: string | null): boolean {
  return raw !== null && raw.trim() === "95";
}

function extrasOf(cells: Cells, mapped: string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const mappedNorm = new Set(mapped.map((m) => m.toLowerCase().replace(/[\s_-]+/g, "")));
  for (const [k, v] of Object.entries(cells)) {
    if (mappedNorm.has(k.toLowerCase().replace(/[\s_-]+/g, ""))) continue;
    out[k] = v.trim() === "" ? null : v.trim();
  }
  return out;
}

function talentPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const country = normCountry(pickAlias(cells, ["country", "country_iso2", "country_code"]));
  const kindRaw = pickAlias(cells, ["talent_kind", "kind", "category", "discipline"]);
  const kind = kindRaw !== null ? kindRaw.toUpperCase().replace(/[\s-]+/g, "_") : null;
  if (kind !== null && !TALENT_KINDS.includes(kind)) reasons.push("TALENT_KIND_OUT_OF_ENUM");
  const name = pickAlias(cells, ["name", "talent_name", "artist_name", "performer_name"]);
  if (name === null) reasons.push("TALENT_NAME_MISSING");
  return {
    external_id: externalId,
    name,
    talent_kind: kind !== null && TALENT_KINDS.includes(kind) ? kind : null,
    country,
    base_city: pickAlias(cells, ["city", "base_city", "base_location"]),
    market_scope: marketCheck(country, null, reasons),
    genre: pickAlias(cells, ["genre", "music_genre"]),
    management_org_id: pickAlias(cells, ["management_org_id", "org_id", "management"]),
    website: urlCheck(pickAlias(cells, ["website", "official_website", "official_url"]), reasons),
    source_id: pickAlias(cells, ["source_id"]),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pickAlias(cells, ["notes", "research_notes"]),
    extras: extrasOf(cells, ["country", "country_iso2", "country_code", "talent_kind", "kind", "category", "discipline", "name", "talent_name", "artist_name", "performer_name", "city", "base_city", "base_location", "genre", "music_genre", "management_org_id", "org_id", "management", "website", "official_website", "official_url", "source_id", "evidence_class", "notes", "research_notes", "external_id", "talent_id"]),
  };
}

function showDateResearchPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const date = parseDateCell(pickAlias(cells, ["date", "show_date", "event_date", "date_local"]));
  flagDateIssues(date, reasons);
  const statusRaw = pickAlias(cells, ["status", "date_status", "confidence"]);
  const status = statusRaw !== null ? statusRaw.toUpperCase().replace(/[\s-]+/g, "_") : null;
  if (status !== null && !SHOW_DATE_STATUSES.includes(status)) reasons.push("SHOW_DATE_STATUS_OUT_OF_ENUM");
  // The legacy `95` placeholder: never a date, never contact info (§3.2).
  for (const col of ["date", "show_date", "event_date", "date_local", "announced_on", "source_url", "contact"]) {
    const v = pickAlias(cells, [col]);
    if (placeholderSuspect(v)) reasons.push("LEGACY_PLACEHOLDER_SUSPECT");
  }
  return {
    external_id: externalId,
    event_id: pickAlias(cells, ["event_id"]),
    talent_id: pickAlias(cells, ["talent_id"]),
    date_local: date.value,
    date_precision: date.precision,
    status: status !== null && SHOW_DATE_STATUSES.includes(status) ? status : null,
    venue_hint: pickAlias(cells, ["venue", "venue_hint", "venue_name"]),
    city: pickAlias(cells, ["city"]),
    country: normCountry(pickAlias(cells, ["country", "country_iso2"])),
    source_id: pickAlias(cells, ["source_id"]),
    source_url: urlCheck(pickAlias(cells, ["source_url", "url"]), reasons),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pickAlias(cells, ["notes", "research_notes"]),
    extras: extrasOf(cells, ["date", "show_date", "event_date", "date_local", "status", "date_status", "confidence", "event_id", "talent_id", "venue", "venue_hint", "venue_name", "city", "country", "country_iso2", "source_id", "source_url", "url", "evidence_class", "notes", "research_notes", "external_id", "show_date_id", "announced_on", "contact"]),
  };
}

function talentAppearancePayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const roleRaw = pickAlias(cells, ["role", "appearance_role", "billing"]);
  const role = roleRaw !== null ? roleRaw.toUpperCase().replace(/[\s-]+/g, "_") : null;
  if (role !== null && !APPEARANCE_ROLES.includes(role)) reasons.push("APPEARANCE_ROLE_OUT_OF_ENUM");
  const talentId = pickAlias(cells, ["talent_id"]);
  const eventId = pickAlias(cells, ["event_id"]);
  if (talentId === null && eventId === null) reasons.push("APPEARANCE_MISSING_LINK");
  return {
    external_id: externalId,
    talent_id: talentId,
    event_id: eventId,
    edition_id: (() => { const v = pickAlias(cells, ["edition_id"]); if (v) { const n = normalizeEd(v); return n; } return null; })(),
    role: role !== null && APPEARANCE_ROLES.includes(role) ? role : null,
    source_id: pickAlias(cells, ["source_id"]),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pickAlias(cells, ["notes", "research_notes"]),
    extras: extrasOf(cells, ["role", "appearance_role", "billing", "talent_id", "event_id", "edition_id", "source_id", "evidence_class", "notes", "research_notes", "external_id", "appearance_id"]),
  };
}

function genreExpansionPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const statusRaw = pickAlias(cells, ["status", "proposal_status"]);
  const status = statusRaw !== null ? statusRaw.toUpperCase().replace(/[\s-]+/g, "_") : "PROPOSED";
  if (!GENRE_PROPOSAL_STATUSES.includes(status)) reasons.push("GENRE_STATUS_OUT_OF_ENUM");
  return {
    external_id: externalId,
    proposed_genre: pickAlias(cells, ["genre", "proposed_genre", "name", "subcategory"]),
    parent_category: pickAlias(cells, ["parent", "parent_category", "family", "category"]),
    keywords: pickAlias(cells, ["keywords", "match_keywords"]),
    rationale: pickAlias(cells, ["rationale", "notes", "why"]),
    status: GENRE_PROPOSAL_STATUSES.includes(status) ? status : null,
    source_id: pickAlias(cells, ["source_id"]),
    extras: extrasOf(cells, ["genre", "proposed_genre", "name", "subcategory", "parent", "parent_category", "family", "category", "keywords", "match_keywords", "rationale", "notes", "why", "status", "proposal_status", "source_id", "external_id", "genre_id"]),
  };
}

function approachDemoPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const priority = (() => { const v = pickAlias(cells, ["priority"]); if (v === null) return null; const m = { p1: "P1", p2: "P2", p3: "P3", high: "P1", medium: "P2", low: "P3" } as Record<string, string>; return m[v.toLowerCase()] ?? null; })();
  if (pickAlias(cells, ["priority"]) !== null && priority === null) reasons.push("PRIORITY_OUT_OF_ENUM");
  // §9.3: all unsourced demo figures are ILLUSTRATIVE; scope stays private.
  return {
    external_id: externalId,
    event_id: pickAlias(cells, ["event_id"]),
    org_id: pickAlias(cells, ["org_id"]),
    talent_id: pickAlias(cells, ["talent_id"]),
    candidate_title: pickAlias(cells, ["title", "candidate_title", "name"]),
    priority,
    demo_scope: "PRIVATE_PREVIEW_ONLY",
    market_gate: pickAlias(cells, ["market_gate"]),
    asset_requirements: pickAlias(cells, ["assets", "asset_requirements", "branding"]),
    authorization_status: pickAlias(cells, ["authorization", "authorization_status"]),
    source_id: pickAlias(cells, ["source_id"]),
    notes: pickAlias(cells, ["notes", "research_notes"]),
    extras: extrasOf(cells, ["event_id", "org_id", "talent_id", "title", "candidate_title", "name", "priority", "market_gate", "assets", "asset_requirements", "branding", "authorization", "authorization_status", "source_id", "notes", "research_notes", "external_id", "approach_id"]),
  };
}

function riskLogPayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const severityRaw = pickAlias(cells, ["severity", "risk_severity"]);
  const severity = severityRaw !== null ? severityRaw.toUpperCase() : null;
  if (severity !== null && !RISK_SEVERITIES.includes(severity)) reasons.push("RISK_SEVERITY_OUT_OF_ENUM");
  const statusRaw = pickAlias(cells, ["status"]);
  const status = statusRaw !== null ? statusRaw.toUpperCase().replace(/[\s-]+/g, "_") : null;
  if (status !== null && !RISK_STATUSES.includes(status)) reasons.push("RISK_STATUS_OUT_OF_ENUM");
  // Legacy `95` placeholder detection (directive §3.2): the value must not
  // silently become a date, a contact or a count. Preserved verbatim below.
  for (const v of Object.values(cells)) if (placeholderSuspect(v ?? null)) reasons.push("LEGACY_PLACEHOLDER_SUSPECT");
  const openedAt = parseDateCell(pickAlias(cells, ["opened_at", "logged_at", "date"]));
  flagDateIssues(openedAt, reasons);
  return {
    external_id: externalId,
    risk_area: pickAlias(cells, ["risk", "risk_area", "issue", "topic"]),
    subject_ref: pickAlias(cells, ["subject", "subject_ref", "ref", "target_ref"]),
    severity: severity !== null && RISK_SEVERITIES.includes(severity) ? severity : null,
    status: status !== null && RISK_STATUSES.includes(status) ? status : null,
    opened_at: openedAt.value,
    opened_at_precision: openedAt.precision,
    mitigation: pickAlias(cells, ["mitigation", "action", "next_action"]),
    owner: pickAlias(cells, ["owner"]),
    source_id: pickAlias(cells, ["source_id"]),
    notes: pickAlias(cells, ["notes", "description"]),
    extras: extrasOf(cells, ["risk", "risk_area", "issue", "topic", "subject", "subject_ref", "ref", "target_ref", "severity", "risk_severity", "status", "opened_at", "logged_at", "date", "mitigation", "action", "next_action", "owner", "source_id", "notes", "description", "external_id", "risk_id"]),
  };
}

function audienceEvidencePayload(cells: Cells, reasons: Reasons, externalId: string | null): Record<string, unknown> {
  const kindRaw = pickAlias(cells, ["kind", "evidence_kind", "type", "metric"]);
  const kind = kindRaw !== null ? kindRaw.toUpperCase().replace(/[\s-]+/g, "_") : null;
  if (kind !== null && !AUDIENCE_EVIDENCE_KINDS.includes(kind)) reasons.push("AUDIENCE_EVIDENCE_KIND_OUT_OF_ENUM");
  const observedAt = parseDateCell(pickAlias(cells, ["observed_at", "date", "as_of"]));
  flagDateIssues(observedAt, reasons);
  return {
    external_id: externalId,
    event_id: pickAlias(cells, ["event_id"]),
    talent_id: pickAlias(cells, ["talent_id"]),
    org_id: pickAlias(cells, ["org_id"]),
    kind: kind !== null && AUDIENCE_EVIDENCE_KINDS.includes(kind) ? kind : null,
    value_observed: pickAlias(cells, ["value", "observed_value", "figure"]),
    unit: pickAlias(cells, ["unit", "scale"]),
    observed_at: observedAt.value,
    observed_at_precision: observedAt.precision,
    source_id: pickAlias(cells, ["source_id"]),
    source_url: urlCheck(pickAlias(cells, ["source_url", "url"]), reasons),
    evidence_class: enumVal(cells, "evidence_class", EVIDENCE_CLASSES, "EVIDENCE_CLASS_OUT_OF_ENUM", reasons),
    notes: pickAlias(cells, ["notes", "research_notes"]),
    extras: extrasOf(cells, ["kind", "evidence_kind", "type", "metric", "event_id", "talent_id", "org_id", "value", "observed_value", "figure", "unit", "scale", "observed_at", "date", "as_of", "source_id", "source_url", "url", "evidence_class", "notes", "research_notes", "external_id", "evidence_id"]),
  };
}

/** ED-/EDT- normalization reused by the appearance payload (intake-profiles
 * keeps the canonical copy; this is the intake-side tolerant form). */
function normalizeEd(raw: string): string {
  const v = raw.trim();
  if (v.startsWith("EDT-")) return v;
  if (v.startsWith("ED-")) return "EDT-" + v.slice(3);
  return v.startsWith("EDT-") ? v : `EDT-${v}`;
}

function buildPayload(
  tab: string, cells: Cells, reasons: Reasons, externalId: string | null,
): Record<string, unknown> {
  switch (tab) {
    case "Master events": return seriesPayload(cells, reasons, externalId);
    case "Organizations": return organizationPayload(cells, reasons, externalId);
    case "Editions": return editionPayload(cells, reasons, externalId);
    case "Pricing": return pricingPayload(cells, reasons, externalId);
    case "Venues": return venuePayload(cells, reasons, externalId);
    case "Contacts": return contactPayload(cells, reasons, externalId);
    case "Outreach": return outreachPayload(cells, reasons, externalId);
    case "Demo catalogue": return demoCandidatePayload(cells, reasons, externalId);
    case "Engine staging": return stagingPayload(cells, reasons, externalId);
    case "OCR intake": return ocrPayload(cells, reasons, externalId);
    case "Sources": return sourcePayload(cells, reasons, externalId);
    case "Research queue": return researchPayload(cells, reasons, externalId);
    // R3 expansion tabs (directive §3.3)
    case "Talent directory": return talentPayload(cells, reasons, externalId);
    case "Show dates research": return showDateResearchPayload(cells, reasons, externalId);
    case "Talent appearances": return talentAppearancePayload(cells, reasons, externalId);
    case "Genre expansion": return genreExpansionPayload(cells, reasons, externalId);
    case "Approach and demos": return approachDemoPayload(cells, reasons, externalId);
    case "Research & risk log": return riskLogPayload(cells, reasons, externalId);
    case "Audience evidence": return audienceEvidencePayload(cells, reasons, externalId);
    default:
      if (DOC_TAB_COLUMNS[tab]) return docPayload(tab, cells);
      reasons.push("UNKNOWN_TAB");
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(cells)) out[key] = pick(cells, key);
      return out;
  }
}

function classifyStatus(reasons: string[]): "VALID" | "NEEDS_REVIEW" | "INVALID" {
  if (reasons.some((r) => INVALID_REASONS.has(r))) return "INVALID";
  if (reasons.some((r) => !ADVISORY_REASONS.has(r))) return "NEEDS_REVIEW"; // unknown codes default to review
  return "VALID";
}

/* ================================================================== */
/* normalizeRow + planRows                                             */
/* ================================================================== */

/**
 * Normalize one raw row per the data contract: whitespace stripped, tab →
 * EntityType, external_id preserved verbatim, dates kept as original local
 * strings with derived precision (UTC derived only when fully determined),
 * IANA tz validation, ISO-4217 currency + integer minor units, market
 * matrix, formula-injection neutralization, enum validation, reason codes.
 */
export function normalizeRow(raw: RawRow): NormalizedRow {
  const reasons: string[] = [];
  // Formula-injection defense (§3.5): every cell neutralized into the
  // normalized payload; RawRow keeps the raw text for Agent D's raw_json.
  const cells: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.cells)) {
    if (key === PROFILE_KEY || key === FLAGS_KEY) continue; // adapter stamps, handled below
    if (detectFormulaInjection(value)) reasons.push("FORMULA_NEUTRALIZED");
    cells[key] = neutralizeCell(value);
  }
  // Source-profile stamps (intake-profiles.ts): surface the derivation as
  // advisory reason codes, then forget them — they never reach payloads,
  // content hashes or the raw_json contract keys.
  const profileStamp = raw.cells[PROFILE_KEY];
  if (profileStamp === "MASTER_V2") reasons.push("SOURCE_PROFILE_MASTER_V2");
  if (profileStamp === "MASTER_V2_EXPANDED") reasons.push("SOURCE_PROFILE_MASTER_V2_EXPANDED");
  const flagStamp = raw.cells[FLAGS_KEY];
  if (flagStamp) for (const f of flagStamp.split(",")) if (f) reasons.push(f);
  const entityType: EntityType = TAB_ENTITY[raw.tab] ?? "UNKNOWN";
  const idRaw = pick(cells, "external_id");
  const externalId = idRaw;
  if (entityType !== "UNKNOWN") {
    if (idRaw === null) {
      reasons.push("ID_MISSING"); // §2.1: missing id on an entity row
    } else {
      const prefix = TAB_ID_PREFIX[raw.tab];
      if (!EXTERNAL_ID_SHAPE.test(idRaw) || (prefix !== undefined && !idRaw.startsWith(prefix + "-"))) {
        reasons.push("MALFORMED_EXTERNAL_ID");
      }
    }
  } else {
    reasons.push("DOCUMENTATION_ROW"); // documentation tabs are never domain rows
  }
  const normalized = buildPayload(raw.tab, cells, reasons, externalId);
  // contentHash: canonical JSON of { tab, normalized } — rowIndex (position)
  // and raw row shape are excluded so identical content hashes identically.
  const contentHash = sha256Hex(stableStringify({ tab: raw.tab, normalized }));
  const deduped = [...new Set(reasons)];
  return {
    tab: raw.tab,
    rowIndex: raw.rowIndex,
    externalId,
    entityType,
    normalized,
    contentHash,
    validationStatus: classifyStatus(deduped),
    validationReasons: deduped,
  };
}

/**
 * Deterministic disposition plan (contract §5, one reconciliation pass):
 *  - exact-duplicate collapse by contentHash (same tab + normalized
 *    payload, position-independent) → DUPLICATE "DUPLICATE_ROW";
 *  - INVALID rows (incl. missing identity) → QUARANTINED with reason codes;
 *  - everything else (VALID and NEEDS_REVIEW) → ACCEPTED, reasons surfaced
 *    for the reviewer pass.
 * CONFLICT is deliberately NOT emitted here: ID collisions and cross-run
 * idempotency need DB state (Agent D: same source_system + external_id
 * with a different content_hash → both rows CONFLICT "ID_COLLISION_CONFLICT").
 */
export function planRows(rows: NormalizedRow[]): { plans: RowPlan[]; summary: PlanSummary } {
  const seen = new Set<string>();
  const plans: RowPlan[] = [];
  let valid = 0;
  let invalid = 0;
  let needsReview = 0;
  let duplicates = 0;
  let quarantined = 0;
  let accepted = 0;
  for (const row of rows) {
    if (row.validationStatus === "VALID") valid += 1;
    else if (row.validationStatus === "INVALID") invalid += 1;
    else needsReview += 1;
    if (seen.has(row.contentHash)) {
      plans.push({ ...row, disposition: "DUPLICATE", dispositionReason: "DUPLICATE_ROW" });
      duplicates += 1;
      continue;
    }
    seen.add(row.contentHash);
    if (row.validationStatus === "INVALID") {
      const codes = row.validationReasons.filter((r) => INVALID_REASONS.has(r));
      plans.push({ ...row, disposition: "QUARANTINED", dispositionReason: codes.join("|") || "INVALID" });
      quarantined += 1;
    } else {
      plans.push({ ...row, disposition: "ACCEPTED", dispositionReason: "" });
      accepted += 1;
    }
  }
  return {
    plans,
    summary: {
      read: rows.length,
      valid,
      invalid,
      needsReview,
      duplicates,
      quarantined,
      accepted,
      conflicts: 0, // decided by Agent D against DB state
    },
  };
}
