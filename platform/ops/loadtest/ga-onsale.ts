/**
 * TicketHive GA — THE FIRST PAID ON-SALES ON 4 RAILS (Phase 1 runway GA row:
 * "first paid on-sales on 4 rails"). This is GA day one on the real catalog:
 * the eight lighthouse events open, and the harness plays the PSP for all
 * four rails — every capture is a REAL SIGNED WEBHOOK over HTTP, per-rail
 * signature schemes exact (paynow/paystack HMAC-SHA512 · stripe HMAC-SHA256
 * t.v1 · paypal transmission-id), the engine's verify/dedup/capture core
 * running for real on every delivery.
 *
 * Rails → events (R1/R2): paynow + stripe + paypal on the ZW lighthouses
 * (USD; MoMo + diaspora card rails), paystack on the ZA lighthouses (ZAR,
 * VAT-bearing fee lines).
 *
 * Cohorts per rail: approve 24 · replay 3 (byte-identical ×3 → one capture) ·
 * forged 2 (tampered sig → 400, zero ledger effect) · decline 2 + retry
 * (fresh provider txn) · delayed 4 (MoMo-style, 3–9s inside the window).
 * Monitor probes file on-sale-window samples around the waves; the on-call
 * surface is read live at open (the pager's source of truth).
 *
 * Evidence: results JSON with per-cohort verdicts + engine-measured
 * webhook→ISSUED latencies + rails counters + per-lighthouse conservation +
 * ledger invariants + three-way recon. Report: ga-first-onsales-<date>.md.
 *
 * Usage: bun platform/ops/loadtest/ga-onsale.ts [--smoke]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createHmac } from "node:crypto";

const ENGINE = "http://127.0.0.1:3021";
const FAN_TOKEN = "demo-fan";
const ADMIN_TOKEN = "demo-drill";
const STAFF_TOKEN = "demo-staff";
const SMOKE = process.argv.slice(2).includes("--smoke");

type Rail = "paynow" | "paystack" | "stripe" | "paypal";
const RAILS: Rail[] = ["paynow", "paystack", "stripe", "paypal"];

const ZW_EVENTS = ["african-stars-tour-harare", "harare-gospel-convention", "african-stars-tour-bulawayo", "bulawayo-praise-convention"];
const ZA_EVENTS = ["african-stars-tour-joburg", "joburg-gospel-convention", "african-stars-tour-cape-town", "cape-town-praise-festival"];
const RAIL_EVENTS: Record<Rail, string[]> = { paynow: ZW_EVENTS, stripe: ZW_EVENTS, paypal: ZW_EVENTS, paystack: ZA_EVENTS };

const N = (full: number, smoke: number) => (SMOKE ? smoke : full);
const COHORTS = { approve: N(24, 4), replay: N(3, 1), forged: N(2, 1), decline: N(2, 1), delayed: N(4, 1) };
const BUDGET_MS = 5000; // webhook→ISSUED ≤ 5s (the standing acceptance)

/* ---- the PSP side (sandbox secrets — the harness IS the PSP) ---- */
const SECRETS: Record<Rail, string> = { paynow: "sandbox-paynow-secret", paystack: "sk_test_sandbox", stripe: "whsec_sandbox", paypal: "pp-sandbox-secret" };
const hmac = (alg: "sha256" | "sha512", key: string, data: string) => createHmac(alg, key).update(data).digest("hex");

const RUN_NONCE = Date.now().toString(36); // provider event ids never collide across runs (the engine dedups by id — forever)
const RUN_NUM = Date.now() % 10_000_000; // numeric offset for rails with numeric ids (paystack)

/** Per-rail signers — each returns the SIGNED webhook exactly the way the
 * real PSP would (capture events, per-rail signature scheme). */
