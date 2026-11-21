/**
 * TicketHive S4 acceptance harness — Paynow + Paystack end-to-end at sprint
 * depth (Phase 1 plan view 5, S4 row; runway proof: "webhook verify + dedup,
 * webhook→ISSUED ≤ 5s; replay = one ledger entry; delayed MoMo honored").
 *
 * The harness PLAYS THE PSP: it mints provider transactions and delivers
 * SIGNED webhooks over the real HTTP endpoint (/api/webhooks/:rail) — the
 * engine's per-rail HMAC verification, receipt dedup and atomic capture run
 * for real on every delivery. Two fixtures, one per market (the plan's rails):
 *   ZW arena → Paynow (EcoCash-class mobile money, redirect+poll capture)
 *   ZA arena → Paystack (card/EFT, hosted checkout)
 *
 * Cohorts per rail (sprint scale — ~500 payment sessions total, full run):
 *   approve   200×rail — every webhook verifies → capture → PAID_ISSUED +
 *             passes; engine-measured webhook→ISSUED latency ≤ 5s (p95 AND max)
 *   replay     20×rail — the SAME signed webhook delivered 3× (1 original +
 *             2 replays): exactly ONE payment_captured ledger entry each,
 *             rails_state.deduped_webhooks += 2 per replay intent
 *   forged      6×rail — tampered signature → 400 SIGNATURE_INVALID, ledger
 *             journal unchanged, rejected_webhooks += 6 per rail
 *   decline    10×rail — verified decline → order back to HELD (hold alive);
 *             5 of them RETRY same-rail → a FRESH provider transaction (the
 *             dead intent must never be resurrected) → capture → PAID_ISSUED
 *   delayed    12 paynow (EcoCash-style, 4–18s staggered) + 6 paystack —
 *             confirmation lands late INSIDE the pending window → honored,
 *             PAID_ISSUED + rights, per-webhook latency still ≤ 5s
 *   late-money 2×rail (full run only) — success webhook delivered AFTER the
 *             480s hold TTL reclaimed the seats: money captured + AUTO-REFUNDED,
 *             order REVERSED, ZERO rights issued (a reclaimed seat is never
 *             double-issued — the oversell of the payment domain)
 *
 * Evidence filed: results JSON with per-cohort verdicts, engine-measured
 * latency percentiles (from /api/admin/pay-metrics — the engine's own clock,
 * embedded in the results before the end-of-run reseed), rails_state deltas,
 * conservation for both fixtures, ledger invariants + three-way recon.
 *
 * Usage: bun platform/ops/loadtest/pay-e2e.ts [--smoke] [--phase arm|fire]
 *   (full run = `--phase arm`, wait out the 480s TTL, then `--phase fire`;
 *    smoke runs single-phase with no late-money cohort)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";

const ENGINE = "http://127.0.0.1:3021";
const FAN_TOKEN = "demo-fan";
const ADMIN_TOKEN = "demo-admin";

const args = process.argv.slice(2);
const SMOKE = args.includes("--smoke");
const arg = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
/* The late-money circle spans the 480s hold TTL by design — it runs as TWO
 * visits so the TTL elapses NATURALLY between them (no shortened timers, no
 * paused process): `--phase arm` builds the fixtures, arms the late cohort
 * and drives the main cohorts; `--phase fire` (run ≥480s later) proves the
 * post-TTL boundary: the confirmations land on EXPIRED orders, are captured
 * + auto-refunded, and issue ZERO rights. Smoke runs single-phase (no late
 * cohort). The armed-state file between the phases is itself evidence: it
 * timestamps the cohort BEFORE the TTL reclaim could have fired. */
const PHASE = arg("phase", "arm");
const ARMED_FILE = new URL(`../../../platform/ops/loadtest/results/pay-e2e-${new Date().toISOString().slice(0, 10)}-armed.json`, import.meta.url).pathname;

/* ---- cohort sizes ---- */
const N = (full: number, smoke: number) => (SMOKE ? smoke : full);
const COHORTS = {
  approve: N(200, 30), // per rail
  replay: N(20, 4), // per rail (each fires 3 deliveries)
  forged: N(6, 3), // per rail — fabricated transactions, tampered signatures
  decline: N(6, 4), // per rail (retry of them retry same-rail)
  retry: N(3, 2), // per rail — subset of decline that retries
  delayedPaynow: N(12, 3),
  delayedPaystack: N(6, 2),
  latePerRail: SMOKE ? 0 : 2, // the late-money circle needs the full 480s TTL
};
const WORKERS = SMOKE ? 5 : 10; // the queue latches early (late-cohort pins); admissions keep flowing while permanent pins (4 late + 6 declined/rail total) stay under the 12-hold origin cap — no hard stall by cohort design
const SEATS = SMOKE ? 400 : 700; // per fixture
const BUDGET_MS = 5000; // webhook→ISSUED ≤ 5s (S4 acceptance)
const HOLD_TTL_MS = 480_000; // engine constant (view 12)

