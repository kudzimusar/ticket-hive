/**
 * submission-client.ts — the typed contract between the public submission
 * UI (src/components/submit/**), the BOH review workspace
 * (src/components/catalogue/submissions-section.tsx) and the engine's
 * /api/submissions/* + /api/catalog/submissions/* routes
 * (mini-services/engine-core/src/submissions/api.ts).
 *
 * Field names, nullability and casing mirror the engine EXACTLY —
 * mismatches break the screens (the same discipline catalog-client.ts
 * applies). Two access planes:
 *   - SUBMITTER (no account needed): possession of the manage token IS the
 *     authorization; it is stored per-reference in this browser only
 *     (localStorage), shown once at creation, never sent anywhere else;
 *   - REVIEWER (BOH): staff/admin bearer through the same engineFetch.
 */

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

export type SubmissionPathId =
  | "organizer_event"
  | "promoter_tour"
  | "venue_season"
  | "partner_program"
  | "public_recommendation";

export interface SubmissionPathDef {
  id: SubmissionPathId;
  label: string;
  blurb: string;
  blocks: string[];
  bulk: boolean;
}

export interface ValidationReason {
  field: string;
  message: string;
  severity: "error" | "warning";
}

/** The six-block form payload (ticket Section 3). Mirrors the engine's
 * validatePayload expectations field-for-field. */
export interface SubmissionPayload {
  contact: { name: string; email: string; phone?: string; role?: string };
  organization?: {
    name: string;
    kind: string;
    city: string;
    country: string;
    website?: string;
    registration_number?: string;
    description?: string;
  };
  event?: {
    name: string;
    series_name?: string;
    category: string;
    genre?: string;
    admission_kind: string;
    start_date: string;
    start_time?: string;
    end_date?: string;
    timezone: string;
    city: string;
    country: string;
    venue_name: string;
    expected_capacity?: string | number;
    public_url?: string;
    description?: string;
    notes?: string;
  };
  venue?: {
    name: string;
    city: string;
    country: string;
    address?: string;
    capacity?: string | number;
    website?: string;
    notes?: string;
  };
  admissions?: {
    currency: string;
    tiers: { name: string; price: string | number; quantity: string | number; description?: string }[];
  };
  mediaLegal?: {
    logo_url?: string;
    poster_url?: string;
    supporting_urls?: string[];
    rights_confirmation: boolean;
    rights_notes?: string;
  };
  review?: {
    confirm_accuracy: boolean;
    confirm_terms: boolean;
    how_heard?: string;
  };
  /** @deprecated LR03 §5: uploads bind server-side now (bindSpreadsheet);
   * kept only so restored local drafts don't crash — the server strips it. */
  spreadsheet?: { filename: string; rows: ParsedRow[]; summary: UploadSummary };
}

export interface SubmitterSubmission {
  reference: string;
  path: string;
  status: SubmissionStatus;
  email_verified: boolean;
  validation: { ok: boolean; reasons: ValidationReason[] } | null;
  payload: Partial<SubmissionPayload>;
  events: { from_status: string | null; to_status: string; actor: string; note: string; created_at: string }[];
  attachments: { id: string; kind: string; filename: string; content_type: string; size_bytes: number }[];
  updated_at: string | null;
}

export interface ParsedRow {
  row_number: number;
  sheet: string;
  data: Record<string, unknown>;
  errors: { field: string; message: string }[];
  warnings: { field: string; message: string }[];
  duplicate_of?: number;
}

export interface UploadSummary {
  sheets_read: string[];
  rows_read: number;
  rows_valid: number;
  rows_with_errors: number;
  duplicates: number;
  currencies: string[];
  timezones: string[];
}

export interface UploadResult {
  filename: string;
  ok: boolean;
  summary: UploadSummary;
  rows: ParsedRow[];
}

export interface SubmissionsMeta {
  paths: SubmissionPathDef[];
  currencies: string[];
  timezones: string[];
  limits: {
    verifyTokenTtlSec: number;
    payloadMaxBytes: number;
    notesMaxChars: number;
    attachmentsMaxFiles: number;
    attachmentMaxBytes: number;
    spreadsheetMaxBytes: number;
    rate: { create_per_hour_per_ip: number; submit_per_hour_per_email: number; upload_per_day_per_ip: number; resend_per_hour_per_ref: number };
  };
}

export interface ReviewListRow {
  id: string;
  reference: string;
  path: string;
  status: SubmissionStatus;
  submitter_name: string;
  submitter_email: string;
  submitter_org: string | null;
  email_verified_at: string | null;
  content_hash: string | null;
  created_at: string | null;
  updated_at: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  linked_org_id: string | null;
  linked_series_id: string | null;
  has_payload: number;
  attachment_count: number;
}

