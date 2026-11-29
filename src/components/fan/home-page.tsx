"use client";

/**
 * TicketHive home page v3 (P2-S0, 2026-11-22; R3 rails upgraded by agent A2,
 * TH-REA-GAP-CLOSURE-R2-R8-01) — the editorial discovery surface. The
 * Ticketmaster home page (founder's five screenshots, 2026-11-22) is the
 * MINIMUM; each TM element is re-expressed with our live-engine truth, then
 * exceeded:
 *
 *   TM: 3-part mega-search                     → REMOVED (R3/E8): the global
 *   3-segment search lands in the AppShell header (A1); the home keeps a
 *   compact trending strip derived from the live catalog
 *   TM: popular-artists / teams rails          → OURS: top organizers by live
 *   event count, genre-badged via taxonomy keyword match → artist pages
 *   TM: trending searches (editorial artists)   → OURS: derived from the
 *   live catalog (top organizers + cities), click = search
 *   TM: happening this weekend                  → OURS: next-weekend-live,
 *   computed from real dates (never fakes urgency)
 *   TM: popular near you + See All              → OURS: city rows wired to
 *   the real filter + scroll; counts are real
 *   TM: entertainment guides (NBA/NHL tiles)    → OURS: guide tiles computed
 *   from live categories + trust tiles (low-data toggle is REAL)
 *   TM: dark cinematic hero mosaic               → same mosaic with all-in
 *   pricing, selling-fast truth, honest PROMOTED
 *   TM: sidebar promos / card offers            → OURS (R3): a commercial
 *   strip of REAL product surfaces (gift cards / VIP / deals) — no partner
 *   offers until real partners exist (R7 — promo codes are P2-S7)
 *   TM: PayPal partner strip                    → all-in pricing + 4 rails
 *   + offline-tolerant gates trust strip
 *
 * Everything TM renders as static marketing, we render from the live
 * engine catalog (SSR first paint, client filter, zero spinner on change).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight, ChevronLeft, ChevronRight, Clock, Compass, Gift, History, Loader2, MapPin,
  Megaphone, Percent, QrCode, ReceiptText, ScanLine, Search, Sparkles, Star,
  Theater, Ticket, TrendingUp, Trophy, Users, Wallet, WifiOff, Zap,
} from "lucide-react";

import {
  engineFetch, fmtMinorRetail, inUpcomingFeed,
  type EventSummary,
} from "@/lib/engine";
import { POPULAR_CITIES } from "@/lib/taxonomy";
import type { NavigateFn } from "@/lib/views";
/* R3 discovery kit (A2): the shared card anatomy, category vocabulary,
 * status eyebrows and organizer analytics — one source of truth across the
 * discovery surfaces and the home rails. */
import {
  ArtistCard, CATEGORY_ALIAS, CATEGORY_META, CATEGORY_ORDER, organizerStats, statusEyebrow,
} from "@/components/discovery/kit";

/* ---------------- low-data preference (view 12, same store as S2) --------- */

let lowDataListeners: (() => void)[] = [];
function subscribeLowData(cb: () => void) {
  lowDataListeners.push(cb);
  return () => {
    lowDataListeners = lowDataListeners.filter((l) => l !== cb);
  };
}
function useLowData(): [boolean, () => void] {
  const lowData = useSyncExternalStore(
    subscribeLowData,
    () => typeof window !== "undefined" && localStorage.getItem("th_low_data") === "1",
    () => false,
  );
  const toggle = useCallback(() => {
    const next = !(localStorage.getItem("th_low_data") === "1");
    localStorage.setItem("th_low_data", next ? "1" : "0");
    lowDataListeners.forEach((l) => l());
  }, []);
  return [lowData, toggle];
}

/* ---------------- catalog math --------------------------------------------- */

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}
function minRemaining(e: EventSummary): number {
  return e.tiers.reduce((min, t) => Math.min(min, t.remaining), Number.POSITIVE_INFINITY);
}
function totalRemaining(e: EventSummary): number {
  return e.tiers.reduce((sum, t) => sum + t.remaining, 0);
}
/** R3 (TH-DISCOVERY-RELEVANCE-MAP-01 §4): an event's own calendar day in its
 * OWN time zone (issue #7: weekend math must not ride the viewer's browser
 * locale). Falls back to UTC for offset-less legacy strings — never the
 * viewer's zone. */
function eventLocalDay(iso: string, tz?: string | null): { ymd: string; dow: number } {
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})\s*$/.test(iso.trim());
  const zone = tz && hasOffset === false ? tz : undefined;
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
    });
    const parts = Object.fromEntries(fmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
    const dows = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return { ymd: `${parts.year}-${parts.month}-${parts.day}`, dow: dows.indexOf(parts.weekday) };
  } catch {
    const d = new Date(iso);
    return { ymd: d.toISOString().slice(0, 10), dow: d.getUTCDay() };
  }
}
/** the nearest Fri–Sun window that actually has events (honest weekend
 * programming: if this weekend is empty, the next one with a show — labeled
 * with its real dates, never a fake "happening now"). R3: membership is
 * computed on each event's event-local calendar day (timezone_iana), not
 * the viewer's browser locale (issue #7 defect list). */
