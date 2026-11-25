"use client";

/**
 * R3 CategoryView — a family page (Concerts/Sports/Arts/Family): taxonomy
 * chips + live event grid over engine categories. PLACEHOLDER-DEPTH from A0;
 * agent A2 upgrades to full editorial depth (hero band, guides, empty states).
 */
import { useEffect, useMemo, useState } from "react";
import { engineFetch, fmtDate, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import { familyBySlug, eventMatchesGenre, type TaxonomyEntry } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";

export function CategoryView({ params, navigate }: ViewProps) {
  const family = familyBySlug(params.id);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [genre, setGenre] = useState<TaxonomyEntry | null>(null);

  useEffect(() => {
    engineFetch<{ events: EventSummary[] }>("/api/events").then((d) => setEvents(d.events)).catch(() => setEvents([]));
  }, []);

  const shown = useMemo(() => {
    if (!events || !family) return [];
    const inFamily = events.filter((e) => family.engineCategories.includes(e.category.toLowerCase()));
    return genre ? inFamily.filter((e) => eventMatchesGenre(e, genre)) : inFamily;
  }, [events, family, genre]);

  if (!family) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-th-muted">Unknown category.</p>
        <button onClick={() => navigate("home")} className="mt-3 text-sm font-semibold text-th-ink underline">Back to Discover</button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">{family.label}</h1>
        <p className="text-sm text-th-muted">{shown.length} live event{shown.length === 1 ? "" : "s"}{genre ? ` · ${genre.name}` : ""}</p>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`${family.label} genres`}>
        <button onClick={() => setGenre(null)} aria-pressed={genre === null}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${genre === null ? "border-th-gold-fill bg-th-sunken text-th-ink" : "border-th-line text-th-muted hover:text-th-ink"}`}>
          All {family.label}
        </button>
        {family.discoverMore.map((g) => (
          <button key={g.slug} onClick={() => setGenre(g)} aria-pressed={genre?.slug === g.slug}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${genre?.slug === g.slug ? "border-th-gold-fill bg-th-sunken text-th-ink" : "border-th-line text-th-muted hover:text-th-ink"}`}>
            {g.name}
          </button>
        ))}
      </div>
      {events === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-xl bg-th-sunken" />)}</div>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-8 text-center">
          <p className="text-sm font-semibold text-th-ink">No events in {genre ? genre.name : family.label} right now</p>
          <p className="mt-1 text-xs text-th-muted">New shows are added weekly — check the other families or come back soon.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((e) => (
            <button key={e.id} onClick={() => navigate("event", { id: e.slug })}
              className="group overflow-hidden rounded-xl border border-th-line bg-th-surface text-left transition-transform hover:-translate-y-0.5">
              <div className="h-32 w-full overflow-hidden bg-th-sunken">
                {e.cover ? <img src={e.cover} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-105" loading="lazy" /> : null}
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
