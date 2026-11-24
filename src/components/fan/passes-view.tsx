"use client";

/**
 * My passes — rotating pass QR, offline expiry notice + refresh (view 12/13):
 * "Full offline pass display — the core offline promise." Each paid ticket
 * holds an admission_right whose display code rotates every 30s from a
 * per-holder seed; a cached pass proves admission for minutes, not months.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion } from "framer-motion";
import {
  Armchair, ArrowUpRight, Clock, HandCoins, Loader2, QrCode as QrIcon, RefreshCcw, Tag, Ticket, WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { SellPassDialog } from "@/components/resale/resale-market";
import { WalletDialog } from "@/components/fan/wallet-dialog";
import { engineFetch, fmtMinor, type DisplayPass, type OrderView, type ResaleListing } from "@/lib/engine";

function PassCard({
  pass,
  event,
  listing,
  onSell,
  onCancelListing,
  onAddWallet,
  cancelling,
}: {
  pass: DisplayPass;
  event: OrderView["event"];
  listing?: ResaleListing;
  onSell?: (tierId: string) => void;
  onCancelListing?: (listing: ResaleListing) => void;
  onAddWallet?: (pass: DisplayPass, eventTitle: string) => void;
  cancelling?: string | null;
}) {
  const [display, setDisplay] = useState<DisplayPass>(pass);
  const [qr, setQr] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(pass.window_remaining);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await engineFetch<DisplayPass>(`/api/passes/${pass.right_id}/display`);
      setDisplay(data);
      setRemaining(data.window_remaining);
    } catch {
      // offline: keep showing the cached code — it stays valid for the
      // offline validity window (10 min)
    }
  }, [pass.right_id]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(display.code, {
      margin: 1,
      width: 320,
      color: { dark: "#221A12", light: "#FAF5EC" },
      errorCorrectionLevel: "M",
    }).then((url) => {
      if (!cancelled) setQr(url);
    }).catch(() => {
      if (!cancelled) setQr(null);
    });
    return () => { cancelled = true; };
  }, [display.code]);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          void refresh();
          return 30;
        }
        return r - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [refresh]);

  const offlineLeft = Math.max(
    0,
    Math.floor((new Date(display.offline_expires_at).getTime() - Date.now()) / 1000)
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="th-photo rounded-2xl border border-th-line bg-gradient-to-b from-th-surface to-th-sunken overflow-hidden"
    >
      <div className="p-4 flex items-center justify-between border-b border-dashed border-th-line">
        <div className="flex items-center gap-3">
            <img src={event.cover} alt="" className="h-10 w-16 object-cover rounded-md" />
          <div>
            <p className="font-outfit font-semibold text-th-ink leading-tight">{event.title}</p>
            <p className="text-xs text-th-faint">{event.city}</p>
          </div>
        </div>
        <Badge
          variant="outline"
          className={
            display.status === "ACTIVE"
              ? "border-th-ok/60 text-th-ok"
              : "border-th-danger/60 text-th-danger"
          }
        >
          {display.status}
        </Badge>
      </div>

      <div className="p-5 flex flex-col sm:flex-row items-center gap-5">
        <div className="relative shrink-0 rounded-xl bg-th-ink p-2.5">
          {qr ? (
             
            <img src={qr} alt={`Rotating admission QR code ${display.code}`} className="w-40 h-40" />
          ) : (
            <div className="w-40 h-40 flex items-center justify-center text-th-on-gold">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            </div>
          )}
          <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-th-bg border border-th-gold-fill/50 rounded-full px-3 py-0.5 text-[11px] font-mono text-th-gold">
            {display.code}
          </div>
        </div>

        <div className="flex-1 w-full">
          <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Rotating admission code</p>
          <div className="mb-3">
            <div className="flex justify-between text-xs text-th-soft mb-1">
              <span>Next rotation</span>
              <span className="font-mono">{remaining}s</span>
            </div>
            <Progress value={(remaining / 30) * 100} className="h-1.5 bg-th-bg" />
          </div>
          <div className="rounded-lg border border-th-line bg-th-bg p-3 text-xs text-th-muted space-y-1.5">
            <p className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-th-gold" aria-hidden />
              Offline validity: {Math.floor(offlineLeft / 60)}m {offlineLeft % 60}s — a cached pass proves admission for minutes, not months (view 13)
            </p>
            <p className="flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5 text-th-gold" aria-hidden />
              Fully readable with no network — the core offline promise
            </p>
            <p className="flex items-center gap-1.5">
              <Ticket className="h-3.5 w-3.5 text-th-gold" aria-hidden />
              {display.holder_label} · {display.tier_id.replace(/^tier_/, "").replace(/_/g, " ")}
            </p>
            {display.seat_label && (
              <p className="flex items-center gap-1.5">
                <Armchair className="h-3.5 w-3.5 text-th-gold" aria-hidden />
                <span className="font-mono">{display.seat_label}</span>
              </p>
            )}
          </div>
          <div className="mt-3 flex gap-2 flex-wrap">
            <Button
              size="sm"
              variant="outline"
              className="border-th-line text-th-soft hover:bg-th-gold-fill/10"
              onClick={() => void refresh()}
            >
              <RefreshCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Refresh code
            </Button>
            {/* Floor row 30 (V6 memo §3): the wallet generators are LIVE — a
 *              signed .pkpass + an ES256 save-to-wallet link, generated from
 *              this pass's live code/seat. Non-ACTIVE passes hide it (the
 *              engine refuses them fail-closed anyway). */}
            {display.status === "ACTIVE" && onAddWallet && (
              <Button
                size="sm"
                variant="outline"
                className="border-th-gold-fill/50 text-th-gold hover:bg-th-gold-fill/10"
                onClick={() => onAddWallet(display, event.title)}
                title="Server-generated .pkpass + Save-to-Google-Wallet link — web-first, no store app needed"
              >
                <ArrowUpRight className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Add to wallet
              </Button>
            )}
            {/* P2-S2: the resale surface — a listed pass shows its listing state
 *              (fail-closed while on the market); an unlisted ACTIVE pass can
 *              list at ≤ face (the anti-scalper cap) */}
            {listing && (listing.state === "LISTED" || listing.state === "RESERVED") ? (
              <>
                <Badge variant="outline" className="border-th-gold-fill/50 text-th-ink font-mono self-center">
                  <Tag className="h-3 w-3 mr-1" aria-hidden />
                  {listing.state === "LISTED" ? `Listed — ${fmtMinor(listing.ask_minor, event.currency)}` : "Reserved — buyer paying"}
                </Badge>
                {listing.state === "LISTED" && onCancelListing && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cancelling === listing.listing_id}
                    className="border-th-line text-th-soft hover:bg-th-gold-fill/10"
                    onClick={() => onCancelListing(listing)}
                  >
                    Delist (pass re-admits)
                  </Button>
                )}
              </>
            ) : display.status === "ACTIVE" && onSell ? (
              <Button
                size="sm"
                variant="outline"
                className="border-th-gold-fill/50 text-th-gold hover:bg-th-gold-fill/10"
                onClick={() => onSell(display.tier_id)}
                title="Capped at face value — recover, never profit"
              >
                <HandCoins className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Sell on resale
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function PassesView({ refreshKey }: { refreshKey: number }) {
  const [orders, setOrders] = useState<OrderView[] | null>(null);
  const [summary, setSummary] = useState<{ own_total: number; truncated: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // P2-S2: the fan's own resale listings (state per pass — LISTED shows on
  // the card; delisting re-admits the pass)
  const [myListings, setMyListings] = useState<ResaleListing[]>([]);
  const [selling, setSelling] = useState<{ rightId: string; eventTitle: string; tierName: string; faceMinor: number; ccy: string } | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  // Floor row 30: the wallet-pass dialog target (live .pkpass + save link)
  const [wallet, setWallet] = useState<{ pass: DisplayPass; eventTitle: string } | null>(null);

  const loadListings = useCallback(async () => {
    try {
      const mine = await engineFetch<{ listings: ResaleListing[] }>("/api/resale/my-listings");
      setMyListings(mine.listings);
    } catch {
      setMyListings([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await engineFetch<{ orders: OrderView[]; summary?: { own_total: number; truncated: boolean } }>("/api/orders");
        if (!cancelled) {
          setOrders(data.orders);
          setSummary(data.summary ?? null);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load passes");
          setOrders([]);
        }
      }
    })();
    void loadListings();
    return () => { cancelled = true; };
  }, [refreshKey, loadListings]);

  const openSell = useCallback(async (rightId: string, event: OrderView["event"], tierId: string) => {
    // face value from the event's tiers (the cap the seller may not exceed)
    try {
      const detail = await engineFetch<{ title: string; tiers: { id: string; name: string; price_minor: number }[] }>(`/api/events/${event.slug}`);
      const tier = detail.tiers.find((t) => t.id === tierId);
      if (!tier) return;
      setSelling({ rightId, eventTitle: detail.title, tierName: tier.name, faceMinor: tier.price_minor, ccy: event.currency });
    } catch {
      /* the dialog surfaces engine refusals; a fetch failure here is a no-op */
    }
  }, []);

  const cancelListing = useCallback(async (listing: ResaleListing) => {
    setCancelling(listing.listing_id);
    try {
      await engineFetch(`/api/resale/listings/${listing.listing_id}/cancel`, {
        method: "POST",
        body: { reason: "seller delisted from My passes" },
      });
      await loadListings();
    } finally {
      setCancelling(null);
    }
  }, [loadListings]);

  if (orders === null) {
    return (
      <div className="rounded-2xl border border-th-line bg-th-surface p-10 flex items-center justify-center text-th-faint">
        <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading your passes…
      </div>
    );
  }

  const paid = orders.filter((o) => o.state === "PAID_ISSUED");
  const other = orders.filter((o) => o.state !== "PAID_ISSUED" && o.state !== "EXPIRED");

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {error && (
        <Card className="border-th-danger/40 bg-th-surface">
          <CardContent className="p-4 text-sm text-th-danger-soft">{error}</CardContent>
        </Card>
      )}

      {summary?.truncated && (
        <p className="text-xs text-th-faint font-mono text-center">
          Showing your 30 most recent orders ({summary.own_total.toLocaleString()} in full history)
        </p>
      )}

      {paid.length === 0 && !error && (
        <div className="text-center rounded-2xl border border-dashed border-th-line p-12">
          <QrIcon className="h-10 w-10 text-th-ghost mx-auto mb-3" aria-hidden />
          <p className="text-th-soft font-outfit text-lg">No passes yet</p>
          <p className="text-sm text-th-faint mt-1">
            Buy a ticket from Discover — your rotating pass appears here instantly after the ledger commits.
          </p>
        </div>
      )}

      {paid.map((order) => (
        <div key={order.order_id} className="space-y-3">
          {order.passes.map((p) => (
            <PassCardLoader
              key={p.right_id}
              rightId={p.right_id}
              event={order.event}
              listing={myListings.find((l) => l.right_id === p.right_id)}
              onSell={(tierId) => void openSell(p.right_id, order.event, tierId)}
              onCancelListing={(l) => void cancelListing(l)}
              onAddWallet={(pass, eventTitle) => setWallet({ pass, eventTitle })}
              cancelling={cancelling}
            />
          ))}
          <div className="flex justify-between items-center text-xs text-th-ghost font-mono px-1">
            <span>{order.order_id} · {order.correlation_id}</span>
            <span>{fmtMinor(order.total_minor, order.event.currency)} all-in · {order.updated_at.slice(0, 10)}</span>
          </div>
        </div>
      ))}

      {other.length > 0 && (
        <div>
          <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Other orders</p>
          <div className="space-y-2">
            {other.map((o) => (
              <div key={o.order_id} className="rounded-xl border border-th-line bg-th-surface px-4 py-3 flex items-center justify-between text-sm">
                <span className="text-th-soft">{o.event.title}</span>
                <Badge variant="outline" className={`font-mono ${
                  o.state === "REVERSED"
                    ? "border-th-danger/50 text-th-danger"
                    : o.state === "HELD" || o.state === "PAYMENT_PENDING"
                      ? "border-th-warn/50 text-th-warn"
                      : "border-th-line bg-th-sunken text-th-muted"
                }`}>{o.state}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {selling && (
        <SellPassDialog
          rightId={selling.rightId}
          eventTitle={selling.eventTitle}
          tierName={selling.tierName}
          faceMinor={selling.faceMinor}
          ccy={selling.ccy}
          onClose={() => setSelling(null)}
          onListed={() => void loadListings()}
        />
      )}

      {wallet && (
        <WalletDialog
          pass={wallet.pass}
          eventTitle={wallet.eventTitle}
          open
          onOpenChange={(o) => { if (!o) setWallet(null); }}
        />
      )}
    </div>
  );
}

function PassCardLoader({
  rightId,
  event,
  listing,
  onSell,
  onCancelListing,
  onAddWallet,
  cancelling,
}: {
  rightId: string;
  event: OrderView["event"];
  listing?: ResaleListing;
  onSell?: (tierId: string) => void;
  onCancelListing?: (listing: ResaleListing) => void;
  onAddWallet?: (pass: DisplayPass, eventTitle: string) => void;
  cancelling?: string | null;
}) {
  const [pass, setPass] = useState<DisplayPass | null>(null);
  useEffect(() => {
    let cancelled = false;
    engineFetch<DisplayPass>(`/api/passes/${rightId}/display`)
      .then((d) => { if (!cancelled) setPass(d); })
      .catch(() => { if (!cancelled) setPass(null); });
    return () => { cancelled = true; };
  }, [rightId]);

  if (!pass) {
    return (
      <div className="rounded-2xl border border-th-line bg-th-surface p-8 text-center text-th-faint">
        <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden /> Loading pass…
      </div>
    );
  }
  return <PassCard pass={pass} event={event} listing={listing} onSell={onSell} onCancelListing={onCancelListing} onAddWallet={onAddWallet} cancelling={cancelling} />;
}
