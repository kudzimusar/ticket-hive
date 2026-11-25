/**
 * Promo codes + discounts — P2-S7 (2026-11-24), floor row 54: "Promo codes,
 * discounts" (the TM-class catalog row, re-expressed on our one pricing core).
 *
 * Policy (the honest rules, each refusal names itself):
 *  - a code is EVENT-SCOPED (the promoter issues codes against their own
 *    event; cross-event use refuses with the scope math);
 *  - the discount hits the FACE, never the fees (a code buys cheaper
 *    tickets, not cheaper rails) — promoDiscount() in pricing.ts is the ONE
 *    pinned rounding rule (half-up bps for PERCENT, clamped for FIXED_MINOR);
 *  - budgets are real: max_redemptions counts REDEEMED + PENDING uses — the
 *    hold pattern applied to codes (a pending redemption holds a budget slot
 *    exactly as a hold holds a seat; it releases when the order dies);
 *  - per-fan limits are anti-abuse: they count REDEEMED + REFUNDED + PENDING
 *    — a fan cannot drain a code by buying and refunding (a REFUNDED use
 *    returns the budget slot but still counts against the fan);
 *  - the funding party is explicit: PROMOTER-funded (default — the promoter
 *    authorized the code and nets the discount in settlement, exactly like
 *    TM promoter codes) or PLATFORM-funded (the platform makes the promoter
 *    whole at full face through the Promo.Funding account — the make-whole
 *    posts at capture, so Platform.Revenue can never go negative);
 *  - the full battery validates at the step where pricing freezes (intent
 *    for single orders, hold for groups — where the slices freeze); the
 *    redemption commits at CAPTURE, inside the money transaction (R7: the
 *    code's use and the money's arrival are one atomic fact).
 *
 * Resale quotes on the ask and do NOT take codes (honest scope, named in the
 * sprint report); POS cash sales ride their own pricing path (not in scope
 * this landing); the conversational channels call the SAME order functions,
 * so a code carried in an order body prices identically (R4: one machine).
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import type { AuthUser } from "./auth";
import { appendEvent } from "./ledger";
import { promoDiscount, type PromoBasis } from "./pricing";

export type PromoError = { ok: false; code: string; message: string; status: number };
export type PromoResult<T> = { ok: true; value: T } | PromoError;

const fail = (code: string, message: string, status: number): PromoError => ({ ok: false, code, message, status });

export interface PromoRow {
  id: string;
  code: string;
  event_id: string;
  kind: "PERCENT" | "FIXED_MINOR";
  value: number;
  funded_by: "PROMOTER" | "PLATFORM";
  max_redemptions: number;
  per_fan_limit: number;
  min_qty: number;
  valid_from: string;
  valid_until: string;
  status: "ACTIVE" | "DISABLED";
  created_by: string;
  created_at: string;
  updated_at: string;
}

export const promoById = (id: string): PromoRow | undefined =>
  db.query("SELECT * FROM promo_codes WHERE id = ?").get(id) as PromoRow | undefined;

export const promoByCode = (code: string): PromoRow | undefined =>
  db.query("SELECT * FROM promo_codes WHERE code = ?").get(String(code).trim().toUpperCase()) as PromoRow | undefined;

export const basisOf = (p: PromoRow): PromoBasis =>
  ({ code: p.code, kind: p.kind, value: p.value, funded_by: p.funded_by });

/* ---------------- the validation battery ---------------- */

export interface PromoCheck {
  promo: PromoRow;
  basis: PromoBasis;
  discount_minor: number;
}

/** The full battery for using a code on qty tickets of one event, for one
 * fan. fanKey is the account id (logged-in) or the device token (anonymous)
 * — the anti-abuse key. `checkFan: false` is the public preview posture
 * (budget + window + scope still enforced; per-fan needs a key). */
