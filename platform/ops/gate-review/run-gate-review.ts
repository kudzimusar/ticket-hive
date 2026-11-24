/**
 * Monthly gate review runner — TicketHive Phase 0 standing cadence
 * (master plan view 25: "monthly gate review with drill rerun, 1st of each
 * month, automated"; view 24: the eight gates).
 *
 * What one review does:
 *   1. Health-checks engine-core (the live HTTP surface).
 *   2. Reruns all four G7 drills (D1–D4) end-to-end — actions ride the real
 *      service (RBAC + signed webhooks), assertions read the append-only ledger.
 *   3. Captures live engine posture, ledger invariants and three-way
 *      reconciliation.
 *   4. Evaluates red indicators (any drill FAIL, any invariant violation,
 *      recon mismatch, negative inventory) — red escalates to founder within
 *      48h (view 25).
 *   5. Files an immutable markdown report in platform/ops/reports/.
 *
 * Usage:   bun platform/ops/gate-review/run-gate-review.ts [--trigger "label"]
 * Exit:    0 = GREEN · 1 = RED (escalation required) · 2 = engine down
 *
 * Schedule: 1st of each month, 09:00 Asia/Tokyo (armed 2026-11-20; first
 * automated run Dec 1, 2026). Gate statuses come from gates.json — keep it in
 * sync with the Track A console as owner-side milestones land.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(dirname(import.meta.path), "..", "..", "..");
const BASE = "http://localhost:3021";
const ADMIN = { Authorization: "Bearer demo-admin", "Content-Type": "application/json" };
const TZ = "Asia/Tokyo";
const DRILLS = ["D1", "D2", "D3", "D4"] as const;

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
const nextMonthFirst = () => {
  const d = new Date();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); // UTC midnight → 09:00 JST, still the 1st
  return fmt(first, { year: "numeric", month: "long", day: "numeric" });
};

async function call<T>(path: string, init?: RequestInit, timeoutMs = 60_000): Promise<{ ok: boolean; status: number; data: T }> {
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
  const trigger = arg("trigger") ?? "monthly cadence (automated)";
  console.log(`[gate-review] ${today()} — trigger: ${trigger}`);

  /* 1 — engine health */
  let health: { ok: boolean; data: any } | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { health = await call("/api/health", undefined, 5_000); if (health.ok) break; } catch { /* retry */ }
    console.log(`[gate-review] engine-core unreachable (attempt ${attempt}/3) — retrying…`);
    await new Promise((r) => setTimeout(r, 3_000));
  }
  if (!health?.ok) {
    console.error("[gate-review] ENGINE DOWN — start it: cd mini-services/engine-core && nohup bun run dev > /tmp/engine-core.log 2>&1 &");
    return FAIL_FAST;
  }
  console.log(`[gate-review] engine-core healthy on :${health.data.port}`);

  /* 2 — drill reruns D1–D4 (all four, even if one fails) */
  const reports: DrillReport[] = [];
  for (const id of DRILLS) {
    process.stdout.write(`[gate-review] running ${id}… `);
    try {
      const { ok, data } = await call<{ report: DrillReport }>(`/api/ops/drills/${id}/run`, { method: "POST", headers: ADMIN }, 120_000);
      if (!ok) throw new Error(`HTTP error running ${id}`);
      reports.push(data.report);
      console.log(`${data.report.verdict} (${data.report.duration_ms}ms, ${data.report.steps.length} steps, run ${data.report.run_id})`);
    } catch (e) {
      console.log(`ERROR — ${e instanceof Error ? e.message : e}`);
      reports.push({
        run_id: "n/a", drill_id: id, verdict: "FAIL", runbook: "n/a",
        summary: `Drill runner error: ${e instanceof Error ? e.message : String(e)}`,
        started_at: stamp(), finished_at: stamp(), duration_ms: 0, steps: [],
      });
    }
  }

  /* 3 — live posture, invariants, reconciliation */
  const stats = (await call<Stats>("/api/ops/stats", { headers: ADMIN })).data;
  const replay = (await call<{ balances: unknown; invariants: Invariants }>("/api/ledger/replay", { headers: ADMIN })).data;
  const recon = (await call<Recon>("/api/ops/reconciliation", { headers: ADMIN })).data;
  const gates = JSON.parse(readFileSync(join(ROOT, "platform/ops/gate-review/gates.json"), "utf8"));

  /* 4 — red indicators (view 25: any red escalates to founder within 48h) */
  const red: string[] = [];
  for (const r of reports) if (r.verdict !== "PASS") red.push(`${r.drill_id} drill FAILED — ${r.summary}`);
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
  const base = join(reportsDir, `gate-review-${today()}`);
  const file = existsSync(`${base}.md`) ? `${base}-${stamp().replaceAll(":", "").replaceAll("-", "").slice(-6)}.md` : `${base}.md`;

  const drillRow = (r: DrillReport) =>
    `| ${r.drill_id} | ${r.verdict} | ${r.duration_ms}ms | ${r.steps.length} | ${r.steps.filter((s) => s.status === "pass").length}/${r.steps.length} | \`${r.run_id}\` |`;
  const kv = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—";

  const md = `# Gate review — ${today()}

**Trigger:** ${trigger} · **Generated:** ${stamp()} JST · **Verdict: ${verdict}**
**Cadence:** monthly, 1st of each month (view 25) · **Next review:** ${nextMonthFirst()}
${verdict === "RED" ? `\n> **RED — founder escalation required within 48h (view 25).** Indicators:\n${red.map((r) => `> - ${r}`).join("\n")}\n` : ""}
## Gate status (view 24 — registry: \`ops/gate-review/gates.json\`, updated ${gates.updated})

| Gate | Name | Owner | Due | Status |
|------|------|-------|-----|--------|
${gates.gates.map((g: any) => `| ${g.id} | ${g.name} | ${g.owner} | ${g.due} | ${g.status} |`).join("\n")}

## G7 drill rerun (live HTTP surface; immutable reports in \`drill_runs\`)

| Drill | Verdict | Duration | Steps | Passed | Run |
|-------|---------|----------|-------|--------|-----|
${reports.map(drillRow).join("\n")}

${reports.map((r) => `**${r.drill_id} — ${r.summary}**\n${r.steps.map((s) => `- [${s.status === "pass" ? "x" : " "}] ${s.name} (${s.ms}ms) — ${s.detail}`).join("\n")}`).join("\n\n")}

## Live engine posture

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
*Automated by \`platform/ops/gate-review/run-gate-review.ts\` — Rule R3: SQLite projects, PostgreSQL rules. Partial passes require a written founder waiver naming gate, risk and compensation (view 24 DECISION).*
`;

  writeFileSync(file, md);
  console.log(`[gate-review] verdict ${verdict} — report filed: ${file}`);
  if (verdict === "RED") { red.forEach((r) => console.error(`[gate-review] RED: ${r}`)); return 1; }
  return 0;
}

process.exit(await main());
