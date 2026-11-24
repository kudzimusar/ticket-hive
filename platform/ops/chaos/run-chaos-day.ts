/**
 * Chaos-day runner — TicketHive quarterly cadence (master plan view 16 CHAOS).
 * Executes the scenario-card package committed at
 * platform/ops/chaos/chaos-day-1-2027-01-26.md.
 *
 * What one chaos day does:
 *   1. Health-checks engine-core (the live HTTP surface).
 *   2. Executes the scenario cards in package order — CX-1/2 (D1 on-sale),
 *      CX-3/5 (D2 rail failover + storm), CX-4/6 (D3 slow money + gate),
 *      CX-7 (CD1 compounded capstone) — every action riding the real service,
 *      every assertion reading the append-only ledger.
 *   3. Captures live posture, ledger invariants and three-way reconciliation
 *      after the compounded session (the at-rest audit is the detection).
 *   4. Evaluates red indicators — any card FAIL, invariant violation, recon
 *      mismatch or negative inventory → RED, founder escalation within 48h
 *      (view 25) and postmortem within 48h.
 *   5. Files an immutable markdown report in platform/ops/reports/.
 *
 * Usage:   bun platform/ops/chaos/run-chaos-day.ts [--trigger "label"]
 * Exit:    0 = GREEN · 1 = RED (escalation required) · 2 = engine down
 *
 * Schedule: quarterly. #1 armed 2026-11-21 for 2027-01-26 09:00 JST
 * (one-time automation); the monthly gate review (view 25) runs D1–D4 only —
 * chaos day adds the compounded capstone.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(dirname(import.meta.path), "..", "..", "..");
const BASE = "http://localhost:3021";
const ADMIN = { Authorization: "Bearer demo-admin", "Content-Type": "application/json" };
const TZ = "Asia/Tokyo";

/** Card → executable mapping (package "Scoring" table). */
const CARDS: { card: string; title: string; source: string; drill: string }[] = [
  { card: "CX-1", title: "On-sale surge & inventory seal", source: "onsale-runbook", drill: "D1" },
  { card: "CX-2", title: "Waiting-room stall & kill-switch rollback", source: "onsale-runbook", drill: "D1" },
  { card: "CX-3", title: "Rail degradation → contracted fallback (R2)", source: "psp-outage-runbook", drill: "D2" },
  { card: "CX-5", title: "Webhook storm: replay + forgery", source: "psp-outage-runbook", drill: "D2" },
  { card: "CX-4", title: "Slow money: delayed confirmation inside TTL", source: "psp-outage-runbook", drill: "D3" },
  { card: "CX-6", title: "Gate partition, duplicate adjudication, fail-closed revocation", source: "gate-ops-runbook", drill: "D3" },
  { card: "CX-7", title: "COMPOUNDED capstone: all three runbooks at once", source: "all three runbooks", drill: "CD1" },
];
const DRILL_ORDER = ["D1", "D2", "D3", "CD1"] as const;

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
};

const now = () => new Date();
const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, ...opts }).format(d);
const today = () => fmt(now(), { year: "numeric", month: "2-digit", day: "2-digit" });
const stamp = () => fmt(now(), { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

async function call<T>(path: string, init?: RequestInit, timeoutMs = 120_000): Promise<{ ok: boolean; status: number; data: T }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, { ...init, signal: ctrl.signal });
    let data: any = null;
    try { data = await res.json(); } catch { data = {}; }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(t);
  }
}

interface DrillStep { name: string; status: string; detail: string; ms: number }
interface DrillReport {
  run_id: string; drill_id: string; verdict: "PASS" | "FAIL"; runbook: string;
  summary: string; started_at: string; finished_at: string; duration_ms: number; steps: DrillStep[];
}
interface Invariants {
  journal_monotonic: boolean; postings_balanced: boolean; no_negative_balances: boolean;
  refunds_within_captured: boolean; details: { journal_len: number; unbalanced_events: string[]; negative_accounts: string[]; refund_violations: string[] };
}
interface Recon { ok: boolean; rows: { rail: string; ledger_gross: number; psp_gross: number; bank_net: number; psp_net: number; match: boolean }[]; discrepancies: string[] }
interface Stats {
  now: string; orders: Record<string, number>; holds: Record<string, number>;
  rails: { rail: string; intents: number; captures: number; deduped_webhooks: number }[];
  passes: Record<string, number>; gate: Record<string, number>;
  ledger: { journal_len: number; invariants: Invariants };
  seats?: { conservation_ok: boolean; violations: string[] }; // v2.7 (row 8): FREE == remaining per seated tier
  engine: { hold_ttl_secs: number; payment_ttl_secs: number; waiting_room_threshold: number; per_token_limit: number; negative_inventory_rows: number; holds_le_inventory: boolean };
}

