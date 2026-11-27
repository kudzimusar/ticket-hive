"use client";

/**
 * R3 CategoryView (agent A2) — a family landing page (Concerts / Sports /
 * Arts & Comedy / Family) at TM-category depth, re-expressed with live-engine
 * truth (teardown E3/E4):
 *
 *   TM: big category hero band            → ours: family label + LIVE count +
 *   engine-category badges over a real catalog cover
 *   TM: genre chip wall w/ event counts   → ours: family.discoverMore genres,
 *   every count computed from /api/events (zero-count genres stay clickable →
 *   honest "No … on sale right now — new shows weekly" state)
 *   TM: "All {family} →" chip              → ours: resets the genre filter
 *   TM: guide links                        → ours: the buying guide (help view)
 *   + the full-catalog link (search view)
 *
 * A1's mega-menus pass ?q=<genre.slug> — preselected here.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Compass, Megaphone, Upload } from "lucide-react";
import { engineFetch, type EventSummary } from "@/lib/engine";
import { familyBySlug, eventMatchesGenre, type TaxonomyEntry } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";
import { CATEGORY_META, EventCard, LoadingCards, EmptyState, PageHero, normEvents, soonest, statusEyebrow } from "./kit";

/** The organizer-submission entry (TH-CATALOG-INGEST-UX-01 §7): shown where
 * the live catalog has nothing on sale for a family or genre. Honest by
 * construction — it offers the SUBMISSION path (review, then inventory),
 * never a promise about future listings; and it pre-orients the form
 * (family + genre ride the params) without touching inventory claims. */
function OrganizerCtaCard({
  familyLabel,
  genreName,
  familySlug,
  genreSlug,
  navigate,
}: {
  familyLabel: string;
  genreName?: string;
  familySlug: string;
  genreSlug?: string;
  navigate: ViewProps["navigate"];
}) {
  const what = genreName ?? familyLabel;
  return (
    <section
      aria-label={`Organize ${what.toLowerCase()}`}
      className="relative overflow-hidden rounded-2xl border border-th-gold/35 bg-th-surface p-6 sm:p-7"
    >
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(ellipse_at_80%_20%,rgba(246,196,83,0.10),transparent_60%)]"
        aria-hidden
      />
      <div className="relative">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">
          <Megaphone className="h-3.5 w-3.5" aria-hidden /> For organizers
        </p>
        <h3 className="mt-2 max-w-lg font-outfit text-lg sm:text-xl font-bold leading-snug text-th-ink">
          Organizing {genreName ? `a ${genreName.toLowerCase()}` : `in ${familyLabel.toLowerCase()}`} event?
        </h3>
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-th-muted">
          Nothing sells here until organizers list it. Submit yours for review — our catalogue team verifies facts,
          rights and identity, then works with you to put real inventory on sale. Multiple events? Bring the
          spreadsheet. Nothing is promised, nothing is listed, until it is real.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => navigate("submit", { id: "organizer_event", family: familySlug, ...(genreSlug ? { genre: genreSlug } : {}) })}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            Submit your event <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
          <button
            onClick={() => navigate("submit", { id: "promoter_tour", family: familySlug, ...(genreSlug ? { genre: genreSlug } : {}) })}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden /> Many events? The spreadsheet lane
          </button>
        </div>
      </div>
    </section>
  );
}

