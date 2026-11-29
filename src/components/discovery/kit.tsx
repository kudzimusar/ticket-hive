"use client";

/**
 * R3 discovery kit (agent A2, TH-REA-GAP-CLOSURE-R2-R8-01) — the shared
 * primitives for the discovery surfaces: ONE event-card anatomy, ONE engine
 * category vocabulary, honest status eyebrows and organizer analytics, all
 * computed from the live engine catalog. Truth layer: nothing renders a
 * count, badge or eyebrow it did not derive from real /api/events rows
 * (empty genres show honest empty states, never fictional inventory).
 *
 * R3 (TH-DISCOVERY-RELEVANCE-MAP-01): lifecycle-aware cards — the full-width
 * red FINISHED ribbon, the View Past Event action, the text-led identity
 * card for rights-uncleared events and the shared upcoming/finished
 * formatting. One anatomy, every surface (directive §5.1).
 */
import { ArrowRight, CalendarCheck, Church, History, MapPin, Mic, Music, Tent, Theater, Ticket, TrendingUp, Trophy, Zap } from "lucide-react";
import { fmtMinorRetail, inFinishedArchive, inUpcomingFeed, type EventSummary } from "@/lib/engine";
import { FAMILIES, eventMatchesGenre, type Family, type TaxonomyEntry } from "@/lib/taxonomy";

/* ---------------- engine category vocabulary (display-only aliasing) ------- */
/* The seeded catalog carries "gospel"/"festival" ids on some rows — normalized
 * to the chip vocabulary so labels, counts, chips and guides all agree. */

export const CATEGORY_ALIAS: Record<string, string> = { gospel: "faith", festival: "festivals" };

export const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode }> = {
  music: { label: "Music", icon: <Music className="h-3.5 w-3.5" aria-hidden /> },
  festivals: { label: "Festivals", icon: <Tent className="h-3.5 w-3.5" aria-hidden /> },
  comedy: { label: "Comedy", icon: <Mic className="h-3.5 w-3.5" aria-hidden /> },
  sports: { label: "Sports", icon: <Trophy className="h-3.5 w-3.5" aria-hidden /> },
  faith: { label: "Gospel", icon: <Church className="h-3.5 w-3.5" aria-hidden /> },
  arts: { label: "Theatre & Arts", icon: <Theater className="h-3.5 w-3.5" aria-hidden /> },
};
export const CATEGORY_ORDER = ["music", "festivals", "comedy", "sports", "faith", "arts"];

export function categoryLabel(cat: string): string {
  return CATEGORY_META[CATEGORY_ALIAS[cat] ?? cat]?.label ?? cat;
}

/** normalize one event's category to the display vocabulary */
export function normEvent(e: EventSummary): EventSummary {
  return CATEGORY_ALIAS[e.category] ? { ...e, category: CATEGORY_ALIAS[e.category] } : e;
}
export function normEvents(events: EventSummary[]): EventSummary[] {
  return events.map(normEvent);
}

/* ---------------- catalog math --------------------------------------------- */

export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}
export function minRemaining(e: EventSummary): number {
  return e.tiers.reduce((min, t) => Math.min(min, t.remaining), Number.POSITIVE_INFINITY);
}
export function totalRemaining(e: EventSummary): number {
  return e.tiers.reduce((sum, t) => sum + t.remaining, 0);
}
export function soonest(events: EventSummary[]): EventSummary[] {
  return [...events].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}
export function dayParts(iso: string): { day: string; mon: string; wd: string } {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-GB", { day: "2-digit" }),
    mon: d.toLocaleDateString("en-GB", { month: "short" }).toUpperCase(),
    wd: d.toLocaleDateString("en-GB", { weekday: "short" }),
  };
}

/* ---------------- status eyebrow (E8) — computed, never faked -------------- */
/** The mosaic/card eyebrow from REAL starts_at + status: "ON SALE NOW" for
 * on-sale inventory, "ENDS SOON" when the run is inside 3 days, "SOLD OUT"
 * when the engine says so. Unknown statuses render nothing (no guess). */
export function statusEyebrow(e: EventSummary): { text: string; tone: "ok" | "warn" | "danger" } | null {
  if (e.status === "SOLD_OUT" || (e.tiers.length > 0 && minRemaining(e) <= 0)) {
    return { text: "Sold out", tone: "danger" };
  }
  if (e.status === "ON_SALE") {
    return daysUntil(e.starts_at) <= 3 ? { text: "Ends soon", tone: "warn" } : { text: "On sale now", tone: "ok" };
  }
  return null;
}

