/**
 * REA ledger — mirrors platform/ledger crate semantics (master plan view 10).
 * Append-only journal + postings; dedup on event_key; immutable facts;
 * compensating events for reversals. In production the PostgreSQL ledger is
 * the sole financial authority (Rule R3) — this SQLite journal is the
 * authority-of-record for the Phase 0 sandbox demos, labeled as such.
 */
import { db, now } from "./db";

export interface Posting {
  account: string;
  dr?: number;
  cr?: number;
}

export type EconomicEvent =
  | { kind: "order_committed"; order_id: string; event_id: string; fan_id: string; lines: string[]; correlation_id: string }
  | { kind: "hold_placed"; hold_id: string; order_id: string; seats: string[]; expires_at: string }
  | { kind: "hold_expired"; hold_id: string; reason_code: string; qty: number }
  | { kind: "payment_intent_created"; intent_id: string; rail: string; provider_txn_id: string; order_id: string; amount: number; ccy: string; idem_key: string }
  | { kind: "payment_captured"; payment_id: string; intent_id: string; provider_txn_id: string; rail: string; amount: number; ccy: string; webhook_receipt_hash: string; late_money?: boolean }
  | { kind: "fees_and_splits_accrued"; payment_id: string; gross: number; fan_fee: number; client_fee: number; payments_margin: number; rail_fee: number; artist_royalty: number; venue_fee: number; wht: number; vat: number }
  | { kind: "fees_and_splits_reversed"; payment_id: string; reason_code: string; lines: { account: string; amount: number }[] }
  | { kind: "refund_issued"; refund_id: string; payment_id: string; rail: string; ccy: string; amount: number; reason: string }
  | { kind: "payout_executed"; payout_id: string; payee: string; account_ref: string; amount: number; ccy: string; approver_a: string; approver_b: string }
  | { kind: "escrow_movement"; escrow_tx_id: string; event_id: string; milestone: string; amount: number };

export function eventKey(e: EconomicEvent): string {
  switch (e.kind) {
    case "order_committed": return `order_committed:${e.order_id}`;
    case "hold_placed": return `hold_placed:${e.hold_id}`;
    case "hold_expired": return `hold_expired:${e.hold_id}`;
    case "payment_intent_created": return `payment_intent:${e.intent_id}`;
    case "payment_captured": return `payment_captured:${e.payment_id}`;
    case "fees_and_splits_accrued": return `splits:${e.payment_id}`;
    case "fees_and_splits_reversed": return `splits_reversed:${e.payment_id}`;
    case "refund_issued": return `refund:${e.refund_id}`;
    case "payout_executed": return `payout:${e.payout_id}`;
    case "escrow_movement": return `escrow_move:${e.escrow_tx_id}`;
  }
}

/** Postings per view 10's Dr → Cr column. */
export function postingsFor(e: EconomicEvent): Posting[] {
  switch (e.kind) {
    case "hold_placed":
      return [
        { account: "Inventory.Held", dr: e.seats.length },
        { account: "Inventory.Available", cr: e.seats.length },
      ];
    case "hold_expired":
      return [
        { account: "Inventory.Available", dr: e.qty },
        { account: "Inventory.Held", cr: e.qty },
      ];
    case "order_committed":
      return [
        { account: "Inventory.Issued", dr: e.lines.length },
        { account: "Inventory.Held", cr: e.lines.length },
      ];
    case "payment_intent_created":
      return []; // memo only — no postings before capture (view 10)
    case "payment_captured":
      return [
        { account: `RailClearing.${e.rail}.${e.ccy}`, dr: e.amount },
        { account: "Escrow.ClientMoney", cr: e.amount },
      ];
    case "fees_and_splits_accrued":
      return splitPostings(e);
    case "fees_and_splits_reversed":
      // compensating event (view 10: reversals append compensating events):
      // Dr each payable, Cr Escrow — mirrors the original split exactly
      return [
        ...e.lines.map((l) => ({ account: l.account, dr: l.amount, cr: 0 })),
        { account: "Escrow.ClientMoney", cr: e.lines.reduce((a, l) => a + l.amount, 0) },
      ];
    case "refund_issued":
      return [
        { account: "Escrow.ClientMoney", dr: e.amount },
        { account: `RailClearing.${e.rail}.${e.ccy}`, cr: e.amount }, // money out (view 10)
      ];
    case "payout_executed":
      return [
        { account: "Promoter.Payable", dr: e.amount },
        { account: "Safeguarded.Bank", cr: e.amount },
      ];
    case "escrow_movement":
      return [
        { account: "Escrow.ClientMoney", dr: e.amount },
        { account: "Safeguarded.Bank", cr: e.amount },
      ];
  }
}

