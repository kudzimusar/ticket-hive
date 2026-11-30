/**
 * Catalogue API client — TH-CATALOG-INGEST-UX-01-LR01-R2 (Agent E, Task 2-c).
 *
 * CONTRACT-FIRST: the engine-side handlers for these routes do not exist yet
 * (Agent D implements them against this file). Every endpoint, path, query
 * parameter and response shape below IS the contract Agent D builds to and
 * Agent H tests against. Field names mirror Agent B's data contract
 * (platform/ops/research/catalog-ingest-data-contract-2026-11-26.md) —
 * external_id / source_id provenance, date_precision, IANA timezone, ISO
 * currency with integer minor units + minor_unit_exponent, market_scope,
 * lead_stage, honest import dispositions and demo eligibility statuses.
 *
 * Transport: browser calls go through the SAME same-origin engine proxy as
 * src/lib/engine.ts (engineFetch → /api/engine/* → engine server-to-server),
 * with the Bearer token from the same source (role demo tokens, or an
 * explicit session token supplied by the workspace host).
 *
 * Honesty rules baked into the type layer (directive §7.1/§7.4/§7.5):
 *  - price observations are SOURCE_OBSERVED, never offers
 *  - utc_derived is nullable and only set when fully determined
 *  - outreach records never imply contact the data does not evidence
 *  - ImportRow carries raw_json/normalized_json for reviewer diffing
 *  - all values render as plain text downstream (formula-injection-safe)
 */

import { engineFetch } from "@/lib/engine";
import type { Role } from "@/lib/engine";

/* ================================================================== */
/* Enums (Agent B's data contract — the allowed-value vocabulary)      */
/* ================================================================== */

export type CatalogRole = Extract<Role, "staff" | "admin">;

export type MarketScope = "OPERATIONAL_MARKET" | "RESEARCH_ONLY";
export type EvidenceClass = "VERIFIED_FACT" | "OBSERVATION" | "LEGACY_OBSERVATION";
export type DatePrecision = "DAY" | "MONTH" | "YEAR";

export type Sector =
  | "music" | "festival" | "sports" | "exhibition" | "awards" | "gala";

export type OrgType =
  | "PROMOTER" | "FOUNDATION" | "ASSOCIATION"
  | "GOVERNING_BODY" | "LEAGUE_BODY" | "VENUE_OPERATOR";

export type Priority = "HIGH" | "MEDIUM" | "LOW";
export type LeadStage = "NEW" | "RESEARCHING" | "UNCONTACTED" | "CONTACTED" | "QUALIFIED";

export type SeriesEntityType = "SERIES" | "BRAND" | "LEAGUE";
export type SeriesStatus = "ACTIVE" | "DISCONTINUED";
export type SeriesDateStatus = "DATED" | "RECURRING" | "UNDATED_FUTURE" | "MISSING";

export type EditionStatus = "HISTORICAL" | "CONFIRMED" | "PROVISIONAL" | "UNCONFIRMED";

export type VenueType =
  | "STADIUM" | "GROUND" | "ARENA" | "HALL" | "OPEN_AIR"
  | "CONVENTION_CENTRE" | "EXHIBITION_PARK" | "BALLROOM";

export type ImportFormat = "xlsx" | "csv";
export type ImportRunStatus = "PREVIEWED" | "ACCEPTED" | "RECONCILED" | "ROLLED_BACK" | "FAILED";
export type ImportRowDisposition = "PENDING" | "ACCEPT" | "LINK" | "DUPLICATE_ROW" | "QUARANTINE" | "CONFLICT";
export type ImportRowValidation = "VALID" | "WARN" | "INVALID";

export type OcrQueueStatus = "QUEUED" | "FAILED" | "EXTRACTED_PENDING_REVIEW";
export type OcrArtifactType = "POSTER" | "FLYER" | "BROCHURE";

export type SourceType =
  | "OFFICIAL_SITE" | "NEWS" | "SOCIAL" | "PUBLIC_DIRECTORY"
  | "PRIMARY_EMAIL" | "ARCHIVE";
export type SourceReliability = "HIGH" | "MEDIUM" | "LOW";

export type ResearchStatus = "OPEN" | "IN_PROGRESS" | "BLOCKED" | "DONE";

export type OutreachChannel = "EMAIL" | "WHATSAPP" | "PHONE" | "IN_PERSON" | "NONE";
export type OutreachStatus = "UNCONTACTED" | "CONTACTED" | "RESPONDED" | "BOUNCED";

export type RightsStatus = "UNPROVEN" | "PERMITTED" | "RESTRICTED";
export type AuthorizationStatus = "NONE" | "REQUESTED" | "RECEIVED" | "VERIFIED";

export type DemoStatus =
  | "READY" | "INCOMPLETE" | "RIGHTS_RESTRICTED"
  | "HISTORICAL_ONLY" | "UNSUPPORTED_MARKET" | "DEFERRED";

