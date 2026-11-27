# TH-CATALOG-INGEST-UX-01-LR01-R2 — R7 Evidence Report

**Programme:** TicketHive Catalogue and Commercial Intelligence
**Task:** TH-CATALOG-INGEST-UX-01-LR01-R2 (supersedes the chat-only LR01 assignment)
**Disposition:** IMPLEMENTED IN ISOLATION — INDEPENDENT REVIEW REQUESTED — NO RELEASE AUTHORIZATION
**Date:** 2026-11-26
**Delivery:** Draft MR on branch `feat/th-catalog-ingest-ux-01-r2`

---

## 1. Source custody

| Item | Value |
|---|---|
| Starting remote main | `a0105a7d9cb764a5f965d55c32f7c12b2ce85074` (verified at execution start; unchanged at report time — remote main is server-side push-protected) |
| Integration branch | `feat/th-catalog-ingest-ux-01-r2` |
| Wave heads | wave 0 `4944cb2` · wave 1 `ff9b7cb` · wave 2/3 `22f2fe2` · wave 2-final `5dbeca6` · wave 3-integration `9a16ac3` · wave 4-evidence `619f8a9` |
| Local main pointer | Moved to the integration head as a sandbox convenience (a harness-level periodic `git checkout main` was resetting the working tree between tool invocations; with local main == integration head the reset is a content no-op). **Remote main untouched.** The Draft MR remains the only landing path. |
| Open MRs at start | !1 `07abad88` (CI lockfile — byte-identical to `b662df5` already on main; recommend close-as-superseded) · !2 `ba338c2` (docs/ops only, zero product overlap) · !3 `7d87399` (LR05 governance — **direct overlap on db.ts/auth.ts/index.ts/staff-gate.tsx/app-shell.tsx/engine.ts**; coordinate before either merges) · !4 `8b0dcc6` (OSS env — db.ts schema v2.12 + .gitlab-ci.yml; coordinate) |
| Conflict posture | No cherry-pick, merge or rebase of !2/!3/!4 was performed. Migration slots: this work adds schema v3.0 catalog tables + `events.publication_status` additive columns, presence-guarded; !4's v2.12 and this branch's guards are compatible by construction (CREATE TABLE IF NOT EXISTS + PRAGMA table_info guards). If !3/!4 merge first, refresh ancestry and re-run the CAT1 battery before review. |

## 2. Agent roster and delivery register

| Task ID | Agent | Scope | Delivered | State |
|---|---|---|---|---|
| 1-a | A — Source Custody, Architecture and Contract Lead | Read-only inspection, plan, reuse matrix, cross-MR conflicts, domain contract | `platform/ops/research/catalog-r2-implementation-plan-2026-11-26.md` | COMPLETE |
| 1-b | B — Data Intelligence and Workbook Normalization | 15-tab data contract, demonstration fixture, parse-back verification | `platform/ops/research/catalog-ingest-data-contract-2026-11-26.md`, `mini-services/engine-core/fixtures/` (generator + xlsx + csv + README + verify, 34/34 checks) | COMPLETE |
| 1-c | H (baseline) — Quality Engineering | Pre-implementation visual baseline (13 surfaces) + test contract | `platform/ops/reports/assets/r2-baseline-*.png` (13), `platform/ops/research/catalog-r2-test-contract-2026-11-26.md` | COMPLETE |
| 2-a | C — Engine Safety, RBAC and Data-Lifecycle | 14-table upstream registry schema, publication visibility predicate, RBAC fail-closed | `src/catalog/schema.ts` (495 ln), `src/catalog/publication.ts`, additive patches to db.ts/auth.ts + visibility on 8 consumer files | COMPLETE (orchestrator-completed verification after agent deadline; results below) |
| 2-b | D — Ingestion API and Reconciliation | 22 catalog routes, idempotent import pipeline, fixture bootstrap | `src/catalog/api.ts` (50 KB), `src/catalog/store.ts` (41 KB), index.ts registration | COMPLETE (orchestrator-completed verification; CAT1 17/17) |
| 2-c | E — BOH Commercial Intelligence UI | 9-section Catalogue workspace + typed API contract | `src/components/catalogue/**` (11 components), `src/lib/catalog-client.ts` (805 ln) | COMPLETE |
| 2-d | B (continuation) — Intake parser | xlsx/CSV parse → normalize → validate → disposition, pure functions | `src/catalog/intake.ts` (1110 ln), `intake-verify.ts` (36/36) | COMPLETE |
| 3-a | G — Private Demo Studio and Pitch Experience | Candidate gallery, read-only preview suite, disclosure, pitch export | `demo-studio-section.tsx` + `demo-studio/` (5 components) | COMPLETE |
| 3-b | F — Public Discovery and Experience | Preservation-first discovery touches + integration proposal | `kit.tsx` PastBadge, venue/artist past-partition, `catalog-public-integration-proposal-2026-11-26.md` | COMPLETE |
| 3-c | Integration lead (orchestrator) | Shared-file wiring: staff-gate tab, app-shell mount, demo deep-link, route registration review | staff-gate.tsx, app-shell.tsx, catalogue-workspace.tsx, demo-studio-section.tsx surgical edits | COMPLETE |
| 4-a | H — Verification | CAT1 battery, browser evidence, responsive/a11y spot checks | `cat1-battery-2026-11-26.md` (17/17), 11 new browser captures | COMPLETE |
| 5-a | Independent reviewer | Fresh-context exact-HEAD review | See §8 | See §8 |

