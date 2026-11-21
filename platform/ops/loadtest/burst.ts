/**
 * TicketHive burst harness — S1/S8 acceptance (Phase 1 plan view 5; loadtest
 * README; master plan view 16): "10k-fan burst … with checkout p95 < 1.5s and
 * zero-oversell invariant probe".
 *
 * What this drives (the REAL on-sale path, no shortcuts):
 *   GET  /api/captcha                 — every hold is captcha-gated (view 12)
 *   POST /api/orders                  — 201 direct | 202 waiting room (bounded admission, view 14 S3)
 *   GET  /api/queue/:id               — poll until ADMITTED (the 1s admission job)
 *   POST /api/holds                   — atomic reserve; 409 SOLD_OUT is correct behavior
 *   POST /api/payments/intents        — quote + intent (idempotent)
 *   POST /api/sandbox/pay (approve)   — capture via verified webhook → PAID_ISSUED
 *
 * While the crowd runs, an invariant probe samples every 5s:
 *   /api/ops/stats   → negative_inventory_rows, holds_le_inventory
 *   /api/ledger/replay → journal_monotonic · postings_balanced · no_negative_balances · refunds_within_captured
 * A single violation fails the run (view 16: a violation blocks release).
 *
 * Post-run conservation math (zero oversell, exact):
 *   initial == remaining + sold(PAID_ISSUED|REVERSED) + ACTIVE holds, per tier.
 *
 * Sandbox honesty: there is no CDN in this sandbox — fans drive the origin
 * directly, which is the HARDER test (in production the edge queue page
 * absorbs the crowd; here the waiting room + origin see all of it).
 *
 * Usage: bun platform/ops/loadtest/burst.ts [--fans N] [--ramp-ms MS]
 *        [--workers N] [--slug S] [--smoke]
 */
import { mkdirSync, writeFileSync } from "node:fs";

const ENGINE = "http://127.0.0.1:3021";
const FAN_TOKEN = "demo-fan";
const ADMIN_TOKEN = "demo-admin";

