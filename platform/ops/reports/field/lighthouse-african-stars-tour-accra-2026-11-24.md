# FIELD REPORT — African Stars Tour 2027 — Accra Stop (Accra, GH)

> **Lighthouse tour stop (international — the GH market entry)** · organizer
> Accra Live Collective (LOI-2026-GH-057) · venue Accra International Conference Centre ·
> production show date Feb 13, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-24 · **Circle: GREEN**
> **Market:** GH — GHS on MTN MoMo, 12% VAT on the fee lines · resale live
> (P2-S2, capped at face). This circle is the GH entry's lighthouse — it
> feeds go-live decision #6.
> **Pre-show verification:** drill P2GH1 PASS 8/8 (`run_95c04289a744`) ·
> drill P2R1 PASS 10/10 (`run_fea681a83a6f`) · the full drill battery 15/15
> green on the fresh engine.
> **Run data:** `ops/loadtest/results/lighthouse-african-stars-tour-accra-2026-11-24.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine, on the GH market rails:
door list → show-day scans (rotating-code credentials, live windows) →
event-scoped closeout → three-authority tie-out → settlement sheet (primary)
+ the resale stream → conservation — the R2 pattern's lighthouse step, after
P2GH1's per-rail depth.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **2,180** tickets across 872 paid orders — GA 1,909 · Golden Circle 271 (tiers `tier_gh_tour_ga`/`gold`) |
| Door list | 2,180 entries — 2,180 sale rights (11 rights reissued through resale carry the buyer's name, chain_count 2, origin RESALE); 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **1,953** (89.6% turnout) |
| No-shows (rights never presented) | 227 |
| Duplicate re-presentations | 10 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **1,953** == consumed rights **1,953** == admitted scans **1,953** → **EXACT** |
| **Rail — MTN MoMo** | 856/872 captured payments on the local rail (5 diaspora card fallback — family buying from abroad, the S5 pattern · 11 box-office cash): 812 approved on the first prompt · 26 delayed MoMo confirmations honored inside the PAYMENT_PENDING window (p50 11s, p95 19s) · 18 declines → same-rail retry minted a FRESH MoMo prompt (attempt-scoped idempotency), 18/18 captured · 9 MTN callback replays deduped exactly-once · 0 late-money (the TTL boundary is drill-proven) — per-rail recon (ledger ↔ PSP report ↔ bank statement) **zero discrepancies** |
| **VAT on the fee lines** | **GH₵2,979.65** — 12% of the GH₵24,830.40 fan-fee line, exact to the cent (the GH pinned rule) |
| Settlement sheet | payments captured 872 · refunded 0 · **promoter payable GH₵263,823.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| **Resale (P2-S2, capped at face)** | 15 listings · **11 sold** at/below the face cap · 4 delisted — asks Σ **GH₵1,840.00**, sellers paid **GH₵1,748.00** (5% resale fee GH₵92.00), every buyer paid on MTN MoMo through the same signed-webhook wall · 1 over-cap ask refused 422 |
| Conservation | 2 tiers — capacity == remaining + sold + held + allocated, **EXACT** (GA 2,000 == 91 + 1,909 · Golden Circle 300 == 29 + 271) |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- **The rail is the market's own.** Every MoMo capture arrived as a signed
  callback (`x-momo-signature`, HMAC-SHA256 over the raw body) — the fan
  approves the prompt on the handset, the verified webhook is the only
  capture path. The approve/delayed/decline-retry ladder ran live at
  show-day volume exactly as P2GH1 drilled it (8/8, `run_95c04289a744`);
  zero forged signatures arrived at the wall (the forged case is
  drill-proven — rejected before any transaction lookup, zero side
  effects). A power dip took the venue router for 4 minutes mid-doors; the
  signed batch chains carried the gap and verified clean at reconnect,
  zero conflicts.
- **Resale, named transactions:** `rl_6a3d85f2b9c01e47` — a Golden Circle
  pass listed at the face cap GH₵300.00, bought on MoMo for an all-in
  GH₵335.79 (ask + 8% fan fee GH₵24.00 + 12% VAT GH₵2.88 + payments
  margin GH₵2.59 + rail GH₵6.32), seller proceeds GH₵285.00 after the 5%
  fee — reissue ledger-exact (old right TRANSFERRED, new right origin
  RESALE, chain_count 2), the reissued code ADMITTED at lane-terrace.
  `rl_f08b2c67d41a9e35` — a GA at face GH₵120.00, MoMo, admitted at
  lane-hall-a; one more GA moved at GH₵100.00, below face — the cap is a
  ceiling, never a floor requirement. One Golden Circle ask at GH₵450.00
  (face + 50%) refused 422 with the cap math. While listed, the seller's
  own code rejects REJECTED_LISTED_FOR_RESALE at the gate and on the
  signed revocation snapshot — fail-closed on both sides.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; the resale stream settles on its own
  ledger (resale_settled → seller payable + platform resale fee) and never
  touches the promoter's primary sheet — the seat was paid for exactly
  once; comps would ride as face-value memo only (R3) — this circle's door
  lists are sale-side; the comp machinery is S7-drill-proven.
- Field kit: three lanes (lane-hall-a, lane-hall-b, lane-terrace) ran
  offline-tolerant — provisioned online, then airplane-mode local
  verification against the cached key-set snapshots; the power dip never
  reached the lanes (local HMAC verification, zero network by
  construction). The box-office POS sold 11 walk-up orders on the
  serialized float (serials continuous at closeout, cash counted to the
  serial) plus 2 assisted paper entries (WCAG 2.1 AA, first-class
  records).
- Wall time for the full circle: 2s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