export function validatePromo(
  eventId: string,
  unitPriceMinor: number,
  qty: number,
  code: string,
  fanKey: string | null,
  opts: { checkFan?: boolean } = {},
): PromoResult<PromoCheck> {
  const promo = promoByCode(code);
  if (!promo) return fail("PROMO_NOT_FOUND", `code ${String(code).trim().toUpperCase()} is not a valid code for this event`, 404);
  if (promo.event_id !== eventId) {
    return fail("PROMO_EVENT_SCOPE", `code ${promo.code} is not valid for this event — it was issued for another event`, 422);
  }
  if (promo.status !== "ACTIVE") {
    return fail("PROMO_DISABLED", `code ${promo.code} is ${promo.status.toLowerCase()} — no further redemptions`, 422);
  }
  const ts = now();
  if (ts < promo.valid_from) return fail("PROMO_NOT_YET_VALID", `code ${promo.code} opens ${promo.valid_from} — not yet valid`, 422);
  if (ts > promo.valid_until) return fail("PROMO_EXPIRED", `code ${promo.code} expired ${promo.valid_until} — no longer valid`, 422);
  if (qty < promo.min_qty) {
    return fail("PROMO_MIN_QTY", `code ${promo.code} requires at least ${promo.min_qty} ticket${promo.min_qty > 1 ? "s" : ""} per order`, 422);
  }
  // budgets are real: a PENDING redemption holds a slot exactly as a hold
  // holds a seat (released when the order dies) — the hold pattern, applied
  const used = (db
    .query("SELECT COUNT(*) AS c FROM promo_redemptions WHERE promo_id = ? AND state IN ('REDEEMED','PENDING')")
    .get(promo.id) as { c: number }).c;
  if (used >= promo.max_redemptions) {
    return fail("PROMO_EXHAUSTED", `code ${promo.code} is exhausted — ${used} of ${promo.max_redemptions} redemptions used`, 422);
  }
  if (fanKey && opts.checkFan !== false) {
    // anti-abuse: refunded uses still count against the fan (a fan cannot
    // drain a code by buying and refunding — the budget slot returns, the
    // fan's count does not)
    const fanUsed = (db
      .query("SELECT COUNT(*) AS c FROM promo_redemptions WHERE promo_id = ? AND fan_key = ? AND state IN ('REDEEMED','REFUNDED','PENDING')")
      .get(promo.id, fanKey) as { c: number }).c;
    if (fanUsed >= promo.per_fan_limit) {
      return fail("PROMO_FAN_LIMIT", `code ${promo.code} allows ${promo.per_fan_limit} use${promo.per_fan_limit > 1 ? "s" : ""} per fan — you have already used it`, 422);
    }
  }
  const basis = basisOf(promo);
  const discount = promoDiscount(unitPriceMinor * qty, basis);
  if (discount <= 0) {
    return fail("PROMO_NO_DISCOUNT", `code ${promo.code} yields no discount on this order`, 422);
  }
  return { ok: true, value: { promo, basis, discount_minor: discount } };
}

/* ---------------- the redemption lifecycle ---------------- */

/** Hold a budget slot for one order's use of a code (the hold pattern for
 * codes): called inside the transaction where pricing freezes — the intent
 * step for single orders, the hold step for groups. Idempotent per order. */
export function reservePromoRedemption(args: {
  order_id: string;
  promo: PromoRow;
  discount_minor: number;
  fan_key: string;
  device_token: string;
}): void {
  const existing = db
    .query("SELECT id, state FROM promo_redemptions WHERE order_id = ? AND state IN ('PENDING','REDEEMED')")
    .get(args.order_id) as { id: string; state: string } | undefined;
  if (existing) return; // one redemption per order — already held/committed
  db.run(
    "INSERT INTO promo_redemptions (id, promo_id, order_id, payment_id, fan_key, device_token, discount_minor, state, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [`prd_${randomBytes(8).toString("hex")}`, args.promo.id, args.order_id, null, args.fan_key, args.device_token, args.discount_minor, "PENDING", now(), now()],
  );
}

/** The pending use of a code on an order (null when the order carries no
 * live/promo code at all). */
export function pendingPromoForOrder(orderId: string): { id: string; promo_id: string; discount_minor: number; state: string } | null {
  return (db
    .query("SELECT id, promo_id, discount_minor, state FROM promo_redemptions WHERE order_id = ? AND state IN ('PENDING','REDEEMED') ORDER BY created_at LIMIT 1")
    .get(orderId) as { id: string; promo_id: string; discount_minor: number; state: string } | undefined) ?? null;
}

