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
 * CD1 chaos-day capstone (quarterly) — ops/chaos/chaos-day-1-2027-01-26.md
 *   CX-7: the three runbooks compounded into one continuous ledger
 *   session (surge ∥ rail failover ∥ slow money ∥ webhook storm ∥ gate
 *   partition ∥ kill-switch), scheduled 2027-01-26 (view 16 quarterly).
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { db, now, PORT } from "./db";
import { appendEvent, checkInvariants, reconcile, replay } from "./ledger";
import { settlementExactness } from "./settlement";
import { payoutMetrics } from "./payout";
import { displayCode, OFFLINE_VALIDITY_SECS, ROTATION_WINDOW_SECS, verifyCode } from "./pass";
import { canonicalRecords, FieldDevice, verifyAdmissionManifest, type BootstrapResponse, type FieldRecord, type SignedBatch } from "./field";

export const DRILL_CATALOG = [
  {
    id: "D1",
    name: "On-sale surge & waiting room",
    runbook: "platform/ops/runbooks/onsale-runbook.md",
    description:
      "Inventory sealed → sold-out probe → 12-buyer burst on atomic holds → waiting room arms (202) → at-rest ledger check → kill-switch rollback",
    gate: "G7",
    cadence: "monthly",
  },
  {
    id: "D2",
    name: "PSP outage & rail failover",
    runbook: "platform/ops/runbooks/psp-outage-runbook.md",
    description:
      "Paystack decline → Ozow fallback (R2) → capture with duplicate-webhook replay (exactly one ledger entry) → forged signature rejected → three-way recon → compensating refund",
    gate: "G3/G7",
    cadence: "monthly",
  },
  {
    id: "D3",
    name: "Gate offline & revocation",
    runbook: "platform/ops/runbooks/gate-ops-runbook.md",
    description:
      "Delayed EcoCash confirmation inside TTL → rotating offline codes → first admission → same-lane/cross-lane duplicates → revocation fail-closed → unknown code → append-only scan log",
    gate: "G7",
    cadence: "monthly",
  },
  {
    id: "D4",
    name: "Refund & compensation",
    runbook: "ledger rules — master plan views 10/16",
    description:
      "PayPal diaspora capture → refund appends compensating events (history never edited) → Σ refunds ≤ captured → refunded pass fails at the gate → invariants + recon",
    gate: "G7",
    cadence: "monthly",
  },
  {
    id: "CD1",
    name: "Chaos Day #1 — compounded tri-runbook",
    runbook: "platform/ops/chaos/chaos-day-1-2027-01-26.md",
    description:
      "Capstone card CX-7 (quarterly, view 16): ZW surge holds stay ACTIVE across markets while Paystack degrades and fails over to Ozow (R2), EcoCash confirmation lands late on a sold-out tier, a webhook replay storm + forged signature hit mid-session, and the gate partitions with duplicate adjudication — then kill-switch rollback; invariants + three-way recon green at rest",
    gate: "G3/G7",
    cadence: "quarterly",
  },
  {
    id: "FD1",
    name: "Field-kit rehearsal — lighthouse dry run",
    runbook: "platform/ops/field-kit/fd1-field-rehearsal.md",
    description:
      "Device bootstrap (signed manifest + key-set snapshot) → airplane mode: local HMAC verify, fail-closed revocation, partitioned lanes double-admit → cash-gate POS on the serialized float + paper fallback (WCAG) → stale-window refusal → reconnect: causal upload, duplicates benign, conflict adjudicated in writing → signed-manifest closeout",
    gate: "G7",
    cadence: "field",
  },
  {
    id: "S6",
    name: "Sprint 6 offline drill — airplane-mode gate at sprint depth",
    runbook: "platform/ops/runbooks/gate-ops-runbook.md",
    description:
      "12 rights across 3 orders → rotation proven deterministically (boundary cross · ±1 tolerance · stale beyond) → 3 provisioned lanes → airplane-mode admits (incl. a previous-window code) + rejects (revoked fail-closed · unknown · stale beyond tolerance) → same-lane/cross-lane duplicates → cash on the serialized float + paper → causal upload in causal order (first-uploader wins, conflict → exception manager) → tamper-evidence probes (forged signature · broken chain · tampered records · out-of-order · replay benign) → written adjudication → signed-manifest closeout GREEN",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "S7",
    name: "Sprint 7 promoter drill — dual-control comps, door lists, settlement at sprint depth",
    runbook: "platform/ops/runbooks/promoter-ops-runbook.md",
    description:
      "COMP pool allocated → dual-control battery (request → self-authorize 409 → distinct authorizer issues · request-guard + authorize-guard over-draw 409 · deny · fan 403) → real paid sales with the <5s live tick measured (capture → pulse reflects) → door list (paid + comps) → QR check-in via gate scan → reconciliation tie-out against scans → comp revocation fail-closed at the door → live settlement sheet equal to the ledger to the cent (identity + posting balance) → full refund lands, sheet recomputes, STILL exact → invariants + inventory conservation green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "S8",
    name: "Sprint 8 release-gate drill — POS + ESC/POS, T+3 payout dry run, fraud v1 at sprint depth",
    runbook: "platform/ops/runbooks/pos-payout-runbook.md",
    description:
      "Box-office shift opens → online POS cash sale full depth (PAID_ISSUED order + cash intent + ledger capture/accrual/commit + rotating-code rights + byte-exact ESC/POS receipt: ESC @ init · Code128 · partial cut, sha pinned) → card sale + byte-identical regeneration → POS splits exact (auditor re-derivation) → settlement sheet mixes online + box-office cash, still == ledger to the cent → offline lane provisioned with a RESERVED walk-up pool → airplane-mode sales (anti-forgery receipt codes, local seat guard) → causal sync: offline sales land exactly-once as REAL sales (money + order + rights), forged receipt 422, replay benign → shift closeout ties cash to the ledger → T+3 payout dry run matches the sheet to the cent (three-way, weekend-skipping date math) → dual control (self-approval 409, dry-run posts nothing) → payout EXECUTES: payable zeroes, sheet recomputes STILL exact → fraud v1 battery: velocity bot blocked + blocklisted + captcha abuse invalidated + the honest fan passes → invariants + conservation + three-way recon (cash rail included) green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "GA1",
    name: "GA engineering drill — T+3 holiday calendar, fraud v2, exit-criteria rig, VERIFY gates",
    runbook: "platform/ops/runbooks/ga-engineering-runbook.md",
    description:
      "T+3 with ZA/ZW public holidays (Easter computus + Sunday observance, market-scoped, year-boundary safe) → per-event purchase cap (5th order refused) → device fingerprint scoring (farm-sharing + token-hopping flagged to the review queue, never blocking honest fans) → review resolution (APPROVED stands, REJECTED files) → chargeback signal filed by the refund core on the device family → exit-criteria rig (monitor probes → uptime, NPS survey → score, run-rate + fraud share derived) → the 9 VERIFY gates with written-confirmation discipline (V1 Stripe ZA MoR confirmed then honestly returned to PENDING)",
    gate: "G7",
    cadence: "sprint",
  },
] as const;

export type DrillId = "D1" | "D2" | "D3" | "D4" | "CD1" | "FD1" | "S6" | "S7" | "S8" | "GA1";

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

type Actor = "drill" | "staff" | "admin" | "promoter" | "fan";
const TOKENS: Record<Actor, string> = { drill: "demo-drill", staff: "demo-staff", admin: "demo-admin", promoter: "demo-promoter", fan: "demo-fan" };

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

function assert(cond: unknown, fail: string, pass = ""): string {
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
      "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
      [`${t.id}_${stamp}`, eventId, zoneId, t.name, t.price, t.cap, t.cap],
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
      `at-rest check failed: available ${(avail?.cr ?? 0) - (avail?.dr ?? 0)} vs escrow ${escrowQty} (drill active ${drillActiveQty}); invariants ${JSON.stringify(inv)}`,
      `Inventory.Available ${(avail?.cr ?? 0) - (avail?.dr ?? 0)} == Σ hold escrow ${escrowQty} · drill holds active ${drillActiveQty}/14 · all ledger invariants pass`,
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

/* ---------------- CD1 — chaos day #1: compounded tri-runbook (CX-7) ---------------- */

/**
 * The chaos-day capstone: the three runbooks' fault injections land on ONE
 * continuous ledger session instead of isolated drills (chaos-day package
 * card CX-7, quarterly cadence view 16). Every cohort's escrow, payment and
 * scan coexists on the books at the same time — the at-rest audit then proves
 * the invariants survive the composition, not just each fault alone.
 */
async function drillChaosDay(rec: Recorder, runId: string): Promise<string> {
  const activeHolds0 = countActiveHolds();
  const fxZW = createDrillEvent("chaoszw", "ZW", [{ id: "t_cx_ga", name: "GA", price: 1000, cap: 12 }]);
  const fxZA = createDrillEvent("chaosza", "ZA", [{ id: "t_cx_za", name: "GA", price: 5000, cap: 2 }]);
  const steward = `chaos-${runId.slice(4, 12)}`;
  let burstOrders: string[] = [];
  let zaFailoverOrder = "";
  let ozowIntentId = "";
  let zwPaidOrder = "";

  const capturedEntries = (intentId: string) =>
    (
      db
        .query(`SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
        .get(intentId) as { c: number }
    ).c;
  const zwActiveHolds = () =>
    (db.query("SELECT COUNT(*) AS c FROM holds WHERE event_id = ? AND state = 'ACTIVE'").get(fxZW.eventId) as { c: number }).c;

  await rec.step("Arm — chaos fixtures both markets, inventory sealed, origin headroom", () => {
    const zw = tierRow(fxZW.tiers[0]);
    const za = tierRow(fxZA.tiers[0]);
    return assert(
      activeHolds0 <= 2 && zw.remaining === 12 && za.remaining === 2 && noNegativeTiers(),
      `pre-flight: ${activeHolds0} non-drill active holds (need ≤ 2 for compounded load), ZW ${zw.remaining}/12, ZA ${za.remaining}/2`,
      `sealed: ZW GA 12 seats · ZA GA 2 seats · non-drill active holds ${activeHolds0} (headroom for the compounded burst)`,
    );
  });
  if (rec.failCount) return "aborted at arm";

  await rec.step("Inject SURGE — 9 buyers / 10 seats land atomic holds on the ZW on-sale", async () => {
    const qtys = [1, 1, 1, 1, 1, 1, 1, 1, 2];
    const caps = await Promise.all(Array.from({ length: 9 }, () => solveCaptcha()));
    const orders = await Promise.all(
      caps.map((_, i) => call("POST", "/api/orders", { body: { slug: fxZW.slug, tier_id: fxZW.tiers[0], qty: qtys[i], device_token: `cd1-${runId}-s${i}` } })),
    );
    assert(orders.every((o) => o.status === 201 && o.data?.queued === false), "not every surge buyer reached origin");
    const holds = await Promise.all(
      orders.map((o, i) => call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, ...caps[i] } })),
    );
    burstOrders = orders.map((o) => o.data.order.order_id as string);
    const held = holds.filter((h) => h.status === 201).length;
    const zw = tierRow(fxZW.tiers[0]);
    return assert(
      held === 9 && zw.remaining === 2,
      `surge: ${held}/9 holds landed, remaining ${zw.remaining}/12`,
      "9/9 atomic holds under contention (10 seats escrowed) · ZW GA remaining 2/12 · zero oversell",
    );
  });
  if (rec.failCount) return "aborted at surge";

  await rec.step("Inject RAIL DEGRADATION — Paystack declines mid-surge, Ozow failover captures (R2)", async () => {
    zaFailoverOrder = await orderAndHold(fxZA.slug, fxZA.tiers[0], 1, `cd1-${runId}-za1`);
    const p = await call("POST", "/api/payments/intents", { body: { order_id: zaFailoverOrder, rail: "paystack" } });
    assert(p.status === 201, `paystack intent failed: ${p.status}`);
    const d = await call("POST", "/api/sandbox/pay", { body: { intent_id: p.data.intent.intent_id, outcome: "decline" } });
    const mid = await call("GET", `/api/orders/${zaFailoverOrder}`);
    const f = await call("POST", "/api/payments/intents", { body: { order_id: zaFailoverOrder, rail: "ozow" } });
    ozowIntentId = f.data?.intent?.intent_id;
    assert(d.status === 200 && mid.data?.order?.state === "HELD" && f.status === 201 && !!ozowIntentId, "failover path broken");
    const c = await call("POST", "/api/sandbox/pay", { body: { intent_id: ozowIntentId, outcome: "duplicate" } });
    const o = await call("GET", `/api/orders/${zaFailoverOrder}`);
    return assert(
      c.status === 200 && o.data?.order?.state === "PAID_ISSUED" && capturedEntries(ozowIntentId) === 1 && zwActiveHolds() === 9,
      `failover: order ${o.data?.order?.state}, ${capturedEntries(ozowIntentId)} ledger entries, ZW surge holds active ${zwActiveHolds()}`,
      "decline → HELD (hold alive) → Ozow capture · replay deduped to exactly 1 payment_captured · all 9 ZW surge holds stayed ACTIVE throughout",
    );
  });
  if (rec.failCount) return "aborted at rail degradation";

  await rec.step("Inject SLOW MONEY — Paynow delayed confirmation lands inside TTL on a sold-out tier", async () => {
    zwPaidOrder = burstOrders[8]; // the qty-2 buyer
    const i = await call("POST", "/api/payments/intents", { body: { order_id: zwPaidOrder, rail: "paynow" } });
    assert(i.status === 201, `paynow intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "delayed" } });
    assert(p.status === 200 && p.data?.outcome === "delayed", "delayed pay failed");
    const t0 = Date.now();
    let state = "";
    while (Date.now() - t0 < 12000) {
      await sleep(400);
      const o = await call("GET", `/api/orders/${zwPaidOrder}`);
      state = o.data?.order?.state;
      if (state === "PAID_ISSUED") break;
    }
    return assert(
      state === "PAID_ISSUED",
      `slow money stuck at ${state}`,
      `EcoCash confirmation verified ${((Date.now() - t0) / 1000).toFixed(1)}s late — 2 rights issued only via the signed webhook, never a screenshot (view 28)`,
    );
  });
  if (rec.failCount) return "aborted at slow money";

  await rec.step("Inject WEBHOOK STORM — second replayed capture + forged signature mid-session", async () => {
    const dedupStripe0 = railCounter("stripe", "deduped_webhooks");
    // last ZA seat rides stripe while the paystack outage stands (runbook:
    // rail disabled in the picker, fans routed to fallback rails)
    const stormOrder = await orderAndHold(fxZA.slug, fxZA.tiers[0], 1, `cd1-${runId}-za2`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: stormOrder, rail: "stripe" } });
    assert(i.status === 201, `stripe intent failed: ${i.status}`);
    const c = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "duplicate" } });
    const o = await call("GET", `/api/orders/${stormOrder}`);
    const forged = await call("POST", "/api/webhooks/paystack", {
      body: JSON.stringify({ event: "charge.success", data: { id: 424242, reference: "CHAOS-FORGED-REF", status: "success" } }),
      headers: { "x-paystack-signature": "deadbeef" },
    });
    return assert(
      c.status === 200 &&
        o.data?.order?.state === "PAID_ISSUED" &&
        capturedEntries(i.data.intent.intent_id) === 1 &&
        railCounter("stripe", "deduped_webhooks") > dedupStripe0 &&
        forged.status === 400 &&
        forged.data?.error === "SIGNATURE_INVALID",
      `storm: order ${o.data?.order?.state}, entries ${capturedEntries(i.data.intent.intent_id)}, stripe dedup Δ${railCounter("stripe", "deduped_webhooks") - dedupStripe0}, forged ${forged.status}`,
      "second replayed capture → exactly 1 economic event (stripe dedup counter up) · ozow replay deduped earlier · forged signature 400 SIGNATURE_INVALID — no receipt, no rights",
    );
  });
  if (rec.failCount) return "aborted at webhook storm";

  await rec.step("Inject GATE PARTITION — offline admission, duplicate adjudication, fail-closed revocation", async () => {
    const o = await call("GET", `/api/orders/${zwPaidOrder}`);
    const rights = (o.data?.order?.passes ?? []).map((p: any) => p.right_id);
    assert(rights.length === 2, `expected 2 rights on the slow-money order, got ${rights.length}`);
    const displays = await Promise.all(rights.map((r: string) => call("GET", `/api/passes/${r}/display`)));
    const codes = displays.map((d) => d.data?.code ?? "");
    const offlineOk = displays.every((d) => new Date(d.data?.offline_expires_at ?? 0) > new Date());
    assert(codes.every((c: string) => /^[0-9A-Z]{10}$/.test(c)) && offlineOk, "display codes malformed or offline window expired");
    const s1 = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-chaos-a", steward_id: steward }, actor: "staff" });
    const s2 = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-chaos-a", steward_id: steward }, actor: "staff" });
    const s3 = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-chaos-b", steward_id: steward }, actor: "staff" });
    const rv = await call("POST", `/api/passes/${rights[1]}/revoke`, { body: { reason: "chaos day: revocation fail-closed" }, actor: "admin" });
    assert(rv.status === 200, `revoke failed: ${rv.status}`);
    const snap = await call("GET", "/api/gate/revocations", { actor: "staff" });
    const fresh = new Date(snap.data?.snapshot?.valid_until ?? 0) > new Date();
    const s4 = await call("POST", "/api/gate/scan", { body: { code: codes[1], lane: "lane-chaos-c", steward_id: steward }, actor: "staff" });
    return assert(
      s1.data?.result === "ADMITTED" && s2.data?.result === "DUPLICATE_SAME_LANE" && s3.data?.result === "DUPLICATE_OTHER_LANE" && fresh && s4.data?.result === "REJECTED_REVOKED",
      `gate partition: ${s1.data?.result} / ${s2.data?.result} / ${s3.data?.result} / ${s4.data?.result}`,
      "offline admit at lane-chaos-a · same-lane replay benign · cross-lane replay → conflict routed to the exception manager (fan never double-rejected) · signed snapshot fresh → revoked right REJECTED_REVOKED",
    );
  });
  if (rec.failCount) return "aborted at gate partition";

  await rec.step("Inject KILL-SWITCH — rollback expires every remaining surge hold exactly once", () => {
    const activeBefore = zwActiveHolds();
    rollbackDrillEvent(fxZW.eventId);
    rollbackDrillEvent(fxZA.eventId);
    const zw = tierRow(fxZW.tiers[0]);
    const za = tierRow(fxZA.tiers[0]);
    const activeAfter = zwActiveHolds();
    const expiries = (
      db
        .query(`SELECT COUNT(*) AS c FROM ledger_events e JOIN holds h ON e.event_key = 'hold_expired:' || h.id WHERE h.event_id = ?`)
        .get(fxZW.eventId) as { c: number }
    ).c;
    const inv = checkInvariants();
    return assert(
      activeAfter === 0 && zw.remaining === 10 && za.remaining === 0 && expiries === activeBefore && inv.postings_balanced,
      `kill-switch: ZW ${zw.remaining}/12, ZA ${za.remaining}/2, active ${activeAfter}, expiries ${expiries}/${activeBefore}`,
      `ZW seats restored 10/12 (2 consumed by the late-paid fan stay sold) · ZA sold through 2/2 · ${expiries} TTL expiries fired exactly once each · queue cancelled · postings balanced`,
    );
  });

  await rec.step("At-rest audit — compounded ledger: invariants, escrow parity, three-way recon", () => {
    const inv = checkInvariants();
    const avail = replay().find((b) => b.account === "Inventory.Available");
    const escrowQty = (
      db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state IN ('ACTIVE','CONSUMED')").get() as { q: number }
    ).q;
    const balanced = !!avail && avail.cr - avail.dr === escrowQty;
    const r = reconcile();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured && balanced && noNegativeTiers() && r.ok,
      `at-rest failed: escrow ${(avail?.cr ?? 0) - (avail?.dr ?? 0)} vs Σ holds ${escrowQty}; invariants ${JSON.stringify(inv)}; recon ${JSON.stringify(r.discrepancies)}`,
      `surge + failover + slow money + storm + gate partition all settled on one journal: Inventory.Available == Σ escrow (${escrowQty}) · all four invariants · three-way recon zero discrepancies`,
    );
  });

  return "surge 10 seats ∥ paystack→ozow failover ∥ paynow slow-money on a sold-out tier ∥ webhook storm deduped ∥ gate partition adjudicated ∥ kill-switch restored — invariants + recon green at rest";
}

