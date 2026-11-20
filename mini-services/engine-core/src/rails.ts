/**
 * Payment rails — mirrors platform/adapters crate (master plan view 11).
 * Four rails behind one PaymentRail contract; sandbox transports simulate
 * approve / decline / delayed EcoCash confirmation / duplicate replay /
 * PSP timeout. Webhook verification per-rail: signature + dedup by provider
 * event id + immutable receipt.
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";
import { quote, RAILS, type Market, type RailId } from "./pricing";
import { appendEvent } from "./ledger";
import { issueRights } from "./pass";

const RAIL_SECRETS: Record<string, string> = {
  paynow: "sandbox-paynow-secret",
  paystack: "sk_test_sandbox",
  stripe: "whsec_sandbox",
  paypal: "pp-sandbox-secret",
  ozow: "sandbox-ozow-secret", // Ozow rides the Paystack adapter in production
};

const hmac = (alg: "sha256" | "sha512", key: string, data: string) =>
  createHmac(alg, key).update(data).digest("hex");

export interface SignedWebhook {
  headers: Record<string, string>;
  body: string;
}

/** Build a SIGNED provider webhook (the sandbox "PSP side"). */
export function signWebhook(rail: RailId, providerEventId: string, providerTxnId: string, kind: "succeeded" | "failed"): SignedWebhook {
  let body: string;
  let headers: Record<string, string> = {};
  switch (rail) {
    case "paynow": {
      body = JSON.stringify({ reference: providerEventId, provider_txn_id: providerTxnId, status: kind === "succeeded" ? "paid" : "failed" });
      const guid = "sandbox-guid";
      headers = {
        "x-paynow-guid": guid,
        "x-paynow-signature": hmac("sha512", RAIL_SECRETS.paynow, `int-sandbox|${guid}|${body}`),
      };
      break;
    }
    case "paystack":
    case "ozow": {
      // Ozow EFT lands through the Paystack adapter (R2: one API)
      body = JSON.stringify({ event: kind === "succeeded" ? "charge.success" : "charge.failed", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, reference: providerTxnId, status: kind === "succeeded" ? "success" : "failed" } });
      headers = { "x-paystack-signature": hmac("sha512", RAIL_SECRETS.paystack, body) };
      break;
    }
    case "stripe": {
      const t = Math.floor(Date.now() / 1000);
      body = JSON.stringify({ id: providerEventId, type: kind === "succeeded" ? "payment_intent.succeeded" : "payment_intent.payment_failed", data: { object: { id: providerTxnId } } });
      headers = { "stripe-signature": `t=${t},v1=${hmac("sha256", RAIL_SECRETS.stripe, `${t}.${body}`)}` };
      break;
    }
    case "paypal": {
      body = JSON.stringify({ id: `WH-${providerEventId}`, event_type: kind === "succeeded" ? "PAYMENT.CAPTURE.COMPLETED" : "PAYMENT.CAPTURE.DENIED", resource: { id: providerTxnId } });
      headers = {
        "paypal-transmission-id": providerEventId,
        "x-paypal-signature": hmac("sha256", RAIL_SECRETS.paypal, `${providerEventId}|${body}`),
      };
      break;
    }
  }
  return { headers, body };
}

export type VerifyResult =
  | { ok: true; provider_event_id: string; kind: "succeeded" | "failed"; payment_ref: string; receipt_hash: string; deduped: boolean }
  | { ok: false; error: string };

/** Verify webhook authenticity per rail; dedup by provider event id;
 * store the immutable receipt (view 11 CONFIRM). */
