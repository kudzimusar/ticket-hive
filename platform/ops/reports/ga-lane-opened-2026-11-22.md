# The MVP cut GO recorded · the GA lane opens (Phase 1 stage transition, Rule R7)

> **Date:** 2026-11-22
> **Decision:** MVP cut (go-live decision #1 of 3) — **GO**, founder decision,
> recorded verbatim on the register: `platform/ops/reports/mvp-cut-2026-11-22.md` §4.
> **What opens:** the GA lane (Phase 1 runway, weeks 17–18 calendar Jun 21–Jul 4,
> 2027 — opened 2026-11-22 under the pull-forward rule).

## 1. The decision, as relayed by the founder

> "For what we have done so far, it's a Go ahead. I approve: what remains is
> honestly owner-side — the five sign-offs + the GO decision on the register,
> the production-posture residuals (credentials-bound, tracked to Feb 22–28),
> then GA → the ZW/ZA lighthouses → run-rate to 550k+ → the Sep 28–30 exit
> review. The Dec 1 gate review fires on cadence, and the console's S8 panel
> carries the live verdicts."

Recorded on the register §4 with the live-state corroboration at the moment of
the decision: the full drill battery **D1 · D2 · D3 · D4 · CD1 · FD1 · S6 · S7 ·
S8 — 9/9 PASS on a fresh engine** (runs `run_bbedb04c1342` · `run_c2967e752792`
· `run_84002100471b` · `run_57e694463773` · `run_0c7eeb9f8cfd` ·
`run_d6d8ea0aaa7f` · `run_2c9b0d2d3412` · `run_5f78348d46f8` ·
`run_916776eb6d86`, all in `drill_runs`).

## 2. What the GO stands on (immutable evidence, R7)

8/8 sprints cleared with dated reports · the drill vault · the recon vault ·
the 10k release-gate burst (`platform/ops/loadtest/results/burst-s8-10k-2026-11-22.json`:
10,000 fans · 35,766 requests · 116s · zero oversell · 0 invariant violations ·
holds p95 199ms · checkout p95 151ms) — the full index is the register §2.

## 3. What honestly remains (nothing silent)

- **The five independent sign-offs** (security · recon · offline UAT · privacy ·
  country legal) — owner-side countersignatures from their named signers; per
  R7 each is marked signed only when its signer actually signs.
- **Production-posture residuals** — ci.yml first push, terraform apply on
  af-south-1, hosted auto-deploy; owner-credentials-bound, tracked to the Feb
  22–28 master gate review.
- **The six named conditions carried to GA** (register §5): T+3 public-holiday
  calendar · POS VAT fee basis with counsel · fraud v2 · Stripe ZA
  merchant-of-record written confirmation (VERIFY gate #1 of 9) · the
  exit-criteria measurement rig · the residuals above.

## 4. The GA lane — what "next" means now

| Item | Owner | Notes |
|---|---|---|
| Five sign-offs countersigned | owner | Named signers on the register |
| Production-posture residuals landed | owner | AWS + GitHub org credentials |
| On-call rotation live | owner | Core-8 team (G4) |
| 40 LOI promoters onboarded | owner | G5; also the NPS measurement base |
| GA-track engineering (as unblocked) | engineering | T+3 holidays · fraud v2 · Stripe ZA MoR support · exit-criteria rig |
| First paid on-sales on 4 rails | joint | GA calendar Jun 21–Jul 4, 2027 |
| ZW lighthouses (Harare + Bulawayo) | joint | Field kit live, dated field reports — go-live decision #2 |
| ZA lighthouses (Joburg + Cape Town) | joint | vs Quicket/Howler/Webtickets — go-live decision #3 |
| Run-rate to 550k+ · exit criteria | joint | 550k+ ledger-verified · 99.99% monitor-derived · <0.3% fraud of GMV · >40 promoter NPS |
| Exit review Sep 28–30, 2027 | joint | 53/53 floor · 4/4 criteria · 3/3 go-lives · 8/8 field reports · vault complete |

The Dec 1 monthly gate review fires on cadence (armed, view 25). The console's
S8 panel and the clearance ticker carry the recorded GO.

## 5. Artifacts touched by this transition

- `platform/ops/reports/mvp-cut-2026-11-22.md` — GO recorded (§4), status line updated
- `platform/ops/phase1-runway.md` — status date 2026-11-22; GA lane re-opened with the GO recorded and the owner/engineering split named
- `src/components/app-shell.tsx` + `src/app/layout.tsx` — marquee + metadata: "S1–S8 cleared · MVP CUT: GO recorded (founder, Nov 22) · GA lane open"
- `src/components/ops/track-a-console.tsx` — S8 ticker entry + S8 panel + P1 lane entry carry the recorded GO
- This report — the stage-transition artifact

*Rule R7: no evidence = didn't happen. The GO is recorded; the GA lane is
open; what remains is named, owned and dated.*
