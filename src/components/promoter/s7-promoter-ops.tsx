"use client";

/**
 * S7 promoter ops — the live promoter console (Phase 1 plan view 8; floor
 * views 29–30): a <5s live-sales dashboard, the dual-control comps console
 * (door lists + guest check-in reconciled against scans) and live settlement
 * sheets that must equal the ledger to the cent.
 *
 * Dual control is demonstrated with the two seeded personas: Kudzai
 * (promoter, authorizer A) requests; Thandi (admin, authorizer B) decides.
 * The ENGINE enforces distinctness — the "self-authorize" probe shows the
 * 409 honestly instead of hiding it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck, Ban, CheckCircle2, ClipboardList, Landmark, LayoutGrid, Loader2, Pause, Play,
  RefreshCw, ShieldCheck, Ticket, UserCheck, Users, XCircle, Zap,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
// R8/E19 (TM1-class): venue-layout revisions ride the same 3s tick — the
// drag-and-drop floor-plan editor files them on every guarded PUT
import type { VenueMapResponse } from "@/components/promoter/venue-editor-types";
import { engineFetch, fmtMinor, fmtTime, type AllocationKind, type AllocationsResponse, type CompRequestView, type DecideCompResponse, type DoorListResponse, type RequestCompsResponse, type SettlementResponse } from "@/lib/engine";
import type { PromoterPulse } from "@/lib/engine";

const POLL_MS = 3000; // the <5s live tick (view 8): 3s poll + sub-second pulse
const TICK_BUDGET_MS = 5000;

export interface S7Event {
  id: string;
  slug: string;
  title: string;
  city: string;
  currency: string;
}

const KIND_BADGE: Record<AllocationKind, string> = {
  COMP: "border-th-gold-fill/40 text-th-ink",
  ARTIST: "border-th-ok/40 text-th-ok",
  PROMO: "border-th-line text-th-soft",
  HOLDBACK: "border-th-warn/40 text-th-warn",
};

const STATUS_BADGE: Record<string, string> = {
  PENDING: "border-th-warn/50 text-th-warn",
  ISSUED: "border-th-ok/50 text-th-ok",
  DENIED: "border-th-danger/50 text-th-danger",
  CANCELLED: "border-th-line text-th-faint",
};

const DOOR_STATUS_BADGE: Record<string, string> = {
  EXPECTED: "border-th-line text-th-soft",
  CHECKED_IN: "border-th-ok/50 text-th-ok",
  REVOKED: "border-th-danger/50 text-th-danger",
};

const FEED_ICON: Record<FeedEntry["kind"], typeof Zap> = {
  SALE: Ticket,
  COMP: UserCheck,
  SCAN: BadgeCheck,
  REFUND: Ban,
  VENUE: LayoutGrid,
};

/** One live-feed line: the engine pulse kinds + the venue-layout revision
 * entries (same 3s tick, same list — no new realtime channel). */
type FeedEntry =
  | PromoterPulse["recent"][number]
  | { at: string; kind: "VENUE"; label: string };

function Tile({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-th-line bg-th-tile px-3.5 py-3">
      <p className="text-[10px] uppercase tracking-[0.14em] text-th-faint">{label}</p>
      <p className={`font-outfit text-xl font-bold mt-1 ${accent ? "text-th-ink" : "text-th-soft"}`}>{value}</p>
      {sub ? <p className="text-[10px] text-th-ghost mt-0.5">{sub}</p> : null}
    </div>
  );
}

