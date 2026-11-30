/**
 * TicketHive engine-core — catalogue API: all /api/catalog/* route handlers,
 * the idempotent import pipeline wiring and the fixture bootstrap.
 * TH-CATALOG-INGEST-UX-01-LR01-R2, task 2-b (Agent D — Ingestion API and
 * Reconciliation Specialist).
 *
 * CONTRACT: every response payload mirrors src/lib/catalog-client.ts
 * EXACTLY (field names, nullability, casing) — that file and the catalogue
 * UI (src/components/catalogue/**) are the consumers; mismatches break the
 * screens. Honesty rules baked into the read layer:
 *  - price observations are SOURCE_OBSERVED facts, never offers;
 *  - utc_derived only when fully determined (null otherwise);
 *  - outreach records never imply contact the data does not evidence;
 *  - nulls stay null (no fabricated provenance, no synthetic dates/venues);
 *  - prior-attempt (lr01) legacy rows carry NULL spec provenance and are
 *    never surfaced — preserving them silently would fabricate lineage.
 *
 * RBAC: registrations use EXACTLY the pattern keys auth.ts REQUIRED_ROLE
 * already grants (":id" segments); fetch()'s guard enforces them (reads
 * staff, EXECUTE-class import actions admin, outreach logging staff).
 *
 * WRITE BOUNDARY (directive §7.1, by construction): this module writes only
 * the 14 catalog registry tables (via src/catalog/store.ts) — never events,
 * tiers, zones, orders, holds, clients, passes or payments.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db, now } from "../db";
import {
  acceptedEntities,
  countDispositions,
  logStaffOutreach,
  nullIfBlank,
  parseJson,
  runAcceptPipeline,
  runPreviewPipeline,
  runReconcilePipeline,
  toClientMarket,
  toClientPrecision,
  toClientRun,
  toClientRow,
  type ClientMarketScope,
  type EntityPayload,
} from "./store";

/* ================================================================== */
/* Route-handler plumbing (mirrors index.ts's Ctx/json/err shapes)      */
/* ================================================================== */

interface Ctx {
  url: URL;
  req: Request;
  body: any;
  user: any;
  routeKey: string;
  params: Record<string, string>;
}

export interface CatalogRoute {
  method: "GET" | "POST";
  path: string;
  handler: (ctx: Ctx) => Response;
}

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

const err = (code: string, message: string, status: number): Response =>
  json({ error: code, message }, status);

/* ================================================================== */
/* Enum vocabularies (Agent B's contract — the allowed values)          */
/* ================================================================== */

const LEAD_STAGES = ["NEW", "RESEARCHING", "UNCONTACTED", "CONTACTED", "QUALIFIED"];
const OUTREACH_STATUSES = ["UNCONTACTED", "CONTACTED", "RESPONDED", "BOUNCED"];

/* ================================================================== */
/* The read model (one pass over the accepted registry per request)     */
/* ================================================================== */

interface ReadModel {
  orgs: EntityPayload[];
  series: EntityPayload[];
  editions: EntityPayload[];
  venues: EntityPayload[];
  pricing: EntityPayload[];
  contacts: EntityPayload[];
  outreachObserved: EntityPayload[];
  demo: EntityPayload[];
  ocr: EntityPayload[];
  research: EntityPayload[];
  sources: EntityPayload[];
  staging: EntityPayload[];
  byExternal: {
    org: Map<string, EntityPayload>;
    series: Map<string, EntityPayload>;
    venue: Map<string, EntityPayload>;
    source: Map<string, EntityPayload>;
  };
  editionsBySeries: Map<string, EntityPayload[]>;
  pricingByEdition: Map<string, EntityPayload[]>;
  pricingByEvent: Map<string, EntityPayload[]>;
  contactsByOrg: Map<string, EntityPayload[]>;
  seriesByOrganizer: Map<string, EntityPayload[]>;
  sourceUrlBySourceId: Map<string, string>;
  staffOutreach: any[];
}

function loadReadModel(): ReadModel {
  const orgs = acceptedEntities("ORGANIZATION");
  const series = acceptedEntities("SERIES");
  const editions = acceptedEntities("EDITION");
  const venues = acceptedEntities("VENUE");
  const pricing = acceptedEntities("PRICING");
  const contacts = acceptedEntities("CONTACT");
  const outreachObserved = acceptedEntities("OUTREACH");
  const demo = acceptedEntities("DEMO_CANDIDATE");
  const ocr = acceptedEntities("OCR");
  const research = acceptedEntities("RESEARCH");
  const sources = acceptedEntities("SOURCE");
  const staging = acceptedEntities("ENGINE_STAGING");

  const org = new Map(orgs.map((e) => [e.externalId, e]));
  const seriesMap = new Map(series.map((e) => [e.externalId, e]));
  const venue = new Map(venues.map((e) => [e.externalId, e]));
  const source = new Map(sources.map((e) => [e.externalId, e]));

  const editionsBySeries = new Map<string, EntityPayload[]>();
  for (const e of editions) {
    const key = String(e.payload.event_id ?? "");
    const list = editionsBySeries.get(key) ?? [];
    list.push(e);
    editionsBySeries.set(key, list);
  }
  for (const list of editionsBySeries.values()) {
    list.sort((a, b) => String(a.payload.date_local ?? "9999").localeCompare(String(b.payload.date_local ?? "9999")));
  }

  const pricingByEdition = new Map<string, EntityPayload[]>();
  const pricingByEvent = new Map<string, EntityPayload[]>();
  for (const p of pricing) {
    const ed = nullIfBlank(p.payload.edition_id);
    if (ed) {
      const list = pricingByEdition.get(ed) ?? [];
      list.push(p);
      pricingByEdition.set(ed, list);
    }
    const ev = nullIfBlank(p.payload.event_id);
    if (ev) {
      const list = pricingByEvent.get(ev) ?? [];
      list.push(p);
      pricingByEvent.set(ev, list);
    }
  }

  const contactsByOrg = new Map<string, EntityPayload[]>();
  for (const c of contacts) {
    const key = String(c.payload.org_id ?? "");
    const list = contactsByOrg.get(key) ?? [];
    list.push(c);
    contactsByOrg.set(key, list);
  }

  const seriesByOrganizer = new Map<string, EntityPayload[]>();
  for (const s of series) {
    const key = String(s.payload.organizer_org_id ?? "");
    if (!key) continue;
    const list = seriesByOrganizer.get(key) ?? [];
    list.push(s);
    seriesByOrganizer.set(key, list);
  }

  const sourceUrlBySourceId = new Map<string, string>();
  for (const s of sources) {
    const url = nullIfBlank(s.payload.url);
    if (url) sourceUrlBySourceId.set(s.externalId, url);
  }

  // Staff-logged outreach: crm_outreach rows without a source run, joined to
  // their spec org + lineage ref (legacy lr01 rows are excluded by the
  // org.external_id IS NOT NULL join — their provenance cannot be shaped).
  const staffOutreach = db
    .query(
      `SELECT o.*, g.external_id AS org_external_id, g.name AS org_name, x.external_id AS ref_external_id
         FROM crm_outreach o
         JOIN crm_organizations g ON g.id = o.org_id AND g.external_id IS NOT NULL
         LEFT JOIN external_refs x ON x.entity_type = 'crm_outreach' AND x.entity_id = o.id
        WHERE o.source_run IS NULL
        ORDER BY o.occurred_at DESC`,
    )
    .all() as any[];

  return {
    orgs, series, editions, venues, pricing, contacts, outreachObserved, demo,
    ocr, research, sources, staging,
    byExternal: { org, series: seriesMap, venue, source },
    editionsBySeries, pricingByEdition, pricingByEvent, contactsByOrg,
    seriesByOrganizer, sourceUrlBySourceId, staffOutreach,
  };
}

/* ================================================================== */
/* Projection builders (client shapes)                                  */
/* ================================================================== */

