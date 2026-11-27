/**
 * S06 — financial consistency negative tests.
 * LR05 (2026-11-26) §4, Task 5-b INDEPENDENT review battery.
 *
 * Independently exercises, through the REAL HTTP route wall:
 *  · duplicate-hold on the same order → 409 HOLD_EXISTS with ZERO state
 *    delta (inventory, ledger, order rows),
 *  · concurrent holds on the same seats / last unit → exactly one winner,
 *    loser intact, inventory decremented exactly once (no oversell),
 *  · authenticated checkout ownership (orders land on the authenticated
 *    fan; body fields cannot rebind fan_user_id),
 *  · gift-card liability invariant (journal == Σ balances) incl. tamper
 *    detection against the engine's own liability-check surface,
 *  · transfer claim replay → refused, credentials conserved,
 *  · payment-webhook HMAC walls: tampered signature / mutated body →
 *    rejected with zero effects; verified replay → deduped, exactly one
 *    money movement; partner-delivery HMAC verification (partners.ts).
 *
 * Harness rules per tests/README.md: env BEFORE dynamic import; the db
 * handle is imported dynamically too (a static import would hoist above
 * the env overrides and collide with the LIVE engine port).
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s06.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3024";
// LR05 remediation posture: this battery drives the seeded demo cast
// (demo-fan as FAN_A, demo-promoter, demo-staff) — the documented dev-rig
// opt-in (S01 fix). The default posture is what s01/s03-spoof certify.
process.env.ENGINE_DEMO_TOKENS = process.env.ENGINE_DEMO_TOKENS ?? "1";

import { rmSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;

await import("../src/index");
const { db } = await import("../src/db");
import { test, expect } from "bun:test";

/* ---- the seeded demo cast (demo fixture tokens, seed.ts:638–650) ---- */
const FAN_A = "demo-fan"; // u_fan (seeded)
const PROMOTER = "demo-promoter";
const STAFF = "demo-staff";

const auth = (token?: string): Record<string, string> =>
  token ? { authorization: `Bearer ${token}` } : {};
const post = (path: string, token: string | undefined, payload: unknown) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...auth(token) },
    body: JSON.stringify(payload),
  });
const get = (path: string, token?: string) => fetch(`${base}${path}`, { headers: auth(token) });
const j = async (r: Response) => (await r.json()) as Record<string, any>;

/* ---- fresh fans B and C (real accounts with session tokens) ---- */
async function registerFan(email: string, name: string): Promise<string> {
  const res = await post("/api/auth/register", undefined, { email, password: "s06-battery-pass", name });
  expect(res.status).toBe(201);
  const b = await j(res);
  return b.token as string;
}
const uniq = () => randomBytes(4).toString("hex");
const FAN_B = await registerFan(`s06-b-${uniq()}@example.test`, "S06 Fan B");
const FAN_C = await registerFan(`s06-c-${uniq()}@example.test`, "S06 Fan C");

/* ---- journey helpers (order → captcha-gated hold → intent → webhook) ---- */
const GA_EVENT = "harare-afrobeat-nights"; // virgin GA house (tier_afro_std)
const SEAT_EVENT = "harare-jazz-lounge"; // virgin seat-level house
const GA_TIER = "tier_afro_std";

async function solveCaptcha(): Promise<{ captcha_id: string; captcha_answer: number }> {
  const c = await j(await get("/api/captcha"));
  const [a, rest] = String(c.question).split("+");
  return { captcha_id: c.captcha_id, captcha_answer: Number(a) + Number(rest.split("=")[0]) };
}

async function createOrder(token: string, slug: string, tierId: string, opts: { qty?: number; seatIds?: string[] } = {}) {
  const res = await post("/api/orders", token, {
    slug,
    tier_id: tierId,
    ...(opts.seatIds ? { seat_ids: opts.seatIds } : { qty: opts.qty ?? 1 }),
    device_token: `dev-${token.slice(0, 6)}-${uniq()}`,
  });
  expect(res.status).toBe(201);
  const b = await j(res);
  expect(b.queued).toBe(false);
  return b.order as { order_id: string; state: string };
}

async function hold(token: string, orderId: string) {
  const cap = await solveCaptcha();
  return post("/api/holds", token, { order_id: orderId, ...cap });
}

async function payIntent(token: string, orderId: string) {
  const res = await post("/api/payments/intents", token, { order_id: orderId, rail: "paynow" });
  expect(res.status).toBe(201);
  const b = await j(res);
  return b.intent as { intent_id: string; provider_txn_id: string; amount_minor: number; ccy: string };
}

/** Sandbox rail wall (rails.ts:71–81): HMAC-SHA512 over `int-sandbox|guid|body`
 * with the seeded sandbox demo secret — the exact contract signWebhook builds. */
