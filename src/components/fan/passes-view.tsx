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
  Armchair, ArrowUpRight, Clock, HandCoins, Loader2, QrCode as QrIcon, RefreshCcw, Send, Tag, Ticket, WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { SellPassDialog } from "@/components/resale/resale-market";
import { WalletDialog } from "@/components/fan/wallet-dialog";
import { EngineError, fmtMinor, type DisplayPass, type OrderView, type ResaleListing } from "@/lib/engine";
import { fanFetch } from "@/lib/fan-auth";

/* ---- R4 (fact E18): outgoing transfers of this fan — the pass badge state ---- */

export interface MyTransfer {
  claim_code: string;
  right_id: string;
  state: "OPEN" | "CLAIMED" | "EXPIRED";
  event: { slug: string; title: string; city: string | null; starts_at: string } | null;
  to_phone_bound: boolean;
  expires_at: string | null;
  created_at: string;
  claimed_at: string | null;
  mine: boolean;
}

const TRANSFER_BADGE: Record<MyTransfer["state"], { label: string; className: string }> = {
  OPEN: { label: "TRANSFER PENDING", className: "border-th-warn/60 text-th-warn" },
  CLAIMED: { label: "TRANSFERRED", className: "border-th-ok/60 text-th-ok" },
  EXPIRED: { label: "TRANSFER EXPIRED", className: "border-th-line text-th-muted" },
};

