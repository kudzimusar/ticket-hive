"use client";

/**
 * TicketHive fan journey — web/PWA first (Rule R4, master plan view 12):
 * Discover → Event → All-in price → Hold → Pay → Confirmation, driven by the
 * server-authoritative order state machine (one machine, every channel).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, Banknote, Bell, CalendarDays, CalendarPlus, CheckCircle2, ChevronLeft, Clock,
  Heart, History, Hourglass, Loader2, Lock, MapPin, QrCode, RefreshCcw, ShieldCheck, Ticket,
  Timer, Users, Wallet, XCircle, Zap,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { SeatMap } from "@/components/fan/seat-map";
import {
  EngineError, engineFetch, fetchSeries, fmtDate, fmtMinor, fmtMinorRetail, fmtTime, LINE_LABELS,
  type EventDetail, type EventSummary, type OrderView, type PriceQuote, type QueueStatus, type SeatMapResponse,
  type SeriesResponse, type Tier,
} from "@/lib/engine";
import { fanFetch, getFanSession, type FanSession } from "@/lib/fan-auth";

const CITIES = ["All", "Harare", "Bulawayo", "Johannesburg", "Cape Town"];
const CATEGORIES = [
  { id: "All", label: "All" },
  { id: "music", label: "Music" },
  { id: "gospel", label: "Gospel" },
  { id: "comedy", label: "Comedy" },
  { id: "festival", label: "Festival" },
];

/** Low-data preference — external store (localStorage), read via
 * useSyncExternalStore so no mount-time effect setState is needed. */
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
    () => false
  );
  const toggle = useCallback(() => {
    const next = !(localStorage.getItem("th_low_data") === "1");
    localStorage.setItem("th_low_data", next ? "1" : "0");
    lowDataListeners.forEach((l) => l());
  }, []);
  return [lowData, toggle];
}

