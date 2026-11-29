/**
 * TicketHive engine-core — the ONE shared discovery-ranking service.
 * TH-DISCOVERY-RELEVANCE-MAP-01-R3 §6 (Issue #7, directive 2026-11-29).
 *
 * Upcoming-first, windowed, evidence-weighted ranking used CONSISTENTLY by
 * the homepage, categories, cities, search results and the geographic map.
 * No surface computes its own order (the diagnosed defect: curated-ID heroes,
 * ID-prefix "just announced", remaining<150 "trending").
 *
 * WINDOW ORDER (hard eligibility gates, directive §6):
 *   1. Happening now
 *   2. Next seven days
 *   3. Next 8–30 days
 *   4. Next 31–90 days
 *   5. Later confirmed events
 * A lower window NEVER outranks a nearer one under the default (Recommended)
 * sort — the bucket dominates the score (issue #7: "no lower bucket outranks
 * next-soon without explicitly selected alternate sort").
 *
 * WITHIN-WINDOW WEIGHTS (documented INITIAL weights, configurable, NOT
 * validated commercial performance coefficients — directive §6):
 *   40% event proximity (imminence inside the window)
 *   25% verified popularity/demand (real, deduplicated evidence only)
 *   20% paid inventory and actual ticket availability
 *   10% data confidence and completeness
 *    5% verified announcement recency
 *
 * HONESTY RULES (issue #7 contract, acceptance T08/T09):
 *  - popularity is NEVER fabricated: absent metrics → component marked
 *    not-measured and the remaining components renormalized (never inferred
 *    from remaining stock, seeded inventory or row frequency);
 *  - paid events get a commercial boost but free/registration events stay
 *    discoverable (boost, not eligibility);
 *  - deterministic ties by starts_at then id.
 */

import { classifyLifecycle, parseInstant, rankWindowOf, type LifecycleResult, type PublicLifecycle } from "./lifecycle";

export interface RankWeights {
  proximity: number;
  popularity: number;
  paidAvailability: number;
  dataConfidence: number;
  announcementRecency: number;
}

/** The directive's documented initial weights (§6). Configurable at the call
 * site; tests pin these exact values so drift is reviewable. */
export const DEFAULT_RANK_WEIGHTS: RankWeights = {
  proximity: 0.4,
  popularity: 0.25,
  paidAvailability: 0.2,
  dataConfidence: 0.1,
  announcementRecency: 0.05,
};

/** Real demand evidence — only what the platform actually measured. */
export interface DemandEvidence {
  /** deduplicated ticket sales count (verified orders), when measured */
  ticketsSold?: number | null;
  /** verified unique saves/follows, when measured */
  uniqueSaves?: number | null;
  /** verified attendance (post-event), when measured */
  attendance?: number | null;
  /** real event views with bot protection, when measured */
  verifiedViews?: number | null;
  /** recency window of the evidence (days); null = not stated */
  evidenceWindowDays?: number | null;
}

export interface RankableEvent {
  id: string;
  starts_at: string | null;
  ends_at?: string | null;
  status?: string | null;
  timezone_iana?: string | null;
  /** admission axis (additive events column) */
  admission_kind?: string | null;
  /** live sale state: total remaining across tiers (null = not on sale) */
  totalRemaining?: number | null;
  /** all-in from-price in minor units (null = no authorized offer) */
  fromPriceMinor?: number | null;
  /** real demand evidence (null/absent = NOT MEASURED, never guessed) */
  demand?: DemandEvidence | null;
  /** first public announcement/publication instant, when verified */
  announcedAt?: string | null;
  /** completeness 0..1 — fraction of required public fields present */
  dataCompleteness?: number;
  undated?: boolean;
  completion_verified?: boolean;
}

export interface RankedEvent<E extends RankableEvent = RankableEvent> {
  event: E;
  lifecycle: PublicLifecycle;
  window: "happening_now" | "d7" | "d30" | "d90" | "later" | null;
  score: number;
  components: {
    proximity: number;
    popularity: number | null; // null = not measured (renormalized out)
    paidAvailability: number;
    dataConfidence: number;
    announcementRecency: number;
  };
  popularityMeasured: boolean;
  lifecycleResult: LifecycleResult;
}

/** Proximity score inside a window: 1 at the window's near edge → 0 at the
 * far edge. Happening-now events score by remaining time (longest remaining
 * first within the window is fine — imminence already zeroed at start). */
function proximityScore(
  window: NonNullable<RankedEvent["window"]>,
  startMs: number,
  endMs: number | null,
  nowMs: number,
): number {
  const DAY = 86_400_000;
  switch (window) {
    case "happening_now": {
      const remaining = (endMs ?? startMs + DAY) - nowMs;
      return Math.max(0, Math.min(1, 1 - remaining / (14 * DAY))); // longer-running ranks lower
    }
    case "d7": {
      const d = (startMs - nowMs) / DAY;
      return Math.max(0, Math.min(1, 1 - d / 7));
    }
    case "d30": {
      const d = (startMs - nowMs) / DAY;
      return Math.max(0, Math.min(1, 1 - (d - 7) / 23));
    }
    case "d90": {
      const d = (startMs - nowMs) / DAY;
      return Math.max(0, Math.min(1, 1 - (d - 30) / 60));
    }
    case "later": {
      const d = (startMs - nowMs) / DAY;
      return Math.max(0, Math.min(1, 1 - (d - 90) / 180));
    }
  }
}

/** Popularity from REAL evidence only. Returns null when nothing was
 * measured — the caller renormalizes; never infers from inventory (T09). */
