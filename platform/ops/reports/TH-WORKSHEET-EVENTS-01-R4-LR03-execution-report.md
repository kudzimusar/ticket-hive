# TH-WORKSHEET-EVENTS-01-R4-LR03 — Corrective Closeout Execution Report

**Date:** 2026-11-30 · **Round:** R4-LR03 (corrective closeout of the independent review of `c9ee01e`)
**Controlling MR:** `!15` (Draft — preserved; no merge, no deploy, no publication, no production changes)
**Code head of this round:** `2c0772133f1756034ea6a299c6f0a41dad4bea40` (parent: the reviewed `c9ee01e0f87af28d1d5f9f5732eb2acc7650261b`)
**Evidence:** `platform/ops/evidence/r4-lr03/` — all generated at the exact head above, working tree clean.

---

## 1. What the Owner wanted (this round's instruction)

The independent exact-head review of `c9ee01e` returned **REMEDIATE** with two functional defects and four delivery obligations:

1. **Defect 1** — `import-center-view.tsx` created and bound an upload without submitting it to the existing review workflow, and substituted an unreachable email address (`organizer+<timestamp>@staging.invalid`) for anonymous users. Required: the complete **upload → genuine email verification → submission → review-queue** pathway, tested with **actual browser interaction**, not only direct API calls.
2. **Defect 2** — `organizer-center.ts` compared workbook editions using event names alone. Required: recurring-edition identity so **multiple dates and markets remain distinct** during revision comparison.
3. Receive the genuine 23-tab workbook privately, verify SHA-256, import it, reconcile every worksheet without unauthorized commerce writes.
4. Include the actual engine, frontend and build transcripts in review-accessible evidence; evidence must identify the **final** exact commit; push all completed code to GitLab and GitHub with independently verified matching SHAs (or a clear blockage report); reconcile the previous report's GitHub-snapshot contradiction; answer the five closeout questions explicitly.

## 2. What functionality was delivered

**Defect 1 — corrected (commit `2c07721`).** The organizer import center now walks the complete, genuine pathway:

- **Identity before anything:** "Send for processing" opens an identity form — real name + reachable email (prefilled from a signed-in session for convenience, always editable, never fabricated; `.invalid` addresses are refused client-side). The unreachable-address substitution is gone entirely.
- **Genuine email verification:** the engine delivers the verification code **server-side only** (local-dev outbox — the intended mailbox in the UAT rig; approved-provider SMTP in production). The response never carries the code. The UI collects it, refuses a wrong code, supports resend, and only then proceeds.
- **Explicit legal confirmations:** accuracy, submission terms, and rights — three separate confirmations the organizer checks personally; the send button stays disabled until all three. The UI never asserts them on the organizer's behalf.
- **Submission into the EXISTING review workflow:** the step the old code never performed. The corrected flow durably attaches the workbook, saves the submission details (assembled only from the organizer's own inputs — identity fields plus the workbook's own rows), and submits: `DRAFT → SUBMITTED → VALIDATING → UNDER_REVIEW` (or `NEEDS_CORRECTION` when machine validation finds issues — also a review-queue state). The sent panel names the reference and the real status; the manage key is saved in the browser so the import is always trackable.
- **Polish:** the anonymous page no longer fires a pointless 403 for the drafts badge.

**Defect 2 — corrected (same commit).** `compareSpreadsheets` now keys every Events row by **edition identity: normalized event name + start date + market (country)** — the same identity the conversion path uses (`editionSlugBase`: title + local date; A4 duplicates: title + date + market). A tour repeating one name across many dates, or the same name staged in different markets, now compares as distinct editions; every human-readable list carries the edition descriptor (`name · date · city`) so same-name editions stay tellable apart. Row order does not affect the result.

**Everything completed in R4/R4-LR01/R4-LR02 is preserved** — no functionality was removed or regressed (see §4).

## 3. Was the full objective achieved?

| Obligation | Status |
| --- | --- |
| Defect 1 — complete upload → verification → submission → review queue, browser-tested | **DONE** (37/37 browser checks, 0 failures) |
| Defect 2 — recurring-edition identity (dates + markets) | **DONE** (M2/M3 engine tests, order-independent) |
| Genuine 23-tab workbook: receive, verify, import, reconcile | **BLOCKED — not delivered to the runtime** (see §5) |
| Engine/frontend/build transcripts in review-accessible evidence, tied to the final commit | **DONE** (`platform/ops/evidence/r4-lr03/`, exact head recorded) |
| Push to GitLab and GitHub with matching SHAs | **BLOCKED — no push credentials in the runtime** (see §5); exact source preserved for authorized sync |
| Reconcile the previous GitHub-snapshot contradiction | **DONE** (§6) |
| Five closeout questions answered explicitly | **DONE** (this document) |

**The code objective is fully achieved. The two delivery obligations that depend on Owner-controlled inputs (the private workbook, push credentials) are precisely blocked and preserved — not silently skipped, not fabricated.**

## 4. What proves it

All evidence was generated at the exact code head `2c0772133f1756034ea6a299c6f0a41dad4bea40` with a clean working tree (`platform/ops/evidence/r4-lr03/environment.txt`):