const signPaynow = (bodyStr: string) => {
  const guid = "sandbox-guid";
  const sig = createHmac("sha512", "sandbox-paynow-secret").update(`int-sandbox|${guid}|${bodyStr}`).digest("hex");
  return { "x-paynow-guid": guid, "x-paynow-signature": sig };
};
const fireWebhook = (headers: Record<string, string>, bodyStr: string) =>
  fetch(`${base}/api/webhooks/paynow`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: bodyStr });

/** Full buy journey ending in a VERIFIED capture (returns order + right ids). */
async function buyTicket(token: string, slug = GA_EVENT, tierId = GA_TIER) {
  const order = await createOrder(token, slug, tierId, { qty: 1 });
  const holdRes = await hold(token, order.order_id);
  expect(holdRes.status).toBe(201);
  const intent = await payIntent(token, order.order_id);
  const eventId = `paynow-evt-${randomBytes(4).toString("hex")}`;
  const bodyStr = JSON.stringify({ reference: eventId, provider_txn_id: intent.provider_txn_id, status: "paid" });
  const res = await fireWebhook(signPaynow(bodyStr), bodyStr);
  expect(res.status).toBe(200);
  expect((await j(res)).outcome).toBe("captured");
  return { order, intent, eventId, bodyStr };
}

/* ---- state snapshot helpers (the engine's own tables) ---- */
const q1 = (sql: string, ...args: unknown[]) => db.query(sql).get(...args) as any;
const remainingOf = (tierId: string) => q1("SELECT remaining FROM tiers WHERE id = ?", tierId).remaining;
const holdRows = (orderId: string) => db.query("SELECT id, qty, state, expires_at FROM holds WHERE order_id = ?").all(orderId) as any[];
const orderRow = (orderId: string) => q1("SELECT * FROM orders WHERE id = ?", orderId);
const ledgerCount = (kind: string, needle: string) =>
  q1("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = ? AND payload_json LIKE ?", kind, `%${needle}%`).c;
const receiptsFor = (eventId: string) => q1("SELECT COUNT(*) AS c FROM webhook_receipts WHERE rail = 'paynow' AND provider_event_id = ?", eventId).c;
const rejectedCount = () => q1("SELECT rejected_webhooks FROM rails_state WHERE rail = 'paynow'").rejected_webhooks;
const rightsFor = (orderId: string) => db.query("SELECT id, status, holder_label, chain_count FROM admission_rights WHERE order_id = ?").all(orderId) as any[];
const liabilityCheck = async () => j(await get("/api/giftcards/liability-check"));

/* =====================================================================
 * 1. authenticated checkout ownership
 * ===================================================================== */

test("S06.01 an order placed while authenticated lands on the AUTHENTICATED fan (spoof fields ignored)", async () => {
  // fan A (seeded demo-fan) and fan B (registered) each place an order
  const orderA = await createOrder(FAN_A, GA_EVENT, GA_TIER, { qty: 1 });
  const orderB = await createOrder(FAN_B, GA_EVENT, GA_TIER, { qty: 1 });
  // the binding is server-side: the authenticated principal, never the body
  const spoof = await post("/api/orders", FAN_A, {
    slug: GA_EVENT,
    tier_id: GA_TIER,
    qty: 1,
    fan_user_id: "u_staff", // a spoofed rebinding attempt
    device_token: `dev-spoof-${uniq()}`,
  });
  expect(spoof.status).toBe(201);
  const spoofOrder = (await j(spoof)).order as { order_id: string };

  expect(orderRow(orderA.order_id).fan_user_id).toBe("u_fan");
  expect(orderRow(orderB.order_id).fan_user_id).not.toBe("u_fan"); // B's own fresh account id
  const bUser = q1("SELECT id FROM users WHERE email LIKE ?", `s06-b-%`).id;
  expect(orderRow(orderB.order_id).fan_user_id).toBe(bUser);
  expect(orderRow(spoofOrder.order_id).fan_user_id).toBe("u_fan"); // NOT u_staff
  // fan B cannot see A's order in their own history surface
  const bHistory = await j(await get("/api/orders", FAN_B));
  const bIds = (bHistory.orders as any[]).map((o) => o.order_id);
  expect(bIds).not.toContain(orderA.order_id);
});

/* =====================================================================
 * 2. duplicate hold on the SAME order — 409 HOLD_EXISTS, zero state delta
 * ===================================================================== */