const SIGNERS: Record<Rail, (providerEventId: string, providerTxnId: string, ok: boolean) => { headers: Record<string, string>; body: string }> = {
  paynow: (providerEventId, providerTxnId, ok) => {
    const body = JSON.stringify({ reference: providerEventId, provider_txn_id: providerTxnId, status: ok ? "paid" : "failed" });
    const guid = "sandbox-guid";
    return { headers: { "x-paynow-guid": guid, "x-paynow-signature": hmac("sha512", SECRETS.paynow, `int-sandbox|${guid}|${body}`) }, body };
  },
  paystack: (providerEventId, providerTxnId, ok) => {
    const body = JSON.stringify({ event: ok ? "charge.success" : "charge.failed", data: { id: Number(providerEventId), reference: providerTxnId, status: ok ? "success" : "failed" } });
    return { headers: { "x-paystack-signature": hmac("sha512", SECRETS.paystack, body) }, body };
  },
  stripe: (providerEventId, providerTxnId, ok) => {
    const t = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ id: providerEventId, type: ok ? "payment_intent.succeeded" : "payment_intent.payment_failed", data: { object: { id: providerTxnId } } });
    return { headers: { "stripe-signature": `t=${t},v1=${hmac("sha256", SECRETS.stripe, `${t}.${body}`)}` }, body };
  },
  paypal: (providerEventId, providerTxnId, ok) => {
    const body = JSON.stringify({ id: `WH-${providerEventId}`, event_type: ok ? "PAYMENT.CAPTURE.COMPLETED" : "PAYMENT.CAPTURE.DENIED", resource: { id: providerTxnId } });
    return { headers: { "paypal-transmission-id": providerEventId, "x-paypal-signature": hmac("sha256", SECRETS.paypal, `${providerEventId}|${body}`) }, body };
  },
};
function sign(rail: Rail, providerEventId: string, providerTxnId: string, ok: boolean) {
  const signer = SIGNERS[rail];
  if (!signer) throw new Error(`sign(): unknown rail ${JSON.stringify(rail)}`);
  return signer(providerEventId, providerTxnId, ok);
}
function forge(rail: Rail, signed: { headers: Record<string, string>; body: string }) {
  const key = rail === "paynow" ? "x-paynow-signature" : rail === "paystack" ? "x-paystack-signature" : rail === "stripe" ? "stripe-signature" : "x-paypal-signature";
  if (!signed?.headers?.[key]) throw new Error(`forge(): no ${key} header (rail=${rail})`);
  return { headers: { ...signed.headers, [key]: signed.headers[key].replace(/^./, (c) => (c === "0" ? "1" : "0")) }, body: signed.body };
}

let evtSeq = 0;
const nextEventId = (rail: Rail) => (rail === "paystack" ? String(900_000_000 + RUN_NUM * 100 + ++evtSeq) : `ga-${RUN_NONCE}-${rail}-evt-${++evtSeq}`);

async function deliver(rail: Rail, signed: { headers: Record<string, string>; body: string }) {
  const t0 = Date.now();
  const res = await fetch(`${ENGINE}/api/webhooks/${rail}`, { method: "POST", headers: signed.headers, body: signed.body });
  let data: any = {};
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data, ms: Date.now() - t0 };
}

/* ---- plumbing ---- */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const outcomes: Record<string, number> = {};
const bump = (k: string) => { outcomes[k] = (outcomes[k] ?? 0) + 1; };
let unexpected = 0;
const webhookLatencies: number[] = [];
const requests = { total: 0, statuses: {} as Record<string, number> };

async function call(method: string, path: string, body?: unknown, token = FAN_TOKEN) {
  requests.total++;
  const res = await fetch(ENGINE + path, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body !== undefined ? JSON.stringify(body) : undefined });
  requests.statuses[`${res.status}`] = (requests.statuses[`${res.status}`] ?? 0) + 1;
  let data: any = {};
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}

const tierCache = new Map<string, any[]>();
async function tiersOf(slug: string) {
  if (!tierCache.has(slug)) {
    const ev = await call("GET", `/api/events/${slug}`);
    const tiers = (ev.data?.tiers ?? []).slice().sort((a: any, b: any) => a.price_minor - b.price_minor);
    if (!tiers.length) throw new Error(`no tiers for ${slug}`);
    tierCache.set(slug, tiers);
  }
  return tierCache.get(slug)!;
}

async function monitorProbe(window: string, label: string) {
  const t0 = Date.now();
  const health = await fetch(`${ENGINE}/api/health`);
  const ms = Date.now() - t0;
  const p = await call("POST", "/api/ops/monitor/probe", { probe: "onsale-window", ok: health.ok, latency_ms: ms, window_start: window, detail: label }, ADMIN_TOKEN);
  return { ok: health.ok, ms, recorded: p.status === 201 };
}

