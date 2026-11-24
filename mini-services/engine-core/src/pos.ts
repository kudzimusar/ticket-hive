/**
 * TicketHive S8 — box-office POS (Phase 1 plan view 9: "POS + ESC/POS";
 * blueprint floor row: "Box-office & on-site sales — POS with receipt
 * printing"). A POS sale is a REAL sale: guarded inventory move, a PAID_ISSUED
 * order, one cash intent, full ledger depth (payment_captured rail=cash →
 * fees_and_splits_accrued → order_committed), real rotating-code admission
 * rights, PSP/bank money rows so three-way recon carries the cash rail, and a
 * byte-exact ESC/POS receipt (sha256 pinned at sale time).
 *
 * Channel discipline:
 *  · ONLINE terminal (staff, networked): sells from LIVE saleable inventory —
 *    the same guarded decrement that makes online oversell impossible.
 *  · OFFLINE lane device (S6 field kit): sells ONLY from its pre-reserved
 *    walk-up pool (allocation kind 'POS' carved at bootstrap) — the device
 *    cannot see live inventory, so it sells what it owns; zero oversell by
 *    construction across both channels at once.
 *
 * Money shape (pinned rules, pricing.ts): the fan pays FACE VALUE at the door
 * — no fan fee, no payment line (no PSP in the loop). The promoter pays the
 * 3% client fee; artist/venue shares and WHT (10% of royalty) accrue from
 * face exactly like online sales. VAT stays 15%-of-fan-fee per the pinned
 * S5 rule — no fan fee at the box office means no VAT line (GA refines the
 * fee-basis question with tax counsel; named in the sprint report).
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";
import { appendEvent } from "./ledger";
import { displayCode, displayFor, issueRights } from "./pass";
import { bps, CLIENT_FEE_BPS, WHT_BPS, type Market } from "./pricing";
import { escposReceipt, type EscPosReceipt, type ReceiptInput } from "./escpos";
import { claimSeats, isSeatedTier } from "./seats";

/** Per-boot secret for ONLINE terminal receipt codes (the offline devices
 * sign theirs with their own device key — fieldSync verifies). */
const POS_KEY = randomBytes(32);

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export class PosError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Anti-forgery receipt code: 8 Crockford chars, HMAC(secret, event|lane|serial). */
export function posReceiptCode(secretHex: string, eventId: string, lane: string, serial: number): string {
  const mac = createHmac("sha256", Buffer.from(secretHex, "hex")).update(`${eventId}|${lane}|${serial}`).digest();
  let code = "";
  let acc = 0n;
  let bits = 0;
  for (const byte of mac.subarray(0, 6)) {
    acc = (acc << 8n) | BigInt(byte);
    bits += 8;
    while (bits >= 5 && code.length < 8) {
      bits -= 5;
      code += CROCKFORD[Number((acc >> BigInt(bits)) & 0x1fn)];
    }
  }
  return code;
}

/** POS pricing: face value only + the promoter-paid client fee. */
export function posQuote(market: Market, unitPriceMinor: number, qty: number) {
  const face = unitPriceMinor * qty;
  const client_fee = bps(face, CLIENT_FEE_BPS);
  return {
    market,
    ccy: market === "ZW" ? "USD" : "ZAR",
    qty,
    lines: [{ label: "face", amount: face }],
    total: face,
    face,
    fan_fee: 0,
    payment_line: 0,
    vat: 0,
    client_fee,
    payments_margin: 0,
  };
}

/* ---------------- the shift (per event + lane) ---------------- */

export interface ShiftView {
  event_id: string;
  lane: string;
  serial_start: number;
  serial_next: number;
  pos_seats: number;
  pool_live: number;
  opened_at: string | null;
  closed_at: string | null;
  tiers: { id: string; name: string; price_minor: number; ccy: string }[];
  tally: { sales: number; qty: number; total_minor: number; ccy: string };
}

function floatRow(eventId: string, lane: string) {
  return db.query("SELECT * FROM cash_floats WHERE event_id = ? AND lane = ?").get(eventId, lane) as
    | {
        id: number; event_id: string; lane: string; serial_start: number; serial_next: number;
        manifest_signature: string; assigned_at: string; allocation_id: string | null;
        pos_seats: number; opened_at: string | null; closed_at: string | null;
      }
    | undefined;
}

