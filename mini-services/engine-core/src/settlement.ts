/**
 * TicketHive S7 — live settlement sheets (Phase 1 plan view 8 / view 13
 * floor row 30: "Event settlement sheets — real-time, live, not post-event
 * PDFs"; blueprint view 36 settlement control tower, sheet side).
 *
 * Acceptance (view 8): "settlement sheet (gross − fees − WHT − VAT) equals
 * the ledger to the cent." The sheet is DERIVED, never asserted: every line
 * recomputes from posted journal facts scoped to the event
 * (payment_captured → fees_and_splits_accrued → refund_issued →
 * fees_and_splits_reversed, linked payment → intent → order → event), and
 * the endpoint proves TWO equalities:
 *   1. ledger equality — the sheet's promoter payable equals the event's
 *      Promoter.Payable posting balance (cr − dr) EXACTLY;
 *   2. split identity — net sales − platform fees − rail fees − WHT − VAT
 *      − artist − venue == promoter payable, EXACTLY (largest-remainder
 *      pro-rata refunds keep this identity whole to the cent).
 * Comps ride as a face-value MEMO line (blueprint view 13: post-show sheets
 * reconcile gross, holds, comps, expenses, fees) — they never touch the
 * money rows (no sale, no journal event; R3 keeps the journal financial).
 */
import { db, now } from "./db";

export class SettlementError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

interface CaptureRow {
  seq: number;
  payment_id: string;
  amount: number;
  ccy: string;
  rail: string;
}

interface AccrualRow {
  seq: number;
  payment_id: string;
  gross: number;
  fan_fee: number;
  client_fee: number;
  payments_margin: number;
  rail_fee: number;
  artist_royalty: number;
  venue_fee: number;
  wht: number;
  vat: number;
}

interface RefundRow {
  seq: number;
  refund_id: string;
  payment_id: string;
  amount: number;
  reason: string;
}

interface ReversalRow {
  seq: number;
  refund_id: string;
  payment_id: string;
  lines: { account: string; amount: number }[];
}

interface PayoutRow {
  seq: number;
  payout_id: string;
  amount: number;
}

/** P2-S7 (floor row 54): a PLATFORM-funded code's make-whole — the promo_funded
 * postings (Dr Promo.Funding / Cr Promoter.Payable) scoped to the event's own
 * payments. Promoter-funded codes need no line: the promoter nets the
 * discount in the accrual-derived split by construction. */
interface PromoFundedRow {
  seq: number;
  amount: number;
  code: string;
}

interface PromoRedeemedRow {
  code: string;
  discount: number;
  funded_by: string;
}

export interface SettlementSheet {
  event: {
    id: string;
    slug: string;
    title: string;
    venue: string;
    city: string;
    market: string;
    currency: string;
    starts_at: string;
  };
  payments: { captured: number; refunded: number };
  sheet: {
    gross_captured_minor: number;
    refunds_minor: number;
    net_sales_minor: number;
    fan_fees_minor: number;
    client_fees_minor: number;
    payments_margin_minor: number;
    platform_fees_minor: number;
    rail_fees_minor: number;
    vat_minor: number;
    wht_minor: number;
    artist_payable_minor: number;
    venue_payable_minor: number;
    /** P2-S7: PLATFORM-funded codes' make-whole credited to the promoter
 * through Promo.Funding (promoter-funded codes net in the accrual-derived
     * split and carry no separate line). */
    platform_promo_make_whole_minor: number;
    promoter_earned_minor: number;
    payouts_executed_minor: number;
    promoter_payable_minor: number;
    identity_diff_minor: number;
  };
  ledger_check: {
    by_account: { account: string; net_minor: number }[];
    sheet_promoter_payable_minor: number;
    ledger_promoter_payable_minor: number;
    diff_minor: number;
    equals_ledger_to_cent: boolean;
  };
  comps: { count: number; face_value_minor: number; note: string };
  resale: { count: number; gross_minor: number; seller_proceeds_minor: number; note: string };
  /** P2-S7 (floor row 54): the event's promo activity — codes used, discounts
   * given, and the platform-funded portion (the make-whole leg). */
  promo: { redemptions: number; discounts_given_minor: number; platform_funded_minor: number; note: string };
  tickets: { sold_qty: number; refunded_qty: number };
  generated_at: string;
}

/** The event's money facts from the journal (payment → intent → order → event).
 * P2-S2: the promoter sheet covers PRIMARY sales — resale orders (kind
 * 'RESALE') settle through their own stream (resale_settled → the seller's
 * payable + platform revenue), never the promoter's; including their
 * captures here would drift the split identity. The sheet's `resale` block
 * reports the event's resale activity informationally instead. */
