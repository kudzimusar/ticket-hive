/**
 * Commerce (R5 — facts E15/E16 + E14 seller readiness,
 * TH-REA-GAP-CLOSURE-R2-R8-01, schema v2.10).
 *
 * Four families, one honesty rule: NO external transactions (D-R4 DEFERRED —
 * insurance/travel stay gated elsewhere; partner badges forbidden, D-R8).
 *
 *  - GIFT CARDS (E15): a REAL liability model. Issuing funds a SANDBOX cash
 *    account (the purchaser's sandbox payment line — no PSP, no webhook) and
 *    grows the GiftCard.Liability balance on the REA journal; redemption is
 *    an atomic conditional UPDATE that can never drive a balance below zero
 *    and posts the compensating direction. Σ GiftCard.Liability (cr − dr) ==
 *    Σ live card balances — the conservation law the battery asserts.
 *
 *  - VIP PACKAGES (E16): REAL inventory (guarded qty_remaining counter) with
 *    a 10-minute reservation hold (its own table — the existing holds table
 *    is order-locked UNIQUE and tier-bound). Purchase itself is checkout-flow
 *    territory (A5/existing); the reserve holds one package honestly.
 *
 *  - DEALS HUB (E16): computed from REAL data only — active promo codes
 *    joined to their live events, priced through the same all-in quote the
 *    fan would pay. No invented rows; empty sections stay empty.
 *
 *  - SELLER PAYOUT READINESS (E14, engine only — A6 builds the UI): masked
 *    storage (bank account + tax reference keep ONLY last-4; raw values are
 *    never persisted, never returned), the classic two-deposit challenge with
 *    a 3-attempt strike and cooldown lock. Payout EXECUTION stays out of
 *    scope (admin settle authority, amendment 02).
 *
 * The ledger integration: postGiftCardJournal() writes into the SAME
 * ledger_events/ledger_postings tables ledger.ts owns (its appendEvent is
 * the pattern — event_key dedup, Σdr == Σcr per event, immutable append).
 * The closed EconomicEvent union in ledger.ts is not widened (that file is
 * not this agent's to edit): the gift-card liability family posts with its
 * own kinds (giftcard_issued / giftcard_redeemed) through the identical
 * table contract, so replay()/checkInvariants() see balanced, monotonic
 * journal rows and the two new accounts (Sandbox.Cash debit-natural,
 * GiftCard.Liability credit-natural).
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import type { AuthUser } from "./auth";
import { CCY, quote, RAILS, type Market, type RailId } from "./pricing";

export type CommerceError = { ok: false; code: string; message: string; status: number; extra?: Record<string, unknown> };
export type CommerceResult<T> = { ok: true; value: T } | CommerceError;
const fail = <T,>(code: string, message: string, status: number, extra: Record<string, unknown> = {}): CommerceResult<T> =>
  ({ ok: false, code, message, status, extra });

/* ---------------- the liability journal (ledger.ts posting pattern) ---------------- */

export const GIFT_CARD_LIABILITY_ACCOUNT = "GiftCard.Liability";
export const SANDBOX_CASH_ACCOUNT = "Sandbox.Cash";

export interface JournalPosting {
  account: string;
  dr?: number;
  cr?: number;
}

/** Append one gift-card economic event to the REA journal — the exact
 * appendEvent discipline from ledger.ts (event_key dedup, Σdr == Σcr,
 * append-only), applied to the gift-card liability family. Wrapped by
 * callers in the same SQLite transaction as the state change it names. */
export function postGiftCardJournal(
  eventKey: string,
  kind: "giftcard_issued" | "giftcard_redeemed",
  payload: Record<string, unknown>,
  postings: JournalPosting[],
): { seq: number; duplicate: boolean } {
  const existing = db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(eventKey) as { seq: number } | undefined;
  if (existing) return { seq: existing.seq, duplicate: true };
  const dr = postings.reduce((a, p) => a + (p.dr ?? 0), 0);
  const cr = postings.reduce((a, p) => a + (p.cr ?? 0), 0);
  if (dr !== cr) throw new Error(`unbalanced gift-card postings for ${eventKey}: dr=${dr} cr=${cr}`);
  const info = db.run(
    "INSERT INTO ledger_events (event_key, kind, payload_json, created_at) VALUES (?,?,?,?)",
    [eventKey, kind, JSON.stringify({ ...payload, kind }), now()],
  );
  const seq = Number(info.lastInsertRowid);
  for (const p of postings) {
    db.run("INSERT INTO ledger_postings (event_seq, account, dr, cr) VALUES (?,?,?,?)", [
      seq, p.account, p.dr ?? 0, p.cr ?? 0,
    ]);
  }
  return { seq, duplicate: false };
}

/** GiftCard.Liability standing balance (cr − dr) as replayed from the
 * journal — asserted against Σ live card balances by the battery. */
export function giftCardLiabilityBalance(): number {
  const row = db
    .query("SELECT COALESCE(SUM(cr),0) - COALESCE(SUM(dr),0) AS net FROM ledger_postings WHERE account = ?")
    .get(GIFT_CARD_LIABILITY_ACCOUNT) as { net: number };
  return row.net;
}

/* ---------------- gift cards (fact E15) ---------------- */

export const GIFT_CARD_TTL_MONTHS = 24; // VISA-style 24-month validity window
const GIFT_CARD_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // readable (no 0/1/O/I)
export const GIFT_CARD_MIN_MINOR = 500; // $5.00-class floor in market minor units
export const GIFT_CARD_MAX_MINOR = 50_000_000; // sanity ceiling; UI offers $5–$500 presets

export type GiftCardState = "ACTIVE" | "REDEEMED" | "EXPIRED";

export interface GiftCardRow {
  id: string;
  code: string;
  initial_minor: number;
  balance_minor: number;
  ccy: string;
  state: GiftCardState;
  issued_at: string;
  expires_at: string;
  event_id: string | null;
  purchaser_user_id: string;
  recipient_label: string | null;
}

const cardById = (id: string): GiftCardRow | undefined =>
  db.query("SELECT * FROM gift_cards WHERE id = ?").get(id) as GiftCardRow | undefined;

