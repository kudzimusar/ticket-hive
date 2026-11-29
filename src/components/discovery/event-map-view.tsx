"use client";

/**
 * The geographic event map — TH-DISCOVERY-RELEVANCE-MAP-01-R3 §7.
 *
 * Desktop: map with a synchronized results list, filters above, location
 * clusters and the selected event details in an adjacent panel. Mobile:
 * map/list switch, large touch targets, accessible event cards and markers.
 *
 * Modes: UPCOMING (default) · FINISHED (red markers, historical) · ALL
 * (distinct layers with separate counts). The DATA comes from the engine's
 * /api/discovery/map contract (verified venue pins, distinctly labelled
 * approximate-city markers, counted "Location not confirmed" list — exact
 * parity invariants asserted server-side and displayed here).
 *
 * RENDERING (open-source-first, directive §7): the projection canvas is a
 * dependency-free equirectangular map over the events' own bounding box —
 * deliberately NOT a paid tile/geocoding service. The MAP_PROVIDER seam
 * (provider-mode.ts) stays reserved for MapLibre tiles; when a provider is
 * authorized it replaces only the background layer, never the data
 * contract. Marker clicks focus the adjacent card; list clicks focus the
 * marker; nothing is silently dropped.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, List, MapIcon, MapPin, Navigation } from "lucide-react";
import {
  ADMISSION_LABELS,
  fetchMapPayload,
  fmtMinorRetail,
  LIFECYCLE_LABELS,
  MARKET_LABELS,
  type AdmissionKind,
  type MapMarkerClient,
  type MapPayloadClient,
  type MarketCode,
} from "@/lib/engine";
import type { NavigateFn, ViewProps } from "@/lib/views";
import { CATEGORY_ALIAS, CATEGORY_META, EmptyState, FinishedRibbon, PageHero, TextLedCard } from "./kit";

type MapModeClient = "upcoming" | "finished" | "all";

const MODE_TABS: { id: MapModeClient; label: string; hint: string }[] = [
  { id: "upcoming", label: "Upcoming", hint: "Verified current and future events" },
  { id: "finished", label: "Finished", hint: "Authorized historical events" },
  { id: "all", label: "All", hint: "Distinct layers with separate counts" },
];

type MapEvent = MapMarkerClient["events"][number];

export function EventMapView({ params, navigate }: ViewProps & { navigate: NavigateFn }) {
  const [mode, setMode] = useState<MapModeClient>((params.mode as MapModeClient) ?? "upcoming");
  const [data, setData] = useState<MapPayloadClient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"map" | "list">("map");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [query, setQuery] = useState(params.q ?? "");
  const [category, setCategory] = useState(params.category ?? "");
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const resp = await fetchMapPayload({ mode, q: query || undefined, category: category || undefined });
      setData(resp);
    } catch (e: any) {
      setError(e?.message ?? "The map could not be loaded.");
    }
  }, [mode, query, category]);

  useEffect(() => {
    load();
  }, [load]);

  const markers = data?.markers ?? [];
  const selected = markers.find((m) => m.key === selectedKey) ?? null;

  /* equirectangular projection over the events' bounding box (pad 8%) */
  const project = useCallback((lat: number, lon: number) => {
    const W = 1000, H = 560;
    if (!markers.length) return { x: W / 2, y: H / 2 };
    let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
    for (const m of markers) {
      minLat = Math.min(minLat, m.latitude); maxLat = Math.max(maxLat, m.latitude);
      minLon = Math.min(minLon, m.longitude); maxLon = Math.max(maxLon, m.longitude);
    }
    const padLat = Math.max((maxLat - minLat) * 0.08, 0.5);
    const padLon = Math.max((maxLon - minLon) * 0.08, 0.5);
    minLat -= padLat; maxLat += padLat; minLon -= padLon; maxLon += padLon;
    const x = ((lon - minLon) / (maxLon - minLon || 1)) * W;
    const y = H - ((lat - minLat) / (maxLat - minLat || 1)) * H;
    return { x, y };
  }, [markers]);

  const markerColor = (m: MapMarkerClient) => {
    if (mode === "finished") return "#B4232D";
    if (m.kind === "VENUE") return "#F6C453";
    return "#D9A94E"; // APPROX_CITY: same family, labelled approximate
  };

  const focusMarker = (key: string) => {
    setSelectedKey(key);
    setMobilePane("map");
  };

  const listEvents = data?.list ?? [];
  const unlocated = data?.unlocated ?? [];

  return (
    <div className="space-y-4">
      <PageHero eyebrow="Discover by location" title="Event map">
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-th-soft">
          Verified venue locations carry a gold pin; events with only a verified city show a labelled approximate-area
          marker — never a fabricated precise pin. Events without a confirmed location stay in the counted list below the
          map, so nothing is silently dropped.
        </p>
      </PageHero>

      {/* mode tabs + filters (above the map, directive §7) */}
      <div className="rounded-2xl border border-th-line bg-th-surface p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Map mode" className="inline-flex rounded-full border border-th-line bg-th-sunken p-0.5">
            {MODE_TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={mode === t.id}
                title={t.hint}
                onClick={() => { setMode(t.id); setSelectedKey(null); }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.1em] transition-colors ${
                  mode === t.id ? "bg-th-gold-fill text-th-on-gold" : "text-th-soft hover:text-th-ink"
                }`}
              >
                {t.id === "finished" ? <History className="mr-1 inline h-3.5 w-3.5" aria-hidden /> : null}
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search events on the map…"
              aria-label="Search events"
              className="w-52 rounded-lg border border-th-line bg-th-sunken px-3 py-2 text-xs text-th-ink placeholder:text-th-faint"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="rounded-lg border border-th-line bg-th-sunken px-2.5 py-2 text-xs text-th-ink"
            >
              <option value="">All categories</option>
              {Object.entries(CATEGORY_META).map(([id, meta]) => (
                <option key={id} value={id}>{meta.label}</option>
              ))}
            </select>
          </div>
        </div>
        {/* the honest parity line — the engine's own counts (T10) */}
        {data && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-th-muted tabular-nums">
            <span className="font-semibold text-th-ink">{data.counts.listTotal} event{data.counts.listTotal === 1 ? "" : "s"}</span>
            <span>{data.counts.venuePinEvents} at verified venues</span>
            <span>{data.counts.approxCityPinEvents} approximate-city</span>
            <span>{data.counts.unlocated} location not confirmed</span>
            {data.counts.clusters > 0 && <span>{data.counts.clusters} cluster{data.counts.clusters === 1 ? "" : "s"}</span>}
            {mode === "all" && (
              <span className="text-th-soft">
                layers — upcoming {data.layers.upcoming + data.layers.sold_out} · happening now {data.layers.happening_now} · finished {data.layers.finished}
              </span>
            )}
          </div>
        )}
      </div>

      {error ? (
        <EmptyState title="The map could not be loaded" body={error} actionLabel="Try again" onAction={load} />
      ) : !data ? (
        <div className="h-[480px] animate-pulse rounded-2xl border border-th-line bg-th-surface" />
      ) : (
        <>
          {/* mobile map/list switch (directive §7) */}
          <div className="flex items-center justify-between lg:hidden">
            <div className="inline-flex rounded-full border border-th-line bg-th-sunken p-0.5">
              <button
                onClick={() => setMobilePane("map")}
                aria-pressed={mobilePane === "map"}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${mobilePane === "map" ? "bg-th-gold-fill text-th-on-gold" : "text-th-soft"}`}
              >
                <MapIcon className="h-3.5 w-3.5" aria-hidden /> Map
              </button>
              <button
                onClick={() => setMobilePane("list")}
                aria-pressed={mobilePane === "list"}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${mobilePane === "list" ? "bg-th-gold-fill text-th-on-gold" : "text-th-soft"}`}
              >
                <List className="h-3.5 w-3.5" aria-hidden /> List
              </button>
            </div>
            <span className="text-[11px] tabular-nums text-th-muted">{data.counts.listTotal} events</span>
          </div>

          <div className={`grid gap-4 lg:grid-cols-[1fr_380px] ${mobilePane === "list" ? "hidden lg:grid" : ""}`}>
            {/* the map canvas */}
            <div className="relative overflow-hidden rounded-2xl border border-th-line bg-[#0E1416]">
              <svg viewBox="0 0 1000 560" className="h-[360px] w-full sm:h-[480px]" role="img" aria-label="Event location map">
                {/* graticule background — dependency-free, no external tiles */}
                <defs>
                  <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
                    <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#1B2A2E" strokeWidth="1" />
                  </pattern>
                </defs>
                <rect width="1000" height="560" fill="url(#grid)" />
                {/* equator hint */}
                <line x1="0" y1="280" x2="1000" y2="280" stroke="#20343A" strokeWidth="1.5" strokeDasharray="6 6" />
                {markers.map((m) => {
                  const { x, y } = project(m.latitude, m.longitude);
                  const isSel = m.key === selectedKey;
                  const n = m.events.length;
                  return (
                    <g key={m.key} onClick={() => setSelectedKey(isSel ? null : m.key)} className="cursor-pointer">
                      <title>{`${m.label} — ${n} event${n === 1 ? "" : "s"}`}</title>
                      <circle cx={x} cy={y} r={isSel ? 22 : 16} fill={markerColor(m)} opacity={isSel ? 0.28 : 0.16} />
                      <circle
                        cx={x} cy={y} r={isSel ? 11 : 8}
                        fill={markerColor(m)}
                        stroke="#100C07" strokeWidth="1.5"
                        className="transition-all"
                      />
                      {n > 1 && (
                        <text x={x} y={y + 3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#100C07">
                          {n}
                        </text>
                      )}
                      <text x={x} y={y - 18} textAnchor="middle" fontSize="11" fontWeight="600" fill="#EDE6D6" opacity={isSel ? 1 : 0.85}>
                        {m.city ?? m.label}
                      </text>
                      {m.kind === "APPROX_CITY" && (
                        <text x={x} y={y + 26} textAnchor="middle" fontSize="8.5" fill="#B7A98A" letterSpacing="1">
                          APPROX AREA
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              <div className="absolute bottom-2.5 left-2.5 flex flex-wrap gap-3 rounded-lg border border-th-line bg-th-deep/85 px-3 py-1.5 text-[10px] font-semibold text-th-soft backdrop-blur">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#F6C453]" aria-hidden /> Verified venue</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#D9A94E]" aria-hidden /> Approximate area</span>
                {mode !== "upcoming" && <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#B4232D]" aria-hidden /> Finished</span>}
              </div>
              <p className="absolute right-2.5 bottom-2.5 rounded-lg border border-th-line bg-th-deep/85 px-2.5 py-1 text-[10px] text-th-faint backdrop-blur">
                Open-source projection canvas — no external map service
              </p>
            </div>

            {/* the synchronized side panel: selected cluster / marker detail */}
            <div ref={listRef} className="rounded-2xl border border-th-line bg-th-surface">
              <div className="border-b border-th-line p-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">
                  {selected ? (selected.events.length > 1 ? `Cluster — ${selected.events.length} events` : "Selected location") : "Select a marker"}
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-th-ink">
                  {selected ? selected.label : "Tap a pin to see its events"}
                </p>
              </div>
              <div className="max-h-[420px] overflow-y-auto thin-scrollbar">
                {selected ? (
                  selected.events.map((ev) => (
                    <MapEventRow key={ev.id} ev={ev} onOpen={(slug) => navigate("event", { id: slug })} />
                  ))
                ) : listEvents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-th-muted">
                    No events on this layer{query || category ? " for the current filters" : ""}.
                  </div>
                ) : (
                  <div className="divide-y divide-th-line">
                    {listEvents.slice(0, 40).map((ev) => (
                      <MapEventRow key={ev.id} ev={ev} onOpen={(slug) => navigate("event", { id: slug })} onLocate={() => {
                        const mk = markers.find((m) => m.events.some((x) => x.id === ev.id));
                        if (mk) focusMarker(mk.key);
                      }} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* the counted Location-not-confirmed list (never dropped, §7) */}
          {unlocated.length > 0 && (
            <div className={`rounded-2xl border border-th-line bg-th-surface p-4 ${mobilePane === "map" ? "hidden lg:block" : ""}`}>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">
                Location not confirmed — {unlocated.length} event{unlocated.length === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-[11px] text-th-muted">
                These events have no verified venue or resolvable city yet. They stay counted and discoverable here; no
                approximate pin is invented for them.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {unlocated.map(({ event: ev }) => (
                  <MapEventRow key={ev.id} ev={ev} flat onOpen={(slug) => navigate("event", { id: slug })} />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MapEventRow({
  ev,
  onOpen,
  onLocate,
  flat,
}: {
  ev: MapEvent;
  onOpen: (slug: string) => void;
  onLocate?: () => void;
  flat?: boolean;
}) {
  const finished = ev.lifecycle === "FINISHED";
  const catLabel = CATEGORY_META[CATEGORY_ALIAS[ev.category ?? ""] ?? ev.category ?? ""]?.label ?? ev.category ?? "Event";
  return (
    <div className={`group flex items-stretch gap-0 overflow-hidden ${flat ? "rounded-xl border border-th-line" : ""}`}>
      <div className="relative w-24 shrink-0 overflow-hidden bg-th-deep">
        <TextLedCard title={ev.title} categoryLabel={catLabel} city={ev.city ?? ""} compact />
        {finished && <FinishedRibbon />}
      </div>
      <button
        onClick={() => onOpen(ev.slug)}
        className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-3 py-2.5 text-left hover:bg-th-sunken/60 min-h-11"
      >
        <span className="flex w-full items-center gap-2">
          <span className="truncate text-sm font-semibold text-th-ink">{ev.title}</span>
          <span
            className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
              finished ? "bg-[#B4232D]/15 text-[#D9736C]" : "bg-th-pill text-th-muted"
            }`}
          >
            {LIFECYCLE_LABELS[ev.lifecycle]}
          </span>
        </span>
        <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-th-muted">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden />
            {ev.venue ? `${ev.venue}, ` : ""}{ev.city ?? "location pending"}
          </span>
          {ev.starts_at && (
            <span className="tabular-nums">{new Date(ev.starts_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>
          )}
        </span>
        <span className="flex items-center gap-2 text-[10px] text-th-faint">
          {ev.admission_kind && ev.admission_kind !== "UNKNOWN" && <span>{ADMISSION_LABELS[ev.admission_kind as AdmissionKind]}</span>}
          {ev.from_price_minor !== null && ev.currency && (
            <span className="tabular-nums">from {fmtMinorRetail(ev.from_price_minor, ev.currency)}</span>
          )}
        </span>
      </button>
      {onLocate && (
        <button
          onClick={onLocate}
          aria-label={`Locate ${ev.title} on the map`}
          className="flex w-10 shrink-0 items-center justify-center border-l border-th-line text-th-muted hover:text-th-gold-text"
        >
          <Navigation className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
