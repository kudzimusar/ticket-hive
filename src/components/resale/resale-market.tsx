"use client";

/**
 * Resale marketplace — P2-S2 (2026-11-24): listing → capped-price sale →
 * reissue, ledger-exact. The fan surface over the engine's /api/resale/*:
 * the public feed (market-filtered, all-in "from" pricing on the ask), the
 * buy flow (captcha-gated atomic reserve → rail pick on the SAME money path
 * → sandbox pay → the reissued pass), and the seller flow (list at ≤ face —
 * the anti-scalper cap — with the fail-closed notice: a listed pass cannot
 * admit while it is on the market).
 *
 * R7 (agent A6, 2026-11-25): a "Sell" tab joins the marketplace — the
 * SellerDashboard (payout readiness, my listings, metrics) over A4's
 * /api/seller/profile endpoints. The marketplace feed, the reserve and the
 * buy flow are untouched below (regression-first).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight, BadgePercent, Coins, HandCoins, Loader2, Lock, Minus,
  Repeat, ShieldCheck, Tag, Timer, TrendingDown, Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SellerDashboard } from "@/components/sell/seller-dashboard";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  EngineError, engineFetch, fmtMinor, MARKET_LABELS, type OrderView, type PriceQuote,
  type ResaleListing, type ResaleMetrics, type MarketCode,
} from "@/lib/engine";

function deviceToken(): string {
  if (typeof window === "undefined") return "anon";
  let token = localStorage.getItem("th_device_token");
  if (!token) {
    token = `dev_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    localStorage.setItem("th_device_token", token);
  }
  return token;
}

const MARKET_FILTERS: { id: MarketCode | ""; label: string }[] = [
  { id: "", label: "All markets" },
  { id: "ZW", label: "ZW" },
  { id: "ZA", label: "ZA" },
  { id: "KE", label: "KE" },
  { id: "NG", label: "NG" },
  { id: "GH", label: "GH" },
];

/* ---------------- the buy flow (one dialog, four phases) ---------------- */

type BuyPhase = "review" | "reserved" | "payment" | "done";

