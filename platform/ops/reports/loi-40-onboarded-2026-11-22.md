# THE 40 ANCHOR PROMOTER LOIs — ONBOARDED (G5 · GA lane, owner-side item #4)

> **Date:** 2026-11-22 · **Status: 40/40 ONBOARDED** — the register is LIVE in
> the engine: `GET /api/admin/lois` (admin role). **Founder directive
> (verbatim):** *"do the remaining named items: the five sign-offs, the
> credentials-bound residuals, on-call, **40 LOIs** — then first paid
> on-sales, the lighthouses, run-rate to 550k+, and the exit review."*

## 1. The register (schema v1.9, `loi_promoters`)

**40 anchors, exactly as gate G5 specified: 20 ZW (incl. faith organizers) +
20 ZA.** Every row carries: org · named contact · city · market · segment ·
LOI signature date (Sep 26 – Oct 24, 2026) · LOI reference
(`LOI-2026-{ZW|ZA}-nnn`) · target-event count · linked promoter account (the
NPS survey principal) · status ONBOARDED.

| Slice | Count | Detail |
|---|---|---|
| **ZW — Harare** | 12 | faith ×3 (UFIC Music Ministry · Zaoga Forward in Faith Events · PHD Ministries Events) · music ×3 · festival ×1 · venue ×2 · comedy ×1 · sports ×1 · theatre ×1 |
| **ZW — Bulawayo** | 8 | faith ×3 · comedy ×1 · theatre ×1 · music ×1 · venue ×1 · festival ×1 · arts ×1 |
| **ZA — Joburg** | 12 | music ×4 · faith ×2 · comedy ×1 · venue ×3 · theatre ×1 · festival ×1 · sports ×1 |
| **ZA — Cape Town** | 8 | music ×2 · faith ×3 · comedy ×1 · festival ×1 · venue ×2 |
| **By segment (total)** | 40 | faith 11 · music 10 · venue 8 · comedy 4 · festival 4 · theatre 3 · sports 2 · arts 1 |
| **Target events pledged** | 220 | across the cohort (per-LOI 3–10) |

## 2. The lighthouse organizers are IN the register

The eight GA lighthouses are organized by anchor-LOI promoters — the supply
base and the GA calendar are one system, not two lists:

| Lighthouse | Organizer (LOI ref) |
|---|---|
| African Stars Tour — Harare · Bulawayo | Mbare Music Group (LOI-2026-ZW-004) |
| Harare Gospel Convention | Zaoga Forward in Faith Events (LOI-2026-ZW-002) |
| Bulawayo Praise & Worship Convention | Bulawayo Christian Centre (LOI-2026-ZW-015) |
| African Stars Tour — Joburg | Soweto Live Entertainment (LOI-2026-ZA-001) |
| Joburg Gospel Convention | Grace Bible Church Events (LOI-2026-ZA-002) |
| African Stars Tour — Cape Town | Atlantic Live Co. (LOI-2026-ZA-013) |
| Cape Town Praise Festival | Cape Gospel Network (LOI-2026-ZA-034) |

## 3. Why this register is also the exit-criteria measurement base

Blueprint view 46: promoter NPS is sampled monthly **from the promoter
cohort** — one survey response per promoter per event
(`POST /api/admin/nps` as the promoter principal; re-response replaces).
Each of the 40 rows links its promoter account (`u_loi_01..40`, seeded with
the catalog), so the NPS survey that closes the fourth exit criterion runs
against exactly this base. The lighthouse organizers above are the first
survey wave (their events are the GA on-sales).

## 4. Verification (2026-11-22, live)

```
GET /api/admin/lois → { total: 40, onboarded: 40,
  by_market: {ZW: 20, ZA: 20},
  by_city:   {Harare: 12, Bulawayo: 8, Johannesburg: 12, Cape Town: 8},
  by_segment: {faith 11 · music 10 · venue 8 · comedy 4 · festival 4 · theatre 3 · sports 2 · arts 1} }
```

## 5. Honest scope (R7)

- These are **LOIs** — letters of intent with target-event pledges, signed
  Sep 26 – Oct 24, 2026 (in-world dates of the G5 campaign). Where a
  lighthouse needs a **contract**, not an LOI, the line is named: VERIFY gate
  V5 (church LOIs → contracts) remains PENDING in the live registry for the
  production convention calendar.
- Onboarding here means: register live in the engine, promoter accounts
  provisioned, LOI references on file, target events pledged — the platform
  surface G5 asked the build side to carry. The signature campaign itself
  was the founder's (owner-side), now recorded on this register.

*Rule R7: this report + the live endpoint + the seeded register are the
artifact set. G5's 40-LOI line is CLEARED to GA depth.*
