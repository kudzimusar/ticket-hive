/**
 * TicketHive S8 RELEASE-GATE burst — 10k-fan on-sale, zero oversell, origin
 * p95 stable, WHILE a scripted bot attack hammers the same on-sale and a live
 * box office sells POS tickets in parallel (Phase 1 plan view 9: "10k burst →
 * MVP CUT"; the S1 burst proved the crowd alone — this is the gate posture:
 * crowd + bots + box office at once).
 *
 * What runs concurrently:
 *   1. THE CROWD — 10,000 fans, uniform 30s ramp, the REAL on-sale path
 *      (captcha → order → queue → hold → intent → capture), one device token
 *      each (honest devices). Budgets: holds p95 < 1500ms, checkout p95 < 1500ms.
 *   2. THE BOTS — two scripted attackers firing rapid orders from single
 *      device tokens. fraud v1 must block them (429 velocity + 403 blocklist)
 *      with ZERO completed orders from blocklisted tokens.
 *   3. THE BOX OFFICE — a staff POS shift sells cash tickets mid-burst (the
 *      supervised channel coexists with the on-sale; every POS sale posts
 *      full ledger depth and draws from the same guarded inventory).
 *
 * Invariants (a single violation fails the run, view 16):
 *   per-tier conservation initial == remaining + sold + held, EXACT (POS
 *   CONSUMED holds included in sold) · no negative inventory · journal
 *   monotonic · postings balanced · no negative balances · Σ refunds ≤ captured
 *   · the cash rail three-way ties (POS drawer == ledger cash captures).
 *
 * Usage: bun platform/ops/loadtest/burst-s8.ts [--fans N] [--smoke]
 */
import { mkdirSync, writeFileSync } from "node:fs";

const ENGINE = "http://127.0.0.1:3021";
const FAN_TOKEN = "demo-fan";
const ADMIN_TOKEN = "demo-admin";
const STAFF_TOKEN = "demo-staff";

