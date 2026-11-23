# RUNBOOK — Nigeria entry (P2-S4, drill P2NG1)

> The R2 pattern at S4/S5 depth for NG. The shared 8-step ladder lives in
> `market-entry-runbook.md` (read it first). This file carries the NG
> specifics. Registered drill: **P2NG1**
> (`POST /api/ops/drills/P2NG1/run`, Bearer demo-drill).

## NG specifics

- **Rails:** `flutterwave` (card / bank transfer / USSD; the documented
  `verif-hash` header is the wall) with `paystack_ng` (the documented
  `x-paystack-signature` SHA-512, its own counter row) — TWO local rails,
  so the decline→retry step proves LOCAL failover (flutterwave →
  paystack_ng), the strongest R2 case. Diaspora: stripe + paypal.
- **Money:** NGN. VAT on fee lines 7.5% — drill asserts
  `vat == bps(fan_fee, 750)` EXACT.
- **Anchors (lighthouses):** African Stars Tour 2027 — Lagos Stop (Eko
  Convention Centre, GA ₦8,000) + Abuja Gospel Convention 2027 (ICC
  Abuja, GA ₦5,000). Organizer LOIs: loi_49..56 (Lagos 6, Abuja 2).
- **Owner-side:** Flutterwave + Paystack NG merchant accounts; sandbox
  runs the documented contracts until they land.

## The ladder (see the shared runbook for depth)

Anchor live in discovery (NGN, market rails) → flutterwave approve at
signed-webhook depth with 7.5% VAT exact → replay deduped exactly-once →
forged verif-hash refused (zero side effects) → decline → retry on
paystack_ng (LOCAL failover, same order) → delayed confirmation captured
inside the TTL → resale in NGN at the cap boundary → invariants +
conservation + three-way recon green.

## Verification evidence

- Drill P2NG1: `run_977910796201` PASS 8/8 (registration, 2026-11-24).
- Field reports: `field/lighthouse-african-stars-tour-lagos-2026-11-24.md`
  + `field/lighthouse-abuja-gospel-convention-2026-11-24.md`.
- Go-live decision #5: `ng-golive-5-2026-11-24.md`.