const SLUG_ZW = SMOKE ? "pay-e2e-smoke-zw" : "pay-e2e-zw";
const SLUG_ZA = SMOKE ? "pay-e2e-smoke-za" : "pay-e2e-za";

type Rail = "paynow" | "paystack";

/* ---------------- the PSP side (sandbox secrets — the harness IS the PSP) ---------------- */

const SECRETS: Record<Rail, string> = { paynow: "sandbox-paynow-secret", paystack: "sk_test_sandbox" };
const hmac = (alg: "sha512", key: string, data: string) => createHmac(alg, key).update(data).digest("hex");

interface SignedDelivery {
  headers: Record<string, string>;
  body: string;
}

/** Mint a SIGNED provider webhook exactly the way the real PSP would. */
function sign(rail: Rail, providerEventId: string, providerTxnId: string, ok: boolean): SignedDelivery {
  if (rail === "paynow") {
    const body = JSON.stringify({ reference: providerEventId, provider_txn_id: providerTxnId, status: ok ? "paid" : "failed" });
    const guid = "sandbox-guid";
    return { headers: { "x-paynow-guid": guid, "x-paynow-signature": hmac("sha512", SECRETS.paynow, `int-sandbox|${guid}|${body}`) }, body };
  }
  const body = JSON.stringify({ event: ok ? "charge.success" : "charge.failed", data: { id: Number(providerEventId), reference: providerTxnId, status: ok ? "success" : "failed" } });
  return { headers: { "x-paystack-signature": hmac("sha512", SECRETS.paystack, body) }, body };
}

/** Same bytes, corrupted signature — a forgery the engine must reject with 400. */
function forge(signed: SignedDelivery): SignedDelivery {
  const key = signed.headers["x-paynow-signature"] ? "x-paynow-signature" : "x-paystack-signature";
  return { headers: { ...signed.headers, [key]: signed.headers[key].replace(/^./, (c) => (c === "0" ? "1" : "0")) }, body: signed.body };
}

let evtSeq = 0;
const nextEventId = (rail: Rail) => (rail === "paynow" ? `s4pw-evt-${++evtSeq}` : String(710_000 + ++evtSeq));

/** Deliver a webhook over the real HTTP endpoint and return the disposition. */
async function deliver(rail: Rail, signed: SignedDelivery): Promise<{ status: number; data: any; ms: number }> {
  const t0 = Date.now();
  const res = await fetch(`${ENGINE}/api/webhooks/${rail}`, { method: "POST", headers: signed.headers, body: signed.body });
  let data: any = null;
  try { data = await res.json(); } catch { data = {}; }
  return { status: res.status, data, ms: Date.now() - t0 };
}

/* ---------------- plumbing ---------------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();

const statuses: Record<string, number> = {};
const httpLatencies: number[] = [];

async function call(method: string, path: string, body?: unknown, token = FAN_TOKEN): Promise<{ status: number; data: any; ms: number }> {
  const t0 = now();
  const res = await fetch(ENGINE + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try { data = await res.json(); } catch { data = {}; }
  statuses[`${res.status}`] = (statuses[`${res.status}`] ?? 0) + 1;
  return { status: res.status, data, ms: now() - t0 };
}

function pct(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * xs.length))];
}

const railCounter = async (rail: string, col: "intents" | "captures" | "deduped_webhooks" | "rejected_webhooks" | "declines") => {
  const stats = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
  return (stats.data?.rails ?? []).find((r: any) => r.rail === rail)?.[col] ?? 0;
};

const expectPerRail = (rail: Rail) => {
  const delayed = rail === "paynow" ? COHORTS.delayedPaynow : COHORTS.delayedPaystack;
  return {
    // a same-rail retry mints a FRESH intent (attempt 2) — counted here;
    // forged webhooks fire at fabricated transactions (no intents of their own)
    intents: COHORTS.approve + COHORTS.replay + COHORTS.decline + COHORTS.retry + delayed + COHORTS.latePerRail,
    captures: COHORTS.approve + COHORTS.replay + COHORTS.retry + delayed + COHORTS.latePerRail,
    deduped: COHORTS.replay * 2,
    rejected: COHORTS.forged,
    declines: COHORTS.decline,
  };
};

const outcomes: Record<string, number> = {};
const bump = (k: string) => { outcomes[k] = (outcomes[k] ?? 0) + 1; };
let unexpectedErrors = 0;

interface Journey {
  rail: Rail;
  slug: string;
  tierId: string;
  seq: number;
}

/** Fan journey up to a LIVE payment intent (queue-aware: a 202 waits for
 * lottery admission like the S3 queue page does). Returns the intent ids. */
