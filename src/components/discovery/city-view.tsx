"use client";

/**
 * R3 CityView (agent A2) — the /discover/{city} page (E5): city hero, VENUE
 * rails (this city's events grouped by real venue → venue pages), the event
 * grid and LOCAL guide cards computed from what is actually on sale in the
 * city (category guides + weekend guide — zero fictional programming).
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Building2, CalendarDays, ChevronRight, MapPin } from "lucide-react";
import { engineFetch, type EventSummary } from "@/lib/engine";
import { cityBySlug } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";
import { CATEGORY_META, CATEGORY_ORDER, EventCard, LoadingCards, EmptyState, PageHero, dayParts, normEvents, soonest } from "./kit";

/** the next Fri–Sun window with events in THIS city (honest weekend guide —
 * never fakes a “happening this weekend” label when the window is empty) */
function nextWeekendInCity(events: EventSummary[]): { label: string; events: EventSummary[] } | null {
  if (events.length === 0) return null;
  const DAY = 86_400_000;
  const d = new Date();
  const daysToFri = (5 - d.getDay() + 7) % 7;
  const friday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysToFri).getTime();
  for (let w = 0; w < 26; w++) {
    const start = friday + w * 7 * DAY;
    const end = start + 3 * DAY;
    const inWindow = events.filter((e) => {
      const t = new Date(e.starts_at).getTime();
      return t >= start && t < end;
    });
    if (inWindow.length) {
      const f = new Date(start);
      const s = new Date(end - DAY);
      const fmt = (x: Date) => x.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      return { label: `${fmt(f)}–${fmt(s)}`, events: inWindow };
    }
  }
  return null;
}

