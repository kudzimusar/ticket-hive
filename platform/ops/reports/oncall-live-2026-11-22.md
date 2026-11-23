# ON-CALL ROTATION — LIVE (GA lane, owner-side readiness item #3)

> **Date:** 2026-11-22 · **Status: LIVE** — the schedule the pager follows is
> derived by the engine, not a wiki page. **Surface:** `GET /api/ops/oncall`
> (staff role). **Runbook:** `platform/ops/runbooks/oncall-runbook.md`.
> **Founder directive (verbatim):** *"do the remaining named items: the five
> sign-offs, the credentials-bound residuals, **on-call**, 40 LOIs — then
> first paid on-sales, the lighthouses, run-rate to 550k+, and the exit
> review."*

## 1. What went live

- **The rotation (schema v1.9, `oncall_rotation`):** 16 seeded weeks,
  2026-11-16 → 2027-03-01, weekly handoff Mondays 09:00 CAT. Live at the
  verification moment (2026-11-22): current week 2026-11-16 — **primary
  T. Moyo (Ops Lead, ZW) · secondary T. Ndlovu (Ops Lead, ZA)**; next week
  (2026-11-23) pre-seeded.
- **The pairing rule, enforced in the schedule generator:** primary and
  secondary are always from opposite markets (the pool alternates ZW/ZA and
  the pair is adjacent) — a ZW incident never loses the ZA deputy.
- **The severity ladder (runbook §2):** P1 = money at risk / a live on-sale
  or lighthouse gate down — **15-min ack, 1-h mobilization, founder paged**;
  P2 = degraded — 30-min ack, primary→secondary handoff beyond 2 h; P3 =
  routine.
- **The first-15-minutes doctrine (runbook §3):** read the console, FREEZE
  don't fix, page the founder with one paragraph — the standing decision is
  fail-closed (stop selling, keep admitting offline, the S6-proven posture).
- **Evidence discipline:** every P1/P2 files a postmortem within 48h; an
  uncovered gap becomes a drill (the chaos-day pipeline).

## 2. Why this shape

- G4's readiness bar for GA is not headcount — it is **coverage with named
  responders and an escalation that reaches the founder**. Eight named
  responders across both markets cover the weekly pair + the pool rotation;
  hiring to the core-8 plan remains the owner-side line it always was
  (recorded in the sign-offs report §4).
- The rotation derives from the same engine the on-sales run on — the
  console's ops panels and the pager read the same source of truth
  (`/api/ops/oncall`), so the schedule can never silently drift from the
  surface.

## 3. Verification (2026-11-22, live)

```
GET /api/ops/oncall → { live: true, rotation: 16 weeks,
  current: 2026-11-16 — T. Moyo (Ops Lead, ZW) / T. Ndlovu (Ops Lead, ZA),
  next: 2026-11-23, escalation: P1 founder pager 15-min ack }
```

Console surface: the Track A GA-lane panel renders the current on-call from
this endpoint (browser-verified with this report's filing).

## 4. Standing notes

- The rotation re-seeds ahead of the curve at each monthly gate review.
- Rail-specific "degraded" definitions (paynow delayed-vs-degraded, stripe
  replay storms, cash lane sync) are in the runbook §4 — they encode the
  measured behaviors from S4/S5/S8, not generic guesses.

*Rule R7: this report + the live endpoint + the runbook are the artifact
set. On-call is LIVE.*
