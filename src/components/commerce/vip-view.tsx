"use client";

/**
 * R5 VipView (agent A4) — VIP packages from REAL inventory (fact E16): the
 * taxonomy tabs (trending / happening soon / meet-&-greet / special access),
 * package cards over the engine's guarded qty counters, and a detail dialog
 * with the 10-minute reservation hold. Signed-out reserve attempts route to
 * sign-in honestly; sold-out refusals render with the engine's named codes.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BadgeCheck, CalendarClock, CheckCircle2, Crown, FlaskConical, Handshake,
  Loader2, Lock, MapPin, Sparkles, Star, Ticket, Timer, Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { EngineError, engineFetch, fmtMinor, fmtDate } from "@/lib/engine";
import { fanFetch, getFanSession } from "@/lib/fan-auth";
import type { ViewProps } from "@/lib/views";

/* ---------------- engine shapes ---------------- */

interface VipPackageView {
  id: string;
  kind: "MEET_GREET" | "SPECIAL_ACCESS" | "HOSPITALITY" | "PRIORITY";
  name: string;
  perks: string[];
  price_minor: number;
  ccy: string;
  qty_total: number;
  qty_remaining: number;
  available: boolean;
  transferable: boolean;
  reserved_count: number;
  event: {
    id: string;
    slug: string;
    title: string;
    city: string;
    venue: string;
    starts_at: string;
    cover: string;
    market: string;
    currency: string;
    status: string;
  };
}

type TabId = "all" | "trending" | "soon" | "MEET_GREET" | "SPECIAL_ACCESS";

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "All packages" },
  { id: "trending", label: "Trending" },
  { id: "soon", label: "Happening soon" },
  { id: "MEET_GREET", label: "Meet & Greet" },
  { id: "SPECIAL_ACCESS", label: "Special Access" },
];

const KIND_META: Record<VipPackageView["kind"], { label: string; icon: React.ReactNode }> = {
  MEET_GREET: { label: "Meet & Greet", icon: <Handshake className="h-3.5 w-3.5" aria-hidden /> },
  SPECIAL_ACCESS: { label: "Special Access", icon: <FlaskConical className="h-3.5 w-3.5" aria-hidden /> },
  HOSPITALITY: { label: "Hospitality", icon: <Crown className="h-3.5 w-3.5" aria-hidden /> },
  PRIORITY: { label: "Priority", icon: <Ticket className="h-3.5 w-3.5" aria-hidden /> },
};

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

