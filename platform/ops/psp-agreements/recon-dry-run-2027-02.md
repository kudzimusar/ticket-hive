# Three-way reconciliation dry run — W9–10 (Feb 1–7, 2027)

> Master plan W9–10: "three-way recon dry runs" against production-shaped
> accounts before G3/G2 close. This drills the reconciliation exactly as
> D2 proves it in-sandbox, but with production-shaped fixtures for all four
> rails at once. Staged 2026-11-21; executes after each rail's promotion
> (full four-rail pass Feb 6–7).

## What is being proved

TicketHive Ledger ↔ PSP settlement reports ↔ safeguarded bank statements
(view 11) tie at zero discrepancy for every rail, and — critically — a
**discrepancy is actually detected** when planted. A reconciliation that
has only ever seen clean data is untested.

## Fixture shape (production-shaped)

Per rail, a settlement day with:

1. **Clean day** — N captures, fees per the signed schedule (paynow 2.50%
   · paystack 2.90% + R1.50 / Ozow 1.70% · stripe 3.90% · paypal 3.90%),
   PSP net = gross − fees, bank net = PSP net (T+1). Expect: zero
   discrepancies, every row `match`.
2. **Planted discrepancy day** — one capture whose PSP report reads
   1.00 higher than the ledger. Expect: the discrepancy is NAMED (rail +
   amount), not just a count.
3. **Webhook-storm day** — duplicate webhook event ids replayed; expect
   dedup (`webhook_receipts`) and unchanged ledger gross.
4. **Slow-money day** (paynow) — a confirmation landing inside the
   PAYMENT_PENDING TTL; expect rights issued only from the verified
   webhook, recon unaffected.

## Procedure

The engine's `/api/ops/reconciliation` reads the ledger + `psp_report` +
`bank_statement` tables — the fixtures are loaded into those shapes (the
same tables D2 uses), one settlement day at a time:

1. Load the clean day → run recon → assert zero discrepancies.
2. Load the planted day → run recon → assert the discrepancy is named.
3. Replay the storm + slow-money days → assert dedup counters move and
   recon stays clean.
4. Clear fixtures (reseed path) → run the four-rail promotion smoke
   captures → recon against the REAL production captures → zero
   discrepancies.

## Filing (R7)

- Each pass files a dated report: `platform/ops/reports/recon-dry-run-<date>.md`
  (fixture days, assertions, run evidence).
- The four-rail production-capture recon is the G3 closure evidence line
  in `gates.json` (same commit).

## RED conditions

Any planted discrepancy NOT detected · any clean day showing
discrepancies · dedup failing on replay · rights issuing without the
verified webhook. RED → 48h diagnose/fix/rerun + postmortem (view 25).