test("S06.02 duplicate hold on the same order: 409 HOLD_EXISTS and ZERO state delta", async () => {
  const order = await createOrder(FAN_A, GA_EVENT, GA_TIER, { qty: 2 });
  const first = await hold(FAN_A, order.order_id);
  expect(first.status).toBe(201);
  expect(orderRow(order.order_id).state).toBe("HELD");

  // snapshot EVERYTHING money/inventory-relevant before the abuse
  const snap = {
    tierRemaining: remainingOf(GA_TIER),
    holds: holdRows(order.order_id),
    order: orderRow(order.order_id),
    ledgerHoldPlaced: ledgerCount("hold_placed", order.order_id),
    intents: q1("SELECT COUNT(*) AS c FROM intents WHERE order_id = ?", order.order_id).c,
    captchaRows: q1("SELECT COUNT(*) AS c FROM captcha WHERE used = 1").c,
  };

  // the duplicate hold attempt — with a FRESH valid captcha, so the only
  // thing that can refuse it is the duplicate-hold guard itself
  const dup = await hold(FAN_A, order.order_id);
  expect(dup.status).toBe(409);
  const dupBody = await j(dup);
  expect(dupBody.error).toBe("HOLD_EXISTS");

  // zero state delta: inventory, holds, order, ledger, intents, captchas
  expect(remainingOf(GA_TIER)).toBe(snap.tierRemaining);
  expect(holdRows(order.order_id)).toEqual(snap.holds); // still exactly ONE hold row
  const after = orderRow(order.order_id);
  expect(after.state).toBe(snap.order.state);
  expect(after.updated_at).toBe(snap.order.updated_at);
  expect(ledgerCount("hold_placed", order.order_id)).toBe(snap.ledgerHoldPlaced);
  expect(q1("SELECT COUNT(*) AS c FROM intents WHERE order_id = ?", order.order_id).c).toBe(snap.intents);
  expect(q1("SELECT COUNT(*) AS c FROM captcha WHERE used = 1").c).toBe(snap.captchaRows);
});

/* =====================================================================
 * 3. concurrent holds on the SAME seats — exactly one winner
 * ===================================================================== */

test("S06.03 two fans race the SAME seat picks: one 201, one 409 SEATS_TAKEN, inventory moves once", async () => {
  const stallsTier = "tier_jazz_st";
  const picks = (db
    .query("SELECT id FROM seats WHERE tier_id = ? AND status = 'FREE' ORDER BY section, row_label, seat_num LIMIT 2")
    .all(stallsTier) as { id: string }[]).map((r) => r.id);
  const remainingBefore = remainingOf(stallsTier);

  const orderA = await createOrder(FAN_A, SEAT_EVENT, stallsTier, { seatIds: picks });
  const orderB = await createOrder(FAN_B, SEAT_EVENT, stallsTier, { seatIds: picks });

  const [ra, rb] = await Promise.all([hold(FAN_A, orderA.order_id), hold(FAN_B, orderB.order_id)]);
  const statuses = [ra.status, rb.status].sort();
  expect(statuses).toEqual([201, 409]);
  const loserRes = ra.status === 409 ? ra : rb;
  const loserOrder = ra.status === 409 ? orderA : orderB;
  const winnerOrder = ra.status === 201 ? orderA : orderB;
  const loserBody = await j(loserRes);
  expect(loserBody.error).toBe("SEATS_TAKEN");

  // the loser's order is INTACT: still NEW, no hold row, no ledger event
  expect(orderRow(loserOrder.order_id).state).toBe("NEW");
  expect(holdRows(loserOrder.order_id)).toHaveLength(0);
  expect(ledgerCount("hold_placed", loserOrder.order_id)).toBe(0);

  // the winner holds exactly 2 seats; inventory decremented EXACTLY once
  const winnerHolds = holdRows(winnerOrder.order_id);
  expect(winnerHolds).toHaveLength(1);
  expect(winnerHolds[0].qty).toBe(2);
  expect(remainingOf(stallsTier)).toBe(remainingBefore - 2);
  const seatStates = db
    .query(`SELECT status, COUNT(*) AS c FROM seats WHERE id IN (${picks.map(() => "?").join(",")}) GROUP BY status`)
    .all(...picks) as { status: string; c: number }[];
  expect(seatStates).toEqual([{ status: "HELD", c: 2 }]);
  // exactly ONE hold_placed ledger event for the contested pair
  expect(ledgerCount("hold_placed", winnerOrder.order_id)).toBe(1);
  expect(ledgerCount("hold_placed", loserOrder.order_id)).toBe(0);
});

/* =====================================================================
 * 4. the last unit — unseated tier race (no oversell, no negative stock)
 * ===================================================================== */

