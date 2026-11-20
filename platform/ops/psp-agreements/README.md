# G3 — PSP agreement packs (master plan view 24, gate 3)

> **Gate G3 (Payments):** *Four PSP agreements signed (Paynow, Paystack, Stripe,
> PayPal); sandboxes integrated end-to-end against the Rust adapter suite.*
> Owner: CTO · Due: Phase 0 Week 10 (target signature 2027-02-05) · Status: **packs drafted & routed — countersignature pending (vendor-side)**

This folder is the CTO-side half of G3. The engineering half is done and
drill-verified: all four rails run end-to-end through the Rust adapter suite
(`platform/adapters/`) and the engine-core reference service, with signed
webhooks, (provider, event-id) dedup, rail failover and three-way
reconciliation proven by drills D2/D3/D4 (see the G7 drill runner and the
evidence vault in `mini-services/engine-core`).

## The four packs

| # | PSP | Pack | Market role | Adapter | Drill evidence | Pack status |
|---|-----|------|-------------|---------|----------------|-------------|
| 1 | Paynow | [paynow-agreement.md](paynow-agreement.md) | ZW primary — EcoCash · OneMoney · InnBucks · ZimSwitch | `adapters/src/paynow.rs` | D3 (delayed confirmation, offline codes) | **Drafted — routed** |
| 2 | Paystack (+ Ozow EFT) | [paystack-agreement.md](paystack-agreement.md) | ZA primary — cards, Ozow instant EFT, wallets | `adapters/src/paystack.rs` | D2 (decline → Ozow failover, forged-sig rejection) | **Drafted — routed** |
| 3 | Stripe | [stripe-agreement.md](stripe-agreement.md) | Diaspora card — ZW & ZA | `adapters/src/stripe.rs` | checkout capture + webhook dedup live | **Drafted — routed** |
| 4 | PayPal | [paypal-agreement.md](paypal-agreement.md) | Diaspora wallet — ZW & ZA | `adapters/src/paypal.rs` | D4 (capture → compensating refund) | **Drafted — routed** |

## Signature routing (Phase 0 calendar)

| Milestone | Owner | Target |
|-----------|-------|--------|
| Packs drafted (this folder) | CTO | 2026-11-20 ✅ |
| Counsel review vs. clean-room program (G1) | Counsel | 2026-12-18 |
| Commercial negotiation round 1 (fee schedule, settlement, liability) | CTO + COO | 2027-01-15 |
| Countersignature — Paynow & Paystack (market primaries, parallel) | CTO ↔ PSP | 2027-02-01 |
| Countersignature — Stripe & PayPal (diaspora rails) | CTO ↔ PSP | 2027-02-05 |
| Production credential handoff + promotion checklist executed (per pack) | Payments pod | S1 kickoff |

Gate G3 closes only when all four carry countersignatures; until then the gate
console reports **partially staged** (engineering verified, agreements pending)
— partial passes require a written founder waiver naming the risk accepted
(view 24 DECISION).

## Non-negotiables carried into every pack (Rules R2/R3, views 11/28)

1. **No admission rights without a verified webhook.** Screenshots, unsolicited
   transfer messages and cash promises never issue rights.
2. **Webhook replay must be harmless** — dedup by (provider, event id) in an
   immutable receipt store; a duplicate callback settles to exactly one
   economic event.
3. **Fallback rails contracted before go-live** (Rule R2): Ozow direct and Yoco
   behind Paystack; ZimSwitch rails behind Paynow.
4. **Money correctness lives only in the PostgreSQL ledger** (Rule R3) — PSP
   settlement reports reconcile three-way (ledger ↔ PSP report ↔ safeguarded
   bank statement, view 11).
5. Fee ceilings are pinned to the code (`engine/src/pricing.rs`): fan fee ≤ 8%,
   promoter client fee 3%, payments margin 0.8% on the payment line — a PSP
   schedule that would breach the 8% all-in cap is rejected, not passed on.
