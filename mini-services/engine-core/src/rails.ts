/**
 * Payment rails — mirrors platform/adapters crate (master plan view 11).
 * Four rails behind one PaymentRail contract; sandbox transports simulate
 * approve / decline / delayed EcoCash confirmation / duplicate replay /
 * PSP timeout. Webhook verification per-rail: signature + dedup by provider
 * event id + immutable receipt. S5 adds the refund event types per rail
 * (Stripe charge.refunded · PayPal PAYMENT.CAPTURE.REFUNDED · Paynow
 * refunded-status · Paystack charge.refunded) and the refund core: platform,
 * external-PSP and late-money refunds all append compensating events and
 * money-out settlement rows — the journal stays the authority (view 10).
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";
import { quote, RAILS, WHT_BPS, type Market, type RailId } from "./pricing";
import { appendEvent, proRataLines } from "./ledger";
import { recordChargebackSignal } from "./fraud";
import { issueRights, revokeRight } from "./pass";
import { settleResaleCapture } from "./resale";
import { settleGroupShareCapture, shareById } from "./group";
import { commitPromoRedemption, refundPromoRedemption } from "./promo";
// Amendment 01 (founder sign-off pending): outbound partner events — fired
// from the ONE verified-capture core so every channel (web, resale, group
// final share, corporate invoice) emits identically. partners.ts imports
// only db.ts — no cycle. Fire-and-forget: a partner webhook can never block
// or fail a capture (the .catch is the whole containment).
import { emitPartnerEvent } from "./partners";

const RAIL_SECRETS: Record<string, string> = {
  paynow: "sandbox-paynow-secret",
  paystack: "sk_test_sandbox",
  stripe: "whsec_sandbox",
  paypal: "pp-sandbox-secret",
  ozow: "sandbox-ozow-secret", // Ozow rides the Paystack adapter in production
  // P2-S3/S4/S5 sandbox walls (clean-room re-implementations of the rails'
  // public documented callback contracts — same class as the four above;
  // production signature posture rides the G3 countersignatures)
  mpesa: "sandbox-mpesa-secret", // Daraja STK callback wall (HMAC over raw body)
  flutterwave: "sandbox-flw-verif-hash", // Flutterwave's documented verif-hash header
  paystack_ng: "sk_test_sandbox_ng", // x-paystack-signature (SHA-512), the NG merchant secret
  momo: "sandbox-momo-secret", // MTN MoMo callback wall (HMAC over raw body)
  invoice: "sandbox-invoice-settle-secret", // corporate NET-terms settle attestation wall (amendment 02)
};

const hmac = (alg: "sha256" | "sha512", key: string, data: string) =>
  createHmac(alg, key).update(data).digest("hex");

export interface SignedWebhook {
  headers: Record<string, string>;
  body: string;
}

/** Refund facts a PSP refund webhook carries (per rail, S5). */
export interface RefundWebhookInfo {
  refund_ref: string; // the PSP's own refund reference (re_xxx / 1AB2… / WH-…)
  amount_minor: number;
}

/** Build a SIGNED provider webhook (the sandbox "PSP side").
 * kind="refunded" signs the rail's refund-settlement event — the money-out
 * confirmation the engine must verify, dedup and honor (S5). */
