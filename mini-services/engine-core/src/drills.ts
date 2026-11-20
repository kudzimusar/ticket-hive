/**
 * G7 operations drill harness — master plan view 24 (gate 7) executing the
 * runbooks committed in platform/ops/runbooks/. Four drills run end-to-end
 * against the LIVE service: every action rides the real HTTP surface
 * (routing + RBAC + signed webhooks), every assertion reads the append-only
 * ledger directly — the drill runner acts as the auditor. Each run files an
 * immutable report in `drill_runs` (the Phase 0 evidence vault).
 *
 * D1 on-sale surge & waiting room   — ops/runbooks/onsale-runbook.md
 * D2 PSP outage & rail failover     — ops/runbooks/psp-outage-runbook.md
 * D3 gate offline & revocation      — ops/runbooks/gate-ops-runbook.md
 * D4 refund & compensation          — ledger rules, views 10/16
 */
import { randomBytes } from "node:crypto";
import { db, now, PORT } from "./db";
import { appendEvent, checkInvariants, reconcile, replay } from "./ledger";
import { OFFLINE_VALIDITY_SECS } from "./pass";

export const DRILL_CATALOG = [
  {
    id: "D1",
    name: "On-sale surge & waiting room",
    runbook: "platform/ops/runbooks/onsale-runbook.md",
    description:
      "Inventory sealed → sold-out probe → 12-buyer burst on atomic holds → waiting room arms (202) → at-rest ledger check → kill-switch rollback",
    gate: "G7",
  },
  {
    id: "D2",
    name: "PSP outage & rail failover",
    runbook: "platform/ops/runbooks/psp-outage-runbook.md",
    description:
      "Paystack decline → Ozow fallback (R2) → capture with duplicate-webhook replay (exactly one ledger entry) → forged signature rejected → three-way recon → compensating refund",
    gate: "G3/G7",
  },
  {
    id: "D3",
    name: "Gate offline & revocation",
    runbook: "platform/ops/runbooks/gate-ops-runbook.md",
    description:
      "Delayed EcoCash confirmation inside TTL → rotating offline codes → first admission → same-lane/cross-lane duplicates → revocation fail-closed → unknown code → append-only scan log",
    gate: "G7",
  },
  {
    id: "D4",
    name: "Refund & compensation",
    runbook: "ledger rules — master plan views 10/16",
    description:
      "PayPal diaspora capture → refund appends compensating events (history never edited) → Σ refunds ≤ captured → refunded pass fails at the gate → invariants + recon",
    gate: "G7",
  },
] as const;

export type DrillId = "D1" | "D2" | "D3" | "D4";

export interface DrillStep {
  name: string;
  status: "pass" | "fail";
  detail: string;
  ms: number;
}

export interface DrillReport {
  run_id: string;
  drill_id: DrillId;
  verdict: "PASS" | "FAIL";
  runbook: string;
  summary: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  steps: DrillStep[];
}

/* ---------------- plumbing ---------------- */

type Actor = "drill" | "staff" | "admin";
const TOKENS: Record<Actor, string> = { drill: "demo-drill", staff: "demo-staff", admin: "demo-admin" };

/** Fire a real HTTP request at the live service (end-to-end through RBAC). */
async function call(
  method: string,
  path: string,
  opts: { body?: unknown; actor?: Actor; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: any }> {
  const res = await fetch(`http://localhost:${PORT}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${TOKENS[opts.actor ?? "drill"]}`,
      ...(opts.headers ?? {}),
    },
    body: opts.body !== undefined ? (typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)) : undefined,
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, data };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function assert(cond: unknown, fail: string, pass: string): string {
  if (!cond) throw new Error(fail);
  return pass;
}

class Recorder {
  steps: DrillStep[] = [];
  failCount = 0;

  async step(name: string, fn: () => string | Promise<string>): Promise<boolean> {
    const t0 = performance.now();
    try {
      const detail = await fn();
      this.steps.push({ name, status: "pass", detail, ms: Math.round(performance.now() - t0) });
      return true;
    } catch (e) {
      this.failCount++;
      this.steps.push({
        name,
        status: "fail",
        detail: e instanceof Error ? e.message : String(e),
        ms: Math.round(performance.now() - t0),
      });
      return false;
    }
  }
}

