/**
 * Corporate client administration — amendment 02 (founder sign-off pending,
 * platform/ops/blueprint-amendments/amendment-02-corporate-client-administration.md).
 *
 * The stakeholder surface blueprint view 50 row 10 named as a candidate
 * add-on ("School/corporate group invoicing") under view 30's B2B mandates:
 * corporate client accounts + block bookings on NET invoice terms. A
 * corporate order is a CORPORATE-kind order on the ONE state machine:
 *
 *  - seats held ATOMICALLY at invoice issue (zero oversell by construction),
 *    for the invoice window + a 2-day settle grace
 *  - the invoice amount is the same itemized all-in math fans see (face +
 *    service fee + payments margin + VAT per market), quoted on the invoice
 *    rail (an EFT carries no processing cost)
 *  - SETTLE is a written bank-reference attestation ("callbacks, not
 *    screenshots") that fires the invoice rail through the SAME
 *    verified-capture wall as every channel: payment_captured →
 *    fees_and_splits_accrued → issuance, one rotating pass per seat
 *  - an unpaid invoice lapses through the standing TTL sweep (seats return
 *    honestly); the console sweep then marks the row VOID for clarity
 *  - a settled invoice mints a claim code bound to the client's contact
 *    phone (the existing claim bridge) — the coordinator redeems and holds
 *    the rotating passes.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import { quote, type Market } from "./pricing";
import { startPayment } from "./order-core";
import { sandboxPay } from "./rails";
import { appendEvent } from "./ledger";
import { emitPartnerEvent } from "./partners";
import type { AuthUser } from "./auth";

export const CORPORATE_MIN_QTY = 4;
export const CORPORATE_MAX_QTY = 50;
export const CORPORATE_TERMS_DAYS = [7, 14, 30] as const;
/** The hold outlives the due date by 2 days so the settle action has a
 * grace window (the standing TTL sweep owns the actual expiry). */
const SETTLE_GRACE_SECS = 2 * 24 * 3600;

type Fail = { ok: false; code: string; message: string; status: number };
const fail = (code: string, message: string, status: number): Fail => ({ ok: false, code, message, status });

/* ---------------- client accounts ---------------- */

export function createClient(
  user: AuthUser,
  params: { name: string; contact_name: string; contact_email: string; contact_phone: string; market: string; segment?: string; account_manager?: string },
) {
  const name = String(params.name ?? "").trim().slice(0, 120);
  const contactName = String(params.contact_name ?? "").trim().slice(0, 120);
  const contactEmail = String(params.contact_email ?? "").trim().slice(0, 160);
  const contactPhone = String(params.contact_phone ?? "").trim().slice(0, 40);
  const market = String(params.market ?? "");
  if (!name || !contactName || !contactEmail || !contactPhone) {
    return fail("BAD_CLIENT", "company name, contact name, contact email and contact phone are required", 422);
  }
  if (!["ZW", "ZA", "KE", "NG", "GH"].includes(market)) return fail("BAD_MARKET", "market must be one of ZW · ZA · KE · NG · GH", 422);
  const segment = ["CORPORATE", "SCHOOL", "FAITH", "NGO", "GOVERNMENT"].includes(String(params.segment)) ? String(params.segment) : "CORPORATE";
  const id = `cl_${randomBytes(5).toString("hex")}`;
  db.run(
    "INSERT INTO clients (id, name, contact_name, contact_email, contact_phone, market, segment, account_manager, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?, 'ACTIVE', ?, ?)",
    [id, name, contactName, contactEmail, contactPhone, market, segment, String(params.account_manager ?? "").trim().slice(0, 80), user.id, now()],
  );
  return { ok: true as const, client: clientView(id) };
}

export function clientView(id: string) {
  const c = db.query("SELECT * FROM clients WHERE id = ?").get(id) as any;
  if (!c) return null;
  const stats = db.query(
    `SELECT
       COUNT(*) AS invoices,
       COALESCE(SUM(CASE WHEN status IN ('INVOICED','SETTLED') THEN amount_minor ELSE 0 END), 0) AS invoiced_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN amount_minor ELSE 0 END), 0) AS settled_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' THEN amount_minor ELSE 0 END), 0) AS outstanding_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN qty ELSE 0 END), 0) AS seats_settled
     FROM corporate_orders WHERE client_id = ?`,
  ).get(id) as any;
  return { ...c, stats };
}

export function listClients() {
  const rows = db.query("SELECT id FROM clients ORDER BY created_at DESC").all() as { id: string }[];
  return { clients: rows.map((r) => clientView(r.id)).filter(Boolean) };
}

/* ---------------- corporate invoice orders ---------------- */