export function CityView({ params, navigate }: ViewProps) {
  const city = cityBySlug(params.id);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  /* local guide chips: real per-category counts, click = filter the grid */
  const [catFilter, setCatFilter] = useState<string>("");

  useEffect(() => {
    if (!city) return;
    let alive = true;
    engineFetch<{ events: EventSummary[] }>(`/api/events?city=${encodeURIComponent(city.name)}`)
      .then((d) => alive && setEvents(normEvents(d.events)))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [city]);

  /** group this city's events by real venue → venue-page links */
  const venues = useMemo(() => {
    if (!events) return [];
    const byVenue = new Map<string, EventSummary[]>();
    for (const e of events) byVenue.set(e.venue, [...(byVenue.get(e.venue) ?? []), e]);
    return [...byVenue.entries()]
      .map(([name, evts]) => ({ name, count: evts.length, next: soonest(evts)[0] }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [events]);

  const catCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events ?? []) m.set(e.category, (m.get(e.category) ?? 0) + 1);
    return m;
  }, [events]);

  const shown = useMemo(
    () => (catFilter ? (events ?? []).filter((e) => e.category === catFilter) : (events ?? [])),
    [events, catFilter],
  );

  /* the next Fri–Sun window with events in THIS city (computed directly —
   * cheap, and the weekend guide is honest: empty window renders nothing) */
  const weekend = events && events.length > 0 ? nextWeekendInCity(events) : null;

  if (!city) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-th-muted">Unknown city.</p>
        <button onClick={() => navigate("cities")} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-th-ink underline">
          All cities
        </button>
      </div>
    );
  }

  const heroCover = events && events.length > 0 ? soonest(events)[0]?.cover : undefined;
  const weekendFilter = weekend?.events ?? [];
  const topCats = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow="City"
        title={city.name}
        cover={heroCover}
        meta={
          <span suppressHydrationWarning>
            {city.country} · {events?.length ?? "…"} live event{(events?.length ?? 1) === 1 ? "" : "s"} on sale
          </span>
        }
      >
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={() => navigate("cities")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-th-line bg-th-deep/70 backdrop-blur px-4 text-xs font-semibold text-th-soft hover:text-th-ink transition-colors"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden /> All cities
          </button>
          <button
            onClick={() => navigate("search", { city: city.name })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-th-line bg-th-deep/70 backdrop-blur px-4 text-xs font-semibold text-th-soft hover:text-th-ink transition-colors"
          >
            Search {city.name} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </PageHero>

      {events === null ? (
        <LoadingCards />
      ) : events.length === 0 ? (
        <EmptyState
          title={`Nothing on sale in ${city.name} right now`}
          body="New shows are announced weekly — browse the other cities meanwhile."
          actionLabel="Browse all cities"
          onAction={() => navigate("cities")}
        />
      ) : (
        <>
          {/* venue rails (E5): this city's real venues → venue pages */}
          <section aria-label={`Venues in ${city.name}`}>
            <h2 className="mb-3 font-outfit text-xl font-semibold text-th-ink">Venues in {city.name}</h2>
            <div className="max-h-96 overflow-y-auto thin-scrollbar pr-1">
              <ul className="space-y-2">
                {venues.map((v) => (
                  <li key={v.name}>
                    <button
                      onClick={() => navigate("venue", { id: encodeURIComponent(v.name) })}
                      className="group flex w-full items-center gap-4 rounded-xl border border-th-line bg-th-surface p-4 text-left
                        hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-th-line bg-th-sunken text-th-soft">
                        <Building2 className="h-5 w-5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-th-ink">{v.name}</span>
                        <span className="mt-0.5 block text-xs text-th-muted">
                          {v.count} upcoming event{v.count === 1 ? "" : "s"}
                          {v.next ? ` · next ${dayParts(v.next.starts_at).mon} ${dayParts(v.next.starts_at).day}` : ""}
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-th-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* local guide cards — only what is actually on sale here */}
          <section aria-label={`Local guides for ${city.name}`}>
            <h2 className="mb-3 font-outfit text-xl font-semibold text-th-ink">Going out in {city.name}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {weekend && (
                <button
                  onClick={() => setCatFilter("")}
                  className="group rounded-2xl border border-th-line bg-th-surface p-5 text-left hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                >
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden /> Weekend guide
                  </p>
                  <h3 className="mt-1.5 font-outfit text-base font-semibold text-th-ink">{weekend.label} in {city.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-th-muted">
                    {weekendFilter.length} live event{weekendFilter.length === 1 ? "" : "s"} that weekend — real dates, computed from the calendar.
                  </p>
                </button>
              )}
              {topCats.map(([cat, n]) => (
                <button
                  key={cat}
                  onClick={() => setCatFilter(cat === catFilter ? "" : cat)}
                  aria-pressed={cat === catFilter}
                  className={`group rounded-2xl border p-5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none ${
                    cat === catFilter ? "border-th-gold-fill bg-th-sunken" : "border-th-line bg-th-surface hover:bg-th-sunken"
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">
                    {CATEGORY_META[cat]?.icon} Local guide
                  </p>
                  <h3 className="mt-1.5 font-outfit text-base font-semibold text-th-ink">
                    {CATEGORY_META[cat]?.label ?? cat} in {city.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-th-muted">
                    {n} event{n === 1 ? "" : "s"} on sale — tap to filter the city calendar.
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* the city's event calendar */}
          <section aria-label={`Events in ${city.name}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-outfit text-xl font-semibold text-th-ink">
                {catFilter ? `${CATEGORY_META[catFilter]?.label ?? catFilter} · ` : ""}{shown.length} event{shown.length === 1 ? "" : "s"} in {city.name}
              </h2>
              {catFilter && (
                <button onClick={() => setCatFilter("")} className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-th-soft hover:text-th-ink">
                  All {city.name} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_ORDER.filter((c) => (catCounts.get(c) ?? 0) > 0).map((c) => (
                <button
                  key={c}
                  onClick={() => setCatFilter(c === catFilter ? "" : c)}
                  aria-pressed={c === catFilter}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors ${
                    c === catFilter ? "border-th-gold-fill bg-th-sunken font-semibold text-th-ink" : "border-th-line text-th-muted hover:text-th-ink"
                  }`}
                >
                  {CATEGORY_META[c]?.icon} {CATEGORY_META[c]?.label}
                  <span className="text-[10px] text-th-ghost">{catCounts.get(c) ?? 0}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((e) => (
                <EventCard key={e.id} e={e} onOpen={(slug) => navigate("event", { id: slug })} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
