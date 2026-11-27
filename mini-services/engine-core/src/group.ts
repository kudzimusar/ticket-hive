/**
 * Split-pay group checkout — P2-S7 (2026-11-24), floor row 23: "Group
 * checkout (4–10, split pay)" (the TM-class catalog row, re-expressed
 * Africa-first: the group lead reserves the seats, every friend pays THEIR
 * OWN share on THEIR OWN rail — EcoCash here, M-Pesa there, a diaspora card
 * for the cousin abroad — and the passes issue only when the WHOLE group
 * has paid).
 *
 * The one-machine doctrine (view 32 / R4) holds: a group order is a REAL
 * order (kind GROUP) on the REAL path — the SAME waiting room + fraud v2
 * screen for the lead, the SAME captcha gate for every payer (channel-
 * blind: a share link has no bypass), the SAME rails behind the SAME
 * signed-webhook wall, the SAME ledger, the SAME recon. What splits is the
 * MONEY, never the machine:
 *
 *  - the LEAD creates the group (qty 4–10, one share per payer, each share
 *    1+ tickets, Σ == qty) and solves the SAME captcha-gated atomic hold
 *    (oversell impossible by construction); the group hold carries a
 *    LONGER window (GROUP_WINDOW_SECS) because collecting 4–10 payments is
 *    not an 8-minute job — inventory honesty is kept by fail-closure
 *    (below), not by pretending friends pay fast;
 *  - the SLICES are frozen at hold time: the group face (discounted, if a
 *    promo code rides the order) splits across shares by ticket count with
 *    largest-remainder cent-exactness — Σ face slices == group face
 *    EXACTLY, always; each share's fan fee + VAT recompute on ITS slice
 *    (a payer sees their own itemized all-in, rail cost included, before
 *    they pay — view 12 anti-drip, per payer);
 *  - every PAYER pays their own share: claim-token share links, per-payer
 *    fraud screen + captcha, per-share payment intent on the payer's
 *    chosen rail — a group can ride two, three, four different rails at
 *    once (the split-pay proof the drill asserts);
 *  - FAIL-CLOSED until complete: nothing issues while any share is unpaid
 *    (zero rights mid-group — the drill asserts it), and if the window
 *    lapses short of complete, the honest unwind fires: captured shares
 *    auto-refund to the cent (the shared refund core), pending shares
 *    release, inventory returns EXACTLY, the group_unwound memo names it,
 *    and a late webhook rides the late-money auto-refund path — money
 *    never vanishes and a reclaimed seat never double-issues;
 *  - on completion: ONE inventory commit (order_committed, qty tickets) and
 *    ONE rotating-code right per share mapped to its payer
 *    (group_share_rights) — so a later per-share refund revokes exactly
 *    that payer's passes and nobody else's (the refund core is
 *    group-aware; a full-group unwind revokes everything and the order
 *    REVERSES).
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";
// REMEDIATION (review 5-a, MEDIUM-2): group checkout is a public commerce
// consumer (directive §7.2) — the same publication predicate as order-core.
import { commerceEventVisible } from "./catalog/publication";
import type { AuthUser } from "./auth";
import { appendEvent } from "./ledger";
import { bps, quote as quoteCore, railsForMarket, VAT_BPS, WHT_BPS, FAN_FEE_BPS, CLIENT_FEE_BPS, PAYMENTS_MARGIN_BPS, RAILS, type Market, type RailId, type PriceQuote } from "./pricing";
import { checkOrderFraud, enqueueReview, recordCaptchaAttempt } from "./fraud";
import { commitPromoRedemption, reservePromoRedemption, validatePromo, pendingPromoForOrder, releasePromoRedemptions, type PromoRow } from "./promo";
import { issueRightsPerHolder } from "./pass";
import { claimSeats, releaseSeats } from "./seats";
import { refundInTx } from "./rails";
import { WAITING_ROOM_THRESHOLD } from "./order-core";

export const GROUP_MIN_QTY = 4; // floor row 23: "Group checkout (4–10, split pay)"
export const GROUP_MAX_QTY = 10;
export const MAX_SHARES = 10;
export const MIN_SHARE_TICKETS = 1;
/** The collection window: one hour to collect 4–10 payments (the sandbox
 * posture; per-market tuning is data-driven). Inventory honesty is kept by
 * fail-closure + the unwind, not by a short timer. */
export const GROUP_WINDOW_SECS = 3600;

export type GroupError = { ok: false; code: string; message: string; status: number };
export type GroupResult<T> = { ok: true; value: T } | GroupError;
const fail = (code: string, message: string, status: number): GroupError => ({ ok: false, code, message, status });

export interface ShareInput {
  payer_label: string;
  tickets: number;
}

export interface ShareRow {
  id: string;
  order_id: string;
  event_id: string;
  tier_id: string;
  share_index: number;
  tickets: number;
  payer_label: string;
  payer_user_id: string | null;
  payer_device: string;
  state: "PENDING" | "PAYING" | "CAPTURED" | "RELEASED" | "REFUNDED";
  rail: string | null;
  intent_id: string | null;
  amount_minor: number | null;
  quote_json: string | null;
  claim_token: string;
  paid_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
}

export const shareById = (id: string): ShareRow | undefined =>
  db.query("SELECT * FROM group_shares WHERE id = ?").get(id) as ShareRow | undefined;

const sharesOfOrder = (orderId: string): ShareRow[] =>
  db.query("SELECT * FROM group_shares WHERE order_id = ? ORDER BY share_index").all(orderId) as ShareRow[];

/* ---------------- largest-remainder splitting (integer, cent-exact) ---------------- */