function corporateOrderView(id: string) {
  const row = db.query(
    `SELECT co.*, o.state AS order_state, e.title AS event_title, e.slug AS event_slug, e.market,
            t.name AS tier_name, cl.name AS client_name, cl.contact_phone, cl.contact_name
     FROM corporate_orders co
     JOIN orders o ON o.id = co.order_id
     JOIN events e ON e.id = co.event_id
     JOIN tiers t ON t.id = co.tier_id
     JOIN clients cl ON cl.id = co.client_id
     WHERE co.id = ?`,
  ).get(id) as any;
  if (!row) return null;
  return {
    id: row.id,
    order_id: row.order_id,
    order_state: row.order_state,
    invoice_number: row.invoice_number,
    client: { id: row.client_id, name: row.client_name, contact_name: row.contact_name, contact_phone: row.contact_phone },
    event: { id: row.event_id, title: row.event_title, slug: row.event_slug, market: row.market },
    tier: { id: row.tier_id, name: row.tier_name },
    qty: row.qty,
    po_number: row.po_number,
    terms_days: row.terms_days,
    due_date: row.due_date,
    amount_minor: row.amount_minor,
    ccy: row.ccy,
    status: row.status,
    bank_reference: row.bank_reference,
    settled_at: row.settled_at,
    cancelled_at: row.cancelled_at,
    claim_code: row.claim_code,
    created_at: row.created_at,
    claim_url: row.claim_code ? `/?claim=${row.claim_code}` : null,
  };
}

export function listCorporateOrders(limit = 60) {
  const rows = db.query("SELECT id FROM corporate_orders ORDER BY created_at DESC LIMIT ?").all(Math.min(200, Math.floor(limit))) as { id: string }[];
  return { orders: rows.map((r) => corporateOrderView(r.id)).filter(Boolean) };
}

