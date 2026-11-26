/**
 * Order core — the ONE order state machine (blueprint view 32 / R4: "one order
 * state machine across channels"; web/PWA first, offline box office, then
 * conversational — every channel rides THIS path).
 *
 * P2-S1 (2026-11-23): the three web fan-journey steps (order creation with
 * the fraud screen + waiting room, captcha-gated atomic hold, payment intent)
 * moved here verbatim from the HTTP routes in index.ts. The web routes and
 * the conversational channel surface (channels.ts) now call the SAME
 * functions — the drill P2W1 asserts a conversational order is
 * indistinguishable from a web order in every table: same holds, same
 * pricing, same TTL, same ledger event sequence, same rights.
 *
 * Result shape: a discriminated result each surface renders itself (HTTP
 * status/code for the routes; conversational replies for the channels) — the
 * state machine is surface-agnostic.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
// task 2-a (Agent C): the canonical publication-visibility predicate —
// asserted at every commerce ENTRY POINT before any inventory/ledger work
// (directive §7.2: order creation, holds, checkout).
import { commerceEventVisible } from "./catalog/publication";
import type { AuthUser } from "./auth";
import { checkOrderFraud, enqueueReview, recordCaptchaAttempt } from "./fraud";
import { quote, railsForMarket, type RailId, type PromoBasis } from "./pricing";
import { appendEvent } from "./ledger";
import { createIntent } from "./rails";
import { reservePromoRedemption, validatePromo, type PromoRow } from "./promo";
import { claimSeats, isSeatedTier, SeatsError, seatLabel } from "./seats";

export const HOLD_TTL_SECS = 480; // 8 minutes (view 12)
export const PAYMENT_TTL_SECS = 1800; // 30 minutes (view 12)
export const WAITING_ROOM_THRESHOLD = 12; // bounded admission to origin (view 14 S3)
export const PER_TOKEN_LIMIT = 4; // per payment token, per tier (view 14 S3)

/* ---------------- order view (shared read model) ---------------- */

export function orderView(orderId: string) {
  const order = db.query("SELECT * FROM orders WHERE id = ?").get(orderId) as any;
  if (!order) return null;
  const hold = db.query("SELECT * FROM holds WHERE order_id = ?").get(orderId) as any;
  const intent = db.query("SELECT id, rail, provider_txn_id, state, amount_minor, ccy, created_at FROM intents WHERE order_id = ? ORDER BY created_at DESC LIMIT 1").get(orderId) as any;
  const rights = (db.query("SELECT id, status, holder_label, seat_label FROM admission_rights WHERE order_id = ?").all(orderId) as any[]);
  const event = db.query("SELECT slug, title, market, currency, venue, city, starts_at, cover FROM events WHERE id = ?").get(order.event_id) as any;
  // v2.7 (row 8): the order's seats — the display layer behind the money-side
  // counters; the picks/claims follow the hold, the sold follow the rights
  const seats = isSeatedTier(order.tier_id)
    ? (db
        .query(
          `SELECT id, section, row_label, seat_num, status FROM seats
           WHERE ref IN (SELECT id FROM holds WHERE order_id = ?)
              OR ref IN (SELECT id FROM admission_rights WHERE order_id = ?)
           ORDER BY section, row_label, seat_num`,
        )
        .all(orderId, orderId) as any[])
    : [];
  return {
    order_id: order.id,
    correlation_id: order.correlation_id,
    state: order.state,
    qty: order.qty,
    total_minor: order.total_minor,
    quote: order.quote_json ? JSON.parse(order.quote_json) : null,
    hold: hold ? { id: hold.id, expires_at: hold.expires_at, state: hold.state } : null,
    intent: intent ?? null,
    payment_expires_at: order.state === "PAYMENT_PENDING" && intent
      ? new Date(new Date(intent.created_at).getTime() + PAYMENT_TTL_SECS * 1000).toISOString()
      : null,
    passes: rights.map((r) => ({ right_id: r.id, status: r.status, holder_label: r.holder_label, seat_label: r.seat_label ?? null })),
    seats: seats.map((s) => ({ id: s.id, label: seatLabel(s), status: s.status })),
    event,
    created_at: order.created_at,
    updated_at: order.updated_at,
  };
}