export function CategoryView({ params, navigate }: ViewProps) {
  const family = familyBySlug(params.id);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [genreSlug, setGenreSlug] = useState<string | null>(
    family?.discoverMore.some((g) => g.slug === params.q) ? (params.q ?? null) : null,
  );

  useEffect(() => {
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events")
      .then((d) => alive && setEvents(normEvents(d.events)))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, []);

  const familyEvents = useMemo(
    () => (events && family ? events.filter((e) => family.engineCategories.includes(e.category)) : []),
    [events, family],
  );

  const genre = useMemo<TaxonomyEntry | undefined>(
    () => family?.discoverMore.find((g) => g.slug === genreSlug),
    [family, genreSlug],
  );

  const shown = useMemo(
    () => (genre ? familyEvents.filter((e) => eventMatchesGenre(e, genre)) : familyEvents),
    [familyEvents, genre],
  );

  /** live match count per genre chip — computed, never curated */
  const genreCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of family?.discoverMore ?? []) {
      m.set(g.slug, familyEvents.filter((e) => eventMatchesGenre(e, g)).length);
    }
    return m;
  }, [family, familyEvents]);

  if (!family) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-th-muted">Unknown category.</p>
        <button onClick={() => navigate("home")} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-th-ink underline">
          Back to Discover
        </button>
      </div>
    );
  }

  const catCounts = new Map<string, number>();
  for (const e of familyEvents) catCounts.set(e.category, (catCounts.get(e.category) ?? 0) + 1);

  const heroCover = soonest(familyEvents)[0]?.cover;
  const eyebrow = heroCover ? soonest(familyEvents)[0] : undefined;

  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors ${
      active
        ? "border-th-gold-fill bg-th-gold-fill font-bold text-th-on-gold"
        : "border-th-line text-th-soft hover:border-th-faint hover:text-th-ink"
    }`;

  return (
    <div className="space-y-6">
      {/* hero band (E3): family label + live count + real cover */}
      <PageHero
        eyebrow="Category"
        title={family.label}
        cover={heroCover}
        meta={
          <span suppressHydrationWarning>
            {familyEvents.length} live event{familyEvents.length === 1 ? "" : "s"} on sale · updated live
          </span>
        }
      >
        <div className="mt-3 flex flex-wrap gap-2">
          {family.engineCategories.map((c) => (
            <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-deep/70 backdrop-blur px-3 py-1.5 text-xs font-medium text-th-soft">
              {CATEGORY_META[c]?.icon}
              {CATEGORY_META[c]?.label ?? c}
              <span className="text-[10px] text-th-faint">{catCounts.get(c) ?? 0}</span>
            </span>
          ))}
        </div>
        {eyebrow && statusEyebrow(eyebrow) && (
          <p className="mt-2 text-xs text-th-soft">
            Next up: <span className="font-semibold text-th-ink">{eyebrow.title}</span>
          </p>
        )}
      </PageHero>

      {/* genre chips (E4): popular shortlist, then the alphabetical directory */}
      <section aria-label={`${family.label} genres`} className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setGenreSlug(null)} aria-pressed={genreSlug === null} className={chip(genreSlug === null)}>
            All {family.label} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
          {family.popular.map((g) => (
            <button key={g.slug} onClick={() => setGenreSlug(g.slug)} aria-pressed={genreSlug === g.slug} className={chip(genreSlug === g.slug)}>
              {g.name} <span className={`text-[10px] ${genreSlug === g.slug ? "text-th-on-gold/70" : "text-th-ghost"}`}>{genreCounts.get(g.slug) ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-th-line pt-3">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">Discover more</span>
          {family.discoverMore.map((g) => (
            <button
              key={g.slug}
              onClick={() => setGenreSlug(g.slug)}
              aria-pressed={genreSlug === g.slug}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors ${
                genreSlug === g.slug
                  ? "border-th-gold-fill bg-th-sunken font-semibold text-th-ink"
                  : (genreCounts.get(g.slug) ?? 0) === 0
                    ? "border-th-line text-th-ghost hover:text-th-muted"
                    : "border-th-line text-th-muted hover:border-th-faint hover:text-th-ink"
              }`}
            >
              {g.name}
              <span className="text-[10px] text-th-ghost">{genreCounts.get(g.slug) ?? 0}</span>
            </button>
          ))}
        </div>
      </section>

      {/* the grid: live events for the family or the selected genre — when
       * the live catalog has nothing here, the empty state stays honest
       * (no "weekly" promises) and the organizer CTA opens the submission
       * path (TH-CATALOG-INGEST-UX-01 §7: cricket first, every family/genre
       * gets the same contextual behavior). */}
      {events === null ? (
        <LoadingCards />
      ) : shown.length === 0 ? (
        <div className="space-y-4">
          {genre ? (
            <EmptyState
              title={`No ${genre.name} events on sale right now`}
              body={`${genre.name} listings appear when organizers publish real inventory — nothing here is on sale today.`}
              actionLabel={`All ${family.label}`}
              onAction={() => setGenreSlug(null)}
            />
          ) : (
            <EmptyState
              title={`Nothing on sale in ${family.label} right now`}
              body={`${family.label} listings appear when organizers publish real inventory — browse the other categories meanwhile.`}
              actionLabel="Browse all events"
              onAction={() => navigate("search")}
            />
          )}
          <OrganizerCtaCard
            familyLabel={family.label}
            genreName={genre?.name}
            familySlug={family.slug}
            genreSlug={genre?.slug}
            navigate={navigate}
          />
        </div>
      ) : (
        <section aria-label={`${genre ? genre.name : family.label} events`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-th-faint">
              {genre ? `${genre.name} · ${shown.length} event${shown.length === 1 ? "" : "s"}` : `All ${family.label} · ${shown.length} event${shown.length === 1 ? "" : "s"}`}
            </p>
            {genre && (
              <button onClick={() => setGenreSlug(null)} className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-th-soft hover:text-th-ink">
                All {family.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((e) => (
              <EventCard key={e.id} e={e} onOpen={(slug) => navigate("event", { id: slug })} />
            ))}
          </div>
        </section>
      )}

      {/* guide links (real destinations only) */}
      <section aria-label="Guides" className="grid gap-4 sm:grid-cols-2">
        <button
          onClick={() => navigate("help")}
          className="group rounded-2xl border border-th-line bg-th-surface p-5 text-left hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
        >
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">
            <Compass className="h-3.5 w-3.5" aria-hidden /> Guide · How buying works
          </p>
          <h3 className="mt-1.5 font-outfit text-base font-semibold text-th-ink">
            {family.label} tickets, all-in
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-th-muted">
            Seats, queues, all-in pricing and instant passes — the {family.label.toLowerCase()} buying guide, start to finish.
          </p>
          <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-th-soft group-hover:text-th-ink">
            Read the guide <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </button>
        <button
          onClick={() => navigate("search")}
          className="group rounded-2xl border border-th-line bg-th-surface p-5 text-left hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">Guide · The full catalog</p>
          <h3 className="mt-1.5 font-outfit text-base font-semibold text-th-ink">Search every event on sale</h3>
          <p className="mt-1 text-xs leading-relaxed text-th-muted">
            {events ? `${events.length} events across all categories and cities` : "Every event across all categories and cities"} — filter by date, city and keyword.
          </p>
          <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-th-soft group-hover:text-th-ink">
            Open search <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </button>
      </section>
    </div>
  );
}
