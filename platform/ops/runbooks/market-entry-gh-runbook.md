# RUNBOOK — Ghana entry (P2-S5, drill P2GH1)

> The R2 pattern at S4/S5 depth for GH. The shared 8-step ladder lives in
> `market-entry-runbook.md` (read it first). This file carries the GH
> specifics. Registered drill: **P2GH1**
> (`POST /api/ops/drills/P2GH1/run`, Bearer demo-drill).

## GH specifics

- **Rail:** `momo` — MTN MoMo (Ghana); sandbox wall is
  `x-momo-signature` (HMAC-SHA256 over the raw body), clean-room per R5.
  Alternate rail: `stripe` (diaspora cards).
- **Money:** GHS. VAT on fee lines 12% — drill asserts
  `vat == bps(fan_fee, 1200)` EXACT.
- **Anchors (lighthouses):** African Stars Tour 2027 — Accra Stop (Accra
  International Conference Centre, GA GH₵120, Golden Circle GH₵300).
  Organizer LOIs: loi_57..64 (Accra 6, Kumasi 2).
- **Owner-side:** MTN MoMo API user + subscription key + callback
  provisioning; the sandbox runs the documented contract until they land.

## The ladder (see the shared runbook for depth)

Anchor live in discovery (GHS, market rails) → momo approve at
signed-webhook depth with 12% VAT exact → replay deduped exactly-once →
forged signature refused (zero side effects) → decline → retry on stripe
(the R2 failover pattern) → delayed MoMo confirmation captured inside
the TTL → resale in GHS at the cap boundary → invariants + conservation +
three-way recon green.

## Verification evidence

- Drill P2GH1: `run_95c04289a744` PASS 8/8 (registration, 2026-11-24).
- Field report: `field/lighthouse-african-stars-tour-accra-2026-11-24.md`.
- Go-live decision #6: `gh-golive-6-2026-11-24.md`.
