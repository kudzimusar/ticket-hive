/**
 * TicketHive engine-core — source-profile adapter for the REAL master
 * workbook. TH-CATALOG-INGEST-UX-01-LR02/LR03 §4 (real master worksheet
 * convergence).
 *
 * WHAT THIS IS: an explicit, documented, PURE translation layer that adapts
 * "TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2" (the
 * authenticated Google-Sheets export, 15 tabs, 923 data rows across the 12
 * data tabs; export sha256
 * 979c9dda4ddb80fdcfb1d40d8adc5866ff6bad0f9b367c8f68a1874167a577cb) to the
 * ingestion contract's field names and validation vocabulary, so the SAME
 * normalizeRow/planRows pipeline that handles the synthetic R2 fixture
 * handles the real workbook as a first-class source.
 *
 * WHY A PROFILE LAYER (and not a rewrite): the synthetic fixture and the
 * contract vocabulary stay untouched — every existing test and safeguard
 * keeps its meaning. The real workbook's OWN column names and value
 * vocabularies (P1/P2/P3, "Past date listed", "Uncontacted", …) are mapped
 * through ONE auditable table; unmapped values keep their original reason
 * codes (out-of-enum → the reviewer tier), never silent coercion.
 *
 * HONESTY RULES BAKED IN:
 *  - every translated value stamps the row with the advisory VOCAB_MAPPED
 *    (or EVIDENCE_MAPPED / ID_DERIVED / ID_NORMALIZED) so reviewers see
 *    the derivation;
 *  - IDs are NEVER invented where a natural key exists; keyless tabs
 *    (Contacts/Outreach/Research queue) get deterministic keys derived
 *    from their org reference or physical row, stamped ID_DERIVED;
 *  - the mapping is total: every real column either maps, or is
 *    intentionally left to raw_json (documented below);
 *  - the real workbook's gates are PRESERVED as data: publish_gate
 *    "Research only" never becomes an authorization; demo candidates stay
 *    private-preview-only with commerce blocked.
 *
 * Column destinations NOT mapped into the contract (kept verbatim in
 * raw_json by the store): Master events vertical/recurrence/incumbent_
 * ticketing/pitch_hypothesis/outreach_status/owner/next_action/follow_up_
 * date/social URLs/verified_capacity/attendance_observed/next_edition_plan/
 * artwork_rights/poster_url/last_contacted/authorization_ref; Organizations
 * official_contact_url/public_named_contact/role_of_named_contact/
 * suggested_decision_role/linked_event_count/social/crm_owner/last_contact/
 * next_action/authorization_ref (CRM-private, never surfaced publicly);
 * Editions admission; Engine staging slug/category/venue/currency/
 * tier_price_minor/tier_remaining; OCR raw_text/extracted_* fields.
 */
import type { RawRow } from "./intake";

export type SourceProfile = "SYNTHETIC_R2" | "MASTER_V2" | "MASTER_V2_EXPANDED";

/** Reserved cell keys the adapter stamps (consumed + stripped in
 * normalizeRow; they never reach payloads or content hashes). */
export const PROFILE_KEY = "__th_profile";
export const FLAGS_KEY = "__th_flags";

/* ------------------------------------------------------------------ */
/* Detection                                                           */
/* ------------------------------------------------------------------ */

/** The eight additional tabs of the expanded 2027 workbook (directive §3.3). */
export const EXPANSION_TABS: readonly string[] = [
  "Talent directory",
  "Show dates research",
  "Talent appearances",
  "Genre expansion",
  "Approach and demos",
  "Research & risk log",
  "EXPANSION GUIDE",
  "Audience evidence",
];

/**
 * Detect the source profile from the parsed rows. The R2 fixture's
 * Master-events rows carry the contract's own `external_id` + `name`
 * columns; the real workbook's carry `event_name` + `event_id`. The
 * EXPANDED 2027 workbook additionally carries any of the eight new tabs —
 * it is a VERSIONED EXPANSION of MASTER_V2 (same core tabs and ids), never
 * an independent database (directive §3.2 rule 1).
 */
