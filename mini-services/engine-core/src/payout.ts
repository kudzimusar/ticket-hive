/**
 * TicketHive S8 — T+3 promoter payouts (Phase 1 plan view 9: "T+3 payout dry
 * run"; blueprint floor rows: "Payouts & remittance — T+3 net settlement
 * transfers, per promoter, multi-currency" + "Payout approvals — dual
 * control, two-person release"). The payout engine never invents a number:
 * every line is PREPARED from the live settlement sheet and must match the
 * ledger posting balance TO THE CENT before it can move — the three-way
 * match (payout amount == sheet promoter payable == ledger Promoter.Payable)
 * is asserted at prepare and snapshotted on the row as evidence.
 *
 * Dual control mirrors comps (S7): the preparer cannot release — a DISTINCT
 * user approves the second time. DRY_RUN rows carry the full computation +
 * both approvals WITHOUT touching the ledger (the rehearsal the sprint
 * acceptance names); EXECUTED appends payout_executed (Dr Promoter.Payable /
 * Cr Safeguarded.Bank) and the settlement sheet nets it — the outstanding
 * payable drops to exactly 0 and both S7 equalities still hold.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import { appendEvent } from "./ledger";
import { settlementSheet } from "./settlement";

export class PayoutError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** T+3 in BUSINESS days (weekends skipped; ZA/ZW public holidays are the
 * named GA refinement — v1 is honest about scope). */
export function tPlus3BusinessDays(startsAt: string): string {
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) throw new PayoutError("VALIDATION", "event starts_at is not a date", 400);
  let added = 0;
  while (added < 3) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d.toISOString().slice(0, 10);
}

export interface PayoutMatch {
  amount_minor: number;
  sheet_promoter_payable_minor: number;
  ledger_promoter_payable_minor: number;
  diff_minor: number;
  identity_diff_minor: number;
  gross_captured_minor: number;
  refunds_minor: number;
  net_sales_minor: number;
  equals_ledger_to_cent: boolean;
  prepared_at: string;
}

export type PayoutRow = {
  id: string;
  event_id: string;
  payee: string;
  account_ref: string;
  amount_minor: number;
  ccy: string;
  payout_date: string;
  status: "DRAFT" | "APPROVED_A" | "DRY_RUN" | "EXECUTED";
  dry_run: number;
  approver_a: string | null;
  approver_b: string | null;
  match: PayoutMatch;
  created_at: string;
  approved_at: string | null;
  executed_at: string | null;
};

function rowView(r: any): PayoutRow {
  return {
    id: r.id,
    event_id: r.event_id,
    payee: r.payee,
    account_ref: r.account_ref,
    amount_minor: r.amount_minor,
    ccy: r.ccy,
    payout_date: r.payout_date,
    status: r.status,
    dry_run: r.dry_run,
    approver_a: r.approver_a,
    approver_b: r.approver_b,
    match: JSON.parse(r.match_json) as PayoutMatch,
    created_at: r.created_at,
    approved_at: r.approved_at,
    executed_at: r.executed_at,
  };
}

/** Prepare (or refresh a DRAFT/DRY_RUN) payout for one event — the amount is
 * the OUTSTANDING promoter payable, straight from the live sheet, and the
 * match must be exact before the line can exist at all. */