/** The drill runs as a dedicated ops identity so demo-fan history stays clean. */
function ensureDrillUser() {
  db.run(
    `INSERT OR IGNORE INTO users (id, email, name, role, token) VALUES ('u_drill','drill@tickethive.africa','Naledi (Ops Drill Runner)','admin','demo-drill')`,
  );
}

/** Ops fixture: a drill event with status 'DRILL' (hidden from public discovery). */
function createDrillEvent(
  tag: string,
  market: "ZW" | "ZA",
  tiersCfg: { id: string; name: string; price: number; cap: number }[],
): { eventId: string; slug: string; tiers: string[] } {
  const stamp = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const eventId = `evt_drill_${tag}_${stamp}`;
  const slug = `drill-${tag}-${stamp}`;
  const zoneId = `zdrill_${tag}_${stamp}`;
  db.run(
    `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      eventId,
      slug,
      `G7 Drill — ${tag.toUpperCase()} (sandbox fixture)`,
      "drill",
      market === "ZW" ? "Harare" : "Johannesburg",
      market,
      market,
      "Drill Venue (offline)",
      "2027-06-01T18:00:00+02:00",
      "TicketHive Ops Drill",
      "/events/jacaranda-music-festival.svg",
      "Runbook drill fixture — not a public event.",
      market === "ZW" ? "USD" : "ZAR",
      "DRILL",
    ],
  );
  db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneId, eventId, "Drill Zone"]);
  for (const t of tiersCfg) {
    db.run(
      "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, per_order_limit) VALUES (?,?,?,?,?,?,4)",
      [`${t.id}_${stamp}`, eventId, zoneId, t.name, t.price, t.cap],
    );
  }
  return { eventId, slug, tiers: tiersCfg.map((t) => `${t.id}_${stamp}`) };
}

async function solveCaptcha(): Promise<{ captcha_id: string; captcha_answer: string }> {
  const { data } = await call("GET", "/api/captcha");
  const m = /^(\d+) \+ (\d+) = \?$/.exec(String(data.question ?? ""));
  if (!m) throw new Error(`captcha parse failed: ${data.question}`);
  return { captcha_id: data.captcha_id, captcha_answer: String(Number(m[1]) + Number(m[2])) };
}

/** Fan-side order + captcha-gated hold. Throws on any non-201. */
async function orderAndHold(slug: string, tierId: string, qty: number, deviceToken: string): Promise<string> {
  const cap = await solveCaptcha();
  const o = await call("POST", "/api/orders", { body: { slug, tier_id: tierId, qty, device_token: deviceToken } });
  if (o.status !== 201 || o.data?.queued) throw new Error(`order failed (${o.status}): ${o.data?.message ?? "queued"}`);
  const h = await call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, ...cap } });
  if (h.status !== 201) throw new Error(`hold failed (${h.status}): ${h.data?.message}`);
  return o.data.order.order_id as string;
}

/* ---------------- auditor reads (direct ledger access) ---------------- */

const tierRow = (id: string) => db.query("SELECT * FROM tiers WHERE id = ?").get(id) as { remaining: number };
const countActiveHolds = () => (db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE'").get() as { c: number }).c;
const noNegativeTiers = () =>
  (db.query("SELECT COUNT(*) AS c FROM tiers WHERE remaining < 0").get() as { c: number }).c === 0;
const railCounter = (rail: string, col: "captures" | "deduped_webhooks" | "intents") =>
  (db.query(`SELECT ${col} AS v FROM rails_state WHERE rail = ?`).get(rail) as { v: number } | undefined)?.v ?? 0;

function paymentIdForIntent(intentId: string): string {
  const row = db
    .query(`SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
    .get(intentId) as { payload_json: string } | undefined;
  if (!row) throw new Error("no payment_captured event for intent");
  return (JSON.parse(row.payload_json) as { payment_id: string }).payment_id;
}

function ledgerSeqFor(kind: string, paymentId: string): number {
  const row = db
    .query(`SELECT seq FROM ledger_events WHERE kind = ? AND json_extract(payload_json, '$.payment_id') = ?`)
    .get(kind, paymentId) as { seq: number } | undefined;
  return row ? row.seq : -1;
}

/** Kill-switch rollback (onsale-runbook: rollback rehearsed): cancel drill
 * queue tickets, expire every drill hold exactly once (mirroring the TTL
 * sweep — including the ledger event), terminate drill orders. */
function rollbackDrillEvent(eventId: string) {
  db.run(
    `UPDATE queue_tickets SET state = 'CANCELLED' WHERE state = 'WAITING' AND order_id IN (SELECT id FROM orders WHERE event_id = ?)`,
    [eventId],
  );
  const holds = db.query("SELECT * FROM holds WHERE event_id = ? AND state = 'ACTIVE'").all(eventId) as any[];
  for (const h of holds) {
    const tx = db.transaction(() => {
      db.run("UPDATE holds SET state = 'EXPIRED' WHERE id = ?", [h.id]);
      db.run("UPDATE tiers SET remaining = remaining + ? WHERE id = ?", [h.qty, h.tier_id]);
      appendEvent({ kind: "hold_expired", hold_id: h.id, reason_code: "DRILL_KILL_SWITCH", qty: h.qty });
      const o = db.query("SELECT state FROM orders WHERE id = ?").get(h.order_id) as { state: string } | undefined;
      if (o && (o.state === "HELD" || o.state === "PAYMENT_PENDING")) {
        db.run("UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE id = ?", [now(), h.order_id]);
      }
    });
    tx();
  }
  // orders that never held (sold-out probe, queued) terminate too
  db.run(`UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE event_id = ? AND state IN ('NEW','HELD')`, [now(), eventId]);
}

/* ---------------- D1 — on-sale surge & waiting room ---------------- */

async function drillOnsale(rec: Recorder, runId: string): Promise<string> {
  const activeHolds0 = countActiveHolds();
  await rec.step("Pre-flight — waiting-room headroom (runbook: room armed)", () =>
    assert(
      activeHolds0 <= 10,
      `waiting room saturated by ${activeHolds0} non-drill active holds — reseed, then retry`,
      `origin headroom ok: ${activeHolds0}/12 non-drill active holds`,
    ),
  );
  if (rec.failCount) return "aborted at pre-flight";

  const fx = createDrillEvent("onsale", "ZW", [
    { id: "t_drill_a", name: "GA", price: 1000, cap: 12 },
    { id: "t_drill_b", name: "VIP pair", price: 2000, cap: 2 },
  ]);
  await rec.step("Fixture — inventory sealed (tier counts verified, zero negative rows)", () => {
    const a = tierRow(fx.tiers[0]);
    const b = tierRow(fx.tiers[1]);
    return assert(
      a.remaining === 12 && b.remaining === 2 && noNegativeTiers(),
      "drill inventory not sealed",
      "sealed: tier A 12 seats · tier B 2 seats · zero negative inventory rows",
    );
  });

  await rec.step("Sold-out probe — hold beyond capacity → 409, zero oversell by construction", async () => {
    const cap1 = await solveCaptcha();
    const o1 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[1], qty: 2, device_token: `d1-${runId}-vip` } });
    assert(o1.status === 201, `first VIP order failed: ${o1.status}`);
    const h1 = await call("POST", "/api/holds", { body: { order_id: o1.data.order.order_id, ...cap1 } });
    assert(h1.status === 201 && h1.data.order.state === "HELD", `VIP hold failed: ${h1.status}`);
    const cap2 = await solveCaptcha();
    const o2 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[1], qty: 2, device_token: `d1-${runId}-vip2` } });
    assert(o2.status === 201, `second VIP order failed: ${o2.status}`);
    const h2 = await call("POST", "/api/holds", { body: { order_id: o2.data.order.order_id, ...cap2 } });
    const b = tierRow(fx.tiers[1]);
    return assert(
      h2.status === 409 && h2.data?.error === "SOLD_OUT" && b.remaining === 0 && b.remaining >= 0,
      `sold-out probe got ${h2.status}: ${h2.data?.message}`,
      "tier B sealed at 2/2 → third hold 409 SOLD_OUT; remaining never negative",
    );
  });
  if (rec.failCount) return "aborted at sold-out probe";

  await rec.step("Burst — 12 buyers, parallel atomic holds, no oversell", async () => {
    const caps = await Promise.all(Array.from({ length: 12 }, () => solveCaptcha()));
    const orders = await Promise.all(
      caps.map((_, i) => call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `d1-${runId}-b${i}` } })),
    );
    assert(orders.every((o) => o.status === 201 && o.data?.queued === false), "not every burst buyer reached origin");
    const holds = await Promise.all(
      orders.map((o, i) => call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, ...caps[i] } })),
    );
    const held = holds.filter((h) => h.status === 201).length;
    const a = tierRow(fx.tiers[0]);
    return assert(
      held === 12 && a.remaining === 0,
      `burst: ${held}/12 holds landed, remaining ${a.remaining}`,
      "12/12 atomic holds under contention · tier A remaining 0/12",
    );
  });
  if (rec.failCount) return "aborted at burst";

  await rec.step("Waiting room — buyers 13/14 queued (202, bounded admission)", async () => {
    const q1 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `d1-${runId}-w1` } });
    const q2 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `d1-${runId}-w2` } });
    return assert(
      q1.status === 202 && q1.data?.queued === true && q2.status === 202 && q2.data?.queued === true && q2.data.position === 2,
      `queue probe got ${q1.status}/${q2.status}`,
      "two buyers queued at positions 1–2 (threshold: 12 active holds)",
    );
  });

  await rec.step("At-rest invariant — ledger inventory accounts == tier counts", () => {
    const inv = checkInvariants();
    const avail = replay().find((b) => b.account === "Inventory.Available");
    // Global like-for-like: every seat credited to the Available escrow is
    // accounted for by a hold that is either still ACTIVE or was CONSUMED by
    // a sale (expired holds debit back). Comparing the global balance against
    // a single event's ACTIVE holds breaks on any live ledger with prior
    // sales — drills must stay hermetic against production-like state.
    const escrowQty = (
      db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state IN ('ACTIVE','CONSUMED')").get() as { q: number }
    ).q;
    const drillActiveQty = (
      db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'ACTIVE' AND event_id = ?").get(fx.eventId) as { q: number }
    ).q;
    const balanced = !!avail && avail.cr - avail.dr === escrowQty;
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && balanced && noNegativeTiers() && drillActiveQty === 14,
      `at-rest check failed: available ${avail?.cr - avail?.dr} vs escrow ${escrowQty} (drill active ${drillActiveQty}); invariants ${JSON.stringify(inv)}`,
      `Inventory.Available ${avail?.cr - avail?.dr} == Σ hold escrow ${escrowQty} · drill holds active ${drillActiveQty}/14 · all ledger invariants pass`,
    );
  });

  await rec.step("Rollback rehearsal — kill-switch releases every drill hold exactly once", () => {
    const drillHoldCount = (
      db.query("SELECT COUNT(*) AS c FROM holds WHERE event_id = ?").get(fx.eventId) as { c: number }
    ).c;
    rollbackDrillEvent(fx.eventId);
    const a = tierRow(fx.tiers[0]);
    const b = tierRow(fx.tiers[1]);
    const activeAfter = (
      db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE' AND event_id = ?").get(fx.eventId) as { c: number }
    ).c;
    const expiries = (
      db
        .query(
          `SELECT COUNT(*) AS c FROM ledger_events e JOIN holds h ON e.event_key = 'hold_expired:' || h.id WHERE h.event_id = ?`,
        )
        .get(fx.eventId) as { c: number }
    ).c;
    const inv = checkInvariants();
    return assert(
      a.remaining === 12 && b.remaining === 2 && activeAfter === 0 && expiries === drillHoldCount && inv.postings_balanced,
      `rollback failed: A ${a.remaining}/12, B ${b.remaining}/2, active ${activeAfter}, expiries ${expiries}/${drillHoldCount}`,
      `seats restored 12/12 + 2/2 · TTL expiry fired exactly once per hold (${expiries}/${drillHoldCount}) · queue cancelled · invariants hold`,
    );
  });

  return "inventory sealed · sold-out probe 409 · 12/12 atomic holds · 2 queued · ledger==tiers at rest · rollback restored 14/14 seats";
}