const FAIL_FAST = 2;
async function main(): Promise<number> {
  const trigger = arg("trigger") ?? "quarterly cadence (automated, view 16)";
  console.log(`[chaos-day-1] ${today()} — trigger: ${trigger}`);

  /* 1 — engine health */
  let health: { ok: boolean; data: any } | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { health = await call("/api/health", undefined, 5_000); if (health.ok) break; } catch { /* retry */ }
    console.log(`[chaos-day-1] engine-core unreachable (attempt ${attempt}/3) — retrying…`);
    await new Promise((r) => setTimeout(r, 3_000));
  }
  if (!health?.ok) {
    console.error("[chaos-day-1] ENGINE DOWN — start it: bash platform/ops/gate-review/ensure-engine.sh");
    return FAIL_FAST;
  }
  console.log(`[chaos-day-1] engine-core healthy on :${health.data.port}`);

  /* 2 — scenario cards, package order (each drill runs even if one fails) */
  const reports = new Map<string, DrillReport>();
  for (const id of DRILL_ORDER) {
    process.stdout.write(`[chaos-day-1] running ${id}… `);
    try {
      const { ok, data } = await call<{ report: DrillReport }>(`/api/ops/drills/${id}/run`, { method: "POST", headers: ADMIN }, 180_000);
      if (!ok) throw new Error(`HTTP error running ${id}`);
      reports.set(id, data.report);
      console.log(`${data.report.verdict} (${data.report.duration_ms}ms, ${data.report.steps.length} steps, run ${data.report.run_id})`);
    } catch (e) {
      console.log(`ERROR — ${e instanceof Error ? e.message : e}`);
      reports.set(id, {
        run_id: "n/a", drill_id: id, verdict: "FAIL", runbook: "n/a",
        summary: `Drill runner error: ${e instanceof Error ? e.message : String(e)}`,
        started_at: stamp(), finished_at: stamp(), duration_ms: 0, steps: [],
      });
    }
  }

  /* 3 — at-rest posture after the compounded session */
  const stats = (await call<Stats>("/api/ops/stats", { headers: ADMIN })).data;
  const replay = (await call<{ balances: unknown; invariants: Invariants }>("/api/ledger/replay", { headers: ADMIN })).data;
  const recon = (await call<Recon>("/api/ops/reconciliation", { headers: ADMIN })).data;

  /* 4 — red indicators (package ground rule 4) */
  const red: string[] = [];
  for (const [, r] of reports) if (r.verdict !== "PASS") red.push(`Card drill ${r.drill_id} FAILED — ${r.summary}`);
  const inv = replay.invariants ?? stats.ledger.invariants;
  if (!inv.journal_monotonic) red.push("Ledger invariant violated: journal not monotonic");
  if (!inv.postings_balanced) red.push(`Ledger invariant violated: unbalanced events ${inv.details.unbalanced_events.join(", ") || "(see details)"}`);
  if (!inv.no_negative_balances) red.push(`Ledger invariant violated: negative balances ${inv.details.negative_accounts.join(", ") || "(see details)"}`);
  if (!inv.refunds_within_captured) red.push(`Ledger invariant violated: refunds exceed captures (${inv.details.refund_violations.join(", ")})`);
  if (!recon.ok || recon.discrepancies.length > 0) red.push(`Three-way reconciliation mismatch: ${recon.discrepancies.join("; ") || "recon.ok=false"}`);
  if (stats.engine.negative_inventory_rows > 0 || !stats.engine.holds_le_inventory) red.push(`Inventory invariant violated: ${stats.engine.negative_inventory_rows} tier rows below zero`);
  // v2.7 (floor row 8): the seat conservation law — FREE seats == remaining
  // per seated tier; any drift is a RED indicator like every other invariant
  if (stats.seats && !stats.seats.conservation_ok) red.push(`Seat conservation violated: ${stats.seats.violations.join("; ") || "see details"}`);
  const verdict = red.length === 0 ? "GREEN" : "RED";

  /* 5 — report */
  const reportsDir = join(ROOT, "platform/ops/reports");
  mkdirSync(reportsDir, { recursive: true });
  const base = join(reportsDir, `chaos-day-1-${today()}`);
  const file = existsSync(`${base}.md`) ? `${base}-${stamp().replaceAll(":", "").replaceAll("-", "").slice(-6)}.md` : `${base}.md`;

  const kv = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—";
  const cardRow = (c: (typeof CARDS)[number]) => {
    const r = reports.get(c.drill);
    return `| ${c.card} | ${c.title} | ${c.source} | ${c.drill} | ${r ? r.verdict : "—"} | ${r ? `${r.duration_ms}ms` : "—"} | \`${r?.run_id ?? "n/a"}\` |`;
  };
  const drillSection = (id: string) => {
    const r = reports.get(id);
    if (!r) return "";
    return `**${r.drill_id} — ${r.summary}**\n${r.steps.map((s) => `- [${s.status === "pass" ? "x" : " "}] ${s.name} (${s.ms}ms) — ${s.detail}`).join("\n")}`;
  };

  const md = `# Chaos-day drill #1 — ${today()}

**Package:** \`platform/ops/chaos/chaos-day-1-2027-01-26.md\` (quarterly cadence, view 16) · **Trigger:** ${trigger} · **Generated:** ${stamp()} JST · **Verdict: ${verdict}**
**Cadence:** quarterly · **#1 scheduled:** 2027-01-26 09:00 JST · **Next:** #2 late Apr 2027 (S1)
${verdict === "RED" ? `\n> **RED — founder escalation within 48h (view 25) and postmortem within 48h (onsale-runbook post-window).** Indicators:\n${red.map((r) => `> - ${r}`).join("\n")}\n` : ""}
## Scenario cards — CX-1…CX-7 (drawn from the three runbooks)

| Card | Title | Source runbook | Executable | Verdict | Duration | Run |
|------|-------|----------------|------------|---------|----------|-----|
${CARDS.map(cardRow).join("\n")}

**Scoring:** all seven cards green → GREEN. Any red → RED: escalation ≤ 48h, postmortem ≤ 48h, written founder waiver required for a partial pass (view 24 DECISION).

## Drill evidence (live HTTP surface; immutable reports in \`drill_runs\`)

${DRILL_ORDER.map(drillSection).join("\n\n")}

## At-rest audit — compounded ledger

- **Orders:** ${kv(stats.orders)}
- **Holds:** ${kv(stats.holds)}
- **Passes:** ${kv(stats.passes)}
- **Gate scans:** ${kv(stats.gate)}
- **Rails:** ${stats.rails.map((r) => `${r.rail} (intents ${r.intents} · captures ${r.captures} · deduped webhooks ${r.deduped_webhooks})`).join(" · ") || "—"}
- **Engine flags:** hold TTL ${stats.engine.hold_ttl_secs}s · payment TTL ${stats.engine.payment_ttl_secs}s · waiting-room threshold ${stats.engine.waiting_room_threshold} · per-token limit ${stats.engine.per_token_limit} · negative inventory rows ${stats.engine.negative_inventory_rows}

## Ledger invariants (append-only journal, ${replay.invariants?.details.journal_len ?? stats.ledger.journal_len} events)

| Invariant | Result |
|-----------|--------|
| Journal monotonic | ${inv.journal_monotonic ? "PASS" : "FAIL"} |
| Postings balanced (Dr = Cr) | ${inv.postings_balanced ? "PASS" : "FAIL"} |
| No negative balances | ${inv.no_negative_balances ? "PASS" : "FAIL"} |
| Refunds within captured | ${inv.refunds_within_captured ? "PASS" : "FAIL"} |

## Three-way reconciliation (ledger ↔ PSP ↔ bank)

${recon.ok && recon.rows.length ? "| Rail | Ledger gross | PSP gross | Bank net | PSP net | Match |\n|------|-------------|-----------|-----------|----------|-------|\n" + recon.rows.map((r) => `| ${r.rail} | ${r.ledger_gross} | ${r.psp_gross} | ${r.bank_net} | ${r.psp_net} | ${r.match ? "MATCH" : "MISMATCH"} |`).join("\n") : "_No captured rails in window — nothing to reconcile._"}

---
*Automated by \`platform/ops/chaos/run-chaos-day.ts\` — the monthly gate review (view 25) runs D1–D4 only; chaos day adds the compounded capstone. Rule R3: SQLite projects, PostgreSQL rules.*
`;

  writeFileSync(file, md);
  console.log(`[chaos-day-1] verdict ${verdict} — report filed: ${file}`);
  if (verdict === "RED") { red.forEach((r) => console.error(`[chaos-day-1] RED: ${r}`)); return 1; }
  return 0;
}

process.exit(await main());