function eventMoneyFacts(eventId: string) {
  const captures = db
    .query(
      `SELECT e.seq AS seq, json_extract(e.payload_json, '$.payment_id') AS payment_id,
              json_extract(e.payload_json, '$.amount') AS amount,
              json_extract(e.payload_json, '$.ccy') AS ccy,
              json_extract(e.payload_json, '$.rail') AS rail
       FROM ledger_events e
       WHERE e.kind = 'payment_captured'
         AND json_extract(e.payload_json, '$.intent_id') IN
           (SELECT i.id FROM intents i JOIN orders o ON o.id = i.order_id
            WHERE o.event_id = ? AND (o.kind IS NULL OR o.kind != 'RESALE'))
       ORDER BY e.seq`,
    )
    .all(eventId) as CaptureRow[];
  const paymentIds = captures.map((c) => c.payment_id);
  const inList = (n: number) => `(${Array.from({ length: n }, () => "?").join(",")})`;

  const accruals: AccrualRow[] = paymentIds.length
    ? (db
        .query(
          `SELECT seq, json_extract(payload_json, '$.payment_id') AS payment_id,
                  json_extract(payload_json, '$.gross') AS gross,
                  json_extract(payload_json, '$.fan_fee') AS fan_fee,
                  json_extract(payload_json, '$.client_fee') AS client_fee,
                  json_extract(payload_json, '$.payments_margin') AS payments_margin,
                  json_extract(payload_json, '$.rail_fee') AS rail_fee,
                  json_extract(payload_json, '$.artist_royalty') AS artist_royalty,
                  json_extract(payload_json, '$.venue_fee') AS venue_fee,
                  json_extract(payload_json, '$.wht') AS wht,
                  json_extract(payload_json, '$.vat') AS vat
           FROM ledger_events WHERE kind = 'fees_and_splits_accrued' AND json_extract(payload_json, '$.payment_id') IN ${inList(paymentIds.length)}`,
        )
        .all(...paymentIds) as AccrualRow[])
    : [];

  const refunds: RefundRow[] = paymentIds.length
    ? (db
        .query(
          `SELECT seq, json_extract(payload_json, '$.refund_id') AS refund_id,
                  json_extract(payload_json, '$.payment_id') AS payment_id,
                  json_extract(payload_json, '$.amount') AS amount,
                  json_extract(payload_json, '$.reason') AS reason
           FROM ledger_events WHERE kind = 'refund_issued' AND json_extract(payload_json, '$.payment_id') IN ${inList(paymentIds.length)}`,
        )
        .all(...paymentIds) as RefundRow[])
    : [];

  const reversals: ReversalRow[] = paymentIds.length
    ? (db
        .query(
          `SELECT seq, json_extract(payload_json, '$.refund_id') AS refund_id,
                  json_extract(payload_json, '$.payment_id') AS payment_id,
                  json_extract(payload_json, '$.lines') AS lines
           FROM ledger_events WHERE kind = 'fees_and_splits_reversed' AND json_extract(payload_json, '$.payment_id') IN ${inList(paymentIds.length)}`,
        )
        .all(...paymentIds) as (ReversalRow & { lines: string })[]).map((r) => ({ ...r, lines: JSON.parse(r.lines) as { account: string; amount: number }[] }))
    : [];

  // S8: executed payouts scoped to the event (payout_executed carries
  // event_id since S8) net the promoter payable in BOTH equalities
  const payouts: PayoutRow[] = db
    .query(
      `SELECT seq, json_extract(payload_json, '$.payout_id') AS payout_id,
              json_extract(payload_json, '$.amount') AS amount
       FROM ledger_events WHERE kind = 'payout_executed' AND json_extract(payload_json, '$.event_id') = ? ORDER BY seq`,
    )
    .all(eventId) as PayoutRow[];

  // P2-S7: the platform-funded make-whole + the event's promo activity
  const promoFunded: PromoFundedRow[] = paymentIds.length
    ? (db
        .query(
          `SELECT seq, json_extract(payload_json, '$.amount') AS amount,
                  json_extract(payload_json, '$.code') AS code
           FROM ledger_events WHERE kind = 'promo_funded' AND json_extract(payload_json, '$.payment_id') IN ${inList(paymentIds.length)}`,
        )
        .all(...paymentIds) as PromoFundedRow[])
    : [];
  const promoRedeemed: PromoRedeemedRow[] = paymentIds.length
    ? (db
        .query(
          `SELECT json_extract(payload_json, '$.code') AS code,
                  json_extract(payload_json, '$.discount') AS discount,
                  json_extract(payload_json, '$.funded_by') AS funded_by
           FROM ledger_events WHERE kind = 'promo_redeemed' AND json_extract(payload_json, '$.payment_id') IN ${inList(paymentIds.length)}`,
        )
        .all(...paymentIds) as PromoRedeemedRow[])
    : [];

  return { captures, accruals, refunds, reversals, payouts, promoFunded, promoRedeemed };
}

