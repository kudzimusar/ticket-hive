/**
 * TicketHive engine-core — the event-draft workflow.
 * TH-WORKSHEET-EVENTS-01-R4 (2026-11-29) · R4-LR01 corrective pass
 * (P0 functional and publication-gate corrections, 2026-11-29).
 *
 * THE MISSING BRIDGE this module adds: converting AUTHORIZED organizer
 * worksheet rows into UNPUBLISHED, organizer-owned EVENT DRAFTS inside the
 * EXISTING commerce model (events + zones + tiers + event_owners), with a
 * row-level review gate and an explicit, admin-only publish action.
 *
 * R4-LR01 CORRECTIVE POSTURE (the rules this file now enforces):
 *  1. NO INVENTED DATA — a missing start time, timezone, city, venue,
 *     category, admission kind, tier currency or authorized quantity is
 *     recorded as an UNRESOLVED field on the draft, stays visible in the
 *     review surface, and BLOCKS publication while material. No 18:00
 *     default, no UTC fallback offset, no "TBA"/"Harare"/"music"
 *     substitutions, no fabricated 200-ticket inventory.
 *  2. ORGANIZER IDENTITY — the organizer foreign key is resolved to a REAL
 *     row: the submission's linked organization, a registry
 *     crm_organizations match, or an organization created from the
 *     submission's own Organizations block. Pseudo-principals are gone.
 *     Recorded organizer authorization (ownership, rights, scope,
 *     revocation, expiry) is enforced before approval and re-verified at
 *     release.
 *  3. REPEATED SERIES — the same event title on DIFFERENT dates converts
 *     into separate edition drafts (stable title+date identity). Only a
 *     same-title-same-date (or same-source-row) collision is a duplicate.
 *  4. MONEY — admission currency comes from the worksheet; conflicting
 *     tier currencies block; prices convert to minor units with exact
 *     decimal parsing; quantities are validated (zero / non-numeric /
 *     overflow rows are surfaced and dropped, never silently clamped);
 *     edition AUTHORIZED_OFFER tiers start at ZERO inventory until an
 *     authorized quantity is recorded.
 *  5. MARKETS — publication is restricted to the authorized Wave 1 markets
 *     (ZW, ZA) until a separate market approval is recorded on the
 *     authorization ledger.
 *  6. THE PUBLICATION GATE — an approval or publish action VERIFIES
 *     independently recorded authorization evidence; it never manufactures
 *     the evidence it is supposed to verify (publishing no longer writes a
 *     GRANTED authorization row).
 *  7. FORM SUBMISSIONS — the six-block form payload converts through the
 *     same strict mapping (event.name, mediaLegal.rights_confirmation,
 *     admissions.tiers) with the same no-invention rules.
 *
 * Why this shape (and not a parallel draft engine):
 *  - the task directive is explicit: reuse the existing event, inventory,
 *    payment, authorization, Ledger and Pass systems — no duplicate engine;
 *  - the publication axis (catalog/publication.ts) already fails closed:
 *    publication_status='UNPUBLISHED' events are invisible to EVERY public
 *    consumer and to every commerce entry point but admin review;
 *  - event_owners (LR03 D1) already scopes promoter visibility — a draft
 *    born here is organizer-owned from its first row.
 *
 * Two authorized sources feed drafts (both REQUIRE prior authorization —
 * research rows can never sneak into commerce by construction):
 *  1. SUBMISSION — a public organizer submission that reached
 *     APPROVED_FOR_PUBLICATION (email-verified submitter, staff-reviewed,
 *     admin-approved) with a machine-validated spreadsheet attached. Each
 *     valid Events-sheet row becomes one draft; Admissions rows become its
 *     admission tiers; Venues rows supply venue context.
 *  2. CATALOG_EDITION — an accepted registry edition
 *     (event_editions_staged) whose organizing organization carries a
 *     GRANTED event_authorizations decision and whose market_scope is
 *     OPERATIONAL. Observed pricing is carried as observation context
 *     ONLY; tiers require AUTHORIZED_OFFER staged pricing (at zero
 *     authorized quantity until inventory is recorded).
 *
 * Migration discipline: same as catalog/schema.ts — presence-guarded,
 * additive-only DDL, safe on the live engine DB, a fresh DB and every
 * `bun --hot` reload. This module writes events/zones/tiers/event_owners
 * ONLY through the draft creation site below (the §7.2 authorized path);
 * it never touches orders, holds, clients, passes or payments.
 */
import { db, now } from "../db";
import { emitPartnerEvent } from "../partners";

/* ================================================================== */
/* Schema (additive, presence-guarded)                                  */
/* ================================================================== */

export const DRAFT_STATES = [
  "DRAFT_CREATED",
  "UNDER_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "REJECTED",
  "PUBLISHED",
] as const;
export type DraftState = (typeof DRAFT_STATES)[number];

/** Review-decision transitions (approve | request_changes | reject). */
const DECISION_TARGET: Record<string, DraftState> = {
  approve: "APPROVED",
  request_changes: "CHANGES_REQUESTED",
  reject: "REJECTED",
};

const SOURCE_KINDS = ["SUBMISSION", "CATALOG_EDITION"] as const;
export type DraftSourceKind = (typeof SOURCE_KINDS)[number];

/** Fields that may be legitimately missing on a worksheet row. While any of
 * these is unresolved the draft stays reviewable but NOT publishable
 * (R4-LR01 correction 1: missing information must remain visibly
 * unresolved and block publication when material). */
export const UNRESOLVED_FIELDS = [
  "START_TIME",
  "TIMEZONE",
  "CITY",
  "VENUE",
  "CATEGORY",
  "ADMISSION_KIND",
  "ADMISSION_TIERS",
  "ADMISSION_CURRENCY",
  "CURRENCY_CONFLICT",
  "AUTHORIZED_CAPACITY",
  "INVALID_QUANTITY",
  "QUANTITY_OVERFLOW",
  "INVALID_PRICE",
] as const;
export type UnresolvedField = (typeof UNRESOLVED_FIELDS)[number];

/** Publication is restricted to the authorized Wave 1 markets until a
 * separate market approval is recorded on the authorization ledger
 * (R4-LR01 correction 5). */
export const WAVE1_PUBLICATION_MARKETS = ["ZW", "ZA"] as const;

/** Per-source-row outcome of a conversion run (the row-level decision log). */
export interface DraftRowOutcome {
  source_row: string;
  title: string | null;
  disposition:
    | "DRAFT_CREATED"
    | "DUPLICATE_SLUG"
    | "ALREADY_CONVERTED"
    | "CONFLICT_CONTENT"
    | "ROW_INVALID"
    | "RIGHTS_NOT_CONFIRMED"
    | "MARKET_UNSUPPORTED"
    | "RESEARCH_ONLY_BLOCKED"
    | "AUTHORIZATION_REQUIRED"
    | "ORGANIZER_NOT_LINKED"
    | "NO_CONFIRMED_DATE";
  reasons: string[];
  draft_id?: string;
  slug?: string;
  existing_event_id?: string;
}

export interface ConversionResult {
  ok: boolean;
  code?: string;
  message?: string;
  source: { kind: DraftSourceKind; ref: string } | null;
  outcomes: DraftRowOutcome[];
  created: number;
  skipped: number;
  flagged: number;
  invalid: number;
}

