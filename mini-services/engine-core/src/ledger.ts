/**
 * REA ledger — mirrors platform/ledger crate semantics (master plan view 10).
 * Append-only journal + postings; dedup on event_key; immutable facts;
 * compensating events for reversals. In production the PostgreSQL ledger is
 * the sole financial authority (Rule R3) — this SQLite journal is the
 * authority-of-record for the Phase 0 sandbox demos, labeled as such.
 */
import { db, now } from "./db";
import { randomBytes } from "node:crypto";
import { bps, WHT_BPS, ZA_VAT_BPS } from "./pricing";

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
  | { kind: "fees_and_splits_reversed"; refund_id: string; payment_id: string; reason_code: string; lines: { account: string; amount: number }[] }
  | { kind: "refund_issued"; refund_id: string; payment_id: string; rail: string; ccy: string; amount: number; reason: string }
  // S8: event_id scopes the payout into the event's settlement sheet (the
  // sheet nets executed payouts — outstanding payable drops to exactly 0 and
  // both S7 equalities still hold). Additive: pre-S8 payloads simply lack it.
  | { kind: "payout_executed"; payout_id: string; payee: string; account_ref: string; amount: number; ccy: string; approver_a: string; approver_b: string; event_id?: string }
  | { kind: "escrow_movement"; escrow_tx_id: string; event_id: string; milestone: string; amount: number };

