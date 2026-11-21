# W4 baseline export pack — procedure (Dec 22–28, 2026)

> Master plan W3–4: "W4 financial baseline locked (Dec 22–28)" — gate G8
> (Founder). The lock is a founder decision; this pack is the engineering
> export that backs it. Staged 2026-11-21; arming verification GREEN
> (`ops/reports/baseline-snapshot-2026-11-21.md` — invariants ALL PASS,
> journal 51 events, three-way recon clean).

## What the baseline cites (one command, read-only)

```bash
bun platform/ops/baseline/snapshot-baseline.ts --trigger "W4 baseline lock"
```

Captures and files to `platform/ops/reports/baseline-snapshot-<date>.md`:

| Section | Source | Why the baseline needs it |
|---------|--------|---------------------------|
| REA ledger balances (replay) | `/api/ledger/replay` | The account state at lock: Escrow.ClientMoney, Promoter.Payable, Platform.Revenue, RailClearing.* — the numbers every later claim is measured against |
| Ledger invariants (view 16) | replay + `/api/ops/stats` | Journal monotonic · postings balanced · no negative balances · Σ refunds ≤ captured · holds ≤ inventory |
| Rails + three-way recon (view 11) | `/api/ops/reconciliation` | Sandbox evidence that ledger ↔ PSP ↔ bank ties at zero discrepancy — the T+1 accuracy posture the baseline assumes |
| Order/hold/pass/gate state | `/api/ops/stats` | The operational volume baseline |
| Engine posture constants | stats | Hold TTL 480s · payment TTL 1800s · waiting-room 12 · per-token 4 — unchanged at lock or the baseline must say why |
| Drill history (G7 trail) | `/api/ops/drills` | Latest verdict per drill incl. FD1 — the operational-readiness baseline |
| Gate registry | `gates.json` | G1–G8 states as of lock day |

The script exits non-zero if any invariant fails — a RED baseline cannot be
filed silently.

## Procedure at the W4 lock

1. Confirm the monthly gate-review report for December (fires Dec 1) is
   GREEN, or carry its written waiver into the snapshot narrative.
2. Run the command above with `--trigger "W4 baseline lock"`.
3. Review the filed snapshot; append any founder notes (waivers, known
   deviations) directly under the report — it is dated evidence.
4. The founder's lock decision cites the snapshot path. Update
   `gates.json` G8 note + the runway in the same commit (Rule R7).

## Standing rule

Re-run any time the founder needs a fresh view:
`--trigger "refresh"` — later snapshots never overwrite earlier ones
(dated filenames); the W4-lock snapshot is the one G8 cites.