const args = process.argv.slice(2);
const arg = (name: string, def: number | string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const SMOKE = args.includes("--smoke");
const FANS = SMOKE ? 500 : Number(arg("fans", 10_000));
const RAMP_MS = SMOKE ? 8_000 : Number(arg("ramp-ms", 30_000));
const WORKERS = Number(arg("workers", 160));
const SLUG = String(arg("slug", "burst-arena-10k"));
const RUN_TIMEOUT_MS = SMOKE ? 180_000 : 480_000;
const FAN_DEADLINE_MS = 300_000;

const TIERS = [
  { name: "GA Field", price_minor: 2500, remaining: SMOKE ? 260 : 2000, weight: 0.8 },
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

async function main() {
  const t_run0 = now();
  console.log(`[burst] fans=${FANS} ramp=${RAMP_MS}ms workers=${WORKERS} slug=${SLUG}${SMOKE ? " (SMOKE)" : ""}`);

  // 0. clean slate + fixture (deterministic inventory)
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
  // tier ids resolved from the fixture stats endpoint
  const fx = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const tierIds: { id: string; name: string; weight: number }[] = fx.data.tiers.map((t: any) => ({
    id: t.tier_id, name: t.name, weight: TIERS.find((x) => x.name === t.name)?.weight ?? 0.5,
  }));
  console.log(`[burst] fixture live: ${tierIds.map((t) => `${t.name}=${initialByTier[t.name]}`).join(" · ")} (total ${totalInventory})`);

  // rails for the market (self-configuring)
  const detail = await call("GET", `/api/events/${SLUG}`);
  if (detail.status !== 200) throw new Error(`fixture not publicly visible: ${detail.status}`);
  const rails: string[] = (detail.data.rails ?? []).map((r: any) => r.id);
  console.log(`[burst] rails: ${rails.join(" · ")}`);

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

  // 2. the crowd — uniform ramp arrivals, worker-bound concurrency
  const t0 = now();
  let cursor = 0;
  let fansDone = 0;
  const queueWaits: number[] = [];
  const checkoutSegments: number[] = [];
  const arrivalDelays: number[] = [];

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
    const deviceToken = `burst-${i}`;

    // captcha
    const cap = await call("GET", "/api/captcha");
    if (cap.status !== 200) { outcomes.error_captcha = (outcomes.error_captcha ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return; }
    const m = String(cap.data.question ?? "").match(/(\d+)\s*\+\s*(\d+)/);
    const answer = m ? String(Number(m[1]) + Number(m[2])) : "";

    // order create (may queue — bounded admission to origin)
    const tier = pickTier();
    const qty = Math.random() < 0.75 ? 1 : 2;
    const ord = await call("POST", "/api/orders", { slug: SLUG, tier_id: tier.id, qty, device_token: deviceToken });
    let orderId: string | null = null;
    if (ord.status === 201) {
      orderId = ord.data.order?.order_id ?? null;
    } else if (ord.status === 202) {
      const ticketId = ord.data.queue_ticket_id as string;
      const t_q0 = now();
      let state = "WAITING";
      let polls = 0;
      while (state === "WAITING" && now() < deadline) {
        // fan-realistic queue-page polling: 1s → 4s backoff with jitter (a
        // real queue page polls every few seconds, not sub-second)
        await sleep(Math.min(4000, 1000 + polls * 250) + Math.random() * 750);
        polls++;
        const q = await call("GET", `/api/queue/${ticketId}`);
        state = q.data?.state ?? "UNKNOWN";
        if (q.status !== 200) break;
      }
      queueWaits.push(now() - t_q0);
      if (state === "CANCELLED") {
        // sold-out queue close (Smart Queue class): the house is empty — the
        // queue answers "sold out" without an origin hold attempt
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

    // hold — the atomic reserve (409 SOLD_OUT is a CORRECT outcome)
    const rail = Math.random() < 0.85 ? rails[0] : (rails[1] ?? rails[0]);
    const hold = await call("POST", "/api/holds", { order_id: orderId, captcha_id: cap.data.captcha_id, captcha_answer: answer, rail });
    if (hold.status === 409) { outcomes.sold_out = (outcomes.sold_out ?? 0) + 1; bucket(Math.floor((now() - t0) / 1000), "soldOut"); return; }
    if (hold.status === 429) { outcomes.limited = (outcomes.limited ?? 0) + 1; return; }
    if (hold.status !== 201) { outcomes.error_hold = (outcomes.error_hold ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return; }

    // checkout: intent + capture (the origin transaction path)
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
        if (fansDone % 500 === 0) {
          console.log(`[burst] ${fansDone}/${FANS} fans done · completed=${outcomes.completed ?? 0} sold_out=${outcomes.sold_out ?? 0} waiting=${outcomes.queue_timeout ?? 0} errors=${unexpectedErrors}`);
        }
      }
    }),
  );
  await sleep(1500); // settle in-flight admissions
  probing = false;
  await probe;
  const wallSec = (now() - t0) / 1000;

  // 3. post-run conservation + invariants (the zero-oversell math, exact)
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

  const endpointP95: Record<string, number> = {};
  for (const [k, v] of Object.entries(latencies)) endpointP95[k] = pct(v, 95);
  const results = {
    run: { date: new Date().toISOString(), fans: FANS, ramp_ms: RAMP_MS, workers: WORKERS, smoke: SMOKE, wall_sec: Math.round(wallSec), slug: SLUG, total_inventory: totalInventory },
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
    zero_oversell: {
      conservation,
      conservation_ok: conservationOk,
      negative_inventory_rows: fxStats.data.negative_inventory_rows,
      ledger_invariants: inv,
    },
    errors: { unexpected: unexpectedErrors },
    timeline: timeline.sort((a, b) => a.second - b.second),
  };

  const verdict =
    conservationOk &&
    fxStats.data.negative_inventory_rows === 0 &&
    inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
    probeViolations === 0 &&
    unexpectedErrors === 0 &&
    !outcomes.queue_timeout &&
    endpointP95["POST /api/holds"] < 1500 &&
    pct(checkoutSegments, 95) < 1500;

  const dir = new URL("../../../platform/ops/loadtest/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}burst-${new Date().toISOString().slice(0, 10)}${SMOKE ? "-smoke" : ""}.json`;
  writeFileSync(file, JSON.stringify(results, null, 1));

  console.log("\n================ BURST RESULTS ================");
  console.log(`wall: ${Math.round(wallSec)}s · requests: ${results.requests.total} · outcomes: ${JSON.stringify(outcomes)}`);
  console.log(`checkout segment (hold→paid): p50=${results.latency_ms.checkout_segment.p50}ms p95=${results.latency_ms.checkout_segment.p95}ms (budget <1500ms)`);
  console.log(`POST /api/holds p95: ${endpointP95["POST /api/holds"]}ms · queue wait p95: ${results.latency_ms.queue_wait.p95}ms`);
  console.log(`conservation: ${JSON.stringify(conservation)} → ${conservationOk ? "EXACT" : "MISMATCH"}`);
  console.log(`probe: ${probeSamples.length} samples, ${probeViolations} violations · ledger invariants: ${JSON.stringify(inv)}`);
  console.log(`VERDICT: ${verdict ? "PASS — zero oversell, p95 within budget" : "FAIL"}`);
  console.log(`results → ${file}`);

  // 4. restore demo state (drill_runs preserved — immutable evidence vault)
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  console.log("[burst] demo state reseeded (100-event catalog restored)");

  if (!verdict) process.exit(1);
}

main().catch((e) => { console.error("[burst] fatal:", e); process.exit(1); });