async function journeyToIntent(j: Journey, qty: number): Promise<{ orderId: string; intentId: string; providerTxnId: string } | null> {
  const cap = await call("GET", "/api/captcha");
  if (cap.status !== 200) { bump("error_captcha"); unexpectedErrors++; return null; }
  const m = String(cap.data.question ?? "").match(/(\d+)\s*\+\s*(\d+)/);
  const answer = m ? String(Number(m[1]) + Number(m[2])) : "";

  const ord = await call("POST", "/api/orders", { slug: j.slug, tier_id: j.tierId, qty, device_token: `s4-${j.rail}-${j.seq}` });
  let orderId: string | null = null;
  if (ord.status === 201) {
    orderId = ord.data.order?.order_id ?? null;
  } else if (ord.status === 202) {
    // the waiting room latched (the decline/forged/late cohorts deliberately
    // pin holds for the full 480s TTL, so origin admission stalls until the
    // TTL sweep frees headroom) — poll like the fan queue page until lottery
    // admission. Waiter patience MUST outlive the last possible TTL pin (the
    // S3 defect-#5 lesson carried into the payments harness: a deadline
    // shorter than the TTL stall turns a correct engine into a false FAIL).
    const ticketId = ord.data.queue_ticket_id as string;
    const deadline = now() + 660_000; // > 480s TTL + post-sweep drain + settle
    let state = "WAITING";
    let polls = 0;
    while (state === "WAITING" && now() < deadline) {
      await sleep(2000 + Math.random() * 2000);
      polls++;
      if (polls % 20 === 0) console.log(`[pay-e2e] queue-stall ride-out: fan ${j.seq} still waiting after ~${Math.round(polls * 3)}s (pinned holds gate origin admission until the TTL sweep) — patience budget 660s`);
      const q = await call("GET", `/api/queue/${ticketId}`);
      state = q.data?.state ?? "UNKNOWN";
      if (state === "CANCELLED") { bump("queued_sold_out"); return null; }
    }
    if (state !== "ADMITTED") { bump("queue_timeout"); unexpectedErrors++; return null; }
    bump("queued_then_admitted");
    orderId = ord.data.order_id;
  } else {
    bump("error_order"); unexpectedErrors++; return null;
  }
  if (!orderId) { bump("error_order"); unexpectedErrors++; return null; }

  const hold = await call("POST", "/api/holds", { order_id: orderId, captcha_id: cap.data.captcha_id, captcha_answer: answer });
  if (hold.status === 429) { bump("hold_limited"); return null; }
  if (hold.status !== 201) { bump("error_hold"); unexpectedErrors++; return null; }

  const intent = await call("POST", "/api/payments/intents", { order_id: orderId, rail: j.rail });
  if (intent.status !== 201) { bump("error_intent"); unexpectedErrors++; return null; }
  return { orderId, intentId: intent.data.intent.intent_id, providerTxnId: intent.data.intent.provider_txn_id };
}

/* ---------------- cohorts ---------------- */

interface CohortTask extends Journey {
  kind: "approve" | "replay" | "forged" | "decline" | "delayed";
  delayMs?: number;
}