function popularityScore(ev: RankableEvent): number | null {
  const d = ev.demand;
  if (!d) return null;
  const parts: number[] = [];
  if (typeof d.ticketsSold === "number" && d.ticketsSold > 0) parts.push(Math.min(1, Math.log10(1 + d.ticketsSold) / 4));
  if (typeof d.uniqueSaves === "number" && d.uniqueSaves > 0) parts.push(Math.min(1, Math.log10(1 + d.uniqueSaves) / 3));
  if (typeof d.attendance === "number" && d.attendance > 0) parts.push(Math.min(1, Math.log10(1 + d.attendance) / 4));
  if (typeof d.verifiedViews === "number" && d.verifiedViews > 0) parts.push(Math.min(1, Math.log10(1 + d.verifiedViews) / 5));
  if (parts.length === 0) return null; // evidence object present but nothing measured
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}

/** Paid inventory + actual availability (20%). Paid on-sale with healthy
 * availability scores highest; free events score a documented floor (they
 * remain discoverable — a boost for paid is not a gate, T08); sold-out
 * future events score lower on availability but stay ranked. */
function paidAvailabilityScore(ev: RankableEvent): number {
  const admission = ev.admission_kind ?? "UNKNOWN";
  const remaining = ev.totalRemaining ?? null;
  if (ev.status === "SOLD_OUT" || (remaining !== null && remaining <= 0)) return 0.25; // honest: still listed
  const availability = remaining === null ? 0.6 : Math.min(1, 0.4 + Math.log10(1 + remaining) / 4);
  switch (admission) {
    case "PAID":
    case "MIXED":
      return Math.min(1, 0.7 + 0.3 * availability);
    case "DONATION":
      return 0.6 + 0.2 * availability;
    case "FREE_REGISTRATION":
      return 0.55 + 0.15 * availability;
    case "FREE_ENTRY":
      return 0.5 + 0.1 * availability;
    default:
      return 0.45 + 0.15 * availability; // UNKNOWN admission — no penalty beyond the floor
  }
}

/** Announcement recency (5%): verified published/announced instant only —
 * never ID prefixes (the diagnosed defect). Unannounced = 0. */
function announcementRecencyScore(ev: RankableEvent, nowMs: number): number {
  const t = parseInstant(ev.announcedAt ?? null);
  if (t === null) return 0;
  const days = (nowMs - t) / 86_400_000;
  if (days < 0) return 1; // scheduled future announcement
  if (days <= 1) return 1;
  if (days >= 30) return 0;
  return 1 - days / 30;
}

/**
 * The shared ranking pass. PURE: (events, now, weights) → ranked list.
 * Non-upcoming events are classified but excluded from the upcoming feed;
 * callers route them to the finished archive or review queue.
 */
export function rankUpcoming<E extends RankableEvent>(
  events: E[],
  nowMs: number,
  weights: RankWeights = DEFAULT_RANK_WEIGHTS,
): RankedEvent<E>[] {
  const ranked: RankedEvent<E>[] = [];
  for (const ev of events) {
    const lc = classifyLifecycle(ev, nowMs);
    if (!lc.inUpcomingFeed) continue;
    const startMs = parseInstant(ev.starts_at);
    if (startMs === null) continue; // DATE_NOT_ANNOUNCED — never in the ranked feed
    const window = rankWindowOf(lc.lifecycle, startMs, nowMs);
    if (window === null) continue;

    const pop = popularityScore(ev);
    const w: RankWeights = { ...weights };
    let weightSum = w.proximity + w.paidAvailability + w.dataConfidence + w.announcementRecency;
    if (pop !== null) weightSum += w.popularity;
    else w.popularity = 0; // renormalize: not-measured contributes nothing

    const components = {
      proximity: proximityScore(window, startMs, parseInstant(ev.ends_at ?? null), nowMs),
      popularity: pop,
      paidAvailability: paidAvailabilityScore(ev),
      dataConfidence: Math.max(0, Math.min(1, ev.dataCompleteness ?? 0.5)),
      announcementRecency: announcementRecencyScore(ev, nowMs),
    };
    const score =
      (w.proximity * components.proximity +
        w.popularity * (pop ?? 0) +
        w.paidAvailability * components.paidAvailability +
        w.dataConfidence * components.dataConfidence +
        w.announcementRecency * components.announcementRecency) /
      (weightSum || 1);

    ranked.push({
      event: ev,
      lifecycle: lc.lifecycle,
      window,
      score,
      components,
      popularityMeasured: pop !== null,
      lifecycleResult: lc,
    });
  }
  // Window dominates; inside a window score descends; deterministic ties by
  // starts_at then id (issue #7 contract).
  const WINDOW_ORDER = { happening_now: 0, d7: 1, d30: 2, d90: 3, later: 4 } as const;
  ranked.sort((a, b) => {
    const w = WINDOW_ORDER[a.window!] - WINDOW_ORDER[b.window!];
    if (w !== 0) return w;
    if (b.score !== a.score) return b.score - a.score;
    const sa = parseInstant(a.event.starts_at) ?? 0;
    const sb = parseInstant(b.event.starts_at) ?? 0;
    if (sa !== sb) return sa - sb;
    return a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
  });
  return ranked;
}

/** Data-completeness helper over a live events row (issue #7 quality axis):
 * fraction of the public contract fields that carry real values. */
export function dataCompletenessOf(row: {
  title?: string | null;
  city?: string | null;
  venue?: string | null;
  organizer?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  timezone_iana?: string | null;
  admission_kind?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
}): number {
  const checks: boolean[] = [
    !!row.title,
    !!row.city,
    !!row.venue,
    !!row.organizer,
    !!row.starts_at,
    !!row.ends_at,
    !!row.timezone_iana,
    !!row.admission_kind && row.admission_kind !== "UNKNOWN",
    typeof row.latitude === "number" && typeof row.longitude === "number",
    !!row.description && row.description.length > 20,
  ];
  return checks.filter(Boolean).length / checks.length;
}