export function S7PromoterOps({ events }: { events: S7Event[] | null }) {
  const [eventId, setEventId] = useState("");
  const [pulse, setPulse] = useState<PromoterPulse | null>(null);
  const [door, setDoor] = useState<DoorListResponse | null>(null);
  const [requests, setRequests] = useState<CompRequestView[] | null>(null);
  const [allocs, setAllocs] = useState<AllocationsResponse | null>(null);
  const [settlement, setSettlement] = useState<SettlementResponse | null>(null);

  const [live, setLive] = useState(true);
  const [lastTickAt, setLastTickAt] = useState<number | null>(null);
  const [tickAge, setTickAge] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // R8/E19: the venue-layout changelog (venue_map_revisions rows via the
  // floor-plan editor's GET) — merged into the live feed below
  const [venueFeed, setVenueFeed] = useState<{ at: string; note: string; actor_name: string }[]>([]);

  // dual-control request form (authorizer A — Kudzai)
  const [poolId, setPoolId] = useState("");
  const [guestsText, setGuestsText] = useState("");
  const [reason, setReason] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);
  const [decideBusyId, setDecideBusyId] = useState<string | null>(null);

  const event = useMemo(() => (events ?? []).find((e) => e.id === eventId) ?? null, [events, eventId]);

  const guests = useMemo(
    () => guestsText.split("\n").map((g) => g.trim()).filter(Boolean).slice(0, 20),
    [guestsText],
  );

  const refresh = useCallback(async (id: string) => {
    try {
      const [p, d, r, a, s, vm] = await Promise.all([
        engineFetch<PromoterPulse>(`/api/promoter/pulse?event_id=${encodeURIComponent(id)}`, { role: "promoter" }),
        engineFetch<DoorListResponse>(`/api/promoter/door-list?event_id=${encodeURIComponent(id)}`, { role: "promoter" }),
        engineFetch<{ requests: CompRequestView[] }>(`/api/promoter/comps?event_id=${encodeURIComponent(id)}`, { role: "promoter" }),
        engineFetch<AllocationsResponse>(`/api/promoter/allocations?event_id=${encodeURIComponent(id)}`, { role: "promoter" }),
        engineFetch<SettlementResponse>(`/api/promoter/settlement?event_id=${encodeURIComponent(id)}`, { role: "promoter" }),
        engineFetch<VenueMapResponse>(`/api/promoter/events/${encodeURIComponent(id)}/venue-map`, { role: "promoter" }).catch(() => null),
      ]);
      setPulse(p);
      setDoor(d);
      setRequests(r.requests);
      setAllocs(a);
      setSettlement(s);
      setVenueFeed(
        (vm?.revisions ?? []).map((rev) => ({ at: rev.at, note: rev.note, actor_name: rev.actor_name })),
      );
      setLastTickAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh promoter ops");
    }
  }, []);

  // the 3s live tick
  useEffect(() => {
    if (!eventId) return;
    void refresh(eventId);
    if (!live) return;
    const t = window.setInterval(() => void refresh(eventId), POLL_MS);
    return () => window.clearInterval(t);
  }, [eventId, live, refresh]);

  // tick-age heartbeat (100ms so the indicator reads honestly)
  useEffect(() => {
    const t = window.setInterval(() => {
      setTickAge(lastTickAt !== null ? Date.now() - lastTickAt : null);
    }, 200);
    return () => window.clearInterval(t);
  }, [lastTickAt]);

  const livePools = useMemo(
    () => (allocs?.allocations ?? []).filter((a) => a.live > 0),
    [allocs],
  );

  const submitRequest = useCallback(async () => {
    if (!eventId || poolId === "" || guests.length === 0 || reason.trim().length < 8 || requestBusy) return;
    setRequestBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await engineFetch<RequestCompsResponse>("/api/promoter/comps", {
        method: "POST",
        role: "promoter",
        body: {
          event_id: eventId,
          allocation_id: poolId,
          guests: guests.map((name) => ({ name })),
          reason: reason.trim(),
        },
      });
      setNotice(
        `Request ${res.request.id.slice(-6)} PENDING — ${res.request.qty} guest${res.request.qty > 1 ? "s" : ""} · awaiting the SECOND authorizer (pool live: ${res.pool.live})`,
      );
      setGuestsText("");
      setReason("");
      await refresh(eventId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setRequestBusy(false);
    }
  }, [eventId, poolId, guests, reason, requestBusy, refresh]);

  const decide = useCallback(
    async (req: CompRequestView, action: "authorize" | "deny" | "self-authorize") => {
      if (decideBusyId !== null || !eventId) return;
      setDecideBusyId(req.id);
      setError(null);
      setNotice(null);
      try {
        const role = action === "self-authorize" ? "promoter" : "admin";
        const res = await engineFetch<DecideCompResponse>(
          `/api/promoter/comps/${encodeURIComponent(req.id)}/${action === "self-authorize" ? "authorize" : action}`,
          { method: "POST", role, body: {} },
        );
        if (action === "authorize") {
          setNotice(
            `ISSUED — ${res.request.qty} comp right${res.request.qty > 1 ? "s" : ""} minted by ${res.request.decided_by_name} (distinct authorizer) · door list updated · pool live: ${res.pool?.live ?? "—"}`,
          );
        } else if (action === "deny") {
          setNotice(`DENIED by ${res.request.decided_by_name} — nothing issued.`);
        }
        await refresh(eventId);
      } catch (e) {
        // the honest 409s land here and are shown, not hidden
        setError(e instanceof Error ? e.message : "Decision failed");
      } finally {
        setDecideBusyId(null);
      }
    },
    [decideBusyId, eventId, refresh],
  );

  const pending = (requests ?? []).filter((r) => r.status === "PENDING");
  const sheet = settlement?.sheet;
  const check = settlement?.ledger_check;
  const ccy = pulse?.currency ?? event?.currency ?? "USD";
  // the merged live feed: engine pulse entries + venue-layout revisions,
  // newest first (same tick, one list)
  const feed: FeedEntry[] = useMemo(() => {
    if (!pulse) return [];
    const merged: FeedEntry[] = [
      ...pulse.recent,
      ...venueFeed.map((v) => ({ at: v.at, kind: "VENUE" as const, label: `Venue layout updated — ${v.note} · ${v.actor_name}` })),
    ];
    merged.sort((a, b) => (a.at < b.at ? 1 : -1));
    return merged.slice(0, 10);
  }, [pulse, venueFeed]);

  return (
    <section aria-labelledby="s7-ops-title" className="space-y-5">
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">
                Sprint S7 — promoter dashboard · door lists + comps · settlement sheets
              </p>
              <h2 id="s7-ops-title" className="font-outfit text-base font-semibold text-th-ink mt-1">
                Live event operations
              </h2>
              <p className="text-xs text-th-faint mt-1 max-w-xl">
                Live sales tick &lt; 5s · comp issue requires two distinct authorizers · door-list QR check-in
                reconciles against scans · settlement sheet equals the ledger to the cent.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-mono ${
                  live && eventId ? "border-th-ok/50 text-th-ok" : "border-th-line text-th-faint"
                }`}
                role="status"
                aria-label="Live tick status"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${live && eventId ? "bg-th-ok-fill animate-pulse" : "bg-th-faint"}`} aria-hidden />
                {live && eventId
                  ? `LIVE · tick ${tickAge !== null ? (tickAge / 1000).toFixed(1) : "—"}s ago · poll 3s · budget ${TICK_BUDGET_MS / 1000}s`
                  : eventId ? "PAUSED" : "SELECT EVENT"}
              </div>
              <Button
                variant="ghost" size="sm"
                className="text-th-soft hover:text-th-ink"
                disabled={!eventId}
                onClick={() => setLive((v) => !v)}
                aria-label={live ? "Pause live tick" : "Resume live tick"}
              >
                {live ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="s7-event" className="text-xs text-th-soft mb-1 block">Event</label>
              <select
                id="s7-event"
                value={eventId}
                onChange={(e) => {
                  setEventId(e.target.value);
                  setPoolId("");
                  setNotice(null);
                  setError(null);
                }}
                className="w-full sm:max-w-md h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
              >
                <option value="">{events === null ? "Loading events…" : "Select an event…"}</option>
                {(events ?? []).map((e) => (
                  <option key={e.id} value={e.id}>{e.title} — {e.city}</option>
                ))}
              </select>
            </div>
            <Button
              variant="ghost" size="sm"
              className="text-th-soft hover:text-th-ink"
              disabled={!eventId}
              onClick={() => eventId && void refresh(eventId)}
              aria-label="Refresh now"
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1" aria-hidden /> Refresh
            </Button>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-danger-soft">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-xl border border-th-ok/40 bg-th-surface px-3.5 py-2.5 text-sm text-th-ok-soft">
              {notice}
            </div>
          )}

          {!eventId ? (
            <p className="text-sm text-th-muted">
              Select an event to open the live dashboard, its door list and comps console, and the settlement sheet.
            </p>
          ) : pulse === null ? (
            <div className="rounded-xl border border-th-line bg-th-tile-soft p-8 flex items-center justify-center text-th-faint">
              <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading live ops…
            </div>
          ) : (
            <>
              {/* live dashboard tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <Tile label="Tickets sold" value={pulse.sold_qty.toLocaleString()} accent />
                <Tile label="Revenue (captured)" value={fmtMinor(pulse.revenue_minor, ccy)} />
                <Tile label="In the door" value={pulse.attendance.toLocaleString()} sub="admitted scans" />
                <Tile label="Comps" value={pulse.comps.toLocaleString()} sub="door-list guests" />
                <Tile label="On sale" value={pulse.remaining.toLocaleString()} sub={`${pulse.held.toLocaleString()} held`} />
                <Tile
                  label="Sell-through"
                  value={pulse.sold_qty + pulse.remaining + pulse.comps > 0
                    ? `${Math.round((pulse.sold_qty / (pulse.sold_qty + pulse.remaining + pulse.comps)) * 100)}%`
                    : "—"}
                />
              </div>

              {/* live feed */}
              <div>
                <p className="text-xs text-th-soft mb-2">Live feed</p>
                <div className="max-h-56 overflow-y-auto thin-scrollbar rounded-xl border border-th-line bg-th-tile divide-y divide-th-line/60">
                  {feed.length === 0 ? (
                    <p className="px-3.5 py-4 text-xs text-th-faint">No activity yet — sales, comps, scans, refunds and venue-layout changes land here within the tick.</p>
                  ) : (
                    feed.map((r, i) => {
                      const Icon = FEED_ICON[r.kind];
                      return (
                        <div key={`${r.at}-${i}`} className={`flex items-center gap-2.5 px-3.5 py-2 text-xs ${r.kind === "VENUE" ? "bg-th-gold-fill/5" : ""}`}>
                          <Icon className="h-3.5 w-3.5 text-th-eyebrow shrink-0" aria-hidden />
                          <span className="text-th-ink">{r.label}</span>
                          {r.kind !== "VENUE" && r.amount_minor !== undefined ? (
                            <span className={`font-mono ${r.kind === "REFUND" ? "text-th-danger-soft" : "text-th-ok-soft"}`}>
                              {r.kind === "REFUND" ? "−" : "+"}{fmtMinor(r.amount_minor, ccy)}
                            </span>
                          ) : null}
                          <span className="ml-auto text-th-ghost font-mono shrink-0">{fmtTime(r.at)}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {eventId && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* dual-control comps console */}
          <Card className="border-th-line bg-th-surface">
            <CardContent className="p-5 space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">Dual-control comps</p>
                <h3 className="font-outfit text-base font-semibold text-th-ink mt-1">Comps console</h3>
                <p className="text-xs text-th-faint mt-1">
                  Kudzai (promoter) requests — authorizer A. Thandi (admin) decides — authorizer B. The engine
                  rejects same-user authorization; nothing is issued at request time.
                </p>
              </div>

              {/* authorizer A: request form */}
              <div className="rounded-xl border border-th-line bg-th-tile-soft p-4 space-y-3">
                <p className="text-[11px] uppercase tracking-[0.14em] text-th-eyebrow font-mono">Authorizer A — request (Kudzai)</p>
                <div>
                  <label htmlFor="s7-pool" className="text-xs text-th-soft mb-1 block">Pool (allocation)</label>
                  <select
                    id="s7-pool"
                    value={poolId}
                    onChange={(e) => setPoolId(e.target.value)}
                    className="w-full h-9 rounded-md bg-th-bg border border-th-line text-th-ink px-2 text-sm"
                  >
                    <option value="">
                      {livePools.length === 0 ? "No live pools — block seats in S3 first" : "Select a pool…"}
                    </option>
                    {livePools.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.kind} · {p.live} live {p.note ? `· ${p.note}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="s7-guests" className="text-xs text-th-soft mb-1 block">Guests (one per line, max 20)</label>
                    <textarea
                      id="s7-guests"
                      value={guestsText}
                      onChange={(e) => setGuestsText(e.target.value)}
                      rows={4}
                      placeholder={"Mai Chipo\nBaba Temba"}
                      className="w-full rounded-md bg-th-bg border border-th-line text-th-ink px-2 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="s7-reason" className="text-xs text-th-soft mb-1 block">Written reason (required)</label>
                    <Input
                      id="s7-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={300}
                      placeholder="e.g. Artist guest list — family + choir guests"
                      className="bg-th-bg border-th-line text-th-ink"
                    />
                    <p className="text-[10px] text-th-ghost mt-1.5">
                      {guests.length} guest{guests.length === 1 ? "" : "s"} parsed · {reason.trim().length}/8 chars minimum
                    </p>
                  </div>
                </div>
                <Button
                  className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-10"
                  disabled={requestBusy || poolId === "" || guests.length === 0 || reason.trim().length < 8}
                  onClick={() => void submitRequest()}
                >
                  {requestBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : null}
                  {requestBusy ? "Requesting…" : "Request comps (mints nothing yet)"}
                </Button>
              </div>

              {/* authorizer B: pending decisions */}
              <div className="rounded-xl border border-th-line bg-th-tile-soft p-4 space-y-3">
                <p className="text-[11px] uppercase tracking-[0.14em] text-th-ok font-mono">Authorizer B — decide (Thandi)</p>
                {pending.length === 0 ? (
                  <p className="text-xs text-th-faint">No pending requests for this event.</p>
                ) : (
                  <div className="space-y-2">
                    {pending.map((r) => (
                      <div key={r.id} className="rounded-lg border border-th-warn/30 bg-th-surface p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm text-th-ink">
                              <Badge className={`bg-th-surface border text-[10px] mr-1.5 ${KIND_BADGE[r.kind]}`}>{r.kind}</Badge>
                              {r.qty} guest{r.qty > 1 ? "s" : ""} — {r.guests.map((g) => g.name).join(", ")}
                            </p>
                            <p className="text-[11px] text-th-faint mt-1">
                              requested by {r.requested_by_name} · “{r.reason}”
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2.5">
                          <Button
                            size="sm"
                            className="h-8 bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold"
                            disabled={decideBusyId !== null}
                            onClick={() => void decide(r, "authorize")}
                          >
                            {decideBusyId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <ShieldCheck className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                            Authorize + issue
                          </Button>
                          <Button
                            size="sm" variant="outline"
                            className="h-8 border-th-danger/40 text-th-danger hover:bg-th-danger/10"
                            disabled={decideBusyId !== null}
                            onClick={() => void decide(r, "deny")}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Deny
                          </Button>
                          <button
                            className="text-[10px] text-th-ghost underline underline-offset-2 hover:text-th-faint ml-auto"
                            disabled={decideBusyId !== null}
                            onClick={() => void decide(r, "self-authorize")}
                          >
                            probe: self-authorize (engine 409s)
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* request history */}
              {requests !== null && requests.length > 0 && (
                <div>
                  <p className="text-xs text-th-soft mb-2">Request history</p>
                  <div className="max-h-64 overflow-y-auto thin-scrollbar space-y-1.5 pr-1">
                    {requests.map((r) => (
                      <div key={r.id} className="flex items-center gap-2 rounded-lg border border-th-line bg-th-tile px-3 py-2 text-xs">
                        <Badge className={`bg-th-surface border text-[10px] ${STATUS_BADGE[r.status] ?? "border-th-line text-th-soft"}`}>{r.status}</Badge>
                        <span className="text-th-ink truncate">
                          {r.kind} × {r.qty} — {r.guests.map((g) => g.name).join(", ")}
                        </span>
                        <span className="ml-auto text-th-ghost font-mono shrink-0">
                          {r.status === "PENDING" ? `awaiting 2nd · ${r.requested_by_name}` : `${r.decided_by_name ?? ""} · ${fmtTime(r.decided_at ?? r.created_at)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* door list */}
          <Card className="border-th-line bg-th-surface">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">Door list</p>
                  <h3 className="font-outfit text-base font-semibold text-th-ink mt-1">Guest check-in</h3>
                  <p className="text-xs text-th-faint mt-1">
                    Paid holders + comp guests on one list. Check-in state is derived from gate scans — the list
                    reconciles against them, never the other way around.
                  </p>
                </div>
                {door && (
                  <Badge className={`bg-th-surface border shrink-0 text-[10px] ${door.reconciliation.tie_out ? "border-th-ok/50 text-th-ok" : "border-th-danger/50 text-th-danger"}`}>
                    {door.reconciliation.tie_out ? <CheckCircle2 className="h-3 w-3 mr-1" aria-hidden /> : <XCircle className="h-3 w-3 mr-1" aria-hidden />}
                    {door.reconciliation.tie_out ? "TIE-OUT" : "DRIFT"}
                  </Badge>
                )}
              </div>

              {door && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Tile label="Expected" value={door.counts.expected.toLocaleString()} />
                  <Tile label="Checked in" value={door.counts.checked_in.toLocaleString()} accent />
                  <Tile label="Revoked" value={door.counts.revoked.toLocaleString()} />
                  <Tile label="Paid / comps" value={`${door.counts.paid}/${door.counts.comps}`} />
                </div>
              )}

              {door && (
                <p className="text-[11px] text-th-faint font-mono">
                  reconciliation — rights consumed {door.reconciliation.rights_consumed} · admitted scans {door.reconciliation.admitted_scans} ·
                  checked-in entries {door.reconciliation.checked_in_entries} · unmatched {door.reconciliation.unmatched_scan_rights.length}
                </p>
              )}

              <div className="max-h-96 overflow-y-auto thin-scrollbar rounded-xl border border-th-line">
                {door === null ? (
                  <p className="p-4 text-xs text-th-faint">Loading door list…</p>
                ) : door.entries.length === 0 ? (
                  <p className="p-4 text-xs text-th-faint">
                    No entries yet — paid ticket holders appear as sales complete; comps appear when the second
                    authorizer issues them.
                  </p>
                ) : (
                  <table className="w-full text-xs">
                    <caption className="sr-only">Door list for {door.event.title}</caption>
                    <thead className="sticky top-0 bg-th-bg">
                      <tr className="text-left text-th-faint uppercase border-b border-th-line">
                        <th scope="col" className="py-2 px-3 font-medium">Guest</th>
                        <th scope="col" className="py-2 px-2 font-medium">Source</th>
                        <th scope="col" className="py-2 px-2 font-medium">Tier</th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-th-line/50">
                      {door.entries.map((e) => (
                        <tr key={e.entry_id}>
                          <td className="py-2 px-3 text-th-ink">
                            {e.guest_name}
                            {e.scan ? (
                              <span className="block text-[10px] text-th-ghost font-mono">
                                {e.scan.result === "ADMITTED" ? "admitted" : e.scan.result.toLowerCase().replace(/_/g, " ")} at {e.scan.lane} · {fmtTime(e.scan.scanned_at)}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2 px-2">
                            {e.source === "SALE" ? (
                              <Badge className="bg-th-surface border border-th-line text-th-soft text-[10px]">SALE</Badge>
                            ) : (
                              <Badge className={`bg-th-surface border text-[10px] ${KIND_BADGE[e.source as AllocationKind]}`}>{e.source}</Badge>
                            )}
                          </td>
                          <td className="py-2 px-2 text-th-soft">{e.tier_name || "—"}</td>
                          <td className="py-2 px-3 text-right">
                            <Badge className={`bg-th-surface border text-[10px] ${DOOR_STATUS_BADGE[e.status]}`}>{e.status.replace("_", " ")}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* settlement sheet */}
      {eventId && (
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono">Settlement sheet — live</p>
                <h3 className="font-outfit text-base font-semibold text-th-ink mt-1 flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-th-eyebrow" aria-hidden />
                  {settlement ? settlement.event.title : "Loading…"}
                </h3>
                <p className="text-xs text-th-faint mt-1">
                  Derived from posted journal facts on every tick — gross − fees − WHT − VAT must equal the ledger
                  to the cent. Comps ride as a face-value memo, never as money rows.
                </p>
              </div>
              {check && (
                <Badge className={`bg-th-surface border text-[10px] ${check.equals_ledger_to_cent ? "border-th-ok/50 text-th-ok" : "border-th-danger/50 text-th-danger"}`}>
                  {check.equals_ledger_to_cent ? <CheckCircle2 className="h-3 w-3 mr-1" aria-hidden /> : <XCircle className="h-3 w-3 mr-1" aria-hidden />}
                  {check.equals_ledger_to_cent ? "SHEET = LEDGER · TO THE CENT" : `DRIFT ${check.diff_minor}`}
                </Badge>
              )}
            </div>

            {sheet && check && settlement ? (
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="overflow-x-auto rounded-xl border border-th-line">
                  <table className="w-full text-xs">
                    <caption className="sr-only">Live settlement sheet</caption>
                    <thead>
                      <tr className="text-left text-th-faint uppercase border-b border-th-line">
                        <th scope="col" className="py-2 px-3 font-medium">Line</th>
                        <th scope="col" className="py-2 px-3 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-th-line/50">
                      {[
                        ["Gross captured", sheet.gross_captured_minor, false],
                        ["Refunds", -sheet.refunds_minor, false],
                        ["Net sales", sheet.net_sales_minor, true],
                        ["Platform fees (fan + client + margin)", -sheet.platform_fees_minor, false],
                        ["Rail fees", -sheet.rail_fees_minor, false],
                        ["VAT (ZA 15% on fee)", -sheet.vat_minor, false],
                        ["WHT (10% artist royalty)", -sheet.wht_minor, false],
                        ["Artist payable", -sheet.artist_payable_minor, false],
                        ["Venue payable", -sheet.venue_payable_minor, false],
                      ].map(([label, amount, strong]) => (
                        <tr key={label as string} className={strong ? "bg-th-tile" : undefined}>
                          <td className={`py-2 px-3 ${strong ? "text-th-ink font-semibold" : "text-th-soft"}`}>{label as string}</td>
                          <td className={`py-2 px-3 text-right font-mono ${strong ? "text-th-ink font-semibold" : "text-th-soft"}`}>
                            {(amount as number) < 0 ? "−" : ""}{fmtMinor(Math.abs(amount as number), ccy)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-th-gold-fill/10">
                        <td className="py-2.5 px-3 text-th-ink font-semibold">Promoter payable (net)</td>
                        <td className="py-2.5 px-3 text-right font-mono text-th-ink font-semibold tabular-nums">
                          {fmtMinor(sheet.promoter_payable_minor, ccy)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-th-line bg-th-tile p-4">
                    <p className="text-xs text-th-soft mb-2 flex items-center gap-1.5">
                      <ClipboardList className="h-3.5 w-3.5" aria-hidden /> Ledger check (event-scoped postings)
                    </p>
                    <div className="space-y-1 font-mono text-[11px]">
                      {check.by_account.filter((a) => a.account !== "Escrow.ClientMoney" && a.account !== "RailClearing.Psp.Fee" && !a.account.startsWith("RailClearing.")).map((a) => (
                        <div key={a.account} className="flex justify-between gap-2">
                          <span className="text-th-faint truncate">{a.account}</span>
                          <span className="text-th-soft">{fmtMinor(a.net_minor, ccy)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between gap-2 pt-1.5 border-t border-th-line">
                        <span className="text-th-soft">ledger Promoter.Payable</span>
                        <span className="text-th-ok">{fmtMinor(check.ledger_promoter_payable_minor, ccy)}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-th-soft">diff (sheet − ledger)</span>
                        <span className={check.diff_minor === 0 ? "text-th-ok" : "text-th-danger-soft"}>{fmtMinor(check.diff_minor, ccy)}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-th-soft">split identity diff</span>
                        <span className={sheet.identity_diff_minor === 0 ? "text-th-ok" : "text-th-danger-soft"}>{fmtMinor(sheet.identity_diff_minor, ccy)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-th-line bg-th-tile p-4 text-[11px] space-y-1.5">
                    <p className="text-xs text-th-soft mb-1 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" aria-hidden /> Comps memo (face value, non-money)
                    </p>
                    <p className="text-th-soft font-mono">
                      {settlement.comps.count} comp{settlement.comps.count === 1 ? "" : "s"} · face {fmtMinor(settlement.comps.face_value_minor, ccy)}
                    </p>
                    <p className="text-th-soft font-mono">
                      tickets sold {settlement.tickets.sold_qty} · refunded {settlement.tickets.refunded_qty} · payments {settlement.payments.captured} captured / {settlement.payments.refunded} refunded
                    </p>
                    <p className="text-th-ghost">computed {fmtTime(settlement.generated_at)} · refreshes on every tick</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-th-line bg-th-tile-soft p-8 flex items-center justify-center text-th-faint">
                <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Computing sheet from the journal…
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
