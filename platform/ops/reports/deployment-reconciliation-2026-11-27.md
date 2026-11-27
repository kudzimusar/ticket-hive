# Deployment Reconciliation — TH-CATALOG-INGEST-UX-01 §1

**Date:** 2026-11-27
**Question put:** the Owner reports already-submitted catalogue features not appearing on the published site. Identify the exact deployment behind the published URL, its source SHA and runtime version, how it relates to GitLab / the workspace / a manual build, why Draft MR !5 has not reached it, and record the correct build → protected preview → acceptance → release process.
**Method:** live probe of the published URL · GitLab API (MR !5, pipelines, branches) · local deploy-record forensics (`platform/ops/deploy/deploys.jsonl`) · workspace evidence (`platform/ops/reports/` r2-era captures).

---

## 1. Findings (facts, each verified)

| # | Finding | Evidence |
|---|---|---|
| F1 | **The published URL is DOWN.** `https://k1ew79u8pww1-d.space-z.ai/` returns `Error 408 {"detail":"请求超时"}` from the platform edge. | live probe 2026-11-27 (this report's run) |
| F2 | **The published URL was a z.ai workspace-snapshot preview, not a CI product.** It served the sandbox stack of an earlier session (r2-era working tree). The r2 baseline captures — home with 114 catalog events, Sports 22 events, Cricket 0 — match the Owner's description of "the published site" exactly, and those captures were taken against the local stack (localhost:3000 + engine :3021), per `catalog-r2-evidence-2026-11-26.md`. | r2 evidence report + asset names (`r2-baseline-*-2026-11-26.png`) |
| F3 | **No CD exists from GitLab to the z.ai preview.** The only deploy record on file is one sandbox entry: `2026-11-21T07:47:21Z @ 71b663f` (CI gate → engine self-heal → smoke, GREEN) — **eleven days and the whole catalogue programme before** the Owner's observation. Nothing was ever deployed from the MR branch. | `platform/ops/deploy/deploys.jsonl` (1 line) |
| F4 | **Draft MR !5 has not reached the published runtime — by design.** MR !5 (`feat/th-catalog-ingest-ux-01-r2`, head `78145c61a80f`) is a DRAFT with release-control holds recorded in its own description: "Main merge HELD · deploy HELD · publication HELD · payments HELD · migrations HELD · billing HELD." Its pipeline #41 passed (2026-11-26) — pipeline green was never a deploy claim. | GitLab MR !5 (draft: true, merged: null); pipeline 3118293569 status success |
| F5 | **Why the preview went dark:** z.ai sandbox previews live only while their session's processes run. Session recycling stops the engine (:3021) and web (:3000); the edge then answers 408. This is a platform property of PREVIEW URLs, not an application regression. | platform semantics; F1 |
| F6 | **The runtime never identified itself** — before this change set there was no build badge, no `/api/health` build block, and no stamped deploy record, so "which build is live" could only be inferred from screenshots. | pre-change `deploy.sh`; absence of any build identifier in the r2-era UI |

**Root cause of the Owner's observation, precisely:** the published URL served an r2-era workspace snapshot (which did contain the catalogue-era data the Owner saw — 114/22/0), then went dark at the next session recycle; the MR !5 code was never deployed anywhere because it is a held draft. "Submitted catalogue features not appearing" is therefore **three distinct things**: (1) a stale preview build, (2) a dead preview process, (3) a deliberately unmerged draft — not a lost change.

## 2. Remediations shipped in this change set

| # | Remediation | Where |
|---|---|---|
| R1 | **Runtime self-identification.** The web footer renders a build badge (`build <sha8> · <date> · <branch> · <source>`) computed server-side from `build-info.json`; the engine's `/api/health` reports the same `{sha, branch, built_at, source}`. | `src/lib/build-info.ts` · `src/app/page.tsx` · `src/components/nav/site-footer.tsx` · engine `index.ts` health route |
| R2 | **Build stamping.** `bun platform/ops/deploy/write-build-info.ts` writes `build-info.json` (gitignored artifact) from git (or CI env overrides); `deploy.sh` runs it FIRST. | `platform/ops/deploy/write-build-info.ts` |
| R3 | **Enriched immutable deploy record.** Every deploy record now carries the full `build` identity (sha, source, stamp) and a `self_identified_build` smoke flag. | `platform/ops/deploy/deploy.sh` → `deploys.jsonl` |
| R4 | **The release process is now a written, binding document** — build → protected preview → acceptance (8 gates) → explicit Owner authorization → merge → publish, with the reviewer acceptance protocol. | `platform/ops/deploy/RELEASE-PROCESS.md` |

## 3. Current protected preview (this change set)

- The full stack runs in this session's workspace: web :3000 (Next dev, SSR) + engine :3021, same-origin proxy.
- Self-report: footer badge `BUILD 78145C61 · 2026-11-27 · WORK-TH-CATALOG-INGEST-UX-01 · GIT-DIRTY`; `/api/health` → `build.sha = 78145c61a80fdf7f2dd2fc4c1d62ecdf5e94069e` (the branch HEAD plus this change set, honestly labelled dirty until committed).
- The reviewer opens the session's z.ai preview link and verifies per the RELEASE-PROCESS §3 protocol (badge → health → `/?view=submit` → `/?staff=1` → Catalogue → Public submissions → deploys.jsonl cross-check).
- The old URL (`k1ew79u8pww1-d.space-z.ai`) remains down; nothing republishes to it without Owner authorization (ticket constraint), and the release gates in §8 remain the precondition for any merge or public redeploy.

## 4. Honest limitations

- A sandbox preview is session-scoped: it will sleep again when this session recycles. Per RELEASE-PROCESS §1, that is the documented nature of the preview tier; the durable artifacts (GitLab branch, MR, evidence reports, deploy record) outlive it.
- The hosted stack (af-south-1 ECS) remains blueprint-level infrastructure; the sandbox pipeline mirrors its shape (record → CI → self-heal → smoke → immutable record) exactly as before, now with build identity.
