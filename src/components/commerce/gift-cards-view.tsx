"use client";

/**
 * R5 GiftCardsView (agent A4) — gift cards on a REAL liability model (fact
 * E15). Every number on this surface comes from the engine's liability
 * ledger: issuing funds a sandbox payment + grows GiftCard.Liability;
 * redemption is an atomic guarded decrement that can never go below zero.
 * SANDBOX-labeled throughout (D-R4: no external transactions — no real
 * money moves). Refusals render with the engine's named error codes.
 */
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, BadgeCheck, CalendarClock, CheckCircle2, CreditCard, Eye, EyeOff,
  Gift, Loader2, Lock, Search, ShieldCheck, Wallet,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EngineError, engineFetch, fmtMinor, fmtDate, type EventSummary } from "@/lib/engine";
import { fanFetch, getFanSession, type FanSession } from "@/lib/fan-auth";
import type { ViewProps } from "@/lib/views";

/* ---------------- engine shapes ---------------- */

interface GiftCardView {
  id: string;
  code: string;
  state: "ACTIVE" | "REDEEMED" | "EXPIRED";
  initial_minor: number;
  balance_minor: number;
  ccy: string;
  recipient_label: string | null;
  event: { id: string; slug: string; title: string; cover: string } | null;
  issued_at: string;
  expires_at: string;
}

interface BalanceCheckResult {
  code: string;
  holder_label: string;
  balance_minor: number;
  ccy: string;
  state: "ACTIVE" | "REDEEMED" | "EXPIRED";
  expires_at: string;
  event: { id: string; slug: string; title: string } | null;
}

const PRESETS = [1_000, 2_500, 5_000, 10_000]; // $10 / $25 / $50 / $100 (USD minor)

const SANDBOX_NOTE =
  "Sandbox mode — no real money moves. Card value is engine-tracked liability for the demo; production issuance rides the verified-capture wall.";

function stateChip(state: GiftCardView["state"], expiresAt: string) {
  const daysLeft = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  if (state === "REDEEMED") return <Badge className="border-th-line bg-th-sunken text-th-muted">Fully redeemed</Badge>;
  if (state === "EXPIRED") return <Badge className="border-th-danger/40 bg-th-danger/10 text-th-danger-soft">Expired</Badge>;
  if (daysLeft <= 14) return <Badge className="border-th-warn/40 bg-th-warn/10 text-th-warn-soft">Expiring in {daysLeft}d</Badge>;
  return <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">Active</Badge>;
}

function ErrorBanner({ error }: { error: { code: string; message: string } }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3 text-sm text-th-danger-soft">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>
        <span className="font-semibold">{error.code}</span> — {error.message}
      </span>
    </div>
  );
}

