"use client";

/**
 * R3 ArtistPage (agent A2) — the artist/organizer profile (E10): hero with
 * upcoming count, breadcrumb (Home / {family} / {artist}), list ↔ calendar
 * view toggle, date-range filter, event rows with venue + support info from
 * the real description where present, and "Save to favorites" — which calls
 * POST /api/favorites when a fan session exists and, on 401/404 (A3's auth
 * is landing in parallel), shows the honest signed-out state instead of
 * pretending.
 */
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarRange, ChevronRight, Heart, LayoutList, MapPin, Ticket } from "lucide-react";
import { EngineError, engineFetch, fmtDate, fmtTime, fmtMinorRetail, type EventSummary } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";
import { CATEGORY_META, LoadingCards, EmptyState, PageHero, PastBadge, isPastEvent, organizerStats, soonest } from "./kit";

/* support-act billing, read from the real description where present */
function supportLine(desc: string | undefined): string | null {
  if (!desc) return null;
  const sentences = desc.split(/(?<=[.!?])\s+/);
  return (
    sentences.find((s) => /\b(support|supporting|opening act|opens the|special guest|guest psalmist|co-headlin|tribute set)/i.test(s)) ?? null
  );
}

type FavState = "idle" | "saving" | "saved" | "signedout" | "error";