/** Ensure the (event, lane) cash float exists — deterministic serialized
 * serial ranges (never colliding across lanes), same rule as field bootstrap. */
function ensureFloat(eventId: string, lane: string): NonNullable<ReturnType<typeof floatRow>> {
  let float = floatRow(eventId, lane);
  if (!float) {
    const assigned = (db.query("SELECT COUNT(*) AS c FROM cash_floats").get() as { c: number }).c;
    const serialStart = 10_000 + assigned * 100;
    db.run(
      "INSERT INTO cash_floats (event_id, lane, serial_start, serial_next, manifest_signature, assigned_at, pos_seats, opened_at) VALUES (?,?,?,?,?,?,0,?)",
      [eventId, lane, serialStart, serialStart, `pos-terminal-${serialStart}`, now(), now()],
    );
    float = floatRow(eventId, lane)!;
  }
  return float;
}

/** Open (or re-open) the box-office shift. Idempotent per (event, lane). */
export function posShiftOpen(eventId: string, lane: string): ShiftView {
  const event = db.query("SELECT id, currency FROM events WHERE id = ?").get(eventId) as { id: string; currency: string } | undefined;
  if (!event) throw new PosError("NOT_FOUND", "event not found", 404);
  const float = ensureFloat(eventId, lane);
  if (!float.opened_at) db.run("UPDATE cash_floats SET opened_at = ? WHERE id = ?", [now(), float.id]);
  else if (float.closed_at) db.run("UPDATE cash_floats SET closed_at = NULL WHERE id = ?", [float.id]); // re-open after close
  return posShiftStatus(eventId, lane);
}

export function posShiftStatus(eventId: string, lane: string): ShiftView {
  const event = db.query("SELECT currency FROM events WHERE id = ?").get(eventId) as { currency: string } | undefined;
  if (!event) throw new PosError("NOT_FOUND", "event not found", 404);
  const float = floatRow(eventId, lane);
  const tiers = db
    .query("SELECT id, name, price_minor FROM tiers WHERE event_id = ? ORDER BY price_minor")
    .all(eventId) as { id: string; name: string; price_minor: number }[];
  const tally = float
    ? (db
        .query("SELECT COUNT(*) AS sales, COALESCE(SUM(qty),0) AS qty, COALESCE(SUM(amount_minor),0) AS total FROM pos_sales WHERE event_id = ? AND lane = ?")
        .get(eventId, lane) as { sales: number; qty: number; total: number })
    : { sales: 0, qty: 0, total: 0 };
  const poolLive = float?.allocation_id
    ? (db.query("SELECT COALESCE(SUM(qty - released - issued),0) AS live FROM allocations WHERE id = ?").get(float.allocation_id) as { live: number }).live
    : 0;
  return {
    event_id: eventId,
    lane,
    serial_start: float?.serial_start ?? 0,
    serial_next: float?.serial_next ?? 0,
    pos_seats: float?.pos_seats ?? 0,
    pool_live: poolLive,
    opened_at: float?.opened_at ?? null,
    closed_at: float?.closed_at ?? null,
    tiers: tiers.map((t) => ({ ...t, ccy: event.currency })),
    tally: { sales: tally.sales, qty: tally.qty, total_minor: tally.total, ccy: event.currency },
  };
}

/* ---------------- the sale (shared core: online + offline sync) ---------------- */

export interface PosSaleInput {
  event_id: string;
  tier_id: string;
  qty: number;
  lane: string;
  operatorName: string;
  operatorUserId: string;
  tender: { kind: "CASH" | "CARD"; tenderedMinor?: number };
  buyerName?: string;
  /** offline devices pass their pre-claimed float serial + verified receipt code */
  offline?: { float_serial: number; receipt_code: string; device_id: string; sold_at: string };
}

export interface PosSaleResult {
  sale: {
    id: number;
    order_id: string;
    event_id: string;
    lane: string;
    tier_id: string;
    qty: number;
    amount_minor: number;
    ccy: string;
    float_serial: number;
    tender: string;
    tendered_minor: number;
    change_minor: number;
    receipt_code: string;
    sold_at: string;
    source: "ONLINE" | "OFFLINE";
  };
  receipt: { hex: string; sha256: string; len: number; preview: string[] };
  rights: { right_id: string; code: string; window_remaining: number }[];
}