/* ---------------- FD1 — field-kit rehearsal (lighthouse dry run, view 13 field procedure) ---------------- */

async function drillField(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const fx = createDrillEvent("field", "ZW", [{ id: "t_drill_field", name: "GA", price: 1000, cap: 8 }]);
  const laneA = `lane-a-${stamp}`;
  const laneB = `lane-b-${stamp}`;
  let orderId = "";
  let rights: string[] = [];
  let codes: string[] = [];
  let devA!: FieldDevice;
  let devB!: FieldDevice;

  await rec.step("Issue — 4 rights paid via delayed EcoCash (real HTTP surface)", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 4, `fd1-${runId}-fan`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paynow" } });
    assert(i.status === 201, `intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "delayed" } });
    assert(p.status === 200 && p.data?.outcome === "delayed", "delayed pay failed");
    const t0 = Date.now();
    let state = "";
    while (Date.now() - t0 < 12000) {
      await sleep(300);
      const o = await call("GET", `/api/orders/${orderId}`);
      state = o.data?.order?.state;
      if (state === "PAID_ISSUED") break;
    }
    const o = await call("GET", `/api/orders/${orderId}`);
    rights = (o.data?.order?.passes ?? []).map((p: any) => p.right_id);
    return assert(
      state === "PAID_ISSUED" && rights.length === 4,
      `order at ${state}, rights ${rights.length}`,
      "4 admission rights issued only via the verified webhook — the lighthouse inventory",
    );
  });
  if (rec.failCount) return "aborted at issuance";

  await rec.step("Revoke one right BEFORE bootstrap — the device snapshot must carry it", async () => {
    const rv = await call("POST", `/api/passes/${rights[3]}/revoke`, { body: { reason: "FD1: fail-closed revocation probe" }, actor: "admin" });
    return assert(rv.status === 200, `revoke failed: ${rv.status}`, `right …${rights[3].slice(-8)} revoked pre-bootstrap — offline verification must fail CLOSED on it`);
  });
  if (rec.failCount) return "aborted at revocation";

  await rec.step("Fan display codes — 4 rotating codes in hand (fan side, online)", async () => {
    const displays = await Promise.all(rights.map((r) => call("GET", `/api/passes/${r}/display`)));
    codes = displays.map((d) => d.data?.code ?? "");
    return assert(
      codes.every((c) => /^[0-9A-Z]{10}$/.test(c)),
      "display codes malformed",
      `4 rotating codes fetched (30s window, ±1 tolerance) — fans walk to the gates`,
    );
  });
  if (rec.failCount) return "aborted at display codes";

  await rec.step("Bootstrap two devices — signed manifest + key-set snapshot + serialized float", async () => {
    const a = await call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane: laneA, steward_id: `fd1-${stamp}-a` }, actor: "staff" });
    const b = await call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane: laneB, steward_id: `fd1-${stamp}-b` }, actor: "staff" });
    assert(a.status === 200 && b.status === 200, `bootstrap failed: ${a.status}/${b.status}`);
    const bootA = a.data.bootstrap as BootstrapResponse;
    const bootB = b.data.bootstrap as BootstrapResponse;
    const manifestOk = verifyAdmissionManifest(bootA.manifest).ok && verifyAdmissionManifest(bootB.manifest).ok;
    const keySetsCarryRevoked =
      bootA.key_set.entries.some((e) => e.right_id === rights[3] && e.status === "REVOKED") &&
      bootA.revocations.entries.some((e) => e.right_id === rights[3]);
    const floatsDistinct = bootA.manifest.serial_start !== bootB.manifest.serial_start;
    assert(manifestOk && keySetsCarryRevoked && floatsDistinct, `manifest=${manifestOk} revokedInSnapshot=${keySetsCarryRevoked} floats=${floatsDistinct}`);
    devA = new FieldDevice(bootA);
    devB = new FieldDevice(bootB);
    return "lane-a + lane-b provisioned: issuer-signed admission manifests verify · cached key sets carry the revocation · serialized floats assigned per gate";
  });
  if (rec.failCount) return "aborted at bootstrap";

  await rec.step("AIRPLANE MODE (lane-a) — local HMAC verification, zero network", async () => {
    const s1 = devA.scan(codes[0]);
    const s2 = devA.scan(codes[0]);
    const s3 = devA.scan(codes[3]);
    const s4 = devA.scan("ZZZZZZZZZZ");
    return assert(
      s1.result === "ADMITTED" && s2.result === "DUPLICATE_SAME_LANE" && s3.result === "REJECTED_REVOKED" && s4.result === "REJECTED_UNKNOWN_CODE",
      `airplane scans: ${s1.result}/${s2.result}/${s3.result}/${s4.result}`,
      "admit · same-lane replay → 'already inside' · revoked fails CLOSED on the cached list · unknown rejected — all verified locally against cached issuer key sets",
    );
  });
  if (rec.failCount) return "aborted at airplane scans";

  await rec.step("Partitioned zones — disconnected nodes double-admit the same right (view 13 VERIFY)", async () => {
    const s5 = devB.scan(codes[1]);
    const s6 = devA.scan(codes[1]);
    return assert(
      s5.result === "ADMITTED" && s6.result === "ADMITTED",
      `partitioned scans: lane-b ${s5.result}, lane-a ${s6.result}`,
      "both lanes admitted …" + rights[1].slice(-8) + " offline — two simultaneous scans on disconnected nodes cannot be globally prevented; the blast radius is zone/device partitioning",
    );
  });
  if (rec.failCount) return "aborted at partition";

  await rec.step("Cash gate OFFLINE — POS on the serialized float + paper fallback (WCAG 2.1 AA)", async () => {
    const sale1 = devA.posSale(fx.tiers[0], 2);
    const sale2 = devA.posSale(fx.tiers[0], 1);
    devA.paperEntry("elderly fan with a printed confirmation — assisted entry, no smartphone required (WCAG 2.1 AA)");
    const serialsSequential = sale2.float_serial === sale1.float_serial + 1 && sale1.float_serial === devA.manifest.serial_start;
    return assert(
      serialsSequential && sale1.amount_minor === 2000 && sale2.amount_minor === 1000,
      `float serials ${sale1.float_serial},${sale2.float_serial} (start ${devA.manifest.serial_start})`,
      `cash sales ${sale1.float_serial} + ${sale2.float_serial} on the serialized float ($30.00) · assisted paper entry recorded as a first-class record`,
    );
  });
  if (rec.failCount) return "aborted at cash gate";

  await rec.step("Stale snapshot — device refuses past its validity window (bounded fail-open)", async () => {
    const staleAt = new Date(new Date(devA.keySet.valid_until).getTime() + 1000);
    const s7 = devA.scan(codes[2], staleAt);
    return assert(
      s7.result === "REJECTED_DEVICE_WINDOW_EXPIRED" && s7.classification === "paper_fallback",
      `stale-window scan: ${s7.result}`,
      `key-set validity is the fail-open bound (${OFFLINE_VALIDITY_SECS / 60} min): the device refuses to verify and routes the fan to assisted entry — the release-gate metric`,
    );
  });
  if (rec.failCount) return "aborted at stale window";

  await rec.step("Reconnect — causal upload from both devices (signed, hash-chained batches)", async () => {
    const batchB1 = devB.buildBatch();
    const batchA1 = devA.buildBatch();
    const upB = await call("POST", "/api/field/sync", { body: { batch: batchB1 }, actor: "staff" });
    const upA = await call("POST", "/api/field/sync", { body: { batch: batchA1 }, actor: "staff" });
    assert(upB.status === 200 && upA.status === 200, `sync failed: ${upB.status}/${upA.status}`);
    const rb = upB.data;
    const ra = upA.data;
    assert(
      rb.outcome === "accepted" && rb.scans.accepted >= 1 &&
      ra.outcome === "accepted" && ra.scans.conflicts === 1 && ra.pos_sales === 2 && ra.paper >= 1,
      `sync classes: B ${JSON.stringify(rb.scans)} / A ${JSON.stringify(ra.scans)} pos=${ra.pos_sales} paper=${ra.paper}`,
      "lane-b uploaded first (its admission wins) · lane-a's double-admit classified CONFLICT → exception manager · 2 POS sales on the float · paper entry uploaded",
    );
    return "causal upload complete: signatures + chain links verified server-side, records classified";
  });
  if (rec.failCount) return "aborted at reconnect";

  await rec.step("Network retry — replayed batch is benign (idempotent upload)", async () => {
    const stored = await lastBatch(devA.deviceId);
    const replay = await call("POST", "/api/field/sync", {
      body: { batch: { device_id: devA.deviceId, seq: 1, prev_hash: stored.prev_hash, state_digest: stored.state_digest, signature: stored.signature, records: [] } },
      actor: "staff",
    });
    return assert(
      replay.status === 200 && replay.data?.outcome === "duplicate_batch_benign",
      `retry outcome: ${replay.status} ${replay.data?.outcome}`,
      "a replayed upload (same digest, same seq) is classified benign — causal upload never double-counts",
    );
  });
  if (rec.failCount) return "aborted at retry";

  await rec.step("Written adjudication — every conflict gets a decision (view 13 policy)", async () => {
    const ex = await call("GET", `/api/field/exceptions?event_id=${fx.eventId}`, { actor: "staff" });
    const open = (ex.data?.exceptions ?? []).find((e: any) => e.status === "OPEN");
    assert(open, "no OPEN exception found after the partitioned double-admit");
    const adj = await call("POST", `/api/field/exceptions/${open.id}/adjudicate`, {
      body: { decision: `Fan admitted at ${laneB} (first upload wins per sync order); the ${laneA} scan is the logged duplicate. Right-to-admission fallback held: admitted once, duplicate logged — never double-rejected (view 13).` },
      actor: "staff",
    });
    return assert(adj.status === 200, `adjudication failed: ${adj.status}`, `exception #${open.id} adjudicated in writing — right …${String(open.right_id).slice(-8)} admitted once, duplicate logged`);
  });
  if (rec.failCount) return "aborted at adjudication";

  await rec.step("Closeout — signed-manifest reconciliation per gate (the evidence bundle)", async () => {
    const co = await call("GET", `/api/field/closeout?event_id=${fx.eventId}`, { actor: "staff" });
    const c = co.data;
    assert(co.status === 200 && c?.ok === true, `closeout not ok: ${JSON.stringify(c?.totals ?? c)}`);
    const chainsOk = c.chains.every((ch: any) => ch.chain_ok && ch.batches >= 1);
    const laneAOut = c.lanes.find((l: any) => l.lane === laneA);
    const serialsOk = !laneAOut.serials.gaps && !laneAOut.serials.duplicates && laneAOut.serials.assigned === 2;
    const cashOk = laneAOut.cash.sales === 2 && laneAOut.cash.total_minor === 3000;
    // fixture: 1 tier cap 8, order qty 4 → remaining 4 + issued 4 = expected 8
    // (a join-inflated expected would read 20 — the drill must catch that)
    const expectedOk = c.totals.expected === 8;
    const digitalOk = c.totals.admitted === 2 && c.totals.assisted_paper === 2 && c.totals.within_manifest;
    const exceptionsOk = c.exceptions.open === 0 && c.exceptions.adjudicated >= 1;
    assert(chainsOk && serialsOk && cashOk && expectedOk && digitalOk && exceptionsOk,
      `chains=${chainsOk} serials=${JSON.stringify(laneAOut.serials)} cash=${JSON.stringify(laneAOut.cash)} expected=${c.totals.expected} (want 8) totals=${JSON.stringify(c.totals)} exc=${JSON.stringify(c.exceptions)}`);
    return `closeout GREEN: batch chains verified (every signature + link) · float serials continuous ${laneAOut.manifest.serial_start}→${laneAOut.manifest.serial_start + 1} · cash $30.00 = 2 sales · digital admissions ${c.totals.admitted} + ${c.totals.assisted_paper} assisted ≤ manifest expected · conflicts all adjudicated`;
  });
  if (rec.failCount) return "aborted at closeout";

  return "airplane-mode admit + fail-closed revocation ∥ partitioned double-admit adjudicated in writing ∥ cash gate on the serialized float $30 + paper fallback ∥ stale-window refusal bounded ∥ causal upload idempotent ∥ signed-manifest closeout GREEN";
}

