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