const cardByCode = (code: string): GiftCardRow | undefined =>
  db.query("SELECT * FROM gift_cards WHERE code = ?").get(code) as GiftCardRow | undefined;

/** Normalize a entered code: uppercase, strip spaces/dashes, then re-insert
 * the canonical THGC-XXXX-XXXX shape when the 12 payload chars survive. */
function normalizeCode(raw: string): string {
  const clean = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 12 || !clean.startsWith("THGC")) return clean; // best effort — unknown code → NOT_FOUND
  return `THGC-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

function maskCode(code: string): string {
  return `${code.slice(0, 5)}••••-••••`;
}

function maskHolder(label: string): string {
  const parts = label.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

/** Lazy expiry sweep — the TTL discipline of sweepExpired(), scoped to the
 * card family (an expired card keeps its unredeemed balance on the
 * liability honestly; no auto-refund — that is admin territory). */
export function sweepGiftCardExpiry(): number {
  const res = db.run(
    "UPDATE gift_cards SET state = 'EXPIRED' WHERE state = 'ACTIVE' AND expires_at <= ?",
    [now()],
  );
  return res.changes;
}

function eventRef(eventId: string | null): { id: string; slug: string; title: string; cover: string } | null {
  if (!eventId) return null;
  const row = db.query("SELECT id, slug, title, cover FROM events WHERE id = ?").get(eventId) as
    | { id: string; slug: string; title: string; cover: string }
    | undefined;
  return row ?? null;
}

export function giftCardView(row: GiftCardRow, opts: { revealCode: boolean }): {
  id: string;
  code: string;
  state: GiftCardState;
  initial_minor: number;
  balance_minor: number;
  ccy: string;
  recipient_label: string | null;
  event: { id: string; slug: string; title: string; cover: string } | null;
  issued_at: string;
  expires_at: string;
} {
  return {
    id: row.id,
    code: opts.revealCode ? row.code : maskCode(row.code),
    state: row.state,
    initial_minor: row.initial_minor,
    balance_minor: row.balance_minor,
    ccy: row.ccy,
    recipient_label: row.recipient_label,
    event: eventRef(row.event_id),
    issued_at: row.issued_at,
    expires_at: row.expires_at,
  };
}

/** Issue a card (auth). SANDBOX-funded: the purchase records a sandbox
 * payment txn line + the REA posting pair (Dr Sandbox.Cash / Cr
 * GiftCard.Liability) — no rail, no webhook, no external money (D-R4). */
export function issueGiftCard(
  user: AuthUser,
  params: { amount_minor?: number; ccy?: string; recipient_label?: string; event_id?: string },
): CommerceResult<{ card: ReturnType<typeof giftCardView>; receipt: string }> {
  const amount = Math.floor(Number(params.amount_minor ?? 0));
  if (!Number.isFinite(amount) || amount < GIFT_CARD_MIN_MINOR || amount > GIFT_CARD_MAX_MINOR) {
    return fail("GIFT_CARD_AMOUNT_INVALID", `amount must be between ${GIFT_CARD_MIN_MINOR} and ${GIFT_CARD_MAX_MINOR} minor units`, 422);
  }
  const ccy = String(params.ccy ?? "USD").toUpperCase();
  if (!Object.values(CCY).includes(ccy as never)) {
    return fail("GIFT_CARD_CCY_INVALID", `currency must be one of ${Object.values(CCY).join(", ")}`, 422);
  }
  const recipient = String(params.recipient_label ?? "").trim().slice(0, 80) || null;
  let eventId: string | null = null;
  if (params.event_id) {
    const event = db.query("SELECT id FROM events WHERE id = ?").get(String(params.event_id)) as { id: string } | undefined;
    if (!event) return fail("EVENT_NOT_FOUND", "event not found for the branded card", 404);
    eventId = event.id;
  }
  // unique readable code (THGC-XXXX-XXXX), collision-retried
  let code = "";
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = `THGC-${randomCode(4)}-${randomCode(4)}`;
    if (!cardByCode(candidate)) {
      code = candidate;
      break;
    }
  }
  if (!code) return fail("GIFT_CARD_CODE_EXHAUSTED", "could not allocate a unique code — retry", 500);
  const id = `gc_${randomBytes(8).toString("hex")}`;
  const txnId = `gtx_${randomBytes(8).toString("hex")}`;
  const ts = now();
  const expiresAt = new Date(Date.now() + GIFT_CARD_TTL_MONTHS * 30 * 86_400_000).toISOString();
  const tx = db.transaction(() => {
    db.run(
      `INSERT INTO gift_cards (id, code, initial_minor, balance_minor, ccy, state, issued_at, expires_at, event_id, purchaser_user_id, recipient_label)
       VALUES (?,?,?,?,?, 'ACTIVE', ?, ?, ?, ?, ?)`,
      [id, code, amount, amount, ccy, ts, expiresAt, eventId, user.id, recipient],
    );
    // the sandbox payment line — named as such (no external transaction, D-R4)
    db.run(
      "INSERT INTO gift_card_txn (id, card_id, kind, amount_minor, order_id, created_at, note) VALUES (?,?,?, ?, NULL, ?, ?)",
      [txnId, id, "ISSUE", amount, ts, "sandbox payment — liability funded, no external transaction (D-R4 deferred)"],
    );
    postGiftCardJournal(
      `giftcard_issued:${id}`,
      "giftcard_issued",
      { card_id: id, code, purchaser_user_id: user.id, amount_minor: amount, ccy, event_id: eventId },
      [
        { account: SANDBOX_CASH_ACCOUNT, dr: amount },
        { account: GIFT_CARD_LIABILITY_ACCOUNT, cr: amount },
      ],
    );
  });
  tx();
  return {
    ok: true,
    value: {
      card: giftCardView(cardById(id)!, { revealCode: true }),
      receipt: txnId,
    },
  };
}

function randomCode(len: number): string {
  const bytes = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += GIFT_CARD_CODE_ALPHABET[bytes[i] % GIFT_CARD_CODE_ALPHABET.length];
  return out;
}

/** My cards with live balances (auth). */
export function myGiftCards(user: AuthUser): { cards: ReturnType<typeof giftCardView>[] } {
  sweepGiftCardExpiry();
  const rows = db
    .query("SELECT * FROM gift_cards WHERE purchaser_user_id = ? ORDER BY issued_at DESC LIMIT 100")
    .all(user.id) as GiftCardRow[];
  return { cards: rows.map((r) => giftCardView(r, { revealCode: true })) };
}

/** Redeem against a code (auth). Atomic conditional UPDATE — the balance can
 * never go below zero; liability shrinks on the journal by the same amount.
 * Refusals are named: unknown code, expired, exhausted, insufficient. */
export function redeemGiftCard(
  user: AuthUser,
  params: { code?: string; amount_minor?: number; order_id?: string },
): CommerceResult<{ card: ReturnType<typeof giftCardView>; redeemed_minor: number; receipt: string }> {
  const code = normalizeCode(String(params.code ?? ""));
  if (!code) return fail("GIFT_CARD_CODE_REQUIRED", "enter the gift card code", 400);
  const amount = Math.floor(Number(params.amount_minor ?? 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail("GIFT_CARD_AMOUNT_INVALID", "redeem amount must be positive minor units", 422);
  }
  const orderId = params.order_id ? String(params.order_id).slice(0, 64) : null;
  sweepGiftCardExpiry();
  const card = cardByCode(code);
  if (!card) return fail("GIFT_CARD_NOT_FOUND", `gift card ${code} not found`, 404);
  if (card.state === "EXPIRED") {
    return fail("GIFT_CARD_EXPIRED", `gift card ${code} expired ${card.expires_at}`, 410);
  }
  if (card.state === "REDEEMED" || card.balance_minor <= 0) {
    return fail("GIFT_CARD_EXHAUSTED", `gift card ${code} has no remaining balance`, 422);
  }
  if (amount > card.balance_minor) {
    return fail("GIFT_CARD_INSUFFICIENT", `balance is ${card.balance_minor} — cannot redeem ${amount}`, 422);
  }
  const txnId = `gtx_${randomBytes(8).toString("hex")}`;
  const tx = db.transaction(() => {
    // the guarded decrement: fails to change rows if state moved or balance
    // dropped under the amount between the read and this write (race-safe)
    const res = db.run(
      `UPDATE gift_cards
       SET balance_minor = balance_minor - ?,
           state = CASE WHEN balance_minor - ? <= 0 THEN 'REDEEMED' ELSE state END
       WHERE id = ? AND state = 'ACTIVE' AND balance_minor >= ?`,
      [amount, amount, card.id, amount],
    );
    if (res.changes === 0) {
      throw new Error("RACE_BALANCE_MOVED");
    }
    db.run(
      "INSERT INTO gift_card_txn (id, card_id, kind, amount_minor, order_id, created_at, note) VALUES (?,?,?,?,?,?,?)",
      [txnId, card.id, "REDEEM", amount, orderId, now(), `redeemed by ${user.id}${orderId ? ` against order ${orderId}` : ""}`],
    );
    postGiftCardJournal(
      `giftcard_redeemed:${txnId}`,
      "giftcard_redeemed",
      { txn_id: txnId, card_id: card.id, order_id: orderId, amount_minor: amount, ccy: card.ccy, redeemed_by: user.id },
      [
        { account: GIFT_CARD_LIABILITY_ACCOUNT, dr: amount },
        { account: SANDBOX_CASH_ACCOUNT, cr: amount },
      ],
    );
  });
  try {
    tx();
  } catch (e) {
    // concurrent redeem moved the balance first — re-read and name it
    const fresh = cardByCode(code);
    if (fresh && fresh.balance_minor < amount) {
      return fail("GIFT_CARD_INSUFFICIENT", `balance is ${fresh.balance_minor} — cannot redeem ${amount}`, 422);
    }
    return fail("GIFT_CARD_REDEEM_RACE", "the card changed while redeeming — retry", 409);
  }
  const updated = cardById(card.id)!;
  return {
    ok: true,
    value: { card: giftCardView(updated, { revealCode: true }), redeemed_minor: amount, receipt: txnId },
  };
}

/** Public balance check (E15 — like the card networks): masked holder +
 * live balance + expiry. No auth, no owner leak (code possession IS the
 * check, exactly like typing a card number into a balance page). */
export function giftCardBalance(rawCode: string): CommerceResult<{
  code: string;
  holder_label: string;
  balance_minor: number;
  ccy: string;
  state: GiftCardState;
  expires_at: string;
  event: { id: string; slug: string; title: string } | null;
}> {
  const code = normalizeCode(rawCode);
  sweepGiftCardExpiry();
  const card = cardByCode(code);
  if (!card) return fail("GIFT_CARD_NOT_FOUND", `gift card ${code} not found`, 404);
  const holder = card.recipient_label?.trim() || purchaserName(card.purchaser_user_id);
  const event = card.event_id
    ? (db.query("SELECT id, slug, title FROM events WHERE id = ?").get(card.event_id) as
        | { id: string; slug: string; title: string }
        | undefined) ?? null
    : null;
  return {
    ok: true,
    value: {
      code: maskCode(card.code),
      holder_label: holder ? maskHolder(holder) : "Fan",
      balance_minor: card.balance_minor,
      ccy: card.ccy,
      state: card.state,
      expires_at: card.expires_at,
      event,
    },
  };
}

function purchaserName(userId: string): string | null {
  const row = db.query("SELECT name FROM users WHERE id = ?").get(userId) as { name: string } | undefined;
  return row?.name ?? null;
}

/** The liability conservation check: journal balance == Σ live card
 * balances (ACTIVE + REDEEMED-with-0 + EXPIRED keep their balance on the
 * liability — none of it silently vanishes). Surfaced for the battery. */
export function giftCardLiabilityCheck(): { liability_minor: number; card_balances_minor: number; ok: boolean } {
  sweepGiftCardExpiry();
  const sums = db
    .query("SELECT COALESCE(SUM(balance_minor),0) AS s FROM gift_cards")
    .get() as { s: number };
  const liability = giftCardLiabilityBalance();
  return { liability_minor: liability, card_balances_minor: sums.s, ok: liability === sums.s };
}

/** Demo cards, idempotent (INSERT OR IGNORE on the UNIQUE code; one
 * partially redeemed, one near expiry, one lapsed — the expiry sweep flips
 * it EXPIRED on first read, which is exactly the refusal the battery
 * proves). Purchaser: the seeded demo-fan account. */
export function ensureDemoGiftCards(): number {
  const DEMO: { code: string; amount_minor: number; ccy: string; recipient: string; days: number; redeem?: number }[] = [
    { code: "THGC-DEMO-0001", amount_minor: 5_000, ccy: "USD", recipient: "Tariro Moyo", days: 730, redeem: 1_850 },
    { code: "THGC-DEMO-0002", amount_minor: 2_500, ccy: "USD", recipient: "Kuda Ncube", days: 7 },
    { code: "THGC-DEMO-0003", amount_minor: 2_000, ccy: "USD", recipient: "Zanele Dube", days: -3 },
  ];
  const fan = db.query("SELECT id FROM users WHERE token = 'demo-fan'").get("demo-fan") as { id: string } | undefined;
  if (!fan) return 0;
  let landed = 0;
  for (const d of DEMO) {
    const ts = now();
    const issuedAt = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const expiresAt = new Date(Date.now() + d.days * 86_400_000).toISOString();
    const balance = d.redeem ? d.amount_minor - d.redeem : d.amount_minor;
    const res = db.run(
      `INSERT OR IGNORE INTO gift_cards (id, code, initial_minor, balance_minor, ccy, state, issued_at, expires_at, event_id, purchaser_user_id, recipient_label)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, NULL, ?, ?)`,
      [`gc_demo_${d.code.slice(5).toLowerCase()}`, d.code, d.amount_minor, balance, d.ccy, issuedAt, expiresAt, fan.id, d.recipient],
    );
    if (res.changes > 0) {
      landed++;
      const cardId = (db.query("SELECT id FROM gift_cards WHERE code = ?").get(d.code) as { id: string }).id;
      db.run(
        "INSERT INTO gift_card_txn (id, card_id, kind, amount_minor, order_id, created_at, note) VALUES (?,?,?, ?, NULL, ?, ?)",
        [`gtx_demo_${d.code.slice(5).toLowerCase()}`, cardId, "ISSUE", d.amount_minor, issuedAt, "sandbox payment — demo liability funded (no external transaction, D-R4 deferred)"],
      );
      postGiftCardJournal(
        `giftcard_issued:${cardId}`,
        "giftcard_issued",
        { card_id: cardId, code: d.code, purchaser_user_id: fan.id, amount_minor: d.amount_minor, ccy: d.ccy, demo: true },
        [
          { account: SANDBOX_CASH_ACCOUNT, dr: d.amount_minor },
          { account: GIFT_CARD_LIABILITY_ACCOUNT, cr: d.amount_minor },
        ],
      );
      if (d.redeem) {
        const txnId = `gtx_demor_${d.code.slice(5).toLowerCase()}`;
        db.run(
          "INSERT INTO gift_card_txn (id, card_id, kind, amount_minor, order_id, created_at, note) VALUES (?,?,?, ?, NULL, ?, ?)",
          [txnId, cardId, "REDEEM", d.redeem, new Date(Date.now() - 20 * 86_400_000).toISOString(), "demo partial redemption against a sandbox order"],
        );
        postGiftCardJournal(
          `giftcard_redeemed:${txnId}`,
          "giftcard_redeemed",
          { txn_id: txnId, card_id: cardId, amount_minor: d.redeem, ccy: d.ccy, demo: true },
          [
            { account: GIFT_CARD_LIABILITY_ACCOUNT, dr: d.redeem },
            { account: SANDBOX_CASH_ACCOUNT, cr: d.redeem },
          ],
        );
      }
    }
  }
  return landed;
}

/* ---------------- VIP packages (fact E16) ---------------- */

export type VipKind = "MEET_GREET" | "SPECIAL_ACCESS" | "HOSPITALITY" | "PRIORITY";
export const VIP_RESERVATION_TTL_SECS = 600; // 10 minutes

export interface VipPackageRow {
  id: string;
  event_id: string;
  kind: VipKind;
  name: string;
  perks_json: string;
  price_minor: number;
  ccy: string;
  qty_total: number;
  qty_remaining: number;
  transferable: number;
  created_at: string;
  updated_at: string;
}

/** Lazy TTL sweep — the reservation-release discipline (an expired ACTIVE
 * reservation returns its held package to qty_remaining; conservation:
 * qty_remaining never exceeds qty_total). */
export function sweepVipReservations(): number {
  const expired = db
    .query("SELECT id, package_id FROM vip_reservations WHERE state = 'ACTIVE' AND expires_at <= ?")
    .all(now()) as { id: string; package_id: string }[];
  for (const r of expired) {
    const tx = db.transaction(() => {
      db.run("UPDATE vip_reservations SET state = 'EXPIRED', updated_at = ? WHERE id = ? AND state = 'ACTIVE'", [now(), r.id]);
      db.run("UPDATE vip_packages SET qty_remaining = MIN(qty_total, qty_remaining + 1), updated_at = ? WHERE id = ?", [now(), r.package_id]);
    });
    tx();
  }
  return expired.length;
}

export interface VipPackageView {
  id: string;
  kind: VipKind;
  name: string;
  perks: string[];
  price_minor: number;
  ccy: string;
  qty_total: number;
  qty_remaining: number;
  available: boolean;
  transferable: boolean;
  reserved_count: number;
  event: {
    id: string;
    slug: string;
    title: string;
    city: string;
    venue: string;
    starts_at: string;
    cover: string;
    market: Market;
    currency: string;
    status: string;
  };
}

export function vipPackageView(row: VipPackageRow, reservedCount?: number): VipPackageView {
  const event = db
    .query("SELECT id, slug, title, city, venue, starts_at, cover, market, currency, status FROM events WHERE id = ?")
    .get(row.event_id) as any;
  const reserved = reservedCount ??
    (db
      .query("SELECT COUNT(*) AS c FROM vip_reservations WHERE package_id = ? AND state IN ('ACTIVE','CONVERTED')")
      .get(row.id) as { c: number }).c;
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    perks: JSON.parse(row.perks_json) as string[],
    price_minor: row.price_minor,
    ccy: row.ccy,
    qty_total: row.qty_total,
    qty_remaining: row.qty_remaining,
    available: row.qty_remaining > 0,
    transferable: !!row.transferable,
    reserved_count: reserved,
    event: {
      id: event.id, slug: event.slug, title: event.title, city: event.city, venue: event.venue,
      starts_at: event.starts_at, cover: event.cover, market: event.market, currency: event.currency, status: event.status,
    },
  };
}

/** Public package list (optionally event-scoped). */
export function listVipPackages(eventId?: string | null): { packages: VipPackageView[] } {
  sweepVipReservations();
  const rows = (eventId
    ? db.query("SELECT * FROM vip_packages WHERE event_id = ? ORDER BY price_minor DESC").all(String(eventId))
    : db.query("SELECT * FROM vip_packages ORDER BY created_at").all()) as VipPackageRow[];
  return { packages: rows.map((r) => vipPackageView(r)) };
}

/** Public detail with the event join. */
export function vipPackageDetail(id: string): CommerceResult<{ package: VipPackageView }> {
  sweepVipReservations();
  const row = db.query("SELECT * FROM vip_packages WHERE id = ?").get(id) as VipPackageRow | undefined;
  if (!row) return fail("VIP_PACKAGE_NOT_FOUND", `VIP package ${id} not found`, 404);
  return { ok: true, value: { package: vipPackageView(row) } };
}

/** Reserve ONE package (auth): conditional UPDATE on the guarded counter —
 * sold out refuses by name; the hold carries a 10-minute TTL. */
export function reserveVipPackage(user: AuthUser, packageId: string): CommerceResult<{
  reservation: { id: string; package_id: string; state: string; expires_at: string; held_for: { name: string; email: string } };
  package: VipPackageView;
}> {
  sweepVipReservations();
  const row = db.query("SELECT * FROM vip_packages WHERE id = ?").get(packageId) as VipPackageRow | undefined;
  if (!row) return fail("VIP_PACKAGE_NOT_FOUND", `VIP package ${packageId} not found`, 404);
  const id = `vres_${randomBytes(8).toString("hex")}`;
  const expiresAt = new Date(Date.now() + VIP_RESERVATION_TTL_SECS * 1000).toISOString();
  const tx = db.transaction(() => {
    const res = db.run(
      "UPDATE vip_packages SET qty_remaining = qty_remaining - 1, updated_at = ? WHERE id = ? AND qty_remaining > 0",
      [now(), packageId],
    );
    if (res.changes === 0) throw new Error("VIP_SOLD_OUT");
    db.run(
      "INSERT INTO vip_reservations (id, package_id, user_id, state, expires_at, created_at, updated_at) VALUES (?,?,?, 'ACTIVE', ?, ?, ?)",
      [id, packageId, user.id, expiresAt, now(), now()],
    );
  });
  try {
    tx();
  } catch (e) {
    if (String(e).includes("VIP_SOLD_OUT")) {
      return fail("VIP_SOLD_OUT", `package ${row.name} is sold out — no packages remaining`, 409);
    }
    throw e;
  }
  const updated = db.query("SELECT * FROM vip_packages WHERE id = ?").get(packageId) as VipPackageRow;
  return {
    ok: true,
    value: {
      reservation: {
        id,
        package_id: packageId,
        state: "ACTIVE",
        expires_at: expiresAt,
        held_for: { name: user.name, email: user.email },
      },
      package: vipPackageView(updated),
    },
  };
}

/** Demo packages on LIVE events, idempotent (INSERT OR IGNORE on UNIQUE id).
 * The Joburg PRIORITY entry is qty_total 1 — the honest sold-out path the
 * battery exercises. */
export function ensureDemoVipPackages(): number {
  const DEMO: { id: string; slug: string; kind: VipKind; name: string; perks: string[]; price_minor: number; qty: number; transferable: boolean }[] = [
    {
      id: "vip_hre_tour_meet", slug: "african-stars-tour-harare", kind: "MEET_GREET",
      name: "Stars Meet & Greet",
      perks: ["Soundcheck viewing from the pit barrier", "Meet the touring artists pre-show", "Signed tour lithograph", "Dedicated VIP host"],
      price_minor: 15_000, qty: 12, transferable: true,
    },
    {
      id: "vip_hre_conv_hosp", slug: "harare-gospel-convention", kind: "HOSPITALITY",
      name: "Choir Circle Hospitality",
      perks: ["Front choir-circle seating", "Pre-show hospitality buffet", "Convention programme + choir pin", "Priority car park"],
      price_minor: 8_500, qty: 8, transferable: false,
    },
    {
      id: "vip_jhb_tour_prio", slug: "african-stars-tour-joburg", kind: "PRIORITY",
      name: "Fast-Track Priority Entry",
      perks: ["Skip-the-line entry lane", "Reserved early-access window", "In-seat order service"],
      price_minor: 4_500, qty: 1, transferable: true,
    },
    {
      id: "vip_cpt_conv_access", slug: "cape-town-praise-festival", kind: "SPECIAL_ACCESS",
      name: "Soundboard & Backstage Tour",
      perks: ["Guided backstage tour pre-show", "Meet the production engineer at the desk", "Festival poster signed by crew"],
      price_minor: 6_000, qty: 6, transferable: true,
    },
  ];
  let landed = 0;
  const ts = now();
  for (const d of DEMO) {
    const event = db.query("SELECT id, currency FROM events WHERE slug = ?").get(d.slug) as { id: string; currency: string } | undefined;
    if (!event) continue;
    const res = db.run(
      `INSERT OR IGNORE INTO vip_packages (id, event_id, kind, name, perks_json, price_minor, ccy, qty_total, qty_remaining, transferable, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [d.id, event.id, d.kind, d.name, JSON.stringify(d.perks), d.price_minor, event.currency, d.qty, d.qty, d.transferable ? 1 : 0, ts, ts],
    );
    if (res.changes > 0) landed++;
  }
  return landed;
}

