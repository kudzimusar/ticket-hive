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
  tickets: { sold_qty: number; refunded_qty: number };
  generated_at: string;
}

/** The event's money facts from the journal (payment → intent → order → event). */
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
           (SELECT i.id FROM intents i WHERE i.order_id IN (SELECT id FROM orders WHERE event_id = ?))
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

  return { captures, accruals, refunds, reversals, payouts };
}

/** Live settlement sheet for one event — every line derived from the journal. */
export function settlementSheet(eventId: string): SettlementSheet {
  const event = db.query("SELECT * FROM events WHERE id = ?").get(eventId) as any;
  if (!event) throw new SettlementError("NOT_FOUND", "event not found", 404);

  const { captures, accruals, refunds, reversals, payouts } = eventMoneyFacts(eventId);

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
  const promoterEarned = promoterNet;
  const promoterOutstanding = promoterNet - payoutsExecuted;

  // identity: net sales − every other net − promoter paid − promoter still
  // owed == 0, EXACTLY (after a payout, the paid leg carries the term; before
  // it, the outstanding leg does — the identity holds across the payout)
  const identityDiff = net - platformNet - railNet - vatNet - whtNet - artistNet - venueNet - promoterOutstanding - payoutsExecuted;

  // ---- ledger check: event-scoped posting balances (cr − dr), payouts included ----
  const seqs = [...captures, ...accruals, ...refunds, ...reversals, ...payouts].map((x) => x.seq);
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

  const ticketsSold = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM orders WHERE event_id = ? AND state = 'PAID_ISSUED'").get(eventId) as { c: number }).c;
  const ticketsRefunded = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM orders WHERE event_id = ? AND state = 'REVERSED'").get(eventId) as { c: number }).c;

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