export type PriceObservationType = "SOURCE_OBSERVED" | "AUTHORIZED_OFFER";
export type PriceBasis = "ADVANCE" | "DOOR" | "VIP" | "TABLE" | "UNSPECIFIED";

/* ================================================================== */
/* Shared shapes                                                       */
/* ================================================================== */

/** Provenance envelope carried by every catalogue record (directive §7.3). */
export interface Provenance {
  /** Workbook-stable external identity, preserved verbatim (EVT-/ORG-/EDT-/…). */
  external_id: string;
  /** Where the row came from: "google-workbook" (owner export) | "admin-upload". */
  source_system: string;
  /** SRC- reference of the evidence source behind this record. */
  source_id: string;
  /** Optional upstream URL, scheme-validated at import. */
  source_url?: string | null;
  /** Import run that produced this row (null for pre-existing rows). */
  import_run_id?: string | null;
  /** Evidence class — VERIFIED_FACT may drive entities; OBSERVATION never claims confirmation. */
  evidence_class: EvidenceClass;
  /** Reviewer who last accepted this record, when accepted. */
  reviewer?: string | null;
  reviewed_at?: string | null;
}

/** Observed pricing — a fact about the past, never an offer (§7.4). */
export interface PriceObservation {
  external_id: string; // PRC-
  edition_id: string | null;
  event_id: string; // EVT- lineage
  tier_label: string;
  observation_type: PriceObservationType;
  /** ISO-4217 alpha-3, uppercase. */
  currency: string;
  /** Looked up from the ISO-4217 table (2 for USD/ZAR, 3 for KWD, 0 for JPY) — never guessed. */
  minor_unit_exponent: number;
  /** Integer minor units (amount_min ≤ amount_max when max present). */
  amount_min: number;
  amount_max: number | null;
  price_basis: PriceBasis | null;
  observed_at: string | null;
  observed_at_precision: DatePrecision | null;
  source_id: string;
  notes?: string | null;
}

export interface ContactObservation {
  external_id: string; // CON-
  org_id: string;
  contact_point: string;
  role: string | null;
  /** Published office/role channel only — personal-pattern data is quarantined upstream. */
  public_email: string | null;
  public_phone: string | null;
  evidence: "PUBLISHED_OFFICIAL" | "PUBLIC_DIRECTORY";
  source_id: string;
  notes?: string | null;
}

export interface SourceRecord {
  external_id: string; // SRC-
  source_name: string;
  source_type: SourceType;
  url: string;
  publisher: string | null;
  accessed_at: string;
  reliability: SourceReliability;
  /** What may be reused. Empty/null = no rights recorded (a displayed limitation, never a default image). */
  rights_note: string | null;
  notes?: string | null;
}

export interface AssetRight {
  id: string;
  subject_type: "SERIES" | "EDITION" | "ORG" | "VENUE";
  subject_id: string;
  subject_label: string;
  asset_kind: string; // POSTER | LOGO | PHOTOGRAPH | MEDIA | …
  rights_status: RightsStatus;
  evidence: string | null;
  expires_at: string | null;
  source_id: string | null;
}

export interface EventAuthorization {
  id: string;
  edition_id: string | null;
  series_id: string | null;
  org_id: string | null;
  org_name?: string | null;
  scope: string;
  status: AuthorizationStatus;
  granted_at: string | null;
  evidence: string | null;
  granted_by: string | null;
}

/* ================================================================== */
/* Entities                                                            */
/* ================================================================== */

export interface OrganizationSummary {
  external_id: string; // ORG-
  name: string;
  legal_name: string | null;
  org_type: OrgType;
  sector: Sector;
  city: string | null;
  country: string; // ISO-3166 alpha-2
  market_scope: MarketScope;
  priority: Priority;
  lead_stage: LeadStage;
  evidence_class: EvidenceClass;
  source_system: string;
  source_id: string;
  series_count: number;
  contact_count: number;
  outreach_count: number;
  /** Explicit relationship to a qualified corporate client (clients table) — null when none. */
  linked_client_id: string | null;
  linked_client_name: string | null;
  demo_candidate_count: number;
  notes?: string | null;
}

export interface OrganizationProfile {
  organization: OrganizationSummary;
  aliases: { external_id: string; name: string; alias_of: string | null }[];
  sources: SourceRecord[];
  contacts: ContactObservation[];
  events: SeriesSummary[];
  editions: EditionSummary[];
  outreach: OutreachRecord[];
  next_action: string | null;
  rights: AssetRight[];
  authorizations: EventAuthorization[];
  demo_candidates: DemoCandidate[];
}

export interface SeriesSummary {
  external_id: string; // EVT-
  name: string;
  entity_type: SeriesEntityType;
  sector: Sector;
  city: string | null;
  country: string;
  market_scope: MarketScope;
  date_status: SeriesDateStatus;
  status: SeriesStatus;
  organizer_org_id: string | null;
  organizer_name: string | null;
  edition_count: number;
  historical_editions: number;
  prospective_editions: number;
  evidence_class: EvidenceClass;
  source_system: string;
  source_id: string;
}

