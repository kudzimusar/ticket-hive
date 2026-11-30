"use client";

/**
 * Organizer center client (TH-EVENT-IMPORT-UX-01, R4-LR02).
 *
 * A dedicated typed client for the organizer Event Import & Correction
 * Center. It speaks to the ownership-scoped /api/organizer/* endpoints with
 * the SIGNED-IN organizer's session token (never a demo credential), and
 * every type mirrors the engine's minimized response contract in
 * mini-services/engine-core/src/catalog/organizer-center.ts — business
 * information only, no internals (D1/D3).
 */

import { engineFetch } from "@/lib/engine";
import { getFanSession } from "@/lib/fan-auth";

/** The presentation statuses (Step 8) — labels mapped to verified backend
 * draft states; the engine owns the mapping, the client only renders it. */
export type OrganizerDraftStatus = "draft" | "needs_attention" | "submitted" | "approved" | "published" | "rejected";

export interface OrganizerIssue {
  label: string;
  hint: string;
  field: string;
}

export interface OrganizerChecklistItem {
  id: string;
  label: string;
  done: boolean;
  note?: string;
}

export interface OrganizerTier {
  id: string;
  name: string;
  price: number;
  quantity: number;
  per_order_limit: number | null;
}

export interface OrganizerDraft {
  handle: string;
  title: string;
  when: { date: string; time: string | null; timezone: string | null; date_precision: string | null };
  location: { venue: string; city: string; country: string };
  organizer_name: string | null;
  admission: { kind: string | null; currency: string | null; tiers: OrganizerTier[] };
  artwork: { provided: boolean; note: string };
  status: OrganizerDraftStatus;
  status_note: string | null;
  revision: number;
  issues: OrganizerIssue[];
  checklist: OrganizerChecklistItem[];
  corrections: { at: string; what: string; from: string; to: string; why: string; by: string }[];
  created_at: string | null;
  first_seen: string | null;
}

export interface OrganizerDraftSummary {
  handle: string;
  title: string;
  when: OrganizerDraft["when"];
  location: OrganizerDraft["location"];
  organizer_name: string | null;
  status: OrganizerDraftStatus;
  issue_count: number;
  issues: string[];
  tier_count: number;
  currency: string | null;
  updated_at: string;
  created_at: string;
}

export interface ImportHistoryEntry {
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
  drafts: { handle: string; title: string; status: OrganizerDraftStatus }[];
}

export interface RevisionComparison {
  summary: { unchanged: number; updated: number; new: number; needs_review: number; removed: number };
  unchanged_names: string[];
  updated: { name: string; changes: string[] }[];
  new_names: string[];
  needs_review_names: string[];
  removed_names: string[];
}

export interface CorrectionRequest {
  field: string;
  value: unknown;
  reason: string;
  tier_id?: string;
  basis?: string;
}

/* The session token of the signed-in organizer (falls back to the demo
 * promoter bearer in dev so the surface is demoable without a login — the
 * engine still enforces ownership server-side either way). */
function organizerToken(): string | undefined {
  const session = getFanSession();
  return session?.token ?? undefined;
}

export async function fetchOrganizerDrafts(): Promise<{ drafts: OrganizerDraftSummary[]; counts: Record<string, number> }> {
  return engineFetch("/api/organizer/event-drafts", { token: organizerToken() });
}

export async function fetchOrganizerDraft(handle: string): Promise<OrganizerDraft> {
  return engineFetch(`/api/organizer/event-drafts/${encodeURIComponent(handle)}`, { token: organizerToken() });
}

export async function correctOrganizerDraft(
  handle: string,
  expectedRevision: number,
  corrections: CorrectionRequest[],
): Promise<{ ok: true; draft: OrganizerDraft; applied_count: number }> {
  return engineFetch(`/api/organizer/event-drafts/${encodeURIComponent(handle)}/corrections`, {
    method: "POST",
    body: { expected_revision: expectedRevision, corrections },
    token: organizerToken(),
  });
}

export async function submitOrganizerDraftForReview(handle: string): Promise<{ ok: true; draft: OrganizerDraft }> {
  return engineFetch(`/api/organizer/event-drafts/${encodeURIComponent(handle)}/submit-for-review`, {
    method: "POST",
    body: {},
    token: organizerToken(),
  });
}

export async function fetchImportHistory(): Promise<{ imports: ImportHistoryEntry[] }> {
  return engineFetch("/api/organizer/import-history", { token: organizerToken() });
}

export async function compareImports(baseReference: string, headReference: string): Promise<{ ok: true; comparison: RevisionComparison }> {
  return engineFetch("/api/organizer/imports/compare", {
    method: "POST",
    body: { base_reference: baseReference, head_reference: headReference },
    token: organizerToken(),
  });
}

/* Presentation helpers (labels only — no invented state machines). */

export const STATUS_LABEL: Record<OrganizerDraftStatus, string> = {
  draft: "Draft",
  needs_attention: "Needs your attention",
  submitted: "Submitted for review",
  approved: "Approved",
  published: "Published",
  rejected: "Rejected",
};

export const STATUS_TONE: Record<OrganizerDraftStatus, string> = {
  draft: "border-th-line text-th-soft",
  needs_attention: "border-th-warn/60 text-th-warn",
  submitted: "border-th-info/60 text-th-info",
  approved: "border-th-ok/60 text-th-ok",
  published: "border-th-ok text-th-ok",
  rejected: "border-th-danger/60 text-th-danger",
};

/** Friendly money — the engine returns major units in the organizer view. */
export function fmtMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  const cur = currency && currency !== "ZIG" ? currency : currency ?? "";
  try {
    return `${cur} ${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();
  } catch {
    return `${cur} ${amount.toFixed(2)}`.trim();
  }
}

export function fmtDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function fmtWhen(when: OrganizerDraft["when"]): string {
  const day = fmtDay(when.date);
  if (!when.time) return `${day} · time TBC`;
  return `${day} · ${when.time}${when.timezone ? ` (${when.timezone.split("/").pop()?.replace("_", " ")})` : ""}`;
}