function buildOrganizationSummary(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  const outreachCount = countOutreachForOrg(m, ep.externalId);
  const demoCount = (m.seriesByOrganizer.get(ep.externalId) ?? [])
    .reduce((n, s) => n + countDemoForSeries(m, s.externalId), 0);
  return {
    external_id: ep.externalId,
    name: nullIfBlank(p.name) ?? "",
    legal_name: nullIfBlank(p.legal_name),
    org_type: nullIfBlank(p.org_type) ?? "",
    sector: nullIfBlank(p.sector) ?? "",
    city: nullIfBlank(p.city),
    country: nullIfBlank(p.country) ?? "",
    market_scope: toClientMarket(p.market_scope),
    priority: nullIfBlank(p.priority) ?? "",
    lead_stage: nullIfBlank(p.lead_stage) ?? "",
    evidence_class: nullIfBlank(p.evidence_class) ?? "",
    source_system: ep.sourceSystem,
    source_id: nullIfBlank(p.source_id) ?? "",
    series_count: m.seriesByOrganizer.get(ep.externalId)?.length ?? 0,
    contact_count: m.contactsByOrg.get(ep.externalId)?.length ?? 0,
    outreach_count: outreachCount,
    // No qualified-client relationship is recorded for registry orgs — the
    // explicit linkage stays null until one exists (never name-matched).
    linked_client_id: null,
    linked_client_name: null,
    demo_candidate_count: demoCount,
    notes: nullIfBlank(p.notes),
  };
}

function countOutreachForOrg(m: ReadModel, orgExternalId: string): number {
  let n = 0;
  for (const o of m.outreachObserved) if (String(o.payload.org_id ?? "") === orgExternalId) n += 1;
  for (const s of m.staffOutreach) if (s.org_external_id === orgExternalId) n += 1;
  return n;
}

function countDemoForSeries(m: ReadModel, seriesExternalId: string): number {
  let n = 0;
  for (const d of m.demo) if (String(d.payload.event_id ?? "") === seriesExternalId) n += 1;
  return n;
}

function buildSeriesSummary(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  const editions = m.editionsBySeries.get(ep.externalId) ?? [];
  let historical = 0;
  let prospective = 0;
  for (const e of editions) {
    if (e.payload.status === "HISTORICAL") historical += 1;
    else prospective += 1;
  }
  const organizerExternal = nullIfBlank(p.organizer_org_id);
  const organizer = organizerExternal ? m.byExternal.org.get(organizerExternal) : undefined;
  return {
    external_id: ep.externalId,
    name: nullIfBlank(p.name) ?? "",
    entity_type: nullIfBlank(p.entity_type) ?? "",
    sector: nullIfBlank(p.sector) ?? "",
    city: nullIfBlank(p.city),
    country: nullIfBlank(p.country) ?? "",
    market_scope: toClientMarket(p.market_scope),
    date_status: nullIfBlank(p.date_status) ?? "",
    status: nullIfBlank(p.status) ?? "",
    organizer_org_id: organizerExternal,
    organizer_name: organizer ? nullIfBlank(organizer.payload.name) : null,
    edition_count: editions.length,
    historical_editions: historical,
    prospective_editions: prospective,
    evidence_class: nullIfBlank(p.evidence_class) ?? "",
    source_system: ep.sourceSystem,
    source_id: nullIfBlank(p.source_id) ?? "",
  };
}

function buildSeriesDetail(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  const organizerExternal = nullIfBlank(p.organizer_org_id);
  const organizer = organizerExternal ? m.byExternal.org.get(organizerExternal) : undefined;
  const editions = m.editionsBySeries.get(ep.externalId) ?? [];
  return {
    ...buildSeriesSummary(m, ep),
    description: nullIfBlank(p.description),
    timezone: nullIfBlank(p.timezone),
    primary_currency: nullIfBlank(p.primary_currency),
    date_local: nullIfBlank(p.date_local),
    date_precision: toClientPrecision(p.date_precision),
    source_url: nullIfBlank(p.source_url),
    series_parent_id: nullIfBlank(p.series_parent_id),
    editions: editions.map((e) => buildEditionSummary(m, e)),
    organizer: organizer ? buildOrganizationSummary(m, organizer) : null,
    price_observations: (m.pricingByEvent.get(ep.externalId) ?? []).map(buildPriceObservation),
    notes: nullIfBlank(p.notes),
    validation_reasons: ep.validationReasons,
  };
}

function buildEditionSummary(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  const seriesExternal = nullIfBlank(p.event_id) ?? "";
  const seriesEp = m.byExternal.series.get(seriesExternal);
  const venueExternal = nullIfBlank(p.venue_id);
  const venueEp = venueExternal ? m.byExternal.venue.get(venueExternal) : undefined;
  const sourceId = nullIfBlank(p.source_id) ?? "";
  const sourceUrl = m.sourceUrlBySourceId.get(sourceId) ?? null;
  return {
    external_id: ep.externalId,
    series_id: seriesExternal,
    series_name: seriesEp ? nullIfBlank(seriesEp.payload.name) ?? "" : "",
    edition_label: nullIfBlank(p.edition_label) ?? "",
    date_local: nullIfBlank(p.date_local),
    date_precision: toClientPrecision(p.date_precision),
    time_local: nullIfBlank(p.time_local),
    end_date_local: nullIfBlank(p.end_date_local),
    timezone: nullIfBlank(p.timezone),
    utc_derived: nullIfBlank(p.utc_derived),
    city: nullIfBlank(p.city),
    country: nullIfBlank(p.country) ?? "",
    market_scope: toClientMarket(p.market_scope),
    status: nullIfBlank(p.status) ?? "",
    venue_id: venueExternal,
    venue_name: venueEp ? nullIfBlank(venueEp.payload.name) : null,
    capacity_observed: typeof p.capacity_observed === "number" ? p.capacity_observed : null,
    price_observations: (m.pricingByEdition.get(ep.externalId) ?? []).map(buildPriceObservation),
    evidence_class: nullIfBlank(p.evidence_class) ?? "",
    source_system: ep.sourceSystem,
    source_id: sourceId,
    source_url: sourceUrl,
    validation_reasons: ep.validationReasons,
  };
}

function buildPriceObservation(ep: EntityPayload): any {
  const p = ep.payload;
  return {
    external_id: ep.externalId,
    edition_id: nullIfBlank(p.edition_id),
    event_id: nullIfBlank(p.event_id) ?? "",
    tier_label: nullIfBlank(p.tier_label) ?? "",
    observation_type: nullIfBlank(p.observation_type) ?? "SOURCE_OBSERVED",
    currency: nullIfBlank(p.currency) ?? "",
    minor_unit_exponent: typeof p.minor_unit_exponent === "number" ? p.minor_unit_exponent : 0,
    amount_min: typeof p.amount_min === "number" ? p.amount_min : 0,
    amount_max: typeof p.amount_max === "number" ? p.amount_max : null,
    price_basis: nullIfBlank(p.price_basis),
    observed_at: nullIfBlank(p.observed_at),
    observed_at_precision: toClientPrecision(p.observed_at_precision),
    source_id: nullIfBlank(p.source_id) ?? "",
    notes: nullIfBlank(p.notes),
  };
}

function buildVenueSummary(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  let editionCount = 0;
  for (const e of m.editions) if (String(e.payload.venue_id ?? "") === ep.externalId) editionCount += 1;
  return {
    external_id: ep.externalId,
    name: nullIfBlank(p.name) ?? "",
    venue_type: nullIfBlank(p.venue_type) ?? "",
    city: nullIfBlank(p.city),
    country: nullIfBlank(p.country) ?? "",
    timezone: nullIfBlank(p.timezone),
    capacity_observed: typeof p.capacity_observed === "number" ? p.capacity_observed : null,
    verified: p.evidence_class === "VERIFIED_FACT",
    evidence_class: nullIfBlank(p.evidence_class) ?? "",
    source_system: ep.sourceSystem,
    source_id: nullIfBlank(p.source_id) ?? "",
    edition_count: editionCount,
  };
}

function buildVenueDetail(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  const sourceId = nullIfBlank(p.source_id) ?? "";
  const linked: EntityPayload[] = [];
  for (const e of m.editions) if (String(e.payload.venue_id ?? "") === ep.externalId) linked.push(e);
  return {
    ...buildVenueSummary(m, ep),
    address_observed: nullIfBlank(p.address_observed),
    source_url: m.sourceUrlBySourceId.get(sourceId) ?? null,
    notes: nullIfBlank(p.notes),
    editions: linked.map((e) => buildEditionSummary(m, e)),
    validation_reasons: ep.validationReasons,
  };
}

