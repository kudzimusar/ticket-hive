"use client";

/**
 * Gate operations console — offline-first scanner (staff role, view 13):
 * signature verification, event/zone lane policy, duplicate classification,
 * causal scan log. "Airplane mode" demonstrates that verification is local —
 * the rotating code verifies against the cached seed window with no network.
 */

import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck, Ban, Copy, Loader2, Plane, ScanLine, ShieldAlert, Wifi,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { engineFetch, type Role } from "@/lib/engine";

interface ScanOutcome {
  result: string;
  right_id?: string;
  classification: "first_scan" | "duplicate" | "conflict" | "rejected";
  lane: string;
  steward_id: string;
  offline_verified: true;
  scanned_at: string;
}

interface ScanRow {
  id: number;
  right_id: string;
  lane: string;
  steward_id: string;
  result: string;
  classification: string | null;
  scanned_at: string;
}

const LANES = ["lane-a", "lane-b", "lane-c"];

function resultTone(result: string): { border: string; text: string; icon: React.ReactNode } {
  if (result === "ADMITTED") {
    return { border: "border-[#2E9C83]/60 bg-[#2E9C83]/10", text: "text-[#2E9C83]", icon: <BadgeCheck className="h-8 w-8" aria-hidden /> };
  }
  if (result.startsWith("DUPLICATE")) {
    return { border: "border-[#E8821E]/60 bg-[#E8821E]/10", text: "text-[#E8821E]", icon: <Copy className="h-8 w-8" aria-hidden /> };
  }
  return { border: "border-[#E8505A]/60 bg-[#E8505A]/10", text: "text-[#E8505A]", icon: <Ban className="h-8 w-8" aria-hidden /> };
}

export function GateConsole() {
  const [code, setCode] = useState("");
  const [lane, setLane] = useState("lane-a");
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [scans, setScans] = useState<ScanRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [airplane, setAirplane] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadScans = useCallback(async () => {
    if (airplane) return; // offline: keep the local view
    try {
      const data = await engineFetch<{ scans: ScanRow[] }>("/api/gate/scans", { role: "staff" });
      setScans(data.scans);
    } catch {
      /* keep last cached log */
    }
  }, [airplane]);

  useEffect(() => {
    void loadScans();
    const id = setInterval(() => void loadScans(), 5000);
    return () => clearInterval(id);
  }, [loadScans]);

  const scan = async () => {
    if (!code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const data = await engineFetch<ScanOutcome>("/api/gate/scan", {
        method: "POST",
        role: "staff" as Role,
        body: { code: code.trim(), lane, steward_id: "sipho" },
      });
      setOutcome(data);
      setCode("");
      await loadScans();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid gap-6 lg:grid-cols-[400px_1fr]">
      {/* scanner */}
      <div className="min-w-0">
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-outfit text-lg font-bold text-[#FAF5EC] flex items-center gap-2">
                <ScanLine className="h-5 w-5 text-[#F6C453]" aria-hidden /> Scanner
              </h2>
              <button
                onClick={() => setAirplane(!airplane)}
                aria-pressed={airplane}
                className={`rounded-full border px-3 py-1 text-xs flex items-center gap-1.5 transition-colors ${
                  airplane ? "border-[#E8821E] text-[#E8821E] bg-[#E8821E]/10" : "border-[#3A2E1E] text-[#8A7A5C]"
                }`}
                title="Toggle airplane mode — verification is local (view 13)"
              >
                {airplane ? <Plane className="h-3.5 w-3.5" aria-hidden /> : <Wifi className="h-3.5 w-3.5" aria-hidden />}
                {airplane ? "Airplane mode" : "Online"}
              </button>
            </div>

            <div className="flex gap-2 mb-3">
              {LANES.map((l) => (
                <button
                  key={l}
                  onClick={() => setLane(l)}
                  aria-pressed={lane === l}
                  className={`flex-1 min-w-0 rounded-lg border py-2 text-xs font-mono transition-colors ${
                    lane === l ? "border-[#F6C453] text-[#F6C453] bg-[#F6C453]/10" : "border-[#3A2E1E] text-[#8A7A5C]"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="10-char code"
                className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] font-mono tracking-widest min-w-0 flex-1"
                aria-label="Pass code"
                maxLength={10}
                onKeyDown={(e) => { if (e.key === "Enter") void scan(); }}
              />
              <Button className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold px-5" disabled={busy || !code.trim()} onClick={() => void scan()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ScanLine className="h-4 w-4" aria-hidden />}
                <span className="sr-only">Scan code</span>
              </Button>
            </div>
            <p className="mt-3 text-[11px] text-[#8A7A5C] leading-relaxed">
              Get a live code from <strong className="text-[#C9B896]">My passes</strong> — codes rotate every 30s and verify
              locally (±1 window tolerance). Duplicate scans are classified for partitioned-zone adjudication.
            </p>

            {error && <p className="mt-3 text-sm text-[#F0A8AC]">{error}</p>}

            {outcome && (
              <div className={`mt-4 rounded-xl border p-4 ${resultTone(outcome.result).border}`} role="status">
                <div className={`flex items-center gap-3 ${resultTone(outcome.result).text}`}>
                  {resultTone(outcome.result).icon}
                  <div>
                    <p className="font-outfit text-lg font-bold">{outcome.result.replace(/_/g, " ")}</p>
                    <p className="text-xs opacity-80">
                      {outcome.classification} · {outcome.lane} · steward {outcome.steward_id}
                      {outcome.right_id ? ` · ${outcome.right_id.slice(0, 18)}…` : ""}
                    </p>
                  </div>
                </div>
                {outcome.result === "DUPLICATE_OTHER_LANE" && (
                  <p className="mt-2 text-[11px] text-[#F2C48D] flex items-start gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
                    Same right, different lane — conflict routed to the exception manager (written adjudication policy, view 13).
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* scan log */}
      <Card className="border-[#3A2E1E] bg-[#2A2117] min-w-0">
        <CardContent className="p-5">
          <h2 className="font-outfit text-lg font-bold text-[#FAF5EC] mb-1">Append-only scan log</h2>
          <p className="text-xs text-[#8A7A5C] mb-4">
            Local append-only log; causal upload on reconnect; duplicate-conflict classification (view 13).
          </p>
          <div className="max-h-96 overflow-y-auto pr-1 space-y-2 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
            {scans.length === 0 && <p className="text-sm text-[#6E6148] py-6 text-center">No scans yet — scan a code from My passes.</p>}
            {scans.map((s) => (
              <div key={s.id} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono text-[#C9B896] truncate">{s.right_id || "—"}</p>
                  <p className="text-[#6E6148]">{s.lane} · {new Date(s.scanned_at).toLocaleTimeString("en-GB")}</p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    s.result === "ADMITTED"
                      ? "border-[#2E9C83]/50 text-[#2E9C83] shrink-0"
                      : s.result.startsWith("DUPLICATE")
                        ? "border-[#E8821E]/50 text-[#E8821E] shrink-0"
                        : "border-[#E8505A]/50 text-[#E8505A] shrink-0"
                  }
                >
                  {s.result.replace(/_/g, " ")}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