/** Commit the redemption at CAPTURE — inside the money transaction, so the
 * code's use and the money's arrival are ONE atomic fact. Fires once per
 * order (the first share capture commits a group's use). PLATFORM-funded
 * codes post the make-whole here (Dr Promo.Funding / Cr Promoter.Payable).
 * MUST run inside the caller-owned capture transaction. */
export function commitPromoRedemption(orderId: string, paymentId: string): { committed: boolean; make_whole_minor: number } {
  const redemption = pendingPromoForOrder(orderId);
  if (!redemption || redemption.state !== "PENDING") return { committed: false, make_whole_minor: 0 };
  const promo = promoById(redemption.promo_id)!;
  db.run("UPDATE promo_redemptions SET state = 'REDEEMED', payment_id = ?, updated_at = ? WHERE id = ?", [paymentId, now(), redemption.id]);
  appendEvent({ kind: "promo_redeemed", payment_id: paymentId, order_id: orderId, code: promo.code, discount: redemption.discount_minor, funded_by: promo.funded_by });
  let makeWhole = 0;
  if (promo.funded_by === "PLATFORM") {
    makeWhole = redemption.discount_minor;
    appendEvent({ kind: "promo_funded", payment_id: paymentId, order_id: orderId, code: promo.code, amount: makeWhole });
  }
  return { committed: true, make_whole_minor: makeWhole };
}

/** Release held budget slots when an order dies without capturing (the TTL
 * sweep, the resale-style unwinds, kill-switch rollbacks). */
export function releasePromoRedemptions(orderId: string): number {
  const res = db.run("UPDATE promo_redemptions SET state = 'RELEASED', updated_at = ? WHERE order_id = ? AND state = 'PENDING'", [now(), orderId]);
  return res.changes;
}

/** A FULLY refunded order returns its budget slot (the sale did not stand),
 * but the fan's anti-abuse count keeps the use (state REFUNDED counts in
 * the per-fan battery, not in the budget). Called inside the refund
 * transaction, only when the refund zeroes the order's captured money. */
export function refundPromoRedemption(orderId: string): boolean {
  const captured = (db
    .query(
      `SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS s FROM ledger_events le
       WHERE le.kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') IN
         (SELECT id FROM intents WHERE order_id = ?)`,
    )
    .get(orderId) as { s: number }).s;
  const refunded = (db
    .query(
      `SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS s FROM ledger_events le
       WHERE le.kind = 'refund_issued' AND json_extract(payload_json, '$.payment_id') IN
         (SELECT json_extract(payload_json, '$.payment_id') FROM ledger_events WHERE kind = 'payment_captured'
          AND json_extract(payload_json, '$.intent_id') IN (SELECT id FROM intents WHERE order_id = ?))`,
    )
    .get(orderId) as { s: number }).s;
  if (captured <= 0 || refunded < captured) return false;
  const res = db.run("UPDATE promo_redemptions SET state = 'REFUNDED', updated_at = ? WHERE order_id = ? AND state = 'REDEEMED'", [now(), orderId]);
  return res.changes > 0;
}

/* ---------------- admin + reads ---------------- */

export class PromoAdminError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

/** Create a code (admin/promoter console). The event must exist; PERCENT
 * value is bps (2000 = 20% ≤ 10000), FIXED_MINOR is market minor units. */
