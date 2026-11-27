/**
 * Resale marketplace — P2-S2 (2026-11-24), the Phase 2 runway's
 * "listing → capped-price offer → sale → reissue with the ledger exact at
 * every step (the REA ontology makes resale a first-class event, not a
 * bolt-on)".
 *
 * Policy (anti-scalper, view 21's fee-cap posture carried to resale):
 *  - the ASK is capped at the original FACE value (RESALE_CAP_BPS, all
 *    markets — a fan may recover what they paid, never profit);
 *  - the seller pays a 5% resale fee (RESALE_FEE_BPS) from the ask;
 *  - the buyer pays the SAME all-in quote basis as a primary order (face =
 *    ask: fan fee + payment line + VAT per market) on the SAME rails, the
 *    SAME signed-webhook wall and the SAME recon — a resale purchase is a
 *    REAL order (orders.kind = 'RESALE'), never a private money path;
 *  - the fraud v2 screen is channel-blind here too: blocklisted sellers
 *    cannot list (tokenBlocked), buyers ride checkOrderFraud (velocity +
 *    per-event caps + fingerprint scoring), and the captcha gate defends
 *    the reserve exactly as it defends the atomic hold (view 12);
 *  - while LISTED, the seller's own pass is NOT admissible (fail-closed at
 *    the gate + in the signed revocation snapshot for offline scanners) —
 *    a live rotating code and an open sale of the same right cannot
 *    coexist. Cancel the listing and the pass re-admits.
 *
 * Reissue (the credential chain): on capture, the original right moves to
 * TRANSFERRED (its code classifies REJECTED_NOT_ACTIVE at the gate,
 * fail-closed), and a NEW right is minted for the buyer with a fresh seed,
 * chain_count = old + 1 and origin 'RESALE' — the provenance is named, the
 * chain is auditable (floor row 33's transfer-chain family).
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
// task 2-a (Agent C): publication visibility — the resale marketplace feed
// is a public event-listing consumer (directive §7.2).
import { PUBLIC_EVENT_SQL } from "./catalog/publication";
import type { AuthUser } from "./auth";
import { appendEvent, replay } from "./ledger";
import { bps, fromPriceMinor, quote, type Market, type RailId } from "./pricing";
import { checkOrderFraud, enqueueReview, recordCaptchaAttempt, tokenBlocked } from "./fraud";
import { orderView } from "./order-core";
import { reissueRightForSale } from "./pass";

export const RESALE_CAP_BPS = 10_000; // cap at original face — all markets (anti-scalper)
export const RESALE_FEE_BPS = 500; // 5% seller fee, deducted from the ask
export const MIN_ASK_MINOR = 100; // $1.00-class floor (per-market minor units)
export const RESALE_RESERVE_TTL_SECS = 480; // same bound as the atomic hold (view 12)

/** The listing state machine: LISTED → RESERVED (a buyer holds it, TTL) →
 * SOLD (capture) | back to LISTED (TTL sweep / decline) · CANCELLED (seller
 * delists, or the right is revoked/refunded). */
export type ListingState = "LISTED" | "RESERVED" | "SOLD" | "CANCELLED";

export interface ListingRow {
  id: string;
  right_id: string;
  event_id: string;
  tier_id: string;
  seller_user_id: string;
  seller_device: string;
  ask_minor: number;
  face_minor: number;
  cap_bps: number;
  state: ListingState;
  buyer_order_id: string | null;
  buyer_user_id: string | null;
  reserved_until: string | null;
  sold_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
}

export type ResaleError = { ok: false; code: string; message: string; status: number };
export type ResaleResult<T> = { ok: true; value: T } | ResaleError;

const fail = (code: string, message: string, status: number): ResaleError => ({ ok: false, code, message, status });
export const capMinorFor = (faceMinor: number): number => bps(faceMinor, RESALE_CAP_BPS);