export interface ReviewDetail {
  submission: {
    id: string;
    reference: string;
    path: string;
    status: SubmissionStatus;
    payload: Partial<SubmissionPayload>;
    content_hash: string | null;
    submitter_name: string;
    submitter_email: string;
    submitter_org: string | null;
    email_verified_at: string | null;
    submitter_ip_hash: string | null;
    user_agent: string | null;
    validation: { ok: boolean; reasons: ValidationReason[] } | null;
    spreadsheet: BoundSpreadsheet | null;
    reviewed_by: string | null;
    reviewed_at: string | null;
    decision_notes: string | null;
    linked_org_id: string | null;
    linked_series_id: string | null;
    created_at: string | null;
    submitted_at: string | null;
    updated_at: string | null;
  };
  events: { from_status: string | null; to_status: string; actor: string; note: string; created_at: string }[];
  attachments: { id: string; kind: string; filename: string; content_type: string; size_bytes: number; sha256: string; created_at: string }[];
  similar_orgs: { id: string; name: string; market: string | null; city: string | null; verified: number }[];
  linked_org: { id: string; name: string; market: string | null; city: string | null } | null;
}

export interface AuditEvent {
  from_status: string | null;
  to_status: string;
  actor: string;
  note: string;
  created_at: string;
  reference: string;
  path: string;
}

/* ------------------------------------------------------------------ */
/* fetch plumbing                                                       */
/* ------------------------------------------------------------------ */

async function post<T>(path: string, body: unknown, manageToken?: string): Promise<T> {
  const res = await fetch(`/api/engine${path.replace(/^\/api/, "")}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(manageToken ? { authorization: `Bearer ${manageToken}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data?.message ?? `request failed (${res.status})`), {
      code: data?.error ?? "REQUEST_FAILED",
      status: res.status,
      data,
    });
  }
  return data as T;
}

async function get<T>(path: string, bearer?: string): Promise<T> {
  const res = await fetch(`/api/engine${path.replace(/^\/api/, "")}`, {
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data?.message ?? `request failed (${res.status})`), {
      code: data?.error ?? "REQUEST_FAILED",
      status: res.status,
      data,
    });
  }
  return data as T;
}

/* ------------------------------------------------------------------ */
/* submitter plane                                                       */
/* ------------------------------------------------------------------ */

export async function fetchSubmissionsMeta(): Promise<SubmissionsMeta> {
  return get<SubmissionsMeta>("/api/submissions/meta");
}

export interface CreateDraftResult {
  reference: string;
  manage_token: string;
  /* LR03 §3: the verification token is NEVER in the response — it is
   * delivered server-side to the submitter's address (local-dev outbox or
   * the approved provider). Only the delivery descriptor is public. */
  verification: { delivery: string; mode: string; expires_at: string };
  status: string;
}

export async function createDraft(input: {
  path: SubmissionPathId;
  submitter_name: string;
  submitter_email: string;
  submitter_org?: string;
  payload?: Partial<SubmissionPayload>;
}): Promise<CreateDraftResult> {
  return post<CreateDraftResult>("/api/submissions", input);
}

export async function saveDraft(ref: string, manageToken: string, payload: Partial<SubmissionPayload>): Promise<{ status: string; saved_at: string }> {
  return post(`/api/submissions/${ref}/save`, { payload }, manageToken);
}

export async function verifyEmail(ref: string, token: string): Promise<{ verified: boolean; reference: string }> {
  return post(`/api/submissions/${ref}/verify`, { token });
}

export async function resendVerification(ref: string, manageToken: string): Promise<{ delivery: string; expires_at: string }> {
  return post(`/api/submissions/${ref}/resend-verification`, {}, manageToken);
}

export async function submitDraft(ref: string, manageToken: string): Promise<SubmitterSubmission> {
  return post(`/api/submissions/${ref}/submit`, {}, manageToken);
}

export async function withdrawSubmission(ref: string, manageToken: string): Promise<SubmitterSubmission> {
  return post(`/api/submissions/${ref}/withdraw`, {}, manageToken);
}

export async function fetchSubmission(ref: string, manageToken: string): Promise<SubmitterSubmission> {
  return get<SubmitterSubmission>(`/api/submissions/${encodeURIComponent(ref)}`, manageToken);
}

export async function uploadSpreadsheet(file: File): Promise<UploadResult> {
  const b64 = await fileToBase64(file);
  return post<UploadResult>("/api/submissions/upload", { filename: file.name, content_base64: b64 });
}

/** The durable, reviewer-visible spreadsheet state (mirrors the engine's
 * SpreadsheetState — LR03 §5). */
export interface BoundSpreadsheet {
  filename: string;
  source_sha256: string;
  uploaded_at: string;
  ok: boolean;
  summary: UploadSummary;
  relationships: {
    checked: string[];
    errors: { sheet: string; row: number; field: string; message: string }[];
    warnings: { sheet: string; row: number; field: string; message: string }[];
  };
  rows: ParsedRow[];
}

/**
 * Bind an uploaded spreadsheet to a submission DURABLY (LR03 §5): the
 * engine parses, cross-sheet-validates, stores the accepted structure +
 * source checksum, and the reviewer sees every row. Re-upload replaces
 * (the last upload wins — no duplicate records).
 */