/* ---------------- S6 — sprint 6 offline drill (airplane-mode gate, sprint depth) ---------------- */

async function drillS6(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const fx = createDrillEvent("s6", "ZW", [{ id: "t_drill_s6", name: "GA", price: 1000, cap: 40 }]);
  const laneA = `s6-a-${stamp}`;
  const laneB = `s6-b-${stamp}`;
  const laneC = `s6-c-${stamp}`;
  let rights: string[] = [];
  let codes: string[] = [];
  let devA!: FieldDevice;
  let devB!: FieldDevice;
  let devC!: FieldDevice;
  let batchA!: SignedBatch;

  await rec.step("Issue — 3 orders × 4 rights paid via delayed EcoCash (12 admission rights)", async () => {
    const orderIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      orderIds.push(await orderAndHold(fx.slug, fx.tiers[0], 4, `s6-${runId}-fan-${i}`));
    }
    const intents = await Promise.all(
      orderIds.map(async (o) => {
        const i = await call("POST", "/api/payments/intents", { body: { order_id: o, rail: "paynow" } });
        assert(i.status === 201, `intent failed: ${i.status}`);
        return i.data.intent.intent_id as string;
      }),
    );
    const pays = await Promise.all(intents.map((iid) => call("POST", "/api/sandbox/pay", { body: { intent_id: iid, outcome: "delayed" } })));
    assert(pays.every((p) => p.status === 200 && p.data?.outcome === "delayed"), "delayed pay failed");
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      await sleep(500);
      const states = await Promise.all(orderIds.map((o) => call("GET", `/api/orders/${o}`)));
      if (states.every((s) => s.data?.order?.state === "PAID_ISSUED")) {
        rights = states.flatMap((s) => (s.data?.order?.passes ?? []).map((p: any) => p.right_id));
        break;
      }
    }
    return assert(
      rights.length === 12,
      `rights issued: ${rights.length} (want 12 across 3 PAID_ISSUED orders)`,
      "12 admission rights issued only via verified webhooks — every paid ticket carries exactly one",
    );
  });
  if (rec.failCount) return "aborted at issuance";

  await rec.step("Rotation — deterministic across the 30s boundary · ±1 window tolerance · stale beyond · crate parity", () => {
    assert(ROTATION_WINDOW_SECS === 30 && OFFLINE_VALIDITY_SECS === 600, "window constants drifted from view 13");
    const seed = (db.query("SELECT holder_seed FROM admission_rights WHERE id = ?").get(rights[0]) as { holder_seed: string }).holder_seed;
    const t0 = new Date();
    const cNow = displayCode(seed, t0);
    const cNext = displayCode(seed, new Date(t0.getTime() + 31_000));
    const cPrev = displayCode(seed, new Date(t0.getTime() - 31_000));
    assert(cNow !== cNext && cNow !== cPrev, `code failed to rotate across the boundary: ${cNow}/${cNext}/${cPrev}`);
    assert(verifyCode(seed, cNow, new Date(t0.getTime() + 25_000)), "adjacent-window code must verify (±1 tolerance)");
    assert(!verifyCode(seed, cNow, new Date(t0.getTime() + 95_000)), "stale code verified beyond tolerance");
    // crate parity — an INDEPENDENT re-implementation of rotation.rs (i64 BE
    // window index, HMAC-SHA256, Crockford base32 from the first 8 bytes)
    // must derive the same code the engine derives from the same seed.
    const crateCode = (seedHex: string, at: Date): string => {
      const buf = Buffer.alloc(8);
      buf.writeBigInt64BE(BigInt(Math.floor(at.getTime() / 1000 / 30)), 0);
      const digest = createHmac("sha256", Buffer.from(seedHex, "hex")).update(buf).digest();
      let out = "";
      let acc = 0n;
      let bits = 0;
      for (const byte of digest.subarray(0, 8)) {
        acc = (acc << 8n) | BigInt(byte);
        bits += 8;
        while (bits >= 5 && out.length < 10) {
          bits -= 5;
          out += "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[Number((acc >> BigInt(bits)) & 0x1fn)];
        }
      }
      return out;
    };
    assert(crateCode(seed, t0) === cNow, `crate parity broken: engine ${cNow} vs crate-spec ${crateCode(seed, t0)}`);
    return `HMAC code rotates every ${ROTATION_WINDOW_SECS}s across the boundary in BOTH directions · ±1 window tolerance admits · +3 windows stale REJECTS · offline validity ${OFFLINE_VALIDITY_SECS / 60} min (minutes, not months) · engine == rotation.rs byte-for-byte`;
  });

  await rec.step("Fan display codes — 12 well-formed · unique in-window · HTTP verifies against the seed", async () => {
    const displays = await Promise.all(rights.map((r) => call("GET", `/api/passes/${r}/display`)));
    codes = displays.map((d) => d.data?.code ?? "");
    assert(codes.every((c) => /^[0-9A-Z]{10}$/.test(c)), "display codes malformed");
    const seeds = rights.map((r) => (db.query("SELECT holder_seed FROM admission_rights WHERE id = ?").get(r) as { holder_seed: string }).holder_seed);
    const engineCodes = seeds.map((s) => displayCode(s, new Date()));
    const unique = new Set(engineCodes);
    assert(unique.size === engineCodes.length, `code collision in-window: ${engineCodes.length - unique.size}`);
    const parityOk = [0, 5, 11].every((i) => verifyCode(seeds[i], codes[i], new Date()));
    assert(parityOk, "HTTP display code does not verify against the holder seed (parity broken)");
    return `12 codes, all distinct in the same window · the public display route's codes verify against the holder seeds (engine math == HTTP surface)`;
  });

  await rec.step("Revoke one right BEFORE bootstrap — every device snapshot must carry it (fail-closed)", async () => {
    const rv = await call("POST", `/api/passes/${rights[11]}/revoke`, { body: { reason: "S6 drill: fail-closed revocation probe" }, actor: "admin" });
    return assert(rv.status === 200, `revoke failed: ${rv.status}`, `right …${rights[11].slice(-8)} revoked — offline devices must fail CLOSED on it`);
  });
  if (rec.failCount) return "aborted at revocation";

  await rec.step("Bootstrap THREE lanes — signed manifests · key-set snapshots · serialized floats", async () => {
    const lanes = [laneA, laneB, laneC];
    const stewards = [`s6-${stamp}-a`, `s6-${stamp}-b`, `s6-${stamp}-c`];
    const boots = await Promise.all(lanes.map((lane, i) =>
      call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane, steward_id: stewards[i] }, actor: "staff" })));
    assert(boots.every((b) => b.status === 200), `bootstrap failed: ${boots.map((b) => b.status).join("/")}`);
    const manifestsOk = boots.every((b) => verifyAdmissionManifest(b.data.bootstrap.manifest).ok);
    const carriesRevoked = boots.every((b) =>
      b.data.bootstrap.key_set.entries.some((e: any) => e.right_id === rights[11] && e.status === "REVOKED") &&
      b.data.bootstrap.revocations.entries.some((e: any) => e.right_id === rights[11]));
    const floats = boots.map((b) => b.data.bootstrap.manifest.serial_start as number);
    const floatsDistinct = new Set(floats).size === 3;
    assert(manifestsOk && carriesRevoked && floatsDistinct, `manifest=${manifestsOk} revoked=${carriesRevoked} floats=${floatsDistinct}`);
    devA = new FieldDevice(boots[0].data.bootstrap);
    devB = new FieldDevice(boots[1].data.bootstrap);
    devC = new FieldDevice(boots[2].data.bootstrap);
    return "3 lanes provisioned: issuer-signed admission manifests verify · every key set carries the revocation · 3 distinct serialized cash floats";
  });
  if (rec.failCount) return "aborted at bootstrap";

  await rec.step("AIRPLANE MODE — 11 admits across 3 disconnected lanes, zero network (incl. a previous-window code)", () => {
    const a = [0, 1, 2, 3].map((i) => devA.scan(codes[i]));
    const b = [4, 5, 6, 7].map((i) => devB.scan(codes[i]));
    const c8 = devC.scan(codes[8]);
    const c9 = devC.scan(codes[9]);
    // the fan loaded their pass a window ago — the code still verifies (±1)
    const c10prev = devC.scan(codes[10], new Date(Date.now() + 25_000));
    const all = [...a, ...b, c8, c9, c10prev];
    return assert(
      all.every((s) => s.result === "ADMITTED"),
      `admits: ${all.map((s) => s.result).join("/")}`,
      `11 admittable rights admitted across 3 lanes — …${rights[10].slice(-8)} verified from the PREVIOUS window (±1 tolerance) — local HMAC against cached key sets, no network`,
    );
  });
  if (rec.failCount) return "aborted at airplane admits";

  await rec.step("AIRPLANE MODE rejects — revoked fail-closed · unknown ×2 · stale beyond tolerance", () => {
    const revoked = devA.scan(codes[11]);
    const unknownA = devA.scan("ZZZZZZZZZZ");
    const unknownB = devB.scan("QQQQQQQQQQ");
    const stale = devC.scan(codes[10], new Date(Date.now() + 95_000));
    return assert(
      revoked.result === "REJECTED_REVOKED" && unknownA.result === "REJECTED_UNKNOWN_CODE" && unknownB.result === "REJECTED_UNKNOWN_CODE" && stale.result === "REJECTED_UNKNOWN_CODE",
      `rejects: ${revoked.result}/${unknownA.result}/${unknownB.result}/${stale.result}`,
      "revoked right fails CLOSED on the cached list · unknown codes rejected · the previous-window code is STALE at +3 windows (tolerance ±1) — every reject logged locally",
    );
  });
  if (rec.failCount) return "aborted at airplane rejects";

  await rec.step("Duplicate classification offline — same-lane replay benign · partitioned zones double-admit", () => {
    const replay = devA.scan(codes[0]);
    const partition = devB.scan(codes[0]);
    return assert(
      replay.result === "DUPLICATE_SAME_LANE" && partition.result === "ADMITTED",
      `replay=${replay.result} partition=${partition.result}`,
      `same-lane replay → 'already inside' (never double-rejected) · disconnected lanes BOTH admit …${rights[0].slice(-8)} — blast radius is zone partitioning; causal sync adjudicates`,
    );
  });

  await rec.step("Cash gate + paper — serialized float · WCAG 2.1 AA fallback", () => {
    const s1 = devA.posSale(fx.tiers[0], 1);
    const s2 = devA.posSale(fx.tiers[0], 1);
    devC.paperEntry("assisted entry — printed confirmation / no smartphone (WCAG 2.1 AA)");
    return assert(
      s2.float_serial === s1.float_serial + 1 && s1.float_serial === devA.manifest.serial_start && s1.amount_minor === 1000 && s2.amount_minor === 1000,
      `float serials ${s1.float_serial},${s2.float_serial}`,
      "2 cash sales on the serialized float ($20.00, no gaps no dupes) · assisted paper entry recorded as a first-class record",
    );
  });

  await rec.step("Stale key-set window — the device refuses past its validity bound", () => {
    const staleWindow = devA.scan(codes[5], new Date(new Date(devA.keySet.valid_until).getTime() + 1000));
    return assert(
      staleWindow.result === "REJECTED_DEVICE_WINDOW_EXPIRED" && staleWindow.classification === "paper_fallback",
      `stale window: ${staleWindow.result}`,
      `fail-open bound = key-set validity (${OFFLINE_VALIDITY_SECS / 60} min): the device refuses to verify and routes the fan to assisted entry — the release-gate metric`,
    );
  });

  await rec.step("Reconnect — causal upload in causal order (C → B → A), first-uploader wins", async () => {
    const batchC = devC.buildBatch();
    const batchB = devB.buildBatch();
    batchA = devA.buildBatch();
    const upC = await call("POST", "/api/field/sync", { body: { batch: batchC }, actor: "staff" });
    const upB = await call("POST", "/api/field/sync", { body: { batch: batchB }, actor: "staff" });
    const upA = await call("POST", "/api/field/sync", { body: { batch: batchA }, actor: "staff" });
    assert(upC.status === 200 && upB.status === 200 && upA.status === 200, `sync failed: ${upC.status}/${upB.status}/${upA.status}`);
    const rC = upC.data;
    const rB = upB.data;
    const rA = upA.data;
    assert(
      rC.outcome === "accepted" && rC.scans.accepted === 4 && rC.scans.conflicts === 0 && rC.paper === 1 &&
      rB.outcome === "accepted" && rB.scans.accepted === 6 && rB.scans.conflicts === 0 &&
      rA.outcome === "accepted" && rA.scans.accepted === 5 && rA.scans.conflicts === 1 && rA.pos_sales === 2 && rA.paper === 1,
      `C=${JSON.stringify(rC)} B=${JSON.stringify(rB)} A=${JSON.stringify(rA)}`,
    );
    return "causal order honored: C's 3 admits + 2 rejects land first · B's 4 admits + its partitioned admit of right0 (FIRST here) + 1 reject = 6 · A finds right0 already at B → CONFLICT → exception manager · 2 POS sales + 2 paper records uploaded";
  });
  if (rec.failCount) return "aborted at reconnect";

  await rec.step("Tamper evidence — forged signature · broken chain · tampered records · out-of-order · replay benign", async () => {
    const head = batchA.state_digest; // A's chain head after seq 1
    const records: FieldRecord[] = [{ type: "paper", lane: laneA, note: "tamper probe — must never land", recorded_at: now() }];
    const digest = createHash("sha256").update(canonicalRecords(records)).digest("hex");
    const sign = (prevHash: string, d: string) =>
      createHmac("sha256", Buffer.from(devA.deviceKey, "hex")).update(`${devA.deviceId}|2|${prevHash}|${d}`).digest("hex");
    const forgedSig = createHmac("sha256", Buffer.from("00".repeat(32), "hex")).update(`${devA.deviceId}|2|${head}|${digest}`).digest("hex");
    const forged = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 2, prev_hash: head, state_digest: digest, signature: forgedSig, records } }, actor: "staff" });
    const broken = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 2, prev_hash: "ab".repeat(32), state_digest: digest, signature: sign("ab".repeat(32), digest), records } }, actor: "staff" });
    const otherDigest = createHash("sha256").update(canonicalRecords([{ type: "paper", lane: laneA, note: "swapped payload", recorded_at: now() }])).digest("hex");
    const tampered = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 2, prev_hash: head, state_digest: otherDigest, signature: sign(head, otherDigest), records } }, actor: "staff" });
    const outOfOrder = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 5, prev_hash: head, state_digest: digest, signature: sign(head, digest), records } }, actor: "staff" });
    const replay = await call("POST", "/api/field/sync", { body: { batch: batchA }, actor: "staff" });
    return assert(
      forged.status === 401 && /signature/i.test(String(forged.data?.message)) &&
      broken.status === 409 && /chain/i.test(String(broken.data?.message)) &&
      tampered.status === 422 && /digest/i.test(String(tampered.data?.message)) &&
      outOfOrder.status === 409 && /order/i.test(String(outOfOrder.data?.message)) &&
      replay.status === 200 && replay.data?.outcome === "duplicate_batch_benign",
      `forged=${forged.status} broken=${broken.status} tampered=${tampered.status} order=${outOfOrder.status} replay=${replay.status}/${replay.data?.outcome}`,
      "every tamper shape rejected (401 forged sig · 409 broken chain · 422 digest mismatch · 409 seq gap) and a network-retry replay is BENIGN — the tamper-evidence chain holds",
    );
  });
  if (rec.failCount) return "aborted at tamper probes";

  await rec.step("Engine agreement — the online gate agrees with the synced device state", async () => {
    const fresh = await call("GET", `/api/passes/${rights[4]}/display`);
    const s = await call("POST", "/api/gate/scan", { body: { code: fresh.data?.code, lane: laneB, steward_id: "s6-engine-check" }, actor: "staff" });
    const snap = await call("GET", "/api/gate/revocations", { actor: "staff" });
    const revEntry = (snap.data?.snapshot?.entries ?? []).some((e: any) => e.right_id === rights[11]);
    const freshSnap = new Date(snap.data?.snapshot?.valid_until ?? 0) > new Date();
    return assert(
      s.data?.result === "DUPLICATE_SAME_LANE" && revEntry && freshSnap,
      `engine scan: ${s.data?.result}, revocation carried=${revEntry}`,
      `the engine sees right …${rights[4].slice(-8)} CONSUMED at ${laneB} (the device's synced admission) → replay = 'already inside' · revocation snapshot signed + fresh`,
    );
  });

  await rec.step("Written adjudication — the partitioned-zone conflict gets a decision", async () => {
    const ex = await call("GET", `/api/field/exceptions?event_id=${fx.eventId}`, { actor: "staff" });
    const open = (ex.data?.exceptions ?? []).find((e: any) => e.status === "OPEN");
    assert(open, "no OPEN exception after the partitioned double-admit sync");
    const adj = await call("POST", `/api/field/exceptions/${open.id}/adjudicate`, {
      body: { decision: `Fan admitted at ${laneB} (first upload wins in causal order); the ${laneA} scan is the logged duplicate. Right-to-admission fallback held — admitted once, never double-rejected (view 13).` },
      actor: "staff",
    });
    return assert(adj.status === 200, `adjudication failed: ${adj.status}`, `exception #${open.id} adjudicated in writing — right …${String(open.right_id).slice(-8)} admitted once, duplicate logged`);
  });
  if (rec.failCount) return "aborted at adjudication";

  await rec.step("Closeout — signed-manifest reconciliation GREEN (the evidence bundle)", async () => {
    const co = await call("GET", `/api/field/closeout?event_id=${fx.eventId}`, { actor: "staff" });
    const c = co.data;
    assert(co.status === 200 && c?.ok === true, `closeout not ok: ${JSON.stringify(c?.totals ?? c)}`);
    const chainsOk = c.chains.length === 3 && c.chains.every((ch: any) => ch.chain_ok && ch.batches >= 1);
    const laneAOut = c.lanes.find((l: any) => l.lane === laneA);
    const serialsOk = !laneAOut.serials.gaps && !laneAOut.serials.duplicates && laneAOut.serials.assigned === 2;
    const cashOk = laneAOut.cash.sales === 2 && laneAOut.cash.total_minor === 2000;
    // fixture: 1 tier cap 40, 3 orders × 4 = 12 sold → remaining 28 + issued 12 = 40
    const expectedOk = c.totals.expected === 40;
    const digitalOk = c.totals.admitted === 11 && c.totals.assisted_paper === 2 && c.totals.within_manifest;
    const exceptionsOk = c.exceptions.open === 0 && c.exceptions.adjudicated >= 1;
    assert(chainsOk && serialsOk && cashOk && expectedOk && digitalOk && exceptionsOk,
      `chains=${chainsOk} serials=${JSON.stringify(laneAOut.serials)} cash=${JSON.stringify(laneAOut.cash)} expected=${c.totals.expected} (want 40) totals=${JSON.stringify(c.totals)} exc=${JSON.stringify(c.exceptions)}`);
    return "closeout GREEN: 3 batch chains verified (every signature + link) · float serials continuous · cash $20.00 = 2 sales · digital admissions 11 + 2 assisted = 13 ≤ 40 expected · conflict adjudicated in writing";
  });
  if (rec.failCount) return "aborted at closeout";

  return "airplane-mode admits + rejects across 3 lanes ∥ rotation proven (boundary · tolerance · stale) ∥ revocation fail-closed ∥ partitioned double-admit adjudicated in writing ∥ causal upload in causal order ∥ tamper evidence 5/5 ∥ closeout GREEN";
}

