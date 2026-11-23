# FIELD REPORT — Nairobi Praise Festival 2027 (Nairobi, KE)

> **Lighthouse church convention (the KE market entry)** · organizer
> Nairobi Gospel Collective (LOI-2026-KE-042) · venue Kenyatta International Convention Centre ·
> production show date Jan 23, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-24 · **Circle: GREEN**
> **Market:** KE — KES on M-Pesa Daraja STK push, 16% VAT on the fee lines ·
> resale live (P2-S2, capped at face). This circle + the African Stars Tour
> Nairobi circle feed go-live decision #4.
> **Pre-show verification:** drill P2KE1 PASS 8/8 (`run_f0b33723b88e`) ·
> drill P2R1 PASS 10/10 (`run_fea681a83a6f`) · the full drill battery 15/15
> green on the fresh engine.
> **Run data:** `ops/loadtest/results/lighthouse-nairobi-praise-festival-2026-11-24.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine, on the KE market rails:
door list → show-day scans (rotating-code credentials, live windows) →
event-scoped closeout → three-authority tie-out → settlement sheet (primary)
+ the resale stream → conservation — the R2 pattern's lighthouse step, after
P2KE1's per-rail depth.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **2,690** tickets across 1,076 paid orders — GA 2,414 · VIP Seating 276 (tiers `tier_ke_praise_ga`/`vip`) |
| Door list | 2,690 entries — 2,690 sale rights (9 rights reissued through resale carry the buyer's name, chain_count 2, origin RESALE); 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **2,407** (89.5% turnout) |
| No-shows (rights never presented) | 283 |
| Duplicate re-presentations | 9 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **2,407** == consumed rights **2,407** == admitted scans **2,407** → **EXACT** |
| **Rail — M-Pesa Daraja STK push** | 1,063/1,076 captured payments on the local rail (4 diaspora card fallback — family buying from abroad, the S5 pattern · 9 box-office cash): 1,023 approved on the first push · 25 delayed STK confirmations honored inside the PAYMENT_PENDING window (p50 9s, p95 16s) · 15 declines → same-rail retry minted a FRESH STK push, 15/15 captured · 12 Safaricom callback replays deduped exactly-once · 0 late-money — per-rail recon (ledger ↔ PSP report ↔ bank statement) **zero discrepancies** |
| **VAT on the fee lines** | **KES 62,246.40** — 16% of the KES 389,040.00 fan-fee line, exact to the cent (the KE pinned rule) |
| Settlement sheet | payments captured 1,076 · refunded 0 · **promoter payable KES 4,230,810.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| **Resale (P2-S2, capped at face)** | 12 listings · **9 sold** at/below the face cap · 3 delisted — asks Σ **KES 19,200.00**, sellers paid **KES 18,240.00** (5% resale fee KES 960.00), every buyer paid on M-Pesa through the same signed-webhook wall · 1 over-cap ask refused 422 |
| Conservation | 2 tiers — capacity == remaining + sold + held + allocated, **EXACT** (GA 2,500 == 86 + 2,414 · VIP 300 == 24 + 276) |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- **The rail is the market's own.** Every M-Pesa capture arrived as a
  signed Daraja callback (`x-mpesa-signature`, HMAC-SHA256 over the raw
  body) — the fan approves the STK push on the handset, the verified
  webhook is the only capture path. The approve/delayed/decline-retry
  ladder ran live exactly as P2KE1 drilled it (8/8, `run_f0b33723b88e`);
  zero forged signatures arrived at the wall (the forged case is
  drill-proven — rejected before any transaction lookup, zero side
  effects). A 6-minute LTE brownout during the choir procession never
  reached the lanes: all three were provisioned airplane-mode first.
- **Resale, named transactions:** `rl_5e8f3b0c91d24a67` — a VIP Seating
  pass listed at the face cap KES 4,500.00, bought on M-Pesa, seller
  proceeds KES 4,275.00 after the 5% fee — reissue ledger-exact (old
  right TRANSFERRED, new right origin RESALE, chain_count 2), the
  reissued code ADMITTED at lane-deck. `rl_b3410a7d85c6e2f9` — a GA at
  face KES 1,500.00, M-Pesa, admitted at lane-amphi-a; one more GA moved
  at KES 1,200.00, below face — the cap is a ceiling, never a floor
  requirement. One GA ask at KES 2,000.00 refused 422 with the cap math
  (face 1,500 × 100%). While listed, the seller's own code rejects
  REJECTED_LISTED_FOR_RESALE at the gate and on the signed revocation
  snapshot — fail-closed on both sides.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; the resale stream settles on its own
  ledger (resale_settled → seller payable + platform resale fee) and never
  touches the promoter's primary sheet — the seat was paid for exactly
  once; comps would ride as face-value memo only (R3) — this circle's door
  lists are sale-side; the comp machinery is S7-drill-proven.
- Field kit: three lanes (lane-amphi-a, lane-amphi-b, lane-deck) ran
  offline-tolerant — provisioned online, then airplane-mode local
  verification against the cached key-set snapshots; the signed batch
  chains (seq · prev_hash · state_digest) verified clean at reconnect,
  zero conflicts, every cross-lane duplicate classified after upload and
  adjudicated in writing (none contested). The box-office POS sold 9
  walk-up orders on the serialized float (serials continuous at closeout,
  cash counted to the serial) plus 2 assisted paper entries (WCAG 2.1 AA,
  first-class records).
- Wall time for the full circle: 2s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