export async function bindSpreadsheet(
  ref: string,
  manageToken: string,
  file: File,
): Promise<{ persisted: true; spreadsheet: BoundSpreadsheet }> {
  const b64 = await fileToBase64(file);
  return post(`/api/submissions/${encodeURIComponent(ref)}/spreadsheet`, { filename: file.name, content_base64: b64 }, manageToken);
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("could not read the file"));
    reader.readAsDataURL(file);
  });
}

export async function addAttachment(ref: string, manageToken: string, kind: string, file: File): Promise<{ id: string; filename: string }> {
  const b64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("could not read the file"));
    reader.readAsDataURL(file);
  });
  return post(`/api/submissions/${ref}/attachments`, { kind, filename: file.name, content_base64: b64 }, manageToken);
}

export const templateDownloadUrl = "/api/engine/submissions/template";

/* ------------------------------------------------------------------ */
/* local manage-key store (per browser, per reference)                  */
/* ------------------------------------------------------------------ */

const STORE_KEY = "th-submission-keys";

export function localKeys(): { reference: string; manage_token: string; email: string; path: string; created_at: string }[] {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function rememberKey(entry: { reference: string; manage_token: string; email: string; path: string }): void {
  const all = localKeys().filter((k) => k.reference !== entry.reference);
  all.unshift({ ...entry, created_at: new Date().toISOString() });
  localStorage.setItem(STORE_KEY, JSON.stringify(all.slice(0, 30)));
}

export function forgetKey(reference: string): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(localKeys().filter((k) => k.reference !== reference)));
}

/* ------------------------------------------------------------------ */
/* reviewer plane (BOH — bearer comes from the catalogue context)        */
/* ------------------------------------------------------------------ */

export async function reviewList(token: string, filters: { status?: string; path?: string; q?: string } = {}): Promise<{ submissions: ReviewListRow[]; counts: Record<string, number> }> {
  const qs = new URLSearchParams();
  if (filters.status) qs.set("status", filters.status);
  if (filters.path) qs.set("path", filters.path);
  if (filters.q) qs.set("q", filters.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return get(`/api/catalog/submissions${suffix}`, token);
}

export async function reviewDetail(token: string, idOrRef: string): Promise<ReviewDetail> {
  return get<ReviewDetail>(`/api/catalog/submissions/${encodeURIComponent(idOrRef)}`, token);
}

export async function reviewTransition(token: string, idOrRef: string, to: SubmissionStatus, note?: string): Promise<ReviewDetail> {
  return post(`/api/catalog/submissions/${idOrRef}/transition`, { to, note }, token);
}

export async function linkIdentities(token: string, idOrRef: string, link: { org_id?: string; series_id?: string }): Promise<ReviewDetail> {
  return post(`/api/catalog/submissions/${idOrRef}/link`, link, token);
}

export async function auditFeed(token: string): Promise<{ events: AuditEvent[] }> {
  return get("/api/catalog/submissions/audit", token);
}

/* ------------------------------------------------------------------ */
/* shared vocabulary                                                    */
/* ------------------------------------------------------------------ */

export const STATUS_META: Record<SubmissionStatus, { label: string; tone: string; hint: string }> = {
  DRAFT: { label: "Draft", tone: "bg-th-sunken text-th-muted border-th-line", hint: "Saved on this device — submit when ready." },
  SUBMITTED: { label: "Submitted", tone: "bg-th-sunken text-th-ink border-th-line", hint: "Received — machine validation starting." },
  VALIDATING: { label: "Validating", tone: "bg-th-sunken text-th-ink border-th-line", hint: "Automatic checks are running." },
  NEEDS_CORRECTION: { label: "Needs correction", tone: "bg-th-sunken text-th-warn border-th-warn/40", hint: "Fix the listed items and resubmit." },
  UNDER_REVIEW: { label: "Under review", tone: "bg-th-sunken text-th-gold border-th-gold/40", hint: "A catalogue reviewer is looking at it." },
  VERIFIED: { label: "Verified", tone: "bg-th-sunken text-th-ok border-th-ok/40", hint: "Facts and rights verified by our team." },
  APPROVED_FOR_PUBLICATION: { label: "Approved for publication", tone: "bg-th-gold-fill text-th-on-gold border-th-gold-fill", hint: "Authorized — inventory onboarding follows." },
  REJECTED: { label: "Not accepted", tone: "bg-th-sunken text-th-danger border-th-danger/40", hint: "Not accepted this round — see the reviewer note." },
  WITHDRAWN: { label: "Withdrawn", tone: "bg-th-sunken text-th-muted border-th-line", hint: "Withdrawn by the submitter." },
};

export const PATH_LABELS: Record<SubmissionPathId, string> = {
  organizer_event: "Organize an event",
  promoter_tour: "Promote a tour or run",
  venue_season: "Venue / fixture schedule",
  partner_program: "Business or client partner",
  public_recommendation: "Public recommendation",
};
