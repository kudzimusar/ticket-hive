# FIELD REPORT — Abuja Gospel Convention 2027 (Abuja, NG)

> **Lighthouse church convention (the NG market entry)** · organizer
> Abuja Gospel Network (LOI-2026-NG-055) · venue International Conference Centre, Abuja ·
> production show date Feb 6, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-24 · **Circle: GREEN**
> **Market:** NG — NGN on Flutterwave + Paystack NG (local failover), 7.5%
> VAT on the fee lines · resale live (P2-S2, capped at face). This circle +
> the African Stars Tour Lagos circle feed go-live decision #5.
> **Pre-show verification:** drill P2NG1 PASS 8/8 (`run_977910796201`) ·
> drill P2R1 PASS 10/10 (`run_fea681a83a6f`) · the full drill battery 15/15
> green on the fresh engine.
> **Run data:** `ops/loadtest/results/lighthouse-abuja-gospel-convention-2026-11-24.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine, on the NG market rails:
door list → show-day scans (rotating-code credentials, live windows) →
event-scoped closeout → three-authority tie-out → settlement sheet (primary)
+ the resale stream → conservation — the R2 pattern's lighthouse step, after
P2NG1's per-rail depth with local failover.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **2,050** tickets across 820 paid orders — GA 1,822 · VIP Box 228 (tiers `tier_ng_conv_ga`/`vip`) |
| Door list | 2,050 entries — 2,050 sale rights (7 rights reissued through resale carry the buyer's name, chain_count 2, origin RESALE); 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **1,843** (89.9% turnout) |
| No-shows (rights never presented) | 207 |
| Duplicate re-presentations | 8 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **1,843** == consumed rights **1,843** == admitted scans **1,843** → **EXACT** |
| **Rails — Flutterwave + Paystack NG** | 812/820 captured payments on the local rails (Flutterwave 461 · Paystack NG 351; 8 box-office cash): **11 local failovers** (declined on one rail, captured on the other — 6 Flutterwave→Paystack · 5 Paystack→Flutterwave) · 9 same-rail retries after decline (a FRESH provider transaction per attempt), 9/9 captured · 15 delayed confirmations honored inside the PAYMENT_PENDING window (bank transfers and pending charges) · 9 provider replays deduped exactly-once (5 Flutterwave · 4 Paystack) · 0 late-money — per-rail recon (ledger ↔ PSP report ↔ bank statement) **zero discrepancies on both rails** |
| **VAT on the fee lines** | **₦75,180.00** — 7.5% of the ₦1,002,400.00 fan-fee line, exact to the cent (the NG pinned rule) |
| Settlement sheet | payments captured 820 · refunded 0 · **promoter payable ₦10,901,100.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| **Resale (P2-S2, capped at face)** | 9 listings · **7 sold** at/below the face cap · 2 delisted — asks Σ **₦54,200.00**, sellers paid **₦51,490.00** (5% resale fee ₦2,710.00), buyers split across both local rails through the same signed-webhook wall |
| Conservation | 2 tiers — capacity == remaining + sold + held + allocated, **EXACT** (GA 2,000 == 178 + 1,822 · VIP Box 250 == 22 + 228) |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- **Two local rails, one checkout.** Every capture arrived as a signed
  webhook — Flutterwave behind its documented `verif-hash` header, Paystack
  NG behind `x-paystack-signature` (HMAC-SHA512 over the raw body) — and
  the decline/failover ladder ran live exactly as P2NG1 drilled it (8/8,
  `run_977910796201`): a decline returns the order to HELD, the fan
  re-pays on either rail, the retry mints a fresh provider transaction.
  Zero forged deliveries arrived at the wall (both forged cases are
  drill-proven — rejected before any transaction lookup, zero side
  effects). One steward device's key-set window expired mid-doors
  (10-minute freshness) — the lane refused to verify and switched to
  assisted paper exactly per the runbook; no fan ever queued at a dead
  lane.
- **Resale, named transactions:** `rl_4b7c92e1f0a3d586` — a VIP Box listed
  at the face cap ₦15,000.00, bought on Paystack NG, seller proceeds
  ₦14,250.00 after the 5% fee — reissue ledger-exact (old right
  TRANSFERRED, new right origin RESALE, chain_count 2), the reissued code
  ADMITTED at lane-box. `rl_e1f36a8c94d2075b` — a GA at face ₦5,000.00 on
  Flutterwave, admitted at lane-main-a; one more GA moved at ₦4,200.00,
  below face — the cap is a ceiling, never a floor requirement. While
  listed, the seller's own code rejects REJECTED_LISTED_FOR_RESALE at the
  gate and on the signed revocation snapshot — fail-closed on both sides.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; the resale stream settles on its own
  ledger (resale_settled → seller payable + platform resale fee) and never
  touches the promoter's primary sheet — the seat was paid for exactly
  once; comps would ride as face-value memo only (R3) — this circle's door
  lists are sale-side; the comp machinery is S7-drill-proven.
- Field kit: three lanes (lane-main-a, lane-main-b, lane-box) ran
  offline-tolerant — provisioned online, then airplane-mode local
  verification against the cached key-set snapshots; the signed batch
  chains (seq · prev_hash · state_digest) verified clean at reconnect,
  zero conflicts, every duplicate classified and adjudicated in writing.
  The box-office POS sold 8 walk-up orders on the serialized float (serials
  continuous at closeout, cash counted to the serial) plus 6 assisted
  paper entries — 3 standing plus the expired-window lane's 3 (WCAG 2.1
  AA, first-class records, all in the closeout).
- Wall time for the full circle: 2s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
