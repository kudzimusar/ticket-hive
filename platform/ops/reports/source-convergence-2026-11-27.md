# TH-SOURCE-CONVERGENCE-01 — Main-branch consolidation report

**Date:** 2026-11-27 · **Task:** Owner directive TH-SOURCE-CONVERGENCE-01 (P0) ·
**Controlling work item:** https://gitlab.com/Kudzimusar/tickethive/-/work_items/3
**Integration branch:** `integration/th-source-convergence-01` (from verified remote `main@a0105a7d9cb764a5f965d55c32f7c12b2ce85074`)
**Status at filing:** all local verification GREEN; CI + independent exact-HEAD review pending (tracked below)

---

## 1. Mandate

Consolidate all completed, accepted functionality from Draft MRs into one solid
`main` baseline before further feature development. Explicitly in scope:
security work (!3), OSS environment (!4), catalogue/submission implementation
(!5), applicable documentation (!2, !6). Explicitly out of scope: the proposed
Hive Identity system, new product capabilities, public UI redesign, preview
republish, payment/mail provider activation, production migrations, billing
changes.

## 2. Exact source custody (re-verified this run)

| Source | Exact commit | Merge into integration | Notes |
|---|---|---|---|
| `main` (base) | `a0105a7d9cb764a5f965d55c32f7c12b2ce85074` | — | Verified via `git ls-remote` before branching; unchanged throughout |
| MR !3 security (LR05) | `7d873995e909e8641bc63b847d635ac32e5d1edd` | `c8ae823` | 31 files; pipeline #3116894085 SUCCESS |
| MR !4 OSS W0/E0 | `8b0dcc60d98d7585fe894b4ce1699aab36417242` | `eac5ddb` | 16 files; pipeline #3117080940 SUCCESS |
| MR !5 catalogue/submissions | `926968256ce6fa2a3471a99d8d47aa5a2d0aa71f` | `2158f5b` | 158 files; pipeline #3121792135 SUCCESS; independent ACCEPT recorded at implementation SHA `1f5d061` |
| MR !2 OSS docs | `ba338c27dc4a9109be13c0f0a96c308a3e446910` | `0630532` | 7 doc files (its own diff vs its merge-base `bb284f64`) |
| MR !6 Hive-ID plan docs | `19966e49c118afe9404be141b46704713d3e5a29` | `f8dd3cf` | 2 doc files; pipeline #3121884396 SUCCESS |
| MR !1 CI frozen-lockfile | `07abad886f324fbbcbcb8ff87493afc435ef954e` | **not merged — superseded** | Its one-line change (`bun install --frozen-lockfile` in `lint`) is already present verbatim in the !3/!4/!5 CI files; nothing of !1 is lost |

Integration reconciliation commit: `a70bc84` (union resolutions, below).
All six MR heads remain exact ancestors of the integration branch (`git merge-base --is-ancestor` holds for each).

## 3. Integration order and why

`!3 (security) → !4 (OSS environment) → !5 (catalogue/submissions) → !2 docs → !6 docs`

Rationale: !3 establishes the engine's security middleware, DB-backed rate
windows and demo-token boundary that the other branches' routes sit behind;
!4 is small and mostly additive (compose overlay, oss scripts, provider seam);
!5 is the largest (158 files) and merged last so every overlap with !3/!4 was
resolved once, with both sides fully visible. Documentation merged last.
MR !1 was reconciled as superseded (no merge needed).

## 4. Shared-file conflicts and union resolutions

Every resolution preserves BOTH accepted functionalities; none weakened.