/* ---------------- deals hub (fact E16 — real promo data only) ---------------- */

export interface DealView {
  promo_id: string;
  promo: {
    code: string;
    kind: "PERCENT" | "FIXED_MINOR";
    value: number;
    funded_by: "PROMOTER" | "PLATFORM";
    per_fan_limit: number;
    min_qty: number;
    redemptions_remaining: number;
  };
  event: {
    id: string;
    slug: string;
    title: string;
    city: string;
    venue: string;
    starts_at: string;
    cover: string;
    market: Market;
    currency: string;
  };
  tier: { id: string; name: string; price_minor: number };
  /** all-in, cheapest-rail, single-ticket: list vs discounted (the SAME
   * quote() the fan pays at checkout — the deal is a real quote, not a
   * marketing number). */
  list_from_minor: number;
  discounted_from_minor: number;
  saving_minor: number;
  ends_at: string;
}

function cheapestRailAllIn(market: Market, unitPriceMinor: number, promo?: { code: string; kind: "PERCENT" | "FIXED_MINOR"; value: number; funded_by: "PROMOTER" | "PLATFORM" }): { total: number; rail: RailId } {
  let best: { total: number; rail: RailId } = { total: Infinity, rail: "paynow" };
  for (const rail of Object.values(RAILS)) {
    if (!rail.markets.includes(market)) continue;
    const q = quote(market, rail.id, unitPriceMinor, 1, promo);
    if (q.total < best.total) best = { total: q.total, rail: rail.id };
  }
  return best;
}