async function runTask(t: CohortTask): Promise<void> {
  // the forged cohort fires at fabricated transactions — no fan journey, no
  // hold, nothing to pin (the signature wall is upstream of any txn lookup)
  if (t.kind === "forged") {
    const d = await deliver(t.rail, forge(sign(t.rail, nextEventId(t.rail), `S4FORGED-${t.rail}-${t.seq}`, true)));
    if (d.status !== 400 || d.data?.error !== "SIGNATURE_INVALID") { bump("forged_FAIL"); unexpectedErrors++; return; }
    bump("forged_rejected");
    return;
  }

  const qty = 1 + (t.seq % 2);
  const j = await journeyToIntent(t, qty);
  if (!j) return;

  switch (t.kind) {
    case "approve": {
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, true));
      httpLatencies.push(d.ms);
      if (d.status !== 200 || d.data?.outcome !== "captured" || d.data?.order_state !== "PAID_ISSUED") {
        bump("approve_FAIL"); unexpectedErrors++;
        console.error(`[approve] FAIL seq=${t.seq} rail=${t.rail}: ${JSON.stringify(d.data)}`);
        return;
      }
      const passes = await call("GET", `/api/orders/${j.orderId}/passes`);
      if (passes.status !== 200 || passes.data?.passes?.length !== qty) { bump("approve_FAIL"); unexpectedErrors++; return; }
      bump("approve_issued");
      return;
    }
    case "replay": {
      const eventId = nextEventId(t.rail);
      const signed = sign(t.rail, eventId, j.providerTxnId, true);
      const first = await deliver(t.rail, signed);
      httpLatencies.push(first.ms);
      if (first.status !== 200 || first.data?.outcome !== "captured" || first.data?.deduped !== false) {
        bump("replay_FAIL"); unexpectedErrors++;
        console.error(`[replay] first delivery FAIL seq=${t.seq}: ${JSON.stringify(first.data)}`);
        return;
      }
      for (let k = 0; k < 2; k++) {
        const replay = await deliver(t.rail, signed); // byte-identical replay
        if (replay.status !== 200 || replay.data?.deduped !== true) {
          bump("replay_FAIL"); unexpectedErrors++;
          console.error(`[replay] replay #${k + 1} FAIL seq=${t.seq}: ${JSON.stringify(replay.data)}`);
          return;
        }
      }
      bump("replay_deduped");
      return;
    }
    case "decline": {
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, false));
      if (d.status !== 200 || d.data?.outcome !== "declined" || d.data?.order_state !== "HELD") {
        bump("decline_FAIL"); unexpectedErrors++;
        console.error(`[decline] FAIL seq=${t.seq}: ${JSON.stringify(d.data)}`);
        return;
      }
      bump("decline_held");
      // a subset retries same-rail: the FAILED intent is history — the retry
      // must mint a FRESH provider transaction, never resurrect the dead one
      if (t.seq % Math.max(1, Math.floor(COHORTS.decline / COHORTS.retry)) === 0) {
        const retry = await call("POST", "/api/payments/intents", { order_id: j.orderId, rail: t.rail });
        if (retry.status !== 201) { bump("retry_FAIL"); unexpectedErrors++; return; }
        const freshTxn = retry.data.intent.provider_txn_id as string;
        if (freshTxn === j.providerTxnId || retry.data.intent.intent_id === j.intentId) {
          bump("retry_resurrected_dead_intent"); unexpectedErrors++;
          console.error(`[retry] FAIL seq=${t.seq}: engine returned the FAILED intent instead of a fresh one`);
          return;
        }
        const pay = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), freshTxn, true));
        httpLatencies.push(pay.ms);
        if (pay.status !== 200 || pay.data?.outcome !== "captured" || pay.data?.order_state !== "PAID_ISSUED") {
          bump("retry_FAIL"); unexpectedErrors++;
          console.error(`[retry] capture FAIL seq=${t.seq}: ${JSON.stringify(pay.data)}`);
          return;
        }
        bump("retry_captured_fresh_intent");
      }
      return;
    }
    case "delayed": {
      const wait = t.delayMs ?? 5000;
      await sleep(wait); // the EcoCash-style confirmation delay (inside the 30-min pending window)
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, true));
      httpLatencies.push(d.ms);
      if (d.status !== 200 || d.data?.outcome !== "captured" || d.data?.order_state !== "PAID_ISSUED") {
        bump("delayed_FAIL"); unexpectedErrors++;
        console.error(`[delayed] FAIL seq=${t.seq} rail=${t.rail} after ${wait}ms: ${JSON.stringify(d.data)}`);
        return;
      }
      if ((d.data?.latency_ms ?? 99999) > BUDGET_MS) { bump("delayed_over_budget"); unexpectedErrors++; return; }
      bump("delayed_honored");
      return;
    }
  }
}

/* ---------------- main ---------------- */

