"use client";

/**
 * R3 VenuePage — a venue profile: its events + venue map context.
 * PLACEHOLDER-DEPTH from A0; A2 upgrades (venue guides, map rail).
 */
import { useEffect, useState } from "react";
import { engineFetch, fmtDate, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";

export function VenuePage({ params, navigate }: ViewProps) {
  const venue = params.id ?? "";
  const [events, setEvents] = useState<EventSummary[] | null>(null);

  useEffect(() => {
    if (!venue) return;
    engineFetch<{ events: EventSummary[] }>("/api/events")
      .then((d) => setEvents(d.events.filter((e) => e.venue.toLowerCase() === decodeURIComponent(venue).toLowerCase())))
      .catch(() => setEvents([]));
  }, [venue]);

  if (!venue) {
    return <div className="py-10 text-center"><p className="text-sm text-th-muted">No venue given.</p></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-th-gold-text">Venue</p>
        <h1 className="text-2xl font-bold text-th-ink">{decodeURIComponent(venue)}</h1>
        <p className="text-sm text-th-muted">{events?.length ?? "…"} upcoming event{(events?.length ?? 1) === 1 ? "" : "s"}</p>
      </div>
      {events === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-xl bg-th-sunken" />)}</div>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-8 text-center">
          <p className="text-sm font-semibold text-th-ink">Nothing on sale at this venue right now</p>
          <p className="mt-1 text-xs text-th-muted">Check back soon — promoters list new dates here first.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((e) => (
            <button key={e.id} onClick={() => navigate("event", { id: e.slug })}
              className="group overflow-hidden rounded-xl border border-th-line bg-th-surface text-left transition-transform hover:-translate-y-0.5">
              <div className="h-32 w-full overflow-hidden bg-th-sunken">
                {e.cover ? <img src={e.cover} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
              </div>
              <div className="p-3">
                <p className="truncate text-sm font-semibold text-th-ink">{e.title}</p>
                <p className="mt-1 text-xs text-th-muted">{e.city} · {fmtDate(e.starts_at)}</p>
                <p className="mt-1.5 text-xs font-semibold text-th-gold-text">{e.from_price ? `All-in from ${fmtMinorRetail(e.from_price.total_minor, e.currency)}` : "See prices"}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