export function signWebhook(
  rail: RailId,
  providerEventId: string,
  providerTxnId: string,
  kind: "succeeded" | "failed" | "refunded",
  refund?: RefundWebhookInfo,
): SignedWebhook {
  let body: string;
  let headers: Record<string, string> = {};
  switch (rail) {
    case "paynow": {
      body = JSON.stringify(
        kind === "refunded"
          ? { reference: providerEventId, provider_txn_id: providerTxnId, status: "refunded", amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" }
          : { reference: providerEventId, provider_txn_id: providerTxnId, status: kind === "succeeded" ? "paid" : "failed" },
      );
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
      body = JSON.stringify(
        kind === "refunded"
          ? { event: "charge.refunded", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, reference: providerTxnId, amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" } }
          : { event: kind === "succeeded" ? "charge.success" : "charge.failed", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, reference: providerTxnId, status: kind === "succeeded" ? "success" : "failed" } },
      );
      headers = { "x-paystack-signature": hmac("sha512", RAIL_SECRETS.paystack, body) };
      break;
    }
    case "stripe": {
      const t = Math.floor(Date.now() / 1000);
      body = JSON.stringify(
        kind === "refunded"
          ? { id: providerEventId, type: "charge.refunded", data: { object: { id: providerTxnId, amount_refunded: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" } } }
          : { id: providerEventId, type: kind === "succeeded" ? "payment_intent.succeeded" : "payment_intent.payment_failed", data: { object: { id: providerTxnId } } },
      );
      headers = { "stripe-signature": `t=${t},v1=${hmac("sha256", RAIL_SECRETS.stripe, `${t}.${body}`)}` };
      break;
    }
    case "paypal": {
      body = JSON.stringify(
        kind === "refunded"
          ? { id: `WH-${providerEventId}`, event_type: "PAYMENT.CAPTURE.REFUNDED", resource: { id: providerTxnId, refund_id: refund?.refund_ref ?? "", amount: refund?.amount_minor ?? 0 } }
          : { id: `WH-${providerEventId}`, event_type: kind === "succeeded" ? "PAYMENT.CAPTURE.COMPLETED" : "PAYMENT.CAPTURE.DENIED", resource: { id: providerTxnId } },
      );
      headers = {
        "paypal-transmission-id": providerEventId,
        "x-paypal-signature": hmac("sha256", RAIL_SECRETS.paypal, `${providerEventId}|${body}`),
      };
      break;
    }
    // P2-S3: M-Pesa Daraja STK callback (KE) — result_code 0 is success;
    // the sandbox wall is an HMAC-SHA256 over the raw body
    case "mpesa": {
      body = JSON.stringify(
        kind === "refunded"
          ? { id: providerEventId, provider_txn_id: providerTxnId, refunded: true, amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" }
          : { id: providerEventId, provider_txn_id: providerTxnId, result_code: kind === "succeeded" ? 0 : 1032, result_desc: kind === "succeeded" ? "The service request is processed successfully." : "Request cancelled by user" },
      );
      headers = { "x-mpesa-signature": hmac("sha256", RAIL_SECRETS.mpesa, body) };
      break;
    }
    // P2-S4: Flutterwave webhook (NG) — documented verif-hash header (the
    // secret IS the header value, exactly as Flutterwave specifies)
    case "flutterwave": {
      body = JSON.stringify(
        kind === "refunded"
          ? { event: "refund.completed", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, tx_ref: providerTxnId, amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" } }
          : { event: kind === "succeeded" ? "charge.completed" : "charge.failed", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, tx_ref: providerTxnId, status: kind === "succeeded" ? "successful" : "failed" } },
      );
      headers = { "verif-hash": RAIL_SECRETS.flutterwave };
      break;
    }
    // P2-S4: Paystack NG — the documented x-paystack-signature (SHA-512 of
    // the raw body with the NG merchant secret), its own counter row
    case "paystack_ng": {
      body = JSON.stringify(
        kind === "refunded"
          ? { event: "charge.refunded", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, reference: providerTxnId, amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" } }
          : { event: kind === "succeeded" ? "charge.success" : "charge.failed", data: { id: Number(providerEventId.replace(/\D/g, "")) || Date.now() % 100000, reference: providerTxnId, status: kind === "succeeded" ? "success" : "failed" } },
      );
      headers = { "x-paystack-signature": hmac("sha512", RAIL_SECRETS.paystack_ng, body) };
      break;
    }
    // P2-S5: MTN MoMo callback (GH) — status-driven, HMAC wall over raw body
    case "momo": {
      body = JSON.stringify(
        kind === "refunded"
          ? { id: providerEventId, provider_txn_id: providerTxnId, status: "REFUNDED", amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" }
          : { id: providerEventId, provider_txn_id: providerTxnId, status: kind === "succeeded" ? "SUCCESSFUL" : "FAILED" },
      );
      headers = { "x-momo-signature": hmac("sha256", RAIL_SECRETS.momo, body) };
      break;
    }
    // Amendment 02: the corporate invoice settle webhook — the EFT/bank
    // confirmation an admin attests with a written bank reference. Same
    // wall discipline as every rail: HMAC-SHA256 over the raw body with the
    // invoice settlement secret (the sandbox stand-in for the bank advice).
    case "invoice": {
      body = JSON.stringify(
        kind === "refunded"
          ? { reference: providerEventId, provider_txn_id: providerTxnId, status: "refunded", amount: refund?.amount_minor ?? 0, refund_id: refund?.refund_ref ?? "" }
          : { reference: providerEventId, provider_txn_id: providerTxnId, status: kind === "succeeded" ? "paid" : "failed" },
      );
      headers = { "x-invoice-signature": hmac("sha256", RAIL_SECRETS.invoice, body) };
      break;
    }
  }
  return { headers, body };
}

export type VerifyResult =
  | { ok: true; provider_event_id: string; kind: "succeeded" | "failed" | "refunded"; payment_ref: string; receipt_hash: string; deduped: boolean; refund?: RefundWebhookInfo }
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
  let kind: "succeeded" | "failed" | "refunded";
  let paymentRef: string;
  let refundInfo: RefundWebhookInfo | undefined;

  switch (rail) {
    case "paynow": {
      const guid = get("x-paynow-guid") ?? "";
      const signature = get("x-paynow-signature") ?? "";
      const expected = hmac("sha512", RAIL_SECRETS.paynow, `int-sandbox|${guid}|${rawBody}`);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = payload.reference;
      paymentRef = payload.provider_txn_id;
      kind = payload.status === "paid" ? "succeeded" : payload.status === "refunded" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.refund_id ?? ""), amount_minor: Number(payload.amount ?? 0) };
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
      kind = payload.event === "charge.success" ? "succeeded" : payload.event === "charge.refunded" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.data.refund_id ?? ""), amount_minor: Number(payload.data.amount ?? 0) };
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
      kind = payload.type === "payment_intent.succeeded" ? "succeeded" : payload.type === "charge.refunded" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.data.object.refund_id ?? ""), amount_minor: Number(payload.data.object.amount_refunded ?? 0) };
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
      kind = payload.event_type === "PAYMENT.CAPTURE.COMPLETED" ? "succeeded" : payload.event_type === "PAYMENT.CAPTURE.REFUNDED" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.resource.refund_id ?? ""), amount_minor: Number(payload.resource.amount ?? 0) };
      break;
    }
    case "mpesa": {
      const signature = get("x-mpesa-signature") ?? "";
      const expected = hmac("sha256", RAIL_SECRETS.mpesa, rawBody);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = String(payload.id);
      paymentRef = String(payload.provider_txn_id);
      kind = payload.refunded === true ? "refunded" : Number(payload.result_code) === 0 ? "succeeded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.refund_id ?? ""), amount_minor: Number(payload.amount ?? 0) };
      break;
    }
    case "flutterwave": {
      const verifHash = get("verif-hash") ?? "";
      if (!verifHash || verifHash !== RAIL_SECRETS.flutterwave) return { ok: false, error: "verif-hash invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = String(payload.data.id);
      paymentRef = String(payload.data.tx_ref);
      kind = payload.event === "charge.completed" || payload.event === "refund.completed" ? (payload.event === "refund.completed" ? "refunded" : "succeeded") : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.data.refund_id ?? ""), amount_minor: Number(payload.data.amount ?? 0) };
      break;
    }
    case "paystack_ng": {
      const signature = get("x-paystack-signature") ?? "";
      const expected = hmac("sha512", RAIL_SECRETS.paystack_ng, rawBody);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = String(payload.data.id);
      paymentRef = payload.data.reference;
      kind = payload.event === "charge.success" ? "succeeded" : payload.event === "charge.refunded" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.data.refund_id ?? ""), amount_minor: Number(payload.data.amount ?? 0) };
      break;
    }
    case "momo": {
      const signature = get("x-momo-signature") ?? "";
      const expected = hmac("sha256", RAIL_SECRETS.momo, rawBody);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = String(payload.id);
      paymentRef = String(payload.provider_txn_id);
      kind = payload.status === "SUCCESSFUL" ? "succeeded" : payload.status === "REFUNDED" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.refund_id ?? ""), amount_minor: Number(payload.amount ?? 0) };
      break;
    }
    // Amendment 02: the invoice settle webhook — HMAC-SHA256 wall over the
    // raw body, the reference is the event id, the txn is the payment ref
    case "invoice": {
      const signature = get("x-invoice-signature") ?? "";
      const expected = hmac("sha256", RAIL_SECRETS.invoice, rawBody);
      if (signature !== expected) return { ok: false, error: "signature invalid" };
      const payload = JSON.parse(rawBody);
      providerEventId = String(payload.reference);
      paymentRef = String(payload.provider_txn_id);
      kind = payload.status === "paid" ? "succeeded" : payload.status === "refunded" ? "refunded" : "failed";
      if (kind === "refunded") refundInfo = { refund_ref: String(payload.refund_id ?? ""), amount_minor: Number(payload.amount ?? 0) };
      break;
    }
  }

  const receiptHash = hmac("sha256", RAIL_SECRETS[rail], rawBody);
  const stored = storeReceipt(providerEventId, receiptHash);
  return { ok: true, provider_event_id: providerEventId, kind, payment_ref: paymentRef, receipt_hash: receiptHash, deduped: !stored, ...(refundInfo ? { refund: refundInfo } : {}) };
}

/** Create a payment intent (view 11 ACCEPT): idempotency key mandatory, one
 * LIVE intent per order+rail. A LIVE intent is returned idempotently; a
 * FAILED/EXPIRED one is history — a same-rail retry (decline → HELD → pay
 * again) mints a FRESH provider transaction on the next attempt (S4: the
 * old idem-only dedup resurrected the dead intent and stranded the fan in
 * PAYMENT_PENDING on a transaction that could never capture). */
