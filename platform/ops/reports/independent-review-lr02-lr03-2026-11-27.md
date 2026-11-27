# Independent review record — TH-CATALOG-INGEST-UX-01-LR02/LR03

**Date:** 2026-11-27 · **Candidate:** `1f5d061e70ad026d2bd19d6251fb020ea04acbc6` (branch `feat/th-catalog-ingest-ux-01-r2`, parent `1df350b` = MR !5 head) · **Reviewer:** a fresh agent that did not implement any of the corrections (adversarial brief: "try to break the claims").

## Disposition: **ACCEPT**

## What the reviewer independently executed (summary)

1. Source integrity: HEAD `1f5d061`, clean tree; workbook sha256 `979c9dda…7a577cb` exact match.
2. Typechecks: root + engine both zero errors.
3. Fixture contracts: R2 36/36 · MASTER_V2 67/67 — both 0 failures.
4. Real workbook convergence: MASTER_V2, 970 read · 958 accepted · 0 quarantined · 0 invalid · 5 review-tier · 12 doc dupes; reason codes only DOCUMENTATION_ROW/DUPLICATE_ROW/SOURCE_PROFILE_MASTER_V2.
5. Scratch-DB import: idempotent (second preview `created=false`), 923 accepted, registry 110 orgs / 182 series / 923 external_refs; **independent sqlite query confirmed the import wrote zero events rows** (5 seed events, all PUBLISHED; `platform_meta` marker present).
6. Security battery: **50 PASS · 0 FAIL, GREEN** — and the reviewer read every assertion first, confirming B1b (token absence), I2 (8 distinct spoofed XFFs share one socket-derived bucket — only 3×429 possible), N1/N2, J5, K1 (public predicate checked *after* an approval) are genuine.
7. Code inspection confirmed every mechanism (client-ip fail-closed semantics; token only inside the .eml; no token in any json() response; setSpreadsheet atomic replace; TH_ENV gate; marker-guarded backfill; requestIP wiring; the Next proxy replacing caller XFF with exactly one resolved entry; no events writes anywhere in src/submissions/).
8. No private data committed: fixtures verified synthetic; real workbook emails/phones extracted and `git grep`'d — **0 hits**.
9. The reviewer's OWN negative spot-checks (beyond the battery):
   - 10 interleaved creates at depth 0 (5 random multi-hop XFF, 5 no header): exactly 5×201 + 5×429 — one shared bucket.
   - Token absence verified on EVERY response shape it could reach — including the resend **success** path (a gap it identified in battery M2, then closed itself): zero token occurrences in submitter view, reviewer list/detail/audit, attachments.
   - Triplicate-rows upload: preview `ok:true` (duplicates are warnings) but binding `ok:false` with events-identity errors on rows 2 & 3; submit blocked NEEDS_CORRECTION naming the cross-sheet problems.
   - Binding a spreadsheet to an UNDER_REVIEW submission → 409 NOT_EDITABLE (reviewed artifact cannot be swapped post-submit).
   - `TH_ENV=public` + `TH_SUBMISSION_MAIL_MODE=disabled`: demo-admin 403, create 503 VERIFICATION_UNAVAILABLE (fail-closed).

## Non-blocking LOW observations (recorded for the follow-up queue)

1. The anonymous `/api/submissions/upload` preview returns rows/summary without the cross-sheet `relationships` object, and row duplicates are warnings — a triplicate file previews `ok:true` while the binding correctly reports `ok:false` (submit still blocked; UX predictability nit).
2. `lr03-uat-evidence-2026-11-27.md` names one real org ("Unplugged Zimbabwe") and `real-workbook-reconciliation-2026-11-27.md` carries the Owner's Drive file ID — pointers/names only, no row data; the org name also predates this commit in the committed R2 fixtures. Owner may scrub before any wider exposure.
3. `tests/submissions-battery.sh` `tee -a`'s its evidence log into the repo tree, so local runs dirty the work tree (CI-safe; the evidence file is the point).

## Confidence notes (reviewer's own)