/**
 * One POS sale, full depth, ONE transaction. Seats come from live saleable
 * (online) or the lane's reserved POS pool (offline, with saleable fallback
 * for cross-tier sales) — both via guarded moves, so the standing
 * conservation invariant holds through every POS sale.
 */
export function posSale(input: PosSaleInput): PosSaleResult {
  const event = db.query("SELECT * FROM events WHERE id = ?").get(input.event_id) as
    | { id: string; market: Market; currency: string; venue: string; title: string; city: string; organizer: string; artist_share_bps: number; venue_share_bps: number; starts_at: string }
    | undefined;
  if (!event) throw new PosError("NOT_FOUND", "event not found", 404);
  const tier = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(input.tier_id, input.event_id) as
    | { id: string; name: string; price_minor: number; per_order_limit: number }
    | undefined;
  if (!tier) throw new PosError("NOT_FOUND", "tier not found for this event", 404);
  const qty = Math.floor(input.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > Math.min(tier.per_order_limit, 8)) {
    throw new PosError("VALIDATION", `qty must be 1..${Math.min(tier.per_order_limit, 8)}`, 400);
  }

  const float = ensureFloat(input.event_id, input.lane);
  const face = tier.price_minor * qty;

  // tender math (cash requires exact-or-over tender)
  let tendered = face;
  if (input.tender.kind === "CASH") {
    tendered = Math.floor(Number(input.tender.tenderedMinor ?? face));
    if (!Number.isInteger(tendered) || tendered < face) {
      throw new PosError("INSUFFICIENT_TENDER", `cash tender ${tendered} < total ${face} (minor)`, 400);
    }
  }
  const change = tendered - face;

  // receipt code: offline devices bring theirs (verified by the caller);
  // the online terminal derives from the per-boot POS key.
  const serial = input.offline ? input.offline.float_serial : float.serial_next;
  const receiptCode = input.offline
    ? input.offline.receipt_code
    : posReceiptCode(POS_KEY.toString("hex"), input.event_id, input.lane, serial);

  // POS pricing + splits (pinned rules; see module header)
  const q = posQuote(event.market, tier.price_minor, qty);
  const client_fee = q.client_fee;
  const fan_fee = 0;
  const payments_margin = 0;
  const rail_fee = 0;
  const artist_royalty = Math.floor((face * event.artist_share_bps + 5000) / 10000);
  const venue_fee = Math.floor((face * event.venue_share_bps + 5000) / 10000);
  const wht = Math.floor((artist_royalty * WHT_BPS + 5000) / 10000);
  const vat = 0;

  const orderId = `ord_pos_${randomBytes(8).toString("hex")}`;
  const correlationId = `corr_pos_${randomBytes(8).toString("hex")}`;
  const intentId = `pi_pos_${randomBytes(8).toString("hex")}`;
  const providerTxnId = `CASH-${serial}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const paymentId = input.offline ? `pay_pos_${input.offline.device_id}_${serial}` : `pay_${randomBytes(8).toString("hex")}`;
  const holdId = `hold_pos_${randomBytes(8).toString("hex")}`;
  const soldAt = input.offline ? input.offline.sold_at : now();
  const holderLabel = (input.buyerName?.trim() || `Box office — ${input.operatorName}`).slice(0, 80);

  const tx = db.transaction((): { posSaleId: number; rights: { id: string }[] } => {
    // 1. seats — guarded. Online: live saleable. Offline: the lane's reserved
    //    POS pool first (allocation.issued draw), saleable fallback.
    let seatsFrom = "SALEABLE";
    if (input.offline) {
      const pool = db
        .query("SELECT id FROM allocations WHERE event_id = ? AND tier_id = ? AND kind = 'POS' AND (qty - released - issued) >= ? ORDER BY created_at LIMIT 1")
        .get(input.event_id, input.tier_id, qty) as { id: string } | undefined;
      if (pool) {
        const draw = db.run("UPDATE allocations SET issued = issued + ? WHERE id = ? AND (qty - released - issued) >= ?", [qty, pool.id, qty]);
        if (draw.changes === 1) seatsFrom = "POS_POOL";
      }
    }
    if (seatsFrom === "SALEABLE") {
      const res = db.run("UPDATE tiers SET remaining = remaining - ? WHERE id = ? AND remaining >= ?", [qty, tier.id, qty]);
      if (res.changes === 0) {
        throw new PosError("SOLD_OUT", `insufficient saleable inventory in ${tier.name} — POS sale rejected, zero oversell invariant`, 409);
      }
    }
    // v2.7 (floor row 8): a POS sale on a seated tier claims best-available
    // seats in the same transaction — the receipt rights carry real seats

    // 2. the order (PAID_ISSUED — cash settled at the counter) + its CONSUMED
    //    hold so the standing "sold" bucket (holds CONSUMED) counts POS seats
    db.run(
      "INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fan_user_id, total_minor, quote_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      [orderId, correlationId, input.event_id, tier.id, qty, "PAID_ISSUED", `pos:${input.lane}`, input.operatorUserId, face, JSON.stringify({ ...q, pos: true, seats_from: seatsFrom }), soldAt, soldAt],
    );
    db.run(
      "INSERT INTO holds (id, order_id, event_id, tier_id, qty, state, fencing_token, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [holdId, orderId, input.event_id, tier.id, qty, "CONSUMED", Date.now(), soldAt, soldAt],
    );
    // v2.7 (row 8): claim the seats NOW (best-available, ref = the POS hold)
    // — issueRights below flips them SOLD and labels each right. The offline
    // POS pool rides unseated GA houses (the float reservation refuses
    // seated tiers — named residual; the honest refusal keeps conservation)
    if (seatsFrom === "SALEABLE") {
      claimSeats({ tierId: tier.id, qty, ref: holdId });
    } else if (isSeatedTier(tier.id)) {
      throw new PosError("SEATS_INVALID", "offline POS pools don't ride seat-level houses yet — sell online-best-available at the counter (named residual, row 8)", 409);
    }

    // 3. the cash intent (CAPTURED at the counter)
    db.run(
      "INSERT INTO intents (id, order_id, rail, idem_key, provider_txn_id, amount_minor, ccy, state, created_at, captured_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      [intentId, orderId, "cash", `pos:${orderId}`, providerTxnId, face, event.currency, "CAPTURED", soldAt, soldAt],
    );

    // 4. ledger depth — exactly the online capture shape (rail = cash)
    appendEvent({ kind: "hold_placed", hold_id: holdId, order_id: orderId, seats: Array.from({ length: qty }, (_, i) => `${tier.id}#${i + 1}`), expires_at: soldAt });
    appendEvent({ kind: "payment_captured", payment_id: paymentId, intent_id: intentId, provider_txn_id: providerTxnId, rail: "cash", amount: face, ccy: event.currency, webhook_receipt_hash: `pos:${receiptCode}` });
    appendEvent({ kind: "fees_and_splits_accrued", payment_id: paymentId, gross: face, fan_fee, client_fee, payments_margin, rail_fee, artist_royalty, venue_fee, wht, vat });
    appendEvent({ kind: "order_committed", order_id: orderId, event_id: input.event_id, fan_id: input.operatorUserId, lines: Array.from({ length: qty }, () => tier.id), correlation_id: correlationId });

    // 5. real admission rights (same credential system — scannable at every lane)
    const rights = issueRights(orderId, input.event_id, tier.id, qty, holderLabel);

    // 6. pos_sales row (serialized float; UNIQUE(event,lane,serial) = exactly-once)
    db.run(
      "INSERT INTO pos_sales (event_id, lane, float_serial, tier_id, qty, amount_minor, ccy, device_id, sold_at, batch_id, tender, tendered_minor, change_minor, receipt_code, order_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [input.event_id, input.lane, serial, tier.id, qty, face, event.currency, input.offline ? input.offline.device_id : "pos-terminal", soldAt, null, input.tender.kind, tendered, change, receiptCode, orderId],
    );
    const posSaleId = Number((db.query("SELECT last_insert_rowid() AS id").get() as { id: number }).id);

    // 7. serialized float advance (online path; offline serials already claimed
    //    by the device and verified against serial_next by the sync guard)
    if (!input.offline) {
      db.run("UPDATE cash_floats SET serial_next = ? WHERE id = ?", [serial + 1, float.id]);
    }

    // 8. money rows for three-way recon (cash "PSP report" = the float
    //    reconciliation; fees 0 — no PSP in the loop) + rail counters
    const day = soldAt.slice(0, 10);
    db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy) VALUES (?,?,?,?,?,?,?)", ["cash", day, providerTxnId, face, 0, face, event.currency]);
    db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy) VALUES (?,?,?,?)", ["cash", day, face, event.currency]);
    db.run("UPDATE rails_state SET captures = captures + 1, intents = intents + 1 WHERE rail = 'cash'");

    return { posSaleId, rights: rights.map((id) => ({ id })) };
  });

  let posSaleId: number;
  let rightIds: string[];
  try {
    const out = tx();
    posSaleId = out.posSaleId;
    rightIds = out.rights.map((r) => r.id);
  } catch (e) {
    if (e instanceof PosError) throw e;
    throw new PosError("POS_SALE_FAILED", e instanceof Error ? e.message : "pos sale failed", 500);
  }

  // receipt (outside the tx — pure derivation, deterministic)
  const receipt = receiptForSaleRow(posSaleId, event.venue, event.title, event.city, input.offline ? "OFFLINE" : "ONLINE");
  if (receipt) db.run("UPDATE pos_sales SET receipt_sha = ? WHERE id = ?", [receipt.sha256, posSaleId]);

  return {
    sale: {
      id: posSaleId,
      order_id: orderId,
      event_id: input.event_id,
      lane: input.lane,
      tier_id: tier.id,
      qty,
      amount_minor: face,
      ccy: event.currency,
      float_serial: serial,
      tender: input.tender.kind,
      tendered_minor: tendered,
      change_minor: change,
      receipt_code: receiptCode,
      sold_at: soldAt,
      source: input.offline ? "OFFLINE" : "ONLINE",
    },
    receipt: { hex: receipt?.hex ?? "", sha256: receipt?.sha256 ?? "", len: receipt?.len ?? 0, preview: receipt?.preview ?? [] },
    rights: rightIds.map((id) => {
      const d = displayFor(id);
      return { right_id: id, code: d?.code ?? "", window_remaining: d?.window_remaining ?? 0 };
    }),
  };
}

