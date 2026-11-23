# RUNBOOK — Kenya entry (P2-S3, drill P2KE1)

> The R2 pattern at S4/S5 depth for KE. The shared 8-step ladder lives in
> `market-entry-runbook.md` (read it first). This file carries the KE
> specifics. Registered drill: **P2KE1**
> (`POST /api/ops/drills/P2KE1/run`, Bearer demo-drill).

## KE specifics

- **Rail:** `mpesa` — M-Pesa Daraja STK Push (Safaricom); sandbox wall is
  `x-mpesa-signature` (HMAC-SHA256 over the raw body), clean-room per R5
  from the public documented callback contract. Alternate rail:
  `stripe` (diaspora cards).
- **Money:** KES. VAT on fee lines 16% (the ZA pattern's basis) — drill
  asserts `vat == bps(fan_fee, 1600)` EXACT.
- **Anchors (lighthouses):** African Stars Tour 2027 — Nairobi Stop
  (Kasarani Indoor Arena, GA KES 2,500) + Nairobi Praise Festival 2027
  (KICC, GA KES 1,500). Organizer LOIs: loi_41..48 (Nairobi 6, Mombasa 2).
- **Owner-side:** M-Pesa shortcode + Daraja production keys (resource
  pack H10-class); the sandbox runs the documented contract until they
  land.

## The ladder (see the shared runbook for depth)

Anchor live in discovery (KES, market rails) → mpesa approve at
signed-webhook depth with 16% VAT exact → replay deduped exactly-once →
forged signature refused (zero side effects) → decline → retry on stripe
(the R2 failover pattern) → delayed STK confirmation captured inside the
TTL → resale in KES at the cap boundary (ledger-exact settlement +
reissue) → invariants + conservation + three-way recon green.

## Verification evidence

- Drill P2KE1: `run_f0b33723b88e` PASS 8/8 (registration, 2026-11-24).
- Field reports: `field/lighthouse-african-stars-tour-nairobi-2026-11-24.md`
  + `field/lighthouse-nairobi-praise-festival-2026-11-24.md`.
- Go-live decision #4: `ke-golive-4-2026-11-24.md`.
