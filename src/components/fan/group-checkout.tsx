"use client";

/**
 * TicketHive split-pay group checkout — P2-S7 (floor row 23: "Group checkout
 * (4–10, split pay)", the TM-class row re-expressed Africa-first):
 *
 * The LEAD reserves the seats for the whole group through ONE captcha-gated
 * atomic hold, then every friend pays THEIR OWN share on THEIR OWN rail via
 * a claim-link (EcoCash here, M-Pesa there, a diaspora card for the cousin
 * abroad). Nothing issues until the WHOLE group has paid (fail-closed); if
 * the one-hour collection window lapses short of complete, captured shares
 * auto-refund to the cent and the seats return exactly (the honest unwind).
 *
 * Two surfaces ride the one engine:
 *  - GroupCheckout — the lead's setup + share-links board (live progress)
 *  - SharePayment  — a payer's slice view from `/?group=<order>&share=<id>&t=<token>`
 * Every mutation goes through the real HTTP path (captcha → intent →
 * signed-webhook sandbox), same as the web checkout (view 12 / R4).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Banknote, CheckCircle2, Clock, Copy, Hourglass, Link2, Loader2,
  Plus, QrCode, ShieldCheck, Ticket, Timer, Users, XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { deviceToken } from "@/components/fan/fan-journey";
import {
  EngineError, engineFetch, fmtMinor, LINE_LABELS,
  type EventDetail, type GroupShareView, type GroupView, type PriceQuote, type Tier,
} from "@/lib/engine";

const GROUP_MIN = 4; // floor row 23: 4–10
const GROUP_MAX = 10;

function useCountdown(target: string | null | undefined): number {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!target) return;
    const tick = () => setRemaining(Math.max(0, Math.floor((new Date(target).getTime() - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target]);
  return remaining;
}

const fmtClock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

const SHARE_STATE_BADGE: Record<GroupShareView["state"], { label: string; className: string }> = {
  PENDING: { label: "Waiting for payment", className: "border-[#C9A96A]/50 text-th-eyebrow" },
  PAYING: { label: "Paying now", className: "border-[#F6C453]/60 text-th-gold" },
  CAPTURED: { label: "Paid", className: "border-[#2E9C83]/60 text-th-ok" },
  RELEASED: { label: "Released (window lapsed)", className: "border-[#8A7A5C]/50 text-th-faint" },
  REFUNDED: { label: "Refunded", className: "border-[#E8505A]/50 text-th-danger" },
};

/* ================================================================== */
/* GroupCheckout — the lead's flow: setup → captcha hold → share board */
/* ================================================================== */