async function main() {
  const t_run0 = now();
  console.log(`[pay-e2e] S4 acceptance run${SMOKE ? " (SMOKE)" : ""}: paynow ZW × (approve ${COHORTS.approve} · replay ${COHORTS.replay} · forged ${COHORTS.forged} · decline ${COHORTS.decline}(retry ${COHORTS.retry}) · delayed ${COHORTS.delayedPaynow}) + paystack ZA × (… · delayed ${COHORTS.delayedPaystack})${COHORTS.latePerRail ? ` · late-money ${COHORTS.latePerRail}/rail after the 480s TTL` : ""}`);

  // 0. pre-flight: engine up + the 1s job loop alive (the S3 protocol)
  {
    const health = await call("GET", "/api/health", undefined, ADMIN_TOKEN);
    if (health.status !== 200) throw new Error("engine down");
    const s1 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if (!s1.data?.jobs?.alive) throw new Error("engine job loop not alive — run: bash platform/ops/gate-review/ensure-engine.sh restart");
    await sleep(2200);
    const s2 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if ((s2.data?.jobs?.ticks ?? 0) <= (s1.data?.jobs?.ticks ?? 0)) throw new Error("job loop ticks did not advance — stale bun --hot session");
    console.log(`[pay-e2e] job loop alive (ticks ${s1.data.jobs.ticks} → ${s2.data.jobs.ticks})`);
    // RBAC: pay-metrics is admin-only (the fan must get 403)
    const fanProbe = await call("GET", "/api/admin/pay-metrics");
    if (fanProbe.status !== 403) throw new Error(`RBAC regression: fan got ${fanProbe.status} on /api/admin/pay-metrics (expected 403)`);
  }

  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  const mk = async (slug: string, market: "ZW" | "ZA") => {
    const fx = await call("POST", "/api/admin/loadtest-event", { slug, market, tiers: [{ name: "GA", price_minor: 2500, remaining: SEATS }] }, ADMIN_TOKEN);
    if (fx.status !== 201) throw new Error(`fixture ${slug} failed: ${fx.status} ${JSON.stringify(fx.data)}`);
    const tiers = (await call("GET", `/api/admin/loadtest-event/${slug}`, undefined, ADMIN_TOKEN)).data.tiers;
    return { slug, tierId: tiers[0].tier_id as string, capacity: tiers[0].capacity as number };
  };
  const zw = await mk(SLUG_ZW, "ZW");
  const za = await mk(SLUG_ZA, "ZA");
  console.log(`[pay-e2e] fixtures: ${zw.slug} (ZW/paynow, ${zw.capacity} seats) + ${za.slug} (ZA/paystack, ${za.capacity} seats)`);

  // 1. the late-money cohort goes FIRST — its holds must outlive the main run
  const lateJournies: { rail: Rail; orderId: string; providerTxnId: string; qty: number }[] = [];
  const lateHoldT0 = now();
  for (const [rail, fixture] of [["paynow", zw], ["paystack", za]] as const) {
    for (let i = 0; i < COHORTS.latePerRail; i++) {
      const j = await journeyToIntent({ rail, slug: fixture.slug, tierId: fixture.tierId, seq: 9000 + i }, 1);
      if (!j) throw new Error("late-money journey failed");
      lateJournies.push({ rail, orderId: j.orderId, providerTxnId: j.providerTxnId, qty: 1 });
    }
  }
  if (lateJournies.length) console.log(`[pay-e2e] late-money cohort armed: ${lateJournies.length} orders held at t=0 — their confirmations land after the ${HOLD_TTL_MS / 1000}s TTL`);

  // 2. the main cohorts — worker pool over the task list
  const tasks: CohortTask[] = [];
  let seq = 0;
  const push = (rail: Rail, fixture: typeof zw, kind: CohortTask["kind"], count: number, delayBase?: number) => {
    for (let i = 0; i < count; i++) {
      tasks.push({ rail, slug: fixture.slug, tierId: fixture.tierId, kind, seq: ++seq, ...(delayBase !== undefined ? { delayMs: delayBase + (i % 15) * 1000 } : {}) });
    }
  };
  for (const [rail, fixture] of [["paynow", zw], ["paystack", za]] as const) {
    push(rail, fixture, "approve", COHORTS.approve);
    push(rail, fixture, "replay", COHORTS.replay);
    push(rail, fixture, "forged", COHORTS.forged);
    push(rail, fixture, "decline", COHORTS.decline);
  }
  push("paynow", zw, "delayed", COHORTS.delayedPaynow, 4000);
  push("paystack", za, "delayed", COHORTS.delayedPaystack, 4000);
  // interleave: shuffle deterministically so rails mix (seeded by index parity)
  tasks.sort((a, b) => ((a.seq * 7919) % 10007) - ((b.seq * 7919) % 10007));

  let cursor = 0;
  let done = 0;
  const runDeadline = now() + 780_000; // covers the deliberate 480s TTL pin stall + the post-sweep drain
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      for (;;) {
        const i = cursor++;
        if (i >= tasks.length) return;
        if (now() > runDeadline) return;
        try { await runTask(tasks[i]); } catch (e) { bump("error_unexpected"); unexpectedErrors++; console.error(`[task] ${tasks[i].kind} seq=${tasks[i].seq} threw:`, e); }
        done++;
        if (done % 60 === 0) console.log(`[pay-e2e] ${done}/${tasks.length} sessions · outcomes ${JSON.stringify(outcomes)} · errors ${unexpectedErrors}`);
      }
    }),
  );
  const mainWallSec = (now() - t_run0) / 1000;
  console.log(`[pay-e2e] main cohorts complete at t=${Math.round(mainWallSec)}s — outcomes ${JSON.stringify(outcomes)}`);

  // 3a. PHASE ARM with a late cohort: hand the armed state to --phase fire.
  // The TTL must elapse naturally between the two visits — the armed file is
  // the timestamped proof that the cohort existed BEFORE any expiry.
  if (lateJournies.length) {
    mkdirSync(new URL(".", import.meta.url).pathname, { recursive: true });
    writeFileSync(ARMED_FILE, JSON.stringify({
      armed_at: new Date().toISOString(),
      late_hold_t0: new Date(lateHoldT0).toISOString(),
      fixtures: { zw: zw.slug, za: za.slug },
      main_wall_sec: Math.round(mainWallSec),
      outcomes, statuses, http_latency_ms: httpLatencies, unexpected_errors: unexpectedErrors,
      late: lateJournies,
      expect_next_event_ids_from: evtSeq,
    }, null, 1));
    console.log(`[pay-e2e] PHASE ARM COMPLETE at t=${Math.round(mainWallSec)}s — outcomes ${JSON.stringify(outcomes)} · errors ${unexpectedErrors}`);
    console.log(`[pay-e2e] armed state → ${ARMED_FILE}`);
    console.log(`[pay-e2e] NEXT: wait out the ${HOLD_TTL_MS / 1000}s hold TTL (≈${Math.ceil((lateHoldT0 + HOLD_TTL_MS - now()) / 1000)}s), then: bun platform/ops/loadtest/pay-e2e.ts --phase fire`);
    console.log("[pay-e2e] NOTE: engine must NOT be reseeded/restarted-wipe before fire — the armed holds + counters ARE the run state");
    return; // NO reseed, NO results file yet — the circle is half-drawn
  }

  // 3b. smoke (no late cohort): verify + report inline
  await verifyAndReport({ lateResults: [], mainWallSec, armWallSec: wallOf(t_run0), fireWallSec: 0, lateHoldT0Iso: null });
}