export function createIntent(orderId: string, rail: RailId, amountMinor: number, ccy: string): { intent_id: string; provider_txn_id: string; idem_key: string; attempt: number } {
  const idemKey = `idem:${orderId}:${rail}`;
  const live = db.query("SELECT * FROM intents WHERE idem_key = ? AND state = 'LIVE'").get(idemKey) as { id: string; provider_txn_id: string; attempt: number } | undefined;
  if (live) return { intent_id: live.id, provider_txn_id: live.provider_txn_id, idem_key: idemKey, attempt: live.attempt };

  const attempt = 1 + ((db.query("SELECT COUNT(*) AS c FROM intents WHERE order_id = ? AND rail = ?").get(orderId, rail) as { c: number }).c);
  const digest = hmac("sha256", RAIL_SECRETS[rail], `${idemKey}:${attempt}`);
  const providerTxnId = `${RAILS[rail].id.toUpperCase()}-${digest.slice(0, 12).toUpperCase()}`;
  const intentId = `pi_${digest.slice(12, 24)}`;
  db.run(
    "INSERT INTO intents (id, order_id, rail, idem_key, provider_txn_id, amount_minor, ccy, state, created_at, attempt) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [intentId, orderId, rail, idemKey, providerTxnId, amountMinor, ccy, "LIVE", now(), attempt],
  );
  db.run("UPDATE rails_state SET intents = intents + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
  return { intent_id: intentId, provider_txn_id: providerTxnId, idem_key: idemKey, attempt };
}

export interface SandboxOutcome {
  scenario: "approve" | "decline" | "delayed" | "duplicate" | "timeout";
  message: string;
}

/** Simulate the PSP side: produce the signed webhook(s) the engine must
 * verify. `duplicate` fires the same event twice to prove dedup (view 14 S4:
 * "replayed callback yields exactly one ledger entry"); `delayed` models
 * EcoCash-style confirmation inside PAYMENT_PENDING TTL. */
/** GA-scale fix (2026-11-22, found live by the GA month replay): the paystack
 * sandbox event id was drawn from a ~90k random namespace — at thousands of
 * captures the birthday paradox collides with existing webhook_receipts and
 * the (correct, by-contract) replay dedup swallows the capture: the fan
 * "pays", the order pins PAYMENT_PENDING, the hold blocks an admission slot
 * for the full TTL. The id is now monotonic inside a per-boot random base —
 * zero collisions within a boot, negligible across boots, still numeric
 * (paystack-shaped). */
const SBX_BASE = 4100 + Math.floor(Math.random() * 100_000_000);
let sbxSeq = 0;

export function sandboxPay(rail: RailId, intent: { id: string; provider_txn_id: string; order_id: string }, outcome: "approve" | "decline" | "delayed" | "duplicate"): SandboxOutcome {
  const providerEventId =
    rail === "paystack" || rail === "ozow" || rail === "paystack_ng" || rail === "flutterwave"
      ? String(SBX_BASE + ++sbxSeq)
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

/** What one verified webhook did to the order (S4: the harness and the ops
 * console assert on these — captured / declined / late_money_refunded /
 * already_settled / ignored; S5 adds the refund dispositions: refund_settled
 * = the rail confirmed a platform refund — stamped SETTLED, no second
 * money posting; refund_issued = an EXTERNAL PSP-side refund honored
 * end-to-end from the webhook alone). latency_ms is ENGINE-measured:
 * arrival at this handler → atomic commit (the commit IS the ISSUED moment). */
export interface WebhookOutcome {
  received: boolean;
  deduped: boolean;
  error?: string;
  outcome?: "captured" | "declined" | "late_money_refunded" | "already_settled" | "ignored" | "refund_settled" | "refund_issued";
  order_id?: string;
  order_state?: string;
  latency_ms?: number;
  late_money?: boolean;
  refund_id?: string;
  refund_amount?: number;
  refund_source?: RefundSource;
}

/** The webhook processing core — also the entry the HTTP endpoint calls.
 * Verifies signature (forged → rejected counter, no receipt, no side
 * effects), dedups by provider event id, and commits the ledger atomically.
 * The S4 clock (webhook→ISSUED) starts at entry. */
export function handleWebhookInternal(rail: RailId, headers: Record<string, string>, body: string): WebhookOutcome {
  const t0 = Date.now(); // webhook arrival — the S4 acceptance clock
  const verified = verifyWebhook(rail, headers, body);
  if (!verified.ok) {
    // forged/tampered signature: ops-visible counter, nothing else touches
    db.run("UPDATE rails_state SET rejected_webhooks = rejected_webhooks + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
    return { received: false, deduped: false, error: verified.error, outcome: "ignored" };
  }
  if (verified.deduped) return { received: true, deduped: true, outcome: "already_settled" };

  if (verified.kind === "refunded") {
    return { received: true, deduped: false, ...applyRefundWebhook(rail, verified, t0) };
  }
  if (verified.kind === "failed") {
    return { received: true, deduped: false, ...applyDecline(rail, verified.payment_ref) };
  }
  const captured = applyCapture(rail, verified.payment_ref, verified.provider_event_id, verified.receipt_hash, t0);
  // Amendment 01: the order.paid partner event — emitted ONLY on a verified
  // capture (never on declines, late-money auto-refunds or replays), for
  // every order kind (SALE · RESALE · GROUP final share · CORPORATE invoice).
  if (captured.outcome === "captured") {
    void emitPartnerEvent("order.paid", { order_id: captured.order_id, rail, provider_event_id: verified.provider_event_id, order_state: captured.order_state }).catch(() => {});
  }
  return { received: true, deduped: false, ...captured };
}

type CaptureResult = Pick<WebhookOutcome, "outcome" | "order_id" | "order_state" | "latency_ms" | "late_money">;

/** CONFIRM → atomic commit: PaymentCaptured + FeesAndSplitsAccrued +
 * OrderCommitted + PAID/ISSUED + pass issuance, in one SQLite transaction.
 *
 * S4 state discipline — the ONLY capture-legal order state is PAYMENT_PENDING:
 *  · PAYMENT_PENDING → normal capture (timing stamped, engine-measured).
 *  · EXPIRED → LATE MONEY: the confirmation landed after the 480s hold TTL
 *    reclaimed the seats (they may already be resold). The fan's money moved,
 *    so the capture is recorded honestly and AUTO-REFUNDED in the same
 *    transaction; the order goes REVERSED and ZERO rights are issued —
 *    double-issuing a reclaimed seat is the oversell of the payment domain.
 *  · anything else → no-op (defensive; the intent filter already requires LIVE). */
function applyCapture(rail: RailId, providerTxnId: string, providerEventId: string, receiptHash: string, t0: number): CaptureResult {
  const intent = db.query("SELECT * FROM intents WHERE provider_txn_id = ? AND state = 'LIVE'").get(providerTxnId) as
    | { id: string; order_id: string; rail: string; amount_minor: number; ccy: string }
    | undefined;
  if (!intent) return { outcome: "ignored" }; // unknown/late webhook — receipt already stored

  const order = db.query("SELECT * FROM orders WHERE id = ?").get(intent.order_id) as
    | { id: string; event_id: string; tier_id: string; qty: number; state: string; kind?: string; fan_user_id: string; correlation_id: string; device_token: string; total_minor: number; quote_json: string }
    | undefined;
  if (!order) return { outcome: "ignored" };
  // duplicate commit guard (view 12 CONTROL: no duplicate capture)
  if (order.state === "PAID_ISSUED" || order.state === "REVERSED")
    return { outcome: "already_settled", order_id: order.id, order_state: order.state };

  if (order.state === "EXPIRED") return lateMoneyRefund(rail, intent, order, providerEventId, receiptHash, t0);
  if (order.state !== "PAYMENT_PENDING") return { outcome: "ignored", order_id: order.id, order_state: order.state };

  // P2-S2: a resale order commits through the SAME webhook wall + atomic
  // transaction — only the settlement + issuance differ (resale_settled +
  // resale_reissued + the listing closes; the primary's inventory postings
  // and rights issuance do not apply). One money path, two inventory kinds.
  if (order.kind === "RESALE") return applyResaleCapture(rail, intent, order, providerEventId, receiptHash, t0);

  // P2-S7 (floor row 23): a group order commits SHARE BY SHARE through the
  // same wall — each payer's capture settles its own slice; the inventory
  // commit + issuance fire ONCE, at the LAST share (fail-closed until
  // complete). One money path, per-payer splits.
  if (order.kind === "GROUP") return applyGroupShareCapture(rail, intent, order, providerEventId, receiptHash, t0);

  const event = db.query("SELECT * FROM events WHERE id = ?").get(order.event_id) as {
    id: string; market: Market; artist_share_bps: number; venue_share_bps: number; currency: string;
  };
  const pricingQuote = JSON.parse(order.quote_json) as ReturnType<typeof quote>;

  const paymentId = `pay_${randomBytes(8).toString("hex")}`;
  let latencyMs = 0;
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
    const wht = Math.floor((artist_royalty * WHT_BPS + 5000) / 10000); // 10% withheld from artist (pinned rule, pricing.ts WHT_BPS)
    const vat = pricingQuote.vat;
    appendEvent({ kind: "fees_and_splits_accrued", payment_id: paymentId, gross: intent.amount_minor, fan_fee, client_fee, payments_margin, rail_fee, artist_royalty, venue_fee, wht, vat });
    // P2-S7 (floor row 54): a code's redemption commits WITH the money — one
    // atomic fact (promo_redeemed memo; PLATFORM-funded codes post the
    // make-whole through Promo.Funding here too)
    commitPromoRedemption(order.id, paymentId);
    // 3. order committed — inventory moves held → issued
    appendEvent({ kind: "order_committed", order_id: order.id, event_id: order.event_id, fan_id: order.fan_user_id, lines: Array.from({ length: order.qty }, () => order.tier_id), correlation_id: order.correlation_id });
    // 4. state transitions
    db.run("UPDATE intents SET state = 'CAPTURED' WHERE id = ?", [intent.id]);
    const hold = db.query("SELECT id FROM holds WHERE order_id = ? AND state = 'ACTIVE'").get(order.id) as { id: string } | undefined;
    if (hold) db.run("UPDATE holds SET state = 'CONSUMED' WHERE id = ?", [hold.id]);
    db.run("UPDATE orders SET state = 'PAID_ISSUED', updated_at = ? WHERE id = ?", [now(), order.id]);
    // 5. passes issued — a corporate order's rotating rights carry the
    // CLIENT's name (amendment 02), not the settling admin's
    let holderName = (db.query("SELECT name FROM users WHERE id = ?").get(order.fan_user_id) as { name: string } | undefined)?.name ?? "Ticket holder";
    if (order.kind === "CORPORATE") {
      const client = db
        .query("SELECT cl.name AS client_name, co.invoice_number FROM corporate_orders co JOIN clients cl ON cl.id = co.client_id WHERE co.order_id = ?")
        .get(order.id) as { client_name: string; invoice_number: string } | undefined;
      if (client) holderName = `${client.client_name} (guest · ${client.invoice_number})`;
    }
    issueRights(order.id, order.event_id, order.tier_id, order.qty, holderName);
    // 6. PSP report + bank statement rows for three-way recon
    const railFee = intent.amount_minor - (face + fan_fee + payments_margin + vat); // payment line incl. rail cost
    const pspFee = Math.max(0, railFee - payments_margin);
    db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy) VALUES (?,?,?,?,?,?,?)", [rail, now().slice(0, 10), providerTxnId, intent.amount_minor, pspFee, intent.amount_minor - pspFee, intent.ccy]);
    db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy) VALUES (?,?,?,?)", [rail, now().slice(0, 10), intent.amount_minor - pspFee, intent.ccy]);
    db.run("UPDATE rails_state SET captures = captures + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
    // 7. S4 timing: arrival → atomic commit (the commit IS the ISSUED moment)
    latencyMs = Date.now() - t0;
    db.run("UPDATE intents SET webhook_received_at = ?, captured_at = ?, capture_latency_ms = ? WHERE id = ?", [new Date(t0).toISOString(), now(), latencyMs, intent.id]);
  });
  try {
    tx();
  } catch (err) {
    console.error(`[webhook] capture failed for ${providerTxnId}:`, err);
    return { outcome: "ignored", order_id: order.id, order_state: order.state };
  }
  return { outcome: "captured", order_id: order.id, order_state: "PAID_ISSUED", latency_ms: latencyMs, late_money: false };
}