export function deviceToken(): string {
  if (typeof window === "undefined") return "anon";
  let token = localStorage.getItem("th_device_token");
  if (!token) {
    token = `dev_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    localStorage.setItem("th_device_token", token);
  }
  return token;
}

/* ================= Discover ================= */

function EventCard({ event, onOpen }: { event: EventSummary; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="group text-left rounded-2xl overflow-hidden border border-th-line bg-th-surface hover:border-th-gold-fill/60 hover:-translate-y-0.5 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-th-gold-fill focus-visible:outline-none"
    >
      <div className="th-photo relative aspect-[16/9] overflow-hidden bg-th-deep">
        <img
          src={event.cover}
          alt={`${event.title} — ${event.category} event in ${event.city}`}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute top-3 left-3 flex gap-2">
          <span className="capitalize inline-flex items-center rounded-full border border-th-gold-fill/40 bg-th-bg/85 px-2.5 py-0.5 text-xs font-semibold text-th-gold">
            {event.category}
          </span>
          <span className="inline-flex items-center rounded-full border border-th-ink/25 bg-th-bg/85 px-2.5 py-0.5 text-xs font-semibold text-th-ink">
            {event.country}
          </span>
        </div>
      </div>
      <div className="p-4">
        <p className="text-[11px] tracking-wider uppercase text-th-eyebrow font-mono">
          {fmtDate(event.starts_at)} · {fmtTime(event.starts_at)}
        </p>
        <h3 className="mt-1 font-outfit text-lg font-semibold text-th-ink leading-snug">{event.title}</h3>
        <p className="mt-1 text-sm text-th-muted flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5" aria-hidden /> {event.venue}, {event.city}
        </p>
        <div className="mt-3 flex items-end justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-th-faint">All-in from</p>
            <p className="font-outfit text-xl font-bold text-th-ink tabular-nums">
              {fmtMinor(event.from_price?.total_minor ?? null, event.currency)}
            </p>
          </div>
          <span className="text-xs text-th-muted">{event.tiers.length} price tier{event.tiers.length > 1 ? "s" : ""}</span>
        </div>
      </div>
    </button>
  );
}

export function Discover({
  onOpenEvent,
  initialEvents = null,
}: {
  onOpenEvent: (slug: string) => void;
  /** SSR: server-fetched catalog — the grid paints server-side (S2 acceptance) */
  initialEvents?: EventSummary[] | null;
}) {
  const [events, setEvents] = useState<EventSummary[] | null>(initialEvents);
  const [city, setCity] = useState("All");
  const [category, setCategory] = useState("All");
  const [error, setError] = useState<string | null>(null);
  const [lowData, toggleLowData] = useLowData();

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (city !== "All") params.set("city", city);
      if (category !== "All") params.set("category", category);
      const data = await engineFetch<{ events: EventSummary[] }>(`/api/events?${params}`);
      setEvents(data.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load events");
      setEvents([]);
    }
  }, [city, category]);

  useEffect(() => {
    // fetch-on-mount of server state; setState lands in the promise callback.
    // With SSR initialEvents this is a background refresh — the grid is
    // already painted from the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <div>
      {/* filters */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        {CITIES.map((c) => (
          <button
            key={c}
            onClick={() => setCity(c)}
            aria-pressed={city === c}
            className={`rounded-full px-3.5 py-1.5 text-sm border transition-colors ${
              city === c
                ? "border-th-gold-fill bg-th-gold-fill/10 text-th-ink font-semibold"
                : "border-th-line text-th-soft hover:border-th-gold-fill/50"
            }`}
          >
            {c}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-th-pill" aria-hidden />
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            aria-pressed={category === c.id}
            className={`rounded-full px-3.5 py-1.5 text-sm border transition-colors ${
              category === c.id
                ? "border-th-gold-fill bg-th-gold-fill/10 text-th-ink font-semibold"
                : "border-th-line text-th-soft hover:border-th-gold-fill/50"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {events === null && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl overflow-hidden border border-th-line bg-th-surface animate-pulse">
              <div className="aspect-[16/9] bg-th-sunken" />
              <div className="p-4 space-y-2">
                <div className="h-3 w-1/3 rounded bg-th-sunken" />
                <div className="h-5 w-3/4 rounded bg-th-sunken" />
                <div className="h-3 w-1/2 rounded bg-th-sunken" />
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <Card className="border-th-danger/40 bg-th-surface">
          <CardContent className="p-4 text-sm text-th-danger-soft">
            {error} — <button className="underline" onClick={() => void load()}>retry</button>
          </CardContent>
        </Card>
      )}

      {events !== null && !error && (
        <>
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-th-faint">
              {events.length} live event{events.length === 1 ? "" : "s"} on sale · Zimbabwe + South Africa
            </p>
            <button
              onClick={toggleLowData}
              className={`text-xs rounded-full border px-3 py-1 transition-colors ${
                lowData ? "border-th-ok text-th-ok" : "border-th-line text-th-faint"
              }`}
              title="Low-data mode: strip imagery on first load (view 12)"
            >
              Low-data mode {lowData ? "on" : "off"}
            </button>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((e) => (
              <EventCard
                key={e.id}
                event={e}
                onOpen={() => onOpenEvent(e.slug)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ================= Event detail ================= */

/** E11 (status eyebrow): honest, human words for the engine's event status —
 * unknown values render as the raw code rather than a guess. */
const STATUS_LABELS: Record<string, string> = {
  ON_SALE: "On sale now",
  SALES_ENDED: "Sales ended",
  SCHEDULED: "Not on sale yet",
  POSTPONED: "Postponed",
  CANCELLED: "Cancelled",
};
function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

/** E11 (countdown): compact live countdown copy — d/h/m/s, no invented precision. */
function fmtCountdown(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/** E11 (age guidance): surface ONLY what the organizer actually wrote —
 * a narrow pattern scan of the real description; absent text stays absent. */
function ageGuidanceFromDescription(description: string): string | null {
  if (/18\+/.test(description)) return "Ages 18+ (per the organizer's notes)";
  if (/u-?12|under[ -]?12/i.test(description)) return "Under-12s free with an adult pass (per the organizer's notes)";
  if (/all[ -]?ages/i.test(description)) return "All ages (per the organizer's notes)";
  return null;
}

/** E11 (.ics): RFC 5545 text escaping. */
function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** E11 (.ics): a real calendar entry from the real fields — starts_at, venue,
 * title, description. No DTEND is emitted because the engine carries no end
 * time (inventing one would be a lie the calendar would repeat back). */
function buildIcs(event: EventDetail): string {
  const dt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/?event=${encodeURIComponent(event.slug)}`
      : `/?event=${encodeURIComponent(event.slug)}`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TicketHive//Fan Event//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${event.id}@tickethive`,
    `DTSTAMP:${dt(new Date().toISOString())}`,
    `DTSTART:${dt(event.starts_at)}`,
    `SUMMARY:${icsEscape(event.title)}`,
    `LOCATION:${icsEscape(`${event.venue}, ${event.city}`)}`,
    `DESCRIPTION:${icsEscape(event.description)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function useCountdown(target: string | null | undefined): number {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!target) return;
    const tick = () => setRemaining(Math.max(0, Math.floor((new Date(target).getTime() - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [target]);
  return remaining;
}

export function EventScreen({
  slug,
  onBack,
  onStartCheckout,
  onStartGroupCheckout,
  initialEvent = null,
  initialPreview = null,
}: {
  slug: string;
  onBack: () => void;
  onStartCheckout: (event: EventDetail, tier: Tier, qty: number, promoCode?: string, seatIds?: string[]) => void;
  /** P2-S7 (floor row 23): the group entry — split the payment 4–10 */
  onStartGroupCheckout: (event: EventDetail, tier: Tier, qty: number, promoCode?: string) => void;
  /** SSR: server-fetched event — the page paints server-side (S2 acceptance) */
  initialEvent?: EventDetail | null;
  /** SSR: server-fetched all-in preview for the first tier / default rail / qty 1 */
  initialPreview?: PriceQuote | null;
}) {
  // A client navigation can mount before its server payload arrives.
  // Read matching server data on every render, including after that handoff.
  const serverEvent = initialEvent?.slug === slug ? initialEvent : null;
  const [fetchedEvent, setFetchedEvent] = useState<EventDetail | null>(null);
  const event = serverEvent ?? (fetchedEvent?.slug === slug ? fetchedEvent : null);
  const [selectedTierId, setTierId] = useState<string | null>(null);
  const [selectedRailId, setRailId] = useState<string | null>(null);
  const tierId = selectedTierId ?? event?.tiers[0]?.id ?? null;
  const railId = selectedRailId ?? event?.rails[0]?.id ?? null;
  const [qty, setQty] = useState(2);
  const [preview, setPreview] = useState<PriceQuote | null>(serverEvent ? initialPreview : null);
  // v2.7 (floor row 8): the live seat map + the fan's explicit picks —
  // one price tier per order, capped by per_order_limit, claimed at the hold
  const [seatMap, setSeatMap] = useState<SeatMapResponse | null>(null);
  const [seatMapBusy, setSeatMapBusy] = useState(false);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  // P2-S7 (floor row 54): the promo entry — validate before a cent is shown;
  // refusals render with their names (never a silent no-discount)
  const [promoInput, setPromoInput] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [promoMsg, setPromoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  // R6 E11/E13: per-tier all-in totals (qty-1 pricing preview per tier, default
  // rail) — the tier list and seat-map legend say "all-in from X" from REAL
  // quotes; a failed fetch leaves the honest ticket-price line instead
  const [tierAllIn, setTierAllIn] = useState<Record<string, number | null>>({});
  // R6 E11 (.ics): the calendar file URL — built client-side from the real
  // starts_at/venue/title; SSR paints no link, the mount swaps it in
  const [icsUrl, setIcsUrl] = useState<string | null>(null);
  // R6 E11 (favorites/alerts): the fan's session + saved state. localStorage
  // is client-only — SSR renders the signed-out posture, the mount corrects.
  const [fanSession, setFanSession] = useState<FanSession | null>(null);
  const [fanSessionKnown, setFanSessionKnown] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [hasAlert, setHasAlert] = useState(false);
  const [alertRowId, setAlertRowId] = useState<string | null>(null);
  const [favBusy, setFavBusy] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [accountMsg, setAccountMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    // hydrate the client-only session (same pattern as the shell's staff session)
    setFanSession(getFanSession());
    setFanSessionKnown(true);
  }, []);

  // E13 (all-in from, per tier): one qty-1 preview per tier — the honest
  // per-tier all-in the event page advertises (rail varies the payment line,
  // so "from" rides the default rail and the panel re-quotes on rail change)
  useEffect(() => {
    if (!event) return;
    let cancelled = false;
    const rail = event.rails[0]?.id;
    (async () => {
      const entries: [string, number | null][] = await Promise.all(
        event.tiers.map(async (t): Promise<[string, number | null]> => {
          try {
            const data = await engineFetch<{ quote: PriceQuote }>("/api/pricing/preview", {
              method: "POST",
              body: { slug: event.slug, tier_id: t.id, qty: 1, rail },
            });
            return [t.id, data.quote.total];
          } catch {
            return [t.id, null];
          }
        })
      );
      if (!cancelled) setTierAllIn(Object.fromEntries(entries));
    })();
    return () => { cancelled = true; };
  }, [event?.slug, event]);

  // E11 (.ics): the download URL is a Blob URL, revoked when it changes/unmounts
  useEffect(() => {
    if (!event || typeof window === "undefined") return;
    const blob = new Blob([buildIcs(event)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    setIcsUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [event?.id, event]);

  // E11 (favorites/alerts): when signed in, read the fan's REAL saved rows —
  // the toggles render what the engine returned for THIS fan, nothing guessed
  useEffect(() => {
    if (!fanSession || !event) return;
    let cancelled = false;
    (async () => {
      try {
        const [f, a] = await Promise.all([
          fanFetch<{ favorites: { event_id: string }[] }>("/api/favorites"),
          fanFetch<{ alerts: { id: string; event_id: string; kind: string }[] }>("/api/alerts"),
        ]);
        if (cancelled) return;
        setIsFavorite(f.favorites.some((x) => x.event_id === event.id));
        const mine = a.alerts.find((x) => x.event_id === event.id && x.kind === "ALERT");
        setHasAlert(!!mine);
        setAlertRowId(mine?.id ?? null);
      } catch {
        // membership unknown — the toggles still act, the engine answers
      }
    })();
    return () => { cancelled = true; };
  }, [fanSession, event?.id, event]);

  /** E11: save/unsave this event for the signed-in fan (fanFetch — real session). */
  const toggleFavorite = async () => {
    if (!event || favBusy) return;
    setFavBusy(true);
    setAccountMsg(null);
    try {
      if (isFavorite) {
        await fanFetch(`/api/favorites/${encodeURIComponent(event.id)}`, { method: "DELETE" });
        setIsFavorite(false);
        setAccountMsg({ ok: true, text: "Removed from your favorites." });
      } else {
        await fanFetch("/api/favorites", { method: "POST", body: { event_id: event.id } });
        setIsFavorite(true);
        setAccountMsg({ ok: true, text: "Saved — it waits under Favorites in My Account." });
      }
    } catch (e) {
      setAccountMsg({ ok: false, text: e instanceof EngineError ? e.message : "Could not reach the server — try again." });
    } finally {
      setFavBusy(false);
    }
  };

  /** E11: ticket alerts on/off for this event (kind ALERT — low-inventory and
   * drop notices; the engine dedupes per fan + event + kind). */
  const toggleTicketAlert = async () => {
    if (!event || alertBusy) return;
    setAlertBusy(true);
    setAccountMsg(null);
    try {
      if (hasAlert && alertRowId) {
        await fanFetch(`/api/alerts/${encodeURIComponent(alertRowId)}`, { method: "DELETE" });
        setHasAlert(false);
        setAlertRowId(null);
        setAccountMsg({ ok: true, text: "Ticket alerts off for this event." });
      } else {
        const data = await fanFetch<{ id: string }>("/api/alerts", {
          method: "POST",
          body: { event_id: event.id, kind: "ALERT" },
        });
        setHasAlert(true);
        setAlertRowId(data.id);
        setAccountMsg({ ok: true, text: "Alerts on — we will tell you when tickets run low or drop." });
      }
    } catch (e) {
      setAccountMsg({ ok: false, text: e instanceof EngineError ? e.message : "Could not reach the server — try again." });
    } finally {
      setAlertBusy(false);
    }
  };

  // E11: the event screen has no navigate prop (the shell renders it outside
  // the view system) — the deep-link path is the shell's own restore surface:
  // /?view=account cold-loads straight into sign-in (same as every ?view link)
  const goSignIn = () => {
    window.location.assign("/?view=account");
  };

  useEffect(() => {
    if (serverEvent) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await engineFetch<EventDetail>(`/api/events/${encodeURIComponent(slug)}`);
        if (!cancelled) setFetchedEvent(data);
      } catch {
        if (!cancelled) setFetchedEvent(null);
      }
    })();
    return () => { cancelled = true; };
  }, [slug, serverEvent]);

  // v2.7 (floor row 8): the live seat map for a seat-level house — the
  // selection surface (statuses refresh on demand: races happen, honestly)
  const loadSeatMap = useCallback(async () => {
    if (!event?.seat_level) return;
    setSeatMapBusy(true);
    try {
      const data = await engineFetch<SeatMapResponse>(`/api/events/${slug}/seats`);
      setSeatMap(data);
    } catch {
      setSeatMap(null);
    } finally {
      setSeatMapBusy(false);
    }
  }, [event?.seat_level, slug]);

  useEffect(() => {
    void loadSeatMap();
  }, [loadSeatMap]);

  const seatLevel = !!event?.seat_level && !!seatMap;

  /** One price tier per order: a pick in another section switches the tier
   * (clears prior picks — one order, one price); the limit caps the pick. */
  const toggleSeat = (seatId: string) => {
    const section = seatMap?.sections.find((s) => s.rows.some((r) => r.seats.some((x) => x.id === seatId)));
    if (!section || !event) return;
    if (selectedSeatIds.includes(seatId)) {
      setSelectedSeatIds((prev) => prev.filter((x) => x !== seatId));
      return;
    }
    if (selectedSeatIds.length > 0 && section.tier_id !== tierId) {
      // switching sections = switching tiers — the picks restart there
      setSelectedSeatIds([seatId]);
      setTierId(section.tier_id);
      return;
    }
    setTierId(section.tier_id);
    setSelectedSeatIds((prev) => (prev.length < section.per_order_limit ? [...prev, seatId] : prev));
  };

  // v2.7 (row 8): on a seat-level house the QUANTITY is the pick count
  const effQty = seatLevel ? Math.max(selectedSeatIds.length, 1) : qty;

  useEffect(() => {
    if (!event || !tierId) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await engineFetch<{ quote: PriceQuote }>("/api/pricing/preview", {
          method: "POST",
          body: { slug: event.slug, tier_id: tierId, qty: effQty, rail: railId, ...(promoCode ? { promo_code: promoCode } : {}) },
        });
        if (!cancelled) setPreview(data.quote);
      } catch {
        if (!cancelled) setPreview(null);
      }
    })();
    return () => { cancelled = true; };
  }, [event, tierId, effQty, railId, promoCode]);

  /** Validate + apply a code: the honest answer renders either way. */
  const applyPromo = async () => {
    if (!event || !tierId || !promoInput.trim()) return;
    setPromoBusy(true);
    setPromoMsg(null);
    try {
      const data = await engineFetch<{ promo: { code: string }; formatted: { discount: string } }>("/api/promos/validate", {
        method: "POST",
        body: { event_slug: event.slug, tier_id: tierId, qty, code: promoInput.trim() },
      });
      setPromoCode(data.promo.code);
      setPromoMsg({ ok: true, text: `${data.promo.code} applied — you save ${data.formatted.discount} at this quantity.` });
    } catch (e) {
      setPromoCode("");
      setPromoMsg({ ok: false, text: e instanceof EngineError ? e.message : "That code could not be applied." });
    } finally {
      setPromoBusy(false);
    }
  };

  // E11: the live countdown hook runs before the early return (hooks are
  // unconditional); the render below decides whether to show it
  const startsIn = useCountdown(event?.starts_at);

  // R3 (TH-DISCOVERY-RELEVANCE-MAP-01 §5.3): the finished-event journey. The
  // server's lifecycle field decides — a verified completed event renders
  // the historical page: FINISHED ribbon, no purchase CTAs, no countdown,
  // previous editions + the next VERIFIED edition (never an invented date).
  // The date fallback only covers stale pre-R3 cached payloads.
  const finished = !!event && (event.lifecycle ?? (new Date(event.starts_at).getTime() < Date.now() ? "FINISHED" : undefined)) === "FINISHED";
  const [series, setSeries] = useState<SeriesResponse | null>(null);
  useEffect(() => {
    if (!event?.series_external_id) return;
    let cancelled = false;
    fetchSeries(event.series_external_id)
      .then((s) => { if (!cancelled) setSeries(s); })
      .catch(() => { /* series linkage absent — the honest "not announced" line renders */ });
    return () => { cancelled = true; };
  }, [event?.series_external_id]);

  if (!event) {
    return (
      <div className="rounded-2xl border border-th-line bg-th-surface p-10 flex items-center justify-center text-th-faint">
        <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading event…
      </div>
    );
  }

  const tier = event.tiers.find((t) => t.id === tierId) ?? event.tiers[0];
  const soldOut = tier.remaining <= 0;
  const saleOpen = event.status === "ON_SALE";
  // E11: the hero countdown — while the event is ON_SALE and starts_at is
  // still ahead, the page counts to the show, live (recomputed every tick)
  const startsFuture = new Date(event.starts_at).getTime() > Date.now();
  const showCountdown = saleOpen && startsFuture;
  const ageLine = ageGuidanceFromDescription(event.description);

  return (
    <div>
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-th-soft hover:text-th-ink mb-4"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden /> All events
      </button>

      {/* E11 hero band: cover, category badge, city+venue, starts_at with a
          live countdown while on sale, the honest status eyebrow, all-in from.
          R3 §5.1/§5.3: finished events render the FINISHED ribbon over the
          poster (or the text-led hero when no approved artwork) and NEVER a
          live countdown. */}
      <div className="rounded-2xl overflow-hidden border border-th-line">
        <div className="th-photo relative aspect-[21/9] max-h-72 bg-th-deep">
            {event.media_mode === "OFFICIAL_ASSET" && event.cover ? (
              <img src={event.cover} alt={`${event.title} official event artwork`} className="h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#4a3a22_0%,#241B12_75%)]">
                <div className="absolute inset-0 opacity-[0.08]" aria-hidden style={{ backgroundImage: "repeating-linear-gradient(135deg, #F6C453 0, #F6C453 1px, transparent 1px, transparent 16px)" }} />
              </div>
            )}
          {finished && (
            <div aria-label="This event has finished" className="absolute inset-x-0 top-0 z-20 flex h-10 items-center justify-center bg-[#B4232D] sm:h-11">
              <span className="font-outfit text-base font-bold uppercase tracking-[0.22em] text-white sm:text-lg">Finished</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-th-bg via-transparent to-transparent" />
          <div className="absolute bottom-4 left-5 right-5">
            <p className="text-[11px] uppercase tracking-[0.2em] text-th-eyebrow font-mono mb-1.5">
              {statusLabel(event.status)}
            </p>
            <div className="flex flex-wrap gap-2 mb-2">
              <Badge className="bg-th-gold-fill text-th-on-gold border-0 hover:bg-th-gold-fill capitalize">{event.category}</Badge>
              <Badge variant="outline" className="border-th-ink/30 text-th-ink bg-th-bg/60">{event.city}</Badge>
            </div>
            <h1 className="font-outfit text-2xl sm:text-3xl font-bold text-th-ink">{event.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-th-soft">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-th-gold" aria-hidden /> {event.venue}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-th-gold" aria-hidden /> {fmtDate(event.starts_at)} · {fmtTime(event.starts_at)}
              </span>
              {showCountdown && (
                <span className="inline-flex items-center gap-1.5 tabular-nums" aria-live="off">
                  <Clock className="h-4 w-4 text-th-gold" aria-hidden />
                  Starts in <span className="font-semibold text-th-ink">{fmtCountdown(startsIn)}</span>
                </span>
              )}
            </div>
            {/* E13: the from-price is ALL-IN (ticket + fees + payment cost at
                the default rail) — the same number the checkout will itemize */}
            <p className="mt-2 text-sm">
              <span className="text-[10px] uppercase tracking-wider text-th-faint">All-in from</span>{" "}
              <span className="font-outfit text-xl font-bold text-th-ink tabular-nums">
                {fmtMinorRetail(event.from_price?.total_minor ?? null, event.currency)}
              </span>
              {event.tiers.length > 1 && (
                <span className="text-xs text-th-faint"> · {event.tiers.length} price tiers</span>
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          {/* E11 event info: the real EventDetail fields + age guidance ONLY
              when the organizer wrote it + calendar/alerts actions */}
          <div className="rounded-xl border border-th-line bg-th-surface p-4 mb-5">
            <h2 className="font-outfit text-base font-semibold text-th-ink mb-3">Event information</h2>
            <dl className="grid gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <dt className="text-th-faint w-28 shrink-0 pt-0.5">Date & time</dt>
                <dd className="text-th-ink">
                  {fmtDate(event.starts_at)} · {fmtTime(event.starts_at)}
                  {showCountdown && (
                    <span className="block text-xs text-th-faint mt-0.5 tabular-nums">in {fmtCountdown(startsIn)}</span>
                  )}
                </dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="text-th-faint w-28 shrink-0 pt-0.5">Venue</dt>
                <dd className="text-th-ink">{event.venue}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="text-th-faint w-28 shrink-0 pt-0.5">City</dt>
                <dd className="text-th-ink">{event.city}</dd>
              </div>
              <div className="flex items-start gap-2">
                <dt className="text-th-faint w-28 shrink-0 pt-0.5">Organizer</dt>
                <dd className="text-th-ink">{event.organizer}</dd>
              </div>
              <div className="flex items-start gap-2 sm:col-span-2">
                <dt className="text-th-faint w-28 shrink-0 pt-0.5">Age guidance</dt>
                <dd className={ageLine ? "text-th-ink" : "text-th-faint"}>
                  {ageLine ?? "Not stated by the organizer"}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {/* .ics from the real starts_at/venue/title — no invented end time */}
              {icsUrl && (
                <a
                  href={icsUrl}
                  download={`${event.slug}.ics`}
                  className="inline-flex items-center gap-2 rounded-xl border border-th-line bg-th-bg text-th-soft hover:text-th-ink hover:border-th-gold-fill/50 h-11 px-4 text-sm transition-colors"
                >
                  <CalendarPlus className="h-4 w-4 text-th-gold" aria-hidden /> Add to calendar
                </a>
              )}
              {fanSessionKnown && !fanSession ? (
                <Button
                  variant="outline"
                  className="h-11 border-th-line text-th-soft hover:text-th-ink hover:border-th-gold-fill/50"
                  onClick={goSignIn}
                >
                  <Bell className="h-4 w-4 mr-2 text-th-gold" aria-hidden /> Sign in for alerts
                </Button>
              ) : fanSession ? (
                <>
                  <Button
                    variant="outline"
                    aria-pressed={isFavorite}
                    disabled={favBusy}
                    className={`h-11 border-th-line ${isFavorite ? "text-th-danger border-th-danger/50 hover:bg-th-danger/10" : "text-th-soft hover:text-th-ink hover:border-th-gold-fill/50"}`}
                    onClick={() => void toggleFavorite()}
                  >
                    {favBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : <Heart className={`h-4 w-4 mr-2 ${isFavorite ? "fill-current" : ""}`} aria-hidden />}
                    {isFavorite ? "Saved to favorites" : "Save to favorites"}
                  </Button>
                  <Button
                    variant="outline"
                    aria-pressed={hasAlert}
                    disabled={alertBusy}
                    className={`h-11 border-th-line ${hasAlert ? "text-th-ok border-th-ok/50 hover:bg-th-ok/10" : "text-th-soft hover:text-th-ink hover:border-th-gold-fill/50"}`}
                    onClick={() => void toggleTicketAlert()}
                  >
                    {alertBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : <Bell className="h-4 w-4 mr-2 text-th-gold" aria-hidden />}
                    {hasAlert ? "Ticket alerts on" : "Get ticket alerts"}
                  </Button>
                </>
              ) : null}
            </div>
            {accountMsg && (
              <p className={`mt-2 text-xs ${accountMsg.ok ? "text-th-ok" : "text-th-danger-soft"}`} role="status">
                {accountMsg.text}
              </p>
            )}
          </div>

          <p className="text-th-muted leading-relaxed max-w-2xl">{event.description}</p>

          {/* Venue zones + map (S2: the event page shows zones, tiers and the
              all-in preview — floor I rows 2–3: interactive seat maps are the
              TM-parity floor; the clean venue-map JSON is the day-one format) */}
          <h2 className="mt-6 mb-3 font-outfit text-lg font-semibold text-th-ink">{seatLevel ? "Seat map" : "Venue zones"}</h2>
          <div className="rounded-xl border border-th-line bg-th-surface p-4">
            <div className="flex flex-wrap gap-2 mb-3">
              {event.zones.map((z) => (
                <span key={z.id} className="rounded-full border border-th-line bg-th-pill px-3 py-1 text-xs text-th-soft">
                  {z.name}
                </span>
              ))}
            </div>
            {event.venue_map ? (
              <div className="text-xs text-th-muted space-y-1">
                <p>
                  {event.venue_map.kind === "seated" ? "Seated house" : "General admission"} ·
                  venue map v{event.venue_map.version} · {event.venue_map.sections.length} section
                  {event.venue_map.sections.length > 1 ? "s" : ""}
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1">
                  {event.venue_map.sections.map((s) => (
                    <span key={s.id}>
                      <span className="text-th-soft">{s.name}</span>
                      {s.kind === "seated" && s.rows && s.seats_per_row
                        ? ` — ${s.rows} rows × ${s.seats_per_row} seats`
                        : " — standing"}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-th-faint">No venue map published.</p>
            )}
          </div>

          {/* v2.7 (floor row 8): the interactive seat map — the selection
              surface for seat-level houses (replaces the tier card list:
              the map's sections ARE the price tiers, per-seat status live).
              R6 E11: tierAllIn feeds the all-in legend; sections filter. */}
          {seatLevel && seatMap ? (
            <div className="mt-4">
              <SeatMap
                map={seatMap}
                currency={event.currency}
                selectedIds={selectedSeatIds}
                onToggleSeat={toggleSeat}
                onRefresh={() => void loadSeatMap()}
                refreshBusy={seatMapBusy}
                tierAllIn={tierAllIn}
              />
            </div>
          ) : (
            <>
              <h2 className="mt-6 mb-3 font-outfit text-lg font-semibold text-th-ink">Price tiers</h2>
              <div className="space-y-2.5">
                {event.tiers.map((t) => {
                  const tSoldOut = t.remaining <= 0;
                  const tAllIn = tierAllIn[t.id];
                  return (
                    <button
                      key={t.id}
                      onClick={() => setTierId(t.id)}
                      aria-pressed={tierId === t.id}
                      aria-disabled={tSoldOut}
                      className={`w-full text-left rounded-xl border p-4 transition-colors ${
                        tierId === t.id
                          ? "border-th-gold-fill bg-th-gold-fill/10"
                          : "border-th-line bg-th-surface hover:border-th-gold-fill/50"
                      } ${tSoldOut ? "opacity-60" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-th-ink">{t.name}</p>
                          <p className="text-xs text-th-faint mt-0.5">
                            {tSoldOut ? (
                              <>Sold out — join the waiting room to wait for returns</>
                            ) : (
                              <>{t.remaining} available · max {t.per_order_limit} per order</>
                            )}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {/* E13: the tier list leads with ALL-IN (a real qty-1
                              quote at the default rail); the ticket price is
                              the itemized line beneath, never the headline */}
                          {tAllIn != null ? (
                            <>
                              <p className="text-[10px] uppercase tracking-wider text-th-faint">All-in from</p>
                              <p className="font-outfit text-lg font-bold text-th-ink tabular-nums">{fmtMinorRetail(tAllIn, event.currency)}</p>
                              <p className="text-[11px] text-th-faint tabular-nums">{fmtMinor(t.price_minor, event.currency)} ticket price</p>
                            </>
                          ) : (
                            <p className="font-outfit text-lg font-bold text-th-ink tabular-nums">{fmtMinor(t.price_minor, event.currency)}</p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* sticky purchase panel — R3 §5.3: a FINISHED event renders the
            historical card instead: no Buy/Hold/group CTAs, no countdown,
            "View Past Event" identity, Previous editions, and the next
            VERIFIED edition or the honest "Next date not announced" line. */}
        <div className="lg:sticky lg:top-24 h-fit">
          {finished ? (
            <Card className="border-th-line bg-th-surface">
              <CardContent className="p-5">
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-block h-3 w-10 rounded-sm bg-[#B4232D]" aria-hidden />
                  <h3 className="font-outfit text-base font-semibold text-th-ink">This event has finished</h3>
                </div>
                <p className="text-[11px] leading-relaxed text-th-faint mb-4">
                  Ticket sales are closed. The verified date, venue and organizer below are the historical record —
                  follow the series to hear about the next edition when it is announced.
                </p>
                <dl className="space-y-2 text-sm mb-4">
                  <div className="flex justify-between gap-3">
                    <dt className="text-th-faint">Original date</dt>
                    <dd className="text-right text-th-ink">{fmtDate(event.starts_at)}{event.ends_at ? ` – ${fmtDate(event.ends_at)}` : ""}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-th-faint">Venue</dt>
                    <dd className="text-right text-th-ink">{event.venue}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-th-faint">Organizer</dt>
                    <dd className="text-right text-th-ink">{event.organizer}</dd>
                  </div>
                </dl>

                <div className="rounded-xl border border-th-line bg-th-sunken p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-th-faint">Next edition</p>
                  {series?.next_edition ? (
                    <button
                      onClick={() => { window.location.href = `/?event=${encodeURIComponent(series.next_edition!.slug)}`; }}
                      className="mt-1.5 block w-full rounded-lg border border-th-gold-fill/60 bg-th-gold-fill/10 px-3 py-2.5 text-left hover:bg-th-gold-fill/20 transition-colors"
                    >
                      <span className="block text-sm font-semibold text-th-ink">{series.next_edition.title}</span>
                      <span className="mt-0.5 block text-xs text-th-muted">{fmtDate(series.next_edition.starts_at)} — view the announced edition</span>
                    </button>
                  ) : (
                    <p className="mt-1.5 text-sm font-semibold text-th-ink">Next date not announced</p>
                  )}
                  <p className="mt-1.5 text-[11px] leading-relaxed text-th-faint">
                    {series ? "Dates appear here only when an edition is independently verified — never projected from past years." : "This series has no announced future edition yet."}
                  </p>
                </div>

                {series && series.previous_editions.length > 0 && (
                  <div className="mt-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-th-faint mb-1.5">Previous editions</p>
                    <ul className="space-y-1.5">
                      {series.previous_editions.map((ed) => (
                        <li key={ed.slug}>
                          <button
                            onClick={() => { window.location.href = `/?event=${encodeURIComponent(ed.slug)}`; }}
                            className="flex w-full items-center justify-between gap-3 rounded-lg border border-th-line px-3 py-2 text-left hover:bg-th-sunken transition-colors"
                          >
                            <span className="min-w-0 truncate text-xs font-semibold text-th-ink">{ed.title}</span>
                            <span className="shrink-0 text-[11px] tabular-nums text-th-muted">{fmtDate(ed.starts_at)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <Button
                  variant="outline"
                  className="w-full mt-4 border-th-line text-th-soft hover:text-th-ink h-11"
                  onClick={onBack}
                >
                  <History className="h-4 w-4 mr-2" aria-hidden /> View past event — back to Discover
                </Button>
              </CardContent>
            </Card>
          ) : (
          <Card className="border-th-line bg-th-surface">
            <CardContent className="p-5">
              <h3 className="font-outfit text-base font-semibold text-th-ink mb-3">All-in price preview</h3>
              <p className="text-[11px] text-th-faint mb-3">
                Itemized before checkout — drip pricing is rejected (view 12). Payment cost varies by rail:
              </p>
              <div className="flex flex-wrap gap-1.5 mb-4">
                {event.rails.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRailId(r.id)}
                    aria-pressed={railId === r.id}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      railId === r.id ? "border-th-gold-fill text-th-ink bg-th-gold-fill/10" : "border-th-line text-th-faint"
                    }`}
                  >
                    {r.id}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-th-soft">{seatLevel ? "Seats" : "Tickets"}</span>
                {seatLevel ? (
                  <span className="font-outfit text-lg font-bold text-th-ink tabular-nums" aria-live="polite">
                    {selectedSeatIds.length} selected
                  </span>
                ) : (
                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline" size="icon" className="h-8 w-8 border-th-line text-th-ink hover:bg-th-gold-fill/10"
                      onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity"
                    >–</Button>
                    <span className="font-outfit text-lg font-bold w-6 text-center text-th-ink">{qty}</span>
                    <Button
                      variant="outline" size="icon" className="h-8 w-8 border-th-line text-th-ink hover:bg-th-gold-fill/10"
                      onClick={() => setQty(Math.min(tier?.per_order_limit ?? 4, qty + 1))} aria-label="Increase quantity"
                    >+</Button>
                  </div>
                )}
              </div>

              {preview && (
                <div className="rounded-xl bg-th-bg border border-th-line p-4 space-y-1.5">
                  {preview.lines.map((l) => (
                    <div key={l.label} className="flex justify-between text-sm">
                      <span className={l.label === "promo_discount" ? "text-th-ok" : "text-th-muted"}>
                        {LINE_LABELS[l.label] ?? l.label}{l.label === "face" ? ` × ${preview.qty}` : ""}
                      </span>
                      <span className={`${l.label === "promo_discount" ? "text-th-ok" : "text-th-ink"} font-mono`}>{fmtMinor(l.amount, preview.ccy)}</span>
                    </div>
                  ))}
                  <Separator className="bg-th-pill my-2" />
                  <div className="flex justify-between items-baseline">
                    <span className="text-sm font-semibold text-th-ink">Total, all-in</span>
                    <span className="font-outfit text-2xl font-bold text-th-ink tabular-nums">{fmtMinor(preview.total, preview.ccy)}</span>
                  </div>
                </div>
              )}

              {/* P2-S7 (floor row 54): the promo entry — validate + apply, honest refusals */}
              <div className="mt-3">
                {promoCode ? (
                  <div className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${promoMsg?.ok ? "border-th-ok/50 bg-th-ok/10 text-th-ok" : ""}`}>
                    <span className="font-mono">{promoCode} applied</span>
                    <button className="underline underline-offset-2 hover:text-th-danger" onClick={() => { setPromoCode(""); setPromoInput(""); setPromoMsg(null); }}>
                      remove
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="flex gap-2">
                      <Input
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Promo code"
                        className="bg-th-bg border-th-line text-th-ink font-mono flex-1 h-9"
                        aria-label="Promo code"
                      />
                      <Button variant="outline" className="border-th-line text-th-soft hover:text-th-ink h-9" disabled={promoBusy || !promoInput.trim()} onClick={() => void applyPromo()}>
                        {promoBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Apply"}
                      </Button>
                    </div>
                    {promoMsg && !promoMsg.ok && (
                      <p className="mt-1.5 text-[11px] text-th-danger-soft" role="alert">{promoMsg.text}</p>
                    )}
                  </div>
                )}
              </div>

              {/* R6 E12 (failure journeys): the hold CTA is DISABLED for a
                  sold-out tier — the honest replacement is the waiting-room
                  path (the engine decides: a formed queue takes the ticket,
                  a quiet system answers SOLD_OUT at the hold, never a fake
                  reserve). Off-sale events disable with the real status. */}
              {!saleOpen ? (
                <Button
                  className="w-full mt-4 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11"
                  disabled
                >
                  {statusLabel(event.status)}
                </Button>
              ) : soldOut ? (
                <Button
                  variant="outline"
                  className="w-full mt-4 border-th-warn/60 text-th-warn-soft hover:bg-th-warn/10 hover:text-th-warn h-11"
                  disabled={!tier}
                  onClick={() =>
                    event && tier && onStartCheckout(event, tier, seatLevel ? Math.max(selectedSeatIds.length, 1) : qty, promoCode || undefined, seatLevel && selectedSeatIds.length ? selectedSeatIds : undefined)
                  }
                >
                  <Hourglass className="h-4 w-4 mr-2" aria-hidden /> Sold out — join the waiting room
                </Button>
              ) : (
                <Button
                  className="w-full mt-4 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11"
                  disabled={!tier || (seatLevel && selectedSeatIds.length === 0)}
                  onClick={() => event && tier && onStartCheckout(event, tier, seatLevel ? selectedSeatIds.length : qty, promoCode || undefined, seatLevel ? selectedSeatIds : undefined)}
                >
                  <Ticket className="h-4 w-4 mr-2" aria-hidden />
                  {seatLevel
                    ? `Hold ${selectedSeatIds.length} seat${selectedSeatIds.length > 1 ? "s" : ""} — 8 min`
                    : <>Hold {qty} ticket{qty > 1 ? "s" : ""} — 8 min</>}
                </Button>
              )}
              {soldOut && saleOpen && (
                <p className="mt-2 text-[11px] leading-relaxed text-th-faint">
                  {tier?.name} has no tickets left. The waiting room keeps your place in line — if another fan&apos;s unpaid hold releases, the seat comes back to you first. You are never charged for a missed hold.
                </p>
              )}

              {/* P2-S7 (floor row 23): the group entry — split the payment */}
              <Button
                variant="outline"
                className="w-full mt-2 border-th-line text-th-soft hover:text-th-ink hover:border-th-gold-fill/50 h-11"
                disabled={soldOut || !tier || !saleOpen}
                onClick={() => event && tier && onStartGroupCheckout(event, tier, Math.max(4, qty), promoCode || undefined)}
              >
                <Users className="h-4 w-4 mr-2" aria-hidden /> Buy for a group (4–10) — split the payment
              </Button>
              <p className="mt-3 text-[11px] leading-relaxed text-th-faint flex items-start gap-1.5">
                <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
                Server-authoritative hold with a captcha gate and a live 8-minute countdown. Nothing is reserved until the server confirms.
              </p>
            </CardContent>
          </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/* ================= Checkout (hold → pay → confirm) ================= */

export function Checkout({
  event,
  tier,
  initialQty,
  promoCode,
  seatIds,
  onDone,
  onCancel,
  onOrderUpdated,
}: {
  event: EventDetail;
  tier: Tier;
  initialQty: number;
  /** P2-S7 (floor row 54): the validated code rides the order; the discount
   * freezes into the quote at the intent step (the same two-step as the
   * preview — the battery re-fires with the money on the line). */
  promoCode?: string;
  /** v2.7 (floor row 8): the fan's explicit seat picks — validated at order
   * creation, CLAIMED at the captcha-gated atomic hold (the race is honest:
   * 409 SEATS_TAKEN → re-pick on the live map, never a double-sold seat). */
  seatIds?: string[];
  onDone: (order: OrderView) => void;
  onCancel: () => void;
  onOrderUpdated?: (order: OrderView) => void;
}) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [captcha, setCaptcha] = useState<{ captcha_id: string; question: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [rail, setRail] = useState<string>(event.rails[0]?.id ?? "paynow");
  const [sandboxMsg, setSandboxMsg] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // S3 waiting room: the fan's live queue ticket + last known status
  const [queue, setQueue] = useState<{ ticketId: string; entryNumber: number; orderId: string } | null>(null);
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  // R6 E12: when the last live status actually landed (the refresh indicator
  // shows the fan the page is checking — and when)
  const [statusCheckedAt, setStatusCheckedAt] = useState<number | null>(null);

  const startOrder = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await fanFetch<{ queued: boolean; order?: OrderView; queue_ticket_id?: string; position?: number; order_id?: string; fraud_flagged?: boolean }>("/api/orders", {
        method: "POST",
        body: { slug: event.slug, tier_id: tier.id, qty: initialQty, device_token: deviceToken(), ...(promoCode ? { promo_code: promoCode } : {}), ...(seatIds?.length ? { seat_ids: seatIds } : {}) },
      });
      if (data.queued && data.queue_ticket_id) {
        // virtual waiting room (view 14 S3 / view 28): entry number recorded,
        // admission order randomized — the polling effect below takes over
        setQueue({ ticketId: data.queue_ticket_id, entryNumber: data.position ?? 0, orderId: data.order_id ?? "" });
      } else if (data.order) {
        setOrder(data.order);
        const cap = await engineFetch<{ captcha_id: string; question: string }>("/api/captcha");
        setCaptcha(cap);
      }
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  }, [event.slug, tier.id, initialQty, promoCode, seatIds]);

  useEffect(() => {
    if (!order) void startOrder();
  }, [order, startOrder]);

  // Waiting-room polling (S3): bounded fan-realistic cadence (2.5s → 4s with
  // jitter — the CDN-able queue-page pattern: a static page polling a cheap
  // status endpoint; the origin admission rate is engine-bounded). On
  // ADMITTED the fan is handed straight into captcha → hold → checkout; on
  // CANCELLED the queue has closed (house empty) and the sold-out panel shows.
  const admittedRef = useRef(false);
  useEffect(() => {
    if (!queue) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async (polls: number) => {
      try {
        const st = await engineFetch<QueueStatus>(`/api/queue/${queue.ticketId}`);
        if (cancelled) return;
        setQueueStatus(st);
        setStatusCheckedAt(Date.now());
        if (st.state === "ADMITTED") {
          // Idempotent handoff (admittedRef guards double-run). Deliberately
          // NOT gated on `cancelled`: a parent re-render (e.g. an unstable
          // onOrderUpdated callback) can tear this effect down mid-handoff —
          // the state sets below must still land or the fan is stranded on a
          // NEW order with no captcha. The component stays mounted; only the
          // effect re-ran. (Found live in the S3 browser demo, 2026-11-21.)
          if (!admittedRef.current) {
            admittedRef.current = true;
            const o = await fanFetch<{ order: OrderView }>(`/api/orders/${queue.orderId}`);
            setOrder(o.order);
            onOrderUpdated?.(o.order);
            const cap = await engineFetch<{ captcha_id: string; question: string }>("/api/captcha");
            setCaptcha(cap);
          }
          return; // admitted — polling ends, the checkout flow owns the journey
        }
        if (st.state === "CANCELLED") return; // sold out — panel renders the answer
        timer = setTimeout(() => void tick(polls + 1), Math.min(4000, 2500 + polls * 100) + Math.random() * 500);
      } catch {
        if (!cancelled) timer = setTimeout(() => void tick(polls + 1), 4000);
      }
    };
    void tick(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [queue, onOrderUpdated]);

  const refreshOrder = useCallback(async (orderId: string) => {
    const data = await fanFetch<{ order: OrderView }>(`/api/orders/${orderId}`);
    setOrder(data.order);
    onOrderUpdated?.(data.order);
    return data.order;
  }, [onOrderUpdated]);

  // poll while PAYMENT_PENDING (delayed mobile-money confirmation lands async)
  useEffect(() => {
    if (order?.state === "PAYMENT_PENDING") {
      pollRef.current = setInterval(() => {
        void refreshOrder(order.order_id).then(
          (o) => {
            if (o.state !== "PAYMENT_PENDING" && pollRef.current) {
              clearInterval(pollRef.current);
              pollRef.current = null;
            }
          },
          () => {
            // order vanished (e.g. ops reseed) — stop polling, surface retry
            if (pollRef.current) {
              clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setError({ code: "ORDER_GONE", message: "Order no longer exists on the server — it may have been reset. Start a new order." });
          }
        );
      }, 2000);
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [order?.state, order?.order_id, refreshOrder]);

  const holdRemaining = useCountdown(order?.hold?.state === "ACTIVE" ? order.hold.expires_at : null);

  // R6 E12 (hold-expiry honest journey): the countdown hitting zero is not
  // the end of the story — the server's TTL sweep flips the order to EXPIRED
  // within a second. Probe so the fan lands on the honest EXPIRED panel
  // without tapping anything (no hold-looking UI after the hold is dead).
  // R6 browser-pass fix (2026-11-25): gating on the countdown alone was
  // wrong — at the NEW→HELD transition the countdown renders a STALE 0 for
  // one commit (its target only exists once the hold lands), so the probe
  // fired 1.5s after the hold was PLACED, burned its one shot, and the real
  // expiry never probed: the fan sat on a dead-hold panel at 0:00 (found
  // live in this pass; dev.log showed the order GET 1.5s after the hold
  // POST). The hold's OWN expires_at is the authority — only probe once it
  // is genuinely past AND the countdown agrees.
  const expiryProbedRef = useRef<string | null>(null);
  useEffect(() => {
    if (order?.state !== "HELD" || !order.hold?.expires_at) return;
    if (holdRemaining > 0) return;
    if (new Date(order.hold.expires_at).getTime() > Date.now()) return; // stale 0 — the hold is live
    if (expiryProbedRef.current === order.order_id) return;
    expiryProbedRef.current = order.order_id;
    // no cleanup on purpose: the probes survive parent re-renders (an
    // unstable onOrderUpdated can tear effects down mid-flight — the S3
    // handoff comment above documents the same hazard). Two shots 4.5s
    // apart: the sweep flips the order within ~1s of expiry, but a leading
    // browser clock or a just-missed sweep tick gets the second chance
    // instead of a stranded panel (both refreshes are idempotent).
    setTimeout(() => {
      void refreshOrder(order.order_id).catch(() => {});
    }, 1500);
    setTimeout(() => {
      void refreshOrder(order.order_id).catch(() => {});
    }, 6000);
  }, [order?.state, order?.order_id, order?.hold?.expires_at, holdRemaining, refreshOrder]);

  const placeHold = async () => {
    if (!order || !captcha) return;
    setBusy(true);
    setError(null);
    try {
      const data = await fanFetch<{ order: OrderView }>("/api/holds", {
        method: "POST",
        body: { order_id: order.order_id, captcha_id: captcha.captcha_id, captcha_answer: answer },
      });
      setOrder(data.order);
      onOrderUpdated?.(data.order);
    } catch (e) {
      if (e instanceof EngineError) {
        // v2.7 (row 8): the honest race answer — someone took a picked seat
        // first; the map is the recovery (Back to event → live statuses)
        // R6 E12 (failure journeys): SOLD_OUT at the hold is the tier selling
        // out under the fan — never a fake reserve, never a charge
        const message =
          e.code === "SEATS_TAKEN"
            ? `${e.message} Tap "Back to event" to see the live map and pick again — you were never charged.`
            : e.code === "SOLD_OUT"
              ? "This tier just sold out — the hold was rejected so nothing was reserved and nothing was charged. Tap \u201CBack to event\u201D to join the waiting room for returns or pick another tier."
              : e.message;
        setError({ code: e.code, message });
        if (e.code === "CAPTCHA_FAILED") {
          const cap = await engineFetch<{ captcha_id: string; question: string }>("/api/captcha");
          setCaptcha(cap);
          setAnswer("");
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const createIntent = async () => {
    if (!order) return;
    setBusy(true);
    setError(null);
    try {
      const data = await fanFetch<{ order: OrderView }>("/api/payments/intents", {
        method: "POST",
        body: { order_id: order.order_id, rail },
      });
      setOrder(data.order);
      onOrderUpdated?.(data.order);
    } catch (e) {
      if (e instanceof EngineError) {
        // R6 E12: the order can move under the fan (the TTL sweep expires the
        // hold between the rail tap and this call) — re-read the REAL state so
        // the panel swaps to the honest EXPIRED view, and answer in plain
        // words instead of the raw engine line
        let message = e.message;
        try {
          const fresh = await refreshOrder(order.order_id);
          if (fresh.state === "EXPIRED" || fresh.state === "REVERSED") {
            message =
              "Your 8-minute hold expired before payment — the tickets went back on sale and nothing was charged. Start a new order if you still want them.";
          }
        } catch {
          // the engine's own answer stands
        }
        setError({ code: e.code, message });
      }
    } finally {
      setBusy(false);
    }
  };

  const sandboxPay = async (outcome: "approve" | "decline" | "delayed" | "duplicate") => {
    if (!order?.intent) return;
    setBusy(true);
    setSandboxMsg(null);
    try {
      const data = await fanFetch<{ message: string; order: OrderView }>("/api/sandbox/pay", {
        method: "POST",
        body: { intent_id: order.intent.id, outcome },
      });
      setSandboxMsg(data.message);
      await refreshOrder(order.order_id);
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    if (queue) {
      // the sold-out answer: the queue closed because the house is empty
      if (queueStatus?.state === "CANCELLED") {
        return (
          <div className="max-w-xl mx-auto">
            <button onClick={onCancel} className="inline-flex items-center gap-1.5 text-sm text-th-soft hover:text-th-ink mb-4">
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to event
            </button>
            <Card className="border-th-line bg-th-surface">
              <CardContent className="p-8 text-center">
                <XCircle className="h-12 w-12 text-th-danger mx-auto mb-3" aria-hidden />
                <h2 className="font-outfit text-2xl font-bold text-th-ink">Sold out</h2>
                <p className="text-sm text-th-muted mt-2 max-w-sm mx-auto">
                  The queue closed — every seat for {event.title} is sold and nothing was returned.
                  Your place was kept to the end; you were never charged.
                </p>
                <p className="text-[11px] font-mono text-th-ghost mt-3">
                  entry #{queue.entryNumber} · queue closed by the sold-out sweep (Smart Queue, view 28)
                </p>
                <Button className="mt-5 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11" onClick={onCancel}>
                  Back to event
                </Button>
              </CardContent>
            </Card>
          </div>
        );
      }
      // the fan-facing queue page (view 28, Smart Queue row): live lottery
      // position, honest inventory status, bounded-rate status polling.
      // R6 E12: every state in plain language — position and waiting total
      // live, the inventory answer says what it MEANS, the bot line names no
      // internals, and the refresh indicator shows the check is running.
      const position = queueStatus?.position ?? queue.entryNumber;
      const waitingTotal = queueStatus?.waiting_total ?? 0;
      const inventoryLine =
        queueStatus?.inventory_status === "all_tickets_held"
          ? "All tickets are held right now — waiting for returns. Unpaid holds release automatically after 8 minutes, and returned seats come straight back to this line."
          : queueStatus?.inventory_status === "tier_exhausted"
            ? "This tier is sold out. If held seats are returned they come back to this line — the room closes if the house stays empty."
            : queueStatus?.inventory_status === "tickets_available"
              ? "Tickets are available now — the line is moving in randomized order; your place is shown above."
              : "Saving your place — the first status check is on its way.";
      const checkedAtLabel = statusCheckedAt
        ? new Date(statusCheckedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        : null;
      return (
        <div className="max-w-xl mx-auto">
          <Card className="border-th-line bg-th-surface overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-th-warn-fill via-th-gold-fill to-th-warn-fill" aria-hidden />
            <CardContent className="p-8 text-center">
              <p className="text-[11px] uppercase tracking-widest text-th-faint mb-1">Virtual waiting room</p>
              <h2 className="font-outfit text-xl font-bold text-th-ink mb-6">{event.title}</h2>
              <div className="relative mx-auto mb-4 h-28 w-28" aria-hidden>
                <motion.span
                  className="absolute inset-0 rounded-full border-2 border-th-gold-fill/40"
                  animate={{ scale: [1, 1.15, 1], opacity: [0.7, 0.15, 0.7] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                  style={{ display: "block" }}
                />
                <span className="absolute inset-3 rounded-full bg-th-bg border border-th-line flex items-center justify-center">
                  {queueStatus ? (
                    <span className="font-outfit text-4xl font-bold text-th-ink tabular-nums">{position}</span>
                  ) : (
                    <Loader2 className="h-6 w-6 animate-spin text-th-faint" />
                  )}
                </span>
              </div>
              <div aria-live="polite">
                <p className="text-sm text-th-soft">
                  {queueStatus ? (
                    <>Your position in line: <span className="font-semibold text-th-ink">{position}</span>
                      {waitingTotal > 0 && <> of {waitingTotal} waiting</>}</>
                  ) : (
                    "Saving your place…"
                  )}
                </p>
              </div>
              <div className="mt-5 rounded-xl border border-th-warn/30 bg-th-warn/10 p-3.5 text-sm text-th-warn-soft flex items-start gap-2.5 text-left">
                <Hourglass className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
                <span>{inventoryLine}</span>
              </div>
              {/* E12: bot control in plain words — no internals, no mechanics */}
              <p className="mt-3 text-xs text-th-soft flex items-center justify-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-th-ok" aria-hidden />
                We keep bots out — your place is protected.
              </p>
              {/* E12: the real-time refresh indicator — live pulse + the time of
                  the last successful status check */}
              <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-th-faint" aria-live="off">
                <span className="relative flex h-2 w-2" aria-hidden>
                  <span className="absolute inline-flex h-full w-full rounded-full bg-th-ok opacity-60 animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-th-ok" />
                </span>
                {checkedAtLabel ? <>Live — refreshed {checkedAtLabel}</> : "Connecting — first check in progress…"}
              </p>
              <p className="mt-4 text-xs text-th-faint flex items-center justify-center gap-1.5">
                <Users className="h-3.5 w-3.5" aria-hidden />
                Entry #{queue.entryNumber} — admission order is randomized: arriving first doesn&apos;t decide who gets in (fair queue, view 28).
              </p>
              <p className="mt-2 text-[11px] text-th-ghost">
                Keep this tab open — your place is held on the server. Low-data friendly: a ~1 KB status check every few seconds.
              </p>
              <button
                onClick={onCancel}
                className="mt-5 text-xs text-th-faint underline underline-offset-2 hover:text-th-soft"
              >
                Leave queue (your place is not transferable)
              </button>
            </CardContent>
          </Card>
          {error && <p className="mt-3 text-center text-sm text-th-danger-soft">{error.message}</p>}
        </div>
      );
    }
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-th-line bg-th-surface p-10 text-center text-th-faint">
        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" aria-hidden /> Creating order intent…
        {error && <p className="mt-3 text-sm text-th-danger-soft">{error.message}</p>}
      </div>
    );
  }

  const quote = order.quote;

  return (
    <div className="max-w-xl mx-auto">
      <button onClick={onCancel} className="inline-flex items-center gap-1.5 text-sm text-th-soft hover:text-th-ink mb-4">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to event
      </button>

      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 mb-1">
            <div>
              <h2 className="font-outfit text-xl font-bold text-th-ink">{event.title}</h2>
              <p className="text-sm text-th-faint">{tier.name} × {order.qty} · {event.city}</p>
              {/* v2.7 (floor row 8): the order's seats — picks while NEW,
               * claims while HELD, issued behind the rights once PAID */}
              {order.seats && order.seats.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {order.seats.map((s) => (
                    <span
                      key={s.id}
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-mono ${
                        s.status === "SOLD"
                          ? "border-th-ok/50 bg-th-ok/10 text-th-ok"
                          : s.status === "HELD"
                            ? "border-th-warn/50 bg-th-warn/10 text-th-warn"
                            : "border-th-line text-th-soft"
                      }`}
                    >
                      {s.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Badge
              variant="outline"
              className={`font-mono ${
                order.state === "PAID_ISSUED"
                  ? "border-th-ok/50 text-th-ok"
                  : order.state === "EXPIRED" || order.state === "REVERSED"
                    ? "border-th-danger/50 text-th-danger"
                    : order.state === "HELD" || order.state === "PAYMENT_PENDING"
                      ? "border-th-warn/50 text-th-warn"
                      : "border-th-line text-th-soft"
              }`}
            >
              {order.state}
            </Badge>
          </div>
          <p className="text-[11px] font-mono text-th-ghost mb-4">corr: {order.correlation_id}</p>

          {error && (
            <div className={`rounded-lg border p-3 mb-4 text-sm ${
              error.code === "QUEUED"
                ? "border-th-warn/50 bg-th-warn/10 text-th-warn-soft"
                : "border-th-danger/50 bg-th-danger/10 text-th-danger-soft"
            }`} role="alert">
              {error.message}
            </div>
          )}

          {order.state === "NEW" && captcha && (
            <div>
              <div className="rounded-xl border border-th-line bg-th-bg p-4 mb-4">
                <p className="text-sm text-th-soft mb-3 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-th-ok" aria-hidden /> Captcha gate — prove you are human
                </p>
                <div className="flex gap-2">
                  <span className="font-mono text-lg text-th-ink bg-th-surface border border-th-line rounded-lg px-4 py-2">{captcha.question}</span>
                  <Input
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Answer"
                    className="bg-th-surface border-th-line text-th-ink w-28 font-mono"
                    aria-label="Captcha answer"
                    inputMode="numeric"
                  />
                </div>
              </div>
              <Button className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11" disabled={busy || !answer} onClick={() => void placeHold()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Timer className="h-4 w-4 mr-2" aria-hidden />}
                Place server-authoritative hold
              </Button>
            </div>
          )}

          {order.state === "HELD" && (
            <div>
              <div className="rounded-xl border border-th-warn/40 bg-th-warn/10 p-4 mb-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-th-warn-soft flex items-center gap-2">
                    <Clock className="h-4 w-4" aria-hidden /> Seats held — complete payment in
                  </span>
                  <span className={`font-mono text-2xl font-bold ${holdRemaining < 60 ? "text-th-danger" : "text-th-warn"}`}>
                    {Math.floor(holdRemaining / 60)}:{String(holdRemaining % 60).padStart(2, "0")}
                  </span>
                </div>
                <Progress value={(holdRemaining / 480) * 100} className="h-1.5 bg-th-bg" />
                <p className="text-[11px] text-th-muted mt-2">TTL expiry reclaims inventory automatically — zero oversell (view 12).</p>
              </div>

              <div>
                <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Payment rails for {event.market === "ZW" ? "Zimbabwe (USD)" : "South Africa (ZAR)"} — Rule R2</p>
                <div className="space-y-2 mb-4">
                  {event.rails.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => setRail(r.id)}
                      aria-pressed={rail === r.id}
                      className={`w-full text-left rounded-xl border p-3 transition-colors ${
                        rail === r.id ? "border-th-gold-fill bg-th-gold-fill/10" : "border-th-line hover:border-th-gold-fill/50"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-th-ink flex items-center gap-2">
                          <Banknote className="h-4 w-4 text-th-gold" aria-hidden /> {r.label}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-th-faint">{r.method}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <Button className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11" disabled={busy} onClick={() => void createIntent()}>
                {/* the amount is honest silence until the intent freezes it (the
                  engine prices the payment line per rail at the intent step) */}
              <Wallet className="h-4 w-4 mr-2" aria-hidden /> Pay {quote ? `${fmtMinor(quote.total, quote.ccy)} ` : ""}via {rail}
              </Button>
            </div>
          )}

          {order.state === "PAYMENT_PENDING" && (
            <div>
              <div className="rounded-xl border border-th-warn/40 bg-th-warn/10 p-4 mb-4">
                <p className="text-sm font-semibold text-th-warn flex items-center gap-2 mb-1">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Awaiting PSP confirmation via {order.intent?.rail}
                </p>
                <p className="text-[11px] text-th-muted">
                  provider txn <span className="font-mono">{order.intent?.provider_txn_id}</span> · admission is valid only after a signed webhook + atomic ledger commit (view 28).
                </p>
              </div>
              <p className="text-xs text-th-faint mb-2">Sandbox PSP console — simulate provider outcomes:</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="border-th-ok/60 text-th-ok hover:bg-th-ok/10" disabled={busy} onClick={() => void sandboxPay("approve")}>
                  <CheckCircle2 className="h-4 w-4 mr-1.5" aria-hidden /> Approve
                </Button>
                <Button variant="outline" className="border-th-danger/60 text-th-danger hover:bg-th-danger/10" disabled={busy} onClick={() => void sandboxPay("decline")}>
                  <XCircle className="h-4 w-4 mr-1.5" aria-hidden /> Decline
                </Button>
                <Button variant="outline" className="border-th-warn/60 text-th-warn hover:bg-th-warn/10" disabled={busy} onClick={() => void sandboxPay("delayed")}>
                  <Zap className="h-4 w-4 mr-1.5" aria-hidden /> Delayed (EcoCash)
                </Button>
                <Button variant="outline" className="border-th-eyebrow/60 text-th-soft hover:bg-th-eyebrow/10" disabled={busy} onClick={() => void sandboxPay("duplicate")}>
                  <RefreshCcw className="h-4 w-4 mr-1.5" aria-hidden /> Duplicate replay
                </Button>
              </div>
              {sandboxMsg && <p className="mt-3 text-xs text-th-soft bg-th-bg border border-th-line rounded-lg p-3">{sandboxMsg}</p>}
            </div>
          )}

          {order.state === "PAID_ISSUED" && (
            <div>
              <div className="rounded-xl border border-th-ok/50 bg-th-ok/10 p-4 mb-4 text-center">
                <CheckCircle2 className="h-10 w-10 text-th-ok mx-auto mb-2" aria-hidden />
                <p className="font-outfit text-lg font-bold text-th-ok">PAID / ISSUED</p>
                <p className="text-xs text-th-soft mt-1">
                  Signed webhook verified → ledger committed atomically → {order.passes.length} pass{order.passes.length > 1 ? "es" : ""} issued.
                </p>
                {order.passes.some((p) => p.seat_label) && (
                  <p className="text-[11px] text-th-soft mt-1.5 font-mono">
                    {order.passes.map((p) => p.seat_label).filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <Button className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11" onClick={() => onDone(order)}>
                <QrCode className="h-4 w-4 mr-2" aria-hidden /> View my pass{order.passes.length > 1 ? "es" : ""}
              </Button>
            </div>
          )}

          {(order.state === "EXPIRED" || order.state === "REVERSED") && (
            <div className="rounded-xl border border-th-danger/50 bg-th-danger/10 p-4 mb-4 text-center">
              <XCircle className="h-10 w-10 text-th-danger mx-auto mb-2" aria-hidden />
              <p className="font-outfit text-lg font-bold text-th-danger">{order.state}</p>
              <p className="text-xs text-th-soft mt-1">Release policy is explicit — no duplicate consumption. Start a new order if you still want tickets.</p>
              <Button variant="outline" className="mt-3 border-th-line text-th-soft" onClick={onCancel}>Back to event</Button>
            </div>
          )}

          {quote && order.state !== "NEW" && (
            <div className="mt-5 rounded-xl bg-th-bg border border-th-line p-4 space-y-1.5">
              <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Receipt — itemized (view 12)</p>
              {quote.lines.map((l) => (
                <div key={l.label} className="flex justify-between text-sm">
                  <span className="text-th-muted">{LINE_LABELS[l.label] ?? l.label}</span>
                  <span className="text-th-ink font-mono">{fmtMinor(l.amount, quote.ccy)}</span>
                </div>
              ))}
              <Separator className="bg-th-pill my-2" />
              <div className="flex justify-between items-baseline">
                <span className="text-sm font-semibold text-th-ink">Total, all-in</span>
                <span className="font-outfit text-xl font-bold text-th-ink tabular-nums">{fmtMinor(quote.total, quote.ccy)}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ================= Confirmation ================= */

export function Confirmation({ order, onViewPasses }: { order: OrderView; onViewPasses: () => void }) {
  return (
    <div className="max-w-xl mx-auto text-center">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-2xl border border-th-ok/50 bg-th-surface p-8">
        <CheckCircle2 className="h-14 w-14 text-th-ok mx-auto mb-3" aria-hidden />
        <h2 className="font-outfit text-2xl font-bold text-th-ink">You&apos;re going!</h2>
        <p className="text-sm text-th-muted mt-1">{order.event.title} · {order.event.city}</p>
        <div className="mt-4 inline-block rounded-lg bg-th-bg border border-th-line px-4 py-2 text-xs font-mono text-th-muted">
          order {order.order_id} · corr {order.correlation_id}
        </div>
        <Button className="w-full mt-6 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11" onClick={onViewPasses}>
          <QrCode className="h-4 w-4 mr-2" aria-hidden /> Open my passes <ArrowRight className="h-4 w-4 ml-2" aria-hidden />
        </Button>
      </motion.div>
    </div>
  );
}