export function GiftCardsView({ navigate }: ViewProps) {
  const [session, setSession] = useState<FanSession | null>(null);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [cards, setCards] = useState<GiftCardView[]>([]);
  const [cardsBusy, setCardsBusy] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  // buy form
  const [amount, setAmount] = useState<number>(2_500);
  const [customAmount, setCustomAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [eventId, setEventId] = useState<string>("");
  const [buyBusy, setBuyBusy] = useState(false);
  const [bought, setBought] = useState<GiftCardView | null>(null);
  const [buyError, setBuyError] = useState<{ code: string; message: string } | null>(null);

  // balance check (public)
  const [checkCode, setCheckCode] = useState("");
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkResult, setCheckResult] = useState<BalanceCheckResult | null>(null);
  const [checkError, setCheckError] = useState<{ code: string; message: string } | null>(null);

  // redeem
  const [redeemCode, setRedeemCode] = useState("");
  const [redeemAmount, setRedeemAmount] = useState("");
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemResult, setRedeemResult] = useState<{ balance_minor: number; ccy: string; redeemed_minor: number } | null>(null);
  const [redeemError, setRedeemError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    setSession(getFanSession());
    let cancelled = false;
    void engineFetch<{ events: EventSummary[] }>("/api/events")
      .then((d) => {
        if (!cancelled) setEvents(d.events.filter((e) => e.status === "ON_SALE").slice(0, 12));
      })
      .catch(() => {
        /* the form works without the branded list */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshCards = useCallback(async () => {
    if (!getFanSession()) return;
    setCardsBusy(true);
    try {
      const d = await fanFetch<{ cards: GiftCardView[] }>("/api/giftcards/mine");
      setCards(d.cards);
    } catch {
      setCards([]);
    } finally {
      setCardsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (session) void refreshCards();
  }, [session, refreshCards]);

  const buyAmount = customAmount ? Math.round(parseFloat(customAmount || "0") * 100) : amount;

  const buy = async () => {
    setBuyError(null);
    setBought(null);
    if (!getFanSession()) {
      setBuyError({ code: "SIGN_IN_REQUIRED", message: "sign in to buy a gift card" });
      return;
    }
    if (!Number.isFinite(buyAmount) || buyAmount < 500 || buyAmount > 50_000) {
      setBuyError({ code: "AMOUNT_INVALID", message: "choose a card value between $5.00 and $500.00" });
      return;
    }
    setBuyBusy(true);
    try {
      const d = await fanFetch<{ card: GiftCardView; receipt: string }>("/api/giftcards/issue", {
        method: "POST",
        body: {
          amount_minor: buyAmount,
          ccy: "USD",
          recipient_label: recipient.trim() || undefined,
          event_id: eventId || undefined,
        },
      });
      setBought(d.card);
      setCustomAmount("");
      void refreshCards();
    } catch (e) {
      if (e instanceof EngineError) setBuyError({ code: e.code, message: e.message });
      else setBuyError({ code: "UNKNOWN", message: "buy failed — try again" });
    } finally {
      setBuyBusy(false);
    }
  };

  const checkBalance = async () => {
    setCheckError(null);
    setCheckResult(null);
    if (!checkCode.trim()) {
      setCheckError({ code: "CODE_REQUIRED", message: "enter a card code" });
      return;
    }
    setCheckBusy(true);
    try {
      const d = await engineFetch<BalanceCheckResult>(`/api/giftcards/balance?code=${encodeURIComponent(checkCode.trim())}`);
      setCheckResult(d);
    } catch (e) {
      if (e instanceof EngineError) setCheckError({ code: e.code, message: e.message });
      else setCheckError({ code: "UNKNOWN", message: "balance check failed" });
    } finally {
      setCheckBusy(false);
    }
  };

  const redeem = async () => {
    setRedeemError(null);
    setRedeemResult(null);
    if (!getFanSession()) {
      setRedeemError({ code: "SIGN_IN_REQUIRED", message: "sign in to redeem a card" });
      return;
    }
    const cents = Math.round(parseFloat(redeemAmount || "0") * 100);
    if (!redeemCode.trim() || !Number.isFinite(cents) || cents <= 0) {
      setRedeemError({ code: "AMOUNT_INVALID", message: "enter the card code and a positive amount" });
      return;
    }
    setRedeemBusy(true);
    try {
      const d = await fanFetch<{ card: GiftCardView; redeemed_minor: number }>("/api/giftcards/redeem", {
        method: "POST",
        body: { code: redeemCode.trim(), amount_minor: cents },
      });
      setRedeemResult({ balance_minor: d.card.balance_minor, ccy: d.card.ccy, redeemed_minor: d.redeemed_minor });
      setRedeemCode("");
      setRedeemAmount("");
      void refreshCards();
    } catch (e) {
      if (e instanceof EngineError) setRedeemError({ code: e.code, message: e.message });
      else setRedeemError({ code: "UNKNOWN", message: "redeem failed — try again" });
    } finally {
      setRedeemBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* header */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">Gift cards</p>
          <Badge className="border-th-warn/40 bg-th-warn/10 text-[10px] font-semibold uppercase tracking-wide text-th-warn-soft">
            <ShieldCheck className="mr-1 h-3 w-3" aria-hidden /> Sandbox
          </Badge>
        </div>
        <h1 className="mt-1 font-outfit text-2xl font-bold text-th-ink sm:text-3xl">Give live entertainment</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-th-muted">
          Buy a card, send it to someone, and they spend it on any event — every card is tracked as real liability on
          the platform ledger. {SANDBOX_NOTE}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* buy form */}
        <form
          className="rounded-2xl border border-th-line bg-th-surface p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!buyBusy) void buy();
          }}
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-th-ink">
            <Gift className="h-4 w-4 text-th-gold" aria-hidden /> Buy a gift card
          </h2>
          <div className="mt-4">
            <p className="text-xs font-semibold text-th-soft">Card value</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setAmount(p);
                    setCustomAmount("");
                  }}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-xs font-semibold transition-colors ${
                    amount === p && !customAmount
                      ? "border-th-gold-fill bg-th-gold-fill text-th-on-gold"
                      : "border-th-line bg-th-sunken text-th-muted hover:text-th-ink"
                  }`}
                >
                  {fmtMinor(p, "USD")}
                </button>
              ))}
            </div>
            <div className="mt-3">
              <label htmlFor="gc-custom" className="text-xs font-semibold text-th-soft">
                Custom amount (USD, $5.00 – $500.00)
              </label>
              <Input
                id="gc-custom"
                inputMode="decimal"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="e.g. 75.00"
                className="mt-1.5 h-11 border-th-line bg-th-bg text-th-ink"
              />
            </div>
          </div>
          <div className="mt-4">
            <label htmlFor="gc-recipient" className="text-xs font-semibold text-th-soft">
              Recipient label (optional)
            </label>
            <Input
              id="gc-recipient"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Who is this for? (shown masked publicly)"
              className="mt-1.5 h-11 border-th-line bg-th-bg text-th-ink"
            />
          </div>
          <div className="mt-4">
            <label htmlFor="gc-event" className="text-xs font-semibold text-th-soft">
              Event-branded card (optional)
            </label>
            <select
              id="gc-event"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-th-line bg-th-bg px-3 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-gold-fill"
            >
              <option value="">Any event — generic card</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          </div>
          {session ? (
            <Button
              type="submit"
              disabled={buyBusy}
              className="mt-5 h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong"
            >
              {buyBusy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Issuing card…
                </>
              ) : (
                <>
                  <CreditCard className="mr-2 h-4 w-4" aria-hidden /> Buy {fmtMinor(buyAmount, "USD")} card (sandbox)
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => navigate("account")}
              className="mt-5 h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong"
            >
              <Lock className="mr-2 h-4 w-4" aria-hidden /> Sign in to buy
            </Button>
          )}
          {buyError && (
            <div className="mt-3">
              <ErrorBanner error={buyError} />
              {buyError.code === "SIGN_IN_REQUIRED" && (
                <button onClick={() => navigate("account")} className="mt-2 text-xs font-semibold text-th-gold-text hover:underline">
                  Go to sign in
                </button>
              )}
            </div>
          )}
          {bought && (
            <div className="mt-4 rounded-xl border border-th-ok/40 bg-th-ok/10 p-4">
              <p className="flex items-center gap-2 text-xs font-semibold text-th-ok">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> Card issued — liability recorded
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-semibold tracking-wider text-th-ink">{bought.code}</p>
                  <p className="mt-0.5 text-xs text-th-muted">
                    Value {fmtMinor(bought.initial_minor, bought.ccy)} · expires {fmtDate(bought.expires_at)}
                    {bought.event ? ` · for ${bought.event.title}` : ""}
                  </p>
                </div>
                <p className="text-lg font-bold text-th-ink">{fmtMinor(bought.balance_minor, bought.ccy)}</p>
              </div>
              <p className="mt-2 text-[11px] text-th-faint">
                Receipt {bought.id} — the code above is shown to you as the purchaser; the public balance check only
                ever shows a masked code.
              </p>
            </div>
          )}
        </form>

        <div className="space-y-6">
          {/* balance check — public, like the card networks */}
          <form
            className="rounded-2xl border border-th-line bg-th-surface p-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!checkBusy) void checkBalance();
            }}
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              <Search className="h-4 w-4 text-th-gold" aria-hidden /> Check a balance
            </h2>
            <p className="mt-1 text-xs text-th-muted">Have a code? No account needed — the holder is shown masked.</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="Gift card code"
                value={checkCode}
                onChange={(e) => setCheckCode(e.target.value.toUpperCase())}
                placeholder="THGC-XXXX-XXXX"
                className="h-11 flex-1 border-th-line bg-th-bg font-mono text-sm tracking-wider text-th-ink"
              />
              <Button type="submit" disabled={checkBusy} variant="outline" className="h-11 border-th-line bg-th-sunken text-th-ink hover:bg-th-surface">
                {checkBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Check"}
              </Button>
            </div>
            {checkError && (
              <div className="mt-3">
                <ErrorBanner error={checkError} />
              </div>
            )}
            {checkResult && (
              <div className="mt-3 rounded-xl border border-th-line bg-th-sunken p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm tracking-wider text-th-ink">{checkResult.code}</p>
                    <p className="mt-0.5 text-xs text-th-muted">
                      Holder {checkResult.holder_label}
                      {checkResult.event ? ` · for ${checkResult.event.title}` : ""}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-th-ink">{fmtMinor(checkResult.balance_minor, checkResult.ccy)}</p>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-th-faint">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                  {checkResult.state === "ACTIVE"
                    ? `Valid until ${fmtDate(checkResult.expires_at)}`
                    : checkResult.state === "REDEEMED"
                      ? "Fully redeemed"
                      : "Expired"}
                </p>
              </div>
            )}
          </form>

          {/* redeem */}
          <form
            className="rounded-2xl border border-th-line bg-th-surface p-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!redeemBusy) void redeem();
            }}
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              <Wallet className="h-4 w-4 text-th-gold" aria-hidden /> Redeem a card
            </h2>
            <p className="mt-1 text-xs text-th-muted">
              Spend card value against your order — the balance can never go below zero.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Input
                aria-label="Gift card code"
                value={redeemCode}
                onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                placeholder="THGC-XXXX-XXXX"
                className="h-11 border-th-line bg-th-bg font-mono text-sm tracking-wider text-th-ink"
              />
              <Input
                aria-label="Amount to redeem in dollars"
                inputMode="decimal"
                value={redeemAmount}
                onChange={(e) => setRedeemAmount(e.target.value)}
                placeholder="Amount (USD)"
                className="h-11 border-th-line bg-th-bg text-th-ink"
              />
            </div>
            {session ? (
              <Button type="submit" disabled={redeemBusy} className="mt-3 h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong">
                {redeemBusy ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Redeeming…
                  </>
                ) : (
                  "Redeem"
                )}
              </Button>
            ) : (
              <Button type="button" onClick={() => navigate("account")} className="mt-3 h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong">
                <Lock className="mr-2 h-4 w-4" aria-hidden /> Sign in to redeem
              </Button>
            )}
            {redeemError && (
              <div className="mt-3">
                <ErrorBanner error={redeemError} />
              </div>
            )}
            {redeemResult && (
              <div className="mt-3 rounded-xl border border-th-ok/40 bg-th-ok/10 p-4 text-xs">
                <p className="flex items-center gap-2 font-semibold text-th-ok">
                  <BadgeCheck className="h-4 w-4" aria-hidden /> Redeemed {fmtMinor(redeemResult.redeemed_minor, redeemResult.ccy)} — new balance{" "}
                  {fmtMinor(redeemResult.balance_minor, redeemResult.ccy)}
                </p>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* my cards */}
      <section aria-label="My gift cards" className="rounded-2xl border border-th-line bg-th-sunken p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-th-ink">My cards</h2>
          {session && (
            <button onClick={() => void refreshCards()} className="text-xs font-semibold text-th-gold-text hover:underline">
              {cardsBusy ? "Refreshing…" : "Refresh"}
            </button>
          )}
        </div>
        {!session ? (
          <div className="mt-3 rounded-xl border border-th-line bg-th-surface p-5 text-center">
            <p className="text-xs leading-relaxed text-th-muted">
              Sign in to see your cards, live balances and codes.
            </p>
            <button onClick={() => navigate("account")} className="mt-3 text-xs font-semibold text-th-gold-text hover:underline">
              Sign in / register
            </button>
          </div>
        ) : cardsBusy && cards.length === 0 ? (
          <div className="mt-3 flex items-center justify-center rounded-xl border border-th-line bg-th-surface p-6 text-xs text-th-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Loading your cards…
          </div>
        ) : cards.length === 0 ? (
          <div className="mt-3 rounded-xl border border-th-line bg-th-surface p-5 text-center text-xs text-th-muted">
            No cards yet — buy your first one above.
          </div>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((c) => {
              const isRevealed = !!revealed[c.id];
              return (
                <div key={c.id} className="flex flex-col rounded-xl border border-th-line bg-th-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm tracking-wider text-th-ink">{isRevealed ? c.code : c.code.slice(0, 5) + "••••-••••"}</p>
                      <p className="mt-0.5 truncate text-[11px] text-th-faint">
                        {c.recipient_label ? `For ${c.recipient_label}` : "Purchased by you"}
                        {c.event ? ` · ${c.event.title}` : ""}
                      </p>
                    </div>
                    {stateChip(c.state, c.expires_at)}
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-2">
                    <p className="text-xl font-bold text-th-ink">{fmtMinor(c.balance_minor, c.ccy)}</p>
                    <button
                      onClick={() => setRevealed((r) => ({ ...r, [c.id]: !r[c.id] }))}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-th-gold-text hover:underline"
                    >
                      {isRevealed ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden /> Hide code
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden /> Reveal code
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] text-th-faint">
                    Issued {fmtDate(c.issued_at)} · expires {fmtDate(c.expires_at)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="text-[11px] leading-relaxed text-th-faint">
        Liability model: every issued dollar is a recorded platform liability (GiftCard.Liability on the REA journal,
        funded by a sandbox payment line). Redemptions shrink the liability atomically; expired cards keep their
        unredeemed balance on the books — nothing silently vanishes. Insurance and travel add-ons are intentionally
        absent: they stay gated until real external transactions exist (D-R4 deferred).
      </p>
    </div>
  );
}
