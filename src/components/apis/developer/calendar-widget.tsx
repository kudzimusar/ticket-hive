"use client";

/**
 * The calendar widget — a month grid of real event dates from
 * GET /api/events (starts_at), with a per-day event list. No .ics feed
 * exists in the engine (named honestly in the catalog), so the grid IS the
 * calendar surface. Embeddable via `/?view=developer&widget=calendar`.
 */
import { useMemo, useState } from "react";
import type { EventSummary } from "@/lib/engine";
import { fmtClock, fmtDay, dayKey, openEvent, upcomingEvents, type WidgetProps } from "./widget-shared";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarWidget({ events, loading, standalone, navigate }: WidgetProps) {
  const pool = useMemo(() => upcomingEvents(events), [events]);
  const byDay = useMemo(() => {
    const map = new Map<string, EventSummary[]>();
    for (const e of events) {
      const k = dayKey(e.starts_at);
      const list = map.get(k);
      if (list) list.push(e);
      else map.set(k, [e]);
    }
    return map;
  }, [events]);

  // cursor: null = follow the anchor month (the month of the next upcoming
  // event — a month that HAS real dates, not necessarily the wall-clock
  // month); once the user navigates, the explicit month wins
  const [explicit, setExplicit] = useState<{ y: number; m: number } | null>(null);
  const anchor = useMemo(() => {
    const e = pool[0] ?? events[0];
    const d = e ? new Date(e.starts_at) : new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  }, [pool, events]);
  const cursor = explicit ?? anchor;
  const [selected, setSelected] = useState<string | null>(null);

  const days = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const offset = (first.getDay() + 6) % 7; // Monday-first grid
    const total = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const cells: { day: number; key: string }[] = [];
    for (let day = 1; day <= total; day++) {
      cells.push({ day, key: `${cursor.y}-${String(cursor.m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` });
    }
    return { offset, cells };
  }, [cursor]);

  const monthEvents = days.cells.reduce((a, c) => a + (byDay.get(c.key)?.length ?? 0), 0);
  const todayKey = dayKey(new Date().toISOString());
  const selectedEvents = selected ? byDay.get(selected) ?? [] : [];

  const shift = (delta: number) => {
    setSelected(null);
    const d = new Date(cursor.y, cursor.m + delta, 1);
    setExplicit({ y: d.getFullYear(), m: d.getMonth() });
  };

  if (loading && events.length === 0) {
    return <div className="h-72 animate-pulse rounded-lg bg-th-sunken" aria-hidden />;
  }

  return (
    <div className={standalone ? "" : "rounded-xl border border-th-line bg-th-surface p-4"}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-outfit text-base font-semibold text-th-ink">
          {MONTHS[cursor.m]} <span className="text-th-muted">{cursor.y}</span>
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shift(-1)}
            aria-label="Previous month"
            className="h-8 w-8 rounded-lg border border-th-line bg-th-sunken text-sm text-th-ink hover:bg-th-surface"
          >
            &larr;
          </button>
          <button
            type="button"
            onClick={() => shift(1)}
            aria-label="Next month"
            className="h-8 w-8 rounded-lg border border-th-line bg-th-sunken text-sm text-th-ink hover:bg-th-surface"
          >
            &rarr;
          </button>
        </div>
      </div>
      <p className="mt-0.5 text-[11px] text-th-muted">
        {monthEvents} live event{monthEvents === 1 ? "" : "s"} this month · real dates from the catalog
      </p>

      <div className="mt-3 grid grid-cols-7 gap-1" role="grid" aria-label="Event calendar">
        {DOW.map((d) => (
          <div key={d} className="pb-1 text-center text-[10px] font-semibold uppercase tracking-[0.1em] text-th-faint">
            {d.slice(0, 1)}
          </div>
        ))}
        {Array.from({ length: days.offset }).map((_, i) => (
          <div key={`blank-${i}`} aria-hidden />
        ))}
        {days.cells.map((c) => {
          const count = byDay.get(c.key)?.length ?? 0;
          const isToday = c.key === todayKey;
          const isSelected = selected === c.key;
          return (
            <button
              key={c.key}
              type="button"
              disabled={count === 0}
              onClick={() => setSelected(isSelected ? null : c.key)}
              aria-label={`${MONTHS[cursor.m]} ${c.day}${count > 0 ? ` — ${count} event${count === 1 ? "" : "s"}` : " — no events"}`}
              aria-pressed={isSelected}
              className={[
                "relative flex h-9 flex-col items-center justify-center rounded-lg border text-xs transition-colors",
                count > 0
                  ? "border-th-gold-fill/50 bg-th-gold-fill/10 text-th-ink hover:bg-th-gold-fill/20"
                  : "border-transparent text-th-faint",
                isToday ? "border-th-line ring-1 ring-th-line" : "",
                isSelected ? "outline outline-2 outline-th-gold-fill" : "",
              ].join(" ")}
            >
              <span className={count > 0 ? "font-semibold" : ""}>{c.day}</span>
              {count > 0 && (
                <span className="absolute bottom-1 rounded-full bg-th-gold-fill px-1 font-mono text-[9px] leading-[13px] text-th-on-gold">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="mt-3 rounded-lg border border-th-line bg-th-sunken p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">{fmtDay(selected + "T12:00:00Z")}</p>
          {selectedEvents.length === 0 ? (
            <p className="mt-1 text-xs text-th-muted">No events this day.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {selectedEvents.slice(0, 6).map((e) => (
                <li key={e.slug}>
                  <button
                    type="button"
                    onClick={() => openEvent(standalone, navigate, e.slug)}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-th-surface"
                  >
                    <span className="min-w-0 truncate text-xs font-medium text-th-ink">{e.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-th-muted">{fmtClock(e.starts_at)}</span>
                  </button>
                </li>
              ))}
              {selectedEvents.length > 6 && (
                <li className="px-2 text-[10px] text-th-faint">+ {selectedEvents.length - 6} more this day</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
