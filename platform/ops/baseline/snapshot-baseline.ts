/**
 * snapshot-baseline.ts — W4 financial-baseline export pack (master plan
 * W3–4: "W4 financial baseline locked Dec 22–28", gate 8 support).
 *
 * Read-only state capture of everything the founder's baseline lock cites:
 * ledger balances + invariants, three-way reconciliation, rail counters,
 * order/pass states, drill-history verdicts and the gate registry — written
 * as a dated report under platform/ops/reports/ (Rule R7 evidence).
 *
 * Usage:  bun platform/ops/baseline/snapshot-baseline.ts [--trigger <what>]
 * W4 run: bun platform/ops/baseline/snapshot-baseline.ts --trigger "W4 baseline lock"
 */
import { readFileSync, writeFileSync } from "node:fs";

const BASE = "http://localhost:3021";
const TZ = "Asia/Tokyo";
const ADMIN = { authorization: "Bearer demo-admin", "content-type": "application/json" };

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
};

const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, ...opts }).format(d);
const today = () => fmt(new Date(), { year: "numeric", month: "2-digit", day: "2-digit" });
const stamp = () => fmt(new Date(), { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

async function call<T>(path: string, init?: RequestInit, timeoutMs = 30_000): Promise<{ ok: boolean; status: number; data: T }> {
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

interface Recon { ok: boolean; rows: { rail: string; ledger_gross: number; psp_gross: number; psp_net: number; bank_net: number; match: boolean }[]; discrepancies: string[] }
interface Stats {
  now: string; orders: Record<string, number>; holds: Record<string, number>; passes: Record<string, number>; gate: Record<string, number>;
  rails: { rail: string; intents: number; captures: number; deduped_webhooks: number }[];
  ledger: { journal_len: number; invariants: Record<string, boolean> };
  engine: { hold_ttl_secs: number; payment_ttl_secs: number; waiting_room_threshold: number; per_token_limit: number; holds_le_inventory: boolean };
}
interface DrillRow { run_id: string; drill_id: string; verdict: string; started_at: string; duration_ms: number }

async function main(): Promise<number> {
  const trigger = arg("trigger") ?? "manual";
  console.log(`[baseline] ${today()} — trigger: ${trigger}`);

  const health = await call("/api/health", undefined, 5_000).catch(() => null);
  if (!health?.ok) {
    console.error("[baseline] engine-core unreachable — start it: bash platform/ops/gate-review/ensure-engine.sh");
    return 1;
  }

  const [statsR, reconR, replayR, drillsR] = await Promise.all([
    call<Stats>("/api/ops/stats", { headers: ADMIN }),
    call<Recon>("/api/ops/reconciliation", { headers: ADMIN }),
    call<{ balances: { account: string; dr: number; cr: number }[]; invariants: Record<string, boolean> }>("/api/ledger/replay", { headers: ADMIN }),
    call<{ drills: { id: string; last_run: { run_id: string; verdict: string; started_at: string } | null }[] }>("/api/ops/drills", { headers: ADMIN }),
  ]);
  if (!statsR.ok || !replayR.ok) {
    console.error(`[baseline] engine reads failed (stats ${statsR.status}, replay ${replayR.status})`);
    return 1;
  }
  const stats = statsR.data;
  const recon = reconR.ok ? reconR.data : null;
  const replay = replayR.data;
  const gates = JSON.parse(readFileSync("platform/ops/gate-review/gates.json", "utf8")) as {
    phase0_opens: string; sprint_s1_opens: string; gates: { id: string; name: string; owner: string; due: string; status: string }[];
  };

  const invariants = replay?.invariants ?? stats.ledger.invariants;
  const invariantRows = Object.entries(invariants).map(([k, v]) => `| ${k} | ${v ? "PASS" : "**FAIL**"} |`).join("\n");
  const railRows = stats.rails.map((r) => `| ${r.rail} | ${r.intents} | ${r.captures} | ${r.deduped_webhooks} | ${recon?.rows.find((x) => x.rail === r.rail)?.match ? "match" : "—"} |`).join("\n");
  const balanceRows = (replay?.balances ?? [])
    .map((b) => `| ${b.account} | ${(b.dr / 100).toFixed(2)} | ${(b.cr / 100).toFixed(2)} |`)
    .join("\n");
  const drillRows = (drillsR.ok ? drillsR.data.drills : []).map((d) => `| ${d.id} | ${d.last_run?.verdict ?? "—"} | ${d.last_run?.started_at?.slice(0, 10) ?? "—"} |`).join("\n");
  const gateRows = gates.gates.map((g) => `| ${g.id} | ${g.name} | ${g.owner} | ${g.due} | ${g.status} |`).join("\n");

  const out = `# W4 financial-baseline snapshot — ${today()}

> Captured ${stamp()} JST · trigger: **${trigger}** · engine-core :3021 (read-only
> capture; no state mutated) · This is the engineering export pack behind the
> founder's baseline lock (master plan W3–4, gate G8). The lock itself is a
> founder decision; this snapshot is the data it cites.

## Ledger balances (REA replay, minor units → currency)

| Account | Debit | Credit |
|---------|------:|-------:|
${balanceRows || "| — | — | — |"}

## Ledger invariants (view 16)

| Invariant | State |
|-----------|-------|
${invariantRows}

## Rails — intents / captures / dedup / recon (view 11)

| Rail | Intents | Captures | Deduped webhooks | Three-way recon |
|------|--------:|---------:|-----------------:|-----------------|
${railRows || "| — | — | — | — | — |"}

${recon ? `**Three-way reconciliation:** ${recon.ok ? "zero discrepancies (100% T+1 accuracy)" : `${recon.discrepancies.length} discrepancies: ${recon.discrepancies.join("; ")}`}` : "**Three-way reconciliation:** unavailable (endpoint error)"}

## Order / pass / gate state

- Orders: ${Object.entries(stats.orders).map(([k, v]) => `${k}:${v}`).join(" · ") || "none"}
- Holds: ${Object.entries(stats.holds).map(([k, v]) => `${k}:${v}`).join(" · ") || "none"}
- Passes: ${Object.entries(stats.passes).map(([k, v]) => `${k}:${v}`).join(" · ") || "none"}
- Gate scans: ${Object.entries(stats.gate).map(([k, v]) => `${k}:${v}`).join(" · ") || "none"}

## Engine posture (unchanged constants — the baseline assumes these)

Hold TTL ${stats.engine.hold_ttl_secs}s · payment TTL ${stats.engine.payment_ttl_secs}s · waiting-room threshold ${stats.engine.waiting_room_threshold} · per-token limit ${stats.engine.per_token_limit} · holds ≤ inventory: ${stats.engine.holds_le_inventory ? "PASS" : "**FAIL**"}

## Drill history (latest verdict per drill — the G7 evidence trail)

| Drill | Last verdict | Date |
|-------|--------------|------|
${drillRows || "| — | — | — |"}

## Gate registry (as of this snapshot; authoritative file: gates.json)

Phase 0 opens ${gates.phase0_opens} · Sprint S1 opens ${gates.sprint_s1_opens}

| Gate | Name | Owner | Due | Status |
|------|------|-------|-----|--------|
${gateRows}

---
*Generated by \`platform/ops/baseline/snapshot-baseline.ts\` — re-run at the W4 lock (Dec 22–28, 2026) with \`--trigger "W4 baseline lock"\`. Filed under Rule R7.*
`;

  const file = `platform/ops/reports/baseline-snapshot-${today()}.md`;
  writeFileSync(file, out);
  console.log(`[baseline] snapshot written: ${file}`);
  const invariantsAllPass = Object.values(invariants).every(Boolean);
  console.log(`[baseline] invariants ${invariantsAllPass ? "ALL PASS" : "FAIL PRESENT"} · journal ${stats.ledger.journal_len} events · recon ${recon?.ok ? "clean" : "discrepancies/none"}`);
  return invariantsAllPass ? 0 : 1;
}

main().then((code) => process.exit(code));