export function createCorporateOrder(
  user: AuthUser,
  params: { client_id: string; slug: string; tier_id: string; qty: number; po_number?: string; terms_days?: number },
) {
  const client = db.query("SELECT * FROM clients WHERE id = ?").get(String(params.client_id ?? "")) as any;
  if (!client) return fail("CLIENT_NOT_FOUND", "client not found", 404);
  if (client.status !== "ACTIVE") return fail("CLIENT_INACTIVE", `client '${client.name}' is ${client.status} — activate before invoicing`, 409);
  const event = db.query("SELECT * FROM events WHERE slug = ?").get(String(params.slug ?? "")) as any;
  if (!event || event.status === "DRILL") return fail("EVENT_NOT_FOUND", "live event not found", 404);
  const tier = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(String(params.tier_id ?? ""), event.id) as any;
  if (!tier) return fail("TIER_NOT_FOUND", "tier not found on this event", 404);
  const qty = Math.floor(Number(params.qty ?? 0));
  if (qty < CORPORATE_MIN_QTY || qty > CORPORATE_MAX_QTY) {
    return fail("CORPORATE_QTY_BOUNDS", `corporate block bookings are for ${CORPORATE_MIN_QTY}–${CORPORATE_MAX_QTY} seats — got ${qty}. (Bigger houses: talk to sales for a venue buyout.)`, 422);
  }
  const terms = (CORPORATE_TERMS_DAYS as readonly number[]).includes(Number(params.terms_days)) ? Number(params.terms_days) : 14;
  if (tier.remaining < qty) return fail("SOLD_OUT", `only ${tier.remaining} seat(s) remain in ${tier.name} — zero oversell invariant`, 409);

  // the all-in invoice: the same itemized math fans see, on the invoice rail
  const q = quote(event.market as Market, "invoice", tier.price_minor, qty);
  const dueMs = Date.now() + terms * 24 * 3600 * 1000;
  const holdExpires = new Date(dueMs + SETTLE_GRACE_SECS * 1000).toISOString();
  const orderId = `ord_${randomBytes(8).toString("hex")}`;
  const correlationId = `corr_${randomBytes(8).toString("hex")}`;
  const holdId = `hold_${randomBytes(8).toString("hex")}`;
  const corpId = `cinv_${randomBytes(5).toString("hex")}`;
  const year = now().slice(0, 4);
  const seq = 1 + ((db.query("SELECT COUNT(*) AS c FROM corporate_orders WHERE invoice_number LIKE ?").get(`INV-${year}-%`) as { c: number }).c);
  const invoiceNumber = `INV-${year}-${String(seq).padStart(4, "0")}`;

  // atomic reserve INSIDE the transaction — a throw must roll inventory back
  // (found live in the 2026-11-23 smoke: an FK-failed tx left the decrement
  // standing and leaked 10 seats — the guarded UPDATE belongs in the tx)
  class SoldOutSignal extends Error {}
  const tx = db.transaction(() => {
    const res = db.run("UPDATE tiers SET remaining = remaining - ? WHERE id = ? AND remaining >= ?", [qty, tier.id, qty]);
    if (res.changes === 0) throw new SoldOutSignal();
    // the order row FIRST (holds.order_id is a real FK — the hold comes after)
    db.run("INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fan_user_id, created_at, updated_at, kind) VALUES (?,?,?,?,?,'HELD',?,?,?,?, 'CORPORATE')",
      [orderId, correlationId, event.id, tier.id, qty, `corp:${client.id}`, user.id, now(), now()]);
    db.run("INSERT INTO holds (id, order_id, event_id, tier_id, qty, state, fencing_token, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [holdId, orderId, event.id, tier.id, qty, "ACTIVE", Date.now(), holdExpires, now()]);
    db.run("INSERT INTO corporate_orders (id, order_id, client_id, event_id, tier_id, qty, invoice_number, po_number, terms_days, due_date, amount_minor, ccy, status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'INVOICED', ?, ?)",
      [corpId, orderId, client.id, event.id, tier.id, qty, invoiceNumber,
       params.po_number ? String(params.po_number).trim().slice(0, 60) : null,
       terms, new Date(dueMs).toISOString(), q.total, q.ccy, user.id, now()]);
    appendEvent({ kind: "hold_placed", hold_id: holdId, order_id: orderId, seats: Array.from({ length: qty }, (_, i) => `${tier.id}#${i + 1}`), expires_at: holdExpires });
  });
  try {
    tx();
  } catch (e) {
    if (e instanceof SoldOutSignal) return fail("SOLD_OUT", "insufficient inventory — corporate hold rejected, zero oversell invariant", 409);
    return fail("INVOICE_FAILED", e instanceof Error ? e.message : "invoice creation failed", 500);
  }
  console.log(`[corporate] ${invoiceNumber} — ${client.name} · ${qty} × ${tier.name} for ${event.title} · ${q.total} ${q.ccy} · NET-${terms}`);
  return { ok: true as const, order: corporateOrderView(corpId), quote: q };
}

/** Settle an invoice: the written bank-reference attestation fires the
 * invoice rail through the verified-capture wall — ledger, splits, issuance
 * and the three-way recon rows all land exactly as every channel does. */
export function settleCorporateInvoice(user: AuthUser, corpId: string, params: { bank_reference: string }) {
  const row = db.query("SELECT co.*, o.state AS order_state FROM corporate_orders co JOIN orders o ON o.id = co.order_id WHERE co.id = ?").get(String(corpId ?? "")) as any;
  if (!row) return fail("NOT_FOUND", "corporate invoice not found", 404);
  if (row.status === "SETTLED") return fail("ALREADY_SETTLED", `invoice ${row.invoice_number} was settled ${row.settled_at}`, 409);
  if (row.status === "CANCELLED" || row.status === "VOID") return fail("INVOICE_CLOSED", `invoice ${row.invoice_number} is ${row.status}`, 409);

  const bankRef = String(params.bank_reference ?? "").trim();
  if (bankRef.length < 6) {
    return fail("BAD_BANK_REFERENCE", "settlement requires the bank reference from the CONFIRMED EFT (≥6 chars) — a customer's screenshot or promise never issues admission rights", 422);
  }

  // open the invoice intent if it is not already open (an interrupted settle
  // leaves a LIVE intent — idempotent recovery, exactly like a fan retry)
  if (row.order_state === "HELD") {
    const started = startPayment(user, row.order_id, "invoice");
    if (!started.ok) return fail(started.code, started.message, started.status);
  } else if (row.order_state !== "PAYMENT_PENDING") {
    return fail("INVOICE_LAPSED", `order state is ${row.order_state} — the invoice window lapsed and the seats were released`, 409);
  }
  const intent = db.query("SELECT id, provider_txn_id FROM intents WHERE order_id = ? AND rail = 'invoice' AND state = 'LIVE' ORDER BY rowid DESC").get(row.order_id) as
    | { id: string; provider_txn_id: string }
    | undefined;
  if (!intent) return fail("INTENT_MISSING", "no live invoice intent found — re-open the invoice before settling", 409);

  // the invoice rail fires the SAME signed-webhook capture path as every channel
  sandboxPay("invoice", { id: intent.id, provider_txn_id: intent.provider_txn_id, order_id: row.order_id }, "approve");

  const after = db.query("SELECT state FROM orders WHERE id = ?").get(row.order_id) as { state: string };
  if (after.state !== "PAID_ISSUED") {
    return fail("SETTLE_FAILED", `capture did not commit (order now ${after.state}) — check the webhook wall log`, 500);
  }

  // claim codes mint in the NORMALIZED shape redeemClaim compares against
  // (it strips non-alphanumerics from what the coordinator types — a dashed
  // code would never match its own stored row; found in the 2026-11-23 smoke)
  const claimCode = `THVCORP${randomBytes(4).toString("hex").toUpperCase()}`;
  const client = db.query("SELECT * FROM clients WHERE id = ?").get(row.client_id) as any;
  const tx = db.transaction(() => {
    db.run("UPDATE corporate_orders SET status = 'SETTLED', bank_reference = ?, settled_at = ?, claim_code = ? WHERE id = ?", [bankRef, now(), claimCode, row.id]);
    // the claim-code delivery: the client's coordinator redeems with the
    // contact phone (the existing low-data bridge, floor row 32)
    db.run("INSERT INTO pass_claims (code, order_id, channel, phone, state, created_at) VALUES (?,?, 'corporate', ?, 'OPEN', ?)",
      [claimCode, row.order_id, client.contact_phone, now()]);
  });
  tx();

  void emitPartnerEvent("corporate.invoice.settled", {
    invoice_number: row.invoice_number, client: client.name, amount_minor: row.amount_minor, ccy: row.ccy, qty: row.qty, bank_reference: bankRef,
  }).catch(() => {});
  console.log(`[corporate] ${row.invoice_number} SETTLED on bank ref ${bankRef} — ${row.qty} rotating passes issued · claim ${claimCode}`);
  return { ok: true as const, order: corporateOrderView(row.id) };
}

/** Cancel an open invoice: seats return to the tier, the order expires, the
 * row records WHY (the sweepExpired mechanics, applied on demand). */
export function cancelCorporateInvoice(user: AuthUser, corpId: string, params: { reason?: string }) {
  const row = db.query("SELECT co.* FROM corporate_orders co JOIN orders o ON o.id = co.order_id WHERE co.id = ?").get(String(corpId ?? "")) as any;
  if (!row) return fail("NOT_FOUND", "corporate invoice not found", 404);
  if (row.status !== "INVOICED") return fail("INVOICE_CLOSED", `invoice ${row.invoice_number} is already ${row.status}`, 409);
  const reason = String(params.reason ?? "client cancelled").trim().slice(0, 160) || "client cancelled";
  const tx = db.transaction(() => {
    const hold = db.query("SELECT id FROM holds WHERE order_id = ? AND state = 'ACTIVE'").get(row.order_id) as { id: string } | undefined;
    if (hold) {
      db.run("UPDATE holds SET state = 'EXPIRED' WHERE id = ?", [hold.id]);
      db.run("UPDATE tiers SET remaining = remaining + ? WHERE id = ?", [row.qty, row.tier_id]);
      appendEvent({ kind: "hold_expired", hold_id: hold.id, reason_code: "CLIENT_CANCEL", qty: row.qty });
    }
    db.run("UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE id = ?", [now(), row.order_id]);
    db.run("UPDATE corporate_orders SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?", [now(), row.id]);
  });
  tx();
  console.log(`[corporate] ${row.invoice_number} CANCELLED (${reason}) — ${row.qty} seats returned`);
  return { ok: true as const, order: corporateOrderView(row.id) };
}

/** Console-clarity sweep: an INVOICED row whose order lapsed through the
 * standing TTL sweep is marked VOID (the seats were already returned
 * honestly by that sweep — this only names the state on the invoice). */
export function sweepCorporateInvoiceStatuses(): number {
  const res = db.run(
    "UPDATE corporate_orders SET status = 'VOID', cancelled_at = ? WHERE status = 'INVOICED' AND order_id IN (SELECT id FROM orders WHERE state IN ('EXPIRED','REVERSED'))",
    [now()],
  );
  return res.changes;
}

export function corporateMetrics() {
  const agg = db.query(
    `SELECT
       COUNT(*) AS invoices,
       COALESCE(SUM(qty), 0) AS seats,
       COALESCE(SUM(CASE WHEN status IN ('INVOICED','SETTLED') THEN amount_minor ELSE 0 END), 0) AS invoiced_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN amount_minor ELSE 0 END), 0) AS settled_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' THEN amount_minor ELSE 0 END), 0) AS outstanding_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN qty ELSE 0 END), 0) AS seats_settled,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN 1 ELSE 0 END), 0) AS settled_count,
       COALESCE(SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END), 0) AS cancelled_count
     FROM corporate_orders`,
  ).get() as any;
  const clients = db.query("SELECT COUNT(*) AS n FROM clients").get() as { n: number };
  return { clients: clients.n, ...agg };
}
