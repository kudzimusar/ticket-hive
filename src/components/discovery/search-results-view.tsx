"use client";

/**
 * R3 SearchResultsView — the global search results page (E9): date-range
 * filter with Clear, rich composite result rows. PLACEHOLDER-DEPTH from A0;
 * A2 upgrades (location suggestions, parking rows from real inventory).
 */
import { useEffect, useState } from "react";
import { engineFetch, fmtDate, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";

export function SearchResultsView({ params, navigate }: ViewProps) {
  const [q, setQ] = useState(params.q ?? "");
  const [city, setCity] = useState(params.city ?? "");
  const [from, setFrom] = useState(params.from ?? "");
  const [to, setTo] = useState(params.to ?? "");
  const [events, setEvents] = useState<EventSummary[] | null>(null);

  useEffect(() => {
    const search = new URLSearchParams();
    if (q.trim()) search.set("q", q.trim());
    if (city.trim()) search.set("city", city.trim());
    engineFetch<{ events: EventSummary[] }>(`/api/events?${search.toString()}`)
      .then((d) => setEvents(d.events)).catch(() => setEvents([]));
  }, [q, city]);

  const filtered = events?.filter((e) => {
    const t = new Date(e.starts_at).getTime();
    if (from && t < new Date(from).getTime()) return false;
    if (to && t > new Date(to).getTime() + 86_399_000) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-th-ink">Search results{q ? ` · “${q}”` : ""}</h1>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-th-line bg-th-surface p-4">
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          Keyword
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Artist, event or venue"
            className="h-10 w-44 rounded-lg border border-th-line bg-th-bg px-3 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          City
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City"
            className="h-10 w-36 rounded-lg border border-th-line bg-th-bg px-3 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
            className="h-10 rounded-lg border border-th-line bg-th-bg px-3 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
            className="h-10 rounded-lg border border-th-line bg-th-bg px-3 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill" />
        </label>
        <button onClick={() => { setFrom(""); setTo(""); }} className="h-10 rounded-lg border border-th-line px-3 text-xs font-semibold text-th-muted hover:text-th-ink">
          Clear dates
        </button>
      </div>
      {filtered === null ? (
        <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-th-sunken" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-8 text-center">
          <p className="text-sm font-semibold text-th-ink">No events matched your search</p>
          <p className="mt-1 text-xs text-th-muted">Try a different keyword, city or date range.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((e) => (
            <li key={e.id}>
              <button onClick={() => navigate("event", { id: e.slug })}
                className="flex w-full items-center gap-4 rounded-xl border border-th-line bg-th-surface p-3 text-left transition-colors hover:bg-th-sunken">
                <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-th-sunken">
                  {e.cover ? <img src={e.cover} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-th-ink">{e.title}</p>
                  <p className="truncate text-xs text-th-muted">{e.city}, {e.venue} · {fmtDate(e.starts_at)}</p>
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