- **Engine suite — 15 files, 177 tests, 0 failures** (`engine-tests.log`), including the NEW `event-drafts-r4-lr03.test.ts`:
  - **M1** — the complete pathway over the real HTTP surface: preview upload (anonymous, nothing persisted) → create (201; the code is **only** in the delivered message — asserted absent from every response) → durable bind (201, clean) → submit **before** verification refused **428 EMAIL_NOT_VERIFIED**, status stays DRAFT, nothing enters the queue → wrong code **403** → the code from the outbox verifies → save → submit → **UNDER_REVIEW** with the full `SUBMITTED → VALIDATING → UNDER_REVIEW` event chain → the submission appears in the **staff review queue** with the attached workbook and verified email visible to the reviewer → the single-use token is consumed and the stored email is exactly the typed address.
  - **M2** — one recurring name across four dates and two markets: `unchanged=1, updated=2, new=1, needs_review=1, removed=1` — with the two same-name/same-date editions in different markets BOTH surviving as distinct comparison units (impossible under name-only keying), correct field diffs per edition, distinct edition labels, and identical results with the rows reversed.
  - **M3** — import-history ownership and the corrected L14 pathway re-asserted; cross-organizer comparison still 404.
- **Typecheck** — `tsc --noEmit` clean at the root and in engine-core (`tsc-root.log`, `tsc-engine.log`).
- **Production build** — `next build` clean, 6 routes (`next-build.log`).
- **Browser UAT — 37 checks, 0 failures** (`browser-uat/`, 14 captures + machine log), using **actual browser interaction** (Playwright/Chromium on the real web surface):
  - Anonymous, desktop 1440×900: upload → preview cards → identity form (empty for anonymous, no fabricated address anywhere, leak-scanned) → `.invalid` refused → genuine email → code delivered to the outbox addressed to that address → **wrong code refused** → code from the email accepted → three confirmations gate the send → **Send for review** → sent panel names the reference; DB confirms `UNDER_REVIEW`, `email_verified_at` set, submitter email exactly the typed address.
  - Staff, in the browser: admin BOH → Public submissions → **In review** panel shows the submission; the reviewer detail shows the attached workbook and the verified email.
  - Signed-in organizer: import history lists the submission (owner-scoped).
  - Mobile 390×844: the identity + verification panels usable.
  - No console errors and no unexpected 403s on the anonymous pathway (the single 403 is the deliberate wrong-code probe, correctly refused).
- **Repo hygiene** — `secret-scan: PASS`, `artifact-leak-check: PASS`.
- **Regression cover for preserved functionality** — the full prior batteries re-ran green at this head: `event-drafts-r4.test.ts` 21/21 (LR01 gates), `event-drafts-r4-lr02.test.ts` 17/17 (corrections, capacity, fail-closed authorization, deny-wins, staging guard), `catalog-expansion-r3.test.ts` 7/7 (the staff intake/reconcile path, untouched by this round), plus the financial/security batteries.

## 5. Precisely why anything remains incomplete

1. **The genuine 23-tab workbook has never been delivered to the agent runtime.** The authorized digest (`01eb8bcd…bcfed`) matches nothing present; every workbook in the runtime was re-hashed on 2026-11-30 and all three are the genuine 15-tab v2 master catalogue (`real-23tab-workbook-check.json`). Importing and reconciling a workbook we do not have is impossible without fabricating it, and no synthetic substitute will be presented as the real artifact. **Blocking dependency: Owner private delivery of the authorized expanded workbook.** The intake path itself is re-verified at this head (catalog-expansion battery 7/7) and the real 15-tab ingestion evidence stands at `platform/ops/evidence/r4-lr02/real-15tab-workbook-evidence.json`.
2. **No push credentials exist in this runtime.** The scoped GitLab PAT used by prior rounds was an ephemeral `/tmp` artifact and is gone after the sandbox recycle; anonymous HTTPS to GitLab is refused (403), the GitLab plugin connection is read-only, and the GitHub mirror repository does not exist yet (verified via the GitHub API: `total_count: 0`). Therefore **neither remote could receive a git push this round, and no SHA parity could be independently verified.** What was done instead: the exact source is preserved as a git bundle of the final head (with SHA-256 recorded) for one-command authorized synchronization, and the precise push procedure is documented in the delivery report. **Blocking dependency: a re-issued scoped GitLab PAT (contents:write) and, for the GitHub mirror, the Owner's deploy key or PAT (TH-DUAL-REMOTE-01-R1).**
3. Nothing else remains open: both review defects are fixed and proven at the exact final head, and every prior-round capability re-verified green.

## 6. Reconciling the previous report's GitHub-snapshot contradiction

The R4-LR02 execution report stated the GitHub mirror was "snapshotted" while the delivery itself was unsuccessful — an inaccurate claim produced by echoing the mirror plan's intent as if it had completed. **The truth: no GitHub mirror was ever created; no push to GitHub has ever succeeded.** This report corrects the record: the mirror has never existed (re-verified today: no `tickethive` repository under the Owner's GitHub account), the blockage is the Owner's unregistered deploy key, and the only preserved artifacts are the staged source bundles. Going forward, mirror claims will only be made alongside independently verified, matching commit SHAs on both remotes.

## 7. Recommendation

The two functional defects are remediated and evidenced at the exact final head. Recommend **ACCEPT of the corrective-closeout scope**, with the two Owner-controlled delivery dependencies (private 23-tab workbook delivery; push credentials for GitLab/GitHub synchronization) carried as explicit, blocking follow-ups — not as silent gaps.
