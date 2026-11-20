# Runbook — PSP outage / degradation (master plan view 11; Rule R2)

Owner: Payments pod + SRE · Drill: quarterly chaos day (view 16 CHAOS)

## Detection

- Rail latency burn rate above threshold, or webhook silence from a rail
- Poll timeouts (Paynow redirect+poll) exceeding 2 min

## Per-rail procedure

### Paynow (ZW — EcoCash/OneMoney/InnBucks/ZimSwitch)

- Redirect+poll timeouts: keep orders in `PAYMENT_PENDING` and honor the
  30-minute TTL — delayed mobile-money confirmation is expected behavior
- On TTL expiry: release the hold, expire the order, notify fans in-app
- Reconcile late confirmations on recovery against the webhook receipt
  store — a confirmed-but-expired payment refunds as wallet credit
  (default) — **never issue admission rights without a verified webhook**

### Paystack (ZA primary)

- Degrade to fallback rails: **Ozow direct (instant EFT)** and **Yoco
  (cards + POS)** — both contracted before go-live (Rule R2)
- Disable the rail in the rail picker; existing intents continue polling

### Stripe / PayPal (international + diaspora)

- Stripe event dedup makes replay harmless; verify timestamp tolerance
  is not the cause before declaring outage
- Dispute webhooks (`charge.dispute.created`) route to the fraud queue

## Hard rules

1. **No admission rights are issued without a verified webhook** —
   screenshots, unsolicited transfer messages and cash promises never
   issue admission rights (view 28)
2. Webhook replay/dedup is safe: duplicate callbacks dedupe to exactly
   one economic event — never take the ledger down to "stop duplicates"
3. Comms: in-app banner + status page within 5 minutes of declared outage