function buildSourceRecord(ep: EntityPayload): any {
  const p = ep.payload;
  return {
    external_id: ep.externalId,
    source_name: nullIfBlank(p.source_name) ?? "",
    source_type: nullIfBlank(p.source_type) ?? "",
    url: nullIfBlank(p.url) ?? "",
    publisher: nullIfBlank(p.publisher),
    accessed_at: nullIfBlank(p.accessed_at) ?? "",
    reliability: nullIfBlank(p.reliability) ?? "",
    rights_note: nullIfBlank(p.rights_note),
    notes: nullIfBlank(p.notes),
  };
}

function buildOcrItem(ep: EntityPayload): any {
  const p = ep.payload;
  return {
    external_id: ep.externalId,
    artifact_filename: nullIfBlank(p.artifact_filename) ?? "",
    artifact_type: nullIfBlank(p.artifact_type) ?? "",
    event_ref: nullIfBlank(p.event_ref),
    queue_status: nullIfBlank(p.queue_status) ?? "QUEUED",
    queued_at: nullIfBlank(p.queued_at) ?? "",
    extraction_error: nullIfBlank(p.extraction_error),
    confidence: nullIfBlank(p.confidence),
    source_id: nullIfBlank(p.source_id) ?? "",
    notes: nullIfBlank(p.notes),
  };
}

function buildResearchItem(ep: EntityPayload): any {
  const p = ep.payload;
  return {
    external_id: ep.externalId,
    topic: nullIfBlank(p.topic) ?? "",
    target_ref: nullIfBlank(p.target_ref),
    priority: nullIfBlank(p.priority) ?? "",
    status: nullIfBlank(p.status) ?? "",
    opened_at: nullIfBlank(p.opened_at) ?? "",
    blocked_reason: nullIfBlank(p.blocked_reason),
    owner: nullIfBlank(p.owner),
    notes: nullIfBlank(p.notes),
  };
}

/** Fixture-observed outreach → OutreachRecord (stage = the linked org's
 * honest lead stage; UNCONTACTED stays uncontacted — no implied contact). */
function buildObservedOutreach(m: ReadModel, ep: EntityPayload): any {
  const p = ep.payload;
  const orgExternal = nullIfBlank(p.org_id);
  const orgEp = orgExternal ? m.byExternal.org.get(orgExternal) : undefined;
  return {
    external_id: ep.externalId,
    org_id: orgExternal,
    org_name: orgEp ? nullIfBlank(orgEp.payload.name) : null,
    event_id: nullIfBlank(p.event_id),
    channel: nullIfBlank(p.channel),
    stage: orgEp ? nullIfBlank(orgEp.payload.lead_stage) ?? "NEW" : "NEW",
    status: nullIfBlank(p.status) ?? "UNCONTACTED",
    summary: nullIfBlank(p.notes),
    last_activity_at: nullIfBlank(p.last_attempt_date),
    next_action: nullIfBlank(p.next_action),
    owner: nullIfBlank(p.owner),
    source_system: ep.sourceSystem,
    source_id: nullIfBlank(p.source_id) ?? "",
    notes: nullIfBlank(p.notes),
  };
}

/** Staff-logged outreach → OutreachRecord (source_system "staff-console";
 * source_id is the provenance label "staff-log" — a SRC- evidence reference
 * does not exist for a staff action and is never fabricated). */
function buildStaffOutreach(row: any): any {
  return {
    external_id: nullIfBlank(row.ref_external_id) ?? `OUT-${String(row.id).slice(-8)}`,
    org_id: nullIfBlank(row.org_external_id),
    org_name: nullIfBlank(row.org_name),
    event_id: null,
    channel: null,
    stage: nullIfBlank(row.stage) ?? "NEW",
    status: nullIfBlank(row.status) ?? "UNCONTACTED",
    summary: nullIfBlank(row.summary),
    last_activity_at: nullIfBlank(row.occurred_at),
    next_action: nullIfBlank(row.next_action),
    owner: nullIfBlank(row.owner),
    source_system: "staff-console",
    source_id: "staff-log",
    notes: null,
  };
}

function buildAllOutreach(m: ReadModel): any[] {
  const records = [
    ...m.outreachObserved.map((e) => buildObservedOutreach(m, e)),
    ...m.staffOutreach.map(buildStaffOutreach),
  ];
  records.sort((a, b) => {
    const ka = String(a.last_activity_at ?? "");
    const kb = String(b.last_activity_at ?? "");
    if (ka !== kb) return kb.localeCompare(ka);
    return String(a.external_id).localeCompare(String(b.external_id));
  });
  return records;
}

function buildDemoCandidate(ep: EntityPayload): any {
  const p = ep.payload;
  return {
    external_id: ep.externalId,
    event_id: nullIfBlank(p.event_id) ?? "",
    candidate_title: nullIfBlank(p.candidate_title) ?? "",
    demo_status: nullIfBlank(p.demo_status) ?? "",
    status_reason: nullIfBlank(p.status_reason) ?? "",
    demo_scope: nullIfBlank(p.demo_scope) ?? "PRIVATE_PREVIEW_ONLY",
    prepared_at: nullIfBlank(p.prepared_at) ?? "",
    source_id: nullIfBlank(p.source_id) ?? "",
    notes: nullIfBlank(p.notes),
  };
}

/** Asset rights → client AssetRight (schema statuses UNKNOWN/CLAIMED/
 * VERIFIED/RESTRICTED map to UNPROVEN/PERMITTED/PERMITTED/RESTRICTED). */
function buildAssetRights(m: ReadModel): any[] {
  const rows = db
    .query("SELECT * FROM asset_rights WHERE source_run IS NOT NULL")
    .all() as any[];
  const out: any[] = [];
  for (const r of rows) {
    if (!nullIfBlank(r.subject_id)) continue; // legacy lr01 rows (no subject) stay invisible
    const subjectExternal = String(r.subject_id);
    const seriesEp = m.byExternal.series.get(subjectExternal);
    const rightsStatus =
      r.rights_status === "RESTRICTED" ? "RESTRICTED"
        : r.rights_status === "CLAIMED" || r.rights_status === "VERIFIED" ? "PERMITTED"
          : "UNPROVEN";
    out.push({
      id: r.id,
      subject_type: nullIfBlank(r.subject_type) ?? "SERIES",
      subject_id: subjectExternal,
      subject_label: seriesEp ? nullIfBlank(seriesEp.payload.name) : null,
      asset_kind: nullIfBlank(r.asset_kind) ?? "",
      rights_status: rightsStatus,
      evidence: nullIfBlank(r.evidence_ref),
      expires_at: null,
      source_id: nullIfBlank(r.basis),
      notes: nullIfBlank(r.notes),
    });
  }
  return out;
}

/* ================================================================== */
/* Demo candidate detail (Agent G's preview payload)                    */
/* ================================================================== */

/**
 * Resolve the candidate's edition: the Engine staging DEMO_EVENT payload
 * (STG- row whose source_external_id is the candidate) carries the curated
 * edition_id; without one, the latest OBSERVED dated edition of the event
 * is used — never an invented edition (INCOMPLETE candidates resolve null).
 */
function demoCandidateEdition(m: ReadModel, candidate: EntityPayload): EntityPayload | null {
  for (const stg of m.staging) {
    if (stg.payload.staging_entity !== "DEMO_EVENT") continue;
    if (String(stg.payload.source_external_id ?? "") !== candidate.externalId) continue;
    const payloadText = nullIfBlank(stg.payload.normalized_payload);
    const staged = payloadText ? parseJson<any>(payloadText) : null;
    const editionId = staged ? nullIfBlank(staged.edition_id) : null;
    if (editionId) {
      const ep = findEdition(m, editionId);
      if (ep) return ep;
    }
  }
  const eventExternal = String(candidate.payload.event_id ?? "");
  const editions = m.editionsBySeries.get(eventExternal) ?? [];
  const dated = editions.filter((e) => nullIfBlank(e.payload.date_local));
  return dated.length > 0 ? dated[dated.length - 1] : null;
}