export interface SeriesDetail extends SeriesSummary {
  description: string | null;
  timezone: string | null;
  primary_currency: string | null;
  date_local: string | null;
  date_precision: DatePrecision | null;
  source_url: string | null;
  series_parent_id: string | null;
  editions: EditionSummary[];
  organizer: OrganizationSummary | null;
  price_observations: PriceObservation[];
  notes: string | null;
  /** Advisory validation codes (e.g. MISSING_DATE, UNDATED_FUTURE_SERIES). */
  validation_reasons: string[];
}

export interface EditionSummary {
  external_id: string; // EDT-
  series_id: string; // EVT-
  series_name: string;
  edition_label: string;
  date_local: string | null;
  date_precision: DatePrecision | null;
  time_local: string | null; // HH:MM 24h, observed only
  end_date_local: string | null;
  timezone: string | null; // IANA tz-database name
  /** Derived UTC instant — null unless date_precision=DAY + time observed + tz validated. */
  utc_derived: string | null;
  city: string | null;
  country: string;
  market_scope: MarketScope;
  /** Readiness state — historical vs prospective is a classification, never an assumption. */
  status: EditionStatus;
  venue_id: string | null;
  venue_name: string | null;
  capacity_observed: number | null;
  price_observations: PriceObservation[];
  evidence_class: EvidenceClass;
  source_system: string;
  source_id: string;
  source_url?: string | null;
  validation_reasons: string[];
}

export interface VenueSummary {
  external_id: string; // VEN-
  name: string;
  venue_type: VenueType;
  city: string | null;
  country: string;
  timezone: string | null;
  capacity_observed: number | null;
  /** True when the location evidence is a verified fact (2+ sources / official). */
  verified: boolean;
  evidence_class: EvidenceClass;
  source_system: string;
  source_id: string;
  edition_count: number;
}

export interface VenueDetail extends VenueSummary {
  address_observed: string | null;
  source_url: string | null;
  notes: string | null;
  editions: EditionSummary[];
  /** Advisory conflicts observed between sources (e.g. differing capacities). */
  validation_reasons: string[];
}

/* ================================================================== */
/* Import / reconciliation                                             */
/* ================================================================== */

export interface ImportRunCounters {
  rows_read: number;
  accepted: number;
  linked: number;
  quarantined: number;
  duplicates: number;
  conflicts: number;
  warned: number;
}

export interface ImportRun {
  id: string; // uuid
  source_system: string; // "google-workbook" | "admin-upload"
  filename: string;
  file_sha256: string;
  format: ImportFormat;
  status: ImportRunStatus;
  started_by: string | null;
  started_at: string;
  completed_at: string | null;
  counters: ImportRunCounters;
  /** Per-tab row manifest parsed from the file (tab name → row count). */
  tab_manifest: { tab: string; rows: number }[];
  warnings: string[];
  error: string | null;
}

export interface ImportRunDetail {
  run: ImportRun;
  /** Aggregated warning codes for the reviewer pass. */
  warning_summary: { code: string; count: number; example: string | null }[];
}

export interface ImportRow {
  id: string;
  run_id: string;
  /** Original workbook tab name (CSV path: the leading `tab` column). */
  tab: string;
  row_index: number;
  external_id: string | null;
  /** Target registry entity, e.g. "catalog_org" | "catalog_edition" | "catalog_venue". */
  entity_type: string;
  /** One-reconciliation-pass classification (Agent B §5). */
  disposition: ImportRowDisposition;
  /** Row-level validation outcome. */
  validation_status: ImportRowValidation;
  /** Machine-readable reason codes (MISSING_EXTERNAL_ID, INVALID_CURRENCY, ALIAS_REVIEW, …). */
  validation_reasons: string[];
  /** Verbatim source cells (neutralized for formula injection) — reviewer sees the raw truth. */
  raw_json: Record<string, string> | null;
  /** Normalized payload after the deterministic transform pass. */
  normalized_json: Record<string, unknown> | null;
  content_hash: string;
  /** Surrogate key in the staging registry once linked, else null. */
  linked_entity_id: string | null;
  reviewer: string | null;
  reviewed_at: string | null;
}

/* ================================================================== */
/* OCR / research queue                                                */
/* ================================================================== */

export interface OcrItem {
  external_id: string; // OCR-
  artifact_filename: string;
  artifact_type: OcrArtifactType;
  event_ref: string | null;
  queue_status: OcrQueueStatus;
  queued_at: string;
  extraction_error: string | null;
  /** Extraction confidence label — untrusted until staff review. */
  confidence: string | null;
  source_id: string;
  notes?: string | null;
}