/** The resale capture commit (P2-S2): payment_captured → resale_settled →
 * resale_reissued, the listing closes SOLD, the buyer's order PAID_ISSUED —
 * all in ONE transaction behind the same signed-webhook wall. The primary
 * capture's inventory postings (order_committed) do not apply: the seat
 * was issued exactly once on the primary path; resale transfers the
 * CREDENTIAL, not a seat (the REA ontology — resale_reissued is the
 * commitment fact, memo-posted). */
function applyResaleCapture(
  rail: RailId,
  intent: { id: string; order_id: string; amount_minor: number; ccy: string },
  order: { id: string; quote_json: string },
  providerEventId: string,
  receiptHash: string,
  t0: number,
): CaptureResult {
  const listing = db.query("SELECT * FROM resale_listings WHERE buyer_order_id = ?").get(order.id) as
    | { id: string; state: string; ask_minor: number }
    | undefined;
  if (!listing) {
    console.error(`[webhook] resale capture with no listing for order ${order.id} — ignored`);
    return { outcome: "ignored", order_id: order.id };
  }
  if (listing.state !== "RESERVED") {
    // the listing slipped out from under this order (sweep raced the
    // webhook) — the money is real, the sale is not: late-money auto-refund
    return lateMoneyRefund(rail, intent, { id: order.id } as any, providerEventId, receiptHash, t0);
  }
  const pricingQuote = JSON.parse(order.quote_json) as ReturnType<typeof quote>;
  const paymentId = `pay_${randomBytes(8).toString("hex")}`;
  let latencyMs = 0;
  let settle: { seller_proceeds: number; resale_fee: number; rail_fee: number; psp_fee: number } | null = null;
  const tx = db.transaction(() => {
    appendEvent({ kind: "payment_captured", payment_id: paymentId, intent_id: intent.id, provider_txn_id: `rs-${intent.id}`, rail, amount: intent.amount_minor, ccy: intent.ccy, webhook_receipt_hash: receiptHash });
    settle = settleResaleCapture({ rail, paymentId, orderId: order.id, listingId: listing.id, pricingQuote });
    db.run("UPDATE intents SET state = 'CAPTURED' WHERE id = ?", [intent.id]);
    db.run("UPDATE orders SET state = 'PAID_ISSUED', updated_at = ? WHERE id = ?", [now(), order.id]);
    // settlement rows for the three-way recon — same convention as primary
    db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy) VALUES (?,?,?,?,?,?,?)",
      [rail, now().slice(0, 10), `rs-${intent.id}`, intent.amount_minor, settle.psp_fee, intent.amount_minor - settle.psp_fee, intent.ccy]);
    db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy) VALUES (?,?,?,?)", [rail, now().slice(0, 10), intent.amount_minor - settle.psp_fee, intent.ccy]);
    db.run("UPDATE rails_state SET captures = captures + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
    latencyMs = Date.now() - t0;
    db.run("UPDATE intents SET webhook_received_at = ?, captured_at = ?, capture_latency_ms = ? WHERE id = ?", [new Date(t0).toISOString(), now(), latencyMs, intent.id]);
  });
  try {
    tx();
  } catch (err) {
    console.error(`[webhook] resale capture failed for ${intent.id}:`, err);
    return { outcome: "ignored", order_id: order.id, order_state: "PAYMENT_PENDING" };
  }
  const s = settle!;
  console.log(`[webhook] resale ${paymentId} on ${order.id} — listing ${listing.id} SOLD · seller proceeds ${s.seller_proceeds} · reissued (chain +1)`);
  return { outcome: "captured", order_id: order.id, order_state: "PAID_ISSUED", latency_ms: latencyMs, late_money: false };
}