test("S06.04 two fans race the LAST ticket: one 201, one 409 SOLD_OUT, remaining never negative", async () => {
  // a promoter-built house with exactly ONE saleable unit
  const created = await post("/api/promoter/events", PROMOTER, {
    title: `S06 Soldout Arena ${uniq()}`,
    market: "ZW",
    tiers: [{ name: "Last Seat", price_minor: 1500, remaining: 1, per_order_limit: 1 }],
  });
  expect(created.status).toBe(201);
  const slug = (await j(created)).created.slug as string;
  const tierId = q1("SELECT t.id FROM tiers t JOIN events e ON e.id = t.event_id WHERE e.slug = ?", slug).id;
  expect(remainingOf(tierId)).toBe(1);

  const orderA = await createOrder(FAN_A, slug, tierId, { qty: 1 });
  const orderB = await createOrder(FAN_B, slug, tierId, { qty: 1 });
  const [ra, rb] = await Promise.all([hold(FAN_A, orderA.order_id), hold(FAN_B, orderB.order_id)]);
  const statuses = [ra.status, rb.status].sort();
  expect(statuses).toEqual([201, 409]);
  const loserRes = ra.status === 409 ? ra : rb;
  expect((await j(loserRes)).error).toBe("SOLD_OUT");

  // exactly one hold consumed the unit; remaining is 0, NEVER below
  expect(remainingOf(tierId)).toBe(0);
  const heldQty = q1("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE tier_id = ?", tierId).q;
  expect(heldQty).toBe(1);
  const negative = db.query("SELECT COUNT(*) AS c FROM tiers WHERE remaining < 0").get() as { c: number };
  expect(negative.c).toBe(0);
});

/* =====================================================================
 * 5. payment-webhook HMAC wall: tamper → rejected with zero effects
 * ===================================================================== */

test("S06.05 tampered webhook signature: 400 SIGNATURE_INVALID, no capture, no receipt, counter incremented", async () => {
  const order = await createOrder(FAN_A, GA_EVENT, GA_TIER, { qty: 1 });
  expect((await hold(FAN_A, order.order_id)).status).toBe(201);
  const intent = await payIntent(FAN_A, order.order_id);

  const eventId = `paynow-evt-${randomBytes(4).toString("hex")}`;
  const bodyStr = JSON.stringify({ reference: eventId, provider_txn_id: intent.provider_txn_id, status: "paid" });
  const signed = signPaynow(bodyStr);
  const rejectedBefore = rejectedCount();

  // flip the last hex char of a correct-length signature
  const last = signed["x-paynow-signature"].slice(-1);
  const flipped = last === "a" ? "b" : "a";
  const tampered = { ...signed, "x-paynow-signature": signed["x-paynow-signature"].slice(0, -1) + flipped };
  const res = await fireWebhook(tampered, bodyStr);
  expect(res.status).toBe(400);
  const b = await j(res);
  expect(b.error).toBe("SIGNATURE_INVALID");

  // zero effects: order still PAYMENT_PENDING, hold ACTIVE, no receipt, counter +1
  expect(orderRow(order.order_id).state).toBe("PAYMENT_PENDING");
  expect(holdRows(order.order_id)[0].state).toBe("ACTIVE");
  expect(receiptsFor(eventId)).toBe(0);
  expect(ledgerCount("payment_captured", intent.provider_txn_id)).toBe(0);
  expect(rejectedCount()).toBe(rejectedBefore + 1);
});

test("S06.06 mutated BODY under a valid signature: rejected — the HMAC is message-bound", async () => {
  const order = await createOrder(FAN_B, GA_EVENT, GA_TIER, { qty: 1 });
  expect((await hold(FAN_B, order.order_id)).status).toBe(201);
  const intent = await payIntent(FAN_B, order.order_id);
  const rejectedBefore = rejectedCount();

  const eventId = `paynow-evt-${randomBytes(4).toString("hex")}`;
  // sign body1 (the honest capture), then swap in body2 with the amount-shaped
  // payload tampered (status flipped) under body1's valid signature
  const body1 = JSON.stringify({ reference: eventId, provider_txn_id: intent.provider_txn_id, status: "paid" });
  const body2 = JSON.stringify({ reference: eventId, provider_txn_id: intent.provider_txn_id, status: "failed", amount: 999999 });
  const res = await fireWebhook(signPaynow(body1), body2);
  expect(res.status).toBe(400);
  expect((await j(res)).error).toBe("SIGNATURE_INVALID");

  expect(orderRow(order.order_id).state).toBe("PAYMENT_PENDING"); // untouched
  expect(receiptsFor(eventId)).toBe(0);
  expect(rejectedCount()).toBe(rejectedBefore + 1);
  // clean up: complete this order honestly so later snapshots stay tidy
  const okBody = JSON.stringify({ reference: `paynow-evt-${randomBytes(4).toString("hex")}`, provider_txn_id: intent.provider_txn_id, status: "paid" });
  const ok = await fireWebhook(signPaynow(okBody), okBody);
  expect(ok.status).toBe(200);
  expect((await j(ok)).outcome).toBe("captured");
});

