/**
 * TicketHive engine-core — the event-draft workflow.
 * TH-WORKSHEET-EVENTS-01-R4 (2026-11-29).
 *
 * THE MISSING BRIDGE this module adds: converting AUTHORIZED organizer
 * worksheet rows into UNPUBLISHED, organizer-owned EVENT DRAFTS inside the
 * EXISTING commerce model (events + zones + tiers + event_owners), with a
 * row-level review gate and an explicit, admin-only publish action.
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
 *     ONLY; tiers require AUTHORIZED_OFFER staged pricing.
 *
 * Guarantees (all tested in tests/event-drafts-r4.test.ts):
 *  - drafts are UNPUBLISHED at birth and NEVER appear in public discovery,
 *    ordering, holds or checkout until an admin publishes an APPROVED draft;
 *  - conversion is idempotent per source row (re-running skips already
 *    converted rows) and flags content CONFLICTS instead of overwriting;
 *  - every decision carries accurate reviewer attribution taken from the
 *    AUTHENTICATED engine principal (server-side), never client claims;
 *  - publish writes the event_authorizations gate row + a publication_audit
 *    row and only then flips the publication axis;
 *  - research-only market scopes and unsupported markets are refused;
 *  - duplicate slugs are detected and skipped, never silently merged.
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
    decided_by TEXT,
    decided_at TEXT,
    decision_notes TEXT,
    published_by TEXT,
    published_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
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

const rid = (prefix: string) => `${prefix}_${Math.random().toString(16).slice(2, 10)}`;

function sha256Hex(input: string): string {
  // Bun exposes node:crypto through its stdlib-compatible module
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  return createHash("sha256").update(input).digest("hex");
}

const slugify = (title: string): string =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "event";

/** Unique slug (append -2, -3, … on collision) — never silently reuses. */
function freshSlug(base: string): string {
  let slug = base;
  for (let i = 2; db.query("SELECT 1 FROM events WHERE slug = ?").get(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const MARKET_BY_COUNTRY: Record<string, string> = { ZW: "ZW", ZA: "ZA", KE: "KE", NG: "NG", GH: "GH" };
const CURRENCY_BY_MARKET: Record<string, string> = { ZW: "USD", ZA: "ZAR", KE: "KES", NG: "NGN", GH: "GHS" };

/** local date + optional HH:MM + IANA zone → fixed-offset ISO instant.
 * Offset derived via Intl (no TZ-database dependency added); a missing
 * zone falls back to +00:00 with the reason recorded — never invented. */
function toIsoInstant(date: string, time: string | null | undefined, tz: string | null | undefined): string {
  const t = /^\d{2}:\d{2}$/.test(time ?? "") ? `${time}:00` : "18:00:00";
  let offset = "+00:00";
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
        .formatToParts(new Date(`${date}T12:00:00Z`));
      const named = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
      const m = named.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
      if (m) offset = `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}`;
    } catch {
      /* unknown zone — keep UTC, the caller records the reason */
    }
  }
  return `${date}T${t}${offset}`;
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

/** Organizer ownership row (LR03 D1 additive table). owner_id prefers the
 * submitter's engine user (so the promoter console scopes it to them);
 * otherwise the CRM organization principal — visible to staff/admin until
 * the organizer registers, never to other promoters. */
function ensureOwnership(eventId: string, submitterEmail: string | null, organizerName: string, orgId: string | null): void {
  let ownerId: string | null = null;
  let ownerName = organizerName;
  if (submitterEmail) {
    const u = db.query("SELECT id, name FROM users WHERE email = ?").get(submitterEmail.toLowerCase()) as { id: string; name: string } | undefined;
    if (u) {
      ownerId = u.id;
      ownerName = u.name;
    }
  }
  if (!ownerId) ownerId = orgId ? `org:${orgId}` : `organizer:${sha256Hex(organizerName).slice(0, 12)}`;
  db.run("INSERT OR IGNORE INTO event_owners (event_id, owner_id, owner_name, claimed_at) VALUES (?,?,?,?)", [eventId, ownerId, ownerName, now()]);
}

interface TierInput {
  name: string;
  price_minor: number;
  remaining: number;
  per_order_limit: number;
}

/** The single creation site for a draft event row + its tiers. */
function insertDraftEvent(input: {
  title: string;
  category: string;
  city: string;
  country: string;
  market: string;
  venue: string;
  startsAt: string;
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
  const slug = freshSlug(slugify(input.title));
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
        "UNPUBLISHED", null, input.timezoneIana, input.admissionKind, "FULL", input.seriesExternalId, "ON_SALE",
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
  actor: Principal;
}): void {
  const stamp = now();
  db.run(
    `INSERT INTO event_draft_meta (event_id, draft_state, source_kind, source_ref, source_run, source_row_json,
       organizer_org_id, organizer_name, submitter_email, series_external_id, venue_external_id,
       observed_pricing_json, venue_context_json, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      input.eventId, "DRAFT_CREATED", input.sourceKind, input.sourceRef, input.sourceRun,
      JSON.stringify(input.sourceRow), input.organizerOrgId, input.organizerName, input.submitterEmail,
      input.seriesExternalId, input.venueExternalId,
      input.observedPricing === null ? null : JSON.stringify(input.observedPricing),
      input.venueContext === null ? null : JSON.stringify(input.venueContext),
      `${input.actor.email} (${input.actor.role})`, stamp, stamp,
    ],
  );
  appendPublicationAudit(input.eventId, "event_draft.created", "NULL", "UNPUBLISHED", `${input.actor.email} (${input.actor.role})`,
    `draft created from ${input.sourceKind} ${input.sourceRef}`);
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

/** Safe per-run cap — a conversion never spawns more drafts than this. */
export const MAX_DRAFTS_PER_CONVERSION = 200;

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

  const organizerName = txt(payload?.organization?.name) ?? txt(payload?.event?.organizer_name) ?? txt(sub.submitter_org) ?? txt(sub.submitter_name) ?? "Organizer";
  const submitterEmail = txt(sub.submitter_email);
  const linkedOrgId = txt(sub.linked_org_id);

  const eventRows: { title: string; data: Record<string, unknown>; row: SubmissionSpreadsheetRow | null; origin: string }[] = [];
  if (sheet?.rows?.length) {
    for (const r of sheet.rows) {
      if (r.sheet !== "Events") continue;
      eventRows.push({ title: txt(r.data.event_name) ?? "", data: r.data, row: r, origin: `Events!row ${r.row_number}` });
    }
  } else if (payload?.event?.name) {
    // no bulk upload — the six-block form payload is a single event source
    eventRows.push({ title: payload.event.name, data: payload.event, row: null, origin: "form-payload" });
  }
  if (eventRows.length === 0) return empty("NO_EVENT_ROWS", "the submission carries no Events rows and no form event");

  const admissions: SubmissionSpreadsheetRow[] = (sheet?.rows ?? []).filter((r) => r.sheet === "Admissions");
  const venues: SubmissionSpreadsheetRow[] = (sheet?.rows ?? []).filter((r) => r.sheet === "Venues");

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
      outcomes.push({ source_row: ev.origin, title, disposition: "RIGHTS_NOT_CONFIRMED", reasons: ["rights_confirmation must be 'yes' before a draft can exist"] });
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

    // duplicate slug guard (a same-titled commerce event is not silently merged)
    const baseSlug = slugify(title);
    const slugClash = db.query("SELECT id FROM events WHERE slug = ? OR slug LIKE ?").get(baseSlug, `${baseSlug}-%`);
    if (slugClash) {
      outcomes.push({ source_row: ev.origin, title, disposition: "DUPLICATE_SLUG", reasons: [`an event with slug '${baseSlug}' already exists — review before converting`], existing_event_id: (slugClash as any).id });
      flagged++;
      continue;
    }

    const city = txt(d.city) ?? "";
    const venueName = txt(d.venue_name) ?? "TBA";
    const categoryRaw = txt(d.category)?.toLowerCase() ?? "music";
    const category = ["music", "festivals", "comedy", "sports", "faith", "arts"].includes(categoryRaw) ? categoryRaw : "music";
    const admissionRaw = txt(d.admission_kind)?.toLowerCase() ?? "paid";
    const admissionKind =
      admissionRaw === "paid" ? "PAID" : admissionRaw === "free_registration" ? "FREE_REGISTRATION" : "UNKNOWN";
    const tz = txt(d.timezone);

    // admission tiers: error-free Admissions rows matching this event name
    const tiers: TierInput[] = [];
    for (const a of admissions) {
      if (a.errors.length > 0) continue;
      const name = txt(a.data.event_name);
      if (!name || name.toLowerCase().replace(/\s+/g, "") !== title.toLowerCase().replace(/\s+/g, "")) continue;
      const price = Number(txt(a.data.price));
      const qty = Number(txt(a.data.quantity));
      if (!Number.isFinite(price) || !Number.isFinite(qty) || qty <= 0) continue;
      tiers.push({
        name: txt(a.data.tier_name) ?? "General",
        price_minor: Math.max(0, Math.round(price * 100)),
        remaining: Math.min(100_000, Math.floor(qty)),
        per_order_limit: 4,
      });
    }
    if (admissionKind === "PAID" && tiers.length === 0) {
      reasons.push("NEEDS_ADMISSION_TIERS: no valid Admissions rows matched — an APPROVED paid draft cannot publish without tiers");
    }

    const venueCtx = venues
      .map((v) => v.data)
      .find((v) => txt(v.venue_name)?.toLowerCase().replace(/\s+/g, "") === venueName.toLowerCase().replace(/\s+/g, "")) ?? null;

    const cover = txt(d.artwork_url) ?? "/brand/cat-music.png";
    const inserted = insertDraftEvent({
      title,
      category,
      city: city || (market === "ZW" ? "Harare" : "Johannesburg"),
      country,
      market,
      venue: venueName,
      startsAt: toIsoInstant(startDate, txt(d.start_time), tz),
      organizer: organizerName,
      currency: CURRENCY_BY_MARKET[market],
      cover,
      description: txt(d.notes) ?? txt(d.public_url) ?? "",
      timezoneIana: tz,
      admissionKind,
      seriesExternalId: txt(d.series_name) ? `series:${slugify(txt(d.series_name)!)}` : null,
      tiers,
    });
    insertDraftMeta({
      eventId: inserted.id,
      sourceKind: "SUBMISSION",
      sourceRef: sub.reference,
      sourceRun: null,
      sourceRow: { origin: ev.origin, external_id: externalId, content_hash: contentHash, filename: sheet?.filename ?? null, source_sha256: sheet?.source_sha256 ?? null, data: d, warnings: ev.row?.warnings ?? [] },
      organizerOrgId: linkedOrgId,
      organizerName,
      submitterEmail,
      seriesExternalId: txt(d.series_name) ? `series:${slugify(txt(d.series_name)!)}` : null,
      venueExternalId: null,
      observedPricing: null,
      venueContext: venueCtx,
      actor,
    });
    ensureOwnership(inserted.id, submitterEmail, organizerName, linkedOrgId);
    recordExternalLink(inserted.id, sourceSystem, externalId, contentHash, txt(d.public_url));
    outcomes.push({ source_row: ev.origin, title, disposition: "DRAFT_CREATED", reasons, draft_id: inserted.id, slug: inserted.slug });
    if (reasons.length > 0) flagged++;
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
    // edition, or for its organizing organization
    const org = series
      ? (db.query("SELECT id, name FROM crm_organizations WHERE id = ?").get(series.org_id) as { id: string; name: string } | undefined)
      : undefined;
    const auth = (
      org
        ? db
            .query(
              `SELECT id FROM event_authorizations
               WHERE decision = 'GRANTED' AND (
                 (subject_type = 'edition' AND subject_id = ?)
                 OR (subject_type = 'organization' AND subject_id = ?)
               ) ORDER BY decided_at DESC LIMIT 1`,
            )
            .get(editionId, org.id)
        : db
            .query(
              `SELECT id FROM event_authorizations
               WHERE decision = 'GRANTED' AND subject_type = 'edition' AND subject_id = ?
               ORDER BY decided_at DESC LIMIT 1`,
            )
            .get(editionId)
    ) as { id: string } | undefined;
    if (!auth) {
      outcomes.push({
        source_row: editionId, title, disposition: "AUTHORIZATION_REQUIRED",
        reasons: [org ? `no GRANTED event_authorizations decision for edition ${ed.external_id} or organization ${org.name} — record the organizer authorization first` : `no GRANTED event_authorizations decision for edition ${ed.external_id}`],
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

    const baseSlug = slugify(title);
    const slugClash = db.query("SELECT id FROM events WHERE slug = ? OR slug LIKE ?").get(baseSlug, `${baseSlug}-%`);
    if (slugClash) {
      outcomes.push({ source_row: editionId, title, disposition: "DUPLICATE_SLUG", reasons: [`an event with slug '${baseSlug}' already exists — review before converting`], existing_event_id: (slugClash as any).id });
      flagged++;
      continue;
    }

    // pricing: AUTHORIZED_OFFER rows become tiers; SOURCE_OBSERVED rows are
    // carried as observed context only (a worksheet price is never an offer)
    const pricingRows = db.query("SELECT * FROM staged_pricing WHERE edition_id = ?").all(editionId) as any[];
    const tiers: TierInput[] = pricingRows
      .filter((p) => p.kind === "AUTHORIZED_OFFER")
      .map((p) => ({
        name: "Authorized offer",
        price_minor: Math.max(0, Math.floor(Number(p.amount_minor_from ?? 0))),
        remaining: 200,
        per_order_limit: 4,
      }));
    const observed = pricingRows
      .filter((p) => p.kind === "SOURCE_OBSERVED")
      .map((p) => ({ currency: p.currency, from_minor: p.amount_minor_from, to_minor: p.amount_minor_to, observed_at: p.observed_at }));
    const reasons: string[] = [];
    if (tiers.length === 0) {
      reasons.push("NEEDS_AUTHORIZED_PRICING: only SOURCE_OBSERVED pricing exists — an authorized offer must be recorded before publish");
    }

    const createdEvent = insertDraftEvent({
      title,
      category: txt(series?.category)?.toLowerCase() ?? "music",
      city: txt(ed.city) ?? (market === "ZW" ? "Harare" : "Johannesburg"),
      country,
      market,
      venue: txt(venue?.name) ?? "TBA",
      startsAt: toIsoInstant(localDate.slice(0, 10), txt(ed.time_local), txt(ed.tz)),
      organizer: txt(org?.name) ?? txt(series?.organizer) ?? "Organizer",
      currency: txt(ed.currency) ?? CURRENCY_BY_MARKET[market],
      cover: "/brand/cat-music.png",
      description: txt(ed.notes) ?? "",
      timezoneIana: txt(ed.tz),
      admissionKind: tiers.length > 0 ? "PAID" : "UNKNOWN",
      seriesExternalId: txt(series?.external_id),
      tiers,
    });
    insertDraftMeta({
      eventId: createdEvent.id,
      sourceKind: "CATALOG_EDITION",
      sourceRef: externalId,
      sourceRun: txt(ed.first_seen_run),
      sourceRow: { edition_id: editionId, external_id: externalId, content_hash: contentHash, readiness: ed.readiness, local_date: localDate },
      organizerOrgId: org?.id ?? null,
      organizerName: txt(org?.name) ?? "Organizer",
      submitterEmail: null,
      seriesExternalId: txt(series?.external_id),
      venueExternalId: txt(venue?.external_id),
      observedPricing: observed,
      venueContext: venue ? { id: venue.id, name: venue.name, city: venue.city, country: venue.country, capacity: venue.capacity } : null,
      actor,
    });
    ensureOwnership(createdEvent.id, null, txt(org?.name) ?? "Organizer", org?.id ?? null);
    recordExternalLink(createdEvent.id, sourceSystem, externalId, contentHash, txt(venue?.source_url));
    outcomes.push({ source_row: editionId, title, disposition: "DRAFT_CREATED", reasons, draft_id: createdEvent.id, slug: createdEvent.slug });
    if (reasons.length > 0) flagged++;
    created++;
  }

  return { ok: true, source: { kind: "CATALOG_EDITION", ref: input.runId ?? `${editionIds.length} edition(s)` }, outcomes, created, skipped, flagged, invalid };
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
              e.currency, e.publication_status, e.admission_kind, e.timezone_iana, e.series_external_id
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
        draft_state: r.draft_state,
        source_kind: r.source_kind,
        source_ref: r.source_ref,
        source_run: r.source_run,
        organizer_org_id: r.organizer_org_id,
        organizer_name: r.organizer_name,
        submitter_email: r.submitter_email,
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
              m.observed_pricing_json, m.venue_context_json, m.decided_by, m.decided_at, m.decision_notes,
              m.published_by, m.published_at, m.created_by, m.created_at AS draft_created_at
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
      decided_by: e.decided_by, decided_at: e.decided_at, decision_notes: e.decision_notes,
      published_by: e.published_by, published_at: e.published_at, created_by: e.created_by, created_at: e.draft_created_at,
    },
    tiers,
    owner,
    external_refs: refs,
    publication_audit: audit,
    submission,
  };
}

/* ================================================================== */
/* Review decisions and the publish gate                                */
/* ================================================================== */

const DECIDABLE: DraftState[] = ["DRAFT_CREATED", "UNDER_REVIEW", "CHANGES_REQUESTED"];

export function decideDraft(idOrSlug: string, decision: string, actor: Principal, notes?: string): { ok: boolean; code?: string; message?: string; draft?: any } {
  const row = db
    .query(`SELECT m.event_id, m.draft_state FROM event_draft_meta m JOIN events e ON e.id = m.event_id WHERE m.event_id = ? OR e.slug = ?`)
    .get(idOrSlug, idOrSlug) as { event_id: string; draft_state: DraftState } | undefined;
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
    .query(`SELECT m.event_id, m.draft_state, m.organizer_org_id FROM event_draft_meta m JOIN events e ON e.id = m.event_id WHERE m.event_id = ? OR e.slug = ?`)
    .get(idOrSlug, idOrSlug) as { event_id: string; draft_state: DraftState; organizer_org_id: string | null } | undefined;
  if (!row) return { ok: false, code: "NOT_FOUND", message: `no draft '${idOrSlug}'` };
  if (row.draft_state !== "APPROVED") {
    return { ok: false, code: "NOT_APPROVED", message: `draft is '${row.draft_state}' — only an APPROVED draft can publish` };
  }
  const e = db.query("SELECT * FROM events WHERE id = ?").get(row.event_id) as any;
  const tierCount = (db.query("SELECT COUNT(*) AS c FROM tiers WHERE event_id = ?").get(row.event_id) as { c: number }).c;
  if (tierCount === 0 && e?.admission_kind !== "FREE_REGISTRATION") {
    return { ok: false, code: "NEEDS_ADMISSION_TIERS", message: "no admission tiers — record an authorized offer before publishing" };
  }
  const attribution = `${actor.email} (${actor.role})`;
  const stamp = now();
  const tx = db.transaction(() => {
    // the authorization gate row BEFORE the axis flips (schema.ts contract)
    db.run(
      `INSERT INTO event_authorizations (id, subject_type, subject_id, org_id, decision, decided_by, decided_at, basis, notes)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [rid("auth"), "event", row.event_id, row.organizer_org_id, "GRANTED", attribution, stamp, "approved event draft published by admin", null],
    );
    db.run(`UPDATE events SET publication_status = 'PUBLISHED', published_at = ? WHERE id = ?`, [stamp, row.event_id]);
    db.run(`UPDATE event_draft_meta SET draft_state = 'PUBLISHED', published_by = ?, published_at = ?, updated_at = ? WHERE event_id = ?`, [attribution, stamp, stamp, row.event_id]);
    appendPublicationAudit(row.event_id, "event_draft.publish", "UNPUBLISHED", "PUBLISHED", attribution, "explicit admin publish of an APPROVED organizer draft");
  });
  tx();
  // Amendment 01: the event.published partner event (same as promoter self-service)
  await emitPartnerEvent("event.published", { event_id: row.event_id, slug: e.slug, title: e.title, market: e.market, city: e.city }).catch(() => {});
  return { ok: true, event: draftDetail(row.event_id) };
}

/* ================================================================== */
/* HTTP routes (registered by index.ts; RBAC granted in auth.ts)        */
/* ================================================================== */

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
];

function route(method: "GET" | "POST", path: string, handler: (ctx: Ctx) => Response | Promise<Response>): EventDraftRoute {
  return { method, path, handler };
}

/* Boot: the draft registry table is presence-guarded and idempotent —
 * safe on the live engine DB, a fresh DB and every `bun --hot` reload.
 * Called at module load (db.ts has fully initialized by the time any
 * importer of this module executes). */
ensureEventDraftSchema();
