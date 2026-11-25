"use client";

/**
 * R3 CitiesView (agent A2) — the full city directory (E5): POPULAR shortlist,
 * the A–Z directory and the other live markets, every tile carrying its REAL
 * live event count from /api/events (a city with 0 events says so honestly
 * rather than hiding the licensing reality).
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Globe2, MapPin } from "lucide-react";
import { engineFetch, MARKET_LABELS, type EventSummary } from "@/lib/engine";
import { CITIES, OTHER_MARKET_CITIES, POPULAR_CITIES } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";
import { LoadingCards, PageHero, normEvents, soonest } from "./kit";

export function CitiesView({ navigate }: ViewProps) {
  const [events, setEvents] = useState<EventSummary[] | null>(null);

  useEffect(() => {
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events")
      .then((d) => alive && setEvents(normEvents(d.events)))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, []);

  /** live count per city name (engine truth — no curated "popular" fiction) */
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events ?? []) m.set(e.city, (m.get(e.city) ?? 0) + 1);
    return m;
  }, [events]);

  const az = useMemo(() => [...CITIES].sort((a, b) => a.name.localeCompare(b.name)), []);

  const heroCover = events && events.length > 0 ? soonest(events)[0]?.cover : undefined;
  const total = counts.size;

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow="Directory"
        title="Browse every city"
        cover={heroCover}
        meta={
          events ? (
            <span suppressHydrationWarning>
              {events.length} events on sale across {total} live cit{total === 1 ? "y" : "ies"} · Zimbabwe &amp; South Africa live now, KE · NG · GH next
            </span>
          ) : (
            "Every TicketHive market city"
          )
        }
      />

      {events === null ? (
        <LoadingCards n={3} />
      ) : (
        <>
          {/* POPULAR (E5) */}
          <section aria-label="Popular cities">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-th-faint">Popular</h2>
              <button onClick={() => navigate("search")} className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-th-soft hover:text-th-ink">
                Search all cities <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {POPULAR_CITIES.map((c) => {
                const n = counts.get(c.name) ?? 0;
                const next = events.find((e) => e.city === c.name);
                return (
                  <button
                    key={c.slug}
                    onClick={() => navigate("city", { id: c.slug })}
                    className="group th-photo relative min-h-[120px] rounded-2xl overflow-hidden border border-th-line bg-th-surface text-left
                      hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                  >
                    {next?.cover ? (
                      <img src={next.cover} alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-35 group-hover:opacity-45 transition-opacity" />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1A140D] via-[#1A140D]/60 to-transparent" aria-hidden />
                    <div className="relative flex h-full flex-col p-4">
                      <p className="inline-flex items-center gap-1.5 font-outfit text-lg font-semibold text-th-ink">
                        <MapPin className="h-4 w-4 text-th-gold" aria-hidden /> {c.name}
                      </p>
                      <p className="mt-0.5 text-xs text-th-muted">{c.country}</p>
                      <p className="mt-auto pt-2 text-xs font-semibold text-th-gold-text">
                        {n > 0 ? `${n} event${n === 1 ? "" : "s"} on sale` : "Nothing on sale right now"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* A–Z directory */}
          <section aria-label="All cities A to Z">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-th-faint">Discover more</h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
              {az.map((c) => {
                const n = counts.get(c.name) ?? 0;
                return (
                  <button
                    key={c.slug}
                    onClick={() => navigate("city", { id: c.slug })}
                    className={`group flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 text-left text-sm transition-colors ${
                      n > 0 ? "text-th-muted hover:bg-th-sunken hover:text-th-ink" : "text-th-ghost hover:text-th-muted"
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="shrink-0 text-[10px] text-th-ghost">{n}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* other live markets */}
          <section aria-label="Other live markets">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-th-faint">Also live</h2>
            <div className="flex flex-wrap gap-2">
              {OTHER_MARKET_CITIES.map((c) => {
                const n = counts.get(c.name) ?? 0;
                return (
                  <button
                    key={c.slug}
                    onClick={() => navigate("city", { id: c.slug })}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-medium text-th-muted transition-colors hover:border-th-faint hover:text-th-ink"
                  >
                    <Globe2 className="h-3.5 w-3.5" aria-hidden />
                    {c.name}, {c.country} · {MARKET_LABELS[c.market]}
                    <span className="text-[10px] text-th-ghost">{n}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-th-faint">
              Wave-2 market cities carry live inventory today; new ZW/ZA cities open on licensing gates.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