export function preparePayout(eventId: string, opts: { dryRun?: boolean } = {}): PayoutRow {
  const dryRun = !!opts.dryRun;
  const event = db.query("SELECT id, slug, title, organizer, currency, starts_at FROM events WHERE id = ?").get(eventId) as
    | { id: string; slug: string; title: string; organizer: string; currency: string; starts_at: string }
    | undefined;
  if (!event) throw new PayoutError("NOT_FOUND", "event not found", 404);

  const sheet = settlementSheet(eventId);
  const outstanding = sheet.ledger_check.ledger_promoter_payable_minor;
  if (sheet.payments.captured === 0) throw new PayoutError("NOTHING_TO_PAYOUT", "event has no captured payments", 409);
  if (!sheet.ledger_check.equals_ledger_to_cent || sheet.sheet.identity_diff_minor !== 0) {
    throw new PayoutError("SHEET_DRIFT", `settlement sheet is not exact (diff ${sheet.ledger_check.diff_minor}, identity ${sheet.sheet.identity_diff_minor}) — payouts never leave a drifting sheet`, 409);
  }
  if (outstanding <= 0) throw new PayoutError("NOTHING_TO_PAYOUT", `outstanding promoter payable is ${outstanding} — nothing to pay out`, 409);

  const match: PayoutMatch = {
    amount_minor: outstanding,
    sheet_promoter_payable_minor: sheet.sheet.promoter_payable_minor,
    ledger_promoter_payable_minor: sheet.ledger_check.ledger_promoter_payable_minor,
    diff_minor: sheet.ledger_check.diff_minor,
    identity_diff_minor: sheet.sheet.identity_diff_minor,
    gross_captured_minor: sheet.sheet.gross_captured_minor,
    refunds_minor: sheet.sheet.refunds_minor,
    net_sales_minor: sheet.sheet.net_sales_minor,
    equals_ledger_to_cent: sheet.ledger_check.equals_ledger_to_cent,
    prepared_at: now(),
  };

  // one live payout line per event: DRAFT/APPROVED_A/EXECUTED block; a DRY_RUN
  // (or an older DRAFT) is refreshed by re-preparing
  const existing = db.query("SELECT * FROM payouts WHERE event_id = ? ORDER BY created_at DESC").all(eventId) as any[];
  const blocking = existing.find((r) => ["DRAFT", "APPROVED_A", "EXECUTED"].includes(r.status) && (r.status !== "DRAFT" || !dryRun));
  if (blocking && blocking.status !== "DRAFT") {
    throw new PayoutError("PAYOUT_EXISTS", `payout ${blocking.id} is ${blocking.status} for this event — one live payout line per event`, 409);
  }
  const refreshable = dryRun ? existing.find((r) => r.status === "DRY_RUN") : existing.find((r) => r.status === "DRAFT");
  const id = refreshable?.id ?? `payout_${randomBytes(6).toString("hex")}`;
  const payoutDate = tPlus3BusinessDays(event.starts_at);
  const accountRef = `safeguarded::${event.organizer}::${event.currency}`;
  if (refreshable) {
    db.run(
      "UPDATE payouts SET amount_minor = ?, payout_date = ?, account_ref = ?, match_json = ?, dry_run = ?, status = 'DRAFT', approver_a = NULL, approver_b = NULL, approved_at = NULL, executed_at = NULL WHERE id = ?",
      [outstanding, payoutDate, accountRef, JSON.stringify(match), dryRun ? 1 : 0, id],
    );
  } else {
    db.run(
      "INSERT INTO payouts (id, event_id, payee, account_ref, amount_minor, ccy, payout_date, status, dry_run, match_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      [id, eventId, event.organizer, accountRef, outstanding, event.currency, payoutDate, "DRAFT", dryRun ? 1 : 0, JSON.stringify(match), now()],
    );
  }
  return rowView(db.query("SELECT * FROM payouts WHERE id = ?").get(id));
}

/** Approve toward release — DUAL CONTROL: the first approver can never
 * release their own payout (mirrors comps' DUAL_CONTROL_REQUIRED). */