/** Split `total` across `weights` so Σ parts == total EXACTLY (floor each,
 * remainder cents to the largest fractional parts, deterministic tiebreak
 * by index). The pinned rule for face slices and discount slices — the
 * same discipline as proRataLines, applied at freeze time. */
export function splitByWeights(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const parts = weights.map((w, i) => {
    const exact = total * w;
    return { i, floor: Math.floor(exact / sum), rem: exact % sum };
  });
  let left = total - parts.reduce((a, p) => a + p.floor, 0);
  const order = [...parts].sort((a, b) => b.rem - a.rem || a.i - b.i);
  const by = new Map(parts.map((p) => [p.i, p.floor]));
  for (const p of order) {
    if (left <= 0) break;
    by.set(p.i, (by.get(p.i) ?? 0) + 1);
    left--;
  }
  return parts.map((p) => by.get(p.i) ?? 0);
}

/* ---------------- views ---------------- */

export interface ShareView {
  share_id: string;
  order_id: string;
  state: ShareRow["state"];
  payer_label: string;
  tickets: number;
  share_index: number;
  shares_total: number;
  shares_captured: number;
  /** The frozen slice + the per-rail all-in totals a payer chooses from. */
  slice: {
    list_face_minor: number;
    face_minor: number;
    fan_fee_minor: number;
    vat_minor: number;
    promo?: { code: string; discount_minor: number; funded_by: string };
  };
  rails: { id: RailId; label: string; total_minor: number }[];
  event: { slug: string; title: string; venue: string; city: string; starts_at: string; cover: string; currency: string; market: Market };
  tier: { id: string; name: string; price_minor: number };
  group_window_expires_at: string | null;
  paid_at: string | null;
  refunded_at: string | null;
}

/** Assemble a payer's itemized quote for one rail from the frozen slice. */
export function shareQuote(share: ShareRow, rail: RailId): PriceQuote {
  const frozen = JSON.parse(share.quote_json!) as {
    list_face: number; face: number; fan_fee: number; vat: number; tickets: number;
    promo?: { code: string; discount: number; funded_by: "PROMOTER" | "PLATFORM" };
  };
  const railCfg = RAILS[rail];
  const subtotal = frozen.face + frozen.fan_fee;
  const payment_line = bps(subtotal, railCfg.cost_bps) + railCfg.fixed_minor + bps(subtotal, PAYMENTS_MARGIN_BPS);
  const lines: PriceQuote["lines"] = [{ label: "face", amount: frozen.list_face }];
  if (frozen.promo && frozen.list_face - frozen.face > 0) lines.push({ label: "promo_discount", amount: -(frozen.list_face - frozen.face) });
  lines.push({ label: "fan_fee", amount: frozen.fan_fee });
  lines.push({ label: "payment_line", amount: payment_line });
  if (frozen.vat > 0) lines.push({ label: "vat", amount: frozen.vat });
  const eventRow = db.query("SELECT market, currency FROM events WHERE id = ?").get(share.event_id) as { market: Market; currency: string };
  const total = lines.reduce((a, l) => a + l.amount, 0);
  const q: PriceQuote = {
    market: eventRow.market,
    ccy: eventRow.currency,
    qty: frozen.tickets, lines, total, face: frozen.face, fan_fee: frozen.fan_fee,
    payment_line, vat: frozen.vat, client_fee: bps(frozen.face, CLIENT_FEE_BPS),
    payments_margin: bps(subtotal, PAYMENTS_MARGIN_BPS),
    ...(frozen.promo && frozen.list_face - frozen.face > 0
      ? { promo: { code: frozen.promo.code, kind: "PERCENT" as const, value: 0, funded_by: frozen.promo.funded_by, discount_minor: frozen.list_face - frozen.face, list_face_minor: frozen.list_face } }
      : {}),
  };
  return q;
}

export function shareView(share: ShareRow): ShareView {
  const event = db.query("SELECT slug, title, venue, city, starts_at, cover, currency, market FROM events WHERE id = ?").get(share.event_id) as any;
  const tier = db.query("SELECT id, name, price_minor FROM tiers WHERE id = ?").get(share.tier_id) as { id: string; name: string; price_minor: number };
  const order = db.query("SELECT state, promo_code FROM orders WHERE id = ?").get(share.order_id) as { state: string; promo_code: string | null };
  const hold = db.query("SELECT expires_at, state FROM holds WHERE order_id = ?").get(share.order_id) as { expires_at: string; state: string } | undefined;
  const frozen = JSON.parse(share.quote_json!) as { list_face: number; face: number; fan_fee: number; vat: number; promo?: { code: string; discount: number; funded_by: string } };
  const shares = sharesOfOrder(share.order_id);
  const rails = railsForMarket(event.market).map((r) => ({ id: r.id, label: r.label, total_minor: shareQuote(share, r.id).total }));
  return {
    share_id: share.id,
    order_id: share.order_id,
    state: share.state,
    payer_label: share.payer_label,
    tickets: share.tickets,
    share_index: share.share_index,
    shares_total: shares.length,
    shares_captured: shares.filter((s) => s.state === "CAPTURED" || s.state === "REFUNDED").length,
    slice: {
      list_face_minor: frozen.list_face,
      face_minor: frozen.face,
      fan_fee_minor: frozen.fan_fee,
      vat_minor: frozen.vat,
      ...(frozen.promo ? { promo: { code: frozen.promo.code, discount_minor: frozen.promo.discount, funded_by: frozen.promo.funded_by } } : {}),
    },
    rails,
    event: {
      slug: event.slug, title: event.title, venue: event.venue, city: event.city,
      starts_at: event.starts_at, cover: event.cover, currency: event.currency, market: event.market,
    },
    tier,
    group_window_expires_at: hold?.state === "ACTIVE" ? hold.expires_at : null,
    paid_at: share.paid_at,
    refunded_at: share.refunded_at,
  };
}

