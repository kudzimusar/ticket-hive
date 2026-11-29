"use client";

/**
 * The FINISHED directory — TH-DISCOVERY-RELEVANCE-MAP-01-R3 §5.2.
 *
 * A persistent lifecycle category in the discovery navigation (NOT a
 * replacement for genre categories). Page title "Finished events", the
 * directive's description line, default sort = most recently concluded
 * first (server-side), filters for year, country, city, genre and
 * organizer, and the red-ribbon FINISHED cards throughout. Every count
 * comes from the engine's classified feed — never a client-side guess.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { History, SlidersHorizontal } from "lucide-react";
import {
  fetchFinishedDirectory,
  MARKET_LABELS,
  type EventSummary,
  type FinishedDirectoryResponse,
  type MarketCode,
} from "@/lib/engine";
import type { NavigateFn, ViewProps } from "@/lib/views";
import { CATEGORY_ALIAS, CATEGORY_META, EventCard, EmptyState, LoadingCards, PageHero } from "./kit";

type FacetKey = "year" | "country" | "city" | "genre" | "organizer";

const FILTER_LABELS: Record<FacetKey, string> = {
  year: "Year",
  country: "Country",
  city: "City",
  genre: "Genre",
  organizer: "Organizer",
};

export function FinishedView({ params, navigate }: ViewProps & { navigate: NavigateFn }) {
  const [data, setData] = useState<FinishedDirectoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // filters ride the URL-ish params contract (deep-linkable via view params)
  const active = useMemo(
    () => ({
      year: params.year ?? "",
      country: params.country ?? "",
      city: params.city ?? "",
      genre: params.genre ?? "",
      organizer: params.organizer ?? "",
    }),
    [params.year, params.country, params.city, params.genre, params.organizer],
  );

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const resp = await fetchFinishedDirectory({
        year: active.year || undefined,
        country: active.country || undefined,
        city: active.city || undefined,
        genre: active.genre || undefined,
        organizer: active.organizer || undefined,
      });
      setData(resp);
    } catch (e: any) {
      setError(e?.message ?? "Could not load the finished-events archive.");
    } finally {
      setBusy(false);
    }
  }, [active.year, active.country, active.city, active.genre, active.organizer]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (key: FacetKey, value: string) => {
    navigate("finished", { ...active, [key]: value || undefined });
  };

  const anyFilter = Object.values(active).some(Boolean);

  return (
    <div className="space-y-5">
      <PageHero
        eyebrow="Event archive"
        title="Finished events"
        meta="Explore previous editions and follow favorite events for future announcements."
      >
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-th-soft">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-6 rounded-sm bg-[#B4232D]" aria-hidden /> Completed events stay visible
          </span>
          {data && (
            <span className="tabular-nums">
              {data.total} finished event{data.total === 1 ? "" : "s"}
              {anyFilter ? " matching your filters" : ""}
            </span>
          )}
        </div>
      </PageHero>

      {/* filter bar */}
      <div className="rounded-2xl border border-th-line bg-th-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-th-ink"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            Filters
            {anyFilter && (
              <span className="rounded-full bg-th-pill px-1.5 text-[10px] tabular-nums">
                {Object.values(active).filter(Boolean).length}
              </span>
            )}
          </button>
          {anyFilter && (
            <button onClick={() => navigate("finished")} className="text-xs font-semibold text-th-gold-text hover:underline">
              Clear all
            </button>
          )}
        </div>
        {filtersOpen && data && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(Object.keys(FILTER_LABELS) as FacetKey[]).map((key) => (
              <label key={key} className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-th-faint">{FILTER_LABELS[key]}</span>
                <select
                  value={active[key]}
                  onChange={(ev) => setFilter(key, ev.target.value)}
                  className="mt-1 w-full rounded-lg border border-th-line bg-th-sunken px-2.5 py-2 text-xs text-th-ink"
                >
                  <option value="">All</option>
                  {data.facets[key].map((f) => (
                    <option key={f.value} value={f.value}>
                      {key === "country" ? `${MARKET_LABELS[f.value as MarketCode] ?? f.value} (${f.count})` : `${f.value} (${f.count})`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
        {/* active chips */}
        {anyFilter && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {(Object.keys(FILTER_LABELS) as FacetKey[]).flatMap((key) =>
              active[key]
                ? [
                    <button
                      key={key}
                      onClick={() => setFilter(key, "")}
                      className="inline-flex items-center gap-1 rounded-full border border-th-line bg-th-sunken px-2.5 py-1 text-[10px] font-semibold text-th-soft"
                    >
                      {FILTER_LABELS[key]}: {key === "country" ? MARKET_LABELS[active[key] as MarketCode] ?? active[key] : active[key]} ✕
                    </button>,
                  ]
                : [],
            )}
          </div>
        )}
      </div>

      {/* results */}
      {error ? (
        <EmptyState
          title="The archive could not be loaded"
          body={error}
          actionLabel="Try again"
          onAction={load}
        />
      ) : !data ? (
        <LoadingCards n={6} />
      ) : data.events.length === 0 ? (
        <EmptyState
          title="No finished events match"
          body={
            anyFilter
              ? "No completed events match the selected filters. Clear a filter to see the full archive."
              : "Verified completed events will appear here once their editions conclude."
          }
          actionLabel={anyFilter ? "Clear filters" : undefined}
          onAction={anyFilter ? () => navigate("finished") : undefined}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.events.map((e: EventSummary) => (
            <EventCard key={e.id} e={e} onOpen={(slug) => navigate("event", { id: slug })} />
          ))}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-th-faint">
        <History className="mr-1 inline h-3.5 w-3.5" aria-hidden />
        Finished events keep their verified dates, venues and organizers. Where a future edition has been independently
        verified it is linked from the event page — dates are never invented for recurring events.
      </p>
    </div>
  );
}
