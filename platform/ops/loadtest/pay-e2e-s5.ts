/**
 * TicketHive S5 acceptance harness — Stripe + PayPal end-to-end, refunds at
 * sprint depth, daily three-way recon, VAT/WHT splits to the cent
 * (Phase 1 plan view 5, S5 row; runway proof: "4/4 rails conformance; recon
 * zero-discrepancy; VAT/WHT to the cent").
 *
 * The harness PLAYS THE PSP for all four rails — mints provider
 * transactions and delivers SIGNED webhooks over the real HTTP endpoint
 * (/api/webhooks/:rail), now including the rails' REFUND event types
 * (stripe charge.refunded · paypal PAYMENT.CAPTURE.REFUNDED · paynow
 * refunded-status · paystack charge.refunded). Two fixtures:
 *   ZW arena → paynow (MoMo) + stripe + paypal (diaspora rails, USD)
 *   ZA arena → paystack (cards/EFT, ZAR — VAT-bearing captures)
 * Both fixtures carry REAL split depth (artist/venue shares) so royalty,
 * WHT and VAT lines exist and reverse pro-rata to the cent.
 *
 * Cohorts:
 *   stripe + paypal (the S5 rails, the full S4-grade battery each):
 *     approve · replay (3× byte-identical) · forged (tampered signature) ·
 *     decline + same-rail retry (fresh transaction) · delayed (async
 *     hosted-flow confirmations) · late-money (armed, fired post-TTL)
 *   paynow + paystack: light capture battery + the full refund depth
 *   refunds on 4/4 rails:
 *     rfull      — full platform refund → REVERSED, all rights revoked,
 *                  reversal mirrors the original credits exactly
 *     rodd       — 37% odd-amount partial → Σ reversal == amount EXACTLY;
 *                  the harness INDEPENDENTLY recomputes every line with
 *                  its own largest-remainder math and compares line by
 *                  line (VAT.Payable / WHT.Payable to the cent)
 *     rticket    — one-ticket share of a 2-ticket order → 1 right revoked,
 *                  order stays PAID_ISSUED (the live ticket still admits)
 *     rconfirm   — platform refund → signed refund webhook confirms
 *                  (refund_settled) → byte-identical replay dedups
 *     rext       — EXTERNAL PSP refund from the webhook alone (the
 *                  Stripe/PayPal dashboard case): half amount → 1 of 2
 *                  rights revoked; full amount → REVERSED; replay dedups
 *     rcap       — second refund → 409 REFUND_EXCEEDED (Σ ≤ captured)
 *   late-money refund-reversal rows (the S4 honesty note, now delivered):
 *     post-TTL captures + auto-refunds write the PSP REFUND row + bank
 *     money-out row — the fire phase asserts them + the refund confirmations
 *     stamp the LATE_MONEY refunds SETTLED
 *   planted-discrepancy probe (recon-dry-run discipline): a planted PSP
 *     row must be NAMED (rail + drift kind), then clearing restores green
 *   daily recon filing: POST /api/admin/recon/run → immutable recon_runs
 *     evidence + the live day index all-green
 *
 * Evidence filed: results JSON with per-cohort verdicts, the engine's
 * pay-metrics snapshot (engine-measured clocks + projections), the
 * independent pro-rata line checks, rails_state deltas, conservation for
 * both fixtures, invariants + three-way recon.
 *
 * Usage: bun platform/ops/loadtest/pay-e2e-s5.ts [--smoke] [--phase arm|fire]
 *   (full run = `--phase arm`, wait out the 480s hold TTL, then `--phase fire`;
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
/* Two-phase protocol (S4's, reused): `--phase arm` builds fixtures, arms the
 * late cohort and drives everything else; the TTL must elapse NATURALLY
 * between visits — the armed file timestamps the cohort BEFORE any expiry
 * could have fired. `--phase fire` (run ≥480s later) proves the post-TTL
 * boundary + the refund-reversal rows + the planted probe + recon filing. */
const PHASE = arg("phase", "arm");
const ARMED_FILE = new URL(`../../../platform/ops/loadtest/results/pay-e2e-s5-${new Date().toISOString().slice(0, 10)}-armed.json`, import.meta.url).pathname;

/* ---- cohort sizes ---- */
const N = (full: number, smoke: number) => (SMOKE ? smoke : full);
const COHORTS = {
  approve: N(40, 6), // per rail — the diaspora rails' scale proof
  replay: N(10, 2), // per rail — 3 deliveries each
  forged: N(4, 2), // per rail — fabricated transactions, tampered signatures
  decline: N(3, 1), // per rail (retry of them retry same-rail)
  retry: N(2, 1), // per rail — subset that retries → fresh transaction
  delayed: { paynow: N(6, 2), paystack: N(4, 1), stripe: N(5, 2), paypal: N(5, 2) },
  latePerRail: SMOKE ? 0 : 1, // 4 rails × 1 — the post-TTL refund-reversal circle
  // refunds (per rail; each on a dedicated capture)
  rfull: N(4, 1),
  rodd: N(4, 1),
  rticket: N(3, 1),
  rconfirm: N(2, 1),
  rext: N(3, 1), // 2 half + 1 full, each replayed once byte-identically
  rcap: N(1, 1),
};
const REFUND_CAPTURES = COHORTS.rfull + COHORTS.rodd + COHORTS.rticket + COHORTS.rconfirm + COHORTS.rext + COHORTS.rcap;
const WORKERS = SMOKE ? 5 : 10;
const SEATS = { zw: SMOKE ? 300 : 700, za: SMOKE ? 200 : 400 };
const BUDGET_MS = 5000; // webhook→ISSUED ≤ 5s (carried S4 acceptance)
const HOLD_TTL_MS = 480_000;
/* Pin budget: declines that never retry + the armed late cohort pin ACTIVE
 * holds for the full TTL; retried declines un-pin on capture. Keep total
 * permanent pins ≤ 10 so origin admission (12-hold cap) never hard-stalls:
 * 4 rails × 1 un-retried decline + 4 rails × 1 late = 8 pins. */
const PINS = 4 * (COHORTS.decline - COHORTS.retry) + 4 * COHORTS.latePerRail;
if (PINS > 10) throw new Error(`pin budget blown: ${PINS} permanent pins would stall the 12-hold origin cap`);

const SLUG_ZW = SMOKE ? "pay-e2e-s5-smoke-zw" : "pay-e2e-s5-zw";
const SLUG_ZA = SMOKE ? "pay-e2e-s5-smoke-za" : "pay-e2e-s5-za";

type Rail = "paynow" | "paystack" | "stripe" | "paypal";
const RAILS: Rail[] = ["paynow", "paystack", "stripe", "paypal"];
const FIXTURE_OF: Record<Rail, "zw" | "za"> = { paynow: "zw", stripe: "zw", paypal: "zw", paystack: "za" };

/* ---------------- the PSP side (the harness IS the PSP — independent code) ---------------- */