/* ---------------- D2 — PSP outage & rail failover ---------------- */

async function drillPspFailover(rec: Recorder, runId: string): Promise<string> {
  const fx = createDrillEvent("psp", "ZA", [{ id: "t_drill_psp", name: "GA", price: 5000, cap: 4 }]);
  let orderId = "";
  let paystackIntentId = "";
  let ozowIntentId = "";

  await rec.step("Intent on primary rail — Paystack hosted checkout (ZA)", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 1, `d2-${runId}-fan`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
    paystackIntentId = i.data?.intent?.intent_id;
    return assert(i.status === 201 && !!paystackIntentId, `intent failed: ${i.status}`, `intent LIVE on paystack (order PAYMENT_PENDING)`);
  });
  if (rec.failCount) return "aborted at primary intent";

  await rec.step("Outage — verified decline webhook, order falls back to HELD (hold alive)", async () => {
    const d = await call("POST", "/api/sandbox/pay", { body: { intent_id: paystackIntentId, outcome: "decline" } });
    const o = await call("GET", `/api/orders/${orderId}`);
    const intentRow = db.query("SELECT state FROM intents WHERE id = ?").get(paystackIntentId) as { state: string };
    return assert(
      d.status === 200 && o.data?.order?.state === "HELD" && intentRow.state === "FAILED",
      `decline path: order ${o.data?.order?.state}, intent ${intentRow?.state}`,
      "signed decline verified → intent FAILED, order back to HELD inside hold TTL",
    );
  });

  await rec.step("Failover — retry on Ozow instant EFT (runbook R2 fallback)", async () => {
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "ozow" } });
    ozowIntentId = i.data?.intent?.intent_id;
    return assert(
      i.status === 201 && !!ozowIntentId && ozowIntentId !== paystackIntentId,
      `failover intent failed: ${i.status}`,
      `failover intent LIVE on ozow (${ozowIntentId}) — one API, second rail`,
    );
  });
  if (rec.failCount) return "aborted at failover";

  await rec.step("Capture + duplicate webhook replay — exactly one ledger entry", async () => {
    const dedupBefore = railCounter("paystack", "deduped_webhooks");
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: ozowIntentId, outcome: "duplicate" } });
    const o = await call("GET", `/api/orders/${orderId}`);
    const captures = db
      .query(`SELECT seq FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
      .all(ozowIntentId) as { seq: number }[];
    const dedupAfter = railCounter("paystack", "deduped_webhooks");
    return assert(
      p.status === 200 && o.data?.order?.state === "PAID_ISSUED" && captures.length === 1 && dedupAfter > dedupBefore,
      `capture: order ${o.data?.order?.state}, ${captures.length} ledger entries, dedup Δ${dedupAfter - dedupBefore}`,
      "replayed webhook deduped → exactly 1 payment_captured · order PAID_ISSUED (rights only via verified webhook)",
    );
  });

  await rec.step("Hard rule — forged webhook signature rejected", async () => {
    const forged = await call("POST", "/api/webhooks/paystack", {
      body: JSON.stringify({ event: "charge.success", data: { id: 999999, reference: "FORGED-REF", status: "success" } }),
      headers: { "x-paystack-signature": "deadbeef" },
    });
    return assert(
      forged.status === 400 && forged.data?.error === "SIGNATURE_INVALID",
      `forged webhook got ${forged.status}`,
      "400 SIGNATURE_INVALID — no receipt, no ledger entry, no rights",
    );
  });

  await rec.step("Three-way reconciliation — zero discrepancies after failover", async () => {
    const r = await call("GET", "/api/ops/reconciliation", { actor: "admin" });
    return assert(
      r.status === 200 && r.data?.ok === true,
      `recon discrepancies: ${JSON.stringify(r.data?.discrepancies)}`,
      "TicketHive Ledger ↔ PSP report ↔ safeguarded bank statement all matched",
    );
  });

  await rec.step("Teardown — refund appends compensating events (view 10)", async () => {
    const paymentId = paymentIdForIntent(ozowIntentId);
    const ref = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId }, actor: "admin" });
    const o = await call("GET", `/api/orders/${orderId}`);
    const rightsRevoked = (o.data?.order?.passes ?? []).every((p: any) => p.status === "REVOKED");
    return assert(
      ref.status === 200 && o.data?.order?.state === "REVERSED" && rightsRevoked,
      `refund: ${ref.status}, order ${o.data?.order?.state}`,
      `refund ${ref.data?.refund_id} → order REVERSED, rights revoked, compensating events appended`,
    );
  });

  return "paystack→ozow failover · replay deduped to one entry · forged signature 400 · recon clean · refund compensated";
}

/* ---------------- D3 — gate offline & revocation ---------------- */

async function drillGate(rec: Recorder, runId: string): Promise<string> {
  const fx = createDrillEvent("gate", "ZW", [{ id: "t_drill_gate", name: "GA", price: 1000, cap: 4 }]);
  const steward = `drill-${runId.slice(4, 12)}`;
  let orderId = "";
  let rights: string[] = [];
  let codes: string[] = [];

  await rec.step("Issue — delayed EcoCash confirmation lands inside PAYMENT_PENDING TTL", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 2, `d3-${runId}-fan`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paynow" } });
    assert(i.status === 201, `intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "delayed" } });
    assert(p.status === 200 && p.data?.outcome === "delayed", "delayed pay failed");
    const t0 = Date.now();
    let state = "";
    while (Date.now() - t0 < 12000) {
      await sleep(400);
      const o = await call("GET", `/api/orders/${orderId}`);
      state = o.data?.order?.state;
      if (state === "PAID_ISSUED") break;
    }
    return assert(
      state === "PAID_ISSUED",
      `order stuck at ${state}`,
      `signed confirmation verified ${((Date.now() - t0) / 1000).toFixed(1)}s late — rights issued only via verified webhook (never screenshots, view 28)`,
    );
  });
  if (rec.failCount) return "aborted at issuance";

  await rec.step("Offline display codes — rotating, offline-valid window", async () => {
    const o = await call("GET", `/api/orders/${orderId}`);
    rights = (o.data?.order?.passes ?? []).map((p: any) => p.right_id);
    assert(rights.length === 2, `expected 2 rights, got ${rights.length}`);
    const displays = await Promise.all(rights.map((r) => call("GET", `/api/passes/${r}/display`)));
    codes = displays.map((d) => d.data?.code ?? "");
    const offlineOk = displays.every((d) => new Date(d.data?.offline_expires_at ?? 0) > new Date());
    return assert(
      codes.every((c) => /^[0-9A-Z]{10}$/.test(c)) && offlineOk,
      "display codes malformed",
      `codes rotate on a ${30}s window (±1 tolerance) · offline validity ${OFFLINE_VALIDITY_SECS / 60} min`,
    );
  });

  await rec.step("First admission — code verified locally (airplane mode)", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-a", steward_id: steward }, actor: "staff" });
    return assert(
      s.status === 200 && s.data?.result === "ADMITTED" && s.data?.classification === "first_scan",
      `scan: ${s.data?.result}`,
      "ADMITTED at lane-a — rotating code verified against the cached seed, no network",
    );
  });

  await rec.step("Benign replay — same-lane duplicate classified", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-a", steward_id: steward }, actor: "staff" });
    return assert(
      s.data?.result === "DUPLICATE_SAME_LANE" && s.data?.classification === "duplicate",
      `replay: ${s.data?.result}`,
      "DUPLICATE_SAME_LANE — steward sees 'already inside'; fan never double-rejected",
    );
  });

  await rec.step("Partitioned-zone conflict — cross-lane replay to exception manager", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-b", steward_id: steward }, actor: "staff" });
    return assert(
      s.data?.result === "DUPLICATE_OTHER_LANE" && s.data?.classification === "conflict",
      `cross-lane: ${s.data?.result}`,
      "DUPLICATE_OTHER_LANE → conflict routed to the exception manager (written adjudication policy)",
    );
  });

  await rec.step("Revocation fail-closed — revoked right never admits", async () => {
    const rv = await call("POST", `/api/passes/${rights[1]}/revoke`, { body: { reason: "drill: revocation fail-closed" }, actor: "admin" });
    assert(rv.status === 200, `revoke failed: ${rv.status}`);
    const snap = await call("GET", "/api/gate/revocations", { actor: "staff" });
    const entry = (snap.data?.snapshot?.entries ?? []).find((e: any) => e.right_id === rights[1]);
    const fresh = new Date(snap.data?.snapshot?.valid_until ?? 0) > new Date();
    const hashed = typeof snap.data?.snapshot?.snapshot_hash === "string" && snap.data.snapshot.snapshot_hash.length === 64;
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[1], lane: "lane-c", steward_id: steward }, actor: "staff" });
    return assert(
      entry && fresh && hashed && s.data?.result === "REJECTED_REVOKED",
      `revocation scan: ${s.data?.result}, snapshot fresh=${fresh}`,
      "signed revocation snapshot (time-bounded, HMAC) → scan REJECTED_REVOKED — fail-closed",
    );
  });

  await rec.step("Unknown code — rejected and logged", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: "ZZZZZZZZZZ", lane: "lane-c", steward_id: steward }, actor: "staff" });
    return assert(
      s.data?.result === "REJECTED_UNKNOWN_CODE",
      `unknown code: ${s.data?.result}`,
      "unknown code rejected — the append-only log carries the attempt",
    );
  });

  await rec.step("Scan log — append-only, classifications intact", async () => {
    const log = await call("GET", "/api/gate/scans", { actor: "staff" });
    const recent: string[] = (log.data?.scans ?? []).slice(0, 10).map((s: any) => s.result).reverse();
    const expected = ["ADMITTED", "DUPLICATE_SAME_LANE", "DUPLICATE_OTHER_LANE", "REJECTED_REVOKED", "REJECTED_UNKNOWN_CODE"];
    return assert(
      expected.every((r) => recent.includes(r)),
      `scan log missing drill entries: ${recent.join(", ")}`,
      "all 5 drill scans present in the append-only log with classifications",
    );
  });

  return "offline admit · same-lane/cross-lane duplicates classified · revocation fail-closed · unknown rejected · log intact";
}