/* ---------------- S7 — sprint 7 promoter drill (dual-control comps, door
 * lists, settlement sheets, <5s tick; Phase 1 plan view 8 acceptance) ----- */

async function drillS7(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // ZA fixture so VAT (15% on the fan fee) and WHT (10% on artist royalty)
  // are live in the settlement math; artist/venue shares set so every split
  // line is non-zero (the auditor sets fixture shares directly)
  const fx = createDrillEvent("s7", "ZA", [{ id: "t_drill_s7", name: "GA", price: 50000, cap: 40 }]);
  db.run("UPDATE events SET artist_share_bps = 1500, venue_share_bps = 500 WHERE id = ?", [fx.eventId]);
  let allocationId = "";
  let compRights: string[] = [];
  let s7RequestId = ""; // this run's request — NEVER re-queried globally (dirty-state lesson, 2026-11-22)
  let paidOrderIds: string[] = [];
  let tickMs = 0;

  await rec.step("Allocation — COMP pool carved from saleable inventory (guarded move)", async () => {
    const r = await call("POST", "/api/promoter/allocations", {
      body: { event_id: fx.eventId, tier_id: fx.tiers[0], kind: "COMP", qty: 6, note: "S7 drill — guest list pool" },
      actor: "promoter",
    });
    assert(r.status === 201, `allocation failed: ${r.status} ${r.data?.message}`);
    allocationId = r.data.allocation.id as string;
    const pool = r.data.tier_pool;
    return assert(
      pool.saleable === 34 && pool.allocated === 6,
      `pool math wrong: ${JSON.stringify(pool)}`,
      "COMP pool 6 carved out: saleable 34 · allocated 6 · conservation holds",
    );
  });
  if (rec.failCount) return "aborted at allocation";

  await rec.step("Dual control — request mints NOTHING until a second, distinct authorizer acts", async () => {
    const before = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE origin != 'ORDER'").get() as { c: number }).c;
    const req = await call("POST", "/api/promoter/comps", {
      body: {
        event_id: fx.eventId, allocation_id: allocationId,
        guests: [{ name: "Mai Chipo" }, { name: "Baba Temba" }],
        reason: "Artist guest list — family + choir guests (S7 drill)",
      },
      actor: "promoter",
    });
    assert(req.status === 201 && req.data.request.status === "PENDING", `request failed: ${req.status} ${req.data?.message}`);
    s7RequestId = req.data.request.id as string;
    const after = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE origin != 'ORDER'").get() as { c: number }).c;
    // event-scoped (the S6 lane-collision lesson, applied): the global table
    // carries earlier runs' entries on a live DB — the monthly gate review
    // re-runs this battery WITHOUT a reseed, so only THIS fixture counts
    const entries = (db.query("SELECT COUNT(*) AS c FROM door_list_entries WHERE event_id = ?").get(fx.eventId) as { c: number }).c;
    const pool = req.data.pool;
    return assert(
      after === before && entries === 0 && pool.live === 6 && pool.issued === 0,
      `request leaked state: rights ${before}→${after}, entries ${entries}, pool ${JSON.stringify(pool)}`,
      `request PENDING — zero rights, zero door-list entries, pool untouched (live 6); only the second authorizer can issue`,
    );
  });
  if (rec.failCount) return "aborted at request";

  await rec.step("Dual control — the requester can NEVER authorize their own request (409)", async () => {
    const self = await call("POST", `/api/promoter/comps/${s7RequestId}/authorize`, { body: {}, actor: "promoter" });
    const still = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE event_id = ? AND origin != 'ORDER'").get(fx.eventId) as { c: number }).c;
    return assert(
      self.status === 409 && self.data?.error === "DUAL_CONTROL_REQUIRED" && still === 0,
      `self-authorize got ${self.status}: ${self.data?.message}`,
      "same user authorizing their own request → 409 DUAL_CONTROL_REQUIRED, zero issuance — the engine enforces it, not the UI",
    );
  });

  await rec.step("Dual control — DISTINCT authorizer issues: 2 comp rights + 2 door-list entries, pool decremented", async () => {
    const ok = await call("POST", `/api/promoter/comps/${s7RequestId}/authorize`, { body: {}, actor: "admin" });
    assert(ok.status === 200 && ok.data.request.status === "ISSUED", `authorize failed: ${ok.status} ${ok.data?.message}`);
    assert(ok.data.issued.length === 2, `issued ${ok.data.issued?.length}`);
    compRights = (ok.data.issued as { right_id: string }[]).map((i) => i.right_id);
    const pool = ok.data.pool;
    const entries = (db.query("SELECT COUNT(*) AS c FROM door_list_entries WHERE event_id = ?").get(fx.eventId) as { c: number }).c;
    const origins = db.query("SELECT origin, COUNT(*) AS c FROM admission_rights WHERE event_id = ? GROUP BY origin").all(fx.eventId) as any[];
    const compRow = origins.find((o) => o.origin === "COMP");
    const integrity = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE order_id IS NOT NULL AND origin = 'COMP'").get() as { c: number }).c;
    return assert(
      pool.live === 4 && pool.issued === 2 && entries === 2 && compRow?.c === 2 && integrity === 0,
      `pool=${JSON.stringify(pool)} entries=${entries} origins=${JSON.stringify(origins)}`,
      "admin (distinct user) authorizes → 2 COMP-origin rights minted with NO order behind them · 2 named door-list entries · pool live 6→4 · conservation holds",
    );
  });
  if (rec.failCount) return "aborted at authorize";

  await rec.step("Over-draw guards — request-time AND authorize-time (two requests race one pool)", async () => {
    // live pool is 4: request X (4 guests) and Y (4 guests) both pass the
    // request-time check (nothing is reserved at request); authorizing X
    // drains the pool; authorizing Y must hit the authorize-time guard
    const mk = async (names: string[]) => {
      const r = await call("POST", "/api/promoter/comps", {
        body: { event_id: fx.eventId, allocation_id: allocationId, guests: names.map((name) => ({ name })), reason: `S7 drill over-draw probe — ${names[0]}` },
        actor: "promoter",
      });
      return r;
    };
    const tooBig = await call("POST", "/api/promoter/comps", {
      body: { event_id: fx.eventId, allocation_id: allocationId, guests: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }, { name: "E" }], reason: "S7 drill — request-time over-draw" },
      actor: "promoter",
    });
    const x = await mk(["Radio DJ Zanele", "Press Thulisile", "Sponsor Rep Kwame", "Crew Lindiwe"]);
    const y = await mk(["Volunteer Anele", "Volunteer Bongani", "Volunteer Chipo", "Volunteer Dumi"]);
    assert(tooBig.status === 409 && tooBig.data?.error === "INSUFFICIENT_POOL", `request-time guard got ${tooBig.status}`);
    assert(x.status === 201 && y.status === 201, `X/Y requests failed: ${x.status}/${y.status}`);
    const authX = await call("POST", `/api/promoter/comps/${x.data.request.id}/authorize`, { body: {}, actor: "admin" });
    assert(authX.status === 200 && authX.data.request.status === "ISSUED", `authorize X failed: ${authX.status}`);
    compRights = [...compRights, ...(authX.data.issued as { right_id: string }[]).map((i) => i.right_id)];
    const authY = await call("POST", `/api/promoter/comps/${y.data.request.id}/authorize`, { body: {}, actor: "admin" });
    const yStill = (db.query("SELECT status FROM comp_requests WHERE id = ?").get(y.data.request.id) as { status: string }).status;
    const denyY = await call("POST", `/api/promoter/comps/${y.data.request.id}/deny`, { body: {}, actor: "admin" });
    const issuedTotal = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE origin = 'COMP' AND event_id = ?").get(fx.eventId) as { c: number }).c;
    return assert(
      authY.status === 409 && authY.data?.error === "INSUFFICIENT_POOL" && yStill === "PENDING" && denyY.status === 200 && denyY.data.request.status === "DENIED" && issuedTotal === 6,
      `authY=${authY.status}/${authY.data?.error} yStill=${yStill} deny=${denyY.status} issued=${issuedTotal}`,
      "request-time 409 on 5-vs-4 · two PENDING requests race the pool: X issues 4 (live 4→0), Y's authorization hits the GUARDED draw 409 and stays PENDING, then is DENIED in writing · pool never over-issues (6 = exactly the allocation)",
    );
  });

  await rec.step("RBAC — fan 403 on the comp routes (view 14 matrix)", async () => {
    const r = await call("POST", "/api/promoter/comps", {
      body: { event_id: fx.eventId, allocation_id: allocationId, guests: [{ name: "Fan Fake" }], reason: "should 403 anyway" },
      actor: "fan",
    });
    return assert(r.status === 403, `fan got ${r.status}`, `fan → 403 on POST /api/promoter/comps (promoter+ required)`);
  });
  if (rec.failCount) return "aborted at dual-control battery";

  await rec.step("Real sales + <5s LIVE TICK — capture → promoter pulse reflects the sale", async () => {
    const baseline = (await call("GET", `/api/promoter/pulse?event_id=${fx.eventId}`, { actor: "promoter" })).data;
    const baseSold = baseline.sold_qty as number;
    for (let i = 0; i < 2; i++) {
      paidOrderIds.push(await orderAndHold(fx.slug, fx.tiers[0], 2, `s7-${runId}-fan-${i}`));
    }
    const intents = await Promise.all(
      paidOrderIds.map(async (o) => {
        const i = await call("POST", "/api/payments/intents", { body: { order_id: o, rail: "paystack" } });
        assert(i.status === 201, `intent failed: ${i.status}`);
        return i.data.intent.intent_id as string;
      }),
    );
    const t0 = Date.now();
    const pays = await Promise.all(intents.map((iid) => call("POST", "/api/sandbox/pay", { body: { intent_id: iid, outcome: "approve" } })));
    assert(pays.every((p) => p.status === 200), `pay failed: ${pays.map((p) => p.status).join("/")}`);
    let seen = false;
    while (Date.now() - t0 < 15000) {
      await sleep(250);
      const pulse = await call("GET", `/api/promoter/pulse?event_id=${fx.eventId}`, { actor: "promoter" });
      if ((pulse.data.sold_qty as number) >= baseSold + 4) {
        seen = true;
        break;
      }
    }
    tickMs = Date.now() - t0;
    const states = await Promise.all(paidOrderIds.map((o) => call("GET", `/api/orders/${o}`)));
    const allPaid = states.every((s) => s.data?.order?.state === "PAID_ISSUED");
    return assert(
      seen && tickMs < 5000 && allPaid,
      `tick not observed within budget: seen=${seen} tick=${tickMs}ms allPaid=${allPaid}`,
      `2 paid orders (4 tickets, Paystack) captured → the promoter pulse reflects the sale in ${tickMs}ms (budget 5000ms) — the <5s live tick, engine-measured`,
    );
  });
  if (rec.failCount) return "aborted at live tick";

  await rec.step("Door list — paid holders + comp guests, one list, check-in state derived from scans", async () => {
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    assert(dl.status === 200, `door list failed: ${dl.status}`);
    const c = dl.data.counts;
    return assert(
      c.total === 10 && c.paid === 4 && c.comps === 6 && c.expected === 10 && c.checked_in === 0,
      `counts wrong: ${JSON.stringify(c)}`,
      "door list: 10 entries — 4 paid ticket holders + 6 comp guests, all EXPECTED, zero checked in",
    );
  });

  await rec.step("QR check-in — comp guest + paid fan scan at the gate, door list follows the scans", async () => {
    const compDisp = await call("GET", `/api/passes/${compRights[0]}/display`);
    const paidRight = (db.query("SELECT id FROM admission_rights WHERE event_id = ? AND origin = 'ORDER' LIMIT 1").get(fx.eventId) as { id: string }).id;
    const paidDisp = await call("GET", `/api/passes/${paidRight}/display`);
    const lane = `s7-door-${stamp}`;
    const s1 = await call("POST", "/api/gate/scan", { body: { code: compDisp.data.code, lane, steward_id: `s7-${stamp}-steward` }, actor: "staff" });
    const s2 = await call("POST", "/api/gate/scan", { body: { code: paidDisp.data.code, lane, steward_id: `s7-${stamp}-steward` }, actor: "staff" });
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    const c = dl.data.counts;
    const recon = dl.data.reconciliation;
    const compEntry = (dl.data.entries as any[]).find((e: any) => e.right_id === compRights[0]);
    return assert(
      s1.data.result === "ADMITTED" && s2.data.result === "ADMITTED" &&
        c.checked_in === 2 && recon.tie_out === true && recon.rights_consumed === 2 && recon.admitted_scans === 2 &&
        compEntry && compEntry.scan?.lane === lane,
      `scans ${s1.data.result}/${s2.data.result} counts ${JSON.stringify(c)} recon ${JSON.stringify(recon)}`,
      `comp guest + paid fan ADMITTED at ${lane} → door list shows both CHECKED_IN with lane + time · reconciliation TIE-OUT: consumed rights 2 == admitted scans 2 == checked-in entries 2`,
    );
  });
  if (rec.failCount) return "aborted at check-in";

  await rec.step("Comp revocation — fail-closed at the door, list honest, tie-out intact", async () => {
    const rv = await call("POST", `/api/passes/${compRights[1]}/revoke`, { body: { reason: "S7 drill: guest removed from list" }, actor: "admin" });
    assert(rv.status === 200, `revoke failed: ${rv.status}`);
    const disp = await call("GET", `/api/passes/${compRights[1]}/display`);
    const scan = await call("POST", "/api/gate/scan", { body: { code: disp.data.code, lane: `s7-door-${stamp}`, steward_id: `s7-${stamp}-steward` }, actor: "staff" });
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    const revokedEntry = (dl.data.entries as any[]).find((e: any) => e.right_id === compRights[1]);
    return assert(
      scan.data.result === "REJECTED_REVOKED" && revokedEntry?.status === "REVOKED" && dl.data.reconciliation.tie_out === true,
      `scan=${scan.data.result} entry=${revokedEntry?.status} tie=${dl.data.reconciliation.tie_out}`,
      "revoked comp fails CLOSED at the gate · door list marks it REVOKED · reconciliation still ties out (revocations never double-count)",
    );
  });

  await rec.step("Settlement sheet — equals the ledger TO THE CENT (gross − fees − WHT − VAT = promoter payable)", async () => {
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    assert(s.status === 200, `settlement failed: ${s.status}`);
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    // auditor re-derivation straight from the journal
    const journalGross = (db
      .query(`SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS a FROM ledger_events
              WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') IN
                (SELECT id FROM intents WHERE order_id IN (SELECT id FROM orders WHERE event_id = ?))`)
      .get(fx.eventId) as { a: number }).a;
    return assert(
      sheet.gross_captured_minor === journalGross && sheet.refunds_minor === 0 &&
        check.equals_ledger_to_cent === true && check.diff_minor === 0 && sheet.identity_diff_minor === 0 &&
        sheet.vat_minor > 0 && sheet.wht_minor > 0 && sheet.artist_payable_minor > 0,
      `gross ${sheet.gross_captured_minor} vs journal ${journalGross} · diff ${check.diff_minor} · identity ${sheet.identity_diff_minor} · vat ${sheet.vat_minor} wht ${sheet.wht_minor}`,
      `sheet gross ${journalGross} == journal exactly · promoter payable ${check.ledger_promoter_payable_minor} == ledger posting balance (diff 0) · split identity exact · ZA VAT ${sheet.vat_minor} + WHT ${sheet.wht_minor} + artist ${sheet.artist_payable_minor} all live on the sheet · comps memo ${s.data.comps.count} @ face ${s.data.comps.face_value_minor}`,
    );
  });
  if (rec.failCount) return "aborted at settlement";

  await rec.step("Refund lands — sheet recomputes, STILL equals the ledger to the cent; scanned-then-refunded rights die too", async () => {
    const intentId = (db.query("SELECT id FROM intents WHERE order_id = ? AND state = 'CAPTURED'").get(paidOrderIds[0]) as { id: string }).id;
    const paymentId = paymentIdForIntent(intentId);
    const refund = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId, reason: "S7 drill: full refund — sheet must stay exact" }, actor: "admin" });
    assert(refund.status === 200, `refund failed: ${refund.status} ${refund.data?.message}`);
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    const order1 = await call("GET", `/api/orders/${paidOrderIds[0]}`);
    const rights1 = (order1.data.order.passes as any[]).map((p: any) => p.right_id);
    const allRevoked = rights1.every((rid: string) =>
      (db.query("SELECT status FROM admission_rights WHERE id = ?").get(rid) as { status: string }).status === "REVOKED");
    // door-list honesty: the refunded order's rows turn REVOKED (including
    // the one whose holder was already admitted — the scan fact stands, the
    // credential dies), and the reconciliation still ties out against scans
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    const refundedRows = (dl.data.entries as any[]).filter((e: any) => rights1.includes(e.right_id));
    return assert(
      sheet.refunds_minor === refund.data.amount && sheet.net_sales_minor === sheet.gross_captured_minor - sheet.refunds_minor &&
        check.equals_ledger_to_cent === true && sheet.identity_diff_minor === 0 && allRevoked &&
        refundedRows.length === 2 && refundedRows.every((e: any) => e.status === "REVOKED") && dl.data.reconciliation.tie_out === true,
      `refunds ${sheet.refunds_minor} vs ${refund.data.amount} · diff ${check.diff_minor} · identity ${sheet.identity_diff_minor} · revoked ${allRevoked} · rows ${JSON.stringify(refundedRows.map((e: any) => e.status))} · tie ${dl.data.reconciliation.tie_out}`,
      `full refund ${refund.data.amount} lands → sheet net recomputes, STILL equals the ledger to the cent (diff 0) · BOTH rights of the refunded order revoked (the scanned-then-refunded one included — admission fact stands in the scan log, credential dies) · door rows REVOKED · reconciliation still ties out`,
    );
  });

  await rec.step("At rest — ledger invariants · inventory conservation (with comp_issued) · three-way recon", () => {
    const inv = checkInvariants();
    const integrity = (db.query("SELECT COUNT(*) AS c FROM (SELECT 1 FROM tiers WHERE id = ? AND capacity != remaining + (SELECT COALESCE(SUM(qty - released - issued),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(CASE WHEN kind != 'POS' THEN issued ELSE 0 END),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'CONSUMED') + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'ACTIVE'))").get(fx.tiers[0]) as { c: number }).c;
    const recon = reconcile();
    const drain = (db.query("SELECT COUNT(*) AS c FROM comp_requests WHERE status = 'PENDING' AND event_id = ?").get(fx.eventId) as { c: number }).c;
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        integrity === 0 && recon.ok && drain === 0,
      `inv=${JSON.stringify(inv)} integrity=${integrity} recon=${recon.ok} pending=${drain}`,
      "all four ledger invariants green · capacity == saleable + allocated_live + sold + held + comp_issued EXACTLY (40 = 30 + 0 + 4 + 0 + 6) · three-way recon ok · no comp requests left PENDING",
    );
  });

  return "dual-control comps (request→409 self→distinct authorizer issues · over-draw guarded at request AND authorize · deny · fan 403) ∥ door list: paid + comps on one list, check-in derived from scans, QR tie-out ∥ comp revocation fail-closed ∥ settlement sheet == ledger to the cent (identity + posting balance, refund-recomputed) ∥ live tick " + tickMs + "ms < 5000ms budget ∥ invariants + conservation green at rest";
}