| File (overlap) | Conflict | Resolution |
|---|---|---|
| `db.ts` (!3+!4+!5) | Two env-name contracts for the same knobs; two schema blocks | `TH_DB_PATH`/`TH_PORT` (LR03) and `ENGINE_DB_PATH`/`ENGINE_PORT` (LR05) both honored; divergent double-set **crashes the boot loudly** (explicit conflict rejection per HID-00 §7D); single/equal set behaves exactly as the originating MR. Schema v2.12 (webhook SKIPPED, !4) and v3.0 (catalog registry + publication, !5) both applied in order — both idempotent. Duplicate `dirname` import deduped. |
| `auth.ts` (!3+!5) | Two demo-credential gates | Demo cast resolves only with `ENGINE_DEMO_TOKENS=1` AND `NODE_ENV!=production` (LR05 S01) AND `TH_ENV!=public` (LR03 §3) — the AND of both accepted contracts, strictly stronger than either. `TH_ENV` export preserved verbatim. |
| `accounts.ts` / `portal.ts` (!3+!5) | DB-backed windows + allowlist identity (LR05) vs depth-model identity (LR03) | Kept !3's DB-backed, restart-durable windows; unified identity: LR03 depth model when `TH_TRUSTED_PROXY_DEPTH>0`, else LR05 `ENGINE_TRUSTED_PROXIES` allowlist model, else the socket address. Both default fail-closed; the union is never weaker than either. |
| `index.ts` (!3+!4+!5) | Ctx identity field; /api/health; fetch capture | Ctx carries both `ip` (LR05) and `remoteAddr` (LR03). `/api/health` carries both the build block (LR03 deployment reconciliation) and the provider-mode readout (TH-OSS W0). One peer-address capture in `fetch()` feeds both contracts. ORDER_NOT_YOURS walls, 401-refinement, catalog/submission routes all preserved. |
| `route.ts` (Next proxy) (!3+!5) | Rightmost-XFF model vs depth model | Unified `clientIp`: depth model when `TH_TRUSTED_PROXY_DEPTH>0`, else rightmost gateway-appended entry (LR05), else X-Real-IP/"local". Single-entry XFF forwarding retained. |
| `.gitlab-ci.yml` (all) | Each branch appended its own jobs | Union of all 13 jobs: vault, lint, typecheck, engine-tests, artifact-leak, secret-scan, next-build, oss-scripts-syntax, oss-env-template, oss-compose-config, catalog-intake, catalog-intake-master-v2, submissions-battery. No test deleted. |
| `.env.oss.example` (!2+!4) | add/add | Kept !4's evolved typed 20-key contract (CI-validated, byte-identical to !4); !2's earlier draft superseded — !2's remaining six documents merged unchanged. |
| `partners.ts`, `.gitignore`, `app-shell.tsx`, `staff-gate.tsx` | auto-merged | Verified semantically: provider-seam gate + submission attachment handling coexist; NODE_ENV demo-cred gating in the client bundle preserved. |

## 5. Honest deltas introduced by integration (each justified, none weakening)

1. **Security battery count: 97 tests, not 98.** The pure !3 branch (`7d87399`)
   also totals 97 in `engine-tests.sh` — the "98" in branch documentation was a
   counting-method difference. Combined source: 97/97, 0 fail, 8/8 files.
2. **`tests/submissions-battery.sh` rig env:** the two dev-rig engines now set
   `ENGINE_DEMO_TOKENS=1` (deliberate local authorization required by the
   unified demo gate). The `TH_ENV=public` engine deliberately does NOT opt in,
   so N1/N2 keep proving the pure public boundary.
3. **D1b/N1/N2 assert 401 instead of 403:** MR !3's accepted S01 refinement
   returns "credential not accepted" (401) for a presented-but-refused bearer —
   strictly more precise than the old blanket 403. The refusal property each
   test asserts is unchanged; all 50 assertions intact.
4. **`catalogue/kit.tsx` comment rephrased** so the S04 grep-based XSS
   inventory counts real usages only (exactly 1 — the shadcn chart style). A
   comment in MR !5's code mentioned the API name literally and shadowed the
   count; the security tripwire itself is untouched.

### 5a. Independent review round 1 — REMEDIATE (2026-11-27)

Fresh-eyes exact-HEAD review of `ce59f0a` returned **REMEDIATE** with zero
blockers. Findings and dispositions:

1. **Major (integration):** `ensure-engine.sh` booted the dev-rig engine
   without the demo-token opt-in, so the OSS suite's live smoke would fail on
   a clean rig (the first green run had been masked by a stale pre-consolidation
   engine holding :3021). **Remediated:** `ensure-engine.sh` now sets
   `ENGINE_DEMO_TOKENS=1` for the sandbox dev rig (CI pins `=0`; public/production
   boots never set it); rig cleaned and the OSS suite re-run green against the
   combined source.
2. **Major (report accuracy):** the fresh/upgraded public-list figures ("2")
   were a jq artifact. **Corrected above** to the observed 114 / 114→114.
3. Minor: `"[migrate]"` log prefix restored in the v2.12 block; seven
   conflict-resolution line jams re-flowed. Remediated.
4. Note: `.env.oss.example` has 20 keys, not 21 — corrected. The battery
   evidence file appends by design (`tee -a`), transparently retaining the
   intermediate RED runs before GREEN — left as honest history.

**Round 2 on `0e30a3a`: ACCEPT** (all findings verified fixed by the reviewer;
suite results re-observed green on the exact HEAD).

### 5b. CI red on pipelines #51/#52 — root cause and fix

Pipelines #51 (`ce59f0a`) and #52 (`0e30a3a`) failed on exactly two jobs —
`typecheck` and `engine-tests` — while the other 12 (incl. submissions-battery,
catalog-intake, OSS jobs, next-build prerequisites) succeeded. Job traces show
the true root cause: `Cannot find package 'xlsx' from
mini-services/engine-core/src/submissions/api.ts`. MR !5 gave the engine its
FIRST npm dependency (xlsx, spreadsheet intake); the !3-era `typecheck` and
`engine-tests` jobs were written under the "the engine has no npm deps — no
install needed" assumption and never installed engine-core dependencies. The
jobs passed on the pure !3 branch (no deps) and locally (sandbox had the
install); the union exposed the gap.

