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
import { claimSeats, releaseSeats } from "./seats";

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
  // LR03 §3/§5: never hand the code hash or raw epoch to ANY reader (staff
  // included) — the boolean + a readable expiry are the whole surface
  const { portal_code_hash, portal_code_expires, ...safe } = c;
  const stats = db.query(
    `SELECT
       COUNT(*) AS invoices,
       COALESCE(SUM(CASE WHEN status IN ('INVOICED','SETTLED') THEN amount_minor ELSE 0 END), 0) AS invoiced_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN amount_minor ELSE 0 END), 0) AS settled_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' THEN amount_minor ELSE 0 END), 0) AS outstanding_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN qty ELSE 0 END), 0) AS seats_settled,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' AND due_date < ? THEN amount_minor ELSE 0 END), 0) AS overdue_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' AND due_date < ? THEN 1 ELSE 0 END), 0) AS overdue_count
     FROM corporate_orders WHERE client_id = ?`,
  ).get(now(), now(), id) as any;
  return { ...safe, has_code: !!portal_code_hash, code_expires_at: portal_code_expires ? new Date(portal_code_expires).toISOString() : null, stats };
}

export function listClients() {
  const rows = db.query("SELECT id FROM clients ORDER BY created_at DESC").all() as { id: string }[];
  return { clients: rows.map((r) => clientView(r.id)).filter(Boolean) };
}

/* ---------------- corporate invoice orders ---------------- */

// exported for portal.ts (v2.11 — R8 branded client portals): the scoped
// portal detail view REUSES this exact projection (quote parsing, claim URL
// and all) rather than duplicating it — the one-word export is the whole change.
export function corporateOrderView(id: string) {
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
  let quote: { lines: { label: string; amount: number }[]; total: number } | null = null;
  try {
    quote = row.quote_json ? JSON.parse(row.quote_json) : null;
  } catch {
    quote = null;
  }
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
    quote,
  };
}