/** ALLOCATE (view 11): platform gets fan fee + client fee + margin; the
 * PSP's rail fee is owed back to the rail (RailClearing); the promoter gets
 * face minus fees/royalties; WHT withheld from artist; VAT on fee lines
 * (ZA). Remainder dust books to platform revenue — pinned rule. */
function splitPostings(e: Extract<EconomicEvent, { kind: "fees_and_splits_accrued" }>): Posting[] {
  const platform = e.fan_fee + e.client_fee + e.payments_margin;
  const artist_net = e.artist_royalty - e.wht;
  // true face value: gross minus fan-paid fees, the PSP's rail fee and VAT
  const face = e.gross - e.fan_fee - e.payments_margin - e.rail_fee - e.vat;
  const promoter = Math.max(0, face - e.client_fee - e.artist_royalty - e.venue_fee);
  const postings: Posting[] = [
    { account: "Escrow.ClientMoney", dr: e.gross },
    { account: "Platform.Revenue", cr: platform },
    { account: "Promoter.Payable", cr: promoter },
  ];
  if (e.rail_fee > 0) postings.push({ account: "RailClearing.Psp.Fee", cr: e.rail_fee });
  if (artist_net > 0) postings.push({ account: "Artist.Payable", cr: artist_net });
  if (e.wht > 0) postings.push({ account: "WHT.Payable", cr: e.wht });
  if (e.venue_fee > 0) postings.push({ account: "Venue.Payable", cr: e.venue_fee });
  if (e.vat > 0) postings.push({ account: "VAT.Payable", cr: e.vat });
  const credited = postings.reduce((acc, p) => acc + (p.cr ?? 0), 0);
  if (credited < e.gross) {
    const platformPosting = postings.find((p) => p.account === "Platform.Revenue");
    if (platformPosting) platformPosting.cr = (platformPosting.cr ?? 0) + (e.gross - credited);
  }
  return postings;
}

export interface AppendResult {
  seq: number;
  duplicate: boolean;
}

/** Append an economic event. Dedups on event_key; refuses unbalanced
 * postings. Wrapped by callers in SQLite transactions for atomicity. */
export function appendEvent(e: EconomicEvent): AppendResult {
  const key = eventKey(e);
  const existing = db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(key) as { seq: number } | undefined;
  if (existing) return { seq: existing.seq, duplicate: true };
  const postings = postingsFor(e);
  // invariant: every event's postings sum to zero (view 16 PROPERTY)
  const dr = postings.reduce((a, p) => a + (p.dr ?? 0), 0);
  const cr = postings.reduce((a, p) => a + (p.cr ?? 0), 0);
  if (dr !== cr) throw new Error(`unbalanced postings for ${key}: dr=${dr} cr=${cr}`);
  const info = db
    .run("INSERT INTO ledger_events (event_key, kind, payload_json, created_at) VALUES (?,?,?,?)", [
      key, e.kind, JSON.stringify(e), now(),
    ]);
  const seq = Number(info.lastInsertRowid);
  for (const p of postings) {
    db.run("INSERT INTO ledger_postings (event_seq, account, dr, cr) VALUES (?,?,?,?)", [
      seq, p.account, p.dr ?? 0, p.cr ?? 0,
    ]);
  }
  return { seq, duplicate: false };
}

export interface ReplayBalance {
  account: string;
  dr: number;
  cr: number;
}

export function replay(): ReplayBalance[] {
  const rows = db
    .query(
      `SELECT p.account AS account, SUM(p.dr) AS dr, SUM(p.cr) AS cr
       FROM ledger_postings p JOIN ledger_events e ON e.seq = p.event_seq
       GROUP BY p.account ORDER BY p.account`,
    )
    .all() as ReplayBalance[];
  return rows;
}

export interface LedgerInvariants {
  journal_monotonic: boolean;
  postings_balanced: boolean;
  no_negative_balances: boolean;
  refunds_within_captured: boolean;
  details: {
    journal_len: number;
    unbalanced_events: string[];
    negative_accounts: string[];
    refund_violations: string[];
  };
}

/** Replay + property checks (view 16 PROPERTY: postings sum to zero, no
 * negative balances, Σ refunds ≤ captured). */