export function VipView({ navigate }: ViewProps) {
  const [packages, setPackages] = useState<VipPackageView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("all");

  // detail dialog + reserve flow
  const [selected, setSelected] = useState<VipPackageView | null>(null);
  const [busy, setBusy] = useState(false);
  const [reserved, setReserved] = useState<{ id: string; expires_at: string } | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const load = async () => {
    try {
      const d = await engineFetch<{ packages: VipPackageView[] }>("/api/vip");
      setPackages(d.packages);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "could not load VIP packages");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const list = [...packages];
    switch (tab) {
      case "trending":
        return list.sort((a, b) => b.reserved_count - a.reserved_count || b.qty_total - b.qty_remaining - (a.qty_total - a.qty_remaining));
      case "soon":
        return list.filter((p) => {
          const d = daysUntil(p.event.starts_at);
          return d >= 0 && d <= 30;
        });
      case "MEET_GREET":
        return list.filter((p) => p.kind === "MEET_GREET");
      case "SPECIAL_ACCESS":
        return list.filter((p) => p.kind === "SPECIAL_ACCESS");
      default:
        return list;
    }
  }, [packages, tab]);

  const openDetail = (p: VipPackageView) => {
    setSelected(p);
    setReserved(null);
    setError(null);
    setNeedsSignIn(false);
  };

  const reserve = async () => {
    if (!selected) return;
    setError(null);
    setReserved(null);
    if (!getFanSession()) {
      setNeedsSignIn(true);
      return;
    }
    setBusy(true);
    try {
      const d = await fanFetch<{ reservation: { id: string; expires_at: string }; package: VipPackageView }>(
        `/api/vip/${selected.id}/reserve`,
        { method: "POST", body: {} },
      );
      setReserved({ id: d.reservation.id, expires_at: d.reservation.expires_at });
      setSelected(d.package);
      void load();
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
      else setError({ code: "UNKNOWN", message: "reserve failed — try again" });
      void load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* header */}
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">VIP experiences</p>
        <h1 className="mt-1 font-outfit text-2xl font-bold text-th-ink sm:text-3xl">VIP packages</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-th-muted">
          Meet the artists, skip the line, watch from the circle — limited packages from real event inventory, held
          for you for 10 minutes when you reserve.
        </p>
      </div>

      {/* taxonomy tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="VIP package taxonomy">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-xs font-semibold transition-colors ${
              tab === t.id
                ? "border-th-gold-fill bg-th-gold-fill text-th-on-gold"
                : "border-th-line bg-th-sunken text-th-muted hover:text-th-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-th-line bg-th-surface p-10 text-xs text-th-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Loading VIP packages…
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-th-danger/50 bg-th-danger/10 p-5 text-sm text-th-danger-soft">
          {loadError} —{" "}
          <button onClick={() => void load()} className="font-semibold underline">
            retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-8 text-center">
          <Sparkles className="mx-auto h-5 w-5 text-th-faint" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-th-ink">
            {tab === "trending"
              ? "Nothing trending yet — no reservations recorded"
              : tab === "soon"
                ? "No VIP packages on events starting within 30 days"
                : tab === "MEET_GREET"
                  ? "No meet-&-greet packages right now"
                  : tab === "SPECIAL_ACCESS"
                    ? "No special-access packages right now"
                    : "No VIP packages right now"}
          </p>
          <p className="mt-1 text-xs text-th-muted">This list is live inventory — it fills as promoters list packages.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => {
            const meta = KIND_META[p.kind];
            const sold = p.qty_total - p.qty_remaining;
            return (
              <div key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-th-line bg-th-surface">
                <div className="flex items-center justify-between gap-2 border-b border-th-line bg-th-sunken px-4 py-3">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-th-soft">
                    {meta.icon} {meta.label}
                  </span>
                  {p.reserved_count > 0 && (
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-th-gold-text">
                      <Star className="h-3 w-3" aria-hidden /> {p.reserved_count} reserved
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h2 className="text-sm font-semibold text-th-ink">{p.name}</h2>
                  <p className="mt-0.5 text-xs text-th-muted">{p.event.title}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-th-faint">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3" aria-hidden /> {p.event.city}
                    </span>
                    <span className="flex items-center gap-1">
                      <CalendarClock className="h-3 w-3" aria-hidden /> {fmtDate(p.event.starts_at)}
                    </span>
                  </p>
                  <ul className="mt-3 space-y-1">
                    {p.perks.slice(0, 3).map((perk) => (
                      <li key={perk} className="flex items-start gap-1.5 text-xs text-th-muted">
                        <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden />
                        {perk}
                      </li>
                    ))}
                    {p.perks.length > 3 && <li className="text-[11px] text-th-faint">+{p.perks.length - 3} more perks</li>}
                  </ul>
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-xl font-bold text-th-ink">{fmtMinor(p.price_minor, p.ccy)}</p>
                      <p className="text-[11px] text-th-faint">
                        {p.transferable ? "Transferable" : "Non-transferable"} · all-in price
                      </p>
                    </div>
                    {p.available ? (
                      <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">
                        <Users className="mr-1 h-3 w-3" aria-hidden /> {p.qty_remaining} of {p.qty_total} left
                      </Badge>
                    ) : (
                      <Badge className="border-th-danger/40 bg-th-danger/10 text-th-danger-soft">Sold out</Badge>
                    )}
                  </div>
                  <Button
                    onClick={() => openDetail(p)}
                    variant="outline"
                    className="mt-4 h-11 w-full border-th-line bg-th-sunken text-th-ink hover:bg-th-surface"
                  >
                    {sold > 0 ? "View details" : "View package"} <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* detail dialog */}
      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-lg border-th-line bg-th-surface">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-th-soft">
                    {KIND_META[selected.kind].icon} {KIND_META[selected.kind].label}
                  </span>
                </div>
                <DialogTitle className="text-left font-outfit text-lg text-th-ink">{selected.name}</DialogTitle>
                <DialogDescription className="text-left text-xs text-th-muted">
                  {selected.event.title} · {selected.event.venue}, {selected.event.city} · {fmtDate(selected.event.starts_at)}
                </DialogDescription>
              </DialogHeader>

              <ul className="space-y-1.5">
                {selected.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-1.5 text-xs text-th-muted">
                    <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden />
                    {perk}
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-th-line bg-th-sunken p-3">
                <div>
                  <p className="text-lg font-bold text-th-ink">{fmtMinor(selected.price_minor, selected.ccy)}</p>
                  <p className="text-[11px] text-th-faint">
                    {selected.transferable ? "Transferable" : "Non-transferable"} ·{" "}
                    {selected.available ? `${selected.qty_remaining} of ${selected.qty_total} left` : "sold out"}
                  </p>
                </div>
                {selected.available ? (
                  <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">
                    <Timer className="mr-1 h-3 w-3" aria-hidden /> 10-minute hold on reserve
                  </Badge>
                ) : (
                  <Badge className="border-th-danger/40 bg-th-danger/10 text-th-danger-soft">Sold out</Badge>
                )}
              </div>

              {reserved && (
                <div className="rounded-xl border border-th-ok/40 bg-th-ok/10 p-4">
                  <p className="flex items-center gap-2 text-xs font-semibold text-th-ok">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> Package held for you
                  </p>
                  <p className="mt-1 text-xs text-th-muted">
                    Reservation {reserved.id} is active until {new Date(reserved.expires_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} —
                    complete checkout from the event page before it expires.
                  </p>
                  <button
                    onClick={() => {
                      setSelected(null);
                      navigate("event", { id: selected.event.slug });
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-th-gold-text hover:underline"
                  >
                    Go to the event <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              )}
              {error && (
                <div role="alert" className="rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3 text-xs text-th-danger-soft">
                  <span className="font-semibold">{error.code}</span> — {error.message}
                </div>
              )}
              {needsSignIn && (
                <div className="rounded-xl border border-th-line bg-th-sunken px-4 py-3 text-xs text-th-muted">
                  Sign in to reserve — VIP holds are per-account.
                </div>
              )}

              <DialogFooter className="flex-col gap-2 sm:flex-col">
                {selected.available ? (
                  busy ? (
                    <Button disabled className="h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Reserving…
                    </Button>
                  ) : needsSignIn ? (
                    <Button
                      onClick={() => navigate("account")}
                      className="h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong"
                    >
                      <Lock className="mr-2 h-4 w-4" aria-hidden /> Sign in to reserve
                    </Button>
                  ) : (
                    <Button onClick={() => void reserve()} className="h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong">
                      Reserve — hold 10 minutes
                    </Button>
                  )
                ) : (
                  <Button disabled className="h-11 w-full border-th-line bg-th-sunken text-th-muted">
                    Sold out
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSelected(null);
                    navigate("event", { id: selected.event.slug });
                  }}
                  className="h-11 w-full text-th-muted hover:text-th-ink"
                >
                  View the event page
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