export function ArtistPage({ params, navigate }: ViewProps) {
  const artist = params.id ?? "";
  const name = artist ? decodeURIComponent(artist) : "";
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [from, setFrom] = useState(params.from ?? "");
  const [to, setTo] = useState(params.to ?? "");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [fav, setFav] = useState<FavState>("idle");
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    if (!name) return;
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events?lifecycle=all&limit=200")
      .then((d) => alive && setEvents(d.events.filter((e) => (e.organizer ?? "").toLowerCase() === name.toLowerCase())))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [name]);

  /* R2 task 3-b: bookable dates vs history — the engine lists PUBLISHED
   * events regardless of date, so past editions never count as "upcoming";
   * they render in their own labelled section below. Today every seeded
   * event is future-dated, so this renders identically to before. */
  const upcoming = useMemo(() => (events ?? []).filter((e) => !isPastEvent(e)), [events]);
  const past = useMemo(
    () =>
      (events ?? [])
        .filter(isPastEvent)
        .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()),
    [events],
  );

  /* R4 contract (A3, landed): favorites are event-scoped and session-
   * authenticated (GET/POST /api/favorites, POST body {event_id}). "Save
   * {artist}" = favoriting their announced events; the mount check shows the
   * already-saved state, and 401/404 renders the honest signed-out state. */
  useEffect(() => {
    if (!events || events.length === 0 || fav !== "idle") return;
    let alive = true;
    engineFetch<{ favorites: { event_id: string }[] }>("/api/favorites")
      .then((d) => {
        if (!alive) return;
        const saved = new Set(d.favorites.map((f) => f.event_id));
        const n = events.filter((e) => saved.has(e.id)).length;
        if (n > 0) {
          setSavedCount(n);
          if (n === events.length) setFav("saved");
        }
      })
      .catch(() => undefined); /* no session info → the button's POST reveals the truth */
    return () => {
      alive = false;
    };
  }, [events, fav]);

  const stat = useMemo(() => (events && events.length > 0 ? organizerStats(events, 1)[0] : undefined), [events]);

  const shown = useMemo(() => {
    if (!events) return null;
    return upcoming.filter((e) => {
      const t = new Date(e.starts_at).getTime();
      if (from && t < new Date(`${from}T00:00:00`).getTime()) return false;
      if (to && t > new Date(`${to}T23:59:59`).getTime()) return false;
      return true;
    });
  }, [events, upcoming, from, to]);

  /** month grids (Monday-first, en-GB) over the artist's live dates */
  const months = useMemo(() => {
    if (!shown || shown.length === 0) return [];
    const keys = [...new Set(shown.map((e) => e.starts_at.slice(0, 7)))].sort();
    return keys.map((key) => {
      const [y, m] = key.split("-").map(Number);
      const first = new Date(y, m - 1, 1);
      const daysInMonth = new Date(y, m, 0).getDate();
      const lead = (first.getDay() + 6) % 7; // Monday = 0
      const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
      for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(y, m - 1, d));
      while (cells.length % 7 !== 0) cells.push(null);
      return {
        key,
        label: first.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
        cells,
        byDay: new Map<string, EventSummary[]>(
          [...new Set(shown.filter((e) => e.starts_at.slice(0, 7) === key).map((e) => e.starts_at.slice(0, 10)))].map((day) => [
            day,
            shown.filter((e) => e.starts_at.slice(0, 10) === day),
          ]),
        ),
      };
    });
  }, [shown]);

  const dayEvents = useMemo(() => {
    if (!selectedDay || !shown) return [];
    return shown.filter((e) => e.starts_at.slice(0, 10) === selectedDay);
  }, [selectedDay, shown]);

  const saveFav = async () => {
    if (fav === "saving" || fav === "saved" || !events || events.length === 0) return;
    setFav("saving");
    /* A3's contract: POST /api/favorites {event_id} per event — "save this
     * artist" favorites their whole announced run */
    const results = await Promise.allSettled(
      events.map((e) => engineFetch("/api/favorites", { method: "POST", body: { event_id: e.id } })),
    );
    const ok = results.filter((r) => r.status === "fulfilled").length;
    if (ok === 0) {
      const err = results.find((r) => r.status === "rejected")?.reason;
      /* 401/404 → the honest signed-out state; anything else is a real
       * error we surface as text */
      if (err instanceof EngineError && (err.status === 401 || err.status === 404)) setFav("signedout");
      else setFav("error");
      return;
    }
    setSavedCount(ok);
    setFav("saved");
  };

  if (!name) {
    return <EmptyState title="No artist given" body="Open an artist from a discovery rail or a search result." actionLabel="Back to Discover" onAction={() => navigate("home")} />;
  }

  const family = stat?.family;
  const inputCls =
    "h-11 rounded-lg border border-th-line bg-th-bg px-3 text-sm text-th-ink placeholder:text-th-ghost focus:outline-none focus:ring-2 focus:ring-th-gold-fill";
  const datesSet = !!(from || to);

  return (
    <div className="space-y-6">
      {/* breadcrumb (E10): Home / {family} / {artist} */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-th-muted">
        <button onClick={() => navigate("home")} className="inline-flex min-h-11 items-center hover:text-th-ink transition-colors">
          Home
        </button>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        <button
          onClick={() => navigate(family ? "category" : "search", family ? { id: family.slug } : { q: name })}
          className="inline-flex min-h-11 items-center hover:text-th-ink transition-colors"
        >
          {family ? family.label : "Search"}
        </button>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        <span className="text-th-ink" aria-current="page">{name}</span>
      </nav>

      {/* hero (E10) */}
      <PageHero
        eyebrow={stat?.genre ? `${stat.genre.name} · ${upcoming.length} upcoming` : "Artist"}
        title={name}
        cover={soonest(upcoming)[0]?.cover}
        meta={
          <span suppressHydrationWarning>
            {events === null ? "Loading…" : `${upcoming.length} upcoming event${upcoming.length === 1 ? "" : "s"}`}
            {past.length > 0 ? ` · ${past.length} past` : ""}
            {stat && stat.cities.length > 0 ? ` · ${stat.cities.length} cit${stat.cities.length === 1 ? "y" : "ies"}` : ""}
            {stat?.genre ? ` · ${stat.genre.name}` : ""}
          </span>
        }
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* Save to favorites (E10): the real R4 call (event-scoped), honest
              signed-out state on 401/404 */}
          {fav === "signedout" ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-th-line bg-th-surface/90 p-3">
              <p className="text-xs text-th-muted">
                Sign in to save <span className="font-semibold text-th-ink">{name}</span> to favorites
              </p>
              <button
                onClick={() => navigate("account")}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-th-gold-fill px-4 text-xs font-bold text-th-on-gold hover:opacity-90 transition-opacity"
              >
                Sign in <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={saveFav}
                disabled={fav === "saving"}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-bold transition-colors ${
                  fav === "saved"
                    ? "border border-th-gold-fill bg-th-sunken text-th-ink"
                    : "bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong"
                }`}
              >
                <Heart className={`h-4 w-4 ${fav === "saved" ? "fill-current" : ""}`} aria-hidden />
                {fav === "saved" ? "Saved to favorites" : fav === "saving" ? "Saving…" : "Save to favorites"}
              </button>
              {fav === "saved" && savedCount > 0 && events && (
                <span className="text-xs text-th-muted">
                  {savedCount} of {events.length} event{events.length === 1 ? "" : "s"} ·{" "}
                  <button onClick={() => navigate("myaccount")} className="font-semibold text-th-gold-text hover:underline">
                    manage in My Account
                  </button>
                </span>
              )}
              {fav === "idle" && savedCount > 0 && events && (
                <span className="text-xs text-th-muted">{savedCount} event{savedCount === 1 ? "" : "s"} already in favorites</span>
              )}
            </div>
          )}
          {fav === "error" && <p className="text-xs text-th-danger-soft">Could not save right now — try again shortly.</p>}

          {/* list ↔ calendar toggle (E10) */}
          <div className="flex rounded-full border border-th-line bg-th-surface p-1" role="group" aria-label="View mode">
            <button
              onClick={() => setView("list")}
              aria-pressed={view === "list"}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                view === "list" ? "bg-th-sunken text-th-ink" : "text-th-muted hover:text-th-ink"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" aria-hidden /> List
            </button>
            <button
              onClick={() => setView("calendar")}
              aria-pressed={view === "calendar"}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                view === "calendar" ? "bg-th-sunken text-th-ink" : "text-th-muted hover:text-th-ink"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden /> Calendar
            </button>
          </div>
        </div>
      </PageHero>

      {/* date-range filter (E10) */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-th-line bg-th-surface p-4">
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Date from" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-th-muted">
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Date to" className={inputCls} />
        </label>
        <button
          onClick={() => {
            setFrom("");
            setTo("");
          }}
          disabled={!datesSet}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-th-line px-4 text-xs font-semibold text-th-muted transition-colors hover:text-th-ink disabled:opacity-40"
        >
          <CalendarRange className="h-3.5 w-3.5" aria-hidden /> Clear dates
        </button>
        {shown && <p className="ml-auto text-xs text-th-faint">{shown.length} event{shown.length === 1 ? "" : "s"} in range</p>}
      </div>

      {shown === null ? (
        <LoadingCards n={4} rows="list" />
      ) : shown.length === 0 ? (
        upcoming.length > 0 ? (
          <EmptyState
            title="No events inside that date range"
            body={`${name} has ${upcoming.length} announced date${upcoming.length === 1 ? "" : "s"} — clear the range to see them all.`}
            actionLabel="Clear dates"
            onAction={() => {
              setFrom("");
              setTo("");
            }}
          />
        ) : (
          <EmptyState
            title={past.length > 0 ? `No upcoming events for ${name} right now` : `No announced events for ${name} yet`}
            body={
              past.length > 0
                ? "The dates below have already happened — new dates will appear here first."
                : "Sign in to My Account to set a ticket alert and hear first."
            }
            actionLabel="Browse what's on sale"
            onAction={() => navigate("home")}
          />
        )
      ) : view === "list" ? (
        /* event rows (E10): venue + support info from the real description */
        <ul className="space-y-3">
          {shown.map((e) => {
            const cat = CATEGORY_META[e.category] ?? { label: e.category, icon: null };
            const support = supportLine(e.description);
            return (
              <li key={e.id}>
                <button
                  onClick={() => navigate("event", { id: e.slug })}
                  className="flex w-full items-center gap-4 rounded-2xl border border-th-line bg-th-surface p-4 text-left
                    hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                >
                  <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-th-sunken">
                    {e.cover ? <img src={e.cover} alt="" aria-hidden loading="lazy" className="h-full w-full object-cover" /> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-th-ink">{e.title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-th-muted">
                      <span className="inline-flex items-center gap-1 font-semibold text-th-soft">
                        <MapPin className="h-3 w-3" aria-hidden /> {e.venue}, {e.city}
                      </span>
                      <span className="text-th-faint">
                        {fmtDate(e.starts_at)} · {fmtTime(e.starts_at)}
                      </span>
                    </p>
                    {support && <p className="mt-1 line-clamp-1 text-xs italic text-th-muted">Support: {support}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[9px] uppercase tracking-[0.14em] text-th-faint">All-in from</p>
                    <p className="font-outfit text-base font-semibold text-th-gold-text tabular-nums">
                      {e.from_price ? fmtMinorRetail(e.from_price.total_minor, e.currency) : "—"}
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-th-soft">
                      <Ticket className="h-3 w-3" aria-hidden /> Get tickets
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        /* calendar view (E10): simple month grids of the real dates */
        <div className="space-y-6">
          <div className="max-h-96 space-y-6 overflow-y-auto thin-scrollbar pr-1">
            {months.map((m) => (
              <section key={m.key} aria-label={`${name} ${m.label}`}>
                <h3 className="mb-2 font-outfit text-base font-semibold text-th-ink">{m.label}</h3>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                    <p key={d} className="pb-1 text-[10px] font-bold uppercase tracking-widest text-th-faint">
                      {d}
                    </p>
                  ))}
                  {m.cells.map((cell, i) => {
                    if (!cell) return <div key={`blank-${i}`} className="h-11 rounded-lg" aria-hidden />;
                    const iso = `${cell.getFullYear()}-${String(cell.getMonth() + 1).padStart(2, "0")}-${String(cell.getDate()).padStart(2, "0")}`;
                    const evts = m.byDay.get(iso) ?? [];
                    const active = selectedDay === iso;
                    if (evts.length === 0) {
                      return (
                        <div key={iso} className="flex h-11 items-center justify-center rounded-lg text-xs text-th-ghost">
                          {cell.getDate()}
                        </div>
                      );
                    }
                    return (
                      <button
                        key={iso}
                        onClick={() => setSelectedDay(active ? null : iso)}
                        aria-pressed={active}
                        aria-label={`${evts.length} event${evts.length === 1 ? "" : "s"} on ${iso}`}
                        className={`relative flex h-11 flex-col items-center justify-center rounded-lg border text-xs transition-colors ${
                          active
                            ? "border-th-gold-fill bg-th-sunken font-bold text-th-ink"
                            : "border-th-gold-fill/60 bg-th-surface font-semibold text-th-ink hover:bg-th-sunken"
                        }`}
                      >
                        {cell.getDate()}
                        <span className="absolute bottom-1 inline-flex items-center gap-0.5">
                          {evts.slice(0, 3).map((e) => (
                            <span key={e.id} className="h-1.5 w-1.5 rounded-full bg-th-gold-fill" aria-hidden />
                          ))}
                          {evts.length > 3 && <span className="text-[8px] text-th-faint">+{evts.length - 3}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          {selectedDay && dayEvents.length > 0 && (
            <section aria-label="Events on the selected date">
              <h3 className="mb-2 font-outfit text-base font-semibold text-th-ink">
                {fmtDate(dayEvents[0].starts_at)} · {dayEvents.length} event{dayEvents.length === 1 ? "" : "s"}
              </h3>
              <ul className="space-y-2">
                {dayEvents.map((e) => (
                  <li key={e.id}>
                    <button
                      onClick={() => navigate("event", { id: e.slug })}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-th-line bg-th-surface p-4 text-left hover:bg-th-sunken transition-colors"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-th-ink">{e.title}</span>
                        <span className="block truncate text-xs text-th-muted">
                          {fmtTime(e.starts_at)} · {e.venue}, {e.city}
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
      )}

      {/* past dates (R2 task 3-b): labelled history, newest first — still
       * deep-linkable, never counted as upcoming, no ticket CTA */}
      {shown !== null && past.length > 0 && (
        <section aria-label={`Past events for ${name}`} className="space-y-3">
          <h2 className="font-outfit text-lg font-semibold text-th-ink">Past events</h2>
          <ul className="space-y-2">
            {past.map((e) => (
              <li key={e.id}>
                <button
                  onClick={() => navigate("event", { id: e.slug })}
                  className="flex w-full items-center gap-4 rounded-xl border border-th-line bg-th-surface p-3 text-left
                    hover:bg-th-sunken transition-colors focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
                >
                  <span className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-th-sunken">
                    {e.cover ? (
                      <img src={e.cover} alt="" aria-hidden loading="lazy" className="h-full w-full object-cover opacity-60" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-th-ink">{e.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-th-muted">
                      {fmtDate(e.starts_at)} · {e.venue}, {e.city}
                    </span>
                  </span>
                  <PastBadge />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