/* ---------------- waiting-room admission (view 14 S3 / view 28) ----------------
 *
 * THREE bounds, all required:
 * 1. CONCURRENT ACTIVE holds ≤ WAITING_ROOM_THRESHOLD — the origin transaction
 *    path never runs wide.
 * 2. ADMISSION RATE ≤ ADMIT_RATE_PER_SEC (token bucket) — the origin request
 *    path never runs hot; event-driven refills (capture / sold-out / limit)
 *    draw from the same bucket, so they can pump but not stampede.
 * 3. RANDOMIZED ENTRY (S3, view 28: "Randomized entry") — admission order is
 *    the lottery_key, NOT arrival order: bots gain nothing by arriving first.
 *    Admission also requires per-order TIER HEADROOM (t.remaining ≥ o.qty). */

const ADMIT_RATE_PER_SEC = 40; // origin-sustainable admission rate (sandbox-calibrated)
const ADMIT_BURST = 80;
const admitBucket = { tokens: ADMIT_BURST, last: Date.now() };

export function admitQueue() {
  const nowMs = Date.now();
  admitBucket.tokens = Math.min(ADMIT_BURST, admitBucket.tokens + ((nowMs - admitBucket.last) / 1000) * ADMIT_RATE_PER_SEC);
  admitBucket.last = nowMs;
  const activeHolds = (db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE'").get() as { c: number }).c;
  const slots = Math.min(Math.floor(admitBucket.tokens), Math.max(0, WAITING_ROOM_THRESHOLD - activeHolds));
  if (slots <= 0) return;
  // lottery order + tier headroom in one pass — no pointless origin admissions.
  // CLAIM-AWARE: within a batch, each admitted fan's qty is deducted from the
  // tier's visible headroom, so a 12-slot batch against 5 remaining seats
  // admits ~5 fans, not 12 (the rest would only race to a 409 at origin —
  // found in the S3 5k run: 474 sold-out-after-admit from batch races).
  const waiting = db
    .query(`SELECT qt.id, qt.order_id, o.tier_id AS tier_id, o.qty AS qty, t.remaining AS remaining
            FROM queue_tickets qt
            JOIN orders o ON o.id = qt.order_id
            JOIN tiers t ON t.id = o.tier_id
            WHERE qt.state = 'WAITING' AND t.remaining >= o.qty
            ORDER BY qt.lottery_key LIMIT ?`)
    .all(slots * 3) as { id: string; order_id: string; tier_id: string; qty: number; remaining: number }[];
  const claims = new Map<string, number>();
  for (const ticket of waiting) {
    if (admitBucket.tokens < 1) break;
    const claimed = claims.get(ticket.tier_id) ?? 0;
    if (ticket.remaining - claimed < ticket.qty) continue;
    claims.set(ticket.tier_id, claimed + ticket.qty);
    const tx = db.transaction(() => {
      db.run("UPDATE queue_tickets SET state = 'ADMITTED', admitted_at = ? WHERE id = ?", [now(), ticket.id]);
      db.run("UPDATE orders SET state = 'NEW', updated_at = ? WHERE id = ? AND state = 'NEW'", [now(), ticket.order_id]);
    });
    tx();
    admitBucket.tokens -= 1;
  }
}

/* ---------------- results (surface-agnostic) ---------------- */

export type OrderResult =
  | { ok: true; queued: false; order: ReturnType<typeof orderView>; fraud_flagged: boolean }
  | { ok: true; queued: true; queue_ticket_id: string; position: number; order_id: string; fraud_flagged: boolean }
  | { ok: false; code: string; message: string; status: number };

export type HoldResult =
  | { ok: true; order: ReturnType<typeof orderView> }
  | { ok: false; code: string; message: string; status: number };

export type IntentResult =
  | {
      ok: true;
      intent: { intent_id: string; provider_txn_id: string; rail: RailId; amount_minor: number; ccy: string; capture_model: string; sandbox_url: string };
      quote: ReturnType<typeof quote>;
      order: ReturnType<typeof orderView>;
    }
  | { ok: false; code: string; message: string; status: number };

/* ---------------- step 1: order creation (view 12) ---------------- */

/** Create a NEW order for any channel (web route body, moved verbatim):
 * event+tier validation → fraud v2 screen (velocity/blocklist/per-event cap/
 * fingerprint scoring) → waiting room (threshold-or-queue → 202 ticket) →
 * NEW order row. The fraud screen is CHANNEL-BLIND: conversational orders
 * carry the same per-device velocity + caps as web orders — a WhatsApp bot
 * has no bypass.
 * P2-S7 (floor row 54): an optional promo_code rides the order (fail-fast
 * battery at creation: exists · scoped · window · active · budget; the FULL
 * per-fan battery re-fires at the intent step, where pricing freezes).
 * v2.7 (floor row 8): the web fan may pass explicit seat_ids — validated for
 * membership (same tier, 1..per_order_limit) but bound only at the atomic
 * hold step, where the claim races honestly (SEATS_TAKEN → re-pick). */
export function createOrder(
  user: AuthUser,
  params: { slug: string; tier_id: string; qty?: number; device_token: string; fingerprint?: string | null; promo_code?: string | null; seat_ids?: string[] },
): OrderResult {
  const event = db.query("SELECT * FROM events WHERE slug = ?").get(params.slug) as any;
  if (!event) return { ok: false, code: "INVALID_EVENT", message: "event not found", status: 400 };
  // task 2-a (remediated 5-a): publication visibility asserted BEFORE any
  // inventory, fraud, queue or ledger work — an unpublished/staged event is
  // indistinguishable from a missing one for every fan/promoter/staff caller
  // (404, no existence oracle; directive §7.2); the admin-role operator class
  // (ops console / box office / drill rig) is the exemption.
  if (!commerceEventVisible(event, user)) return { ok: false, code: "NOT_FOUND", message: "event not found", status: 404 };
  const tier = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(params.tier_id, event.id) as any;
  if (!tier) return { ok: false, code: "INVALID_EVENT", message: "tier not found", status: 400 };
  // v2.7 (row 8): explicit seat picks — one tier, capped by the order limit;
  // qty is the pick count (the fan chose the seats, not a quantity)
  let seatIds: string[] | null = null;
  let qty: number;
  if (Array.isArray(params.seat_ids) && params.seat_ids.length > 0) {
    const ids = [...new Set(params.seat_ids.map((s) => String(s)))];
    if (!isSeatedTier(tier.id)) {
      return { ok: false, code: "SEATS_INVALID", message: "this price tier is not seat-level — use quantity", status: 400 };
    }
    if (ids.length > tier.per_order_limit || ids.length < 1) {
      return { ok: false, code: "SEATS_INVALID", message: `pick between 1 and ${tier.per_order_limit} seats`, status: 400 };
    }
    const marks = ids.map(() => "?").join(",");
    const rows = db.query(`SELECT id, tier_id FROM seats WHERE id IN (${marks})`).all(...ids) as { id: string; tier_id: string }[];
    if (rows.length !== ids.length || rows.some((r) => r.tier_id !== tier.id)) {
      return { ok: false, code: "SEATS_INVALID", message: "unknown seat in the pick, or seats outside this price tier", status: 400 };
    }
    seatIds = ids;
    qty = ids.length;
  } else {
    qty = Math.max(1, Math.min(tier.per_order_limit, Number(params.qty ?? 1)));
  }
  // P2-S7: the code's fail-fast battery — creation refuses garbage codes;
  // the per-fan battery re-fires at the intent step with the frozen quote
  let promoCode: string | null = null;
  if (params.promo_code) {
    const check = validatePromo(event.id, tier.price_minor, qty, String(params.promo_code), user.id, { checkFan: false });
    if (!check.ok) return { ok: false, code: check.code, message: check.message, status: check.status };
    promoCode = check.value.promo.code;
  }
  // fraud v2 screen (GA): v1 blocklist/velocity + per-event cap + device-family
  // scoring — weak composite evidence flags for review, strong blocks; POS is
  // the supervised staff path and never lands here
  const deviceToken = String(params.device_token ?? "anon");
  const fingerprint = params.fingerprint ? String(params.fingerprint).slice(0, 128) : null;
  const fraud = checkOrderFraud(deviceToken, fingerprint, event.id);
  if (!fraud.ok) {
    const code = fraud.reason === "PER_EVENT_CAP" ? "FRAUD_PER_EVENT_CAP" : fraud.reason === "FINGERPRINT" ? "FRAUD_FINGERPRINT" : fraud.reason === "BLOCKED" ? "FRAUD_BLOCKED" : "FRAUD_VELOCITY";
    return { ok: false, code, message: fraud.detail, status: fraud.reason === "BLOCKED" ? 403 : 429 };
  }
  // waiting room: bounded admission to origin (view 14 S3)
  const activeHolds = (db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE'").get() as { c: number }).c;
  const orderId = `ord_${randomBytes(8).toString("hex")}`;
  const correlationId = `corr_${randomBytes(8).toString("hex")}`;
  const queueDepth = (db.query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING'").get() as { c: number }).c;
  // Smart Queue: once anyone is waiting, everyone lines up — no direct
  // admission past a formed queue (the crowd never stampedes origin; the
  // token bucket meters entry). Quiet system (no queue, holds under
  // threshold) → direct admission, the normal one-fan journey.
  if (activeHolds >= WAITING_ROOM_THRESHOLD || queueDepth > 0) {
    const position = ((db.query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING'").get() as { c: number }).c) + 1;
    db.run("INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, created_at, updated_at, promo_code, seat_ids_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [orderId, correlationId, event.id, tier.id, qty, "NEW", deviceToken, fingerprint, user.id, now(), now(), promoCode, seatIds ? JSON.stringify(seatIds) : null]);
    const ticketId = `qt_${randomBytes(6).toString("hex")}`;
    // randomized entry (view 28): the entry number is informational; admission
    // order is the private lottery key — arrival order ≠ admission order
    db.run("INSERT INTO queue_tickets (id, order_id, event_id, state, position, enqueued_at, lottery_key) VALUES (?,?,?,?,?,?,?)",
      [ticketId, orderId, event.id, "WAITING", position, now(), Math.random()]);
    if (fraud.flagged) enqueueReview(orderId, deviceToken, fingerprint, fraud.score, fraud.signals);
    return { ok: true, queued: true, queue_ticket_id: ticketId, position, order_id: orderId, fraud_flagged: fraud.flagged };
  }
  db.run("INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, created_at, updated_at, promo_code, seat_ids_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    [orderId, correlationId, event.id, tier.id, qty, "NEW", deviceToken, fingerprint, user.id, now(), now(), promoCode, seatIds ? JSON.stringify(seatIds) : null]);
  if (fraud.flagged) enqueueReview(orderId, deviceToken, fingerprint, fraud.score, fraud.signals);
  return { ok: true, queued: false, order: orderView(orderId), fraud_flagged: fraud.flagged };
}

/* ---------------- step 2: captcha-gated atomic hold (view 12/16) ---------------- */

/** Reserve seats atomically (web route body, moved verbatim): the SAME
 * captcha gate defends every channel — a conversational buyer solves the
 * same arithmetic challenge in-chat; per-payment-token purchase limit;
 * atomic conditional decrement makes oversell impossible by construction. */
export function holdSeats(
  _user: AuthUser,
  params: { order_id: string; captcha_id: string; captcha_answer: string | number },
): HoldResult {
  const order = db.query("SELECT * FROM orders WHERE id = ?").get(params.order_id) as any;
  if (!order) return { ok: false, code: "NOT_FOUND", message: "order not found", status: 404 };
  if (order.state !== "NEW" && order.state !== "HELD") return { ok: false, code: "INVALID_STATE", message: `cannot hold from ${order.state}`, status: 409 };
  // task 2-a: publication visibility asserted BEFORE any inventory/ledger
  // work — a hold may only ever seat a fan on an event that is on the public
  // catalog (directive §7.2; fail-closed if the event left it mid-flight).
  const holdEvent = db.query("SELECT status, publication_status FROM events WHERE id = ?").get(order.event_id) as
    | { status: string; publication_status: string | null }
    | undefined;
  if (!holdEvent || !commerceEventVisible(holdEvent, _user)) return { ok: false, code: "NOT_FOUND", message: "event not found", status: 404 };
  // LR03 §7 (duplicate-hold defect): one hold row per order (UNIQUE
  // holds.order_id). A retry while the hold is live used to fall through to
  // the constraint and surface as HTTP 500; it is now an honest, idempotent
  // 409 — the guarded transaction below never runs, so a duplicate hold
  // re-allocates nothing and posts nothing.
  const priorHold = db.query("SELECT id, qty, state, expires_at FROM holds WHERE order_id = ?").get(order.id) as
    | { id: string; qty: number; state: string; expires_at: string }
    | undefined;
  if (priorHold) {
    return priorHold.state === "ACTIVE"
      ? {
          ok: false,
          code: "HOLD_EXISTS",
          message: `this order already holds ${priorHold.qty} seat(s) (hold ${priorHold.id}, expires ${priorHold.expires_at}) — a duplicate hold is a no-op, nothing was re-allocated`,
          status: 409,
        }
      : {
          ok: false,
          code: "INVALID_STATE",
          message: `this order's previous hold is ${priorHold.state} — create a new order to hold again`,
          status: 409,
        };
  }
  // P2-S2: a resale order's inventory is the LISTING (one right), never the
  // tier pool — the seat was sold once on the primary path and holds no
  // second seat. Reserve via POST /api/resale/listings/:id/reserve.
  if (order.kind === "RESALE") {
    return { ok: false, code: "INVALID_STATE", message: "resale orders reserve their listing, not tier inventory", status: 409 };
  }
  // P2-S7: a GROUP order holds through ITS hold (the longer collection
  // window + the slice freeze) — POST /api/group/orders/:id/hold
  if (order.kind === "GROUP") {
    return { ok: false, code: "INVALID_STATE", message: "group orders hold through the group endpoint (share slices freeze there)", status: 409 };
  }
  const captcha = db.query("SELECT * FROM captcha WHERE id = ?").get(params.captcha_id) as any;
  if (!captcha || captcha.used || captcha.answer !== String(params.captcha_answer ?? "").trim()) {
    // fraud v1 (S8): wrong answers on one challenge are counted — three =
    // scripted guessing, the challenge is invalidated + filed
    if (captcha && !captcha.used) recordCaptchaAttempt(captcha.id, order.device_token, false);
    return { ok: false, code: "CAPTCHA_FAILED", message: "captcha gate failed (view 12)", status: 400 };
  }
  // per-payment-token purchase limit (view 14 S3)
  const already = (db
    .query("SELECT COALESCE(SUM(h.qty),0) AS c FROM holds h JOIN orders o ON o.id = h.order_id WHERE o.device_token = ? AND h.tier_id = ? AND h.state IN ('ACTIVE','CONSUMED')")
    .get(order.device_token, order.tier_id) as { c: number }).c;
  if (already + order.qty > PER_TOKEN_LIMIT) {
    admitQueue(); // limit rejection frees an origin slot — refill admission
    return { ok: false, code: "LIMIT_EXCEEDED", message: `per-payment-token limit is ${PER_TOKEN_LIMIT} per tier`, status: 429 };
  }

  const holdId = `hold_${randomBytes(8).toString("hex")}`;
  const expiresAt = new Date(Date.now() + HOLD_TTL_SECS * 1000).toISOString();
  const fencingToken = Date.now();

  // v2.7 (floor row 8): SEAT-LEVEL path — the guarded decrement, the seat
  // claim (explicit picks or best-available), the hold row and the ledger
  // memo land in ONE transaction: a lost seat race rolls the decrement back
  // with everything else (SEATS_TAKEN → the fan re-picks; never a leaked
  // decrement, never a double-held seat). The unseated path below stays
  // byte-for-byte the proven one — every existing drill rides it untouched.
  if (isSeatedTier(order.tier_id)) {
    class SoldOutSignal extends Error {}
    const seatPicks = order.seat_ids_json ? (JSON.parse(order.seat_ids_json) as string[]) : undefined;
    const tx = db.transaction(() => {
      const res = db.run("UPDATE tiers SET remaining = remaining - ? WHERE id = ? AND remaining >= ?", [order.qty, order.tier_id, order.qty]);
      if (res.changes === 0) throw new SoldOutSignal();
      const { claimed } = claimSeats({ tierId: order.tier_id, qty: order.qty, ref: holdId, seatIds: seatPicks });
      db.run("UPDATE captcha SET used = 1 WHERE id = ?", [captcha.id]);
      db.run("INSERT INTO holds (id, order_id, event_id, tier_id, qty, state, fencing_token, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        [holdId, order.id, order.event_id, order.tier_id, order.qty, "ACTIVE", fencingToken, expiresAt, now()]);
      db.run("UPDATE orders SET state = 'HELD', updated_at = ? WHERE id = ?", [now(), order.id]);
      appendEvent({ kind: "hold_placed", hold_id: holdId, order_id: order.id, seats: claimed.length ? claimed : Array.from({ length: order.qty }, (_, i) => `${order.tier_id}#${i + 1}`), expires_at: expiresAt });
    });
    try {
      tx();
    } catch (e) {
      admitQueue(); // the failed attempt freed nothing at origin — refill admission (event-driven pump)
      if (e instanceof SoldOutSignal) {
        return { ok: false, code: "SOLD_OUT", message: "insufficient inventory — hold rejected, zero oversell invariant", status: 409 };
      }
      if (e instanceof SeatsError) {
        // LR03 §7: SEATS_TAKEN and SEAT_CONSERVATION are both guard refusals
        // — state changed under the request. The transaction above rolled
        // back completely (decrement restored, zero allocation, zero ledger
        // movement), so the honest classification is a 409 conflict the
        // client can re-read and retry — never a 500.
        const status = e.code === "SEATS_INVALID" ? 400 : 409;
        return { ok: false, code: e.code, message: e.message, status };
      }
      throw e;
    }
    return { ok: true, order: orderView(order.id) };
  }

  // atomic reserve — oversell impossible by construction (zero oversell, view 16)
  const res = db.run("UPDATE tiers SET remaining = remaining - ? WHERE id = ? AND remaining >= ?", [order.qty, order.tier_id, order.qty]);
  if (res.changes === 0) {
    admitQueue(); // sold-out attempt freed nothing at origin — refill admission (event-driven pump)
    return { ok: false, code: "SOLD_OUT", message: "insufficient inventory — hold rejected, zero oversell invariant", status: 409 };
  }

  // (the original route body computed a rail quote here and discarded it —
  // pure function, no side effects; pricing happens at the intent step)
  const tx = db.transaction(() => {
    db.run("UPDATE captcha SET used = 1 WHERE id = ?", [captcha.id]);
    db.run("INSERT INTO holds (id, order_id, event_id, tier_id, qty, state, fencing_token, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [holdId, order.id, order.event_id, order.tier_id, order.qty, "ACTIVE", fencingToken, expiresAt, now()]);
    db.run("UPDATE orders SET state = 'HELD', updated_at = ? WHERE id = ?", [now(), order.id]);
    appendEvent({ kind: "hold_placed", hold_id: holdId, order_id: order.id, seats: Array.from({ length: order.qty }, (_, i) => `${order.tier_id}#${i + 1}`), expires_at: expiresAt });
  });
  tx();
  return { ok: true, order: orderView(order.id) };
}

/* ---------------- step 3: payment intent (view 11) ---------------- */

/** Open the payment intent from a HELD order (web route body, moved
 * verbatim): rail validated against the event's market, all-in quote frozen
 * on the order, idempotent LIVE intent, order → PAYMENT_PENDING. The capture
 * itself rides the signed-webhook wall (rails.ts) for EVERY channel — the
 * conversational surfaces have no private money path. */
export function startPayment(user: AuthUser, orderId: string, rail: RailId): IntentResult {
  const order = db.query("SELECT * FROM orders WHERE id = ?").get(orderId) as any;
  if (!order) return { ok: false, code: "NOT_FOUND", message: "order not found", status: 404 };
  if (order.state !== "HELD") return { ok: false, code: "INVALID_STATE", message: `payment intent requires HELD, got ${order.state}`, status: 409 };
  // P2-S7: a group order pays SHARE BY SHARE — each payer's intent carries
  // their own slice (POST /api/group/shares/:id/pay), never the whole group
  if (order.kind === "GROUP") {
    return { ok: false, code: "INVALID_STATE", message: "group orders pay per share — each payer pays through their claim link", status: 409 };
  }
  const event = db.query("SELECT * FROM events WHERE id = ?").get(order.event_id) as any;
  const tier = db.query("SELECT * FROM tiers WHERE id = ?").get(order.tier_id) as any;
  // task 2-a (remediated 5-a): checkout (directive §7.2) asserts the same
  // predicate — a payment intent may only open for an event still on the
  // public catalog (admin-role operators exempted, drill-rig/box-office).
  if (!event || !commerceEventVisible(event, user)) return { ok: false, code: "NOT_FOUND", message: "event not found", status: 404 };
  // Amendment 02 (corporate invoice orders): a CORPORATE order settles ONLY
  // on the invoice rail — it is marketless by design (never listed to fans)
  // and reaches this step exclusively through the admin settle attestation
  // (clients.ts), never from a fan rail picker.
  const railAllowed = order.kind === "CORPORATE" ? rail === "invoice" : railsForMarket(event.market).some((r) => r.id === rail);
  if (!railAllowed) {
    return { ok: false, code: "INVALID_RAIL", message: `rail ${rail} not available for market ${event.market}`, status: 400 };
  }
  // P2-S2: a resale order quotes on the LISTING ASK (face = ask, qty 1) —
  // the SAME all-in basis (fan fee + payment line + VAT per market) on the
  // SAME rails. One money path, two inventory kinds.
  let unitPrice = tier.price_minor;
  let qty = order.qty;
  if (order.kind === "RESALE") {
    const listing = db.query("SELECT ask_minor, state FROM resale_listings WHERE buyer_order_id = ?").get(order.id) as
      | { ask_minor: number; state: string }
      | undefined;
    if (!listing || listing.state !== "RESERVED") {
      return { ok: false, code: "INVALID_STATE", message: "the listing behind this order is no longer reserved", status: 409 };
    }
    unitPrice = listing.ask_minor;
    qty = 1;
  }
  // P2-S7 (floor row 54): the code's FULL battery fires HERE — pricing
  // freezes at the intent step, so budget + per-fan checks are the truth
  // this quote is built on. Resale orders carry no codes (they quote on
  // the ask — honest scope, named in the sprint report).
  let basis: PromoBasis | undefined;
  let promo: PromoRow | undefined;
  let promoDiscountMinor = 0;
  if (order.promo_code) {
    const check = validatePromo(order.event_id, unitPrice, qty, order.promo_code, order.fan_user_id);
    if (!check.ok) return { ok: false, code: check.code, message: check.message, status: check.status };
    basis = check.value.basis;
    promo = check.value.promo;
    promoDiscountMinor = check.value.discount_minor;
  }
  const q = quote(event.market, rail, unitPrice, qty, basis);
  const intent = createIntent(order.id, rail, q.total, q.ccy);
  const tx = db.transaction(() => {
    // P2-S7: the redemption HOLDS its budget slot in the same transaction as
    // the pricing freeze (the hold pattern for codes); commits at capture,
    // releases when the order dies
    if (basis && promo) reservePromoRedemption({ order_id: order.id, promo, discount_minor: promoDiscountMinor, fan_key: order.fan_user_id, device_token: order.device_token });
    db.run("UPDATE orders SET state = 'PAYMENT_PENDING', total_minor = ?, quote_json = ?, updated_at = ? WHERE id = ?",
      [q.total, JSON.stringify(q), now(), order.id]);
    appendEvent({ kind: "payment_intent_created", intent_id: intent.intent_id, rail, provider_txn_id: intent.provider_txn_id, order_id: order.id, amount: q.total, ccy: q.ccy, idem_key: intent.idem_key });
  });
  tx();
  return {
    ok: true,
    intent: {
      intent_id: intent.intent_id,
      provider_txn_id: intent.provider_txn_id,
      rail,
      amount_minor: q.total,
      ccy: q.ccy,
      capture_model: rail === "paynow" || rail === "mpesa" || rail === "momo" ? "redirect_poll" : "hosted_checkout",
      sandbox_url: `/sandbox/${intent.intent_id}`,
    },
    quote: q,
    order: orderView(order.id),
  };
}