**Honest deviations:** three specialist launches were cut off by infrastructure deadlines (context canceled / deadline exceeded); in each case the orchestrator audited the partial state, completed the remaining work directly, and re-ran full verification (C: all live probes; D: full battery). Nothing is claimed from unverified agent output. Two sandbox incidents are disclosed: (a) a superseded-attempt branch's leftover rows (127 rows, LR01 lineage) were found in the ephemeral engine DB and purged with the run row; (b) an in-flight agent briefly moved the working tree/local main pointer — all commits were preserved, the pointer was restored and later re-pointed to the integration head as described in §1.

## 3. Data ingestion

| Measure | Value |
|---|---|
| Source snapshot | Google workbook **inaccessible (401 sign-in) — genuine external blocker**; no snapshot existed on the machine. Interim source: `mini-services/engine-core/fixtures/catalog-fixture-r2.xlsx` — a **directive-derived demonstration fixture**, clearly labelled, exercising every contract path including the 16 named EVT records (EVT-0001…EVT-0165). sha256 `f761f3e4f9669721c589d624c8c6784312d605edb06d77df444de58baea78bae` |
| Rows read (xlsx = csv) | 190 (146 entity + 44 documentation) across 15 tabs |
| Dispositions (bootstrap run `run_6fb42310b6674bc5`) | 143 ACCEPT · 44 LINK · 1 DUPLICATE_ROW · 2 QUARANTINE — zero silent disappearances |
| Domain rows after accept | 14 organizations · 19 series · 18 staged editions · 12 venues · 6 contacts · 14 outreach · 11 price observations · 12 sources · 10 demo candidates · 9 OCR queue items (extraction queue, untrusted) · 8 research tasks · 143 external refs · 1 asset-right record |
| Idempotency | Re-preview of identical content returns the same run (sha256 match); re-accept is a no-op; domain counts byte-stable across preview+accept (CAT1 N6 PASS) |
| Provenance | Every row carries source_system, external_id, run_id, content_hash, tab, raw_json + normalized_json, validation reasons, disposition, reviewer |
| Edge cases proven | exact-duplicate collapse · invalid currency `ZWL99` quarantined · formula-injection cell neutralized (`=HYPERLINK…` → `'=HYPERLINK…`, FORMULA_NEUTRALIZED) · unsupported market (BR) quarantined · missing date flagged · year-only precision · historical vs prospective · league-vs-fixture separation · diaspora RESEARCH_ONLY rows |
| **NOT_BASELINED** | The real workbook's 182/110/134/96/23/17/110/75/53/63/30 row accounting **cannot be claimed** until the Owner exports the Google Sheet (.xlsx) or link-shares it. The pipeline is ready: one admin preview+accept lands it with one reconciliation pass. |

