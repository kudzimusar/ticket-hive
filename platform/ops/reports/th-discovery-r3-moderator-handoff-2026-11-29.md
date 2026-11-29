# TH-DISCOVERY-RELEVANCE-MAP-01-R3 — Moderator Continuity Handoff

**Date:** 29 November 2026
**Task:** TH-DISCOVERY-RELEVANCE-MAP-01-R3 (Issue #7)
**Branch:** `work/th-discovery-relevance-r3-20261129`
**Parent:** `work/th-prospect-catalogue-staging-20261129` @ `063b4f9e56fe9331cfa51e5d593db28a1419d98f` (itself: main `6198cfd` → !10 `b034154` → !11 `58f2c88` → staging `063b4f9`)
**Candidate HEAD:** `d0c93de3340d6c31f74451c5cf8f1dce5681f36a` (implementation commit `cb36eab` + the handoff-correction commit `d0c93de`); the working tree is clean and the remote ref matches.
**Delivery:** Draft MR targeting `work/th-prospect-catalogue-staging-20261129` (the direct base, so the diff shows ONLY the R3 changes). GitHub mirror carries the same tree content on the same branch name (single mirror commit; see §5).

## 1. What is on the branch

45 files, ~4.7k insertions:

- **Server (engine-core):** `src/discovery/{lifecycle,ranking,geo,media}.ts` (new); `src/db.ts` schema v3.1 (11 additive events columns, `event_media_assets`, `series_follows`); `src/index.ts` (lifecycle-aware `/api/events`, `/api/events/finished`, `/api/discovery/series/:extid`, `/api/discovery/map`, `/api/catalog/media-assets`, rights-aware `publicEvent`); `src/auth.ts` (9 new staff RBAC keys).
- **Catalogue:** 7 new registry tables + 7 entity types + 8-tab expansion adapters + id-tolerant payloads with `extras_json` preservation; 8 staff read routes + the prospect-pipeline route; ACCEPT_PHASES/DOMAIN_TABLE/REF_ENTITY extensions.
- **Client:** `finished-view.tsx`, `event-map-view.tsx` (new); kit FINISHED ribbon + text-led cards + finished EventCard; home upcoming-first + "Previously on TicketsHive"; EventScreen finished journey (ribbon, no CTAs, previous/next editions); search finished mode; mega-menu Finished/Map entries; engine.ts contracts + fetchers.
- **Staging:** `scripts/uat/stage-prospect-catalogue.ts` phase 4b (discovery-axis convergence + media-registry seeding; registry end-date join; completion evidence).
- **Tests/evidence:** `tests/discovery-r3-policy.test.ts` (26), `tests/catalog-expansion-r3.test.ts` (7), the synthetic 23-tab expansion fixture + generator, and the six §13 report files with 9 UAT screenshots.

## 2. CI / pipelines

GitLab CI could not be exercised from this environment (the last inspected pipeline for !11 was blocked by the namespace compute quota — unchanged). **All tests were executed locally with Bun, per-file** (the documented harness contract): new suites 33/33 green; pre-existing s01–s08 + probe 103/103 green per-file; the combined single-process run's cross-file interference is identical on the unmodified base (pre-existing). The Draft MR's pipeline result is pending quota.

## 3. Accepted tests and unresolved defects

- Accepted: T01–T12, T14–T25 (see the execution-plan matrix and the UAT report).
- Blocked: **T13 (real expanded-workbook reconciliation)** — File B binary never delivered; adapter proven with the synthetic fixture only.
- Open (non-defects, by design): no approved artwork exists to render (fail-closed TEXT_ONLY is the correct state until permissions land); map uses the built-in projection canvas (MAP_PROVIDER seam reserved for MapLibre — no external service enabled).

## 4. Decision gates for the moderator

1. Confirm the R3 policy tests + UAT evidence satisfy the acceptance matrix (self-reported; independent exact-head review required — do not accept self-certification).
2. Resolve the File B handoff (blocker B-1) — then import, reconcile to the §3.1 expected counts, and re-run T13.
3. Decide the MR target chain: merge order remains !10 → !11 → staging branch → this MR (or rebase per the moderator's integration preference).

## 5. Remotes

- **GitLab (governing):** branch pushed; Draft MR opened against the staging base. Exact SHAs in the MR description.
- **GitHub mirror: PUSH FAILED — recorded per directive §15 rule 5.** The GitHub plugin's write surface (branch creation, file push) failed repeatedly during the delivery window (the plugin stopped answering even read calls mid-session), and this environment holds no GitHub credentials for a direct `git push` (unauthenticated read access works; pushes require auth). Fallback artifact: `download/th-discovery-r3-d0c93de.bundle` (verified) — `git fetch /path/to/th-discovery-r3-d0c93de.bundle work/th-discovery-relevance-r3-20261129:work/th-discovery-relevance-r3-20261129 && git push github work/th-discovery-relevance-r3-20261129` from an authorized machine (GitHub `main` already carries the required base 6198cfd). `main` on both remotes remains `6198cfd` (untouched). The Owner should re-run the mirror push from the Mac or re-authorize the GitHub plugin.

## 6. Next authorized task (proposal)

1. Owner delivers File B → import + reconcile + T13 close-out (agent: catalogue/integration specialist; evidence: reconciliation report addendum with the §3.1 count table filled).
2. Owner authorizes the artwork-rights campaign → OFFICIAL_UNCLEARED research rows begin; per-event permission requests logged with references.
3. Independent exact-head review of this MR → ACCEPT/REMEDIATE decision recorded.