export function checkInvariants(): LedgerInvariants {
  const events = db.query("SELECT seq, event_key FROM ledger_events ORDER BY seq").all() as { seq: number; event_key: string }[];
  const journal_monotonic = events.every((e, i) => i === 0 || events[i - 1].seq < e.seq);
  const unbalanced: string[] = [];
  for (const e of events) {
    const rows = db.query("SELECT dr, cr FROM ledger_postings WHERE event_seq = ?").all(e.seq) as { dr: number; cr: number }[];
    const dr = rows.reduce((a, r) => a + r.dr, 0);
    const cr = rows.reduce((a, r) => a + r.cr, 0);
    if (dr !== cr) unbalanced.push(e.event_key);
  }
  const balances = replay();
  // credit-natural accounts must never go negative (view 16: no negative balances)
  const CREDIT_NATURAL = new Set([
    "Escrow.ClientMoney", "Platform.Revenue", "Promoter.Payable", "Artist.Payable",
    "Venue.Payable", "VAT.Payable", "WHT.Payable", "Inventory.Available",
  ]);
  const negativeAccounts = balances
    .filter((b) => CREDIT_NATURAL.has(b.account) && b.cr - b.dr < 0)
    .map((b) => b.account);
  // Σ refunds ≤ captured per payment
  const refundViolations: string[] = [];
  const captures = new Map<string, number>();
  const refunds = new Map<string, number>();
  for (const e of events) {
    const payload = JSON.parse(
      (db.query("SELECT payload_json FROM ledger_events WHERE seq = ?").get(e.seq) as { payload_json: string }).payload_json,
    );
    if (payload.kind === "payment_captured") captures.set(payload.payment_id, (captures.get(payload.payment_id) ?? 0) + payload.amount);
    if (payload.kind === "refund_issued") refunds.set(payload.payment_id, (refunds.get(payload.payment_id) ?? 0) + payload.amount);
  }
  for (const [paymentId, refunded] of refunds) {
    if (refunded > (captures.get(paymentId) ?? 0)) refundViolations.push(paymentId);
  }
  return {
    journal_monotonic,
    postings_balanced: unbalanced.length === 0,
    no_negative_balances: negativeAccounts.length === 0,
    refunds_within_captured: refundViolations.length === 0,
    details: {
      journal_len: events.length,
      unbalanced_events: unbalanced,
      negative_accounts: negativeAccounts,
      refund_violations: refundViolations,
    },
  };
}

/** Three-way reconciliation (view 11 RECONCILE): ledger ↔ PSP report ↔ bank. */
export function reconcile(): {
  ok: boolean;
  rows: { rail: string; ledger_gross: number; psp_gross: number; bank_net: number; psp_net: number; match: boolean }[];
  discrepancies: string[];
} {
  const ledger = db
    .query(
      `SELECT json_extract(payload_json, '$.rail') AS rail, SUM(json_extract(payload_json, '$.amount')) AS gross
       FROM ledger_events WHERE kind = 'payment_captured' GROUP BY rail`,
    )
    .all() as { rail: string; gross: number }[];
  const psp = db
    .query("SELECT rail, SUM(gross_minor) AS gross, SUM(net_minor) AS net FROM psp_report GROUP BY rail")
    .all() as { rail: string; gross: number; net: number }[];
  const bank = db
    .query("SELECT rail, SUM(net_minor) AS net FROM bank_statement GROUP BY rail")
    .all() as { rail: string; net: number }[];

  const rails = new Set<string>([...ledger.map((r) => r.rail), ...psp.map((r) => r.rail), ...bank.map((r) => r.rail)]);
  const rows: { rail: string; ledger_gross: number; psp_gross: number; bank_net: number; psp_net: number; match: boolean }[] = [];
  const discrepancies: string[] = [];
  for (const rail of rails) {
    const ledgerGross = ledger.find((r) => r.rail === rail)?.gross ?? 0;
    const pspGross = psp.find((r) => r.rail === rail)?.gross ?? 0;
    const pspNet = psp.find((r) => r.rail === rail)?.net ?? 0;
    const bankNet = bank.find((r) => r.rail === rail)?.net ?? 0;
    const match = ledgerGross === pspGross && pspNet === bankNet;
    rows.push({ rail, ledger_gross: ledgerGross, psp_gross: pspGross, psp_net: pspNet, bank_net: bankNet, match });
    if (!match) discrepancies.push(`${rail}: ledger ${ledgerGross} / psp ${pspGross} / bank ${bankNet}`);
  }
  return { ok: discrepancies.length === 0, rows, discrepancies };
}