export function createPromo(user: AuthUser, params: {
  code?: string;
  event_slug?: string;
  event_id?: string;
  kind?: "PERCENT" | "FIXED_MINOR";
  value?: number;
  funded_by?: "PROMOTER" | "PLATFORM";
  max_redemptions?: number;
  per_fan_limit?: number;
  min_qty?: number;
  valid_days?: number;
}): { promo: PromoRow } {
  const event = params.event_slug
    ? (db.query("SELECT id FROM events WHERE slug = ?").get(params.event_slug) as { id: string } | undefined)
    : (db.query("SELECT id FROM events WHERE id = ?").get(params.event_id ?? "") as { id: string } | undefined);
  if (!event) throw new PromoAdminError("NOT_FOUND", "event not found", 404);
  const code = String(params.code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new PromoAdminError("PROMO_CODE_INVALID", "codes are 3–20 letters/digits (A–Z, 0–9)", 422);
  if (promoByCode(code)) throw new PromoAdminError("PROMO_CODE_TAKEN", `code ${code} already exists`, 409);
  const kind = params.kind === "FIXED_MINOR" ? "FIXED_MINOR" : "PERCENT";
  const value = Math.floor(Number(params.value ?? 0));
  if (!Number.isFinite(value) || value <= 0) throw new PromoAdminError("PROMO_VALUE_INVALID", "value must be positive (bps for PERCENT, minor units for FIXED_MINOR)", 422);
  if (kind === "PERCENT" && value > 10_000) throw new PromoAdminError("PROMO_VALUE_INVALID", "PERCENT value is basis points — max 10000 (100%)", 422);
  const funded_by = params.funded_by === "PLATFORM" ? "PLATFORM" : "PROMOTER";
  const maxRedemptions = Math.max(1, Math.floor(Number(params.max_redemptions ?? 50)));
  const perFan = Math.max(1, Math.floor(Number(params.per_fan_limit ?? 1)));
  const minQty = Math.max(1, Math.floor(Number(params.min_qty ?? 1)));
  const validDays = Math.max(1, Math.floor(Number(params.valid_days ?? 365)));
  const ts = now();
  const id = `promo_${randomBytes(6).toString("hex")}`;
  db.run(
    `INSERT INTO promo_codes (id, code, event_id, kind, value, funded_by, max_redemptions, per_fan_limit, min_qty, valid_from, valid_until, status, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?, 'ACTIVE', ?, ?, ?)`,
    [id, code, event.id, kind, value, funded_by, maxRedemptions, perFan, minQty, ts, new Date(Date.now() + validDays * 86400_000).toISOString(), user.id, ts, ts],
  );
  return { promo: promoById(id)! };
}

/** The public preview: the discounted quote a fan would pay, or the named
 * refusal. fanKey optional (per-fan battery needs it; previews without a
 * key skip that check honestly). */
export function promoPreview(args: {
  event_slug: string;
  tier_id?: string;
  qty?: number;
  code?: string;
  rail?: string;
  fan_key?: string | null;
  unit_price_minor: number;
  market: "ZW" | "ZA" | "KE" | "NG" | "GH";
}) {
  const event = db.query("SELECT id FROM events WHERE slug = ?").get(args.event_slug) as { id: string } | undefined;
  if (!event) return fail("NOT_FOUND", "event not found", 404);
  const qty = Math.max(1, Math.min(10, Math.floor(Number(args.qty ?? 1))));
  const check = validatePromo(event.id, args.unit_price_minor, qty, String(args.code ?? ""), args.fan_key ?? null);
  return check;
}

/** All codes for the admin console, each with live budget facts. */
export function listPromos(): { promos: (PromoRow & { event_title: string; event_slug: string; redeemed: number; pending: number; refunded: number; budget_remaining: number })[] } {
  const rows = db
    .query(
      `SELECT pc.*, e.title AS event_title, e.slug AS event_slug FROM promo_codes pc JOIN events e ON e.id = pc.event_id ORDER BY pc.created_at DESC LIMIT 200`,
    )
    .all() as (PromoRow & { event_title: string; event_slug: string })[];
  const counts = new Map(
    (db
      .query("SELECT promo_id, state, COUNT(*) AS c FROM promo_redemptions GROUP BY promo_id, state")
      .all() as { promo_id: string; state: string; c: number }[])
      .map((r) => [`${r.promo_id}:${r.state}`, r.c]),
  );
  return {
    promos: rows.map((p) => {
      const redeemed = counts.get(`${p.id}:REDEEMED`) ?? 0;
      const pending = counts.get(`${p.id}:PENDING`) ?? 0;
      const refunded = counts.get(`${p.id}:REFUNDED`) ?? 0;
      return {
        ...p,
        redeemed,
        pending,
        refunded,
        budget_remaining: Math.max(0, p.max_redemptions - redeemed - pending),
      };
    }),
  };
}

/** Console metrics: the promo program at a glance (counts + discount value
 * given + the platform-funded spend off the Promo.Funding ledger balance). */
export function promoMetrics() {
  const total = (db.query("SELECT COUNT(*) AS c FROM promo_codes").get() as { c: number }).c;
  const redeemed = (db
    .query(
      `SELECT COUNT(*) AS c, COALESCE(SUM(discount_minor),0) AS v FROM promo_redemptions WHERE state IN ('REDEEMED','REFUNDED')`,
    )
    .get() as { c: number; v: number });
  const pending = (db.query("SELECT COUNT(*) AS c FROM promo_redemptions WHERE state = 'PENDING'").get() as { c: number }).c;
  const byFunder = db
    .query("SELECT funded_by, COUNT(*) AS c FROM promo_codes GROUP BY funded_by")
    .all() as { funded_by: string; c: number }[];
  const fundingBalance = (db
    .query(
      `SELECT COALESCE(SUM(p.dr - p.cr),0) AS net FROM ledger_postings p JOIN ledger_events e ON e.seq = p.event_seq WHERE e.kind = 'promo_funded' AND p.account = 'Promo.Funding'`,
    )
    .get() as { net: number }).net;
  return {
    codes: total,
    platform_funded_codes: byFunder.find((r) => r.funded_by === "PLATFORM")?.c ?? 0,
    promoter_funded_codes: byFunder.find((r) => r.funded_by === "PROMOTER")?.c ?? 0,
    redemptions: redeemed.c,
    discounts_given_minor: redeemed.v,
    pending_redemptions: pending,
    platform_funding_minor: fundingBalance,
  };
}

/* ---------------- demo codes (idempotent, live events only) ---------------- */

/** A handful of REAL codes on the live anchor events so the surface has
 * material on every restart — INSERT OR IGNORE on the UNIQUE code; events
 * missing (fresh DB before seed) simply skip, and seed() lands them on
 * fresh boots via this same call. */
export function ensureDemoPromoCodes(): number {
  const DEMO: { code: string; slug: string; kind: "PERCENT" | "FIXED_MINOR"; value: number; funded_by: "PROMOTER" | "PLATFORM"; max: number; perFan: number; minQty: number }[] = [
    { code: "CHURCH20", slug: "harare-gospel-convention", kind: "PERCENT", value: 2000, funded_by: "PROMOTER", max: 50, perFan: 1, minQty: 1 },
    { code: "FAMILY500", slug: "bulawayo-praise-convention", kind: "FIXED_MINOR", value: 500, funded_by: "PROMOTER", max: 50, perFan: 1, minQty: 2 },
    { code: "JOZICREW10", slug: "joburg-gospel-convention", kind: "PERCENT", value: 1000, funded_by: "PLATFORM", max: 30, perFan: 1, minQty: 2 },
    { code: "CAPETEAM15", slug: "cape-town-praise-festival", kind: "PERCENT", value: 1500, funded_by: "PROMOTER", max: 40, perFan: 2, minQty: 2 },
    { code: "NAIRABOBI", slug: "african-stars-tour-nairobi", kind: "PERCENT", value: 1000, funded_by: "PROMOTER", max: 40, perFan: 1, minQty: 1 },
  ];
  let landed = 0;
  const ts = now();
  for (const d of DEMO) {
    const event = db.query("SELECT id FROM events WHERE slug = ?").get(d.slug) as { id: string } | undefined;
    if (!event) continue;
    const res = db.run(
      `INSERT OR IGNORE INTO promo_codes (id, code, event_id, kind, value, funded_by, max_redemptions, per_fan_limit, min_qty, valid_from, valid_until, status, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?, 'ACTIVE', 'u_admin', ?, ?)`,
      [`promo_${d.code.toLowerCase()}`, d.code, event.id, d.kind, d.value, d.funded_by, d.max, d.perFan, d.minQty, "2026-01-01T00:00:00.000Z", "2027-12-31T23:59:59.999Z", ts, ts],
    );
    if (res.changes > 0) landed++;
  }
  return landed;
}