/** LATE MONEY (S4): verified success webhook that lands AFTER the hold TTL
 * reclaimed the seats (order EXPIRED). The money is real, the order is not —
 * capture + auto-refund in ONE transaction, order → REVERSED, and NO rights
 * are issued (order_committed and issuance are skipped entirely; the seats
 * may already belong to another fan). S5 depth: the auto-refund rides the
 * shared refund core — compensating reversal lines + the PSP REFUND row +
 * the bank money-out row (the "late-money refund-reversal rows" named in
 * the S4 report as this sprint's recon depth), so the rail's day settles at
 * net zero instead of S4's gross-symmetric capture-only convention. */
function lateMoneyRefund(
  rail: RailId,
  intent: { id: string; order_id: string; amount_minor: number; ccy: string },
  order: { id: string },
  _providerEventId: string,
  receiptHash: string,
  t0: number,
): CaptureResult {
  const paymentId = `pay_${randomBytes(8).toString("hex")}`;
  let latencyMs = 0;
  const tx = db.transaction(() => {
    appendEvent({ kind: "payment_captured", payment_id: paymentId, intent_id: intent.id, provider_txn_id: `late-${intent.id}`, rail, amount: intent.amount_minor, ccy: intent.ccy, webhook_receipt_hash: receiptHash, late_money: true });
    // the money-in settlement rows (gross lands gross-symmetric — fees 0:
    // the rail cost on a to-be-refunded capture is modeled at settlement,
    // not at capture) — S4's convention, now kind-tagged for refund-aware
    // recon; the refund core writes the matching money-OUT pair. RAW rail
    // (the convention note at the refund core).
    db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy, kind) VALUES (?,?,?,?,?,?,?,'CAPTURE')",
      [rail, now().slice(0, 10), `late-${intent.id}`, intent.amount_minor, 0, intent.amount_minor, intent.ccy]);
    db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy, kind) VALUES (?,?,?,?,'CAPTURE')",
      [rail, now().slice(0, 10), intent.amount_minor, intent.ccy]);
    const refund = refundInTx({
      payment_id: paymentId,
      reason: "late_money_auto_refund: confirmation landed after hold TTL — seats already reclaimed",
      source: "LATE_MONEY",
    });
    if (!refund.ok) throw new Error(`late-money auto-refund failed: ${refund.message}`);
    db.run("UPDATE intents SET state = 'CAPTURED', late_money = 1, webhook_received_at = ?, captured_at = ?, capture_latency_ms = ? WHERE id = ?", [new Date(t0).toISOString(), now(), (latencyMs = Date.now() - t0), intent.id]);
    db.run("UPDATE rails_state SET captures = captures + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
  });
  try {
    tx();
  } catch (err) {
    console.error(`[webhook] late-money refund failed for ${intent.id}:`, err);
    return { outcome: "ignored", order_id: order.id };
  }
  console.log(`[webhook] late money ${paymentId} on ${order.id} — captured ${intent.amount_minor} ${intent.ccy} and auto-refunded (hold TTL already reclaimed the seats; no rights issued)`);
  return { outcome: "late_money_refunded", order_id: order.id, order_state: "REVERSED", latency_ms: latencyMs, late_money: true };
}

/** The group share capture commit (P2-S7, floor row 23): payment_captured
 * → the share's fees_and_splits_accrued on its OWN frozen slice economics
 * → promo commit (once per order) → share CAPTURED → and at the LAST share
 * the single order_committed + one rotating-code right per payer +
 * PAID_ISSUED — all in ONE transaction behind the same signed-webhook
 * wall. A share that slipped out from under the order (window lapsed +
 * swept between intent and webhook) is LATE MONEY: capture honestly and
 * auto-refund — the seats were returned and may already be resold. */