/** The public deals feed — REAL active promo codes joined to their live
 * events, priced through quote(). Exhausted codes, disabled codes, closed
 * windows and past events are excluded by the query itself: no invented
 * rows, ever. */
export function dealsFeed(): { deals: DealView[]; seasonal: DealView[] } {
  const ts = now();
  const rows = db
    .query(
      `SELECT pc.id AS promo_id, pc.code, pc.kind AS promo_kind, pc.value, pc.funded_by, pc.per_fan_limit, pc.min_qty,
              pc.max_redemptions, pc.valid_until,
              e.id AS ev_id, e.slug, e.title, e.city, e.venue, e.starts_at, e.cover, e.market, e.currency
       FROM promo_codes pc JOIN events e ON e.id = pc.event_id
       WHERE pc.status = 'ACTIVE' AND pc.valid_from <= ? AND pc.valid_until >= ?
         AND e.status = 'ON_SALE' AND e.starts_at > ?
       ORDER BY pc.valid_until ASC`,
    )
    .all(ts, ts, ts) as any[];
  const deals: DealView[] = [];
  for (const r of rows) {
    const used = (db
      .query("SELECT COUNT(*) AS c FROM promo_redemptions WHERE promo_id = ? AND state IN ('REDEEMED','PENDING')")
      .get(r.promo_id) as { c: number }).c;
    const remaining = r.max_redemptions - used;
    if (remaining <= 0) continue; // exhausted codes are not deals
    const tier = db
      .query("SELECT id, name, price_minor FROM tiers WHERE event_id = ? ORDER BY price_minor LIMIT 1")
      .get(r.ev_id) as { id: string; name: string; price_minor: number } | undefined;
    if (!tier) continue; // no saleable tier — nothing to discount
    const basis = { code: r.code, kind: r.promo_kind as "PERCENT" | "FIXED_MINOR", value: r.value, funded_by: r.funded_by as "PROMOTER" | "PLATFORM" };
    const list = cheapestRailAllIn(r.market as Market, tier.price_minor);
    const discounted = cheapestRailAllIn(r.market as Market, tier.price_minor, basis);
    deals.push({
      promo_id: r.promo_id,
      promo: {
        code: r.code, kind: r.promo_kind, value: r.value, funded_by: r.funded_by,
        per_fan_limit: r.per_fan_limit, min_qty: r.min_qty, redemptions_remaining: remaining,
      },
      event: {
        id: r.ev_id, slug: r.slug, title: r.title, city: r.city, venue: r.venue,
        starts_at: r.starts_at, cover: r.cover, market: r.market, currency: r.currency,
      },
      tier: { id: tier.id, name: tier.name, price_minor: tier.price_minor },
      list_from_minor: list.total,
      discounted_from_minor: discounted.total,
      saving_minor: list.total - discounted.total,
      ends_at: r.valid_until,
    });
  }
  // "seasonal" = a REAL closing window (ends within 45 days) — honestly
  // empty when no promo window is actually closing
  const horizon = new Date(Date.now() + 45 * 86_400_000).toISOString();
  const seasonal = deals.filter((d) => d.ends_at <= horizon);
  return { deals, seasonal };
}