/* =====================================================================
 * 6. verified capture + REPLAY — exactly one money movement
 * ===================================================================== */

test("S06.07 webhook replay with the same event id: deduped, exactly ONE capture in the ledger", async () => {
  const { order, intent, eventId, bodyStr } = await buyTicket(FAN_A);
  expect(orderRow(order.order_id).state).toBe("PAID_ISSUED");
  expect(holdRows(order.order_id)[0].state).toBe("CONSUMED");
  expect(rightsFor(order.order_id)).toHaveLength(1); // qty 1 → 1 right issued

  // the REPLAY: byte-identical signed webhook, same provider event id
  const replay = await fireWebhook(signPaynow(bodyStr), bodyStr);
  expect(replay.status).toBe(200);
  const rb = await j(replay);
  expect(rb.deduped).toBe(true);
  expect(rb.outcome).toBe("already_settled");

  // exactly one receipt, exactly one payment_captured, order still PAID_ISSUED
  expect(receiptsFor(eventId)).toBe(1);
  expect(ledgerCount("payment_captured", intent.provider_txn_id)).toBe(1);
  expect(orderRow(order.order_id).state).toBe("PAID_ISSUED");
  expect(rightsFor(order.order_id)).toHaveLength(1); // no double issuance
});

/* =====================================================================
 * 7. gift-card liability invariant (journal == Σ card balances)
 * ===================================================================== */

test("S06.08 gift card issue→redeem keeps the liability invariant green and the balance public surface masked", async () => {
  const before = await liabilityCheck();
  expect(before.ok).toBe(true);

  const issue = await post("/api/giftcards/issue", FAN_A, { amount_minor: 5000, ccy: "USD", recipient_label: "S06 Gift Test" });
  expect(issue.status).toBe(201);
  const card = (await j(issue)).card as { id: string; code: string; balance_minor: number };
  expect(card.balance_minor).toBe(5000);

  const afterIssue = await liabilityCheck();
  expect(afterIssue.ok).toBe(true);
  expect(afterIssue.liability_minor).toBe(before.liability_minor + 5000);
  expect(afterIssue.card_balances_minor).toBe(afterIssue.liability_minor);

  const redeem = await post("/api/giftcards/redeem", FAN_A, { code: card.code, amount_minor: 2000 });
  expect(redeem.status).toBe(200);
  const rb = await j(redeem);
  expect(rb.redeemed_minor).toBe(2000);
  expect(rb.card.balance_minor).toBe(3000);

  const afterRedeem = await liabilityCheck();
  expect(afterRedeem.ok).toBe(true);
  expect(afterRedeem.liability_minor).toBe(afterIssue.liability_minor - 2000);
  expect(afterRedeem.card_balances_minor).toBe(afterRedeem.liability_minor);

  // the PUBLIC balance page masks the code (E15) but shows the live balance
  const pub = await j(await get(`/api/giftcards/balance?code=${card.code}`));
  expect(pub.balance_minor).toBe(3000);
  expect(pub.code).not.toBe(card.code); // masked, never the full code
});

test("S06.09 redemption refusals are named and leave ZERO state delta", async () => {
  const issue = await post("/api/giftcards/issue", FAN_A, { amount_minor: 1000, ccy: "USD" });
  const card = (await j(issue)).card as { code: string };
  const snap = q1("SELECT balance_minor, state FROM gift_cards WHERE code = ?", card.code);

  // over-balance
  const over = await post("/api/giftcards/redeem", FAN_A, { code: card.code, amount_minor: 1001 });
  expect(over.status).toBe(422);
  expect((await j(over)).error).toBe("GIFT_CARD_INSUFFICIENT");
  // non-positive amount
  const zero = await post("/api/giftcards/redeem", FAN_A, { code: card.code, amount_minor: 0 });
  expect(zero.status).toBe(422);
  expect((await j(zero)).error).toBe("GIFT_CARD_AMOUNT_INVALID");
  // unknown code
  const unknown = await post("/api/giftcards/redeem", FAN_A, { code: "THGC-NOPE-0000", amount_minor: 100 });
  expect(unknown.status).toBe(404);
  // the lapsed DEMO card flips EXPIRED on read and refuses (410)
  const expired = await post("/api/giftcards/redeem", FAN_A, { code: "THGC-DEMO-0003", amount_minor: 100 });
  expect(expired.status).toBe(410);
  expect((await j(expired)).error).toBe("GIFT_CARD_EXPIRED");

  // zero delta on the abused card + the invariant still green
  expect(q1("SELECT balance_minor, state FROM gift_cards WHERE code = ?", card.code)).toEqual(snap);
  const lc = await liabilityCheck();
  expect(lc.ok).toBe(true);
});

