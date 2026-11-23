# FIELD REPORT — African Stars Tour 2027 — Cape Town Stop (Cape Town, ZA)

> **Lighthouse tour stop (international)** · organizer Atlantic Live Co. (LOI-2026-ZA-013) · venue Cape Town Stadium, Green Point ·
> production show date Jan 9, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-22 · **Circle: GREEN**
> **Run data:** `ops/loadtest/results/lighthouse-african-stars-tour-cape-town-2026-11-22.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine: door list → show-day
scans (rotating-code credentials, live windows) → event-scoped closeout →
three-authority tie-out → settlement sheet → conservation.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **11,002** tickets across 4,402 paid orders |
| Door list | 11,002 entries — 11,002 sale rights; 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **9,852** (89.5% turnout) |
| No-shows (rights never presented) | 1,150 |
| Duplicate re-presentations | 12 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **9,852** == consumed rights **9,852** == admitted scans **9,852** → **EXACT** |
| Settlement sheet | payments captured 4,402 · refunded 0 · **promoter payable R3,899,046.80** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| Conservation | 3 tiers — capacity == remaining + sold + held + allocated, **EXACT** |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; comps would ride as face-value memo only
  (R3) — this circle's door lists are sale-side; the comp machinery is
  S7-drill-proven.
- Wall time for the full circle: 6s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