/** Who holds a right: the order's fan, OVERRIDDEN by a claimed pass claim
 * (P2-S1: a conversational order's claim code binds the order to the
 * claiming fan — the claimer is the holder, and only the holder may list). */
export function ownerOfRight(rightId: string): string | null {
  const right = db.query("SELECT order_id FROM admission_rights WHERE id = ?").get(rightId) as { order_id: string | null } | undefined;
  if (!right?.order_id) return null;
  // 2026-11-25 (TH-REA-GAP-CLOSURE per-right ownership fix): a TRANSFER claim
  // bound to THIS right hands over exactly this pass — sibling passes on the
  // same order keep their true holder. (The claim row is re-pointed to the
  // live right at claim time — see accounts.ts pointClaimAtNewRight.)
  const transferClaim = db
    .query("SELECT claimed_by FROM pass_claims WHERE right_id = ? AND state = 'CLAIMED' AND kind = 'TRANSFER' ORDER BY claimed_at DESC LIMIT 1")
    .get(rightId) as { claimed_by: string } | undefined;
  if (transferClaim?.claimed_by) return transferClaim.claimed_by;
  // whole-order claims (the WhatsApp/channel ORDER claims) still own the order
  const claim = db
    .query("SELECT claimed_by FROM pass_claims WHERE order_id = ? AND state = 'CLAIMED' AND kind = 'ORDER' ORDER BY claimed_at DESC LIMIT 1")
    .get(right.order_id) as { claimed_by: string } | undefined;
  if (claim?.claimed_by) return claim.claimed_by;
  const order = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(right.order_id) as { fan_user_id: string } | undefined;
  return order?.fan_user_id ?? null;
}

