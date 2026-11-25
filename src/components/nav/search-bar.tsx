"use client";

/**
 * R2 public chrome — the global 3-segment search (teardown fact E2):
 *   LOCATION — an input with autocomplete over the taxonomy city names,
 *   DATES — From/To date inputs + Clear,
 *   SEARCH — the keyword input,
 *   and a bold Search button → navigate("search", { q, city, from, to }).
 * Desktop (xl+) renders the compact segmented bar in the header's right
 * side; below xl the same form collapses behind a search-icon trigger
 * (popover) so the header never overflows — the mobile drawer also embeds
 * the stacked form (search-bar exports SearchForm for that).
 */

import { useId, useMemo, useRef, useState } from "react";
import { CalendarDays, Search as SearchIcon } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CITIES, OTHER_MARKET_CITIES, type CityEntry } from "@/lib/taxonomy";
import type { NavigateFn } from "@/lib/views";

const ALL_CITIES: CityEntry[] = [...CITIES, ...OTHER_MARKET_CITIES];

function fmtShort(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/* -------------------------------------------------------------------------- */
/* the shared form                                                             */
/* -------------------------------------------------------------------------- */

export function SearchForm({
  navigate,
  layout,
  onSubmitted,
}: {
  navigate: NavigateFn;
  layout: "bar" | "stacked";
  onSubmitted?: () => void;
}) {
  const [city, setCity] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const blurTimer = useRef<number | null>(null);

  const matches = useMemo(() => {
    const needle = city.trim().toLowerCase();
    if (!needle) return [] as CityEntry[];
    const starts = ALL_CITIES.filter((c) => c.name.toLowerCase().startsWith(needle));
    const contains = ALL_CITIES.filter(
      (c) => !c.name.toLowerCase().startsWith(needle) && c.name.toLowerCase().includes(needle),
    );
    return [...starts, ...contains].slice(0, 7);
  }, [city]);

  const openSuggest = () => {
    if (blurTimer.current !== null) {
      window.clearTimeout(blurTimer.current);
      blurTimer.current = null;
    }
    if (city.trim()) setSuggestOpen(true);
  };

  const closeSuggest = () => setSuggestOpen(false);

  const pick = (c: CityEntry) => {
    setCity(c.name);
    setActive(-1);
    closeSuggest();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    closeSuggest();
    navigate("search", {
      q: q.trim() || undefined,
      city: city.trim() || undefined,
      from: from || undefined,
      to: to || undefined,
    });
    onSubmitted?.();
  };

  const datesLabel = from && to ? `${fmtShort(from)} – ${fmtShort(to)}` : from ? `From ${fmtShort(from)}` : "Dates";

  const locationField = (
    <div className="relative">
      <input
        type="text"
        value={city}
        onChange={(e) => {
          setCity(e.target.value);
          setActive(-1);
          setSuggestOpen(!!e.target.value.trim());
        }}
        onFocus={openSuggest}
        onBlur={() => {
          // let a mousedown on a suggestion land before the list disappears
          blurTimer.current = window.setTimeout(() => setSuggestOpen(false), 120);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setSuggestOpen(false);
            return;
          }
          if (!suggestOpen || matches.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? matches.length - 1 : i - 1));
          } else if (e.key === "Enter" && active >= 0 && matches[active]) {
            e.preventDefault();
            pick(matches[active]);
          }
        }}
        placeholder="Location"
        aria-label="Location — city or market"
        role="combobox"
        aria-expanded={suggestOpen && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={suggestOpen && active >= 0 ? `${listId}-opt-${active}` : undefined}
        autoComplete="off"
        className={`w-full bg-transparent text-sm text-th-ink placeholder:text-th-ghost focus:outline-none ${
          layout === "bar" ? "h-10 px-3" : "h-11 rounded-lg border border-th-line bg-th-bg px-3 focus:ring-2 focus:ring-th-gold-fill"
        }`}
      />
      {suggestOpen && matches.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="City suggestions"
          className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-th-line bg-th-surface py-1 shadow-lg"
        >
          {matches.map((c, i) => (
            <li key={c.slug} id={`${listId}-opt-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => {
                  e.preventDefault(); // keep the input's blur from closing first
                  pick(c);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm transition-colors ${
                  i === active ? "bg-th-sunken text-th-ink" : "text-th-muted"
                }`}
              >
                <span>{c.name}</span>
                <span className="text-xs text-th-faint">{c.country}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const keywordInput = (
    <input
      type="text"
      value={q}
      onChange={(e) => setQ(e.target.value)}
      placeholder="Search artists, events, venues"
      aria-label="Search keyword"
      className={`w-full bg-transparent text-sm text-th-ink placeholder:text-th-ghost focus:outline-none ${
        layout === "bar" ? "h-10 px-3" : "h-11 rounded-lg border border-th-line bg-th-bg px-3 focus:ring-2 focus:ring-th-gold-fill"
      }`}
    />
  );

  const dateFields = (
    <div className="flex items-center gap-2">
      <label className="flex flex-1 flex-col gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-faint">
        From
        <input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => setFrom(e.target.value)}
          aria-label="From date"
          className="h-10 rounded-lg border border-th-line bg-th-bg px-2 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill"
        />
      </label>
      <label className="flex flex-1 flex-col gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-faint">
        To
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => setTo(e.target.value)}
          aria-label="To date"
          className="h-10 rounded-lg border border-th-line bg-th-bg px-2 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill"
        />
      </label>
      <button
        type="button"
        onClick={() => {
          setFrom("");
          setTo("");
        }}
        className="h-10 shrink-0 self-end rounded-lg border border-th-line px-3 text-xs font-semibold text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
      >
        Clear
      </button>
    </div>
  );

  if (layout === "bar") {
    return (
      <form
        role="search"
        aria-label="Find events"
        onSubmit={submit}
        className="flex h-10 items-stretch overflow-hidden rounded-full border border-th-line bg-th-surface focus-within:ring-2 focus-within:ring-th-gold-fill"
      >
        <div className="flex w-24 shrink-0 items-center md:w-28">{locationField}</div>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Dates — ${datesLabel}. Open date range`}
              className="flex w-[4.75rem] shrink-0 items-center justify-center gap-1 border-l border-th-line text-xs font-medium text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-th-gold-fill"
            >
              <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{datesLabel}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="center" sideOffset={8} className="w-64 border-th-line bg-th-surface p-3">
            {dateFields}
          </PopoverContent>
        </Popover>
        <div className="flex w-28 min-w-0 items-center border-l border-th-line md:w-32">{keywordInput}</div>
        <button
          type="submit"
          className="shrink-0 border-l border-th-gold-fill bg-th-gold-fill px-3.5 text-sm font-bold text-th-on-gold transition-colors hover:bg-th-gold-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-th-ink"
        >
          Search
        </button>
      </form>
    );
  }

  return (
    <form role="search" aria-label="Find events" onSubmit={submit} className="flex flex-col gap-2.5">
      {locationField}
      {dateFields}
      {keywordInput}
      <button
        type="submit"
        className="h-11 rounded-lg bg-th-gold-fill text-sm font-bold text-th-on-gold transition-colors hover:bg-th-gold-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
      >
        Search
      </button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* header placement: inline bar at xl+, icon-triggered popover below          */
/* -------------------------------------------------------------------------- */

export function SearchBar({ navigate }: { navigate: NavigateFn }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="hidden xl:block">
        <SearchForm navigate={navigate} layout="bar" />
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Search events"
            aria-expanded={open}
            aria-haspopup="dialog"
            className="flex h-11 w-11 items-center justify-center rounded-full text-th-soft transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill xl:hidden"
          >
            <SearchIcon className="h-5 w-5" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={8} className="w-[min(21rem,calc(100vw-2rem))] border-th-line bg-th-surface p-3">
          <p className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
            Find events
          </p>
          <SearchForm navigate={navigate} layout="stacked" onSubmitted={() => setOpen(false)} />
        </PopoverContent>
      </Popover>
    </>
  );
}