const SECRETS: Record<Rail, string> = {
  paynow: "sandbox-paynow-secret",
  paystack: "sk_test_sandbox",
  stripe: "whsec_sandbox",
  paypal: "pp-sandbox-secret",
};
const hmac = (alg: "sha256" | "sha512", key: string, data: string) => createHmac(alg, key).update(data).digest("hex");

interface SignedDelivery {
  headers: Record<string, string>;
  body: string;
}

/** Mint a SIGNED provider webhook exactly the way the real PSP would —
 * capture events (succeeded/failed) and refund settlement events. */
function sign(
  rail: Rail,
  providerEventId: string,
  providerTxnId: string,
  kind: "succeeded" | "failed" | "refunded",
  refund?: { refund_ref: string; amount_minor: number },
): SignedDelivery {
  switch (rail) {
    case "paynow": {
      const body = JSON.stringify(
        kind === "refunded"
          ? { reference: providerEventId, provider_txn_id: providerTxnId, status: "refunded", amount: refund!.amount_minor, refund_id: refund!.refund_ref }
          : { reference: providerEventId, provider_txn_id: providerTxnId, status: kind === "succeeded" ? "paid" : "failed" },
      );
      const guid = "sandbox-guid";
      return { headers: { "x-paynow-guid": guid, "x-paynow-signature": hmac("sha512", SECRETS.paynow, `int-sandbox|${guid}|${body}`) }, body };
    }
    case "paystack": {
      const body = JSON.stringify(
        kind === "refunded"
          ? { event: "charge.refunded", data: { id: Number(providerEventId), reference: providerTxnId, amount: refund!.amount_minor, refund_id: refund!.refund_ref } }
          : { event: kind === "succeeded" ? "charge.success" : "charge.failed", data: { id: Number(providerEventId), reference: providerTxnId, status: kind === "succeeded" ? "success" : "failed" } },
      );
      return { headers: { "x-paystack-signature": hmac("sha512", SECRETS.paystack, body) }, body };
    }
    case "stripe": {
      const t = Math.floor(Date.now() / 1000);
      const body = JSON.stringify(
        kind === "refunded"
          ? { id: providerEventId, type: "charge.refunded", data: { object: { id: providerTxnId, amount_refunded: refund!.amount_minor, refund_id: refund!.refund_ref } } }
          : { id: providerEventId, type: kind === "succeeded" ? "payment_intent.succeeded" : "payment_intent.payment_failed", data: { object: { id: providerTxnId } } },
      );
      return { headers: { "stripe-signature": `t=${t},v1=${hmac("sha256", SECRETS.stripe, `${t}.${body}`)}` }, body };
    }
    case "paypal": {
      const body = JSON.stringify(
        kind === "refunded"
          ? { id: `WH-${providerEventId}`, event_type: "PAYMENT.CAPTURE.REFUNDED", resource: { id: providerTxnId, refund_id: refund!.refund_ref, amount: refund!.amount_minor } }
          : { id: `WH-${providerEventId}`, event_type: kind === "succeeded" ? "PAYMENT.CAPTURE.COMPLETED" : "PAYMENT.CAPTURE.DENIED", resource: { id: providerTxnId } },
      );
      return {
        headers: { "paypal-transmission-id": providerEventId, "x-paypal-signature": hmac("sha256", SECRETS.paypal, `${providerEventId}|${body}`) },
        body,
      };
    }
  }
}

/** Corrupt the signature — the forgery the engine must reject with 400. */
function forge(rail: Rail, signed: SignedDelivery): SignedDelivery {
  const key =
    rail === "paynow" ? "x-paynow-signature"
    : rail === "paystack" ? "x-paystack-signature"
    : rail === "stripe" ? "stripe-signature"
    : "x-paypal-signature";
  return { headers: { ...signed.headers, [key]: signed.headers[key].replace(/^./, (c) => (c === "0" ? "1" : "0")) }, body: signed.body };
}

let evtSeq = 0;
const nextEventId = (rail: Rail) =>
  rail === "paystack" ? String(720_000 + ++evtSeq) : `s5-${rail}-evt-${++evtSeq}`;
let refSeq = 0;
const nextRefundRef = () => `re_s5_${++refSeq}`;

async function deliver(rail: Rail, signed: SignedDelivery): Promise<{ status: number; data: any; ms: number }> {
  const t0 = Date.now();
  const res = await fetch(`${ENGINE}/api/webhooks/${rail}`, { method: "POST", headers: signed.headers, body: signed.body });
  let data: any = null;
  try { data = await res.json(); } catch { data = {}; }
  return { status: res.status, data, ms: Date.now() - t0 };
}

/* ---------------- the independent to-the-cent math (harness's own implementation) ---------------- */

/** Largest-remainder allocation — the harness recomputes what the engine's
 * reversal lines MUST be, from the original accrued credit postings, and
 * compares line by line. Independent code, same pinned rule. */
