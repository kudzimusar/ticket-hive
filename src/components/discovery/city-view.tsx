"use client";

/**
 * R3 CityView — a /discover/{city} page: the city's live events.
 * PLACEHOLDER-DEPTH from A0; A2 upgrades (local guides, venue rails).
 */
import { useEffect, useState } from "react";
import { engineFetch, fmtDate, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import { cityBySlug } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";

export function CityView({ params, navigate }: ViewProps) {
  const city = cityBySlug(params.id);
  const [events, setEvents] = useState<EventSummary[] | null>(null);

  useEffect(() => {
    if (!city) return;
    engineFetch<{ events: EventSummary[] }>(`/api/events?city=${encodeURIComponent(city.name)}`)
      .then((d) => setEvents(d.events)).catch(() => setEvents([]));
  }, [city]);

  if (!city) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-th-muted">Unknown city.</p>
        <button onClick={() => navigate("cities")} className="mt-3 text-sm font-semibold text-th-ink underline">All cities</button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">{city.name}</h1>
        <p className="text-sm text-th-muted">{city.country} · {events?.length ?? "…"} live event{(events?.length ?? 1) === 1 ? "" : "s"}</p>
      </div>
      {events === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-xl bg-th-sunken" />)}</div>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-8 text-center">
          <p className="text-sm font-semibold text-th-ink">Nothing on sale in {city.name} right now</p>
          <p className="mt-1 text-xs text-th-muted">Browse other cities or check back soon.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((e) => (
            <button key={e.id} onClick={() => navigate("event", { id: e.slug })}
              className="group overflow-hidden rounded-xl border border-th-line bg-th-surface text-left transition-transform hover:-translate-y-0.5">
              <div className="h-32 w-full overflow-hidden bg-th-sunken">
                {e.cover ? <img src={e.cover} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-105" loading="lazy" /> : null}
              </div>
              <div className="p-3">
                <p className="truncate text-sm font-semibold text-th-ink">{e.title}</p>
                <p className="mt-1 text-xs text-th-muted">{e.venue} · {fmtDate(e.starts_at)}</p>
                <p className="mt-1.5 text-xs font-semibold text-th-gold-text">{e.from_price ? `All-in from ${fmtMinorRetail(e.from_price.total_minor, e.currency)}` : "See prices"}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