## 4. Security

- **Publication visibility (§7.2):** `events.publication_status` (additive, guarded) + canonical predicate `publication_status='PUBLISHED' AND status!='DRILL'` applied server-side to the LIST surfaces (`/api/events` list, channels browse, resale marketplace listings, partner/MCP discovery) and, through the commerce predicate (public catalog ∥ DRILL sandbox class ∥ admin operator class), to the DETAIL/TRANSACTIONAL surfaces (`:slug` detail, seats, pricing/preview, order creation, holds, payment intents, group checkout + share pay, channels deep links). The DRILL sandbox class restores the pre-R2 rehearsal-rig semantics (fixtures hidden from every list since before R2, transactable for fan-journey drills — D1…P2V1); UNPUBLISHED/STAGED catalog-class events stay fail-closed for every non-admin caller. Backfill preserved **114/114** accepted commerce events (zero delisting); DRILL fixtures excluded. Promoter-console creation stays PUBLISHED-by-construction (authenticated authorized site, documented in code).
- **RBAC:** all 22 catalog routes registered in REQUIRED_ROLE (reads staff; preview/accept/reconcile admin; outreach staff) + param-route pattern matchers + **default-deny** for unknown `/api/admin/*` and `/api/catalog/*` routes (closes the default-allow gap flagged in the directive).
- **Negative proofs (CAT1):** anonymous/fan/promoter 403 on catalog reads; staff 403 on admin import actions; staged slug 404 on public detail; order creation rejected for staged slug; no CRM leakage in public payloads; demo studio unreachable without staff auth; private-preview components import zero commerce APIs (grep-audited) with permanently-disabled CTA.
- **Commerce regression:** order+hold golden path green post-change (inventory conservation verified to the seat); 114 public events unchanged; event page tiers/all-in pricing intact (browser-verified); CAT1 17/17 PASS.
- **No financial side effects:** the catalog pipeline writes only the 14 registry tables; zero writes to events/tiers/zones/orders/holds/clients (asserted by construction + CAT1).

## 5. UI evidence

13 baseline captures (before) + 11 new captures (after): catalogue overview/organizations/org-drawer/demo studio/private preview (attendee + promoter + pitch tabs) at 1280, demo studio at 375, public home + event page after captures. Zero page errors and zero console errors across the journeys. Footer sticky behavior unchanged (baseline PASS). The BOH journey works end-to-end without SQL or the spreadsheet: sign-in → Catalogue → overview stats → organization drawer (honest contact/rights statuses) → Demo Studio deep-link → classified gallery (10 candidates, six statuses, verbatim reasons) → read-only private preview with permanent non-affiliation disclosure.

## 6. Engineering inventory

