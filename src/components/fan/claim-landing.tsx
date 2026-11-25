"use client";

/**
 * The V6 web-first claim landing — `/?claim=<code>` (Step 3 of 4, filed
 * 2026-11-24).
 *
 * Governing: the V6/P2-S6 decision memo (PWA-first + TWA chosen; the store
 * build awaits the founder's GO + the owner-side Play Console landing) ·
 * floor row 30 (wallet passes — the WEB-FIRST credential: the PWA
 * rotating-code pass IS the live credential, no store app in the path) ·
 * floor row 32 (claim codes — the low-data bridge) · view 13 (rotating pass
 * codes). A fan taps the claim link from a WhatsApp message, the USSD end
 * screen's SMS copy, or a corporate THVCORP delivery and lands here:
 *
 *   - paste-tolerant code entry (ClaimCodeField — the whole message pastes
 *     fine; the code is extracted and shown for confirmation);
 *   - phone-bound redemption — the wrong-number refusal IS the security
 *     (codes are bound to the number that ordered);
 *   - the passes as live rotating wallet cards (QR + 30s rotation), then the
 *     handoff to My passes for offline validity, resale and history.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion } from "framer-motion";
import {
  AlertCircle, Armchair, ArrowRight, ArrowUpRight, Loader2, MessageCircle, QrCode, RefreshCcw,
  Search, ShieldCheck, Smartphone, TicketCheck, WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { HiveMark } from "@/components/brand/logo";
import { ClaimCodeField } from "@/components/fan/claim-code-field";
import { WalletDialog } from "@/components/fan/wallet-dialog";
import { EngineError, engineFetch, fmtDate, fmtMinor, type DisplayPass, type OrderView } from "@/lib/engine";
// R4 (2026-11-25): the claim landing is session-aware — a signed-in fan claims
// under their own account (fanFetch), an anonymous visitor keeps the demo-fan
// bridge exactly as before.
import { fanFetch } from "@/lib/fan-auth";
import { normalizeClaimCode, normalizeClaimPhone } from "@/lib/claim-code";

/* ---------------- types (mirrors the engine claim receipt) ---------------- */

interface ClaimPass {
  right_id: string;
  status: string;
  holder_label: string;
  /** v2.7 (floor row 8): the pass carries its seat ("Stalls · Row B · Seat 4") */
  seat_label?: string | null;
  /** the engine claim receipt embeds the full rotating-code pass (displayFor) */
  display: DisplayPass;
}

interface ClaimSuccess {
  claimed: string;
  order_id: string;
  channel: string;
  order: OrderView | null;
  passes: ClaimPass[];
  message: string;
}

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: "ordered on WhatsApp",
  ussd: "ordered on USSD (*848#)",
  corporate: "corporate delivery",
};

/** Honest, actionable copy per engine refusal — the fan can recover alone. */
function errorCopy(e: EngineError): { title: string; body: string } {
  switch (e.code) {
    case "WRONG_NUMBER":
      return {
        title: "That number didn't order these tickets",
        body: "Claim codes are bound to the phone that placed the order — that's what stops a screenshot from being scalped. Enter that number and try again.",
      };
    case "ALREADY_CLAIMED":
      return {
        title: "This code was already claimed",
        body: "Claim codes redeem exactly once. If that was you, your passes are already in My passes with live rotating codes.",
      };
    case "NOT_CLAIMABLE":
      return {
        title: "Payment hasn't completed yet",
        body: "The order behind this code isn't paid and issued yet — passes appear the moment payment is confirmed. Try again shortly.",
      };
    case "NOT_FOUND":
      return {
        title: "We don't know that code",
        body: "Check the message: conversational codes are 8 letters/digits after \"Claim code:\", corporate deliveries start THVCORP. Then try again.",
      };
    default:
      return { title: "Claim failed", body: `${e.message} — try again; if it keeps failing, the order may still be settling.` };
  }
}

/* ---------------- the live rotating wallet card (view 13) ---------------- */