/* ---------------- receipts ---------------- */

function receiptForSaleRow(
  saleId: number,
  venue: string,
  eventTitle: string,
  city: string,
  mode: "ONLINE" | "OFFLINE",
): EscPosReceipt | null {
  const row = db
    .query(
      `SELECT p.*, t.name AS tier_name, e.venue, e.title, e.city, e.currency
       FROM pos_sales p JOIN tiers t ON t.id = p.tier_id JOIN events e ON e.id = p.event_id WHERE p.id = ?`,
    )
    .get(saleId) as
    | {
        id: number; event_id: string; lane: string; float_serial: number; tier_name: string; qty: number;
        amount_minor: number; currency: string; tender: string; tendered_minor: number | null; change_minor: number | null;
        receipt_code: string | null; sold_at: string; order_id: string | null;
      }
    | undefined;
  if (!row) return null;
  // operator: the staff user who made the sale (the POS order's fan_user_id
  // IS the operator — deterministic on every regeneration)
  const operator = row.order_id
    ? ((db
        .query("SELECT u.name AS n FROM orders o JOIN users u ON u.id = o.fan_user_id WHERE o.id = ?")
        .get(row.order_id) as { n: string } | undefined)?.n ?? "box-office")
    : "box-office";
  // pass codes: the rotating code AS OF sold_at — the receipt regenerates
  // byte-identically forever (displayCode is a deterministic function of the
  // seed and the 30s window; a reprint shows exactly what was printed)
  const rights = row.order_id
    ? (db.query("SELECT id, holder_label, holder_seed FROM admission_rights WHERE order_id = ? ORDER BY issued_at").all(row.order_id) as { id: string; holder_label: string; holder_seed: string }[])
    : [];
  const soldAtDate = new Date(row.sold_at);
  const passCodes = mode === "ONLINE" && rights.length
    ? rights.map((r) => ({ code: displayCode(r.holder_seed, soldAtDate), label: `PASS ${r.holder_label.slice(0, 12)}` }))
    : undefined;
  const input: ReceiptInput = {
    brand: "TicketHive",
    venue: row.lane === "box-office" ? (venue ?? "") : `${venue ?? ""} — ${row.lane}`,
    eventTitle: eventTitle ?? row.tier_name,
    cityLine: city ?? "",
    receiptId: `S${String(row.id).padStart(5, "0")}`,
    lane: row.lane,
    operator,
    atIso: row.sold_at,
    items: [{ qty: row.qty, name: row.tier_name, amountMinor: row.amount_minor }],
    totalMinor: row.amount_minor,
    ccy: row.currency,
    tender: { kind: row.tender === "CARD" ? "CARD" : "CASH", tenderedMinor: row.tendered_minor ?? undefined },
    floatSerial: row.float_serial,
    receiptCode: row.receipt_code ?? "",
    passCodes,
    mode,
  };
  return escposReceipt(input);
}