function wallOf(t0: number): number {
  return Math.round((now() - t0) / 1000);
}

/* ---------------- PHASE FIRE — the post-TTL boundary proof ---------------- */

async function mainFire() {
  const t_fire0 = now();
  let armed: {
    armed_at: string; late_hold_t0: string; fixtures: { zw: string; za: string }; main_wall_sec: number;
    outcomes: Record<string, number>; statuses: Record<string, number>; http_latency_ms: number[]; unexpected_errors: number;
    late: { rail: Rail; orderId: string; providerTxnId: string; qty: number }[];
    expect_next_event_ids_from: number;
  };
  try {
    armed = JSON.parse(await readFile(ARMED_FILE, "utf8"));
  } catch {
    throw new Error(`armed state not found at ${ARMED_FILE} — run --phase arm first`);
  }
  // restore the arm-phase tallies so the final results carry the WHOLE run
  Object.assign(outcomes, armed.outcomes);
  for (const [k, v] of Object.entries(armed.statuses ?? {})) statuses[k] = (statuses[k] ?? 0) + (v as number);
  for (const ms of armed.http_latency_ms ?? []) httpLatencies.push(ms);
  unexpectedErrors += armed.unexpected_errors ?? 0;
  evtSeq = armed.expect_next_event_ids_from ?? 0;

  // engine alive + job loop ticking (the sweep must have fired the expiries)
  {
    const health = await call("GET", "/api/health", undefined, ADMIN_TOKEN);
    if (health.status !== 200) throw new Error("engine down");
    const s1 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if (!s1.data?.jobs?.alive) throw new Error("engine job loop not alive — restart, then re-run fire (arm state is durable)");
    console.log(`[pay-e2e] fire: armed at ${armed.armed_at} · ${armed.late.length} late orders armed · now proving the post-TTL boundary`);
  }

  // every armed order MUST be EXPIRED by now — the confirmations land on dead
  // orders, or the proof is invalid (a PAYMENT_PENDING order would be the
  // WITHIN-window case, which the delayed cohort already covers)
  const deadline = now() + 540_000;
  for (;;) {
    const states = await Promise.all(armed.late.map((l) => call("GET", `/api/orders/${l.orderId}`)));
    const expired = states.filter((o) => o.data?.order?.state === "EXPIRED").length;
    if (expired === armed.late.length) break;
    if (now() > deadline) {
      console.error(`[pay-e2e] FAIL: only ${expired}/${armed.late.length} armed orders EXPIRED — cannot fire post-TTL proof`);
      process.exit(1);
    }
    console.log(`[pay-e2e] fire wait: ${expired}/${armed.late.length} armed orders EXPIRED (TTL sweep) · ${Math.round((deadline - now()) / 1000)}s patience`);
    await sleep(5000);
  }
  await sleep(2500); // settle the sweep's ledger writes

  // the confirmations land NOW — after the TTL reclaimed the seats
  const lateResults: { rail: string; orderId: string; outcome: any; orderState: any; rightsBefore: number }[] = [];
  for (const l of armed.late) {
    const order = await call("GET", `/api/orders/${l.orderId}`);
    const rightsBefore = (order.data?.order?.passes ?? []).length;
    const d = await deliver(l.rail, sign(l.rail, nextEventId(l.rail), l.providerTxnId, true));
    lateResults.push({ rail: l.rail, orderId: l.orderId, outcome: d.data?.outcome, orderState: d.data?.order_state, rightsBefore });
  }
  await sleep(1000);
  await verifyAndReport({ lateResults, mainWallSec: armed.main_wall_sec, armWallSec: armed.main_wall_sec, fireWallSec: wallOf(t_fire0), lateHoldT0Iso: armed.late_hold_t0 });
}

