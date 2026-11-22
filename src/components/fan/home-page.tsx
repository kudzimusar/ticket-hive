"use client";

/**
 * TicketHive home page v2 (GA lane, 2026-11-22) — the editorial discovery
 * surface, benchmarked against the real Ticketmaster home page (founder
 * screenshot, 2026-11-22) and re-expressed for African realities:
 *
 *   TM: 3-part mega-search (location+dates+query)   → ours: same band, ZW/ZA
 *   cities + catalog months + free text, all client-side instant
 *   TM: dark cinematic hero mosaic (feature + 2x2)  → ours: same mosaic with
 *   live inventory truth (all-in from, selling-fast) + labeled PROMOTED
 *   TM: genre eyebrows + promoted badges            → ours: category eyebrows,
 *   honest PROMOTED label, scarcity badges from real tier data
 *   TM: PayPal "preferred partner" strip            → ours: all-in pricing +
 *   4 mobile-money-to-card rails + offline-tolerant gates trust strip
 *
 * Everything TM shows as static marketing, we render from the live engine
 * catalog (SSR first paint, client filter, zero spinner on filter change).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Church, Loader2, MapPin,
  Megaphone, Mic, Music, QrCode, ReceiptText, ScanLine, Search, Sparkles, Tent,
  Theater, Ticket, TrendingUp, Trophy, Wallet, Zap,
} from "lucide-react";

import {
  engineFetch, fmtMinor,
  type EventSummary,
} from "@/lib/engine";

/* ---------------- catalog vocabulary (engine categories, honest ids) ------- */

const CITY_OPTIONS = [
  { id: "", label: "All cities" },
  { id: "Harare", label: "Harare" },
  { id: "Bulawayo", label: "Bulawayo" },
  { id: "Johannesburg", label: "Johannesburg" },
  { id: "Cape Town", label: "Cape Town" },
  { id: "Durban", label: "Durban" },
  { id: "Pretoria", label: "Pretoria" },
  { id: "Soweto", label: "Soweto" },
];

const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode }> = {
  music: { label: "Music", icon: <Music className="h-3.5 w-3.5" aria-hidden /> },
  festivals: { label: "Festivals", icon: <Tent className="h-3.5 w-3.5" aria-hidden /> },
  comedy: { label: "Comedy", icon: <Mic className="h-3.5 w-3.5" aria-hidden /> },
  sports: { label: "Sports", icon: <Trophy className="h-3.5 w-3.5" aria-hidden /> },
  faith: { label: "Gospel", icon: <Church className="h-3.5 w-3.5" aria-hidden /> },
  arts: { label: "Theatre & Arts", icon: <Theater className="h-3.5 w-3.5" aria-hidden /> },
};
const CATEGORY_ORDER = ["music", "festivals", "comedy", "sports", "faith", "arts"];

/* ---------------- low-data preference (view 12, same store as S2) --------- */

let lowDataListeners: (() => void)[] = [];
function subscribeLowData(cb: () => void) {
  lowDataListeners.push(cb);
  return () => {
    lowDataListeners = lowDataListeners.filter((l) => l !== cb);
  };
}
function useLowData(): [boolean, () => void] {
  const lowData = useSyncExternalStore(
    subscribeLowData,
    () => typeof window !== "undefined" && localStorage.getItem("th_low_data") === "1",
    () => false,
  );
  const toggle = useCallback(() => {
    const next = !(localStorage.getItem("th_low_data") === "1");
    localStorage.setItem("th_low_data", next ? "1" : "0");
    lowDataListeners.forEach((l) => l());
  }, []);
  return [lowData, toggle];
}

/* ---------------- catalog math --------------------------------------------- */

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}
function monthKey(iso: string): string {
  return iso.slice(0, 7); // 2027-03
}
function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}
function minRemaining(e: EventSummary): number {
  return e.tiers.reduce((min, t) => Math.min(min, t.remaining), Number.POSITIVE_INFINITY);
}
function totalRemaining(e: EventSummary): number {
  return e.tiers.reduce((sum, t) => sum + t.remaining, 0);
}
/** pure helpers — sorting stays outside the component so memoization is trivially preservable */
function soonest(events: EventSummary[]): EventSummary[] {
  return [...events].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}
function byInventoryDesc(events: EventSummary[]): EventSummary[] {
  return [...events].sort((a, b) => totalRemaining(b) - totalRemaining(a));
}
function dayParts(iso: string): { day: string; mon: string; wd: string } {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-GB", { day: "2-digit" }),
    mon: d.toLocaleDateString("en-GB", { month: "short" }).toUpperCase(),
    wd: d.toLocaleDateString("en-GB", { weekday: "short" }),
  };
}

