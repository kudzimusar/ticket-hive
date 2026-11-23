# GA DAY ONE — THE FIRST PAID ON-SALES ON 4 RAILS (GA lane, joint item #1)

> **Date:** 2026-11-22 · **VERDICT: PASS** (`ops/loadtest/results/ga-onsale-2026-11-22.json`)
> **Posture:** the GA catalog opened (the 8 lighthouses) and the first paid
> on-sales ran on all four rails at **signed-webhook depth** — the harness
> plays the PSP, every capture is a REAL signed HTTP delivery
> (`POST /api/webhooks/:rail`), the engine's per-rail verification + dedup +
> atomic capture + ledger + rights issuance ran for real on every one.
> **Rails (R1/R2):** paynow + stripe + paypal on the ZW lighthouses (USD —
> MoMo + diaspora), paystack on the ZA lighthouses (ZAR, VAT-bearing).

## 1. The run

| Measure | Result |
|---|---|
| Rails live | **4/4** — paynow · paystack · stripe · paypal (per-rail deltas EXACT) |
| Cohorts (per rail) | approve 24 · replay 3 (byte-identical ×3) · forged 2 · decline 2 + retry · delayed 4 |
| Captures | **132** (33 per rail: 24 approve + 3 replay + 4 delayed + 2 retry-captured) — every one `PAID_ISSUED` with exactly-qty passes |
| Forged webhooks | 8/8 rejected `400 SIGNATURE_INVALID`, zero ledger effect |
| Decline → retry | 8/8: HELD → fresh provider transaction (dead intents never resurrected) → captured |
| Delayed (MoMo-style 3–9s) | 16/16 honored inside the pending window |
| **Webhook→ISSUED (engine clock)** | n=132 · p50 1ms · p95 1ms · **max 2ms** (budget 5,000ms) |
| Requests | 656 · statuses {200: 249, 201: 407} — **zero unexpected errors** |
| Monitor probes | pre / mid / post on-sale windows — all ok (the rig's uptime record begins) |
| On-call at open | LIVE — T. Moyo (Ops Lead, ZW) primary / T. Ndlovu (Ops Lead, ZA) secondary, week of 2026-11-16 — the pager's source of truth read at open |
| Conservation | EXACT across all 8 lighthouses (0 violations) |
| Ledger invariants | journal 668 events · monotonic · postings balanced · no negative balances · refunds within captured — **0 violations** |
| Three-way recon | **all_ok** — per rail × day, ledger ↔ PSP ↔ bank exact (e.g. paynow $1,097.88 gross ↔ PSP ↔ bank; paypal $1,128.48) |

## 2. What makes these the FIRST GA ON-SALES

- Real catalog events (the 8 lighthouses, LOI-organizer supply), real quotes
  (all-in pricing per market/rail), real orders → holds → intents → signed
  captures → ledger accruals (VAT/WHT on ZA fee lines) → rotating-code rights.
- Every rail's own signature scheme verified on every delivery — the same
  wall the S4/S5 sprint batteries proved, now carrying GA volume.
- The GA operating posture was live around it: the on-call rotation read at
  open, the monitor probing on-sale windows, the rig deriving from the ledger
  as the sales landed.

## 3. Honest finds (R7)

1. **Provider-event-id collision across harness runs** — the first full-run
   attempt reused provider event ids from a crashed smoke run; the engine's
   receipt dedup correctly answered `already_settled` (dedup by provider id
   is forever — exactly the S4 guarantee). The harness now carries a
   per-run nonce in every provider id (the fix), and the crashed run's
   half-completed orders were cleared by the standard reseed before the
   clean PASS. The engine's behavior was CORRECT throughout — the defect
   was the harness's, and the dedup wall is what caught it.
2. The first smoke also crashed inside the harness's own signing code (a
   Bun transpile/inlining misattribution made it look like an engine issue —
   it never was); the signer-table restructure removed it. Filed here so
   the record shows the FAIL runs existed and were diagnosed, not hidden.

## 4. What this opens

The GA catalog is selling on all four rails with the full operating posture
around it. Next in the lane, in order: the GA month's volume (the run-rate
evidence), the ZW lighthouse circles (show-day at depth + field reports +
go-live decision #2), the ZA circles (#3), then the exit-criteria
measurement.

*Rule R7: results JSON + this report + the live ledger are the artifact set.*
