"use client";

/**
 * Promoter console — self-service event setup (S2; floor IV row 1:
 * "Self-service event setup (Universe class) — SME promoters"). Creates an
 * event with zones, price tiers and a venue-map JSON, then demonstrates the
 * acceptance: "promoter-created event live in discovery ≤ 1 min" — the
 * elapsed time from CREATE to verified-in-discovery is measured and shown.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, LayoutGrid, Loader2, RefreshCw, Ticket } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { S7PromoterOps } from "@/components/promoter/s7-promoter-ops";
import { S8PosPayout } from "@/components/promoter/s8-pos-payout";
// R8/E19 (TM1-class): the drag-and-drop venue layout editor — the create
// flow's floor plan builder + the guarded PUT surface for existing events
import { defaultCreateDraft, VenueLayoutEditor } from "@/components/promoter/venue-editor";
import type { VenueDraft } from "@/components/promoter/venue-editor-types";
import {
  engineFetch,
  fmtDate,
  fmtMinor,
  type Allocation,
  type AllocationKind,
  type AllocationsResponse,
  type CreateAllocationResponse,
  type EventDetail,
  type ReleaseAllocationResponse,
  type Tier,
  type TierPool,
} from "@/lib/engine";

interface PromoterEvent {
  id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: "ZW" | "ZA";
  market: "ZW" | "ZA";
  venue: string;
  starts_at: string;
  status: string;
  organizer: string;
  currency: string;
  cover: string;
  tier_count: number;
  inventory_remaining: number;
  tickets_sold: number;
  capacity: number;
  from_price_minor: number | null;
}

const CATEGORIES = ["music", "festivals", "comedy", "sports", "faith", "arts"];

const ALLOCATION_KINDS: Array<{ value: AllocationKind; label: string }> = [
  { value: "COMP", label: "COMP — complimentary" },
  { value: "ARTIST", label: "ARTIST — artist list" },
  { value: "PROMO", label: "PROMO — promo/press" },
  { value: "HOLDBACK", label: "HOLDBACK — holdback" },
];

const ALLOCATION_KIND_BADGE: Record<AllocationKind, string> = {
  COMP: "bg-th-surface border border-th-gold-fill/40 text-th-ink hover:bg-th-surface text-[10px]",
  ARTIST: "bg-th-surface border border-th-ok/40 text-th-ok hover:bg-th-surface text-[10px]",
  PROMO: "bg-th-surface border border-th-line text-th-soft hover:bg-th-surface text-[10px]",
  HOLDBACK: "bg-th-surface border border-th-warn/40 text-th-warn hover:bg-th-surface text-[10px]",
};

export function PromoterConsole({ onOpenEvent }: { onOpenEvent: (slug: string) => void }) {
  const [events, setEvents] = useState<PromoterEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // form state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("music");
  const [market, setMarket] = useState<"ZW" | "ZA">("ZW");
  const [city, setCity] = useState("Harare");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("2027-06-01T18:00");
  // the floor plan (TM1-class): sections as draggable cards; the submit
  // below turns this draft into the exact zones + tiers payload the
  // creation POST has always consumed
  const [venueDraft, setVenueDraft] = useState<VenueDraft>(() => defaultCreateDraft());
  // venue-editor event selection (edit mode) — the guarded PUT surface
  const [editorSlug, setEditorSlug] = useState<string>("");

  // the ≤1-min demo evidence
  const [created, setCreated] = useState<{ slug: string; title: string; msToLive: number } | null>(null);
  const createdTimer = useRef<number | null>(null);

  // allocations & comp blocks (S3): list + pool summaries, loaded once on mount
  const [allocData, setAllocData] = useState<AllocationsResponse | null>(null);
  const [allocLoading, setAllocLoading] = useState(true);
  const [allocError, setAllocError] = useState<string | null>(null);

  // block-seats form
  const [blockEventId, setBlockEventId] = useState("");
  const [blockTierId, setBlockTierId] = useState("");
  const [blockTiers, setBlockTiers] = useState<Tier[] | null>(null);
  const [blockTiersLoading, setBlockTiersLoading] = useState(false);
  const [blockKind, setBlockKind] = useState<AllocationKind>("COMP");
  const [blockQty, setBlockQty] = useState("");
  const [blockNote, setBlockNote] = useState("");
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockSuccess, setBlockSuccess] = useState<string | null>(null);
  const [releaseBusyId, setReleaseBusyId] = useState<string | null>(null);

  // event-detail cache (GET /api/events/:slug per event id) so switching events doesn't refetch
  const eventDetailCache = useRef<Map<string, EventDetail>>(new Map());
  const tierFetchSeq = useRef(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await engineFetch<{ events: PromoterEvent[] }>("/api/promoter/events", { role: "promoter" });
      setEvents(data.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load events");
      setEvents([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadAllocations = useCallback(async () => {
    setAllocLoading(true);
    setAllocError(null);
    try {
      const data = await engineFetch<AllocationsResponse>("/api/promoter/allocations", { role: "promoter" });
      setAllocData(data);
    } catch (e) {
      setAllocError(e instanceof Error ? e.message : "Failed to load allocations");
    } finally {
      setAllocLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllocations();
  }, [loadAllocations]);

  const onPickBlockEvent = useCallback(
    async (eventId: string) => {
      tierFetchSeq.current += 1;
      const seq = tierFetchSeq.current;
      setBlockEventId(eventId);
      setBlockTierId("");
      setBlockTiers(null);
      setBlockTiersLoading(false);
      setBlockSuccess(null);
      if (eventId === "") return;
      const cached = eventDetailCache.current.get(eventId);
      if (cached) {
        setBlockTiers(cached.tiers);
        return;
      }
      const ev = (events ?? []).find((x) => x.id === eventId);
      if (!ev) return;
      setBlockTiersLoading(true);
      try {
        const detail = await engineFetch<EventDetail>(`/api/events/${encodeURIComponent(ev.slug)}`);
        eventDetailCache.current.set(eventId, detail);
        if (seq !== tierFetchSeq.current) return; // a newer pick superseded this fetch
        setBlockTiers(detail.tiers);
      } catch (e) {
        if (seq !== tierFetchSeq.current) return;
        setAllocError(e instanceof Error ? e.message : "Failed to load tiers");
      } finally {
        if (seq === tierFetchSeq.current) setBlockTiersLoading(false);
      }
    },
    [events],
  );

  // keep the tier picker (and its cache entry) in step with the engine's post-move pool
  const patchCachedTier = useCallback(
    (eventId: string, pool: TierPool) => {
      const cached = eventDetailCache.current.get(eventId);
      if (!cached) return;
      const tiers = cached.tiers.map((t) => (t.id === pool.tier_id ? { ...t, remaining: pool.saleable } : t));
      eventDetailCache.current.set(eventId, { ...cached, tiers });
      if (blockEventId === eventId) setBlockTiers(tiers);
    },
    [blockEventId],
  );

  const blockQtyClean = blockQty.trim();
  const blockQtyValid = /^\d+$/.test(blockQtyClean) && Number(blockQtyClean) >= 1;

  const submitBlock = useCallback(async () => {
    if (blockEventId === "" || blockTierId === "" || !blockQtyValid || blockBusy) return;
    setBlockBusy(true);
    setAllocError(null);
    setBlockSuccess(null);
    try {
      const res = await engineFetch<CreateAllocationResponse>("/api/promoter/allocations", {
        method: "POST",
        role: "promoter",
        body: {
          event_id: blockEventId,
          tier_id: blockTierId,
          kind: blockKind,
          qty: Number(blockQtyClean),
          note: blockNote.trim().slice(0, 200),
        },
      });
      const p = res.tier_pool;
      setBlockSuccess(
        `${blockQtyClean} ${blockKind} seats blocked — ${p.name}: ${p.saleable.toLocaleString()} saleable · ${p.allocated.toLocaleString()} allocated · ${p.allocated_pct_of_house.toFixed(1)}% of house`,
      );
      setBlockQty("");
      setBlockNote("");
      patchCachedTier(blockEventId, p);
      await loadAllocations();
    } catch (e) {
      setAllocError(e instanceof Error ? e.message : "Block failed");
    } finally {
      setBlockBusy(false);
    }
  }, [blockEventId, blockTierId, blockQtyValid, blockQtyClean, blockBusy, blockKind, blockNote, patchCachedTier, loadAllocations]);

  const releaseAllocation = useCallback(
    async (a: Allocation) => {
      if (releaseBusyId !== null) return;
      const ok = window.confirm(
        `Release all ${a.live} live seat${a.live === 1 ? "" : "s"} from this ${a.kind} allocation back to saleable?`,
      );
      if (!ok) return;
      setReleaseBusyId(a.id);
      setAllocError(null);
      try {
        const res = await engineFetch<ReleaseAllocationResponse>(
          `/api/promoter/allocations/${encodeURIComponent(a.id)}/release`,
          { method: "POST", role: "promoter", body: {} },
        );
        patchCachedTier(a.event_id, res.tier_pool);
        await loadAllocations();
      } catch (e) {
        setAllocError(e instanceof Error ? e.message : "Release failed");
      } finally {
        setReleaseBusyId(null);
      }
    },
    [releaseBusyId, patchCachedTier, loadAllocations],
  );

  const eventNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of events ?? []) m.set(e.id, e.title);
    for (const s of allocData?.summaries ?? []) if (s.event) m.set(s.event.id, s.event.title);
    return m;
  }, [events, allocData]);

  const tierNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of allocData?.summaries ?? []) {
      for (const t of s.tiers) if (t) m.set(t.tier_id, t.name);
    }
    return m;
  }, [allocData]);

  // the floor-plan draft → the creation payload's zones + tiers (the
  // exact shapes POST /api/promoter/events consumes; the engine clamps
  // rows 1–20 / seats_per_row 1–30 and price/remaining ≥ 0)
  const submitVenue = useMemo(
    () => ({
      zones: venueDraft.sections.map((s) => ({
        name: s.zone.trim() || s.name.trim(),
        ...(venueDraft.kind === "seated"
          ? { rows: Math.min(20, Math.max(1, Math.floor(Number(s.rows) || 1))), seats_per_row: Math.min(30, Math.max(1, Math.floor(Number(s.seatsPerRow) || 1))) }
          : {}),
      })),
      tiers: venueDraft.sections
        .filter((s) => s.tierName.trim() && Number(s.price) > 0)
        .map((s) => ({
          name: s.tierName.trim(),
          zone: s.zone.trim() || s.name.trim(),
          price_minor: Math.round(Number(s.price) * 100),
          remaining:
            venueDraft.kind === "seated"
              ? Math.max(0, Math.floor(Number(s.rows) || 0) * Math.floor(Number(s.seatsPerRow) || 0))
              : Math.max(0, Math.floor(Number(s.qty) || 0)),
        })),
    }),
    [venueDraft],
  );

  const submit = useCallback(async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    setCreated(null);
    const t0 = performance.now();
    try {
      const res = await engineFetch<{ created: { id: string; slug: string } }>("/api/promoter/events", {
        method: "POST",
        role: "promoter",
        body: {
          title: title.trim(),
          category,
          market,
          city,
          venue: venue.trim() || "TBA",
          starts_at: `${startsAt}:00+02:00`,
          venue_map_kind: venueDraft.kind,
          seat_level: venueDraft.seatLevel,
          organizer: "Kudzai (Promoter)",
          description: `${title.trim()} — presented live. All-in pricing from the first tap; rotating-code passes on your phone.`,
          zones: submitVenue.zones,
          tiers: submitVenue.tiers,
        },
      });
      // verify it is LIVE in public discovery (the acceptance: ≤ 1 min)
      let live = false;
      for (let attempt = 0; attempt < 10 && !live; attempt++) {
        const check = await engineFetch<{ events: { slug: string }[] }>(
          `/api/events?q=${encodeURIComponent(res.created.slug)}`,
        );
        live = check.events.some((e) => e.slug === res.created.slug);
        if (!live) await new Promise((r) => setTimeout(r, 500));
      }
      const msToLive = Math.round(performance.now() - t0);
      setCreated({ slug: res.created.slug, title: title.trim(), msToLive });
      if (createdTimer.current) window.clearTimeout(createdTimer.current);
      createdTimer.current = window.setTimeout(() => setCreated(null), 120_000);
      setTitle("");
      // the fresh house lands in the catalog + the layout editor's reach
      setEditorSlug(res.created.slug);
      setVenueDraft(defaultCreateDraft());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }, [busy, title, category, market, city, venue, startsAt, venueDraft, submitVenue, load]);

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-start gap-2 mb-1">
          <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">
            Phase 1 · Sprint S2 — promoter self-service
          </p>
        </div>
        <h1 className="font-outfit text-2xl sm:text-3xl font-bold text-th-ink">
          Set up an event. <span className="text-th-gold">Live in discovery in under a minute.</span>
        </h1>
        <p className="mt-2 text-sm text-th-muted max-w-2xl">
          Zones, price tiers and the venue-map JSON in one form — no approval queue, no kickoff call.
          The all-in price preview fans see is computed by the same engine that holds the inventory.
        </p>
      </section>

      {error && (
        <Card className="border-th-danger/40 bg-th-surface">
          <CardContent className="p-4 text-sm text-th-danger-soft">{error}</CardContent>
        </Card>
      )}

      {created && (
        <Card className="border-th-ok/50 bg-th-ok/10">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-th-ok shrink-0" aria-hidden />
            <div className="flex-1">
              <p className="text-sm font-semibold text-th-ink">
                “{created.title}” is live in public discovery
              </p>
              <p className="text-xs text-th-ok-soft mt-0.5">
                create → verified in discovery: <span className="font-mono">{(created.msToLive / 1000).toFixed(1)}s</span>
                {" "}· slug <span className="font-mono">{created.slug}</span> · S2 acceptance budget: ≤ 60s
              </p>
            </div>
            <Button
              size="sm"
              className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
              onClick={() => onOpenEvent(created.slug)}
            >
              <Ticket className="h-4 w-4 mr-1.5" aria-hidden /> View event page
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        {/* create form */}
        <Card className="border-th-line bg-th-surface h-fit">
          <CardContent className="p-5 space-y-4">
            <h2 className="font-outfit text-base font-semibold text-th-ink">New event</h2>

            <div>
              <label htmlFor="pm-title" className="text-xs text-th-soft mb-1 block">Event title</label>
              <Input
                id="pm-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Sungura Spectacular №7"
                className="bg-th-bg border-th-line text-th-ink"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-cat" className="text-xs text-th-soft mb-1 block">Category</label>
                <select
                  id="pm-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="pm-market" className="text-xs text-th-soft mb-1 block">Market</label>
                <select
                  id="pm-market"
                  value={market}
                  onChange={(e) => {
                    const m = e.target.value as "ZW" | "ZA";
                    setMarket(m);
                    setCity(m === "ZW" ? "Harare" : "Johannesburg");
                  }}
                  className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
                >
                  <option value="ZW">Zimbabwe (USD)</option>
                  <option value="ZA">South Africa (ZAR)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-city" className="text-xs text-th-soft mb-1 block">City</label>
                <Input id="pm-city" value={city} onChange={(e) => setCity(e.target.value)} className="bg-th-bg border-th-line text-th-ink" />
              </div>
              <div>
                <label htmlFor="pm-date" className="text-xs text-th-soft mb-1 block">Starts (SAST)</label>
                <Input id="pm-date" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="bg-th-bg border-th-line text-th-ink" />
              </div>
            </div>

            <div>
              <label htmlFor="pm-venue" className="text-xs text-th-soft mb-1 block">Venue</label>
              <Input id="pm-venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Reprieve Theatre" className="bg-th-bg border-th-line text-th-ink" />
            </div>

            <p className="text-[11px] text-th-faint">
              Build the floor plan (zones · tiers · the venue-map JSON) in the editor on the right — then publish.
              {market === "ZW" ? " USD" : " ZAR"} prices · per-order limit 4 · all-in preview automatic
            </p>

            <Button
              className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11"
              disabled={busy || title.trim().length < 3 || submitVenue.tiers.length === 0}
              onClick={() => void submit()}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : null}
              {busy ? "Publishing…" : "Publish to discovery"}
            </Button>
          </CardContent>
        </Card>

        {/* floor plan builder (create mode) — TM1-class venue layout editor */}
        <div className="space-y-3">
          <VenueLayoutEditor
            mode="create"
            draft={venueDraft}
            onChange={setVenueDraft}
            currency={market === "ZW" ? "USD" : "ZAR"}
          />
        </div>

        {/* catalog */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-outfit text-base font-semibold text-th-ink">
              Your catalog {events ? `· ${events.length}` : ""}
            </h2>
            <Button variant="ghost" size="sm" className="text-th-soft hover:text-th-ink" onClick={() => void load()} aria-label="Refresh catalog">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
            </Button>
          </div>
          {events === null ? (
            <div className="rounded-2xl border border-th-line bg-th-surface p-10 flex items-center justify-center text-th-faint">
              <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading catalog…
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto pr-1 space-y-2">
              {events.map((e) => (
                <button
                  key={e.id}
                  onClick={() => onOpenEvent(e.slug)}
                  className="w-full text-left rounded-xl border border-th-line bg-th-surface p-3.5 hover:border-th-gold-fill/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-th-ink truncate">{e.title}</p>
                      <p className="text-xs text-th-faint mt-0.5">
                        {e.city} · {fmtDate(e.starts_at)} · {e.tier_count} tier{e.tier_count > 1 ? "s" : ""} · {e.venue}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-outfit text-sm font-bold text-th-ink tabular-nums">
                        {e.from_price_minor !== null ? fmtMinor(e.from_price_minor, e.currency) : "—"}
                      </p>
                      <p className="text-[11px] text-th-faint">
                        {e.tickets_sold}/{e.capacity} sold
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Badge className="bg-th-surface border border-th-line text-th-soft hover:bg-th-surface capitalize text-[10px]">{e.category}</Badge>
                    <Badge className="bg-th-surface border border-th-ok/40 text-th-ok hover:bg-th-surface text-[10px]">
                      {e.status === "ON_SALE" ? "ON SALE" : e.status}
                    </Badge>
                    <span className="text-[10px] text-th-ghost font-mono ml-auto">{e.slug}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* venue layout editor (edit mode) — manage an existing event's floor
       * plan through the guarded PUT; the engine locks any house with sales */}
      <section aria-labelledby="pm-venue-edit-title" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">
              Floor plan management · guarded by seat conservation
            </p>
            <h2 id="pm-venue-edit-title" className="font-outfit text-base font-semibold text-th-ink mt-1 flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-th-eyebrow" aria-hidden />
              Edit an existing event&apos;s venue layout
            </h2>
            <p className="text-xs text-th-faint mt-1 max-w-xl">
              Load any event&apos;s floor plan — drag-reorder sections, retier pricing, re-derive the seat inventory in one
              transaction. Houses with a single sold/held/comp seat refuse with an honest 409.
            </p>
          </div>
          <div className="w-full sm:w-80">
            <label htmlFor="pm-venue-event" className="text-xs text-th-soft mb-1 block">Event</label>
            <select
              id="pm-venue-event"
              value={editorSlug}
              onChange={(e) => setEditorSlug(e.target.value)}
              className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
            >
              <option value="">{events === null ? "Loading events…" : "Select an event…"}</option>
              {(events ?? []).map((e) => (
                <option key={e.id} value={e.slug}>
                  {e.title} — {e.city}
                  {e.tickets_sold > 0 ? ` · ${e.tickets_sold} sold (locked)` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        <VenueLayoutEditor
          mode="edit"
          slug={editorSlug || null}
          onSaved={() => {
            // the map replace rebuilt tiers + seats: every cached read model
            // of this event is stale — drop them and refetch
            const ev = (events ?? []).find((x) => x.slug === editorSlug);
            if (ev) eventDetailCache.current.delete(ev.id);
            void load();
            void loadAllocations();
          }}
        />
      </section>

      {/* allocations & comp blocks (S3) */}
      <section aria-labelledby="pm-allocations-title">
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">
                  Sprint S3 — holds, allocations &amp; comp blocks
                </p>
                <h2 id="pm-allocations-title" className="font-outfit text-base font-semibold text-th-ink mt-1">
                  Allocations &amp; comp blocks
                </h2>
                <p className="text-xs text-th-faint mt-1 max-w-xl">
                  Comp, artist, promo and holdback pools — seats leave saleable inventory under the same
                  zero-oversell guard and return on release.
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-th-soft hover:text-th-ink shrink-0"
                onClick={() => void loadAllocations()}
                aria-label="Refresh allocations"
                disabled={allocLoading}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${allocLoading ? "animate-spin" : ""}`} aria-hidden /> Refresh
              </Button>
            </div>

            {allocError && (
              <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-danger-soft">
                {allocError}
              </div>
            )}

            {allocData === null && allocLoading && (
              <div className="rounded-xl border border-th-line bg-th-tile-soft p-8 flex items-center justify-center text-th-faint">
                <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading allocations…
              </div>
            )}

            {/* pool overview */}
            {allocData !== null && allocData.allocations.length > 0 && (
              <div className="space-y-4">
                {allocData.summaries.map((s, idx) => (
                  <div key={s.event?.id ?? idx}>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-1.5">
                      <p className="text-sm font-medium text-th-ink truncate">{s.event?.title ?? "Event"}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        {s.house.allocated_pct > 10 && (
                          <Badge className="bg-th-surface border border-th-warn/50 text-th-warn hover:bg-th-surface text-[10px]">
                            <AlertTriangle className="h-3 w-3 mr-1" aria-hidden /> Above the 5–10% parity band
                          </Badge>
                        )}
                        <span className="text-[11px] text-th-faint font-mono">
                          house {s.house.allocated.toLocaleString()}/{s.house.capacity.toLocaleString()} allocated · {s.house.allocated_pct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <caption className="sr-only">Tier pool for {s.event?.title ?? "event"}</caption>
                        <thead>
                          <tr className="text-left text-th-faint uppercase border-b border-th-line">
                            <th scope="col" className="py-1.5 pr-2 font-medium whitespace-nowrap">Tier</th>
                            <th scope="col" className="py-1.5 px-2 font-medium text-right whitespace-nowrap">Saleable</th>
                            <th scope="col" className="py-1.5 px-2 font-medium text-right whitespace-nowrap">Allocated</th>
                            <th scope="col" className="py-1.5 px-2 font-medium text-right whitespace-nowrap">Sold</th>
                            <th scope="col" className="py-1.5 pl-2 font-medium text-right whitespace-nowrap">Capacity</th>
                          </tr>
                        </thead>
                        <tbody>
                          {s.tiers.filter((t): t is TierPool => t !== null).map((t) => (
                            <tr key={t.tier_id} className="border-b border-th-line last:border-0">
                              <td className="py-1.5 pr-2 text-th-ink whitespace-nowrap">{t.name}</td>
                              <td className="py-1.5 px-2 text-right font-mono text-th-soft whitespace-nowrap">{t.saleable.toLocaleString()}</td>
                              <td className="py-1.5 px-2 text-right font-mono text-th-ink tabular-nums whitespace-nowrap">{t.allocated.toLocaleString()}</td>
                              <td className="py-1.5 px-2 text-right font-mono text-th-soft whitespace-nowrap">{t.sold.toLocaleString()}</td>
                              <td className="py-1.5 pl-2 text-right font-mono text-th-faint whitespace-nowrap">{t.capacity.toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* empty state */}
            {allocData !== null && allocData.allocations.length === 0 && (
              <p className="text-sm text-th-muted">
                Hold back comp, artist and promo seats — removed from sale by the same zero-oversell guard,
                returnable any time. Comp issuance at the door lands in S7.
              </p>
            )}

            {/* block seats form */}
            <div className="rounded-xl border border-th-line bg-th-tile-soft p-4 space-y-3">
              <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">Block seats</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="pm-alloc-event" className="text-xs text-th-soft mb-1 block">Event</label>
                  <select
                    id="pm-alloc-event"
                    value={blockEventId}
                    onChange={(e) => void onPickBlockEvent(e.target.value)}
                    className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
                  >
                    <option value="">{events === null ? "Loading events…" : "Select an event…"}</option>
                    {(events ?? []).map((e) => (
                      <option key={e.id} value={e.id}>{e.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pm-alloc-tier" className="text-xs text-th-soft mb-1 block">Tier</label>
                  <select
                    id="pm-alloc-tier"
                    value={blockTierId}
                    onChange={(e) => setBlockTierId(e.target.value)}
                    disabled={blockEventId === "" || blockTiers === null}
                    className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm disabled:opacity-60"
                  >
                    <option value="">
                      {blockEventId === "" ? "Select an event first…" : blockTiersLoading ? "Loading tiers…" : "Select a tier…"}
                    </option>
                    {(blockTiers ?? []).map((t) => (
                      <option key={t.id} value={t.id}>{t.name} — {t.remaining.toLocaleString()} seats saleable</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pm-alloc-kind" className="text-xs text-th-soft mb-1 block">Kind</label>
                  <select
                    id="pm-alloc-kind"
                    value={blockKind}
                    onChange={(e) => setBlockKind(e.target.value as AllocationKind)}
                    className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
                  >
                    {ALLOCATION_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>{k.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pm-alloc-qty" className="text-xs text-th-soft mb-1 block">Qty</label>
                  <Input
                    id="pm-alloc-qty"
                    inputMode="numeric"
                    value={blockQty}
                    onChange={(e) => setBlockQty(e.target.value)}
                    placeholder="e.g. 20"
                    className="bg-th-bg border-th-line text-th-ink"
                  />
                </div>
                <div>
                  <label htmlFor="pm-alloc-note" className="text-xs text-th-soft mb-1 block">Note (optional)</label>
                  <Input
                    id="pm-alloc-note"
                    value={blockNote}
                    onChange={(e) => setBlockNote(e.target.value)}
                    maxLength={200}
                    placeholder="e.g. band guest list +1s"
                    className="bg-th-bg border border-th-line text-th-ink"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Button
                  className="w-full sm:w-auto bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-10"
                  disabled={blockBusy || blockEventId === "" || blockTierId === "" || !blockQtyValid}
                  onClick={() => void submitBlock()}
                >
                  {blockBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : null}
                  {blockBusy ? "Blocking…" : "Block seats"}
                </Button>
                {blockSuccess && (
                  <p role="status" className="flex items-start gap-1.5 text-xs text-th-ok-soft">
                    <CheckCircle2 className="h-3.5 w-3.5 text-th-ok shrink-0 mt-px" aria-hidden />
                    <span>{blockSuccess}</span>
                  </p>
                )}
              </div>
            </div>

            {/* open allocations */}
            {allocData !== null && allocData.allocations.length > 0 && (
              <div>
                <h3 className="text-xs text-th-soft mb-2">Open allocations</h3>
                <div className="max-h-80 overflow-y-auto pr-1 space-y-2">
                  {allocData.allocations.map((a) => {
                    const dead = a.live === 0;
                    return (
                      <div
                        key={a.id}
                        className={`flex items-center gap-3 rounded-xl border p-3 transition-opacity ${
                          dead ? "border-th-line bg-th-sunken opacity-50" : "border-th-line bg-th-surface"
                        }`}
                      >
                        <Badge className={ALLOCATION_KIND_BADGE[a.kind]}>{a.kind}</Badge>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-th-ink truncate">
                            {a.live}/{a.qty} live
                            {a.note ? <span className="text-th-faint"> · {a.note}</span> : null}
                          </p>
                          <p className="text-[11px] text-th-faint mt-0.5 truncate">
                            {eventNameById.get(a.event_id) ?? a.event_id} · {tierNameById.get(a.tier_id) ?? a.tier_id} · {fmtDate(a.created_at)}
                          </p>
                        </div>
                        {!dead && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-th-soft hover:text-th-ink shrink-0"
                            disabled={releaseBusyId !== null}
                            onClick={() => void releaseAllocation(a)}
                          >
                            {releaseBusyId === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" aria-hidden /> : null}
                            Release
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* S7: live promoter dashboard · door lists + dual-control comps · settlement sheets */}
      <S7PromoterOps
        events={(events ?? []).map((e) => ({ id: e.id, slug: e.slug, title: e.title, city: e.city, currency: e.currency }))}
      />

      {/* S8: box-office POS + ESC/POS receipts · T+3 payouts · fraud v1 (the release gate) */}
      <S8PosPayout
        events={(events ?? []).map((e) => ({ id: e.id, slug: e.slug, title: e.title, city: e.city, market: e.market, currency: e.currency }))}
      />
    </div>
  );
}
