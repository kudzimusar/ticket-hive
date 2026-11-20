# PSP Agreement Pack 1/4 — Paynow (Zimbabwe primary rail)

> Gate G3 · master plan views 11/24/28 · Rule R2/R3
> Parties: TicketHive (ZW entity, per G2) ↔ Paynow Zimbabwe
> Owner: CTO · Pack drafted 2026-11-20 · Target countersignature: **2027-02-01** (Week 10)
> Status: **DRAFTED — ROUTED FOR SIGNATURE**

## 1. Commercial terms sheet

| Term | Agreed position |
|------|-----------------|
| Rail | Mobile money: EcoCash · OneMoney · InnBucks · ZimSwitch |
| Market / currency | ZW · USD |
| Blended merchant fee | **2.50%** of the payment line, no fixed component |
| Settlement | T+1 business day to the ZW operating account; weekly sweep to the safeguarded client-money account (G2) |
| Fan-facing cost pass-through | Payment line itemized at checkout (anti-drip, view 21); all-in fan cost ≤ 8% fee cap enforced in code |
| Refunds | PSP-initiated wallet credit (default) or bank refund; PSP fee on the original capture is not returned — priced into the payments margin (0.8%) |
| Chargebacks / disputes | Mobile-money reversal claims adjudicated by Paynow within 5 business days; TicketHive fraud queue receives all notices |
| Availability commitment | 99.5% monthly on the poll API; degraded-mode behavior per the outage runbook |
| Fees review | Annual; any increase requires 60 days' notice and re-verification against the 8% all-in cap |

## 2. Technical integration contract (as built)

Mirrors `platform/adapters/src/paynow.rs` and `engine-core/src/pricing.ts`
(`RAILS.paynow`: cost 250 bps, fixed 0, capture `redirect_poll`).

- **Capture model:** redirect + poll. Order created → intent submitted → fan
  redirected to the Paynow hosted confirmation → engine polls provider status.
- **Delayed confirmation is expected behavior:** mobile-money confirmations may
  land late; orders stay `PAYMENT_PENDING` for the full 30-minute payment TTL
  (view 12). On TTL expiry the hold is released and the order expires.
- **Late confirmation after expiry:** reconciles against the webhook receipt
  store and refunds as wallet credit — **never issues admission rights without
  a verified webhook** (view 28 hard rule).
- **Webhook contract:** HMAC-signed callbacks; verification is
  constant-time (`adapters/src/common.rs`); receipts deduped by
  `(provider, event id)` in an immutable store — duplicate callbacks settle to
  exactly one ledger event.
- **Poll timeout SLO:** 2 minutes triggers the outage runbook
  (`ops/runbooks/psp-outage-runbook.md`); webhook silence is the second signal.
- **Fallback rails (Rule R2):** ZimSwitch rail variants and cash-gate manifest
  fallback per the gate-ops runbook; both contracted before go-live.

**Drill evidence:** D3 "Gate offline & revocation" exercises delayed EcoCash
confirmation inside TTL end-to-end (run `run_0730ffbb4ec2` PASS, filed in the
evidence vault).

## 3. Sandbox → production promotion checklist

- [ ] Countersigned agreement filed in the evidence vault (G3 close condition)
- [ ] Production integration key + merchant ID issued to the payments pod (secret store, never in the repo)
- [ ] `PspTransport` seam flipped from sandbox transport to the production HTTP transport (`adapters/src/common.rs` — no domain-code change)
- [ ] Webhook endpoint URL registered (production domain) + HMAC secret rotated
- [ ] Receipt-store persistence confirmed on PostgreSQL (not in-memory)
- [ ] Settlement account verified against the safeguarded account mandate (G2)
- [ ] Three-way reconciliation dry run: ledger ↔ Paynow settlement report ↔ bank statement (view 11)
- [ ] Chaos-day drill D3 re-run against production credentials in staging

## 4. Signature block

| Role | Name | Date |
|------|------|------|
| TicketHive CTO | ________________ | ______ |
| Paynow, authorized signatory | ________________ | ______ |
| Counsel review (G1 clean-room) | ________________ | ______ |