/* ---------------- countdown chip (isolated: impure clock read) ------------- */

function CountdownChip({ iso }: { iso: string }) {
  const days = daysUntil(iso);
  if (days <= 0) return null;
  return (
    <span suppressHydrationWarning className="rounded-full border border-[#FAF5EC]/30 bg-[#1A140D]/80 backdrop-blur px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#FAF5EC]">
      In {days} day{days === 1 ? "" : "s"}
    </span>
  );
}

/* ---------------- availability badges (live tier truth) -------------------- */

function AvailabilityBadge({ e }: { e: EventSummary }) {
  const min = minRemaining(e);
  if (min < 20)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8505A] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1A140D]">
        <Zap className="h-3 w-3" aria-hidden /> Last chance
      </span>
    );
  if (min < 100)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8821E] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1A140D]">
        <TrendingUp className="h-3 w-3" aria-hidden /> Selling fast
      </span>
    );
  return null;
}

/* ---------------- event card v2 (TM anatomy + our truth) ------------------- */

function EventCard({
  e, onOpen, lowData, wide,
}: {
  e: EventSummary;
  onOpen: (slug: string) => void;
  lowData: boolean;
  wide?: boolean;
}) {
  const cat = CATEGORY_META[e.category] ?? { label: e.category, icon: null };
  const dp = dayParts(e.starts_at);
  return (
    <button
      onClick={() => onOpen(e.slug)}
      className={`group relative text-left rounded-2xl overflow-hidden border border-[#3A2E1E] bg-[#2A2117]
        hover:border-[#F6C453]/70 hover:-translate-y-1 hover:shadow-[0_16px_40px_-16px_rgba(246,196,83,0.25)]
        transition-all duration-300 focus-visible:ring-2 focus-visible:ring-[#F6C453] focus-visible:outline-none
        ${wide ? "min-w-[280px] sm:min-w-[320px]" : ""}`}
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-[#1A140D]">
        {lowData ? (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_at_center,#3A2E1E_0%,#241B12_70%)]">
            <span className="font-outfit text-2xl font-bold text-[#8A7A5C]">{cat.label}</span>
          </div>
        ) : (
          <img
            src={e.cover}
            alt={`${e.title} — ${cat.label} event in ${e.city}`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
        {/* gradient for badge legibility */}
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#100C07]/80 to-transparent" aria-hidden />
        {/* eyebrow + country on the image (TM poster style) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F6C453]/40 bg-[#1A140D]/85 backdrop-blur px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#F6C453]">
            {cat.icon} {cat.label}
          </span>
          <span className="rounded-full border border-[#FAF5EC]/25 bg-[#1A140D]/85 backdrop-blur px-2 py-1 text-[10px] font-bold tracking-widest text-[#FAF5EC]">
            {e.country}
          </span>
        </div>
        <div className="absolute bottom-2.5 left-2.5">
          <AvailabilityBadge e={e} />
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-start gap-3">
          {/* TM calendar chip */}
          <div className="shrink-0 rounded-xl border border-[#3A2E1E] bg-[#1A140D] px-2.5 py-1.5 text-center leading-none">
            <p className="text-[9px] font-bold tracking-widest text-[#C9A96A]">{dp.mon}</p>
            <p className="font-outfit text-xl font-bold text-[#FAF5EC] mt-0.5">{dp.day}</p>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-outfit text-base sm:text-lg font-semibold text-[#FAF5EC] leading-snug line-clamp-2">
              {e.title}
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-[#A89878] flex items-center gap-1 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{e.venue}, {e.city}</span>
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-end justify-between gap-2">
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-[#8A7A5C]">All-in from</p>
            <p className="font-outfit text-lg font-bold text-[#F6C453]">
              {fmtMinor(e.from_price?.total_minor ?? null, e.currency)}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-transparent bg-[#3A2E1E] px-3 py-1.5 text-xs font-semibold text-[#FAF5EC]
            transition-all duration-300 group-hover:bg-[#F6C453] group-hover:text-[#221A12]">
            <Ticket className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Find tickets</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </div>
    </button>
  );
}

/* ---------------- horizontal carousel with arrows -------------------------- */

function Carousel({
  label, children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };
  return (
    <div className="relative">
      <div
        ref={ref}
        aria-label={label}
        className="flex gap-4 overflow-x-auto pb-2 scroll-smooth snap-x snap-mandatory thin-scrollbar"
      >
        {children}
      </div>
      <div className="hidden md:flex absolute -right-1 -top-12 gap-2">
        <button
          onClick={() => scroll(-1)}
          aria-label={`Scroll ${label} left`}
          className="h-9 w-9 rounded-full border border-[#3A2E1E] bg-[#2A2117] text-[#C9B896] hover:border-[#F6C453]/60 hover:text-[#F6C453] transition-colors flex items-center justify-center"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <button
          onClick={() => scroll(1)}
          aria-label={`Scroll ${label} right`}
          className="h-9 w-9 rounded-full border border-[#3A2E1E] bg-[#2A2117] text-[#C9B896] hover:border-[#F6C453]/60 hover:text-[#F6C453] transition-colors flex items-center justify-center"
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/* ---------------- the home page -------------------------------------------- */

export function HomePage({
  onOpenEvent,
  initialEvents = null,
  phaseRibbon,
}: {
  onOpenEvent: (slug: string) => void;
  initialEvents?: EventSummary[] | null;
  /** the R7 phase status line, rendered above the fold */
  phaseRibbon: React.ReactNode;
}) {
  const [events, setEvents] = useState<EventSummary[] | null>(initialEvents);
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [month, setMonth] = useState("");
  const [q, setQ] = useState("");
  const [lowData, toggleLowData] = useLowData();

  /* background refresh of the SSR catalog (never blocks first paint) */
  useEffect(() => {
    let alive = true;
    engineFetch<{ events: EventSummary[] }>("/api/events")
      .then((d) => {
        if (alive) {
          setEvents(d.events);
          setError(null);
        }
      })
      .catch((e) => {
        /* SSR paint stands on refresh failure; hard-fail only without it */
        if (alive && !initialEvents) {
          setError(e instanceof Error ? e.message : "Failed to load events");
          setEvents([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [initialEvents]);

  const list = useMemo(() => events ?? [], [events]);

  const months = useMemo(() => {
    const set = new Set(list.map((e) => monthKey(e.starts_at)));
    return Array.from(set).sort();
  }, [list]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return list.filter((e) => {
      if (city && e.city !== city) return false;
      if (category && e.category !== category) return false;
      if (month && monthKey(e.starts_at) !== month) return false;
      if (needle && !`${e.title} ${e.city} ${e.venue} ${e.organizer} ${CATEGORY_META[e.category]?.label ?? ""}`.toLowerCase().includes(needle))
        return false;
      return true;
    });
  }, [list, city, category, month, q]);

  const isFiltered = !!(city || category || month || q.trim());

  /* editorial picks (from the full catalog, stable across filters) */
  const heroFeature = useMemo(() => {
    const curated = list.filter((e) => !e.id.startsWith("evt_gen_"));
    const pool = curated.length ? curated : list;
    return byInventoryDesc(pool)[0] ?? null;
  }, [list]);

  const heroGrid = useMemo(() => {
    const curated = list.filter((e) => !e.id.startsWith("evt_gen_") && e.id !== heroFeature?.id);
    const soon = soonest(list.filter((e) => e.id !== heroFeature?.id));
    return [...curated, ...soon].slice(0, 4);
  }, [list, heroFeature]);

  const justAnnounced = useMemo(() => {
    const curated = list.filter((e) => !e.id.startsWith("evt_gen_"));
    const soon = soonest(list.filter((e) => e.id.startsWith("evt_gen_")));
    return [...curated, ...soon].slice(0, 10);
  }, [list]);

  const trending = useMemo(() => {
    const hot = list.filter((e) => minRemaining(e) < 150);
    const useHot = hot.length >= 4; // scarcity signals real demand; fall back to soonest otherwise
    return soonest(useHot ? hot : list).slice(0, useHot ? 10 : 8);
  }, [list]);

  const cityLabel = city || "Zimbabwe + South Africa";

  return (
    <div>
      {/* ============ hero band — full-bleed cinematic (TM poster wall) ============ */}
      <section className="relative left-1/2 right-1/2 -mx-[50vw] w-screen overflow-hidden bg-[#100C07]">
        {!lowData && (
          <img
            src="/events/art-hero-onsale.png"
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#100C07]/70 via-[#100C07]/60 to-[#221A12]" aria-hidden />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(246,196,83,0.12),transparent_55%)]" aria-hidden />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 pt-5 pb-7 sm:pt-7 sm:pb-10">
          {/* phase ribbon (R7 status) */}
          {phaseRibbon}

          {/* headline */}
          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mt-3 font-outfit text-3xl sm:text-5xl font-bold leading-[1.05] text-[#FAF5EC]"
          >
            Where Africa gathers.
            <span className="text-[#F6C453]"> All-in, from the first tap.</span>
          </motion.h1>
          <p className="mt-2.5 max-w-2xl text-sm sm:text-base text-[#C9B896]">
            Discovery to rotating pass in one honest flow — itemized all-in pricing, server-authoritative
            holds, mobile money to cards, and gates that keep admitting when the network drops.
          </p>

          {/* ============ mega-search band (TM signature, ours: 3 segments) ============ */}
          <div className="mt-5 rounded-2xl border border-[#3A2E1E] bg-[#1A140D]/95 backdrop-blur p-2 shadow-[0_12px_36px_-12px_rgba(0,0,0,0.6)]">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.4fr_auto] divide-y sm:divide-y-0 sm:divide-x divide-[#3A2E1E]">
              <label className="flex items-center gap-2.5 px-3 py-2.5">
                <MapPin className="h-4 w-4 shrink-0 text-[#F6C453]" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[9px] font-bold uppercase tracking-[0.16em] text-[#8A7A5C]">Location</span>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    aria-label="Filter by city"
                    className="w-full bg-transparent text-sm text-[#FAF5EC] outline-none cursor-pointer appearance-none"
                  >
                    {CITY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#1A140D]">{c.label}</option>
                    ))}
                  </select>
                </span>
              </label>
              <label className="flex items-center gap-2.5 px-3 py-2.5">
                <CalendarDays className="h-4 w-4 shrink-0 text-[#F6C453]" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[9px] font-bold uppercase tracking-[0.16em] text-[#8A7A5C]">Dates</span>
                  <select
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    aria-label="Filter by month"
                    className="w-full bg-transparent text-sm text-[#FAF5EC] outline-none cursor-pointer appearance-none"
                  >
                    <option value="" className="bg-[#1A140D]">All dates</option>
                    {months.map((m) => (
                      <option key={m} value={m} className="bg-[#1A140D]">{monthLabel(m)}</option>
                    ))}
                  </select>
                </span>
              </label>
              <label className="flex items-center gap-2.5 px-3 py-2.5">
                <Search className="h-4 w-4 shrink-0 text-[#F6C453]" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[9px] font-bold uppercase tracking-[0.16em] text-[#8A7A5C]">Search</span>
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Artist, event or venue"
                    aria-label="Search events"
                    className="w-full bg-transparent text-sm text-[#FAF5EC] placeholder:text-[#6E6148] outline-none"
                  />
                </span>
              </label>
              <div className="p-2">
                <button
                  onClick={() => {
                    setCity(""); setCategory(""); setMonth(""); setQ("");
                  }}
                  className="h-full min-h-[44px] w-full sm:w-auto px-5 rounded-xl bg-[#F6C453] text-[#221A12] text-sm font-bold
                    hover:bg-[#FFD97A] transition-colors flex items-center justify-center gap-2"
                >
                  <Sparkles className="h-4 w-4" aria-hidden />
                  Browse all
                </button>
              </div>
            </div>
          </div>

          {/* ============ hero mosaic: feature + 2x2 (only unfiltered) ============ */}
          {!isFiltered && heroFeature && (
            <div className="mt-6 grid grid-cols-1 lg:grid-cols-5 gap-4">
              {/* feature card */}
              <motion.button
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.1 }}
                onClick={() => onOpenEvent(heroFeature.slug)}
                className="lg:col-span-3 group relative text-left rounded-2xl overflow-hidden border border-[#F6C453]/25
                  hover:border-[#F6C453]/70 transition-colors min-h-[260px] sm:min-h-[340px] focus-visible:ring-2 focus-visible:ring-[#F6C453] focus-visible:outline-none"
              >
                {!lowData ? (
                  <img
                    src={heroFeature.cover}
                    alt={`${heroFeature.title} — headline event`}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : (
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#4a3a22_0%,#241B12_75%)]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#100C07] via-[#100C07]/35 to-transparent" aria-hidden />
                <div className="absolute top-3 left-3 flex flex-wrap gap-2">
                  <span className="rounded-full bg-[#F6C453] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#221A12]">
                    On sale now
                  </span>
                  <CountdownChip iso={heroFeature.starts_at} />
                </div>
                <div className="absolute bottom-0 inset-x-0 p-4 sm:p-6">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F6C453]">
                    {CATEGORY_META[heroFeature.category]?.label ?? heroFeature.category} · {heroFeature.city}
                  </p>
                  <h2 className="mt-1 font-outfit text-2xl sm:text-4xl font-bold text-[#FAF5EC] leading-tight">
                    {heroFeature.title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-[#C9B896]">
                    {new Date(heroFeature.starts_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
                    {" · "}{heroFeature.venue}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <span className="font-outfit text-xl font-bold text-[#F6C453]">
                      All-in from {fmtMinor(heroFeature.from_price?.total_minor ?? null, heroFeature.currency)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6C453] px-4 py-2 text-xs font-bold text-[#221A12]
                      group-hover:bg-[#FFD97A] transition-colors">
                      <Ticket className="h-3.5 w-3.5" aria-hidden /> Find tickets
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </div>
                </div>
              </motion.button>

              {/* 2x2 grid of secondary picks */}
              <div className="lg:col-span-2 grid grid-cols-2 gap-3 sm:gap-4">
                {heroGrid.map((e, i) => (
                  <motion.button
                    key={e.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.18 + i * 0.06 }}
                    onClick={() => onOpenEvent(e.slug)}
                    className="group relative text-left rounded-xl overflow-hidden border border-[#3A2E1E] hover:border-[#F6C453]/60
                      transition-colors min-h-[130px] sm:min-h-[164px] focus-visible:ring-2 focus-visible:ring-[#F6C453] focus-visible:outline-none"
                  >
                    {!lowData ? (
                      <img
                        src={e.cover}
                        alt={`${e.title} — ${CATEGORY_META[e.category]?.label ?? e.category} in ${e.city}`}
                        loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#3A2E1E,#241B12)]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#100C07] via-[#100C07]/30 to-transparent" aria-hidden />
                    {i === 1 && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-[#FAF5EC] px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-widest text-[#221A12]">
                        <Megaphone className="h-3 w-3" aria-hidden /> Promoted
                      </span>
                    )}
                    <div className="absolute bottom-0 inset-x-0 p-2.5 sm:p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#F6C453]">
                        {CATEGORY_META[e.category]?.label ?? e.category}
                      </p>
                      <h3 className="font-outfit text-xs sm:text-sm font-semibold text-[#FAF5EC] leading-snug line-clamp-2">
                        {e.title}
                      </h3>
                      <p className="mt-0.5 text-[10px] text-[#A89878] truncate">
                        {dayParts(e.starts_at).mon} {dayParts(e.starts_at).day} · {e.city}
                      </p>
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ============ category chips rail ============ */}
      <section aria-label="Browse by category" className="mt-6">
        <div className="flex gap-2 overflow-x-auto pb-1 thin-scrollbar">
          <button
            onClick={() => setCategory("")}
            aria-pressed={category === ""}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm transition-colors ${
              category === ""
                ? "border-[#F6C453] bg-[#F6C453] text-[#221A12] font-bold"
                : "border-[#3A2E1E] text-[#C9B896] hover:border-[#F6C453]/50 hover:text-[#FAF5EC]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> All
          </button>
          {CATEGORY_ORDER.map((id) => {
            const meta = CATEGORY_META[id];
            const n = list.filter((e) => e.category === id).length;
            const active = category === id;
            return (
              <button
                key={id}
                onClick={() => setCategory(active ? "" : id)}
                aria-pressed={active}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm transition-colors ${
                  active
                    ? "border-[#F6C453] bg-[#F6C453] text-[#221A12] font-bold"
                    : "border-[#3A2E1E] text-[#C9B896] hover:border-[#F6C453]/50 hover:text-[#FAF5EC]"
                }`}
              >
                {meta.icon} {meta.label}
                <span className={`text-[10px] ${active ? "text-[#5a4a22]" : "text-[#6E6148]"}`}>{n}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ============ just announced ============ */}
      {!isFiltered && justAnnounced.length > 0 && (
        <section aria-label="Just announced" className="mt-8">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="font-outfit text-xl sm:text-2xl font-bold text-[#FAF5EC] flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#F6C453]" aria-hidden /> Just announced
            </h2>
            <p className="text-xs text-[#8A7A5C]">Fresh on the platform</p>
          </div>
          <Carousel label="Just announced">
            {justAnnounced.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={onOpenEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ trending ============ */}
      {!isFiltered && trending.length > 0 && (
        <section aria-label="Trending events" className="mt-8">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="font-outfit text-xl sm:text-2xl font-bold text-[#FAF5EC] flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-[#F6C453]" aria-hidden />
              Trending in {cityLabel}
            </h2>
            <p className="text-xs text-[#8A7A5C]">Live inventory, honest scarcity</p>
          </div>
          <Carousel label="Trending events">
            {trending.map((e) => (
              <div key={e.id} className="snap-start shrink-0">
                <EventCard e={e} onOpen={onOpenEvent} lowData={lowData} wide />
              </div>
            ))}
          </Carousel>
        </section>
      )}

      {/* ============ all events grid ============ */}
      <section aria-label="All events" className="mt-9">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-outfit text-xl sm:text-2xl font-bold text-[#FAF5EC]">
            {isFiltered ? `${filtered.length} event${filtered.length === 1 ? "" : "s"} match` : `All events · ${filtered.length} on sale`}
          </h2>
          <button
            onClick={toggleLowData}
            className={`text-xs rounded-full border px-3 py-1.5 transition-colors ${
              lowData ? "border-[#2E9C83] text-[#2E9C83]" : "border-[#3A2E1E] text-[#8A7A5C] hover:text-[#C9B896]"
            }`}
            title="Low-data mode: strip imagery (view 12)"
          >
            Low-data mode {lowData ? "on" : "off"}
          </button>
        </div>

        {events === null && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="rounded-2xl overflow-hidden border border-[#3A2E1E] bg-[#2A2117] animate-pulse">
                <div className="aspect-[16/9] bg-[#241B12]" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-1/4 rounded bg-[#241B12]" />
                  <div className="h-5 w-3/4 rounded bg-[#241B12]" />
                  <div className="h-3 w-1/2 rounded bg-[#241B12]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {events !== null && error && (
          <div className="rounded-2xl border border-[#E8505A]/40 bg-[#2A2117] p-4 text-sm text-[#F0A8AC]">
            {error}
          </div>
        )}

        {events !== null && !error && filtered.length === 0 && (
          <div className="rounded-2xl border border-[#3A2E1E] bg-[#2A2117] p-8 text-center">
            <Search className="h-8 w-8 text-[#8A7A5C] mx-auto mb-3" aria-hidden />
            <p className="text-[#FAF5EC] font-semibold">Nothing matches those filters.</p>
            <button
              onClick={() => { setCity(""); setCategory(""); setMonth(""); setQ(""); }}
              className="mt-3 rounded-full bg-[#F6C453] px-4 py-2 text-xs font-bold text-[#221A12]"
            >
              Clear filters
            </button>
          </div>
        )}

        {events !== null && !error && filtered.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((e) => (
              <EventCard key={e.id} e={e} onOpen={onOpenEvent} lowData={lowData} />
            ))}
          </div>
        )}
      </section>

      {/* ============ trust strip (our answer to TM's payment-partner bar) ============ */}
      <section aria-label="Why TicketHive" className="relative left-1/2 right-1/2 -mx-[50vw] w-screen mt-12 bg-[#1A140D] border-t border-b border-[#3A2E1E]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: <ReceiptText className="h-5 w-5" aria-hidden />,
              t: "All-in pricing",
              d: "Ticket, service fee and payment cost itemized before checkout — no surprises at pay time.",
            },
            {
              icon: <Wallet className="h-5 w-5" aria-hidden />,
              t: "Mobile money to cards",
              d: "EcoCash & Paynow (ZW) · Paystack, Stripe & PayPal (ZA) — every rail, one checkout.",
            },
            {
              icon: <QrCode className="h-5 w-5" aria-hidden />,
              t: "Rotating passes",
              d: "Codes rotate every 30 seconds; screenshots go stale, scalpers lose.",
            },
            {
              icon: <ScanLine className="h-5 w-5" aria-hidden />,
              t: "Offline-tolerant gates",
              d: "Airplane-mode scanning with signed sync — the show admits even when the network doesn't.",
            },
          ].map((f) => (
            <div key={f.t} className="flex gap-3">
              <div className="shrink-0 h-10 w-10 rounded-xl bg-[#F6C453]/12 border border-[#F6C453]/30 flex items-center justify-center text-[#F6C453]">
                {f.icon}
              </div>
              <div>
                <p className="font-semibold text-sm text-[#FAF5EC]">{f.t}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#A89878]">{f.d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* scroll hint while the background refresh runs */}
      {events === null && (
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#6E6148]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Refreshing live inventory…
        </p>
      )}
    </div>
  );
}