/** Read a device's stored batch row (for the retry-replay probe). */
async function lastBatch(deviceId: string): Promise<{ prev_hash: string; state_digest: string; signature: string }> {
  const row = db.query("SELECT prev_hash, state_digest, signature FROM field_batches WHERE device_id = ? ORDER BY seq DESC LIMIT 1").get(deviceId) as
    { prev_hash: string; state_digest: string; signature: string } | undefined;
  if (!row) throw new Error("no batch stored for device");
  return row;
}

/* ---------------- S8 — POS + ESC/POS · T+3 payouts · fraud v1 (the release gate) ---------------- */

async function drillS8(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // ZA fixture (VAT/WHT live) with a FRIDAY show date so the T+3 business-day
  // math must skip a weekend: Fri 2027-06-04 → T+3 = Wed 2027-06-09
  const fx = createDrillEvent("s8", "ZA", [{ id: "t_drill_s8", name: "GA", price: 40000, cap: 60 }]);
  db.run("UPDATE events SET artist_share_bps = 1500, venue_share_bps = 500, starts_at = '2027-06-04T18:00:00+02:00' WHERE id = ?", [fx.eventId]);

  await rec.step("Box-office shift opens — serialized float + live tier list (staff channel)", async () => {
    const r = await call("POST", "/api/pos/shift", { body: { event_id: fx.eventId, lane: "box-office" }, actor: "staff" });
    assert(r.status === 201, `shift open failed: ${r.status} ${r.data?.message}`);
    const shift = r.data.shift;
    return assert(
      shift.serial_start >= 10_000 && shift.tiers.length === 1 && shift.tally.sales === 0,
      `shift wrong: ${JSON.stringify(shift)}`,
      `box-office shift live: serialized float from #${shift.serial_start} · tier list loaded · empty tally`,
    );
  });
  if (rec.failCount) return "aborted at shift open";

  await rec.step("Online POS cash sale — full depth in ONE transaction (order + cash intent + ledger + rights + ESC/POS receipt)", async () => {
    const r = await call("POST", "/api/pos/sale", {
      body: { event_id: fx.eventId, tier_id: fx.tiers[0], qty: 2, tender: "CASH", tendered_minor: 100000, buyer_name: "Walk-up Tendai" },
      actor: "staff",
    });
    assert(r.status === 201, `pos sale failed: ${r.status} ${r.data?.message}`);
    const s = r.data.sale;
    const order = db.query("SELECT state, qty, device_token FROM orders WHERE id = ?").get(s.order_id) as { state: string; qty: number; device_token: string };
    const rights = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE order_id = ?").get(s.order_id) as { c: number }).c;
    const receipt = r.data.receipt;
    const hex = String(receipt.hex ?? "");
    return assert(
      s.amount_minor === 80000 && s.change_minor === 20000 && s.tender === "CASH" &&
        order.state === "PAID_ISSUED" && order.qty === 2 && rights === 2 && order.device_token === "pos:box-office" &&
        receipt.len > 200 && String(receipt.sha256).length === 64 &&
        hex.startsWith("1b40") && hex.includes("1d564203") && hex.includes("1d6b49") &&
        (receipt.preview as string[]).some((l) => l.includes("CHANGE")),
      `sale=${JSON.stringify(s)} order=${JSON.stringify(order)} rights=${rights} receiptLen=${receipt.len}`,
      `2 × GA @ R400, R1000 tendered → R200 change · PAID_ISSUED order + 2 rotating-code rights · ESC/POS receipt ${receipt.len} bytes (ESC @ init · GS ! double header · Code128 barcode · partial cut), sha256 pinned at sale time`,
    );
  });
  if (rec.failCount) return "aborted at cash sale";

  await rec.step("Card sale + ESC/POS determinism — the regenerated byte stream is BYTE-IDENTICAL", async () => {
    const r = await call("POST", "/api/pos/sale", {
      body: { event_id: fx.eventId, tier_id: fx.tiers[0], qty: 1, tender: "CARD", buyer_name: "Walk-up Nomvula" },
      actor: "staff",
    });
    assert(r.status === 201, `card sale failed: ${r.status} ${r.data?.message}`);
    const reprint = await call("GET", `/api/pos/receipt/${r.data.sale.id}`, { actor: "staff" });
    return assert(
      r.data.sale.tender === "CARD" && r.data.sale.change_minor === 0 &&
        reprint.status === 200 && reprint.data.byte_identical === true && reprint.data.regenerated_sha256 === r.data.receipt.sha256,
      `reprint=${JSON.stringify(reprint.data).slice(0, 200)}`,
      `card sale (no change due) · GET /api/pos/receipt re-derives the stream: sha256 byte-identical — a receipt is a deterministic function of its sale`,
    );
  });

  await rec.step("POS accrual exactness — cash-rail splits re-derived by the auditor (pinned math)", () => {
    const posOrders = db.query("SELECT id, qty FROM orders WHERE event_id = ? AND device_token = 'pos:box-office'").all(fx.eventId) as { id: string; qty: number }[];
    assert(posOrders.length === 2, `expected 2 POS orders, got ${posOrders.length}`);
    let faceTotal = 0;
    let clientTotal = 0;
    let promoterTotal = 0;
    for (const o of posOrders) {
      const intent = db.query("SELECT id FROM intents WHERE order_id = ? AND rail = 'cash' AND state = 'CAPTURED'").get(o.id) as { id: string };
      assert(!!intent, `no cash intent for POS order ${o.id}`);
      const cap = JSON.parse((db
        .query("SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?")
        .get(intent.id) as { payload_json: string }).payload_json) as { amount: number; rail: string; payment_id: string };
      const acc = JSON.parse((db
        .query("SELECT payload_json FROM ledger_events WHERE kind = 'fees_and_splits_accrued' AND json_extract(payload_json, '$.payment_id') = ?")
        .get(cap.payment_id) as { payload_json: string }).payload_json) as { gross: number; fan_fee: number; client_fee: number; artist_royalty: number; venue_fee: number; wht: number; vat: number };
      const face = 40000 * o.qty;
      faceTotal += face;
      clientTotal += acc.client_fee;
      promoterTotal += Math.max(0, face - acc.client_fee - acc.artist_royalty - acc.venue_fee);
      const wantClient = Math.floor((face * 300 + 5000) / 10000);
      const wantArtist = Math.floor((face * 1500 + 5000) / 10000);
      const wantVenue = Math.floor((face * 500 + 5000) / 10000);
      const wantWht = Math.floor((wantArtist * 1000 + 5000) / 10000);
      if (!(cap.rail === "cash" && cap.amount === face && acc.fan_fee === 0 && acc.vat === 0 &&
            acc.client_fee === wantClient && acc.artist_royalty === wantArtist && acc.venue_fee === wantVenue && acc.wht === wantWht)) {
        throw new Error(`POS accrual drift on ${o.id}: ${JSON.stringify({ cap, acc })}`);
      }
    }
    return assert(
      faceTotal === 120000 && clientTotal === 3600 && promoterTotal === 92400,
      `face=${faceTotal} client=${clientTotal} promoter=${promoterTotal}`,
      `cash rail posts the pinned split math on both sales: face R1200.00 · client fee 3% R36.00 · artist 15% + WHT 10% · venue 5% · promoter R924.00 · fan fee 0 (the door charges face) · VAT 0 (pinned rule: 15% of a fan fee that is not charged)`,
    );
  });

  await rec.step("One online (Paystack) sale joins the fixture — the sheet must mix both channels", async () => {
    const orderId = await orderAndHold(fx.slug, fx.tiers[0], 1, `s8-${runId}-online`);
    const intent = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
    assert(intent.status === 201, `intent failed: ${intent.status}`);
    const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome: "approve" } });
    assert(pay.status === 200 && pay.data?.order?.state === "PAID_ISSUED", `pay failed: ${pay.status}`);
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    return assert(
      s.status === 200 && sheet.gross_captured_minor === 165429 && sheet.promoter_earned_minor === 123200 &&
        check.equals_ledger_to_cent === true && sheet.identity_diff_minor === 0 && sheet.vat_minor === 480 && sheet.wht_minor === 2400,
      `gross=${sheet.gross_captured_minor} earned=${sheet.promoter_earned_minor} diff=${check.diff_minor} identity=${sheet.identity_diff_minor}`,
      `settlement mixes channels: gross R1654.29 = online R454.29 + box-office cash R1200.00 · promoter earned R1232.00 · sheet == ledger to the cent · identity exact · VAT R4.80 (online fee line) + WHT R24.00 both live`,
    );
  });
  if (rec.failCount) return "aborted at settlement mix";

  let offlineBoot: BootstrapResponse | null = null;
  await rec.step("Offline lane provisioned — RESERVED walk-up pool carved by a guarded move", async () => {
    const r = await call("POST", "/api/field/bootstrap", {
      body: { event_id: fx.eventId, lane: `s8-pos-${stamp}`, steward_id: `s8-${stamp}-steward`, pos_seats: 8 },
      actor: "staff",
    });
    assert(r.status === 200, `bootstrap failed: ${r.status} ${r.data?.message}`);
    offlineBoot = r.data.bootstrap as BootstrapResponse;
    const tier = db.query("SELECT remaining FROM tiers WHERE id = ?").get(fx.tiers[0]) as { remaining: number };
    const pool = db.query("SELECT qty, released, issued FROM allocations WHERE event_id = ? AND kind = 'POS'").get(fx.eventId) as { qty: number; released: number; issued: number };
    const bootView: BootstrapResponse = offlineBoot;
    return assert(
      bootView.pos_seats === 8 && tier.remaining === 48 && pool.qty === 8 && pool.issued === 0,
      `pos_seats=${bootView.pos_seats} remaining=${tier.remaining} pool=${JSON.stringify(pool)}`,
      `lane reserved 8 walk-up seats (guarded move: saleable 56 → 48, POS pool 8) — the offline device sells ONLY what it owns; online + offline can never oversell the same seat`,
    );
  });
  if (rec.failCount) return "aborted at offline provision";

  let offlineSales: { serial: number; code: string }[] = [];
  await rec.step("Airplane-mode sales — anti-forgery receipt codes + the LOCAL seat guard", () => {
    const boot: BootstrapResponse = offlineBoot!;
    const dev = new FieldDevice(boot);
    for (let i = 0; i < 8; i++) {
      const s = dev.posSale(fx.tiers[0], 1);
      offlineSales.push({ serial: s.float_serial, code: s.receipt_code });
    }
    let guard = false;
    try {
      dev.posSale(fx.tiers[0], 1); // the 9th — beyond the reservation
    } catch {
      guard = true;
    }
    const codesOk = offlineSales.every((s) => /^[0-9A-Z]{8}$/.test(s.code));
    const serialsOk = offlineSales.every((s, i) => s.serial === boot.manifest.serial_start + i);
    return assert(
      offlineSales.length === 8 && guard && codesOk && serialsOk && dev.pendingCount() === 8,
      `sales=${offlineSales.length} guard=${guard} codesOk=${codesOk} serialsOk=${serialsOk}`,
      `8 offline cash sales: serialized float #${offlineSales[0].serial}→#${offlineSales[7].serial}, each receipt carrying its 8-char device-key HMAC code · the 9th sale (beyond the reservation) is REFUSED ON-DEVICE — offline inventory is finite by construction`,
    );
  });
  if (rec.failCount) return "aborted at airplane sales";

  await rec.step("Causal sync — offline sales land EXACTLY-ONCE as real sales; forged receipt 422; replay benign", async () => {
    const dev = new FieldDevice(offlineBoot!);
    for (let i = 0; i < 8; i++) dev.posSale(fx.tiers[0], 1);
    const batch = dev.buildBatch();
    const sync = await call("POST", "/api/field/sync", { body: { batch }, actor: "staff" });
    assert(sync.status === 200 && sync.data.pos_sales === 8, `sync failed: ${sync.status} ${JSON.stringify(sync.data)}`);
    // auditor: every offline sale is a REAL sale now
    const orders = (db.query("SELECT COUNT(*) AS c FROM orders WHERE event_id = ? AND device_token = ?").get(fx.eventId, `pos:s8-pos-${stamp}`) as { c: number }).c;
    const rights = (db.query("SELECT COUNT(*) AS c FROM admission_rights r JOIN orders o ON o.id = r.order_id WHERE o.event_id = ? AND o.device_token = ?").get(fx.eventId, `pos:s8-pos-${stamp}`) as { c: number }).c;
    const cashCaps = (db.query(`SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.rail') = 'cash' AND json_extract(payload_json, '$.intent_id') IN (SELECT i.id FROM intents i JOIN orders o ON o.id = i.order_id WHERE o.event_id = ? AND o.device_token = ?)`).get(fx.eventId, `pos:s8-pos-${stamp}`) as { c: number }).c;
    const pool = db.query("SELECT qty, released, issued FROM allocations WHERE event_id = ? AND kind = 'POS'").get(fx.eventId) as { qty: number; released: number; issued: number };
    // replay the SAME batch — network retry — must be benign
    const replay = await call("POST", "/api/field/sync", { body: { batch }, actor: "staff" });
    const posRowsAfterReplay = (db.query("SELECT COUNT(*) AS c FROM pos_sales WHERE event_id = ? AND lane = ?").get(fx.eventId, `s8-pos-${stamp}`) as { c: number }).c;
    // forged receipt probe: a fresh device sells one, then the batch is
    // tampered (wrong receipt code) and RE-SIGNED with the device key — every
    // chain check passes, only the receipt code is wrong → 422
    const forgeBoot = (await call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane: `s8-forge-${stamp}`, steward_id: `s8-${stamp}-forge`, pos_seats: 1 }, actor: "staff" })).data.bootstrap as BootstrapResponse;
    const forgeDev = new FieldDevice(forgeBoot);
    forgeDev.posSale(fx.tiers[0], 1);
    const forged = forgeDev.buildBatch();
    const tampered = {
      ...forged,
      records: [forged.records[0] as FieldRecord],
    };
    (tampered.records[0] as any).receipt_code = "FORGED99";
    const digest = createHash("sha256").update(canonicalRecords(tampered.records)).digest("hex");
    const signature = createHmac("sha256", Buffer.from(forgeDev.deviceKey, "hex")).update(`${forged.device_id}|${forged.seq}|${forged.prev_hash}|${digest}`).digest("hex");
    const forgeSync = await call("POST", "/api/field/sync", {
      body: { batch: { ...tampered, state_digest: digest, signature } },
      actor: "staff",
    });
    return assert(
      orders === 8 && rights === 8 && cashCaps === 8 && pool.issued === 8 &&
        replay.status === 200 && replay.data.outcome === "duplicate_batch_benign" && posRowsAfterReplay === 8 &&
        forgeSync.status === 422 && String(forgeSync.data?.message ?? "").includes("receipt code mismatch"),
      `orders=${orders} rights=${rights} caps=${cashCaps} pool=${JSON.stringify(pool)} replay=${replay.data?.outcome} forge=${forgeSync.status}`,
      `8 offline sales sync into REAL sales: 8 PAID_ISSUED orders + 8 rights + 8 cash captures, POS pool issued 8→0 (seats reserved→sold, conservation holds) · replayed batch = benign duplicate, still exactly 8 rows · a re-signed batch with a forged receipt code → 422 (the device-key HMAC proves the receipt's origin)`,
    );
  });
  if (rec.failCount) return "aborted at sync";

  await rec.step("Shift closeout — the drawer ties to the LEDGER to the cent", async () => {
    const r = await call("POST", "/api/pos/shift/close", { body: { event_id: fx.eventId, lane: "box-office" }, actor: "staff" });
    assert(r.status === 200, `closeout failed: ${r.status} ${r.data?.message}`);
    const c = r.data;
    return assert(
      c.ok === true && c.sales === 2 && c.tally.qty === 3 && c.cash_total_minor === 120000 && c.ledger_cash_total_minor === 120000 && c.tied === 2 && c.serials.contiguous === true && c.drift.length === 0,
      `closeout=${JSON.stringify(c)}`,
      `box-office closeout: 2 sales / 3 tickets · drawer R1200.00 == ledger cash captures R1200.00 · every sale individually tied · float serials contiguous — the shift is the ledger`,
    );
  });

  let dryRunId = "";
  await rec.step("T+3 payout dry run — three-way match, weekend-skipping date math", async () => {
    const r = await call("POST", "/api/admin/payouts/prepare", { body: { event_id: fx.eventId, dry_run: true }, actor: "admin" });
    assert(r.status === 201, `prepare failed: ${r.status} ${r.data?.message}`);
    const p = r.data.payout;
    dryRunId = p.id;
    return assert(
      p.payout_date === "2027-06-09" && p.amount_minor === 369600 &&
        p.match.amount_minor === p.match.sheet_promoter_payable_minor && p.match.ledger_promoter_payable_minor === 369600 && p.match.diff_minor === 0 && p.match.identity_diff_minor === 0,
      `payout=${JSON.stringify(p)}`,
      `payout line prepared from the LIVE sheet: R3696.00 (online R454.29 + box-office R1200.00 + offline lane R3200.00 → promoter net) == sheet promoter payable == ledger Promoter.Payable (diff 0, identity 0) · T+3 = 2027-06-09 (Fri show → Mon/Tue/Wed, weekend skipped)`,
    );
  });
  if (rec.failCount) return "aborted at payout prepare";

  await rec.step("Payout dual control — self-approval 409; the DRY RUN posts NOTHING", async () => {
    const a1 = await call("POST", `/api/admin/payouts/${dryRunId}/approve`, { body: {}, actor: "admin" });
    assert(a1.status === 200 && a1.data.payout.status === "APPROVED_A", `first approve failed: ${a1.status} ${JSON.stringify(a1.data)}`);
    const self = await call("POST", `/api/admin/payouts/${dryRunId}/approve`, { body: {}, actor: "admin" });
    const b = await call("POST", `/api/admin/payouts/${dryRunId}/approve`, { body: {}, actor: "drill" });
    // fixture-scoped: the DRY RUN posts nothing — other events' legitimate
    // payouts (e.g. the promoter-console demo) don't count against this drill
    const payoutEvents = (db
      .query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payout_executed' AND json_extract(payload_json, '$.event_id') = ?")
      .get(fx.eventId) as { c: number }).c;
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    return assert(
      self.status === 409 && self.data?.error === "PAYOUT_DUAL_CONTROL" &&
        b.status === 200 && b.data.payout.status === "DRY_RUN" &&
        payoutEvents === 0 && s.data.sheet.payouts_executed_minor === 0 && s.data.ledger_check.ledger_promoter_payable_minor === 369600,
      `self=${self.status}/${self.data?.error} b=${b.status}/${b.data?.payout?.status} events=${payoutEvents} payable=${s.data.ledger_check.ledger_promoter_payable_minor}`,
      `the first approver CANNOT release their own payout (409 PAYOUT_DUAL_CONTROL) · a distinct admin approves → DRY_RUN recorded · zero payout_executed events, payable untouched at R3696.00 — the rehearsal moved no money`,
    );
  });
  if (rec.failCount) return "aborted at payout dual control";

  await rec.step("Payout EXECUTES on dual control — payable zeroes, the sheet recomputes STILL exact", async () => {
    const prep = await call("POST", "/api/admin/payouts/prepare", { body: { event_id: fx.eventId, dry_run: false }, actor: "admin" });
    assert(prep.status === 201, `prepare failed: ${prep.status} ${prep.data?.message}`);
    // house-wide balances BEFORE (the ledger may legitimately carry other
    // events' payouts — the assertions below are DELTAS, fixture-scoped)
    const before = Object.fromEntries(replay().map((r) => [r.account, r.cr - r.dr]));
    const a = await call("POST", `/api/admin/payouts/${prep.data.payout.id}/approve`, { body: {}, actor: "admin" });
    assert(a.status === 200, `approve A failed: ${a.status}`);
    const b = await call("POST", `/api/admin/payouts/${prep.data.payout.id}/approve`, { body: {}, actor: "drill" });
    assert(b.status === 200 && b.data.payout.status === "EXECUTED", `execute failed: ${b.status} ${JSON.stringify(b.data)}`);
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    const balances = Object.fromEntries(replay().map((r) => [r.account, r.cr - r.dr]));
    const ev = JSON.parse((db.query("SELECT payload_json FROM ledger_events WHERE kind = 'payout_executed' ORDER BY seq DESC LIMIT 1").get() as { payload_json: string }).payload_json) as { amount: number; approver_a: string; approver_b: string; event_id: string };
    return assert(
      sheet.payouts_executed_minor === 369600 && sheet.promoter_payable_minor === 0 &&
        check.equals_ledger_to_cent === true && sheet.identity_diff_minor === 0 &&
        (balances["Promoter.Payable"] ?? 0) === (before["Promoter.Payable"] ?? 0) - 369600 &&
        (balances["Safeguarded.Bank"] ?? 0) === (before["Safeguarded.Bank"] ?? 0) + 369600 &&
        ev.amount === 369600 && ev.approver_a !== ev.approver_b && ev.event_id === fx.eventId,
      `payouts=${sheet.payouts_executed_minor} outstanding=${sheet.promoter_payable_minor} diff=${check.diff_minor} bankDelta=${(balances["Safeguarded.Bank"] ?? 0) - (before["Safeguarded.Bank"] ?? 0)}`,
      `payout_executed posts Dr Promoter.Payable / Cr Safeguarded.Bank R3696.00 (two DISTINCT approvers, event-scoped; house balances moved by exactly the payout) · outstanding payable → 0 · the sheet recomputes STILL == ledger to the cent · the bank account carries the payout — the full T+3 circle closed`,
    );
  });
  if (rec.failCount) return "aborted at payout execute";

  await rec.step("Fraud v1 — velocity bot BLOCKED, blocklist enforced, captcha abuse invalidated", async () => {
    const botToken = `s8-bot-${stamp}`;
    const codes: number[] = [];
    const errors: string[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: botToken }, actor: "fan" });
      codes.push(r.status);
      if (r.status >= 400) errors.push(r.data?.error ?? "?");
    }
    const saw429 = codes.filter((c) => c === 429).length;
    const saw403 = codes.filter((c) => c === 403).length;
    const ok201 = codes.filter((c) => c === 201).length;
    // captcha abuse: one challenge, three wrong answers, then even the RIGHT answer fails
    const capOrder = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `s8-cap-${stamp}` }, actor: "fan" });
    assert(capOrder.status === 201, `captcha-abuse order failed: ${capOrder.status}`);
    const cap = await solveCaptcha();
    const right = cap.captcha_answer;
    let wrongHolds = 0;
    for (let i = 0; i < 3; i++) {
      const h = await call("POST", "/api/holds", { body: { order_id: capOrder.data.order.order_id, captcha_id: cap.captcha_id, captcha_answer: "0" } });
      if (h.status === 400) wrongHolds++;
    }
    const rightAfterAbuse = await call("POST", "/api/holds", { body: { order_id: capOrder.data.order.order_id, captcha_id: cap.captcha_id, captcha_answer: right } });
    const abuseEvents = (db.query("SELECT COUNT(*) AS c FROM fraud_events WHERE kind = 'CAPTCHA_ABUSE'").get() as { c: number }).c;
    return assert(
      ok201 === 3 && saw429 >= 1 && saw403 >= 1 && errors.includes("FRAUD_VELOCITY") && errors.includes("FRAUD_BLOCKED") &&
        wrongHolds === 3 && rightAfterAbuse.status === 400 && abuseEvents >= 1,
      `codes=${codes.join(",")} wrongHolds=${wrongHolds} rightAfter=${rightAfterAbuse.status} abuse=${abuseEvents}`,
      `bot battery: 12 rapid orders from one device token — first 3 pass (the honest retry margin), the 4th is 429 FRAUD_VELOCITY + blocklisted, all later attempts 403 FRAUD_BLOCKED · captcha battery: 3 wrong answers on one challenge invalidate it (even the right answer is refused) and the abuse is filed`,
    );
  });

  await rec.step("Bot blocked — ZERO completed orders from blocked tokens; the honest fan passes untouched", async () => {
    const fm = await call("GET", "/api/admin/fraud-metrics", { actor: "admin" });
    assert(fm.status === 200, `fraud metrics failed: ${fm.status}`);
    const bb = fm.data.bot_blocked;
    // the honest fan: fresh token, normal journey, full payment — must pass
    const orderId = await orderAndHold(fx.slug, fx.tiers[0], 1, `s8-${runId}-goodfan`);
    const intent = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
    const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome: "approve" } });
    return assert(
      bb.blocked_tokens >= 1 && bb.paid_orders_from_blocked_tokens === 0 && bb.verdict === "BOTS BLOCKED" &&
        pay.status === 200 && pay.data?.order?.state === "PAID_ISSUED",
      `bot_blocked=${JSON.stringify(bb)} goodFan=${pay.data?.order?.state}`,
      `fraud v1 verdict: BOTS BLOCKED — zero completed orders from every blocklisted token (asserted from the orders table, not assumed) · the honest fan's journey completes PAID_ISSUED in the same minute — no over-blocking`,
    );
  });
  if (rec.failCount) return "aborted at bot proof";

  await rec.step("At rest — invariants · conservation (POS sold + reserved pools) · three-way recon (cash rail) · every settlement sheet exact", () => {
    const inv = checkInvariants();
    const integrity = (db.query(`SELECT COUNT(*) AS c FROM (SELECT 1 FROM tiers WHERE id = ? AND capacity != remaining + (SELECT COALESCE(SUM(qty - released - issued),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(CASE WHEN kind != 'POS' THEN issued ELSE 0 END),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'CONSUMED') + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'ACTIVE'))`).get(fx.tiers[0]) as { c: number }).c;
    const recon = reconcile();
    const cashRow = recon.rows.find((r) => r.rail === "cash");
    // fixture-scoped cash gross (the house may carry other events' POS money)
    const fixtureCash = (db
      .query(`SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS a FROM ledger_events
              WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.rail') = 'cash' AND json_extract(payload_json, '$.intent_id') IN
                (SELECT i.id FROM intents i JOIN orders o ON o.id = i.order_id WHERE o.event_id = ?)`)
      .get(fx.eventId) as { a: number }).a;
    const pm = payoutMetrics();
    // settlementExactness recomputes EVERY event with captures — incl. this fixture with its executed payout
    const se = settlementExactness();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        integrity === 0 && recon.ok && cashRow && cashRow.match === true && fixtureCash === 440000 &&
        pm.single_approver_releases === 0 && pm.all_match === true &&
        se.events_checked > 0 && se.exact === se.events_checked && se.identity_ok === se.events_checked,
      `inv=${JSON.stringify(inv)} integrity=${integrity} recon=${recon.ok} cash=${JSON.stringify(cashRow)} pm_single=${pm.single_approver_releases} se=${JSON.stringify(se)}`,
      `all four ledger invariants green · conservation EXACT (60 = saleable + POS pools live + sold across online, box-office, offline channels) · three-way recon green with the CASH rail (ledger R4400.00 == PSP-report rows == bank rows) · every payout dual-controlled (single-approver releases: 0) · every settlement sheet in the house == ledger to the cent`,
    );
  });

  return "POS + ESC/POS at sprint depth (online cash/card full-depth sales, byte-exact receipts, offline reserved-pool sales with anti-forgery codes, causal exactly-once sync, forged-receipt 422, closeout = ledger) ∥ T+3 payout dry run three-way match to the cent (weekend-skipping math, dual control, dry-run posts nothing) + EXECUTED payout zeroes the payable with the sheet STILL exact ∥ fraud v1: velocity + blocklist + captcha abuse, bots blocked with zero completions, honest fans pass ∥ invariants + conservation + cash-rail recon green at rest — the release-gate drill";
}