/* ---------------- seller payout readiness (fact E14, engine only) ---------------- */

export const SELLER_VERIFY_MAX_ATTEMPTS = 3;
export const SELLER_LOCKOUT_HOURS = 24;

export interface SellerProfileRow {
  user_id: string;
  display_name: string;
  tax_status: "UNDECLARED" | "DECLARED";
  tax_reference_masked: string | null;
  payout_status: "NOT_STARTED" | "PENDING_VERIFY" | "VERIFIED";
  bank_name: string | null;
  account_masked: string | null;
  deposit_verify_state: "NONE" | "PENDING" | "VERIFIED" | "FAILED_LOCKED";
  deposit_amount1_minor: number | null;
  deposit_amount2_minor: number | null;
  verify_attempts: number;
  verify_requested_at: string | null;
  verify_locked_until: string | null;
  created_at: string;
  updated_at: string;
}

function sellerProfileRow(userId: string): SellerProfileRow {
  const existing = db.query("SELECT * FROM seller_profiles WHERE user_id = ?").get(userId) as SellerProfileRow | undefined;
  if (existing) return existing;
  const ts = now();
  db.run(
    "INSERT OR IGNORE INTO seller_profiles (user_id, created_at, updated_at) VALUES (?,?,?)",
    [userId, ts, ts],
  );
  return db.query("SELECT * FROM seller_profiles WHERE user_id = ?").get(userId) as SellerProfileRow;
}