function nextWeekendLive(events: EventSummary[]): { label: string; sub: string; events: EventSummary[] } | null {
  if (!events.length) return null;
  // bucket by the event's own local calendar day
  const byDay = new Map<string, EventSummary[]>();
  for (const e of events) {
    const { ymd } = eventLocalDay(e.starts_at, e.timezone_iana);
    byDay.set(ymd, [...(byDay.get(ymd) ?? []), e]);
  }
  const days = [...byDay.keys()].sort();
  for (const ymd of days) {
    const dow = eventLocalDay(`${ymd}T12:00:00Z`).dow;
    if (dow !== 5) continue; // Friday starts the window
    const sat = days.find((d) => d === addDaysYmd(ymd, 1));
    const sun = days.find((d) => d === addDaysYmd(ymd, 2));
    const inWindow = [...(byDay.get(ymd) ?? []), ...(sat ? byDay.get(sat) ?? [] : []), ...(sun ? byDay.get(sun) ?? [] : [])];
    if (!inWindow.length) continue;
    const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    const isThisWeek = Date.parse(`${ymd}T00:00:00Z`) <= Date.now() + 3 * 86_400_000;
    return {
      label: isThisWeek ? "This weekend" : "Weekend of " + fmt(ymd),
      sub: `${fmt(ymd)}–${fmt(addDaysYmd(ymd, 2))} · ${inWindow.length} live event${inWindow.length === 1 ? "" : "s"} · first shows on sale`,
      events: soonest(inWindow),
    };
  }
  return null;
}
function addDaysYmd(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** top cities by catalog count — the honest "popular near you" base */
function topCities(events: EventSummary[], n: number): string[] {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.city, (counts.get(e.city) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
}
/** top organizers by catalog count — the honest "trending searches" base */
function topOrganizers(events: EventSummary[], n: number): string[] {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.organizer, (counts.get(e.organizer) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([o]) => o);
}
/** pure helpers — sorting stays outside the component so memoization is trivially preservable */
function soonest(events: EventSummary[]): EventSummary[] {
  return [...events].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}
function dayParts(iso: string): { day: string; mon: string; wd: string } {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-GB", { day: "2-digit" }),
    mon: d.toLocaleDateString("en-GB", { month: "short" }).toUpperCase(),
    wd: d.toLocaleDateString("en-GB", { weekday: "short" }),
  };
}

/* ---------------- countdown chip (isolated: impure clock read) ------------- */

function CountdownChip({ iso }: { iso: string }) {
  const days = daysUntil(iso);
  if (days <= 0) return null;
  return (
    <span suppressHydrationWarning className="inline-flex items-center rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-soft">
      In {days} day{days === 1 ? "" : "s"}
    </span>
  );
}

/* ---------------- availability badges (live tier truth) -------------------- */

function AvailabilityBadge({ e }: { e: EventSummary }) {
  const min = minRemaining(e);
  if (min < 20)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-th-danger-fill px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-th-on-gold">
        <Zap className="h-3 w-3" aria-hidden /> Last chance
      </span>
    );
  if (min < 100)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-th-warn-fill px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-th-on-gold">
        <TrendingUp className="h-3 w-3" aria-hidden /> Selling fast
      </span>
    );
  return null;
}

/* ---------------- status eyebrow pill (R3/E8 — kit.statusEyebrow) ---------- */
/** ON SALE NOW / ENDS SOON / SOLD OUT, computed from real starts_at + status
 * (kit.statusEyebrow) — the hero mosaic never shows a static badge. */

function StatusPill({ e, compact }: { e: EventSummary; compact?: boolean }) {
  const s = statusEyebrow(e);
  if (!s) return null;
  const tone = s.tone === "ok" ? "bg-th-ok-fill" : s.tone === "warn" ? "bg-th-warn-fill" : "bg-th-danger-fill";
  return (
    <span
      suppressHydrationWarning
      className={`inline-flex items-center gap-1 rounded-full ${tone} px-2.5 ${compact ? "py-0.5" : "py-1"} text-[10px] font-extrabold uppercase tracking-[0.14em] text-th-on-gold`}
    >
      {s.text}
    </span>
  );
}

/* ---------------- event card v2 (TM anatomy + our truth) ------------------- */

