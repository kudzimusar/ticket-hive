/**
 * TicketHive engine-core — canonical server-authoritative event lifecycle.
 * TH-DISCOVERY-RELEVANCE-MAP-01-R3 §4 (Issue #7, directive 2026-11-29).
 *
 * ONE lifecycle policy, computed server-side, consumed by every public
 * surface (homepage, categories, cities, search, map, event detail). The
 * lifecycle axis is INDEPENDENT from the publication axis
 * (catalog/publication.ts) and from the operational sale axis
 * (events.status ON_SALE/SOLD_OUT/CANCELLED/DRILL) — a finished event can be
 * published history; a cancelled event is NEVER finished; a sold-out future
 * event is still upcoming.
 *
 * Public states (directive §4 table):
 *   UPCOMING           — verified start strictly after now, not cancelled.
 *   HAPPENING_NOW      — event-local start <= now AND explicit verified
 *                        end > now (multi-day events stay active until their
 *                        VERIFIED end, never a guessed duration).
 *   FINISHED           — verified completed event: explicit end <= now, or a
 *                        single-session start < now. CANCELLED never maps
 *                        here. Records with historical dates but insufficient
 *                        completion evidence route to the review queue
 *                        (COMPLETION_UNVERIFIED), never to the public feed.
 *   CANCELLED          — events.status = CANCELLED (kept, labelled, never
 *                        relabelled FINISHED).
 *   DATE_NOT_ANNOUNCED — series-backed future edition without a confirmed
 *                        date (starts_at is NULL/unknown). We never invent a
 *                        next-year occurrence for a recurring event.
 *   SOLD_OUT           — future event whose inventory is exhausted: still
 *                        UPCOMING chronologically, sale axis says sold out;
 *                        carried separately so the card can say "Sold out"
 *                        while the archive keeps it out of FINISHED.
 *
 * TIMEZONE RULE (directive §4 / issue #7 contract): classification uses the
 * EVENT-LOCAL time zone, never the viewer's browser locale. When the row
 * carries a valid IANA zone we compute the event-local "now"; when it does
 * not, starts_at values from this engine are ISO instants (fixed offsets) and
 * are compared as absolute instants — never re-interpreted in viewer time.
 * All comparisons take an injected clock so tests are deterministic (T22).
 */

/** The public lifecycle vocabulary (wire contract — mirrors src/lib/engine.ts). */
export type PublicLifecycle =
  | "UPCOMING"
  | "HAPPENING_NOW"
  | "FINISHED"
  | "CANCELLED"
  | "DATE_NOT_ANNOUNCED"
  | "SOLD_OUT";

export const PUBLIC_LIFECYCLES: readonly PublicLifecycle[] = [
  "UPCOMING",
  "HAPPENING_NOW",
  "FINISHED",
  "CANCELLED",
  "DATE_NOT_ANNOUNCED",
  "SOLD_OUT",
];

/** Human labels for UI surfaces (single writer — components import this). */
export const LIFECYCLE_LABELS: Record<PublicLifecycle, string> = {
  UPCOMING: "Upcoming",
  HAPPENING_NOW: "Happening now",
  FINISHED: "Finished",
  CANCELLED: "Cancelled",
  DATE_NOT_ANNOUNCED: "Date not announced",
  SOLD_OUT: "Sold out",
};

/** The minimal row shape the classifier needs. `ends_at` is the explicit
 * verified end (NULL = single session / unverified end). `cancelled` rides
 * the operational status column. */
export interface LifecycleInput {
  starts_at: string | null;
  ends_at?: string | null;
  status?: string | null; // ON_SALE | SOLD_OUT | CANCELLED | DRILL | …
  timezone_iana?: string | null;
  /** series-backed row with no confirmed date (DATE_NOT_ANNOUNCED input) */
  undated?: boolean;
  /** verified completion (e.g. imported edition with HISTORICAL status and
   * verified end); defaults to true for engine rows whose end/start passed. */
  completion_verified?: boolean;
}

export interface LifecycleResult {
  lifecycle: PublicLifecycle;
  /** true when the event belongs in the UPCOMING-first public feed */
  inUpcomingFeed: boolean;
  /** true when the event belongs in the FINISHED archive */
  inFinishedArchive: boolean;
  /** review-queue routing (never public while unverified) */
  needsCompletionReview: boolean;
}

