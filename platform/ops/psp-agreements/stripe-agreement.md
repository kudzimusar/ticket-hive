# PSP Agreement Pack 3/4 — Stripe (international card, diaspora)

> Gate G3 · master plan views 11/24/28 · Rule R2/R3
> Parties: TicketHive (ZA entity as contracting party, per G2) ↔ Stripe Payments Europe Ltd / Stripe Inc.
> Owner: CTO · Pack drafted 2026-11-20 · Target countersignature: **2027-02-05** (Week 10)
> Status: **DRAFTED — ROUTED FOR SIGNATURE**

## 1. Commercial terms sheet

| Term | Agreed position |
|------|-----------------|
| Rail | International cards — diaspora purchases into ZW & ZA events |
| Markets / currency | ZW (USD-priced events) & ZA (ZAR) · settlement in USD/ZAR |
| Card fee (international) | **3.90%** of the payment line, no fixed component |
| Settlement | Rolling basis (default payout schedule) to the operating account; sweep to safeguarded client-money account (G2) |
| Cross-border | Diaspora buyer's bank FX applies buyer-side; TicketHive receives the event currency — no hidden FX margin taken by the PSP on our line |
| Refunds | API refund; original PSP fee retained — priced into the payments margin (0.8%) |
| Chargebacks | Card-scheme rules; dispute evidence submitted within 7 calendar days; `charge.dispute.created` routes to the fraud queue |
| Availability commitment | 99.99% monthly API uptime (Stripe standard SLA) |
| Radar / fraud | Radar ruleset enabled; manual review queue shared with the fraud queue |

## 2. Technical integration contract (as built)

Mirrors `platform/adapters/src/stripe.rs` and `engine-core/src/pricing.ts`
(`RAILS.stripe`: cost 390 bps, capture `payment_intent`).

- **Capture model:** PaymentIntent — confirm on client, capture on webhook.
- **Event dedup is native and replay-harmless:** Stripe event ids dedupe by
  `(provider, event id)` in the immutable receipt store — replays settle to
  exactly one ledger event (mirrors Stripe's own idempotency; verified by the
  webhook-dedup assertions in the drill suite).
- **Signature verification:** `Stripe-Signature` header (scheme + timestamp);
  constant-time compare; tolerance window enforced; **timestamp tolerance is
  checked before declaring an outage** (per the outage runbook — dedup noise is
  not an outage).
- **Dispute webhooks:** `charge.dispute.created` → fraud queue; no auto-refund,
  no rights issuance on disputes.
- **Webhook endpoint:** single production endpoint, secret-store credentials.

**Drill evidence:** Stripe rails run through the fan checkout with webhook
verification + dedup live in the engine-core service (adapter unit tests:
`adapters/src/stripe.rs` — signature tolerance, replay dedup, refund events).

## 3. Sandbox → production promotion checklist

- [ ] Countersigned agreement filed in the evidence vault (G3 close condition)
- [ ] Production API keys issued (secret store; never in the repo)
- [ ] `PspTransport` seam flipped to the production PaymentIntent transport
- [ ] Webhook endpoint registered; signing secret rotated; tolerance window pinned
- [ ] Receipt-store persistence on PostgreSQL confirmed
- [ ] Radar ruleset reviewed vs. the fraud-queue routing
- [ ] Payout schedule aligned with the safeguarded-account sweep mandate (G2)
- [ ] Three-way reconciliation dry run: ledger ↔ Stripe payout report ↔ bank statement
- [ ] Dispute-evidence workflow rehearsed (7-day SLA) with the fraud queue

## 4. Signature block

| Role | Name | Date |
|------|------|------|
| TicketHive CTO | ________________ | ______ |
| Stripe, authorized signatory | ________________ | ______ |
| Counsel review (G1 clean-room) | ________________ | ______ |