/* ---------------- shared verification + results ---------------- */

async function verifyAndReport(ctx: {
  lateResults: { rail: string; orderId: string; outcome: any; orderState: any; rightsBefore: number }[];
  mainWallSec: number;
  armWallSec: number;
  fireWallSec: number;
  lateHoldT0Iso: string | null;
}): Promise<void> {
  const metrics = (await call("GET", "/api/admin/pay-metrics", undefined, ADMIN_TOKEN)).data;
  const fxZW = (await call("GET", `/api/admin/loadtest-event/${SLUG_ZW}`, undefined, ADMIN_TOKEN)).data;
  const fxZA = (await call("GET", `/api/admin/loadtest-event/${SLUG_ZA}`, undefined, ADMIN_TOKEN)).data;
  const conservation = [fxZW, fxZA].map((fx) => {
    const t = fx.tiers[0];
    const accounted = t.remaining + t.sold_qty + t.held_qty + (t.allocated_qty ?? 0);
    return { fixture: fx.slug, capacity: t.capacity, remaining: t.remaining, sold: t.sold_qty, held: t.held_qty, accounted, ok: accounted === t.capacity && !t.negative_remaining };
  });
  const inv = metrics?.invariants ?? {};
  const recon = metrics?.reconciliation ?? {};

  // rails_state deltas — every webhook delivery accounted for
  const railDeltas: Record<string, any> = {};
  for (const rail of ["paynow", "paystack"]) {
    railDeltas[rail] = {
      intents: await railCounter(rail, "intents"),
      captures: await railCounter(rail, "captures"),
      deduped: await railCounter(rail, "deduped_webhooks"),
      rejected: await railCounter(rail, "rejected_webhooks"),
      declines: await railCounter(rail, "declines"),
    };
  }
  const railsMatch = (["paynow", "paystack"] as Rail[]).every((rail) => {
    const got = railDeltas[rail];
    const want = expectPerRail(rail);
    return Object.entries(want).every(([k, v]) => got[k] === v);
  });

  // per-cohort verdicts
  const expected = {
    approve_issued: COHORTS.approve * 2,
    replay_deduped: COHORTS.replay * 2,
    forged_rejected: COHORTS.forged * 2,
    decline_held: COHORTS.decline * 2,
    retry_captured_fresh_intent: COHORTS.retry * 2,
    delayed_honored: COHORTS.delayedPaynow + COHORTS.delayedPaystack,
  };
  const cohortOk = Object.entries(expected).every(([k, v]) => (outcomes[k] ?? 0) === v);
  const latency = metrics?.webhook_to_issued ?? {};
  const latencyOk = latency.within_budget === true && (latency.all?.max ?? 99999) <= BUDGET_MS && (latency.all?.p95 ?? 99999) <= BUDGET_MS;
  const replayAuditOk = metrics?.replay_audit?.exactly_one_each === true &&
    metrics?.replay_audit?.captured_intents === metrics?.replay_audit?.ledger_entries;
  const lateOk = !COHORTS.latePerRail ? true :
    ctx.lateResults.length === COHORTS.latePerRail * 2 &&
    ctx.lateResults.every((r) => r.outcome === "late_money_refunded" && r.orderState === "REVERSED" && r.rightsBefore === 0) &&
    metrics?.late_money?.rights_issued === 0 &&
    metrics?.late_money?.auto_refunded === true &&
    metrics?.late_money?.orders_reversed === COHORTS.latePerRail * 2;
  const invariantsOk = inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured;
  const reconOk = recon.ok === true;

  const verdict = cohortOk && latencyOk && replayAuditOk && lateOk && railsMatch && invariantsOk && reconOk &&
    conservation.every((c) => c.ok) && unexpectedErrors === 0;

  const results = {
    run: {
      date: new Date().toISOString(), smoke: SMOKE, phase: PHASE,
      arm_wall_sec: ctx.armWallSec, fire_wall_sec: ctx.fireWallSec,
      workers: WORKERS, seats_per_fixture: SEATS, budget_ms: BUDGET_MS,
      late_hold_t0: ctx.lateHoldT0Iso,
      cohorts: { ...COHORTS, late_per_rail: COHORTS.latePerRail },
      fixtures: { zw: SLUG_ZW, za: SLUG_ZA },
    },
    outcomes,
    expected_outcomes: expected,
    cohort_verdicts: { cohortOk, latencyOk, replayAuditOk, lateOk, railsMatch, invariantsOk, reconOk },
    requests: { total: Object.values(statuses).reduce((a, b) => a + b, 0), statuses },
    http_latency_ms: { p50: pct(httpLatencies, 50), p95: pct(httpLatencies, 95), max: httpLatencies.length ? Math.max(...httpLatencies) : 0 },
    engine_metrics: metrics, // the engine's own clock — embedded before the end-of-run reseed
    rails_state: railDeltas,
    rails_state_expected: { paynow: expectPerRail("paynow"), paystack: expectPerRail("paystack") },
    conservation,
    late_money_detail: ctx.lateResults,
    errors: { unexpected: unexpectedErrors },
  };

  const dir = new URL("../../../platform/ops/loadtest/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}pay-e2e-${new Date().toISOString().slice(0, 10)}${SMOKE ? "-smoke" : ""}.json`;
  writeFileSync(file, JSON.stringify(results, null, 1));

  console.log("\n================ S4 PAYMENTS E2E RESULTS ================");
  console.log(`arm ${ctx.armWallSec}s · fire ${ctx.fireWallSec}s · requests: ${results.requests.total} · outcomes: ${JSON.stringify(outcomes)}`);
  console.log(`webhook→ISSUED (engine clock): all n=${latency.all?.n} p50=${latency.all?.p50}ms p95=${latency.all?.p95}ms max=${latency.all?.max}ms · paynow p95=${latency.paynow?.p95}ms · paystack p95=${latency.paystack?.p95}ms → budget ${BUDGET_MS}ms: ${latencyOk ? "WITHIN" : "VIOLATED"}`);
  console.log(`replay audit: ${metrics?.replay_audit?.ledger_entries} ledger entries / ${metrics?.replay_audit?.captured_intents} captured intents (exactly-one-each: ${metrics?.replay_audit?.exactly_one_each}) · deduped ${railDeltas.paynow?.deduped}+${railDeltas.paystack?.deduped}`);
  console.log(`forged: rejected ${railDeltas.paynow?.rejected}+${railDeltas.paystack?.rejected} (expected ${COHORTS.forged} each) · declines ${railDeltas.paynow?.declines}+${railDeltas.paystack?.declines}`);
  console.log(`delayed MoMo: ${outcomes.delayed_honored ?? 0}/${COHORTS.delayedPaynow + COHORTS.delayedPaystack} honored (delays p50 ${metrics?.delayed_momo?.delays_ms?.p50}ms · confirm latency max ${metrics?.delayed_momo?.confirm_latency?.max}ms)`);
  if (COHORTS.latePerRail) {
    console.log(`late money (post-TTL, armed ${ctx.lateHoldT0Iso}): ${ctx.lateResults.map((r) => `${r.rail}:${r.outcome}→${r.orderState}`).join(" · ")} · rights issued ${metrics?.late_money?.rights_issued} (must be 0) · auto-refunded ${metrics?.late_money?.auto_refunded}`);
  }
  console.log(`rails deltas match: ${railsMatch} · conservation: ${conservation.map((c) => `${c.fixture}=${c.ok ? "EXACT" : "DRIFT"}`).join(" ")} · invariants ${invariantsOk} · recon ${reconOk}`);
  console.log(`VERDICT: ${verdict ? "PASS — webhook verify+dedup at sprint scale, webhook→ISSUED ≤ 5s, replay = one ledger entry, delayed MoMo honored, late money auto-refunded (no double-issue)" : "FAIL"}`);
  console.log(`results → ${file}`);

  // restore demo state (drill_runs preserved — immutable evidence vault)
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  console.log("[pay-e2e] demo state reseeded (100-event catalog restored)");

  if (!verdict) process.exit(1);
}

const entry = () => (PHASE === "fire" ? mainFire() : main());
entry().catch((e) => { console.error("[pay-e2e] fatal:", e); process.exit(1); });