- The "tokens never in API responses" claim now holds on every reachable response shape (create, verify, resend both paths, save, submit, withdraw, submitter view, reviewer list/detail/audit, attachments).
- Depth>0 XFF trust is only as safe as the network topology guaranteeing the proxy is the sole direct client — documented in-source, default depth 0, out of scope for the hold (no public deploy).

---

## Post-review publication record — where and how to access this in GitLab (moderator guide)

**Published 2026-11-27 (post-ACCEPT):** the branch `feat/th-catalog-ingest-ux-01-r2` was pushed to GitLab, advancing `1df350b → 54ba6e0` (fast-forward). `1f5d061` is the reviewed implementation commit; `54ba6e0` and any later post-review commits are documentation-only — verify with `git diff 1f5d061..origin/feat/th-catalog-ingest-ux-01-r2 --stat` (only `platform/ops/**` files may differ).

### Access points (project is PUBLIC — no credentials needed to read)

| Item | Where |
|---|---|
| Project | https://gitlab.com/Kudzimusar/tickethive |
| **Draft MR !5** (this delivery; merge HELD) | https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/5 |
| Branch | `feat/th-catalog-ingest-ux-01-r2` (target `main`, untouched) |
| Reviewed candidate SHA | `1f5d061e70ad026d2bd19d6251fb020ea04acbc6` |
| CI pipelines for this branch | https://gitlab.com/Kudzimusar/tickethive/-/pipelines?ref=feat/th-catalog-ingest-ux-01-r2 |
| File-by-file diff vs `main` | MR !5 → *Changes* tab |

### How to re-verify locally (mirrors CI exactly; needs git, bun ≥1, python3, curl)

```bash
git clone https://gitlab.com/Kudzimusar/tickethive.git && cd tickethive
git switch --detach 1f5d061        # the reviewed candidate
                                  # (or: git switch feat/th-catalog-ingest-ux-01-r2 for the record head)
bun install --frozen-lockfile
cd mini-services/engine-core && bun install --frozen-lockfile && cd ../..
bun run lint                                        # eslint clean
(cd mini-services/engine-core && bun src/catalog/intake-verify.ts)            # R2 fixture contract 36/36
(cd mini-services/engine-core && bun src/catalog/intake-verify-master-v2.ts)  # MASTER_V2 twin contract 67/67
bash tests/submissions-battery.sh                   # 50/50 GREEN — hermetic:
                                                    #   scratch DBs (TH_DB_PATH), ports 3097–3099,
                                                    #   own mail-outbox dirs; the dev runtime is untouched
```

Everything the battery needs is created and torn down inside the run; no secrets, no `.env`, no network beyond localhost.

### Evidence map (all in-tree on this branch)

| Evidence | Path |
|---|---|
| This review record | `platform/ops/reports/independent-review-lr02-lr03-2026-11-27.md` |
| Real-workbook reconciliation (LR02 tasks 1–3) | `platform/ops/reports/real-workbook-reconciliation-2026-11-27.md` |
| TrailBase seam + tested importer (LR02 tasks 4–5) | `platform/ops/reports/trailbase-importer-plan-2026-11-27.md` |
| Browser UAT — all eight LR03 §6 tests | `platform/ops/reports/lr03-uat-evidence-2026-11-27.md` |
| UAT captures (15 desktop + 2 mobile) | `platform/ops/reports/assets/lr03-uat-*.png` |
| Battery evidence log (50/50) | `platform/ops/reports/assets/submissions-battery-2026-11-27.txt` |
| MASTER_V2 synthetic twin + verifier | `mini-services/engine-core/fixtures/catalog-fixture-master-v2.xlsx`, `src/catalog/intake-verify-master-v2.ts` |
| Real workbook custody (NOT in the repo) | sha256 `979c9dda4ddb80fdcfb1d40d8adc5866ff6bad0f9b367c8f68a1874167a577cb`, Owner's Drive — see reconciliation report §1 |

### Holds (unchanged, all require explicit Owner authorization)

No main merge · no public redeploy · no live payments · no provider activation · no production migrations · no billing changes.