export interface SellerProfileView {
  display_name: string;
  tax_status: "UNDECLARED" | "DECLARED";
  tax_reference_masked: string | null;
  payout_status: "NOT_STARTED" | "PENDING_VERIFY" | "VERIFIED";
  bank_name: string | null;
  account_masked: string | null;
  deposit_verify_state: "NONE" | "PENDING" | "VERIFIED" | "FAILED_LOCKED";
  verify_attempts: number;
  verify_locked_until: string | null;
  updated_at: string;
  /** honest readiness gates for the sell UI (A6): what is DONE, what is
   * still missing — computed, never hand-entered. */
  readiness: {
    profile_created: true;
    bank_on_file: boolean;
    tax_declared: boolean;
    payout_verified: boolean;
    next_step: "ADD_BANK" | "DECLARE_TAX" | "REQUEST_VERIFICATION" | "CONFIRM_DEPOSITS" | "WAIT_COOLDOWN" | "READY";
  };
}

export function sellerProfileView(row: SellerProfileRow): SellerProfileView {
  const bankOnFile = !!(row.bank_name && row.account_masked);
  const locked = row.verify_locked_until && row.verify_locked_until > now();
  let nextStep: SellerProfileView["readiness"]["next_step"] = "ADD_BANK";
  if (!bankOnFile) nextStep = "ADD_BANK";
  else if (row.tax_status !== "DECLARED") nextStep = "DECLARE_TAX";
  else if (locked) nextStep = "WAIT_COOLDOWN";
  else if (row.payout_status === "VERIFIED") nextStep = "READY";
  else if (row.deposit_verify_state === "PENDING") nextStep = "CONFIRM_DEPOSITS";
  else nextStep = "REQUEST_VERIFICATION";
  return {
    display_name: row.display_name,
    tax_status: row.tax_status,
    tax_reference_masked: row.tax_reference_masked,
    payout_status: row.payout_status,
    bank_name: row.bank_name,
    account_masked: row.account_masked,
    deposit_verify_state: row.deposit_verify_state,
    verify_attempts: row.verify_attempts,
    verify_locked_until: row.verify_locked_until,
    updated_at: row.updated_at,
    readiness: {
      profile_created: true,
      bank_on_file: bankOnFile,
      tax_declared: row.tax_status === "DECLARED",
      payout_verified: row.payout_status === "VERIFIED",
      next_step: nextStep,
    },
  };
}

