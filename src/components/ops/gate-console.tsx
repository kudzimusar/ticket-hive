"use client";

/**
 * TicketHive scanner app — the steward's device (S6, master plan view 13
 * field procedure). This is the real offline-first field device, not a
 * simulation of one: every scan is verified LOCALLY in the browser with Web
 * Crypto against the cached issuer key-set snapshot (zero network calls —
 * airplane mode is the normal operating posture), scans/POS/paper land in an
 * append-only local log, and reconnect drains a signed, hash-chained batch
 * to the engine for causal classification (duplicates benign · conflicts →
 * exception manager with a written adjudication). Mirrors platform/pass
 * (rotation/revocation) and platform/edge (snapshot/sync) via
 * src/lib/field-device.ts.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeCheck, Ban, BookCheck, Copy, Plane, RefreshCw, ScanLine, ShieldAlert,
  Smartphone, Ticket, Upload, Wallet, Wifi, XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { engineFetch } from "@/lib/engine";
import {
  FieldDeviceClient, type FieldBootstrap, type FieldScanOutcome, type SignedBatch,
} from "@/lib/field-device";

interface ExceptionRow {
  id: number;
  event_id: string;
  right_id: string;
  lane_a: string;
  lane_b: string;
  reason: string;
  status: string;
  adjudication: string | null;
  created_at: string;
}

interface CloseoutReport {
  ok: boolean;
  event_id: string;
  lanes: {
    lane: string;
    serials: { assigned: number; next: number; gaps: boolean; duplicates: boolean };
    cash: { sales: number; total_minor: number; ccy: string };
    digital: { admitted: number; duplicates: number; conflicts: number; paper: number };
  }[];
  chains: { device_id: string; lane: string; batches: number; chain_ok: boolean }[];
  exceptions: { total: number; open: number; adjudicated: number };
  totals: { expected: number; admitted: number; assisted_paper: number; admitted_total: number; within_manifest: boolean };
}

function resultTone(result: string) {
  if (result === "ADMITTED") return { ring: "border-[#2E9C83]/70 bg-[#2E9C83]/10", text: "text-[#2E9C83]", icon: <BadgeCheck className="h-10 w-10" aria-hidden /> };
  if (result.startsWith("DUPLICATE")) return { ring: "border-[#E8821E]/70 bg-[#E8821E]/10", text: "text-[#E8821E]", icon: <Copy className="h-10 w-10" aria-hidden /> };
  if (result === "REJECTED_DEVICE_WINDOW_EXPIRED") return { ring: "border-[#C9A96A]/70 bg-[#C9A96A]/10", text: "text-[#C9A96A]", icon: <BookCheck className="h-10 w-10" aria-hidden /> };
  return { ring: "border-[#E8505A]/70 bg-[#E8505A]/10", text: "text-[#E8505A]", icon: <Ban className="h-10 w-10" aria-hidden /> };
}

const fmtMinor = (minor: number, ccy: string) => `${ccy === "ZAR" ? "R" : "$"}${(minor / 100).toFixed(2)}`;

export function GateConsole() {
  /* device + provisioning */
  const [device, setDevice] = useState<FieldDeviceClient | null>(null);
  const [lane, setLane] = useState("");
  const [steward, setSteward] = useState("");
  const [bootBusy, setBootBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* operating posture */
  const [airplane, setAirplane] = useState(true); // the gates are offline by default
  const [tick, setTick] = useState(0);

  /* scanning */
  const [code, setCode] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [lastScan, setLastScan] = useState<FieldScanOutcome | null>(null);
  const [fanCode, setFanCode] = useState<{ code: string; holder: string } | null>(null);
  const [fanBusy, setFanBusy] = useState(false);

  /* cash + paper */
  const [posTier, setPosTier] = useState("");
  const [posQty, setPosQty] = useState(1);
  const [posSeats, setPosSeats] = useState("");
  const [lastSale, setLastSale] = useState<{ float_serial: number; amount_minor: number; ccy: string; receipt_code?: string; seats_left?: number } | null>(null);

  /* sync + housekeeping */
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResult, setSyncResult] = useState<Record<string, any> | null>(null);
  const [unsyncedBatch, setUnsyncedBatch] = useState<SignedBatch | null>(null);
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([]);
  const [closeout, setCloseout] = useState<CloseoutReport | null>(null);
  const [houseBusy, setHouseBusy] = useState(false);

  const codeRef = useRef<HTMLInputElement>(null);

  /* restore a persisted device (mid-event refresh loses nothing) + 1s ticker */
  useEffect(() => {
    void FieldDeviceClient.restore().then((d) => {
      if (d) {
        setDevice(d);
        setPosTier(d.tiers[0]?.id ?? "");
      }
    });
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const bootstrap = async () => {
    if (!lane.trim() || !steward.trim()) {
      setError("lane and steward id are required to provision a device");
      return;
    }
    setBootBusy(true);
    setError(null);
    try {
      const r = await engineFetch<{ bootstrap: FieldBootstrap }>("/api/field/bootstrap", {
        method: "POST",
        role: "staff",
        body: { lane: lane.trim(), steward_id: steward.trim(), ...(posSeats.trim() ? { pos_seats: Math.max(0, Math.floor(Number(posSeats))) } : {}) },
      });
      const d = new FieldDeviceClient(r.bootstrap);
      setDevice(d);
      setPosTier(r.bootstrap.tiers[0]?.id ?? "");
      setLastScan(null);
      setFanCode(null);
      setSyncResult(null);
      setUnsyncedBatch(null);
      setCloseout(null);
      setExceptions([]);
      setAirplane(true); // provision online, then walk to the gates — offline
      codeRef.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "bootstrap failed");
    } finally {
      setBootBusy(false);
    }
  };

  const wipe = () => {
    FieldDeviceClient.wipe();
    setDevice(null);
    setLastScan(null);
    setFanCode(null);
    setSyncResult(null);
    setUnsyncedBatch(null);
    setCloseout(null);
    setExceptions([]);
    setError(null);
  };

  /** Scan is ALWAYS local — airplane mode is the normal posture (view 13). */
  const doScan = async (raw?: string) => {
    const value = (raw ?? code).trim().toUpperCase();
    if (!device || !value) return;
    setScanBusy(true);
    try {
      const outcome = await device.scan(value);
      setLastScan(outcome);
      if (!raw) setCode("");
    } finally {
      setScanBusy(false);
    }
  };

  /** Demo helper — the FAN's phone shows a rotating code; fetch one to scan. */
  const grabFanCode = async () => {
    if (!device) return;
    const entry = device.keySet.entries.find((e) => e.status === "ACTIVE");
    if (!entry) {
      setError("no ACTIVE rights in the cached key set — buy a ticket first (fan tab), then provision");
      return;
    }
    setFanBusy(true);
    setError(null);
    try {
      const r = await engineFetch<{ code: string }>(`/api/passes/${entry.right_id}/display`);
      setFanCode({ code: r.code, holder: entry.holder_label });
    } catch (e) {
      setError(e instanceof Error ? e.message : "fan code fetch failed");
    } finally {
      setFanBusy(false);
    }
  };

  const doPosSale = async () => {
    if (!device || !posTier) return;
    try {
      const sale = await device.posSale(posTier, posQty);
      setLastSale(sale);
    } catch (e) {
      setError(e instanceof Error ? e.message : "cash sale failed");
    }
  };

  const doPaperEntry = async () => {
    if (!device) return;
    await device.paperEntry("assisted entry — printed confirmation / no smartphone (WCAG 2.1 AA)");
  };

  /** Causal upload on reconnect — the signed batch is kept on failure. */
  const doSync = async () => {
    if (!device) return;
    let batch: SignedBatch | null = null;
    if (device.pending.length > 0) {
      batch = await device.buildBatch();
    } else if (unsyncedBatch) {
      batch = unsyncedBatch; // network retry — same signed batch
    } else {
      setSyncResult({ note: "nothing pending — the device log is already uploaded" });
      return;
    }
    setSyncBusy(true);
    try {
      const r = await engineFetch<Record<string, any>>("/api/field/sync", { method: "POST", role: "staff", body: { batch } });
      setSyncResult(r);
      setUnsyncedBatch(null);
    } catch (e) {
      setUnsyncedBatch(batch);
      setSyncResult({ error: e instanceof Error ? e.message : "sync failed — batch kept for retry" });
    } finally {
      setSyncBusy(false);
    }
  };

  const loadHousekeeping = useCallback(async () => {
    if (!device || airplane) return;
    setHouseBusy(true);
    try {
      const ex = await engineFetch<{ exceptions: ExceptionRow[] }>(
        `/api/field/exceptions?event_id=${encodeURIComponent(device.eventId)}`,
        { role: "staff" },
      );
      setExceptions(ex.exceptions ?? []);
      const co = await engineFetch<CloseoutReport>(
        `/api/field/closeout?event_id=${encodeURIComponent(device.eventId)}`,
        { role: "staff" },
      );
      setCloseout(co);
    } catch (e) {
      setError(e instanceof Error ? e.message : "housekeeping load failed");
    } finally {
      setHouseBusy(false);
    }
  }, [device, airplane]);

  const adjudicate = async (id: number) => {
    try {
      await engineFetch(`/api/field/exceptions/${id}/adjudicate`, {
        method: "POST",
        role: "staff",
        body: { decision: "Adjudicated from the scanner app: fan admitted once at the first-uploading lane; this lane's scan is the logged duplicate — right-to-admission fallback held (view 13)." },
      });
      await loadHousekeeping();
    } catch (e) {
      setError(e instanceof Error ? e.message : "adjudication failed");
    }
  };

  const windowRemaining = 30 - (Math.floor(Date.now() / 1000) % 30);
  const staleIn = device ? device.secondsToStale() : 0;
  const pendingCount = device?.pending.length ?? 0;
  const logRows = device ? [...device.log].reverse().slice(0, 60) : [];

  /* ---------------- provisioning (no device yet) ---------------- */
  if (!device) {
    return (
      <div className="max-w-md mx-auto">
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardContent className="p-6 space-y-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#C9A96A] font-mono">Gate ops · view 13 · offline-first</p>
              <h2 className="font-outfit text-xl font-bold text-[#FAF5EC] mt-1 flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-[#F6C453]" aria-hidden /> Provision a scanner
              </h2>
              <p className="text-sm text-[#8A7A5C] mt-2 leading-relaxed">
                Bootstrap pulls a signed admission manifest, a time-bounded key-set snapshot (with
                revocations) and a serialized cash float — after that the device verifies rotating
                codes <strong className="text-[#C9B896]">locally</strong>, network or not.
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="sc-lane" className="text-xs font-mono text-[#8A7A5C]">Lane / gate</label>
                <Input
                  id="sc-lane" value={lane} onChange={(e) => setLane(e.target.value)}
                  placeholder="lane-a" className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] font-mono mt-1"
                />
              </div>
              <div>
                <label htmlFor="sc-steward" className="text-xs font-mono text-[#8A7A5C]">Steward</label>
                <Input
                  id="sc-steward" value={steward} onChange={(e) => setSteward(e.target.value)}
                  placeholder="sipho" className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] font-mono mt-1"
                />
              </div>
            </div>
            <div>
              <label htmlFor="sc-pos-seats" className="text-xs font-mono text-[#8A7A5C]">
                Walk-up seats to reserve for this lane's POS (optional, S8)
              </label>
              <Input
                id="sc-pos-seats" value={posSeats} onChange={(e) => setPosSeats(e.target.value)} inputMode="numeric"
                placeholder="e.g. 8 — the offline device then sells ONLY these seats"
                className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] font-mono mt-1"
              />
            </div>
            {error && <p className="text-sm text-[#F0A8AC]" role="alert">{error}</p>}
            <Button
              className="w-full bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold h-11"
              disabled={bootBusy || !lane.trim() || !steward.trim()} onClick={() => void bootstrap()}
            >
              {bootBusy ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <ScanLine className="h-4 w-4" aria-hidden />}
              Bootstrap device
            </Button>
            <p className="text-[11px] text-[#8A7A5C] leading-relaxed">
              Needs an event with ACTIVE rights on the engine (buy a ticket on the fan tab first — or
              run a drill from Track A). The device provisions against the latest such event.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  /* ---------------- the scanner app ---------------- */
  return (
    <div className="max-w-md mx-auto space-y-4 pb-4">
      {/* device header */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs text-[#C9B896] truncate">{device.deviceId}</p>
              <p className="text-[11px] text-[#8A7A5C]">
                {device.lane} · steward {device.boot.device.steward_id} · event {device.eventId.slice(0, 14)}…
              </p>
            </div>
            <button
              onClick={() => setAirplane(!airplane)}
              aria-pressed={airplane}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs flex items-center gap-1.5 transition-colors ${
                airplane ? "border-[#E8821E] text-[#E8821E] bg-[#E8821E]/10" : "border-[#2E9C83]/60 text-[#2E9C83] bg-[#2E9C83]/10"
              }`}
              title="Airplane mode: scans verify locally (Web Crypto, zero network). Toggle to allow sync."
            >
              {airplane ? <Plane className="h-3.5 w-3.5" aria-hidden /> : <Wifi className="h-3.5 w-3.5" aria-hidden />}
              {airplane ? "Airplane" : "Online"}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center" aria-label="Device state">
            <div className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-2 py-1.5">
              <p className="text-[10px] text-[#8A7A5C]">code rotates in</p>
              <p className="font-mono text-sm text-[#F6C453]">{windowRemaining}s</p>
            </div>
            <div className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-2 py-1.5">
              <p className="text-[10px] text-[#8A7A5C]">key set valid</p>
              <p className={`font-mono text-sm ${staleIn > 120 ? "text-[#2E9C83]" : staleIn > 0 ? "text-[#E8821E]" : "text-[#E8505A]"}`}>
                {Math.floor(staleIn / 60)}:{String(staleIn % 60).padStart(2, "0")}
              </p>
            </div>
            <div className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-2 py-1.5">
              <p className="text-[10px] text-[#8A7A5C]">pending upload</p>
              <p className={`font-mono text-sm ${pendingCount ? "text-[#E8821E]" : "text-[#2E9C83]"}`}>{pendingCount}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* the scanner */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardContent className="p-4 space-y-3">
          <div className="flex gap-2">
            <Input
              ref={codeRef}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") void doScan(); }}
              placeholder="10-char code"
              maxLength={10}
              aria-label="Pass code"
              className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] font-mono tracking-[0.2em] text-lg h-12 min-w-0 flex-1"
            />
            <Button
              className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold h-12 px-5"
              disabled={scanBusy || !code.trim()} onClick={() => void doScan()} aria-label="Scan code"
            >
              {scanBusy ? <RefreshCw className="h-5 w-5 animate-spin" aria-hidden /> : <ScanLine className="h-5 w-5" aria-hidden />}
            </Button>
          </div>
          <p className="text-[11px] text-[#8A7A5C] leading-relaxed">
            Verified locally against the cached key set — <strong className="text-[#C9B896]">0 network calls</strong>,
            airplane mode or not. Codes rotate every 30s (±1 window tolerance); duplicates classify for
            partitioned-zone adjudication.
          </p>

          {lastScan && (
            <div className={`rounded-xl border p-4 ${resultTone(lastScan.result).ring}`} role="status" aria-live="polite">
              <div className={`flex items-center gap-3 ${resultTone(lastScan.result).text}`}>
                {resultTone(lastScan.result).icon}
                <div className="min-w-0">
                  <p className="font-outfit text-lg font-bold leading-tight">{lastScan.result.replace(/_/g, " ")}</p>
                  <p className="text-xs opacity-80 font-mono truncate">
                    {lastScan.classification} · {lastScan.right_id ? `${lastScan.right_id.slice(0, 16)}…` : "no match"}
                  </p>
                </div>
              </div>
              {lastScan.result === "DUPLICATE_OTHER_LANE" && (
                <p className="mt-2 text-[11px] text-[#F2C48D] flex items-start gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
                  Same right, different lane — conflict will be routed to the exception manager on sync (written adjudication, view 13).
                </p>
              )}
              {lastScan.result === "REJECTED_DEVICE_WINDOW_EXPIRED" && (
                <p className="mt-2 text-[11px] text-[#C9B896] flex items-start gap-1.5">
                  <BookCheck className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
                  Key-set validity is the fail-open bound — the device refuses to verify and routes the fan to assisted entry.
                </p>
              )}
            </div>
          )}

          {/* fan-side demo helper */}
          <div className="rounded-lg border border-dashed border-[#3A2E1E] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[#8A7A5C] flex items-center gap-1.5">
                <Ticket className="h-3.5 w-3.5" aria-hidden /> Fan-side helper (demo)
              </p>
              <Button
                variant="outline" size="sm" disabled={airplane || fanBusy} onClick={() => void grabFanCode()}
                className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 h-8"
                title={airplane ? "Go online to fetch a fan code (the fan's phone has its own connection)" : "Fetch the current rotating code of an ACTIVE right"}
              >
                {fanBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> : "Grab live code"}
              </Button>
            </div>
            {fanCode && (
              <button
                onClick={() => void doScan(fanCode.code)}
                className="mt-2 w-full rounded-lg border border-[#F6C453]/40 bg-[#F6C453]/5 px-3 py-2 text-left hover:bg-[#F6C453]/10 transition-colors"
                aria-label={`Scan fan code for ${fanCode.holder}`}
              >
                <p className="font-mono text-lg tracking-[0.25em] text-[#F6C453]">{fanCode.code}</p>
                <p className="text-[10px] text-[#8A7A5C]">{fanCode.holder} — tap to scan it at this lane</p>
              </button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* cash gate + assisted entry */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardContent className="p-4 space-y-3">
          <p className="text-xs font-semibold text-[#FAF5EC] flex items-center gap-1.5">
            <Wallet className="h-4 w-4 text-[#F6C453]" aria-hidden /> Cash gate + assisted entry (offline)
          </p>
          <div className="flex gap-2">
            <select
              value={posTier} onChange={(e) => setPosTier(e.target.value)} aria-label="Tier"
              className="flex-1 min-w-0 rounded-lg border border-[#3A2E1E] bg-[#221A12] text-[#FAF5EC] text-sm px-3 h-10"
            >
              {device.tiers.map((t) => (
                <option key={t.id} value={t.id}>{t.name} · {fmtMinor(t.price_minor, t.ccy)}</option>
              ))}
            </select>
            <select
              value={posQty} onChange={(e) => setPosQty(Number(e.target.value))} aria-label="Quantity"
              className="rounded-lg border border-[#3A2E1E] bg-[#221A12] text-[#FAF5EC] text-sm px-2 h-10"
            >
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>×{q}</option>)}
            </select>
            <Button
              variant="outline" disabled={!posTier} onClick={() => void doPosSale()}
              className="border-[#F6C453]/50 text-[#F6C453] hover:bg-[#F6C453]/10 h-10"
            >
              Sell
            </Button>
          </div>
          {lastSale && (
            <div className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-3 py-2 space-y-1">
              <p className="text-xs text-[#8A7A5C] font-mono">
                float serial #{lastSale.float_serial} · {fmtMinor(lastSale.amount_minor, lastSale.ccy)} — serialized, no gaps
              </p>
              {lastSale.receipt_code && (
                <p className="text-xs text-[#C9B896] font-mono">
                  receipt code <span className="text-[#F6C453] tracking-[0.2em]">{lastSale.receipt_code}</span> — printed on the ESC/POS receipt; the engine verifies it at sync (a forged code 422s)
                </p>
              )}
              {typeof lastSale.seats_left === "number" && lastSale.seats_left >= 0 && (
                <p className="text-[11px] text-[#6E6148] font-mono">
                  reserved walk-up pool: {lastSale.seats_left} seat(s) left — the device sells only what it owns
                </p>
              )}
            </div>
          )}
          <Button
            variant="outline" onClick={() => void doPaperEntry()}
            className="w-full border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 h-10"
          >
            <BookCheck className="h-4 w-4 mr-1.5" aria-hidden /> Assisted / paper entry (WCAG 2.1 AA)
          </Button>
        </CardContent>
      </Card>

      {/* sync on reconnect */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#FAF5EC] flex items-center gap-1.5">
              <Upload className="h-4 w-4 text-[#F6C453]" aria-hidden /> Causal upload on reconnect
            </p>
            <span className="text-[10px] font-mono text-[#8A7A5C]">signed · hash-chained · {pendingCount} pending</span>
          </div>
          <Button
            variant={airplane ? "outline" : "default"}
            disabled={airplane || syncBusy || (pendingCount === 0 && !unsyncedBatch)}
            onClick={() => void doSync()}
            title={airplane ? "Airplane mode — reconnect to upload" : "Drain the pending queue into a signed, hash-chained batch"}
            className={airplane ? "w-full font-semibold h-11 border-[#3A2E1E] text-[#6E6148]" : "w-full font-semibold h-11 bg-[#2E9C83] text-[#12241D] hover:bg-[#25806B]"}
          >
            {syncBusy ? <RefreshCw className="h-4 w-4 animate-spin mr-1.5" aria-hidden /> : <Upload className="h-4 w-4 mr-1.5" aria-hidden />}
            {unsyncedBatch ? "Retry upload (kept batch)" : "Upload signed batch"}
          </Button>
          {airplane && (
            <p className="text-[11px] text-[#8A7A5C]">
              Offline — records keep accumulating in the append-only local log; nothing is lost.
            </p>
          )}
          {syncResult && (
            <div className="rounded-lg border border-[#3A2E1E] bg-[#221A12] p-3 text-xs" role="status">
              {syncResult.error ? (
                <p className="text-[#F0A8AC] flex items-start gap-1.5">
                  <XCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden /> {String(syncResult.error)}
                </p>
              ) : syncResult.note ? (
                <p className="text-[#8A7A5C]">{String(syncResult.note)}</p>
              ) : (
                <div className="space-y-1">
                  <p className="text-[#2E9C83] font-semibold">
                    {syncResult.outcome === "duplicate_batch_benign" ? "replayed batch — benign duplicate" : "batch accepted"}
                  </p>
                  <p className="text-[#8A7A5C] font-mono text-[11px]">
                    scans: {syncResult.scans?.accepted ?? 0} accepted · {syncResult.scans?.benign_duplicates ?? 0} benign dup · {syncResult.scans?.conflicts ?? 0} conflicts
                    {" · "}pos {syncResult.pos_sales ?? 0} · paper {syncResult.paper ?? 0}
                  </p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* local log */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardContent className="p-4">
          <p className="text-xs font-semibold text-[#FAF5EC] mb-1">Append-only local log</p>
          <p className="text-[11px] text-[#8A7A5C] mb-3">
            Every local action, never rewritten — the tamper-evident input to the signed batch chain.
          </p>
          <div className="max-h-64 overflow-y-auto pr-1 space-y-1.5 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
            {logRows.length === 0 && <p className="text-sm text-[#6E6148] py-4 text-center">No records yet — scan a code or sell at the cash gate.</p>}
            {logRows.map((r, i) => {
              const stamp = r.type === "scan" ? r.scanned_at : r.type === "pos_sale" ? r.sold_at : r.recorded_at;
              const key = `${stamp}-${i}`;
              const isScan = r.type === "scan";
              const result = isScan ? r.result : r.type === "pos_sale" ? `CASH #${r.float_serial}` : "PAPER";
              return (
                <div key={key} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-[#C9B896] truncate">{isScan ? (r.right_id ? r.right_id.slice(0, 16) + "…" : "unknown") : r.type === "pos_sale" ? `${fmtMinor(r.amount_minor, r.ccy)}` : "assisted"}</span>
                  <span className="text-[#6E6148] shrink-0">{new Date(stamp).toLocaleTimeString("en-GB")}</span>
                  <Badge
                    variant="outline"
                    className={`shrink-0 ${
                      result === "ADMITTED" ? "border-[#2E9C83]/50 text-[#2E9C83]"
                        : result.startsWith("DUPLICATE") ? "border-[#E8821E]/50 text-[#E8821E]"
                        : result.startsWith("CASH") || result === "PAPER" ? "border-[#C9A96A]/50 text-[#C9A96A]"
                        : "border-[#E8505A]/50 text-[#E8505A]"
                    }`}
                  >
                    {result.replace(/_/g, " ")}
                  </Badge>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* housekeeping: exceptions + closeout (gate lead, online) */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#FAF5EC]">Exceptions &amp; closeout</p>
            <Button
              variant="outline" size="sm" disabled={airplane || houseBusy} onClick={() => void loadHousekeeping()}
              className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 h-8"
            >
              {houseBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> : "Load"}
            </Button>
          </div>
          {airplane && <p className="text-[11px] text-[#8A7A5C]">Online only — adjudications and closeout ride the engine.</p>}
          {exceptions.length > 0 && (
            <div className="space-y-2">
              {exceptions.slice(0, 5).map((ex) => (
                <div key={ex.id} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] p-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[#C9B896]">exception #{ex.id} · {ex.lane_a} ↔ {ex.lane_b}</span>
                    <Badge variant="outline" className={ex.status === "OPEN" ? "border-[#E8821E]/50 text-[#E8821E]" : "border-[#2E9C83]/50 text-[#2E9C83]"}>
                      {ex.status}
                    </Badge>
                  </div>
                  <p className="text-[#8A7A5C] mt-1 leading-relaxed">{ex.reason}</p>
                  {ex.status === "OPEN" ? (
                    <Button
                      variant="outline" size="sm" onClick={() => void adjudicate(ex.id)}
                      className="mt-2 border-[#E8821E]/50 text-[#E8821E] hover:bg-[#E8821E]/10 h-7 text-[11px]"
                    >
                      Adjudicate in writing (view 13)
                    </Button>
                  ) : (
                    <p className="text-[#6E6148] mt-1 italic">{ex.adjudication}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {closeout && (
            <div className={`rounded-lg border p-3 text-[11px] ${closeout.ok ? "border-[#2E9C83]/50 bg-[#2E9C83]/5" : "border-[#E8505A]/50 bg-[#E8505A]/5"}`}>
              <p className={`font-semibold ${closeout.ok ? "text-[#2E9C83]" : "text-[#E8505A]"}`}>
                Closeout {closeout.ok ? "GREEN" : "RED"} — admitted {closeout.totals.admitted} + {closeout.totals.assisted_paper} assisted ≤ {closeout.totals.expected} expected
              </p>
              <p className="text-[#8A7A5C] mt-1 font-mono">
                chains {closeout.chains.filter((c) => c.chain_ok).length}/{closeout.chains.length} verified ·
                {" "}exceptions {closeout.exceptions.adjudicated}/{closeout.exceptions.total} adjudicated
              </p>
              {closeout.lanes.map((l) => (
                <p key={l.lane} className="text-[#6E6148] mt-1 font-mono">
                  {l.lane}: cash {l.cash.sales} sales {fmtMinor(l.cash.total_minor, l.cash.ccy)} · serials {" "}
                  {l.serials.gaps || l.serials.duplicates ? "GAP/DUPE!" : "continuous"} · digital {l.digital.admitted} admitted / {l.digital.duplicates} dup / {l.digital.conflicts} conflict
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-lg border border-[#E8505A]/40 bg-[#E8505A]/10 p-3 flex items-start justify-between gap-2" role="alert">
          <p className="text-xs text-[#F0A8AC]">{error}</p>
          <button onClick={() => setError(null)} aria-label="Dismiss error" className="text-[#F0A8AC] shrink-0">
            <XCircle className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      <button
        onClick={wipe}
        className="w-full text-[11px] text-[#6E6148] hover:text-[#E8505A] transition-colors py-2"
        aria-label="Wipe device and re-provision"
      >
        End of event — wipe this device
      </button>
    </div>
  );
}