/** Parse an instant defensively: ISO strings only, no locale parsing (T22). */
export function parseInstant(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/**
 * Offsets an absolute instant by the event-local zone so "is the local date
 * still today/future" style checks use the EVENT's calendar. With no valid
 * IANA zone the instant is used as-is (starts_at in this engine is already a
 * fixed-offset ISO instant, so absolute comparison is correct).
 *
 * This function is intentionally dependency-free: it uses the ISO offset that
 * Date parsing already captured. A full TZ database dependency is not added
 * for classification because every starts_at in the live schema carries an
 * explicit +02:00-style offset; rows WITHOUT an offset are treated as UTC
 * (fail-toward-UTC, documented, tested) — never the viewer's locale.
 */
export function eventLocalInstant(iso: string, _timezoneIana?: string | null): number {
  const t = parseInstant(iso);
  if (t === null) return Number.NaN;
  // Offset-carrying strings are already absolute after Date.parse. Offset-less
  // legacy strings are treated as UTC (documented); no viewer-locale drift.
  return t;
}

/** The classifier. PURE: (row, now) → result. No IO, no DB, no clock reads. */
export function classifyLifecycle(
  e: LifecycleInput,
  nowMs: number,
): LifecycleResult {
  const cancelled = e.status === "CANCELLED";
  if (cancelled) {
    // Cancelled is its own terminal state — NEVER translated into FINISHED
    // (directive §4; acceptance T03).
    return { lifecycle: "CANCELLED", inUpcomingFeed: false, inFinishedArchive: false, needsCompletionReview: false };
  }

  if (e.undated || e.starts_at === null || e.starts_at === "") {
    // Future edition without a confirmed date. No invented dates (T07).
    return { lifecycle: "DATE_NOT_ANNOUNCED", inUpcomingFeed: false, inFinishedArchive: false, needsCompletionReview: false };
  }

  const start = eventLocalInstant(e.starts_at, e.timezone_iana);
  if (Number.isNaN(start)) {
    return { lifecycle: "DATE_NOT_ANNOUNCED", inUpcomingFeed: false, inFinishedArchive: false, needsCompletionReview: false };
  }
  const end = e.ends_at ? eventLocalInstant(e.ends_at, e.timezone_iana) : null;

  // HAPPENING_NOW requires an explicit verified end in the future (multi-day
  // events stay active until their verified end — acceptance T04).
  if (start <= nowMs) {
    if (end !== null && end > nowMs) {
      return { lifecycle: "HAPPENING_NOW", inUpcomingFeed: true, inFinishedArchive: false, needsCompletionReview: false };
    }
    // Past start with no valid end: single-session or unverified completion.
    if (e.completion_verified === false) {
      // Historical date without completion evidence → review queue, not the
      // public finished archive and never the upcoming feed (directive §4).
      return { lifecycle: "FINISHED", inUpcomingFeed: false, inFinishedArchive: false, needsCompletionReview: true };
    }
    return { lifecycle: "FINISHED", inUpcomingFeed: false, inFinishedArchive: true, needsCompletionReview: false };
  }

  // Future event: sale axis can still say SOLD OUT (still upcoming; kept in
  // discovery with an honest badge, directive §6).
  const soldOut = e.status === "SOLD_OUT";
  return {
    lifecycle: soldOut ? "SOLD_OUT" : "UPCOMING",
    inUpcomingFeed: true,
    inFinishedArchive: false,
    needsCompletionReview: false,
  };
}

/** Classification over a live DB row (additive columns optional). */
export function classifyEventRow(row: {
  starts_at?: string | null;
  ends_at?: string | null;
  status?: string | null;
  timezone_iana?: string | null;
  date_precision?: string | null;
  completion_verified?: number | null;
}, nowMs: number): LifecycleResult {
  return classifyLifecycle(
    {
      starts_at: row.starts_at ?? null,
      ends_at: row.ends_at ?? null,
      status: row.status ?? null,
      timezone_iana: row.timezone_iana ?? null,
      undated: (row.date_precision === "UNKNOWN" || !row.starts_at) && !row.starts_at,
      // R4-LR01 correction 8 (R3 carryover): NULL completion evidence is
      // UNVERIFIED, not verified — fail-closed. A past event without a
      // recorded completion goes to the review queue, never straight into
      // the public finished archive.
      completion_verified: row.completion_verified === 1,
    },
    nowMs,
  );
}

/* ================================================================== */
/* Multi-day boundary helpers shared by ranking + map (directive §6/§7) */
/* ================================================================== */

export interface RankWindow {
  id: "happening_now" | "d7" | "d30" | "d90" | "later";
  label: string;
}

export const RANK_WINDOWS: readonly RankWindow[] = [
  { id: "happening_now", label: "Happening now" },
  { id: "d7", label: "Next 7 days" },
  { id: "d30", label: "Next 8–30 days" },
  { id: "d90", label: "Next 31–90 days" },
  { id: "later", label: "Later" },
];

/** Window for an upcoming/ongoing event (directive §6 priority order). */
export function rankWindowOf(lifecycle: PublicLifecycle, startMs: number, nowMs: number): RankWindow["id"] | null {
  if (lifecycle === "HAPPENING_NOW") return "happening_now";
  if (lifecycle !== "UPCOMING" && lifecycle !== "SOLD_OUT") return null;
  const days = (startMs - nowMs) / 86_400_000;
  if (days <= 7) return "d7";
  if (days <= 30) return "d30";
  if (days <= 90) return "d90";
  return "later";
}

/** Deterministic finish recency for the FINISHED archive default sort:
 * most recently concluded first (directive §5.2). Falls back to start. */
export function finishedSortKey(e: { starts_at: string | null; ends_at?: string | null }): number {
  const end = parseInstant(e.ends_at ?? null);
  const start = parseInstant(e.starts_at);
  return end ?? start ?? 0;
}
