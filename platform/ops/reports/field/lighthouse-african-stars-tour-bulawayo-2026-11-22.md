# FIELD REPORT — African Stars Tour 2027 — Bulawayo Stop (Bulawayo, ZW)

> **Lighthouse tour stop (international)** · organizer Mbare Music Group (LOI-2026-ZW-004) · venue Queens Sports Club, Belmont ·
> production show date Dec 12, 2026 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-22 · **Circle: GREEN**
> **Run data:** `ops/loadtest/results/lighthouse-african-stars-tour-bulawayo-2026-11-22.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine: door list → show-day
scans (rotating-code credentials, live windows) → event-scoped closeout →
three-authority tie-out → settlement sheet → conservation.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **2,500** tickets across 1,005 paid orders |
| Door list | 2,500 entries — 2,500 sale rights; 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **2,271** (90.8% turnout) |
| No-shows (rights never presented) | 229 |
| Duplicate re-presentations | 6 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **2,271** == consumed rights **2,271** == admitted scans **2,271** → **EXACT** |
| Settlement sheet | payments captured 1,005 · refunded 0 · **promoter payable $38,642.45** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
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