test("S06.10 concurrent double-redeem of the full balance: exactly one redemption lands", async () => {
  const issue = await post("/api/giftcards/issue", FAN_A, { amount_minor: 1000, ccy: "USD" });
  const card = (await j(issue)).card as { id: string; code: string };
  // two different fans race the SAME code for the SAME full amount
  const [ra, rb] = await Promise.all([
    post("/api/giftcards/redeem", FAN_A, { code: card.code, amount_minor: 1000 }),
    post("/api/giftcards/redeem", FAN_B, { code: card.code, amount_minor: 1000 }),
  ]);
  const statuses = [ra.status, rb.status].sort();
  expect(statuses).toEqual([200, 422]); // one success, one honest insufficiency/exhaustion
  const loser = await j(ra.status === 200 ? rb : ra);
  expect(["GIFT_CARD_INSUFFICIENT", "GIFT_CARD_EXHAUSTED", "GIFT_CARD_REDEEM_RACE"]).toContain(loser.error);

  const after = q1("SELECT balance_minor, state FROM gift_cards WHERE id = ?", card.id);
  expect(after.balance_minor).toBe(0);
  expect(after.state).toBe("REDEEMED"); // never below zero, never double-spent
  const redeemTxns = q1("SELECT COUNT(*) AS c FROM gift_card_txn WHERE card_id = ? AND kind = 'REDEEM'", card.id).c;
  expect(redeemTxns).toBe(1); // exactly ONE redeem journal line
  const lc = await liabilityCheck();
  expect(lc.ok).toBe(true);
});

test("S06.11 un-journaled balance tampering is DETECTED by the engine's liability check", async () => {
  const clean = await liabilityCheck();
  expect(clean.ok).toBe(true);

  // tamper 1: an entire un-journaled card row (balance with no journal pair)
  db.run(
    `INSERT INTO gift_cards (id, code, initial_minor, balance_minor, ccy, state, issued_at, expires_at, event_id, purchaser_user_id, recipient_label)
     VALUES ('gc_tamper_s06', 'THGC-TMPR-0001', 7777, 7777, 'USD', 'ACTIVE', ?, ?, NULL, 'u_fan', 'Tamper Probe')`,
    [new Date().toISOString(), new Date(Date.now() + 86_400_000).toISOString()],
  );
  const tampered = await liabilityCheck();
  expect(tampered.ok).toBe(false); // Σ card balances EXCEEDS the journal liability
  expect(tampered.card_balances_minor).toBe(clean.card_balances_minor + 7777);
  expect(tampered.liability_minor).toBe(clean.liability_minor); // journal untouched
  db.run("DELETE FROM gift_cards WHERE id = 'gc_tamper_s06'");
  expect((await liabilityCheck()).ok).toBe(true); // restored

  // tamper 2: silently bump a LIVE card's balance without a journal event
  const victim = q1("SELECT id, balance_minor FROM gift_cards WHERE state = 'ACTIVE' AND balance_minor > 0 LIMIT 1");
  db.run("UPDATE gift_cards SET balance_minor = balance_minor + 123 WHERE id = ?", [victim.id]);
  expect((await liabilityCheck()).ok).toBe(false);
  db.run("UPDATE gift_cards SET balance_minor = balance_minor - 123 WHERE id = ?", [victim.id]);
  expect((await liabilityCheck()).ok).toBe(true); // restored
});

/* =====================================================================
 * 8. transfer claim replay + race (credential conservation)
 * ===================================================================== */

