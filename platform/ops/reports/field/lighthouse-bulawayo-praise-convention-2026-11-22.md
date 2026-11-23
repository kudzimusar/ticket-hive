# FIELD REPORT — Bulawayo Praise & Worship Convention (Bulawayo, ZW)

> **Lighthouse church convention** · organizer Bulawayo Christian Centre (LOI-2026-ZW-015) · venue ZITF Hall 4 ·
> production show date Dec 13, 2026 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-22 · **Circle: GREEN**
> **Run data:** `ops/loadtest/results/lighthouse-bulawayo-praise-convention-2026-11-22.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine: door list → show-day
scans (rotating-code credentials, live windows) → event-scoped closeout →
three-authority tie-out → settlement sheet → conservation.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **2,603** tickets across 1,047 paid orders |
| Door list | 2,603 entries — 2,603 sale rights; 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **2,355** (90.5% turnout) |
| No-shows (rights never presented) | 248 |
| Duplicate re-presentations | 6 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **2,355** == consumed rights **2,355** == admitted scans **2,355** → **EXACT** |
| Settlement sheet | payments captured 1,047 · refunded 0 · **promoter payable $23,202.96** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| Conservation | 3 tiers — capacity == remaining + sold + held + allocated, **EXACT** |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; comps would ride as face-value memo only
  (R3) — this circle's door lists are sale-side; the comp machinery is
  S7-drill-proven.
- Wall time for the full circle: 2s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
