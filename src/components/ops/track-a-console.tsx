"use client";

/**
 * Track A console — Phase 0 execution evidence (master plan views 24, 14, 9):
 * the eight master acceptance gates, the monorepo map, the Sprint S1 RBAC
 * matrix runner, live engine stats, ledger invariants and the three-way
 * reconciliation — the G6 "platform skeleton" evidence bundle.
 */

import { useCallback, useEffect, useState } from "react";
import {
  Activity, Boxes, CheckCircle2, CircleDashed, FileSpreadsheet, FlaskConical,
  Landmark, Loader2, Play, RefreshCcw, Scale, ShieldCheck, XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { EngineError, engineFetch, fmtMinor, type Role } from "@/lib/engine";

/* ---------------- gates (view 24) ---------------- */

const GATES = [
  { id: "G1", name: "Legal & clean-room", owner: "Counsel", due: "Week 6", status: "scheduled", note: "Counsel retained; clean-room program; teardown matrix sign-off; Pass FTO memo" },
  { id: "G2", name: "Entity & banking", owner: "COO", due: "Week 10", status: "scheduled", note: "ZW + ZA entities; safeguarded client-money accounts in both markets" },
  { id: "G3", name: "Payments", owner: "CTO", due: "Week 10", status: "in_progress", note: "4 PSP agreements (Paynow, Paystack, Stripe, PayPal); sandbox adapters integrated end-to-end below" },
  { id: "G4", name: "Team", owner: "Founder", due: "Week 12", status: "scheduled", note: "Core 8 hired and onboarded" },
  { id: "G5", name: "Supply", owner: "COO", due: "Week 12", status: "scheduled", note: "40 anchor promoter LOIs — 20 ZW (incl. faith organizers) + 20 ZA" },
  { id: "G6", name: "Platform skeleton", owner: "CTO", due: "Week 12", status: "in_progress", note: "Monorepo + CI; TrailBase schema v1; RBAC; dev environment — evidence below" },
  { id: "G7", name: "Operations drill", owner: "COO", due: "Week 12", status: "demo_ready", note: "Offline scanner kit + POS + signed admission manifest — gate console live" },
  { id: "G8", name: "Baseline & capital", owner: "Founder", due: "Week 12", status: "scheduled", note: "W4 baseline locked; investor pack; PRE-RAISE items closed" },
] as const;

const STATUS_META: Record<string, { label: string; className: string }> = {
  scheduled: { label: "SCHEDULED", className: "border-[#6E6148]/60 text-[#8A7A5C]" },
  in_progress: { label: "IN PROGRESS", className: "border-[#F6C453]/60 text-[#F6C453]" },
  demo_ready: { label: "DEMO READY", className: "border-[#E8821E]/60 text-[#E8821E]" },
  done: { label: "DONE", className: "border-[#2E9C83]/60 text-[#2E9C83]" },
};

/* ---------------- monorepo map (view 9) ---------------- */

const PACKAGES = [
  { name: "engine/", lang: "Rust", desc: "On-sale engine: atomic holds, waiting room, allocation, all-in pricing", loc: "1,042" },
  { name: "ledger/", lang: "Rust", desc: "REA double-entry: event schemas, postings, split rules, journal", loc: "946" },
  { name: "adapters/", lang: "Rust", desc: "paynow · paystack · stripe · paypal behind one PaymentRail trait", loc: "1,206" },
  { name: "pass/", lang: "Rust", desc: "Credentials: issuance, 30s rotation, revocation, signed manifests", loc: "495" },
  { name: "edge/", lang: "Rust", desc: "Venue sync: hash-chained snapshots, causal upload, conflict classification", loc: "329" },
  { name: "web/", lang: "TypeScript", desc: "Next.js PWA — this app: fan journey, passes, gate ops, console", loc: "this" },
  { name: "ops/", lang: "Terraform+", desc: "af-south-1 + EU DR, runbooks, load tests, docker dev stack", loc: "281" },
];

/* ---------------- RBAC matrix runner (view 14 S1) ---------------- */

interface MatrixRow {
  role: Role;
  method: string;
  path: string;
  expect: number;
  body?: Record<string, unknown>;
  got?: number;
  pass?: boolean;
}

const MATRIX: MatrixRow[] = [
  { role: "fan", method: "GET", path: "/api/promoter/events", expect: 403 },
  { role: "fan", method: "POST", path: "/api/gate/scan", expect: 403 },
  { role: "fan", method: "POST", path: "/api/admin/reseed", expect: 403 },
  { role: "promoter", method: "POST", path: "/api/admin/reseed", expect: 403 },
  { role: "staff", method: "POST", path: "/api/admin/reseed", expect: 403 },
  { role: "staff", method: "GET", path: "/api/ops/stats", expect: 403 },
  { role: "staff", method: "POST", path: "/api/gate/scan", expect: 200, body: { code: "ZZZZZZZZZZ", lane: "probe", steward_id: "matrix" } },
  { role: "promoter", method: "GET", path: "/api/promoter/events", expect: 200 },
  { role: "admin", method: "GET", path: "/api/ops/stats", expect: 200 },
];

async function probe(row: MatrixRow): Promise<MatrixRow> {
  try {
    await engineFetch(row.path, { method: row.method, role: row.role, body: row.method === "POST" ? (row.body ?? {}) : undefined });
    return { ...row, got: 200, pass: row.expect === 200 };
  } catch (e) {
    const status = e instanceof EngineError ? e.status : 0;
    return { ...row, got: status, pass: status === row.expect };
  }
}

/* ---------------- stats types ---------------- */

interface Stats {
  orders: Record<string, number>;
  holds: Record<string, number>;
  rails: { rail: string; intents: number; captures: number; deduped_webhooks: number }[];
  passes: Record<string, number>;
  gate: Record<string, number>;
  ledger: {
    journal_len: number;
    invariants: {
      journal_monotonic: boolean;
      postings_balanced: boolean;
      no_negative_balances: boolean;
      refunds_within_captured: boolean;
    };
  };
  engine: {
    hold_ttl_secs: number;
    payment_ttl_secs: number;
    waiting_room_threshold: number;
    per_token_limit: number;
    holds_le_inventory: boolean;
  };
}

interface ReconRow {
  rail: string;
  ledger_gross: number;
  psp_gross: number;
  psp_net: number;
  bank_net: number;
  match: boolean;
}

export function TrackAConsole() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recon, setRecon] = useState<{ ok: boolean; rows: ReconRow[]; discrepancies: string[] } | null>(null);
  const [matrix, setMatrix] = useState<MatrixRow[] | null>(null);
  const [matrixBusy, setMatrixBusy] = useState(false);
  const [journal, setJournal] = useState<{ seq: number; kind: string; event_key: string; created_at: string }[] | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await engineFetch<Stats>("/api/ops/stats", { role: "admin" });
      setStats(s);
      const r = await engineFetch<{ ok: boolean; rows: ReconRow[]; discrepancies: string[] }>("/api/ops/reconciliation", { role: "admin" });
      setRecon(r);
      const j = await engineFetch<{ journal: { seq: number; kind: string; event_key: string; created_at: string }[] }>("/api/ledger/journal", { role: "admin" });
      setJournal(j.journal.slice(-12).reverse());
    } catch {
      /* console is read-only evidence; keep last values */
    }
  }, []);

  useEffect(() => {
    // poll engine stats; setState lands in the promise callback
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const id = setInterval(() => void load(), 6000);
    return () => clearInterval(id);
  }, [load]);

  const runMatrix = async () => {
    setMatrixBusy(true);
    const results: MatrixRow[] = [];
    for (const row of MATRIX) {
      results.push(await probe(row));
      setMatrix([...results]);
    }
    setMatrixBusy(false);
  };

  const invariantList = stats
    ? [
        { label: "Journal monotonic (append-only)", ok: stats.ledger.invariants.journal_monotonic },
        { label: "Postings sum to zero (every event)", ok: stats.ledger.invariants.postings_balanced },
        { label: "No negative balances", ok: stats.ledger.invariants.no_negative_balances },
        { label: "Σ refunds ≤ captured", ok: stats.ledger.invariants.refunds_within_captured },
        { label: "Holds ≤ inventory (zero oversell)", ok: stats.engine.holds_le_inventory },
      ]
    : [];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* header */}
      <div className="rounded-2xl border border-[#3A2E1E] bg-gradient-to-r from-[#2A2117] to-[#241B12] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#C9A96A] font-mono">Phase 0 · Track A · Rust + TrailBase platform skeleton</p>
            <h1 className="font-outfit text-2xl font-bold text-[#FAF5EC] mt-1">Execution console</h1>
            <p className="text-sm text-[#8A7A5C] mt-1 max-w-xl">
              Gate G6 evidence: monorepo + CI, TrailBase schema v1, RBAC matrix, deployed dev environment —
              with the Rust domain rules running live (engine-core on SQLite projection; PostgreSQL is the
              financial authority in production, Rule R3).
            </p>
          </div>
          <div className="flex gap-2">
            <a href="/blueprint/tickethive-phase0-master-plan.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10">
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Master plan (25 views)
              </Button>
            </a>
            <a href="/blueprint/tickethive-venture-blueprint.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10">
                Venture blueprint (51 views)
              </Button>
            </a>
          </div>
        </div>
      </div>

      {/* gates */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#F6C453]" aria-hidden /> Master acceptance gates — view 24
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2.5 md:grid-cols-2">
            {GATES.map((g) => (
              <div key={g.id} className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-sm font-semibold text-[#FAF5EC]">
                    <span className="font-mono text-[#F6C453] mr-2">{g.id}</span>{g.name}
                  </p>
                  <Badge variant="outline" className={STATUS_META[g.status].className}>{STATUS_META[g.status].label}</Badge>
                </div>
                <p className="text-[11px] text-[#8A7A5C] leading-relaxed">{g.note}</p>
                <p className="text-[10px] text-[#6E6148] mt-1.5 font-mono">{g.owner} · due {g.due}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#6E6148] mt-3">
            Partial passes require a written founder waiver naming the gate, the risk accepted and the compensation (view 24 DECISION).
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* monorepo map */}
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Boxes className="h-4 w-4 text-[#F6C453]" aria-hidden /> Monorepo — seven packages (view 9)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {PACKAGES.map((p) => (
              <div key={p.name} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-sm text-[#F6C453]">{p.name}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-[#3A2E1E] text-[#8A7A5C] text-[10px]">{p.lang}</Badge>
                    {p.loc !== "this" && <span className="text-[10px] text-[#6E6148] font-mono">{p.loc} LOC</span>}
                  </div>
                </div>
                <p className="text-[11px] text-[#8A7A5C] mt-1">{p.desc}</p>
              </div>
            ))}
            <p className="text-[11px] text-[#6E6148] pt-1">
              CI: fmt + clippy -D warnings + cargo test + web build; staging auto-deploy from main (S1).
              Property tests: postings sum to zero · no negative balances · Σ refunds ≤ captured (view 16).
            </p>
          </CardContent>
        </Card>

        {/* RBAC matrix + engine stats */}
        <div className="space-y-6">
          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardHeader className="pb-2">
              <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S1 — RBAC matrix test
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-[#8A7A5C] mb-3">
                &quot;fan 403 on promoter routes, staff 403 on admin&quot; — live probes against the engine:
              </p>
              <Button size="sm" className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold" disabled={matrixBusy} onClick={() => void runMatrix()}>
                {matrixBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                Run matrix ({MATRIX.length} probes)
              </Button>
              {matrix && (
                <div className="mt-3 rounded-lg border border-[#3A2E1E] bg-[#221A12] divide-y divide-[#2A2117]">
                  {matrix.map((m, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-1.5 text-xs">
                      <span className="font-mono text-[#C9B896]">{m.role} → {m.method} {m.path}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[#6E6148]">{m.got ?? "…"}</span>
                        {m.pass === undefined ? (
                          <CircleDashed className="h-3.5 w-3.5 text-[#6E6148]" aria-hidden />
                        ) : m.pass ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83]" aria-hidden />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-[#E8505A]" aria-hidden />
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardHeader className="pb-2">
              <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#F6C453]" aria-hidden /> Engine-core — live stats
                <button onClick={() => void load()} className="ml-auto text-[#6E6148] hover:text-[#F6C453]" aria-label="Refresh stats">
                  <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!stats ? (
                <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Orders", value: Object.entries(stats.orders).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                      { label: "Holds", value: Object.entries(stats.holds).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                      { label: "Passes", value: Object.entries(stats.passes).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                    ].map((s) => (
                      <div key={s.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{s.label}</p>
                        <p className="text-[11px] font-mono text-[#FAF5EC] mt-1 leading-relaxed">{s.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C] mb-2">Rails — ACCEPT · CONFIRM · dedup</p>
                    <div className="space-y-1">
                      {stats.rails.map((r) => (
                        <div key={r.rail} className="flex items-center justify-between text-xs">
                          <span className="font-mono text-[#C9B896]">{r.rail}</span>
                          <span className="font-mono text-[#8A7A5C]">{r.intents} intents · {r.captures} captures · {r.deduped_webhooks} deduped</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C] mb-2">Ledger invariants — journal {stats.ledger.journal_len} events (view 16)</p>
                    <div className="space-y-1">
                      {invariantList.map((inv) => (
                        <div key={inv.label} className="flex items-center justify-between text-xs">
                          <span className="text-[#A89878]">{inv.label}</span>
                          {inv.ok ? (
                            <span className="text-[#2E9C83] font-mono text-[11px] flex items-center gap-1"><CheckCircle2 className="h-3 w-3" aria-hidden /> PASS</span>
                          ) : (
                            <span className="text-[#E8505A] font-mono text-[11px] flex items-center gap-1"><XCircle className="h-3 w-3" aria-hidden /> FAIL</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* reconciliation */}
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Scale className="h-4 w-4 text-[#F6C453]" aria-hidden /> Three-way reconciliation — view 11
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-[#8A7A5C] mb-3">TicketHive Ledger ↔ PSP reports ↔ safeguarded bank statement:</p>
            {!recon ? (
              <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
            ) : (
              <div className="space-y-2">
                <div className={`rounded-lg border p-3 ${recon.ok ? "border-[#2E9C83]/50 bg-[#2E9C83]/10" : "border-[#E8505A]/50 bg-[#E8505A]/10"}`}>
                  <p className={`text-sm font-semibold ${recon.ok ? "text-[#2E9C83]" : "text-[#E8505A]"}`}>
                    {recon.ok ? "Zero discrepancies — 100% T+1 accuracy" : `${recon.discrepancies.length} discrepancies`}
                  </p>
                </div>
                {recon.rows.map((r) => (
                  <div key={r.rail} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-mono text-[#C9B896]">{r.rail}</span>
                    <span className="font-mono text-[#8A7A5C]">
                      ledger {fmtMinor(r.ledger_gross)} · psp {fmtMinor(r.psp_gross)} · bank {fmtMinor(r.bank_net)}
                    </span>
                    {r.match ? <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83]" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-[#E8505A]" aria-hidden />}
                  </div>
                ))}
                {recon.rows.length === 0 && <p className="text-xs text-[#6E6148] text-center py-2">No captures yet — buy a ticket and run recon.</p>}
              </div>
            )}
          </CardContent>
        </Card>

        {/* journal */}
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Landmark className="h-4 w-4 text-[#F6C453]" aria-hidden /> REA journal — append-only (view 10)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-[#8A7A5C] mb-3">Immutable economic events; reversals append compensating events:</p>
            <div className="max-h-64 overflow-y-auto pr-1 space-y-1.5 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
              {!journal ? (
                <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
              ) : journal.length === 0 ? (
                <p className="text-xs text-[#6E6148] text-center py-2">Journal empty — place a hold to see events append.</p>
              ) : (
                journal.map((e) => (
                  <div key={e.seq} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] px-3 py-2 text-xs flex items-center justify-between gap-2">
                    <span className="font-mono text-[#6E6148]">#{e.seq}</span>
                    <span className="font-mono text-[#F6C453]">{e.kind}</span>
                    <span className="text-[#8A7A5C] truncate">{e.event_key}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Separator className="bg-[#3A2E1E]" />
      <p className="text-[11px] text-[#6E6148] leading-relaxed">
        Build order (Rule R4): web/PWA surfaces first (discovery → event → all-in price → hold → pay → pass), then box
        office/offline, then WhatsApp/USSD, then native apps. Clean-room rule R5: features and ideas are fair game; code,
        patents, trademarks and proprietary assets are not.
      </p>
    </div>
  );
}
