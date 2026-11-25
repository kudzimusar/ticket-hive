"use client";

/**
 * R3 ArtistPage — an artist/organizer profile (E10): their events, favorites
 * entry point, list view. PLACEHOLDER-DEPTH from A0; A2 upgrades (calendar
 * toggle, support-act billing, breadcrumb, save-to-favorites with R4 auth).
 */
import { useEffect, useState } from "react";
import { engineFetch, fmtDate, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";

export function ArtistPage({ params, navigate }: ViewProps) {
  const artist = params.id ?? "";
  const [events, setEvents] = useState<EventSummary[] | null>(null);

  useEffect(() => {
    if (!artist) return;
    engineFetch<{ events: EventSummary[] }>(`/api/events?q=${encodeURIComponent(artist)}`)
      .then((d) => setEvents(d.events.filter((e) => (e.organizer ?? "").toLowerCase() === decodeURIComponent(artist).toLowerCase())))
      .catch(() => setEvents([]));
  }, [artist]);

  if (!artist) {
    return <div className="py-10 text-center"><p className="text-sm text-th-muted">No artist given.</p></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-th-gold-text">Artist</p>
        <h1 className="text-2xl font-bold text-th-ink">{decodeURIComponent(artist)}</h1>
        <p className="text-sm text-th-muted">{events?.length ?? "…"} upcoming event{(events?.length ?? 1) === 1 ? "" : "s"}</p>
      </div>
      {events === null ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-th-sunken" />)}</div>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-8 text-center">
          <p className="text-sm font-semibold text-th-ink">No announced events for this artist yet</p>
          <p className="mt-1 text-xs text-th-muted">Sign in to My Account to set a ticket alert and hear first.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => (
            <li key={e.id}>
              <button onClick={() => navigate("event", { id: e.slug })}
                className="flex w-full items-center gap-4 rounded-xl border border-th-line bg-th-surface p-3 text-left transition-colors hover:bg-th-sunken">
                <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-th-sunken">
                  {e.cover ? <img src={e.cover} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-th-ink">{e.title}</p>
                  <p className="truncate text-xs text-th-muted">{e.venue}, {e.city} · {fmtDate(e.starts_at)}</p>
                </div>
                <p className="shrink-0 text-xs font-semibold text-th-gold-text">{e.from_price ? `from ${fmtMinorRetail(e.from_price.total_minor, e.currency)}` : "—"}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
