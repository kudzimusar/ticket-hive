"use client";

/**
 * TicketHive S8 — the release-gate console (Phase 1 plan view 9: "POS +
 * ESC/POS; T+3 dry run; fraud v1"). Three surfaces:
 *
 *  · BOX OFFICE — a staff POS terminal: open the shift (serialized float),
 *    sell cash/card at face value, print the ESC/POS receipt (byte stream
 *    preview + sha256 + the live rotating pass codes), prove byte-identical
 *    regeneration, close the shift (drawer == ledger cash captures).
 *  · T+3 PAYOUTS — prepare the payout line from the LIVE settlement sheet
 *    (three-way match to the cent), dual control with the honest self-approve
 *    409 surfaced, DRY RUN (posts nothing), then EXECUTE (payable zeroes,
 *    sheet recomputes still exact).
 *  · FRAUD V1 — fire a real bot attack from the browser (12 rapid orders from
 *    one device token) and watch the engine block it; zero completed orders
 *    from blocked tokens; the honest fan journey keeps passing.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban, CheckCircle2, Landmark, Loader2, Printer, RefreshCw, ShieldAlert, Store,
  Upload, Wallet, XCircle, Zap,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  engineFetch, EngineError, fmtMinor,
  type FraudMetrics, type PayoutMetrics, type PayoutView, type PosCloseoutResponse,
  type PosReceiptResponse, type PosSaleResponse, type PosShiftView, type SettlementResponse,
} from "@/lib/engine";

export interface S8Event {
  id: string;
  slug: string;
  title: string;
  city: string;
  market: "ZW" | "ZA";
  currency: string;
}

const LANE = "box-office";

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "border-[#C9A96A]/50 text-[#C9A96A]",
  APPROVED_A: "border-[#E8821E]/50 text-[#E8821E]",
  DRY_RUN: "border-[#C9B896]/50 text-[#C9B896]",
  EXECUTED: "border-[#2E9C83]/50 text-[#2E9C83]",
};

export function S8PosPayout({ events }: { events: S8Event[] | null }) {
  const [eventId, setEventId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  // POS terminal state
  const [shift, setShift] = useState<PosShiftView | null>(null);
  const [tierId, setTierId] = useState("");
  const [qty, setQty] = useState(1);
  const [tender, setTender] = useState<"CASH" | "CARD">("CASH");
  const [tendered, setTendered] = useState("");
  const [buyer, setBuyer] = useState("");
  const [lastSale, setLastSale] = useState<PosSaleResponse | null>(null);
  const [reprint, setReprint] = useState<PosReceiptResponse | null>(null);
  const [closeout, setCloseout] = useState<PosCloseoutResponse | null>(null);

  // Payout state
  const [payoutMetrics, setPayoutMetrics] = useState<PayoutMetrics | null>(null);
  const [payout, setPayout] = useState<PayoutView | null>(null);
  const [sheet, setSheet] = useState<SettlementResponse | null>(null);

  // Fraud state
  const [fraud, setFraud] = useState<FraudMetrics | null>(null);
  const [botRun, setBotRun] = useState<{ fired: number; s429: number; s403: number; passed: number } | null>(null);

  const event = useMemo(() => (events ?? []).find((e) => e.id === eventId) ?? null, [events, eventId]);
  const tiers = shift?.tiers ?? [];
  const selectedTier = tiers.find((t) => t.id === tierId) ?? null;
  const faceMinor = (selectedTier?.price_minor ?? 0) * qty;

  const refreshShift = useCallback(async (id: string) => {
    try {
      const r = await engineFetch<{ shift: PosShiftView }>(`/api/pos/shift?event_id=${encodeURIComponent(id)}&lane=${LANE}`, { role: "staff" });
      setShift(r.shift);
      setTierId((prev) => (prev && r.shift.tiers.some((t) => t.id === prev) ? prev : (r.shift.tiers[0]?.id ?? "")));
    } catch {
      setShift(null);
    }
  }, []);

  const refreshPayouts = useCallback(async (id: string) => {
    try {
      const [pm, s] = await Promise.all([
        engineFetch<PayoutMetrics>("/api/admin/payout-metrics", { role: "admin" }),
        engineFetch<SettlementResponse>(`/api/promoter/settlement?event_id=${encodeURIComponent(id)}`, { role: "promoter" }),
      ]);
      setPayoutMetrics(pm);
      setSheet(s);
      const mine = pm.matches.filter((m) => m.event_id === id);
      if (mine.length) {
        const list = await engineFetch<{ payouts: PayoutView[] }>(`/api/admin/payouts?event_id=${encodeURIComponent(id)}`, { role: "admin" });
        setPayout(list.payouts[0] ?? null);
      } else {
        setPayout(null);
      }
    } catch {
      /* keep last */
    }
  }, []);

  const refreshFraud = useCallback(async () => {
    try {
      setFraud(await engineFetch<FraudMetrics>("/api/admin/fraud-metrics", { role: "admin" }));
    } catch {
      /* keep last */
    }
  }, []);

  useEffect(() => {
    if (!eventId) return;
    setError("");
    setNotice("");
    setLastSale(null);
    setReprint(null);
    setCloseout(null);
    setPayout(null);
    void refreshShift(eventId);
    void refreshPayouts(eventId);
    void refreshFraud();
  }, [eventId, refreshShift, refreshPayouts, refreshFraud]);

  /* ---------------- POS actions ---------------- */

  const openShift = async () => {
    if (!eventId) return;
    setBusy("shift");
    setError("");
    try {
      const r = await engineFetch<{ shift: PosShiftView }>("/api/pos/shift", { method: "POST", body: { event_id: eventId, lane: LANE }, role: "staff" });
      setShift(r.shift);
      setTierId(r.shift.tiers[0]?.id ?? "");
      setNotice(`Shift open — serialized float from #${r.shift.serial_start}`);
    } catch (e) {
      setError(e instanceof EngineError ? e.message : "shift failed");
    } finally {
      setBusy(null);
    }
  };

  const sell = async () => {
    if (!eventId || !tierId) return;
    setBusy("sell");
    setError("");
    setNotice("");
    try {
      const body: Record<string, unknown> = {
        event_id: eventId, tier_id: tierId, qty, tender,
        ...(buyer.trim() ? { buyer_name: buyer.trim() } : {}),
        ...(tender === "CASH" && tendered ? { tendered_minor: Math.round(Number(tendered) * 100) } : {}),
      };
      const r = await engineFetch<PosSaleResponse>("/api/pos/sale", { method: "POST", body, role: "staff" });
      setLastSale(r);
      setCloseout(null);
      const reprintR = await engineFetch<PosReceiptResponse>(`/api/pos/receipt/${r.sale.id}`, { role: "staff" });
      setReprint(reprintR);
      await refreshShift(eventId);
      setNotice(`Sold ${r.sale.qty} × ${selectedTier?.name ?? "ticket"} — ${fmtMinor(r.sale.amount_minor, r.sale.ccy)}${r.sale.change_minor ? ` · change ${fmtMinor(r.sale.change_minor, r.sale.ccy)}` : ""} · receipt #${r.sale.float_serial} printed`);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "sale failed");
    } finally {
      setBusy(null);
    }
  };

  const closeShift = async () => {
    if (!eventId) return;
    setBusy("close");
    setError("");
    try {
      const r = await engineFetch<PosCloseoutResponse>("/api/pos/shift/close", { method: "POST", body: { event_id: eventId, lane: LANE }, role: "staff" });
      setCloseout(r);
      await refreshShift(eventId);
    } catch (e) {
      setError(e instanceof EngineError ? e.message : "closeout failed");
    } finally {
      setBusy(null);
    }
  };

  const downloadReceipt = () => {
    if (!lastSale) return;
    const hex = lastSale.receipt.hex;
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tickethive-receipt-S${String(lastSale.sale.id).padStart(5, "0")}.bin`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ---------------- payout actions ---------------- */

  const preparePayout = async (dryRun: boolean) => {
    if (!eventId) return;
    setBusy(dryRun ? "payout-dry" : "payout-real");
    setError("");
    try {
      const r = await engineFetch<{ payout: PayoutView }>("/api/admin/payouts/prepare", { method: "POST", body: { event_id: eventId, dry_run: dryRun }, role: "admin" });
      setPayout(r.payout);
      await refreshPayouts(eventId);
      setNotice(`Payout line prepared${dryRun ? " (DRY RUN)" : ""}: ${fmtMinor(r.payout.amount_minor, r.payout.ccy)} == sheet == ledger (diff 0) · T+3 ${r.payout.payout_date}`);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "prepare failed");
    } finally {
      setBusy(null);
    }
  };

  const approvePayout = async (distinct: boolean) => {
    if (!payout) return;
    setBusy("payout-approve");
    setError("");
    try {
      // distinct=true → approver B is a DIFFERENT admin identity (Naledi, the
      // ops drill runner); distinct=false → Thandi acts (A-side or the honest
      // self-approve probe that the engine 409s)
      const r = await engineFetch<{ payout: PayoutView }>(`/api/admin/payouts/${payout.id}/approve`, {
        method: "POST",
        role: "admin",
        ...(distinct ? { token: "demo-drill" } : {}),
      });
      setPayout(r.payout);
      await refreshPayouts(eventId);
      setNotice(`Payout ${r.payout.id.slice(-6)} → ${r.payout.status}`);
    } catch (e) {
      if (e instanceof EngineError && e.code === "PAYOUT_DUAL_CONTROL") {
        setError(`HONEST 409 — ${e.message}`);
      } else {
        setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "approve failed");
      }
    } finally {
      setBusy(null);
    }
  };

  /* ---------------- fraud actions ---------------- */

  const fireBot = async () => {
    if (!event) return;
    setBusy("bot");
    setError("");
    setNotice("");
    const token = `s8-console-bot-${Date.now().toString(36)}`;
    let s429 = 0;
    let s403 = 0;
    let passed = 0;
    try {
      for (let i = 0; i < 12; i++) {
        try {
          const r = await engineFetch("/api/orders", {
            method: "POST",
            body: { slug: event.slug, tier_id: shift?.tiers[0]?.id ?? tierId, qty: 1, device_token: token },
            role: "fan",
          });
          void r;
          passed++;
        } catch (e) {
          if (e instanceof EngineError && e.code === "FRAUD_VELOCITY") s429++;
          else if (e instanceof EngineError && e.code === "FRAUD_BLOCKED") s403++;
          else throw e;
        }
      }
      setBotRun({ fired: 12, s429, s403, passed });
      await refreshFraud();
      setNotice(`Bot attack fired: 12 rapid orders from one device token → ${passed} passed (the honest retry margin), ${s429} × 429 FRAUD_VELOCITY, ${s403} × 403 FRAUD_BLOCKED — zero of them can complete`);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "bot simulation failed");
    } finally {
      setBusy(null);
    }
  };

  const payoutRow = payoutMetrics?.matches.find((m) => m.event_id === eventId) ?? null;

  return (
    <section aria-labelledby="s8-ops-title" className="space-y-5">
      <Card className="border-[#F6C453]/40 bg-[#2A2117]">
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#C9A96A] font-mono">
                Sprint S8 — the release gate · POS + ESC/POS · T+3 payouts · fraud v1
              </p>
              <h2 id="s8-ops-title" className="font-outfit text-base font-semibold text-[#FAF5EC] mt-1">
                Box office, payouts & the bot wall
              </h2>
              <p className="text-xs text-[#8A7A5C] mt-1">
                A POS sale is a real sale — guarded seats, a PAID_ISSUED order, full ledger depth, rotating-code
                rights and a byte-exact ESC/POS receipt. Payouts match the settlement sheet to the cent under dual
                control. Bots hit the wall; honest fans never notice it.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="S8 event"
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
                className="h-9 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-2 text-sm w-full sm:w-72"
              >
                <option value="">{events === null ? "Loading events…" : "Select an event…"}</option>
                {(events ?? []).map((e) => (
                  <option key={e.id} value={e.id}>{e.title} — {e.city}</option>
                ))}
              </select>
              {eventId && (
                <Button variant="ghost" size="sm" className="text-[#C9B896] hover:text-[#F6C453]" onClick={() => { void refreshShift(eventId); void refreshPayouts(eventId); void refreshFraud(); }} aria-label="Refresh S8 data">
                  <RefreshCw className="h-4 w-4" aria-hidden />
                </Button>
              )}
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-xl border border-[#E8505A]/40 bg-[#2A2117] px-3.5 py-2.5 text-sm text-[#F0A8AC]">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-xl border border-[#2E9C83]/40 bg-[#2A2117] px-3.5 py-2.5 text-sm text-[#8FBFAC]">
              {notice}
            </p>
          )}
        </CardContent>
      </Card>

      {eventId && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* ---- the POS terminal ---- */}
          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-outfit text-sm font-semibold text-[#FAF5EC] flex items-center gap-2">
                  <Store className="h-4 w-4 text-[#F6C453]" aria-hidden /> Box office (staff)
                </h3>
                {shift ? (
                  <Badge className="bg-[#221A12] border border-[#2E9C83]/50 text-[#2E9C83] text-[10px]">
                    SHIFT OPEN · float #{shift.serial_start}– · {shift.tally.sales} sales
                  </Badge>
                ) : (
                  <Button size="sm" className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold h-8" disabled={busy !== null} onClick={() => void openShift()}>
                    {busy === "shift" ? <Loader2 className="h-3 w-3 animate-spin mr-1" aria-hidden /> : <Zap className="h-3 w-3 mr-1" aria-hidden />} Open shift
                  </Button>
                )}
              </div>

              {shift && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A7A5C]">Sales</p>
                      <p className="font-outfit text-lg font-bold text-[#FAF5EC]">{shift.tally.sales}</p>
                    </div>
                    <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A7A5C]">Tickets</p>
                      <p className="font-outfit text-lg font-bold text-[#FAF5EC]">{shift.tally.qty}</p>
                    </div>
                    <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A7A5C]">Drawer</p>
                      <p className="font-outfit text-lg font-bold text-[#F6C453]">{fmtMinor(shift.tally.total_minor, shift.tally.ccy)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                      Tier
                      <select value={tierId} onChange={(e) => setTierId(e.target.value)} className="mt-1 w-full h-9 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-2 text-sm">
                        {tiers.map((t) => (
                          <option key={t.id} value={t.id}>{t.name} · {fmtMinor(t.price_minor, t.ccy)}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                      Qty
                      <select value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 w-full h-9 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-2 text-sm">
                        {[1, 2, 3, 4].map((q) => <option key={q} value={q}>× {q}</option>)}
                      </select>
                    </label>
                    <label className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                      Tender
                      <select value={tender} onChange={(e) => { setTender(e.target.value as "CASH" | "CARD"); setTendered(""); }} className="mt-1 w-full h-9 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-2 text-sm">
                        <option value="CASH">Cash</option>
                        <option value="CARD">Card</option>
                      </select>
                    </label>
                    {tender === "CASH" ? (
                      <label className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                        Tendered ({event?.currency === "ZAR" ? "R" : "$"})
                        <Input value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={(faceMinor / 100).toFixed(2)} inputMode="decimal" className="mt-1 h-9 bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]" />
                      </label>
                    ) : (
                      <label className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                        Buyer name (receipt)
                        <Input value={buyer} onChange={(e) => setBuyer(e.target.value)} placeholder="Walk-up guest" className="mt-1 h-9 bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]" />
                      </label>
                    )}
                  </div>
                  <p className="text-[10px] text-[#6E6148]">
                    Fan pays face value at the door — {fmtMinor(faceMinor, event?.currency ?? "USD")}
                    {tender === "CASH" && tendered && ` · change due ${fmtMinor(Math.max(0, Math.round(Number(tendered) * 100) - faceMinor), event?.currency ?? "USD")}`} · no fan fee, no payment line
                  </p>
                  <div className="flex gap-2">
                    <Button className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold h-10" disabled={busy !== null || !tierId} onClick={() => void sell()}>
                      {busy === "sell" ? <Loader2 className="h-4 w-4 animate-spin mr-1" aria-hidden /> : <Printer className="h-4 w-4 mr-1" aria-hidden />}
                      Sell + print receipt
                    </Button>
                    <Button variant="outline" className="h-10 border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 hover:text-[#F6C453]" disabled={busy !== null} onClick={() => void closeShift()}>
                      {busy === "close" ? <Loader2 className="h-4 w-4 animate-spin mr-1" aria-hidden /> : <Wallet className="h-4 w-4 mr-1" aria-hidden />} Close shift
                    </Button>
                  </div>

                  {closeout && (
                    <div className={`rounded-xl border px-3.5 py-3 space-y-1.5 ${closeout.ok ? "border-[#2E9C83]/50 bg-[#221A12]/60" : "border-[#E8505A]/50 bg-[#221A12]/60"}`}>
                      <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: closeout.ok ? "#2E9C83" : "#E8505A" }}>
                        {closeout.ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <XCircle className="h-3.5 w-3.5" aria-hidden />}
                        {closeout.ok ? "SHIFT = LEDGER · TO THE CENT" : "DRIFT — INVESTIGATE"}
                      </p>
                      <p className="text-[11px] font-mono text-[#C9B896]">
                        {closeout.sales} sales · drawer {fmtMinor(closeout.cash_total_minor, event?.currency ?? "USD")} == ledger cash captures {fmtMinor(closeout.ledger_cash_total_minor, event?.currency ?? "USD")} · serials {closeout.serials.first}→{closeout.serials.last} contiguous
                      </p>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* ---- the receipt ---- */}
          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-outfit text-sm font-semibold text-[#FAF5EC] flex items-center gap-2">
                  <Printer className="h-4 w-4 text-[#F6C453]" aria-hidden /> ESC/POS receipt
                </h3>
                {reprint && (
                  <Badge className={`bg-[#221A12] border text-[10px] ${reprint.byte_identical ? "border-[#2E9C83]/50 text-[#2E9C83]" : "border-[#E8505A]/50 text-[#F0A8AC]"}`}>
                    {reprint.byte_identical ? "REPRINT BYTE-IDENTICAL" : "DRIFT"}
                  </Badge>
                )}
              </div>
              {!lastSale ? (
                <p className="text-xs text-[#8A7A5C] py-8 text-center">
                  Sell a ticket — the thermal-printer byte stream renders here, exactly as an ESC/POS printer
                  receives it (init · double-wide header · Code128 · partial cut).
                </p>
              ) : (
                <>
                  <div className="rounded-xl border border-[#3A2E1E] bg-[#1A140D] px-3 py-3 overflow-x-auto thin-scrollbar">
                    <pre className="font-mono text-[10px] leading-[1.5] text-[#C9B896] whitespace-pre">{lastSale.receipt.preview.join("\n")}</pre>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[#6E6148]">
                    <span>{lastSale.receipt.len} bytes</span>
                    <span>sha256 {lastSale.receipt.sha256.slice(0, 12)}…</span>
                    <span>receipt code {lastSale.sale.receipt_code}</span>
                    <span>float #{lastSale.sale.float_serial}</span>
                    {lastSale.rights.length > 0 && <span>pass {lastSale.rights.map((r) => r.code).join(" · ")}</span>}
                    <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px] text-[#C9B896] hover:text-[#F6C453]" onClick={downloadReceipt}>
                      <Upload className="h-3 w-3 mr-1" aria-hidden /> .bin
                    </Button>
                  </div>
                  <p className="text-[10px] text-[#6E6148]">
                    Regenerated from the sale row on reprint — byte-identical, sha256-pinned. The pass codes rotate
                    every 30s; the receipt shows the code as printed at {new Date(lastSale.sale.sold_at).toLocaleTimeString("en-GB")}.
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          {/* ---- T+3 payouts ---- */}
          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-outfit text-sm font-semibold text-[#FAF5EC] flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-[#F6C453]" aria-hidden /> T+3 payout (dual control)
                </h3>
                {payout && (
                  <Badge className={`bg-[#221A12] border text-[10px] ${STATUS_BADGE[payout.status] ?? "border-[#3A2E1E] text-[#C9B896]"}`}>
                    {payout.status}{payout.dry_run ? " · REHEARSAL" : ""}
                  </Badge>
                )}
              </div>

              {sheet && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A7A5C]">Promoter earned</p>
                    <p className="font-outfit text-lg font-bold text-[#FAF5EC]">{fmtMinor(sheet.sheet.promoter_earned_minor, sheet.event.currency)}</p>
                  </div>
                  <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A7A5C]">Paid out</p>
                    <p className="font-outfit text-lg font-bold text-[#8FBFAC]">{fmtMinor(sheet.sheet.payouts_executed_minor, sheet.event.currency)}</p>
                  </div>
                  <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A7A5C]">Outstanding</p>
                    <p className="font-outfit text-lg font-bold text-[#F6C453]">{fmtMinor(sheet.sheet.promoter_payable_minor, sheet.event.currency)}</p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="h-8 border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 hover:text-[#F6C453]" disabled={busy !== null} onClick={() => void preparePayout(true)}>
                  {busy === "payout-dry" ? <Loader2 className="h-3 w-3 animate-spin mr-1" aria-hidden /> : null} Prepare DRY RUN
                </Button>
                <Button size="sm" variant="outline" className="h-8 border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 hover:text-[#F6C453]" disabled={busy !== null} onClick={() => void preparePayout(false)}>
                  {busy === "payout-real" ? <Loader2 className="h-3 w-3 animate-spin mr-1" aria-hidden /> : null} Prepare payout (real)
                </Button>
                {payout && payout.status === "DRAFT" && (
                  <Button size="sm" className="h-8 bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold" disabled={busy !== null} onClick={() => void approvePayout(false)}>
                    Approver A (Thandi)
                  </Button>
                )}
                {payout && payout.status === "APPROVED_A" && (
                  <>
                    <button className="text-[10px] text-[#6E6148] underline underline-offset-2 hover:text-[#8A7A5C]" disabled={busy !== null} onClick={() => void approvePayout(false)}>
                      probe: self-approve again (engine 409s)
                    </button>
                    <Button size="sm" className="h-8 bg-[#2E9C83] text-[#0F1A14] hover:bg-[#3DBA9C] font-semibold" disabled={busy !== null} onClick={() => void approvePayout(true)}>
                      {busy === "payout-approve" ? <Loader2 className="h-3 w-3 animate-spin mr-1" aria-hidden /> : null} Distinct approver B releases
                    </Button>
                  </>
                )}
              </div>

              {payout && (
                <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3.5 py-3 space-y-1.5">
                  <p className="text-[11px] font-mono text-[#C9B896]">
                    {fmtMinor(payout.amount_minor, payout.ccy)} · T+3 {payout.payout_date} · payee {payout.payee}
                  </p>
                  <p className="text-[11px] font-mono text-[#C9B896]">
                    payout {payout.match.amount_minor} == sheet {payout.match.sheet_promoter_payable_minor} == ledger {payout.match.ledger_promoter_payable_minor} · diff {payout.match.diff_minor} · identity {payout.match.identity_diff_minor}
                  </p>
                  <p className="text-[10px] text-[#6E6148]">
                    {payout.status === "DRY_RUN"
                      ? "DRY RUN — dual-approved rehearsal, nothing posted to the ledger."
                      : payout.status === "EXECUTED"
                        ? "EXECUTED — Dr Promoter.Payable / Cr Safeguarded.Bank posted by two distinct approvers; the sheet recomputes still exact (outstanding → 0)."
                        : "The payout line is prepared from the live sheet — a drifting sheet never pays."}
                  </p>
                </div>
              )}
              {payoutRow && (
                <p className="text-[10px] text-[#6E6148]">
                  house-wide: {payoutMetrics?.payouts.executed ?? 0} executed · {payoutMetrics?.payouts.dry_runs ?? 0} dry runs · every line three-way matched: {payoutMetrics?.all_match ? "YES" : "NO"} · single-approver releases: {payoutMetrics?.single_approver_releases ?? "—"}
                </p>
              )}
            </CardContent>
          </Card>

          {/* ---- fraud v1 ---- */}
          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-outfit text-sm font-semibold text-[#FAF5EC] flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#F6C453]" aria-hidden /> Fraud v1 — the bot wall
                </h3>
                {fraud && (
                  <Badge className={`bg-[#221A12] border text-[10px] ${fraud.bot_blocked.verdict === "BOTS BLOCKED" ? "border-[#2E9C83]/50 text-[#2E9C83]" : "border-[#3A2E1E] text-[#8A7A5C]"}`}>
                    {fraud.bot_blocked.verdict}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[#8A7A5C]">
                Velocity: max {fraud?.rules.velocity.limit ?? 3} order sessions per device per {Math.round((fraud?.rules.velocity.window_ms ?? 60_000) / 1000)}s ·
                blocklist cooldown {Math.round((fraud?.rules.blocklist_cooldown_ms ?? 300_000) / 1000)}s ·
                captcha abuse invalidates after {fraud?.rules.captcha_max_attempts ?? 3} wrong answers. POS is the
                supervised staff channel — a busy box office is not a bot.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="h-8 bg-[#E8505A] text-[#FAF5EC] hover:bg-[#C7434C] font-semibold" disabled={busy !== null || !shift} onClick={() => void fireBot()}>
                  {busy === "bot" ? <Loader2 className="h-3 w-3 animate-spin mr-1" aria-hidden /> : <Ban className="h-3 w-3 mr-1" aria-hidden />} Simulate bot attack (12 rapid orders)
                </Button>
              </div>
              {botRun && (
                <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 px-3.5 py-3 space-y-1.5">
                  <p className="text-[11px] font-mono text-[#C9B896]">
                    fired {botRun.fired} · passed {botRun.passed} (honest retry margin) · 429 FRAUD_VELOCITY × {botRun.s429} · 403 FRAUD_BLOCKED × {botRun.s403}
                  </p>
                  <p className="text-[10px] text-[#6E6148]">
                    completed orders from blocklisted tokens: {fraud?.bot_blocked.paid_orders_from_blocked_tokens ?? "—"} (asserted from the orders table — a blocked token can still buy nothing)
                  </p>
                </div>
              )}
              {fraud && fraud.recent.length > 0 && (
                <div className="max-h-40 overflow-y-auto thin-scrollbar space-y-1">
                  {fraud.recent.slice(0, 6).map((e) => (
                    <p key={e.id} className="text-[10px] font-mono text-[#6E6148] flex items-baseline gap-1.5">
                      <span className={e.action === "BLOCKED" ? "text-[#E8505A]" : "text-[#E8821E]"}>{e.kind}</span>
                      <span className="truncate">{e.device_token} — {e.detail.slice(0, 90)}</span>
                    </p>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
