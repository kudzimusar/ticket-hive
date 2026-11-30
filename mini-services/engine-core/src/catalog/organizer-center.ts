/**
 * TicketHive engine-core — the ORGANIZER Event Import & Correction Center
 * (TH-EVENT-IMPORT-UX-01, delivered with TH-WORKSHEET-EVENTS-01-R4-LR02).
 *
 * THE CONTRACT (assignment §5 + §6):
 *  - a dedicated organizer-facing experience on the existing identity and
 *    workspace architecture — the internal staff Catalogue workspace and
 *    its raw data structures are NOT the organizer interface;
 *  - ownership enforced SERVER-SIDE on every route (an organizer can never
 *    read or alter another organizer's draft by guessing an identifier —
 *    cross-organizer probes return 404 with no existence leakage);
 *  - DATA MINIMIZATION (D1/D3): role-specific allowlisted response objects.
 *    The organizer view carries business information only — no database
 *    row ids beyond the opaque draft handle, no source-row JSON, no
 *    checksums, no authorization-ledger internals, no audit actor emails,
 *    no reviewer access-control rules, no raw backend JSON. Backend audit
 *    records remain fully available to authorized staff through the
 *    /api/catalog/* surfaces;
 *  - user-safe errors (D1): no SQL, no table names, no stack traces, no
 *    internal codes — actionable messages mapped from engine outcomes;
 *  - presentation statuses (Step 8) are LABELS mapped to verified backend
 *    draft states; no parallel state machine is invented.
 */
import { db } from "../db";
import {
  draftDetail, listDrafts, correctDraft, submitDraftForReview,
  type DraftCorrectionInput, type Principal,
} from "./event-drafts";
import { spreadsheetStateOf, type SpreadsheetState } from "../submissions/store";

/* ------------------------------------------------------------------ */
/* Shapes                                                              */
/* ------------------------------------------------------------------ */

interface OrganizerUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface OrganizerCenterRoute {
  method: "GET" | "POST";
  path: string;
  handler: (ctx: any) => Response;
}

/* ------------------------------------------------------------------ */
/* Ownership (server-side, every organizer route)                      */
/* ------------------------------------------------------------------ */

function draftOwnershipRow(idOrSlug: string): {
  event_id: string; organizer_org_id: string | null; submitter_email: string | null; owner_id: string | null;
} | null {
  return (
    db
      .query(
        `SELECT m.event_id, m.organizer_org_id, m.submitter_email,
                (SELECT o.owner_id FROM event_owners o WHERE o.event_id = m.event_id) AS owner_id
         FROM event_draft_meta m JOIN events e ON e.id = m.event_id
         WHERE m.event_id = ? OR e.slug = ?`,
      )
      .get(idOrSlug, idOrSlug) as any
  ) ?? null;
}

/** An organizer owns a draft when they hold the event_owners row (direct
 * user ownership) OR they submitted the worksheet it came from. Staff and
 * admin reach drafts through the internal surface, not this predicate. */