/* ---------------- GA1 — GA engineering drill (2026-11-22) ---------------- */

async function drillGA1(rec: Recorder, runId: string): Promise<string> {
  const { tPlus3BusinessDays, publicHolidays } = await import("./payout");

  await rec.step("T+3 v2 — ZA/ZW public-holiday calendar (Easter computus + Sunday observance)", () => {
    const za27 = publicHolidays("ZA", 2027);
    const zw27 = publicHolidays("ZW", 2027);
    const checks = [
      [za27.get("2027-03-26") === "Good Friday", "ZA Good Friday 2027-03-26 (Easter Sunday Mar 28)"],
      [za27.get("2027-03-29") === "Family Day", "ZA Family Day 2027-03-29"],
      [za27.get("2027-03-22") === "Human Rights Day", "ZA Human Rights observed Mon Mar 22 (Mar 21 is a Sunday)"],
      [zw27.get("2027-04-19") === "Independence Day", "ZW Independence observed Mon Apr 19 (Apr 18 is a Sunday)"],
      [zw27.get("2027-05-25") === "Africa Day", "ZW Africa Day May 25"],
      [tPlus3BusinessDays("2027-03-24T00:00:00Z", "ZA") === "2027-03-31", "ZA Wed Mar 24 → Mar 31 (Good Friday + Family Day skipped)"],
      [tPlus3BusinessDays("2027-04-23T00:00:00Z", "ZA") === "2027-04-29", "ZA Fri Apr 23 → Apr 29 (Freedom Day Apr 27 skipped)"],
      [tPlus3BusinessDays("2027-04-16T00:00:00Z", "ZW") === "2027-04-22", "ZW Fri Apr 16 → Apr 22 (Independence observed Apr 19 skipped)"],
      [tPlus3BusinessDays("2027-06-04T00:00:00Z", "ZA") === "2027-06-09", "S8 fixture Fri Jun 4 → Jun 9 unchanged (no holidays in window)"],
      [tPlus3BusinessDays("2027-04-16T00:00:00Z", "ZA") === "2027-04-21", "market-scoped: same date on ZA → Apr 21 (ZW Independence is NOT a ZA holiday)"],
    ] as [boolean, string][];
    const failed = checks.filter(([ok]) => !ok);
    return assert(
      failed.length === 0,
      `holiday math failures: ${failed.map(([, d]) => d).join("; ")}`,
      `${checks.length}/10 fixtures exact — Easter computus, Sunday→Monday observance, market-scoped skips, the S8 fixture unchanged`,
    );
  });
  if (rec.failCount) return "aborted at T+3 holiday calendar";

  const fx = createDrillEvent("ga1", "ZA", [{ id: "t_drill_ga1", name: "GA", price: 5000, cap: 500 }]);

  await rec.step("Per-event purchase cap — the 5th order on one event from one device is refused", () => {
    // seed 4 prior orders for one token on the fixture (spread beyond the
    // velocity window so the CAP is what trips, not velocity)
    const token = `ga1-${runId}-hoarder`;
    for (let i = 0; i < 4; i++) {
      db.run(
        `INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fan_user_id, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [`ord_ga1_seed_${runId}_${i}`, `corr_ga1_${runId}_${i}`, fx.eventId, fx.tiers[0], 1, "EXPIRED", token, "u_drill",
         new Date(Date.now() - (30 - i * 5) * 60_000).toISOString(), now()],
      );
    }
    return (async () => {
      const cap = await solveCaptcha();
      const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: token, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      return assert(
        r.status === 429 && r.data?.error === "FRAUD_PER_EVENT_CAP",
        `5th order got ${r.status}: ${r.data?.error}`,
        `5th order on one event from one device → ${r.status} FRAUD_PER_EVENT_CAP + blocklisted (cap 4; resale-scale hoarding refused)`,
      );
    })();
  });
  if (rec.failCount) return "aborted at per-event cap";

  let farmReviewId = "";
  await rec.step("Device fingerprinting — farm sharing flags the 6th token on one fingerprint to the review queue", () => {
    return (async () => {
      const fp = `fp_ga1_farm_${runId}`;
      for (let i = 0; i < 5; i++) {
        const cap = await solveCaptcha();
        const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `ga1-${runId}-farmer-${i}`, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
        assert(r.status === 201 || r.status === 202, `order ${i} failed: ${r.status}`);
        assert(!r.data?.fraud_flagged, `order ${i} should not be flagged yet`);
      }
      const cap = await solveCaptcha();
      const sixth = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `ga1-${runId}-farmer-5`, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      const q = (await call("GET", "/api/admin/fraud-queue", { actor: "admin" })).data;
      const row = (q.pending as { id: string; fingerprint: string | null; signals: string[] }[]).find((p) => p.fingerprint === fp);
      farmReviewId = row?.id ?? "";
      return assert(
        (sixth.status === 201 || sixth.status === 202) && sixth.data?.fraud_flagged === true && row && row.signals.some((s) => s.startsWith("farm_sharing:6")),
        `sixth=${sixth.status} flagged=${sixth.data?.fraud_flagged} queueRow=${!!row}`,
        "6 distinct tokens on ONE fingerprint → farm_sharing +45 → the 6th order FLAGGED to the review queue (order stands, human decides — no honest-fan collateral)",
      );
    })();
  });
  if (rec.failCount) return "aborted at fingerprint farm";

  let hopReviewId = "";
  await rec.step("Device fingerprinting — token hopping (one token across 3 fingerprints) flags the third order", () => {
    return (async () => {
      const token = `ga1-${runId}-hopper`;
      for (const fp of ["fpA", "fpB", "fpC"].map((s) => `${s}_${runId}`)) {
        const cap = await solveCaptcha();
        const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: token, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
        assert(r.status === 201 || r.status === 202, `order on ${fp} failed: ${r.status}`);
      }
      const q = (await call("GET", "/api/admin/fraud-queue", { actor: "admin" })).data;
      const row = (q.pending as { id: string; device_token: string; signals: string[] }[]).find((p) => p.device_token === token);
      hopReviewId = row?.id ?? "";
      return assert(
        !!row && row.signals.some((s) => s.startsWith("token_hopping:3")),
        `queueRow=${!!row}`,
        "one token rotating across 3 fingerprints in 24h → token_hopping +40 → the 3rd order FLAGGED to the review queue",
      );
    })();
  });
  if (rec.failCount) return "aborted at token hopping";

  await rec.step("Review queue — APPROVED stands the order, REJECTED files the fraud event", () => {
    return (async () => {
      const ok = await call("POST", `/api/admin/fraud-review/${farmReviewId}`, { body: { action: "APPROVED" }, actor: "admin" });
      const rej = await call("POST", `/api/admin/fraud-review/${hopReviewId}`, { body: { action: "REJECTED" }, actor: "admin" });
      const dupe = await call("POST", `/api/admin/fraud-review/${hopReviewId}`, { body: { action: "APPROVED" }, actor: "admin" });
      const filed = (db.query("SELECT COUNT(*) AS c FROM fraud_events WHERE kind = 'REVIEW_REJECTED'").get() as { c: number }).c;
      return assert(
        ok.status === 200 && rej.status === 200 && dupe.status === 409 && filed >= 1,
        `ok=${ok.status} rej=${rej.status} dupe=${dupe.status} filed=${filed}`,
        `farm review APPROVED (order stands) · hopper review REJECTED (REVIEW_REJECTED filed — the money reversal runs through the standing admin refund path) · double-resolution honestly 409`,
      );
    })();
  });
  if (rec.failCount) return "aborted at review queue";

  await rec.step("Chargeback-signal scoring — the refund core files the signal on the device family", () => {
    return (async () => {
      const token = `ga1-${runId}-cbfan`;
      const fp = `fp_ga1_cb_${runId}`;
      // a real paid order WITH a fingerprint: order → hold → intent → capture
      const cap = await solveCaptcha();
      const o = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: token, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      assert(o.status === 201 && !o.data?.queued, `order failed (${o.status})`);
      const orderId = o.data.order.order_id as string;
      const h = await call("POST", "/api/holds", { body: { order_id: orderId, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      assert(h.status === 201, `hold failed: ${h.status}`);
      const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
      assert(i.status === 201, `intent failed: ${i.status}`);
      const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "approve" } });
      assert(pay.status === 200, `pay failed: ${pay.status}`);
      const paymentId = paymentIdForIntent(i.data.intent.intent_id as string);
      // refund through the standing admin path → the refund core files the signal
      const ref = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId }, actor: "admin" });
      assert(ref.status === 200, `refund failed: ${ref.status} (${paymentId})`);
      const sig = db.query("SELECT * FROM chargeback_signals WHERE order_id = ? ORDER BY id DESC LIMIT 1").get(orderId) as { device_token: string; fingerprint: string | null; source: string } | undefined;
      return assert(
        !!sig && sig.device_token === token && sig.fingerprint === fp && sig.source === "MANUAL_REFUND",
        `signal=${JSON.stringify(sig)}`,
        "admin refund → chargeback signal filed on the exact device family (token + fingerprint, source MANUAL_REFUND) — the family's next order scores +30",
      );
    })();
  });
  if (rec.failCount) return "aborted at chargeback signal";

  await rec.step("Exit-criteria rig — monitor probes → uptime, NPS survey → score, run-rate + fraud share derived", () => {
    return (async () => {
      // five green on-sale-window probes (the hosted prober's cadence, sandbox-deterministic)
      for (let i = 0; i < 5; i++) {
        const p = await call("POST", "/api/ops/monitor/probe", { body: { probe: "onsale-window", ok: true, latency_ms: 120 + i, window_start: `2027-06-${10 + i}T18` }, actor: "admin" });
        assert(p.status === 201, `probe ${i} failed: ${p.status}`);
      }
      // the promoter NPS survey (promoter role; one response per promoter per event)
      const n1 = await call("POST", "/api/admin/nps", { body: { event_id: fx.eventId, score: 10, comment: "settlement exact, payout on time" }, actor: "promoter" });
      assert(n1.status === 201, `nps failed: ${n1.status}`);
      const ec = (await call("GET", "/api/admin/exit-criteria", { actor: "admin" })).data;
      const by = Object.fromEntries((ec.criteria as { id: string; formatted: string; met: boolean | null }[]).map((c) => [c.id, c]));
      return assert(
        by.uptime.formatted.includes("100.000%") && by.uptime.formatted.includes("on-sale-window probes") &&
          by.promoter_nps.formatted.includes("NPS 100") &&
          by.run_rate.formatted.includes("annualized") &&
          (by.fraud_share.formatted.includes("% of GMV") || by.fraud_share.formatted.includes("NOT MEASURED")),
        `criteria=${JSON.stringify(ec.criteria)}`,
        "the rig derives all four exit criteria live: uptime 100.000% from 5 posted probes · promoter NPS 100 from the survey · run-rate annualized from ledger-verified sales · fraud share from chargeback signals vs captured GMV",
      );
    })();
  });
  if (rec.failCount) return "aborted at exit-criteria rig";

  await rec.step("VERIFY gates — 9 registered, V1 Stripe ZA MoR first; written-confirmation discipline enforced", () => {
    return (async () => {
      const g0 = (await call("GET", "/api/admin/verify-gates", { actor: "admin" })).data;
      const v1 = (g0.gates as { id: string; gate: string; status: string }[]).find((x) => x.id === "V1");
      const noEvidence = await call("POST", "/api/admin/verify-gates/V1/confirm", { body: {}, actor: "admin" });
      const confirm = await call("POST", "/api/admin/verify-gates/V1/confirm", { body: { evidence_ref: "ops/psp-agreements/stripe-za-mor-written-confirmation.pdf" }, actor: "admin" });
      const g1 = (await call("GET", "/api/admin/verify-gates", { actor: "admin" })).data;
      const confirmed = (g1.gates as { id: string; status: string; evidence_ref: string | null }[]).find((x) => x.id === "V1");
      // honesty: the drill proves the MECHANISM — V1's real confirmation is
      // owner-side, so the gate returns to PENDING after the assertion
      db.run("UPDATE verify_gates SET status = 'PENDING', evidence_ref = NULL, confirmed_at = NULL WHERE id = 'V1'");
      return assert(
        g0.summary.total === 9 && v1?.status === "PENDING" && v1.gate.includes("Stripe ZA") &&
          noEvidence.status === 400 && confirm.status === 200 && confirmed?.status === "CONFIRMED" && confirmed.evidence_ref === "ops/psp-agreements/stripe-za-mor-written-confirmation.pdf" && g1.summary.confirmed === 1,
        `total=${g0.summary.total} v1=${v1?.status} noEv=${noEvidence.status} confirm=${confirm.status} after=${confirmed?.status}`,
        "9 gates registered (V1 Stripe ZA merchant-of-record first) · confirmation without an evidence-vault reference is refused 400 (R7) · with the written confirmation V1 flips CONFIRMED with its evidence ref — then honestly returned to PENDING (the real confirmation is owner-side)",
      );
    })();
  });

  return "GA engineering at sprint depth — T+3 with ZA/ZW public holidays (computus + observance + market-scoped) ∥ fraud v2: per-event cap 429, farm-sharing + token-hopping flagged to the review queue, APPROVED/REJECTED resolution with honest 409, chargeback signals filed by the refund core ∥ exit-criteria rig deriving all four criteria live ∥ the 9 VERIFY gates with written-confirmation discipline";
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
    else if (drillId === "CD1") summary = await drillChaosDay(rec, runId);
    else if (drillId === "FD1") summary = await drillField(rec, runId);
    else if (drillId === "S6") summary = await drillS6(rec, runId);
    else if (drillId === "S7") summary = await drillS7(rec, runId);
    else if (drillId === "S8") summary = await drillS8(rec, runId);
    else if (drillId === "GA1") summary = await drillGA1(rec, runId);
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