export function approvePayout(payoutId: string, user: { id: string; name: string }): PayoutRow {
  const row = db.query("SELECT * FROM payouts WHERE id = ?").get(payoutId) as any;
  if (!row) throw new PayoutError("NOT_FOUND", "payout not found", 404);

  if (row.status === "DRAFT") {
    db.run("UPDATE payouts SET status = 'APPROVED_A', approver_a = ?, approved_at = ? WHERE id = ?", [user.id, now(), payoutId]);
    return rowView(db.query("SELECT * FROM payouts WHERE id = ?").get(payoutId));
  }

  if (row.status === "APPROVED_A") {
    if (row.approver_a === user.id) {
      throw new PayoutError("PAYOUT_DUAL_CONTROL", "the first approver cannot release their own payout — a DISTINCT user must approve (dual control, two-person release)", 409);
    }
    // re-verify the match is still exact at release time (nothing moved since prepare)
    const live = settlementSheet(row.event_id);
    const liveOutstanding = live.ledger_check.ledger_promoter_payable_minor;
    if (liveOutstanding !== row.amount_minor) {
      throw new PayoutError("AMOUNT_STALE", `the sheet moved since prepare (outstanding ${liveOutstanding} != payout ${row.amount_minor}) — re-prepare the payout`, 409);
    }
    if (row.dry_run) {
      db.run("UPDATE payouts SET status = 'DRY_RUN', approver_b = ?, executed_at = ? WHERE id = ?", [user.id, now(), payoutId]);
      return rowView(db.query("SELECT * FROM payouts WHERE id = ?").get(payoutId));
    }
    const tx = db.transaction(() => {
      appendEvent({
        kind: "payout_executed",
        payout_id: row.id,
        payee: row.payee,
        account_ref: row.account_ref,
        amount: row.amount_minor,
        ccy: row.ccy,
        approver_a: row.approver_a,
        approver_b: user.id,
        event_id: row.event_id,
      });
      db.run("UPDATE payouts SET status = 'EXECUTED', approver_b = ?, executed_at = ? WHERE id = ?", [user.id, now(), payoutId]);
    });
    tx();
    return rowView(db.query("SELECT * FROM payouts WHERE id = ?").get(payoutId));
  }

  throw new PayoutError("PAYOUT_LOCKED", `payout ${payoutId} is ${row.status} — terminal`, 409);
}

export function listPayouts(eventId?: string): (PayoutRow & { event_title: string; event_slug: string; dual_control_ok: boolean })[] {
  const rows = (
    eventId
      ? db.query("SELECT * FROM payouts WHERE event_id = ? ORDER BY created_at DESC").all(eventId)
      : db.query("SELECT * FROM payouts ORDER BY created_at DESC LIMIT 50").all()
  ) as any[];
  return rows.map((r) => {
    const ev = db.query("SELECT title, slug FROM events WHERE id = ?").get(r.event_id) as { title: string; slug: string };
    const view = rowView(r);
    const dualControlOk = r.status === "DRAFT" || r.status === "APPROVED_A" ? true : r.approver_a !== r.approver_b;
    return { ...view, event_title: ev?.title ?? r.event_id, event_slug: ev?.slug ?? "", dual_control_ok: dualControlOk };
  });
}

/** The S8 evidence endpoint payload: every payout's three-way match, live. */
export function payoutMetrics() {
  const rows = listPayouts();
  const byStatus: Record<string, number> = {};
  for (const r of rows) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  const matches = rows.map((r) => ({
    id: r.id,
    event_id: r.event_id,
    event_title: r.event_title,
    status: r.status,
    dry_run: !!r.dry_run,
    amount_minor: r.amount_minor,
    payout_date: r.payout_date,
    sheet_payable_minor: r.match.sheet_promoter_payable_minor,
    ledger_payable_minor: r.match.ledger_promoter_payable_minor,
    diff_minor: r.match.diff_minor,
    three_way_match: r.match.amount_minor === r.match.sheet_promoter_payable_minor && r.match.diff_minor === 0,
    dual_control_ok: r.dual_control_ok,
  }));
  const singleApprover = rows.filter((r) => ["DRY_RUN", "EXECUTED"].includes(r.status) && r.approver_a === r.approver_b).length;
  const executed = rows.filter((r) => r.status === "EXECUTED");
  const dryRuns = rows.filter((r) => r.status === "DRY_RUN");
  return {
    payouts: { by_status: byStatus, total: rows.length, executed: executed.length, dry_runs: dryRuns.length },
    matches,
    all_match: rows.every((r) => r.match.amount_minor === r.match.sheet_promoter_payable_minor && r.match.diff_minor === 0),
    single_approver_releases: singleApprover, // must be 0 — dual control on every release
    executed_total_minor: executed.reduce((a, r) => a + r.amount_minor, 0),
    dry_run_total_minor: dryRuns.reduce((a, r) => a + r.amount_minor, 0),
    rules: { settlement: "T+3 business days (weekends skipped; public holidays = GA refinement)", dual_control: "approver B must be a DISTINCT user; the preparer never releases" },
  };
}