export function groupView(orderId: string, viewerId?: string | null) {
  const order = db.query("SELECT * FROM orders WHERE id = ?").get(orderId) as any;
  if (!order) return null;
  const event = db.query("SELECT slug, title, venue, city, starts_at, cover, currency, market FROM events WHERE id = ?").get(order.event_id) as any;
  const tier = db.query("SELECT id, name, price_minor FROM tiers WHERE id = ?").get(order.tier_id) as { id: string; name: string; price_minor: number };
  const hold = db.query("SELECT state, expires_at FROM holds WHERE order_id = ?").get(orderId) as { state: string; expires_at: string } | undefined;
  const shares = sharesOfOrder(orderId);
  const groupQuote = order.quote_json ? JSON.parse(order.quote_json) : null;
  return {
    order_id: order.id,
    state: order.state,
    kind: order.kind,
    qty: order.qty,
    promo_code: order.promo_code ?? null,
    lead_user_id: order.fan_user_id,
    is_lead: !!viewerId && order.fan_user_id === viewerId,
    window_expires_at: hold?.state === "ACTIVE" ? hold.expires_at : null,
    quote: groupQuote,
    captured_shares: shares.filter((s) => s.state === "CAPTURED" || s.state === "REFUNDED").length,
    shares_total: shares.length,
    event,
    tier,
    shares: shares.map((s) => ({
      share_id: s.id,
      share_index: s.share_index,
      payer_label: s.payer_label,
      tickets: s.tickets,
      state: s.state,
      rail: s.rail,
      amount_minor: s.amount_minor,
      paid_at: s.paid_at,
      // claim links are the LEAD's capability — only the lead's view carries them
      claim_token: viewerId && order.fan_user_id === viewerId ? s.claim_token : undefined,
      claim_url: viewerId && order.fan_user_id === viewerId ? `/?group=${order.id}&share=${s.id}&t=${s.claim_token}` : undefined,
    })),
    created_at: order.created_at,
    updated_at: order.updated_at,
  };
}

/* ---------------- step 1: create the group ---------------- */

export type GroupOrderResult =
  | { ok: true; queued: false; group: ReturnType<typeof groupView> }
  | { ok: true; queued: true; queue_ticket_id: string; position: number; order_id: string }
  | GroupError;