export function listCorporateOrders(limit = 60, clientId?: string) {
  const rows = clientId
    ? db.query("SELECT id FROM corporate_orders WHERE client_id = ? ORDER BY created_at DESC LIMIT ?").all(String(clientId), Math.min(200, Math.floor(limit))) as { id: string }[]
    : db.query("SELECT id FROM corporate_orders ORDER BY created_at DESC LIMIT ?").all(Math.min(200, Math.floor(limit))) as { id: string }[];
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
    // v2.7 (floor row 8): a corporate hold on a seated tier claims best-available
    // seats in the same transaction — the invoice's rights carry real seats
    const claimed = claimSeats({ tierId: tier.id, qty, ref: holdId }).claimed;
    db.run("INSERT INTO corporate_orders (id, order_id, client_id, event_id, tier_id, qty, invoice_number, po_number, terms_days, due_date, amount_minor, ccy, status, quote_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'INVOICED',?,?,?)",
      [corpId, orderId, client.id, event.id, tier.id, qty, invoiceNumber,
       params.po_number ? String(params.po_number).trim().slice(0, 60) : null,
       terms, new Date(dueMs).toISOString(), q.total, q.ccy, JSON.stringify({ lines: q.lines, total: q.total, ccy: q.ccy, market: q.market }), user.id, now()]);
    appendEvent({ kind: "hold_placed", hold_id: holdId, order_id: orderId, seats: claimed.length ? claimed : Array.from({ length: qty }, (_, i) => `${tier.id}#${i + 1}`), expires_at: holdExpires });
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
      releaseSeats(hold.id); // v2.7 (row 8): the claimed seats return to FREE with the counter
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
       COALESCE(SUM(CASE WHEN status = 'INVOICED' AND due_date < ? THEN amount_minor ELSE 0 END), 0) AS overdue_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' AND due_date < ? THEN 1 ELSE 0 END), 0) AS overdue_count,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' THEN 1 ELSE 0 END), 0) AS open_count,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN qty ELSE 0 END), 0) AS seats_settled,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN 1 ELSE 0 END), 0) AS settled_count,
       COALESCE(SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END), 0) AS cancelled_count
     FROM corporate_orders`,
  ).get(now(), now()) as any;
  const clients = db.query("SELECT COUNT(*) AS n FROM clients").get() as { n: number };
  const prospects = db.query("SELECT COUNT(*) AS n FROM clients WHERE status = 'PROSPECT'").get() as { n: number };
  const notes = db.query("SELECT COUNT(*) AS n FROM client_notes").get() as { n: number };
  return { clients: clients.n, prospects: prospects.n, notes: notes.n, ...agg };
}

/* ---------------- relationship notes + lifecycle (v2.4) ---------------- */

export function clientNotes(clientId: string) {
  return {
    notes: db.query("SELECT id, author_name, body, created_at FROM client_notes WHERE client_id = ? ORDER BY created_at DESC LIMIT 100").all(String(clientId ?? "")) as { id: string; author_name: string; body: string; created_at: string }[],
  };
}

export function addClientNote(
  user: AuthUser,
  params: { client_id: string; body: string },
) {
  const client = db.query("SELECT id FROM clients WHERE id = ?").get(String(params.client_id ?? "")) as { id: string } | undefined;
  if (!client) return fail("CLIENT_NOT_FOUND", "client not found", 404);
  const body = String(params.body ?? "").trim().slice(0, 2000);
  if (!body) return fail("BAD_NOTE", "note body is required", 422);
  const id = `cn_${randomBytes(5).toString("hex")}`;
  db.run("INSERT INTO client_notes (id, client_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?,?)",
    [id, client.id, user.id, user.name || user.email || "staff", body, now()]);
  return { ok: true as const, ...clientNotes(client.id) };
}

export function setClientStatus(
  user: AuthUser,
  params: { client_id: string; status: string },
) {
  const client = db.query("SELECT * FROM clients WHERE id = ?").get(String(params.client_id ?? "")) as any;
  if (!client) return fail("CLIENT_NOT_FOUND", "client not found", 404);
  const status = String(params.status ?? "");
  if (!['ACTIVE', 'PROSPECT'].includes(status)) return fail("BAD_STATUS", "status must be ACTIVE or PROSPECT", 422);
  if (client.status === status) return fail("NO_CHANGE", `client is already ${status}`, 409);
  db.run("UPDATE clients SET status = ? WHERE id = ?", [status, client.id]);
  console.log(`[corporate] client '${client.name}' ${client.status} -> ${status} (by ${user.email})`);
  return { ok: true as const, client: clientView(client.id) };
}

/** The client 360 aggregate for the console drawer: profile + stats + their
 * invoices + the relationship notes — one read, staff-gated. */
export function clientDetail(clientId: string) {
  const client = clientView(String(clientId ?? ""));
  if (!client) return null;
  return {
    client,
    orders: (listCorporateOrders(200, client.id) as { orders: unknown[] }).orders,
    ...clientNotes(client.id),
  };
}

/* ---------------- demo fixture (idempotent, fresh-boot only) ---------------- */

/** A starter book of corporate clients + invoices in every AR state so the
 * console has something honest to show on a fresh boot. EVERY row goes
 * through the REAL paths (createClient → createCorporateOrder → settle /
 * cancel / addClientNote) so the ledger, holds, passes, claims and recon
 * rows are exactly what production traffic produces. ONE fixture liberty,
 * documented: the overdue row's corporate_orders.due_date/created_at are
 * backdated so the AR aging surface is demonstrable — its hold keeps the
 * REAL clock and the standing TTL sweep owns the actual seat release; the
 * ledger is never touched. */
export function ensureCorporateDemoData() {
  const existing = db.query("SELECT COUNT(*) AS n FROM clients").get() as { n: number };
  if (existing.n > 0) return;
  const admin = db.query("SELECT id, email, name, role FROM users WHERE id = 'u_admin'").get() as AuthUser | undefined;
  if (!admin) return; // RBAC cast not seeded yet — next boot picks it up
  const staff = db.query("SELECT id, email, name, role FROM users WHERE id = 'u_staff'").get() as AuthUser | undefined;

  // one ZW + one ZA live tier with room for the demo blocks (earliest first)
  const pick = (market: string) =>
    db.query(
      `SELECT e.slug, t.id AS tier_id FROM events e JOIN tiers t ON t.event_id = e.id
       WHERE e.status != 'DRILL' AND e.market = ? AND t.remaining >= 60
       ORDER BY e.starts_at ASC LIMIT 1`,
    ).get(market) as { slug: string; tier_id: string } | undefined;
  const zw = pick("ZW");
  if (!zw) return; // no live ZW inventory — skip (the console still works empty)
  // za falls back to the (now-guarded, non-null) ZW pick — the pure SELECT
  // moving after the guard only skips it on the already-returning path
  const za = pick("ZA") ?? zw;

  const mk = (name: string, contact: string, email: string, phone: string, market: string, segment: string, am: string) => {
    const res = createClient(admin, { name, contact_name: contact, contact_email: email, contact_phone: phone, market, segment, account_manager: am });
    if (!res.ok) throw new Error(`corporate demo seed: client ${name} — ${res.message}`);
    return res.client!.id as string;
  };

  const kudzi = mk("Kudzi Logistics Group", "Tendai Moyo", "tendai@kudzilogistics.co.zw", "+263 77 210 4455", "ZW", "CORPORATE", "Farai Chirwa");
  const eagle = mk("Eagle Academy Harare", "Chipo Dube", "accounts@eagleacademy.ac.zw", "+263 71 664 8820", "ZW", "SCHOOL", "Rutendo Moyo");
  const grace = mk("Grace Cathedral Ministries", "Blessing Ngwenya", "office@gracecathedral.org.zw", "+263 78 330 7712", "ZW", "FAITH", "Farai Chirwa");
  const cape = mk("Cape Tech Summit (Pty) Ltd", "Anika van Wyk", "finance@capetechsummit.co.za", "+27 82 551 9034", "ZA", "CORPORATE", "Sipho Dlamini");

  const invoice = (clientId: string, slug: string, tierId: string, qty: number, terms: number, po?: string) => {
    const res = createCorporateOrder(admin, { client_id: clientId, slug, tier_id: tierId, qty, terms_days: terms, po_number: po });
    if (!res.ok) throw new Error(`corporate demo seed: invoice for ${clientId} — ${res.message}`);
    return res.order!;
  };

  // 1. settled through the real wall (capture + splits + passes + claim)
  const settled = invoice(kudzi, zw.slug, zw.tier_id, 10, 14, "PO-2027-014");
  settleCorporateInvoice(admin, settled.id, { bank_reference: "EFT-882133-HBZ-CONFIRMED" });
  // 2. open + OVERDUE (the fixture backdate — see the doc comment above)
  const overdue = invoice(eagle, zw.slug, zw.tier_id, 12, 7, "EAG-EDU-221");
  db.run(
    "UPDATE corporate_orders SET created_at = ?, due_date = ? WHERE id = ?",
    [new Date(Date.now() - 26 * 24 * 3600 * 1000).toISOString(), new Date(Date.now() - 12 * 24 * 3600 * 1000).toISOString(), overdue.id],
  );
  // 3. open, current, longer terms
  invoice(cape, za.slug, za.tier_id, 20, 30, "CTS-INV-0088");
  // 4. cancelled — seats returned with a recorded reason
  const cancelled = invoice(grace, zw.slug, zw.tier_id, 8, 7);
  cancelCorporateInvoice(admin, cancelled.id, { reason: "conference weekend moved — rebooking at the new date" });

  if (staff) {
    void addClientNote(staff, { client_id: kudzi, body: "Renewal conversation for the Africa Day concert block — they want 20 seats + 2 comps for VIP guests." });
    void addClientNote(admin, { client_id: kudzi, body: "EFT-882133 settled INV-2026-0001. Payment discipline good — approve NET-30 terms going forward." });
    void addClientNote(staff, { client_id: eagle, body: "School term billing cycle: bursar only processes EFTs on the 5th. Chase before month-end." });
  }
  console.log("[corporate] demo book seeded: 4 clients · settled + overdue + open + cancelled invoices (all through the real paths)");
}