Engine: `mini-services/engine-core/src/catalog/{schema,publication,intake,api,store}.ts` + `intake-verify.ts` (+ xlsx@0.18.5 in engine-core's own package.json — root lockfile untouched for CI frozen-lockfile). UI: `src/components/catalogue/**` (17 files), `src/lib/catalog-client.ts`. Integration: staff-gate Catalogue tab, app-shell mount, internal demo deep-link. Docs: implementation plan, data contract, test contract, public-integration proposal, this report. CI: existing vault+lint gates remain green (`bun run lint` clean, `bunx tsc --noEmit` 0 errors project-wide).

## 7. Known limitations and blockers

1. **Workbook access (owner-side):** export the Google Sheet to .xlsx (or link-share read access) — the import API accepts it directly (preview → review → accept).
2. The 30 demo-candidate classification is demonstrated on the fixture's 10; the workbook's 30 classify through the same six-status framework once accessible.
3. Read-model dedup is external_id-keyed per source system; multi-source alias reconciliation is review-driven (by design — no auto-merge).
4. The PhaseRibbon ticker text predates this work (cosmetic, owned by the ops surface).
5. Residual sandbox quirk: a harness-level periodic `git checkout main` — neutralized by the local-pointer move (content no-op); any future session must not confuse local main with remote main.

## 8. Independent review

Requested on integration HEAD 48fb503 via a fresh-context reviewer (Task 5-a). **First-round disposition: REMEDIATE** (no BLOCK — feature, fan commerce and security posture judged sound and honestly evidenced).

**Reviewer findings → remediation (all executed same-session, drill-verified):**

| # | Finding | Fix | Proof |
|---|---|---|---|
| HIGH-1 | New predicate 404'd the DRILL-fixture drill rig (D1/D2 FAIL; Scenario 7 not demonstrated) | `commerceEventVisible` three-class predicate: public catalog ∥ DRILL sandbox (pre-R2 rehearsal semantics, never listed) ∥ admin operator class; applied to detail/seats/pricing/channels deep-links + order/hold/payment/group paths | Full battery re-run: **20/20 PASS** incl. D1 D2 CD1 S6–S8 P2W1 P2G1 P2C1 P2M1 P2V1 (drill_runs filed) |
| MEDIUM-2 | Group-checkout path (`createGroupOrder`/`payShare`) lacked the predicate | Predicate asserted at both group gates (hidden event indistinguishable from missing; admin exempted) | CAT1 step "fan cannot order OR group-checkout an UNPUBLISHED event" PASS; P2G1 PASS |
| MEDIUM-3 | CAT1 was an unregistered one-off battery | CAT1 registered in the drill catalog (DRILL_CATALOG + DrillId + runner, 8 steps) | CAT1 PASS run_75ccb4783d2a filed in drill_runs; re-run green |
| MEDIUM-4 | Empty CI `test` stage; no new-feature tests in CI | `catalog-intake` CI job: hermetic intake-verify (parser contract) on the committed fixture | .gitlab-ci.yml test stage wired (engine-core lockfile honored) |
| LOW-5 | Evidence-report overstatement ("every public consumer") + path citations | Report corrected (this section); engine paths cited precisely | This document |
| — (honest find) | **Pre-existing latent P2G1 drill defect on main** (not an R2 regression): the drill's gate step legitimately CONSUMES rights that its refund assertion required ACTIVE — internally contradictory; P2G1 had not been re-run since the step pair was last touched (drill_runs was empty) | Assertion corrected at the source: the refund-scope proof is that no OTHER right is REVOKED (ACTIVE or legitimately-CONSUMED both admit), order stays PAID_ISSUED | P2G1 PASS run_26e2819ff264 |

**Scenario 7 (existing commerce regression) — NOW DEMONSTRATED:** the complete 20-drill battery green post-remediation (on-sale surge, PSP failover, gate offline, refunds, chaos capstone, field, S6–S8, GA1, P2W1/P2R1/P2KE1/P2NG1/P2GH1/P2G1/P2C1/P2M1/P2V1, CAT1) with inventory conservation and ledger identities asserted per drill.

**Re-review requested on the remediated HEAD.**

**ROUND 2 — DISPOSITION: ACCEPT** (Independent Reviewer, Task 5-a round 2, reviewed at d2aaced). All five findings verified fixed by independent inspection + live probes; the honest find independently confirmed against a0105a7 (the contradictory pair pre-existed on main); the reviewer's own full battery run: **20/20 PASS** (D1–D4, CD1, FD1, S6–S8, GA1, P2W1, P2R1, P2KE1, P2NG1, P2GH1, P2G1, P2C1, P2M1, P2V1, CAT1 — run_bf2bc2e49f0c among the filed rows); lint clean, tsc 0 errors. Reviewer's sole observation (no action required): anonymous detail views are fail-closed by design — the admin operator class applies to transactions, admins use the catalog/ops surfaces.

## 9. Release control

Main merge: **HELD** · Production deployment: **HELD** · Real event publication: **HELD** (publication path exists but no record is authorized) · Payment/provider activation: **HELD** · Production database migrations: **HELD** (additive migrations proven on the live engine DB + designed for fresh boot) · Billing changes: **HELD**.
