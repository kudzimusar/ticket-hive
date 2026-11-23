# FIELD REPORT — Cape Town Praise Festival (Cape Town, ZA)

> **Lighthouse church convention** · organizer Cape Gospel Network (LOI-2026-ZA-034) · venue Bellville Velodrome ·
> production show date Jan 10, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-22 · **Circle: GREEN**
> **Run data:** `ops/loadtest/results/lighthouse-cape-town-praise-festival-2026-11-22.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine: door list → show-day
scans (rotating-code credentials, live windows) → event-scoped closeout →
three-authority tie-out → settlement sheet → conservation.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **3,705** tickets across 1,483 paid orders |
| Door list | 3,705 entries — 3,705 sale rights; 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **3,308** (89.3% turnout) |
| No-shows (rights never presented) | 397 |
| Duplicate re-presentations | 9 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **3,308** == consumed rights **3,308** == admitted scans **3,308** → **EXACT** |
| Settlement sheet | payments captured 1,483 · refunded 0 · **promoter payable R2,766,232.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| Conservation | 3 tiers — capacity == remaining + sold + held + allocated, **EXACT** |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; comps would ride as face-value memo only
  (R3) — this circle's door lists are sale-side; the comp machinery is
  S7-drill-proven.
- Wall time for the full circle: 3s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