/** Regenerate the byte stream for a stored sale — determinism proof: the
 * regenerated sha256 must equal the sha pinned at sale time. */
export function posReceipt(saleId: number) {
  const row = db.query("SELECT receipt_sha, sold_at FROM pos_sales WHERE id = ?").get(saleId) as { receipt_sha: string | null; sold_at: string } | undefined;
  if (!row) throw new PosError("NOT_FOUND", "pos sale not found", 404);
  const meta = db
    .query("SELECT e.venue, e.title, e.city, p.lane FROM pos_sales p JOIN events e ON e.id = p.event_id WHERE p.id = ?")
    .get(saleId) as { venue: string; title: string; city: string; lane: string };
  const mode: "ONLINE" | "OFFLINE" = meta.lane === "box-office" ? "ONLINE" : "OFFLINE";
  const receipt = receiptForSaleRow(saleId, meta.venue, meta.title, meta.city, mode);
  if (!receipt) throw new PosError("NOT_FOUND", "pos sale not found", 404);
  return {
    sale_id: saleId,
    regenerated_sha256: receipt.sha256,
    stored_sha256: row.receipt_sha,
    byte_identical: row.receipt_sha === receipt.sha256,
    len: receipt.len,
    hex: receipt.hex,
    preview: receipt.preview,
  };
}