function findEdition(m: ReadModel, editionExternalId: string): EntityPayload | null {
  for (const e of m.editions) if (e.externalId === editionExternalId) return e;
  return null;
}

function buildDemoCandidateDetail(m: ReadModel, ep: EntityPayload): any {
  const base = buildDemoCandidate(ep);
  const eventExternal = String(ep.payload.event_id ?? "");
  const seriesEp = m.byExternal.series.get(eventExternal) ?? null;
  const editionEp = demoCandidateEdition(m, ep);
  const organizerExternal = seriesEp ? nullIfBlank(seriesEp.payload.organizer_org_id) : null;
  const orgEp = organizerExternal ? m.byExternal.org.get(organizerExternal) ?? null : null;
  const venueExternal = editionEp ? nullIfBlank(editionEp.payload.venue_id) : null;
  const venueEp = venueExternal ? m.byExternal.venue.get(venueExternal) ?? null : null;
  const pricing = editionEp ? (m.pricingByEdition.get(editionEp.externalId) ?? []).map(buildPriceObservation) : [];
  return {
    ...base,
    event: seriesEp ? buildSeriesSummary(m, seriesEp) : null,
    edition: editionEp ? buildEditionSummary(m, editionEp) : null,
    organization: orgEp ? buildOrganizationSummary(m, orgEp) : null,
    venue: venueEp ? buildVenueSummary(m, venueEp) : null,
    pricing,
    // Clearly-fictional mock tiers are permitted ONLY for previewable
    // (PRIVATE_PREVIEW_ONLY + READY) candidates with no sourced pricing.
    mock_tiers_allowed: base.demo_status === "READY" && base.demo_scope === "PRIVATE_PREVIEW_ONLY" && pricing.length === 0,
  };
}

/* ================================================================== */
/* Overview (the commercial-intelligence dashboard payload)             */
/* ================================================================== */

function buildOverview(m: ReadModel): any {
  const evidence = { verified_facts: 0, observations: 0, legacy_observations: 0 };
  for (const ep of [...m.series, ...m.orgs, ...m.editions, ...m.venues]) {
    if (ep.payload.evidence_class === "VERIFIED_FACT") evidence.verified_facts += 1;
    else if (ep.payload.evidence_class === "LEGACY_OBSERVATION") evidence.legacy_observations += 1;
    else if (ep.payload.evidence_class === "OBSERVATION") evidence.observations += 1;
  }

  const marketMap = new Map<string, { country: string; market_scope: ClientMarketScope; series: number; editions: number }>();
  for (const s of m.series) {
    const country = nullIfBlank(s.payload.country) ?? "";
    const scope = toClientMarket(s.payload.market_scope);
    const key = `${country}|${scope}`;
    const rec = marketMap.get(key) ?? { country, market_scope: scope, series: 0, editions: 0 };
    rec.series += 1;
    marketMap.set(key, rec);
  }
  for (const e of m.editions) {
    const country = nullIfBlank(e.payload.country) ?? "";
    const scope = toClientMarket(e.payload.market_scope);
    const key = `${country}|${scope}`;
    const rec = marketMap.get(key) ?? { country, market_scope: scope, series: 0, editions: 0 };
    rec.editions += 1;
    marketMap.set(key, rec);
  }
  const markets = [...marketMap.values()].sort((a, b) => b.series + b.editions - (a.series + a.editions));

  const upcoming = m.editions
    .filter((e) => e.payload.status !== "HISTORICAL" && nullIfBlank(e.payload.date_local) && toClientPrecision(e.payload.date_precision))
    .sort((a, b) => String(a.payload.date_local).localeCompare(String(b.payload.date_local)))
    .slice(0, 8)
    .map((e) => {
      const seriesEp = m.byExternal.series.get(String(e.payload.event_id ?? ""));
      return {
        external_id: e.externalId,
        series_name: seriesEp ? nullIfBlank(seriesEp.payload.name) ?? "" : "",
        edition_label: nullIfBlank(e.payload.edition_label) ?? "",
        date_local: String(e.payload.date_local),
        date_precision: toClientPrecision(e.payload.date_precision) ?? "DAY",
        city: nullIfBlank(e.payload.city),
        country: nullIfBlank(e.payload.country) ?? "",
        timezone: nullIfBlank(e.payload.timezone),
        status: nullIfBlank(e.payload.status) ?? "",
      };
    });

  const incomplete = m.editions
    .map((e) => {
      const gaps: string[] = [];
      if (!nullIfBlank(e.payload.date_local)) gaps.push("MISSING_DATE");
      if (!nullIfBlank(e.payload.venue_id)) gaps.push("MISSING_VENUE");
      const hasPricing =
        (m.pricingByEdition.get(e.externalId)?.length ?? 0) > 0 ||
        (m.pricingByEvent.get(String(e.payload.event_id ?? ""))?.length ?? 0) > 0;
      if (!hasPricing) gaps.push("MISSING_PRICING");
      const seriesEp = m.byExternal.series.get(String(e.payload.event_id ?? ""));
      return {
        external_id: e.externalId,
        series_name: seriesEp ? nullIfBlank(seriesEp.payload.name) ?? "" : "",
        edition_label: nullIfBlank(e.payload.edition_label) ?? "",
        gaps,
      };
    })
    .filter((e) => e.gaps.length > 0)
    .sort((a, b) => b.gaps.length - a.gaps.length || a.edition_label.localeCompare(b.edition_label))
    .slice(0, 8);

  const outreachRecords = buildAllOutreach(m);
  const outreachProgress = LEAD_STAGES.map((stage) => ({
    stage,
    count: outreachRecords.filter((r) => r.stage === stage).length,
  }));

  const rights = buildAssetRights(m);
  const rightsUnproven = rights.filter((r) => r.rights_status === "UNPROVEN" || r.rights_status === "RESTRICTED");
  const prospective = m.editions.filter((e) => e.payload.status === "CONFIRMED" || e.payload.status === "PROVISIONAL");
  const quarantinedRows = (db
    .query("SELECT COALESCE(SUM(rows_quarantined),0) AS c FROM catalog_import_runs WHERE source_system IS NOT NULL")
    .get() as any).c as number;
  const unsupportedMarket =
    m.demo.filter((d) => d.payload.demo_status === "UNSUPPORTED_MARKET").length +
    countQuarantineReason("MARKET_UNSUPPORTED");
  const authorizationBlockers = [
    {
      kind: "RIGHTS_UNPROVEN",
      subject: "asset rights without a recorded basis",
      external_id: rightsUnproven[0]?.subject_id ?? null,
      detail: rightsUnproven.length > 0
        ? `${rightsUnproven.length} asset-right record(s) are unproven or restricted — no artwork may be published`
        : "no unproven asset rights recorded",
      count: rightsUnproven.length,
    },
    {
      kind: "AUTHORIZATION_MISSING",
      subject: "prospective editions without organizer authorization",
      external_id: prospective[0]?.externalId ?? null,
      detail: `${prospective.length} confirmed/provisional edition(s) have no event_authorizations record — nothing may be published`,
      count: prospective.length,
    },
    {
      kind: "QUARANTINED_ROWS",
      subject: "quarantined import rows",
      external_id: null,
      detail: `${quarantinedRows} row(s) quarantined across import runs (reason codes surfaced per row)`,
      count: quarantinedRows,
    },
    {
      kind: "UNSUPPORTED_MARKET",
      subject: "records outside the market matrix",
      external_id: null,
      detail: `${unsupportedMarket} record(s) outside the operational + research market matrix`,
      count: unsupportedMarket,
    },
  ].filter((b) => b.count > 0);

  const recentRuns = (db
    .query("SELECT * FROM catalog_import_runs WHERE source_system IS NOT NULL ORDER BY started_at DESC LIMIT 5")
    .all() as any[])
    .map(toClientRun)
    .filter(Boolean);

  return {
    totals: {
      organizations: m.orgs.length,
      series: m.series.length,
      editions: m.editions.length,
      venues: m.venues.length,
      contacts: m.contacts.length,
      price_observations: m.pricing.length,
      outreach_records: outreachRecords.length,
      demo_candidates: m.demo.length,
      ocr_queue: m.ocr.length,
      sources: m.sources.length,
      research_tasks: m.research.length,
    },
    evidence,
    markets,
    upcoming_observations: upcoming,
    incomplete_editions: incomplete,
    outreach_progress: outreachProgress,
    authorization_blockers: authorizationBlockers,
    recent_imports: recentRuns,
  };
}

