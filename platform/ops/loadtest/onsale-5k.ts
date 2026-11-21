/**
 * TicketHive S3 acceptance harness — the 5k-vs-1k on-sale demo (Phase 1 plan
 * view 5, S3 row; runway proof: "5k parallel hold attempts on 1k seats →
 * exactly 1k held, zero oversell, remainder queued (demo); TTL reclaim fires
 * at 8 min (est.) and restores inventory").
 *
 * What this drives (the REAL on-sale path — same as burst.ts, plus the S3
 * waiting-room experience):
 *   GET  /api/captcha                 — every hold is captcha-gated (view 12)
 *   POST /api/orders                  — 201 direct | 202 waiting room (lottery admission, view 28)
 *   GET  /api/queue/:id               — the fan queue page status poll (live lottery rank + inventory hint)
 *   POST /api/holds                   — atomic reserve; 409 SOLD_OUT is correct behavior
 *   POST /api/payments/intents        — quote + intent
 *   POST /api/sandbox/pay (approve)   — capture via verified webhook → PAID_ISSUED
 *
 * The demo arc it must demonstrate end-to-end:
 *   1. 5,000 fans arrive over a 30s ramp against a 1,000-seat single-tier event
 *   2. wave 1: lottery admissions → holds → payments until the house is FULL
 *      (remaining=0 ∧ sold+held=1000, zero oversell, per-tier conservation EXACT)
 *   3. cart abandoners (every 100th fan) hold seats and never pay — their holds
 *      pin origin slots; the queue stays OPEN showing "all tickets held"
 *   4. t≈+8min: TTL reclaim fires exactly once per abandoned hold → inventory
 *      restored → waiting fans admitted in lottery order → seats RECAPTURED
 *   5. house empty + zero active holds → the sold-out sweep closes the queue —
 *      the remainder is answered "sold out" from the queue (never an origin 409)
 *
 * Evidence filed: results JSON with probes (5s), timeline, per-fan outcomes,
 * randomized-entry statistics (arrival order vs admission order), admission →
 * checkout-completion timings (the S3 metric), TTL reclaim block, conservation.
 *
 * Sandbox honesty (same as burst.ts): there is no CDN here — fans drive the
 * origin directly, which is the HARDER test. The fan polling cadence (3-5s
 * with jitter) is the CDN-able queue-page pattern; production absorbs the
 * crowd at the edge (S8).
 *
 * Usage: bun platform/ops/loadtest/onsale-5k.ts [--smoke]
 *        [--fans N] [--seats N] [--ramp-ms MS] [--workers N] [--slug S]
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
const FANS = SMOKE ? 800 : Number(arg("fans", 5_000));
const SEATS = SMOKE ? 200 : Number(arg("seats", 1_000));
// a genuinely PARALLEL opening spike (the acceptance: "5k parallel hold
// attempts") — real on-sales spike in the first seconds, and only a spike
// stacks 12 concurrent holds on this fast a box, latching the waiting room
// (queueDepth>0 is self-latching: once anyone waits, everyone lines up).
// 4s (not 2s): ~1,250 fans/s latches just as hard at half the spike pressure
// (found in run 2: the 2s spike pushed origin holds p95 to 7.9s on 2 cores)
const RAMP_MS = SMOKE ? 600 : Number(arg("ramp-ms", 4_000));
// one worker per fan: a queued fan occupies its worker for the whole wait
// (the poll loop sleeps server-side events) — fewer workers than fans turns
// the parallel wave into a worker-starved trickle (found in smoke 2026-11-21)
const WORKERS = Number(arg("workers", FANS));
const SLUG = String(arg("slug", SMOKE ? "onsale-smoke-arena" : "onsale-5k-arena"));
const RUN_TIMEOUT_MS = SMOKE ? 300_000 : 1_320_000; // full run spans house-full + the 8-min TTL + recapture + close
const FAN_DEADLINE_MS = SMOKE ? 240_000 : 1_200_000; // waiters must outlive the LAST abandoner hold's TTL (house-full + 480s + settle)
// smoke runs abandoner-free so the house drains and the queue closes cleanly
// without waiting out an 8-minute TTL (the full run proves the TTL circle)
const ABANDONER_MOD = SMOKE ? 10_000 : 100; // every Nth fan holds then never pays (cart abandoner)

type Sample = { t: number; kind: string; ms: number };
const latencies: Record<string, number[]> = {};
const statuses: Record<string, number> = {};
const outcomes: Record<string, number> = {};
const queueWaits: number[] = [];
const admissionToCheckout: number[] = [];
const arrivalDelays: number[] = [];
/** randomized-entry evidence: [arrivalIndex, admissionSequence] per admitted fan */
const admissionOrder: [number, number][] = [];
const probeSamples: {
  t: number; remaining: number; sold: number; held: number; waiting: number; admitted: number; cancelled: number;
  activeHolds: number; negativeRows: number; integrityOk: boolean;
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
  console.log(`[onsale] fans=${FANS} seats=${SEATS} ramp=${RAMP_MS}ms workers=${WORKERS} abandoner=every-${ABANDONER_MOD}th slug=${SLUG}${SMOKE ? " (SMOKE)" : ""}`);

  // 0. clean slate + the 1,000-seat single-tier fixture (deterministic inventory)
  const health = await call("GET", "/api/health", undefined, ADMIN_TOKEN);
  if (health.status !== 200) throw new Error("engine down");
  // pre-flight: the 1s background jobs (TTL sweep · sold-out sweep · admission)
  // must be ALIVE — a stale bun --hot job loop serves routes while the sweeps
  // silently never fire (found 2026-11-21; restart via ensure-engine.sh restart)
  {
    const s1 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if (!s1.data?.jobs?.alive) throw new Error("engine job loop not alive (jobs.alive=false) — run: bash platform/ops/gate-review/ensure-engine.sh restart");
    await sleep(2200);
    const s2 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    const advanced = (s2.data?.jobs?.ticks ?? 0) > (s1.data?.jobs?.ticks ?? 0);
    if (!advanced) throw new Error("engine job loop ticks did not advance — stale bun --hot session; run: bash platform/ops/gate-review/ensure-engine.sh restart");
    console.log(`[onsale] job loop alive (ticks ${s1.data.jobs.ticks} → ${s2.data.jobs.ticks})`);
  }
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  const fixture = await call("POST", "/api/admin/loadtest-event", {
    slug: SLUG, market: "ZW",
    tiers: [{ name: "GA", price_minor: 2500, remaining: SEATS }],
  }, ADMIN_TOKEN);
  if (fixture.status !== 201) throw new Error(`fixture failed: ${fixture.status} ${JSON.stringify(fixture.data)}`);
  const fx0 = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const tierId = fx0.data.tiers[0].tier_id as string;
  const capacity = fx0.data.tiers[0].capacity as number;
  if (capacity !== SEATS) throw new Error(`fixture capacity mismatch: ${capacity} != ${SEATS}`);
  console.log(`[onsale] fixture live: GA × ${SEATS} (capacity column ${capacity}) — the house`);

  // 1. invariant + house-status probe — every 5s for the whole run (view 16)
  let houseFullAt: number | null = null;      // first probe: remaining=0 ∧ sold+held=SEATS
  let restoredAt: number | null = null;       // first probe AFTER house-full with remaining>0
  let closedAt: number | null = null;         // first probe: waiting=0 ∧ cancelled>0 ∧ remaining=0 ∧ held=0
  let probing = true;
  const probe = (async () => {
    while (probing) {
      try {
        const fx = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
        const stats = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
        const replay = await call("GET", "/api/ledger/replay", undefined, ADMIN_TOKEN);
        const tier = fx.data.tiers[0];
        const remaining = tier.remaining as number;
        const sold = tier.sold_qty as number;
        const held = tier.held_qty as number;
        const accounted = sold + held + remaining + (tier.allocated_qty ?? 0);
        const waiting = fx.data.queue.WAITING ?? 0;
        const admittedQ = fx.data.queue.ADMITTED ?? 0;
        const cancelledQ = fx.data.queue.CANCELLED ?? 0;
        const e = stats.data?.engine ?? {};
        const inv = replay.data?.invariants ?? {};
        const sample = {
          t: now() - t_run0, remaining, sold, held, waiting, admitted: admittedQ, cancelled: cancelledQ,
          activeHolds: stats.data?.holds?.ACTIVE ?? 0, negativeRows: e.negative_inventory_rows ?? -1,
          integrityOk: e.inventory_integrity?.capacity_consistent !== false,
          journalMonotonic: !!inv.journal_monotonic, postingsBalanced: !!inv.postings_balanced,
          noNegative: !!inv.no_negative_balances, refundsOk: !!inv.refunds_within_captured,
        };
        probeSamples.push(sample);
        console.log(
          `[house] t=${Math.round(sample.t / 1000)}s remaining=${remaining} sold=${sold} held=${held} ` +
          `waiting=${waiting} admitted=${admittedQ} cancelled=${cancelledQ} activeHolds=${sample.activeHolds}`,
        );
        if (accounted !== capacity || sample.negativeRows > 0 || !sample.integrityOk ||
            !sample.journalMonotonic || !sample.postingsBalanced || !sample.noNegative || !sample.refundsOk) {
          probeViolations++;
          console.error(`[probe VIOLATION] accounted=${accounted}/${capacity} ${JSON.stringify(sample)}`);
        }
        if (houseFullAt === null && remaining === 0 && sold + held === capacity) houseFullAt = sample.t;
        if (houseFullAt !== null && restoredAt === null && remaining > 0) restoredAt = sample.t;
        if (closedAt === null && waiting === 0 && cancelledQ > 0 && remaining === 0 && held === 0) closedAt = sample.t;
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
  let admissionSeq = 0;
  let completionsAfterRestore = 0;

  async function runFan(i: number): Promise<void> {
    const arrivalTarget = t0 + Math.floor((RAMP_MS * i) / FANS);
    const delay = now() - arrivalTarget;
    arrivalDelays.push(delay);
    if (delay < 0) await sleep(-delay);
    bucket(Math.floor((now() - t0) / 1000), "arrivals");
    const deadline = now() + FAN_DEADLINE_MS;
    const deviceToken = `onsale-${i}`;
    const isAbandoner = i % ABANDONER_MOD === Math.floor(ABANDONER_MOD / 2);

    // captcha (single-use, fetched up front like a real fan would)
    const cap = await call("GET", "/api/captcha");
    if (cap.status !== 200) { outcomes.error_captcha = (outcomes.error_captcha ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return; }
    const m = String(cap.data.question ?? "").match(/(\d+)\s*\+\s*(\d+)/);
    const answer = m ? String(Number(m[1]) + Number(m[2])) : "";

    // order create — 201 direct | 202 the virtual waiting room
    const qty = Math.random() < 0.75 ? 1 : 2;
    const ord = await call("POST", "/api/orders", { slug: SLUG, tier_id: tierId, qty, device_token: deviceToken });
    let orderId: string | null = null;
    let admittedAtWall: number | null = null;
    if (ord.status === 201) {
      orderId = ord.data.order?.order_id ?? null;
    } else if (ord.status === 202) {
      const ticketId = ord.data.queue_ticket_id as string;
      const t_q0 = now();
      let state = "WAITING";
      let polls = 0;
      while (state === "WAITING" && now() < deadline) {
        // fan-realistic queue-page polling: 8-12s with jitter — what a real
        // queue page does (auto-refresh every ~10s), and the rate a CDN-served
        // page imposes on origin. Faster cadences are a self-inflicted DDoS:
        // the first full run's 3-5s × 4,900 waiters ≈ 1,200 polls/s saturated
        // the 2-core box (queue status p95 18.6s — found 2026-11-21, fixed).
        await sleep(8000 + Math.random() * 4000);
        polls++;
        const q = await call("GET", `/api/queue/${ticketId}`);
        state = q.data?.state ?? "UNKNOWN";
        if (q.status !== 200) break;
        if (state === "CANCELLED") {
          // sold-out close (Smart Queue): the house is empty and nothing can
          // come back — the fan is answered from the queue, never at origin
          outcomes.sold_out_queue = (outcomes.sold_out_queue ?? 0) + 1;
          queueWaits.push(now() - t_q0);
          bucket(Math.floor((now() - t0) / 1000), "soldOut");
          return;
        }
      }
      if (state === "ADMITTED") {
        admissionSeq++;
        admissionOrder.push([i, admissionSeq]);
        admittedAtWall = now();
        queueWaits.push(admittedAtWall - t_q0);
        orderId = ord.data.order_id;
        bucket(Math.floor((now() - t0) / 1000), "admitted");
      } else if (state === "WAITING") {
        outcomes.queue_timeout = (outcomes.queue_timeout ?? 0) + 1;
        return;
      } else {
        outcomes.error_queue = (outcomes.error_queue ?? 0) + 1; unexpectedErrors++; return;
      }
    } else {
      outcomes.error_order = (outcomes.error_order ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return;
    }
    if (!orderId) { outcomes.error_order = (outcomes.error_order ?? 0) + 1; return; }

    // hold — the atomic reserve (409 SOLD_OUT is a CORRECT outcome)
    const hold = await call("POST", "/api/holds", { order_id: orderId, captcha_id: cap.data.captcha_id, captcha_answer: answer });
    if (hold.status === 409) { outcomes.sold_out_after_admit = (outcomes.sold_out_after_admit ?? 0) + 1; bucket(Math.floor((now() - t0) / 1000), "soldOut"); return; }
    if (hold.status === 429) { outcomes.limited = (outcomes.limited ?? 0) + 1; return; }
    if (hold.status !== 201) { outcomes.error_hold = (outcomes.error_hold ?? 0) + 1; unexpectedErrors++; bucket(Math.floor((now() - t0) / 1000), "errors"); return; }

    if (isAbandoner) {
      // cart abandoner: seats held, payment never happens — the TTL reclaim
      // sweep will fire exactly once at +480s and restore this inventory
      outcomes.abandoned_hold = (outcomes.abandoned_hold ?? 0) + 1;
      return;
    }

    // checkout: intent + capture (the origin transaction path)
    const t_c0 = now();
    const intent = await call("POST", "/api/payments/intents", { order_id: orderId, rail: "paynow" });
    if (intent.status !== 201) { outcomes.error_intent = (outcomes.error_intent ?? 0) + 1; unexpectedErrors++; return; }
    const pay = await call("POST", "/api/sandbox/pay", { intent_id: intent.data.intent.intent_id, outcome: "approve" });
    if (pay.status !== 200 || pay.data?.order?.state !== "PAID_ISSUED") {
      outcomes.error_pay = (outcomes.error_pay ?? 0) + 1; unexpectedErrors++; return;
    }
    if (admittedAtWall !== null) {
      admissionToCheckout.push(now() - admittedAtWall); // S3 metric: admission → checkout completion
      if (restoredAt !== null && admittedAtWall - t_run0 > restoredAt) completionsAfterRestore++;
    }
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
        if (fansDone % 250 === 0) {
          console.log(`[onsale] ${fansDone}/${FANS} fans resolved · completed=${outcomes.completed ?? 0} sold_out=${(outcomes.sold_out_queue ?? 0) + (outcomes.sold_out_after_admit ?? 0)} abandoned=${outcomes.abandoned_hold ?? 0} waiting=${outcomes.queue_timeout ?? 0} errors=${unexpectedErrors}`);
        }
      }
    }),
  );
  await sleep(2500); // settle final admissions + the sold-out sweep
  probing = false;
  await probe;
  const wallSec = (now() - t0) / 1000;

  // 3. final state: conservation + TTL reclaim + queue close (the exact math)
  const fx = await call("GET", `/api/admin/loadtest-event/${SLUG}`, undefined, ADMIN_TOKEN);
  const tier = fx.data.tiers[0];
  const conservation = {
    capacity, remaining: tier.remaining, sold: tier.sold_qty, held: tier.held_qty, allocated: tier.allocated_qty ?? 0,
    ok: capacity === tier.remaining + tier.sold_qty + tier.held_qty + (tier.allocated_qty ?? 0) && !tier.negative_remaining,
  };
  const ttl = fx.data.ttl_reclaim;
  // TTL-circle certificate (arithmetic, not sampling): every expired hold
  // returned its seats to remaining; the queue only closes at remaining=0 AND
  // zero ACTIVE holds — so a CLOSED queue with final sold == capacity proves
  // every reclaimed seat was resold (recaptured). The 5s probe often misses
  // the brief restoration windows (found in run 2), so this is the proof.
  const recapturedSeats = Math.max(0, (ttl.expired_qty ?? 0) - (tier.remaining + tier.held_qty));
  const finalReplay = await call("GET", "/api/ledger/replay", undefined, ADMIN_TOKEN);
  const inv = finalReplay.data.invariants;

  // randomized-entry evidence: admission order vs arrival order
  const admittedPairs = admissionOrder.slice().sort((a, b) => b[1] - a[1]); // by admission sequence
  let outOfOrderAdjacent = 0;
  for (let k = 1; k < admittedPairs.length; k++) {
    if (admittedPairs[k][0] < admittedPairs[k - 1][0]) outOfOrderAdjacent++;
  }
  const first100 = admittedPairs.slice(0, 100).map((p) => p[0]);
  const arrivalSpread = first100.length
    ? { min: Math.min(...first100), median: first100.slice().sort((a, b) => a - b)[Math.floor(first100.length / 2)], max: Math.max(...first100) }
    : null;
  const randomizedEntry = {
    admitted_with_evidence: admissionOrder.length,
    adjacent_pairs_out_of_arrival_order: outOfOrderAdjacent,
    adjacent_pairs_total: Math.max(0, admittedPairs.length - 1),
    out_of_order_fraction: admittedPairs.length > 1 ? Math.round((outOfOrderAdjacent / (admittedPairs.length - 1)) * 1000) / 1000 : null, // FIFO≈1.0 · random≈0.5
    first_100_admitted_arrival_index_spread: arrivalSpread, // should span the whole ramp, not 0-100
  };

  const endpointP95: Record<string, number> = {};
  for (const [k, v] of Object.entries(latencies)) endpointP95[k] = pct(v, 95);
  const peakActiveHolds = Math.max(0, ...probeSamples.map((s) => s.activeHolds));
  const houseFullSeen = houseFullAt !== null;

  const results = {
    run: {
      date: new Date().toISOString(), fans: FANS, seats: SEATS, ramp_ms: RAMP_MS, workers: WORKERS,
      abandoner_every: ABANDONER_MOD, smoke: SMOKE, wall_sec: Math.round(wallSec), slug: SLUG,
    },
    outcomes,
    requests: { total: Object.values(statuses).reduce((a, b) => a + b, 0), statuses },
    latency_ms: {
      endpoints_p95: endpointP95,
      queue_wait: { p50: pct(queueWaits, 50), p95: pct(queueWaits, 95), max: Math.max(0, ...queueWaits) },
      admission_to_checkout_completion: { n: admissionToCheckout.length, p50: pct(admissionToCheckout, 50), p95: pct(admissionToCheckout, 95), max: Math.max(0, ...admissionToCheckout) },
      arrival_delay_behind_ramp_p95_ms: pct(arrivalDelays, 95),
    },
    probe: { samples: probeSamples.length, violations: probeViolations },
    house: {
      house_full_at_ms: houseFullAt,         // exactly 1k held (sold+held == capacity, remaining 0)
      inventory_restored_at_ms: restoredAt,  // informational: the 5s probe may miss brief windows
      queue_closed_at_ms: closedAt,          // sold-out sweep answered the remainder
      peak_concurrent_active_holds: peakActiveHolds, // origin bound (soft cap 12; spike refills pump past it)
      completions_after_restore: completionsAfterRestore, // informational (client-clock approximation)
    },
    zero_oversell: {
      conservation,
      negative_inventory_rows: fx.data.negative_inventory_rows,
      ledger_invariants: inv,
    },
    ttl_reclaim: { ...ttl, recaptured_seats: recapturedSeats, circle_certified: closedAt !== null && recapturedSeats >= 1 },
    randomized_entry: randomizedEntry,
    errors: { unexpected: unexpectedErrors },
    timeline: timeline.sort((a, b) => a.second - b.second),
  };

  const verdict =
    conservation.ok &&
    fx.data.negative_inventory_rows === 0 &&
    inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
    probeViolations === 0 &&
    unexpectedErrors === 0 &&
    !outcomes.queue_timeout &&
    houseFullSeen &&
    (outcomes.sold_out_queue ?? 0) > 0 && // the remainder was queued and answered from the queue
    endpointP95["POST /api/holds"] < 10_000 && // sanity bound: origin survived the direct spike (the 1.5s budget is S8's edge-absorbed posture)
    pct(admissionToCheckout, 95) < 30_000 &&
    randomizedEntry.out_of_order_fraction !== null && randomizedEntry.out_of_order_fraction < 0.9 &&
    (!SMOKE
      ? ttl.expired_holds >= 1 &&
        ttl.exactly_once &&
        closedAt !== null &&
        recapturedSeats >= 1 // the close certificate: every reclaimed seat was resold
      : true);

  const dir = new URL("../../../platform/ops/loadtest/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}onsale-5k-${new Date().toISOString().slice(0, 10)}${SMOKE ? "-smoke" : ""}.json`;
  writeFileSync(file, JSON.stringify(results, null, 1));

  console.log("\n================ S3 ON-SALE DEMO RESULTS ================");
  console.log(`wall: ${Math.round(wallSec)}s · requests: ${results.requests.total} · outcomes: ${JSON.stringify(outcomes)}`);
  console.log(`house: full@${houseFullAt === null ? "—" : Math.round(houseFullAt / 1000) + "s"} · restored@${restoredAt === null ? "—" : Math.round(restoredAt / 1000) + "s"} · closed@${closedAt === null ? "—" : Math.round(closedAt / 1000) + "s"} · peak active holds ${peakActiveHolds}/12`);
  console.log(`conservation: ${JSON.stringify(conservation)} → ${conservation.ok ? "EXACT" : "MISMATCH"}`);
  console.log(`TTL reclaim: ${ttl.expired_holds} holds / ${ttl.expired_qty} seats expired · ledger events ${ttl.ledger_hold_expired_events} (exactly-once: ${ttl.exactly_once}) · recaptured ${recapturedSeats} (close certificate: ${closedAt !== null && recapturedSeats >= 1}) · first ${ttl.first_expiry_at}`);
  console.log(`randomized entry: ${randomizedEntry.admitted_with_evidence} admitted · out-of-order fraction ${randomizedEntry.out_of_order_fraction} (FIFO≈1.0, random≈0.5) · first-100 arrival spread ${JSON.stringify(arrivalSpread)}`);
  console.log(`admission→checkout: n=${admissionToCheckout.length} p50=${pct(admissionToCheckout, 50)}ms p95=${pct(admissionToCheckout, 95)}ms · queue wait p95=${results.latency_ms.queue_wait.p95}ms`);
  console.log(`recapture after restore: ${completionsAfterRestore} completions · probe: ${probeSamples.length} samples, ${probeViolations} violations · invariants: ${JSON.stringify(inv)}`);
  console.log(`VERDICT: ${verdict ? "PASS — exactly 1k held, zero oversell, remainder queued, TTL reclaim restored + recaptured" : "FAIL"}`);
  console.log(`results → ${file}`);

  // 4. restore demo state (drill_runs preserved — immutable evidence vault)
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  console.log("[onsale] demo state reseeded (100-event catalog restored)");

  if (!verdict) process.exit(1);
}

main().catch((e) => { console.error("[onsale] fatal:", e); process.exit(1); });