function LandingPassCard({ pass, index, eventTitle }: { pass: ClaimPass; index: number; eventTitle: string }) {
  const [display, setDisplay] = useState(pass.display);
  const [remaining, setRemaining] = useState(pass.display.window_remaining);
  const [qr, setQr] = useState<string | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await engineFetch<DisplayPass>(`/api/passes/${pass.right_id}/display`);
      setDisplay(data);
      setRemaining(data.window_remaining);
    } catch {
      // offline: the cached code stays valid for the offline window (10 min)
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

  return (
    <motion.li
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 * index }}
      className="rounded-2xl border border-th-line bg-th-bg/95 p-4 flex flex-col sm:flex-row items-center gap-4"
    >
      <div className="relative shrink-0 rounded-xl bg-th-ink p-2.5">
        {qr ? (
          <img src={qr} alt={`Rotating admission QR code ${display.code}`} className="w-32 h-32 sm:w-36 sm:h-36" />
        ) : (
          <div className="w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center text-th-on-gold">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          </div>
        )}
        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-th-bg border border-th-gold-fill/50 rounded-full px-3 py-0.5 text-[11px] font-mono text-th-gold">
          {display.code}
        </div>
      </div>
      <div className="flex-1 w-full min-w-0">
        <p className="text-[11px] uppercase tracking-wider text-th-faint mb-1.5">Rotating admission code</p>
        <div className="mb-2.5">
          <div className="flex justify-between text-xs text-th-soft mb-1">
            <span>Next rotation</span>
            <span className="font-mono">{remaining}s</span>
          </div>
          <Progress value={(remaining / 30) * 100} className="h-1.5 bg-th-sunken" />
        </div>
        <p className="text-xs text-th-muted flex items-center gap-1.5">
          <TicketCheck className="h-3.5 w-3.5 text-th-gold shrink-0" aria-hidden />
          {pass.holder_label}
        </p>
        {pass.seat_label && (
          <p className="text-xs text-th-muted flex items-center gap-1.5 mt-1">
            <Armchair className="h-3.5 w-3.5 text-th-gold shrink-0" aria-hidden />
            <span className="font-mono">{pass.seat_label}</span>
          </p>
        )}
        <Button
          size="sm"
          variant="outline"
          className="mt-2.5 border-th-line text-th-soft hover:bg-th-gold-fill/10"
          onClick={() => void refresh()}
        >
          <RefreshCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Refresh code
        </Button>
        {display.status === "ACTIVE" && (
          <Button
            size="sm"
            variant="outline"
            className="mt-2.5 ml-0 sm:ml-2 border-th-gold-fill/50 text-th-gold hover:bg-th-gold-fill/10"
            onClick={() => setWalletOpen(true)}
            title="Server-generated .pkpass + Save-to-Google-Wallet link — web-first, no store app needed"
          >
            <ArrowUpRight className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Add to wallet
          </Button>
        )}
        <WalletDialog
          pass={display}
          eventTitle={eventTitle}
          open={walletOpen}
          onOpenChange={setWalletOpen}
        />
      </div>
    </motion.li>
  );
}

/* ---------------- the landing ---------------- */

