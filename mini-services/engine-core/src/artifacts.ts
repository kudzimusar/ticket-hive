/**
 * artifacts.ts — the W4 artifact machinery (Step 4 of 4, 2026-11-24).
 *
 * The runway's promise, made good: every dated owner-side deliverable is a
 * ONE-CLICK, evidence-filing generation action on the Runway panel —
 * "open the runway, download the pack." Four families (master plan W3–4,
 * W7–8, W9–10, W13):
 *
 *   A-W4   baseline export      — the financial snapshot the founder's G8
 *                                 lock cites (same shape as the staged CLI
 *                                 pack, platform/ops/baseline/)
 *   A-W78  promotion checklists — the per-rail sandbox→production sequence
 *                                 (ops/psp-agreements/promotion-runbook.md)
 *   A-W910 credential + recon   — the secrets handoff protocol + the recon
 *                                 dry-run plan, with the LIVE sandbox posture
 *                                 both cite as the reference (ops/psp-agreements/)
 *   A-W13  master gate pack     — the eight-gate evidence roll-up for the
 *                                 gate review (gates.json + drills + runway)
 *
 * Every run: gathers LIVE engine data (ledger replay, invariants, three-way
 * recon, rail counters, drills — never caller-supplied numbers), renders a
 * dated markdown pack, FILES it under platform/ops/reports/ (dated filename,
 * never overwrites an earlier run) and appends an honest row to artifact_runs
 * (schema v2.6). A RED pack (invariant/recon failure) is filed RED and
 * surfaced RED — the same discipline as the staged CLI script: a RED
 * baseline cannot pass silently.
 */

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { db, now } from "./db";
import { checkInvariants, reconcile, replay } from "./ledger";
import {
  HOLD_TTL_SECS, PAYMENT_TTL_SECS, WAITING_ROOM_THRESHOLD, PER_TOKEN_LIMIT,
} from "./order-core";
import { RUNWAY } from "./runway";
import type { AuthUser } from "./auth";

/* ---------------- repo root + dates (JST, like every filed report) ---------------- */

/** Walk up from this module to the repo root (the dir owning platform/ops).
 * The engine runs from mini-services/engine-core — three levels down. */