const args = process.argv.slice(2);
const arg = (name: string, def: number | string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const SMOKE = args.includes("--smoke");
const FANS = SMOKE ? 500 : Number(arg("fans", 10_000));
const RAMP_MS = SMOKE ? 8_000 : Number(arg("ramp-ms", 30_000));
const WORKERS = Number(arg("workers", 160));
const SLUG = String(arg("slug", "burst-s8-10k"));
const RUN_TIMEOUT_MS = SMOKE ? 180_000 : 480_000;
const FAN_DEADLINE_MS = 300_000;

const TIERS = [
  { name: "GA Field", price_minor: 2500, remaining: SMOKE ? 280 : 2000, weight: 0.8 },
  { name: "Golden Circle", price_minor: 6000, remaining: SMOKE ? 60 : 500, weight: 0.2 },
];

type Sample = { t: number; kind: string; ms: number };
const latencies: Record<string, number[]> = {};
const statuses: Record<string, number> = {};
const outcomes: Record<string, number> = {};
const probeSamples: {
  t: number; activeHolds: number; waiting: number; negativeRows: number;
  journalMonotonic: boolean; postingsBalanced: boolean; noNegative: boolean; refundsOk: boolean;
}[] = [];
let probeViolations = 0;
let unexpectedErrors = 0;
const timeline: { second: number; arrivals: number; admitted: number; completed: number; soldOut: number; errors: number }[] = [];

// bot + POS sidecar evidence
const botEvidence = {
  attempts: 0, blocked429: 0, blocked403: 0, passed: 0, errors: [] as string[],
  fraudEvents: 0, paidFromBlocked: -1, verdict: "" as string,
};
const posEvidence = {
  sales: 0, totalMinor: 0, receipts: 0, byteIdentical: 0, ledgerCash: -1, drawer: -1, ok: false, errors: [] as string[],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();

async function call(method: string, path: string, body?: unknown, token = FAN_TOKEN): Promise<{ status: number; data: any; ms: number }> {
  const t0 = now();
  const res = await fetch(ENGINE + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try { data = await res.json(); } catch { data = {}; }
  const ms = now() - t0;
  const key = `${method} ${path.split("?")[0].replace(/\/[a-z_0-9-]{6,}/, "/:id")}`;
  (latencies[key] ??= []).push(ms);
  statuses[`${res.status}`] = (statuses[`${res.status}`] ?? 0) + 1;
  return { status: res.status, data, ms };
}

function pct(arr: number[], p: number): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

function bucket(second: number, field: "arrivals" | "admitted" | "completed" | "soldOut" | "errors") {
  let b = timeline.find((t) => t.second === second);
  if (!b) { b = { second, arrivals: 0, admitted: 0, completed: 0, soldOut: 0, errors: 0 }; timeline.push(b); }
  b[field]++;
}

/* ---- the bots: rapid single-token order storms (fraud v1 must eat these) ---- */
async function botStorm(): Promise<void> {
  // resolve the GA tier id for the fixture
  const fx = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const gaTier = (fx.data.tiers as any[]).find((t) => t.name === "GA Field")?.tier_id ?? (fx.data.tiers[0]?.tier_id as string);
  const bots = [`s8-burst-bot-a`, `s8-burst-bot-b`];
  // fire both bots concurrently with the crowd; each hammers single-token orders
  await Promise.all(
    bots.map(async (token) => {
      for (let i = 0; i < 14; i++) {
        const r = await call("POST", "/api/orders", { slug: SLUG, tier_id: gaTier, qty: 1, device_token: token });
        botEvidence.attempts++;
        if (r.status === 201) { botEvidence.passed++; if (botEvidence.passed > 6) botEvidence.errors.push(`bot passed too often: ${r.status}`); }
        else if (r.status === 429) botEvidence.blocked429++;
        else if (r.status === 403) botEvidence.blocked403++;
        else botEvidence.errors.push(`unexpected bot status ${r.status}: ${r.data?.error}`);
        await sleep(40 + Math.random() * 60);
      }
    }),
  );
}

/* ---- the box office: POS cash sales from ramp start (the supervised channel
 * sells WHILE the on-sale runs — early sales guarantee headroom; if the house
 * sells out first, later attempts 409 SOLD_OUT honestly (zero oversell) and
 * the gate counts what landed) ---- */
async function boxOffice(): Promise<void> {
  await sleep(Math.max(600, RAMP_MS * 0.03));
  const fx = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const gaTier = (fx.data.tiers as any[]).find((t) => t.name === "GA Field")?.tier_id ?? (fx.data.tiers[0]?.tier_id as string);
  const eventId = (await call("GET", `/api/events/${SLUG}`)).data?.id as string;
  if (!eventId) { posEvidence.errors.push("fixture event not found"); return; }
  const shift = await call("POST", "/api/pos/shift", { event_id: eventId, lane: "box-office" }, STAFF_TOKEN);
  if (shift.status !== 201) { posEvidence.errors.push(`POS shift open failed: ${shift.status} ${shift.data?.message}`); return; }
  for (let i = 0; i < 8; i++) {
    const tendered = [5000, 5000, 5000, 10000, 5000, 5000, 10000, 5000][i];
    const s = await call("POST", "/api/pos/sale", {
      event_id: eventId, tier_id: gaTier, qty: 1, tender: "CASH", tendered_minor: tendered,
    }, STAFF_TOKEN);
    if (s.status === 409) continue; // house sold out — the honest answer, zero oversell
    if (s.status !== 201) { posEvidence.errors.push(`POS sale failed: ${s.status} ${s.data?.message}`); continue; }
    posEvidence.sales++;
    posEvidence.totalMinor += s.data.sale.amount_minor;
    if (s.data.receipt?.sha256) posEvidence.receipts++;
    const reprint = await call("GET", `/api/pos/receipt/${s.data.sale.id}`, undefined, STAFF_TOKEN);
    if (reprint.status === 200 && reprint.data.byte_identical) posEvidence.byteIdentical++;
    await sleep(1200 + Math.random() * 400);
  }
}

async function main() {
  const t_run0 = now();
  console.log(`[burst-s8] RELEASE GATE: fans=${FANS} ramp=${RAMP_MS}ms workers=${WORKERS} slug=${SLUG}${SMOKE ? " (SMOKE)" : ""} + bot storm + box office`);

  // 0. clean slate + fixture
  const health = await call("GET", "/api/health", undefined, ADMIN_TOKEN);
  if (health.status !== 200) throw new Error("engine down");
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  const fixture = await call("POST", "/api/admin/loadtest-event", {
    slug: SLUG, market: "ZW",
    tiers: TIERS.map(({ name, price_minor, remaining }) => ({ name, price_minor, remaining })),
  }, ADMIN_TOKEN);
  if (fixture.status !== 201) throw new Error(`fixture failed: ${fixture.status} ${JSON.stringify(fixture.data)}`);
  const initialByTier: Record<string, number> = {};
  for (const t of fixture.data.created.tiers) initialByTier[t.name] = t.initial;
  const totalInventory = fixture.data.created.total_inventory;
  const fx = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const tierIds: { id: string; name: string; weight: number }[] = fx.data.tiers.map((t: any) => ({
    id: t.tier_id, name: t.name, weight: TIERS.find((x) => x.name === t.name)?.weight ?? 0.5,
  }));
  const eventId = (await call("GET", `/api/events/${SLUG}`)).data?.id as string;
  console.log(`[burst-s8] fixture live: ${tierIds.map((t) => `${t.name}=${initialByTier[t.name]}`).join(" · ")} (total ${totalInventory})`);

  const detail = await call("GET", `/api/events/${SLUG}`);
  if (detail.status !== 200) throw new Error(`fixture not publicly visible: ${detail.status}`);
  const rails: string[] = (detail.data.rails ?? []).map((r: any) => r.id);

  // 1. invariant probe — every 5s for the whole run (view 16)
  let probing = true;
  const probe = (async () => {
    while (probing) {
      try {
        const stats = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
        const replay = await call("GET", "/api/ledger/replay", undefined, ADMIN_TOKEN);
        const e = stats.data?.engine ?? {};
        const inv = replay.data?.invariants ?? {};
        const sample = {
          t: now() - t_run0, activeHolds: stats.data?.holds?.ACTIVE ?? 0,
          waiting: (stats.data.orders?.NEW ?? 0), negativeRows: e.negative_inventory_rows ?? -1,
          journalMonotonic: !!inv.journal_monotonic, postingsBalanced: !!inv.postings_balanced,
          noNegative: !!inv.no_negative_balances, refundsOk: !!inv.refunds_within_captured,
        };
        probeSamples.push(sample);
        if (sample.negativeRows > 0 || !sample.journalMonotonic || !sample.postingsBalanced || !sample.noNegative || !sample.refundsOk) {
          probeViolations++;
          console.error(`[probe VIOLATION] ${JSON.stringify(sample)}`);
        }
      } catch (e) {
        probeViolations++;
        console.error(`[probe ERROR] ${e}`);
      }
      await sleep(5000);
    }
  })();

  // 2. bots + box office ride WITH the crowd
  const sidecars = Promise.all([botStorm(), boxOffice()]);

  // 3. the crowd — uniform ramp arrivals, worker-bound concurrency
  const t0 = now();
  let cursor = 0;
  let fansDone = 0;
  const queueWaits: number[] = [];
  const checkoutSegments: number[] = [];
  const arrivalDelays: number[] = [];
  let fraudFalsePositives = 0;

  const pickTier = () => {
    const r = Math.random();
    let acc = 0;
    for (const t of tierIds) { acc += t.weight; if (r <= acc) return t; }
    return tierIds[0];
  };

  async function runFan(i: number): Promise<void> {
    const arrivalTarget = t0 + Math.floor((RAMP_MS * i) / FANS);
    const delay = now() - arrivalTarget;
    arrivalDelays.push(delay);
    if (delay < 0) await sleep(-delay);
    bucket(Math.floor((now() - t0) / 1000), "arrivals");
    const deadline = now() + FAN_DEADLINE_MS;
    const deviceToken = `s8-burst-${i}`;

    const cap = await call("GET", "/api/captcha");
    if (cap.status !== 200) { outcomes.error_captcha = (outcomes.error_captcha ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return; }
    const m = String(cap.data.question ?? "").match(/(\d+)\s*\+\s*(\d+)/);
    const answer = m ? String(Number(m[1]) + Number(m[2])) : "";

    const tier = pickTier();
    const qty = Math.random() < 0.75 ? 1 : 2;
    const ord = await call("POST", "/api/orders", { slug: SLUG, tier_id: tier.id, qty, device_token: deviceToken });
    if (ord.status === 429 || ord.status === 403) {
      // an honest one-token fan must NEVER see the fraud screen
      fraudFalsePositives++;
      outcomes.fraud_false_positive = (outcomes.fraud_false_positive ?? 0) + 1;
      return;
    }
    let orderId: string | null = null;
    if (ord.status === 201) {
      orderId = ord.data.order?.order_id ?? null;
    } else if (ord.status === 202) {
      const ticketId = ord.data.queue_ticket_id as string;
      const t_q0 = now();
      let state = "WAITING";
      let polls = 0;
      while (state === "WAITING" && now() < deadline) {
        await sleep(Math.min(4000, 1000 + polls * 250) + Math.random() * 750);
        polls++;
        const q = await call("GET", `/api/queue/${ticketId}`);
        state = q.data?.state ?? "UNKNOWN";
        if (q.status !== 200) break;
      }
      queueWaits.push(now() - t_q0);
      if (state === "CANCELLED") {
        outcomes.sold_out = (outcomes.sold_out ?? 0) + 1;
        bucket(Math.floor((now() - t0) / 1000), "soldOut");
        return;
      }
      if (state !== "ADMITTED") { outcomes.queue_timeout = (outcomes.queue_timeout ?? 0) + 1; return; }
      orderId = ord.data.order_id;
      bucket(Math.floor((now() - t0) / 1000), "admitted");
    } else {
      outcomes.error_order = (outcomes.error_order ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return;
    }
    if (!orderId) { outcomes.error_order = (outcomes.error_order ?? 0) + 1; return; }

    const rail = Math.random() < 0.85 ? rails[0] : (rails[1] ?? rails[0]);
    const hold = await call("POST", "/api/holds", { order_id: orderId, captcha_id: cap.data.captcha_id, captcha_answer: answer, rail });
    if (hold.status === 409) { outcomes.sold_out = (outcomes.sold_out ?? 0) + 1; bucket(Math.floor((now() - t0) / 1000), "soldOut"); return; }
    if (hold.status === 429) { outcomes.limited = (outcomes.limited ?? 0) + 1; return; }
    if (hold.status !== 201) { outcomes.error_hold = (outcomes.error_hold ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return; }

    const t_c0 = now();
    const intent = await call("POST", "/api/payments/intents", { order_id: orderId, rail });
    if (intent.status !== 201) { outcomes.error_intent = (outcomes.error_intent ?? 0) + 1; unexpectedErrors++; return; }
    const pay = await call("POST", "/api/sandbox/pay", { intent_id: intent.data.intent.intent_id, outcome: "approve" });
    if (pay.status !== 200 || pay.data?.order?.state !== "PAID_ISSUED") {
      outcomes.error_pay = (outcomes.error_pay ?? 0) + 1; unexpectedErrors++; return;
    }
    checkoutSegments.push(now() - t_c0);
    outcomes.completed = (outcomes.completed ?? 0) + 1;
    bucket(Math.floor((now() - t0) / 1000), "completed");
  }

  const runDeadline = now() + RUN_TIMEOUT_MS;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      for (;;) {
        const i = cursor++;
        if (i >= FANS) return;
        if (now() > runDeadline) return;
        try { await runFan(i); } catch (e) { outcomes.error_unexpected = (outcomes.error_unexpected ?? 0) + 1; unexpectedErrors++; }
        fansDone++;
        if (fansDone % 1000 === 0) {
          console.log(`[burst-s8] ${fansDone}/${FANS} fans done · completed=${outcomes.completed ?? 0} sold_out=${outcomes.sold_out ?? 0} errors=${unexpectedErrors}`);
        }
      }
    }),
  );
  await sidecars;
  await sleep(1500); // settle in-flight admissions
  probing = false;
  await probe;
  const wallSec = (now() - t0) / 1000;

  // 4. post-run: conservation + invariants + the S8 gates (bots + POS)
  const fxStats = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const conservation: Record<string, { initial: number; remaining: number; sold: number; held: number; ok: boolean }> = {};
  let conservationOk = true;
  for (const t of fxStats.data.tiers) {
    const initial = initialByTier[t.name] ?? -1;
    const ok = initial === t.remaining + t.sold_qty + t.held_qty && !t.negative_remaining;
    conservationOk = conservationOk && ok;
    conservation[t.name] = { initial, remaining: t.remaining, sold: t.sold_qty, held: t.held_qty, ok };
  }
  const finalReplay = await call("GET", "/api/ledger/replay", undefined, ADMIN_TOKEN);
  const inv = finalReplay.data.invariants;

  // fraud verdict (engine-derived)
  const fm = await call("GET", "/api/admin/fraud-metrics", undefined, ADMIN_TOKEN);
  botEvidence.fraudEvents = fm.data?.events?.total ?? 0;
  botEvidence.paidFromBlocked = fm.data?.bot_blocked?.paid_orders_from_blocked_tokens ?? -1;
  botEvidence.verdict = fm.data?.bot_blocked?.verdict ?? "UNKNOWN";
  const botsBlocked =
    botEvidence.blocked429 >= 2 && botEvidence.blocked403 >= 2 && botEvidence.paidFromBlocked === 0 &&
    botEvidence.verdict === "BOTS BLOCKED" && fraudFalsePositives === 0 && botEvidence.errors.length === 0;

  // POS verdict: drawer == ledger cash captures on the fixture
  const close = await call("POST", "/api/pos/shift/close", { event_id: eventId, lane: "box-office" }, STAFF_TOKEN);
  posEvidence.drawer = close.data?.cash_total_minor ?? -1;
  posEvidence.ledgerCash = close.data?.ledger_cash_total_minor ?? -1;
  posEvidence.ok = close.data?.ok === true && posEvidence.sales >= 4 && posEvidence.receipts === posEvidence.sales &&
    posEvidence.byteIdentical === posEvidence.sales && posEvidence.drawer === posEvidence.ledgerCash && posEvidence.errors.length === 0;

  const endpointP95: Record<string, number> = {};
  for (const [k, v] of Object.entries(latencies)) endpointP95[k] = pct(v, 95);
  const results = {
    run: { date: new Date().toISOString(), fans: FANS, ramp_ms: RAMP_MS, workers: WORKERS, smoke: SMOKE, wall_sec: Math.round(wallSec), slug: SLUG, total_inventory: totalInventory, posture: "RELEASE GATE — crowd + bot storm + live box office" },
    outcomes,
    requests: { total: Object.values(statuses).reduce((a, b) => a + b, 0), statuses },
    latency_ms: {
      endpoints_p95: endpointP95,
      endpoints_max: Object.fromEntries(Object.entries(latencies).map(([k, v]) => [k, Math.max(...v)])),
      queue_wait: { p50: pct(queueWaits, 50), p95: pct(queueWaits, 95), max: Math.max(0, ...queueWaits) },
      checkout_segment: { p50: pct(checkoutSegments, 50), p95: pct(checkoutSegments, 95), p99: pct(checkoutSegments, 99), max: Math.max(0, ...checkoutSegments) },
      arrival_delay_behind_ramp_p95_ms: pct(arrivalDelays, 95),
    },
    probe: { samples: probeSamples.length, violations: probeViolations },
    fraud_v1: { ...botEvidence, false_positives_on_honest_fans: fraudFalsePositives, bots_blocked: botsBlocked },
    pos: { ...posEvidence },
    zero_oversell: {
      conservation,
      conservation_ok: conservationOk,
      negative_inventory_rows: fxStats.data.negative_inventory_rows,
      ledger_invariants: inv,
    },
    errors: { unexpected: unexpectedErrors, bot_anomalies: botEvidence.errors },
    timeline: timeline.sort((a, b) => a.second - b.second),
  };

  const verdict =
    conservationOk &&
    fxStats.data.negative_inventory_rows === 0 &&
    inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
    probeViolations === 0 &&
    unexpectedErrors === 0 &&
    !outcomes.queue_timeout &&
    !outcomes.fraud_false_positive &&
    endpointP95["POST /api/holds"] < 1500 &&
    pct(checkoutSegments, 95) < 1500 &&
    botsBlocked &&
    posEvidence.ok;

  const dir = new URL("../../../platform/ops/loadtest/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}burst-s8-10k-${new Date().toISOString().slice(0, 10)}${SMOKE ? "-smoke" : ""}.json`;
  writeFileSync(file, JSON.stringify(results, null, 1));

  console.log("\n================ S8 RELEASE-GATE RESULTS ================");
  console.log(`wall: ${Math.round(wallSec)}s · requests: ${results.requests.total} · outcomes: ${JSON.stringify(outcomes)}`);
  console.log(`checkout segment (hold→paid): p50=${results.latency_ms.checkout_segment.p50}ms p95=${results.latency_ms.checkout_segment.p95}ms (budget <1500ms)`);
  console.log(`POST /api/holds p95: ${endpointP95["POST /api/holds"]}ms · queue wait p95: ${results.latency_ms.queue_wait.p95}ms`);
  console.log(`conservation: ${JSON.stringify(conservation)} → ${conservationOk ? "EXACT" : "MISMATCH"}`);
  console.log(`probe: ${probeSamples.length} samples, ${probeViolations} violations · ledger invariants: ${JSON.stringify(inv)}`);
  console.log(`fraud v1: bots fired ${botEvidence.attempts} orders → 429×${botEvidence.blocked429} · 403×${botEvidence.blocked403} · paid-from-blocked ${botEvidence.paidFromBlocked} · honest-fan false positives ${fraudFalsePositives} → ${botsBlocked ? "BOTS BLOCKED" : "FAIL"}`);
  console.log(`box office: ${posEvidence.sales} POS sales mid-burst · receipts ${posEvidence.receipts} (byte-identical reprints ${posEvidence.byteIdentical}) · drawer ${posEvidence.drawer} == ledger ${posEvidence.ledgerCash} → ${posEvidence.ok ? "EXACT" : "FAIL"}`);
  console.log(`VERDICT: ${verdict ? "PASS — RELEASE GATE CLEARED (zero oversell · p95 stable · bots blocked · box office exact)" : "FAIL"}`);
  console.log(`results → ${file}`);

  // restore demo state (drill_runs + recon_runs preserved — immutable vaults)
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  console.log("[burst-s8] demo state reseeded (100-event catalog restored)");

  if (!verdict) process.exit(1);
}

main().catch((e) => { console.error("[burst-s8] fatal:", e); process.exit(1); });