function countQuarantineReason(reason: string): number {
  const rows = db
    .query(
      `SELECT validation_reasons_json FROM catalog_import_rows r
         JOIN catalog_import_runs ru ON ru.id = r.run_id
        WHERE ru.source_system IS NOT NULL AND r.disposition = 'QUARANTINED'`,
    )
    .all() as any[];
  let n = 0;
  for (const r of rows) {
    const reasons = parseJson<string[]>(r.validation_reasons_json) ?? [];
    if (reasons.includes(reason)) n += 1;
  }
  return n;
}

/* ================================================================== */
/* Import run reads                                                     */
/* ================================================================== */

function getSpecRun(runId: string): any | null {
  const run = db.query("SELECT * FROM catalog_import_runs WHERE id = ?").get(runId) as any;
  return run && run.source_system ? run : null;
}

function buildWarningSummary(runId: string): any[] {
  const rows = db
    .query("SELECT external_id, source_tab, row_index, validation_status, validation_reasons_json FROM catalog_import_rows WHERE run_id = ?")
    .all(runId) as any[];
  const byCode = new Map<string, { code: string; count: number; example: string | null }>();
  for (const r of rows) {
    if (r.validation_status === "VALID") continue;
    const reasons = parseJson<string[]>(r.validation_reasons_json) ?? [];
    for (const code of reasons) {
      const rec = byCode.get(code) ?? {
        code,
        count: 0,
        example: nullIfBlank(r.external_id) ?? `${r.source_tab}#${r.row_index}`,
      };
      rec.count += 1;
      byCode.set(code, rec);
    }
  }
  return [...byCode.values()].sort((a, b) => b.count - a.count);
}

/* ================================================================== */
/* The routes (registered patterns EXACTLY match auth.ts REQUIRED_ROLE) */
/* ================================================================== */

