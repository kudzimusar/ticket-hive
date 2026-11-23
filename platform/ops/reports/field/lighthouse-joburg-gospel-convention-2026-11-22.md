# FIELD REPORT — Joburg Gospel Convention 2027 (Johannesburg, ZA)

> **Lighthouse church convention** · organizer Grace Bible Church Events (LOI-2026-ZA-002) · venue Johannesburg Expo Centre, Nasrec ·
> production show date Dec 20, 2026 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-22 · **Circle: GREEN**
> **Run data:** `ops/loadtest/results/lighthouse-joburg-gospel-convention-2026-11-22.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine: door list → show-day
scans (rotating-code credentials, live windows) → event-scoped closeout →
three-authority tie-out → settlement sheet → conservation.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **5,503** tickets across 2,203 paid orders |
| Door list | 5,503 entries — 5,503 sale rights; 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **4,948** (89.9% turnout) |
| No-shows (rights never presented) | 555 |
| Duplicate re-presentations | 12 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **4,948** == consumed rights **4,948** == admitted scans **4,948** → **EXACT** |
| Settlement sheet | payments captured 2,203 · refunded 0 · **promoter payable R5,524,380.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| Conservation | 3 tiers — capacity == remaining + sold + held + allocated, **EXACT** |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; comps would ride as face-value memo only
  (R3) — this circle's door lists are sale-side; the comp machinery is
  S7-drill-proven.
- Wall time for the full circle: 4s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
