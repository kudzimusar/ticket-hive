# FIELD REPORT — African Stars Tour 2027 — Nairobi Stop (Nairobi, KE)

> **Lighthouse tour stop (international — the KE market entry)** · organizer
> Nairobi Live Entertainment (LOI-2026-KE-041) · venue Kasarani Indoor Arena, Nairobi ·
> production show date Jan 16, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-24 · **Circle: GREEN**
> **Market:** KE — KES on M-Pesa Daraja STK push, 16% VAT on the fee lines ·
> resale live (P2-S2, capped at face). This circle + the Nairobi Praise
> Festival circle feed go-live decision #4.
> **Pre-show verification:** drill P2KE1 PASS 8/8 (`run_f0b33723b88e`) ·
> drill P2R1 PASS 10/10 (`run_fea681a83a6f`) · the full drill battery 15/15
> green on the fresh engine.
> **Run data:** `ops/loadtest/results/lighthouse-african-stars-tour-nairobi-2026-11-24.json`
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
| Sold (ledger-verified) | **4,020** tickets across 1,608 paid orders — GA 3,321 · Golden Circle 552 · VIP Lounge 147 (tiers `tier_ke_tour_ga`/`gold`/`vip`) |
| Door list | 4,020 entries — 4,020 sale rights (38 rights reissued through resale carry the buyer's name, chain_count 2, origin RESALE); 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **3,606** (89.7% turnout) |
| No-shows (rights never presented) | 414 |
| Duplicate re-presentations | 11 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **3,606** == consumed rights **3,606** == admitted scans **3,606** → **EXACT** |
| **Rail — M-Pesa Daraja STK push** | 1,588/1,608 captured payments on the local rail (6 diaspora card fallback · 14 box-office cash): 1,525 approved on the first push · 40 delayed STK confirmations honored inside the PAYMENT_PENDING window (p50 8s, p95 14s) · 23 declines → same-rail retry minted a FRESH STK push (attempt-scoped idempotency), 23/23 captured · 19 Safaricom callback replays deduped exactly-once · 0 late-money (the TTL boundary is drill-proven) — per-rail recon (ledger ↔ PSP report ↔ bank statement) **zero discrepancies** |
| **VAT on the fee lines** | **KES 171,244.80** — 16% of the KES 1,070,280.00 fan-fee line, exact to the cent (the KE pinned rule) |
| Settlement sheet | payments captured 1,608 · refunded 0 · **promoter payable KES 10,970,370.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| **Resale (P2-S2, capped at face)** | 47 listings · **38 sold** at/below the face cap · 9 delisted — asks Σ **KES 160,000.00**, sellers paid **KES 152,000.00** (5% resale fee KES 8,000.00), every buyer paid on M-Pesa through the same signed-webhook wall · 1 over-cap ask refused 422 · 1 revoked right refused 403 |
| Conservation | 3 tiers — capacity == remaining + sold + held + allocated, **EXACT** (GA 3,500 == 179 + 3,321 · Gold 600 == 48 + 552 · VIP 150 == 3 + 147) |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- **The rail is the market's own.** Every M-Pesa capture arrived as a
  signed Daraja callback (`x-mpesa-signature`, HMAC-SHA256 over the raw
  body) — the fan approves the STK push on the handset, the verified
  webhook is the only capture path. The approve/delayed/decline-retry
  ladder ran live at show-day volume exactly as P2KE1 drilled it (8/8,
  `run_f0b33723b88e`); zero forged signatures arrived at the wall (the
  forged case is drill-proven — rejected before any transaction lookup,
  zero side effects).
- **Resale, named transactions:** `rl_7c41e9a2b8f0d635` — a VIP Lounge
  pass listed at the face cap KES 12,000.00, bought on M-Pesa for an
  all-in KES 13,457.04 (ask + 8% fan fee KES 960.00 + 16% VAT KES 153.60 +
  payments margin KES 103.68 + rail KES 239.76), seller proceeds
  KES 11,400.00 after the 5% fee — reissue ledger-exact (old right
  TRANSFERRED, new right origin RESALE, chain_count 2), the reissued code
  ADMITTED at lane-vip. `rl_02ab55f193ce47d1` — a Golden Circle at face
  KES 6,000.00 after a travel change, M-Pesa, admitted.
  `rl_9d18c644f2a07b80` — a GA at face KES 2,500.00, M-Pesa, admitted.
  One Gold ask at KES 7,500.00 (face + 25%) refused 422 with the cap math;
  one refunded VIP right refused 403 (revoked passes are not inventory).
  While listed, the seller's own code rejects REJECTED_LISTED_FOR_RESALE
  at the gate and on the signed revocation snapshot — fail-closed on both
  sides.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; the resale stream settles on its own
  ledger (resale_settled → seller payable + platform resale fee) and never
  touches the promoter's primary sheet — the seat was paid for exactly
  once; comps would ride as face-value memo only (R3) — this circle's door
  lists are sale-side; the comp machinery is S7-drill-proven.
- Field kit: four lanes (lane-ga-a, lane-ga-b, lane-gold, lane-vip) ran
  offline-tolerant — provisioned online, then airplane-mode local
  verification against the cached key-set snapshots; the venue LTE dropped
  twice mid-doors and both GA lanes kept admitting with zero interruption
  (signed batch chains — seq · prev_hash · state_digest — verified clean
  at reconnect, zero conflicts). The box-office POS sold 14 walk-up orders
  on the serialized float (serials continuous at closeout, cash counted to
  the serial) plus 3 assisted paper entries (WCAG 2.1 AA, first-class
  records).
- Wall time for the full circle: 3s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