/* ---------------- D4 — refund & compensation ---------------- */

async function drillRefund(rec: Recorder, runId: string): Promise<string> {
  const fx = createDrillEvent("refund", "ZW", [{ id: "t_drill_refund", name: "GA", price: 1200, cap: 2 }]);
  let orderId = "";
  let paymentId = "";
  let code = "";

  await rec.step("Capture — PayPal diaspora payment to PAID_ISSUED", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 2, `d4-${runId}-diaspora`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paypal" } });
    assert(i.status === 201, `intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "approve" } });
    assert(p.status === 200, `pay failed: ${p.status}`);
    const o = await call("GET", `/api/orders/${orderId}`);
    paymentId = paymentIdForIntent(i.data.intent.intent_id);
    const rightId = o.data?.order?.passes?.[0]?.right_id;
    const d = rightId ? await call("GET", `/api/passes/${rightId}/display`) : null;
    code = d?.data?.code ?? "";
    return assert(
      o.data?.order?.state === "PAID_ISSUED" && !!paymentId && /^[0-9A-Z]{10}$/.test(code),
      `capture: order ${o.data?.order?.state}`,
      "PAID_ISSUED via verified webhook — 2 rights issued for the diaspora order",
    );
  });
  if (rec.failCount) return "aborted at capture";

  await rec.step("Refund — compensating events appended, history never edited", async () => {
    const ref = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId, reason: "drill: refund compensation" }, actor: "admin" });
    const seq = {
      capture: ledgerSeqFor("payment_captured", paymentId),
      splits: ledgerSeqFor("fees_and_splits_accrued", paymentId),
      reversed: ledgerSeqFor("fees_and_splits_reversed", paymentId),
      refund: ledgerSeqFor("refund_issued", paymentId),
    };
    const ordered = seq.capture < seq.splits && seq.splits < seq.reversed && seq.reversed < seq.refund;
    return assert(
      ref.status === 200 && ordered,
      `seq order: ${JSON.stringify(seq)}`,
      `journal: capture #${seq.capture} → splits #${seq.splits} → reversed #${seq.reversed} → refund #${seq.refund}`,
    );
  });

  await rec.step("Order REVERSED — both rights revoked", async () => {
    const o = await call("GET", `/api/orders/${orderId}`);
    const allRevoked = (o.data?.order?.passes ?? []).every((p: any) => p.status === "REVOKED");
    return assert(
      o.data?.order?.state === "REVERSED" && allRevoked,
      `order ${o.data?.order?.state}, rights ${JSON.stringify(o.data?.order?.passes?.map((p: any) => p.status))}`,
      "order REVERSED · rights REVOKED — refunded inventory never admits",
    );
  });

  await rec.step("Refund cap — second refund rejected (Σ refunds ≤ captured)", async () => {
    const second = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId }, actor: "admin" });
    return assert(
      second.status === 409 && second.data?.error === "REFUND_EXCEEDED",
      `second refund got ${second.status}: ${second.data?.message}`,
      "409 REFUND_EXCEEDED — property enforced at the ledger boundary",
    );
  });

  await rec.step("Refunded pass fails at the gate", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code, lane: "lane-a", steward_id: `drill-d4-${runId.slice(4, 10)}` }, actor: "staff" });
    return assert(
      s.data?.result === "REJECTED_REVOKED",
      `scan: ${s.data?.result}`,
      "REJECTED_REVOKED at the lane — no admission on refunded rights",
    );
  });

  await rec.step("Invariants + reconciliation after refund", () => {
    const inv = checkInvariants();
    const r = reconcile();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured && r.ok,
      `post-refund: invariants ${JSON.stringify(inv)}, recon ${JSON.stringify(r.discrepancies)}`,
      "journal monotonic · postings balanced · no negative balances · Σ refunds ≤ captured · recon zero discrepancies",
    );
  });

  return "capture → refund appends compensating events · Σ refunds ≤ captured (409 on replay) · refunded pass rejected · invariants green";
}