function BuyDialog({
  listing,
  onClose,
  onViewPasses,
  onSold,
}: {
  listing: ResaleListing;
  onClose: () => void;
  onViewPasses: () => void;
  onSold: () => void;
}) {
  const [phase, setPhase] = useState<BuyPhase>("review");
  const [rail, setRail] = useState<string | null>(null);
  const [quote, setQuote] = useState<PriceQuote | null>(null);
  const [captcha, setCaptcha] = useState<{ captcha_id: string; question: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [order, setOrder] = useState<OrderView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // rails for the event's market + the all-in quote on the ask
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const detail = await engineFetch<{ rails: { id: string; label: string; method: string }[] }>(`/api/events/${listing.event.slug}`);
        if (cancelled) return;
        setRail(detail.rails[0]?.id ?? null);
      } catch {
        /* the quote step surfaces errors */
      }
    })();
    return () => { cancelled = true; };
  }, [listing.event.slug]);

  useEffect(() => {
    if (!rail) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await engineFetch<{ quote: PriceQuote }>("/api/resale/quote", {
          method: "POST",
          body: { listing_id: listing.listing_id, rail },
        });
        if (!cancelled) setQuote(data.quote);
      } catch {
        if (!cancelled) setQuote(null);
      }
    })();
    return () => { cancelled = true; };
  }, [rail, listing.listing_id]);

  const newCaptcha = useCallback(async () => {
    const cap = await engineFetch<{ captcha_id: string; question: string }>("/api/captcha");
    setCaptcha(cap);
    setAnswer("");
  }, []);

  useEffect(() => {
    if (phase === "review") void newCaptcha();
  }, [phase, newCaptcha]);

  // poll while PAYMENT_PENDING (delayed mobile-money confirmation lands async)
  useEffect(() => {
    if (order?.state === "PAYMENT_PENDING") {
      pollRef.current = setInterval(() => {
        void engineFetch<{ order: OrderView }>(`/api/orders/${order.order_id}`).then(
          (d) => {
            setOrder(d.order);
            if (d.order.state !== "PAYMENT_PENDING" && pollRef.current) {
              clearInterval(pollRef.current);
              pollRef.current = null;
              if (d.order.state === "PAID_ISSUED") {
                setPhase("done");
                onSold();
              }
            }
          },
          () => {
            if (pollRef.current) {
              clearInterval(pollRef.current);
              pollRef.current = null;
            }
          },
        );
      }, 2000);
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [order?.state, order?.order_id, onSold]);

  const reserve = async () => {
    if (!captcha) return;
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ listing: ResaleListing; order: OrderView }>(`/api/resale/listings/${listing.listing_id}/reserve`, {
        method: "POST",
        body: {
          captcha_id: captcha.captcha_id,
          captcha_answer: answer,
          device_token: deviceToken(),
        },
      });
      setOrder(data.order);
      setPhase("reserved");
    } catch (e) {
      if (e instanceof EngineError) {
        setError({ code: e.code, message: e.message });
        if (e.code === "CAPTCHA_FAILED") void newCaptcha();
        if (e.code === "RESALE_LISTING_TAKEN") {
          // another buyer took it — the feed refreshes on close
          onSold();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const openPayment = async () => {
    if (!order || !rail) return;
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ order: OrderView }>("/api/payments/intents", {
        method: "POST",
        body: { order_id: order.order_id, rail },
      });
      setOrder(data.order);
      setPhase("payment");
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const sandboxPay = async (outcome: "approve" | "decline" | "delayed") => {
    if (!order?.intent) return;
    setBusy(true);
    setError(null);
    try {
      await engineFetch("/api/sandbox/pay", {
        method: "POST",
        body: { intent_id: order.intent.id, outcome },
      });
      const d = await engineFetch<{ order: OrderView }>(`/api/orders/${order.order_id}`);
      setOrder(d.order);
      if (d.order.state === "PAID_ISSUED") {
        setPhase("done");
        onSold();
      } else if (outcome === "decline" && d.order.state === "HELD") {
        // decline returns to HELD — the fan may retry on another rail
        setPhase("reserved");
      }
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const ccy = listing.event.currency;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg border-th-line bg-th-sunken text-th-ink">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-outfit">
            {phase === "done" ? <ShieldCheck className="h-5 w-5 text-th-ok" aria-hidden /> : <Repeat className="h-5 w-5 text-th-gold" aria-hidden />}
            {phase === "done" ? "Pass reissued to you" : "Buy on resale"}
          </DialogTitle>
          <DialogDescription className="text-th-muted">
            {listing.event.title} · {listing.tier.name} · {listing.event.city}
          </DialogDescription>
        </DialogHeader>

        {/* the ask, always honest: face, ask, discount, the cap */}
        <div className="rounded-xl border border-th-line bg-th-bg p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-th-gold" aria-hidden />
              <span className="text-sm text-th-soft">Asking price</span>
            </div>
            <p className="font-outfit font-bold text-lg">
              {fmtMinor(listing.ask_minor, ccy)}
              <span className="ml-2 text-xs font-normal text-th-ghost line-through">{fmtMinor(listing.face_minor, ccy)} face</span>
            </p>
          </div>
          {listing.discount_pct > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-th-ok">
              <BadgePercent className="h-3.5 w-3.5" aria-hidden />
              {listing.discount_pct}% below face — sellers may price under face, never above (the anti-scalper cap)
            </p>
          )}
          <p className="text-[11px] text-th-ghost font-mono">
            seller {listing.seller_label} · transfer chain {listing.chain_count} · all-in price itemized below, same as a primary order
          </p>
        </div>

        {phase === "review" && (
          <div className="space-y-4">
            {/* rail pick + the all-in quote */}
            {quote && (
              <div className="rounded-xl border border-th-line bg-th-bg p-4">
                <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">All-in total ({MARKET_LABELS[listing.event.market]})</p>
                <div className="space-y-1 text-sm">
                  {quote.lines.map((l) => (
                    <div key={l.label} className="flex justify-between text-th-soft">
                      <span>{l.label === "face" ? "Ticket (resale ask)" : l.label === "fan_fee" ? "Service fee (8% cap)" : l.label === "payment_line" ? "Payment cost (rail + margin)" : "VAT on fee"}</span>
                      <span className="font-mono">{fmtMinor(l.amount, quote.ccy)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-1.5 border-t border-dashed border-th-line text-th-ink font-semibold">
                    <span>All-in total</span>
                    <span className="font-mono">{fmtMinor(quote.total, quote.ccy)}</span>
                  </div>
                </div>
              </div>
            )}
            {/* the SAME captcha gate as the primary hold (view 12) */}
            {captcha && (
              <div className="rounded-xl border border-th-line bg-th-bg p-4">
                <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Confirm you are a fan (same gate as checkout)</p>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-th-ink text-lg">{captcha.question}</span>
                  <Input
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    inputMode="numeric"
                    placeholder="Answer"
                    className="w-24 bg-th-deep border-th-line text-th-ink"
                    aria-label="Captcha answer"
                  />
                </div>
                <p className="mt-2 text-[11px] text-th-ghost">
                  Reserving holds this listing for you alone for 8:00 — the same bound as a checkout hold.
                </p>
              </div>
            )}
            {error && <p className="text-xs text-th-danger-soft">{error.code}: {error.message}</p>}
            <DialogFooter>
              <Button variant="outline" onClick={onClose} className="border-th-line text-th-soft hover:bg-th-surface">Cancel</Button>
              <Button
                className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
                disabled={busy || !answer || !captcha}
                onClick={() => void reserve()}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4 mr-1.5" aria-hidden />}
                Reserve this listing
              </Button>
            </DialogFooter>
          </div>
        )}

        {phase === "reserved" && order && (
          <div className="space-y-4">
            <div className="rounded-xl border border-th-ok/40 bg-th-bg p-4 text-sm text-th-soft">
              <p className="flex items-center gap-1.5 text-th-ok font-semibold">
                <Timer className="h-4 w-4" aria-hidden /> Listing reserved — complete payment to reissue the pass
              </p>
              <p className="mt-1 text-xs text-th-faint">
                Order {order.order_id} (a real order, kind RESALE) · the reserve holds the listing for 8:00.
              </p>
            </div>
            <RailPicker market={listing.event.market} slug={listing.event.slug} rail={rail} onRail={setRail} />
            {error && <p className="text-xs text-th-danger-soft">{error.code}: {error.message}</p>}
            <DialogFooter>
              <Button variant="outline" onClick={onClose} className="border-th-line text-th-soft hover:bg-th-surface">Come back later</Button>
              <Button className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold" disabled={busy || !rail} onClick={() => void openPayment()}>
                Open payment <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
              </Button>
            </DialogFooter>
          </div>
        )}

        {phase === "payment" && order && (
          <div className="space-y-4">
            <div className="rounded-xl border border-th-line bg-th-bg p-4">
              <p className="text-sm text-th-soft">
                Paying <span className="font-mono text-th-ink">{fmtMinor(order.total_minor, ccy)}</span> all-in on <span className="font-mono text-th-ink">{order.intent?.rail}</span>.
              </p>
              <p className="mt-1 text-xs text-th-faint">The capture rides the same signed-webhook wall as every primary order — on confirm, the pass reissues to you with a fresh rotating code.</p>
              <Progress value={40} className="h-1.5 mt-3 bg-th-deep" />
            </div>
            {error && <p className="text-xs text-th-danger-soft">{error.code}: {error.message}</p>}
            <DialogFooter className="flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void sandboxPay("delayed")} className="border-th-line text-th-soft hover:bg-th-surface">
                Simulate delayed mobile money
              </Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void sandboxPay("decline")} className="border-th-danger/50 text-th-danger hover:bg-th-danger/10">
                Simulate decline
              </Button>
              <Button size="sm" className="bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold" disabled={busy} onClick={() => void sandboxPay("approve")}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Approve payment
              </Button>
            </DialogFooter>
          </div>
        )}

        {phase === "done" && order && (
          <div className="space-y-4">
            <div className="rounded-xl border border-th-ok/40 bg-th-bg p-4 text-sm">
              <p className="text-th-ok font-semibold flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" aria-hidden /> Sale complete — ledger-exact</p>
              <ul className="mt-2 space-y-1 text-xs text-th-soft list-disc list-inside">
                <li>The seller&apos;s pass moved to TRANSFERRED — its rotating code is dead (fail-closed at the gate)</li>
                <li>A fresh pass reissued to YOU: new rotating code, transfer chain {listing.chain_count + 1}</li>
                <li>The seller is credited their proceeds exactly (ask − 5% resale fee) on the Resale.SellerPayable ledger account</li>
              </ul>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose} className="border-th-line text-th-soft hover:bg-th-surface">Browse more</Button>
              <Button className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold" onClick={onViewPasses}>
                View my passes <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RailPicker({ market, slug, rail, onRail }: { market: MarketCode; slug: string; rail: string | null; onRail: (r: string) => void }) {
  const [rails, setRails] = useState<{ id: string; label: string; method: string }[]>([]);
  useEffect(() => {
    let cancelled = false;
    engineFetch<{ rails: { id: string; label: string; method: string }[] }>(`/api/events/${slug}`)
      .then((d) => { if (!cancelled) setRails(d.rails); })
      .catch(() => { if (!cancelled) setRails([]); });
    return () => { cancelled = true; };
  }, [slug]);
  return (
    <div className="rounded-xl border border-th-line bg-th-bg p-4">
      <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Payment rails for {MARKET_LABELS[market]} — Rule R2</p>
      <div className="grid gap-2">
        {rails.map((r) => (
          <button
            key={r.id}
            onClick={() => onRail(r.id)}
            className={`text-left rounded-lg border px-3 py-2.5 text-sm transition-colors ${
              rail === r.id ? "border-th-gold-fill bg-th-gold-fill/10 text-th-ink" : "border-th-line text-th-soft hover:border-th-gold-fill/50"
            }`}
          >
            <span className="font-medium">{r.label}</span>
            <span className="ml-2 text-xs text-th-faint">{r.method}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- the sell flow (list one held pass) ---------------- */

export function SellPassDialog({
  rightId,
  eventTitle,
  tierName,
  faceMinor,
  ccy,
  onClose,
  onListed,
}: {
  rightId: string;
  eventTitle: string;
  tierName: string;
  faceMinor: number;
  ccy: string;
  onClose: () => void;
  onListed: () => void;
}) {
  const [ask, setAsk] = useState((faceMinor / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  const list = async () => {
    setBusy(true);
    setError(null);
    try {
      const askMinor = Math.round(parseFloat(ask || "0") * 100);
      await engineFetch("/api/resale/list", {
        method: "POST",
        body: { right_id: rightId, ask_minor: askMinor, device_token: deviceToken() },
      });
      onListed();
      onClose();
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md border-th-line bg-th-sunken text-th-ink">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-outfit">
            <HandCoins className="h-5 w-5 text-th-gold" aria-hidden /> Sell on resale
          </DialogTitle>
          <DialogDescription className="text-th-muted">
            {eventTitle} · {tierName}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3">
            <div>
              <label htmlFor="ask-price" className="text-[11px] uppercase tracking-wider text-th-faint">Your asking price ({ccy})</label>
              <Input
                id="ask-price"
                value={ask}
                onChange={(e) => setAsk(e.target.value)}
                inputMode="decimal"
                className="mt-1.5 bg-th-deep border-th-line text-th-ink font-mono"
              />
            </div>
            <p className="text-xs text-th-soft">
              Face value {fmtMinor(faceMinor, ccy)} — the cap. You may ask less (sell at a discount), never more: <span className="text-th-ink font-medium">recover, never profit</span>.
            </p>
            <p className="text-[11px] text-th-faint">
              A 5% resale fee is deducted from your proceeds when the pass sells. While listed, your pass cannot admit at the gate (fail-closed — a live code and an open sale cannot coexist); cancel any time and it re-admits.
            </p>
          </div>
          {error && <p className="text-xs text-th-danger-soft">{error.code}: {error.message}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} className="border-th-line text-th-soft hover:bg-th-surface">Not now</Button>
          <Button className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold" disabled={busy || !ask} onClick={() => void list()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Tag className="h-4 w-4 mr-1.5" aria-hidden />}
            List at {fmtMinor(Math.round(parseFloat(ask || "0") * 100), ccy)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- the marketplace ---------------- */

export function ResaleMarket({ onViewPasses }: { onViewPasses: () => void }) {
  const [listings, setListings] = useState<ResaleListing[] | null>(null);
  const [mine, setMine] = useState<ResaleListing[]>([]);
  const [metrics, setMetrics] = useState<ResaleMetrics | null>(null);
  const [marketFilter, setMarketFilter] = useState<MarketCode | "">("");
  const [buying, setBuying] = useState<ResaleListing | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [feed, myList, m] = await Promise.all([
        engineFetch<{ listings: ResaleListing[] }>("/api/resale/listings"),
        engineFetch<{ listings: ResaleListing[] }>("/api/resale/my-listings"),
        engineFetch<ResaleMetrics>("/api/resale/metrics"),
      ]);
      setListings(feed.listings);
      setMine(myList.listings);
      setMetrics(m);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load the marketplace");
      setListings([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const cancelListing = async (listingId: string) => {
    setCancelling(listingId);
    try {
      await engineFetch(`/api/resale/listings/${listingId}/cancel`, {
        method: "POST",
        body: { reason: "seller delisted from the marketplace" },
      });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cancel failed");
    } finally {
      setCancelling(null);
    }
  };

  const shown = (listings ?? []).filter((l) => !marketFilter || l.event.market === marketFilter);
  const openMine = mine.filter((l) => l.state === "LISTED" || l.state === "RESERVED");

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* header + policy */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-outfit text-2xl sm:text-3xl font-bold flex items-center gap-2.5">
            <Repeat className="h-7 w-7 text-th-gold" aria-hidden /> Resale marketplace
          </h1>
          <p className="text-sm text-th-muted mt-1">
            Fan-to-fan, capped at face value — the honest secondary market. Every sale rides the same rails, the same ledger, the same rotating passes.
          </p>
        </div>
        {metrics && (
          <div className="flex gap-4 text-xs text-th-faint font-mono">
            <span className="flex items-center gap-1.5"><Tag className="h-3.5 w-3.5 text-th-gold" aria-hidden /> cap {metrics.policy.cap_bps / 100}% of face</span>
            <span className="flex items-center gap-1.5"><Minus className="h-3.5 w-3.5 text-th-gold" aria-hidden /> {metrics.policy.resale_fee_bps / 100}% seller fee</span>
            <span className="flex items-center gap-1.5"><TrendingDown className="h-3.5 w-3.5 text-th-ok" aria-hidden /> {metrics.sold_count} sold</span>
          </div>
        )}
      </div>

      {error && (
        <Card className="border-th-danger/40 bg-th-surface">
          <CardContent className="p-4 text-sm text-th-danger-soft">{error}</CardContent>
        </Card>
      )}

      {/* R7: the seller surface joins the marketplace as a sibling tab — the
       * feed, reserve and buy flow below are untouched (regression-first) */}
      <Tabs defaultValue="market" className="gap-4">
        <TabsList className="h-11 w-fit rounded-xl border border-th-line bg-th-sunken p-1">
          <TabsTrigger
            value="market"
            className="h-9 rounded-lg gap-1.5 px-4 font-semibold text-th-soft data-[state=active]:bg-th-bg data-[state=active]:text-th-ink data-[state=active]:shadow-none"
          >
            <Repeat className="h-4 w-4" aria-hidden /> Marketplace
          </TabsTrigger>
          <TabsTrigger
            value="sell"
            className="h-9 rounded-lg gap-1.5 px-4 font-semibold text-th-soft data-[state=active]:bg-th-bg data-[state=active]:text-th-ink data-[state=active]:shadow-none"
          >
            <HandCoins className="h-4 w-4" aria-hidden /> Sell
          </TabsTrigger>
        </TabsList>

        <TabsContent value="market" className="space-y-6 outline-none">
      {/* your open listings */}
      {openMine.length > 0 && (
        <section aria-label="Your open listings" className="rounded-2xl border border-th-line bg-th-surface p-4">
          <p className="text-[11px] uppercase tracking-wider text-th-eyebrow mb-3">Your open listings</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {openMine.map((l) => (
              <div key={l.listing_id} className="rounded-xl border border-th-line bg-th-bg px-3 py-2.5 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <p className="text-th-ink truncate">{l.event.title}</p>
                  <p className="text-xs text-th-faint font-mono">
                    ask {fmtMinor(l.ask_minor, l.event.currency)} · {l.state}
                    {l.state === "LISTED" && <span className="text-th-ghost"> · your pass is off at the gate while listed</span>}
                  </p>
                </div>
                {l.state === "LISTED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cancelling === l.listing_id}
                    onClick={() => void cancelListing(l.listing_id)}
                    className="border-th-line text-th-soft hover:bg-th-gold-fill/10 shrink-0"
                  >
                    {cancelling === l.listing_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Delist
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* market filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Market filter">
        {MARKET_FILTERS.map((f) => (
          <button
            key={f.id || "all"}
            role="tab"
            aria-selected={marketFilter === f.id}
            onClick={() => setMarketFilter(f.id)}
            className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-colors ${
              marketFilter === f.id ? "border-th-gold-fill bg-th-gold-fill/10 text-th-ink font-semibold" : "text-th-soft hover:text-th-ink hover:bg-th-surface border border-th-line"
            }`}
          >
            {f.id ? `${f.label} · ${MARKET_LABELS[f.id]}` : "All markets"}
          </button>
        ))}
      </div>

      {/* the feed */}
      {listings === null ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-10 flex items-center justify-center text-th-faint">
          <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading the marketplace…
        </div>
      ) : shown.length === 0 ? (
        <div className="text-center rounded-2xl border border-dashed border-th-line p-12">
          <Coins className="h-10 w-10 text-th-ghost mx-auto mb-3" aria-hidden />
          <p className="text-th-soft font-outfit text-lg">No open listings{marketFilter ? ` in ${MARKET_LABELS[marketFilter]}` : ""} right now</p>
          <p className="text-sm text-th-faint mt-1 max-w-md mx-auto">
            Listings appear the moment a fan lists a pass. Holding tickets you can&apos;t use? Open My passes and list them — capped at what you paid.
          </p>
          <Button variant="outline" className="mt-5 border-th-line text-th-soft hover:bg-th-gold-fill/10" onClick={onViewPasses}>
            Go to My passes <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((l, i) => (
            <motion.div
              key={l.listing_id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.04, 0.3) }}
              className="rounded-2xl overflow-hidden border border-th-line bg-th-surface hover:border-th-gold-fill/60 hover:-translate-y-0.5 transition-all duration-200 flex flex-col"
            >
              <div className="th-photo relative aspect-[16/9] overflow-hidden bg-th-deep">
                <img src={l.event.cover} alt={`${l.event.title} — resale listing in ${l.event.city}`} loading="lazy" className="h-full w-full object-cover" />
                <div className="absolute top-2 left-2 flex gap-1.5">
                  <Badge className="bg-th-bg/90 text-th-gold border border-th-gold-fill/50 font-mono">{l.event.market}</Badge>
                  {l.discount_pct > 0 && (
                    <Badge className="bg-th-bg/90 text-th-ok border border-th-ok/50">−{l.discount_pct}%</Badge>
                  )}
                  {l.mine && <Badge className="bg-th-ink text-th-bg font-semibold">Yours</Badge>}
                </div>
              </div>
              <div className="p-4 flex-1 flex flex-col gap-2">
                <div>
                  <p className="font-outfit font-semibold text-th-ink leading-tight">{l.event.title}</p>
                  <p className="text-xs text-th-faint">{l.event.city} · {l.tier.name}</p>
                </div>
                <div className="flex items-baseline justify-between mt-auto pt-1">
                  <div>
                    <p className="font-outfit font-bold text-xl text-th-ink tabular-nums">
                      {fmtMinor(l.ask_minor, l.event.currency)}
                      <span className="ml-1.5 text-xs font-normal text-th-ghost line-through">{fmtMinor(l.face_minor, l.event.currency)}</span>
                    </p>
                    <p className="text-[11px] text-th-faint font-mono">
                      all-in from {fmtMinor(l.from_price?.total_minor ?? null, l.event.currency)}
                    </p>
                  </div>
                  <div className="text-right text-[11px] text-th-ghost font-mono">
                    <p className="flex items-center gap-1 justify-end"><Users className="h-3 w-3" aria-hidden /> {l.seller_label}</p>
                    <p>chain {l.chain_count}</p>
                  </div>
                </div>
                <Button
                  className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
                  onClick={() => setBuying(l)}
                >
                  Buy on resale
                </Button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* the honest footer strip: how the marketplace pays out */}
      {metrics && (
        <p className="text-[11px] text-th-ghost font-mono text-center">
          {metrics.listings.listed} live · {metrics.listings.sold} sold · seller payables accrued {fmtMinor(metrics.seller_payables_minor, "USD")}-equivalent · drill-verified: over-cap refused, revoked refused, reissue ledger-exact (P2R1)
        </p>
      )}
        </TabsContent>

        <TabsContent value="sell" className="outline-none">
          <SellerDashboard onViewPasses={onViewPasses} />
        </TabsContent>
      </Tabs>

      {buying && (
        <BuyDialog
          listing={buying}
          onClose={() => { setBuying(null); void refresh(); }}
          onViewPasses={onViewPasses}
          onSold={() => void refresh()}
        />
      )}
    </div>
  );
}
