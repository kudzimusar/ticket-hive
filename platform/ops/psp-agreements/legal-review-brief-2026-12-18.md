# PSP legal-review brief — counsel session, Dec 18, 2026

**Status:** STAGED FOR REVIEW · prepared 2026-11-21 · Build side → Counsel
**Session:** G3 PSP pack legal review · target **Dec 18, 2026** (master plan W3–4)
**Adjacent gate:** G1 (clean-room) — separate bundle at `platform/ops/clean-room/g1-counsel-handoff.md`; same engagement if scope allows.

---

## 1. What this review is

One session to review the four PSP agreement packs before commercial
negotiation round 1 (**Jan 15, 2027**). The packs are drafted, routed, and
mirror the working adapter code — counsel reviews the contract positions, not
the engineering (that half is drill-verified: D2/D3/D4 evidence in the vault).

**The calendar this review protects:**

| Milestone | Target |
|---|---|
| Counsel review (this session) | **Dec 18, 2026** |
| Negotiation round 1 (fees, settlement, liability) | Jan 15, 2027 |
| Countersignature — Paynow + Paystack (market primaries) | Feb 1, 2027 |
| Countersignature — Stripe + PayPal (diaspora rails) | Feb 5, 2027 |
| G3 closes (all four countersigned) | Week 10 |

## 2. The four packs at a glance

| Pack | Rail & market | Headline fee | Settlement | Watch-terms for counsel |
|---|---|---|---|---|
| [Paynow](paynow-agreement.md) | ZW mobile money (EcoCash · OneMoney · InnBucks · ZimSwitch) | 2.50% flat | T+1, weekly sweep to safeguarded account | 5-day reversal adjudication; 99.5% availability; 60-day fee-review notice |
| [Paystack + Ozow](paystack-agreement.md) | ZA cards + Ozow EFT + wallets | Card 2.90% + R1.50 · Ozow 1.70% | T+2, daily sweep | Card-scheme chargeback liability; 15% ZA VAT on fees; **fallback riders: Ozow direct + Yoco** |
| [Stripe](stripe-agreement.md) | Diaspora cards → ZW/ZA | 3.90% intl card | Rolling payout | 7-day dispute-evidence window; no-PSP-FX-margin clause; Radar fraud queue |
| [PayPal](paypal-agreement.md) | Diaspora wallet → ZW/ZA | 3.90% intl wallet | Auto-withdraw | **Seller-protection eligibility for digital tickets**; no rolling reserve first 6 months (30-day notice + CTO sign-off if introduced) |

## 3. Review checklist (per pack)

**Commercial positions**
- [ ] Fee schedule vs. the **8% all-in fan cap** (enforced in code,
      `engine/src/pricing.rs` — a schedule that would breach the cap is
      rejected, not passed to fans; fee ceilings: fan fee ≤ 8%, promoter 3%,
      payments margin 0.8%)
- [ ] Settlement timing and sweep mechanics vs. the safeguarded client-money
      mandate (G2 banking, closes Week 10 — the packs reference the mandate;
      counsel confirms the reference is contractually sufficient pre-G2)
- [ ] Refund clauses: PSP retains original fee on refund — priced into the
      0.8% payments margin; confirm exposure if refund rates spike
- [ ] Chargeback/dispute windows and liability allocation (Paynow 5-day
      reversal; card-scheme rules for Paystack/Stripe; PayPal buyer-protection
      + seller-protection eligibility for **digital-ticket sales** — the one
      term most likely to need negotiation)
- [ ] Availability SLAs (99.5% / 99.9% / 99.99%) — remedies or credits
      absent? Acceptable for Phase 0/1 posture?
- [ ] Fee-review clauses (annual, 60-day notice, re-verification against the
      8% cap) — binding on the PSP or unilateral?

**Cross-cutting (all four packs)**
- [ ] The five **non-negotiables** (README §"Non-negotiables") are carried in
      every pack: verified-webhook-only rights; harmless replay; fallback
      rails contracted before go-live (Ozow direct + Yoco; ZimSwitch + cash
      manifest); PostgreSQL-ledger-only money correctness; three-way
      reconciliation rights (ledger ↔ PSP report ↔ bank statement, view 11)
- [ ] Data-protection language consistent with POPIA (ZA) and the ZW
      framework — PSP as operator/processor, TicketHive as responsible party
- [ ] Termination and credential-revocation paths (what happens to in-flight
      settlement on exit)
- [ ] Liability caps and indemnities — symmetric enough for a two-sided
      marketplace holding client money?

## 4. What counsel's review unblocks

Negotiation round 1 (Jan 15) proceeds on counsel-marked positions. Any term
counsel flags RED gets a negotiated position prepared by CTO + COO before
round 1 — the review is the difference between negotiating with a checklist
vs. discovering issues at countersignature (Feb 1/5), which is the G3
critical-path risk.

## 5. Amendment protocol

Pack amendments land as edits to the pack files in this folder, with the
change and the negotiating position recorded in the pack's revision note;
the evidence vault (`platform/ops/reports/`) carries the session record.
The monthly gate review (Dec 1, automated) reports G3 as
**in_progress — packs routed, countersignature pending**; the Dec review
outcome updates that note.

## 6. Bundle contents

| Document | Path |
|---|---|
| This brief | `platform/ops/psp-agreements/legal-review-brief-2026-12-18.md` |
| Four packs | `paynow-agreement.md` · `paystack-agreement.md` · `stripe-agreement.md` · `paypal-agreement.md` |
| Folder README (non-negotiables + routing) | `README.md` |
| G1 bundle (adjacent) | `platform/ops/clean-room/g1-counsel-handoff.md` |
| Outage runbook (degraded-mode behavior the availability SLAs reference) | `platform/ops/runbooks/psp-outage-runbook.md` |