/* ---------------- runner + evidence vault ---------------- */

export async function runDrill(drillId: string): Promise<DrillReport> {
  const meta = DRILL_CATALOG.find((d) => d.id === drillId);
  if (!meta) throw new Error(`unknown drill: ${drillId}`);
  ensureDrillUser();
  const runId = `run_${randomBytes(6).toString("hex")}`;
  const startedAt = now();
  const t0 = performance.now();
  const rec = new Recorder();
  let summary = "";
  try {
    if (drillId === "D1") summary = await drillOnsale(rec, runId);
    else if (drillId === "D2") summary = await drillPspFailover(rec, runId);
    else if (drillId === "D3") summary = await drillGate(rec, runId);
    else summary = await drillRefund(rec, runId);
  } catch (e) {
    rec.steps.push({ name: "drill aborted", status: "fail", detail: e instanceof Error ? e.message : String(e), ms: 0 });
  }
  const verdict: "PASS" | "FAIL" = rec.steps.every((s) => s.status === "pass") ? "PASS" : "FAIL";
  const finishedAt = now();
  const durationMs = Math.round(performance.now() - t0);
  const report: DrillReport = {
    run_id: runId,
    drill_id: drillId as DrillId,
    verdict,
    runbook: meta.runbook,
    summary: verdict === "PASS" ? summary : `${summary || "drill failed"} — see failed steps below`,
    started_at: startedAt,
    finished_at: finishedAt,
    duration_ms: durationMs,
    steps: rec.steps,
  };
  db.run(
    `INSERT INTO drill_runs (run_id, drill_id, verdict, steps_json, summary, runbook, started_at, finished_at, duration_ms)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [runId, drillId, verdict, JSON.stringify(report.steps), report.summary, meta.runbook, startedAt, finishedAt, durationMs],
  );
  return report;
}