function tableColumns(table: string): string[] {
  return (db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
}

export function ensureEventDraftSchema(): void {
  db.exec(`CREATE TABLE IF NOT EXISTS event_draft_meta (
    event_id TEXT PRIMARY KEY REFERENCES events(id),
    draft_state TEXT NOT NULL CHECK (draft_state IN ('DRAFT_CREATED','UNDER_REVIEW','CHANGES_REQUESTED','APPROVED','REJECTED','PUBLISHED')),
    source_kind TEXT NOT NULL CHECK (source_kind IN ('SUBMISSION','CATALOG_EDITION')),
    source_ref TEXT NOT NULL,
    source_run TEXT,
    source_row_json TEXT,
    organizer_org_id TEXT,
    organizer_name TEXT,
    submitter_email TEXT,
    series_external_id TEXT,
    venue_external_id TEXT,
    observed_pricing_json TEXT,
    venue_context_json TEXT,
    unresolved_json TEXT,
    decided_by TEXT,
    decided_at TEXT,
    decision_notes TEXT,
    published_by TEXT,
    published_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    correction_log_json TEXT
  )`);
  // additive column guard (same pattern as catalog/schema.ts) — an existing
  // event_draft_meta table converges to the spec without touching rows.
  // R4-LR02 A1: `revision` is the optimistic-concurrency counter (bumped on
  // every accepted correction batch); `correction_log_json` is the
  // append-only provenance record of every correction.
  for (const col of ["unresolved_json", "revision INTEGER NOT NULL DEFAULT 0", "correction_log_json"]) {
    const name = col.split(" ")[0];
    if (!tableColumns("event_draft_meta").includes(name)) {
      db.exec(`ALTER TABLE event_draft_meta ADD COLUMN ${col}`);
    }
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_event_draft_meta_state ON event_draft_meta (draft_state)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_event_draft_meta_source ON event_draft_meta (source_kind, source_ref)`);
}

/* ================================================================== */
/* Shared helpers                                                       */
/* ================================================================== */

interface Principal {
  id: string;
  email: string;
  name: string;
  role: string;
}

export type { Principal };

const rid = (prefix: string) => `${prefix}_${Math.random().toString(16).slice(2, 10)}`;

function sha256Hex(input: string): string {
  // Bun exposes node:crypto through its stdlib-compatible module
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  return createHash("sha256").update(input).digest("hex");
}

const slugify = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "event";

/** Stable series-edition identity: title + local date. Two rows sharing a
 * title but carrying different dates are LEGITIMATE separate editions and
 * get distinct slugs; only title+date collisions are duplicates
 * (R4-LR01 correction 3). */
function editionSlugBase(title: string, localDate: string): string {
  return `${slugify(title)}-${localDate}`;
}

/** Unique slug (append -2, -3, … on collision) — never silently reuses. */
function freshSlug(base: string): string {
  let slug = base;
  for (let i = 2; db.query("SELECT 1 FROM events WHERE slug = ?").get(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const MARKET_BY_COUNTRY: Record<string, string> = { ZW: "ZW", ZA: "ZA", KE: "KE", NG: "NG", GH: "GH" };
const CURRENCY_BY_MARKET: Record<string, string> = { ZW: "USD", ZA: "ZAR", KE: "KES", NG: "NGN", GH: "GHS" };
const SUPPORTED_CURRENCIES = ["USD", "ZAR", "ZIG", "KES", "NGN", "GHS"] as const;
const CATEGORIES = ["music", "festivals", "comedy", "sports", "faith", "arts"] as const;
/** Upper bound for a single authorized tier quantity — beyond this the row
 * is surfaced as an overflow problem, never silently clipped. */
export const MAX_TIER_QUANTITY = 1_000_000;

/** The zone offset (minutes) in effect at a given wall-clock moment. */
function zoneOffsetMinutes(atUtc: Date, tz: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(atUtc);
    const named = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    if (/^GMT$|^UTC$|^GMT\+00:00$/.test(named.trim())) return 0; // bare GMT/UTC (e.g. London winter)
    const m = named.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!m) return null;
    const sign = m[1] === "-" ? -1 : 1;
    return sign * (Number(m[2]) * 60 + Number(m[3] ?? "0"));
  } catch {
    return null; // unknown / invalid IANA zone
  }
}

function isValidZone(tz: string): boolean {
  return zoneOffsetMinutes(new Date("2027-01-15T12:00:00Z"), tz) !== null;
}

/** local date + HH:MM + IANA zone → fixed-offset ISO instant.
 *
 * R4-LR01 correction 1: NO assumed time and NO assumed offset. A missing
 * or invalid start time / timezone leaves the draft date-only (precision
 * DAY) with the gap recorded as an unresolved field — publication stays
 * blocked until the organizer supplies the value. When both are present
 * the offset is resolved at the event's own local date+time (DST-correct,
 * two-pass), never at an arbitrary noon probe. */
function resolveWhen(date: string, time: string | null | undefined, tz: string | null | undefined): {
  startsAt: string;
  precision: "FULL" | "DAY";
  unresolved: UnresolvedField[];
} {
  const unresolved: UnresolvedField[] = [];
  const timeOk = /^\d{2}:\d{2}$/.test(time ?? "");
  const tzOk = !!tz && isValidZone(tz);
  if (!timeOk) unresolved.push("START_TIME");
  if (!tzOk) unresolved.push("TIMEZONE");
  if (!timeOk || !tzOk) {
    // date-only representation — the unknown time/offset is NOT invented
    return { startsAt: date, precision: "DAY", unresolved };
  }
  const guess = new Date(`${date}T${time}:00Z`);
  const off1 = zoneOffsetMinutes(guess, tz!)!;
  const off2 = zoneOffsetMinutes(new Date(guess.getTime() - off1 * 60_000), tz!) ?? off1;
  const off = off2;
  const sign = off < 0 ? "-" : "+";
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
  const mm = String(Math.abs(off) % 60).padStart(2, "0");
  return { startsAt: `${date}T${time}:00${sign}${hh}:${mm}`, precision: "FULL", unresolved };
}

/** Exact decimal-string → minor units (no float drift, no clamping).
 * Returns null when the value is not a plain 0–2-decimal amount. */
function parseMinorUnits(price: string | null | undefined): number | null {
  if (!price || !/^\d+(\.\d{1,2})?$/.test(price)) return null;
  const [whole, frac = ""] = price.split(".");
  const minor = Number(whole) * 100 + Number(`${frac}00`.slice(0, 2));
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Find an existing draft/event linked to a source identity. */
function findExternalLink(sourceSystem: string, externalId: string): { event_id: string; content_hash: string | null } | null {
  const row = db
    .query("SELECT entity_id, content_hash FROM external_refs WHERE source_system = ? AND external_id = ? AND entity_type = 'event'")
    .get(sourceSystem, externalId) as { entity_id: string; content_hash: string | null } | undefined;
  return row ? { event_id: row.entity_id, content_hash: row.content_hash } : null;
}

function recordExternalLink(entityId: string, sourceSystem: string, externalId: string, contentHash: string, url: string | null): void {
  db.run(
    `INSERT INTO external_refs (id, entity_type, entity_id, source_system, external_id, url, kind, first_seen_run, content_hash, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [rid("xref"), "event", entityId, sourceSystem, externalId, url, "event-draft", null, contentHash, now(), now()],
  );
}

function appendPublicationAudit(subjectId: string, action: string, fromState: string, toState: string, actor: string, reason: string): void {
  db.run(
    `INSERT INTO publication_audit (id, subject_type, subject_id, action, from_state, to_state, actor, at, reason)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [rid("pub"), "event", subjectId, action, fromState, toState, actor, now(), reason],
  );
}

/* ================================================================== */
/* Organizer identity (R4-LR01 correction 2)                             */
/* ================================================================== */

/** Resolve the organizing organization to a REAL crm_organizations row.
 *
 * Precedence: the staff-linked organization on the submission → a registry
 * name match → an organization CREATED from the submission's own
 * Organizations block (publicly evidenced organizer data, verified=0).
 * Returns null when no real organization can be resolved — the caller
 * refuses the row (ORGANIZER_NOT_LINKED) instead of inventing a
 * pseudo-principal owner. */
export function resolveOrganizerOrg(input: {
  linkedOrgId: string | null;
  organizerName: string | null;
  submissionRef?: string;
  orgBlock?: { name?: unknown; kind?: unknown; city?: unknown; country?: unknown; website?: unknown } | null;
}): { orgId: string; created: boolean } | null {
  const name = input.organizerName?.trim();
  if (input.linkedOrgId) {
    const linked = db.query("SELECT id FROM crm_organizations WHERE id = ?").get(input.linkedOrgId) as { id: string } | undefined;
    if (linked) return { orgId: linked.id, created: false };
  }
  if (name) {
    const byName = db
      .query("SELECT id FROM crm_organizations WHERE lower(name) = lower(?) ORDER BY verified DESC, id LIMIT 1")
      .get(name) as { id: string } | undefined;
    if (byName) return { orgId: byName.id, created: false };
  }
  if (name && input.orgBlock && String(input.orgBlock.name ?? "").trim().toLowerCase() === name.toLowerCase()) {
    const id = rid("org");
    const external = input.submissionRef ?? id;
    db.run(
      `INSERT OR IGNORE INTO crm_organizations (id, source_system, external_id, name, sector, city, country, verified, notes, first_seen_run, last_seen_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        "submission",
        external,
        name,
        txtOrNull(input.orgBlock.kind),
        txtOrNull(input.orgBlock.city),
        txtOrNull(input.orgBlock.country),
        0,
        "created at draft conversion from the submission's Organizations block (unverified)",
        null,
        now(),
      ],
    );
    const row = db
      .query("SELECT id FROM crm_organizations WHERE source_system = 'submission' AND external_id = ?")
      .get(external) as { id: string } | undefined;
    if (row) return { orgId: row.id, created: true };
  }
  return null;
}

/** Organizer ownership row (LR03 D1 additive table). owner_id prefers the
 * submitter's engine user (so the promoter console scopes it to them);
 * otherwise the REAL organization principal `org:<crm_organizations.id>` —
 * visible to staff/admin until the organizer registers, never to other
 * promoters. No hash pseudo-principals (R4-LR01 correction 2). */
function ensureOwnership(eventId: string, submitterEmail: string | null, organizerName: string, orgId: string): void {
  let ownerId: string | null = null;
  let ownerName = organizerName;
  if (submitterEmail) {
    const u = db.query("SELECT id, name FROM users WHERE email = ?").get(submitterEmail.toLowerCase()) as { id: string; name: string } | undefined;
    if (u) {
      ownerId = u.id;
      ownerName = u.name;
    }
  }
  if (!ownerId) ownerId = `org:${orgId}`;
  db.run("INSERT OR IGNORE INTO event_owners (event_id, owner_id, owner_name, claimed_at) VALUES (?,?,?,?)", [eventId, ownerId, ownerName, now()]);
}

/* ================================================================== */
/* The recorded authorization ledger (R4-LR01 correction 6)              */
/* ================================================================== */

export interface AuthorizationRecord {
  id: string;
  subject_type: string;
  subject_id: string;
  org_id: string | null;
  decision: string;
  decided_by: string;
  decided_at: string;
  basis: string | null;
  rights_scope: string | null;
  expires_at: string | null;
  notes: string | null;
}

const AUTH_SUBJECT_TYPES = ["event", "edition", "organization", "market"] as const;
const AUTH_DECISIONS = ["GRANTED", "DENIED", "REVOKED"] as const;

/** The LATEST recorded decision for a subject — whatever it says. A later
 * REVOKED or DENIED therefore supersedes an earlier GRANTED (the
 * revocation check the R4 battery missed). */
export function latestAuthorization(subjectType: string, subjectId: string): AuthorizationRecord | null {
  const row = db
    .query(
      `SELECT id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, rights_scope, expires_at, notes
       FROM event_authorizations WHERE subject_type = ? AND subject_id = ?
       ORDER BY decided_at DESC, rowid DESC LIMIT 1`,
    )
    .get(subjectType, subjectId) as AuthorizationRecord | undefined;
  return row ?? null;
}

/** R4-LR02 A3 (fail-closed scope policy): a GRANTED authorization with
 * NO rights_scope no longer satisfies the publication gate. Legacy rows
 * recorded before scopes existed must be re-recorded with an explicit
 * scope (ALL or a market list) before they can authorize publication —
 * missing evidence can never silently pass an evidence-based gate. */
function scopeCoversMarket(rightsScope: string | null | undefined, market: string): boolean {
  if (!rightsScope || rightsScope.trim() === "") return false; // fail-closed (documented LR02 policy)
  const s = rightsScope.trim().toUpperCase();
  return s === "ALL" || s === "*" || s.split(",").map((x) => x.trim()).filter(Boolean).includes(market);
}

function authorizationValid(auth: AuthorizationRecord, market: string | null): { ok: boolean; reason: string } {
  if (auth.decision !== "GRANTED") {
    return { ok: false, reason: `latest recorded decision for ${auth.subject_type} ${auth.subject_id} is ${auth.decision} (decided ${auth.decided_at} by ${auth.decided_by})` };
  }
  if (auth.expires_at) {
    const exp = Date.parse(auth.expires_at);
    // R4-LR02 A3 (fail-closed expiry): a MALFORMED expiry is NOT valid —
    // an unparseable date can never satisfy an evidence-based gate
    if (!Number.isFinite(exp)) {
      return { ok: false, reason: `authorization for ${auth.subject_type} ${auth.subject_id} carries a malformed expiry '${auth.expires_at}' — treated as invalid until re-recorded` };
    }
    if (exp < Date.now()) {
      return { ok: false, reason: `authorization for ${auth.subject_type} ${auth.subject_id} expired ${auth.expires_at}` };
    }
  }
  if (market && !scopeCoversMarket(auth.rights_scope, market)) {
    return { ok: false, reason: `authorization scope '${auth.rights_scope}' does not cover market ${market}` };
  }
  if (!auth.basis || auth.basis.trim() === "") {
    return { ok: false, reason: `GRANTED decision for ${auth.subject_type} ${auth.subject_id} carries no evidence basis` };
  }
  return { ok: true, reason: "" };
}

/** Record an organizer / market authorization decision. This is the
 * INDEPENDENT evidence path — admin-only, basis mandatory — that approval
 * and release later VERIFY. Recording is completely separate from the
 * release operation so an approval action can never manufacture the
 * evidence it is supposed to check (R4-LR01 correction 6). */
export function recordAuthorization(
  input: {
    subject_type: string;
    subject_id: string;
    decision: string;
    basis: string;
    rights_scope?: string | null;
    expires_at?: string | null;
    notes?: string | null;
  },
  actor: Principal,
): { ok: boolean; code?: string; message?: string; record?: AuthorizationRecord } {
  if (!(AUTH_SUBJECT_TYPES as readonly string[]).includes(input.subject_type)) {
    return { ok: false, code: "BAD_SUBJECT", message: `subject_type must be one of ${AUTH_SUBJECT_TYPES.join(", ")}` };
  }
  if (!(AUTH_DECISIONS as readonly string[]).includes(input.decision)) {
    return { ok: false, code: "BAD_DECISION", message: `decision must be one of ${AUTH_DECISIONS.join(", ")} (use PENDING only through the review surface)` };
  }
  const subjectId = input.subject_id?.trim();
  if (!subjectId) return { ok: false, code: "BAD_SUBJECT", message: "subject_id is required" };
  const basis = input.basis?.trim();
  if (!basis) {
    return { ok: false, code: "BASIS_REQUIRED", message: "an evidence basis is required (the agreement, LOI or verification record this decision stands on)" };
  }
  let orgId: string | null = null;
  if (input.subject_type === "organization") {
    const org = db.query("SELECT id FROM crm_organizations WHERE id = ? OR lower(name) = lower(?)").get(subjectId, subjectId) as { id: string } | undefined;
    if (!org) return { ok: false, code: "ORG_NOT_FOUND", message: `no crm_organizations row for '${subjectId}' — link the organizer first` };
    orgId = org.id;
  }
  // R4-LR02 A3: rights_scope is REQUIRED — an authorization decision must
  // state its market scope up front ('ALL' or a comma-separated market
  // list), so the publication gate can stay fail-closed for legacy rows.
  const scope = input.rights_scope?.trim() ? input.rights_scope.trim().toUpperCase() : null;
  if (!scope) {
    return { ok: false, code: "BAD_SCOPE", message: "rights_scope is required — state 'ALL' or a comma-separated market list (e.g. ZW,ZA) so the grant's coverage is explicit" };
  }
  if (scope !== "ALL" && scope !== "*" && !scope.split(",").map((m: string) => m.trim()).filter(Boolean).every((m: string) => m in MARKET_BY_COUNTRY)) {
    return { ok: false, code: "BAD_SCOPE", message: `rights_scope must be 'ALL' or a comma-separated market list (e.g. ZW,ZA) — got '${input.rights_scope}'` };
  }
  let expires: string | null = null;
  if (input.expires_at) {
    const t = Date.parse(input.expires_at);
    if (!Number.isFinite(t)) return { ok: false, code: "BAD_EXPIRY", message: "expires_at must be an ISO date/datetime" };
    expires = input.expires_at;
  }
  const attribution = `${actor.email} (${actor.role})`;
  const id = rid("auth");
  const stamp = now();
  db.run(
    `INSERT INTO event_authorizations (id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, rights_scope, expires_at, notes)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [id, input.subject_type, input.subject_type === "organization" && orgId ? orgId : subjectId, orgId, input.decision, attribution, stamp, basis, scope, expires, input.notes?.trim() || null],
  );
  db.run(
    `INSERT INTO publication_audit (id, subject_type, subject_id, action, from_state, to_state, actor, at, reason)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [rid("pub"), `authorization:${input.subject_type}`, subjectId, `authorization.${input.decision.toLowerCase()}`, "", input.decision, attribution, stamp, basis],
  );
  return { ok: true, record: latestAuthorization(input.subject_type, subjectId) ?? undefined };
}

export interface PublicationGateResult {
  ok: boolean;
  code?: string;
  message?: string;
  market_approved: boolean;
  authorization?: AuthorizationRecord;
  checked: { subject_type: string; subject_id: string; outcome: string }[];
}

/** THE PUBLICATION GATE — verify, never manufacture.
 *
 * Checks, in order: (a) the event's market is an authorized Wave 1 market
 * or carries a recorded market approval; (b) a VALID independently
 * recorded organizer authorization exists for the subject chain
 * (event → source edition → organizing organization), where valid means
 * latest decision GRANTED (revocation-aware), unexpired, scope covering
 * the market, with an evidence basis. Publishing DOES NOT write any
 * authorization row. */
export function verifyPublicationAuthorization(eventId: string): PublicationGateResult {
  const row = db
    .query(
      `SELECT e.id, e.market, m.organizer_org_id, m.source_kind, m.source_ref FROM events e
       LEFT JOIN event_draft_meta m ON m.event_id = e.id WHERE e.id = ?`,
    )
    .get(eventId) as { id: string; market: string; organizer_org_id: string | null; source_kind: string | null; source_ref: string | null } | undefined;
  if (!row) return { ok: false, code: "NOT_FOUND", message: `no event '${eventId}'`, market_approved: false, checked: [] };
  const checked: PublicationGateResult["checked"] = [];

  // (a) market gate — Wave 1 by default, extended only by recorded approval
  let marketApproved = (WAVE1_PUBLICATION_MARKETS as readonly string[]).includes(row.market);
  if (!marketApproved) {
    const mAuth = latestAuthorization("market", row.market);
    const verdict = mAuth ? authorizationValid(mAuth, row.market) : null;
    marketApproved = !!(mAuth && verdict?.ok);
    checked.push({ subject_type: "market", subject_id: row.market, outcome: mAuth ? (verdict!.ok ? "GRANTED (valid)" : verdict!.reason) : "no recorded market approval" });
  }
  if (!marketApproved) {
    return {
      ok: false,
      code: "MARKET_NOT_APPROVED",
      message: `market ${row.market} is outside the authorized Wave 1 publication markets (${WAVE1_PUBLICATION_MARKETS.join(", ")}) — publication stays blocked until a separate market approval is recorded`,
      market_approved: false,
      checked,
    };
  }

  // (b) the organizer/subject authorization chain. Edition subjects are
  // checked by BOTH identities (registry table id and external EVT-… id)
  // so evidence recorded against either form resolves.
  //
  // R4-LR02 A3 — THE PRECEDENCE POLICY (deny-wins, documented):
  //   1. The LATEST decision per subject governs that subject (a later
  //      REVOKED/DENIED supersedes an earlier GRANTED for the SAME subject).
  //   2. An explicit DENIED or REVOKED latest decision ANYWHERE in the
  //      chain (event → edition → organization) BLOCKS publication — a
  //      narrower or more-specific grant can never silently bypass an
  //      explicit revocation at another level.
  //   3. Otherwise at least one subject in the chain must carry a VALID
  //      GRANTED (unexpired + parseable, scope covering the market, with
  //      an evidence basis).
  const subjects: { subject_type: string; subject_id: string }[] = [{ subject_type: "event", subject_id: row.id }];
  if (row.source_kind === "CATALOG_EDITION" && row.source_ref) {
    subjects.push({ subject_type: "edition", subject_id: row.source_ref });
    const edRow = db.query("SELECT id FROM event_editions_staged WHERE external_id = ?").get(row.source_ref) as { id: string } | undefined;
    if (edRow) subjects.push({ subject_type: "edition", subject_id: edRow.id });
  }
  if (row.organizer_org_id) subjects.push({ subject_type: "organization", subject_id: row.organizer_org_id });
  let firstValid: AuthorizationRecord | undefined;
  let blockingRevocation: { subject_type: string; subject_id: string; auth: AuthorizationRecord } | null = null;
  for (const s of subjects) {
    const auth = latestAuthorization(s.subject_type, s.subject_id);
    if (!auth) {
      checked.push({ subject_type: s.subject_type, subject_id: s.subject_id, outcome: "no recorded decision" });
      continue;
    }
    const verdict = authorizationValid(auth, row.market);
    checked.push({ subject_type: s.subject_type, subject_id: s.subject_id, outcome: verdict.ok ? `GRANTED (valid, basis: ${auth.basis})` : verdict.reason });
    if (verdict.ok && !firstValid) firstValid = auth;
    // rule 2 — deny-wins: remember the first explicit DENIED/REVOKED in the chain
    if (!blockingRevocation && (auth.decision === "REVOKED" || auth.decision === "DENIED")) {
      blockingRevocation = { subject_type: s.subject_type, subject_id: s.subject_id, auth };
    }
  }
  if (blockingRevocation) {
    return {
      ok: false,
      code: blockingRevocation.auth.decision === "REVOKED" ? "AUTHORIZATION_REVOKED" : "AUTHORIZATION_DENIED",
      message: `the latest recorded decision for ${blockingRevocation.subject_type} ${blockingRevocation.subject_id} is ${blockingRevocation.auth.decision} (decided ${blockingRevocation.auth.decided_at} by ${blockingRevocation.auth.decided_by}) — an explicit revocation or denial at any level of the authorization chain blocks publication regardless of other grants; re-record a valid authorization with its evidence basis to proceed`,
      market_approved: true,
      checked,
    };
  }
  if (!firstValid) {
    return {
      ok: false,
      code: "AUTHORIZATION_REQUIRED",
      message: `no valid recorded organizer authorization for event ${row.id} — ${checked.map((c) => `${c.subject_type}:${c.subject_id} → ${c.outcome}`).join("; ")} — record the organizer's ticket-selling authorization with its evidence basis BEFORE approving or publishing; the release operation will not create it`,
      market_approved: true,
      checked,
    };
  }
  return { ok: true, market_approved: true, authorization: firstValid, checked };
}

/* ================================================================== */
/* The single draft creation site                                        */
/* ================================================================== */

interface TierInput {
  name: string;
  price_minor: number;
  remaining: number;
  per_order_limit: number;
}

function insertDraftEvent(input: {
  title: string;
  category: string;
  city: string;
  country: string;
  market: string;
  venue: string;
  startsAt: string;
  datePrecision: "FULL" | "DAY";
  organizer: string;
  currency: string;
  cover: string;
  description: string;
  timezoneIana: string | null;
  admissionKind: string | null;
  seriesExternalId: string | null;
  tiers: TierInput[];
}): { id: string; slug: string } {
  const id = rid("evt");
  const slug = freshSlug(editionSlugBase(input.title, input.startsAt.slice(0, 10)));
  const zoneId = rid("zone");
  const tx = db.transaction(() => {
    db.run(
      `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency,
                           venue_map_json, publication_status, published_at, timezone_iana, admission_kind, date_precision, series_external_id, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id, slug, input.title, input.category, input.city, input.country, input.market, input.venue, input.startsAt,
        input.organizer, input.cover, input.description, input.currency,
        JSON.stringify({ version: 1, kind: "ga", sections: [{ id: "s1", name: "Main", kind: "ga" }] }),
        // EXPLICIT fail-closed values — never a column default (§7.2):
        "UNPUBLISHED", null, input.timezoneIana, input.admissionKind, input.datePrecision, input.seriesExternalId, "ON_SALE",
      ],
    );
    db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneId, id, "Main"]);
    for (const t of input.tiers) {
      db.run(
        `INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,?)`,
        [rid("tier"), id, zoneId, t.name, t.price_minor, t.remaining, t.remaining, t.per_order_limit],
      );
    }
  });
  tx();
  return { id, slug };
}

function insertDraftMeta(input: {
  eventId: string;
  sourceKind: DraftSourceKind;
  sourceRef: string;
  sourceRun: string | null;
  sourceRow: Record<string, unknown>;
  organizerOrgId: string | null;
  organizerName: string;
  submitterEmail: string | null;
  seriesExternalId: string | null;
  venueExternalId: string | null;
  observedPricing: unknown;
  venueContext: unknown;
  unresolved: UnresolvedField[];
  actor: Principal;
}): void {
  const stamp = now();
  db.run(
    `INSERT INTO event_draft_meta (event_id, draft_state, source_kind, source_ref, source_run, source_row_json,
       organizer_org_id, organizer_name, submitter_email, series_external_id, venue_external_id,
       observed_pricing_json, venue_context_json, unresolved_json, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      input.eventId, "DRAFT_CREATED", input.sourceKind, input.sourceRef, input.sourceRun,
      JSON.stringify(input.sourceRow), input.organizerOrgId, input.organizerName, input.submitterEmail,
      input.seriesExternalId, input.venueExternalId,
      input.observedPricing === null ? null : JSON.stringify(input.observedPricing),
      input.venueContext === null ? null : JSON.stringify(input.venueContext),
      JSON.stringify(input.unresolved),
      `${input.actor.email} (${input.actor.role})`, stamp, stamp,
    ],
  );
  appendPublicationAudit(input.eventId, "event_draft.created", "NULL", "UNPUBLISHED", `${input.actor.email} (${input.actor.role})`,
    `draft created from ${input.sourceKind} ${input.sourceRef}${input.unresolved.length ? ` — unresolved: ${input.unresolved.join(", ")}` : ""}`);
}

/* ================================================================== */
/* Source 1: an APPROVED_FOR_PUBLICATION organizer submission            */
/* ================================================================== */

interface SubmissionSpreadsheetRow {
  row_number: number;
  sheet: string;
  data: Record<string, unknown>;
  errors: { field: string; message: string }[];
  warnings: { field: string; message: string }[];
  duplicate_of?: number;
}

interface SubmissionSpreadsheetState {
  filename: string;
  source_sha256: string;
  ok: boolean;
  rows: SubmissionSpreadsheetRow[];
}

const txt = (v: unknown): string | null => {
  if (typeof v === "string") {
    const s = v.trim();
    return s === "" ? null : s;
  }
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};

const txtOrNull = (v: unknown): string | null => txt(v);

/** Safe per-run cap — a conversion never spawns more drafts than this. */
export const MAX_DRAFTS_PER_CONVERSION = 200;

/** A normalized event row from EITHER source shape: a spreadsheet Events
 * row, or the six-block form payload (R4-LR01 correction 7 — the form
 * path maps event.name / mediaLegal.rights_confirmation / admissions.tiers
 * through the SAME strict field contract, no parallel lax mapping). */
interface NormalizedEventRow {
  title: string;
  data: Record<string, unknown>;
  row: SubmissionSpreadsheetRow | null;
  origin: string;
  formTiers: { name: unknown; price: unknown; quantity: unknown }[] | null;
  formCurrency: string | null;
}

function normalizeRows(payload: any, sheet: SubmissionSpreadsheetState | null): NormalizedEventRow[] {
  const out: NormalizedEventRow[] = [];
  if (sheet?.rows?.length) {
    for (const r of sheet.rows) {
      if (r.sheet !== "Events") continue;
      out.push({ title: txt(r.data.event_name) ?? "", data: r.data, row: r, origin: `Events!row ${r.row_number}`, formTiers: null, formCurrency: null });
    }
    return out;
  }
  // no bulk upload — the six-block form payload is a single event source
  const e = payload?.event ?? {};
  const m = payload?.mediaLegal ?? {};
  const a = payload?.admissions ?? {};
  const name = txt(e.name);
  if (!name) return out;
  const formRights = m.rights_confirmation === true ? "yes" : m.rights_confirmation === false ? "no" : null;
  out.push({
    title: name,
    data: {
      event_name: name,
      series_name: txt(e.series_name) ?? null,
      start_date: txt(e.start_date) ?? null,
      start_time: txt(e.start_time) ?? null,
      end_date: txt(e.end_date) ?? null,
      timezone: txt(e.timezone) ?? null,
      city: txt(e.city) ?? null,
      country: txt(e.country) ?? null,
      venue_name: txt(e.venue_name) ?? null,
      category: txt(e.category) ?? null,
      admission_kind: txt(e.admission_kind) ?? null,
      expected_capacity: txt(e.expected_capacity) ?? null,
      public_url: txt(e.public_url) ?? null,
      artwork_url: txt(m.poster_url) ?? null,
      rights_confirmation: formRights,
      notes: txt(e.description) ?? null,
    },
    row: null,
    origin: "form-payload",
    formTiers: Array.isArray(a.tiers) ? a.tiers : null,
    formCurrency: txt(a.currency),
  });
  return out;
}

export function draftsFromSubmission(subRef: string, actor: Principal): ConversionResult {
  const empty = (code: string, message: string): ConversionResult => ({
    ok: false, code, message, source: { kind: "SUBMISSION", ref: subRef }, outcomes: [], created: 0, skipped: 0, flagged: 0, invalid: 0,
  });

  const sub = db
    .query("SELECT * FROM public_submissions WHERE id = ? OR reference = ?")
    .get(subRef, subRef) as any;
  if (!sub) return empty("NOT_FOUND", `no submission '${subRef}'`);
  if (sub.path !== "organizer_event" && sub.path !== "promoter_tour") {
    return empty("WRONG_PATH", `submission path '${sub.path}' does not carry event worksheets (organizer_event or promoter_tour required)`);
  }
  if (sub.status !== "APPROVED_FOR_PUBLICATION") {
    return empty("NOT_APPROVED", `submission ${sub.reference} is '${sub.status}' — drafts require APPROVED_FOR_PUBLICATION`);
  }

  const payload = sub.payload_json ? JSON.parse(sub.payload_json) : {};
  const sheet: SubmissionSpreadsheetState | null = sub.spreadsheet_json ? JSON.parse(sub.spreadsheet_json) : null;

  const eventRows = normalizeRows(payload, sheet);
  if (eventRows.length === 0) return empty("NO_EVENT_ROWS", "the submission carries no Events rows and no form event");

  const admissions: SubmissionSpreadsheetRow[] = (sheet?.rows ?? []).filter((r) => r.sheet === "Admissions");
  const venues: SubmissionSpreadsheetRow[] = (sheet?.rows ?? []).filter((r) => r.sheet === "Venues");

  // the organizer identity (R4-LR01 correction 2): a REAL organization row
  const organizerName =
    txt(payload?.organization?.name) ?? txt(sheet?.rows?.find((r) => r.sheet === "Organizations")?.data?.organizer_name) ??
    txt(payload?.event?.organizer_name) ?? txt(sub.submitter_org) ?? txt(sub.submitter_name) ?? "";
  const submitterEmail = txt(sub.submitter_email);
  const linkedOrgId = txt(sub.linked_org_id);
  const orgBlock = payload?.organization ?? null;
  const orgResolution = resolveOrganizerOrg({ linkedOrgId, organizerName: organizerName || null, submissionRef: sub.reference, orgBlock });
  if (!orgResolution) {
    // fail-closed: without a resolvable organizer organization there is no
    // owner to hold rights — every row is refused, visibly
    return empty(
      "ORGANIZER_NOT_LINKED",
      `no organizing organization could be resolved for submission ${sub.reference} ('${organizerName || "(none)"}') — link or register the organizer (crm_organizations) before conversion; pseudo-owner drafts are refused`,
    );
  }
  const organizerOrgId = orgResolution.orgId;

  const outcomes: DraftRowOutcome[] = [];
  let created = 0, skipped = 0, flagged = 0, invalid = 0;

  for (const ev of eventRows) {
    if (created >= MAX_DRAFTS_PER_CONVERSION) {
      outcomes.push({ source_row: ev.origin, title: ev.title || null, disposition: "ROW_INVALID", reasons: [`LIMIT: conversion capped at ${MAX_DRAFTS_PER_CONVERSION} drafts`] });
      invalid++;
      continue;
    }
    const reasons: string[] = [];
    const d = ev.data;
    const title = txt(d.event_name);
    if (!title) { outcomes.push({ source_row: ev.origin, title: null, disposition: "ROW_INVALID", reasons: ["event_name required"] }); invalid++; continue; }

    // row-level machine validation results ride with the row
    if (ev.row && ev.row.errors.length > 0) {
      outcomes.push({ source_row: ev.origin, title, disposition: "ROW_INVALID", reasons: ev.row.errors.map((e) => `${e.field}: ${e.message}`) });
      invalid++;
      continue;
    }

    const rights = txt(d.rights_confirmation)?.toLowerCase();
    if (rights !== "yes" && rights !== "y") {
      outcomes.push({ source_row: ev.origin, title, disposition: "RIGHTS_NOT_CONFIRMED", reasons: ["rights_confirmation must be 'yes' before a draft can exist (an attestation on the worksheet; the recorded authorization is still required before approval)"] });
      invalid++;
      continue;
    }

    const country = txt(d.country)?.toUpperCase() ?? "";
    const market = MARKET_BY_COUNTRY[country];
    if (!market) {
      outcomes.push({ source_row: ev.origin, title, disposition: "MARKET_UNSUPPORTED", reasons: [`country '${country || "(missing)"}' is outside the commerce markets (ZW, ZA, KE, NG, GH) — keep it in research`] });
      invalid++;
      continue;
    }

    const startDate = txt(d.start_date);
    if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      outcomes.push({ source_row: ev.origin, title, disposition: "NO_CONFIRMED_DATE", reasons: ["start_date must be a full YYYY-MM-DD — never invented"] });
      invalid++;
      continue;
    }

    // idempotency + conflict detection on the source row identity
    const sourceSystem = `submission:${sub.reference}`;
    const externalId = ev.row ? `Events!${ev.row.row_number}` : `form:${sha256Hex(title).slice(0, 12)}`;
    const contentHash = sha256Hex(JSON.stringify({ tab: "Events", data: d }));
    const existing = findExternalLink(sourceSystem, externalId);
    if (existing) {
      if (existing.content_hash === contentHash) {
        outcomes.push({ source_row: ev.origin, title, disposition: "ALREADY_CONVERTED", reasons: ["identical content already converted (idempotent skip)"], existing_event_id: existing.event_id });
        skipped++;
        continue;
      }
      outcomes.push({ source_row: ev.origin, title, disposition: "CONFLICT_CONTENT", reasons: ["same source row previously converted with DIFFERENT content — reviewer must resolve (keep existing or withdraw and re-convert)"], existing_event_id: existing.event_id });
      flagged++;
      continue;
    }

    // duplicate guard (R4-LR01 correction 3 + R4-LR02 A4): the stable
    // identity is title + DATE + MARKET. The collision query filters by
    // market IN SQL and checks EVERY matching row — with same-titled
    // events live in several markets, a single arbitrary `.get()` match
    // could miss a true same-market duplicate (LR01 review finding 5).
    const baseSlug = editionSlugBase(title, startDate);
    const slugClash = db
      .query("SELECT id, market FROM events WHERE (slug = ? OR slug LIKE ?) AND market = ? LIMIT 1")
      .get(baseSlug, `${baseSlug}-%`, market) as { id: string; market: string } | undefined;
    if (slugClash) {
      outcomes.push({ source_row: ev.origin, title, disposition: "DUPLICATE_SLUG", reasons: [`an event with the same title, start date (${startDate}) and market already exists — review before converting (a different date for the same title converts as a new edition; a different market is a separate market edition)`], existing_event_id: slugClash.id });
      flagged++;
      continue;
    }

    /* ---- field resolution: NO SUBSTITUTIONS (R4-LR01 correction 1) ---- */
    const unresolved: UnresolvedField[] = [];
    const city = txt(d.city) ?? "";
    if (!city) unresolved.push("CITY");
    const venueName = txt(d.venue_name) ?? "";
    if (!venueName) unresolved.push("VENUE");
    const categoryRaw = txt(d.category)?.toLowerCase() ?? null;
    const category = categoryRaw && (CATEGORIES as readonly string[]).includes(categoryRaw) ? categoryRaw : "";
    if (!category) unresolved.push("CATEGORY");
    const admissionRaw = txt(d.admission_kind)?.toLowerCase() ?? null;
    const admissionKind =
      admissionRaw === "paid" ? "PAID" : admissionRaw === "free_registration" ? "FREE_REGISTRATION" : "UNKNOWN";
    if (admissionKind === "UNKNOWN") unresolved.push("ADMISSION_KIND");
    const tz = txt(d.timezone);
    const when = resolveWhen(startDate, txt(d.start_time), tz);
    unresolved.push(...when.unresolved);

    /* ---- admission tiers: currency-aware, quantity-validated (corr. 4) -- */
    const unresolvedTiers: UnresolvedField[] = [];
    const tierDrafts: { name: string; price_minor: number; remaining: number; currency: string }[] = [];
    const tierIssues: string[] = [];
    const collectTier = (tierName: string | null, currencyRaw: string | null, priceRaw: string | null, qtyRaw: string | null, label: string) => {
      const currency = currencyRaw?.trim().toUpperCase() ?? null;
      if (!currency || !(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
        tierIssues.push(`${label}: admission currency '${currencyRaw ?? "(missing)"}' is not a supported currency (${SUPPORTED_CURRENCIES.join(", ")}) — tier not created`);
        unresolvedTiers.push("ADMISSION_CURRENCY");
        return;
      }
      const minor = parseMinorUnits(priceRaw);
      if (minor === null) {
        tierIssues.push(`${label}: price '${priceRaw ?? "(missing)"}' is not a plain 0–2-decimal major-unit amount — tier not created`);
        unresolvedTiers.push("INVALID_PRICE");
        return;
      }
      if (!qtyRaw || !/^\d+$/.test(qtyRaw)) {
        tierIssues.push(`${label}: quantity '${qtyRaw ?? "(missing)"}' is not a whole number — tier not created`);
        unresolvedTiers.push("INVALID_QUANTITY");
        return;
      }
      const qty = Number(qtyRaw);
      if (qty === 0) {
        tierIssues.push(`${label}: authorized quantity is zero — tier recorded at zero inventory until an authorized quantity is provided`);
        unresolvedTiers.push("AUTHORIZED_CAPACITY");
        tierDrafts.push({ name: tierName || "General", price_minor: minor, remaining: 0, currency });
        return;
      }
      if (qty > MAX_TIER_QUANTITY) {
        tierIssues.push(`${label}: quantity ${qty} exceeds the ${MAX_TIER_QUANTITY} per-tier maximum — refused rather than clipped`);
        unresolvedTiers.push("QUANTITY_OVERFLOW");
        return;
      }
      tierDrafts.push({ name: tierName || "General", price_minor: minor, remaining: qty, currency });
    };
    if (ev.formTiers) {
      for (const [i, t] of ev.formTiers.entries()) {
        collectTier(txt(t?.name), ev.formCurrency, txt(t?.price) ?? (typeof t?.price === "number" ? String(t.price) : null), txt(t?.quantity) ?? (typeof t?.quantity === "number" ? String(t.quantity) : null), `Admissions form tier ${i + 1}`);
      }
    } else {
      for (const a of admissions) {
        if (a.errors.length > 0) continue;
        const name = txt(a.data.event_name);
        if (!name || name.toLowerCase().replace(/\s+/g, "") !== title.toLowerCase().replace(/\s+/g, "")) continue;
        collectTier(txt(a.data.tier_name), txt(a.data.currency), txt(a.data.price), txt(a.data.quantity), `Admissions!row ${a.row_number}`);
      }
    }
    const tierCurrencies = new Set(tierDrafts.map((t) => t.currency));
    if (tierCurrencies.size > 1) {
      tierIssues.push(`admission tiers carry conflicting currencies (${[...tierCurrencies].join(", ")}) — resolve to a single currency before publication`);
      unresolvedTiers.push("CURRENCY_CONFLICT");
    }
    if (admissionKind === "PAID" && tierDrafts.length === 0) {
      unresolvedTiers.push("ADMISSION_TIERS");
      tierIssues.push("no valid Admissions rows matched — a paid draft cannot publish without tiers");
    }
    // currency: the tiers' own currency when present; for free events the
    // documented market display default (no price is ever created from it)
    const eventCurrency = tierCurrencies.size === 1 ? [...tierCurrencies][0]
      : admissionKind === "FREE_REGISTRATION" ? CURRENCY_BY_MARKET[market]
      : "";
    if (admissionKind === "PAID" && !eventCurrency) unresolvedTiers.push("ADMISSION_CURRENCY");
    for (const issue of tierIssues) reasons.push(issue);
    unresolved.push(...unresolvedTiers);

    const venueCtx = venues
      .map((v) => v.data)
      .find((v) => txt(v.venue_name)?.toLowerCase().replace(/\s+/g, "") === venueName.toLowerCase().replace(/\s+/g, "")) ?? null;

    const cover = txt(d.artwork_url) ?? "/brand/cat-music.png";
    const inserted = insertDraftEvent({
      title,
      category,
      city,
      country,
      market,
      venue: venueName,
      startsAt: when.startsAt,
      datePrecision: when.precision,
      organizer: organizerName,
      currency: eventCurrency,
      cover,
      description: txt(d.notes) ?? txt(d.public_url) ?? "",
      timezoneIana: tz,
      admissionKind,
      seriesExternalId: txt(d.series_name) ? `series:${slugify(txt(d.series_name)!)}` : null,
      tiers: tierDrafts.map((t) => ({ name: t.name, price_minor: t.price_minor, remaining: t.remaining, per_order_limit: 4 })),
    });
    insertDraftMeta({
      eventId: inserted.id,
      sourceKind: "SUBMISSION",
      sourceRef: sub.reference,
      sourceRun: null,
      sourceRow: { origin: ev.origin, external_id: externalId, content_hash: contentHash, filename: sheet?.filename ?? null, source_sha256: sheet?.source_sha256 ?? null, data: d, warnings: ev.row?.warnings ?? [], unresolved, tier_issues: tierIssues },
      organizerOrgId,
      organizerName: organizerName || "Organizer",
      submitterEmail,
      seriesExternalId: txt(d.series_name) ? `series:${slugify(txt(d.series_name)!)}` : null,
      venueExternalId: null,
      observedPricing: null,
      venueContext: venueCtx,
      unresolved,
      actor,
    });
    ensureOwnership(inserted.id, submitterEmail, organizerName || "Organizer", organizerOrgId);
    recordExternalLink(inserted.id, sourceSystem, externalId, contentHash, txt(d.public_url));
    outcomes.push({ source_row: ev.origin, title, disposition: "DRAFT_CREATED", reasons, draft_id: inserted.id, slug: inserted.slug });
    if (reasons.length > 0 || unresolved.length > 0) flagged++;
    created++;
  }

  return {
    ok: true,
    source: { kind: "SUBMISSION", ref: sub.reference },
    outcomes,
    created,
    skipped,
    flagged,
    invalid,
  };
}

/* ================================================================== */
/* Source 2: authorized registry editions                               */
/* ================================================================== */

export function draftsFromEditions(input: { editionIds?: string[]; runId?: string }, actor: Principal): ConversionResult {
  const empty = (code: string, message: string): ConversionResult => ({
    ok: false, code, message, source: { kind: "CATALOG_EDITION", ref: input.runId ?? "(edition set)" }, outcomes: [], created: 0, skipped: 0, flagged: 0, invalid: 0,
  });

  let editionIds = input.editionIds ?? [];
  if (!editionIds.length && input.runId) {
    editionIds = (
      db
        .query(
          `SELECT e.id FROM event_editions_staged e
           JOIN catalog_import_rows r ON r.entity_type = 'EDITION' AND r.entity_ref = e.id
           WHERE r.run_id = ? AND r.disposition IN ('ACCEPTED','LINKED')`,
        )
        .all(input.runId) as { id: string }[]
    ).map((r) => r.id);
  }
  if (!editionIds.length) return empty("NO_EDITIONS", "no edition ids resolved (pass edition_ids or an accepted run_id)");

  const outcomes: DraftRowOutcome[] = [];
  let created = 0, skipped = 0, flagged = 0, invalid = 0;

  for (const editionId of editionIds) {
    if (created >= MAX_DRAFTS_PER_CONVERSION) {
      outcomes.push({ source_row: editionId, title: null, disposition: "ROW_INVALID", reasons: [`LIMIT: conversion capped at ${MAX_DRAFTS_PER_CONVERSION} drafts`] });
      invalid++;
      continue;
    }
    const ed = db.query("SELECT * FROM event_editions_staged WHERE id = ?").get(editionId) as any;
    if (!ed) {
      outcomes.push({ source_row: editionId, title: null, disposition: "ROW_INVALID", reasons: ["edition not found"] });
      invalid++;
      continue;
    }
    const series = ed.series_id
      ? (db.query("SELECT * FROM event_series WHERE id = ?").get(ed.series_id) as any)
      : null;
    const title = txt(ed.title) ?? txt(series?.title) ?? null;
    if (!title) {
      outcomes.push({ source_row: editionId, title: null, disposition: "ROW_INVALID", reasons: ["edition has no title and no series title"] });
      invalid++;
      continue;
    }

    // research-only scopes never enter commerce (directive §7.4)
    if (ed.market_scope !== "OPERATIONAL") {
      outcomes.push({ source_row: editionId, title, disposition: "RESEARCH_ONLY_BLOCKED", reasons: [`market_scope '${ed.market_scope}' — research records stay outside commerce`] });
      invalid++;
      continue;
    }

    // the authorization gate (schema.ts): a GRANTED decision for this
    // edition, or for its organizing organization. R4-LR01 correction 2:
    // the organization FK is event_series.organizer_org_id (the previous
    // series.org_id read always missed) and the lookup is
    // REVOCATION-AWARE (the LATEST decision must be GRANTED — a later
    // REVOKED/DENIED supersedes an earlier grant).
    const org = series?.organizer_org_id
      ? (db.query("SELECT id, name FROM crm_organizations WHERE id = ?").get(series.organizer_org_id) as { id: string; name: string } | undefined)
      : undefined;
    const authSubjects: { subject_type: string; subject_id: string }[] = [{ subject_type: "edition", subject_id: editionId }];
    if (org) authSubjects.push({ subject_type: "organization", subject_id: org.id });
    let authOk = false;
    const authReasons: string[] = [];
    for (const s of authSubjects) {
      const auth = latestAuthorization(s.subject_type, s.subject_id);
      if (!auth) { authReasons.push(`no recorded decision for ${s.subject_type} ${s.subject_id}`); continue; }
      const country = txt(ed.country)?.toUpperCase() ?? "";
      const marketForScope = MARKET_BY_COUNTRY[country] ?? null; // null → scope check deferred to the release gate
      const verdict = authorizationValid(auth, marketForScope);
      if (verdict.ok) { authOk = true; break; }
      authReasons.push(`${s.subject_type} ${s.subject_id}: ${verdict.reason}`);
    }
    if (!authOk) {
      outcomes.push({
        source_row: editionId, title, disposition: "AUTHORIZATION_REQUIRED",
        reasons: authReasons.length ? authReasons : [`no GRANTED event_authorizations decision for edition ${ed.external_id} or its organizing organization — record the organizer authorization first`],
      });
      invalid++;
      continue;
    }

    // never invent dates: only FULL/DAY precision local_date converts
    const localDate = txt(ed.local_date);
    if (!localDate || !/^\d{4}-\d{2}-\d{2}/.test(localDate) || ed.date_precision === "UNKNOWN" || ed.date_precision === "MONTH" || ed.date_precision === "YEAR") {
      outcomes.push({ source_row: editionId, title, disposition: "NO_CONFIRMED_DATE", reasons: [`local_date '${localDate ?? "(none)"}' precision ${ed.date_precision ?? "UNKNOWN"} — a draft needs at least day precision`] });
      invalid++;
      continue;
    }

    const country = txt(ed.country)?.toUpperCase() ?? "";
    const market = MARKET_BY_COUNTRY[country];
    if (!market) {
      outcomes.push({ source_row: editionId, title, disposition: "MARKET_UNSUPPORTED", reasons: [`country '${country || "(missing)"}' is outside the commerce markets`] });
      invalid++;
      continue;
    }

    const venue = ed.venue_id
      ? (db.query("SELECT * FROM venues_catalog WHERE id = ?").get(ed.venue_id) as any)
      : null;

    // idempotency + conflict on the registry edition identity
    const sourceSystem = "catalog-registry";
    const externalId = txt(ed.external_id) ?? editionId;
    const contentHash = txt(ed.content_hash) ?? sha256Hex(JSON.stringify({ title, localDate }));
    const existing = findExternalLink(sourceSystem, externalId);
    if (existing) {
      if (existing.content_hash === contentHash) {
        outcomes.push({ source_row: editionId, title, disposition: "ALREADY_CONVERTED", reasons: ["edition already converted (idempotent skip)"], existing_event_id: existing.event_id });
        skipped++;
        continue;
      }
      outcomes.push({ source_row: editionId, title, disposition: "CONFLICT_CONTENT", reasons: ["edition content changed since the last conversion — reviewer must resolve"], existing_event_id: existing.event_id });
      flagged++;
      continue;
    }

    // duplicate guard (R4-LR01 correction 3 + R4-LR02 A4): title + DATE +
    // MARKET identity, market-filtered in SQL over ALL matches (see the
    // submission-path comment)
    const dateOnly = localDate.slice(0, 10);
    const baseSlug = editionSlugBase(title, dateOnly);
    const slugClash = db
      .query("SELECT id, market FROM events WHERE (slug = ? OR slug LIKE ?) AND market = ? LIMIT 1")
      .get(baseSlug, `${baseSlug}-%`, market) as { id: string; market: string } | undefined;
    if (slugClash) {
      outcomes.push({ source_row: editionId, title, disposition: "DUPLICATE_SLUG", reasons: [`an event with the same title, date (${dateOnly}) and market already exists — review before converting (a different date converts as a new edition; a different market is a separate market edition)`], existing_event_id: slugClash.id });
      flagged++;
      continue;
    }

    /* ---- field resolution: NO SUBSTITUTIONS (R4-LR01 correction 1) ---- */
    const unresolved: UnresolvedField[] = [];
    const reasons: string[] = [];
    const city = txt(ed.city) ?? "";
    if (!city) unresolved.push("CITY");
    const categoryRaw = txt(series?.category)?.toLowerCase() ?? null;
    const category = categoryRaw && (CATEGORIES as readonly string[]).includes(categoryRaw) ? categoryRaw : "";
    if (!category) unresolved.push("CATEGORY");
    const venueName = txt(venue?.name) ?? "";
    if (!venueName) unresolved.push("VENUE");
    const when = resolveWhen(dateOnly, txt(ed.time_local), txt(ed.tz));
    unresolved.push(...when.unresolved);

    // pricing: AUTHORIZED_OFFER rows become tiers; SOURCE_OBSERVED rows are
    // carried as observed context only (a worksheet price is never an offer).
    // R4-LR01 correction 4: NO fabricated inventory — an AUTHORIZED_OFFER
    // without a recorded quantity becomes a ZERO-inventory tier and the
    // draft stays unpublishable until the authorized capacity exists.
    const pricingRows = db.query("SELECT * FROM staged_pricing WHERE edition_id = ?").all(editionId) as any[];
    const offerRows = pricingRows.filter((p) => p.kind === "AUTHORIZED_OFFER");
    const tierDrafts: { name: string; price_minor: number; currency: string }[] = [];
    for (const p of offerRows) {
      const minor = Number(p.amount_minor_from);
      const currency = txt(p.currency)?.toUpperCase() ?? null;
      if (!Number.isSafeInteger(minor) || minor < 0) {
        reasons.push(`AUTHORIZED_OFFER pricing row '${p.id}': amount_minor_from '${p.amount_minor_from}' is not a non-negative integer minor amount — tier not created`);
        unresolved.push("INVALID_PRICE");
        continue;
      }
      if (!currency || !(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
        reasons.push(`AUTHORIZED_OFFER pricing row '${p.id}': currency '${p.currency ?? "(missing)"}' is not supported — tier not created`);
        unresolved.push("ADMISSION_CURRENCY");
        continue;
      }
      tierDrafts.push({ name: "Authorized offer", price_minor: minor, currency });
    }
    const offerCurrencies = new Set(tierDrafts.map((t) => t.currency));
    if (offerCurrencies.size > 1) {
      reasons.push(`authorized offers carry conflicting currencies (${[...offerCurrencies].join(", ")}) — resolve before publication`);
      unresolved.push("CURRENCY_CONFLICT");
    }
    if (offerRows.length > 0 && tierDrafts.length > 0) {
      // staged AUTHORIZED_OFFER pricing carries no quantity column: the
      // tier is created at ZERO inventory (visible, honest) until the
      // authorized quantity is recorded — never the fabricated 200
      reasons.push("NEEDS_AUTHORIZED_CAPACITY: the AUTHORIZED_OFFER records a price but no authorized quantity — tier created at zero inventory until capacity is recorded");
      unresolved.push("AUTHORIZED_CAPACITY");
    }
    if (tierDrafts.length === 0) {
      reasons.push("NEEDS_AUTHORIZED_PRICING: only SOURCE_OBSERVED pricing exists — an authorized offer must be recorded before publish");
      unresolved.push("ADMISSION_TIERS");
    }
    const observed = pricingRows
      .filter((p) => p.kind === "SOURCE_OBSERVED")
      .map((p) => ({ currency: p.currency, from_minor: p.amount_minor_from, to_minor: p.amount_minor_to, observed_at: p.observed_at }));
    const eventCurrency = offerCurrencies.size === 1 ? [...offerCurrencies][0] : "";
    if (!eventCurrency && tierDrafts.length > 0) unresolved.push("ADMISSION_CURRENCY");
    const admissionKind = tierDrafts.length > 0 ? "PAID" : "UNKNOWN";
    if (admissionKind === "UNKNOWN") unresolved.push("ADMISSION_KIND");

    const createdEvent = insertDraftEvent({
      title,
      category,
      city,
      country,
      market,
      venue: venueName,
      startsAt: when.startsAt,
      datePrecision: when.precision,
      organizer: txt(org?.name) ?? txt(series?.organizer) ?? organizerNameForEdition(series),
      currency: eventCurrency,
      cover: "/brand/cat-music.png",
      description: txt(ed.notes) ?? "",
      timezoneIana: txt(ed.tz),
      admissionKind,
      seriesExternalId: txt(series?.external_id),
      tiers: tierDrafts.map((t) => ({ name: t.name, price_minor: t.price_minor, remaining: 0, per_order_limit: 4 })),
    });
    insertDraftMeta({
      eventId: createdEvent.id,
      sourceKind: "CATALOG_EDITION",
      sourceRef: externalId,
      sourceRun: txt(ed.first_seen_run),
      sourceRow: { edition_id: editionId, external_id: externalId, content_hash: contentHash, readiness: ed.readiness, local_date: localDate, unresolved, tier_issues: reasons },
      organizerOrgId: org?.id ?? null,
      organizerName: txt(org?.name) ?? organizerNameForEdition(series),
      submitterEmail: null,
      seriesExternalId: txt(series?.external_id),
      venueExternalId: txt(venue?.external_id),
      observedPricing: observed,
      venueContext: venue ? { id: venue.id, name: venue.name, city: venue.city, country: venue.country, capacity: venue.capacity } : null,
      unresolved,
      actor,
    });
    ensureOwnership(createdEvent.id, null, txt(org?.name) ?? organizerNameForEdition(series), org?.id ?? "");
    recordExternalLink(createdEvent.id, sourceSystem, externalId, contentHash, txt(venue?.source_url));
    outcomes.push({ source_row: editionId, title, disposition: "DRAFT_CREATED", reasons, draft_id: createdEvent.id, slug: createdEvent.slug });
    if (reasons.length > 0 || unresolved.length > 0) flagged++;
    created++;
  }

  return { ok: true, source: { kind: "CATALOG_EDITION", ref: input.runId ?? `${editionIds.length} edition(s)` }, outcomes, created, skipped, flagged, invalid };
}

function organizerNameForEdition(series: any): string {
  const n = txt(series?.organizer);
  if (n) return n;
  if (series?.organizer_org_id) {
    const org = db.query("SELECT name FROM crm_organizations WHERE id = ?").get(series.organizer_org_id) as { name: string } | undefined;
    if (org?.name) return org.name;
  }
  return "Organizer";
}

/* ================================================================== */
/* Read model                                                           */
/* ================================================================== */

export function listDrafts(filter: { state?: string; sourceKind?: string; q?: string } = {}): {
  drafts: any[];
  counts: Record<string, number>;
} {
  const rows = db
    .query(
      `SELECT m.*, e.slug, e.title, e.category, e.city, e.country, e.market, e.venue, e.starts_at, e.organizer,
              e.currency, e.publication_status, e.admission_kind, e.timezone_iana, e.series_external_id, e.date_precision
       FROM event_draft_meta m JOIN events e ON e.id = m.event_id
       ORDER BY m.updated_at DESC`,
    )
    .all() as any[];
  const drafts = rows
    .filter((r) => (filter.state ? r.draft_state === filter.state : true))
    .filter((r) => (filter.sourceKind ? r.source_kind === filter.sourceKind : true))
    .filter((r) => (filter.q ? (r.title ?? "").toLowerCase().includes(filter.q.toLowerCase()) : true))
    .map((r) => {
      const tiers = db.query("SELECT name, price_minor, remaining, per_order_limit FROM tiers WHERE event_id = ?").all(r.event_id) as any[];
      return {
        event_id: r.event_id,
        slug: r.slug,
        title: r.title,
        category: r.category,
        city: r.city,
        country: r.country,
        market: r.market,
        venue: r.venue,
        starts_at: r.starts_at,
        organizer: r.organizer,
        currency: r.currency,
        publication_status: r.publication_status,
        admission_kind: r.admission_kind,
        timezone_iana: r.timezone_iana,
        series_external_id: r.series_external_id,
        date_precision: r.date_precision,
        draft_state: r.draft_state,
        source_kind: r.source_kind,
        source_ref: r.source_ref,
        source_run: r.source_run,
        organizer_org_id: r.organizer_org_id,
        organizer_name: r.organizer_name,
        submitter_email: r.submitter_email,
        unresolved: r.unresolved_json ? JSON.parse(r.unresolved_json) : [],
        revision: r.revision ?? 0,
        market_approved: (WAVE1_PUBLICATION_MARKETS as readonly string[]).includes(r.market)
          || (() => { const a = latestAuthorization("market", r.market); return !!(a && authorizationValid(a, r.market).ok); })(),
        decided_by: r.decided_by,
        decided_at: r.decided_at,
        published_by: r.published_by,
        published_at: r.published_at,
        created_by: r.created_by,
        created_at: r.created_at,
        updated_at: r.updated_at,
        tier_count: tiers.length,
        tiers,
      };
    });
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.draft_state] = (counts[r.draft_state] ?? 0) + 1;
  return { drafts, counts };
}

export function draftDetail(idOrSlug: string): any {
  const e = db
    .query(
      `SELECT e.*, m.draft_state, m.source_kind, m.source_ref, m.source_run, m.source_row_json, m.organizer_org_id,
              m.organizer_name, m.submitter_email, m.series_external_id AS draft_series_external_id, m.venue_external_id,
              m.observed_pricing_json, m.venue_context_json, m.unresolved_json, m.decided_by, m.decided_at, m.decision_notes,
              m.published_by, m.published_at, m.created_by, m.created_at AS draft_created_at,
              m.revision, m.correction_log_json
       FROM events e LEFT JOIN event_draft_meta m ON m.event_id = e.id
       WHERE e.id = ? OR e.slug = ?`,
    )
    .get(idOrSlug, idOrSlug) as any;
  if (!e || !e.draft_state) return null;
  const tiers = db.query("SELECT id, name, price_minor, remaining, capacity, per_order_limit FROM tiers WHERE event_id = ?").all(e.id) as any[];
  const owner = db.query("SELECT owner_id, owner_name, claimed_at FROM event_owners WHERE event_id = ?").get(e.id) as any;
  const refs = db.query("SELECT source_system, external_id, content_hash, url FROM external_refs WHERE entity_type = 'event' AND entity_id = ?").all(e.id) as any[];
  const audit = db
    .query("SELECT action, from_state, to_state, actor, at, reason FROM publication_audit WHERE subject_type = 'event' AND subject_id = ? ORDER BY at")
    .all(e.id) as any[];
  const submission =
    e.source_kind === "SUBMISSION"
      ? (db.query("SELECT id, reference, path, status, submitter_email, submitter_org, linked_org_id FROM public_submissions WHERE reference = ?").get(e.source_ref) as any)
      : null;
  const gate = verifyPublicationAuthorization(e.id);
  const unresolved = e.unresolved_json ? JSON.parse(e.unresolved_json) : [];
  return {
    event: {
      id: e.id, slug: e.slug, title: e.title, category: e.category, city: e.city, country: e.country, market: e.market,
      venue: e.venue, starts_at: e.starts_at, organizer: e.organizer, currency: e.currency, cover: e.cover,
      description: e.description, publication_status: e.publication_status, status: e.status,
      admission_kind: e.admission_kind, timezone_iana: e.timezone_iana, date_precision: e.date_precision,
      series_external_id: e.series_external_id,
    },
    draft: {
      state: e.draft_state, source_kind: e.source_kind, source_ref: e.source_ref, source_run: e.source_run,
      source_row: e.source_row_json ? JSON.parse(e.source_row_json) : null,
      organizer_org_id: e.organizer_org_id, organizer_name: e.organizer_name, submitter_email: e.submitter_email,
      series_external_id: e.draft_series_external_id, venue_external_id: e.venue_external_id,
      observed_pricing: e.observed_pricing_json ? JSON.parse(e.observed_pricing_json) : null,
      venue_context: e.venue_context_json ? JSON.parse(e.venue_context_json) : null,
      unresolved,
      revision: e.revision ?? 0,
      corrections: e.correction_log_json ? JSON.parse(e.correction_log_json) : [],
      decided_by: e.decided_by, decided_at: e.decided_at, decision_notes: e.decision_notes,
      published_by: e.published_by, published_at: e.published_at, created_by: e.created_by, created_at: e.draft_created_at,
    },
    tiers,
    owner,
    external_refs: refs,
    publication_audit: audit,
    submission,
    publication_gate: {
      ok: gate.ok,
      code: gate.code ?? null,
      message: gate.message ?? null,
      market_approved: gate.market_approved,
      authorization: gate.authorization ?? null,
      checked: gate.checked,
      unresolved,
      publishable: gate.ok && unresolved.length === 0,
    },
  };
}

/* ================================================================== */
/* Review decisions and the publish gate                                */
/* ================================================================== */

const DECIDABLE: DraftState[] = ["DRAFT_CREATED", "UNDER_REVIEW", "CHANGES_REQUESTED"];

export function decideDraft(idOrSlug: string, decision: string, actor: Principal, notes?: string): { ok: boolean; code?: string; message?: string; draft?: any } {
  const row = db
    .query(`SELECT m.event_id, m.draft_state, m.unresolved_json FROM event_draft_meta m JOIN events e ON e.id = m.event_id WHERE m.event_id = ? OR e.slug = ?`)
    .get(idOrSlug, idOrSlug) as { event_id: string; draft_state: DraftState; unresolved_json: string | null } | undefined;
  if (!row) return { ok: false, code: "NOT_FOUND", message: `no draft '${idOrSlug}'` };
  const target = DECISION_TARGET[decision];
  if (!target) return { ok: false, code: "BAD_DECISION", message: "decision must be approve, request_changes or reject" };
  if (!DECIDABLE.includes(row.draft_state)) {
    return { ok: false, code: "NOT_DECIDABLE", message: `draft is '${row.draft_state}' — only DRAFT_CREATED, UNDER_REVIEW or CHANGES_REQUESTED drafts take decisions` };
  }
  if (decision === "approve") {
    // an APPROVED paid draft must at least carry tiers or an explicit free model
    const e = db.query("SELECT admission_kind FROM events WHERE id = ?").get(row.event_id) as any;
    const tierCount = (db.query("SELECT COUNT(*) AS c FROM tiers WHERE event_id = ?").get(row.event_id) as { c: number }).c;
    if (tierCount === 0 && e?.admission_kind !== "FREE_REGISTRATION") {
      return { ok: false, code: "NEEDS_ADMISSION_TIERS", message: "a paid draft cannot be approved without admission tiers — add authorized pricing first" };
    }
    // R4-LR01 correction 6: approval VERIFIES the independently recorded
    // authorization evidence — it never creates it. The gate is re-verified
    // at publish (a revocation between approve and publish still blocks).
    const gate = verifyPublicationAuthorization(row.event_id);
    if (!gate.ok) {
      return { ok: false, code: gate.code ?? "AUTHORIZATION_REQUIRED", message: gate.message };
    }
  }
  const attribution = `${actor.email} (${actor.role})`;
  db.run(
    `UPDATE event_draft_meta SET draft_state = ?, decided_by = ?, decided_at = ?, decision_notes = COALESCE(?, decision_notes), updated_at = ? WHERE event_id = ?`,
    [target, attribution, now(), notes ?? null, now(), row.event_id],
  );
  appendPublicationAudit(row.event_id, `event_draft.decision.${decision}`, row.draft_state, target, attribution, notes ?? `${decision} by reviewer`);
  return { ok: true, draft: draftDetail(row.event_id) };
}

export async function publishDraft(idOrSlug: string, actor: Principal): Promise<{ ok: boolean; code?: string; message?: string; event?: any }> {
  // release control (defense in depth): the HTTP route enforces the admin
  // grant; the function enforces it again so NO caller class can flip the
  // publication axis without the admin principal
  if (actor.role !== "admin") {
    return { ok: false, code: "FORBIDDEN", message: `publishing an event draft requires the admin role (you are '${actor.role}')` };
  }
  const row = db
    .query(`SELECT m.event_id, m.draft_state, m.unresolved_json FROM event_draft_meta m JOIN events e ON e.id = m.event_id WHERE m.event_id = ? OR e.slug = ?`)
    .get(idOrSlug, idOrSlug) as { event_id: string; draft_state: DraftState; unresolved_json: string | null } | undefined;
  if (!row) return { ok: false, code: "NOT_FOUND", message: `no draft '${idOrSlug}'` };
  if (row.draft_state !== "APPROVED") {
    return { ok: false, code: "NOT_APPROVED", message: `draft is '${row.draft_state}' — only an APPROVED draft can publish` };
  }
  const e = db.query("SELECT * FROM events WHERE id = ?").get(row.event_id) as any;
  const tiers = db.query("SELECT remaining FROM tiers WHERE event_id = ?").all(row.event_id) as { remaining: number }[];
  if (tiers.length === 0 && e?.admission_kind !== "FREE_REGISTRATION") {
    return { ok: false, code: "NEEDS_ADMISSION_TIERS", message: "no admission tiers — record an authorized offer before publishing" };
  }
  // R4-LR01 correction 4: zero authorized capacity blocks release
  if (e?.admission_kind !== "FREE_REGISTRATION" && tiers.length > 0 && tiers.every((t) => (t.remaining ?? 0) <= 0)) {
    return { ok: false, code: "NEEDS_AUTHORIZED_CAPACITY", message: "every admission tier carries zero authorized quantity — record the authorized capacity before publishing (quantity is never invented)" };
  }
  // R4-LR01 correction 1: material unresolved fields block release
  const unresolved: string[] = row.unresolved_json ? JSON.parse(row.unresolved_json) : [];
  if (unresolved.length > 0) {
    return { ok: false, code: "UNRESOLVED_FIELDS", message: `the draft still has unresolved fields that block publication: ${unresolved.join(", ")} — supply the real values; they are never substituted` };
  }
  // R4-LR01 correction 6: VERIFY the independently recorded authorization
  // evidence (revocation-aware, scope- and expiry-checked). The release
  // operation WRITES NO authorization row — evidence exists before release
  // or release is refused.
  const gate = verifyPublicationAuthorization(row.event_id);
  if (!gate.ok) {
    return { ok: false, code: gate.code ?? "AUTHORIZATION_REQUIRED", message: gate.message };
  }
  const attribution = `${actor.email} (${actor.role})`;
  const stamp = now();
  const evidence = gate.authorization!;
  const tx = db.transaction(() => {
    db.run(`UPDATE events SET publication_status = 'PUBLISHED', published_at = ? WHERE id = ?`, [stamp, row.event_id]);
    db.run(`UPDATE event_draft_meta SET draft_state = 'PUBLISHED', published_by = ?, published_at = ?, updated_at = ? WHERE event_id = ?`, [attribution, stamp, stamp, row.event_id]);
    appendPublicationAudit(
      row.event_id, "event_draft.publish", "UNPUBLISHED", "PUBLISHED", attribution,
      `explicit admin publish of an APPROVED organizer draft — verified recorded authorization ${evidence.subject_type}:${evidence.subject_id} (basis: ${evidence.basis}, decided ${evidence.decided_at} by ${evidence.decided_by}); no authorization was created by this action`,
    );
  });
  tx();
  // Amendment 01: the event.published partner event (same as promoter self-service)
  await emitPartnerEvent("event.published", { event_id: row.event_id, slug: e.slug, title: e.title, market: e.market, city: e.city }).catch(() => {});
  return { ok: true, event: draftDetail(row.event_id) };
}

/* ================================================================== */
/* Draft correction and revalidation (R4-LR02 Task A1 + A2)            */
/* ================================================================== */

/** Fields whose correction is publication-material: an accepted batch
 * containing ANY of these on an APPROVED draft resets it to UNDER_REVIEW —
 * the prior approval never survives a material change (A1 safeguard 8).
 * (Non-material: description, cover — presentation only.) */
export const MATERIAL_CORRECTION_FIELDS = new Set([
  "starts_at_date", "start_time", "timezone", "city", "venue", "category",
  "admission_kind", "currency", "tier.add", "tier.update", "tier.remove", "capacity",
]);

export interface DraftCorrectionInput {
  field: string;
  value: unknown;
  reason: string;
  tier_id?: string;
  basis?: string;
}

export interface AppliedCorrection {
  field: string;
  previous: unknown;
  corrected: unknown;
  worksheet_value?: unknown;
  tier_id?: string;
  basis?: string;
}

export interface CorrectionLogEntry extends AppliedCorrection {
  seq: number;
  at: string;
  actor: string;
  reason: string;
}

interface DraftRowRef {
  event_id: string;
  draft_state: DraftState;
  unresolved_json: string | null;
  revision: number;
  correction_log_json: string | null;
}

function draftRowRef(idOrSlug: string): DraftRowRef | null {
  return (
    db
      .query(
        `SELECT m.event_id, m.draft_state, m.unresolved_json, m.revision, m.correction_log_json
         FROM event_draft_meta m JOIN events e ON e.id = m.event_id
         WHERE m.event_id = ? OR e.slug = ?`,
      )
      .get(idOrSlug, idOrSlug) as DraftRowRef | undefined
  ) ?? null;
}

function correctionLog(meta: DraftRowRef): CorrectionLogEntry[] {
  try {
    return meta.correction_log_json ? (JSON.parse(meta.correction_log_json) as CorrectionLogEntry[]) : [];
  } catch {
    return [];
  }
}

/** State-based unresolved recomputation — the single writer for
 * unresolved_json after a correction. A flag is cleared ONLY when the
 * corresponding CURRENT value passes validation (never on hope), and no
 * flag is invented beyond what the current state actually shows. */
function recomputeUnresolved(eventId: string): UnresolvedField[] {
  const e = db.query("SELECT * FROM events WHERE id = ?").get(eventId) as any;
  const tiers = db.query("SELECT name, price_minor, remaining, capacity FROM tiers WHERE event_id = ?").all(eventId) as any[];
  const u: UnresolvedField[] = [];
  if (!e) return u;
  if (!e.city || !String(e.city).trim()) u.push("CITY");
  if (!e.venue || !String(e.venue).trim()) u.push("VENUE");
  if (!e.category || !(CATEGORIES as readonly string[]).includes(String(e.category))) u.push("CATEGORY");
  const kind = e.admission_kind;
  if (kind !== "PAID" && kind !== "FREE_REGISTRATION") u.push("ADMISSION_KIND");
  // when: FULL precision needs both a valid time and a valid zone
  const when = resolveWhen(
    String(e.starts_at).slice(0, 10),
    e.date_precision === "FULL" ? String(e.starts_at).slice(11, 16) : null,
    e.timezone_iana,
  );
  u.push(...when.unresolved);
  // tiers
  const currencies = new Set(tiers.map((t) => (t as any).currency).filter(Boolean));
  if (kind === "PAID" && tiers.length === 0) u.push("ADMISSION_TIERS");
  for (const t of tiers) {
    if (!Number.isSafeInteger(t.price_minor) || t.price_minor < 0) u.push("INVALID_PRICE");
    if (!Number.isSafeInteger(t.remaining) || t.remaining < 0 || t.remaining > MAX_TIER_QUANTITY) u.push("INVALID_QUANTITY");
    if (Number.isSafeInteger(t.remaining) && t.remaining > MAX_TIER_QUANTITY) u.push("QUANTITY_OVERFLOW");
  }
  if (currencies.size > 1) u.push("CURRENCY_CONFLICT");
  if (kind === "PAID" && tiers.length > 0 && !(e.currency && String(e.currency).trim())) u.push("ADMISSION_CURRENCY");
  if (kind === "PAID" && tiers.length > 0 && tiers.every((t) => (t.remaining ?? 0) <= 0)) u.push("AUTHORIZED_CAPACITY");
  return [...new Set(u)];
}

const VALID_DATE = (v: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const VALID_TIME = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const VALID_TEXT = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length >= 1 && s.length <= max ? s : null;
};

/**
 * THE CONTROLLED DRAFT CORRECTION (R4-LR02 A1). Authorized staff or the
 * owning organizer supply real values for missing/invalid fields, add or
 * correct tiers, and record independently authorized capacity. Contract:
 *  - server-side validation of every value (no fabricated defaults);
 *  - previous value, corrected value, actor, timestamp and reason recorded
 *    per field, with the original worksheet value preserved;
 *  - optimistic concurrency: expected_revision must match (simultaneous
 *    edits can never silently overwrite one another);
 *  - a published event is immutable through this pathway;
 *  - a material change to an APPROVED draft resets it to UNDER_REVIEW;
 *  - unresolved flags clear only when the recomputed state validates.
 */
export function correctDraft(
  idOrSlug: string,
  input: { expected_revision: number; corrections: DraftCorrectionInput[]; actor: Principal },
): { ok: boolean; code?: string; message?: string; draft?: any; applied?: AppliedCorrection[] } {
  const meta = draftRowRef(idOrSlug);
  if (!meta) return { ok: false, code: "NOT_FOUND", message: `no draft '${idOrSlug}'` };
  const e = db.query("SELECT * FROM events WHERE id = ?").get(meta.event_id) as any;
  if (!e) return { ok: false, code: "NOT_FOUND", message: `no event for draft '${idOrSlug}'` };
  if (meta.draft_state === "PUBLISHED" || e.publication_status === "PUBLISHED") {
    return { ok: false, code: "PUBLISHED_IMMUTABLE", message: "this event is published — the draft editor is closed; published events change through the amendment pathway, never the draft correction flow" };
  }
  if (!Array.isArray(input.corrections) || input.corrections.length === 0) {
    return { ok: false, code: "BAD_REQUEST", message: "at least one correction is required" };
  }
  if (input.corrections.length > 50) {
    return { ok: false, code: "TOO_MANY_CORRECTIONS", message: "at most 50 corrections per batch" };
  }
  // optimistic concurrency — reject BEFORE validating values so a stale
  // editor never sees success on someone else's revision
  if (!Number.isSafeInteger(input.expected_revision) || input.expected_revision !== meta.revision) {
    return { ok: false, code: "REVISION_CONFLICT", message: `the draft changed while you were editing (expected revision ${input.expected_revision}, current ${meta.revision}) — reload the draft and apply your changes again` };
  }

  const worksheetValue = (field: string): unknown => {
    try {
      const row = db.query("SELECT source_row_json FROM event_draft_meta WHERE event_id = ?").get(meta.event_id) as { source_row_json: string | null } | undefined;
      if (!row?.source_row_json) return undefined;
      const parsed = JSON.parse(row.source_row_json) as Record<string, unknown>;
      const keyByField: Record<string, string> = {
        starts_at_date: "start_date", start_time: "start_time", timezone: "timezone", city: "city",
        venue: "venue_name", category: "category", admission_kind: "admission_kind", currency: "currency",
      };
      const k = keyByField[field];
      return k ? (parsed[k] ?? parsed.tier_issues ?? undefined) : undefined;
    } catch {
      return undefined;
    }
  };

  const applied: AppliedCorrection[] = [];
  const log = correctionLog(meta);
  const attribution = `${input.actor.email} (${input.actor.role})`;
  const stamp = now();
  let material = false;

  // staged when-values (a batch may correct date, time and zone together —
  // each case recomputes the instant from the STAGED state, so order within
  // the batch never matters)
  let stagedDate: string | null = null;
  let stagedTime: string | null = null;
  let stagedTz: string | null = null;
  const eventDate = () => (stagedDate ?? String(e.starts_at).slice(0, 10));
  const eventTime = () => stagedTime ?? (e.date_precision === "FULL" ? String(e.starts_at).slice(11, 16) : null);
  const eventTz = () => stagedTz ?? e.timezone_iana;

  // staged updates (applied atomically below)
  const ev: Record<string, unknown> = {};
  const tierAdds: { name: string; price_minor: number; currency: string; per_order_limit: number }[] = [];
  const tierUpdates: { tier_id: string; name?: string; price_minor?: number; per_order_limit?: number }[] = [];
  const tierRemovals: string[] = [];
  const capacityOps: { tier_id: string; qty: number; basis: string }[] = [];
  // the event's currency BEFORE this batch — a tier.add may only adopt it as
  // its default when the event carries none (never shadow an existing one)
  const originalEventCurrency = (e.currency ?? "").toString().trim();

  const prevTier = (id: string) => db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(id, meta.event_id) as any;

  for (const c of input.corrections) {
    const field = String(c?.field ?? "").trim();
    const reason = typeof c?.reason === "string" ? c.reason.trim() : "";
    if (!reason || reason.length < 3) {
      return { ok: false, code: "REASON_REQUIRED", message: `a correction reason is required for every field (got ${reason ? `"${reason}"` : "none"} for '${field}')` };
    }
    const v = c.value;
    switch (field) {
      case "starts_at_date": {
        const s = typeof v === "string" ? v.trim() : "";
        if (!VALID_DATE(s)) return { ok: false, code: "INVALID_VALUE", message: `"${s}" is not a calendar date — use YYYY-MM-DD` };
        const when = resolveWhen(s, eventTime(), eventTz());
        applied.push({ field, previous: String(e.starts_at).slice(0, 10), corrected: s, worksheet_value: worksheetValue(field) });
        stagedDate = s;
        ev["starts_at"] = when.startsAt;
        ev["date_precision"] = when.precision;
        material = true;
        break;
      }
      case "start_time": {
        const s = typeof v === "string" ? v.trim() : "";
        if (!VALID_TIME(s)) return { ok: false, code: "INVALID_VALUE", message: `"${s}" is not a 24-hour time — use HH:MM (e.g. 19:30)` };
        const when = resolveWhen(eventDate(), s, eventTz());
        applied.push({ field, previous: e.date_precision === "FULL" ? String(e.starts_at).slice(11, 16) : null, corrected: s, worksheet_value: worksheetValue(field) });
        stagedTime = s;
        ev["starts_at"] = when.startsAt;
        ev["date_precision"] = when.precision;
        material = true;
        break;
      }
      case "timezone": {
        const s = typeof v === "string" ? v.trim() : "";
        if (!isValidZone(s)) return { ok: false, code: "INVALID_VALUE", message: `"${s}" is not a recognized IANA time zone (e.g. Africa/Harare)` };
        const when = resolveWhen(eventDate(), eventTime(), s);
        applied.push({ field, previous: e.timezone_iana, corrected: s, worksheet_value: worksheetValue(field) });
        stagedTz = s;
        ev["timezone_iana"] = s;
        ev["starts_at"] = when.startsAt;
        ev["date_precision"] = when.precision;
        material = true;
        break;
      }
      case "city": {
        const s = VALID_TEXT(v, 120);
        if (!s) return { ok: false, code: "INVALID_VALUE", message: "city must be 1–120 characters" };
        applied.push({ field, previous: e.city, corrected: s, worksheet_value: worksheetValue(field) });
        ev["city"] = s;
        material = true;
        break;
      }
      case "venue": {
        const s = VALID_TEXT(v, 200);
        if (!s) return { ok: false, code: "INVALID_VALUE", message: "venue must be 1–200 characters" };
        applied.push({ field, previous: e.venue, corrected: s, worksheet_value: worksheetValue(field) });
        ev["venue"] = s;
        material = true;
        break;
      }
      case "category": {
        const s = typeof v === "string" ? v.trim().toLowerCase() : "";
        if (!(CATEGORIES as readonly string[]).includes(s)) {
          return { ok: false, code: "INVALID_VALUE", message: `"${s}" is not one of the event categories (${CATEGORIES.join(", ")})` };
        }
        applied.push({ field, previous: e.category, corrected: s, worksheet_value: worksheetValue(field) });
        ev["category"] = s;
        material = true;
        break;
      }
      case "admission_kind": {
        const s = typeof v === "string" ? v.trim().toLowerCase() : "";
        if (s !== "paid" && s !== "free_registration") {
          return { ok: false, code: "INVALID_VALUE", message: `"${s}" is not one of paid, free_registration` };
        }
        applied.push({ field, previous: e.admission_kind, corrected: s.toUpperCase(), worksheet_value: worksheetValue(field) });
        ev["admission_kind"] = s.toUpperCase();
        material = true;
        break;
      }
      case "description": {
        const s = typeof v === "string" ? v.trim() : "";
        if (s.length > 4000) return { ok: false, code: "INVALID_VALUE", message: "description must be at most 4000 characters" };
        applied.push({ field, previous: e.description, corrected: s });
        ev["description"] = s;
        break;
      }
      case "cover": {
        const s = typeof v === "string" ? v.trim() : "";
        if (!/^(https:\/\/[^\s]+|\/(brand|events)\/[^\s]+)$/.test(s)) {
          return { ok: false, code: "INVALID_VALUE", message: "artwork must be an https:// URL or a platform asset path (/brand/…, /events/…)" };
        }
        applied.push({ field, previous: e.cover, corrected: s });
        ev["cover"] = s;
        break;
      }
      case "currency": {
        const s = typeof v === "string" ? v.trim().toUpperCase() : "";
        if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(s)) {
          return { ok: false, code: "INVALID_VALUE", message: `"${s}" is not a supported currency (${SUPPORTED_CURRENCIES.join(", ")})` };
        }
        applied.push({ field, previous: e.currency, corrected: s, worksheet_value: worksheetValue(field) });
        ev["currency"] = s;
        material = true;
        break;
      }
      case "tier.add": {
        const name = VALID_TEXT((v as any)?.name, 80);
        if (!name) return { ok: false, code: "INVALID_VALUE", message: "tier name must be 1–80 characters" };
        const minor = parseMinorUnits(typeof (v as any)?.price === "number" ? String((v as any).price) : (v as any)?.price);
        if (minor === null) return { ok: false, code: "INVALID_VALUE", message: `"${(v as any)?.price}" is not a plain 0–2-decimal price (e.g. 25.00)` };
        const curRaw = typeof (v as any)?.currency === "string" ? (v as any).currency.trim().toUpperCase() : "";
        const currency = curRaw || originalEventCurrency || (ev["currency"] as string | undefined) || "";
        if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
          return { ok: false, code: "INVALID_VALUE", message: `tier currency must be one of ${SUPPORTED_CURRENCIES.join(", ")}` };
        }
        const pol = (v as any)?.per_order_limit;
        const perOrder = pol === undefined || pol === null || pol === "" ? 4 : Number(pol);
        if (!Number.isSafeInteger(perOrder) || perOrder < 1 || perOrder > 20) {
          return { ok: false, code: "INVALID_VALUE", message: "per-order limit must be a whole number between 1 and 20" };
        }
        applied.push({ field, previous: null, corrected: { name, price: (v as any)?.price, currency, per_order_limit: perOrder } });
        tierAdds.push({ name, price_minor: minor, currency, per_order_limit: perOrder });
        // adopt the tier currency as the event currency ONLY when the event
        // carries none and no explicit currency correction is in this batch
        if (!originalEventCurrency && !ev["currency"]) ev["currency"] = currency;
        material = true;
        break;
      }
      case "tier.update": {
        const t = prevTier(String(c?.tier_id ?? ""));
        if (!t) return { ok: false, code: "NOT_FOUND", message: `no tier '${c?.tier_id}' on this draft` };
        const upd: { tier_id: string; name?: string; price_minor?: number; per_order_limit?: number } = { tier_id: t.id };
        const corrected: Record<string, unknown> = {};
        if ((v as any)?.name !== undefined) {
          const name = VALID_TEXT((v as any).name, 80);
          if (!name) return { ok: false, code: "INVALID_VALUE", message: "tier name must be 1–80 characters" };
          upd.name = name;
          corrected.name = name;
        }
        if ((v as any)?.price !== undefined) {
          const minor = parseMinorUnits(typeof (v as any).price === "number" ? String((v as any).price) : (v as any).price);
          if (minor === null) return { ok: false, code: "INVALID_VALUE", message: `"${(v as any).price}" is not a plain 0–2-decimal price (e.g. 25.00)` };
          upd.price_minor = minor;
          corrected.price = (v as any).price;
        }
        if ((v as any)?.per_order_limit !== undefined) {
          const pol = Number((v as any).per_order_limit);
          if (!Number.isSafeInteger(pol) || pol < 1 || pol > 20) {
            return { ok: false, code: "INVALID_VALUE", message: "per-order limit must be a whole number between 1 and 20" };
          }
          upd.per_order_limit = pol;
          corrected.per_order_limit = pol;
        }
        if (Object.keys(corrected).length === 0) return { ok: false, code: "BAD_REQUEST", message: "tier.update needs name, price or per_order_limit" };
        applied.push({ field, previous: { name: t.name, price_minor: t.price_minor, per_order_limit: t.per_order_limit }, corrected, tier_id: t.id });
        tierUpdates.push(upd);
        material = true;
        break;
      }
      case "tier.remove": {
        const t = prevTier(String(c?.tier_id ?? ""));
        if (!t) return { ok: false, code: "NOT_FOUND", message: `no tier '${c?.tier_id}' on this draft` };
        applied.push({ field, previous: { name: t.name, price_minor: t.price_minor }, corrected: null, tier_id: t.id });
        tierRemovals.push(t.id);
        material = true;
        break;
      }
      case "capacity": {
        // R4-LR02 A2 — the authorized-capacity workflow: an independently
        // authorized quantity, never inferred. Evidence basis mandatory.
        const t = prevTier(String(c?.tier_id ?? ""));
        if (!t) return { ok: false, code: "NOT_FOUND", message: `no tier '${c?.tier_id}' on this draft` };
        const qty = Number(v);
        if (!Number.isSafeInteger(qty) || qty < 1) {
          return { ok: false, code: "INVALID_VALUE", message: "authorized quantity must be a whole number greater than zero" };
        }
        if (qty > MAX_TIER_QUANTITY) {
          return { ok: false, code: "QUANTITY_OVERFLOW", message: `authorized quantity ${qty} exceeds the ${MAX_TIER_QUANTITY} per-tier maximum — split across tiers or re-check the authorization` };
        }
        const basis = typeof c?.basis === "string" ? c.basis.trim() : "";
        if (!basis || basis.length < 3) {
          return { ok: false, code: "BASIS_REQUIRED", message: "an evidence basis is required for an authorized capacity (the capacity sheet, allocation letter or approval reference)" };
        }
        applied.push({ field, previous: { remaining: t.remaining, capacity: t.capacity }, corrected: { authorized_quantity: qty }, tier_id: t.id, basis });
        capacityOps.push({ tier_id: t.id, qty, basis });
        material = true;
        break;
      }
      default:
        return { ok: false, code: "UNKNOWN_FIELD", message: `'${field}' is not a correctable field` };
    }
  }

  // single-currency contract: the event currency and every added tier must agree
  const finalEventCurrency = ((ev["currency"] as string | undefined) ?? originalEventCurrency) ?? "";
  const addCurrencies = new Set(tierAdds.map((t) => t.currency));
  if (finalEventCurrency && addCurrencies.size > 0 && ![...addCurrencies].every((c) => c === finalEventCurrency)) {
    return { ok: false, code: "CURRENCY_CONFLICT", message: `the new tiers use currencies (${[...addCurrencies].join(", ")}) that differ from the event currency (${finalEventCurrency || "none"}) — resolve to a single currency` };
  }

  const tx = db.transaction(() => {
    // apply event-column updates
    if (Object.keys(ev).length > 0) {
      const cols = Object.keys(ev);
      db.run(`UPDATE events SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map((c) => ev[c] as string | number | null), meta.event_id]);
    }
    // tier operations
    for (const t of tierAdds) {
      const zoneId = (db.query("SELECT id FROM zones WHERE event_id = ?").get(meta.event_id) as { id: string } | undefined)?.id
        ?? (() => { const z = rid("zone"); db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [z, meta.event_id, "Main"]); return z; })();
      db.run(
        "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,?)",
        [rid("tier"), meta.event_id, zoneId, t.name, t.price_minor, 0, 0, t.per_order_limit],
      );
    }
    for (const u of tierUpdates) {
      const sets: string[] = [];
      const args: (string | number)[] = [];
      if (u.name !== undefined) { sets.push("name = ?"); args.push(u.name); }
      if (u.price_minor !== undefined) { sets.push("price_minor = ?"); args.push(u.price_minor); }
      if (u.per_order_limit !== undefined) { sets.push("per_order_limit = ?"); args.push(u.per_order_limit); }
      db.run(`UPDATE tiers SET ${sets.join(", ")} WHERE id = ? AND event_id = ?`, [...args, u.tier_id, meta.event_id]);
    }
    for (const id of tierRemovals) db.run("DELETE FROM tiers WHERE id = ? AND event_id = ?", [id, meta.event_id]);
    for (const op of capacityOps) {
      db.run("UPDATE tiers SET remaining = ?, capacity = ? WHERE id = ? AND event_id = ?", [op.qty, op.qty, op.tier_id, meta.event_id]);
    }
    // event currency follows the tier currency contract
    if (finalEventCurrency && (tierAdds.length > 0 || capacityOps.length > 0 || ev["currency"] !== undefined)) {
      db.run("UPDATE events SET currency = ? WHERE id = ?", [finalEventCurrency, meta.event_id]);
    }

    // revalidate unresolved from the CURRENT state
    const unresolved = recomputeUnresolved(meta.event_id);

    // approval invalidation on material change (A1 safeguard 8)
    let nextState = meta.draft_state;
    let invalidated = false;
    if (meta.draft_state === "APPROVED" && material) {
      nextState = "UNDER_REVIEW";
      invalidated = true;
    }

    // append-only provenance
    const logEntries: CorrectionLogEntry[] = applied.map((a, i) => ({
      ...a,
      seq: log.length + i + 1,
      at: stamp,
      actor: attribution,
      reason: String(input.corrections[i]?.reason ?? "").trim(),
    }));
    db.run(
      `UPDATE event_draft_meta SET unresolved_json = ?, revision = revision + 1, correction_log_json = ?,
         draft_state = ?, updated_at = ? WHERE event_id = ?`,
      [JSON.stringify(unresolved), JSON.stringify([...log, ...logEntries]), nextState, stamp, meta.event_id],
    );

    appendPublicationAudit(
      meta.event_id, "event_draft.correction", meta.draft_state, nextState, attribution,
      `${applied.map((a) => `${a.field}${a.tier_id ? `(${a.tier_id})` : ""}: ${JSON.stringify(a.previous)} → ${JSON.stringify(a.corrected)}`).join("; ")} — ${applied.map((_, i) => input.corrections[i]?.reason).filter(Boolean).join("; ")}`,
    );
    for (const op of capacityOps) {
      appendPublicationAudit(
        meta.event_id, "event_draft.capacity_authorized", String(nextState), String(nextState), attribution,
        `tier ${op.tier_id} authorized quantity ${op.qty} — evidence: ${op.basis}`,
      );
    }
    if (invalidated) {
      appendPublicationAudit(
        meta.event_id, "event_draft.approval_invalidated", "APPROVED", "UNDER_REVIEW", attribution,
        "a material correction reset the prior approval — the draft returns to review before it can publish",
      );
    }
  });
  try {
    tx();
  } catch (err: unknown) {
    return { ok: false, code: "CORRECTION_FAILED", message: "the correction could not be saved — reload the draft and try again" };
  }
  return { ok: true, draft: draftDetail(meta.event_id), applied };
}

/** Submit a corrected draft for renewed review (A1 step 7). */
export function submitDraftForReview(idOrSlug: string, actor: Principal): { ok: boolean; code?: string; message?: string; draft?: any } {
  const meta = draftRowRef(idOrSlug);
  if (!meta) return { ok: false, code: "NOT_FOUND", message: `no draft '${idOrSlug}'` };
  const e = db.query("SELECT publication_status FROM events WHERE id = ?").get(meta.event_id) as { publication_status: string } | undefined;
  if (!e) return { ok: false, code: "NOT_FOUND", message: `no event for draft '${idOrSlug}'` };
  if (meta.draft_state === "PUBLISHED" || e.publication_status === "PUBLISHED") {
    return { ok: false, code: "PUBLISHED_IMMUTABLE", message: "this event is already published" };
  }
  if (meta.draft_state === "APPROVED") {
    return { ok: false, code: "ALREADY_APPROVED", message: "the draft is already approved — it awaits release, not review" };
  }
  if (!["DRAFT_CREATED", "CHANGES_REQUESTED", "REJECTED"].includes(meta.draft_state)) {
    return { ok: false, code: "ALREADY_IN_REVIEW", message: `the draft is '${meta.draft_state}'` };
  }
  const attribution = `${actor.email} (${actor.role})`;
  const stamp = now();
  db.run("UPDATE event_draft_meta SET draft_state = 'UNDER_REVIEW', updated_at = ? WHERE event_id = ?", [stamp, meta.event_id]);
  appendPublicationAudit(meta.event_id, "event_draft.submitted_for_review", meta.draft_state, "UNDER_REVIEW", attribution, "corrected draft submitted for review");
  return { ok: true, draft: draftDetail(meta.event_id) };
}



interface Ctx {
  url: URL;
  req: Request;
  body: any;
  user: any;
  routeKey: string;
  params: Record<string, string>;
}

export interface EventDraftRoute {
  method: "GET" | "POST";
  path: string;
  handler: (ctx: Ctx) => Response | Promise<Response>;
}

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

const err = (code: string, message: string, status: number): Response =>
  json({ error: code, message }, status);

function principalOf(user: any): Principal {
  // accurate attribution: the AUTHENTICATED engine identity only — never a
  // client-claimed reviewer name
  if (!user) return { id: "", email: "anonymous", name: "anonymous", role: "fan" };
  return { id: user.id, email: user.email || user.name || "unknown", name: user.name, role: user.role };
}

export const EVENT_DRAFT_ROUTES: EventDraftRoute[] = [
  route("GET", "/api/catalog/event-drafts", ({ url }) => {
    const { drafts, counts } = listDrafts({
      state: url.searchParams.get("state") ?? undefined,
      sourceKind: url.searchParams.get("source_kind") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
    });
    return json({ drafts, counts });
  }),

  route("GET", "/api/catalog/event-drafts/:id", ({ params }) => {
    const detail = draftDetail(params.id);
    if (!detail) return err("NOT_FOUND", `no event draft '${params.id}'`, 404);
    return json(detail);
  }),

  route("POST", "/api/catalog/event-drafts/from-submission", ({ body, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    const ref = String(body?.submission_ref ?? body?.submission_id ?? "");
    if (!ref) return err("BAD_REQUEST", "submission_ref (reference or id) is required", 400);
    const result = draftsFromSubmission(ref, principalOf(user));
    if (!result.ok) return err(result.code ?? "CONVERSION_FAILED", result.message ?? "conversion failed", result.code === "NOT_FOUND" ? 404 : 409);
    return json(result, 201);
  }),

  route("POST", "/api/catalog/event-drafts/from-editions", ({ body, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    const editionIds = Array.isArray(body?.edition_ids) ? body.edition_ids.map((x: unknown) => String(x)) : undefined;
    const runId = body?.run_id ? String(body.run_id) : undefined;
    if (!editionIds?.length && !runId) return err("BAD_REQUEST", "edition_ids[] or run_id is required", 400);
    const result = draftsFromEditions({ editionIds, runId }, principalOf(user));
    if (!result.ok) return err(result.code ?? "CONVERSION_FAILED", result.message ?? "conversion failed", result.code === "NOT_FOUND" ? 404 : 409);
    return json(result, 201);
  }),

  route("POST", "/api/catalog/event-drafts/:id/decision", ({ params, body, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    const decision = String(body?.decision ?? "");
    const notes = body?.note ? String(body.note) : undefined;
    const result = decideDraft(params.id, decision, principalOf(user), notes);
    if (!result.ok) return err(result.code ?? "DECISION_FAILED", result.message ?? "decision failed", result.code === "NOT_FOUND" ? 404 : 409);
    return json(result);
  }),

  route("POST", "/api/catalog/event-drafts/:id/publish", async ({ params, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    // release control: publishing is the admin-only gate (the same posture
    // as APPROVED_FOR_PUBLICATION submission transitions)
    if (user.role !== "admin") {
      return err("FORBIDDEN", `publishing an event draft requires the admin role (you are '${user.role}')`, 403);
    }
    const result = await publishDraft(params.id, principalOf(user));
    if (!result.ok) return err(result.code ?? "PUBLISH_FAILED", result.message ?? "publish failed", result.code === "NOT_FOUND" ? 404 : 409);
    return json(result);
  }),

  route("POST", "/api/catalog/event-drafts/:id/corrections", ({ params, body, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    const result = correctDraft(params.id, {
      expected_revision: Number(body?.expected_revision),
      corrections: Array.isArray(body?.corrections) ? body.corrections : [],
      actor: principalOf(user),
    });
    if (!result.ok) {
      const status = result.code === "NOT_FOUND" ? 404 : result.code === "REVISION_CONFLICT" ? 409 : 422;
      return err(result.code ?? "CORRECTION_FAILED", result.message ?? "correction failed", status);
    }
    return json(result);
  }),

  route("POST", "/api/catalog/event-drafts/:id/submit-for-review", ({ params, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    const result = submitDraftForReview(params.id, principalOf(user));
    if (!result.ok) return err(result.code ?? "SUBMIT_FAILED", result.message ?? "submit failed", result.code === "NOT_FOUND" ? 404 : 409);
    return json(result);
  }),

  /* ---- the independent authorization-evidence ledger (R4-LR01) ---- */

  route("GET", "/api/catalog/event-authorizations", ({ url }) => {
    const subjectType = url.searchParams.get("subject_type") ?? undefined;
    const subjectId = url.searchParams.get("subject_id") ?? undefined;
    const rows = subjectType && subjectId
      ? (db
          .query(
            `SELECT id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, rights_scope, expires_at, notes
             FROM event_authorizations WHERE subject_type = ? AND subject_id = ? ORDER BY decided_at DESC, rowid DESC`,
          )
          .all(subjectType, subjectId) as any[])
      : (db
          .query(
            `SELECT id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, rights_scope, expires_at, notes
             FROM event_authorizations ORDER BY decided_at DESC, rowid DESC LIMIT 200`,
          )
          .all() as any[]);
    return json({ authorizations: rows, wave1_publication_markets: WAVE1_PUBLICATION_MARKETS });
  }),

  route("POST", "/api/catalog/event-authorizations", ({ body, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    // the evidence ledger is admin-only: recording the organizer's
    // ticket-selling authorization is a distinct, separately-attributed act
    // from reviewing or releasing a draft
    if (user.role !== "admin") {
      return err("FORBIDDEN", `recording an authorization decision requires the admin role (you are '${user.role}')`, 403);
    }
    const result = recordAuthorization(
      {
        subject_type: String(body?.subject_type ?? ""),
        subject_id: String(body?.subject_id ?? ""),
        decision: String(body?.decision ?? ""),
        basis: typeof body?.basis === "string" ? body.basis : "",
        rights_scope: body?.rights_scope ? String(body.rights_scope) : null,
        expires_at: body?.expires_at ? String(body.expires_at) : null,
        notes: body?.notes ? String(body.notes) : null,
      },
      principalOf(user),
    );
    if (!result.ok) return err(result.code ?? "RECORD_FAILED", result.message ?? "recording failed", 400);
    return json(result, 201);
  }),
];

function route(method: "GET" | "POST", path: string, handler: (ctx: Ctx) => Response | Promise<Response>): EventDraftRoute {
  return { method, path, handler };
}

/* Boot: the draft registry table is presence-guarded and idempotent —
 * safe on the live engine DB, a fresh DB and every `bun --hot` reload.
 * Called at module load (db.ts has fully initialized by the time any
 * importer of this module executes). */
ensureEventDraftSchema();