export function detectSourceProfile(rows: RawRow[]): SourceProfile {
  let sawMasterTab = false;
  for (const r of rows) {
    if (EXPANSION_TABS.includes(r.tab)) return "MASTER_V2_EXPANDED";
    if (r.tab === "Master events") sawMasterTab = true;
  }
  for (const r of rows) {
    if (r.tab === "Master events") {
      if ("event_name" in r.cells && "event_id" in r.cells) return "MASTER_V2";
      return "SYNTHETIC_R2";
    }
  }
  return sawMasterTab ? "MASTER_V2" : "SYNTHETIC_R2";
}

/* ------------------------------------------------------------------ */
/* Vocabulary maps (real value → contract value)                       */
/* ------------------------------------------------------------------ */

const SERIES_DATE_STATUS: Record<string, string> = {
  "Past date listed": "DATED",
  "Upcoming listing": "DATED",
  "Current listing": "DATED",
  "Date unconfirmed": "UNDATED_FUTURE",
  "Historical closed": "MISSING",
};

const EDITION_STATUS: Record<string, string> = {
  "Past date listed": "HISTORICAL",
  "Upcoming listing": "CONFIRMED",
  "Current listing": "CONFIRMED",
  "Date unconfirmed": "UNCONFIRMED",
};

const MARKET_GATE: Record<string, string> = {
  "Supported country; confirm rails": "OPERATIONAL_MARKET",
  "Research only — market extension": "RESEARCH_ONLY",
};

const PRIORITY: Record<string, string> = { P1: "HIGH", P2: "MEDIUM", P3: "LOW" };

const LEAD_STATUS: Record<string, string> = {
  "Uncontacted": "UNCONTACTED",
  "Discovery only": "RESEARCHING",
  "Historical closed": "CLOSED",
};

const OUTREACH_STATUS: Record<string, string> = {
  "Uncontacted": "UNCONTACTED",
  "Discovery only": "UNCONTACTED", // research-stage, no contact made
  "Historical closed": "CLOSED",
};

const SECTOR: Record<string, string> = {
  "Expo": "exhibition",
  "Agricultural show": "agricultural_show",
};

const EVIDENCE_CLASS: Array<{ test: RegExp; value: string }> = [
  { test: /^official (web inspected|entry page inspected)/i, value: "VERIFIED_FACT" },
  { test: /^web inspected/i, value: "OBSERVATION" },
  { test: /^aggregator/i, value: "OBSERVATION" },
  { test: /^report-derived/i, value: "LEGACY_OBSERVATION" },
  { test: /^historical/i, value: "LEGACY_OBSERVATION" },
];

const OCR_QUEUE_STATUS: Record<string, string> = {
  "Find original flyer": "QUEUED",
};