function maskLabel(label: string): string {
  const parts = label.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

export interface ListingView {
  listing_id: string;
  right_id: string;
  state: ListingState;
  event: { slug: string; title: string; city: string; venue: string; starts_at: string; cover: string; market: Market; currency: string };
  tier: { id: string; name: string; face_minor: number };
  ask_minor: number;
  face_minor: number;
  cap_minor: number;
  discount_pct: number; // (face − ask) / face, positive = below face
  seller_label: string;
  chain_count: number;
  from_price: { total_minor: number; rail: RailId; ccy: string } | null;
  reserved_until: string | null;
  buyer_order_id: string | null;
  mine: boolean;
  listed_at: string;
}

export function listingView(row: ListingRow, viewerId?: string | null): ListingView {
  const event = db.query("SELECT slug, title, city, venue, starts_at, cover, market, currency FROM events WHERE id = ?").get(row.event_id) as any;
  const tier = db.query("SELECT name FROM tiers WHERE id = ?").get(row.tier_id) as { name: string } | undefined;
  const right = db.query("SELECT holder_label, chain_count FROM admission_rights WHERE id = ?").get(row.right_id) as
    | { holder_label: string; chain_count: number }
    | undefined;
  const from = fromPriceMinor(event.market as Market, row.ask_minor);
  return {
    listing_id: row.id,
    right_id: row.right_id,
    state: row.state,
    event: {
      slug: event.slug, title: event.title, city: event.city, venue: event.venue,
      starts_at: event.starts_at, cover: event.cover, market: event.market, currency: event.currency,
    },
    tier: { id: row.tier_id, name: tier?.name ?? "Ticket", face_minor: row.face_minor },
    ask_minor: row.ask_minor,
    face_minor: row.face_minor,
    cap_minor: capMinorFor(row.face_minor),
    discount_pct: row.face_minor > 0 ? Math.round(((row.face_minor - row.ask_minor) / row.face_minor) * 100) : 0,
    seller_label: right ? maskLabel(right.holder_label) : "Fan",
    chain_count: right?.chain_count ?? 0,
    from_price: { total_minor: from.total, rail: from.rail, ccy: event.currency },
    reserved_until: row.reserved_until,
    buyer_order_id: row.buyer_order_id,
    mine: !!viewerId && row.seller_user_id === viewerId,
    listed_at: row.created_at,
  };
}

const listingById = (id: string): ListingRow | undefined =>
  db.query("SELECT * FROM resale_listings WHERE id = ?").get(id) as ListingRow | undefined;

const eventOf = (eventId: string) =>
  db.query("SELECT * FROM events WHERE id = ?").get(eventId) as { id: string; transfer_enabled: number; status: string; starts_at: string; market: Market } | undefined;

/** The full eligibility battery for listing one right. Every refusal names
 * its rule (drill P2R1 asserts the over-cap and revoked-right cases). */
function listingEligibility(
  user: AuthUser,
  rightId: string,
  deviceToken: string,
):
  | { ok: true; right: { id: string; order_id: string | null; event_id: string; tier_id: string; status: string; origin: string }; event: { id: string; transfer_enabled: number; status: string; starts_at: string; market: Market } }
  | ResaleError {
  const right = db.query("SELECT * FROM admission_rights WHERE id = ?").get(rightId) as
    | { id: string; order_id: string | null; event_id: string; tier_id: string; status: string; origin: string }
    | undefined;
  if (!right) return fail("NOT_FOUND", "admission right not found", 404);
  if (right.status !== "ACTIVE") {
    return fail("RESALE_RIGHT_NOT_ACTIVE", `this pass is ${right.status} — only ACTIVE passes may be listed (revoked, consumed and transferred passes refuse)`, 403);
  }
  if (right.origin !== "ORDER" && right.origin !== "RESALE") {
    return fail("RESALE_NOT_RESELLABLE", `passes of origin ${right.origin} (comp/guest pools) are not resellable — no free-ticket profiteering`, 403);
  }
  const owner = ownerOfRight(rightId);
  if (owner !== user.id) {
    return fail("RESALE_NOT_OWNER", "only the current holder of this pass may list it", 403);
  }
  const event = eventOf(right.event_id);
  if (!event || !event.transfer_enabled) {
    return fail("RESALE_DISABLED", "this event has transfers/resale disabled by the organizer", 403);
  }
  // DRILL is the sandbox's fixture-visibility marker (hidden from public
  // discovery AND the public marketplace feed), not a market state — the
  // ops drills exercise the full resale path on quarantined fixtures.
  if (event.status !== "ON_SALE" && event.status !== "DRILL") {
    return fail("RESALE_EVENT_CLOSED", `event status is ${event.status} — resale rides the on-sale window`, 409);
  }
  if (new Date(event.starts_at).getTime() < Date.now()) {
    return fail("RESALE_EVENT_PAST", "this event has already started — listings close at showtime", 409);
  }
  const open = db
    .query("SELECT id, state FROM resale_listings WHERE right_id = ? AND state IN ('LISTED','RESERVED')")
    .get(rightId) as { id: string; state: string } | undefined;
  if (open) {
    return fail("RESALE_ALREADY_LISTED", `this pass already has an open listing (${open.id}, ${open.state})`, 409);
  }
  if (tokenBlocked(deviceToken || `user:${user.id}`)) {
    return fail("RESALE_SELLER_BLOCKED", "seller device is on the fraud v2 blocklist (cooldown) — listing refused", 403);
  }
  return { ok: true as const, right, event };
}

/* ---------------- list (the capped-price offer) ---------------- */

export function listRight(
  user: AuthUser,
  params: { right_id: string; ask_minor: number; device_token?: string },
): ResaleResult<ListingView> {
  const deviceToken = String(params.device_token ?? `user:${user.id}`);
  const eligible = listingEligibility(user, params.right_id, deviceToken);
  if (!eligible.ok) return eligible;
  const tier = db.query("SELECT price_minor FROM tiers WHERE id = ?").get(eligible.right.tier_id) as { price_minor: number };
  const face = tier.price_minor;
  const cap = capMinorFor(face);
  const ask = Math.floor(Number(params.ask_minor));
  if (!Number.isFinite(ask) || ask < MIN_ASK_MINOR) {
    return fail("RESALE_ASK_INVALID", `asking price must be at least ${MIN_ASK_MINOR} minor units`, 422);
  }
  if (ask > cap) {
    return fail(
      "RESALE_OVER_CAP",
      `anti-scalper cap: asking ${ask} exceeds the cap of ${cap} (face ${face} × ${RESALE_CAP_BPS / 100}%). You may recover what you paid, never more.`,
      422,
    );
  }
  const id = `rl_${randomBytes(8).toString("hex")}`;
  const ts = now();
  const tx = db.transaction(() => {
    db.run(
      `INSERT INTO resale_listings (id, right_id, event_id, tier_id, seller_user_id, seller_device, ask_minor, face_minor, cap_bps, state, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,'LISTED',?,?)`,
      [id, params.right_id, eligible.right.event_id, eligible.right.tier_id, user.id, deviceToken, ask, face, RESALE_CAP_BPS, ts, ts],
    );
    // fail-closed while listed: the seller's own code must stop admitting
    // (engine-side gate check + the signed revocation snapshot offline)
    db.run("INSERT OR REPLACE INTO revocations (right_id, reason, revoked_at) VALUES (?,?,?)", [params.right_id, "RESALE_LISTED", ts]);
    appendEvent({
      kind: "resale_listed", listing_id: id, right_id: params.right_id, event_id: eligible.right.event_id,
      ask_minor: ask, face_minor: face, cap_bps: RESALE_CAP_BPS, seller_id: user.id,
    });
  });
  try {
    tx();
  } catch (e) {
    return fail("RESALE_LIST_FAILED", e instanceof Error ? e.message : "listing failed", 500);
  }
  return { ok: true, value: listingView(listingById(id)!, user.id) };
}

/* ---------------- cancel (delist — the pass re-admits) ---------------- */

export function cancelListing(user: AuthUser, listingId: string, reason = "seller delisted"): ResaleResult<ListingView> {
  const listing = listingById(listingId);
  if (!listing) return fail("NOT_FOUND", "listing not found", 404);
  if (listing.seller_user_id !== user.id && user.role !== "admin" && user.role !== "staff") {
    return fail("RESALE_NOT_OWNER", "only the seller (or ops) may cancel this listing", 403);
  }
  if (listing.state === "RESERVED") {
    return fail("RESALE_RESERVED", "a buyer is mid-purchase on this listing (reserve TTL governs) — cancellation unlocks at expiry", 409);
  }
  if (listing.state !== "LISTED") {
    return fail("RESALE_NOT_OPEN", `listing is ${listing.state} — nothing to cancel`, 409);
  }
  const tx = db.transaction(() => {
    db.run("UPDATE resale_listings SET state = 'CANCELLED', cancel_reason = ?, updated_at = ? WHERE id = ?", [reason, now(), listingId]);
    // the right re-admits: lift the fail-closed listing row from the snapshot
    db.run("DELETE FROM revocations WHERE right_id = ? AND reason = 'RESALE_LISTED'", [listing.right_id]);
  });
  tx();
  return { ok: true, value: listingView(listingById(listingId)!, user.id) };
}

/* ---------------- reserve (the capped-price sale, step 1: the hold) ---------------- */

export function reserveListing(
  user: AuthUser,
  params: { listing_id: string; captcha_id: string; captcha_answer: string | number; device_token: string; fingerprint?: string | null },
): ResaleResult<{ listing: ListingView; order: ReturnType<typeof orderView> }> {
  const listing = listingById(params.listing_id);
  if (!listing) return fail("NOT_FOUND", "listing not found", 404);
  if (listing.state !== "LISTED") {
    return fail(listing.state === "RESERVED" ? "RESALE_LISTING_TAKEN" : "RESALE_NOT_LISTED", `listing is ${listing.state}`, listing.state === "RESERVED" ? 409 : 409);
  }
  const event = eventOf(listing.event_id);
  if (!event) return fail("NOT_FOUND", "event not found", 404);
  if (event.status !== "ON_SALE" && event.status !== "DRILL") return fail("RESALE_EVENT_CLOSED", `event status is ${event.status}`, 409);
  if (new Date(event.starts_at).getTime() < Date.now()) return fail("RESALE_EVENT_PAST", "this event has already started", 409);
  if (listing.seller_user_id === user.id) {
    return fail("RESALE_OWN_LISTING", "you already hold this pass — a seller cannot buy their own listing", 409);
  }
  // the fraud v2 screen is channel-blind: a resale buyer carries velocity,
  // per-event caps (resale orders count — hoarding control) and fingerprint
  // scoring exactly like a primary-order buyer
  const deviceToken = String(params.device_token ?? "anon");
  const fingerprint = params.fingerprint ? String(params.fingerprint).slice(0, 128) : null;
  const fraud = checkOrderFraud(deviceToken, fingerprint, listing.event_id);
  if (!fraud.ok) {
    const code = fraud.reason === "PER_EVENT_CAP" ? "FRAUD_PER_EVENT_CAP" : fraud.reason === "FINGERPRINT" ? "FRAUD_FINGERPRINT" : fraud.reason === "BLOCKED" ? "FRAUD_BLOCKED" : "FRAUD_VELOCITY";
    return fail(code, fraud.detail, fraud.reason === "BLOCKED" ? 403 : 429);
  }
  // the SAME captcha gate defends the reserve (view 12 — no bot bypass)
  const captcha = db.query("SELECT * FROM captcha WHERE id = ?").get(params.captcha_id) as any;
  if (!captcha || captcha.used || captcha.answer !== String(params.captcha_answer ?? "").trim()) {
    if (captcha && !captcha.used) recordCaptchaAttempt(captcha.id, deviceToken, false);
    return fail("CAPTCHA_FAILED", "captcha gate failed (view 12)", 400);
  }
  // the reserve TTL, same bound as the atomic hold
  const reservedUntil = new Date(Date.now() + RESALE_RESERVE_TTL_SECS * 1000).toISOString();
  const orderId = `ord_${randomBytes(8).toString("hex")}`;
  const correlationId = `corr_${randomBytes(8).toString("hex")}`;
  const res = db.run(
    "UPDATE resale_listings SET state = 'RESERVED', buyer_order_id = ?, buyer_user_id = ?, reserved_until = ?, updated_at = ? WHERE id = ? AND state = 'LISTED'",
    [orderId, user.id, reservedUntil, now(), listing.id],
  );
  if (res.changes === 0) {
    // a concurrent buyer took it between the read and this write — the
    // conditional UPDATE is the atomicity proof (zero double-sale)
    return fail("RESALE_LISTING_TAKEN", "another buyer holds this listing — try the next one", 409);
  }
  const tx = db.transaction(() => {
    db.run("UPDATE captcha SET used = 1 WHERE id = ?", [captcha.id]);
    db.run(
      `INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fingerprint, fan_user_id, created_at, updated_at, kind, listing_id)
       VALUES (?,?,?,?,?,'HELD',?,?,?,?,?, 'RESALE', ?)`,
      [orderId, correlationId, listing.event_id, listing.tier_id, 1, deviceToken, fingerprint, user.id, now(), now(), listing.id],
    );
    if (fraud.flagged) enqueueReview(orderId, deviceToken, fingerprint, fraud.score, fraud.signals);
  });
  tx();
  return { ok: true, value: { listing: listingView(listingById(listing.id)!, user.id), order: orderView(orderId) } };
}

/* ---------------- the settlement (called by applyCapture, inside its tx) ---------------- */

/** The resale capture commit — emits resale_settled + resale_reissued,
 * marks the listing SOLD, reissues the credential, and returns settlement
 * facts for the caller's settlement rows. MUST run inside the capture
 * transaction (the caller owns payment_captured). */
export function settleResaleCapture(args: {
  rail: string;
  paymentId: string;
  orderId: string;
  listingId: string;
  pricingQuote: ReturnType<typeof quote>;
}): { seller_proceeds: number; resale_fee: number; rail_fee: number; psp_fee: number } {
  const listing = listingById(args.listingId)!;
  const q = args.pricingQuote;
  const ask = listing.ask_minor;
  const resale_fee = bps(ask, RESALE_FEE_BPS);
  const seller_proceeds = ask - resale_fee;
  const rail_fee = q.payment_line - q.payments_margin;
  const buyerName = (db.query("SELECT name FROM users u JOIN orders o ON o.fan_user_id = u.id WHERE o.id = ?").get(args.orderId) as { name: string } | undefined)?.name ?? "Ticket holder";

  // 1. the resale split — ledger-exact (Σ credits == gross, dust → platform)
  appendEvent({
    kind: "resale_settled", payment_id: args.paymentId, listing_id: listing.id, order_id: args.orderId,
    gross: q.total, ask_minor: ask, fan_fee: q.fan_fee, resale_fee, payments_margin: q.payments_margin,
    rail_fee, vat: q.vat, seller_proceeds,
  });
  // 2. the credential-chain transfer: old right TRANSFERRED (its code stays
  //    matched but dead — fail-closed), new right minted to the buyer with
  //    chain_count + 1 and a FRESH seed (new rotating codes)
  const reissued = reissueRightForSale(listing.right_id, args.orderId, buyerName);
  appendEvent({
    kind: "resale_reissued", listing_id: listing.id, order_id: args.orderId,
    right_id_old: listing.right_id, right_id_new: reissued.right_id_new, chain_count: reissued.chain_count, holder_label: buyerName,
  });
  // 3. the listing closes
  db.run("UPDATE resale_listings SET state = 'SOLD', sold_at = ?, updated_at = ? WHERE id = ?", [now(), now(), listing.id]);
  return { seller_proceeds, resale_fee, rail_fee, psp_fee: Math.max(0, rail_fee - q.payments_margin) };
}

/* ---------------- reads ---------------- */

export function marketplaceFeed(params: { market?: string; event_slug?: string; viewerId?: string | null }): { listings: ListingView[]; count: number } {
  let rows = db.query("SELECT * FROM resale_listings WHERE state = 'LISTED' ORDER BY created_at DESC").all() as ListingRow[];
  // task 2-a: listings surface only for events on the public catalog (was:
  // DRILL-only exclusion) — NOT(PUBLIC_EVENT_SQL) is the same canonical
  // predicate every other public consumer uses, inverted to the hidden set.
  const hiddenEventIds = new Set(
    (db.query(`SELECT id FROM events WHERE NOT (${PUBLIC_EVENT_SQL})`).all() as { id: string }[]).map((r) => r.id),
  );
  rows = rows.filter((r) => !hiddenEventIds.has(r.event_id));
  if (params.event_slug) {
    const evt = db.query("SELECT id FROM events WHERE slug = ?").get(params.event_slug) as { id: string } | undefined;
    rows = evt ? rows.filter((r) => r.event_id === evt.id) : [];
  }
  let views = rows.map((r) => listingView(r, params.viewerId));
  if (params.market) views = views.filter((v) => v.event.market === params.market);
  return { listings: views, count: views.length };
}

export function myListings(user: AuthUser): { listings: ListingView[] } {
  const rows = db.query("SELECT * FROM resale_listings WHERE seller_user_id = ? ORDER BY created_at DESC LIMIT 50").all(user.id) as ListingRow[];
  return { listings: rows.map((r) => listingView(r, user.id)) };
}

/** The listing an order belongs to (the intent path + the capture branch). */
export function listingForOrder(orderId: string): ListingRow | null {
  return (db.query("SELECT * FROM resale_listings WHERE buyer_order_id = ?").get(orderId) as ListingRow | undefined) ?? null;
}

/** The all-in quote for buying one listing on a rail (face = ask). */
export function quoteForListing(listingId: string, rail: RailId): ResaleResult<{ quote: ReturnType<typeof quote>; listing: ListingView }> {
  const listing = listingById(listingId);
  if (!listing) return fail("NOT_FOUND", "listing not found", 404);
  const event = eventOf(listing.event_id);
  if (!event) return fail("NOT_FOUND", "event not found", 404);
  const q = quote(event.market, rail, listing.ask_minor, 1);
  return { ok: true, value: { quote: q, listing: listingView(listing) } };
}

export function resaleMetrics() {
  const byState = {} as Record<ListingState, number>;
  for (const r of db.query("SELECT state, COUNT(*) AS c FROM resale_listings GROUP BY state").all() as { state: ListingState; c: number }[]) byState[r.state] = r.c;
  const sold = db
    .query("SELECT COALESCE(SUM(json_extract(payload_json, '$.ask_minor')),0) AS gmv, COUNT(*) AS n FROM ledger_events WHERE kind = 'resale_settled'")
    .get() as { gmv: number; n: number };
  const fees = db
    .query("SELECT COALESCE(SUM(json_extract(payload_json, '$.resale_fee')),0) AS f FROM ledger_events WHERE kind = 'resale_settled'")
    .get() as { f: number };
  const listed = db.query("SELECT COUNT(*) AS c FROM resale_listings WHERE state = 'LISTED'").get() as { c: number };
  const asks = db.query("SELECT COALESCE(AVG(ask_minor * 1.0 / NULLIF(face_minor, 0)), 1) AS r FROM resale_listings WHERE state IN ('LISTED','SOLD')").get() as { r: number };
  const sellerPayable = replay().find((b) => b.account === "Resale.SellerPayable");
  return {
    policy: {
      cap_bps: RESALE_CAP_BPS,
      cap_rule: "asking price capped at original face — recover, never profit",
      resale_fee_bps: RESALE_FEE_BPS,
      reserve_ttl_secs: RESALE_RESERVE_TTL_SECS,
    },
    listings: {
      listed: listed.c,
      reserved: byState.RESERVED ?? 0,
      sold: byState.SOLD ?? 0,
      cancelled: byState.CANCELLED ?? 0,
    },
    sold_count: sold.n,
    sold_gmv_minor: sold.gmv,
    platform_resale_fees_minor: fees.f,
    avg_ask_vs_face: Math.round((asks.r ?? 1) * 1000) / 1000,
    seller_payables_minor: sellerPayable ? sellerPayable.cr - sellerPayable.dr : 0,
  };
}

/* ---------------- the TTL sweep (the reserve's honest bound) ---------------- */

/** RESERVED past its TTL returns to LISTED and the buyer's order dies —
 * mirroring sweepExpired (a late capture then rides the late-money
 * auto-refund path, so money never vanishes and the right never
 * double-issues). */
export function sweepResaleReservations() {
  const stale = db
    .query("SELECT * FROM resale_listings WHERE state = 'RESERVED' AND reserved_until IS NOT NULL AND reserved_until <= ?")
    .all(now()) as ListingRow[];
  for (const listing of stale) {
    const tx = db.transaction(() => {
      db.run(
        "UPDATE resale_listings SET state = 'LISTED', buyer_order_id = NULL, buyer_user_id = NULL, reserved_until = NULL, updated_at = ? WHERE id = ? AND state = 'RESERVED'",
        [now(), listing.id],
      );
      if (listing.buyer_order_id) {
        db.run("UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE id = ? AND state IN ('NEW','HELD','PAYMENT_PENDING')", [now(), listing.buyer_order_id]);
      }
    });
    try {
      tx();
    } catch (e) {
      console.error("[resale-sweep] error", e);
    }
  }
  return stale.length;
}