export const CATALOG_ROUTES: CatalogRoute[] = [
  /* ---- reads (staff floor; RBAC enforced by fetch()'s guard) ---- */

  route("GET", "/api/catalog/overview", () => json(buildOverview(loadReadModel()))),

  route("GET", "/api/catalog/organizations", ({ url }) => {
    const m = loadReadModel();
    const query = url.searchParams.get("query")?.toLowerCase();
    const sector = url.searchParams.get("sector");
    const market = url.searchParams.get("market");
    const stage = url.searchParams.get("stage");
    let items = m.orgs.map((e) => buildOrganizationSummary(m, e));
    if (query) {
      items = items.filter((o) =>
        `${o.name} ${o.legal_name ?? ""} ${o.city ?? ""} ${o.country}`.toLowerCase().includes(query));
    }
    if (sector) items = items.filter((o) => o.sector === sector);
    if (market) items = items.filter((o) => o.market_scope === market);
    if (stage) items = items.filter((o) => o.lead_stage === stage);
    items.sort((a, b) => a.name.localeCompare(b.name) || a.external_id.localeCompare(b.external_id));
    return json({ organizations: items });
  }),

  route("GET", "/api/catalog/organizations/:id", ({ params }) => {
    const m = loadReadModel();
    const ep = m.byExternal.org.get(params.id);
    if (!ep) return err("NOT_FOUND", `organization ${params.id} not found`, 404);
    const summary = buildOrganizationSummary(m, ep);
    const aliasOf = nullIfBlank(ep.payload.alias_of);
    const aliases = m.orgs
      .filter((o) => String(o.payload.alias_of ?? "") === ep.externalId || (aliasOf && o.externalId === ep.externalId))
      .map((o) => ({
        external_id: o.externalId,
        name: nullIfBlank(o.payload.name) ?? "",
        alias_of: nullIfBlank(o.payload.alias_of),
      }));
    const orgSeries = m.seriesByOrganizer.get(ep.externalId) ?? [];
    const seriesIds = new Set(orgSeries.map((s) => s.externalId));
    const orgEditions = m.editions.filter((e) => seriesIds.has(String(e.payload.event_id ?? "")));
    const outreachRecords = buildAllOutreach(m).filter((r) => r.org_id === ep.externalId);
    const sourceIds = new Set<string>([String(ep.payload.source_id ?? "")]);
    for (const c of m.contactsByOrg.get(ep.externalId) ?? []) sourceIds.add(String(c.payload.source_id ?? ""));
    for (const s of orgSeries) sourceIds.add(String(s.payload.source_id ?? ""));
    for (const o of m.outreachObserved) {
      if (String(o.payload.org_id ?? "") === ep.externalId) sourceIds.add(String(o.payload.source_id ?? ""));
    }
    for (const e of orgEditions) sourceIds.add(String(e.payload.source_id ?? ""));
    sourceIds.delete("");
    const sources = m.sources.filter((s) => sourceIds.has(s.externalId)).map(buildSourceRecord);
    const seriesExternals = new Set(orgSeries.map((s) => s.externalId));
    const rights = buildAssetRights(m).filter(
      (r) => r.subject_id === ep.externalId || seriesExternals.has(String(r.subject_id)),
    );
    const demoCandidates = m.demo
      .filter((d) => seriesExternals.has(String(d.payload.event_id ?? "")))
      .map(buildDemoCandidate);
    return json({
      organization: summary,
      aliases,
      sources,
      contacts: (m.contactsByOrg.get(ep.externalId) ?? []).map((c) => ({
        external_id: c.externalId,
        org_id: String(c.payload.org_id ?? ""),
        contact_point: nullIfBlank(c.payload.contact_point) ?? "",
        role: nullIfBlank(c.payload.role),
        public_email: nullIfBlank(c.payload.public_email),
        public_phone: nullIfBlank(c.payload.public_phone),
        evidence: nullIfBlank(c.payload.evidence) ?? "",
        source_id: nullIfBlank(c.payload.source_id) ?? "",
        notes: nullIfBlank(c.payload.notes),
      })),
      events: orgSeries.map((s) => buildSeriesSummary(m, s)),
      editions: orgEditions.map((e) => buildEditionSummary(m, e)),
      outreach: outreachRecords,
      next_action: outreachRecords.find((r) => r.next_action)?.next_action ?? null,
      rights,
      authorizations: [],
      demo_candidates: demoCandidates,
    });
  }),

  route("GET", "/api/catalog/series", ({ url }) => {
    const m = loadReadModel();
    const query = url.searchParams.get("query")?.toLowerCase();
    const market = url.searchParams.get("market");
    let items = m.series.map((e) => buildSeriesSummary(m, e));
    if (query) {
      items = items.filter((s) => `${s.name} ${s.city ?? ""} ${s.country} ${s.organizer_name ?? ""}`.toLowerCase().includes(query));
    }
    if (market) items = items.filter((s) => s.market_scope === market);
    items.sort((a, b) => a.name.localeCompare(b.name) || a.external_id.localeCompare(b.external_id));
    return json({ series: items });
  }),

  route("GET", "/api/catalog/series/:id", ({ params }) => {
    const m = loadReadModel();
    const ep = m.byExternal.series.get(params.id);
    if (!ep) return err("NOT_FOUND", `series ${params.id} not found`, 404);
    return json(buildSeriesDetail(m, ep));
  }),

  route("GET", "/api/catalog/editions", ({ url }) => {
    const m = loadReadModel();
    const status = url.searchParams.get("status");
    const market = url.searchParams.get("market");
    const seriesId = url.searchParams.get("seriesId");
    const query = url.searchParams.get("query")?.toLowerCase();
    let items = m.editions.map((e) => buildEditionSummary(m, e));
    if (status) items = items.filter((e) => e.status === status);
    if (market) items = items.filter((e) => e.market_scope === market);
    if (seriesId) items = items.filter((e) => e.series_id === seriesId);
    if (query) {
      items = items.filter((e) =>
        `${e.edition_label} ${e.series_name} ${e.city ?? ""} ${e.country} ${e.venue_name ?? ""}`.toLowerCase().includes(query));
    }
    items.sort((a, b) => {
      const ka = String(a.date_local ?? "9999-99-99");
      const kb = String(b.date_local ?? "9999-99-99");
      if (ka !== kb) return kb.localeCompare(ka); // newest first, undated last
      return a.external_id.localeCompare(b.external_id);
    });
    return json({ editions: items });
  }),

  route("GET", "/api/catalog/venues", ({ url }) => {
    const m = loadReadModel();
    const query = url.searchParams.get("query")?.toLowerCase();
    const city = url.searchParams.get("city");
    const country = url.searchParams.get("country");
    let items = m.venues.map((e) => buildVenueSummary(m, e));
    if (query) {
      items = items.filter((v) => `${v.name} ${v.city ?? ""} ${v.country}`.toLowerCase().includes(query));
    }
    if (city) items = items.filter((v) => v.city === city);
    if (country) items = items.filter((v) => v.country === country);
    items.sort((a, b) => a.name.localeCompare(b.name) || a.external_id.localeCompare(b.external_id));
    return json({ venues: items });
  }),

  route("GET", "/api/catalog/venues/:id", ({ params }) => {
    const m = loadReadModel();
    const ep = m.byExternal.venue.get(params.id);
    if (!ep) return err("NOT_FOUND", `venue ${params.id} not found`, 404);
    return json(buildVenueDetail(m, ep));
  }),

  /* ---- import & reconciliation surfaces ---- */

  route("GET", "/api/catalog/imports", () => {
    const runs = (db
      .query("SELECT * FROM catalog_import_runs WHERE source_system IS NOT NULL ORDER BY started_at DESC")
      .all() as any[])
      .map(toClientRun)
      .filter(Boolean);
    return json({ runs });
  }),

  route("GET", "/api/catalog/imports/:id", ({ params }) => {
    const run = getSpecRun(params.id);
    if (!run) return err("NOT_FOUND", `import run ${params.id} not found`, 404);
    return json({ run: toClientRun(run), warning_summary: buildWarningSummary(params.id) });
  }),

  route("GET", "/api/catalog/imports/:id/rows", ({ params, url }) => {
    const run = getSpecRun(params.id);
    if (!run) return err("NOT_FOUND", `import run ${params.id} not found`, 404);
    const dispositionParam = url.searchParams.get("disposition");
    const statusParam = url.searchParams.get("status");
    let rows = (db
      .query("SELECT * FROM catalog_import_rows WHERE run_id = ? ORDER BY row_index")
      .all(params.id) as any[])
      .map(toClientRow)
      .filter(Boolean);
    // Filters arrive in the client vocabulary (PENDING/ACCEPT/LINK/DUPLICATE_ROW/
    // QUARANTINE/CONFLICT · VALID/WARN/INVALID); "ALL" means no filter.
    if (dispositionParam && dispositionParam !== "ALL") {
      rows = rows.filter((r: any) => r.disposition === dispositionParam);
    }
    if (statusParam && statusParam !== "ALL") {
      rows = rows.filter((r: any) => r.validation_status === statusParam);
    }
    return json({ rows });
  }),

  route("POST", "/api/catalog/imports/preview", ({ body, user }) => {
    const format = String(body?.format ?? "");
    const filename = String(body?.filename ?? "");
    if (format !== "xlsx" && format !== "csv") {
      return err("BAD_REQUEST", "format must be 'xlsx' or 'csv'", 400);
    }
    if (!filename) return err("BAD_REQUEST", "filename is required", 400);
    let bytes: Uint8Array;
    let text: string | undefined;
    if (format === "xlsx") {
      const b64 = typeof body?.contentBase64 === "string" ? body.contentBase64 : "";
      if (!b64) return err("BAD_REQUEST", "contentBase64 is required for xlsx previews", 400);
      const buf = Buffer.from(b64, "base64");
      if (buf.length === 0) return err("BAD_REQUEST", "contentBase64 decoded to zero bytes", 400);
      bytes = new Uint8Array(buf);
    } else {
      const csv = typeof body?.contentText === "string" ? body.contentText : "";
      if (!csv.trim()) return err("BAD_REQUEST", "contentText is required for csv previews", 400);
      text = csv;
      bytes = new Uint8Array(Buffer.from(csv, "utf8"));
    }
    try {
      const result = runPreviewPipeline({
        format,
        filename,
        sourceSystem: "admin-upload",
        sourceLabel: null,
        requestedBy: user ? (user.email || user.name || null) : null,
        bytes,
        text,
      });
      const clientRun = toClientRun(result.run);
      if (!clientRun) return err("PREVIEW_FAILED", "preview run could not be persisted", 500);
      return json(clientRun, result.created ? 201 : 200);
    } catch (e: any) {
      // R4-LR02 D3 (no raw exceptions in responses): the raw message stays
      // in the server log only; the client gets a bounded, actionable error.
      console.error(`[catalog] intake parse failed: ${e?.message ?? String(e)}`);
      return err("PREVIEW_FAILED", "the file could not be processed. Check the template, sheet names and row limits, then try again", 400);
    }
  }),

  route("POST", "/api/catalog/imports/:id/accept", ({ params, body, user }) => {
    const reviewer = nullIfBlank(body?.reviewer) ?? (user ? (user.email || user.name || "admin") : "admin");
    const outcome = runAcceptPipeline(params.id, reviewer);
    if (!outcome.ok) return err(outcome.code ?? "ACCEPT_FAILED", outcome.message ?? "accept failed", outcome.code === "NOT_FOUND" ? 404 : 409);
    const clientRun = toClientRun(outcome.run);
    if (!clientRun) return err("ACCEPT_FAILED", "run could not be serialized after accept", 500);
    return json({ run: clientRun });
  }),

  route("POST", "/api/catalog/imports/:id/reconcile", ({ params }) => {
    const outcome = runReconcilePipeline(params.id);
    if (!outcome.ok) return err(outcome.code ?? "RECONCILE_FAILED", outcome.message ?? "reconcile failed", outcome.code === "NOT_FOUND" ? 404 : 409);
    const clientRun = toClientRun(outcome.run);
    if (!clientRun) return err("RECONCILE_FAILED", "run could not be serialized after reconcile", 500);
    return json({ run: clientRun });
  }),

  /* ---- evidence, sources, OCR and research queue ---- */

  route("GET", "/api/catalog/ocr", () => {
    const m = loadReadModel();
    return json({ items: m.ocr.map(buildOcrItem) });
  }),

  route("GET", "/api/catalog/sources", () => {
    const m = loadReadModel();
    const items = m.sources.map(buildSourceRecord);
    items.sort((a, b) => a.source_name.localeCompare(b.source_name) || a.external_id.localeCompare(b.external_id));
    return json({ sources: items });
  }),

  route("GET", "/api/catalog/research-queue", () => {
    const m = loadReadModel();
    return json({ items: m.research.map(buildResearchItem) });
  }),

  /* ---- outreach (staff-writable; honest statuses) ---- */

  route("GET", "/api/catalog/outreach", ({ url }) => {
    const m = loadReadModel();
    const orgId = url.searchParams.get("orgId");
    let records = buildAllOutreach(m);
    if (orgId) records = records.filter((r) => r.org_id === orgId);
    return json({ records });
  }),

  route("POST", "/api/catalog/outreach", ({ body, user }) => {
    if (!user) return err("UNAUTHORIZED", "authentication required", 401);
    const orgId = nullIfBlank(body?.orgId);
    const stage = nullIfBlank(body?.stage);
    const status = nullIfBlank(body?.status);
    const summary = nullIfBlank(body?.summary);
    const nextAction = nullIfBlank(body?.nextAction);
    if (!orgId) return err("BAD_REQUEST", "orgId is required", 400);
    if (!stage || !LEAD_STAGES.includes(stage)) {
      return err("BAD_REQUEST", `stage must be one of ${LEAD_STAGES.join("/")}`, 400);
    }
    if (!status || !OUTREACH_STATUSES.includes(status)) {
      return err("BAD_REQUEST", `status must be one of ${OUTREACH_STATUSES.join("/")}`, 400);
    }
    if (!summary) return err("BAD_REQUEST", "summary is required", 400);
    const outcome = logStaffOutreach({
      orgExternalId: orgId,
      stage,
      status,
      summary,
      nextAction,
      owner: user.email || user.name || user.id,
    });
    if (!outcome.ok) return err(outcome.code ?? "OUTREACH_FAILED", outcome.message ?? "outreach log failed", 404);
    const record = outcome.record;
    const refExternal = db
      .query("SELECT external_id FROM external_refs WHERE entity_type = 'crm_outreach' AND entity_id = ? LIMIT 1")
      .get(record.id) as any;
    return json({
      record: buildStaffOutreach({
        ...record,
        ref_external_id: refExternal?.external_id ?? null,
        org_external_id: record.org_external_id,
        org_name: record.org_name,
      }),
    }, 201);
  }),

  /* ---- rights ---- */

  route("GET", "/api/catalog/rights", () => json({ rights: buildAssetRights(loadReadModel()) })),

  /* ---- demo candidates (private preview only; Agent G renders these) ---- */

  route("GET", "/api/catalog/demo/candidates", () => {
    const m = loadReadModel();
    const candidates = m.demo.map(buildDemoCandidate);
    candidates.sort((a, b) => a.candidate_title.localeCompare(b.candidate_title) || a.external_id.localeCompare(b.external_id));
    return json({ candidates });
  }),

  route("GET", "/api/catalog/demo/candidates/:id", ({ params }) => {
    const m = loadReadModel();
    const ep = m.demo.find((d) => d.externalId === params.id);
    if (!ep) return err("NOT_FOUND", `demo candidate ${params.id} not found`, 404);
    return json(buildDemoCandidateDetail(m, ep));
  }),

  /* ---- R3 expansion reads (TH-DISCOVERY-RELEVANCE-MAP-01 §3.3/§9) ----
   * Direct registry-table reads over the seven new research tables. Staff
   * floor via auth.ts; nothing here reaches commerce or public surfaces. */

  route("GET", "/api/catalog/talent", ({ url }) => {
    const kind = url.searchParams.get("kind");
    const q = url.searchParams.get("query")?.toLowerCase();
    let rows = db.query("SELECT * FROM catalog_talent ORDER BY name").all() as any[];
    if (kind) rows = rows.filter((r) => r.talent_kind === kind);
    if (q) rows = rows.filter((r) => `${r.name ?? ""} ${r.genre ?? ""}`.toLowerCase().includes(q));
    return json({
      talent: rows.map((r) => ({
        id: r.id, external_id: r.external_id, name: r.name, talent_kind: r.talent_kind,
        country: r.country, base_city: r.base_city, market_scope: r.market_scope, genre: r.genre,
        website: r.website, evidence_class: r.evidence_class, notes: r.notes,
      })),
      total: rows.length,
    });
  }),

  route("GET", "/api/catalog/talent/:id", ({ params }) => {
    const r = db.query("SELECT * FROM catalog_talent WHERE external_id = ? OR id = ?").get(params.id, params.id) as any;
    if (!r) return err("NOT_FOUND", `talent ${params.id} not found`, 404);
    const appearances = db.query("SELECT * FROM catalog_talent_appearances WHERE talent_id = ?").all(r.external_id) as any[];
    const showDates = db.query("SELECT * FROM catalog_show_dates_research WHERE talent_id = ?").all(r.external_id) as any[];
    return json({
      id: r.id, external_id: r.external_id, name: r.name, talent_kind: r.talent_kind,
      country: r.country, base_city: r.base_city, market_scope: r.market_scope, genre: r.genre,
      management_org_id: r.management_org_id, website: r.website, evidence_class: r.evidence_class,
      notes: r.notes, extras: parseJson(r.extras_json) ?? {},
      appearances: appearances.map((a) => ({ external_id: a.external_id, event_id: a.event_id, edition_id: a.edition_id, role: a.role })),
      researched_show_dates: showDates.map((s) => ({ external_id: s.external_id, date_local: s.date_local, status: s.status, city: s.city })),
    });
  }),

  route("GET", "/api/catalog/show-dates", ({ url }) => {
    const eventId = url.searchParams.get("event_id");
    const talentId = url.searchParams.get("talent_id");
    const status = url.searchParams.get("status");
    let rows = db.query("SELECT * FROM catalog_show_dates_research ORDER BY date_local").all() as any[];
    if (eventId) rows = rows.filter((r) => r.event_id === eventId);
    if (talentId) rows = rows.filter((r) => r.talent_id === talentId);
    if (status) rows = rows.filter((r) => r.status === status);
    return json({
      show_dates: rows.map((r) => ({
        external_id: r.external_id, event_id: r.event_id, talent_id: r.talent_id,
        date_local: r.date_local, date_precision: r.date_precision, status: r.status,
        venue_hint: r.venue_hint, city: r.city, country: r.country,
        source_url: r.source_url, evidence_class: r.evidence_class, notes: r.notes,
      })),
      total: rows.length,
    });
  }),

  route("GET", "/api/catalog/appearances", ({ url }) => {
    const talentId = url.searchParams.get("talent_id");
    const eventId = url.searchParams.get("event_id");
    let rows = db.query("SELECT * FROM catalog_talent_appearances").all() as any[];
    if (talentId) rows = rows.filter((r) => r.talent_id === talentId);
    if (eventId) rows = rows.filter((r) => r.event_id === eventId);
    return json({
      appearances: rows.map((r) => ({
        external_id: r.external_id, talent_id: r.talent_id, event_id: r.event_id,
        edition_id: r.edition_id, role: r.role, evidence_class: r.evidence_class, notes: r.notes,
      })),
      total: rows.length,
    });
  }),

  route("GET", "/api/catalog/genre-expansion", () => {
    const rows = db.query("SELECT * FROM catalog_genre_expansion").all() as any[];
    return json({
      proposals: rows.map((r) => ({
        external_id: r.external_id, proposed_genre: r.proposed_genre, parent_category: r.parent_category,
        keywords: r.keywords, rationale: r.rationale, status: r.status,
      })),
      total: rows.length,
    });
  }),

  route("GET", "/api/catalog/approach-demos", ({ url }) => {
    const priority = url.searchParams.get("priority");
    let rows = db.query("SELECT * FROM catalog_approach_demos").all() as any[];
    if (priority) rows = rows.filter((r) => r.priority === priority);
    const order = { P1: 0, P2: 1, P3: 2 } as Record<string, number>;
    rows.sort((a, b) => (order[a.priority ?? "P3"] ?? 3) - (order[b.priority ?? "P3"] ?? 3));
    return json({
      candidates: rows.map((r) => ({
        external_id: r.external_id, event_id: r.event_id, org_id: r.org_id, talent_id: r.talent_id,
        candidate_title: r.candidate_title, priority: r.priority, demo_scope: r.demo_scope,
        asset_requirements: r.asset_requirements, authorization_status: r.authorization_status, notes: r.notes,
      })),
      total: rows.length,
    });
  }),

  route("GET", "/api/catalog/risk-log", ({ url }) => {
    const severity = url.searchParams.get("severity");
    let rows = db.query("SELECT * FROM catalog_research_risk_log").all() as any[];
    if (severity) rows = rows.filter((r) => r.severity === severity);
    const order = { HIGH: 0, MEDIUM: 1, LOW: 2 } as Record<string, number>;
    rows.sort((a, b) => (order[a.severity ?? "LOW"] ?? 3) - (order[b.severity ?? "LOW"] ?? 3));
    return json({
      risks: rows.map((r) => ({
        external_id: r.external_id, risk_area: r.risk_area, subject_ref: r.subject_ref,
        severity: r.severity, status: r.status, opened_at: r.opened_at,
        mitigation: r.mitigation, owner: r.owner, notes: r.notes,
      })),
      total: rows.length,
    });
  }),

  route("GET", "/api/catalog/audience-evidence", ({ url }) => {
    const eventId = url.searchParams.get("event_id");
    let rows = db.query("SELECT * FROM catalog_audience_evidence").all() as any[];
    if (eventId) rows = rows.filter((r) => r.event_id === eventId);
    return json({
      evidence: rows.map((r) => ({
        external_id: r.external_id, event_id: r.event_id, talent_id: r.talent_id, org_id: r.org_id,
        kind: r.kind, value_observed: r.value_observed, unit: r.unit, observed_at: r.observed_at,
        source_url: r.source_url, evidence_class: r.evidence_class, notes: r.notes,
      })),
      total: rows.length,
    });
  }),

  /* ---- R3 §9.1: the client-acquisition pipeline (evidence-derived, staff
   * floor). The §9.1 status is COMPUTED from what the data evidences —
   * lead_stage, recorded outreach and organizer authorizations — with NO
   * automatic promotion: CONTACTED requires a logged outreach row, and
   * SIGNED_CLIENT requires a recorded GRANTED authorization. Prospects are
   * never clients by assertion (acceptance T20's research side). ---- */
  route("GET", "/api/catalog/prospect-pipeline", ({ url }) => {
    const market = url.searchParams.get("market");
    const orgs = db.query("SELECT * FROM crm_organizations ORDER BY name").all() as any[];
    const outreachByOrg = new Map<string, any[]>();
    for (const r of db.query("SELECT * FROM crm_outreach ORDER BY occurred_at").all() as any[]) {
      outreachByOrg.set(r.org_id, [...(outreachByOrg.get(r.org_id) ?? []), r]);
    }
    const authzByOrg = new Map<string, any[]>();
    for (const r of db.query("SELECT * FROM event_authorizations").all() as any[]) {
      if (r.org_id) authzByOrg.set(r.org_id, [...(authzByOrg.get(r.org_id) ?? []), r]);
    }
    const seriesByOrgExt = new Map<string, number>();
    for (const r of db.query("SELECT organizer_org_id FROM event_series").all() as any[]) {
      if (r.organizer_org_id) seriesByOrgExt.set(r.organizer_org_id, (seriesByOrgExt.get(r.organizer_org_id) ?? 0) + 1);
    }

    const PIPELINE_STATUSES = [
      "RESEARCHED_PROSPECT", "VERIFIED_PUBLIC_IDENTITY", "CONTACTED", "QUALIFIED",
      "AUTHORIZATION_PENDING", "SIGNED_CLIENT",
    ] as const;

    const pipeline = orgs
      .filter((o) => (market ? o.country === market : true))
      .map((o) => {
        const outreach = outreachByOrg.get(o.id) ?? [];
        const authz = authzByOrg.get(o.id) ?? [];
        const contacted = outreach.some((r) => ["CONTACTED", "RESPONDED", "BOUNCED"].includes(r.status ?? ""));
        const responded = outreach.some((r) => r.status === "RESPONDED");
        const granted = authz.some((a) => a.decision === "GRANTED");
        const pendingAuthz = authz.some((a) => a.decision === "PENDING");
        let status: (typeof PIPELINE_STATUSES)[number];
        if (granted) status = "SIGNED_CLIENT";
        else if (pendingAuthz || (contacted && (o.lead_stage ?? "").toUpperCase() === "QUALIFIED")) status = "AUTHORIZATION_PENDING";
        else if (responded || (o.lead_stage ?? "").toUpperCase() === "QUALIFIED") status = "QUALIFIED";
        else if (contacted) status = "CONTACTED";
        else if ((o.verified ?? 0) === 1 || (o.lead_stage ?? "") !== "" ) status = "VERIFIED_PUBLIC_IDENTITY";
        else status = "RESEARCHED_PROSPECT";
        return {
          org_id: o.id,
          external_id: o.external_id,
          name: o.name,
          sector: o.sector,
          country: o.country,
          city: o.city,
          priority: o.priority,
          series_count: seriesByOrgExt.get(o.id) ?? 0,
          pipeline_status: status,
          evidence: {
            verified_identity: (o.verified ?? 0) === 1,
            outreach_records: outreach.length,
            last_outreach_status: outreach[outreach.length - 1]?.status ?? null,
            authorization_records: authz.length,
            authorization_decisions: authz.map((a) => a.decision),
          },
        };
      });

    const byStatus: Record<string, number> = {};
    for (const p of pipeline) byStatus[p.pipeline_status] = (byStatus[p.pipeline_status] ?? 0) + 1;
    return json({
      pipeline,
      total: pipeline.length,
      by_status: byStatus,
      statuses: PIPELINE_STATUSES,
      rules: {
        promotion: "evidence-only — CONTACTED requires a logged outreach row; SIGNED_CLIENT requires a recorded GRANTED authorization. No status is ever promoted automatically.",
        outreach_sent: false,
      },
    });
  }),
];

