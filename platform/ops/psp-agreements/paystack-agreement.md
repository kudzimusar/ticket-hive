# PSP Agreement Pack 2/4 — Paystack + Ozow EFT (South Africa primary rail)

> Gate G3 · master plan views 11/24/28 · Rule R2/R3
> Parties: TicketHive (ZA entity, per G2) ↔ Paystack (Pty) Ltd — Ozow EFT contracted as an integrated Paystack method **and** as a direct fallback rail
> Owner: CTO · Pack drafted 2026-11-20 · Target countersignature: **2027-02-01** (Week 10)
> Status: **DRAFTED — ROUTED FOR SIGNATURE**

## 1. Commercial terms sheet

| Term | Agreed position |
|------|-----------------|
| Rails | Cards (Visa/Mastercard) · Ozow instant EFT · SnapScan · Apple/Google Pay |
| Market / currency | ZA · ZAR |
| Card fee | **2.90% + R1.50** per transaction |
| Ozow instant EFT | **1.70%**, no fixed component (cheapest ZA rail — drives the "from" price) |
| Settlement | T+2 business days to the ZA operating account; daily sweep to the safeguarded client-money account (G2) |
| VAT | PSP fees bear 15% ZA VAT; fan fee lines itemize VAT at checkout (view 21) |
| Refunds | API refund; original PSP fee retained by PSP — priced into the payments margin (0.8%) |
| Chargebacks | Card chargeback liability per card-scheme rules; `charge.dispute.*` webhooks route to the fraud queue within 1 business day |
| Availability commitment | 99.9% monthly on the API + hosted checkout |
| Fallback rails (Rule R2 — contracted before go-live) | **Ozow direct** (instant EFT, bypassing Paystack) and **Yoco** (cards + POS); both listed as co-signatures in the rider below |

## 2. Technical integration contract (as built)

Mirrors `platform/adapters/src/paystack.rs` and `engine-core/src/pricing.ts`
(`RAILS.paystack`: cost 290 bps + 150 minor; `RAILS.ozow`: 170 bps — capture
`hosted_checkout`).

- **Capture model:** hosted checkout (Paystack page) for cards and wallets;
  Ozow EFT through the same checkout with its own fee line.
- **Rail failover:** on Paystack decline, the engine fails over to Ozow EFT
  (R2) without losing the hold — the fan never re-queues. Drill D2 proves the
  full path: decline → fallback → capture → recon.
- **Webhook contract:** HMAC-signed (`x-paystack-signature`), constant-time
  compare; dedup by `(provider, event id)`; **forged signatures are rejected
  and logged** (drill-verified).
- **Duplicate-webhook replay is harmless:** replaying the capture callback
  settles to exactly one ledger entry (D2 assertion).
- **Dispute webhooks:** `charge.dispute.created` → fraud queue; never auto-
  refunded, never auto-issued rights.
- **Degradation procedure:** rail removed from the picker; existing intents
  continue polling to their TTL (`ops/runbooks/psp-outage-runbook.md`).

**Drill evidence:** D2 "PSP outage & rail failover" — Paystack decline → Ozow
fallback → capture with duplicate-webhook replay (exactly one ledger entry) →
forged signature rejected → three-way recon → compensating refund (run
`run_68e6f29b2016` PASS).

## 3. Sandbox → production promotion checklist

- [ ] Countersigned agreement + Ozow/Yoco fallback rider filed in the evidence vault
- [ ] Production live keys issued (secret store; never in the repo)
- [ ] `PspTransport` seam flipped to production HTTP transport
- [ ] Webhook endpoint registered on the production domain; signature secret rotated
- [ ] Receipt-store persistence on PostgreSQL confirmed
- [ ] ZA VAT handling verified end-to-end against SARS requirements (fee lines, VAT invoices)
- [ ] Settlement account verified against the safeguarded account mandate (G2)
- [ ] Three-way reconciliation dry run: ledger ↔ Paystack report ↔ bank statement
- [ ] Chaos-day drill D2 re-run against production credentials in staging (decline + failover + forged signature)

## 4. Signature block

| Role | Name | Date |
|------|------|------|
| TicketHive CTO | ________________ | ______ |
| Paystack, authorized signatory | ________________ | ______ |
| Ozow (fallback rider), authorized signatory | ________________ | ______ |
| Yoco (fallback rider), authorized signatory | ________________ | ______ |
| Counsel review (G1 clean-room) | ________________ | ______ |
