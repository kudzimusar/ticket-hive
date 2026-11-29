"use client";

/**
 * R3 SearchResultsView (agent A2) — the global search results page (E9):
 * composite result rows ("{title}, {city}, {venue}, {date} {time}"), a
 * date-range filter with Clear, city + keyword filters, a live result count —
 * and a "Parking & add-ons" section that renders ONLY when the engine
 * actually returns parking-category events (today it does not, so nothing
 * renders — no fake rows, ever).
 */
import { useEffect, useMemo, useState } from "react";
import { CalendarRange, History, MapPin, Search, Ticket } from "lucide-react";
import { engineFetch, fmtDate, fmtTime, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";
import { CATEGORY_META, LoadingCards, PageHero, dayParts, normEvents } from "./kit";

export function SearchResultsView({ params, navigate }: ViewProps) {
  const [q, setQ] = useState(params.q ?? "");
  const [city, setCity] = useState(params.city ?? "");
  const [from, setFrom] = useState(params.from ?? "");
  const [to, setTo] = useState(params.to ?? "");
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [liveCities, setLiveCities] = useState<string[]>([]);

  /* engine-side keyword + city filters; date-range is client-side truth.
   * R3 (TH-DISCOVERY-RELEVANCE-MAP-01 §5.1): a Finished mode toggle —
   * finished-mode search results render with the FINISHED ribbon cards. */
  const [finishedMode, setFinishedMode] = useState(false);
  useEffect(() => {
    const search = new URLSearchParams();
    if (q.trim()) search.set("q", q.trim());
    if (city.trim()) search.set("city", city.trim());
    search.set("lifecycle", finishedMode ? "finished" : "upcoming");
    let alive = true;
    engineFetch<{ events: EventSummary[] }>(`/api/events?${search.toString()}`)
      .then((d) => {
        if (!alive) return;
        setEvents(normEvents(d.events));
        setLiveCities([...new Set(d.events.map((e) => e.city))].sort());
      })
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [q, city, finishedMode]);

  /* also seed the live-city datalist once with the full catalog's cities */
  useEffect(() => {
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events?lifecycle=all&limit=200")
      .then((d) => alive && setLiveCities([...new Set(d.events.map((e) => e.city))].sort()))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!events) return null;
    return events.filter((e) => {
      const t = new Date(e.starts_at).getTime();
      if (from && t < new Date(`${from}T00:00:00`).getTime()) return false;
      if (to && t > new Date(`${to}T23:59:59`).getTime()) return false;
      return true;
    });
  }, [events, from, to]);

  /** Parking & add-ons: only real parking-category rows (E9 — today none) */
  const parking = useMemo(
    () => (events ?? []).filter((e) => e.category.toLowerCase() === "parking"),
    [events],
  );

  const datesSet = !!(from || to);
  const inputCls =
    "h-11 rounded-lg border border-th-line bg-th-bg px-3 text-sm text-th-ink placeholder:text-th-ghost focus:outline-none focus:ring-2 focus:ring-th-gold-fill";

  const clearDates = () => {
    setFrom("");
    setTo("");
  };

  const clearAll = () => {
    setQ("");
    setCity("");
    clearDates();
  };

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow="Search"
        title={q.trim() ? `Results for “${q.trim()}”` : finishedMode ? "Finished events" : "All events"}
        cover={filtered?.find((e) => e.media_mode === "OFFICIAL_ASSET")?.cover}
        meta={
          <span suppressHydrationWarning>
            {filtered === null ? "Searching…" : `${filtered.length} result${filtered.length === 1 ? "" : "s"}`}
            {finishedMode ? " · finished archive" : ""}
            {city.trim() ? ` · ${city.trim()}` : ""}
            {datesSet ? " · date filtered" : ""}
          </span>
        }
      >
        <div className="mt-3">
          <div role="tablist" aria-label="Result lifecycle" className="inline-flex rounded-full border border-th-line bg-th-deep/70 p-0.5">
            <button
              role="tab"
              aria-selected={!finishedMode}
              onClick={() => setFinishedMode(false)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.1em] ${!finishedMode ? "bg-th-gold-fill text-th-on-gold" : "text-th-soft hover:text-th-ink"}`}
            >
              Upcoming
            </button>
            <button
              role="tab"
              aria-selected={finishedMode}
              onClick={() => setFinishedMode(true)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.1em] ${finishedMode ? "bg-[#B4232D] text-white" : "text-th-soft hover:text-th-ink"}`}
            >
              Finished
            </button>
          </div>
        </div>
      </PageHero>

      {/* filter bar (E9): keyword, city, date-range with Clear */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-th-line bg-th-surface p-4">
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          Keyword
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Artist, event or venue"
            aria-label="Search keyword"
            className={`${inputCls} w-44`}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          City
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City"
            aria-label="Filter by city"
            list="a2-search-cities"
            className={`${inputCls} w-36`}
          />
          <datalist id="a2-search-cities">
            {liveCities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Date from" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Date to" className={inputCls} />
        </label>
        <button
          onClick={clearDates}
          disabled={!datesSet}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-th-line px-4 text-xs font-semibold text-th-muted transition-colors hover:text-th-ink disabled:opacity-40"
        >
          <CalendarRange className="h-3.5 w-3.5" aria-hidden /> Clear dates
        </button>
        {(q || city || datesSet) && (
          <button onClick={clearAll} className="inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-semibold text-th-soft hover:text-th-ink">
            Clear all
          </button>
        )}
      </div>

      {/* results */}
      {filtered === null ? (
        <LoadingCards n={5} rows="list" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-8 text-center">
          <Search className="mx-auto mb-3 h-8 w-8 text-th-faint" aria-hidden />
          <p className="text-sm font-semibold text-th-ink">No events matched your search</p>
          <p className="mt-1 text-xs text-th-muted">
            {datesSet ? "Try widening the date range or " : "Try a different keyword, city or "}
            clearing the filters.
          </p>
          <button onClick={clearAll} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold hover:opacity-90 transition-opacity">
            Clear all filters
          </button>
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((e) => {
            const cat = CATEGORY_META[e.category] ?? { label: e.category, icon: null };
            const dp = dayParts(e.starts_at);
            const finished = e.lifecycle === "FINISHED";
            const official = e.media_mode === "OFFICIAL_ASSET" && !!e.cover;
            return (
              <li key={e.id}>
                <button
                  onClick={() => navigate("event", { id: e.slug })}
                  className="flex w-full items-center gap-4 rounded-2xl border border-th-line bg-th-surface p-4 text-left
                    hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                >
                  <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-th-deep">
                    {official ? (
                      <img src={e.cover!} alt="" aria-hidden loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      /* R3 §8.5: the text-led identity treatment — never a
                       * generic category photograph under a real event name */
                      <div className="flex h-full w-full flex-col items-center justify-center px-1 text-center">
                        <span className="text-[8px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">{cat.label}</span>
                        <span className="mt-0.5 line-clamp-2 text-[10px] font-semibold leading-tight text-th-ink">{e.title}</span>
                      </div>
                    )}
                    {finished && (
                      /* §5.1: the FINISHED ribbon — full-width, red, horizontal */
                      <span className="absolute inset-x-0 top-0 z-10 flex h-5 items-center justify-center bg-[#B4232D]">
                        <span className="text-[8px] font-bold uppercase tracking-[0.18em] text-white">Finished</span>
                      </span>
                    )}
                  </div>
                  {/* composite row (E9): title, city, venue, date, time */}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-th-ink">{e.title}</p>
                    <p className="mt-0.5 truncate text-xs text-th-muted">
                      {e.city}, {e.venue}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-th-muted">
                      <span className="inline-flex items-center gap-1 font-semibold text-th-soft">
                        {dp.wd} {dp.mon} {dp.day}
                      </span>
                      <span className="text-th-faint">{fmtTime(e.starts_at)}</span>
                      <span className="inline-flex items-center gap-1 text-th-faint">
                        {cat.icon} {cat.label}
                      </span>
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {finished ? (
                      /* §5.1: no purchase CTA on a finished event */
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-th-muted">
                        <History className="h-3 w-3" aria-hidden /> View past event
                      </p>
                    ) : (
                      <>
                        <p className="text-[9px] uppercase tracking-[0.14em] text-th-faint">All-in from</p>
                        <p className="font-outfit text-base font-semibold text-th-gold-text tabular-nums">
                          {e.from_price ? fmtMinorRetail(e.from_price.total_minor, e.currency) : "—"}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-th-soft">
                          <Ticket className="h-3 w-3" aria-hidden /> Get tickets
                        </p>
                      </>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Parking & add-ons (E9): rendered ONLY on real parking-category rows */}
      {parking.length > 0 && (
        <section aria-label="Parking and add-ons" className="rounded-2xl border border-th-line bg-th-surface p-5">
          <h2 className="font-outfit text-lg font-semibold text-th-ink">Parking &amp; add-ons</h2>
          <p className="mt-0.5 text-xs text-th-muted">Matched to your search — official parking and extras for these events.</p>
          <ul className="mt-3 space-y-2">
            {parking.map((e) => (
              <li key={e.id}>
                <button
                  onClick={() => navigate("event", { id: e.slug })}
                  className="flex w-full items-center gap-3 rounded-xl border border-th-line p-3 text-left hover:bg-th-sunken transition-colors"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-th-soft" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-th-ink">{e.title}</span>
                    <span className="block truncate text-xs text-th-muted">
                      {e.venue}, {e.city} · {fmtDate(e.starts_at)} {fmtTime(e.starts_at)}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-th-gold-text">
                    {e.from_price ? fmtMinorRetail(e.from_price.total_minor, e.currency) : "—"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