function expectedReversal(credits: { account: string; cr: number }[], gross: number, amount: number): { account: string; amount: number }[] {
  const parts = credits.map((l) => ({ account: l.account, floor: Math.floor((l.cr * amount) / gross), rem: (l.cr * amount) % gross }));
  let left = amount - parts.reduce((a, p) => a + p.floor, 0);
  const order = [...parts].sort((a, b) => b.rem - a.rem || (a.account < b.account ? -1 : a.account > b.account ? 1 : 0));
  const by = new Map(parts.map((p) => [p.account, p.floor]));
  for (const p of order) {
    if (left <= 0) break;
    by.set(p.account, (by.get(p.account) ?? 0) + 1);
    left--;
  }
  return parts.map((p) => ({ account: p.account, amount: by.get(p.account) ?? 0 })).filter((l) => l.amount > 0);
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

const railCounter = async (rail: string, col: "intents" | "captures" | "deduped_webhooks" | "rejected_webhooks" | "declines") => {
  const stats = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
  return (stats.data?.rails ?? []).find((r: any) => r.rail === rail)?.[col] ?? 0;
};

const expectPerRail = (rail: Rail) => ({
  intents:
    COHORTS.approve + COHORTS.replay + COHORTS.decline + COHORTS.retry + COHORTS.delayed[rail] +
    COHORTS.latePerRail + REFUND_CAPTURES,
  captures:
    COHORTS.approve + COHORTS.replay + COHORTS.retry + COHORTS.delayed[rail] +
    COHORTS.latePerRail + REFUND_CAPTURES,
  deduped: COHORTS.replay * 2 + COHORTS.rconfirm * 1 + COHORTS.rext * 1, // byte-identical re-deliveries
  rejected: COHORTS.forged,
  declines: COHORTS.decline,
});

const outcomes: Record<string, number> = {};
const bump = (k: string) => { outcomes[k] = (outcomes[k] ?? 0) + 1; };
let unexpectedErrors = 0;
// the independent pro-rata verdicts (filled by the refund cohorts)
const proRataChecks: { rail: string; kind: string; payment_id: string; amount: number; lines_match: boolean; vat_line: number | null; wht_line: number | null; sum_exact: boolean }[] = [];

interface Journey {
  rail: Rail;
  slug: string;
  tierId: string;
  seq: number;
}

/** Fan journey up to a LIVE payment intent (queue-aware, S4 protocol). */
async function journeyToIntent(j: Journey, qty: number): Promise<{ orderId: string; intentId: string; providerTxnId: string } | null> {
  const cap = await call("GET", "/api/captcha");
  if (cap.status !== 200) { bump("error_captcha"); unexpectedErrors++; return null; }
  const m = String(cap.data.question ?? "").match(/(\d+)\s*\+\s*(\d+)/);
  const answer = m ? String(Number(m[1]) + Number(m[2])) : "";

  const ord = await call("POST", "/api/orders", { slug: j.slug, tier_id: j.tierId, qty, device_token: `s5-${j.rail}-${j.seq}` });
  let orderId: string | null = null;
  if (ord.status === 201) {
    orderId = ord.data.order?.order_id ?? null;
  } else if (ord.status === 202) {
    const ticketId = ord.data.queue_ticket_id as string;
    const deadline = now() + 660_000; // patience outlives the last possible TTL pin (S3 defect-#5 lesson)
    let state = "WAITING";
    let polls = 0;
    while (state === "WAITING" && now() < deadline) {
      await sleep(2000 + Math.random() * 2000);
      polls++;
      if (polls % 20 === 0) console.log(`[pay-e2e-s5] queue-stall ride-out: fan ${j.seq} still waiting after ~${Math.round(polls * 3)}s`);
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

/** Payment id for a captured intent (journal read — the auditor's path). */
async function paymentIdFor(intentId: string): Promise<string> {
  const j = await call("GET", `/api/ledger/journal?intent_id=${encodeURIComponent(intentId)}`, undefined, ADMIN_TOKEN);
  const ev = (j.data.journal as any[]).find((e) => e.kind === "payment_captured");
  return ev?.payload?.payment_id;
}

/** The original accrued credit lines for a payment (journal read). */
async function accruedCredits(paymentId: string): Promise<{ credits: { account: string; cr: number }[]; gross: number }> {
  const j = await call("GET", `/api/ledger/journal?payment_id=${encodeURIComponent(paymentId)}`, undefined, ADMIN_TOKEN);
  const ev = (j.data.journal as any[]).find((e) => e.kind === "fees_and_splits_accrued");
  if (!ev) throw new Error(`no accrual for ${paymentId}`);
  return { credits: (ev.postings as any[]).filter((p) => p.cr > 0).map((p) => ({ account: p.account, cr: p.cr })), gross: ev.payload.gross };
}

/** Independent to-the-cent verdict: compare the engine's reversal lines
 * against the harness's own largest-remainder math, line by line. */
async function checkProRata(rail: Rail, kind: string, paymentId: string, amount: number, reversalLines: { account: string; amount: number }[], sumReported: number) {
  const { credits, gross } = await accruedCredits(paymentId);
  const want = expectedReversal(credits, gross, amount);
  const linesMatch =
    reversalLines.length === want.length &&
    want.every((w) => reversalLines.find((l) => l.account === w.account)?.amount === w.amount);
  proRataChecks.push({
    rail, kind: `${kind}:${paymentId}`, payment_id: paymentId, amount,
    lines_match: linesMatch,
    vat_line: reversalLines.find((l) => l.account === "VAT.Payable")?.amount ?? null,
    wht_line: reversalLines.find((l) => l.account === "WHT.Payable")?.amount ?? null,
    sum_exact: sumReported === amount && reversalLines.reduce((a, l) => a + l.amount, 0) === amount,
  });
  if (!linesMatch || sumReported !== amount) {
    unexpectedErrors++;
    console.error(`[pro-rata] MISMATCH ${rail} ${kind} ${paymentId}: engine=${JSON.stringify(reversalLines)} want=${JSON.stringify(want)} sum=${sumReported} amount=${amount}`);
  }
}

/* ---------------- cohorts ---------------- */

interface CohortTask extends Journey {
  kind: "approve" | "replay" | "forged" | "decline" | "delayed" | "rfull" | "rodd" | "rticket" | "rconfirm" | "rext" | "rcap";
  delayMs?: number;
  extFull?: boolean;
  retry?: boolean; // decline cohort: exactly COHORTS.retry tasks retry (pin budget exactness)
}

async function runTask(t: CohortTask): Promise<void> {
  // forged deliveries fire at fabricated transactions — no journey, nothing pinned
  if (t.kind === "forged") {
    const d = await deliver(t.rail, forge(t.rail, sign(t.rail, nextEventId(t.rail), `S5FORGED-${t.rail}-${t.seq}`, "succeeded")));
    if (d.status !== 400 || d.data?.error !== "SIGNATURE_INVALID") { bump("forged_FAIL"); unexpectedErrors++; return; }
    bump("forged_rejected");
    return;
  }

  // refund cohorts refund DEDICATED captures (qty semantics per kind); the
  // battery cohorts take the qty parity the S4 harness used
  const qty = t.kind === "rticket" || t.kind === "rext" ? 2 : t.kind === "approve" || t.kind === "replay" ? 1 + (t.seq % 2) : 1;
  const j = await journeyToIntent(t, qty);
  if (!j) return;

  // capture first (every refund cohort needs a live payment)
  if (["rfull", "rodd", "rticket", "rconfirm", "rext", "rcap"].includes(t.kind)) {
    const c = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, "succeeded"));
    httpLatencies.push(c.ms);
    if (c.status !== 200 || c.data?.outcome !== "captured" || c.data?.order_state !== "PAID_ISSUED") {
      bump("refund_capture_FAIL"); unexpectedErrors++;
      console.error(`[${t.kind}] capture FAIL seq=${t.seq} rail=${t.rail}: ${JSON.stringify(c.data)}`);
      return;
    }
    const passes = await call("GET", `/api/orders/${j.orderId}/passes`);
    if (passes.status !== 200 || passes.data?.passes?.length !== qty) { bump("refund_capture_FAIL"); unexpectedErrors++; return; }
  }

  switch (t.kind) {
    case "approve": {
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, "succeeded"));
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
      const signed = sign(t.rail, eventId, j.providerTxnId, "succeeded");
      const first = await deliver(t.rail, signed);
      httpLatencies.push(first.ms);
      if (first.status !== 200 || first.data?.outcome !== "captured" || first.data?.deduped !== false) {
        bump("replay_FAIL"); unexpectedErrors++;
        console.error(`[replay] first delivery FAIL seq=${t.seq}: ${JSON.stringify(first.data)}`);
        return;
      }
      for (let k = 0; k < 2; k++) {
        const replay = await deliver(t.rail, signed); // byte-identical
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
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, "failed"));
      if (d.status !== 200 || d.data?.outcome !== "declined" || d.data?.order_state !== "HELD") {
        bump("decline_FAIL"); unexpectedErrors++;
        console.error(`[decline] FAIL seq=${t.seq}: ${JSON.stringify(d.data)}`);
        return;
      }
      bump("decline_held");
      // the flagged subset retries same-rail: the FAILED intent is history —
      // the retry must mint a FRESH provider transaction (and the capture
      // un-pins the hold, keeping the origin-cap budget exact)
      if (t.retry) {
        const retry = await call("POST", "/api/payments/intents", { order_id: j.orderId, rail: t.rail });
        if (retry.status !== 201) { bump("retry_FAIL"); unexpectedErrors++; return; }
        const freshTxn = retry.data.intent.provider_txn_id as string;
        if (freshTxn === j.providerTxnId || retry.data.intent.intent_id === j.intentId) {
          bump("retry_resurrected_dead_intent"); unexpectedErrors++;
          console.error(`[retry] FAIL seq=${t.seq}: engine returned the FAILED intent instead of a fresh one`);
          return;
        }
        const pay = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), freshTxn, "succeeded"));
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
      const wait = t.delayMs ?? 5000; // async hosted-flow confirmation, inside the pending window
      await sleep(wait);
      const d = await deliver(t.rail, sign(t.rail, nextEventId(t.rail), j.providerTxnId, "succeeded"));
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
    case "rfull":
    case "rodd":
    case "rticket": {
      const paymentId = await paymentIdFor(j.intentId);
      if (!paymentId) { bump("refund_FAIL"); unexpectedErrors++; return; }
      const { gross } = await accruedCredits(paymentId);
      const amount =
        t.kind === "rfull" ? gross
        : t.kind === "rodd" ? Math.floor((gross * 37) / 100)
        : Math.ceil(gross / 2); // one fair ticket share of two
      const r = await call("POST", "/api/admin/refund", { payment_id: paymentId, amount_minor: amount, reason: `s5 ${t.kind}` }, ADMIN_TOKEN);
      if (r.status !== 200) {
        bump("refund_FAIL"); unexpectedErrors++;
        console.error(`[${t.kind}] refund FAIL seq=${t.seq} rail=${t.rail}: ${r.status} ${JSON.stringify(r.data)}`);
        return;
      }
      await checkProRata(t.rail, t.kind, paymentId, amount, r.data.reversal_lines, r.data.reversal_sum);
      const order = await call("GET", `/api/orders/${j.orderId}`);
      const passes = (order.data?.order?.passes ?? []) as { status: string }[];
      const revoked = passes.filter((p) => p.status === "REVOKED").length;
      const state = order.data?.order?.state;
      if (t.kind === "rfull") {
        // full: every right revoked + REVERSED + reversal mirrors original
        if (state !== "REVERSED" || revoked !== qty) { bump("rfull_FAIL"); unexpectedErrors++; console.error(`[rfull] state ${state} revoked ${revoked}/${qty}`); return; }
        bump("rfull_reversed");
      } else if (t.kind === "rodd") {
        // odd 37% of a 1-ticket order: no whole ticket refunded → no rights revoked
        if (state !== "PAID_ISSUED" || revoked !== 0) { bump("rodd_FAIL"); unexpectedErrors++; console.error(`[rodd] state ${state} revoked ${revoked}`); return; }
        bump("rodd_exact");
      } else {
        // one-ticket share of two: exactly 1 revoked, order still PAID_ISSUED
        if (state !== "PAID_ISSUED" || revoked !== 1 || passes.length !== 2) { bump("rticket_FAIL"); unexpectedErrors++; console.error(`[rticket] state ${state} revoked ${revoked}/${passes.length}`); return; }
        bump("rticket_partial");
      }
      return;
    }
    case "rconfirm": {
      const paymentId = await paymentIdFor(j.intentId);
      if (!paymentId) { bump("refund_FAIL"); unexpectedErrors++; return; }
      const { gross } = await accruedCredits(paymentId);
      const r = await call("POST", "/api/admin/refund", { payment_id: paymentId, amount_minor: gross, reason: "s5 rconfirm" }, ADMIN_TOKEN);
      if (r.status !== 200 || r.data.order_state !== "REVERSED") { bump("rconfirm_FAIL"); unexpectedErrors++; console.error(`[rconfirm] refund ${r.status}`); return; }
      await checkProRata(t.rail, "rconfirm", paymentId, gross, r.data.reversal_lines, r.data.reversal_sum);
      // the rail's SIGNED refund webhook confirms settlement; a byte-identical
      // replay must dedup (no second money posting)
      const evt = nextEventId(t.rail);
      const signed = sign(t.rail, evt, j.providerTxnId, "refunded", { refund_ref: nextRefundRef(), amount_minor: gross });
      const c1 = await deliver(t.rail, signed);
      if (c1.status !== 200 || c1.data?.outcome !== "refund_settled") { bump("rconfirm_FAIL"); unexpectedErrors++; console.error(`[rconfirm] webhook ${JSON.stringify(c1.data)}`); return; }
      const c2 = await deliver(t.rail, signed);
      if (c2.status !== 200 || c2.data?.deduped !== true) { bump("rconfirm_FAIL"); unexpectedErrors++; console.error(`[rconfirm] replay ${JSON.stringify(c2.data)}`); return; }
      bump("rconfirm_settled_replay_deduped");
      return;
    }
    case "rext": {
      // EXTERNAL PSP-side refund — the Stripe/PayPal dashboard case: the
      // money already moved on the rail; the signed webhook is the first
      // the engine hears of it. Half → 1 of 2 rights revoked (PAID_ISSUED);
      // full → REVERSED + all revoked. Byte-identical replay dedups.
      const paymentId = await paymentIdFor(j.intentId);
      if (!paymentId) { bump("refund_FAIL"); unexpectedErrors++; return; }
      const { gross } = await accruedCredits(paymentId);
      const amount = t.extFull ? gross : Math.ceil(gross / 2);
      const evt = nextEventId(t.rail);
      const signed = sign(t.rail, evt, j.providerTxnId, "refunded", { refund_ref: nextRefundRef(), amount_minor: amount });
      const x1 = await deliver(t.rail, signed);
      if (x1.status !== 200 || x1.data?.outcome !== "refund_issued") { bump("rext_FAIL"); unexpectedErrors++; console.error(`[rext] webhook ${JSON.stringify(x1.data)}`); return; }
      const x2 = await deliver(t.rail, signed); // byte-identical replay
      if (x2.status !== 200 || x2.data?.deduped !== true) { bump("rext_FAIL"); unexpectedErrors++; console.error(`[rext] replay ${JSON.stringify(x2.data)}`); return; }
      const order = await call("GET", `/api/orders/${j.orderId}`);
      const passes = (order.data?.order?.passes ?? []) as { status: string }[];
      const revoked = passes.filter((p) => p.status === "REVOKED").length;
      const state = order.data?.order?.state;
      if (t.extFull) {
        if (state !== "REVERSED" || revoked !== 2) { bump("rext_FAIL"); unexpectedErrors++; console.error(`[rext-full] state ${state} revoked ${revoked}`); return; }
        bump("rext_full_reversed");
      } else {
        if (state !== "PAID_ISSUED" || revoked !== 1) { bump("rext_FAIL"); unexpectedErrors++; console.error(`[rext-half] state ${state} revoked ${revoked}`); return; }
        bump("rext_half_honored");
      }
      return;
    }
    case "rcap": {
      const paymentId = await paymentIdFor(j.intentId);
      if (!paymentId) { bump("refund_FAIL"); unexpectedErrors++; return; }
      const { gross } = await accruedCredits(paymentId);
      const first = await call("POST", "/api/admin/refund", { payment_id: paymentId, amount_minor: gross, reason: "s5 rcap" }, ADMIN_TOKEN);
      if (first.status !== 200) { bump("rcap_FAIL"); unexpectedErrors++; console.error(`[rcap] first ${first.status}`); return; }
      const second = await call("POST", "/api/admin/refund", { payment_id: paymentId, amount_minor: gross }, ADMIN_TOKEN);
      if (second.status !== 409 || second.data?.error !== "REFUND_EXCEEDED") { bump("rcap_FAIL"); unexpectedErrors++; console.error(`[rcap] second got ${second.status}: ${JSON.stringify(second.data)}`); return; }
      bump("rcap_enforced");
      return;
    }
  }
}