export interface ResearchItem {
  external_id: string; // RSQ-
  topic: string;
  target_ref: string | null;
  priority: Priority;
  status: ResearchStatus;
  opened_at: string;
  blocked_reason: string | null;
  owner: string | null;
  notes?: string | null;
}

/* ================================================================== */
/* Outreach (staff-only business development)                          */
/* ================================================================== */

export interface OutreachRecord {
  external_id: string; // OUT-
  org_id: string | null;
  org_name: string | null;
  event_id: string | null;
  channel: OutreachChannel | null;
  /** Pipeline stage of the organization at the time of the record. */
  stage: LeadStage;
  /** Honest status — UNCONTACTED unless an outreach row evidences contact. */
  status: OutreachStatus;
  /** What happened (or what was planned) — plain text, never a contact claim the data lacks. */
  summary: string | null;
  last_activity_at: string | null;
  next_action: string | null;
  owner: string | null;
  source_system: string;
  source_id: string;
  notes?: string | null;
}

export interface OutreachLogInput {
  orgId: string;
  stage: LeadStage;
  status: OutreachStatus;
  summary: string;
  nextAction?: string | null;
}

/* ================================================================== */
/* Demo candidates (private preview only — Agent G consumes these)     */
/* ================================================================== */

export interface DemoCandidate {
  external_id: string; // DEM-
  event_id: string; // EVT-
  candidate_title: string;
  demo_status: DemoStatus;
  /** Mandatory reason — the UI shows it verbatim. */
  status_reason: string;
  /** Constant: private preview only; no public listing, no sale. */
  demo_scope: "PRIVATE_PREVIEW_ONLY";
  prepared_at: string;
  source_id: string;
  notes?: string | null;
}

export interface DemoCandidateDetail extends DemoCandidate {
  event: SeriesSummary | null;
  edition: EditionSummary | null;
  organization: OrganizationSummary | null;
  venue: VenueSummary | null;
  pricing: PriceObservation[];
  /** True when unpriced candidates may show clearly fictional mock tiers. */
  mock_tiers_allowed: boolean;
}

/* ================================================================== */
/* Overview (the commercial intelligence dashboard payload)            */
/* ================================================================== */

export interface CatalogOverviewTotals {
  organizations: number;
  series: number;
  editions: number;
  venues: number;
  contacts: number;
  price_observations: number;
  outreach_records: number;
  demo_candidates: number;
  ocr_queue: number;
  sources: number;
  research_tasks: number;
}

export interface CatalogOverview {
  totals: CatalogOverviewTotals;
  /** Evidence quality split across staged records. */
  evidence: { verified_facts: number; observations: number; legacy_observations: number };
  /** Market spread (series/edition counts by country + scope). */
  markets: {
    country: string;
    market_scope: MarketScope;
    series: number;
    editions: number;
  }[];
  /** Next prospective candidate observations, soonest first (research rows, never on-sale claims). */
  upcoming_observations: {
    external_id: string;
    series_name: string;
    edition_label: string;
    date_local: string;
    date_precision: DatePrecision;
    city: string | null;
    country: string;
    timezone: string | null;
    status: EditionStatus;
  }[];
  /** Editions missing observed render/decision inputs — gaps surfaced, never inferred. */
  incomplete_editions: {
    external_id: string;
    series_name: string;
    edition_label: string;
    gaps: string[];
  }[];
  /** Outreach progress by honest lead stage. */
  outreach_progress: { stage: LeadStage; count: number }[];
  /** Authorization blockers before anything may be published (counts, not claims). */
  authorization_blockers: {
    kind: string; // RIGHTS_UNPROVEN | AUTHORIZATION_MISSING | QUARANTINED_ROWS | UNSUPPORTED_MARKET | …
    subject: string;
    external_id: string | null;
    detail: string;
    count: number;
  }[];
  /** Most recent import runs (preview/accept state at a glance). */
  recent_imports: ImportRun[];
}

/* ================================================================== */
/* Query params                                                        */
/* ================================================================== */

export interface OrganizationQuery {
  query?: string;
  sector?: string;
  market?: string;
  stage?: string;
}

export interface SeriesQuery {
  query?: string;
  market?: string;
}

export interface EditionQuery {
  status?: string;
  market?: string;
  seriesId?: string;
  query?: string;
}

export interface VenueQuery {
  query?: string;
  city?: string;
  country?: string;
}

export interface ImportRowQuery {
  disposition?: ImportRowDisposition | "ALL";
  status?: ImportRowValidation | "ALL";
}

export interface ImportPreviewInput {
  format: ImportFormat;
  filename: string;
  /** Base64 of the raw .xlsx (required for xlsx). */
  contentBase64?: string;
  /** Raw text of the CSV (required for csv). */
  contentText?: string;
}

/* ================================================================== */
/* Event drafts (TH-WORKSHEET-EVENTS-01-R4)                            */
/* ================================================================== */

