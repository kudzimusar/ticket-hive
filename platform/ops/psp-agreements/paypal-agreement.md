# PSP Agreement Pack 4/4 — PayPal (diaspora wallet)

> Gate G3 · master plan views 11/24/28 · Rule R2/R3
> Parties: TicketHive (ZA entity as contracting party, per G2) ↔ PayPal (Europe) S.à r.l. et Cie, S.C.A.
> Owner: CTO · Pack drafted 2026-11-20 · Target countersignature: **2027-02-05** (Week 10)
> Status: **DRAFTED — ROUTED FOR SIGNATURE**

## 1. Commercial terms sheet

| Term | Agreed position |
|------|-----------------|
| Rail | PayPal wallet — diaspora purchases into ZW & ZA events |
| Markets / currency | ZW (USD) & ZA (ZAR) · settlement in the event currency |
| Wallet fee (international) | **3.90%** of the payment line, no fixed component |
| Settlement | Auto-withdraw schedule to the operating account; sweep to safeguarded client-money account (G2) |
| Buyer-side costs | PayPal's buyer FX/cross-border fees are buyer-side and never folded into the itemized all-in price (anti-drip, view 21) |
| Refunds | API refund (Orders v2); original PSP fee retained — priced into the payments margin (0.8%) |
| Chargebacks / buyer protection | PayPal buyer-protection claims; seller-protection eligibility required for digital-ticket sales; claims route to the fraud queue within 1 business day |
| Availability commitment | 99.9% monthly on the Orders API |
| Hold/release | No rolling reserve on ticketing volume in the first 6 months; any reserve introduced later requires 30 days' notice and CTO sign-off |

## 2. Technical integration contract (as built)

Mirrors `platform/adapters/src/paypal.rs` and `engine-core/src/pricing.ts`
(`RAILS.paypal`: cost 390 bps, capture `orders_api`).

- **Capture model:** Orders API — create order → buyer approval → capture on
  webhook (`CHECKOUT.ORDER.APPROVED` / `PAYMENT.CAPTURE.COMPLETED`).
- **Webhook contract:** certificate-chain signature verification
  (PayPal transmission header), constant-time compare; dedup by
  `(provider, event id)` — duplicate callbacks settle to exactly one ledger
  event.
- **Refund compensation rule (views 10/16):** refunds append compensating
  ledger events — history is never edited; Σ refunds ≤ captured (enforced as a
  ledger invariant, 409 on over-refund attempts).
- **Refunded passes fail at the gate:** revocation propagates to the offline
  snapshot before the next rotation window — drill-verified.

**Drill evidence:** D4 "Refund & compensation" — PayPal diaspora capture →
refund appends compensating events → Σ refunds ≤ captured (409 on replay) →
refunded pass rejected at the gate → invariants green (run `run_7641db1c98e7`
PASS).

## 3. Sandbox → production promotion checklist

- [ ] Countersigned agreement filed in the evidence vault (G3 close condition)
- [ ] Production client ID/secret issued (secret store; never in the repo)
- [ ] `PspTransport` seam flipped to the production Orders API transport
- [ ] Webhook endpoint registered; certificate verification confirmed against the live endpoint
- [ ] Receipt-store persistence on PostgreSQL confirmed
- [ ] Seller-protection eligibility confirmed for digital ticketing
- [ ] Auto-withdraw schedule aligned with the safeguarded-account sweep (G2)
- [ ] Three-way reconciliation dry run: ledger ↔ PayPal transaction report ↔ bank statement
- [ ] Chaos-day drill D4 re-run against production credentials in staging

## 4. Signature block

| Role | Name | Date |
|------|------|------|
| TicketHive CTO | ________________ | ______ |
| PayPal, authorized signatory | ________________ | ______ |
| Counsel review (G1 clean-room) | ________________ | ______ |