/* ---------------- main ---------------- */

async function main() {
  const t_run0 = now();
  console.log(`[pay-e2e-s5] S5 acceptance run${SMOKE ? " (SMOKE)" : ""}: stripe + paypal full battery + refunds at sprint depth on 4/4 rails · late-money refund-reversal ×${4 * COHORTS.latePerRail} · planted-discrepancy probe · daily recon filing`);

  // 0. pre-flight: engine up + job loop alive + RBAC (S4 protocol)
  {
    const health = await call("GET", "/api/health", undefined, ADMIN_TOKEN);
    if (health.status !== 200) throw new Error("engine down");
    const s1 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if (!s1.data?.jobs?.alive) throw new Error("engine job loop not alive — run: bash platform/ops/gate-review/ensure-engine.sh restart");
    await sleep(2200);
    const s2 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if ((s2.data?.jobs?.ticks ?? 0) <= (s1.data?.jobs?.ticks ?? 0)) throw new Error("job loop ticks did not advance — stale bun --hot session");
    console.log(`[pay-e2e-s5] job loop alive (ticks ${s1.data.jobs.ticks} → ${s2.data.jobs.ticks})`);
    const fanProbe = await call("GET", "/api/admin/pay-metrics");
    if (fanProbe.status !== 403) throw new Error(`RBAC regression: fan got ${fanProbe.status} on /api/admin/pay-metrics (expected 403)`);
  }

  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  const mk = async (slug: string, market: "ZW" | "ZA", seats: number) => {
    const fx = await call("POST", "/api/admin/loadtest-event", {
      slug, market,
      artist_share_bps: market === "ZA" ? 2500 : 2000, // real split depth (S5)
      venue_share_bps: market === "ZA" ? 1500 : 1000,
      tiers: [{ name: "GA", price_minor: 2500, remaining: seats }],
    }, ADMIN_TOKEN);
    if (fx.status !== 201) throw new Error(`fixture ${slug} failed: ${fx.status} ${JSON.stringify(fx.data)}`);
    const tiers = (await call("GET", `/api/admin/loadtest-event/${slug}`, undefined, ADMIN_TOKEN)).data.tiers;
    return { slug, tierId: tiers[0].tier_id as string, capacity: tiers[0].capacity as number };
  };
  const zw = await mk(SLUG_ZW, "ZW", SEATS.zw);
  const za = await mk(SLUG_ZA, "ZA", SEATS.za);
  console.log(`[pay-e2e-s5] fixtures: ${zw.slug} (ZW paynow+stripe+paypal, ${zw.capacity} seats) + ${za.slug} (ZA paystack VAT-bearing, ${za.capacity} seats)`);

  // 1. late-money cohort FIRST — holds must outlive the main run (S4 protocol)
  const lateJournies: { rail: Rail; orderId: string; providerTxnId: string; intentId: string; qty: number }[] = [];
  const lateHoldT0 = now();
  for (const rail of RAILS) {
    const fixture = FIXTURE_OF[rail] === "zw" ? zw : za;
    for (let i = 0; i < COHORTS.latePerRail; i++) {
      const j = await journeyToIntent({ rail, slug: fixture.slug, tierId: fixture.tierId, seq: 9000 + i }, 1);
      if (!j) throw new Error("late-money journey failed");
      lateJournies.push({ rail, orderId: j.orderId, providerTxnId: j.providerTxnId, intentId: j.intentId, qty: 1 });
    }
  }
  if (lateJournies.length) console.log(`[pay-e2e-s5] late-money cohort armed: ${lateJournies.length} orders (1/rail) held at t=0 — confirmations land after the ${HOLD_TTL_MS / 1000}s TTL, and their refund-reversal rows are the S5 recon depth`);

  // 2. the main cohorts
  const tasks: CohortTask[] = [];
  let seq = 0;
  const push = (rail: Rail, fixture: typeof zw, kind: CohortTask["kind"], count: number, delayBase?: number, flag?: boolean) => {
    for (let i = 0; i < count; i++) {
      tasks.push({
        rail, slug: fixture.slug, tierId: fixture.tierId, kind, seq: ++seq,
        ...(delayBase !== undefined ? { delayMs: delayBase + (i % 11) * 1000 } : {}),
        ...(kind === "rext" ? { extFull: flag } : {}),
        ...(kind === "decline" ? { retry: i < COHORTS.retry } : {}),
      });
    }
  };
  for (const rail of RAILS) {
    const fixture = FIXTURE_OF[rail] === "zw" ? zw : za;
    push(rail, fixture, "approve", COHORTS.approve);
    push(rail, fixture, "replay", COHORTS.replay);
    push(rail, fixture, "forged", COHORTS.forged);
    push(rail, fixture, "decline", COHORTS.decline);
    push(rail, fixture, "rfull", COHORTS.rfull);
    push(rail, fixture, "rodd", COHORTS.rodd);
    push(rail, fixture, "rticket", COHORTS.rticket);
    push(rail, fixture, "rconfirm", COHORTS.rconfirm);
    // external: half, half, full (the full reverses; halves revoke 1 of 2)
    push(rail, fixture, "rext", Math.max(0, COHORTS.rext - 1), undefined, false);
    push(rail, fixture, "rext", COHORTS.rext > 0 ? 1 : 0, undefined, true);
    push(rail, fixture, "rcap", COHORTS.rcap);
  }
  push("paynow", zw, "delayed", COHORTS.delayed.paynow, 4000);
  push("paystack", za, "delayed", COHORTS.delayed.paystack, 4000);
  push("stripe", zw, "delayed", COHORTS.delayed.stripe, 4000);
  push("paypal", zw, "delayed", COHORTS.delayed.paypal, 4000);
  // deterministic interleave so rails mix
  tasks.sort((a, b) => ((a.seq * 7919) % 10007) - ((b.seq * 7919) % 10007));

  let cursor = 0;
  let done = 0;
  const runDeadline = now() + 780_000;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      for (;;) {
        const i = cursor++;
        if (i >= tasks.length) return;
        if (now() > runDeadline) return;
        try { await runTask(tasks[i]); } catch (e) { bump("error_unexpected"); unexpectedErrors++; console.error(`[task] ${tasks[i].kind} seq=${tasks[i].seq} threw:`, e); }
        done++;
        if (done % 60 === 0) console.log(`[pay-e2e-s5] ${done}/${tasks.length} sessions · outcomes ${JSON.stringify(outcomes)} · errors ${unexpectedErrors}`);
      }
    }),
  );
  const mainWallSec = (now() - t_run0) / 1000;
  console.log(`[pay-e2e-s5] main cohorts complete at t=${Math.round(mainWallSec)}s — outcomes ${JSON.stringify(outcomes)}`);

  // 3a. PHASE ARM with a late cohort: hand armed state to --phase fire
  if (lateJournies.length) {
    mkdirSync(new URL(".", import.meta.url).pathname, { recursive: true });
    writeFileSync(ARMED_FILE, JSON.stringify({
      armed_at: new Date().toISOString(),
      late_hold_t0: new Date(lateHoldT0).toISOString(),
      fixtures: { zw: zw.slug, za: za.slug },
      main_wall_sec: Math.round(mainWallSec),
      outcomes, statuses, http_latency_ms: httpLatencies, unexpected_errors: unexpectedErrors,
      pro_rata_checks: proRataChecks,
      late: lateJournies,
      expect_next_event_ids_from: evtSeq,
      expect_next_refund_refs_from: refSeq,
    }, null, 1));
    console.log(`[pay-e2e-s5] PHASE ARM COMPLETE at t=${Math.round(mainWallSec)}s — outcomes ${JSON.stringify(outcomes)} · errors ${unexpectedErrors}`);
    console.log(`[pay-e2e-s5] armed state → ${ARMED_FILE}`);
    console.log(`[pay-e2e-s5] NEXT: wait out the ${HOLD_TTL_MS / 1000}s hold TTL (≈${Math.ceil((lateHoldT0 + HOLD_TTL_MS - now()) / 1000)}s), then: bun platform/ops/loadtest/pay-e2e-s5.ts --phase fire`);
    console.log("[pay-e2e-s5] NOTE: engine must NOT be reseeded/restarted-wipe before fire — the armed holds + counters ARE the run state");
    return; // NO reseed, NO results yet — the circle is half-drawn
  }

  // 3b. smoke (no late cohort): verify + report inline
  await verifyAndReport({ lateResults: [], lateConfirmRefunds: [], mainWallSec, armWallSec: wallOf(t_run0), fireWallSec: 0, lateHoldT0Iso: null });
}