function PassCard({
  pass,
  event,
  listing,
  transfer,
  onSell,
  onCancelListing,
  onAddWallet,
  onTransfer,
  cancelling,
}: {
  pass: DisplayPass;
  event: OrderView["event"];
  listing?: ResaleListing;
  transfer?: MyTransfer;
  onSell?: (tierId: string) => void;
  onCancelListing?: (listing: ResaleListing) => void;
  onAddWallet?: (pass: DisplayPass, eventTitle: string) => void;
  onTransfer?: (rightId: string, eventTitle: string) => void;
  cancelling?: string | null;
}) {
  const [display, setDisplay] = useState<DisplayPass>(pass);
  const [qr, setQr] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(pass.window_remaining);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fanFetch<DisplayPass>(`/api/passes/${pass.right_id}/display`);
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
        <div className="flex flex-col items-end gap-1">
          <Badge
            variant="outline"
            className={
              transfer?.state === "OPEN"
                ? "border-th-warn/60 text-th-warn"
                : display.status === "ACTIVE"
                  ? "border-th-ok/60 text-th-ok"
                  : "border-th-danger/60 text-th-danger"
            }
          >
            {/* R4: a pending transfer fail-closes the pass engine-side (REVOKED
             * while the hand-off is open — same posture as a resale listing);
             * the honest badge here is the transfer state, not the raw status */}
            {transfer?.state === "OPEN" ? "TRANSFER PENDING" : display.status}
          </Badge>
          {transfer && transfer.state !== "OPEN" && (
            <Badge variant="outline" className={`font-mono ${TRANSFER_BADGE[transfer.state].className}`}>
              {TRANSFER_BADGE[transfer.state].label}
            </Badge>
          )}
        </div>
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
            {/* R4 (fact E18): transfer to another fan — a claim code the
             *              recipient redeems at /?claim=CODE. Hidden while a
             *              transfer is already open (the pass is fail-closed
             *              until claimed or expired) and while listed. */}
            {display.status === "ACTIVE" && !transfer && !listing && onTransfer && (
              <Button
                size="sm"
                variant="outline"
                className="border-th-gold-fill/50 text-th-gold hover:bg-th-gold-fill/10"
                onClick={() => onTransfer(pass.right_id, event.title)}
                title="Generate a claim link — the recipient claims the pass at /?claim=CODE"
              >
                <Send className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Transfer
              </Button>
            )}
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
  // R4 (fact E18): the fan's outgoing transfers (badge state per pass) + the
  // transfer dialog target
  const [myTransfers, setMyTransfers] = useState<MyTransfer[]>([]);
  const [transferring, setTransferring] = useState<{ rightId: string; eventTitle: string } | null>(null);

  const loadListings = useCallback(async () => {
    try {
      const mine = await fanFetch<{ listings: ResaleListing[] }>("/api/resale/my-listings");
      setMyListings(mine.listings);
    } catch {
      setMyListings([]);
    }
  }, []);

  const loadTransfers = useCallback(async () => {
    try {
      const mine = await fanFetch<{ outgoing: MyTransfer[]; incoming: MyTransfer[] }>("/api/transfers");
      setMyTransfers(mine.outgoing);
    } catch {
      setMyTransfers([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fanFetch<{ orders: OrderView[]; summary?: { own_total: number; truncated: boolean } }>("/api/orders");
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
    void loadTransfers();
    return () => { cancelled = true; };
  }, [refreshKey, loadListings, loadTransfers]);

  const openSell = useCallback(async (rightId: string, event: OrderView["event"], tierId: string) => {
    // face value from the event's tiers (the cap the seller may not exceed)
    try {
      const detail = await fanFetch<{ title: string; tiers: { id: string; name: string; price_minor: number }[] }>(`/api/events/${event.slug}`);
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
      await fanFetch(`/api/resale/listings/${listing.listing_id}/cancel`, {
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
              transfer={myTransfers.find((t) => t.right_id === p.right_id)}
              onSell={(tierId) => void openSell(p.right_id, order.event, tierId)}
              onCancelListing={(l) => void cancelListing(l)}
              onAddWallet={(pass, eventTitle) => setWallet({ pass, eventTitle })}
              onTransfer={(rightId, eventTitle) => setTransferring({ rightId, eventTitle })}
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

      {transferring && (
        <TransferDialog
          rightId={transferring.rightId}
          eventTitle={transferring.eventTitle}
          onClose={() => setTransferring(null)}
          onTransferred={() => {
            void loadTransfers();
            // the pass itself fail-closes while the hand-off is open — refresh
            // the pass codes so the card shows the honest transfer-pending state
            setOrders((rows) => (rows ? [...rows] : rows));
          }}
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
  transfer,
  onSell,
  onCancelListing,
  onAddWallet,
  onTransfer,
  cancelling,
}: {
  rightId: string;
  event: OrderView["event"];
  listing?: ResaleListing;
  transfer?: MyTransfer;
  onSell?: (tierId: string) => void;
  onCancelListing?: (listing: ResaleListing) => void;
  onAddWallet?: (pass: DisplayPass, eventTitle: string) => void;
  onTransfer?: (rightId: string, eventTitle: string) => void;
  cancelling?: string | null;
}) {
  const [pass, setPass] = useState<DisplayPass | null>(null);
  useEffect(() => {
    let cancelled = false;
    fanFetch<DisplayPass>(`/api/passes/${rightId}/display`)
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
  return (
    <PassCard
      pass={pass}
      event={event}
      listing={listing}
      transfer={transfer}
      onSell={onSell}
      onCancelListing={onCancelListing}
      onAddWallet={onAddWallet}
      onTransfer={onTransfer}
      cancelling={cancelling}
    />
  );
}

/* ---------------- R4 (fact E18): the transfer dialog ---------------- */

interface TransferIssuedView {
  claim_code: string;
  claim_url: string;
  expires_at: string;
  right_id: string;
}

/** Generate a transfer claim link for one pass. The engine enforces the full
 * battery (ownership, event.transfer_enabled, ACTIVE pass, not listed); the
 * dialog renders every refusal honestly (e.g. an event with transfers
 * disabled by the organizer) and the issued link + code + expiry on success. */
function TransferDialog({
  rightId,
  eventTitle,
  onClose,
  onTransferred,
}: {
  rightId: string;
  eventTitle: string;
  onClose: () => void;
  onTransferred: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<TransferIssuedView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fanFetch<TransferIssuedView>("/api/transfers", {
        method: "POST",
        body: phone.replace(/\D/g, "").length >= 9 ? { right_id: rightId, to_phone: phone } : { right_id: rightId },
      });
      setIssued(res);
      onTransferred();
    } catch (e) {
      setError(e instanceof EngineError ? e.message : e instanceof Error ? e.message : "Transfer failed — try again.");
    } finally {
      setBusy(false);
    }
  };

  const claimLink = issued ? `${typeof window !== "undefined" ? window.location.origin : ""}${issued.claim_url}` : "";

  return (
    <div
      role="dialog"
      aria-label={`Transfer pass for ${eventTitle}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-th-ink/60 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-md rounded-2xl border border-th-line bg-th-surface p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div>
          <h2 className="font-outfit text-lg font-semibold text-th-ink">Transfer your pass</h2>
          <p className="text-xs text-th-faint mt-1 truncate">{eventTitle}</p>
        </div>

        {!issued ? (
          <>
            <p className="text-sm text-th-muted leading-relaxed">
              Generate a claim link and send it to the fan you&apos;re giving this pass to. While the transfer is
              open your own code stops admitting (fail-closed — the same rule as a resale listing); it re-admits
              if the link expires unclaimed.
            </p>
            <div>
              <label htmlFor="transfer-phone" className="text-xs font-semibold text-th-soft">
                Bind to their phone (optional)
              </label>
              <Input
                id="transfer-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+263 77 100 0001"
                className="mt-1.5 bg-th-bg border-th-line text-th-ink font-mono h-11"
              />
              <p className="mt-1.5 text-[11px] leading-snug text-th-faint">
                With a number, only that recipient can redeem the link (wrong-number claims are refused). Leave it
                blank and any fan holding the link can claim it.
              </p>
            </div>
            {error && (
              <div role="alert" className="rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3 text-sm text-th-danger-soft">
                {error}
              </div>
            )}
            <div className="flex gap-2">
              <Button
                onClick={() => void create()}
                disabled={busy}
                className="flex-1 h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
              >
                {busy ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden /> Creating transfer…</>
                ) : (
                  <><Send className="h-4 w-4 mr-2" aria-hidden /> Generate claim link</>
                )}
              </Button>
              <Button variant="outline" onClick={onClose} className="h-11 border-th-line text-th-soft hover:bg-th-gold-fill/10">
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-xl border border-th-ok/50 bg-th-ok/10 p-4 space-y-2">
              <p className="text-sm font-semibold text-th-ok-soft">Transfer link ready</p>
              <p className="text-[11px] text-th-muted leading-snug">
                Send this to your recipient — they open the link and claim the pass
                {phone.replace(/\D/g, "").length >= 9 ? " with the phone number you bound it to" : ""}.
              </p>
              <div className="flex items-center gap-2 rounded-lg bg-th-bg border border-th-line px-3 py-2">
                <code className="font-mono text-sm text-th-ink flex-1 truncate select-all">{claimLink}</code>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-th-line text-th-soft h-8 px-2.5"
                  onClick={() => {
                    void navigator.clipboard?.writeText(claimLink).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-xs text-th-muted">
                Claim code: <code className="font-mono text-th-ink select-all">{issued.claim_code}</code>
              </p>
              <p className="text-xs text-th-muted">
                Expires: {new Date(issued.expires_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} (24h)
              </p>
            </div>
            <p className="text-[11px] leading-snug text-th-faint">
              Your pass shows TRANSFER PENDING until the recipient claims it (or the link expires and it returns to
              you). Claiming reissues a fresh rotating pass to them — your old code dies at that moment.
            </p>
            <Button onClick={onClose} className="w-full h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold">
              Done
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