export function ClaimLanding({
  initialCode,
  onViewPasses,
  onExit,
}: {
  initialCode: string;
  /** hands off to the My passes tab (full pass cards: offline validity, resale) */
  onViewPasses: () => void;
  onExit: () => void;
}) {
  const [code, setCode] = useState(() => normalizeClaimCode(initialCode ?? ""));
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ClaimSuccess | null>(null);
  const [error, setError] = useState<EngineError | null>(null);

  const doClaim = useCallback(async () => {
    const cleanCode = normalizeClaimCode(code);
    const cleanPhone = normalizeClaimPhone(phone);
    if (!cleanCode || !cleanPhone || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await fanFetch<ClaimSuccess>("/api/channels/claim", {
        method: "POST",
        body: { code: cleanCode, phone: cleanPhone },
      });
      setResult(r);
    } catch (e) {
      setError(e instanceof EngineError ? e : new EngineError("UNKNOWN", e instanceof Error ? e.message : "claim failed", 0));
    } finally {
      setBusy(false);
    }
  }, [code, phone, busy]);

  const phoneDigits = normalizeClaimPhone(phone).replace(/\D/g, "");
  const canSubmit = code.length >= 4 && phoneDigits.length >= 9 && !busy;
  const errCopy = error ? errorCopy(error) : null;
  const order = result?.order ?? null;

  return (
    <section aria-labelledby="claim-landing-heading" className="max-w-md mx-auto pb-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="th-photo rounded-3xl border border-th-line bg-gradient-to-b from-th-surface to-th-sunken overflow-hidden"
      >
        {/* brand band */}
        <div className="px-5 sm:px-6 pt-6 pb-5 border-b border-dashed border-th-line flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5">
            <HiveMark className="size-8" />
            <span className="font-display text-lg leading-none text-[#FAF5EC]" aria-label="TicketHive">
              <span className="font-medium">Ticket</span>
              <span className="font-extrabold">Hive</span>
            </span>
          </span>
          <Badge
            variant="outline"
            className={result ? "border-th-ok/60 text-th-ok" : "border-th-gold-fill/60 text-th-gold"}
          >
            {result ? "CLAIMED" : "WALLET PASS · WEB-FIRST"}
          </Badge>
        </div>

        <div className="p-5 sm:p-6">
          {!result ? (
            <>
              <h1 id="claim-landing-heading" className="font-outfit text-2xl font-semibold text-[#FAF5EC] leading-tight">
                Claim your tickets
              </h1>
              <p className="text-sm text-th-soft mt-1.5 leading-relaxed">
                Enter the code from your WhatsApp or SMS message, with the phone number you ordered
                with. Your passes appear here as live rotating wallet cards.
              </p>

              {errCopy && (
                <div className="mt-4 rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3" role="alert">
                  <p className="text-sm text-th-danger-soft font-semibold flex items-center gap-1.5">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden /> {errCopy.title}
                  </p>
                  <p className="text-xs text-th-danger-soft/85 mt-1 leading-relaxed">{errCopy.body}</p>
                  {error?.code === "ALREADY_CLAIMED" && (
                    <Button
                      size="sm"
                      className="mt-2.5 bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold h-10"
                      onClick={onViewPasses}
                    >
                      View in My passes <ArrowRight className="h-3.5 w-3.5 ml-1" aria-hidden />
                    </Button>
                  )}
                </div>
              )}

              <form
                className="mt-4 space-y-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  void doClaim();
                }}
              >
                <ClaimCodeField
                  value={code}
                  onChange={setCode}
                  autoFocus={!initialCode}
                  placeholder="claim code"
                />
                <div>
                  <Input
                    aria-label="The phone number that ordered"
                    value={phone}
                    onChange={(e) => setPhone(normalizeClaimPhone(e.target.value))}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+263 77 100 0001"
                    autoFocus={!!initialCode}
                    className="bg-th-bg border-th-line text-th-ink font-mono h-12 w-full"
                  />
                  <p className="mt-1.5 text-[11px] leading-snug text-th-faint">
                    The number you ordered with — codes are bound to it.
                  </p>
                </div>
                <Button
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full h-12 mt-2 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold text-base"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden /> Claiming your passes…
                    </>
                  ) : (
                    <>
                      <TicketCheck className="h-4 w-4 mr-2" aria-hidden /> Claim my passes
                    </>
                  )}
                </Button>
              </form>

              {/* trust rows — the pass promises, in the fan's words */}
              <ul className="mt-5 space-y-2 text-xs text-th-soft">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 mt-px text-th-gold shrink-0" aria-hidden />
                  Bound to your number — a wrong-number claim is refused, so screenshots can&apos;t be scalped.
                </li>
                <li className="flex items-start gap-2">
                  <QrCode className="h-4 w-4 mt-px text-th-gold shrink-0" aria-hidden />
                  Codes rotate every 30 seconds — your pass is live, never a static image.
                </li>
                <li className="flex items-start gap-2">
                  <WifiOff className="h-4 w-4 mt-px text-th-gold shrink-0" aria-hidden />
                  Works offline at the gate — a cached pass stays valid for 10 minutes with no network.
                </li>
              </ul>

              <details className="mt-4 rounded-lg border border-th-line bg-th-sunken/60 px-3.5 py-2.5">
                <summary className="text-xs font-semibold text-th-soft cursor-pointer select-none">
                  Where&apos;s my code?
                </summary>
                <p className="text-[11px] text-th-muted leading-relaxed mt-2">
                  It&apos;s in the message you received after paying — 8 letters/digits right after
                  &ldquo;Claim code:&rdquo; on WhatsApp or the USSD confirmation SMS. Bought through a
                  company or group? Your coordinator has a THVCORP code. Tip: paste the whole
                  message above — the code is found for you.
                </p>
              </details>
            </>
          ) : (
            <>
              {/* claimed — the wallet */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 id="claim-landing-heading" className="font-outfit text-2xl font-semibold text-[#FAF5EC] leading-tight">
                    You&apos;re in
                  </h1>
                  <p className="text-sm text-th-ok-soft mt-1">
                    {result.passes.length} {result.passes.length === 1 ? "pass" : "passes"} claimed —
                    they live in your TicketHive wallet now.
                  </p>
                </div>
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-th-ok" aria-label="claimed" />
              </div>

              {order && (
                <div className="mt-4 flex items-center gap-3 rounded-2xl border border-th-line bg-th-sunken/60 p-3">
                  <img src={order.event.cover} alt="" className="h-12 w-20 object-cover rounded-lg shrink-0" />
                  <div className="min-w-0">
                    <p className="font-outfit font-semibold text-[#FAF5EC] leading-tight truncate">{order.event.title}</p>
                    <p className="text-xs text-th-soft mt-0.5 truncate">
                      {order.event.venue} · {order.event.city} · {fmtDate(order.event.starts_at)}
                    </p>
                    <p className="text-[11px] text-th-faint mt-0.5 font-mono truncate">
                      {CHANNEL_LABEL[result.channel] ?? result.channel} · {fmtMinor(order.total_minor, order.event.currency)} all-in · {result.order_id}
                    </p>
                  </div>
                </div>
              )}

              <ul className="mt-4 space-y-3">
                {result.passes.map((p, i) => (
                  <LandingPassCard key={p.right_id} pass={p} index={i} eventTitle={order?.event.title ?? ""} />
                ))}
              </ul>

              <p className="mt-4 text-[11px] text-th-faint leading-relaxed">
                This is the live credential — web-first, no app store needed. Your passes also live
                in My passes with offline validity, capped resale and full history.
              </p>

              <div className="mt-4 flex flex-col gap-2">
                <Button
                  onClick={onViewPasses}
                  className="w-full h-12 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
                >
                  <QrCode className="h-4 w-4 mr-2" aria-hidden /> View in My passes
                </Button>
                <Button
                  onClick={onExit}
                  variant="outline"
                  className="w-full h-12 border-th-line text-th-soft hover:bg-th-gold-fill/10"
                >
                  <Search className="h-4 w-4 mr-2" aria-hidden /> Browse events
                </Button>
              </div>
            </>
          )}
        </div>
      </motion.div>

      <p className="mt-3 text-center text-[11px] text-th-faint px-2">
        <MessageCircle className="inline h-3 w-3 mr-1 -mt-px" aria-hidden />
        Ordered on WhatsApp or *848#? The same tickets, same prices, same passes — one order machine
        across every channel. <Smartphone className="inline h-3 w-3 mx-0.5 -mt-px" aria-hidden />
        Installs as an app from your browser when you want it.
      </p>
    </section>
  );
}