**Fix:** both CI jobs now run `cd mini-services/engine-core && bun install
--frozen-lockfile` before their engine steps (same pattern the !5-added CI
jobs already use). No test or contract changed.

## 6. Verification on the COMBINED source (this run, sandbox)

| Check | Result |
|---|---|
| Engine `tsc --noEmit` | clean |
| Root `prisma generate` + `tsc --noEmit` | clean |
| `bun run lint` (eslint) | clean |
| Security battery (`platform/ops/ci/engine-tests.sh`) | **97/97, 8/8 files, 0 fail** (harness-probe + S01–S06) |
| Catalog R2 fixture (`intake-verify.ts`) | **36/36 PASS** |
| MASTER_V2 adapter (`intake-verify-master-v2.ts`) | **67/67 PASS** |
| Submissions battery (`tests/submissions-battery.sh`) | **50/50 PASS · VERDICT GREEN** (evidence re-filed at `platform/ops/reports/assets/submissions-battery-2026-11-27.txt`) |
| OSS suite (`scripts/oss/test.sh`) | **8 pass · 0 fail · 1 skip** (cargo absent — documented host-dependent skip) |
| artifact-leak-check / vault-check | PASS / PASS |
| Fresh-DB boot (empty scratch DB) | public list = **114** events (all seeded events non-DRILL, stamped PUBLISHED — identical to the pure !5 fresh boot); three-way recon `all_ok`; ledger invariants all true; catalog API 200; `/api/health` carries BOTH provider seam and build id. (The first draft of this report said "2" — a jq artifact counting the `{"events":[…]}` response object's keys; corrected after independent review, which measured 114 on both branches.) |
| Upgraded-DB boot (DB created by old `main@a0105a7` engine, schema v2.11) | combined engine migrates in place: v2.12 CHECK gains SKIPPED; `crm_organizations` + registry tables created; `events.publication_status` column added; public list preserved **114→114, zero delisting** (direct SQL: 114 event rows unchanged, all PUBLISHED); recon `all_ok`; ledger invariants true |
| OSS live smoke caveat | `scripts/oss/test.sh`'s reachability+smoke steps bind to whatever engine holds :3021 (booting via `ensure-engine.sh` when absent — pre-existing design from !4). During the first verification pass a stale pre-consolidation engine held :3021, so the smoke validated old code; after remediation (finding 1) the rig was cleaned and the suite re-run green against the combined source. |
| Real master workbook end-to-end (`import-real-workbook.ts`, private workbook sha256 `979c9dda…7a577cb`) | preview 970 read / 965 valid / 958 accepted / 0 quarantined / 5 needs-review / 12 doc dupes; **second preview idempotent**; accept **923 rows, 0 quarantined**; reconcile OK (35 linked); registry: 124 orgs, 1066 external refs; **commerce events untouched at 114** |
| `next build` | rides CI (`next-build` job) — sandbox-local execution remains blocked by environment policy (documented honest limitation since LR03) |

## 7. Rollback documentation

- **Source:** `main` is protected (push = No one; MR-only). Rollback = revert
  the consolidation merge commit on `main` (single revert commit restores
  `a0105a7d` content exactly); the integration branch and all six MR branches
  remain intact as ancestors/history, so nothing is lost by a revert.
- **Database:** every migration in the combined source is additive and
  idempotent (`CREATE TABLE IF NOT EXISTS`, column guards, presence-guarded
  backfill, CHECK-widening rebuild). A reverted build simply stops using the
  new tables/columns; the old `a0105a7` engine runs unchanged against a
  post-consolidation DB (verified implicitly: the upgrade scenario's schema
  changes are all additive — no column was narrowed, renamed or dropped).
  No production/live DB was migrated by this work (scratch DBs only).
- **Configuration:** all new env knobs default to the pre-consolidation
  behavior (`TH_TRUSTED_PROXY_DEPTH=0`, empty `ENGINE_TRUSTED_PROXIES`,
  `TH_ENV=dev`, unset `TH_*`/`ENGINE_*` path overrides, providers `disabled`).
  The only behavioral default change is the demo-token opt-in requirement —
  intentional, and itself the security fix.

## 8. Release-control posture (unchanged)

No merge to `main` before independent exact-HEAD review. No preview/production
deploy, no public-URL republish, no payment/mail provider activation, no live
database migration, no billing changes. Merging this source into `main` will
NOT update the old Z.ai preview (a published workspace snapshot) — deployment
is a separate, separately-authorized task.

## 9. CI and review gates (filled as they complete)

- [ ] Pipeline on `integration/th-source-convergence-01` HEAD green (13 jobs)
- [ ] Independent exact-HEAD review: ACCEPT / REMEDIATE / BLOCK (record appended)
- [ ] Owner-authorized merge to protected `main`; resulting `main` SHA + pipeline recorded
- [ ] Draft MRs !1–!6 closed as superseded with source accounting
