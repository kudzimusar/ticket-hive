# TicketHive — Phase 0 execution plan (clear view, filed 2026-11-20)

> Baseline (approved): Phase 0 opens **Dec 1, 2026** · Sprint S1 opens **Mar 1, 2027** ·
> Gates G1–G8 per master plan view 24. This file is the dated companion to
> `ops/phase0-runway.md` (the live checklist); the Track A gate console
> (preview panel) is the live single source of truth.
> Rules R1–R6 bind (see `RULES.md`). **R5: Ticketmaster is the floor** — features
> and ideas are fair game; code, patents, trademarks and proprietary assets are not.

## A. Where we are — honest, verified 2026-11-20

| Gate | Owner | Due | Status |
|------|-------|-----|--------|
| G6 Platform skeleton | CTO | W12 | **DONE early** — monorepo, schema v1, RBAC 10/10, dev env live, CI executed live (Rust: fmt clean · clippy clean · 66/66). af-south-1 + GitHub runner = S1 scope (approved deferral) |
| G7 Operations drill | COO | W12 | **Drills green** — D1–D4 repeat-PASS in-sandbox; harness hardened (D1 at-rest invariant hermeticity: defect → fix → proof filed). Remaining: field-kit dry runs at lighthouse events |
| G3 Payments | CTO | W10 | **Partially staged** — engineering ✓ (all four rails E2E, drill-verified); 4 agreement packs drafted & routed (`ops/psp-agreements/`); countersignature is vendor-side |
| G1 Legal & clean-room | Counsel | W6 | Calendar — counsel retained, clean-room program, teardown matrix sign-off, FTO memo (Pass design) |
| G2 Entity & banking | COO | W10 | Calendar — ZW + ZA entities, banking live, safeguarded client-money accounts (both markets) |
| G4 Team | Founder | W12 | Calendar — core 8 hired |
| G5 Supply | COO | W12 | Calendar — 40 anchor promoter LOIs (20 ZW / 20 ZA) |
| G8 Baseline & capital | Founder | W12 | Calendar — W4 baseline locked, investor pack, PRE-RAISE dispositions closed |

**Critical path:** G1 (counsel) → G2 (entities/banking) → G3 signatures →
production credentials at S1. **Engineering is off the critical path** — done
ahead of need.

## B. The dated plan

### Horizon 0 — now → Dec 1 (staging freeze, engineering lane)

- [x] Track A skeleton complete + browser-verified (2026-11-20)
- [x] Rust CI executed live; G7 harness hardened; G3 packs routed (2026-11-20)
- [x] This plan filed (2026-11-20)
- [x] **Clean-room repo hygiene pass (R5)** — audit executed 2026-11-20, report at `ops/clean-room/audit-2026-11-20.md`; ready for counsel kickoff
- [x] **Monthly gate-review cadence armed** (2026-11-20) — runner + self-heal + gate registry in `ops/gate-review/`; schedule 1st of month 09:00 JST, first fire Dec 1; arming verification GREEN (`ops/reports/gate-review-2026-11-21.md`)
- [x] **Chaos-day drill #1 package armed** (2026-11-21) — 7 scenario cards drawn from the three runbooks + CD1 compounded capstone executable + runner in `ops/chaos/`; quarterly cadence (view 16), first run **Jan 26, 2027** (one-time automation scheduled 09:00 JST; arming verification GREEN, `ops/reports/chaos-day-1-2026-11-21.md`)

**Horizon 0 complete — every engineering box is closed ahead of the Dec 1 opening.**

### Phase 0 — Dec 1 → Feb 28 (W1–W13)

| When | Milestone | Owner |
|------|-----------|-------|
| W1–2 · Dec 1–14 | Counsel retained; clean-room program approved (hygiene audit in hand) | Counsel (G1) |
| W3–4 · Dec 15–28 | Counsel review of all four PSP packs complete (**Dec 18**); W4 financial baseline locked (**Dec 22–28**) | Counsel / Founder (G8) |
| W5–6 · Jan 4–17 | **G1 closes** — clean-room sign-off + FTO memo (Pass design); teardown matrix sign-off | Counsel |
| W7–8 · Jan 18–31 | PSP negotiation round 1 complete (**Jan 15**): fees, settlement, liability; G2 banking live | CTO + COO |
| W8 · Jan 26 | **Chaos-day drill #1** (quarterly cadence, view 16) | Build + COO |
| W9 · Feb 1 | Paynow + Paystack **countersigned** | CTO ↔ vendors |
| W10 · Feb 5 | Stripe + PayPal countersigned → **G3 closes**; **G2 closes** (entities + banking + safeguarded accounts) | CTO, COO |
| W11–12 · Feb 8–21 | Field-kit dry runs at first lighthouse events; **G4** core 8; **G5** 40 LOIs (20 ZW / 20 ZA); **G8** baseline + investor pack → **PHASE 0 EXIT** | Founder, COO |
| W13 · Feb 22–28 | Gate review: all 8 pass or written founder waiver (view 24 DECISION) | Founder |

### Sprint S1 — Mar 1, 2027 (parked until gate review passes — do not pull forward)

1. af-south-1 staging environment wiring (Terraform, `ops/`)
2. GitHub Actions runner executes the CI gate; staging auto-deploys from main
3. Load test: k6 10k-fan burst, checkout p95 < 1.5s, zero oversell invariant probe
4. MVP per view 14 acceptance; **feature floor = Ticketmaster per R5** (blueprint views 27–31 capability catalogs are the minimum bar; Africa-first leapfrogs go beyond)
5. af-south-1 + EU DR topology live per `ops/README.md`

## C. Who does what next

**Build side (this sandbox, ready now, in order):**
1. ~~Clean-room repo hygiene pass (R5)~~ — done 2026-11-20, report filed
2. ~~Arm the Dec 1 monthly gate review~~ — done 2026-11-20 (runner + self-heal + registry; arming run GREEN)
3. ~~Package chaos-day drill #1 (Jan 26)~~ — done 2026-11-21: 7 scenario cards from the three runbooks + CD1 compounded capstone + runner (`ops/chaos/`); one-time automation armed for Jan 26 09:00 JST
4. Keep the gate console honest as signatures/dates land (monthly review auto-files reports to `ops/reports/`)

**Owner/vendor side (external dependencies — you):**
- Open G1 counsel engagement (hygiene audit + clean-room program ready to hand over); PSP pack legal review target Dec 18
- Start G2 entity + banking filings (they gate the safeguarded-account mandates G3 depends on)
- G4 hiring, G5 LOI outreach, G8 investor pack per the W12 calendar