test("S06.12 transfer claim REPLAY is refused; the credential hand-off happens exactly once", async () => {
  const { order } = await buyTicket(FAN_A); // A owns 1 ACTIVE right
  const right = rightsFor(order.order_id)[0];
  expect(right.status).toBe("ACTIVE");

  const t = await post("/api/transfers", FAN_A, { right_id: right.id });
  expect(t.status).toBe(201);
  const code = (await j(t)).claim_code as string;
  // while OPEN the holder's own right is fail-closed
  expect(rightsFor(order.order_id)[0].status).toBe("REVOKED");

  // the holder cannot self-claim their own open transfer
  const self = await post("/api/transfers/claim", FAN_A, { code });
  expect(self.status).toBe(409);
  expect((await j(self)).error).toBe("TRANSFER_SELF");

  // fan B claims — the hand-off commits
  const claim = await post("/api/transfers/claim", FAN_B, { code });
  expect(claim.status).toBe(200);
  const cb = await j(claim);
  expect(cb.right_id_old).toBe(right.id);
  const rights = rightsFor(order.order_id);
  expect(rights).toHaveLength(2); // old TRANSFERRED + new ACTIVE — exactly once
  const oldRight = rights.find((r) => r.id === right.id)!;
  const newRight = rights.find((r) => r.id !== right.id)!;
  expect(oldRight.status).toBe("TRANSFERRED");
  expect(newRight.status).toBe("ACTIVE");
  expect(newRight.chain_count).toBe(oldRight.chain_count); // old moved to chain+1, new carries it
  expect(newRight.chain_count).toBe(right.chain_count + 1);

  // REPLAY: B claims again; fan C tries the same spent code — both refused
  const replayB = await post("/api/transfers/claim", FAN_B, { code });
  expect(replayB.status).toBe(409);
  expect((await j(replayB)).error).toBe("ALREADY_CLAIMED");
  const replayC = await post("/api/transfers/claim", FAN_C, { code });
  expect(replayC.status).toBe(409);
  expect((await j(replayC)).error).toBe("ALREADY_CLAIMED");

  // zero delta after the replays: still exactly 2 rights, claim row single-winner
  expect(rightsFor(order.order_id)).toHaveLength(2);
  const claimRow = q1("SELECT state, claimed_by FROM pass_claims WHERE code = ?", code);
  expect(claimRow.state).toBe("CLAIMED");
  expect(claimRow.claimed_by).toBe(q1("SELECT id FROM users WHERE email LIKE ?", "s06-b-%").id);
});

test("S06.13 concurrent claim race on one open transfer: exactly one hand-off", async () => {
  const { order } = await buyTicket(FAN_B); // B owns 1 ACTIVE right this time
  const right = rightsFor(order.order_id)[0];
  const t = await post("/api/transfers", FAN_B, { right_id: right.id });
  const code = (await j(t)).claim_code as string;

  // fans A and C race the SAME claim code in parallel
  const [ra, rc] = await Promise.all([
    post("/api/transfers/claim", FAN_A, { code }),
    post("/api/transfers/claim", FAN_C, { code }),
  ]);
  const statuses = [ra.status, rc.status].sort();
  expect(statuses).toEqual([200, 409]);
  const loserBody = await j(ra.status === 409 ? ra : rc);
  expect(loserBody.error).toBe("ALREADY_CLAIMED");

  // exactly ONE new right minted (chain + 1), the old one TRANSFERRED
  const rights = rightsFor(order.order_id);
  expect(rights).toHaveLength(2);
  const newRights = rights.filter((r) => r.id !== right.id);
  expect(newRights).toHaveLength(1);
  expect(rights.find((r) => r.id === right.id)!.status).toBe("TRANSFERRED");
  const claimRow = q1("SELECT state FROM pass_claims WHERE code = ?", code);
  expect(claimRow.state).toBe("CLAIMED");
});

/* =====================================================================
 * 9. partner-delivery HMAC (partners.ts verify — message-bound .update())
 * ===================================================================== */

test("S06.14 partner webhook delivery: HMAC verifies on the honest payload, FAILS on tampering", async () => {
  // staff creates a subscription pointed at the engine's own sink
  const sub = await post("/api/partners/webhooks/subscriptions", STAFF, {
    name: "S06 verify probe",
    url: `http://127.0.0.1:${process.env.ENGINE_PORT}/api/partners/webhooks/sink`,
    events: ["event.published"],
  });
  expect(sub.status).toBe(201);
  const subId = (await j(sub)).subscription.id as string;

  // emit one event: a promoter event creation fires event.published
  const created = await post("/api/promoter/events", PROMOTER, { title: `S06 Partner Emitter ${uniq()}`, market: "ZW" });
  expect(created.status).toBe(201);

  // the delivery lands asynchronously (fire-and-forget) — poll for it
  let delivery: any = null;
  for (let i = 0; i < 40 && !delivery; i++) {
    await new Promise((r) => setTimeout(r, 50));
    delivery = q1("SELECT * FROM webhook_deliveries WHERE subscription_id = ? ORDER BY rowid DESC LIMIT 1", subId);
  }
  expect(delivery).toBeTruthy();
  const deliveryId = delivery.id as string;
  const payloadBefore = delivery.payload_json as string;

  // the honest delivery: recomputed HMAC over the STORED payload matches
  const honest = await j(await get(`/api/partners/webhooks/verify/${deliveryId}`, STAFF));
  expect(honest.match).toBe(true);
  expect(honest.expected).toBe(honest.provided);

  // tamper 1: mutate the stored payload (a receiver-side substitution)
  db.run("UPDATE webhook_deliveries SET payload_json = ? WHERE id = ?", [
    payloadBefore.replace("S06 Partner Emitter", "S06 TAMPERED Emitter"),
    deliveryId,
  ]);
  const tamperedPayload = await j(await get(`/api/partners/webhooks/verify/${deliveryId}`, STAFF));
  expect(tamperedPayload.match).toBe(false);
  expect(tamperedPayload.expected).not.toBe(tamperedPayload.provided);
  db.run("UPDATE webhook_deliveries SET payload_json = ? WHERE id = ?", [payloadBefore, deliveryId]);
  expect((await j(await get(`/api/partners/webhooks/verify/${deliveryId}`, STAFF))).match).toBe(true);

  // tamper 2: forge the signature column (valid shape, wrong digest)
  const m = /^t=(\d+),v1=([0-9a-f]+)$/.exec(delivery.signature as string)!;
  db.run("UPDATE webhook_deliveries SET signature = ? WHERE id = ?", [`t=${m[1]},v1=${"0".repeat(64)}`, deliveryId]);
  const forged = await j(await get(`/api/partners/webhooks/verify/${deliveryId}`, STAFF));
  expect(forged.match).toBe(false);
});