/** Read (auth) — creates the profile row on first touch. Masked only. */
export function getSellerProfile(user: AuthUser): { profile: SellerProfileView } {
  return { profile: sellerProfileView(sellerProfileRow(user.id)) };
}

function maskTail4(raw: string): string {
  const digits = String(raw).replace(/[^0-9A-Za-z]/g, "");
  if (digits.length < 4) return "••••";
  return `•••• ${digits.slice(-4).toUpperCase()}`;
}

/** Update (auth, PUT). SENSITIVE: the raw account number / tax reference are
 * masked IN THE HANDLER and never persisted raw, never echoed. */
export function putSellerProfile(
  user: AuthUser,
  params: {
    display_name?: string;
    tax_status?: string;
    tax_reference?: string;
    bank_name?: string;
    account_number?: string;
  },
): CommerceResult<{ profile: SellerProfileView }> {
  const row = sellerProfileRow(user.id);
  const sets: string[] = [];
  const args: unknown[] = [];
  if (params.display_name !== undefined) {
    const name = String(params.display_name).trim().slice(0, 80);
    if (!name) return fail("SELLER_NAME_INVALID", "display name cannot be empty", 422);
    sets.push("display_name = ?"); args.push(name);
  }
  if (params.tax_status !== undefined) {
    const status = String(params.tax_status).toUpperCase();
    if (status !== "UNDECLARED" && status !== "DECLARED") {
      return fail("SELLER_TAX_STATUS_INVALID", "tax status must be UNDECLARED or DECLARED", 422);
    }
    sets.push("tax_status = ?"); args.push(status);
    if (status === "UNDECLARED") {
      sets.push("tax_reference_masked = NULL");
    }
  }
  if (params.tax_reference !== undefined) {
    const ref = String(params.tax_reference).trim();
    if (ref.length < 4 || ref.length > 32) {
      return fail("SELLER_TAX_REFERENCE_INVALID", "tax reference must be 4–32 characters", 422);
    }
    sets.push("tax_reference_masked = ?"); args.push(maskTail4(ref));
    if (!sets.some((s) => s.startsWith("tax_status ="))) {
      sets.push("tax_status = 'DECLARED'"); // supplying a reference IS the declaration
    }
  }
  if (params.bank_name !== undefined) {
    const bank = String(params.bank_name).trim().slice(0, 80);
    if (!bank) {
      sets.push("bank_name = NULL");
    } else {
      sets.push("bank_name = ?"); args.push(bank);
    }
  }
  if (params.account_number !== undefined) {
    const account = String(params.account_number).replace(/\s+/g, "");
    if (account === "") {
      sets.push("account_masked = NULL");
    } else {
      if (!/^[0-9A-Za-z]{6,34}$/.test(account)) {
        return fail("SELLER_ACCOUNT_INVALID", "account number must be 6–34 letters/digits", 422);
      }
      sets.push("account_masked = ?"); args.push(maskTail4(account));
    }
  }
  // changing bank details restarts payout verification honestly (a new
  // account must prove itself again — classic KYC posture)
  if (sets.some((s) => s.startsWith("account_masked") || s.startsWith("bank_name"))) {
    sets.push("deposit_verify_state = 'NONE'");
    sets.push("deposit_amount1_minor = NULL");
    sets.push("deposit_amount2_minor = NULL");
    sets.push("verify_attempts = 0");
    sets.push("verify_locked_until = NULL");
    if (!row.account_masked && !params.account_number) {
      // first-ever bank touch: NOT_STARTED stays
    } else {
      sets.push("payout_status = 'NOT_STARTED'");
    }
  }
  if (sets.length === 0) return fail("SELLER_NOTHING_TO_UPDATE", "no supported fields in the update", 422);
  sets.push("updated_at = ?"); args.push(now());
  args.push(user.id);
  db.run(`UPDATE seller_profiles SET ${sets.join(", ")} WHERE user_id = ?`, args as any[]);
  return { ok: true, value: { profile: sellerProfileView(sellerProfileRow(user.id)) } };
}