function applyGroupShareCapture(
  rail: RailId,
  intent: { id: string; order_id: string; amount_minor: number; ccy: string; share_id?: string | null },
  order: { id: string; event_id: string; tier_id: string; qty: number; fan_user_id: string; correlation_id: string },
  providerEventId: string,
  receiptHash: string,
  t0: number,
): CaptureResult {
  const share = intent.share_id ? shareById(intent.share_id) : undefined;
  if (!share || share.order_id !== order.id || share.state !== "PAYING") {
    // the share slipped (window expiry raced the webhook, or an unknown
    // intent) — the money is real, the sale is not
    return lateMoneyRefund(rail, intent, { id: order.id } as any, providerEventId, receiptHash, t0);
  }
  const paymentId = `pay_${randomBytes(8).toString("hex")}`;
  let latencyMs = 0;
  let settle: { completed: boolean; psp_fee: number; make_whole_minor: number } | null = null;
  const tx = db.transaction(() => {
    appendEvent({ kind: "payment_captured", payment_id: paymentId, intent_id: intent.id, provider_txn_id: `gs-${intent.id}`, rail, amount: intent.amount_minor, ccy: intent.ccy, webhook_receipt_hash: receiptHash });
    settle = settleGroupShareCapture({ rail, paymentId, order: { id: order.id, event_id: order.event_id, tier_id: order.tier_id, qty: order.qty, fan_user_id: order.fan_user_id, correlation_id: order.correlation_id }, share });
    db.run("UPDATE intents SET state = 'CAPTURED' WHERE id = ?", [intent.id]);
    // settlement rows for the three-way recon — same convention as primary
    db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy) VALUES (?,?,?,?,?,?,?)",
      [rail, now().slice(0, 10), `gs-${intent.id}`, intent.amount_minor, settle.psp_fee, intent.amount_minor - settle.psp_fee, intent.ccy]);
    db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy) VALUES (?,?,?,?)", [rail, now().slice(0, 10), intent.amount_minor - settle.psp_fee, intent.ccy]);
    db.run("UPDATE rails_state SET captures = captures + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
    latencyMs = Date.now() - t0;
    db.run("UPDATE intents SET webhook_received_at = ?, captured_at = ?, capture_latency_ms = ? WHERE id = ?", [new Date(t0).toISOString(), now(), latencyMs, intent.id]);
  });
  try {
    tx();
  } catch (err) {
    console.error(`[webhook] group share capture failed for ${intent.id}:`, err);
    return { outcome: "ignored", order_id: order.id, order_state: "PAYMENT_PENDING" };
  }
  const s = settle!;
  if (s.completed) console.log(`[webhook] group ${order.id} COMPLETE — all shares captured, rights issued per payer`);
  return { outcome: "captured", order_id: order.id, order_state: s.completed ? "PAID_ISSUED" : "PAYMENT_PENDING", latency_ms: latencyMs, late_money: false };
}

/** Decline path (view 12): PAYMENT_PENDING → HELD if hold alive, else EXPIRED.
 * The intent is FAILED — a same-rail retry mints a fresh one (createIntent). */
function applyDecline(rail: RailId, providerTxnId: string): CaptureResult {
  const intent = db.query("SELECT * FROM intents WHERE provider_txn_id = ? AND state = 'LIVE'").get(providerTxnId) as { id: string; order_id: string; share_id?: string | null } | undefined;
  if (!intent) return { outcome: "ignored" };
  const order = db.query("SELECT id, state, kind FROM orders WHERE id = ?").get(intent.order_id) as { id: string; state: string; kind?: string } | undefined;
  if (!order || order.state !== "PAYMENT_PENDING") return { outcome: "ignored", order_id: order?.id, order_state: order?.state };
  db.run("UPDATE intents SET state = 'FAILED' WHERE id = ?", [intent.id]);
  db.run("UPDATE rails_state SET declines = declines + 1 WHERE rail = ?", [rail === "ozow" ? "paystack" : rail]);
  // P2-S7: a GROUP decline touches ONLY the payer's share — the order keeps
  // its state (other payers may be mid-flight), and the share returns to
  // PENDING so the payer retries on any rail (the S4 same-rail-fresh-intent
  // rule applies per share via the share-scoped idem key)
  if (order.kind === "GROUP") {
    const share = intent.share_id ? shareById(intent.share_id) : undefined;
    if (share) db.run("UPDATE group_shares SET state = 'PENDING', rail = NULL, intent_id = NULL, updated_at = ? WHERE id = ? AND state = 'PAYING'", [now(), share.id]);
    return { outcome: "declined", order_id: order.id, order_state: order.state };
  }
  const hold = db.query("SELECT id, state, expires_at FROM holds WHERE order_id = ?").get(order.id) as { state: string; expires_at: string } | undefined;
  const holdAlive = hold?.state === "ACTIVE" && new Date(hold.expires_at) > new Date();
  const nextState = holdAlive ? "HELD" : "EXPIRED";
  db.run("UPDATE orders SET state = ?, updated_at = ? WHERE id = ?", [nextState, now(), order.id]);
  return { outcome: "declined", order_id: order.id, order_state: nextState };
}

/* ---------------- S5: the refund core (platform · external-PSP · late-money) ---------------- */

export type RefundSource = "PLATFORM" | "EXTERNAL" | "LATE_MONEY";

export interface RefundRequest {
  payment_id: string;
  /** Default: refund the full remainder (Σ refunds ≤ captured enforced). */
  amount_minor?: number;
  reason: string;
  source: RefundSource;
  /** EXTERNAL: the provider refund event id (the signed webhook's proof). */
  provider_event_id?: string;
}

export type RefundResult =
  | { ok: true; refund_id: string; amount_minor: number; reversal_lines: { account: string; amount: number }[]; rights_revoked: number; order_id: string | null; order_state: string | null; settled: boolean }
  | { ok: false; error: "PAYMENT_NOT_FOUND" | "REFUND_EXCEEDED" | "INTERNAL"; message: string };

interface CapturedPayment {
  payment_id: string;
  amount: number;
  rail: string;
  ccy: string;
  order_id: string | null;
  qty: number;
  order_state: string | null;
  kind: string | null;
  share_id: string | null;
  promo_code: string | null;
}

function capturedPayment(paymentId: string): CapturedPayment | null {
  const row = db
    .query("SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.payment_id') = ?")
    .get(paymentId) as { payload_json: string } | undefined;
  if (!row) return null;
  const p = JSON.parse(row.payload_json) as { amount: number; rail: string; ccy: string; intent_id: string };
  const intent = db.query("SELECT order_id, share_id FROM intents WHERE id = ?").get(p.intent_id) as { order_id: string; share_id: string | null } | undefined;
  const order = intent
    ? (db.query("SELECT id, state, qty, kind, promo_code FROM orders WHERE id = ?").get(intent.order_id) as { id: string; state: string; qty: number; kind: string; promo_code: string | null } | undefined)
    : undefined;
  return {
    payment_id: paymentId, amount: p.amount, rail: p.rail, ccy: p.ccy,
    order_id: order?.id ?? null, qty: order?.qty ?? 0, order_state: order?.state ?? null,
    kind: order?.kind ?? null, share_id: intent?.share_id ?? null, promo_code: order?.promo_code ?? null,
  };
}

function refundedSoFar(paymentId: string): number {
  return (db
    .query("SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS s FROM ledger_events WHERE kind = 'refund_issued' AND json_extract(payload_json, '$.payment_id') = ?")
    .get(paymentId) as { s: number }).s;
}

// NOTE the settlement-row rail convention (S4's, unchanged): ledger
// payment_captured / refund_issued, psp_report and bank_statement all carry
// the RAW rail id (ozow stays ozow) so the three-way recon joins leg-to-leg;
// ONLY the rails_state counters fold ozow into paystack (it rides the
// Paystack adapter — R2: one API, one counter, but its settlement rows are
// its own).