/** Fan journey to a live intent (captcha → order → hold → intent). */
async function journeyToIntent(rail: Rail, slug: string, tierId: string, seq: number, qty: number) {
  const cap = await call("GET", "/api/captcha");
  if (cap.status !== 200) { bump("error_captcha"); unexpected++; return null; }
  const m = String(cap.data.question ?? "").match(/(\d+)\s*\+\s*(\d+)/);
  const answer = m ? String(Number(m[1]) + Number(m[2])) : "";
  const ord = await call("POST", "/api/orders", { slug, tier_id: tierId, qty, device_token: `ga1-${rail}-${seq}`, fingerprint: `fp-${rail}-${seq}` });
  let orderId: string | null = null;
  if (ord.status === 201) orderId = ord.data.order?.order_id ?? null;
  else if (ord.status === 202) {
    const ticketId = ord.data.queue_ticket_id as string;
    const deadline = Date.now() + 120_000;
    let state = "WAITING";
    while (state === "WAITING" && Date.now() < deadline) {
      await sleep(1500);
      const q = await call("GET", `/api/queue/${ticketId}`);
      state = q.data?.state ?? "UNKNOWN";
      if (state === "CANCELLED") return null;
    }
    if (state !== "ADMITTED") { bump("queue_timeout"); unexpected++; return null; }
    orderId = ord.data.order_id;
  } else if (ord.status === 429 || ord.status === 403) { bump(`fraud_${ord.status}`); return null; }
  else { bump("error_order"); unexpected++; return null; }
  if (!orderId) { bump("error_order"); unexpected++; return null; }
  const hold = await call("POST", "/api/holds", { order_id: orderId, captcha_id: cap.data.captcha_id, captcha_answer: answer });
  if (hold.status !== 201) { bump("error_hold"); unexpected++; console.error(`[hold FAIL ${rail}#${seq}] ${hold.status}:`, JSON.stringify(hold.data)); return null; }
  const intent = await call("POST", "/api/payments/intents", { order_id: orderId, rail });
  if (intent.status !== 201) { bump("error_intent"); unexpected++; return null; }
  return { orderId, intentId: intent.data.intent.intent_id, providerTxnId: intent.data.intent.provider_txn_id };
}

interface Task { rail: Rail; slug: string; tierId: string; seq: number; kind: "approve" | "replay" | "forged" | "decline" | "delayed"; delayMs?: number }

async function runTask(t: Task) {
  const qty = 1 + (t.seq % 3 === 0 ? 2 : t.seq % 3 === 1 ? 0 : 1); // 1..3
  if (t.kind === "forged") {
    const d = await deliver(t.rail, forge(t.rail, sign(t.rail, nextEventId(t.rail), `GAFORGED-${t.rail}-${t.seq}`, true)));
    if (d.status !== 400 || d.data?.error !== "SIGNATURE_INVALID") { bump("forged_FAIL"); unexpected++; return; }
    bump("forged_rejected"); return;
  }
  const j = await journeyToIntent(t.rail, t.slug, t.tierId, t.seq, qty);
  if (!j) return;
  switch (t.kind) {
    case "approve": {
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, true));
      webhookLatencies.push(d.data?.latency_ms ?? d.ms);
      if (d.status !== 200 || d.data?.outcome !== "captured" || d.data?.order_state !== "PAID_ISSUED") { bump("approve_FAIL"); unexpected++; console.error(`[approve FAIL ${t.rail}#${t.seq}]`, JSON.stringify(d.data)); return; }
      const passes = await call("GET", `/api/orders/${j.orderId}/passes`);
      if (passes.status !== 200 || passes.data?.passes?.length !== qty) { bump("approve_FAIL"); unexpected++; return; }
      bump(`approve_issued_${t.rail}`); bump("approve_issued"); return;
    }
    case "replay": {
      const eventId = nextEventId(t.rail);
      const signed = sign(t.rail, eventId, j.providerTxnId, true);
      const first = await deliver(t.rail, signed);
      webhookLatencies.push(first.data?.latency_ms ?? first.ms);
      if (first.status !== 200 || first.data?.outcome !== "captured" || first.data?.deduped !== false) { bump("replay_FAIL"); unexpected++; return; }
      for (let k = 0; k < 2; k++) {
        const replay = await deliver(t.rail, signed);
        if (replay.status !== 200 || replay.data?.deduped !== true) { bump("replay_FAIL"); unexpected++; return; }
      }
      bump("replay_deduped"); return;
    }
    case "decline": {
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, false));
      if (d.status !== 200 || d.data?.outcome !== "declined" || d.data?.order_state !== "HELD") { bump("decline_FAIL"); unexpected++; return; }
      bump("declined_held");
      const retry = await call("POST", "/api/payments/intents", { order_id: j.orderId, rail: t.rail });
      if (retry.status !== 201) { bump("retry_FAIL"); unexpected++; return; }
      if (retry.data.intent.provider_txn_id === j.providerTxnId) { bump("retry_resurrected"); unexpected++; return; }
      const pay = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), retry.data.intent.provider_txn_id, true));
      webhookLatencies.push(pay.data?.latency_ms ?? pay.ms);
      if (pay.status !== 200 || pay.data?.outcome !== "captured") { bump("retry_FAIL"); unexpected++; return; }
      bump("retry_captured"); return;
    }
    case "delayed": {
      await sleep(t.delayMs ?? 3000);
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, true));
      webhookLatencies.push(d.data?.latency_ms ?? d.ms);
      if (d.status !== 200 || d.data?.outcome !== "captured" || d.data?.order_state !== "PAID_ISSUED") { bump("delayed_FAIL"); unexpected++; return; }
      bump("delayed_honored"); return;
    }
  }
}

