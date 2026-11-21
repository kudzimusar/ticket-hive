# Phase 1 long run — OPENED under founder directive (filed per Rule R7)

> **Date:** 2026-11-21 (Sat, 16:15 JST) · **Authority:** founder, in-session directive
> **Directive (verbatim):** "Lets start The Phase 1 long plan — Mar 1 → Sep 30, 2027
> (months 3–9) from now. Go on a long run. If we hit a target before the
> planned date, lets keep going."
> **Precedent:** the Phase 0 long-run campaign (field kit delivered ~11 weeks
> early under the same authority); change authority for the plan is
> founder sign-off only (Phase 1 runway header) — this directive is that sign-off.

## What the directive changes

1. **The S1 backlog is unparked — now.** Phase 1 plan view 4 parked S1 scope
   until the Feb 22–28, 2027 master gate review. The founder has explicitly
   directed the long run to start ahead of the Mar 1, 2027 opening (100 days
   early). Sprint execution begins immediately, in sprint order.
2. **Pull-forward rule (campaign rule, effective now):** when a sprint's
   acceptance demo passes, the next sprint opens immediately — no waiting for
   the calendar. Every date in the Phase 1 plan becomes a **no-later-than**
   bound, not a start gate. This is the directive's "if we hit a target before
   the planned date, lets keep going" encoded as an operating rule.
3. **Sandbox-representable scope executes now.** Everything that can be built,
   demonstrated and measured in this sandbox (CI gate, burst harness, deploy
   pipeline, event/inventory model, SSR discovery, promoter self-service,
   …) runs in sprint order without waiting.

## What the directive does NOT change (the honest boundaries)

1. **Phase 0's calendar remains armed and binding.** The Dec 1 monthly gate
   review, the Jan 26 chaos day, and the Feb 22–28 master gate review still
   fire and still decide **formal activation**. The Phase 1 runway stays
   honest: sprint acceptance demonstrated in-sandbox before that review is
   labelled **SANDBOX-VERIFIED**; the production-posture re-proof on
   af-south-1 (apply, hosted runner, staging auto-deploy) executes the moment
   owner-side credentials/gates land — it is the S1 residual, not a re-run.
2. **Owner-side items stay owner-side.** AWS account/credentials, the GitHub
   organization/hosted runner, PSP production credentials, and all Phase 0
   gates G1–G8 remain with counsel/COO/CTO/founder. Build-side prepares every
   artifact to fire-on-landing (Terraform, ci.yml, promotion runbooks — all
   already staged or authored in S1).
3. **Evidence honesty (R7) is not relaxed by speed.** Every sprint files its
   report with the acceptance criteria verbatim and a per-criterion verdict:
   PASS (sandbox-verified), STAGED (artifact ready, needs production posture
   or credentials), or FAIL. Partial passes are not cleared. The Sep 28–30
   exit review only counts what the evidence says.
4. **Clean-room (R5) and no-generalization rules carry unchanged.** All Phase 1
   work maps to named blueprint/master-plan views; the capability floor
   (views 27–31 / Phase 1 plan views 10–14) is the minimum bar.

## The opening move (this session, in sprint order)

| # | Item | Maps to |
|---|------|---------|
| 1 | Founder directive filed, runway → ACTIVE (long run), clearance ticker updated | R7 protocol |
| 2 | **S1-a** `ci.yml` (hosted-runner definition) + local CI runner executing the identical gate — fmt + clippy + 66 tests + web lint/typecheck — re-run GREEN with a freshly installed toolchain | S1 acceptance: "fresh clone → CI green" |
| 3 | **S1-b** 10k-fan burst harness against the live on-sale path (orders → waiting room → captcha-gated holds → payment → webhook), checkout p95 + zero-oversell invariant probe | S1/S8 acceptance: "10k-fan burst … checkout p95 < 1.5s and zero-oversell invariant probe" |
| 4 | **S1-c** Terraform af-south-1 + EU DR topology + S1 staging runbook (fire-on-landing) | S1 deliverable: "af-south-1 staging wiring (Terraform, ops/)" |
| 5 | **S1-d** Deploy pipeline demonstrated end-to-end (build → restart → health → smoke) | S1 acceptance: "staging auto-deploy demonstrated" (sandbox form) |
| 6 | **S2** Event + inventory model (zones, price tiers, venue-map JSON), 100-event seed, SSR discovery + event pages with all-in price preview, promoter self-service → live in discovery ≤ 1 min, p75 measurement | S2 acceptance (all four criteria) |

## Registries updated in the same commit (Rule R7 protocol)

- `platform/ops/phase1-runway.md` — state ARMED → **ACTIVE (long run)**, this directive recorded
- `src/components/ops/track-a-console.tsx` — CLEARANCES: P1 entry updated + long-run entry added (proof → this report)
- Sprint reports filed as each acceptance demo lands (`platform/ops/reports/sprint-s1-*.md`, `sprint-s2-*.md`)

**Verdict: LONG RUN OPEN.** Sprint order from here: S1 → S2 → … → S8 → GA →
ZW → ZA → Scale, each on its verbatim acceptance criteria, each pulling the
next forward the moment it passes.