export function createGroupOrder(
  user: AuthUser,
  params: { slug: string; tier_id: string; qty?: number; shares?: ShareInput[]; promo_code?: string | null; device_token: string; fingerprint?: string | null },
): GroupOrderResult {
  const event = db.query("SELECT * FROM events WHERE slug = ?").get(params.slug) as any;
  if (!event) return fail("INVALID_EVENT", "event not found", 400);
  // REMEDIATION (review 5-a, MEDIUM-2): a hidden/unpublished event is
  // indistinguishable from a missing one at the group gate too (fail-closed
  // for fans; the admin operator class exempted, drill-rig/box-office).
  if (!commerceEventVisible(event, user)) return fail("INVALID_EVENT", "event not found", 400);
  const tier = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(params.tier_id, event.id) as any;
  if (!tier) return fail("INVALID_EVENT", "tier not found", 400);
  const qty = Math.floor(Number(params.qty ?? 0));
  if (qty < GROUP_MIN_QTY || qty > GROUP_MAX_QTY) {
    return fail("GROUP_QTY_BOUNDS", `group checkout is for ${GROUP_MIN_QTY}–${GROUP_MAX_QTY} tickets (floor row 23) — got ${qty}. Use the normal checkout for smaller orders.`, 422);
  }
  const shares = (params.shares ?? []).map((s, i) => ({
    payer_label: String(s.payer_label ?? "").trim().slice(0, 60) || `Friend ${i + 1}`,
    tickets: Math.floor(Number(s.tickets ?? 0)),
  }));
  if (shares.length < 2 || shares.length > MAX_SHARES) {
    return fail("GROUP_SHARES_BOUNDS", `a group needs 2–${MAX_SHARES} payers — got ${shares.length}`, 422);
  }
  if (shares.some((s) => s.tickets < MIN_SHARE_TICKETS)) {
    return fail("GROUP_SHARE_TICKETS", `every share needs at least ${MIN_SHARE_TICKETS} ticket`, 422);
  }
  if (shares.reduce((a, s) => a + s.tickets, 0) !== qty) {
    return fail("GROUP_SHARE_SUM", `the shares must cover the group exactly: Σ ${shares.reduce((a, s) => a + s.tickets, 0)} ≠ qty ${qty}`, 422);
  }
  // promo: cheap fail-fast checks at creation (the FULL battery — budget,
  // per-fan — fires at the hold, where the slices freeze)
  let promo: PromoRow | null = null;
  if (params.promo_code) {
    const check = validatePromo(event.id, tier.price_minor, qty, String(params.promo_code), user.id, { checkFan: false });
    if (!check.ok) return check;
    promo = check.value.promo;
  }
  // fraud v2 screen on the LEAD (channel-blind, same as every channel)
  const deviceToken = String(params.device_token ?? "anon");
  const fingerprint = params.fingerprint ? String(params.fingerprint).slice(0, 128) : null;
  const fraud = checkOrderFraud(deviceToken, fingerprint, event.id);
  if (!fraud.ok) {
    const code = fraud.reason === "PER_EVENT_CAP" ? "FRAUD_PER_EVENT_CAP" : fraud.reason === "FINGERPRINT" ? "FRAUD_FINGERPRINT" : fraud.reason === "BLOCKED" ? "FRAUD_BLOCKED" : "FRAUD_VELOCITY";
    return { ok: false, code, message: fraud.detail, status: fraud.reason === "BLOCKED" ? 403 : 429 };
  }
  // waiting room: the SAME bounded admission (a 10-seat hold is not small —
  // it queues with everyone else)
  const activeHolds = (db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE'").get() as { c: number }).c;
  const orderId = `ord_${randomBytes(8).toString("hex")}`;
  const correlationId = `corr_${randomBytes(8).toString("hex")}`;
  const queueDepth = (db.query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING'").get() as { c: number }).c;
  const createTx = db.transaction(() => {
    db.run(
      "INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, created_at, updated_at, kind, promo_code) VALUES (?,?,?,?,?,'NEW',?,?,?,?,?, 'GROUP', ?)",
      [orderId, correlationId, event.id, tier.id, qty, deviceToken, fingerprint, user.id, now(), now(), promo?.code ?? null],
    );
    shares.forEach((s, i) => {
      db.run(
        `INSERT INTO group_shares (id, order_id, event_id, tier_id, share_index, tickets, payer_label, payer_device, state, claim_token, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?, 'PENDING', ?, ?, ?)`,
        [`shr_${randomBytes(8).toString("hex")}`, orderId, event.id, tier.id, i + 1, s.tickets, s.payer_label, "", randomBytes(10).toString("hex"), now(), now()],
      );
    });
    if (fraud.flagged) enqueueReview(orderId, deviceToken, fingerprint, fraud.score, fraud.signals);
  });
  createTx();
  if (activeHolds >= WAITING_ROOM_THRESHOLD || queueDepth > 0) {
    const position = ((db.query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING'").get() as { c: number }).c) + 1;
    const ticketId = `qt_${randomBytes(6).toString("hex")}`;
    db.run("INSERT INTO queue_tickets (id, order_id, event_id, state, position, enqueued_at, lottery_key) VALUES (?,?,?,?,?,?,?)",
      [ticketId, orderId, event.id, "WAITING", position, now(), Math.random()]);
    return { ok: true, queued: true, queue_ticket_id: ticketId, position, order_id: orderId };
  }
  return { ok: true, queued: false, group: groupView(orderId, user.id) };
}

/* ---------------- step 2: the captcha-gated atomic hold + slice freeze ---------------- */

export type GroupHoldResult = { ok: true; group: ReturnType<typeof groupView> } | GroupError;

export function holdGroupSeats(
  user: AuthUser,
  params: { order_id: string; captcha_id: string; captcha_answer: string | number },
): GroupHoldResult {
  const order = db.query("SELECT * FROM orders WHERE id = ?").get(params.order_id) as any;
  if (!order) return fail("NOT_FOUND", "order not found", 404);
  if (order.kind !== "GROUP") return fail("INVALID_STATE", "not a group order", 409);
  if (order.state !== "NEW" && order.state !== "HELD") return fail("INVALID_STATE", `cannot hold from ${order.state}`, 409);
  // the SAME captcha gate defends the group hold (view 12 — no bot bypass)
  const captcha = db.query("SELECT * FROM captcha WHERE id = ?").get(params.captcha_id) as any;
  if (!captcha || captcha.used || captcha.answer !== String(params.captcha_answer ?? "").trim()) {
    if (captcha && !captcha.used) recordCaptchaAttempt(captcha.id, order.device_token, false);
    return fail("CAPTCHA_FAILED", "captcha gate failed (view 12)", 400);
  }
  // anti-squat: a device holds ONE live group per event (a group hold is up
  // to 10 seats — one device may not stack them)
  const squat = (db
    .query(
      `SELECT COUNT(*) AS c FROM holds h JOIN orders o ON o.id = h.order_id
       WHERE o.device_token = ? AND o.event_id = ? AND o.kind = 'GROUP' AND h.state = 'ACTIVE' AND o.id != ?`,
    )
    .get(order.device_token, order.event_id, order.id) as { c: number }).c;
  if (squat > 0) {
    return fail("GROUP_SQUAT", "this device already holds a live group for this event — one group at a time (anti-squat)", 429);
  }
  // the full promo battery fires HERE (the slices freeze here — the code
  // must be truly spendable now): budget + per-fan + window + scope
  const tier = db.query("SELECT * FROM tiers WHERE id = ?").get(order.tier_id) as any;
  const event = db.query("SELECT * FROM events WHERE id = ?").get(order.event_id) as any;
  let promoBasis: { promo: PromoRow; discount: number } | null = null;
  if (order.promo_code) {
    const check = validatePromo(order.event_id, tier.price_minor, order.qty, order.promo_code, order.fan_user_id);
    if (!check.ok) return check;
    promoBasis = { promo: check.value.promo, discount: check.value.discount_minor };
  }
  // atomic reserve — oversell impossible by construction (zero oversell, view 16)
  const res = db.run("UPDATE tiers SET remaining = remaining - ? WHERE id = ? AND remaining >= ?", [order.qty, order.tier_id, order.qty]);
  if (res.changes === 0) {
    return fail("SOLD_OUT", "insufficient inventory — group hold rejected, zero oversell invariant", 409);
  }
  const holdId = `hold_${randomBytes(8).toString("hex")}`;
  const expiresAt = new Date(Date.now() + GROUP_WINDOW_SECS * 1000).toISOString();
  const fencingToken = Date.now();
  // freeze the slices: group list face → (promo) → group face → per-share
  // largest-remainder face slices → per-slice fee + VAT → Σ EXACT
  const listFace = tier.price_minor * order.qty;
  const discount = promoBasis?.discount ?? 0;
  const face = listFace - discount;
  const shares = sharesOfOrder(order.id);
  const faceSlices = splitByWeights(face, shares.map((s) => s.tickets));
  const listFaceSlices = splitByWeights(listFace, shares.map((s) => s.tickets));
  const vatBps = VAT_BPS[event.market as Market] ?? 0;
  const tx = db.transaction(() => {
    db.run("UPDATE captcha SET used = 1 WHERE id = ?", [captcha.id]);
    db.run("INSERT INTO holds (id, order_id, event_id, tier_id, qty, state, fencing_token, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [holdId, order.id, order.event_id, order.tier_id, order.qty, "ACTIVE", fencingToken, expiresAt, now()]);
    // v2.7 (floor row 8): a group hold on a seated tier claims its seats
    // best-available in the same transaction (one order state machine — the
    // group's per-holder rights take these exact seats at the last share)
    const claimed = claimSeats({ tierId: order.tier_id, qty: order.qty, ref: holdId }).claimed;
    // THE inventory posting, exactly like the single-order hold (view 10): a
    // group hold moves REAL tier seats Avail → Held — without this event the
    // ledger drifts from the tiers (found live by the D1/CD1 battery the day
    // the group path landed; the backfill below healed the interim rows)
    appendEvent({ kind: "hold_placed", hold_id: holdId, order_id: order.id, seats: claimed.length ? claimed : Array.from({ length: order.qty }, (_, i) => `${order.tier_id}#${i + 1}`), expires_at: expiresAt });
    db.run("UPDATE orders SET state = 'HELD', updated_at = ? WHERE id = ?", [now(), order.id]);
    shares.forEach((s, i) => {
      const fanFee = bps(faceSlices[i], FAN_FEE_BPS);
      const vat = bps(fanFee, vatBps);
      const frozen = {
        list_face: listFaceSlices[i],
        face: faceSlices[i],
        fan_fee: fanFee,
        vat,
        tickets: s.tickets,
        ...(promoBasis ? { promo: { code: promoBasis.promo.code, discount: listFaceSlices[i] - faceSlices[i], funded_by: promoBasis.promo.funded_by } } : {}),
      };
      db.run("UPDATE group_shares SET amount_minor = ?, quote_json = ?, updated_at = ? WHERE id = ?",
        [faceSlices[i] + fanFee + vat, JSON.stringify(frozen), now(), s.id]);
    });
    if (promoBasis) {
      reservePromoRedemption({ order_id: order.id, promo: promoBasis.promo, discount_minor: discount, fan_key: order.fan_user_id, device_token: order.device_token });
    }
    // the group quote on the order row: the UNDISCOUNTED basis + promo facts
    // (each payer's rail adds its own payment line at pay time)
    const groupQ = quoteCore(event.market, railsForMarket(event.market)[0].id, tier.price_minor, order.qty, promoBasis ? { code: promoBasis.promo.code, kind: promoBasis.promo.kind, value: promoBasis.promo.value, funded_by: promoBasis.promo.funded_by } : undefined);
    db.run("UPDATE orders SET quote_json = ?, updated_at = ? WHERE id = ?", [JSON.stringify(groupQ), now(), order.id]);
    appendEvent({
      kind: "group_created", order_id: order.id, event_id: order.event_id, qty: order.qty, shares: shares.length,
      ...(promoBasis ? { promo_code: promoBasis.promo.code, discount } : {}),
    });
  });
  try {
    tx();
  } catch (e) {
    // the tier decrement is inside the tx — a throw rolls inventory back
    return fail("GROUP_HOLD_FAILED", e instanceof Error ? e.message : "hold failed", 500);
  }
  return { ok: true, group: groupView(order.id, user.id) };
}

/* ---------------- step 3: a payer pays their share ---------------- */

export type SharePayResult =
  | {
      ok: true;
      intent: { intent_id: string; provider_txn_id: string; rail: RailId; amount_minor: number; ccy: string; capture_model: string; sandbox_url: string };
      quote: PriceQuote;
      share: ShareView;
    }
  | GroupError;

export function payShare(
  user: AuthUser,
  params: { share_id: string; claim_token: string; rail: RailId; captcha_id: string; captcha_answer: string | number; device_token: string; payer_label?: string | null; fingerprint?: string | null },
): SharePayResult {
  const share = shareById(params.share_id);
  if (!share) return fail("NOT_FOUND", "share not found", 404);
  if (share.claim_token !== String(params.claim_token ?? "")) {
    return fail("SHARE_CLAIM_INVALID", "this share link is not valid — ask your group lead for a fresh link", 403);
  }
  const order = db.query("SELECT * FROM orders WHERE id = ?").get(share.order_id) as any;
  if (!order) return fail("NOT_FOUND", "group order not found", 404);
  // REMEDIATION (review 5-a, MEDIUM-2): a share of a hidden event cannot be
  // paid — the predicate is asserted at the pay gate like every consumer.
  {
    const payEvent = db.query("SELECT status, publication_status FROM events WHERE id = ?").get(order.event_id) as
      | { status: string; publication_status: string | null }
      | undefined;
    if (!payEvent || !commerceEventVisible(payEvent, user)) return fail("NOT_FOUND", "group order not found", 404);
  }
  if (order.state === "EXPIRED" || order.state === "REVERSED") {
    return fail("GROUP_WINDOW_CLOSED", `the group's collection window closed (order ${order.state}) — captured payments were auto-refunded, pending shares released`, 409);
  }
  if (order.state === "PAID_ISSUED") {
    return fail("GROUP_COMPLETE", "the whole group has already paid — check your passes", 409);
  }
  if (order.state !== "HELD" && order.state !== "PAYMENT_PENDING") {
    return fail("INVALID_STATE", `the group is ${order.state} — shares cannot be paid yet`, 409);
  }
  const hold = db.query("SELECT state, expires_at FROM holds WHERE order_id = ?").get(order.id) as { state: string; expires_at: string } | undefined;
  if (!hold || hold.state !== "ACTIVE" || new Date(hold.expires_at) <= new Date()) {
    return fail("GROUP_WINDOW_CLOSED", "the group's collection window has lapsed", 409);
  }
  if (share.state === "CAPTURED" || share.state === "REFUNDED") return fail("SHARE_ALREADY_PAID", `this share is ${share.state}`, 409);
  if (share.state === "RELEASED") return fail("SHARE_RELEASED", "this share was released when the group lapsed — ask the lead to start a new group", 409);
  if (share.state === "PAYING") return fail("SHARE_IN_FLIGHT", "a payment is already in flight for this share — retry after the rail answers", 409);
  const event = db.query("SELECT * FROM events WHERE id = ?").get(order.event_id) as any;
  const rail = params.rail;
  if (!railsForMarket(event.market).some((r) => r.id === rail)) {
    return fail("INVALID_RAIL", `rail ${rail} is not available for market ${event.market}`, 400);
  }
  // channel-blind fraud screen on the PAYER's device (a share link is not a
  // bypass — velocity, per-event caps, fingerprint scoring, blocklist)
  const deviceToken = String(params.device_token ?? "anon");
  const fingerprint = params.fingerprint ? String(params.fingerprint).slice(0, 128) : null;
  const fraud = checkOrderFraud(deviceToken, fingerprint, event.id);
  if (!fraud.ok) {
    const code = fraud.reason === "PER_EVENT_CAP" ? "FRAUD_PER_EVENT_CAP" : fraud.reason === "FINGERPRINT" ? "FRAUD_FINGERPRINT" : fraud.reason === "BLOCKED" ? "FRAUD_BLOCKED" : "FRAUD_VELOCITY";
    return { ok: false, code, message: fraud.detail, status: fraud.reason === "BLOCKED" ? 403 : 429 };
  }
  // the SAME captcha gate for every payer (view 12)
  const captcha = db.query("SELECT * FROM captcha WHERE id = ?").get(params.captcha_id) as any;
  if (!captcha || captcha.used || captcha.answer !== String(params.captcha_answer ?? "").trim()) {
    if (captcha && !captcha.used) recordCaptchaAttempt(captcha.id, deviceToken, false);
    return fail("CAPTCHA_FAILED", "captcha gate failed (view 12)", 400);
  }
  const q = shareQuote(share, rail);
  const intent = createShareIntent(order.id, share.id, rail, q.total, event.currency);
  const payerLabel = (params.payer_label ? String(params.payer_label).trim().slice(0, 60) : null) ?? share.payer_label;
  const tx = db.transaction(() => {
    db.run("UPDATE captcha SET used = 1 WHERE id = ?", [captcha.id]);
    db.run("UPDATE group_shares SET state = 'PAYING', rail = ?, intent_id = ?, payer_label = ?, payer_user_id = ?, payer_device = ?, updated_at = ? WHERE id = ?",
      [rail, intent.intent_id, payerLabel, user.id, deviceToken, now(), share.id]);
    if (order.state === "HELD") {
      db.run("UPDATE orders SET state = 'PAYMENT_PENDING', updated_at = ? WHERE id = ?", [now(), order.id]);
    }
    if (fraud.flagged) enqueueReview(order.id, deviceToken, fingerprint, fraud.score, fraud.signals);
    appendEvent({ kind: "payment_intent_created", intent_id: intent.intent_id, rail, provider_txn_id: intent.provider_txn_id, order_id: order.id, amount: q.total, ccy: event.currency, idem_key: intent.idem_key });
  });
  try {
    tx();
  } catch (e) {
    return fail("SHARE_PAY_FAILED", e instanceof Error ? e.message : "payment intent failed", 500);
  }
  return {
    ok: true,
    intent: {
      intent_id: intent.intent_id,
      provider_txn_id: intent.provider_txn_id,
      rail,
      amount_minor: q.total,
      ccy: event.currency,
      capture_model: RAILS[rail].capture === "redirect_poll" ? "redirect_poll" : "hosted_checkout",
      sandbox_url: `/sandbox/${intent.intent_id}`,
    },
    quote: q,
    share: shareView(shareById(share.id)!),
  };
}

/** The share-scoped payment intent: its OWN idempotency scope
 * (idem:{order}:share:{share}:{rail}) so each payer's intent is independent
 * — one group, many rails, exactly one LIVE intent per share+rail. */
function createShareIntent(orderId: string, shareId: string, rail: RailId, amountMinor: number, ccy: string): { intent_id: string; provider_txn_id: string; idem_key: string } {
  const idemKey = `idem:${orderId}:share:${shareId}:${rail}`;
  const live = db.query("SELECT * FROM intents WHERE idem_key = ? AND state = 'LIVE'").get(idemKey) as { id: string; provider_txn_id: string } | undefined;
  if (live) return { intent_id: live.id, provider_txn_id: live.provider_txn_id, idem_key: idemKey };
  const attempt = 1 + ((db.query("SELECT COUNT(*) AS c FROM intents WHERE order_id = ? AND rail = ?").get(orderId, rail) as { c: number }).c);
  // provider_txn_id needs uniqueness only — the webhook wall signs with the
  // rail's own secret at webhook time (rails.ts), keyed by this reference
  const digest = createHmac("sha256", `share-intent:${idemKey}`).update(`${idemKey}:${attempt}`).digest("hex");
  const providerTxnId = `${RAILS[rail].id.toUpperCase()}-${digest.slice(0, 12).toUpperCase()}`;
  const intentId = `pi_${digest.slice(12, 24)}`;
  db.run(
    "INSERT INTO intents (id, order_id, rail, idem_key, provider_txn_id, amount_minor, ccy, state, created_at, attempt, share_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [intentId, orderId, rail, idemKey, providerTxnId, amountMinor, ccy, "LIVE", now(), attempt, shareId],
  );
  db.run("UPDATE rails_state SET intents = intents + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
  return { intent_id: intentId, provider_txn_id: providerTxnId, idem_key: idemKey };
}

/* ---------------- step 4: the capture settlement (inside applyCapture's tx) ---------------- */

/** The group share capture commit — MUST run inside the capture
 * transaction (the caller owns payment_captured): the share's
 * fees_and_splits_accrued on its OWN frozen economics (per-market VAT
 * recomputed on the slice), the promo commit (once per order, at the FIRST
 * share capture), the share → CAPTURED, and — when the LAST share captures
 * — the single inventory commit + one rotating-code right per payer + the
 * order to PAID_ISSUED. Returns settlement facts for the caller's rows. */
export function settleGroupShareCapture(args: {
  rail: string;
  paymentId: string;
  order: { id: string; event_id: string; tier_id: string; qty: number; fan_user_id: string; correlation_id: string };
  share: ShareRow;
}): { completed: boolean; psp_fee: number; make_whole_minor: number } {
  const event = db.query("SELECT * FROM events WHERE id = ?").get(args.order.event_id) as { market: Market; artist_share_bps: number; venue_share_bps: number };
  const q = shareQuote(args.share, args.rail as RailId);
  // 1. the share's split — ledger-exact on the slice (gross = face slice +
  //    fee slice + payment line + vat slice; splitPostings re-derives the
  //    face from gross and gets the slice exactly)
  appendEvent({
    kind: "fees_and_splits_accrued",
    payment_id: args.paymentId,
    gross: q.total,
    fan_fee: q.fan_fee,
    client_fee: q.client_fee,
    payments_margin: q.payments_margin,
    rail_fee: q.payment_line - q.payments_margin,
    artist_royalty: bps(q.face, event.artist_share_bps),
    venue_fee: bps(q.face, event.venue_share_bps),
    wht: bps(bps(q.face, event.artist_share_bps), WHT_BPS),
    vat: q.vat,
  });
  // 2. the promo commit — once per order (the first share capture commits it)
  const promo = commitPromoRedemption(args.order.id, args.paymentId);
  // 3. the share state + the progress memo
  db.run("UPDATE group_shares SET state = 'CAPTURED', paid_at = ?, updated_at = ? WHERE id = ?", [now(), now(), args.share.id]);
  const shares = sharesOfOrder(args.order.id);
  const captured = shares.filter((s) => s.state === "CAPTURED");
  appendEvent({
    kind: "group_share_captured", share_id: args.share.id, order_id: args.order.id, payment_id: args.paymentId,
    payer_label: args.share.payer_label, amount: q.total, rail: args.rail,
    shares_captured: captured.length, shares_total: shares.length,
  });
  // 4. completion — fail-closed until the LAST share: this is the ONLY place
  //    rights issue for a group, and it fires exactly once
  let completed = false;
  if (captured.length === shares.length) {
    completed = true;
    appendEvent({ kind: "order_committed", order_id: args.order.id, event_id: args.order.event_id, fan_id: args.order.fan_user_id, lines: Array.from({ length: args.order.qty }, () => args.order.tier_id), correlation_id: args.order.correlation_id });
    const rightSets = issueRightsPerHolder(args.order.id, args.order.event_id, args.order.tier_id, captured.map((s) => ({ label: s.payer_label, count: s.tickets })));
    captured.forEach((s, i) => {
      for (const rightId of rightSets[i]) {
        db.run("INSERT OR IGNORE INTO group_share_rights (share_id, right_id) VALUES (?,?)", [s.id, rightId]);
      }
    });
    const capturedMinor = captured.reduce((a, s) => a + (s.amount_minor ?? 0), 0);
    appendEvent({ kind: "group_completed", order_id: args.order.id, event_id: args.order.event_id, qty: args.order.qty, shares: shares.length, captured_minor: capturedMinor });
    db.run("UPDATE orders SET state = 'PAID_ISSUED', total_minor = ?, updated_at = ? WHERE id = ?", [capturedMinor, now(), args.order.id]);
    const hold = db.query("SELECT id FROM holds WHERE order_id = ? AND state = 'ACTIVE'").get(args.order.id) as { id: string } | undefined;
    if (hold) db.run("UPDATE holds SET state = 'CONSUMED' WHERE id = ?", [hold.id]);
  }
  return { completed, psp_fee: Math.max(0, q.payment_line - q.payments_margin - q.payments_margin), make_whole_minor: promo.make_whole_minor };
}

/* ---------------- step 5: the honest unwind (the window sweep) ---------------- */

/** Groups whose window lapsed: sweepExpired has already reclaimed the
 * seats (hold EXPIRED, inventory back, order EXPIRED — the generic TTL
 * sweep does not discriminate). THIS sweep unwinds the group honestly:
 * captured shares auto-refund to the cent through the shared refund core
 * (inside one transaction per share), pending/paying shares release, the
 * promo budget slot releases, and the group_unwound memo names the whole
 * thing. Fail-closed: nothing was issued (groups issue ONLY at complete),
 * so there are no rights to revoke — money back, seats back, truth filed. */
export function sweepGroupWindows(): number {
  const stale = db
    .query("SELECT * FROM orders WHERE kind = 'GROUP' AND state = 'EXPIRED' AND id IN (SELECT order_id FROM group_shares WHERE state IN ('PENDING','PAYING','CAPTURED'))")
    .all() as { id: string; promo_code: string | null }[];
  let unwound = 0;
  for (const order of stale) {
    const shares = sharesOfOrder(order.id);
    let refundedMinor = 0;
    let capturedShares = 0;
    for (const share of shares) {
      if (share.state === "CAPTURED") {
        capturedShares++;
        // the payment for this share: its intent → the payment_captured row
        const payRow = db
          .query(`SELECT json_extract(payload_json, '$.payment_id') AS pid FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
          .get(share.intent_id!) as { pid: string } | undefined;
        if (payRow) {
          const refund = refundInTx({ payment_id: payRow.pid, reason: "group window expired: the group did not complete in time — your share is refunded in full, automatically", source: "PLATFORM" });
          if (refund.ok) refundedMinor += refund.amount_minor;
          else if (refund.error !== "REFUND_EXCEEDED") console.error(`[group-sweep] share refund failed for ${share.id}: ${refund.message}`);
        }
        db.run("UPDATE group_shares SET state = 'REFUNDED', refunded_at = ?, updated_at = ? WHERE id = ?", [now(), now(), share.id]);
      } else if (share.state === "PENDING" || share.state === "PAYING") {
        db.run("UPDATE group_shares SET state = 'RELEASED', updated_at = ? WHERE id = ?", [now(), share.id]);
      }
    }
    releasePromoRedemptions(order.id);
    appendEvent({ kind: "group_unwound", order_id: order.id, reason: "GROUP_WINDOW_EXPIRED", captured_shares: capturedShares, refunded_minor: refundedMinor, ...(order.promo_code ? { promo_code: order.promo_code } : {}) });
    unwound++;
    console.log(`[group-sweep] ${order.id} unwound — ${capturedShares} captured share(s) auto-refunded ${refundedMinor}, ${shares.length - capturedShares} released, zero rights issued`);
  }
  return unwound;
}

/* ---------------- the v2.2 hold-posting backfill ---------------- */

/** THE battery catch (2026-11-24, D1/CD1 at-rest): the group hold path
 * shipped for a few hours WITHOUT its hold_placed inventory posting — real
 * tier seats left the pools, the ledger never recorded the move (66-seat
 * drift at the catch). The append-only journal is healed the honest way:
 * the FACTS are appended (each group hold really did move qty seats
 * Avail → Held — the backfill posts exactly that, keyed by hold_id so it
 * can never double-post), which pairs with the already-posted hold_expired
 * (unwinds net to zero) and order_committed (completions balance Held →
 * Issued). Idempotent: a second boot backfills nothing. */
export function backfillGroupHoldPlacedEvents(): number {
  const holds = db
    .query(
      `SELECT h.id AS id, h.order_id AS order_id, h.tier_id AS tier_id, h.qty AS qty, h.expires_at AS expires_at
       FROM holds h JOIN orders o ON o.id = h.order_id WHERE o.kind = 'GROUP'`,
    )
    .all() as { id: string; order_id: string; tier_id: string; qty: number; expires_at: string }[];
  let healed = 0;
  for (const h of holds) {
    const existing = db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(`hold_placed:${h.id}`) as { seq: number } | undefined;
    if (existing) continue;
    appendEvent({
      kind: "hold_placed", hold_id: h.id, order_id: h.order_id,
      seats: Array.from({ length: h.qty }, (_, i) => `${h.tier_id}#${i + 1}`), expires_at: h.expires_at,
    });
    healed++;
  }
  return healed;
}

/* ---------------- metrics ---------------- */

export function groupMetrics() {
  const counts = new Map(
    (db.query("SELECT state, COUNT(*) AS c FROM group_shares GROUP BY state").all() as { state: string; c: number }[]).map((r) => [r.state, r.c]),
  );
  const groups = (db.query("SELECT COUNT(*) AS c FROM orders WHERE kind = 'GROUP'").get() as { c: number }).c;
  const completed = (db
    .query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'group_completed'")
    .get() as { c: number }).c;
  const unwound = (db
    .query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'group_unwound'")
    .get() as { c: number }).c;
  const capturedGmv = (db
    .query("SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS s FROM ledger_events WHERE kind = 'group_share_captured'")
    .get() as { s: number }).s;
  const refundedMinor = (db
    .query("SELECT COALESCE(SUM(json_extract(payload_json, '$.refunded_minor')),0) AS s FROM ledger_events WHERE kind = 'group_unwound'")
    .get() as { s: number }).s;
  return {
    policy: {
      min_qty: GROUP_MIN_QTY,
      max_qty: GROUP_MAX_QTY,
      window_secs: GROUP_WINDOW_SECS,
      max_shares: MAX_SHARES,
      fail_closed: "nothing issues until every share captures; window expiry auto-refunds captured shares and returns inventory exactly",
    },
    groups: {
      total: groups,
      completed,
      unwound,
      shares_pending: counts.get("PENDING") ?? 0,
      shares_paying: counts.get("PAYING") ?? 0,
      shares_captured: counts.get("CAPTURED") ?? 0,
      shares_released: counts.get("RELEASED") ?? 0,
      shares_refunded: counts.get("REFUNDED") ?? 0,
    },
    captured_gmv_minor: capturedGmv,
    unwind_refunded_minor: refundedMinor,
  };
}