const EYEBROW_TONES: Record<"ok" | "warn" | "danger", string> = {
  ok: "bg-th-ok-fill text-th-on-gold",
  warn: "bg-th-warn-fill text-th-on-gold",
  danger: "bg-th-danger-fill text-th-on-gold",
};

export function StatusEyebrow({ e }: { e: EventSummary }) {
  const s = statusEyebrow(e);
  if (!s) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] ${EYEBROW_TONES[s.tone]}`}>
      {s.tone === "ok" ? null : s.tone === "warn" ? <Zap className="h-3 w-3" aria-hidden /> : null}
      {s.text}
    </span>
  );
}

/* ---------------- past-event labelling (agent F, R2 task 3-b) -------------- */
/* The engine lists PUBLISHED events regardless of date (honest history, not
 * just bookable inventory), so profile surfaces must separate the two: any
 * event whose starts_at is before now is history — never counted, sorted or
 * badged as "upcoming". Quiet by design: same pill anatomy as the status
 * eyebrow, muted tone, no marketing claim.
 * R3: isPastEvent now defers to the server-authoritative lifecycle field
 * (with the legacy date check as a belt-and-braces fallback for cached
 * pre-R3 payloads). */
export function isPastEvent(e: Pick<EventSummary, "starts_at" | "lifecycle">): boolean {
  if (e.lifecycle) return inFinishedArchive(e);
  return new Date(e.starts_at).getTime() < Date.now();
}

/** the muted "Past" pill — history is labelled, not hidden */
export function PastBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-th-line bg-th-surface px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-muted">
      Past
    </span>
  );
}

/* ---------------- R3 §5.1: the FINISHED ribbon ------------------------------ */
/* The Owner's exact visual requirement: FULL-WIDTH horizontal ribbon across
 * the upper area of the event poster, red #B4232D, white bold uppercase
 * type, 32–44px responsive height, high contrast, no diagonal, no corner
 * badge, no animation. The poster remains recognizable beneath it. */
export function FinishedRibbon() {
  return (
    <div
      aria-label="This event has finished"
      className="absolute inset-x-0 top-0 z-20 flex h-8 items-center justify-center bg-[#B4232D] sm:h-10"
    >
      <span className="font-outfit text-sm font-bold uppercase tracking-[0.22em] text-white sm:text-base">
        Finished
      </span>
    </div>
  );
}

/* ---------------- R3 §8.5: the text-led identity card ----------------------- */
/* The honest fallback for events without approved artwork: an elegant
 * typographic treatment built from confirmed facts — NEVER another artist's
 * concert image or an unrelated generic category photograph (directive §8,
 * acceptance T17). */
export function TextLedCard({ title, categoryLabel, city, compact }: { title: string; categoryLabel: string; city: string; compact?: boolean }) {
  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#100C07] p-4 text-center"
      aria-label={`${title} — typographic event card (official artwork pending rights clearance)`}
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(246,196,83,0.14),transparent_60%)]" aria-hidden />
      <div className="absolute inset-0 opacity-[0.07]" aria-hidden
        style={{ backgroundImage: "repeating-linear-gradient(135deg, #F6C453 0, #F6C453 1px, transparent 1px, transparent 14px)" }} />
      <p className="relative text-[9px] font-bold uppercase tracking-[0.24em] text-th-eyebrow">{categoryLabel}</p>
      <p className={`relative mt-1.5 font-outfit font-semibold leading-tight text-th-ink ${compact ? "text-base" : "text-lg sm:text-xl"}`}>
        {title}
      </p>
      <p className="relative mt-1 text-[10px] uppercase tracking-[0.18em] text-th-muted">{city}</p>
    </div>
  );
}

/** The event-card media area: approved official art when the rights allow
 * it (media_mode OFFICIAL_ASSET), the typographic identity card otherwise. */
export function EventCardMedia({ e, aspect = "aspect-[16/9]" }: { e: EventSummary; aspect?: string }) {
  const cat = CATEGORY_META[e.category] ?? { label: e.category, icon: null };
  const finished = inFinishedArchive(e);
  const official = e.media_mode === "OFFICIAL_ASSET" && !!e.cover;
  return (
    <div className={`th-photo relative ${aspect} overflow-hidden bg-th-deep`}>
      {official ? (
        <img
          src={e.cover}
          alt={`${e.title} — official event artwork`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      ) : (
        <TextLedCard title={e.title} categoryLabel={cat.label} city={e.city} />
      )}
      {finished ? <FinishedRibbon /> : (
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#100C07]/80 to-transparent" aria-hidden />
      )}
      {!finished && (
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-soft">
            {cat.icon} {cat.label}
          </span>
          <span className="rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-2 py-1 text-[10px] font-bold tracking-widest text-th-ink">
            {e.country}
          </span>
        </div>
      )}
      {!finished && (
        <div className="absolute bottom-2.5 left-2.5">
          <StatusEyebrow e={e} />
        </div>
      )}
    </div>
  );
}

/* ---------------- the event card (one anatomy across discovery) ------------ */

export function EventCard({
  e,
  onOpen,
  wide,
}: {
  e: EventSummary;
  onOpen: (slug: string) => void;
  wide?: boolean;
}) {
  const cat = CATEGORY_META[e.category] ?? { label: e.category, icon: null };
  const dp = dayParts(e.starts_at);
  const finished = inFinishedArchive(e);
  return (
    <button
      onClick={() => onOpen(e.slug)}
      className={`group relative text-left rounded-2xl overflow-hidden border border-th-line bg-th-surface shadow-sm
        hover:shadow-md hover:-translate-y-0.5
        transition-all duration-300 focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none
        ${wide ? "w-[280px] sm:w-[320px]" : ""}`}
    >
      <EventCardMedia e={e} />

      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="shrink-0 rounded-xl border border-th-line bg-th-sunken px-2.5 py-1.5 text-center leading-none">
            <p className="text-[9px] font-bold tracking-widest text-th-faint">{dp.mon}</p>
            <p className="font-outfit text-xl font-bold text-th-ink tabular-nums mt-0.5">{dp.day}</p>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-outfit text-base sm:text-lg font-semibold text-th-ink leading-snug line-clamp-2">{e.title}</h3>
            <p className="mt-1 text-xs sm:text-sm text-th-muted flex items-center gap-1 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{e.venue}, {e.city}</span>
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-end justify-between gap-2">
          {finished ? (
            /* §5.1: no purchase CTA on finished events — View Past Event */
            <>
              <div>
                <p className="text-[9px] uppercase tracking-[0.14em] text-th-faint">Concluded</p>
                <p className="font-outfit text-sm font-semibold text-th-ink">
                  {dp.wd} {dp.mon} {dp.day}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-th-line bg-th-sunken px-3 py-1.5 text-xs font-semibold text-th-muted">
                <History className="h-3.5 w-3.5" aria-hidden />
                View past event
              </span>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>
    </button>
  );
}

/* ---------------- organizer analytics (rails + artist pages) --------------- */

export interface OrganizerStat {
  name: string;
  count: number;
  events: EventSummary[];
  /** dominant taxonomy genre across their events (keyword-matched, may be undefined) */
  genre?: TaxonomyEntry;
  /** dominant nav family for the breadcrumb */
  family?: Family;
  cities: string[];
  next?: EventSummary;
}

/** the family whose engine categories contain this category (FAMILIES order wins ties) */
export function familyForCategory(cat: string): Family | undefined {
  return FAMILIES.find((f) => f.engineCategories.includes(CATEGORY_ALIAS[cat] ?? cat));
}

/** Top organizers by live event count, each genre-badged via taxonomy keyword match. */
export function organizerStats(events: EventSummary[], n: number): OrganizerStat[] {
  const byOrg = new Map<string, EventSummary[]>();
  for (const e of events) {
    const k = e.organizer ?? "";
    if (!k) continue;
    byOrg.set(k, [...(byOrg.get(k) ?? []), e]);
  }
  const stats: OrganizerStat[] = [...byOrg.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, n)
    .map(([name, evts]) => {
      // dominant genre: the taxonomy entry matching the most of their events.
      // Ties prefer KEYWORDED entries over no-keyword catch-alls ("More
      // Sports") — a title/organizer text match is stronger evidence than a
      // bare category match, so a comedy organizer never badges as sports
      // just because their fixture count ties (Kasi Laughs, verified live).
      let genre: TaxonomyEntry | undefined;
      let best = 0;
      let bestSpecific = false;
      for (const f of FAMILIES) {
        for (const g of f.discoverMore) {
          const hits = evts.filter((e) => eventMatchesGenre(e, g)).length;
          const specific = !!(g.keywords && g.keywords.length > 0);
          if (hits > best || (hits === best && hits > 0 && specific && !bestSpecific)) {
            best = hits;
            bestSpecific = specific;
            genre = g;
          }
        }
      }
      const catCount = new Map<string, number>();
      for (const e of evts) {
        const c = CATEGORY_ALIAS[e.category] ?? e.category;
        catCount.set(c, (catCount.get(c) ?? 0) + 1);
      }
      const dominantCat = [...catCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? evts[0]?.category;
      return {
        name,
        count: evts.length,
        events: evts,
        genre,
        family: familyForCategory(dominantCat),
        cities: [...new Set(evts.map((e) => e.city))],
        next: soonest(evts)[0],
      };
    });
  return stats;
}

/* ---------------- artist rail card (used by the home rails) ---------------- */

export function ArtistCard({
  stat,
  onOpen,
  kindLabel,
}: {
  stat: OrganizerStat;
  onOpen: () => void;
  kindLabel?: string;
}) {
  const catLabel = stat.genre?.name ?? stat.events[0]?.category ?? "Events";
  const officialCover = stat.events.find((e) => e.media_mode === "OFFICIAL_ASSET" && e.cover)?.cover;
  return (
    <button
      onClick={onOpen}
      className="group w-[240px] sm:w-[260px] shrink-0 text-left rounded-2xl overflow-hidden border border-th-line bg-th-surface shadow-sm
        hover:shadow-md hover:-translate-y-0.5 transition-all duration-300
        focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
    >
      <div className="th-photo relative h-28 overflow-hidden bg-th-deep">
        {officialCover ? (
          <img src={officialCover} alt="" aria-hidden loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          /* R3 §8: no approved artwork → the typographic identity treatment,
           * never a generic category photograph under a real artist name. */
          <TextLedCard title={stat.name} categoryLabel={kindLabel ?? catLabel} city={stat.cities[0] ?? ""} compact />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#100C07]/80 to-transparent" aria-hidden />
        {stat.genre && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-soft">
            {stat.genre.name}
          </span>
        )}
        <span className="absolute bottom-2 right-2 rounded-full border border-th-line bg-th-deep/85 backdrop-blur px-2 py-1 text-[10px] font-bold tracking-widest text-th-ink">
          {stat.cities.length} cit{stat.cities.length === 1 ? "y" : "ies"}
        </span>
      </div>
      <div className="p-4">
        <h3 className="font-outfit text-base font-semibold text-th-ink leading-snug line-clamp-2">{stat.name}</h3>
        <p className="mt-1 text-xs text-th-muted truncate">
          {kindLabel ?? "Artist"} · {stat.count} live event{stat.count === 1 ? "" : "s"}
        </p>
        {stat.next && (
          <p className="mt-1.5 text-xs font-semibold text-th-gold-text">
            Next: {dayParts(stat.next.starts_at).mon} {dayParts(stat.next.starts_at).day} · {stat.next.city}
          </p>
        )}
      </div>
    </button>
  );
}

/* ---------------- loading + honest empty states ----------------------------- */

export function LoadingCards({ n = 6, rows = "grid" }: { n?: number; rows?: "grid" | "list" }) {
  if (rows === "list") {
    return (
      <div className="space-y-3">
        {Array.from({ length: n }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-th-pill" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border-2 border-th-line bg-th-surface animate-pulse">
          <div className="aspect-[16/9] bg-th-pill" />
          <div className="p-4 space-y-2.5">
            <div className="h-3 w-1/4 rounded bg-th-pill" />
            <div className="h-5 w-3/4 rounded bg-th-pill" />
            <div className="h-3 w-1/2 rounded bg-th-pill" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-th-line bg-th-surface p-8 text-center">
      <p className="text-sm font-semibold text-th-ink">{title}</p>
      <p className="mt-1 text-xs text-th-muted">{body}</p>
      {actionLabel && onAction && (
        <button onClick={onAction} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold hover:opacity-90 transition-opacity">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/* ---------------- shared hero band ------------------------------------------ */

export function PageHero({
  eyebrow,
  title,
  meta,
  cover,
  children,
}: {
  eyebrow: string;
  title: string;
  meta?: React.ReactNode;
  cover?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative w-full overflow-hidden rounded-2xl border border-th-line bg-[#100C07]">
      {cover ? <img src={cover} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-40" /> : null}
      <div className="absolute inset-0 bg-gradient-to-b from-[#100C07]/70 via-[#100C07]/60 to-[#100C07]" aria-hidden />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(246,196,83,0.12),transparent_55%)]" aria-hidden />
      <div className="th-photo relative p-6 sm:p-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">{eyebrow}</p>
        <h1 className="mt-1 font-outfit text-2xl sm:text-4xl font-bold leading-tight text-th-ink">{title}</h1>
        {meta ? <div className="mt-2 text-sm text-th-soft">{meta}</div> : null}
        {children}
      </div>
    </section>
  );
}

/* small inline trend icon re-export for consistent rails */
export function TrendIcon() {
  return <TrendingUp className="h-3.5 w-3.5" aria-hidden />;
}