/** Live settlement sheet for one event — every line derived from the journal. */
export function settlementSheet(eventId: string): SettlementSheet {
  const event = db.query("SELECT * FROM events WHERE id = ?").get(eventId) as any;
  if (!event) throw new SettlementError("NOT_FOUND", "event not found", 404);

  const { captures, accruals, refunds, reversals, payouts, promoFunded, promoRedeemed } = eventMoneyFacts(eventId);

  // ---- sheet lines from the posted payload facts ----
  const gross = captures.reduce((a, c) => a + c.amount, 0);
  const refunded = refunds.reduce((a, r) => a + r.amount, 0);
  const net = gross - refunded;

  const sumAcc = (k: keyof AccrualRow) => accruals.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const fanFee = sumAcc("fan_fee");
  const clientFee = sumAcc("client_fee");
  const margin = sumAcc("payments_margin");
  const railFee = sumAcc("rail_fee");
  const wht = sumAcc("wht");
  const vat = sumAcc("vat");
  const artistRoyalty = sumAcc("artist_royalty");
  const venueFee = sumAcc("venue_fee");

  // reversal lines reduce the payable side pro-rata (exact to the cent)
  const reversalBy = (account: string) =>
    reversals.reduce((a, r) => a + (r.lines.find((l) => l.account === account)?.amount ?? 0), 0);

  // per-account nets, the sheet way: accrued credits − reversed amounts
  const platformGross = fanFee + clientFee + margin;
  // platform reversal dust: Platform.Revenue reversal line
  const platformNet = platformGross - reversalBy("Platform.Revenue");
  // artist payable is credited NET of WHT (artist_royalty − wht)
  const artistNet = artistRoyalty - wht - reversalBy("Artist.Payable");
  const promoterNet =
    // true face per splitPostings: gross − fan_fee − margin − rail_fee − vat
    accruals.reduce((a, x) => {
      const face = x.gross - x.fan_fee - x.payments_margin - x.rail_fee - x.vat;
      return a + Math.max(0, face - x.client_fee - x.artist_royalty - x.venue_fee);
    }, 0) - reversalBy("Promoter.Payable");
  const whtNet = wht - reversalBy("WHT.Payable");
  const vatNet = vat - reversalBy("VAT.Payable");
  const venueNet = venueFee - reversalBy("Venue.Payable");
  const railNet = railFee - reversalBy("RailClearing.Psp.Fee");

  // S8: executed payouts reduce the OUTSTANDING promoter payable; earned is
  // the accrual-derived number (what the event generated for the promoter)
  const payoutsExecuted = payouts.reduce((a, p) => a + p.amount, 0);
  // P2-S7: the platform-funded make-whole ADDS to the promoter's earned +
  // outstanding (the platform remits the discount difference from its own
  // pocket — Dr Promo.Funding), and enters the identity as a value leg the
  // FAN did not pay: net + makeWhole == all allocated value
  const makeWhole = promoFunded.reduce((a, p) => a + p.amount, 0);
  const promoterEarned = promoterNet + makeWhole;
  const promoterOutstanding = promoterNet + makeWhole - payoutsExecuted;

  // identity: net + platform-contributed make-whole − every other net −
  // promoter paid − promoter still owed == 0, EXACTLY (after a payout, the
  // paid leg carries the term; before it, the outstanding leg does — the
  // identity holds across the payout and the promo make-whole alike)
  const identityDiff = net + makeWhole - platformNet - railNet - vatNet - whtNet - artistNet - venueNet - promoterOutstanding - payoutsExecuted;

  // ---- ledger check: event-scoped posting balances (cr − dr), payouts included ----
  const seqs = [...captures, ...accruals, ...refunds, ...reversals, ...payouts, ...promoFunded].map((x) => x.seq);
  const byAccount = new Map<string, number>();
  if (seqs.length) {
    const rows = db
      .query(`SELECT account, COALESCE(SUM(cr),0) AS cr, COALESCE(SUM(dr),0) AS dr FROM ledger_postings WHERE event_seq IN (${seqs.map(() => "?").join(",")}) GROUP BY account ORDER BY account`)
      .all(...seqs) as { account: string; cr: number; dr: number }[];
    for (const r of rows) byAccount.set(r.account, r.cr - r.dr);
  }
  const ledgerPromoter = byAccount.get("Promoter.Payable") ?? 0;
  const diff = promoterOutstanding - ledgerPromoter;

  // ---- comps memo (face value, no money rows) ----
  const compRows = db
    .query(
      `SELECT COUNT(*) AS n, COALESCE(SUM(t.price_minor), 0) AS face
       FROM door_list_entries d JOIN tiers t ON t.id = d.tier_id WHERE d.event_id = ?`,
    )
    .get(eventId) as { n: number; face: number };

  const ticketsSold = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM orders WHERE event_id = ? AND state = 'PAID_ISSUED' AND (kind IS NULL OR kind != 'RESALE')").get(eventId) as { c: number }).c;
  const ticketsRefunded = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM orders WHERE event_id = ? AND state = 'REVERSED' AND (kind IS NULL OR kind != 'RESALE')").get(eventId) as { c: number }).c;

  // P2-S2: the event's resale activity — informational, never mixed into the
  // promoter's primary-sale settlement (the seller stream settles on its own)
  const resale = db
    .query(
      `SELECT COUNT(*) AS n,
              COALESCE(SUM(json_extract(payload_json, '$.gross')),0) AS gross,
              COALESCE(SUM(json_extract(payload_json, '$.seller_proceeds')),0) AS proceeds
       FROM ledger_events WHERE kind = 'resale_settled'
         AND json_extract(payload_json, '$.listing_id') IN (SELECT id FROM resale_listings WHERE event_id = ?)`,
    )
    .get(eventId) as { n: number; gross: number; proceeds: number };

  return {
    event: {
      id: event.id, slug: event.slug, title: event.title, venue: event.venue,
      city: event.city, market: event.market, currency: event.currency, starts_at: event.starts_at,
    },
    payments: { captured: captures.length, refunded: refunds.length },
    sheet: {
      gross_captured_minor: gross,
      refunds_minor: refunded,
      net_sales_minor: net,
      fan_fees_minor: fanFee, // accrued line (informational); the NET platform line below carries the reversal
      client_fees_minor: clientFee,
      payments_margin_minor: margin,
      platform_fees_minor: platformNet,
      rail_fees_minor: railNet,
      vat_minor: vatNet,
      wht_minor: whtNet,
      artist_payable_minor: artistNet,
      venue_payable_minor: venueNet,
      platform_promo_make_whole_minor: makeWhole,
      promoter_earned_minor: promoterEarned,
      payouts_executed_minor: payoutsExecuted,
      promoter_payable_minor: promoterOutstanding,
      identity_diff_minor: identityDiff,
    },
    ledger_check: {
      by_account: [...byAccount.entries()].map(([account, net_minor]) => ({ account, net_minor })),
      sheet_promoter_payable_minor: promoterOutstanding,
      ledger_promoter_payable_minor: ledgerPromoter,
      diff_minor: diff,
      equals_ledger_to_cent: diff === 0,
    },
    comps: {
      count: compRows.n,
      face_value_minor: compRows.face,
      note: "comps carry face value as a memo line — no sale, no money rows (R3: the journal stays financial)",
    },
    resale: {
      count: resale.n,
      gross_minor: resale.gross,
      seller_proceeds_minor: resale.proceeds,
      note: "fan-to-fan resale settles on its own stream (seller payable + platform resale fee) — never the promoter's primary settlement; the seat was paid for exactly once",
    },
    promo: {
      redemptions: promoRedeemed.length,
      discounts_given_minor: promoRedeemed.reduce((a, r) => a + r.discount, 0),
      platform_funded_minor: makeWhole,
      note: "PROMOTER-funded codes net in the promoter's split by construction (the discount rides the accrual-derived face); PLATFORM-funded codes credit the promoter's payable with the make-whole through Promo.Funding — the identity carries both legs exactly",
    },
    tickets: { sold_qty: ticketsSold, refunded_qty: ticketsRefunded },
    generated_at: now(),
  };
}

/** Sprint-level exactness roll-up (the S7 metrics panel + drill read this):
 * every event with at least one capture gets its sheet recomputed and the
 * to-the-cent verdict asserted. */
export function settlementExactness(): {
  events_checked: number;
  exact: number;
  identity_ok: number;
  drift: string[];
} {
  const ids = db
    .query(
      `SELECT DISTINCT o.event_id AS id FROM orders o JOIN intents i ON i.order_id = o.id
       WHERE i.state = 'CAPTURED'`,
    )
    .all() as { id: string }[];
  const drift: string[] = [];
  let exact = 0;
  let identityOk = 0;
  for (const { id } of ids) {
    const s = settlementSheet(id);
    if (s.ledger_check.equals_ledger_to_cent) exact++;
    else drift.push(`${s.event.slug}: sheet ${s.ledger_check.sheet_promoter_payable_minor} vs ledger ${s.ledger_check.ledger_promoter_payable_minor}`);
    if (s.sheet.identity_diff_minor === 0) identityOk++;
    else drift.push(`${s.event.slug}: split identity off by ${s.sheet.identity_diff_minor}`);
  }
  return { events_checked: ids.length, exact, identity_ok: identityOk, drift };
}
