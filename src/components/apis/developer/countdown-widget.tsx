"use client";

/**
 * The countdown widget — a live ticking countdown to an event's starts_at,
 * rendered from real GET /api/events data. Embeddable via the iframe deep
 * link `/?view=developer&widget=countdown&evt=<slug>` (omit `evt` for the
 * next upcoming event).
 */
import { useEffect, useMemo, useState } from "react";
import { fmtClock, fmtDay, openEvent, upcomingEvents, type WidgetProps } from "./widget-shared";

function splitRemaining(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

export function CountdownWidget({
  events,
  loading,
  standalone,
  navigate,
  eventSlug,
}: WidgetProps & { eventSlug?: string }) {
  const [tick, setTick] = useState(() => Date.now());
  const [chosen, setChosen] = useState<string | undefined>(eventSlug);

  // one tick per second — the countdown is live, not a static stamp
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const pool = useMemo(() => upcomingEvents(events), [events]);
  const target = useMemo(() => {
    if (chosen) {
      const found = events.find((e) => e.slug === chosen);
      if (found) return found;
    }
    return pool[0];
  }, [chosen, events, pool]);

  const starts = target ? new Date(target.starts_at).getTime() : 0;
  const live = target && starts > tick;
  const r = splitRemaining(starts - tick);

  if (loading && !target) {
    return <div className="h-24 animate-pulse rounded-lg bg-th-sunken" aria-hidden />;
  }
  if (!target) {
    return (
      <div className="rounded-lg border border-th-line bg-th-surface p-4 text-xs text-th-muted">
        No live events returned by the catalog — the countdown has nothing to count to.
      </div>
    );
  }

  return (
    <div className={standalone ? "" : "rounded-xl border border-th-line bg-th-surface p-4"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">
            {live ? "Counting down to doors" : "Event started"}
          </p>
          <button
            type="button"
            onClick={() => openEvent(standalone, navigate, target.slug)}
            className="mt-1 block max-w-full truncate text-left font-outfit text-base font-semibold text-th-ink hover:underline sm:text-lg"
            title={target.title}
          >
            {target.title}
          </button>
          <p className="mt-0.5 truncate text-xs text-th-muted">
            {fmtDay(target.starts_at)} · {fmtClock(target.starts_at)} · {target.city}, {target.country}
          </p>
        </div>
        {target.cover ? (
          <img
            src={target.cover}
            alt=""
            aria-hidden
            loading="lazy"
            className="hidden h-14 w-14 shrink-0 rounded-lg border border-th-line object-cover sm:block"
          />
        ) : null}
      </div>

      <div
        className="mt-4 grid grid-cols-4 gap-2"
        role="timer"
        aria-label={`Time until ${target.title}: ${live ? `${r.days} days ${r.hours} hours ${r.minutes} minutes` : "already started"}`}
      >
        {[
          { v: live ? r.days : 0, l: "days" },
          { v: live ? r.hours : 0, l: "hours" },
          { v: live ? r.minutes : 0, l: "min" },
          { v: live ? r.seconds : 0, l: "sec" },
        ].map((cell) => (
          <div key={cell.l} className="rounded-lg border border-th-line bg-th-sunken py-2 text-center">
            <p className="font-mono text-xl font-bold tabular-nums text-th-ink">{pad(cell.v)}</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-th-faint">{cell.l}</p>
          </div>
        ))}
      </div>
      {!live && (
        <p className="mt-2 text-[11px] text-th-muted">
          Doors opened {fmtDay(target.starts_at)} at {fmtClock(target.starts_at)} — this event is live or past.
        </p>
      )}

      {!standalone && pool.length > 1 && (
        <label className="mt-3 block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-th-faint">Count down to another event</span>
          <select
            value={chosen ?? pool[0].slug}
            onChange={(e) => setChosen(e.target.value)}
            className="mt-1 w-full rounded-lg border border-th-line bg-th-sunken px-2.5 py-2 text-xs text-th-ink"
          >
            {pool.slice(0, 30).map((e) => (
              <option key={e.slug} value={e.slug}>
                {fmtDay(e.starts_at)} — {e.title}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