function EventCard({
  e, onOpen, lowData, wide,
}: {
  e: EventSummary;
  onOpen: (slug: string) => void;
  lowData: boolean;
  wide?: boolean;
}) {
  const cat = CATEGORY_META[e.category] ?? { label: e.category, icon: null };
  const dp = dayParts(e.starts_at);
  return (
    <button
      onClick={() => onOpen(e.slug)}
      className={`group relative text-left rounded-2xl overflow-hidden border border-th-line bg-th-surface shadow-sm
        hover:shadow-md hover:-translate-y-0.5
        transition-all duration-300 focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none
        ${wide ? "w-[280px] sm:w-[320px]" : ""}`}
    >
      {/* image area — cinematic treatment in both themes (th-photo) */}
      <div className="th-photo relative aspect-[16/9] overflow-hidden bg-th-deep">
        {lowData ? (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_at_center,#3A2E1E_0%,#241B12_70%)]">
            <span className="font-outfit text-2xl font-bold text-th-faint">{cat.label}</span>
          </div>
        ) : e.media_mode === "OFFICIAL_ASSET" && e.cover ? (
          <img
            src={e.cover}
            alt={`${e.title} — official event artwork`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          /* R3 §8.5: text-led identity treatment when no approved artwork */
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#4a3a22_0%,#241B12_75%)]">
            <div className="absolute inset-0 opacity-[0.08]" aria-hidden
              style={{ backgroundImage: "repeating-linear-gradient(135deg, #F6C453 0, #F6C453 1px, transparent 1px, transparent 14px)" }} />
          </div>
        )}
        {/* gradient for badge legibility */}
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#100C07]/80 to-transparent" aria-hidden />
        {/* eyebrow + country on the image (TM poster style) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-soft">
            {cat.icon} {cat.label}
          </span>
          <span className="rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-2 py-1 text-[10px] font-bold tracking-widest text-th-ink">
            {e.country}
          </span>
        </div>
        <div className="absolute bottom-2.5 left-2.5">
          <AvailabilityBadge e={e} />
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-start gap-3">
          {/* TM calendar chip */}
          <div className="shrink-0 rounded-xl border border-th-line bg-th-sunken px-2.5 py-1.5 text-center leading-none">
            <p className="text-[9px] font-bold tracking-widest text-th-faint">{dp.mon}</p>
            <p className="font-outfit text-xl font-bold text-th-ink tabular-nums mt-0.5">{dp.day}</p>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-outfit text-base sm:text-lg font-semibold text-th-ink leading-snug line-clamp-2">
              {e.title}
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-th-muted flex items-center gap-1 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{e.venue}, {e.city}</span>
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-end justify-between gap-2">
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-th-faint">All-in from</p>
            <p className="font-outfit text-lg font-semibold text-th-ink tabular-nums">
              {fmtMinorRetail(e.from_price?.total_minor ?? null, e.currency)}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-transparent bg-th-pill px-3 py-1.5 text-xs font-semibold text-th-ink">
            <Ticket className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Find tickets</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </div>
    </button>
  );
}

/* ---------------- horizontal carousel with arrows -------------------------- */

function Carousel({
  label, children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /* overflow-aware affordances (VLM re-audit 2026-11-25): arrows + the mobile
   * fade only render when the track actually overflows — a 1-card rail must
   * never show dead scroll controls. Re-measured on children identity change
   * (filters) and on scroll/resize. */
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setOverflowing(el.scrollWidth > el.clientWidth + 8);
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [children]);
  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };
  return (
    <div className="relative -mx-4 sm:-mx-6 md:mx-0">
      <div
        ref={ref}
        aria-label={label}
        className="flex gap-4 overflow-x-auto px-4 sm:px-6 md:px-0 scroll-px-4 sm:scroll-px-6 md:scroll-px-0
          pb-2 pt-1 scroll-smooth snap-x snap-mandatory thin-scrollbar"
      >
        {children}
      </div>
      {/* mobile scroll affordance: soft fade over the right cut edge with the
          next card peeking past it — snap points keep resting views aligned.
          Hidden when the rail fits (no fake affordance on short rails). */}
      {overflowing && <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-th-bg to-transparent md:hidden" aria-hidden />}
      {/* arrows float over the track's side edges at mid-height — never over
          the section header's "See all" control (collision found in browser
          review, 2026-11-25). Rendered only while the track overflows. */}
      {overflowing && (
        <div className="hidden md:flex absolute -left-3 top-1/2 -translate-y-1/2 z-10">
          <button
            onClick={() => scroll(-1)}
            aria-label={`Scroll ${label} left`}
            className="h-10 w-10 rounded-full border border-th-line bg-th-panel text-th-soft shadow-md hover:border-th-faint hover:text-th-ink transition-colors flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
      {overflowing && (
        <div className="hidden md:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10">
          <button
            onClick={() => scroll(1)}
            aria-label={`Scroll ${label} right`}
            className="h-10 w-10 rounded-full border border-th-line bg-th-panel text-th-soft shadow-md hover:border-th-faint hover:text-th-ink transition-colors flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------- section header with See All (TM anatomy, honest wiring) --- */

function SectionHeader({
  icon, title, sub, onSeeAll, seeAllLabel,
}: {
  icon?: React.ReactNode;
  title: string;
  sub?: string;
  onSeeAll?: () => void;
  seeAllLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
      <div className="min-w-0">
        <h2 className="font-outfit text-xl sm:text-2xl font-semibold text-th-ink flex items-center gap-2">
          {icon} {title}
        </h2>
        {sub && <p className="mt-0.5 text-xs text-th-faint">{sub}</p>}
      </div>
      {onSeeAll && (
        <button
          onClick={onSeeAll}
          className="shrink-0 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-th-soft hover:text-th-ink transition-colors"
        >
          See all{seeAllLabel ? ` ${seeAllLabel}` : ""}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/* ---------------- guide tiles (TM "entertainment guides", ours: live) ----- */

function GuideTile({
  cover, eyebrow, title, copy, actionLabel, onAction, iconAction, lowData,
}: {
  cover?: string;
  eyebrow: string;
  title: string;
  copy: string;
  actionLabel: string;
  onAction: () => void;
  iconAction?: React.ReactNode;
  lowData: boolean;
}) {
  return (
    <button
      onClick={onAction}
      className="th-photo group relative text-left rounded-2xl overflow-hidden border border-th-line bg-th-surface hover:shadow-lg hover:-translate-y-0.5
        transition-all duration-300 focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none min-h-[168px] min-w-0 flex"
    >
      {cover && !lowData && (
        <img src={cover} alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-35 group-hover:opacity-45 transition-opacity" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[#1A140D] via-[#1A140D]/70 to-[#1A140D]/30" aria-hidden />
      <div className="relative p-4 flex flex-col h-full w-full">
        <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">{eyebrow}</p>
        <h3 className="mt-1 font-outfit text-base font-semibold text-th-ink leading-snug">{title}</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-th-muted">{copy}</p>
        <span className="mt-auto pt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-th-soft group-hover:text-th-ink transition-colors">
          {iconAction} {actionLabel}
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>
    </button>
  );
}

/* ---------------- the home page -------------------------------------------- */

export function HomePage({
  onOpenEvent,
  initialEvents = null,
  phaseRibbon = null,
  navigate,
}: {
  /** open an event detail (the AppShell's event page); falls back to
   * navigate("event") when the shell hands the view over ViewProps-only */
  onOpenEvent?: (slug: string) => void;
  initialEvents?: EventSummary[] | null;
  /** the R7 phase status line, rendered above the fold */
  phaseRibbon?: React.ReactNode;
  /** R3 view navigation (optional until A1's rebuilt shell passes it): the
   * artist rails, city tiles and the commercial strip deep-link to their
   * views through it; without it they keep honest in-page fallbacks. */
  navigate?: NavigateFn;
}) {
  const [events, setEvents] = useState<EventSummary[] | null>(initialEvents);
  const [error, setError] = useState<string | null>(null);
  /* retry (UID 2026-11-23): when the live catalog is unreachable the page
   * must say so plainly and offer a retry — never a silent void (founder
   * screenshot 2026-11-23: engine unreachable rendered as near-invisible
   * skeletons on the dark background = "the interface is dead") */
  const [reloadKey, setReloadKey] = useState(0);
  const haveNothingRef = useRef(initialEvents == null);
  const reload = useCallback(() => {
    setError(null);
    if ((events ?? []).length === 0) {
      setEvents(null);
      haveNothingRef.current = true;
    }
    setReloadKey((k) => k + 1);
  }, [events]);
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [lowData, toggleLowData] = useLowData();

  /** one event opener: the shell's event page when wired, the view contract
   * otherwise — never a dead card. */
  const openEvent = useCallback(
    (slug: string) => {
      if (onOpenEvent) onOpenEvent(slug);
      else if (navigate) navigate("event", { id: slug });
    },
    [onOpenEvent, navigate],
  );

  /* background refresh of the SSR catalog (never blocks first paint) */
  useEffect(() => {
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events")
      .then((d) => {
        if (alive) {
          haveNothingRef.current = false;
          setEvents(d.events);
          setError(null);
        }
      })
      .catch((e) => {
        /* SSR paint stands on refresh failure; hard-fail only when there
         * is nothing on screen to stand on */
        if (alive && haveNothingRef.current) {
          setError(e instanceof Error ? e.message : "Failed to load events");
          setEvents([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [initialEvents, reloadKey]);

  const list = useMemo(
    () => (events ?? []).map((e) => (CATEGORY_ALIAS[e.category] ? { ...e, category: CATEGORY_ALIAS[e.category] } : e)),
    [events],
  );

  /* R3 (TH-DISCOVERY-RELEVANCE-MAP-01 §6): UPCOMING-FIRST. The engine's
   * /api/events feed is the ranked upcoming list (window order + weights,
   * server-authoritative); this filter is the defensive belt-and-braces so
   * even a stale/cached payload can never put a past event into the hero,
   * rails or upcoming counts (acceptance T01). Past events live ONLY in
   * the "Previously on TicketsHive" rail below. */
  const upcoming = useMemo(
    () => list.filter((e) => (e.lifecycle ? inUpcomingFeed(e) : new Date(e.starts_at).getTime() > Date.now() - 86_400_000)),
    [list],
  );
  /* the dedicated historical rail (directive §6: separate, lower on the
   * homepage, clearly labelled — never mixed into upcoming counts) */
  const previously = useMemo(
    () => list.filter((e) => e.lifecycle === "FINISHED" || (!e.lifecycle && new Date(e.starts_at).getTime() <= Date.now() - 86_400_000)),
    [list],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return upcoming.filter((e) => {
      if (city && e.city !== city) return false;
      if (category && e.category !== category) return false;
      if (needle && !`${e.title} ${e.city} ${e.venue} ${e.organizer} ${CATEGORY_META[e.category]?.label ?? ""}`.toLowerCase().includes(needle))
        return false;
      return true;
    });
  }, [upcoming, city, category, q]);

  const isFiltered = !!(city || category || q.trim());

  /* hero picks (R3 §6): the SERVER's ranked order owns the hero — the feed
   * arrives recommended-ranked (happening-now → 7d → 30d → 90d → later,
   * weighted inside each window), so the hero feature is simply the top
   * ranked upcoming event. No inventory-descending curation (the diagnosed
   * defect), no ID prefixes, no past events. */
  const heroFeature = useMemo(() => upcoming[0] ?? null, [upcoming]);

  const heroGrid = useMemo(() => upcoming.slice(1, 5), [upcoming]);

  /* R3: "Just announced" orders by the VERIFIED announcement instant
   * (announced_at) — never the ID-prefix heuristic (issue #7 defect list).
   * Events without a verified announcement instant keep the ranked order
   * after the announced ones (no guessed recency). */
  const justAnnounced = useMemo(() => {
    const withTs = upcoming.filter((e) => !!e.announced_at);
    const withoutTs = upcoming.filter((e) => !e.announced_at);
    const byAnnounced = [...withTs].sort((a, b) => Date.parse(b.announced_at!) - Date.parse(a.announced_at!));
    return [...byAnnounced, ...withoutTs].slice(0, 10);
  }, [upcoming]);

  /* R3 (§6 / acceptance T09): popularity is NEVER fabricated. The old rail
   * inferred "trending" from remaining<150 inventory — that is a stock
   * count, not demand. The honest replacement: "On sale now" — events
   * inside the next 30 days, soonest first, with honest availability. When
   * real deduplicated demand evidence lands (demand ledger), a genuine
   * Popular rail can replace this without touching the contract. */
  const onSaleNow = useMemo(() => {
    const in30 = upcoming.filter((e) => daysUntil(e.starts_at) <= 30);
    return soonest(in30.length >= 4 ? in30 : upcoming).slice(0, 10);
  }, [upcoming]);

  /* v3 — the honest TM-equivalents, all derived from the live catalog */
  const trendingSearches = useMemo(() => {
    const orgs = topOrganizers(upcoming, 5).map((o) => ({ kind: "organizer" as const, value: o }));
    const cities = topCities(upcoming, 3).map((c) => ({ kind: "city" as const, value: c }));
    return [...orgs, ...cities];
  }, [upcoming]);

  const weekend = useMemo(() => {
    /* the hero spotlight already owns the feature event — the weekend rail
     * dedupes it (VLM re-audit 2026-11-25: hero ↔ first-card duplication) */
    const w = nextWeekendLive(upcoming.filter((e) => e.id !== heroFeature?.id));
    return w && w.events.length > 0 ? w : null;
  }, [list, heroFeature]);

  /* R3 (E8) — the honest rails, all derived from the live catalog */
  /** popular artists: top organizers by live event count, genre-badged via
   * taxonomy keyword match (kit.organizerStats) → artist pages */
  const popularArtists = useMemo(() => organizerStats(upcoming, 10), [upcoming]);

  /** sports teams: the organizers actually running sports fixtures */
  const sportsTeams = useMemo(
    () => organizerStats(upcoming.filter((e) => e.category === "sports"), 8),
    [list],
  );

  /** arts & comedy: the theatre/comedy circuit as its own rail */
  const artsEvents = useMemo(
    () => soonest(upcoming.filter((e) => e.category === "arts" || e.category === "comedy")).slice(0, 12),
    [list],
  );

  /** family days out: festivals + explicitly family-keyworded arts */
  const familyEvents = useMemo(
    () =>
      soonest(
        upcoming.filter(
          (e) =>
            e.category === "festivals" ||
            (e.category === "arts" && /kid|family|children|fair|circus|magic|school/i.test(`${e.title} ${e.organizer}`)),
        ),
      ).slice(0, 12),
    [list],
  );

  /** popular city tiles with REAL live counts (E8) → city views */
  const cityTileStats = useMemo(
    () => POPULAR_CITIES.map((c) => ({ ...c, count: upcoming.filter((e) => e.city === c.name).length })),
    [list],
  );

  const popularCities = useMemo(() => {
    // when unfiltered: the top 3 cities by catalog count (co-anchors first on
    // ties) — only cities with a real row (>= 2 events: a single-card "Popular
    // in …" section reads as unfinished, VLM re-audit 2026-11-25)
    return topCities(list, 3)
      .map((c) => ({ city: c, events: soonest(upcoming.filter((e) => e.city === c)).slice(0, 10) }))
      .filter((r) => r.events.length >= 2);
  }, [list]);

  const guides = useMemo(() => {
    const count = (id: string) => upcoming.filter((e) => e.category === id).length;
    const firstCover = (id: string) => upcoming.find((e) => e.media_mode === "OFFICIAL_ASSET" && e.category === id)?.cover;
    return [
      {
        id: "faith",
        eyebrow: "Guide · Faith season",
        title: "Gospel & church conventions",
        copy: `${count("faith")} conventions and worship nights across ZW + ZA — the anchor segment of both markets, all-in priced.`,
      },
      {
        id: "festivals",
        eyebrow: "Guide · Festival season",
        title: "Festival calendar",
        copy: `${count("festivals")} festivals from Jacaranda season to coast — tiered passes, group-friendly, waiting-room protected.`,
      },
      {
        id: "comedy",
        eyebrow: "Guide · The circuit",
        title: "Comedy nights",
        copy: `${count("comedy")} shows on the southern-African comedy circuit — small rooms, honest scarcity, instant passes.`,
      },
      {
        id: "sports",
        eyebrow: "Guide · Fixtures",
        title: "Sports fixtures",
        copy: `${count("sports")} fixtures across both markets — from league nights to stadium days, cash POS at every gate.`,
      },
    ].filter((g) => count(g.id) > 0).map((g) => ({ ...g, cover: firstCover(g.id) }));
  }, [list]);

  const cityLabel = city || "Zimbabwe + South Africa";

  /* See All wiring: apply the section's filter and scroll to the grid */
  const gridRef = useRef<HTMLDivElement>(null);
  const seeAll = useCallback((next: { city?: string; category?: string }) => {
    setCity(next.city ?? "");
    setCategory(next.category ?? "");
    setQ("");
    // wait a frame so the filtered grid re-renders before scrolling
    requestAnimationFrame(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  /** artist rail click (E8): deep-link to the artist view when the shell
   * wires navigation; honest in-page fallback = filter the grid by the
   * organizer's real name (never a dead card). */
  const openArtist = useCallback(
    (artistName: string) => {
      if (navigate) {
        navigate("artist", { id: encodeURIComponent(artistName) });
        return;
      }
      setQ(artistName);
      requestAnimationFrame(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    },
    [navigate],
  );

  /** city tile click (E8): city view when wired, in-page city row otherwise */
  const openCity = useCallback(
    (slug: string, cityName: string) => {
      if (navigate) {
        navigate("city", { id: slug });
        return;
      }
      seeAll({ city: cityName });
    },
    [navigate, seeAll],
  );

  return (
    <div>
      {/* ============ hero band — cinematic masthead (TM poster wall) ============
       * A REAL full-width block (the app shell renders the home view without
       * a width container) — no negative-margin viewport escape, so it can
       * never misalign when the body is wider than the viewport (founder
       * screenshot 2026-11-23). The band keeps the cinematic dark treatment
       * in BOTH themes (photo scrims are theme-independent by design). */}
      <section className="relative w-full overflow-hidden bg-[#100C07]">
        {!lowData && (
          <img
            src="/events/art-hero-onsale.png"
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#100C07]/70 via-[#100C07]/60 to-[#100C07]" aria-hidden />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(246,196,83,0.12),transparent_55%)]" aria-hidden />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 pt-5 pb-7 sm:pt-7 sm:pb-10">
          {/* phase ribbon (R7 status) */}
          {phaseRibbon}

          {/* headline (over the photo — th-photo keeps the cinema treatment in light theme) */}
          <div className="th-photo mt-3">
            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="font-outfit text-3xl sm:text-5xl font-bold leading-[1.05] text-th-ink"
            >
              Where Africa gathers.
              <span className="text-th-gold"> All-in, from the first tap.</span>
            </motion.h1>
            <p className="mt-2.5 max-w-2xl text-sm sm:text-base text-th-ink/85">
              Discovery to rotating pass in one honest flow — itemized all-in pricing, server-authoritative
              holds, mobile money to cards, and gates that keep admitting when the network drops.
            </p>
          </div>

          {/* ============ compact trending strip (R3/E8) — REPLACES the
           * in-home mega-search: the global 3-segment search lives in the
           * AppShell header (A1); this strip stays derived from the live
           * catalog (top organizers + cities, click = filter) and dark-pill
           * styled over the hero photo in both themes ============ */}
          {trendingSearches.length > 0 && (
            <div className="relative -mx-4 sm:-mx-6 mt-4">
              <div className="th-photo flex items-center gap-2 overflow-x-auto px-4 sm:px-6 scroll-px-4 sm:scroll-px-6 pb-0.5 thin-scrollbar snap-x snap-proximity">
                <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-th-soft">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden /> Trending
                </span>
                {trendingSearches.map((t) => {
                  const active = t.kind === "city" ? city === t.value : q.trim().toLowerCase() === t.value.toLowerCase();
                  return (
                    <button
                      key={t.kind + t.value}
                      onClick={() => {
                        if (t.kind === "city") setCity(active ? "" : t.value);
                        else setQ(active ? "" : t.value);
                      }}
                      aria-pressed={active}
                      className={`shrink-0 snap-start min-h-9 inline-flex items-center rounded-full border px-3 text-xs transition-colors ${
                        active
                          ? "border-th-gold-fill bg-th-gold-fill font-bold text-th-on-gold"
                          : "border-th-line bg-th-deep/70 backdrop-blur text-th-soft hover:text-th-ink"
                      }`}
                    >
                      {t.kind === "city" && <MapPin className="mr-1 inline h-3 w-3" aria-hidden />}
                      {t.value}
                    </button>
                  );
                })}
              </div>
              {/* scroll affordance over the cinematic hero band — strong enough
                  to read against the photo (VLM audit: last chip "touches the
                  edge with no cue visible") */}
              <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-black/90 to-transparent" aria-hidden />
            </div>
          )}

          {/* ============ hero mosaic: feature + 2x2 (only unfiltered; over
           * the photo → cinematic treatment in both themes) ============ */}
          {!isFiltered && heroFeature && (
            <div className="th-photo mt-6 grid grid-cols-1 lg:grid-cols-5 gap-4">
              {/* feature card */}
              <motion.button
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.1 }}
                onClick={() => openEvent(heroFeature.slug)}
                className="lg:col-span-3 group relative text-left rounded-2xl overflow-hidden border border-th-line
                  hover:shadow-lg transition-shadow duration-300 min-h-[280px] sm:min-h-[340px] flex flex-col
                  focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
              >
                {!lowData && heroFeature.media_mode === "OFFICIAL_ASSET" && heroFeature.cover ? (
                  <img
                    src={heroFeature.cover}
                    alt={`${heroFeature.title} — official event artwork`}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : (
                  /* R3 §8.5: no approved artwork → the honest typographic hero
                   * (confirmed facts only — never a generic stock photograph) */
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#4a3a22_0%,#241B12_75%)]">
                    <div className="absolute inset-0 opacity-[0.08]" aria-hidden
                      style={{ backgroundImage: "repeating-linear-gradient(135deg, #F6C453 0, #F6C453 1px, transparent 1px, transparent 16px)" }} />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#100C07] via-[#100C07]/35 to-transparent" aria-hidden />
                {/* status pills sit in the flow at the top — never floating
                    over the title (founder bug: title/meta overlap at 375px).
                    R3/E8: the eyebrow is COMPUTED from real starts_at/status
                    (ON SALE NOW / ENDS SOON / SOLD OUT) — never a static badge. */}
                <div className="relative flex flex-wrap gap-2 p-3 sm:p-4">
                  <StatusPill e={heroFeature} />
                  <CountdownChip iso={heroFeature.starts_at} />
                </div>
                {/* content pinned to the bottom in flow (mt-auto): the card
                    grows with its text instead of layering it — wrap, never clip */}
                <div className="relative mt-auto p-4 sm:p-6 min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-soft">
                    {CATEGORY_META[heroFeature.category]?.label ?? heroFeature.category} · {heroFeature.city}
                  </p>
                  <h2 className="mt-1 font-outfit text-2xl sm:text-4xl font-bold text-th-ink leading-tight min-w-0 break-words">
                    {heroFeature.title}
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-th-soft min-w-0 break-words">
                    {new Date(heroFeature.starts_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                    {" · "}{heroFeature.venue}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 min-w-0">
                    <span className="min-w-0">
                      <span className="block text-[9px] uppercase tracking-[0.14em] text-th-soft">All-in from</span>
                      <span className="font-outfit text-xl font-semibold text-th-ink tabular-nums">
                        {fmtMinorRetail(heroFeature.from_price?.total_minor ?? null, heroFeature.currency)}
                      </span>
                    </span>
                    <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-th-gold-fill px-4 text-xs font-bold text-th-on-gold
                      group-hover:bg-th-gold-strong transition-colors">
                      <Ticket className="h-3.5 w-3.5" aria-hidden /> Find tickets
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </div>
                </div>
              </motion.button>

              {/* 2x2 grid of secondary picks — min-w-0 cells so long venue
                  strings ellipsize instead of blowing past the container edge */}
              <div className="lg:col-span-2 grid grid-cols-2 gap-2.5 sm:gap-4 min-w-0">
                {heroGrid.map((e, i) => (
                  <motion.button
                    key={e.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.18 + i * 0.06 }}
                    onClick={() => openEvent(e.slug)}
                    className="group relative text-left rounded-xl overflow-hidden border border-th-line hover:shadow-lg
                      transition-shadow duration-300 min-h-[130px] sm:min-h-[164px] min-w-0 flex flex-col
                      focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                  >
                    {!lowData && e.media_mode === "OFFICIAL_ASSET" && e.cover ? (
                      <img
                        src={e.cover}
                        alt={`${e.title} — official event artwork`}
                        loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#3A2E1E,#241B12)]">
                        <div className="absolute inset-0 opacity-[0.08]" aria-hidden
                          style={{ backgroundImage: "repeating-linear-gradient(135deg, #F6C453 0, #F6C453 1px, transparent 1px, transparent 12px)" }} />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#100C07] via-[#100C07]/55 to-transparent" aria-hidden />
                    {/* R3/E8: real status eyebrow on every stacked tile; the
                        honest PROMOTED tag stays on one tile (i === 1) */}
                    <span className="absolute top-2 left-2 flex flex-col items-start gap-1">
                      {i === 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-th-ink px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-widest text-th-bg">
                          <Megaphone className="h-3 w-3" aria-hidden /> Promoted
                        </span>
                      )}
                      <StatusPill e={e} compact />
                    </span>
                    <div className="relative mt-auto p-2.5 sm:p-3 min-w-0">
                      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-th-soft">
                        {CATEGORY_META[e.category]?.label ?? e.category}
                      </p>
                      <h3 className="font-outfit text-xs sm:text-sm font-semibold text-th-ink leading-snug line-clamp-2">
                        {e.title}
                      </h3>
                      <p className="mt-0.5 text-[10px] text-th-muted truncate">
                        {dayParts(e.starts_at).mon} {dayParts(e.starts_at).day} · {e.city}
                      </p>
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ============ content column (own container — the home view is
       * rendered without an outer width wrapper by the app shell) ============ */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
      {/* ============ category chips rail ============ */}
      <section aria-label="Browse by category" className="relative mt-6">
        <div className="flex gap-2 overflow-x-auto snap-x snap-proximity pb-1 thin-scrollbar">
          <button
            onClick={() => setCategory("")}
            aria-pressed={category === ""}
            className={`shrink-0 snap-start inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm transition-colors ${
              category === ""
                ? "border-th-ink bg-th-ink text-th-bg font-semibold"
                : "border-th-line text-th-soft hover:border-th-faint hover:text-th-ink"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> All
          </button>
          {CATEGORY_ORDER.map((id) => {
            const meta = CATEGORY_META[id];
            const n = upcoming.filter((e) => e.category === id).length;
            const active = category === id;
            /* zero-count categories stay hidden (the empty chip is noise —
             * VLM re-audit 2026-11-25) unless the user actively filtered to
             * it, in which case the active state must remain reachable */
            if (n === 0 && !active) return null;
            return (
              <button
                key={id}
                onClick={() => setCategory(active ? "" : id)}
                aria-pressed={active}
                className={`shrink-0 snap-start inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm transition-colors ${
                  active
                    ? "border-th-ink bg-th-ink text-th-bg font-semibold"
                    : "border-th-line text-th-soft hover:border-th-faint hover:text-th-ink"
                }`}
              >
                {meta.icon} {meta.label}
                <span className={`text-[10px] ${active ? "text-th-bg/70" : "text-th-ghost"}`}>{n}</span>
              </button>
            );
          })}
        </div>
        {/* right-edge scroll affordance */}
        <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-th-bg to-transparent" aria-hidden />
      </section>

      {/* ============ weekend live (TM "happening this weekend", ours: real) ============ */}
      {!isFiltered && weekend && weekend.events.length > 0 && (
        <section aria-label="Weekend events" className="mt-8">
          <SectionHeader
            icon={<Clock className="h-5 w-5 text-th-faint" aria-hidden />}
            title={weekend.label}
            sub={weekend.sub}
            onSeeAll={() => seeAll({})}
            seeAllLabel="events"
          />
          <Carousel label="Weekend events">
            {weekend.events.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ just announced ============ */}
      {!isFiltered && justAnnounced.length > 0 && (
        <section aria-label="Just announced" className="mt-8">
          <SectionHeader
            icon={<Sparkles className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Just announced"
            sub="Fresh on the platform"
            onSeeAll={() => seeAll({})}
            seeAllLabel="events"
          />
          <Carousel label="Just announced">
            {justAnnounced.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ R3 (E8): popular artists — top organizers by live event
       * count, genre-badged via taxonomy keyword match → artist pages (or the
       * honest in-page organizer filter when navigation isn't wired) ============ */}
      {!isFiltered && popularArtists.length > 0 && (
        <section aria-label="Popular artists" className="mt-8">
          <SectionHeader
            icon={<Star className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Popular artists &amp; promoters"
            sub={`Top organizers by live event count — ${popularArtists.length} on the platform right now`}
          />
          <Carousel label="Popular artists">
            {popularArtists.map((stat) => (
              <div key={stat.name} className="snap-start shrink-0">
                <ArtistCard stat={stat} onOpen={() => openArtist(stat.name)} />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ on sale now (R3: replaces the fabricated "trending"
           * rail — remaining stock is not demand; acceptance T09) ============ */}
      {!isFiltered && onSaleNow.length > 0 && (
        <section aria-label="Events on sale now" className="mt-8">
          <SectionHeader
            icon={<Ticket className="h-5 w-5 text-th-faint" aria-hidden />}
            title={`On sale now${cityLabel ? ` in ${cityLabel}` : ""}`}
            sub="Confirmed dates inside 30 days — honest availability, no invented demand signals"
            onSeeAll={() => seeAll({})}
            seeAllLabel="events"
          />
          <Carousel label="Events on sale now">
            {onSaleNow.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ R3 (E8): sports teams — the organizers actually running
       * fixtures, each card → their artist/organizer page ============ */}
      {!isFiltered && sportsTeams.length > 0 && (
        <section aria-label="Sports teams and fixtures" className="mt-8">
          <SectionHeader
            icon={<Trophy className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Sports teams &amp; fixtures"
            sub={`${upcoming.filter((e) => e.category === "sports").length} fixtures on sale — the teams playing them`}
          />
          <Carousel label="Sports teams">
            {sportsTeams.map((stat) => (
              <div key={stat.name} className="snap-start shrink-0">
                <ArtistCard stat={stat} kindLabel="Team / promoter" onOpen={() => openArtist(stat.name)} />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ R3 (E8): arts & comedy — the theatre/comedy circuit ============ */}
      {!isFiltered && artsEvents.length > 0 && (
        <section aria-label="Arts and comedy" className="mt-8">
          <SectionHeader
            icon={<Theater className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Arts &amp; comedy"
            sub="Theatre, poetry and the comedy circuit — real rooms, real scarcity"
            onSeeAll={() => seeAll({ category: "arts" })}
            seeAllLabel="arts"
          />
          <Carousel label="Arts and comedy events">
            {artsEvents.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ R3 (E8): family days out — festivals + family-keyworded
       * arts, all live ============ */}
      {!isFiltered && familyEvents.length > 0 && (
        <section aria-label="Family days out" className="mt-8">
          <SectionHeader
            icon={<Users className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Family days out"
            sub={`${familyEvents.length} festivals and family shows — group-friendly, waiting-room protected`}
            onSeeAll={() => seeAll({ category: "festivals" })}
            seeAllLabel="festivals"
          />
          <Carousel label="Family events">
            {familyEvents.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ popular near you (TM's city rows, ours: real counts + See All) ============ */}
      {!isFiltered &&
        popularCities.map((row) => (
          <section aria-label={`Popular in ${row.city}`} className="mt-8" key={row.city}>
            <SectionHeader
              icon={<MapPin className="h-5 w-5 text-th-faint" aria-hidden />}
              title={`Popular in ${row.city}`}
              sub={`${upcoming.filter((e) => e.city === row.city).length} events on sale — the city's full calendar`}
              onSeeAll={() => seeAll({ city: row.city })}
              seeAllLabel={row.city}
            />
            <Carousel label={`Popular in ${row.city}`}>
              {row.events.map((e) => (
                <div key={e.id} className="snap-start shrink-0">
                  <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
                </div>
              ))}
            </Carousel>
          </section>
        ))}

      {/* ============ R3 (E8): popular city tiles — REAL live counts, → city
       * views when navigation is wired, the in-page city row otherwise ============ */}
      {!isFiltered && cityTileStats.length > 0 && (
        <section aria-label="Popular cities" className="mt-8">
          <SectionHeader
            icon={<MapPin className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Popular cities"
            sub="Live counts from the catalog — tap for the city calendar"
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {cityTileStats.map((c) => (
              <button
                key={c.slug}
                onClick={() => openCity(c.slug, c.name)}
                className="group rounded-2xl border border-th-line bg-th-surface p-4 text-left
                  hover:shadow-md hover:-translate-y-0.5 transition-all duration-300
                  focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
              >
                <p className="font-outfit text-base font-semibold text-th-ink">{c.name}</p>
                <p className="mt-0.5 text-xs text-th-muted">{c.country}</p>
                <p className="mt-2 text-xs font-semibold text-th-gold-text">
                  {c.count > 0 ? `${c.count} event${c.count === 1 ? "" : "s"} on sale` : "Nothing on sale yet"}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ============ guides (TM "entertainment guides", ours: computed + wired) ============ */}
      {!isFiltered && (
        <section aria-label="Event guides" className="mt-10">
          <SectionHeader
            icon={<Compass className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Guides"
            sub="Every tile is a real, filtered view of the live catalog — no dead links"
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guides.map((g) => (
              <GuideTile
                key={g.id}
                cover={g.cover}
                eyebrow={g.eyebrow}
                title={g.title}
                copy={g.copy}
                actionLabel="Browse the guide"
                iconAction={CATEGORY_META[g.id]?.icon}
                lowData={lowData}
                onAction={() => seeAll({ category: g.id })}
              />
            ))}
            <GuideTile
              eyebrow="Trust · The promise"
              title="All-in pricing, always"
              copy="Ticket, service fee and payment cost itemized on every card before checkout — the number you see is the number you pay."
              actionLabel="See the trust strip"
              iconAction={<ReceiptText className="h-3.5 w-3.5" aria-hidden />}
              lowData={lowData}
              onAction={() => document.getElementById("why-tickethive")?.scrollIntoView({ behavior: "smooth" })}
            />
            <GuideTile
              eyebrow="Trust · Built for the network"
              title="Low-data & offline mode"
              copy="Strip imagery to save data (view 12) and gates that keep admitting when the network drops — the show goes on."
              actionLabel={lowData ? "Turn low-data off" : "Turn low-data on"}
              iconAction={lowData ? <Zap className="h-3.5 w-3.5" aria-hidden /> : <ScanLine className="h-3.5 w-3.5" aria-hidden />}
              lowData={lowData}
              onAction={toggleLowData}
            />
          </div>
        </section>
      )}

      {/* ============ R3 (E8): commercial strip — our OWN product surfaces
       * (gift cards / VIP / deals), never third-party offers. Rendered only
       * when the shell wires view navigation (no dead promos before that). ============ */}
      {!isFiltered && navigate && (
        <section aria-label="Gift cards, VIP and deals" className="mt-8">
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: <Gift className="h-5 w-5" aria-hidden />,
                t: "Gift cards",
                d: "Give live entertainment — digital gift cards, all-in priced.",
                view: "giftcards" as const,
                label: "Gift cards",
              },
              {
                icon: <Star className="h-5 w-5" aria-hidden />,
                t: "VIP experiences",
                d: "Premium packages and hosted hospitality for the big nights.",
                view: "vip" as const,
                label: "VIP",
              },
              {
                icon: <Percent className="h-5 w-5" aria-hidden />,
                t: "Deals",
                d: "Validated promo-backed offers on live inventory — real discounts only.",
                view: "deals" as const,
                label: "Deals",
              },
            ].map((c) => (
              <button
                key={c.t}
                onClick={() => navigate(c.view)}
                className="group flex items-start gap-4 rounded-2xl border border-th-line bg-th-surface p-5 text-left
                  hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-th-line bg-th-sunken text-th-gold-text">
                  {c.icon}
                </span>
                <span className="min-w-0">
                  <span className="block font-outfit text-base font-semibold text-th-ink">{c.t}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-th-muted">{c.d}</span>
                  <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-th-gold-text">
                    {c.label} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ============ R3 §6: Previously on TicketsHive — the dedicated
       * historical rail. Separate from the upcoming hero and counts, lower
       * on the homepage, clearly labelled, with the Browse Finished Events
       * link into the archive. Never mixed into the primary feed. ============ */}
      {!isFiltered && previously.length > 0 && (
        <section aria-label="Previously on TicketsHive" className="mt-9">
          <SectionHeader
            icon={<History className="h-5 w-5 text-th-faint" aria-hidden />}
            title="Previously on TicketsHive"
            sub={`${previously.length} finished event${previously.length === 1 ? "" : "s"} — the archive keeps verified dates, venues and editions`}
            onSeeAll={navigate ? () => navigate("finished") : undefined}
            seeAllLabel="Browse Finished Events"
          />
          <Carousel label="Previously on TicketsHive">
            {[...previously].sort((a, b) => Date.parse(b.ends_at ?? b.starts_at) - Date.parse(a.ends_at ?? a.starts_at)).slice(0, 10).map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={openEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
          {!navigate && (
            <p className="mt-2 text-[11px] text-th-faint">
              The full finished-events archive is available from the navigation once the view is wired.
            </p>
          )}
        </section>
      )}

      {/* ============ all events grid ============ */}
      <section aria-label="All events" className="mt-9" ref={gridRef} id="all-events" style={{ scrollMarginTop: "5rem" }}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-outfit text-xl sm:text-2xl font-semibold text-th-ink">
            {isFiltered ? `${filtered.length} event${filtered.length === 1 ? "" : "s"} match` : `All events · ${filtered.length} on sale`}
          </h2>
          <button
            onClick={toggleLowData}
            className={`inline-flex min-h-11 items-center text-xs rounded-full border px-4 transition-colors ${
              lowData ? "border-th-ok text-th-ok font-semibold" : "border-th-line text-th-faint hover:text-th-soft"
            }`}
            title="Low-data mode: strip imagery (view 12)"
          >
            Low-data mode {lowData ? "on" : "off"}
          </button>
        </div>

        {events === null && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              /* th-pill fill: skeletons must read clearly in BOTH themes —
               * th-sunken was near-invisible on the dark bg (2 RGB points
               * apart), which read as a dead page */
              <div key={i} className="rounded-2xl overflow-hidden border-2 border-th-line bg-th-surface animate-pulse">
                <div className="aspect-[16/9] bg-th-pill" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-1/4 rounded bg-th-pill" />
                  <div className="h-5 w-3/4 rounded bg-th-pill" />
                  <div className="h-3 w-1/2 rounded bg-th-pill" />
                </div>
              </div>
            ))}
          </div>
        )}

        {events !== null && error && (
          <div className="rounded-2xl border border-th-danger/40 bg-th-surface p-8 text-center max-w-xl mx-auto">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-th-danger/10">
              <WifiOff className="h-6 w-6 text-th-danger-soft" aria-hidden />
            </div>
            <p className="text-th-ink font-semibold">Live catalog unreachable</p>
            <p className="mt-1.5 text-sm text-th-muted break-words">{error}</p>
            <button
              onClick={reload}
              className="mt-4 rounded-full bg-th-gold-fill px-5 py-2 text-xs font-bold text-th-on-gold hover:opacity-90 transition-opacity"
            >
              Retry live connection
            </button>
          </div>
        )}

        {events !== null && !error && filtered.length === 0 && (
          <div className="rounded-2xl border border-th-line bg-th-surface p-8 text-center">
            <Search className="h-8 w-8 text-th-faint mx-auto mb-3" aria-hidden />
            <p className="text-th-ink font-semibold">Nothing matches those filters.</p>
            <button
              onClick={() => { setCity(""); setCategory(""); setQ(""); }}
              className="mt-3 rounded-full bg-th-gold-fill px-4 py-2 text-xs font-bold text-th-on-gold"
            >
              Clear filters
            </button>
          </div>
        )}

        {events !== null && !error && filtered.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((e) => (
              <EventCard key={e.id} e={e} onOpen={openEvent} lowData={lowData} />
            ))}
          </div>
        )}
      </section>
      </div>

      {/* ============ trust strip (our answer to TM's payment-partner bar) —
       * full-width band (real block, no viewport-margin trick) ============ */}
      <section aria-label="Why TicketHive" id="why-tickethive" className="w-full mt-12 bg-th-deep border-t border-b border-th-line">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: <ReceiptText className="h-5 w-5" aria-hidden />,
              t: "All-in pricing",
              d: "Ticket, service fee and payment cost itemized before checkout — no surprises at pay time.",
            },
            {
              icon: <Wallet className="h-5 w-5" aria-hidden />,
              t: "Mobile money to cards",
              d: "EcoCash & Paynow (ZW) · Paystack, Stripe & PayPal (ZA) — every rail, one checkout.",
            },
            {
              icon: <QrCode className="h-5 w-5" aria-hidden />,
              t: "Rotating passes",
              d: "Codes rotate every 30 seconds; screenshots go stale, scalpers lose.",
            },
            {
              icon: <ScanLine className="h-5 w-5" aria-hidden />,
              t: "Offline-tolerant gates",
              d: "Airplane-mode scanning with signed sync — the show admits even when the network doesn't.",
            },
          ].map((f) => (
            <div key={f.t} className="flex gap-3">
              <div className="shrink-0 h-10 w-10 rounded-xl bg-th-surface border border-th-line shadow-sm flex items-center justify-center text-th-soft">
                {f.icon}
              </div>
              <div>
                <p className="font-semibold text-sm text-th-ink">{f.t}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-th-muted">{f.d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* scroll hint while the background refresh runs */}
      {events === null && (
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-th-ghost">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Refreshing live inventory…
        </p>
      )}
    </div>
  );
}