/** Tiny registration helper so route entries read like index.ts's route(). */
function route(method: "GET" | "POST", path: string, handler: (ctx: Ctx) => Response): CatalogRoute {
  return { method, path, handler };
}

/* ================================================================== */
/* Fixture bootstrap (idempotent; must NEVER crash the engine)          */
/* ================================================================== */

// (reload marker: this comment exists so a content save re-triggers the
//  module evaluation that runs ensureFixtureBootstrap via index.ts)

const FIXTURE_FILENAME = "catalog-fixture-r2.xlsx";
const FIXTURE_SOURCE_SYSTEM = "fixture-r2";
const FIXTURE_SOURCE_LABEL = "directive-derived demonstration fixture (r2)";
const BOOTSTRAP_ACTOR = "engine-bootstrap";

function resolveFixturePath(): string | null {
  const candidates = [
    `fixtures/${FIXTURE_FILENAME}`, // engine CWD (mini-services/engine-core)
    fileURLToPath(new URL(`../../fixtures/${FIXTURE_FILENAME}`, import.meta.url)),
  ];
  for (const c of candidates) {
    try {
      if (existsSync(c)) return c;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

/**
 * Idempotent boot-time import of the directive-derived demonstration
 * fixture: when no fixture-r2 run has been ACCEPTED (or RECONCILED), the
 * full preview → accept pipeline runs once so the BOH workspace has honest
 * data out of the box. A fresh engine DB re-imports; an existing accepted
 * run makes this a no-op (also across every `bun --hot` reload). Failures
 * are logged and swallowed — a bootstrap problem must never take the
 * engine down.
 */
export function ensureFixtureBootstrap(): void {
  try {
    const done = db
      .query("SELECT id FROM catalog_import_runs WHERE source_system = ? AND status IN ('ACCEPTED','RECONCILED') LIMIT 1")
      .get(FIXTURE_SOURCE_SYSTEM) as any;
    if (done) return;
    const path = resolveFixturePath();
    if (!path) {
      console.warn(`[catalog] bootstrap skipped — ${FIXTURE_FILENAME} not found (engine continues without fixture data)`);
      return;
    }
    const bytes = new Uint8Array(readFileSync(path));
    const preview = runPreviewPipeline({
      format: "xlsx",
      filename: FIXTURE_FILENAME,
      sourceSystem: FIXTURE_SOURCE_SYSTEM,
      sourceLabel: FIXTURE_SOURCE_LABEL,
      requestedBy: BOOTSTRAP_ACTOR,
      bytes,
    });
    const outcome = runAcceptPipeline(preview.run.id, BOOTSTRAP_ACTOR);
    if (!outcome.ok) {
      console.warn(`[catalog] fixture bootstrap accept failed: ${outcome.code} — ${outcome.message}`);
      return;
    }
    const counts = countDispositions(preview.run.id);
    console.log(
      `[catalog] fixture bootstrap: run ${preview.run.id} accepted — rows_read ${counts.rows_read}, ` +
        `accepted ${counts.accepted}, linked ${counts.linked}, duplicates ${counts.duplicates}, ` +
        `quarantined ${counts.quarantined}, conflicts ${counts.conflicts} (source ${FIXTURE_SOURCE_SYSTEM}; ` +
        `${preview.created ? "new run" : "existing snapshot run re-used"})`,
    );
  } catch (e: any) {
    console.error(`[catalog] fixture bootstrap FAILED (engine continues): ${e?.message ?? e}`);
  }
}