function wallOf(t0: number): number {
  return Math.round((now() - t0) / 1000);
}

/* ---------------- PHASE FIRE — the post-TTL boundary + the recon depth ---------------- */

async function mainFire() {
  const t_fire0 = now();
  let armed: any;
  try {
    armed = JSON.parse(await readFile(ARMED_FILE, "utf8"));
  } catch {
    throw new Error(`armed state not found at ${ARMED_FILE} — run --phase arm first`);
  }
  Object.assign(outcomes, armed.outcomes);
  for (const [k, v] of Object.entries(armed.statuses ?? {})) statuses[k] = (statuses[k] ?? 0) + (v as number);
  for (const ms of armed.http_latency_ms ?? []) httpLatencies.push(ms);
  for (const c of armed.pro_rata_checks ?? []) proRataChecks.push(c);
  unexpectedErrors += armed.unexpected_errors ?? 0;
  evtSeq = armed.expect_next_event_ids_from ?? 0;
  refSeq = armed.expect_next_refund_refs_from ?? 0;

  {
    const health = await call("GET", "/api/health", undefined, ADMIN_TOKEN);
    if (health.status !== 200) throw new Error("engine down");
    const s1 = await call("GET", "/api/ops/stats", undefined, ADMIN_TOKEN);
    if (!s1.data?.jobs?.alive) throw new Error("engine job loop not alive — restart, then re-run fire (arm state is durable)");
    console.log(`[pay-e2e-s5] fire: armed at ${armed.armed_at} · ${armed.late.length} late orders armed · proving the post-TTL boundary + the refund-reversal rows`);
  }

  // every armed order MUST be EXPIRED by now — else the proof is invalid
  const late: { rail: Rail; orderId: string; providerTxnId: string; intentId: string; qty: number }[] = armed.late;
  const deadline = now() + 540_000;
  for (;;) {
    const states = await Promise.all(late.map((l: any) => call("GET", `/api/orders/${l.orderId}`)));
    const expired = states.filter((o) => o.data?.order?.state === "EXPIRED").length;
    if (expired === late.length) break;
    if (now() > deadline) {
      console.error(`[pay-e2e-s5] FAIL: only ${expired}/${late.length} armed orders EXPIRED — cannot fire post-TTL proof`);
      process.exit(1);
    }
    console.log(`[pay-e2e-s5] fire wait: ${expired}/${late.length} armed orders EXPIRED (TTL sweep) · ${Math.round((deadline - now()) / 1000)}s patience`);
    await sleep(5000);
  }
  await sleep(2500); // settle the sweep's ledger writes

  // the confirmations land NOW — after the TTL reclaimed the seats
  const lateResults: { rail: string; orderId: string; outcome: any; orderState: any; rightsBefore: number }[] = [];
  for (const l of late) {
    const order = await call("GET", `/api/orders/${l.orderId}`);
    const rightsBefore = (order.data?.order?.passes ?? []).length;
    const d = await deliver(l.rail, sign(l.rail, nextEventId(l.rail), l.providerTxnId, "succeeded"));
    lateResults.push({ rail: l.rail, orderId: l.orderId, outcome: d.data?.outcome, orderState: d.data?.order_state, rightsBefore });
  }
  await sleep(1000);

  // the rails confirm the AUTO-REFUND settlements too — the late refunds
  // (source LATE_MONEY) stamp SETTLED via the signed refund webhooks. The
  // late capture's provider txn is `late-<intent_id>` (the engine records
  // the late-capture under its own reference), so the refund event must
  // address THAT — exactly as a real PSP's refund event references the
  // capture it refunds, not the original authorization.
  const lateConfirmRefunds: { rail: string; outcome: any }[] = [];
  for (const l of late) {
    const evt = nextEventId(l.rail);
    const c = await deliver(l.rail, sign(l.rail, evt, `late-${l.intentId}`, "refunded", { refund_ref: nextRefundRef(), amount_minor: 0 }));
    // amount 0 → the engine's confirmation path stamps the ISSUED refund
    // SETTLED (a 0-amount refund never mints a second refund: the
    // confirmation branch fires before any external-refund issuance)
    lateConfirmRefunds.push({ rail: l.rail, outcome: c.data?.outcome });
  }
  await verifyAndReport({
    lateResults,
    lateConfirmRefunds,
    mainWallSec: armed.main_wall_sec,
    armWallSec: armed.main_wall_sec,
    fireWallSec: wallOf(t_fire0),
    lateHoldT0Iso: armed.late_hold_t0,
  });
}