/* ---- LR05 §4 S06 (reviewer F-1, post-remediation): order-ownership at the
 * route wall — fan C must not hold, open an intent on, or pay fan B's order;
 * every refusal leaves ZERO state delta (the pre-LR05 engine admitted all
 * three legs). ---- */
test("s06 (LR05 F-1): fan C cannot hold fan B's order — 403 ORDER_NOT_YOURS, zero state delta", async () => {
  const order = await createOrder(FAN_B, GA_EVENT, GA_TIER);
  const cap = await solveCaptcha();
  const remainingBefore = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(GA_TIER) as { remaining: number }).remaining;
  const holdRowsBefore = (db.query("SELECT COUNT(*) AS n FROM holds WHERE order_id = ?").get(order.order_id) as { n: number }).n;
  const res = await post("/api/holds", FAN_C, { order_id: order.order_id, ...cap });
  const body = await j(res);
  expect(res.status).toBe(403);
  expect(body.error).toBe("ORDER_NOT_YOURS");
  // zero delta: order state, tier inventory, hold rows — all unchanged
  const orderRow = db.query("SELECT state FROM orders WHERE id = ?").get(order.order_id) as { state: string };
  expect(orderRow.state).toBe(order.state);
  const remainingAfter = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(GA_TIER) as { remaining: number }).remaining;
  expect(remainingAfter).toBe(remainingBefore);
  const holdRowsAfter = (db.query("SELECT COUNT(*) AS n FROM holds WHERE order_id = ?").get(order.order_id) as { n: number }).n;
  expect(holdRowsAfter).toBe(holdRowsBefore);
});

test("s06 (LR05 F-1): fan C cannot open a payment intent on fan B's order — 403 ORDER_NOT_YOURS, no intent row", async () => {
  const order = await createOrder(FAN_B, GA_EVENT, GA_TIER);
  const res = await post("/api/payments/intents", FAN_C, { order_id: order.order_id, rail: "paynow" });
  const body = await j(res);
  expect(res.status).toBe(403);
  expect(body.error).toBe("ORDER_NOT_YOURS");
  const intents = (db.query("SELECT COUNT(*) AS n FROM intents WHERE order_id = ?").get(order.order_id) as { n: number }).n;
  expect(intents).toBe(0);
});

test("s06 (LR05 F-1): fan C cannot pay fan B's live intent (sandbox console) — 403 ORDER_NOT_YOURS, zero capture", async () => {
  const order = await createOrder(FAN_B, GA_EVENT, GA_TIER);
  const holdRes = await hold(FAN_B, order.order_id);
  expect(holdRes.status).toBe(201); // the owner's hold is fine
  const intent = await payIntent(FAN_B, order.order_id); // the owner's intent is fine
  const res = await post("/api/sandbox/pay", FAN_C, { intent_id: intent.intent_id, outcome: "approve" });
  const body = await j(res);
  expect(res.status).toBe(403);
  expect(body.error).toBe("ORDER_NOT_YOURS");
  // zero capture: the intent is still LIVE, no payment_captured ledger event
  const intentRow = db.query("SELECT state FROM intents WHERE id = ?").get(intent.intent_id) as { state: string };
  expect(intentRow.state).toBe("LIVE");
  const captured = (db.query("SELECT COUNT(*) AS n FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?").get(intent.intent_id) as { n: number }).n;
  expect(captured).toBe(0);
});