export function organizerOwnsDraft(user: OrganizerUser, row: { owner_id: string | null; submitter_email: string | null }): boolean {
  if (row.owner_id && row.owner_id === user.id) return true;
  if (row.submitter_email && row.submitter_email.toLowerCase() === user.email.toLowerCase()) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Presentation mapping (Step 8 — labels over verified states)         */
/* ------------------------------------------------------------------ */

export type DraftStatusLabel = "draft" | "needs_attention" | "submitted" | "approved" | "published" | "rejected";

function statusLabel(draftState: string, publicationStatus: string, unresolvedCount: number): DraftStatusLabel {
  if (publicationStatus === "PUBLISHED" || draftState === "PUBLISHED") return "published";
  if (draftState === "APPROVED") return "approved";
  if (draftState === "REJECTED") return "rejected";
  if (draftState === "CHANGES_REQUESTED") return "needs_attention";
  if (draftState === "UNDER_REVIEW") return "submitted";
  return unresolvedCount > 0 ? "needs_attention" : "draft";
}

/** Friendly, actionable issue labels (D1: plain language, each issue
 * links to the field that needs attention — Step 5). */
const ISSUE_HINTS: Record<string, { label: string; hint: string; field: string }> = {
  START_TIME: { label: "Event start time required", hint: "Add the local start time, e.g. 19:30.", field: "start_time" },
  TIMEZONE: { label: "Time zone required", hint: "Choose the event's time zone, e.g. Africa/Harare.", field: "timezone" },
  CITY: { label: "City required", hint: "Tell us which city the event happens in.", field: "city" },
  VENUE: { label: "Venue confirmation required", hint: "Enter the verified venue name.", field: "venue" },
  CATEGORY: { label: "Event category required", hint: "Pick the closest category: music, festivals, comedy, sports, faith or arts.", field: "category" },
  ADMISSION_KIND: { label: "Admission type required", hint: "Say whether tickets are paid or free with registration.", field: "admission_kind" },
  ADMISSION_TIERS: { label: "Ticket types required", hint: "Add at least one ticket type with its price.", field: "tier.add" },
  ADMISSION_CURRENCY: { label: "Ticket currency required", hint: "Choose the currency tickets are sold in.", field: "currency" },
  CURRENCY_CONFLICT: { label: "Ticket types use different currencies", hint: "All ticket types for one event must use the same currency.", field: "currency" },
  AUTHORIZED_CAPACITY: { label: "Ticket quantity must be greater than zero", hint: "Record the authorized quantity for a ticket type — it is never filled in automatically.", field: "capacity" },
  INVALID_QUANTITY: { label: "Ticket quantity is not a valid number", hint: "Enter a whole number of tickets.", field: "capacity" },
  QUANTITY_OVERFLOW: { label: "Ticket quantity is too large", hint: "Split very large allocations across several ticket types.", field: "capacity" },
  INVALID_PRICE: { label: "Ticket price is not valid", hint: "Use a plain amount like 25.00 (no symbols).", field: "tier.update" },
};

export function issueOf(code: string) {
  return ISSUE_HINTS[code] ?? { label: code.toLowerCase().replace(/_/g, " "), hint: "This detail needs your attention before review.", field: code.toLowerCase() };
}

/* ------------------------------------------------------------------ */
/* The minimized organizer draft view (D1 allowlist)                   */
/* ------------------------------------------------------------------ */

export function organizerDraftView(detail: any): any {
  const unresolved: string[] = detail?.draft?.unresolved ?? [];
  const gate = detail?.publication_gate ?? {};
  const tiers: any[] = detail?.tiers ?? [];
  const label = statusLabel(detail?.draft?.state, detail?.event?.publication_status, unresolved.length);
  const cover = detail?.event?.cover ?? "";
  const artworkProvided = !!cover && !cover.startsWith("/brand/");
  const checklist = [
    { id: "accuracy", label: "Event details complete and accurate", done: unresolved.every((u) => ["START_TIME", "TIMEZONE"].includes(u) === false) && ["CITY", "VENUE", "CATEGORY", "ADMISSION_KIND"].every((f) => !unresolved.includes(f)) },
    { id: "authority", label: "Organizer authority recorded", done: !!gate.authorization },
    { id: "prices", label: "Ticket prices set", done: tiers.length > 0 && !unresolved.includes("ADMISSION_TIERS") && !unresolved.includes("INVALID_PRICE") },
    { id: "capacity", label: "Ticket quantities authorized", done: tiers.some((t) => (t.remaining ?? 0) > 0) },
    { id: "artwork", label: "Artwork permissions confirmed", done: !artworkProvided, note: artworkProvided ? "Custom artwork provided — permissions are confirmed during review." : "Using the platform placeholder (no artwork needed to continue)." },
    { id: "venue", label: "Venue information confirmed", done: !unresolved.includes("VENUE") && !unresolved.includes("CITY") },
    { id: "ready", label: "Ready for publication", done: label === "published" || (gate.publishable === true && gate.ok === true) },
  ];
  return {
    handle: detail?.event?.slug ?? detail?.event?.id,
    title: detail?.event?.title,
    when: {
      date: String(detail?.event?.starts_at ?? "").slice(0, 10),
      time: detail?.event?.date_precision === "FULL" ? String(detail?.event?.starts_at).slice(11, 16) : null,
      timezone: detail?.event?.timezone_iana ?? null,
      date_precision: detail?.event?.date_precision ?? null,
    },
    location: { venue: detail?.event?.venue ?? "", city: detail?.event?.city ?? "", country: detail?.event?.country ?? "" },
    organizer_name: detail?.draft?.organizer_name ?? detail?.event?.organizer,
    admission: {
      kind: detail?.event?.admission_kind ?? null,
      currency: detail?.event?.currency ?? null,
      tiers: tiers.map((t) => ({ id: t.id, name: t.name, price: (t.price_minor ?? 0) / 100, quantity: t.remaining ?? 0, per_order_limit: t.per_order_limit ?? null })),
    },
    artwork: { provided: artworkProvided, note: artworkProvided ? "Custom artwork — permissions checked in review." : "Platform placeholder artwork." },
    status: label,
    status_note: detail?.draft?.decision_notes ?? null,
    revision: detail?.draft?.revision ?? 0,
    issues: unresolved.map((u) => issueOf(u)),
    checklist,
    corrections: (detail?.draft?.corrections ?? []).map((c: any) => ({
      at: c.at, what: `${c.field}${c.tier_id ? ` · ticket type` : ""}`, from: summarizeValue(c.previous), to: summarizeValue(c.corrected), why: c.reason,
      by: typeof c.actor === "string" && c.actor.includes("(") ? (c.actor.endsWith("(admin)") || c.actor.endsWith("(staff)") ? "review team" : "you or your team") : "—",
    })),
    created_at: detail?.draft?.created_at ?? null,
    updated_at: detail?.draft?.created_at ? null : null,
    first_seen: detail?.draft?.created_at ?? null,
  };
}

function summarizeValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "(empty)";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/* ------------------------------------------------------------------ */
/* Import history + revision comparison (C2)                           */
/* ------------------------------------------------------------------ */

interface ImportHistoryEntry {
  reference: string;
  kind: "worksheet" | "form";
  filename: string | null;
  uploaded_at: string | null;
  event_rows: number;
  ready_for_review: number;
  needing_corrections: number;
  duplicates: number;
  status: string;
  review_status: string | null;
  drafts: { handle: string; title: string; status: DraftStatusLabel }[];
}

function spreadsheetOfRef(ref: string): SpreadsheetState | null {
  const row = db.query("SELECT spreadsheet_json FROM public_submissions WHERE reference = ? OR id = ?").get(ref, ref) as { spreadsheet_json: string | null } | undefined;
  if (!row?.spreadsheet_json) return null;
  try {
    return JSON.parse(row.spreadsheet_json) as SpreadsheetState;
  } catch {
    return null;
  }
}

function submissionOfRef(ref: string): any | null {
  return db.query("SELECT id, reference, path, status, submitter_email, submitter_org, created_at, updated_at, submitted_at, reviewed_at, decision_notes, spreadsheet_json FROM public_submissions WHERE reference = ? OR id = ?").get(ref, ref) as any ?? null;
}

/** The revision comparison (C2): events keyed by EDITION IDENTITY across
 * two of the ORGANIZER'S OWN spreadsheet uploads. Unchanged / updated
 * (field diffs) / new / removed / needs review — human-readable, reviewed
 * before the new upload is ever applied (applying happens only by
 * submitting the new import, which is a new object — published events are
 * never touched).
 *
 * R4-LR03 (independent-review defect 2): the comparison key is the same
 * recurring-edition identity the conversion path uses — normalized event
 * name + start date + market (country) (editionSlugBase: title + local
 * date; A4 duplicates: title + date + market). Keying by event name ALONE
 * collapsed every edition of a recurring event — a tour or fixture list
 * repeating one name across many dates, or the same name staged in
 * different markets — into a single map slot, so one edition overwrote the
 * others and the comparison misreported the series: a shifted date read as
 * a field "update", a dropped date read as a removal of the entire event,
 * and same-name/same-date editions in different markets were compared
 * against each other. With edition keying, every date and every market of
 * a recurring event stays a distinct comparison unit. */
function compareSpreadsheets(base: SpreadsheetState, head: SpreadsheetState) {
  const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const normDate = (s: unknown) => {
    const d = norm(s);
    const m = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); // 2027-3-2 → 2027-03-02
    return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : d;
  };
  const normMarket = (s: unknown) => String(s ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  const eventsOf = (s: SpreadsheetState) => s.rows.filter((r) => r.sheet === "Events");
  const baseEvents = eventsOf(base);
  const headEvents = eventsOf(head);
  const editionKey = (r: { data: Record<string, unknown> }) =>
    `${norm(r.data.event_name)}|${normDate(r.data.start_date)}|${normMarket(r.data.country)}`;
  /* Two rows sharing an edition key inside ONE upload are that upload's own
   * in-file duplicate problem — already flagged at parse time
   * (summary.duplicates) and visible in import history; the map keeps the
   * last row deterministically so the comparison never crashes on them. */
  const baseByEdition = new Map(baseEvents.map((r) => [editionKey(r), r]));
  const headByEdition = new Map(headEvents.map((r) => [editionKey(r), r]));
  /* Same-name editions must stay tellable apart in every human-readable
   * list, so the descriptor carries date + city, not the bare name. */
  const editionLabel = (r: { data: Record<string, unknown> }) => {
    const name = String(r.data.event_name ?? "(untitled)");
    const date = normDate(r.data.start_date) || "date TBC";
    const city = String(r.data.city ?? "").trim();
    return city ? `${name} · ${date} · ${city}` : `${name} · ${date}`;
  };

  const FIELD_LABELS: Record<string, string> = {
    event_name: "event name", start_date: "start date", end_date: "end date", start_time: "start time",
    timezone: "time zone", city: "city", country: "country", venue_name: "venue", category: "category",
    admission_kind: "admission type", expected_capacity: "capacity", artwork_url: "artwork", notes: "notes",
  };
  const friendly = (k: string) => FIELD_LABELS[k] ?? k.replace(/_/g, " ");

  const unchanged: string[] = [];
  const updated: { name: string; changes: string[] }[] = [];
  const added: string[] = [];
  const needsReview: string[] = [];
  for (const [key, row] of headByEdition) {
    const pretty = editionLabel(row);
    if (row.errors.length > 0) { needsReview.push(pretty); continue; }
    const prev = baseByEdition.get(key);
    if (!prev) { added.push(pretty); continue; }
    const changed: string[] = [];
    const keys = new Set([...Object.keys(prev.data), ...Object.keys(row.data)]);
    for (const k of keys) {
      const a = prev.data[k] ?? "", b = row.data[k] ?? "";
      if (String(a) !== String(b)) changed.push(`${friendly(k)}: "${String(a) || "(empty)"}" → "${String(b) || "(empty)"}"`);
    }
    if (changed.length === 0) unchanged.push(pretty);
    else updated.push({ name: pretty, changes: changed });
  }
  const removed = [...baseByEdition.keys()]
    .filter((k) => !headByEdition.has(k))
    .map((k) => editionLabel(baseByEdition.get(k)!));
  return {
    summary: {
      unchanged: unchanged.length,
      updated: updated.length,
      new: added.length,
      needs_review: needsReview.length,
      removed: removed.length,
    },
    unchanged_names: unchanged,
    updated,
    new_names: added,
    needs_review_names: needsReview,
    removed_names: removed,
  };
}

function importHistoryFor(user: OrganizerUser): ImportHistoryEntry[] {
  const subs = db
    .query(
      `SELECT id, reference, path, status, submitter_email, created_at, submitted_at, reviewed_at, decision_notes, spreadsheet_json
       FROM public_submissions WHERE lower(submitter_email) = lower(?) ORDER BY COALESCE(submitted_at, created_at) DESC LIMIT 50`,
    )
    .all(user.email) as any[];
  const out: ImportHistoryEntry[] = [];
  for (const s of subs) {
    const sheet = s.spreadsheet_json ? safeParse(s.spreadsheet_json) : null;
    const eventRows = sheet ? sheet.rows.filter((r: any) => r.sheet === "Events") : [];
    const drafts = db
      .query(
        `SELECT e.slug, e.title, e.publication_status, m.draft_state, m.unresolved_json
         FROM event_draft_meta m JOIN events e ON e.id = m.event_id
         WHERE m.source_kind = 'SUBMISSION' AND m.source_ref = ?`,
      )
      .all(s.reference) as any[];
    out.push({
      reference: s.reference,
      kind: sheet ? "worksheet" : "form",
      filename: sheet?.filename ?? null,
      uploaded_at: sheet?.uploaded_at ?? s.submitted_at ?? s.created_at ?? null,
      event_rows: eventRows.length,
      ready_for_review: eventRows.filter((r: any) => r.errors.length === 0).length,
      needing_corrections: eventRows.filter((r: any) => r.errors.length > 0).length,
      duplicates: sheet?.summary?.duplicates ?? 0,
      status: s.status,
      review_status: s.reviewed_at ? (s.status === "APPROVED_FOR_PUBLICATION" ? "approved" : s.status === "REJECTED" ? "rejected" : "reviewed") : null,
      drafts: drafts.map((d) => ({
        handle: d.slug,
        title: d.title,
        status: statusLabel(d.draft_state, d.publication_status, d.unresolved_json ? JSON.parse(d.unresolved_json).length : 0),
      })),
    });
  }
  return out;
}

function safeParse(text: string): SpreadsheetState | null {
  try { return JSON.parse(text) as SpreadsheetState; } catch { return null; }
}

/* ------------------------------------------------------------------ */
/* HTTP plumbing + routes                                              */
/* ------------------------------------------------------------------ */

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

/** D1 user-safe errors: a fixed, human-readable message per engine code.
 * Internal codes ride only in the X-Error-Code header (no body leakage,
 * still diagnosable by authorized staff from server audit logs). */
const SAFE_MESSAGES: Record<string, string> = {
  NOT_FOUND: "We could not find that event draft.",
  REVISION_CONFLICT: "This draft was updated while you were editing. Reload it, then apply your changes again.",
  PUBLISHED_IMMUTABLE: "This event is already published, so the draft editor is closed.",
  INVALID_VALUE: "One of the values needs a second look. Check the highlighted field and try again.",
  REASON_REQUIRED: "Please tell us briefly why you are making this change.",
  BASIS_REQUIRED: "An approval reference is needed to record ticket quantities.",
  QUANTITY_OVERFLOW: "That quantity is too large. Split it across several ticket types.",
  CURRENCY_CONFLICT: "All ticket types must use the same currency.",
  UNKNOWN_FIELD: "That field cannot be changed here.",
  TOO_MANY_CORRECTIONS: "That is too many changes in one go. Save them in smaller batches.",
  ALREADY_APPROVED: "This draft is already approved and is waiting for release.",
  ALREADY_IN_REVIEW: "This draft is already with the review team.",
  BAD_REQUEST: "Your request could not be processed. Check the form and try again.",
};

function safeErr(code: string, fallback: string, status: number): Response {
  const message = SAFE_MESSAGES[code] ?? fallback;
  return new Response(JSON.stringify({ error: "REQUEST_FAILED", message }), { status, headers: { "content-type": "application/json", "x-error-code": code } });
}

function principalOf(user: any): Principal {
  if (!user) return { id: "", email: "anonymous", name: "anonymous", role: "fan" };
  return { id: user.id, email: user.email || user.name || "unknown", name: user.name, role: user.role };
}

/** Wrap every handler: no exception text, no stack, no internals ever
 * reach an organizer-facing response body. */
function guarded(handler: (ctx: any) => Response): (ctx: any) => Response {
  return (ctx: any) => {
    try {
      return handler(ctx);
    } catch {
      return json({ error: "REQUEST_FAILED", message: "Something went wrong on our side. Please try again — your saved drafts are safe." }, 500);
    }
  };
}

const draftsOfOrganizer = (user: OrganizerUser) => {
  const { drafts } = listDrafts();
  return drafts.filter((d: any) => {
    const owner = db.query("SELECT owner_id FROM event_owners WHERE event_id = ?").get(d.event_id) as { owner_id: string } | undefined;
    return organizerOwnsDraft(user, { owner_id: owner?.owner_id ?? null, submitter_email: d.submitter_email });
  });
};

export const ORGANIZER_CENTER_ROUTES: OrganizerCenterRoute[] = [
  route("GET", "/api/organizer/event-drafts", guarded(({ user }: any) => {
    const mine = draftsOfOrganizer(user).map((d: any) => {
      const view = organizerDraftView(draftDetail(d.event_id));
      return {
        handle: view.handle, title: view.title, when: view.when, location: view.location,
        organizer_name: view.organizer_name, status: view.status,
        issue_count: view.issues.length, issues: view.issues.map((i: any) => i.label),
        tier_count: view.admission.tiers.length, currency: view.admission.currency,
        updated_at: d.updated_at, created_at: d.created_at,
      };
    });
    const counts = { draft: 0, needs_attention: 0, submitted: 0, approved: 0, published: 0, rejected: 0 };
    for (const d of mine) counts[d.status as keyof typeof counts] = (counts[d.status as keyof typeof counts] ?? 0) + 1;
    return json({ drafts: mine, counts });
  })),

  route("GET", "/api/organizer/event-drafts/:id", guarded(({ params, user }: any) => {
    const row = draftOwnershipRow(params.id);
    if (!row || !organizerOwnsDraft(user, row)) return safeErr("NOT_FOUND", "We could not find that event draft.", 404);
    const detail = draftDetail(row.event_id);
    if (!detail) return safeErr("NOT_FOUND", "We could not find that event draft.", 404);
    return json(organizerDraftView(detail));
  })),

  route("POST", "/api/organizer/event-drafts/:id/corrections", guarded(({ params, body, user }: any) => {
    const row = draftOwnershipRow(params.id);
    if (!row || !organizerOwnsDraft(user, row)) return safeErr("NOT_FOUND", "We could not find that event draft.", 404);
    const corrections: DraftCorrectionInput[] = Array.isArray(body?.corrections) ? body.corrections : [];
    const result = correctDraft(row.event_id, {
      expected_revision: Number(body?.expected_revision),
      corrections,
      actor: principalOf(user),
    });
    if (!result.ok) {
      const status = result.code === "REVISION_CONFLICT" ? 409 : result.code === "NOT_FOUND" ? 404 : 422;
      return safeErr(result.code ?? "INVALID_VALUE", "The change could not be saved. Check the values and try again.", status);
    }
    return json({ ok: true, draft: organizerDraftView(result.draft), applied_count: result.applied?.length ?? 0 });
  })),

  route("POST", "/api/organizer/event-drafts/:id/submit-for-review", guarded(({ params, user }: any) => {
    const row = draftOwnershipRow(params.id);
    if (!row || !organizerOwnsDraft(user, row)) return safeErr("NOT_FOUND", "We could not find that event draft.", 404);
    const result = submitDraftForReview(row.event_id, principalOf(user));
    if (!result.ok) return safeErr(result.code ?? "BAD_REQUEST", "The draft could not be submitted right now.", 409);
    return json({ ok: true, draft: organizerDraftView(result.draft) });
  })),

  route("GET", "/api/organizer/import-history", guarded(({ user }: any) => {
    return json({ imports: importHistoryFor(user) });
  })),

  route("POST", "/api/organizer/imports/compare", guarded(({ body, user }: any) => {
    const baseRef = String(body?.base_reference ?? "");
    const headRef = String(body?.head_reference ?? "");
    if (!baseRef || !headRef) return safeErr("BAD_REQUEST", "Choose the two uploads to compare.", 400);
    const base = submissionOfRef(baseRef);
    const head = submissionOfRef(headRef);
    if (!base || !head) return safeErr("NOT_FOUND", "We could not find one of those uploads.", 404);
    // ownership: both uploads must belong to the authenticated organizer
    const owns = (s: any) => !!s?.submitter_email && s.submitter_email.toLowerCase() === user.email.toLowerCase();
    if (!owns(base) || !owns(head)) return safeErr("NOT_FOUND", "We could not find one of those uploads.", 404);
    const baseSheet = spreadsheetOfRef(baseRef);
    const headSheet = spreadsheetOfRef(headRef);
    if (!baseSheet || !headSheet) return safeErr("BAD_REQUEST", "Both uploads need to be worksheet uploads to compare.", 400);
    return json({ ok: true, comparison: compareSpreadsheets(baseSheet, headSheet) });
  })),
];

function route(method: "GET" | "POST", path: string, handler: (ctx: any) => Response): OrganizerCenterRoute {
  return { method, path, handler };
}
