"use client";

/**
 * R3 VenuePage (agent A2) — the venue profile (E10): venue hero, the upcoming
 * grid, a real city link, and PER-EVENT seat-map hints read from the event
 * detail (seat_level / venue_map.kind — "pick your seat" only where the
 * engine really offers it, GA honesty otherwise; hints never render if the
 * detail calls fail).
 */
import { useEffect, useMemo, useState } from "react";
import { Armchair, ChevronRight, LayoutGrid, MapPin, Ticket } from "lucide-react";
import { engineFetch, fmtDate, type EventDetail, type EventSummary } from "@/lib/engine";
import { CITIES, cityBySlug } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";
import { EventCard, LoadingCards, EmptyState, PageHero, PastBadge, isPastEvent, soonest } from "./kit";

/** per-event seat-map hint, from the event DETAIL (E10) */
function seatHint(detail: EventDetail | undefined): { text: string; icon: React.ReactNode } | null {
  if (!detail) return null;
  if (detail.seat_level) return { text: "Interactive seat map — pick your seat", icon: <Armchair className="h-3.5 w-3.5" aria-hidden /> };
  if (detail.venue_map?.kind === "seated") return { text: "Seated house — zone pick", icon: <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> };
  if (detail.venue_map) return { text: "General admission — standing/field", icon: <Ticket className="h-3.5 w-3.5" aria-hidden /> };
  return null;
}

export function VenuePage({ params, navigate }: ViewProps) {
  const venue = params.id ?? "";
  const name = venue ? decodeURIComponent(venue) : "";
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [details, setDetails] = useState<Map<string, EventDetail> | null>(null);

  useEffect(() => {
    if (!name) return;
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events?lifecycle=all&limit=200")
      .then((d) => alive && setEvents(d.events.filter((e) => (e.venue ?? "").toLowerCase() === name.toLowerCase())))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [name]);

  /* R2 task 3-b: split the bookable run from history — the engine lists
   * PUBLISHED events regardless of date, so a venue's past editions must
   * never count (or read) as "upcoming". Today every seeded event is
   * future-dated, so this renders identically to before. */
  const upcoming = useMemo(() => (events ?? []).filter((e) => !isPastEvent(e)), [events]);
  const past = useMemo(
    () =>
      (events ?? [])
        .filter(isPastEvent)
        .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()),
    [events],
  );

  /* detail fetch per event (bounded, best-effort): the hints are REAL or absent */
  useEffect(() => {
    if (upcoming.length === 0) return;
    let alive = true;
    const targets = upcoming.slice(0, 18);
    Promise.all(
      targets.map((e) =>
        engineFetch<EventDetail>(`/api/events/${encodeURIComponent(e.slug)}`)
          .then((d) => [e.slug, d] as const)
          .catch(() => [e.slug, null] as const),
      ),
    ).then((rows) => {
      if (!alive) return;
      const m = new Map<string, EventDetail>();
      for (const [slug, d] of rows) if (d) m.set(slug, d);
      setDetails(m);
    });
    return () => {
      alive = false;
    };
  }, [upcoming]);

  const cityEntry = useMemo(() => {
    const cityName = events?.[0]?.city;
    if (!cityName) return undefined;
    return CITIES.find((c) => c.name === cityName);
  }, [events]);

  if (!name) {
    return <EmptyState title="No venue given" body="Open a venue from a city page or a search result." actionLabel="Back to Discover" onAction={() => navigate("home")} />;
  }

  const city = cityEntry ? cityBySlug(cityEntry.slug) : undefined;
  const cityName = events?.[0]?.city;
  const heroCover = upcoming.length > 0 ? soonest(upcoming)[0]?.cover : undefined;

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow="Venue"
        title={name}
        cover={heroCover}
        meta={
          <span suppressHydrationWarning>
            {cityName ? `${cityName} · ` : ""}
            {events === null ? "Loading…" : `${upcoming.length} upcoming event${upcoming.length === 1 ? "" : "s"}`}
            {past.length > 0 ? ` · ${past.length} past` : ""}
          </span>
        }
      >
        <div className="mt-3 flex flex-wrap gap-2">
          {cityName && (
            <button
              onClick={() => (city ? navigate("city", { id: city.slug }) : navigate("search", { city: cityName }))}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-th-line bg-th-deep/70 backdrop-blur px-4 text-xs font-semibold text-th-soft hover:text-th-ink transition-colors"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              {city ? `All of ${city.name}` : `Events in ${cityName}`}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          <button
            onClick={() => navigate("cities")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-th-line bg-th-deep/70 backdrop-blur px-4 text-xs font-semibold text-th-soft hover:text-th-ink transition-colors"
          >
            Browse cities
          </button>
        </div>
      </PageHero>

      {events === null ? (
        <LoadingCards />
      ) : upcoming.length === 0 ? (
        <EmptyState
          title="Nothing on sale at this venue right now"
          body="Check back soon — promoters list new dates here first."
          actionLabel="Browse all events"
          onAction={() => navigate("search")}
        />
      ) : (
        <section aria-label={`Upcoming events at ${name}`}>
          <h2 className="mb-3 font-outfit text-xl font-semibold text-th-ink">Upcoming at {name}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((e) => {
              const hint = details ? seatHint(details.get(e.slug)) : null;
              return (
                <div key={e.id} className="space-y-2">
                  <EventCard e={e} onOpen={(slug) => navigate("event", { id: slug })} />
                  {/* per-event seat-map hint (E10) — from the real detail */}
                  {hint ? (
                    <p className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-th-line bg-th-surface px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-th-soft">
                      {hint.icon} {hint.text}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
          {details === null && (
            <p className="mt-3 text-xs text-th-faint">
              Checking live seat availability at {name}…
            </p>
          )}
        </section>
      )}

      {/* past editions (R2 task 3-b): labelled history, newest first — still
       * deep-linkable, never counted as upcoming, no ticket CTA */}
      {events !== null && past.length > 0 && (
        <section aria-label={`Past events at ${name}`} className="space-y-3">
          <h2 className="font-outfit text-xl font-semibold text-th-ink">Past events at {name}</h2>
          <ul className="space-y-2">
            {past.map((e) => (
              <li key={e.id}>
                <button
                  onClick={() => navigate("event", { id: e.slug })}
                  className="flex w-full items-center gap-4 rounded-xl border border-th-line bg-th-surface p-3 text-left
                    hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                >
                  <span className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-th-sunken">
                    {e.cover ? (
                      <img src={e.cover} alt="" aria-hidden loading="lazy" className="h-full w-full object-cover opacity-60" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-th-ink">{e.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-th-muted">
                      {fmtDate(e.starts_at)} · {e.city}
                    </span>
                  </span>
                  <PastBadge />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