/* ---------------- shift closeout: cash ties to the ledger ---------------- */

export function posShiftClose(eventId: string, lane: string) {
  const status = posShiftStatus(eventId, lane);
  const sales = db
    .query("SELECT * FROM pos_sales WHERE event_id = ? AND lane = ? ORDER BY float_serial")
    .all(eventId, lane) as { id: number; float_serial: number; amount_minor: number; order_id: string | null; receipt_sha: string | null }[];
  // every sale's money ties to its ledger capture (intent → order), to the cent
  let tied = 0;
  let drift: string[] = [];
  let ledgerTotal = 0;
  for (const s of sales) {
    const cap = s.order_id
      ? (db
          .query(
            `SELECT json_extract(payload_json, '$.amount') AS amount FROM ledger_events
             WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') IN
               (SELECT id FROM intents WHERE order_id = ?)`,
          )
          .get(s.order_id) as { amount: number } | undefined)
      : undefined;
    if (cap && cap.amount === s.amount_minor) {
      tied++;
      ledgerTotal += cap.amount;
    } else {
      drift.push(`sale #${s.id} (serial ${s.float_serial}): ledger capture ${cap?.amount ?? "MISSING"} != ${s.amount_minor}`);
    }
  }
  const cashTotal = sales.reduce((a, s) => a + s.amount_minor, 0);
  const ok = drift.length === 0 && ledgerTotal === cashTotal;
  db.run("UPDATE cash_floats SET closed_at = ? WHERE event_id = ? AND lane = ?", [now(), eventId, lane]);
  return {
    event_id: eventId,
    lane,
    sales: sales.length,
    cash_total_minor: cashTotal,
    ledger_cash_total_minor: ledgerTotal,
    tied,
    drift,
    ok,
    serials: { first: sales[0]?.float_serial ?? null, last: sales.length ? sales[sales.length - 1].float_serial : null, contiguous: sales.every((s, i) => i === 0 || s.float_serial === sales[i - 1].float_serial + 1) },
    tally: status.tally,
  };
}