export type DraftState =
  | "DRAFT_CREATED" | "UNDER_REVIEW" | "CHANGES_REQUESTED"
  | "APPROVED" | "REJECTED" | "PUBLISHED";

export type DraftSourceKind = "SUBMISSION" | "CATALOG_EDITION";

export type DraftRowDisposition =
  | "DRAFT_CREATED" | "DUPLICATE_SLUG" | "ALREADY_CONVERTED"
  | "CONFLICT_CONTENT" | "ROW_INVALID" | "RIGHTS_NOT_CONFIRMED"
  | "MARKET_UNSUPPORTED" | "RESEARCH_ONLY_BLOCKED"
  | "AUTHORIZATION_REQUIRED" | "ORGANIZER_NOT_LINKED" | "NO_CONFIRMED_DATE";

export interface EventDraftRowOutcome {
  source_row: string;
  title: string | null;
  disposition: DraftRowDisposition;
  reasons: string[];
  draft_id?: string;
  slug?: string;
  existing_event_id?: string;
}

export interface EventDraftConversion {
  ok: boolean;
  source: { kind: DraftSourceKind; ref: string } | null;
  outcomes: EventDraftRowOutcome[];
  created: number;
  skipped: number;
  flagged: number;
  invalid: number;
}

export interface EventDraftSummary {
  event_id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: string;
  market: string;
  venue: string;
  starts_at: string;
  organizer: string;
  currency: string;
  publication_status: string;
  admission_kind: string | null;
  timezone_iana: string | null;
  series_external_id: string | null;
  date_precision: string | null;
  draft_state: DraftState;
  source_kind: DraftSourceKind;
  source_ref: string;
  source_run: string | null;
  organizer_org_id: string | null;
  organizer_name: string | null;
  submitter_email: string | null;
  unresolved: string[];
  revision: number;
  market_approved: boolean;
  decided_by: string | null;
  decided_at: string | null;
  published_by: string | null;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  tier_count: number;
  tiers: { name: string; price_minor: number; remaining: number; per_order_limit: number }[];
}

export interface EventDraftDetail {
  event: {
    id: string; slug: string; title: string; category: string; city: string; country: string;
    market: string; venue: string; starts_at: string; organizer: string; currency: string;
    cover: string; description: string; publication_status: string; status: string;
    admission_kind: string | null; timezone_iana: string | null; date_precision: string | null;
    series_external_id: string | null;
  };
  draft: {
    state: DraftState; source_kind: DraftSourceKind; source_ref: string; source_run: string | null;
    source_row: Record<string, unknown> | null;
    organizer_org_id: string | null; organizer_name: string | null; submitter_email: string | null;
    series_external_id: string | null; venue_external_id: string | null;
    observed_pricing: unknown; venue_context: unknown;
    unresolved: string[];
    revision: number;
    corrections: { seq: number; at: string; actor: string; reason: string; field: string; previous: unknown; corrected: unknown; tier_id?: string; basis?: string; worksheet_value?: unknown }[];
    decided_by: string | null; decided_at: string | null; decision_notes: string | null;
    published_by: string | null; published_at: string | null;
    created_by: string | null; created_at: string | null;
  };
  tiers: { id: string; name: string; price_minor: number; remaining: number; capacity: number; per_order_limit: number }[];
  owner: { owner_id: string; owner_name: string; claimed_at: string } | null;
  external_refs: { source_system: string; external_id: string; content_hash: string; url: string | null }[];
  publication_audit: { action: string; from_state: string; to_state: string; actor: string; at: string; reason: string }[];
  submission: { id: string; reference: string; path: string; status: string; submitter_email: string; submitter_org: string | null; linked_org_id: string | null } | null;
  publication_gate: {
    ok: boolean;
    code: string | null;
    message: string | null;
    market_approved: boolean;
    authorization: AuthorizationRecord | null;
    checked: { subject_type: string; subject_id: string; outcome: string }[];
    unresolved: string[];
    publishable: boolean;
  };
}

/* ---- the independent authorization-evidence ledger (R4-LR01) ---- */

export interface AuthorizationRecord {
  id: string;
  subject_type: "event" | "edition" | "organization" | "market" | string;
  subject_id: string;
  org_id: string | null;
  decision: "GRANTED" | "DENIED" | "REVOKED" | "PENDING" | string;
  decided_by: string;
  decided_at: string;
  basis: string | null;
  rights_scope: string | null;
  expires_at: string | null;
  notes: string | null;
}

export interface RecordAuthorizationInput {
  subject_type: string;
  subject_id: string;
  decision: string;
  basis: string;
  rights_scope?: string | null;
  expires_at?: string | null;
  notes?: string | null;
}

/* ================================================================== */
/* The client                                                          */
/* ================================================================== */

export interface CatalogFetchOptions {
  /** Workspace role — defaults to "staff" (the read floor). */
  role?: CatalogRole;
  /** Explicit session token; when present it overrides the role demo token. */
  token?: string;
}

