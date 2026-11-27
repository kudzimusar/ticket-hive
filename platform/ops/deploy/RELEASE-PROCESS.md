# TicketHive Release Process — build → protected preview → acceptance → release

**Programme:** TH-CATALOG-INGEST-UX-01 (Section 1 deliverable)
**Date:** 2026-11-27
**Status:** BINDING operating process (amends `platform/ops/deploy/deploy.sh`; supersedes the informal "workspace snapshot" publishing that the deployment-reconciliation report found)
**Scope:** how ANY TicketHive runtime reaches a browser-accessible URL, and why MR !5 is deliberately not on the published URL yet.

---

## 1. The process (all environments)

| # | Stage | Command / mechanism | Record it leaves |
|---|---|---|---|
| 1 | **Build identity stamp** | `bun platform/ops/deploy/write-build-info.ts` (deploy.sh runs it first; CI can override with `BUILD_SHA/BUILD_BRANCH/BUILD_TIME` env) | `build-info.json` — `{sha, branch, built_at, source, dirty}` — read at runtime by the web footer badge (`src/lib/build-info.ts`) AND the engine (`/api/health` → `build`) |
| 2 | **CI-green gate** | `bash platform/ops/ci/run-ci.sh` (sandbox) / GitLab CI `vault` + `lint` + `test` stages (mirror) | pipeline run (sandbox log / GitLab pipeline URL) |
| 3 | **Assemble the runtime** | engine `bun src/index.ts` (:3021) + web `next dev` or `next build && next start` (:3000), same-origin proxy `/api/engine/*` | engine boot log + `/api/health` self-report |
| 4 | **Protected preview** | the z.ai space preview URL bound to this workspace, served from the sandbox stack; BOH gated by the staff gate (`/?staff=1`, demo-bearer or real session); submission surface self-gates by manage keys | the preview URL + `/api/health` build block (the reviewer checks the badge matches the expected SHA) |
| 5 | **Acceptance (the 8 gates)** | TH-CATALOG-INGEST-UX-01 §8 checklist, evidenced under `platform/ops/reports/` | dated gate report + battery results + browser captures |
| 6 | **Release authorization** | Owner's explicit GO, recorded (runway decision / founder word) | runway decision row |
| 7 | **Merge & publish** | MR !5 un-drafted → merge to `main` (protected) → `deploy.sh` appends the immutable deploy record | `platform/ops/deploy/deploys.jsonl` entry with full `build` identity |

**Non-negotiables baked into the mechanism:**

- The runtime **identifies itself**: footer badge (web) + `/api/health` `build` block (engine). "Which build is live?" is answered by the page, not by inference.
- **No deploy rides a red CI** (deploy.sh refuses).
- **Draft MRs never reach a published runtime.** The published URL is built from `main` (or an Owner-authorized release branch) only.
- **Sandbox preview URL lifecycle is honest:** the z.ai preview is served from the session's workspace; when the session is recycled the URL sleeps until the stack is re-run. It is a PREVIEW, not a production deployment — that is exactly why the acceptance gate is "reviewer opens the real preview URL and verifies", not "trust the old URL".

## 2. Why Draft MR !5 is not on the published URL (the reconciliation findings)

1. **MR !5 is a DRAFT with explicit release-control holds** (`Draft: TH-CATALOG-INGEST-UX-01-LR01-R2`): main merge HELD · deploy HELD · publication HELD — by design, pending the §8 security and real-data gates. Nothing was ever deployed from the branch.
2. **The published URL (`https://k1ew79u8pww1-d.space-z.ai/`) is a workspace-snapshot preview**, not a CI product: it was served from the sandbox stack of an earlier session (the r2-era working tree, matching the r2 baseline captures: 114 catalog events, 22 sports, 0 cricket). There is no CD pipeline from GitLab to the z.ai preview — `deploys.jsonl` records only the sandbox pipeline (one entry: 2026-11-21 @ 71b663f, before the catalogue work).
3. **The preview is currently DOWN** (platform edge returns `Error 408 / {"detail":"请求超时"}`): sandbox processes do not survive session recycling, so a preview URL only serves while its session's stack runs. The Owner's observation ("already-submitted catalogue features not appearing on the published site") is the combination of (a) the preview serving the pre-MR snapshot and (b) the preview since going dark.
4. **Remediation shipped with this change set:** build self-identification (badge + health), the stamped deploy record, and THIS documented process — so the next published runtime is reconcilable by construction.

## 3. Reviewer acceptance protocol (gate 7 of §8)

1. Open the live preview URL (provided in the delivery report; served by the current session's stack).
2. Scroll to the footer — read the **build badge**; confirm the SHA matches the reported HEAD of the MR branch.
3. `GET /api/engine/health` — confirm `build.sha` agrees with the badge (web and engine from the same source).
4. Open `/?view=submit` — the five submission paths, the template download, the status tracker.
5. Open `/?staff=1` — sign in with the authorized credentials (demo admin/staff or issued session) — Catalogue workspace → **Public submissions** — the seven review panels.
6. Cross-check the immutable record: `platform/ops/deploy/deploys.jsonl` (the deploy entry) and `git log` (the branch HEAD).

## 4. Change log

- 2026-11-27: introduced (TH-CATALOG-INGEST-UX-01 §1) — build-info stamp, self-identifying runtime, enriched deploy record, this document.
- Prior state: informal workspace-snapshot publishing; single deploy record from 2026-11-21 @ 71b663f; no runtime self-identification (reconstructed in the deployment-reconciliation report, 2026-11-27).