/** The refund core — MUST run inside a caller-owned transaction (atomic with
 * whatever decided the refund: the admin endpoint, a verified webhook, or
 * the late-money capture). Appends, never edits (view 10):
 *  1. fees_and_splits_reversed — compensating lines, PRO-RATA TO THE CENT
 *     (largest remainder over the original posted credit lines; full refunds
 *     mirror the original exactly, including any platform dust)
 *  2. refund_issued — the money-out fact
 *  3. refunds projection row (EXTERNAL → SETTLED on arrival; PLATFORM /
 *     LATE_MONEY → ISSUED until the rail's signed refund webhook confirms)
 *  4. rights: floor(qty × amount / captured) ACTIVE rights revoked (full
 *     refund revokes all → order REVERSED; partial keeps PAID_ISSUED — a
 *     partially-refunded 2-ticket order still admits on its live ticket)
 *  5. PSP REFUND row + bank money-out row — the three-way recon legs
 *     (PSP returns gross, fees pinned 0; bank net negative). */
export function refundInTx(req: RefundRequest): RefundResult {
  const cap = capturedPayment(req.payment_id);
  if (!cap) return { ok: false, error: "PAYMENT_NOT_FOUND", message: `captured payment '${req.payment_id}' not found` };
  const already = refundedSoFar(req.payment_id);
  const remaining = cap.amount - already;
  const requested = req.amount_minor ?? remaining;
  if (requested <= 0 || requested > remaining) {
    return { ok: false, error: "REFUND_EXCEEDED", message: `Σ refunds ≤ captured: captured ${cap.amount}, already refunded ${already}, requested ${requested}` };
  }

  // pro-rata reversal over the ACTUAL posted credit lines (incl. dust).
  // LATE MONEY has no accrual by design (S4: capture skips the split — the
  // money goes straight back), so an empty reversal is CORRECT there: the
  // refund_issued postings balance on their own (Dr Escrow / Cr RailClearing)
  // and there is nothing allocated to compensate. Fail closed only when
  // credit lines EXIST and the largest-remainder sum misses the amount.
  const accrual = db
    .query("SELECT seq FROM ledger_events WHERE kind = 'fees_and_splits_accrued' AND json_extract(payload_json, '$.payment_id') = ?")
    .get(req.payment_id) as { seq: number } | undefined;
  // P2-S2: a resale payment's allocation is the resale_settled event — the
  // reversal lines mirror ITS credits (Platform.Revenue, Resale.SellerPayable,
  // RailClearing.Psp.Fee, VAT.Payable) pro-rata to the cent. Without this,
  // refunding a resale would debit Escrow with nothing to compensate and the
  // account would go negative (the invariant would catch it — this branch is
  // why it never has to).
  const resaleAccrual = accrual
    ? undefined
    : (db.query("SELECT seq FROM ledger_events WHERE kind = 'resale_settled' AND json_extract(payload_json, '$.payment_id') = ?").get(req.payment_id) as { seq: number } | undefined);
  const credits = accrual
    ? (db.query("SELECT account, cr FROM ledger_postings WHERE event_seq = ? AND cr > 0").all(accrual.seq) as { account: string; cr: number }[])
    : resaleAccrual
      ? (db.query("SELECT account, cr FROM ledger_postings WHERE event_seq = ? AND cr > 0").all(resaleAccrual.seq) as { account: string; cr: number }[])
      : [];
  const lines = credits.length > 0 ? proRataLines(credits, cap.amount, requested).filter((l) => l.amount > 0) : [];
  const reversalSum = lines.reduce((a, l) => a + l.amount, 0);
  if (credits.length > 0 && reversalSum !== requested) {
    // fail closed: money math must be exact (proRata guarantees it while the
    // accrual's credits sum to gross — the standing exactness invariant)
    throw new Error(`reversal sum ${reversalSum} ≠ refund ${requested} for ${req.payment_id}`);
  }

  const refundId = `ref_${randomBytes(6).toString("hex")}`;
  const ts = now();
  const partial = requested < cap.amount ? 1 : 0;
  let revoked = 0;
  let nextState: string | null = cap.order_state;

  if (lines.length > 0) {
    appendEvent({ kind: "fees_and_splits_reversed", refund_id: refundId, payment_id: req.payment_id, reason_code: req.source, lines });
  }
  appendEvent({ kind: "refund_issued", refund_id: refundId, payment_id: req.payment_id, rail: cap.rail, ccy: cap.ccy, amount: requested, reason: req.reason });
  const settled = req.source === "EXTERNAL";
  db.run(
    "INSERT INTO refunds (id, payment_id, order_id, rail, ccy, amount_minor, partial, reason, source, state, provider_event_id, reversal_exact, created_at, settled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    [refundId, req.payment_id, cap.order_id, cap.rail, cap.ccy, requested, partial, req.reason, req.source, settled ? "SETTLED" : "ISSUED", req.provider_event_id ?? null, 1, ts, settled ? ts : null],
  );
  if (cap.order_id) {
    // P2-S7 (floor row 23): a GROUP refund revokes exactly the refunded
    // SHARE's rights (the payer's own passes, via the share→right mapping) —
    // other payers' passes are untouched; the order REVERSES only when
    // EVERY share's money came back.
    if (cap.kind === "GROUP" && cap.share_id) {
      const shareRights = db
        .query(
          `SELECT ar.id FROM admission_rights ar JOIN group_share_rights gsr ON gsr.right_id = ar.id
           WHERE gsr.share_id = ? AND ar.status IN ('ACTIVE','CONSUMED') ORDER BY ar.issued_at, ar.id`,
        )
        .all(cap.share_id) as { id: string }[];
      const tickets = (db.query("SELECT tickets FROM group_shares WHERE id = ?").get(cap.share_id) as { tickets: number } | undefined)?.tickets ?? 1;
      const wantRevoke = Math.min(Math.floor((tickets * requested) / cap.amount), shareRights.length);
      for (let i = 0; i < wantRevoke; i++) {
        revokeRight(shareRights[i].id, `group share refunded (${req.source.toLowerCase()})`);
        revoked++;
      }
      if (requested === cap.amount) {
        db.run("UPDATE group_shares SET state = 'REFUNDED', refunded_at = ?, updated_at = ? WHERE id = ?", [ts, ts, cap.share_id]);
      }
      const shareStates = db.query("SELECT state FROM group_shares WHERE order_id = ?").all(cap.order_id) as { state: string }[];
      const allRefunded = shareStates.length > 0 && shareStates.every((s) => s.state === "REFUNDED");
      nextState = allRefunded ? "REVERSED" : cap.order_state === "EXPIRED" ? "EXPIRED" : cap.order_state;
      db.run("UPDATE orders SET state = ?, updated_at = ? WHERE id = ?", [nextState, ts, cap.order_id]);
    } else {
      // S7: the refund revokes EVERY non-revoked right of the order — including
      // a right whose holder already passed the door (CONSUMED): the admission
      // stands in the append-only scan log, but the credential dies and the
      // door list shows the revocation honestly (S5's "all rights revoked"
      // contract, closed on the scanned-then-refunded case by the S7 drill).
      const revocable = db
        .query("SELECT id FROM admission_rights WHERE order_id = ? AND status IN ('ACTIVE','CONSUMED') ORDER BY issued_at, id")
        .all(cap.order_id) as { id: string }[];
      const wantRevoke = Math.min(Math.floor((cap.qty * requested) / cap.amount), revocable.length);
      for (let i = 0; i < wantRevoke; i++) {
        revokeRight(revocable[i].id, `order refunded (${req.source.toLowerCase()})`);
        revoked++;
      }
      nextState = revocable.length - wantRevoke === 0 || cap.order_state === "EXPIRED" ? "REVERSED" : cap.order_state;
      db.run("UPDATE orders SET state = ?, updated_at = ? WHERE id = ?", [nextState, ts, cap.order_id]);
    }
    // P2-S7 (floor row 54): a FULLY refunded order returns its code's budget
    // slot (the sale did not stand) — the per-fan anti-abuse count keeps the
    // use (state REFUNDED counts against the fan, not against the budget)
    refundPromoRedemption(cap.order_id);
  }
  // P2-S2: the resale unwind — when the BUYER's right died in the loop above
  // (the full-sale unwind), the ORIGINAL right returns HOME to the seller:
  // TRANSFERRED → ACTIVE, the fail-closed revocation entry lifts, the pass
  // re-admits at the gate, and the listing closes with the honest reason.
  if (resaleAccrual && cap.order_id && revoked > 0) {
    const listing = db.query("SELECT id, right_id, state FROM resale_listings WHERE buyer_order_id = ?").get(cap.order_id) as
      | { id: string; right_id: string; state: string }
      | undefined;
    if (listing) {
      db.run("UPDATE admission_rights SET status = 'ACTIVE' WHERE id = ? AND status = 'TRANSFERRED'", [listing.right_id]);
      db.run("DELETE FROM revocations WHERE right_id = ? AND reason IN ('RESALE_LISTED','RESALE_SOLD')", [listing.right_id]);
      db.run("UPDATE resale_listings SET state = 'CANCELLED', cancel_reason = ?, updated_at = ? WHERE id = ? AND state = 'SOLD'",
        [`REFUNDED: buyer refund ${refundId} — pass returned to the seller`, now(), listing.id]);
    }
  }
  // money-out settlement rows (the third recon leg): PSP returns gross to
  // the fan — fees pinned 0 — and the safeguarded bank row nets it out.
  // RAW rail (the convention note above): the ledger refund_issued for this
  // payment carries cap.rail, so the settlement rows must match it EXACTLY.
  db.run("INSERT INTO psp_report (rail, day, provider_txn_id, gross_minor, fees_minor, net_minor, ccy, kind) VALUES (?,?,?,?,?,?,?,'REFUND')",
    [cap.rail, ts.slice(0, 10), refundId, requested, 0, requested, cap.ccy]);
  db.run("INSERT INTO bank_statement (rail, day, net_minor, ccy, kind) VALUES (?,?,?,?,'REFUND')",
    [cap.rail, ts.slice(0, 10), -requested, cap.ccy]);
  // fraud v2 (GA): every refund raises the device family's chargeback signal —
  // the same transaction, so the signal lands iff the refund lands
  if (cap.order_id) {
    const ord = db.query("SELECT device_token, fingerprint FROM orders WHERE id = ?").get(cap.order_id) as { device_token: string; fingerprint: string | null } | undefined;
    if (ord) {
      recordChargebackSignal(
        cap.order_id,
        ord.device_token,
        ord.fingerprint,
        requested,
        req.source === "LATE_MONEY" ? "LATE_MONEY_REVERSAL" : req.source === "EXTERNAL" ? "EXTERNAL_REFUND" : "MANUAL_REFUND",
        `${req.source} refund ${refundId} of ${requested} ${cap.ccy} — ${req.reason}`,
      );
    }
  }
  return { ok: true, refund_id: refundId, amount_minor: requested, reversal_lines: lines, rights_revoked: revoked, order_id: cap.order_id, order_state: nextState, settled };
}