async function main() {
  const startedAt = new Date();
  console.log(`[ga-onsale] FIRST PAID ON-SALES on 4 rails${SMOKE ? " (SMOKE)" : ""} — lighthouse catalog, signed-webhook depth`);

  // pre-flight: the on-call surface is the pager's source of truth at open
  const oncall = await call("GET", "/api/ops/oncall", undefined, STAFF_TOKEN);
  const oncallLive = oncall.status === 200 && oncall.data?.live === true;
  console.log(`[ga-onsale] on-call at open: ${oncallLive ? `LIVE — ${oncall.data.current.primary_oncall}` : "NOT LIVE"}`);
  if (!oncallLive) { console.error("FATAL: on-call not live at GA open"); process.exit(1); }

  const preProbe = await monitorProbe(startedAt.toISOString().slice(0, 13), "pre-on-sale probe");
  const statsBefore = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
  const railsBefore: Record<string, any> = {};
  for (const r of statsBefore.data?.rails ?? []) railsBefore[r.rail] = { ...r };

  // build the cohort plan: rails rotate their market's lighthouses, tiers
  // rotate cheapest→dearest deterministically
  const tasks: Task[] = [];
  let seq = 0;
  for (const rail of RAILS) {
    const events = RAIL_EVENTS[rail];
    const tierLists = await Promise.all(events.map((s) => tiersOf(s)));
    const pickTier = (i: number) => tierLists[i % tierLists.length][seq % 2 === 0 ? 1 : 0] ?? tierLists[i % tierLists.length][0];
    const push = (kind: Task["kind"], count: number, delayMs?: number) => {
      for (let k = 0; k < count; k++) {
        seq++;
        const evIdx = seq % events.length;
        tasks.push({ rail, slug: events[evIdx], tierId: pickTier(evIdx).id, seq, kind, delayMs });
      }
    };
    push("approve", COHORTS.approve);
    push("replay", COHORTS.replay);
    push("forged", COHORTS.forged);
    push("decline", COHORTS.decline);
    push("delayed", COHORTS.delayed, 3000 + (seq % 3) * 3000);
  }

  // fire — bounded concurrency, the delayed cohort staggered by design
  const WORKERS = SMOKE ? 4 : 12;
  let cursor = 0;
  const delayedTasks = tasks.filter((t) => t.kind === "delayed");
  const mainTasks = tasks.filter((t) => t.kind !== "delayed");
  async function worker(pool: Task[]) {
    while (cursor < pool.length) {
      const t = pool[cursor++];
      await runTask(t);
    }
  }
  const wave1 = Array.from({ length: Math.min(WORKERS, mainTasks.length) }, () => worker(mainTasks));
  const midProbe = monitorProbe(new Date().toISOString().slice(0, 13), "on-sale wave probe").then((p) => p);
  await Promise.all(wave1);
  await midProbe;
  cursor = 0;
  const wave2 = Array.from({ length: Math.min(6, delayedTasks.length) }, () => worker(delayedTasks));
  await Promise.all(wave2);
  const postProbe = await monitorProbe(new Date().toISOString().slice(0, 13), "post-on-sale probe");

  // ---- end state: counters, conservation, invariants, recon ----
  const statsAfter = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
  const railsDelta: Record<string, Record<string, number>> = {};
  for (const r of statsAfter.data?.rails ?? []) {
    const before = railsBefore[r.rail] ?? {};
    railsDelta[r.rail] = {
      intents: (r.intents ?? 0) - (before.intents ?? 0),
      captures: (r.captures ?? 0) - (before.captures ?? 0),
      declined: (r.declines ?? 0) - (before.declines ?? 0),
      deduped_webhooks: (r.deduped_webhooks ?? 0) - (before.deduped_webhooks ?? 0),
      rejected_webhooks: (r.rejected_webhooks ?? 0) - (before.rejected_webhooks ?? 0),
    };
  }

  const conservation: Record<string, any> = {};
  for (const slug of [...ZW_EVENTS, ...ZA_EVENTS]) {
    const c = await call("GET", `/api/admin/loadtest-event/${slug}`, undefined, ADMIN_TOKEN);
    if (c.status === 200) conservation[slug] = { tiers: c.data.tiers?.length ?? 0, violations: (c.data.tiers ?? []).filter((t: any) => t.negative_remaining || t.capacity !== t.remaining + t.sold_qty + t.held_qty + t.allocated_qty).length };
  }
  const replayInvariants = await call("GET", "/api/ledger/replay", undefined, ADMIN_TOKEN);
  const recon = await call("GET", "/api/admin/recon", undefined, ADMIN_TOKEN);

  const sortedLat = [...webhookLatencies].sort((a, b) => a - b);
  const pct = (p: number) => sortedLat.length ? sortedLat[Math.min(sortedLat.length - 1, Math.floor((p / 100) * sortedLat.length))] : 0;
  const latency = { n: sortedLat.length, p50: pct(50), p95: pct(95), max: sortedLat.length ? sortedLat[sortedLat.length - 1] : 0 };

  const railOk = (rail: Rail) => {
    const expectCaptures = COHORTS.approve + COHORTS.replay + COHORTS.decline + COHORTS.delayed; // decline retries capture
    const d = railsDelta[rail] ?? {};
    return (d.captures ?? -1) === expectCaptures && (d.rejected_webhooks ?? -1) === COHORTS.forged && (d.deduped_webhooks ?? -1) === COHORTS.replay * 2;
  };
  const conservationOk = Object.values(conservation).every((c: any) => c.violations === 0);
  const invariantsOk = (replayInvariants.data?.invariants?.violations ?? []).length === 0 || replayInvariants.data?.invariants?.violations === 0;
  const verdict = unexpected === 0 && latency.max <= BUDGET_MS && RAILS.every(railOk) && conservationOk && invariantsOk ? "PASS" : "FAIL";

  const results = {
    run: { date: startedAt.toISOString(), smoke: SMOKE, posture: "GA DAY ONE — first paid on-sales on 4 rails, signed-webhook depth, lighthouse catalog" },
    oncall_at_open: oncallLive ? { primary: oncall.data.current.primary_oncall, secondary: oncall.data.current.secondary_oncall, week: oncall.data.current.week_start } : null,
    monitor: { pre: preProbe, mid: await midProbe, post: postProbe },
    cohorts: COHORTS,
    outcomes,
    requests,
    webhook_to_issued_engine_ms: latency,
    rails_delta: railsDelta,
    rails_ok: Object.fromEntries(RAILS.map((r) => [r, railOk(r)])),
    conservation,
    invariants: replayInvariants.data?.invariants ?? null,
    recon: recon.data ?? null,
    verdict,
  };
  const out = `platform/ops/loadtest/results/ga-onsale-${startedAt.toISOString().slice(0, 10)}.json`;
  mkdirSync("platform/ops/loadtest/results", { recursive: true });
  writeFileSync(out, JSON.stringify(results, null, 1));
  console.log(`[ga-onsale] outcomes: ${JSON.stringify(outcomes)}`);
  console.log(`[ga-onsale] webhook→ISSUED (engine clock): n=${latency.n} p50=${latency.p50}ms p95=${latency.p95}ms max=${latency.max}ms (budget ${BUDGET_MS}ms)`);
  console.log(`[ga-onsale] rails ok: ${RAILS.map((r) => `${r}=${railOk(r)}`).join(" · ")} | conservation ${conservationOk ? "EXACT" : "VIOLATED"} | invariants ${invariantsOk ? "0 violations" : "VIOLATED"}`);
  console.log(`[ga-onsale] VERDICT: ${verdict} → ${out}`);
  process.exit(verdict === "PASS" ? 0 : 1);
}

main().catch((e) => { console.error("[ga-onsale] FATAL", e); process.exit(1); });