export function GroupCheckout({
  event,
  tier,
  initialQty,
  promoCode,
  onViewPasses,
  onCancel,
}: {
  event: EventDetail;
  tier: Tier;
  initialQty: number;
  promoCode: string;
  onViewPasses: () => void;
  onCancel: () => void;
}) {
  const [qty, setQty] = useState(Math.max(GROUP_MIN, Math.min(GROUP_MAX, initialQty)));
  const [shares, setShares] = useState([
    { payer_label: "", tickets: 2 },
    { payer_label: "", tickets: 2 },
  ]);
  const [promo, setPromo] = useState(promoCode);
  const [group, setGroup] = useState<GroupView | null>(null);
  const [captcha, setCaptcha] = useState<{ captcha_id: string; question: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const sharesSum = shares.reduce((a, s) => a + (s.tickets || 0), 0);
  const windowRemaining = useCountdown(group?.window_expires_at);

  const refreshGroup = useCallback(async (orderId: string) => {
    const data = await engineFetch<{ group: GroupView }>(`/api/group/orders/${orderId}`);
    setGroup(data.group);
    return data.group;
  }, []);

  // live progress polling while the group collects payments
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (group && (group.state === "PAYMENT_PENDING" || group.state === "HELD")) {
      pollRef.current = setInterval(() => {
        void refreshGroup(group.order_id).catch(() => {});
      }, 3000);
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [group?.state, group?.order_id, refreshGroup]);

  const createGroup = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ queued: boolean; group?: GroupView; order_id?: string }>("/api/group/orders", {
        method: "POST",
        body: {
          slug: event.slug, tier_id: tier.id, qty, promo_code: promo || null, device_token: deviceToken(),
          shares: shares.map((s) => ({ payer_label: s.payer_label.trim() || "Friend", tickets: Math.max(1, Math.floor(s.tickets || 1)) })),
        },
      });
      if (data.queued) {
        setError({ code: "QUEUED", message: "High demand — your group is in the virtual waiting room. Check back in a moment (admission is randomized)." });
        return;
      }
      if (data.group) {
        setGroup(data.group);
        const cap = await engineFetch<{ captcha_id: string; question: string }>("/api/captcha");
        setCaptcha(cap);
      }
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const placeHold = async () => {
    if (!group || !captcha) return;
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ group: GroupView }>(`/api/group/orders/${group.order_id}/hold`, {
        method: "POST",
        body: { captcha_id: captcha.captcha_id, captcha_answer: answer },
      });
      setGroup(data.group);
    } catch (e) {
      if (e instanceof EngineError) {
        setError({ code: e.code, message: e.message });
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

  const copyLink = async (url: string, shareId: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${url}`);
      setCopied(shareId);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  /* ---------- setup phase ---------- */
  if (!group) {
    const canCreate = qty >= GROUP_MIN && qty <= GROUP_MAX && sharesSum === qty && shares.length >= 2 && shares.every((s) => (s.tickets || 0) >= 1);
    return (
      <div className="max-w-2xl mx-auto">
        <button onClick={onCancel} className="inline-flex items-center gap-1.5 text-sm text-th-soft hover:text-th-gold mb-4">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to event
        </button>
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-5 sm:p-6">
            <h2 className="font-outfit text-xl font-bold text-th-ink flex items-center gap-2">
              <Users className="h-5 w-5 text-th-gold" aria-hidden /> Group checkout — split the payment
            </h2>
            <p className="text-sm text-th-faint mt-1">
              {event.title} · {tier.name} · {fmtMinor(tier.price_minor, event.currency)} each. Reserve {qty} tickets, every friend pays their own share on their own rail — EcoCash, M-Pesa, MoMo or a diaspora card.
            </p>

            <div className="mt-5 rounded-xl border border-th-line bg-th-bg p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm text-th-soft">Group size (tickets)</span>
                <div className="flex items-center gap-3">
                  <Button variant="outline" size="icon" className="h-8 w-8 border-th-line text-th-ink hover:bg-[#F6C453]/10" onClick={() => setQty(Math.max(GROUP_MIN, qty - 1))} aria-label="Fewer tickets">–</Button>
                  <span className="font-outfit text-lg font-bold w-6 text-center text-th-ink">{qty}</span>
                  <Button variant="outline" size="icon" className="h-8 w-8 border-th-line text-th-ink hover:bg-[#F6C453]/10" onClick={() => setQty(Math.min(GROUP_MAX, qty + 1))} aria-label="More tickets">+</Button>
                </div>
              </div>
              <p className="text-[11px] text-th-faint">Group checkout is for {GROUP_MIN}–{GROUP_MAX} tickets (floor row 23). Use the normal checkout for fewer.</p>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-[11px] uppercase tracking-wider text-th-faint">Who is paying? (one share per friend)</p>
              {shares.map((s, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <Input
                    value={s.payer_label}
                    onChange={(e) => setShares((prev) => prev.map((p, j) => (j === i ? { ...p, payer_label: e.target.value } : p)))}
                    placeholder={`Friend ${i + 1}`}
                    className="bg-th-bg border-th-line text-th-ink flex-1"
                    aria-label={`Payer ${i + 1} name`}
                  />
                  <Input
                    value={s.tickets}
                    onChange={(e) => setShares((prev) => prev.map((p, j) => (j === i ? { ...p, tickets: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : p)))}
                    type="number" min={1}
                    className="bg-th-bg border-th-line text-th-ink w-20 font-mono"
                    aria-label={`Payer ${i + 1} tickets`}
                  />
                  <Button
                    variant="outline" size="icon" className="h-9 w-9 border-th-line text-th-faint hover:text-th-danger"
                    disabled={shares.length <= 2}
                    onClick={() => setShares((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={`Remove payer ${i + 1}`}
                  >×</Button>
                </div>
              ))}
              {shares.length < 10 && (
                <Button variant="outline" className="border-th-line text-th-soft hover:text-th-gold" onClick={() => setShares((prev) => [...prev, { payer_label: "", tickets: 1 }])}>
                  <Plus className="h-4 w-4 mr-1.5" aria-hidden /> Add a payer
                </Button>
              )}
              <p className={`text-xs ${sharesSum === qty ? "text-th-ok" : "text-th-danger"}`}>
                {sharesSum === qty
                  ? "Shares cover the group exactly."
                  : `The shares must cover the group exactly: Σ ${sharesSum} ≠ ${qty} tickets.`}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Promo code (optional)</p>
              <Input
                value={promo}
                onChange={(e) => setPromo(e.target.value.toUpperCase())}
                placeholder="e.g. CHURCH20"
                className="bg-th-bg border-th-line text-th-ink font-mono max-w-xs"
                aria-label="Promo code"
              />
              <p className="text-[11px] text-th-faint mt-1.5">The code&apos;s discount splits across every share — each friend&apos;s itemization carries their slice of the saving.</p>
            </div>

            {error && (
              <div className="mt-4 rounded-lg border border-[#E8505A]/50 bg-[#E8505A]/10 p-3 text-sm text-th-danger-soft" role="alert">{error.message}</div>
            )}

            <Button className="w-full mt-5 bg-th-gold-fill text-th-on-gold hover:bg-th-warn-fill font-semibold h-11" disabled={busy || !canCreate} onClick={() => void createGroup()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Ticket className="h-4 w-4 mr-2" aria-hidden />}
              {busy ? "Creating the group…" : `Create the group — ${qty} tickets, ${shares.length} payers`}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  /* ---------- hold phase ---------- */
  if (group.state === "NEW" && captcha) {
    return (
      <div className="max-w-xl mx-auto">
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-5 sm:p-6">
            <h2 className="font-outfit text-lg font-bold text-th-ink mb-1">Hold the {group.qty} seats for the group</h2>
            <p className="text-sm text-th-faint mb-4">One hold for the whole group — every friend then pays their own share within the one-hour window.</p>
            {error && <div className="rounded-lg border border-[#E8505A]/50 bg-[#E8505A]/10 p-3 mb-4 text-sm text-th-danger-soft" role="alert">{error.message}</div>}
            <div className="rounded-xl border border-th-line bg-th-bg p-4 mb-4">
              <p className="text-sm text-th-soft mb-3 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-th-ok" aria-hidden /> Captcha gate — prove you are human
              </p>
              <div className="flex gap-2">
                <span className="font-mono text-lg text-th-ink bg-th-surface border border-th-line rounded-lg px-4 py-2">{captcha.question}</span>
                <Input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer" className="bg-th-surface border-th-line text-th-ink w-28 font-mono" aria-label="Captcha answer" inputMode="numeric" />
              </div>
            </div>
            <Button className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-warn-fill font-semibold h-11" disabled={busy || !answer} onClick={() => void placeHold()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Timer className="h-4 w-4 mr-2" aria-hidden />} Hold {group.qty} seats — 1 hour to collect
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  /* ---------- the share board ---------- */
  const expired = group.state === "EXPIRED" || group.state === "REVERSED";
  const complete = group.state === "PAID_ISSUED";
  return (
    <div className="max-w-2xl mx-auto">
      <button onClick={onCancel} className="inline-flex items-center gap-1.5 text-sm text-th-soft hover:text-th-gold mb-4">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to event
      </button>
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="font-outfit text-xl font-bold text-th-ink flex items-center gap-2">
                <Users className="h-5 w-5 text-th-gold" aria-hidden /> {group.qty} tickets · {group.shares_total} payers
              </h2>
              <p className="text-sm text-th-faint">{group.event.title} · {group.event.city}</p>
            </div>
            <Badge variant="outline" className={`font-mono ${complete ? "border-[#2E9C83]/60 text-th-ok" : expired ? "border-[#E8505A]/60 text-th-danger" : "border-[#F6C453]/60 text-th-gold"}`}>
              {group.state}
            </Badge>
          </div>

          {complete && (
            <div className="rounded-xl border border-[#2E9C83]/50 bg-[#2E9C83]/10 p-4 mb-4 text-center">
              <CheckCircle2 className="h-10 w-10 text-th-ok mx-auto mb-2" aria-hidden />
              <p className="font-outfit text-lg font-bold text-th-ok">The whole group has paid</p>
              <p className="text-xs text-th-soft mt-1">Every payer&apos;s rotating-code pass is issued to their own name — scan the QR at the gate like any TicketHive pass.</p>
              <Button className="mt-3 bg-th-gold-fill text-th-on-gold hover:bg-th-warn-fill font-semibold h-11" onClick={onViewPasses}>
                <QrCode className="h-4 w-4 mr-2" aria-hidden /> View our passes
              </Button>
            </div>
          )}

          {expired && (
            <div className="rounded-xl border border-[#E8505A]/50 bg-[#E8505A]/10 p-4 mb-4 text-center">
              <XCircle className="h-10 w-10 text-th-danger mx-auto mb-2" aria-hidden />
              <p className="font-outfit text-lg font-bold text-th-danger">The collection window lapsed</p>
              <p className="text-xs text-th-soft mt-1">Captured shares were auto-refunded to the cent, unpaid shares released, and every seat returned. Nothing was lost — start a fresh group when the friends are ready.</p>
            </div>
          )}

          {!complete && !expired && (
            <div className="rounded-xl border border-[#E8821E]/40 bg-[#E8821E]/10 p-4 mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-th-warn-soft flex items-center gap-2">
                  <Hourglass className="h-4 w-4" aria-hidden /> Collect the payments in
                </span>
                <span className={`font-mono text-2xl font-bold ${windowRemaining < 300 ? "text-th-danger" : "text-th-gold"}`}>{fmtClock(windowRemaining)}</span>
              </div>
              <Progress value={(windowRemaining / 3600) * 100} className="h-1.5 bg-th-bg" />
              <p className="text-[11px] text-th-eyebrow mt-2">
                {group.captured_shares}/{group.shares_total} shares paid. Passes issue only when the whole group has paid (fail-closed) — if the window lapses, captured shares auto-refund and the seats return exactly.
              </p>
            </div>
          )}

          <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2 flex items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5" aria-hidden /> Send each friend their share link (WhatsApp works)
          </p>
          <div className="space-y-2">
            {group.shares.map((s) => {
              const badge = SHARE_STATE_BADGE[s.state];
              return (
                <div key={s.share_id} className={`rounded-xl border p-3 ${s.state === "CAPTURED" ? "border-[#2E9C83]/40 bg-[#2E9C83]/5" : "border-th-line bg-th-bg"}`}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-th-ink truncate">
                        {s.payer_label} <span className="text-th-faint">· {s.tickets} ticket{s.tickets > 1 ? "s" : ""}</span>
                      </p>
                      <p className="text-[11px] text-th-faint">
                        {s.state === "CAPTURED" && s.amount_minor != null ? `paid ${fmtMinor(s.amount_minor, group.event.currency)} on ${s.rail}` : "share link below — they pick their own rail"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className={`text-[10px] ${badge.className}`}>{badge.label}</Badge>
                      {s.claim_url && (
                        <Button variant="outline" size="sm" className="border-th-line text-th-soft hover:text-th-gold h-8" onClick={() => void copyLink(s.claim_url!, s.share_id)}>
                          {copied === s.share_id ? <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-th-ok" aria-hidden /> : <Copy className="h-3.5 w-3.5 mr-1" aria-hidden />}
                          {copied === s.share_id ? "Copied" : "Copy link"}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {group.promo_code && (
            <p className="mt-3 text-xs text-th-eyebrow">
              Promo <span className="font-mono text-th-gold">{group.promo_code}</span> rides the group — the discount is sliced across every share.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ================================================================== */
/* SharePayment — a payer's surface (the claim link IS the access)      */
/* ================================================================== */

export function SharePayment({
  shareId,
  claimToken,
  onViewPasses,
  onExit,
}: {
  shareId: string;
  claimToken: string;
  onViewPasses: () => void;
  onExit: () => void;
}) {
  const [share, setShare] = useState<GroupShareView | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [rail, setRail] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<{ captcha_id: string; question: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [intentId, setIntentId] = useState<string | null>(null);
  const [quote, setQuote] = useState<PriceQuote | null>(null);

  const refreshShare = useCallback(async () => {
    const data = await engineFetch<{ share: GroupShareView }>(`/api/group/shares/${shareId}?t=${encodeURIComponent(claimToken)}`);
    setShare(data.share);
    return data.share;
  }, [shareId, claimToken]);

  useEffect(() => {
    void refreshShare().catch((e) => {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    });
  }, [refreshShare]);

  // poll while the share is PAYING (delayed rails) or the group is collecting
  useEffect(() => {
    if (!share) return;
    if (share.state === "PAYING" || (share.state === "CAPTURED" && share.shares_captured < share.shares_total)) {
      const id = setInterval(() => {
        void refreshShare().catch(() => {});
      }, 2500);
      return () => clearInterval(id);
    }
  }, [share?.state, share?.shares_captured, refreshShare]);

  const startPay = async () => {
    if (!share || !captcha || !rail) return;
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<{ intent: { intent_id: string }; quote: PriceQuote; share: GroupShareView }>(`/api/group/shares/${share.share_id}/pay`, {
        method: "POST",
        body: {
          claim_token: claimToken, rail, device_token: deviceToken(),
          captcha_id: captcha.captcha_id, captcha_answer: answer,
        },
      });
      setIntentId(data.intent.intent_id);
      setQuote(data.quote);
      setShare(data.share);
    } catch (e) {
      if (e instanceof EngineError) {
        setError({ code: e.code, message: e.message });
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

  const sandboxPay = async (outcome: "approve" | "decline" | "delayed") => {
    if (!intentId) return;
    setBusy(true);
    try {
      await engineFetch("/api/sandbox/pay", { method: "POST", body: { intent_id: intentId, outcome } });
      await refreshShare();
    } catch (e) {
      if (e instanceof EngineError) setError({ code: e.code, message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const loadCaptchaAndQuote = useCallback(async (railId: string) => {
    setRail(railId);
    setError(null);
    const cap = await engineFetch<{ captcha_id: string; question: string }>("/api/captcha");
    setCaptcha(cap);
    setAnswer("");
  }, []);

  const ccy = share?.event.currency ?? "USD";

  if (error && !share) {
    return (
      <div className="max-w-xl mx-auto">
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-8 text-center">
            <XCircle className="h-12 w-12 text-th-danger mx-auto mb-3" aria-hidden />
            <h2 className="font-outfit text-xl font-bold text-th-ink">This share link is not valid</h2>
            <p className="text-sm text-th-muted mt-2">{error.message}</p>
            <p className="text-[11px] text-th-ghost mt-3 font-mono">share {shareId.slice(0, 14)}…</p>
            <Button variant="outline" className="mt-5 border-th-line text-th-soft" onClick={onExit}>Go to TicketHive</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!share) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl border border-th-line bg-th-surface p-10 text-center text-th-faint">
        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" aria-hidden /> Loading your share…
      </div>
    );
  }

  const done = share.state === "CAPTURED" && share.shares_captured >= share.shares_total;
  const dead = share.state === "RELEASED" || share.state === "REFUNDED";

  return (
    <div className="max-w-xl mx-auto">
      <Card className="border-th-line bg-th-surface overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#E8821E] via-[#F6C453] to-[#E8821E]" aria-hidden />
        <CardContent className="p-5 sm:p-6">
          <p className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono mb-1">Group split — your share</p>
          <h2 className="font-outfit text-xl font-bold text-th-ink leading-snug">{share.event.title}</h2>
          <p className="text-sm text-th-faint mt-0.5">{share.event.venue}, {share.event.city}</p>
          <p className="text-sm text-th-soft mt-2">
            <span className="text-th-ink font-semibold">{share.payer_label}</span>, your share is{" "}
            <span className="text-th-ink font-semibold">{share.tickets} ticket{share.tickets > 1 ? "s" : ""}</span> of a group of {share.shares_total} payers.
          </p>

          {dead && (
            <div className="mt-4 rounded-xl border border-[#E8505A]/50 bg-[#E8505A]/10 p-4 text-center">
              <XCircle className="h-9 w-9 text-th-danger mx-auto mb-2" aria-hidden />
              <p className="font-semibold text-th-danger-soft">This share was {share.state === "REFUNDED" ? "refunded" : "released"}</p>
              <p className="text-xs text-th-soft mt-1">
                {share.state === "REFUNDED"
                  ? "Your payment was refunded in full (the group did not complete in time). Check your rail account."
                  : "The group's collection window lapsed before this share was paid."}
              </p>
            </div>
          )}

          {done && (
            <div className="mt-4 rounded-xl border border-[#2E9C83]/50 bg-[#2E9C83]/10 p-4 text-center">
              <CheckCircle2 className="h-9 w-9 text-th-ok mx-auto mb-2" aria-hidden />
              <p className="font-outfit text-lg font-bold text-th-ok">You&apos;re in!</p>
              <p className="text-xs text-th-soft mt-1">The whole group has paid — your rotating-code pass is in My passes under your name.</p>
              <Button className="mt-3 bg-th-gold-fill text-th-on-gold hover:bg-th-warn-fill font-semibold h-11" onClick={onViewPasses}>
                <QrCode className="h-4 w-4 mr-2" aria-hidden /> View my pass
              </Button>
            </div>
          )}

          {share.state === "CAPTURED" && !done && (
            <div className="mt-4 rounded-xl border border-[#F6C453]/40 bg-[#F6C453]/10 p-4">
              <p className="text-sm font-semibold text-th-gold flex items-center gap-2 mb-1">
                <CheckCircle2 className="h-4 w-4" aria-hidden /> You&apos;ve paid — waiting for the group
              </p>
              <p className="text-xs text-th-soft">
                {share.shares_captured}/{share.shares_total} shares paid. Nothing issues until the whole group has paid (fail-closed) — your money is committed and will auto-refund if the window lapses short of complete.
              </p>
            </div>
          )}

          {share.state === "PAYING" && (
            <div className="mt-4 rounded-xl border border-[#F6C453]/40 bg-[#F6C453]/10 p-4">
              <p className="text-sm font-semibold text-th-gold flex items-center gap-2 mb-2">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Awaiting rail confirmation
              </p>
              <p className="text-xs text-th-soft mb-3">Sandbox PSP console — simulate the provider outcome:</p>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="outline" className="border-[#2E9C83]/60 text-th-ok hover:bg-[#2E9C83]/10 h-9 text-xs" disabled={busy} onClick={() => void sandboxPay("approve")}>Approve</Button>
                <Button variant="outline" className="border-[#E8505A]/60 text-th-danger hover:bg-[#E8505A]/10 h-9 text-xs" disabled={busy} onClick={() => void sandboxPay("decline")}>Decline</Button>
                <Button variant="outline" className="border-[#E8821E]/60 text-th-warn hover:bg-[#E8821E]/10 h-9 text-xs" disabled={busy} onClick={() => void sandboxPay("delayed")}>Delayed</Button>
              </div>
            </div>
          )}

          {share.state === "PENDING" && (
            <div className="mt-4">
              {error && <div className="rounded-lg border border-[#E8505A]/50 bg-[#E8505A]/10 p-3 mb-3 text-sm text-th-danger-soft" role="alert">{error.message}</div>}
              <p className="text-[11px] uppercase tracking-wider text-th-faint mb-2">Your share, itemized (view 12 — no drip)</p>
              <div className="rounded-xl bg-th-bg border border-th-line p-4 space-y-1.5 mb-4">
                <div className="flex justify-between text-sm">
                  <span className="text-th-muted">Tickets ({share.tickets} × {fmtMinor(share.tier.price_minor, ccy)})</span>
                  <span className="text-th-ink font-mono">{fmtMinor(share.slice.list_face_minor, ccy)}</span>
                </div>
                {share.slice.promo && (
                  <div className="flex justify-between text-sm">
                    <span className="text-th-gold">Promo {share.slice.promo.code}</span>
                    <span className="text-th-ok font-mono">−{fmtMinor(share.slice.promo.discount_minor, ccy)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-th-muted">Service fee</span>
                  <span className="text-th-ink font-mono">{fmtMinor(share.slice.fan_fee_minor, ccy)}</span>
                </div>
                {share.slice.vat_minor > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-th-muted">VAT on fee</span>
                    <span className="text-th-ink font-mono">{fmtMinor(share.slice.vat_minor, ccy)}</span>
                  </div>
                )}
                <Separator className="bg-th-pill my-1" />
                <p className="text-[11px] text-th-faint">Payment cost varies by rail — pick yours:</p>
                <div className="space-y-1.5 pt-1">
                  {share.rails.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => void loadCaptchaAndQuote(r.id)}
                      aria-pressed={rail === r.id}
                      className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-sm transition-colors ${
                        rail === r.id ? "border-th-gold-fill bg-[#F6C453]/10 text-th-gold" : "border-th-line text-th-soft hover:border-[#F6C453]/50"
                      }`}
                    >
                      <span className="flex items-center gap-2"><Banknote className="h-4 w-4" aria-hidden /> {r.id}</span>
                      <span className="font-mono">{fmtMinor(r.total_minor, ccy)} all-in</span>
                    </button>
                  ))}
                </div>
              </div>

              {rail && captcha && (
                <div>
                  <div className="rounded-xl border border-th-line bg-th-bg p-4 mb-4">
                    <p className="text-sm text-th-soft mb-3 flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-th-ok" aria-hidden /> Captcha gate — prove you are human
                    </p>
                    <div className="flex gap-2">
                      <span className="font-mono text-lg text-th-ink bg-th-surface border border-th-line rounded-lg px-4 py-2">{captcha.question}</span>
                      <Input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer" className="bg-th-surface border-th-line text-th-ink w-28 font-mono" aria-label="Captcha answer" inputMode="numeric" />
                    </div>
                  </div>
                  <Button className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-warn-fill font-semibold h-11" disabled={busy || !answer} onClick={() => void startPay()}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Banknote className="h-4 w-4 mr-2" aria-hidden />}
                    Pay my share via {rail}
                  </Button>
                </div>
              )}
            </div>
          )}

          <p className="mt-4 text-[11px] text-th-ghost flex items-center gap-1.5">
            <Clock className="h-3 w-3" aria-hidden />
            Fail-closed: passes issue only when every share is paid; window expiry auto-refunds to the cent.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