const RESEARCH_STATUS: Record<string, string> = {
  "Open": "OPEN",
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const num = (externalId: string): string => {
  const m = /(\d+)\s*$/.exec(externalId.trim());
  return m ? m[1] : "";
};

const lower = (v: string | undefined): string | undefined =>
  v === undefined ? undefined : v.trim() === "" ? undefined : v.trim().toLowerCase();

/** Map a value through a vocabulary table; returns [mapped, translated?]. */
function vocab(table: Record<string, string>, raw: string | undefined): [string | undefined, boolean] {
  if (raw === undefined || raw.trim() === "") return [undefined, false];
  const hit = table[raw.trim()];
  return hit === undefined ? [undefined, false] : [hit, true];
}

function evidenceClassOf(raw: string | undefined): [string | undefined, boolean] {
  if (raw === undefined || raw.trim() === "") return [undefined, false];
  for (const { test, value } of EVIDENCE_CLASS) {
    if (test.test(raw.trim())) return [value, true];
  }
  return [undefined, false];
}

const basenameOf = (url: string | undefined): string | undefined => {
  if (!url || url.trim() === "") return undefined;
  const m = /([^/?#]+)[?#]?[^/]*$/.exec(url.trim());
  return m ? decodeURIComponent(m[1]) : url.trim();
};

/** Registry-ID normalization: the workbook's ED-/PR- prefixes become the
 * contract's EDT-/PRC- (deterministic, documented; the raw id stays in
 * raw_json). Source references use the workbook's mnemonics (R, ZITF, …)
 * and normalize to SRC-<mnemonic> so cross-tab linkage resolves. */
function normalizeRegistryId(raw: string | undefined, from: string[], to: string): string | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const v = raw.trim();
  for (const f of from) {
    if (v.startsWith(f + "-")) return to + v.slice(f.length);
  }
  return v.startsWith(to + "-") ? v : `${to}-${v}`;
}

/* ------------------------------------------------------------------ */
/* Per-tab adaptation                                                  */
/* ------------------------------------------------------------------ */

interface Adapted {
  cells: Record<string, string>;
  flags: Set<string>;
}

function move(cells: Record<string, string>, out: Record<string, string>, from: string, to: string): void {
  const v = cells[from];
  if (v !== undefined && v.trim() !== "") out[to] = v.trim();
}

function adaptMasterEvents(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  move(c, o, "event_id", "external_id");
  move(c, o, "event_name", "name");
  const sector = lower(c["suggested_engine_category"]);
  if (sector) o.sector = sector;
  move(c, o, "city", "city");
  move(c, o, "country_iso2", "country");
  move(c, o, "currency_iso", "primary_currency");
  move(c, o, "org_id", "organizer_org_id");
  const [mg, mgT] = vocab(MARKET_GATE, c["market_gate"]);
  if (mg) { o.market_scope = mg; if (mgT) a.flags.add("VOCAB_MAPPED"); }
  const [ds, dsT] = vocab(SERIES_DATE_STATUS, c["date_status"]);
  if (ds) { o.date_status = ds; if (dsT) a.flags.add("VOCAB_MAPPED"); }
  move(c, o, "listed_start_iso", "date_local");
  o.status = (c["date_status"] ?? "").trim() === "Historical closed" ? "DISCONTINUED" : "ACTIVE";
  move(c, o, "source_id", "source_id");
  move(c, o, "source_url", "source_url");
  const srcRef = normalizeRegistryId(c["source_id"], ["SRC"], "SRC");
  if (srcRef) o.source_id = srcRef;
  const [ev, evT] = evidenceClassOf(c["evidence_level"]);
  if (ev) { o.evidence_class = ev; if (evT) a.flags.add("EVIDENCE_MAPPED"); }
  move(c, o, "research_notes", "notes");
  Object.assign(c, o);
}

function adaptOrganizations(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  move(c, o, "org_id", "external_id");
  move(c, o, "organization", "name");
  move(c, o, "legal_entity_name", "legal_name");
  const rawSector = (c["sector"] ?? "").trim();
  if (rawSector) o.sector = SECTOR[rawSector] ?? rawSector.toLowerCase();
  move(c, o, "base_city_hint", "city");
  move(c, o, "country_iso2", "country");
  const [pr, prT] = vocab(PRIORITY, c["priority"]);
  if (pr) { o.priority = pr; if (prT) a.flags.add("VOCAB_MAPPED"); }
  const [ls, lsT] = vocab(LEAD_STATUS, c["lead_status"]);
  if (ls) { o.lead_stage = ls; if (lsT) a.flags.add("VOCAB_MAPPED"); }
  move(c, o, "website", "website");
  move(c, o, "notes", "notes");
  Object.assign(c, o);
}

function adaptEditions(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const ed = normalizeRegistryId(c["edition_id"], ["ED"], "EDT");
  if (ed) { o.external_id = ed; if (ed !== (c["edition_id"] ?? "").trim()) a.flags.add("ID_NORMALIZED"); }
  move(c, o, "event_id", "event_id");
  move(c, o, "start_date_iso", "date_local");
  move(c, o, "start_time", "time_local");
  move(c, o, "end_date_iso", "end_date_local");
  move(c, o, "timezone", "timezone");
  move(c, o, "venue_id", "venue_id");
  move(c, o, "city", "city");
  move(c, o, "country", "country");
  const [st, stT] = vocab(EDITION_STATUS, c["date_status"]);
  if (st) { o.status = st; if (stT) a.flags.add("VOCAB_MAPPED"); }
  move(c, o, "notes", "notes");
  Object.assign(c, o);
}

function adaptPricing(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const pr = normalizeRegistryId(c["price_id"], ["PR"], "PRC");
  if (pr) { o.external_id = pr; if (pr !== (c["price_id"] ?? "").trim()) a.flags.add("ID_NORMALIZED"); }
  move(c, o, "edition_id", "edition_id");
  move(c, o, "event_id", "event_id");
  move(c, o, "observation_or_tier", "tier_label");
  move(c, o, "currency", "currency");
  move(c, o, "min_or_face", "amount_min");
  move(c, o, "max_or_face", "amount_max");
  move(c, o, "edition_date", "observed_at");
  /* the workbook's `status` column is provenance about the observation —
   * it rides into notes verbatim (never dropped, never an enum). */
  const statusNote = (c["status"] ?? "").trim();
  const notes = (c["notes"] ?? "").trim();
  o.notes = [statusNote ? `observation status: ${statusNote}` : "", notes].filter(Boolean).join("; ") || "";
  Object.assign(c, o);
}

function adaptVenues(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  move(c, o, "venue_id", "external_id");
  move(c, o, "venue_name", "name");
  move(c, o, "city_hint", "city");
  move(c, o, "country", "country");
  move(c, o, "capacity", "capacity_observed");
  move(c, o, "address", "address_observed");
  move(c, o, "review_notes", "notes");
  Object.assign(c, o);
}

function adaptContacts(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const orgId = (c["org_id"] ?? "").trim();
  const n = num(orgId);
  if (n) { o.external_id = `CON-${n}`; a.flags.add("ID_DERIVED"); }
  move(c, o, "org_id", "org_id");
  move(c, o, "named_contact", "contact_point");
  move(c, o, "role", "role");
  move(c, o, "public_email", "public_email");
  move(c, o, "public_phone", "public_phone");
  move(c, o, "review", "notes");
  Object.assign(c, o);
}

function adaptOutreach(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const orgId = (c["org_id"] ?? "").trim();
  const n = num(orgId);
  if (n) { o.external_id = `OUT-${n}`; a.flags.add("ID_DERIVED"); }
  move(c, o, "org_id", "org_id");
  const [st, stT] = vocab(OUTREACH_STATUS, c["status"]);
  if (st) { o.status = st; if (stT) a.flags.add("VOCAB_MAPPED"); }
  move(c, o, "first_contact_date", "last_attempt_date");
  move(c, o, "next_action", "next_action");
  move(c, o, "owner", "owner");
  move(c, o, "relationship_note", "notes");
  Object.assign(c, o);
}

function adaptDemoCatalogue(a: Adapted, stagingByEvent: Map<string, { state: string; missing: string }>): void {
  const c = a.cells, o: Record<string, string> = {};
  const eventId = (c["event_id"] ?? "").trim();
  const n = num(eventId);
  if (n) { o.external_id = `DEM-${n}`; a.flags.add("ID_DERIVED"); }
  move(c, o, "event_id", "event_id");
  move(c, o, "title", "candidate_title");
  move(c, o, "observed_date", "prepared_at");
  /* demo_status derivation (documented, deterministic):
   *  1. market_gate research-only → UNSUPPORTED_MARKET;
   *  2. else Engine staging row for this event reports missing required
   *     fields → INCOMPLETE;
   *  3. else (unaffiliated, no authorization) → RIGHTS_RESTRICTED. */
  const gate = (c["market_gate"] ?? "").trim();
  const staging = stagingByEvent.get(eventId);
  let demoStatus: string;
  if (gate.startsWith("Research only")) demoStatus = "UNSUPPORTED_MARKET";
  else if (staging && staging.missing.trim() !== "") demoStatus = "INCOMPLETE";
  else demoStatus = "RIGHTS_RESTRICTED";
  o.demo_status = demoStatus;
  a.flags.add("VOCAB_MAPPED");
  const label = (c["label"] ?? "").trim();
  const checkout = (c["checkout"] ?? "").trim();
  o.status_reason = [label, checkout ? `checkout ${checkout}` : ""].filter(Boolean).join("; ");
  o.demo_scope = "PRIVATE_PREVIEW_ONLY"; // the system's only demo surface
  move(c, o, "source", "notes");
  Object.assign(c, o);
}

function adaptEngineStaging(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const eventId = (c["external_event_id"] ?? "").trim();
  const n = num(eventId);
  if (n) { o.external_id = `STG-${n}`; a.flags.add("ID_DERIVED"); }
  move(c, o, "external_event_id", "source_external_id");
  o.source_tab = "Demo catalogue";
  o.staging_entity = "DEMO_EVENT";
  o.visibility = "PRIVATE_DEMO";
  const state = (c["state"] ?? "").trim().toUpperCase();
  o.commerce_blocked = state === "BLOCKED" ? "TRUE" : state === "" ? "" : "FALSE";
  move(c, o, "starts_at", "staged_at");
  move(c, o, "missing_required_fields", "notes");
  Object.assign(c, o);
}

function adaptOcrIntake(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  move(c, o, "intake_id", "external_id");
  const poster = (c["poster_url"] ?? "").trim();
  const base = basenameOf(poster);
  if (base) { o.artifact_filename = base; o.artifact_type = "POSTER"; }
  move(c, o, "event_id", "event_ref");
  const [qs, qsT] = vocab(OCR_QUEUE_STATUS, c["review_status"]);
  if (qs) { o.queue_status = qs; if (qsT) a.flags.add("VOCAB_MAPPED"); }
  move(c, o, "discovered_on", "queued_at");
  move(c, o, "confidence", "confidence");
  Object.assign(c, o);
}

function adaptSources(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const sid = normalizeRegistryId(c["source_id"], ["SRC"], "SRC");
  if (sid) { o.external_id = sid; if (sid !== (c["source_id"] ?? "").trim()) a.flags.add("ID_NORMALIZED"); }
  move(c, o, "source_name", "source_name");
  move(c, o, "url_or_reference", "url");
  move(c, o, "reviewed_on", "accessed_at");
  move(c, o, "quality_or_provenance", "rights_note");
  Object.assign(c, o);
}

function adaptResearchQueue(a: Adapted, rowIndex: number): void {
  const c = a.cells, o: Record<string, string> = {};
  o.external_id = `RSQ-${String(rowIndex).padStart(3, "0")}`;
  a.flags.add("ID_DERIVED");
  move(c, o, "market / place", "topic");
  move(c, o, "discovery target / action", "target_ref");
  const [pr, prT] = vocab(PRIORITY, c["priority"]);
  if (pr) { o.priority = pr; if (prT) a.flags.add("VOCAB_MAPPED"); }
  const [st, stT] = vocab(RESEARCH_STATUS, c["status"]);
  if (st) { o.status = st; if (stT) a.flags.add("VOCAB_MAPPED"); }
  Object.assign(c, o);
}

function adaptDictionary(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  move(c, o, "field / group", "term");
  move(c, o, "meaning", "definition");
  move(c, o, "validation / ownership", "allowed_values");
  Object.assign(c, o);
}

function adaptReadMe(a: Adapted): void {
  const c = a.cells, o: Record<string, string> = {};
  const keys = Object.keys(c);
  if (keys.length >= 1) move(c, o, keys[0], "key");
  if (keys.length >= 2) move(c, o, keys[1], "value");
  Object.assign(c, o);
}

/* ------------------------------------------------------------------ */
/* R3 expansion-tab adaptation (directive §3.3)                        */
/* ------------------------------------------------------------------ */

/* The expanded workbook's new tabs carry no guaranteed explicit ID column,
 * so stable deterministic keys are DERIVED per tab from the row index
 * (documented ID_DERIVED stamps, exactly like the core tabs' Contacts/
 * Outreach/Research queue treatment). When a tab DOES carry its own id
 * column it is normalized to the tab's prefix and preferred verbatim. */
const EXPANSION_ID_PREFIX: Record<string, string> = {
  "Talent directory": "TAL",
  "Show dates research": "SDR",
  "Talent appearances": "TAP",
  "Genre expansion": "GEX",
  "Approach and demos": "APD",
  "Research & risk log": "RRL",
  "Audience evidence": "AUE",
};

const EXPANSION_ID_COLUMNS: Record<string, string[]> = {
  "Talent directory": ["talent_id", "id"],
  "Show dates research": ["show_date_id", "research_id", "id"],
  "Talent appearances": ["appearance_id", "id"],
  "Genre expansion": ["genre_id", "id"],
  "Approach and demos": ["approach_id", "id"],
  "Research & risk log": ["risk_id", "id"],
  "Audience evidence": ["evidence_id", "id"],
};

function adaptExpansionTab(a: Adapted, tab: string, rowIndex: number): void {
  const c = a.cells;
  const prefix = EXPANSION_ID_PREFIX[tab];
  if (!prefix) return; // EXPANSION GUIDE: documentation passthrough
  // prefer an explicit workbook id when present (normalized to the prefix)
  let explicit: string | null = null;
  for (const col of EXPANSION_ID_COLUMNS[tab] ?? []) {
    const v = (c[col] ?? "").trim();
    if (v !== "") { explicit = v; break; }
  }
  if (explicit !== null) {
    const norm = explicit.startsWith(prefix + "-") ? explicit : `${prefix}-${explicit.replace(/^[A-Za-z]+-/, "")}`;
    c.external_id = norm;
    if (norm !== explicit) a.flags.add("ID_NORMALIZED");
  } else {
    // deterministic derived key — stable across re-imports of the same file
    c.external_id = `${prefix}-${String(rowIndex).padStart(3, "0")}`;
    a.flags.add("ID_DERIVED");
  }
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

/**
 * Adapt parsed rows for their detected profile. SYNTHETIC_R2 rows pass
 * through untouched (the fixture already speaks the contract). MASTER_V2
 * and MASTER_V2_EXPANDED rows are rewritten per the mapping tables above
 * and stamped with the profile + advisory flags. PURE: no IO, no clock,
 * no DB. The expanded profile maps the SAME core-tab translations (it is a
 * versioned expansion of the master workbook) plus the eight new tabs'
 * derived ids — collision with an existing core id is impossible by prefix.
 */
export function adaptRowsForProfile(rows: RawRow[]): { rows: RawRow[]; profile: SourceProfile } {
  const profile = detectSourceProfile(rows);
  if (profile === "SYNTHETIC_R2") return { rows, profile };

  /* Pre-index Engine staging by event (for demo-status derivation). */
  const stagingByEvent = new Map<string, { state: string; missing: string }>();
  for (const r of rows) {
    if (r.tab === "Engine staging") {
      const ev = (r.cells["external_event_id"] ?? "").trim();
      if (ev) {
        stagingByEvent.set(ev, {
          state: (r.cells["state"] ?? "").trim(),
          missing: (r.cells["missing_required_fields"] ?? "").trim(),
        });
      }
    }
  }

  const adapted: RawRow[] = rows.map((r) => {
    const a: Adapted = { cells: { ...r.cells }, flags: new Set() };
    switch (r.tab) {
      case "Master events": adaptMasterEvents(a); break;
      case "Organizations": adaptOrganizations(a); break;
      case "Editions": adaptEditions(a); break;
      case "Pricing": adaptPricing(a); break;
      case "Venues": adaptVenues(a); break;
      case "Contacts": adaptContacts(a); break;
      case "Outreach": adaptOutreach(a); break;
      case "Demo catalogue": adaptDemoCatalogue(a, stagingByEvent); break;
      case "Engine staging": adaptEngineStaging(a); break;
      case "OCR intake": adaptOcrIntake(a); break;
      case "Sources": adaptSources(a); break;
      case "Research queue": adaptResearchQueue(a, r.rowIndex); break;
      case "Read me": adaptReadMe(a); break;
      case "Dictionary": adaptDictionary(a); break;
      default:
        // R3 expansion tabs (directive §3.3): derived ids, no core-field
        // mutation — the intake payloads read aliases themselves.
        if (EXPANSION_ID_PREFIX[r.tab]) adaptExpansionTab(a, r.tab, r.rowIndex);
        break; /* unknown/doc tabs: passthrough */
    }
    const cells = a.cells;
    cells[PROFILE_KEY] = profile;
    if (a.flags.size > 0) cells[FLAGS_KEY] = [...a.flags].join(",");
    return { ...r, cells };
  });
  return { rows: adapted, profile };
}