/** Standalone refund (the admin endpoint): one atomic transaction. */
export function issueRefund(req: RefundRequest): RefundResult {
  try {
    return db.transaction(() => refundInTx(req))();
  } catch (err) {
    console.error(`[refund] internal failure for ${req.payment_id}:`, err);
    return { ok: false, error: "INTERNAL", message: err instanceof Error ? err.message : "internal refund failure" };
  }
}

/** A verified, de-duped refund webhook (S5): either the rail CONFIRMS a
 * platform refund (stamp SETTLED + the provider event id as proof — no
 * second money posting: the rows landed atomically when the refund was
 * decided), or the PSP refunded OUT OF BAND (Stripe/PayPal dashboards allow
 * it): the money already left the rail — the engine honors it end-to-end
 * from the webhook alone (EXTERNAL refund through the same core). */
function applyRefundWebhook(
  rail: RailId,
  verified: { payment_ref: string; provider_event_id: string; refund?: RefundWebhookInfo },
  t0: number,
): Pick<WebhookOutcome, "outcome" | "order_id" | "order_state" | "latency_ms" | "refund_id" | "refund_amount" | "refund_source"> {
  const capRow = db
    .query("SELECT json_extract(payload_json, '$.payment_id') AS payment_id FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.provider_txn_id') = ?")
    .get(verified.payment_ref) as { payment_id: string } | undefined;
  if (!capRow) return { outcome: "ignored", latency_ms: Date.now() - t0 }; // unknown/late refund webhook — receipt stored, nothing else
  const paymentId = capRow.payment_id;

  // 1. confirmation of a platform refund waiting for settlement proof
  const issued = db
    .query("SELECT id, amount_minor FROM refunds WHERE payment_id = ? AND state = 'ISSUED' ORDER BY created_at, id LIMIT 1")
    .get(paymentId) as { id: string; amount_minor: number } | undefined;
  if (issued) {
    db.run("UPDATE refunds SET state = 'SETTLED', provider_event_id = ?, settled_at = ? WHERE id = ? AND state = 'ISSUED'", [verified.provider_event_id, now(), issued.id]);
    return { outcome: "refund_settled", refund_id: issued.id, refund_amount: issued.amount_minor, refund_source: "PLATFORM", latency_ms: Date.now() - t0 };
  }

  // 2. out-of-band PSP refund: the money moved on the rail's side — honor it
  const res = issueRefund({
    payment_id: paymentId,
    ...(verified.refund && verified.refund.amount_minor > 0 ? { amount_minor: verified.refund.amount_minor } : {}),
    reason: `external PSP refund (${rail} webhook ${verified.provider_event_id})`,
    source: "EXTERNAL",
    provider_event_id: verified.provider_event_id,
  });
  if (!res.ok) {
    console.error(`[webhook] ${rail} refund refused for ${paymentId}: ${res.message}`);
    return { outcome: "ignored", latency_ms: Date.now() - t0 };
  }
  return { outcome: "refund_issued", order_id: res.order_id ?? undefined, order_state: res.order_state ?? undefined, refund_id: res.refund_id, refund_amount: res.amount_minor, refund_source: "EXTERNAL", latency_ms: Date.now() - t0 };
}