export function eventKey(e: EconomicEvent): string {
  switch (e.kind) {
    case "order_committed": return `order_committed:${e.order_id}`;
    case "hold_placed": return `hold_placed:${e.hold_id}`;
    case "hold_expired": return `hold_expired:${e.hold_id}`;
    case "payment_intent_created": return `payment_intent:${e.intent_id}`;
    case "payment_captured": return `payment_captured:${e.payment_id}`;
    case "fees_and_splits_accrued": return `splits:${e.payment_id}`;
    // S5: the reversal is REFUND-scoped, not payment-scoped — successive
    // partial refunds on one payment each carry their own compensating
    // event (a payment-scoped key would dedup the second refund's reversal
    // into a silent no-op, breaking Σ reversal == Σ refund amounts).
    case "fees_and_splits_reversed": return `splits_reversed:${e.refund_id}`;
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

/** Three-way reconciliation (view 11 RECONCILE): ledger ↔ PSP report ↔ bank.
 *
 * S5 makes it refund-aware and day-scoped: refunds are money-OUT facts on
 * all three legs — ledger `refund_issued` (Σ refunds ≤ captured, invariant)
 * ↔ PSP report REFUND rows (gross returned to the fan) ↔ bank statement
 * negative net rows. `reconcile()` (all-time) stays the standing at-rest
 * check the drills assert on; `reconcileDay()` is the daily three-way job's
 * per-day-per-rail computation (the teardown Catalog IV floor row:
 * "three-way daily reconciliation per rail/currency"). */
export interface ReconRow {
  rail: string;
  ledger_gross: number;
  psp_gross: number;
  ledger_refunded: number;
  psp_refunds: number;
  psp_net: number;
  bank_net: number;
  match: boolean;
}

export interface ReconSnapshot {
  ok: boolean;
  rows: ReconRow[];
  discrepancies: string[];
}

function reconSnapshot(day?: string): ReconSnapshot {
  const dayFilter = day ? ` AND substr(created_at, 1, 10) = '${day}'` : "";
  const ledger = db
    .query(
      `SELECT json_extract(payload_json, '$.rail') AS rail, SUM(json_extract(payload_json, '$.amount')) AS gross
       FROM ledger_events WHERE kind = 'payment_captured'${dayFilter} GROUP BY rail`,
    )
    .all() as { rail: string; gross: number }[];
  const ledgerRef = db
    .query(
      `SELECT json_extract(payload_json, '$.rail') AS rail, SUM(json_extract(payload_json, '$.amount')) AS gross
       FROM ledger_events WHERE kind = 'refund_issued'${dayFilter} GROUP BY rail`,
    )
    .all() as { rail: string; gross: number }[];
  const pspDay = day ? " AND day = '" + day + "'" : "";
  const pspCap = db
    .query(`SELECT rail, SUM(gross_minor) AS gross, SUM(net_minor) AS net FROM psp_report WHERE kind = 'CAPTURE'${pspDay} GROUP BY rail`)
    .all() as { rail: string; gross: number; net: number }[];
  const pspRef = db
    .query(`SELECT rail, SUM(gross_minor) AS gross FROM psp_report WHERE kind = 'REFUND'${pspDay} GROUP BY rail`)
    .all() as { rail: string; gross: number }[];
  const bank = db
    .query(`SELECT rail, SUM(net_minor) AS net FROM bank_statement${pspDay ? ` WHERE 1=1${pspDay}` : ""} GROUP BY rail`)
    .all() as { rail: string; net: number }[];

  const rails = new Set<string>([...ledger, ...ledgerRef, ...pspCap, ...pspRef, ...bank].map((r) => r.rail));
  const rows: ReconRow[] = [];
  const discrepancies: string[] = [];
  for (const rail of rails) {
    const ledgerGross = ledger.find((r) => r.rail === rail)?.gross ?? 0;
    const ledgerRefunded = ledgerRef.find((r) => r.rail === rail)?.gross ?? 0;
    const pspGross = pspCap.find((r) => r.rail === rail)?.gross ?? 0;
    const pspNet = pspCap.find((r) => r.rail === rail)?.net ?? 0;
    const pspRefunds = pspRef.find((r) => r.rail === rail)?.gross ?? 0;
    const bankNet = bank.find((r) => r.rail === rail)?.net ?? 0;
    const pspSettled = pspNet - pspRefunds; // captures net of fees, minus refunds returned
    const match = ledgerGross === pspGross && ledgerRefunded === pspRefunds && pspSettled === bankNet;
    rows.push({ rail, ledger_gross: ledgerGross, psp_gross: pspGross, ledger_refunded: ledgerRefunded, psp_refunds: pspRefunds, psp_net: pspSettled, bank_net: bankNet, match });
    if (!match) {
      discrepancies.push(
        `${rail}: captured ledger ${ledgerGross} / psp ${pspGross}` +
          (ledgerGross !== pspGross ? " (CAPTURE DRIFT)" : "") +
          ` · refunded ledger ${ledgerRefunded} / psp ${pspRefunds}` +
          (ledgerRefunded !== pspRefunds ? " (REFUND DRIFT)" : "") +
          ` · settled psp ${pspSettled} / bank ${bankNet}` +
          (pspSettled !== bankNet ? " (BANK DRIFT)" : ""),
      );
    }
  }
  return { ok: discrepancies.length === 0, rows, discrepancies };
}

export function reconcile(): ReconSnapshot {
  return reconSnapshot();
}

/** The daily job's unit: per rail × one settlement day (UTC), refund-aware. */
export function reconcileDay(day: string): ReconSnapshot {
  return reconSnapshot(day);
}

/** Days with any settlement activity (from any of the three legs). */
export function reconDays(): string[] {
  const days = new Set<string>();
  for (const r of db.query("SELECT DISTINCT day AS d FROM psp_report").all() as { d: string }[]) days.add(r.d);
  for (const r of db.query("SELECT DISTINCT day AS d FROM bank_statement").all() as { d: string }[]) days.add(r.d);
  for (const r of db
    .query("SELECT DISTINCT substr(created_at, 1, 10) AS d FROM ledger_events WHERE kind IN ('payment_captured','refund_issued')")
    .all() as { d: string }[]) days.add(r.d);
  return [...days].sort();
}

/** File one immutable daily recon run (the evidence vault, like drill_runs). */
export function fileReconRun(day: string, triggeredBy: "job" | "admin"): { run_id: string; day: string; ok: boolean; rows: ReconRow[]; discrepancies: string[] } {
  const snap = reconcileDay(day);
  const runId = `recon_${day.replaceAll("-", "")}_${randomBytes(3).toString("hex")}`;
  db.run("INSERT INTO recon_runs (run_id, day, ok, rows_json, discrepancies_json, triggered_by, filed_at) VALUES (?,?,?,?,?,?,?)", [
    runId, day, snap.ok ? 1 : 0, JSON.stringify(snap.rows), JSON.stringify(snap.discrepancies), triggeredBy, now(),
  ]);
  return { run_id: runId, day, ok: snap.ok, rows: snap.rows, discrepancies: snap.discrepancies };
}

/** Largest-remainder allocation in integer minor units — the to-the-cent
 * refund reversal math (S5). Each credit line's share of the refund is
 * floored exactly (no floats: line × amount stays an integer product); the
 * leftover cents go to the largest fractional remainders (deterministic
 * tiebreak by account name), so Σ reversal lines == refund amount EXACTLY.
 * VAT.Payable and WHT.Payable therefore reverse to the cent, every time. */
export function proRataLines(lines: { account: string; cr: number }[], gross: number, amount: number): { account: string; amount: number }[] {
  if (gross <= 0 || amount <= 0) return lines.map((l) => ({ account: l.account, amount: 0 }));
  const parts = lines.map((l) => {
    const exact = l.cr * amount;
    return { account: l.account, floor: Math.floor(exact / gross), rem: exact % gross };
  });
  let left = amount - parts.reduce((a, p) => a + p.floor, 0);
  const order = [...parts].sort((a, b) => b.rem - a.rem || (a.account < b.account ? -1 : a.account > b.account ? 1 : 0));
  const by = new Map(parts.map((p) => [p.account, p.floor]));
  for (const p of order) {
    if (left <= 0) break;
    by.set(p.account, (by.get(p.account) ?? 0) + 1);
    left--;
  }
  return parts.map((p) => ({ account: p.account, amount: by.get(p.account) ?? 0 }));
}

/** VAT/WHT splits to the cent — the S5 exactness proof, derived entirely
 * from posted facts: (1) every fees_and_splits_accrued event's credit
 * postings sum to its gross EXACTLY (the pinned "dust books to platform"
 * rule exists for pathological share configs only — zero drift expected on
 * the sprint fixtures); (2) VAT and WHT equal the pinned basis-point math
 * recomputed from each event's own numbers; (3) every refund's compensating
 * reversal lines sum to the refund amount EXACTLY (pro-rata to the cent). */
export function splitsExactness(): {
  accruals_checked: number;
  credits_eq_gross: number;
  accrual_drift: string[];
  vat_wht_checked: number;
  vat_wht_violations: string[];
  refunds_checked: number;
  reversal_sum_ok: number;
  reversal_violations: string[];
} {
  const accrualDrift: string[] = [];
  const vatWhtViolations: string[] = [];
  const reversalViolations: string[] = [];
  const accruals = db
    .query("SELECT seq, payload_json FROM ledger_events WHERE kind = 'fees_and_splits_accrued' ORDER BY seq")
    .all() as { seq: number; payload_json: string }[];
  let creditsEqGross = 0;
  let vatWhtChecked = 0;
  for (const e of accruals) {
    const p = JSON.parse(e.payload_json) as { payment_id: string; gross: number; fan_fee: number; artist_royalty: number; wht: number; vat: number };
    const cr = (db.query("SELECT COALESCE(SUM(cr),0) AS s FROM ledger_postings WHERE event_seq = ?").get(e.seq) as { s: number }).s;
    if (cr === p.gross) creditsEqGross++;
    else accrualDrift.push(`seq ${e.seq}: Σ credit ${cr} ≠ gross ${p.gross}`);
    // pinned rules recomputed: VAT 15% on the fan fee (ZA only), WHT 10% on
    // artist royalty — the market comes from the payment's own event chain
    const market = marketForPayment(p.payment_id);
    const wantVat = market === "ZA" ? bps(p.fan_fee, ZA_VAT_BPS) : 0;
    const wantWht = bps(p.artist_royalty, WHT_BPS);
    vatWhtChecked++;
    if (p.vat !== wantVat || p.wht !== wantWht) {
      vatWhtViolations.push(`seq ${e.seq}: vat ${p.vat} (want ${wantVat}) · wht ${p.wht} (want ${wantWht})`);
    }
  }
  // refund-side exactness: Σ reversal lines == refund amount (by refund_id
  // linkage; pre-S5 refunds fall back to the reversal_exact stamp recorded
  // at write time inside the refunding transaction itself)
  const refunds = db.query("SELECT id, payment_id, amount_minor, reversal_exact FROM refunds ORDER BY created_at").all() as {
    id: string; payment_id: string; amount_minor: number; reversal_exact: number;
  }[];
  let reversalSumOk = 0;
  for (const r of refunds) {
    const rev = db
      .query("SELECT payload_json FROM ledger_events WHERE kind = 'fees_and_splits_reversed' AND json_extract(payload_json, '$.refund_id') = ?")
      .get(r.id) as { payload_json: string } | undefined;
    if (rev) {
      const lines = (JSON.parse(rev.payload_json) as { lines: { amount: number }[] }).lines;
      if (lines.reduce((a, l) => a + l.amount, 0) === r.amount_minor) reversalSumOk++;
      else reversalViolations.push(`refund ${r.id}: Σ reversal ≠ ${r.amount_minor}`);
    } else if (r.reversal_exact === 1) {
      reversalSumOk++; // full-mirror refund (Σ == amount by construction, stamped at write)
    } else {
      reversalViolations.push(`refund ${r.id}: no reversal found`);
    }
  }
  return {
    accruals_checked: accruals.length,
    credits_eq_gross: creditsEqGross,
    accrual_drift: accrualDrift,
    vat_wht_checked: vatWhtChecked,
    vat_wht_violations: vatWhtViolations,
    refunds_checked: refunds.length,
    reversal_sum_ok: reversalSumOk,
    reversal_violations: reversalViolations,
  };
}

/** The market a payment was captured in (VAT rules differ ZW/ZA). */
function marketForPayment(paymentId: string): "ZW" | "ZA" | null {
  const cap = db
    .query("SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.payment_id') = ?")
    .get(paymentId) as { payload_json: string } | undefined;
  if (!cap) return null;
  const intentId = (JSON.parse(cap.payload_json) as { intent_id: string }).intent_id;
  const market = (db
    .query("SELECT e.market AS m FROM events e JOIN orders o ON o.event_id = e.id JOIN intents i ON i.order_id = o.id WHERE i.id = ?")
    .get(intentId) as { m: string } | undefined)?.m;
  return market === "ZA" ? "ZA" : market === "ZW" ? "ZW" : null;
}