/* ---------------- shared verification + results ---------------- */

async function verifyAndReport(ctx: {
  lateResults: { rail: string; orderId: string; outcome: any; orderState: any; rightsBefore: number }[];
  lateConfirmRefunds: { rail: string; outcome: any }[];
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
  const s5 = metrics?.s5 ?? {};

  // rails_state deltas — every webhook delivery accounted for, all four rails
  const railDeltas: Record<string, any> = {};
  for (const rail of RAILS) {
    railDeltas[rail] = {
      intents: await railCounter(rail, "intents"),
      captures: await railCounter(rail, "captures"),
      deduped: await railCounter(rail, "deduped_webhooks"),
      rejected: await railCounter(rail, "rejected_webhooks"),
      declines: await railCounter(rail, "declines"),
    };
  }
  const railsMatch = RAILS.every((rail) => {
    const got = railDeltas[rail];
    const want = expectPerRail(rail);
    return Object.entries(want).every(([k, v]) => got[k] === v);
  });

  // per-cohort verdicts
  const expected: Record<string, number> = {
    approve_issued: COHORTS.approve * 4,
    replay_deduped: COHORTS.replay * 4,
    forged_rejected: COHORTS.forged * 4,
    decline_held: COHORTS.decline * 4,
    retry_captured_fresh_intent: COHORTS.retry * 4,
    delayed_honored: COHORTS.delayed.paynow + COHORTS.delayed.paystack + COHORTS.delayed.stripe + COHORTS.delayed.paypal,
    rfull_reversed: COHORTS.rfull * 4,
    rodd_exact: COHORTS.rodd * 4,
    rticket_partial: COHORTS.rticket * 4,
    rconfirm_settled_replay_deduped: COHORTS.rconfirm * 4,
    rext_half_honored: Math.max(0, COHORTS.rext - 1) * 4,
    rext_full_reversed: COHORTS.rext > 0 ? 4 : 0,
    rcap_enforced: COHORTS.rcap * 4,
  };
  const cohortOk = Object.entries(expected).every(([k, v]) => (outcomes[k] ?? 0) === v);

  // criterion 1 — 4/4 rails conformance (engine-derived)
  const conformance = s5.rails_conformance ?? {};
  const latency = metrics?.webhook_to_issued ?? {};
  const latencyOk = latency.within_budget === true && (latency.all?.max ?? 99999) <= BUDGET_MS && (latency.all?.p95 ?? 99999) <= BUDGET_MS;
  const conformanceOk = conformance.all_four === true && latencyOk;
  const replayAuditOk = metrics?.replay_audit?.exactly_one_each === true &&
    metrics?.replay_audit?.captured_intents === metrics?.replay_audit?.ledger_entries;

  // criterion 2 — refunds at sprint depth
  const refunds = s5.refunds ?? {};
  const expectedRefunds = {
    issued: REFUND_CAPTURES * 4 + 4 * COHORTS.latePerRail, // platform+external+cap cohorts + late-money auto-refunds
    external: COHORTS.rext * 4,
    late_money: 4 * COHORTS.latePerRail,
    partial: (COHORTS.rodd + COHORTS.rticket + COHORTS.rext - 1) * 4, // odd + ticket-share + external halves (no fulls)
    platform: (COHORTS.rfull + COHORTS.rodd + COHORTS.rticket + COHORTS.rconfirm + COHORTS.rcap) * 4,
  };
  const refundsOk =
    (refunds.issued ?? -1) === expectedRefunds.issued &&
    (refunds.external ?? -1) === expectedRefunds.external &&
    (refunds.late_money ?? -1) === expectedRefunds.late_money &&
    (refunds.partial ?? -1) === expectedRefunds.partial &&
    (refunds.platform ?? -1) === expectedRefunds.platform;
  const proRataOk = proRataChecks.length > 0 && proRataChecks.every((c) => c.lines_match && c.sum_exact);

  // late money: captured + auto-refunded with the REVERSAL rows (S5 depth)
  const lateOk = !COHORTS.latePerRail ? true :
    ctx.lateResults.length === 4 * COHORTS.latePerRail &&
    ctx.lateResults.every((r) => r.outcome === "late_money_refunded" && r.orderState === "REVERSED" && r.rightsBefore === 0) &&
    (metrics?.late_money?.rights_issued ?? 1) === 0 &&
    (refunds.late_money ?? -1) === 4 * COHORTS.latePerRail;
  // the rails' refund confirmations stamped the LATE_MONEY refunds SETTLED
  const lateSettledOk = !COHORTS.latePerRail ? true : ctx.lateConfirmRefunds.every((r) => r.outcome === "refund_settled");

  // criterion 3 — daily three-way recon: zero-discrepancy + DETECTION + filing
  const detectedProbe: { planted: boolean; named: boolean; cleared: boolean; namedText: string | null } = { planted: false, named: false, cleared: false, namedText: null };
  {
    // plant → the day index must NAME the discrepancy → clear → green again
    await call("POST", "/api/admin/recon-plant", { rail: "stripe", amount_minor: 100 }, ADMIN_TOKEN);
    const bad = await call("GET", "/api/admin/recon", undefined, ADMIN_TOKEN);
    const badDay = (bad.data?.days ?? []).find((d: any) => !d.ok);
    const named = (badDay?.discrepancies ?? []).find((s: string) => s.includes("stripe") && s.includes("CAPTURE DRIFT"));
    detectedProbe.planted = !!(bad.data && badDay);
    detectedProbe.named = !!named;
    detectedProbe.namedText = named ?? null;
    await call("POST", "/api/admin/recon-plant/clear", {}, ADMIN_TOKEN);
    const clean = await call("GET", "/api/admin/recon", undefined, ADMIN_TOKEN);
    detectedProbe.cleared = clean.data?.all_ok === true;
  }
  const reconRun = await call("POST", "/api/admin/recon/run", {}, ADMIN_TOKEN);
  const reconIdx = await call("GET", "/api/admin/recon", undefined, ADMIN_TOKEN);
  const reconOk =
    detectedProbe.planted && detectedProbe.named && detectedProbe.cleared &&
    reconRun.status === 201 && reconRun.data?.run?.ok === true &&
    reconIdx.data?.all_ok === true &&
    (s5.recon_daily?.all_ok ?? false) === true;

  // criterion 4 — VAT/WHT splits to the cent (engine-derived + independent)
  const splits = s5.splits ?? {};
  const splitsOk =
    (splits.accruals_checked ?? 0) > 0 &&
    splits.credits_eq_gross === splits.accruals_checked &&
    (splits.vat_wht_violations ?? []).length === 0 &&
    (splits.reversal_violations ?? []).length === 0 &&
    splits.refunds_checked === splits.reversal_sum_ok;

  const invariantsOk = inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured;
  const standingOk = recon.ok === true;

  const verdict = cohortOk && conformanceOk && replayAuditOk && refundsOk && proRataOk && lateOk && lateSettledOk && reconOk && splitsOk &&
    railsMatch && invariantsOk && standingOk && conservation.every((c) => c.ok) && unexpectedErrors === 0;

  const results = {
    run: {
      date: new Date().toISOString(), smoke: SMOKE, phase: PHASE,
      arm_wall_sec: ctx.armWallSec, fire_wall_sec: ctx.fireWallSec,
      workers: WORKERS, budget_ms: BUDGET_MS,
      late_hold_t0: ctx.lateHoldT0Iso,
      cohorts: { ...COHORTS, refund_captures_per_rail: REFUND_CAPTURES, permanent_pins: PINS },
      fixtures: { zw: SLUG_ZW, za: SLUG_ZA },
    },
    outcomes,
    expected_outcomes: expected,
    cohort_verdicts: { cohortOk, conformanceOk, replayAuditOk, refundsOk, proRataOk, lateOk, lateSettledOk, reconOk, splitsOk, railsMatch, invariantsOk, standingOk },
    requests: { total: Object.values(statuses).reduce((a, b) => a + b, 0), statuses },
    http_latency_ms: { p50: pct(httpLatencies, 50), p95: pct(httpLatencies, 95), max: httpLatencies.length ? Math.max(...httpLatencies) : 0 },
    engine_metrics: metrics, // embedded before the end-of-run reseed
    rails_state: railDeltas,
    rails_state_expected: Object.fromEntries(RAILS.map((r) => [r, expectPerRail(r)])),
    refunds_expected: expectedRefunds,
    conservation,
    pro_rata_checks: proRataChecks, // the independent line-by-line to-the-cent verdicts
    late_money_detail: { captures: ctx.lateResults, refund_confirmations: ctx.lateConfirmRefunds },
    planted_probe: detectedProbe,
    recon_run: reconRun.data?.run ?? null,
    errors: { unexpected: unexpectedErrors },
  };

  const dir = new URL("../../../platform/ops/loadtest/results/", import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}pay-e2e-s5-${new Date().toISOString().slice(0, 10)}${SMOKE ? "-smoke" : ""}.json`;
  writeFileSync(file, JSON.stringify(results, null, 1));

  console.log("\n================ S5 PAYMENTS + RECON RESULTS ================");
  console.log(`arm ${ctx.armWallSec}s · fire ${ctx.fireWallSec}s · requests: ${results.requests.total} · outcomes: ${JSON.stringify(outcomes)}`);
  console.log(`4/4 rails conformance: ${(conformance.rails ?? []).map((r: any) => `${r.rail}=${r.captured_intents}@p95${r.p95_ms}ms${r.within_budget ? "" : "!!"}`).join(" · ")} → all_four: ${conformance.all_four}`);
  console.log(`webhook→ISSUED (engine clock): n=${latency.all?.n} p50=${latency.all?.p50}ms p95=${latency.all?.p95}ms max=${latency.all?.max}ms · stripe p95=${latency.stripe?.p95}ms · paypal p95=${latency.paypal?.p95}ms → budget ${BUDGET_MS}ms: ${latencyOk ? "WITHIN" : "VIOLATED"}`);
  console.log(`replay audit: ${metrics?.replay_audit?.ledger_entries} entries / ${metrics?.replay_audit?.captured_intents} captured intents (exactly-one-each: ${metrics?.replay_audit?.exactly_one_each})`);
  console.log(`refunds: issued ${refunds.issued} (platform ${refunds.platform} · external ${refunds.external} · late_money ${refunds.late_money} · partial ${refunds.partial}) · settled ${refunds.settled} · Σ ${refunds.sum_refunded_minor} minor — expected ${JSON.stringify(expectedRefunds)}: ${refundsOk ? "MATCH" : "MISMATCH"}`);
  console.log(`pro-rata to the cent (independent): ${proRataChecks.length} refunds line-checked · all lines match + sums exact: ${proRataOk} · VAT lines [${proRataChecks.filter((c) => c.vat_line !== null).map((c) => c.vat_line).join(",")}] · WHT lines [${proRataChecks.filter((c) => c.wht_line !== null).map((c) => c.wht_line).join(",")}]`);
  console.log(`splits exactness (engine-derived): ${splits.credits_eq_gross}/${splits.accruals_checked} accruals Σcredits==gross · VAT/WHT violations ${(splits.vat_wht_violations ?? []).length} · reversal sums ${splits.reversal_sum_ok}/${splits.refunds_checked}`);
  if (COHORTS.latePerRail) {
    console.log(`late money (post-TTL, armed ${ctx.lateHoldT0Iso}): ${ctx.lateResults.map((r) => `${r.rail}:${r.outcome}→${r.orderState}`).join(" · ")} · rights issued ${metrics?.late_money?.rights_issued} (must be 0) · refund-reversal rows: ${lateOk ? "PRESENT + recon-clean" : "MISSING"} · confirmations settled: ${lateSettledOk ? "yes" : "NO"}`);
  }
  console.log(`planted probe: planted ${detectedProbe.planted} · NAMED ${detectedProbe.named} ("${detectedProbe.namedText}") · cleared→green ${detectedProbe.cleared}`);
  console.log(`daily recon: filed ${reconRun.data?.run?.run_id} (ok ${reconRun.data?.run?.ok}) · days ${JSON.stringify((s5.recon_daily?.days ?? []).map((d: any) => `${d.day}:${d.ok ? "green" : "RED"}`))}`);
  console.log(`rails deltas match: ${railsMatch} · conservation: ${conservation.map((c) => `${c.fixture}=${c.ok ? "EXACT" : "DRIFT"}`).join(" ")} · invariants ${invariantsOk} · standing recon ${standingOk}`);
  console.log(`VERDICT: ${verdict ? "PASS — 4/4 rails conformance; refunds at sprint depth; daily 3-way recon zero-discrepancy (with detection proven); VAT/WHT splits to the cent" : "FAIL"}`);
  console.log(`results → ${file}`);

  // restore demo state (drill_runs + recon_runs preserved — immutable evidence vaults)
  await call("POST", "/api/admin/reseed", {}, ADMIN_TOKEN);
  console.log("[pay-e2e-s5] demo state reseeded (100-event catalog restored)");

  if (!verdict) process.exit(1);
}

function pct(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

const entry = () => (PHASE === "fire" ? mainFire() : main());
entry().catch((e) => { console.error("[pay-e2e-s5] fatal:", e); process.exit(1); });
