"use client";

/**
 * TicketHive fan journey — web/PWA first (Rule R4, master plan view 12):
 * Discover → Event → All-in price → Hold → Pay → Confirmation, driven by the
 * server-authoritative order state machine (one machine, every channel).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, Banknote, CalendarDays, CheckCircle2, ChevronLeft, Clock,
  Hourglass, Loader2, Lock, MapPin, QrCode, RefreshCcw, ShieldCheck, Ticket,
  Timer, User, Users, Wallet, XCircle, Zap,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { SeatMap } from "@/components/fan/seat-map";
import {
  EngineError, engineFetch, fmtDate, fmtMinor, fmtTime, LINE_LABELS,
  type EventDetail, type EventSummary, type OrderView, type PriceQuote, type QueueStatus, type SeatMapResponse, type Tier,
} from "@/lib/engine";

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
  const [event, setEvent] = useState<EventDetail | null>(initialEvent);
  const [tierId, setTierId] = useState<string | null>(initialEvent?.tiers[0]?.id ?? null);
  const [qty, setQty] = useState(2);
  const [preview, setPreview] = useState<PriceQuote | null>(initialEvent ? initialPreview : null);
  const [railId, setRailId] = useState<string | null>(initialEvent?.rails[0]?.id ?? null);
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

  useEffect(() => {
    if (initialEvent && initialEvent.slug === slug) return; // SSR data already on screen
    let cancelled = false;
    (async () => {
      try {
        const data = await engineFetch<EventDetail>(`/api/events/${slug}`);
        if (cancelled) return;
        setEvent(data);
        setTierId(data.tiers[0]?.id ?? null);
        setRailId(data.rails[0]?.id ?? null);
      } catch {
        if (!cancelled) setEvent(null);
      }
    })();
    return () => { cancelled = true; };
  }, [slug, initialEvent]);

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

  if (!event) {
    return (
      <div className="rounded-2xl border border-th-line bg-th-surface p-10 flex items-center justify-center text-th-faint">
        <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading event…
      </div>
    );
  }

  const tier = event.tiers.find((t) => t.id === tierId) ?? event.tiers[0];
  const soldOut = tier.remaining <= 0;

  return (
    <div>
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-th-soft hover:text-th-ink mb-4"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden /> All events
      </button>

      <div className="rounded-2xl overflow-hidden border border-th-line">
        <div className="th-photo relative aspect-[21/9] max-h-72 bg-th-deep">
            <img src={event.cover} alt={`${event.title} cover art`} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-th-bg via-transparent to-transparent" />
          <div className="absolute bottom-4 left-5 right-5">
            <div className="flex flex-wrap gap-2 mb-2">
              <Badge className="bg-th-gold-fill text-th-on-gold border-0 hover:bg-th-gold-fill capitalize">{event.category}</Badge>
              <Badge variant="outline" className="border-th-ink/30 text-th-ink bg-th-bg/60">{event.market === "ZW" ? "Zimbabwe" : "South Africa"}</Badge>
              <Badge variant="outline" className="border-th-ok/60 text-th-ok bg-th-bg/60">ON SALE</Badge>
            </div>
            <h1 className="font-outfit text-2xl sm:text-3xl font-bold text-th-ink">{event.title}</h1>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-th-soft mb-4">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-th-gold" aria-hidden /> {fmtDate(event.starts_at)} · {fmtTime(event.starts_at)}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-th-gold" aria-hidden /> {event.venue}, {event.city}</span>
            <span className="inline-flex items-center gap-1.5"><User className="h-4 w-4 text-th-gold" aria-hidden /> {event.organizer}</span>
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
              the map's sections ARE the price tiers, per-seat status live) */}
          {seatLevel && seatMap ? (
            <div className="mt-4">
              <SeatMap
                map={seatMap}
                currency={event.currency}
                selectedIds={selectedSeatIds}
                onToggleSeat={toggleSeat}
                onRefresh={() => void loadSeatMap()}
                refreshBusy={seatMapBusy}
              />
            </div>
          ) : (
            <>
              <h2 className="mt-6 mb-3 font-outfit text-lg font-semibold text-th-ink">Price tiers</h2>
              <div className="space-y-2.5">
                {event.tiers.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setTierId(t.id)}
                    aria-pressed={tierId === t.id}
                    disabled={t.remaining <= 0}
                    className={`w-full text-left rounded-xl border p-4 transition-colors disabled:opacity-40 ${
                      tierId === t.id
                        ? "border-th-gold-fill bg-th-gold-fill/10"
                        : "border-th-line bg-th-surface hover:border-th-gold-fill/50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-th-ink">{t.name}</p>
                        <p className="text-xs text-th-faint mt-0.5">
                          {t.remaining > 0 ? `${t.remaining} available · max ${t.per_order_limit} per order` : "Sold out"}
                        </p>
                      </div>
                      <p className="font-outfit text-lg font-bold text-th-ink tabular-nums">{fmtMinor(t.price_minor, event.currency)}</p>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* sticky purchase panel */}
        <div className="lg:sticky lg:top-24 h-fit">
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

              <Button
                className="w-full mt-4 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11"
                disabled={soldOut || !tier || (seatLevel && selectedSeatIds.length === 0)}
                onClick={() => event && tier && onStartCheckout(event, tier, seatLevel ? selectedSeatIds.length : qty, promoCode || undefined, seatLevel ? selectedSeatIds : undefined)}
              >
                {soldOut ? "Sold out" : (
                  <>
                    <Ticket className="h-4 w-4 mr-2" aria-hidden />
                    {seatLevel
                      ? `Hold ${selectedSeatIds.length} seat${selectedSeatIds.length > 1 ? "s" : ""} — 8 min`
                      : <>Hold {qty} ticket{qty > 1 ? "s" : ""} — 8 min</>}
                  </>
                )}
              </Button>

              {/* P2-S7 (floor row 23): the group entry — split the payment */}
              <Button
                variant="outline"
                className="w-full mt-2 border-th-line text-th-soft hover:text-th-ink hover:border-th-gold-fill/50 h-11"
                disabled={soldOut || !tier}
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
        </div>
      </div>
    </div>
  );
}

/* ================= Checkout (hold → pay → confirm) ================= */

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

  const startOrder = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ queued: boolean; order?: OrderView; queue_ticket_id?: string; position?: number; order_id?: string; fraud_flagged?: boolean }>("/api/orders", {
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
        if (st.state === "ADMITTED") {
          // Idempotent handoff (admittedRef guards double-run). Deliberately
          // NOT gated on `cancelled`: a parent re-render (e.g. an unstable
          // onOrderUpdated callback) can tear this effect down mid-handoff —
          // the state sets below must still land or the fan is stranded on a
          // NEW order with no captcha. The component stays mounted; only the
          // effect re-ran. (Found live in the S3 browser demo, 2026-11-21.)
          if (!admittedRef.current) {
            admittedRef.current = true;
            const o = await engineFetch<{ order: OrderView }>(`/api/orders/${queue.orderId}`);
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
    const data = await engineFetch<{ order: OrderView }>(`/api/orders/${orderId}`);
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

  const placeHold = async () => {
    if (!order || !captcha) return;
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ order: OrderView }>("/api/holds", {
        method: "POST",
        body: { order_id: order.order_id, captcha_id: captcha.captcha_id, captcha_answer: answer },
      });
      setOrder(data.order);
      onOrderUpdated?.(data.order);
    } catch (e) {
      if (e instanceof EngineError) {
        // v2.7 (row 8): the honest race answer — someone took a picked seat
        // first; the map is the recovery (Back to event → live statuses)
        const message =
          e.code === "SEATS_TAKEN"
            ? `${e.message} Tap "Back to event" to see the live map and pick again — you were never charged.`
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
      const data = await engineFetch<{ order: OrderView }>("/api/payments/intents", {
        method: "POST",
        body: { order_id: order.order_id, rail },
      });
      setOrder(data.order);
      onOrderUpdated?.(data.order);
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const sandboxPay = async (outcome: "approve" | "decline" | "delayed" | "duplicate") => {
    if (!order?.intent) return;
    setBusy(true);
    setSandboxMsg(null);
    try {
      const data = await engineFetch<{ message: string; order: OrderView }>("/api/sandbox/pay", {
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
      // position, honest inventory status, bounded-rate status polling
      const position = queueStatus?.position ?? queue.entryNumber;
      const waitingTotal = queueStatus?.waiting_total ?? 0;
      const inventoryLine =
        queueStatus?.inventory_status === "all_tickets_held"
          ? "All tickets are currently held by other fans. Unpaid holds release automatically after 8 minutes — released seats come back to this queue."
          : queueStatus?.inventory_status === "tier_exhausted"
            ? "Your tier is sold out. If held seats are released they come back here; the queue closes if the house stays empty."
            : "Tickets are being released in waves. Admission is randomized — your place is saved.";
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
                <Wallet className="h-4 w-4 mr-2" aria-hidden /> Pay {quote ? fmtMinor(quote.total, quote.ccy) : ""} via {rail}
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