function repoRoot(): string | null {
  let dir = import.meta.dir;
  for (let i = 0; i < 10; i++) {
    if (existsSync(join(dir, "platform", "ops", "reports"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

const TZ = "Asia/Tokyo";
const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, ...opts }).format(d).replace(",", "");
const today = () => fmt(new Date(), { year: "numeric", month: "2-digit", day: "2-digit" });
const stamp = () => fmt(new Date(), { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const hhmmss = () => fmt(new Date(), { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).replace(/[-:]/g, "");

/* ---------------- shared live state (one gather, four packs) ---------------- */

interface RailRow { rail: string; intents: number; captures: number; deduped_webhooks: number; rejected_webhooks: number; declines: number }
interface ReconRow { rail: string; ledger_gross: number; psp_gross: number; psp_net: number; bank_net: number; match: boolean }
interface ReconSnapshot { ok: boolean; rows: ReconRow[]; discrepancies: string[] }
interface DrillLatest { run_id: string; drill_id: string; verdict: string; started_at: string; summary?: string }

function countBy(table: string, col: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of db.query(`SELECT ${col} AS k, COUNT(*) AS c FROM ${table} GROUP BY ${col}`).all() as { k: string; c: number }[]) out[r.k] = r.c;
  return out;
}

function liveState() {
  const inv = checkInvariants();
  const invariants = {
    journal_monotonic: inv.journal_monotonic,
    postings_balanced: inv.postings_balanced,
    no_negative_balances: inv.no_negative_balances,
    refunds_within_captured: inv.refunds_within_captured,
  };
  const negativeTiers = (db.query("SELECT COUNT(*) AS c FROM tiers WHERE remaining < 0").get() as { c: number }).c;
  return {
    invariants,
    invariantsAllPass: Object.values(invariants).every(Boolean),
    inventory: { negative_tier_rows: negativeTiers, holds_le_inventory: negativeTiers === 0 },
    balances: replay(),
    recon: reconcile() as ReconSnapshot,
    rails: db.query("SELECT * FROM rails_state ORDER BY rail").all() as RailRow[],
    orders: countBy("orders", "state"),
    holds: countBy("holds", "state"),
    passes: countBy("admission_rights", "status"),
    gate: countBy("scans", "result"),
    journalLen: inv.details.journal_len,
    engine: {
      hold_ttl_secs: HOLD_TTL_SECS, payment_ttl_secs: PAYMENT_TTL_SECS,
      waiting_room_threshold: WAITING_ROOM_THRESHOLD, per_token_limit: PER_TOKEN_LIMIT,
    },
    drills: (() => {
      const latest = new Map<string, DrillLatest>();
      for (const r of db.query("SELECT run_id, drill_id, verdict, started_at, summary FROM drill_runs ORDER BY started_at, run_id").all() as DrillLatest[]) latest.set(r.drill_id, r);
      return [...latest.values()];
    })(),
  };
}

function gatesRegistry(): { phase0_opens: string; sprint_s1_opens: string; gates: { id: string; name: string; owner: string; due?: string; window?: string; status: string; note?: string }[] } {
  const root = repoRoot();
  if (root) {
    try {
      return JSON.parse(readFileSync(join(root, "platform", "ops", "gate-review", "gates.json"), "utf8"));
    } catch { /* fall through to the code registry */ }
  }
  return {
    phase0_opens: RUNWAY.phase.phase0_opens,
    sprint_s1_opens: RUNWAY.phase.s1_opens,
    gates: RUNWAY.gates.map((g) => ({ ...g })),
  };
}

type Live = ReturnType<typeof liveState>;

const money = (minor: number) => (minor / 100).toFixed(2);
const kvs = (m: Record<string, number>) => Object.entries(m).map(([k, v]) => `${k}:${v}`).join(" · ") || "none";
const passFail = (b: boolean) => (b ? "PASS" : "**FAIL**");

/** The engine-evidence verdict every pack shares: invariants + recon. The
 * W13 pack additionally requires every drill's latest verdict to be PASS. */
function baseVerdict(live: Live): { green: boolean; failures: string[] } {
  const failures: string[] = [];
  for (const [k, v] of Object.entries(live.invariants)) if (!v) failures.push(`invariant ${k} FAILED`);
  if (!live.recon.ok) failures.push(`three-way recon: ${live.recon.discrepancies.length} discrepancy(ies) — ${live.recon.discrepancies.slice(0, 3).join("; ")}`);
  if (!live.inventory.holds_le_inventory) failures.push("inventory: negative tier rows present");
  return { green: failures.length === 0, failures };
}

/* ---------------- A-W4 — the baseline export (the G8 lock's data) ---------------- */

function generateBaseline(live: Live) {
  const gates = gatesRegistry();
  const verdict = baseVerdict(live);
  const balanceRows = live.balances.map((b) => `| ${b.account} | ${money(b.dr)} | ${money(b.cr)} |`).join("\n");
  const invariantRows = Object.entries(live.invariants).map(([k, v]) => `| ${k} | ${passFail(v)} |`).join("\n");
  const railRows = live.rails.map((r) => `| ${r.rail} | ${r.intents} | ${r.captures} | ${r.deduped_webhooks} | ${r.rejected_webhooks} | ${live.recon.rows.find((x) => x.rail === r.rail)?.match ? "match" : "—"} |`).join("\n");
  const drillRows = live.drills.map((d) => `| ${d.drill_id} | ${d.verdict} | ${d.started_at.slice(0, 10)} |`).join("\n");
  const gateRows = gates.gates.map((g) => `| ${g.id} | ${g.name} | ${g.owner} | ${g.due} | ${g.status} |`).join("\n");

  const markdown = `# W4 financial-baseline snapshot — ${today()}

> Captured ${stamp()} JST · trigger: **{{TRIGGER}}** · generated from the live engine
> (one-click, Runway panel — the same shape as the staged CLI pack
> \`platform/ops/baseline/snapshot-baseline.ts\`) · read-only capture, no state
> mutated · This is the engineering export behind the founder's baseline lock
> (master plan W3–4, gate G8). The lock itself is a founder decision; this
> snapshot is the data it cites.

## Ledger balances (REA replay, minor units → currency)

| Account | Debit | Credit |
|---------|------:|-------:|
${balanceRows || "| — | — | — |"}

## Ledger invariants (view 16)

| Invariant | State |
|-----------|-------|
${invariantRows}
| holds ≤ inventory (no negative tier rows) | ${passFail(live.inventory.holds_le_inventory)} |

## Rails — intents / captures / dedup / rejected / recon (view 11)

| Rail | Intents | Captures | Deduped webhooks | Rejected webhooks | Three-way recon |
|------|--------:|---------:|-----------------:|------------------:|-----------------|
${railRows || "| — | — | — | — | — | — |"}

**Three-way reconciliation:** ${live.recon.ok ? "zero discrepancies (100% T+1 accuracy)" : `${live.recon.discrepancies.length} discrepancies: ${live.recon.discrepancies.join("; ")}`}

## Order / hold / pass / gate state

- Orders: ${kvs(live.orders)}
- Holds: ${kvs(live.holds)}
- Passes: ${kvs(live.passes)}
- Gate scans: ${kvs(live.gate)}

## Engine posture (unchanged constants — the baseline assumes these)

Hold TTL ${live.engine.hold_ttl_secs}s · payment TTL ${live.engine.payment_ttl_secs}s · waiting-room threshold ${live.engine.waiting_room_threshold} · per-token limit ${live.engine.per_token_limit}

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
**Verdict: ${verdict.green ? "GREEN — invariants ALL PASS, recon clean" : `RED — ${verdict.failures.join(" · ")}`}** · journal ${live.journalLen} events
*Generated by the Runway panel's one-click baseline export (engine artifacts.ts, Step 4 of 4). The W4 lock run (Dec 22–28, 2026) cites the snapshot generated with trigger "W4 baseline lock". Filed under Rule R7.*
`;

  return {
    file_stem: "baseline-snapshot",
    verdict: verdict.green ? "GREEN" as const : "RED" as const,
    summary: verdict.green
      ? `invariants ALL PASS · recon clean · journal ${live.journalLen} events`
      : `RED: ${verdict.failures.join(" · ")}`,
    markdown,
  };
}

/* ---------------- A-W78 — the per-rail promotion checklists ---------------- */

const RAILS: { id: string; label: string; fee: string; countersign: string; market: string }[] = [
  { id: "paynow", label: "Paynow (ZW)", fee: "2.50%", countersign: "Feb 1, 2027", market: "ZW (EcoCash + bank)" },
  { id: "paystack", label: "Paystack (card/ZA)", fee: "2.90% + R1.50 (Ozow 1.70%)", countersign: "Feb 1, 2027", market: "ZA + NG" },
  { id: "stripe", label: "Stripe", fee: "3.90%", countersign: "Feb 5, 2027", market: "global card" },
  { id: "paypal", label: "PayPal", fee: "3.90%", countersign: "Feb 5, 2027", market: "global wallet" },
];

function generatePromotion(live: Live) {
  const verdict = baseVerdict(live);
  const railRows = live.rails.map((r) => `| ${r.rail} | ${r.intents} | ${r.captures} | ${r.deduped_webhooks} | ${r.rejected_webhooks} | ${live.recon.rows.find((x) => x.rail === r.rail)?.match ? "match" : "—"} |`).join("\n");
  const steps = RAILS.map((rail) => {
    const s = (n: number, what: string) => `- [ ] **${n}. ${what}** — ${rail.label} — done by ____ · date ____ · run id ____`;
    return `### ${rail.label} — countersignature ${rail.countersign} (${rail.market}, fee ${rail.fee})

${s(1, "Credential intake (per credential-handoff-runbook.md — secrets never in-tree; vendor portal invite to the ops role)")}
${s(2, "Webhook registration (production endpoint + HMAC secret via handoff protocol; first verification event = a webhook_receipts row from the vendor's test ping)")}
${s(3, "Smoke capture (one live minimum-value capture: fan journey → rail → verified webhook → PAID_ISSUED; rights issue ONLY from the verified webhook — view 28 hard rule)")}
${s(4, "Duplicate + forgery probe (replay the vendor event id once: exactly one ledger entry, dedup (rail, provider_event_id); one forged-signature callback: rejected — the D2 assertions against production)")}
${s(5, "Refund probe (refund the smoke capture: compensating ledger events append; Σ refunds ≤ captured — the D4 assertions)")}
${s(6, "Recon dry run (per recon-dry-run-2027-02.md against the production-shaped PSP report + bank statement; zero discrepancies)")}
${s(7, "Rail marked live (gates.json G3 note + the Track A PSP tracker updated in the same commit, citing the probe run ids)")}`;
  }).join("\n\n");

  const markdown = `# PSP promotion checklists — sandbox → production, per rail (W7–8)

> Generated ${stamp()} JST · trigger: **{{TRIGGER}}** · the unified execution
> procedure of \`platform/ops/psp-agreements/promotion-runbook.md\`, rendered
> per rail with the LIVE sandbox posture each promotion starts from. The
> per-pack contract checklists live in each agreement pack §3 — this pack
> sequences them. Executes at the Feb 1 / Feb 5 countersignatures (G3 closes
> W10).

## Preconditions (hard stops — do not proceed without them)

- [ ] Agreement countersigned for THIS rail (no signature, no promotion)
- [ ] G2 safeguarded client-money account mandate verified for the settlement account named in the pack (Paynow: ZW operating + weekly sweep; others per pack §1)
- [ ] Fee schedule in the signed pack matches the adapter constants (paynow 2.50% · paystack 2.90% + R1.50 / Ozow 1.70% · stripe 3.90% · paypal 3.90%) — any drift stops here

## The sandbox posture each promotion starts from (live engine data — what green looks like)

| Rail | Intents | Captures | Deduped webhooks | Rejected webhooks | Three-way recon |
|------|--------:|---------:|-----------------:|------------------:|-----------------|
${railRows || "| — | — | — | — | — | — |"}

${live.recon.ok ? "Three-way reconciliation: zero discrepancies — the T+1 accuracy posture promotion step 6 must reproduce against production-shaped fixtures." : `Three-way reconciliation: ${live.recon.discrepancies.length} discrepancies — FIX BEFORE PROMOTION: ${live.recon.discrepancies.join("; ")}`}

## Promotion sequence (per rail — sign every line)

${steps}

## Rollback (per rail)

- Disable the rail at the router (adapters route per market — fans fall to the contracted fallback per Rule R2: e.g. paystack → Ozow).
- The smoke capture refunds out (step 5 already proved the path).
- Rollback is a written decision in the runway with a reason code.

## Order of execution (Feb 1–7, 2027)

Feb 1 Paynow → Paystack (countersign day, same sequence each) · Feb 5 Stripe → PayPal · Feb 6–7 full four-rail recon dry run + G3 closure evidence bundle.

---
**Verdict: ${verdict.green ? "GREEN — sandbox posture clean (invariants ALL PASS, recon zero discrepancies); the checklists are ready to execute at countersignature" : `RED — ${verdict.failures.join(" · ")}`}**
*Generated by the Runway panel's one-click promotion pack (engine artifacts.ts, Step 4 of 4). Source runbook: ops/psp-agreements/promotion-runbook.md. Filed under Rule R7.*
`;

  return {
    file_stem: "promotion-checklist",
    verdict: verdict.green ? "GREEN" as const : "RED" as const,
    summary: verdict.green
      ? `sandbox posture clean — 4 per-rail checklists ready for Feb 1 / Feb 5`
      : `RED: ${verdict.failures.join(" · ")}`,
    markdown,
  };
}

/* ---------------- A-W910 — credential handoff + recon dry run ---------------- */

function generateCredentialRecon(live: Live) {
  const verdict = baseVerdict(live);
  const railRows = live.rails.map((r) => `| ${r.rail} | ${r.intents} | ${r.captures} | ${r.deduped_webhooks} | ${r.rejected_webhooks} |`).join("\n");
  const handoff = [
    ["1", "CTO", "Vendor portal invite accepted by the ops role; named credential alias recorded in the credential register (outside the tree)"],
    ["2", "Vendor", "Production API key + webhook HMAC secret issued via the portal (channel A)"],
    ["3", "CTO → deputy", "Unlock phrase via phone call (channel B); both parties log the handoff date + alias in the register"],
    ["4", "Build", "Secret enters the runtime secret store ONLY (env at deploy time — never a file in the repo); adapter reads it at boot and fails closed if absent"],
    ["5", "Build", "Webhook signature verification live-proved during promotion step 4 (forged callback rejected) — a credential that cannot verify is not 'handed off'"],
    ["6", "CTO", "Rotation date set per policy; register updated"],
  ].map(([n, who, what]) => `| ${n} | ${who} | ${what} | done ____ · date ____ |`).join("\n");

  const markdown = `# Production credential handoff + three-way recon dry run — W9–10 (Feb 1–7, 2027)

> Generated ${stamp()} JST · trigger: **{{TRIGGER}}** · the two staged runbooks
> (\`ops/psp-agreements/credential-handoff-runbook.md\` +
> \`recon-dry-run-2027-02.md\`) rendered as ONE executable pack with the LIVE
> sandbox reference posture. Rule R3 posture: the repo carries NO secrets —
> production credentials live outside the tree, always.

## Part 1 — Credential handoff, per rail (secrets protocol)

**Principles:** nothing sensitive in-tree (reports reference credential *aliases*, never values) · vendor portal access is role-based (ops role = CTO + one deputy, 2FA mandatory, access review at each promotion + each quarterly chaos day) · two-channel handoff (credential material via portal/password manager; unlock phrase via phone — single-channel secrets are rejected) · rotation pre-declared (countersignature, team change, suspected exposure = immediate, quarterly chaos day).

| Step | Who | What | Signed |
|------|-----|------|--------|
${handoff}

Evidence rule (R7): each handoff files a line in the runway commit — rail, alias, handoff date, rotation due — NO secret material. The promotion runbook's probe run ids are the proof the credentials actually work.

## Part 2 — Three-way reconciliation dry run (what is being proved)

TicketHive Ledger ↔ PSP settlement reports ↔ safeguarded bank statements (view 11) tie at zero discrepancy for every rail — and, critically, a **discrepancy is actually detected** when planted. A reconciliation that has only ever seen clean data is untested.

**Fixture days (production-shaped, per rail):**

1. **Clean day** — N captures, fees per the signed schedule, PSP net = gross − fees, bank net = PSP net (T+1). Expect: zero discrepancies, every row match.
2. **Planted discrepancy day** — one capture whose PSP report reads 1.00 higher than the ledger. Expect: the discrepancy is NAMED (rail + amount), not just a count.
3. **Webhook-storm day** — duplicate webhook event ids replayed; expect dedup (webhook_receipts) and unchanged ledger gross.
4. **Slow-money day (paynow)** — a confirmation landing inside the PAYMENT_PENDING TTL; expect rights issued only from the verified webhook, recon unaffected.

**Procedure:** load each fixture day into the engine's psp_report/bank_statement shapes (the same tables D2 uses) → run recon → assert. Then clear fixtures (reseed path) → run the four-rail promotion smoke captures → recon against the REAL production captures → zero discrepancies.

**Filing (R7):** each pass files \`platform/ops/reports/recon-dry-run-<date>.md\` (fixture days, assertions, run evidence).

## The live sandbox reference posture (what the dry run must reproduce)

| Rail | Intents | Captures | Deduped webhooks | Rejected (forged) webhooks |
|------|--------:|---------:|-----------------:|---------------------------:|
${railRows || "| — | — | — | — | — |"}

- Three-way recon (current): ${live.recon.ok ? "zero discrepancies" : `${live.recon.discrepancies.length} discrepancies — ${live.recon.discrepancies.join("; ")}`}
- Ledger invariants: ${Object.entries(live.invariants).map(([k, v]) => `${k} ${passFail(v)}`).join(" · ")}
- Journal: ${live.journalLen} events

The dedup + rejected-webhook counters above are the SAME assertions fixture days 3–4 re-prove against production shapes.

---
**Verdict: ${verdict.green ? "GREEN — reference posture clean; the handoff protocol + dry-run plan are ready to execute at Feb 1 / Feb 5" : `RED — ${verdict.failures.join(" · ")}`}**
*Generated by the Runway panel's one-click credential+recon pack (engine artifacts.ts, Step 4 of 4). Source runbooks: ops/psp-agreements/{credential-handoff-runbook, recon-dry-run-2027-02}.md. Filed under Rule R7.*
`;

  return {
    file_stem: "credential-recon-pack",
    verdict: verdict.green ? "GREEN" as const : "RED" as const,
    summary: verdict.green
      ? `reference posture clean — handoff + dry-run plan ready for Feb 1/5`
      : `RED: ${verdict.failures.join(" · ")}`,
    markdown,
  };
}

/* ---------------- A-W13 — the master gate pack (the roll-up) ---------------- */

function generateMasterGatePack(live: Live) {
  const gates = gatesRegistry();
  const base = baseVerdict(live);
  const drillFails = live.drills.filter((d) => d.verdict !== "PASS");
  const verdictGreen = base.green && drillFails.length === 0 && live.drills.length > 0;
  const failures = [...base.failures];
  if (live.drills.length === 0) failures.push("no drill runs in the current engine boot (the DB is ephemeral by design — ensure-engine wipes data/) — run the battery (POST /api/ops/drills/run) before citing this pack; the durable trail lives in ops/reports/");
  for (const d of drillFails) failures.push(`drill ${d.drill_id} latest verdict ${d.verdict} (${d.started_at.slice(0, 10)})`);

  const gateRows = gates.gates.map((g) => `| ${g.id} | ${g.name} | ${g.owner} | ${g.due} | ${g.status} |`).join("\n");
  const drillRows = live.drills.map((d) => `| ${d.drill_id} | ${d.verdict} | ${d.run_id} | ${d.started_at.slice(0, 10)} |`).join("\n");
  const decisionRows = (() => {
    const rows = db.query("SELECT * FROM runway_decisions ORDER BY id").all() as { decision_id: string; choice: string; created_at: string; decided_by_name: string }[];
    const latest = new Map<string, typeof rows[number]>();
    for (const r of rows) latest.set(r.decision_id, r);
    if (!latest.size) return "_No founder decisions recorded yet — D-AM01, D-AM02 and D-V6 are pending on the Runway panel (test first, then record)._";
    return [...latest.entries()].map(([id, r]) => `- **${id}: ${r.choice}** by ${r.decided_by_name || "admin"} · ${r.created_at.slice(0, 10)} (revision history in runway_decisions)`).join("\n");
  })();
  const artifactRuns = (() => {
    const rows = db.query("SELECT artifact_id, verdict, run_id, created_at FROM artifact_runs ORDER BY id").all() as { artifact_id: string; verdict: string; run_id: string; created_at: string }[];
    if (!rows.length) return "_No artifact runs recorded yet — generate the families from the Runway panel (one-click)._";
    const per = new Map<string, { n: number; last: typeof rows[number] }>();
    for (const r of rows) per.set(r.artifact_id, { n: (per.get(r.artifact_id)?.n ?? 0) + 1, last: r });
    return [...per.entries()].map(([id, v]) => `- **${id}**: ${v.n} run(s) · latest ${v.last.verdict} (${v.last.run_id}, ${v.last.created_at.slice(0, 10)})`).join("\n");
  })();

  const markdown = `# W13 master gate pack — the eight-gate evidence roll-up (Feb 22–28, 2027)

> Generated ${stamp()} JST · trigger: **{{TRIGGER}}** · the gate-review bundle:
> the eight gates (view 24) with the engine evidence posture behind each —
> assembled LIVE from gates.json, the drill trail, the REA ledger, the
> three-way recon, the founder decision log and the artifact run history.
> Gate statuses remain owner-side truths; this pack is the evidence they cite.

## The eight master acceptance gates (view 24 — registry: gates.json)

Phase 0 opens ${gates.phase0_opens} · Sprint S1 opens ${gates.sprint_s1_opens} · entry rule: all eight pass or carry written founder waivers.

| Gate | Name | Owner | Due | Status |
|------|------|-------|-----|--------|
${gateRows}

## Engine evidence posture (the platform-side proof)

- Ledger invariants (view 16): ${Object.entries(live.invariants).map(([k, v]) => `${k} ${passFail(v)}`).join(" · ")} · journal ${live.journalLen} events
- Inventory: ${passFail(live.inventory.holds_le_inventory)} (zero negative tier rows)
- Three-way recon (view 11): ${live.recon.ok ? "zero discrepancies" : `${live.recon.discrepancies.length} discrepancies — ${live.recon.discrepancies.join("; ")}`}
- Rails: ${live.rails.map((r) => `${r.rail} ${r.captures}c/${r.intents}i`).join(" · ") || "none"}
- Order/hold/pass state: ${kvs(live.orders)} · ${kvs(live.holds)} · ${kvs(live.passes)}

## Drill trail (latest verdict per drill — the G7 evidence)

| Drill | Verdict | Run | Date |
|-------|---------|-----|------|
${drillRows || "| — | — | — | — |"}

## Founder decision log (append-only; latest = answer of record)

${decisionRows}

## Artifact run history (the four dated families)

${artifactRuns}

## Cadence + standing automation

${RUNWAY.phase.cadence} · gate review fires 1st of each month (armed, first fire Dec 1, 2026) · chaos day #1 Jan 26, 2027 (armed).

---
**Verdict: ${verdictGreen ? "GREEN — engine evidence posture fully green (invariants, inventory, recon, every drill's latest verdict PASS)" : `RED — ${failures.join(" · ")}`}** — gate statuses above remain the owner-side truth; a RED here means the platform-side evidence itself is not currently clean.
*Generated by the Runway panel's one-click master gate pack (engine artifacts.ts, Step 4 of 4). The W13 gate review (Feb 22–28) cites this roll-up alongside the owner-side gate decisions. Filed under Rule R7.*
`;

  return {
    file_stem: "master-gate-pack",
    verdict: verdictGreen ? "GREEN" as const : "RED" as const,
    summary: verdictGreen
      ? `engine posture green — ${live.drills.length} drills latest PASS, invariants + recon clean`
      : `RED: ${failures.join(" · ")}`,
    markdown,
  };
}

/* ---------------- the generator registry + run/latest ---------------- */

const GENERATORS: Record<string, (live: Live) => { file_stem: string; verdict: "GREEN" | "RED"; summary: string; markdown: string }> = {
  "A-W4": generateBaseline,
  "A-W78": generatePromotion,
  "A-W910": generateCredentialRecon,
  "A-W13": generateMasterGatePack,
};

export interface ArtifactRunRow {
  id: number;
  run_id: string;
  artifact_id: string;
  verdict: "GREEN" | "RED";
  summary: string;
  trigger_label: string;
  file: string;
  bytes: number;
  generated_by: string;
  generated_by_name: string;
  created_at: string;
}

/** One-click generation: gather live → render → FILE (dated, never
 * overwriting) → append the honest run row. Returns the run + the pack. */
export function runArtifact(
  user: AuthUser,
  params: { artifact_id?: unknown; trigger?: unknown },
):
  | { ok: true; run: ArtifactRunRow; markdown: string }
  | { ok: false; code: string; message: string; status: number } {
  const id = String(params.artifact_id ?? "").trim();
  const gen = GENERATORS[id];
  if (!gen) {
    return { ok: false, code: "UNKNOWN_ARTIFACT", message: `no artifact family '${id}' (known: ${Object.keys(GENERATORS).join(", ")})`, status: 404 };
  }
  const root = repoRoot();
  if (!root) {
    return { ok: false, code: "NO_REPO_ROOT", message: "repo root not found from the engine — cannot file evidence (expected platform/ops/reports to exist)", status: 500 };
  }
  const trigger = String(params.trigger ?? "").trim().slice(0, 120) || "runway panel one-click";

  const out = gen(liveState());
  const markdown = out.markdown.replace(/\{\{TRIGGER\}\}/g, trigger);
  // dated filename; a same-day re-run never overwrites an earlier pack
  let file = `platform/ops/reports/${out.file_stem}-${today()}.md`;
  if (existsSync(join(root, file))) file = `platform/ops/reports/${out.file_stem}-${today()}-${hhmmss()}.md`;
  writeFileSync(join(root, file), markdown);

  const run_id = `ar_${randomBytes(6).toString("hex")}`;
  db.run(
    "INSERT INTO artifact_runs (run_id, artifact_id, verdict, summary, trigger_label, file, bytes, generated_by, generated_by_name, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [run_id, id, out.verdict, out.summary.slice(0, 300), trigger, file, Buffer.byteLength(markdown), user.id, user.name ?? "", now()],
  );
  const run = db.query("SELECT * FROM artifact_runs WHERE run_id = ?").get(run_id) as ArtifactRunRow;
  return { ok: true, run, markdown };
}

/** The latest run of a family + its filed content (for download/view). */
export function latestArtifactRun(
  artifactId: string,
):
  | { ok: true; run: ArtifactRunRow; markdown: string | null }
  | { ok: false; code: string; message: string; status: number } {
  if (!GENERATORS[artifactId]) {
    return { ok: false, code: "UNKNOWN_ARTIFACT", message: `no artifact family '${artifactId}'`, status: 404 };
  }
  const run = db.query("SELECT * FROM artifact_runs WHERE artifact_id = ? ORDER BY id DESC LIMIT 1").get(artifactId) as ArtifactRunRow | undefined;
  if (!run) {
    return { ok: false, code: "NO_RUN", message: `no run recorded for ${artifactId} yet — generate the pack first`, status: 404 };
  }
  const root = repoRoot();
  let markdown: string | null = null;
  if (root) {
    try {
      markdown = readFileSync(join(root, run.file), "utf8");
    } catch {
      markdown = null; // honest: the row exists, the file was moved/removed
    }
  }
  return { ok: true, run, markdown };
}
