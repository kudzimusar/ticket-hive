"use client";

/**
 * The discovery widget — the top-events card list, rendered live from
 * GET /api/events (next upcoming first, real from-prices from the engine's
 * all-in quote). Embeddable via `/?view=developer&widget=discovery&limit=N`.
 */
import { useMemo } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { fmtMinorRetail } from "@/lib/engine";
import { dayKey, fmtClock, openEvent, upcomingEvents, type WidgetProps } from "./widget-shared";

export function DiscoveryWidget({
  events,
  loading,
  standalone,
  navigate,
  limit = 6,
}: WidgetProps & { limit?: number }) {
  const top = useMemo(() => upcomingEvents(events).slice(0, Math.max(1, Math.min(12, limit))), [events, limit]);

  if (loading && top.length === 0) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg bg-th-sunken" aria-hidden />
        ))}
      </div>
    );
  }
  if (top.length === 0) {
    return (
      <div className="rounded-lg border border-th-line bg-th-surface p-4 text-xs text-th-muted">
        The catalog returned no events — nothing to recommend.
      </div>
    );
  }

  return (
    <ul className={standalone ? "space-y-2" : "space-y-2"} aria-label="Top upcoming events">
      {top.map((e) => (
        <li key={e.slug}>
          <button
            type="button"
            onClick={() => openEvent(standalone, navigate, e.slug)}
            className="flex w-full items-center gap-3 rounded-lg border border-th-line bg-th-surface p-2.5 text-left transition-colors hover:border-th-gold-fill/60 hover:bg-th-sunken"
          >
            <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-th-line bg-th-sunken">
              <span className="font-mono text-[10px] uppercase text-th-faint">{new Date(e.starts_at).toLocaleDateString("en-GB", { month: "short" })}</span>
              <span className="font-outfit text-lg font-bold leading-none text-th-ink">{dayKey(e.starts_at).slice(-2)}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-outfit text-sm font-semibold text-th-ink">{e.title}</span>
              <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-th-muted">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                {e.city}, {e.country} · {e.venue.split(",")[0]}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end justify-center">
              <span className="text-xs font-semibold text-th-gold tabular-nums">
                {e.from_price ? fmtMinorRetail(e.from_price.total_minor, e.currency) : "—"}
              </span>
              <span className="mt-0.5 text-[10px] text-th-faint">
                {fmtClock(e.starts_at)} <ArrowRight className="inline h-3 w-3" aria-hidden />
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