/** Request the two-deposit challenge (auth). Requires bank details on file;
 * refuses while a lockout cooldown is live. The two amounts are random
 * 1–99 minor units, stored server-side; the response carries the challenge
 * state + the SANDBOX statement view (in production the amounts are read
 * off the fan's real bank statement — never from this API). */
export function requestSellerVerification(user: AuthUser): CommerceResult<{
  profile: SellerProfileView;
  challenge: {
    state: "PENDING";
    deposits_sent: 2;
    sent_at: string;
    attempts_allowed: number;
    attempts_used: 0;
    /** the sandbox stand-in for the fan's bank statement */
    sandbox_statement: { deposit1_minor: number; deposit2_minor: number };
  };
}> {
  const row = sellerProfileRow(user.id);
  if (row.verify_locked_until && row.verify_locked_until > now()) {
    return fail(
      "SELLER_VERIFICATION_LOCKED",
      `too many failed confirmations — retry after the cooldown (${row.verify_locked_until})`,
      429,
      { locked_until: row.verify_locked_until },
    );
  }
  if (!row.bank_name || !row.account_masked) {
    return fail("SELLER_BANK_MISSING", "add bank details before requesting payout verification", 422);
  }
  const a1 = 1 + Math.floor(Math.random() * 99);
  const a2 = 1 + Math.floor(Math.random() * 99);
  const ts = now();
  db.run(
    `UPDATE seller_profiles
     SET payout_status = 'PENDING_VERIFY', deposit_verify_state = 'PENDING',
         deposit_amount1_minor = ?, deposit_amount2_minor = ?,
         verify_attempts = 0, verify_requested_at = ?, verify_locked_until = NULL, updated_at = ?
     WHERE user_id = ?`,
    [a1, a2, ts, ts, user.id],
  );
  return {
    ok: true,
    value: {
      profile: sellerProfileView(sellerProfileRow(user.id)),
      challenge: {
        state: "PENDING",
        deposits_sent: 2,
        sent_at: ts,
        attempts_allowed: SELLER_VERIFY_MAX_ATTEMPTS,
        attempts_used: 0,
        sandbox_statement: { deposit1_minor: a1, deposit2_minor: a2 },
      },
    },
  };
}

/** Confirm the two amounts (auth). 3 strikes → payout NOT_STARTED + a 24h
 * cooldown lock; a correct pair (order-sensitive, as the two deposits
 * appear on the statement) verifies the account. */
export function confirmSellerVerification(
  user: AuthUser,
  params: { amount1?: number; amount2?: number },
): CommerceResult<{ profile: SellerProfileView }> {
  const row = sellerProfileRow(user.id);
  if (row.verify_locked_until && row.verify_locked_until > now()) {
    return fail(
      "SELLER_VERIFICATION_LOCKED",
      `too many failed confirmations — retry after the cooldown (${row.verify_locked_until})`,
      429,
      { locked_until: row.verify_locked_until },
    );
  }
  if (row.deposit_verify_state !== "PENDING") {
    return fail("SELLER_NO_PENDING_CHALLENGE", "request verification before confirming deposits", 422);
  }
  const a1 = Math.floor(Number(params.amount1 ?? NaN));
  const a2 = Math.floor(Number(params.amount2 ?? NaN));
  if (!Number.isFinite(a1) || !Number.isFinite(a2)) {
    return fail("SELLER_DEPOSIT_AMOUNTS_INVALID", "enter both deposit amounts (minor units)", 422);
  }
  const correct = a1 === row.deposit_amount1_minor && a2 === row.deposit_amount2_minor;
  if (correct) {
    db.run(
      `UPDATE seller_profiles
       SET payout_status = 'VERIFIED', deposit_verify_state = 'VERIFIED',
           deposit_amount1_minor = NULL, deposit_amount2_minor = NULL,
           verify_attempts = 0, verify_locked_until = NULL, updated_at = ?
       WHERE user_id = ?`,
      [now(), user.id],
    );
    return { ok: true, value: { profile: sellerProfileView(sellerProfileRow(user.id)) } };
  }
  const attempts = row.verify_attempts + 1;
  if (attempts >= SELLER_VERIFY_MAX_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + SELLER_LOCKOUT_HOURS * 3_600_000).toISOString();
    db.run(
      `UPDATE seller_profiles
       SET payout_status = 'NOT_STARTED', deposit_verify_state = 'FAILED_LOCKED',
           deposit_amount1_minor = NULL, deposit_amount2_minor = NULL,
           verify_attempts = ?, verify_locked_until = ?, updated_at = ?
       WHERE user_id = ?`,
      [attempts, lockedUntil, now(), user.id],
    );
    return fail(
      "SELLER_VERIFICATION_LOCKED",
      `three failed confirmations — verification locked, retry after the cooldown (${lockedUntil}); payout status returned to NOT_STARTED`,
      403,
      { locked_until: lockedUntil, payout_status: "NOT_STARTED" },
    );
  }
  db.run(
    "UPDATE seller_profiles SET verify_attempts = ?, updated_at = ? WHERE user_id = ?",
    [attempts, now(), user.id],
  );
  return fail(
    "SELLER_VERIFICATION_MISMATCH",
    `the deposit amounts do not match — ${SELLER_VERIFY_MAX_ATTEMPTS - attempts} attempt${SELLER_VERIFY_MAX_ATTEMPTS - attempts === 1 ? "" : "s"} remaining`,
    422,
    { attempts_remaining: SELLER_VERIFY_MAX_ATTEMPTS - attempts },
  );
}