function opts(o?: CatalogFetchOptions): { role: Role; token?: string } {
  return { role: o?.role ?? "staff", token: o?.token };
}

/** Build a query string from defined params only.
 * Accepts a plain object (the exported *Query interfaces carry no index
 * signatures, so `Record<…>` would reject them at the call sites). */
function qs(params: object): string {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== "" && v !== "ALL",
  );
  if (entries.length === 0) return "";
  return `?${entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&")}`;
}

/**
 * The catalogue API surface. 22 endpoints; engine-side paths are
 * `/api/catalog/…` (browser-relative `/api/engine/catalog/…` after the
 * same-origin proxy rewrite engineFetch performs).
 */
export const catalogClient = {
  /* ---- read surfaces ------------------------------------------------ */

  /** GET /api/catalog/overview → CatalogOverview */
  async overview(o?: CatalogFetchOptions): Promise<CatalogOverview> {
    return engineFetch<CatalogOverview>("/api/catalog/overview", opts(o));
  },

  /** GET /api/catalog/organizations?query&sector&market&stage */
  async organizations(
    params: OrganizationQuery = {},
    o?: CatalogFetchOptions,
  ): Promise<{ organizations: OrganizationSummary[] }> {
    return engineFetch<{ organizations: OrganizationSummary[] }>(
      `/api/catalog/organizations${qs(params)}`,
      opts(o),
    );
  },

  /** GET /api/catalog/organizations/:id → OrganizationProfile */
  async organization(id: string, o?: CatalogFetchOptions): Promise<OrganizationProfile> {
    return engineFetch<OrganizationProfile>(
      `/api/catalog/organizations/${encodeURIComponent(id)}`,
      opts(o),
    );
  },

  /** GET /api/catalog/series?query&market */
  async series(
    params: SeriesQuery = {},
    o?: CatalogFetchOptions,
  ): Promise<{ series: SeriesSummary[] }> {
    return engineFetch<{ series: SeriesSummary[] }>(
      `/api/catalog/series${qs(params)}`,
      opts(o),
    );
  },

  /** GET /api/catalog/series/:id → SeriesDetail */
  async seriesDetail(id: string, o?: CatalogFetchOptions): Promise<SeriesDetail> {
    return engineFetch<SeriesDetail>(`/api/catalog/series/${encodeURIComponent(id)}`, opts(o));
  },

  /** GET /api/catalog/editions?status&market&seriesId&query */
  async editions(
    params: EditionQuery = {},
    o?: CatalogFetchOptions,
  ): Promise<{ editions: EditionSummary[] }> {
    return engineFetch<{ editions: EditionSummary[] }>(
      `/api/catalog/editions${qs(params)}`,
      opts(o),
    );
  },

  /** GET /api/catalog/venues?query&city&country */
  async venues(
    params: VenueQuery = {},
    o?: CatalogFetchOptions,
  ): Promise<{ venues: VenueSummary[] }> {
    return engineFetch<{ venues: VenueSummary[] }>(`/api/catalog/venues${qs(params)}`, opts(o));
  },

  /** GET /api/catalog/venues/:id → VenueDetail */
  async venue(id: string, o?: CatalogFetchOptions): Promise<VenueDetail> {
    return engineFetch<VenueDetail>(`/api/catalog/venues/${encodeURIComponent(id)}`, opts(o));
  },

  /* ---- import & reconciliation (admin actions enforced server-side) -- */

  /** GET /api/catalog/imports → { runs: ImportRun[] } */
  async imports(o?: CatalogFetchOptions): Promise<{ runs: ImportRun[] }> {
    return engineFetch<{ runs: ImportRun[] }>("/api/catalog/imports", opts(o));
  },

  /** POST /api/catalog/imports/preview { format, filename, contentBase64?, contentText? } → ImportRun */
  async previewImport(
    input: ImportPreviewInput,
    o?: CatalogFetchOptions,
  ): Promise<ImportRun> {
    return engineFetch<ImportRun>("/api/catalog/imports/preview", {
      ...opts(o),
      method: "POST",
      body: {
        format: input.format,
        filename: input.filename,
        contentBase64: input.contentBase64,
        contentText: input.contentText,
      },
    });
  },

  /** GET /api/catalog/imports/:runId → ImportRunDetail */
  async importRun(runId: string, o?: CatalogFetchOptions): Promise<ImportRunDetail> {
    return engineFetch<ImportRunDetail>(
      `/api/catalog/imports/${encodeURIComponent(runId)}`,
      opts(o),
    );
  },

  /** GET /api/catalog/imports/:runId/rows?disposition&status → { rows: ImportRow[] } */
  async importRows(
    runId: string,
    params: ImportRowQuery = {},
    o?: CatalogFetchOptions,
  ): Promise<{ rows: ImportRow[] }> {
    return engineFetch<{ rows: ImportRow[] }>(
      `/api/catalog/imports/${encodeURIComponent(runId)}/rows${qs({
        disposition: params.disposition,
        status: params.status,
      })}`,
      opts(o),
    );
  },

  /** POST /api/catalog/imports/:runId/accept { reviewer } → { run: ImportRun } (admin) */
  async acceptImport(
    runId: string,
    reviewer: string,
    o?: CatalogFetchOptions,
  ): Promise<{ run: ImportRun }> {
    return engineFetch<{ run: ImportRun }>(
      `/api/catalog/imports/${encodeURIComponent(runId)}/accept`,
      { ...opts(o), method: "POST", body: { reviewer } },
    );
  },

  /** POST /api/catalog/imports/:runId/reconcile → { run: ImportRun } (admin) */
  async reconcileImport(runId: string, o?: CatalogFetchOptions): Promise<{ run: ImportRun }> {
    return engineFetch<{ run: ImportRun }>(
      `/api/catalog/imports/${encodeURIComponent(runId)}/reconcile`,
      { ...opts(o), method: "POST", body: {} },
    );
  },

  /* ---- evidence, sources, OCR and research queue --------------------- */

  /** GET /api/catalog/ocr → { items: OcrItem[] } */
  async ocr(o?: CatalogFetchOptions): Promise<{ items: OcrItem[] }> {
    return engineFetch<{ items: OcrItem[] }>("/api/catalog/ocr", opts(o));
  },

  /** GET /api/catalog/sources → { sources: SourceRecord[] } */
  async sources(o?: CatalogFetchOptions): Promise<{ sources: SourceRecord[] }> {
    return engineFetch<{ sources: SourceRecord[] }>("/api/catalog/sources", opts(o));
  },

  /** GET /api/catalog/research-queue → { items: ResearchItem[] } */
  async researchQueue(o?: CatalogFetchOptions): Promise<{ items: ResearchItem[] }> {
    return engineFetch<{ items: ResearchItem[] }>("/api/catalog/research-queue", opts(o));
  },

  /* ---- outreach (staff-writable, honest statuses) -------------------- */

  /** GET /api/catalog/outreach?orgId → { records: OutreachRecord[] } */
  async outreach(orgId?: string, o?: CatalogFetchOptions): Promise<{ records: OutreachRecord[] }> {
    return engineFetch<{ records: OutreachRecord[] }>(
      `/api/catalog/outreach${qs({ orgId })}`,
      opts(o),
    );
  },

  /** POST /api/catalog/outreach { orgId, stage, status, summary, nextAction } → { record } */
  async logOutreach(
    input: OutreachLogInput,
    o?: CatalogFetchOptions,
  ): Promise<{ record: OutreachRecord }> {
    return engineFetch<{ record: OutreachRecord }>("/api/catalog/outreach", {
      ...opts(o),
      method: "POST",
      body: {
        orgId: input.orgId,
        stage: input.stage,
        status: input.status,
        summary: input.summary,
        nextAction: input.nextAction ?? null,
      },
    });
  },

  /* ---- rights                                                        */

  /** GET /api/catalog/rights → { rights: AssetRight[] } */
  async rights(o?: CatalogFetchOptions): Promise<{ rights: AssetRight[] }> {
    return engineFetch<{ rights: AssetRight[] }>("/api/catalog/rights", opts(o));
  },

  /* ---- demo candidates (read-only; Agent G renders the studio) ------- */

  /** GET /api/catalog/demo/candidates → { candidates: DemoCandidate[] } */
  async demoCandidates(o?: CatalogFetchOptions): Promise<{ candidates: DemoCandidate[] }> {
    return engineFetch<{ candidates: DemoCandidate[] }>(
      "/api/catalog/demo/candidates",
      opts(o),
    );
  },

  /** GET /api/catalog/demo/candidates/:id → DemoCandidateDetail */
  async demoCandidate(id: string, o?: CatalogFetchOptions): Promise<DemoCandidateDetail> {
    return engineFetch<DemoCandidateDetail>(
      `/api/catalog/demo/candidates/${encodeURIComponent(id)}`,
      opts(o),
    );
  },

  /* ---- event drafts (TH-WORKSHEET-EVENTS-01-R4) ---------------------- */

  /** GET /api/catalog/event-drafts?state&source_kind&q → { drafts, counts } */
  async eventDrafts(
    params: { state?: string; source_kind?: string; q?: string } = {},
    o?: CatalogFetchOptions,
  ): Promise<{ drafts: EventDraftSummary[]; counts: Record<string, number> }> {
    return engineFetch<{ drafts: EventDraftSummary[]; counts: Record<string, number> }>(
      `/api/catalog/event-drafts${qs(params)}`,
      opts(o),
    );
  },

  /** GET /api/catalog/event-drafts/:id → EventDraftDetail */
  async eventDraft(id: string, o?: CatalogFetchOptions): Promise<EventDraftDetail> {
    return engineFetch<EventDraftDetail>(
      `/api/catalog/event-drafts/${encodeURIComponent(id)}`,
      opts(o),
    );
  },

  /** POST /api/catalog/event-drafts/from-submission { submission_ref } → EventDraftConversion */
  async eventDraftsFromSubmission(
    submissionRef: string,
    o?: CatalogFetchOptions,
  ): Promise<EventDraftConversion> {
    return engineFetch<EventDraftConversion>("/api/catalog/event-drafts/from-submission", {
      ...opts(o),
      method: "POST",
      body: { submission_ref: submissionRef },
    });
  },

  /** POST /api/catalog/event-drafts/from-editions { edition_ids? , run_id? } → EventDraftConversion */
  async eventDraftsFromEditions(
    input: { edition_ids?: string[]; run_id?: string },
    o?: CatalogFetchOptions,
  ): Promise<EventDraftConversion> {
    return engineFetch<EventDraftConversion>("/api/catalog/event-drafts/from-editions", {
      ...opts(o),
      method: "POST",
      body: input,
    });
  },

  /** POST /api/catalog/event-drafts/:id/decision { decision, note? } */
  async eventDraftDecision(
    id: string,
    decision: "approve" | "request_changes" | "reject",
    note: string | undefined,
    o?: CatalogFetchOptions,
  ): Promise<{ ok: boolean; draft: EventDraftDetail }> {
    return engineFetch<{ ok: boolean; draft: EventDraftDetail }>(
      `/api/catalog/event-drafts/${encodeURIComponent(id)}/decision`,
      { ...opts(o), method: "POST", body: { decision, note } },
    );
  },

  /** POST /api/catalog/event-drafts/:id/publish (admin — release control) */
  async eventDraftPublish(
    id: string,
    o?: CatalogFetchOptions,
  ): Promise<{ ok: boolean; event: EventDraftDetail }> {
    return engineFetch<{ ok: boolean; event: EventDraftDetail }>(
      `/api/catalog/event-drafts/${encodeURIComponent(id)}/publish`,
      { ...opts(o), method: "POST", body: {} },
    );
  },

  /* ---- R4-LR02 A1/A2: the controlled correction & capacity pathway ---- */

  /** POST /api/catalog/event-drafts/:id/corrections (staff) — resolve
   * unresolved fields, edit tiers, record authorized capacity. Optimistic
   * concurrency via expected_revision; every batch records provenance. */
  async eventDraftCorrections(
    id: string,
    input: { expected_revision: number; corrections: { field: string; value: unknown; reason: string; tier_id?: string; basis?: string }[] },
    o?: CatalogFetchOptions,
  ): Promise<{ ok: boolean; draft: EventDraftDetail; applied: { field: string; previous: unknown; corrected: unknown }[] }> {
    return engineFetch<{ ok: boolean; draft: EventDraftDetail; applied: { field: string; previous: unknown; corrected: unknown }[] }>(
      `/api/catalog/event-drafts/${encodeURIComponent(id)}/corrections`,
      { ...opts(o), method: "POST", body: input },
    );
  },

  /** POST /api/catalog/event-drafts/:id/submit-for-review (staff) — move a
   * corrected draft (DRAFT_CREATED / CHANGES_REQUESTED / REJECTED) back to
   * UNDER_REVIEW. */
  async eventDraftSubmitForReview(
    id: string,
    o?: CatalogFetchOptions,
  ): Promise<{ ok: boolean; draft: EventDraftDetail }> {
    return engineFetch<{ ok: boolean; draft: EventDraftDetail }>(
      `/api/catalog/event-drafts/${encodeURIComponent(id)}/submit-for-review`,
      { ...opts(o), method: "POST", body: {} },
    );
  },

  /* ---- the independent authorization-evidence ledger (R4-LR01) ---- */

  /** GET /api/catalog/event-authorizations (staff) */
  async eventAuthorizations(
    filter: { subject_type?: string; subject_id?: string } = {},
    o?: CatalogFetchOptions,
  ): Promise<{ authorizations: AuthorizationRecord[]; wave1_publication_markets: string[] }> {
    return engineFetch<{ authorizations: AuthorizationRecord[]; wave1_publication_markets: string[] }>(
      `/api/catalog/event-authorizations${qs(filter)}`,
      opts(o),
    );
  },

  /** POST /api/catalog/event-authorizations (admin) — record the evidence
   * BEFORE approval/release; the gates later verify what this records. */
  async recordEventAuthorization(
    input: RecordAuthorizationInput,
    o?: CatalogFetchOptions,
  ): Promise<{ ok: boolean; record: AuthorizationRecord }> {
    return engineFetch<{ ok: boolean; record: AuthorizationRecord }>(
      "/api/catalog/event-authorizations",
      { ...opts(o), method: "POST", body: input },
    );
  },
};