export function verifyWebhook(rail: RailId, headers: Record<string, string>, rawBody: string): VerifyResult {
  const get = (name: string) => Object.entries(headers).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
  const storeReceipt = (providerEventId: string, receiptHash: string): boolean => {
    try {
      db.run("INSERT INTO webhook_receipts (rail, provider_event_id, receipt_hash, received_at) VALUES (?,?,?,?)", [rail, providerEventId, receiptHash, now()]);
      return true;
    } catch {
      db.run("UPDATE rails_state SET deduped_webhooks = deduped_webhooks + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
      return false;
    }
  };

  let providerEventId: string;
  let kind: "succeeded" | "failed";
  let paymentRef: string;

  switch (rail) {
    case "paynow": {
      const guid = get("x-paynow-guid") ?? "";
      const signature = get("x-paynow-signature") ?? "";
      const expected = hmac("sha512", RAIL_SECRETS.paynow, `int-sandbox|${guid}|${rawBody}`);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = payload.reference;
      paymentRef = payload.provider_txn_id;
      kind = payload.status === "paid" ? "succeeded" : "failed";
      break;
    }
    case "paystack":
    case "ozow": {
      const signature = get("x-paystack-signature") ?? "";
      const expected = hmac("sha512", RAIL_SECRETS.paystack, rawBody);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = String(payload.data.id);
      paymentRef = payload.data.reference;
      kind = payload.event === "charge.success" ? "succeeded" : "failed";
      break;
    }
    case "stripe": {
      const sigHeader = get("stripe-signature") ?? "";
      const match = /t=(\d+),v1=([0-9a-f]+)/.exec(sigHeader);
      if (!match) return { ok: false, error: "malformed stripe-signature" };
      const [, t, v1] = match;
      if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > 300) return { ok: false, error: "timestamp outside 300s tolerance" };
      const expected = hmac("sha256", RAIL_SECRETS.stripe, `${t}.${rawBody}`);
      if (v1 !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = payload.id;
      paymentRef = payload.data.object.id;
      kind = payload.type === "payment_intent.succeeded" ? "succeeded" : "failed";
      break;
    }
    case "paypal": {
      const transmissionId = get("paypal-transmission-id") ?? "";
      const signature = get("x-paypal-signature") ?? "";
      const expected = hmac("sha256", RAIL_SECRETS.paypal, `${transmissionId}|${rawBody}`);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = transmissionId;
      paymentRef = payload.resource.id;
      kind = payload.event_type === "PAYMENT.CAPTURE.COMPLETED" ? "succeeded" : "failed";
      break;
    }
  }

  const receiptHash = hmac("sha256", RAIL_SECRETS[rail], rawBody);
  const stored = storeReceipt(providerEventId, receiptHash);
  return { ok: true, provider_event_id: providerEventId, kind, payment_ref: paymentRef, receipt_hash: receiptHash, deduped: !stored };
}

/** Create a payment intent (view 11 ACCEPT): idempotency key mandatory, one
 * live intent per order. */
export function createIntent(orderId: string, rail: RailId, amountMinor: number, ccy: string): { intent_id: string; provider_txn_id: string; idem_key: string } {
  const idemKey = `idem:${orderId}:${rail}`;
  const existing = db.query("SELECT * FROM intents WHERE idem_key = ?").get(idemKey) as { id: string; provider_txn_id: string; state: string } | undefined;
  if (existing) return { intent_id: existing.id, provider_txn_id: existing.provider_txn_id, idem_key: idemKey };

  const digest = hmac("sha256", RAIL_SECRETS[rail], idemKey);
  const providerTxnId = `${RAILS[rail].id.toUpperCase()}-${digest.slice(0, 12).toUpperCase()}`;
  const intentId = `pi_${digest.slice(12, 24)}`;
  db.run(
    "INSERT INTO intents (id, order_id, rail, idem_key, provider_txn_id, amount_minor, ccy, state, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    [intentId, orderId, rail, idemKey, providerTxnId, amountMinor, ccy, "LIVE", now()],
  );
  db.run("UPDATE rails_state SET intents = intents + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
  return { intent_id: intentId, provider_txn_id: providerTxnId, idem_key: idemKey };
}

export interface SandboxOutcome {
  scenario: "approve" | "decline" | "delayed" | "duplicate" | "timeout";
  message: string;
}

/** Simulate the PSP side: produce the signed webhook(s) the engine must
 * verify. `duplicate` fires the same event twice to prove dedup (view 14 S4:
 * "replayed callback yields exactly one ledger entry"); `delayed` models
 * EcoCash-style confirmation inside PAYMENT_PENDING TTL. */
export function sandboxPay(rail: RailId, intent: { id: string; provider_txn_id: string; order_id: string }, outcome: "approve" | "decline" | "delayed" | "duplicate"): SandboxOutcome {
  const providerEventId =
    rail === "paystack" || rail === "ozow"
      ? String(4100 + Math.floor(Math.random() * 90000))
      : `${rail}-evt-${randomBytes(4).toString("hex")}`;

  const fire = (kind: "succeeded" | "failed") => {
    const signed = signWebhook(rail, providerEventId, intent.provider_txn_id, kind);
    return handleWebhookInternal(rail, signed.headers, signed.body);
  };

  switch (outcome) {
    case "approve":
      fire("succeeded");
      return { scenario: "approve", message: "Webhook delivered and verified — ledger committed atomically." };
    case "decline":
      fire("failed");
      return { scenario: "decline", message: "Decline webhook verified — order returned to HELD if the hold is alive." };
    case "delayed": {
      // EcoCash-style delayed mobile-money confirmation (view 11): the
      // webhook lands ~6s later while the order waits in PAYMENT_PENDING.
      setTimeout(() => {
        fire("succeeded");
      }, 6000);
      return { scenario: "delayed", message: "Mobile money confirmation pending — signed webhook lands in ~6s inside the PAYMENT_PENDING TTL." };
    }
    case "duplicate": {
      const first = fire("succeeded");
      const second = fire("succeeded"); // same provider event id — must dedup
      return {
        scenario: "duplicate",
        message: `Webhook fired twice with the same provider event id — first landing ${first.deduped ? "DEDUPED (unexpected)" : "stored + committed"}, replay ${second.deduped ? "deduped → exactly one ledger entry" : "stored (unexpected)"}.`,
      };
    }
  }
}

/** The webhook processing core — also the entry the HTTP endpoint calls.
 * Verifies signature, dedups, and commits the ledger atomically. */
export function handleWebhookInternal(rail: RailId, headers: Record<string, string>, body: string): { received: boolean; deduped: boolean; error?: string } {
  const verified = verifyWebhook(rail, headers, body);
  if (!verified.ok) return { received: false, deduped: false, error: verified.error };
  if (verified.deduped) return { received: true, deduped: true };

  if (verified.kind === "failed") {
    applyDecline(rail, verified.payment_ref);
    return { received: true, deduped: false };
  }
  applyCapture(rail, verified.payment_ref, verified.provider_event_id, verified.receipt_hash);
  return { received: true, deduped: false };
}

/** CONFIRM → atomic commit: PaymentCaptured + FeesAndSplitsAccrued +
 * OrderCommitted + PAID/ISSUED + pass issuance, in one SQLite transaction. */
function applyCapture(rail: RailId, providerTxnId: string, providerEventId: string, receiptHash: string) {
  const intent = db.query("SELECT * FROM intents WHERE provider_txn_id = ? AND state = 'LIVE'").get(providerTxnId) as
    | { id: string; order_id: string; rail: string; amount_minor: number; ccy: string }
    | undefined;
  if (!intent) return; // unknown/late webhook — receipt already stored

  const order = db.query("SELECT * FROM orders WHERE id = ?").get(intent.order_id) as
    | { id: string; event_id: string; tier_id: string; qty: number; state: string; fan_user_id: string; correlation_id: string; device_token: string; total_minor: number; quote_json: string }
    | undefined;
  if (!order) return;
  // duplicate commit guard (view 12 CONTROL: no duplicate capture)
  if (order.state === "PAID_ISSUED" || order.state === "REVERSED") return;

  const event = db.query("SELECT * FROM events WHERE id = ?").get(order.event_id) as {
    id: string; market: Market; artist_share_bps: number; venue_share_bps: number; currency: string;
  };
  const pricingQuote = JSON.parse(order.quote_json) as ReturnType<typeof quote>;

  const paymentId = `pay_${randomBytes(8).toString("hex")}`;
  const tx = db.transaction(() => {
    // 1. capture
    appendEvent({ kind: "payment_captured", payment_id: paymentId, intent_id: intent.id, provider_txn_id: providerTxnId, rail, amount: intent.amount_minor, ccy: intent.ccy, webhook_receipt_hash: receiptHash });
    // 2. allocate splits
    const face = pricingQuote.face;
    const client_fee = pricingQuote.client_fee;
    const payments_margin = pricingQuote.payments_margin;
    const fan_fee = pricingQuote.fan_fee;
    // the PSP's own fee (rail cost) rides the fan payment line — owed back to the rail
    const rail_fee = pricingQuote.payment_line - payments_margin;
    const artist_royalty = Math.floor((face * event.artist_share_bps + 5000) / 10000);
    const venue_fee = Math.floor((face * event.venue_share_bps + 5000) / 10000);
    const wht = Math.floor((artist_royalty * 1000 + 5000) / 10000); // est. 10% on artist royalty
    const vat = pricingQuote.vat;
    appendEvent({ kind: "fees_and_splits_accrued", payment_id: paymentId, gross: intent.amount_minor, fan_fee, client_fee, payments_margin, rail_fee, artist_royalty, venue_fee, wht, vat });
    // 3. order committed — inventory moves held → issued
    appendEvent({ kind: "order_committed", order_id: order.id, event_id: order.event_id, fan_id: order.fan_user_id, lines: Array.from({ length: order.qty }, () => order.tier_id), correlation_id: order.correlation_id });
    // 4. state transitions
    db.run("UPDATE intents SET state = 'CAPTURED' WHERE id = ?", [intent.id]);
    const hold = db.query("SELECT id FROM holds WHERE order_id = ? AND state = 'ACTIVE'").get(order.id) as { id: string } | undefined;
    if (hold) db.run("UPDATE holds SET state = 'CONSUMED' WHERE id = ?", [hold.id]);
    db.run("UPDATE orders SET state = 'PAID_ISSUED', updated_at = ? WHERE id = ?", [now(), order.id]);
    // 5. passes issued
    const fanName = (db.query("SELECT name FROM users WHERE id = ?").get(order.fan_user_id) as { name: string } | undefined)?.name ?? "Ticket holder";
    issueRights(order.id, order.event_id, order.tier_id, order.qty, fanName);
    // 6. PSP report + bank statement rows for three-way recon
    const railFee = intent.amount_minor - (face + fan_fee + payments_margin + vat); // payment line incl. rail cost
    const pspFee = Math.max(0, railFee - payments_margin);
    db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy) VALUES (?,?,?,?,?,?,?)", [rail, now().slice(0, 10), providerTxnId, intent.amount_minor, pspFee, intent.amount_minor - pspFee, intent.ccy]);
    db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy) VALUES (?,?,?,?)", [rail, now().slice(0, 10), intent.amount_minor - pspFee, intent.ccy]);
    db.run("UPDATE rails_state SET captures = captures + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
  });
  try {
    tx();
  } catch (err) {
    console.error(`[webhook] capture failed for ${providerTxnId}:`, err);
  }
}

/** Decline path (view 12): PAYMENT_PENDING → HELD if hold alive, else EXPIRED. */
function applyDecline(rail: RailId, providerTxnId: string) {
  const intent = db.query("SELECT * FROM intents WHERE provider_txn_id = ? AND state = 'LIVE'").get(providerTxnId) as { id: string; order_id: string } | undefined;
  if (!intent) return;
  const order = db.query("SELECT id, state FROM orders WHERE id = ?").get(intent.order_id) as { id: string; state: string } | undefined;
  if (!order || order.state !== "PAYMENT_PENDING") return;
  db.run("UPDATE intents SET state = 'FAILED' WHERE id = ?", [intent.id]);
  const hold = db.query("SELECT id, state, expires_at FROM holds WHERE order_id = ?").get(order.id) as { state: string; expires_at: string } | undefined;
  const holdAlive = hold?.state === "ACTIVE" && new Date(hold.expires_at) > new Date();
  db.run("UPDATE orders SET state = ?, updated_at = ? WHERE id = ?", [holdAlive ? "HELD" : "EXPIRED", now(), order.id]);
}
