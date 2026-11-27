# TH-CATALOG-INGEST-UX-01-LR01-R2 — Agent A: source custody, architecture and contract plan

**Programme:** TH-CATALOG-INGEST-UX-01-LR01-R2 (TicketHive Catalogue and Commercial Intelligence)
**Task:** 1-a — Source Custody, Architecture and Contract Lead (read-only; no product writes)
**Directive:** `upload/Pasted Content_1795677215054.txt` (1104 lines, read in full 2026-11-26)
**Date filed:** 2026-11-26 · **Status:** CONTRACT — binds workstreams B–H and the integration lead until superseded
**Rule basis:** R7 (the plan is the guide and the floor; proof or it didn't happen). Every path and SHA below was verified in the working tree at filing time; nothing is asserted from memory.

---

## 1. Source custody

| Item | Value | Verification |
|---|---|---|
| Starting `main` SHA | `a0105a7d9cb76a5f965d55c32f7c12b2ce85074` | `git rev-parse main` + `gitlab/main` — identical; local == remote main HEAD |
| Local checkout observed | `main` @ `a0105a7` (working tree clean) | `git status --branch` → `## main`, no deltas. The integration branch `feat/th-catalog-ingest-ux-01-r2` exists **at the identical SHA `a0105a7`** (zero commits ahead), so custody is unaffected by which pointer is checked out; the integration lead performs the checkout. Agent A performed no branch/checkout/commit/push operations. |
| Integration branch | `feat/th-catalog-ingest-ux-01-r2` (local, @ `a0105a7`; NOT on remote) | `git branch -a -v` |
| Remote | `gitlab` → `https://gitlab.com/Kudzimusar/tickethive.git` (project 89336472) | `git remote -v` |

Open draft MRs, fetched locally as remote-tracking refs (all target `main`, all still draft):

| MR | Branch (remote) | Head SHA (full) | Base relationship to main @ a0105a7 |
|---|---|---|---|
| !1 | `gitlab/chore/gitlab-ci-frozen-lockfile-20261125` | `07abad886f324fbbcbcb8ff87493afc435ef954e` | merge-base `3d6c403`; main is 13 commits ahead, MR 1 commit ahead — **and that 1 commit is byte-identical to `b662df5` already on main** (§3.1) |
| !2 | `gitlab/docs/th-oss-integration-plan-20261126` | `ba338c27dc4a9109be13c0f0a96c308a3e446910` | merge-base `bb284f6`; main 10 ahead, MR 3 ahead (docs only) |
| !3 | `gitlab/governance/lr05-post-landing-20261126` | `7d873995e909e8641bc63b847d635ac32e5d1edd` | **based exactly on a0105a7**, 3 commits ahead (0 behind) |
| !4 | `gitlab/oss/w0-e0-local-environment-20261126` | `8b0dcc60d98d7585fe894b4ce1699aab36417242` | **based exactly on a0105a7**, 8 commits ahead (0 behind) |

Adjacent local-only branches recorded for custody (no remote presence, not on main):

- `feat/th-catalog-ingest-ux-01-lr01` @ `19639182dc0cf02d887b1d3e9a0d1bf58a88399e` — the **first return of the superseded LR01 assignment**: 60 files, +11,785/−23 (engine `catalog.ts` 2268 L, `publication.ts` 171 L, `xlsx-lite.ts` 417 L, schema v2.13/v2.14, 16 admin endpoints, `src/components/catalogue/**`, 68 tests, fixture-workbook generator). R2 supersedes LR01 (directive header: "Do not establish a parallel or competing programme"). **Prior art only — no silent salvage, no merge, no cherry-pick**; the integration lead may consult it as reference under the explicit cross-MR discipline (§3.5).
- `feat/th-rea-gap-closure-r2-r8` @ `a0105a7` — pointer at main; contains this baseline's ancestry (LR03 final).

Runtime invariants (do not disturb): dev server already running on `:3000` (untouched by this task); engine-core Bun service at `:3021` (`src/db.ts` exports `PORT = 3021`); the engine runtime DB (`data/engine.db`) is ephemeral and deliberately not in git.

---

## 2. Governing-source digest

### 2.1 RULES.md — R1–R7 (binding; `RULES.md`, locked 2026-11-20)

| Rule | Effect on this task |
|---|---|
| R1 — ZW+ZA Wave 1 | Diaspora events (Zimfest UK, ZAA Australia/ME, ZimConnect NA) are research/demo records, never live-market inventory; unsupported markets stay research-only (directive §7.4). |
| R2 — Paynow / Stripe+PayPal / Paystack rails | No new rails; demo previews must not create payment intents. Pricing observations are not authorized offers. |
| R3 — Rust/TrailBase target; engine-core SQLite = implemented reference engine | Contracts designed in engine-core must remain portable (additive tables, no SQLite-only money semantics: ISO currency + minor units). |
| R4 — Web/PWA first | All work lands in the Next.js single-route `/` view system; no new Next routes. |
| R5 — Ticketmaster is the floor; clean-room | Capability floor = blueprint views 27–31 (90 capabilities). Features/ideas fair game; code/layouts/artwork/trademarks are not. |
| R6 — Brand is TicketHive | One word, no extra "s" (the research PDF title "TicketsHive…" is legacy evidence wording only). |
| R7 — Plan is guide AND floor; proof rule | Every capability mapped to a named view (§2.2); every stage claim needs filed evidence under `platform/ops/reports/` or an immutable `drill_runs` row, plus the Track A clearance ticker. |

### 2.2 Venture blueprint — 51-view list (`public/blueprint/tickethive-venture-blueprint.html`, 648,361 bytes, JS slide deck `window.BLUEPRINT_PAGES`)

Extracted via targeted `rg -o '"n":[0-9]+,"group":"[^"]*","title":"[^"]*"'` (whole-file linear reading deliberately avoided):

| # | Title | # | Title |
|---|---|---|---|
| 1 | TICKETHIVE (Charter) | 27 | **Catalog I — discovery to on-sales** (Platform) |
| 2 | Rules set — founder directives | 28 | **Catalog II — payments & conversion** |
| 3 | Reading & evidence protocol | 29 | **Catalog III — credentials to gate** |
| 4 | Investment & operating thesis | 30 | **Catalog IV — enterprise & settlement** |
| 5 | Company charter | 31 | **Catalog V — trust, data, channels & compliance** |
| 6 | Brand architecture | 32 | The five-channel fan journey |
| 7 | Market-entry supersession | 33 | Rust + TrailBase system design |
| 8 | Ticketmaster: company flywheel (Reference) | 34 | TicketHive Pass & offline operations |
| 9 | Incumbent scale reference | 35 | TicketHive Ledger — REA economic ontology |
| 10 | Competitor fee stack | 36 | Payments & settlement control tower |
| 11 | Contracts, rights & IP moat | 37 | Trust, privacy, quality and operations |
| 12 | Ticketmaster technical estate | 38 | Ranked market-entry wedges (Go-to-market) |
| 13 | Competitor incidents and lessons | 39 | Supply, partners and commercial model |
| 14 | Regulatory events 2024–2026 | 40 | Operating organization & headcount |
| 15 | REA toolchain & evidence design (Clean room) | 41 | 2027–2031 five-year base case (Finance) |
| 16 | Teardown target matrix | 42 | Revenue mix & take-rate engine |
| 17 | Two-team / two-box protocol | 43 | Cost base, EBITDA and cash control |
| 18 | Patent / trademark / legal gate | 44 | Scenario planning & financing |
| 19 | Pan-African addressable opportunity (Africa) | 45 | Unit economics & contract pricing |
| 20 | Structural demand drivers | 46 | 48-month execution roadmap (Execution) |
| 21 | Zimbabwe — co-anchor | 47 | Day 30 / 60 / 90 operator agenda |
| 22 | South Africa — co-anchor | 48 | Weekly CEO / COO / CTO scorecard |
| 23 | Wave 2: Kenya, Nigeria, Ghana | 49 | 26-risk enterprise register |
| 24 | Wave 3: six strategic markets | 50 | 61-item gap disposition register |
| 25 | Operating constraints by design | 51 | Open verification & release authority |
| 26 | TicketHive as one event operating system (Platform) | | |

**Capability floor (views 27–31, R5 minimum bar — subtitles verified):** v27 "Capabilities 01–13 of 90 · exact catalog categories, MoSCoW classes and phase notes" (discovery→on-sales); v28 "Capabilities 14–24" (payments & conversion); v29 "Capabilities 25–42" (Pass, transfer, resale, scan, box office); v30 "Capabilities 43–61" (account management, promoter controls, safeguarding, payout — the enterprise/B2B surfaces this task's Catalogue workspace extends); v31 "Capabilities 62–90" (trust, data, channels, compliance). Other views that bind this task directly: v2 (rules), v7 (market-entry supersession — R1), v21–22 (ZW/ZA readiness), v26 (one event OS — the platform the catalogue feeds), v49 (risk register), v51 (release authority — no release authorization in this task).

### 2.3 Phase 0 plan (`platform/ops/phase0-plan.md`)

Horizon 0 complete ahead of the Dec 1, 2026 Phase 0 opening; gates G1–G8 per master-plan view 24; Sprint S1 parked. This task runs in the **pre-S1 engineering lane** (like TH-REA-GAP-CLOSURE-R2-R8 did): implement in isolation, no release authorization, evidence filed under R7. Engineering is off the founder critical path — meaning catalogue work must not destabilize accepted surfaces.

### 2.4 Recent accepted reports (read in full)

- **`platform/ops/reports/verify-tree-2026-11-25.md`** — tree health at `79845e2` (pre-LR03-landing): lint clean, engine endpoints 200, zero console errors. **Caution:** it documents a 9-destination *public* nav (incl. consoles) that was superseded later the same day by the back-of-house separation; per directive §3.3, archived screenshots are historical context only — a fresh runtime baseline at `a0105a7` is the reference (Agent H).
- **`platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md`** (+ LR03 addendum) — the direct ancestry of `a0105a7`: A7 venue editor (`event_owners` additive table, `VENUE_MAP_LOCKED` 409), A8 branded portal (engine schema v2.11 additive), 68/68 independent battery, migration discipline (**additive-only, presence-guarded DDL**, never destructive), preservation bundles, honest residuals: demo static tokens still live credentials (production gate open), session tokens in localStorage, in-memory rate limiters, Radix `useId` hydration warning. Precedent set for how R2 must file evidence and name blockers.
- **`platform/ops/reports/back-of-house-separation-2026-11-25.md`** — the architecture this task extends: `src/components/staff/staff-gate.tsx` (sign-in + `BackOfHouseHome` + `workspaceTabsFor(role)` over `WORKSPACE_TABS`: Overview/Gate ops/Promoter/Clients/APIs/Channels/Track A), `src/components/app-shell.tsx` (public nav = Discover · My passes · Resale; BOH behind `/?staff=1`; fan feedback hidden in workspace), `GET /api/auth/whoami`. Known gaps carried forward: demo tokens in client bundle (`ROLE_TOKENS`, `src/lib/engine.ts:26`); role scoping mirrors engine `REQUIRED_ROLE` — hiding a tab is not authorization.
- **`platform/ops/reports/gitlab-mirror-2026-11-25.md`** — remote custody mechanics: `git filter-repo` surgery remapped the 4 tail commit hashes (reports citing pre-remap hashes are historical prose); `bash platform/ops/deploy/push-gitlab.sh` + `GITLAB_TOKEN` (or `~/.gitlab-token`) is the one-command push path; CI = `vault` (content floor) + `lint` (bun) stages. The sandbox GitLab tooling is read-only by design — MR creation happens owner-side or via push options.

### 2.5 What binds this task (consolidated)

1. Preserve the accepted product (directive §3.1–3.4 inventory — §4 below): no broad rebuild, no duplicated commerce/ledger/venue logic.
2. Research/staging boundary **before** data population (directive rule 4); publication visibility = explicitly authorized and published, enforced server-side (§7.2).
3. No unapproved public listings, no sales, no new markets, no new payment rails (R1/R2, Outcome E).
4. MR discipline: no cherry-pick, no silent merge of !2/!3/!4; refresh ancestry if they merge mid-flight (directive §2, §10).
5. Multi-agent file ownership with single writers on shared hot files (directive §10; §6 below).
6. R7: named-view mapping, filed evidence, honest blockers (workbook access = confirmed external blocker, §7).

---

## 3. Cross-MR conflict & sequencing matrix

Touch-set for this task (from the directive): `mini-services/engine-core/src/{db.ts,auth.ts,index.ts}`, `.gitlab-ci.yml`, `src/components/{app-shell.tsx,staff/staff-gate.tsx}`, `src/lib/{views.ts,engine.ts}` — plus new-path additions (§6). Diffs obtained with `git diff --stat main...gitlab/<ref>`; no merge, rebase, cherry-pick or push performed by Agent A.

### 3.1 MR !1 — `chore/gitlab-ci-frozen-lockfile-20261125` @ `07abad8`

- **Files changed:** `.gitlab-ci.yml` only (+2/−1: `bun install` → `bun install --frozen-lockfile` in the `lint` job).
- **Overlap with touch-set:** YES — `.gitlab-ci.yml` (integration lead owned).
- **Finding:** the patch is **byte-identical to commit `b662df5` already on main** (verified: `git diff 07abad8^ 07abad8` == `git diff b662df5^ b662df5` → IDENTICAL PATCH CONTENT; same commit subject "ci(gitlab): enforce bun.lock reproducibility in mirror lint job"). Main carries the change at `.gitlab-ci.yml:34`.
- **Decision:** **ADOPT NOTHING — main already has it.** Treat !1 as stale/duplicate; recommend owner-side close-as-superseded (GitLab action; do not rewrite). Integration lead's CI work starts from the post-`b662df5` file.

### 3.2 MR !2 — `docs/th-oss-integration-plan-20261126` @ `ba338c2`

- **Files changed:** 7 new files, all documentation/ops: `platform/ops/integrations/{access-manifest.example.yml,owner-access-matrix.md,tickethive-open-source-integration-register.md}`, `platform/ops/environments/.env.oss.example` (23 L), `platform/ops/runbooks/{oss-dev-environment.md,oss-integration-execution-contract.md}`, `agent-ctx/th-oss-integration-implementation-agent.md` (+535 insertions).
- **Overlap with touch-set:** **NO** (no product source; no shared file with this task).
- **Inter-MR note (not this task's conflict):** !2 and !4 both add `platform/ops/environments/.env.oss.example` (23 L vs 50 L) — a !2↔!4 content collision for their owners to reconcile.
- **Decision:** **NO ACTION** — awareness only; no sequencing constraint on R2.

### 3.3 MR !3 — `governance/lr05-post-landing-20261126` @ `7d87399` (based exactly on a0105a7)

- **Files changed (31 files, +3,876/−114):** engine — `src/auth.ts` (+29: demo-token cast gated behind `ENGINE_DEMO_TOKENS=1 && NODE_ENV!=production`), `src/db.ts` (+18: `ENGINE_DB_PATH`/`ENGINE_PORT` env overrides, `PRAGMA busy_timeout=5000`), `src/index.ts` (+44: fan-owner scoping on order routes, `POST /api/portal/session`, `POST /api/auth/login`, 401-vs-403 RBAC semantics with `ctx.routeKey`), `src/portal.ts`, **new `src/rate-limit.ts`** (90 L); **new `tests/`** (7 bun-test files incl. hermetic-harness `s01–s06`); `platform/ops/ci/{engine-tests.sh,secret-scan.sh}`; frontend — `src/components/staff/staff-gate.tsx` (+49), `src/components/app-shell.tsx` (+15), `src/lib/engine.ts` (+20), `src/app/api/engine/[...path]/route.ts` (+22); plus reports/runbooks/git-hooks.
- **Overlap with touch-set:** **YES — DIRECT, the largest of the four:** `db.ts`, `auth.ts`, `index.ts` (Agent C / integration lead ownership), `staff-gate.tsx`, `app-shell.tsx`, `engine.ts` (integration lead), and the `tests/` + `platform/ops/ci/` areas Agent H will extend.
- **Decision: COORDINATE (do not adopt, do not avoid).** Binding consequences for R2:
  1. New admin catalog routes MUST add explicit `REQUIRED_ROLE` entries (§5.5) — !3 tightens unmapped-route behavior semantics (401 presented-credential vs 403 anonymous); R2's routes inherit whatever main enforces at integration time.
  2. !3's `ENGINE_DEMO_TOKENS` opt-in means the demo cast (incl. `ROLE_TOKENS` in `src/lib/engine.ts`) stops authenticating on rigs that don't set it, if !3 merges — R2 local-run docs and the demo studio must state the env contract, not assume tokens always resolve.
  3. The hermetic pattern (`ENGINE_DB_PATH` + fixture DB in /tmp, never `data/`) is the pattern Agent B fixtures and Agent H tests must follow; !3's `tests/` harness is the structure to extend, not duplicate.
  4. If !3 merges mid-flight: integration lead refreshes ancestry and reconciles `db.ts`/`auth.ts`/`index.ts`/`staff-gate.tsx`/`app-shell.tsx`/`engine.ts` **before** any further R2 edit to those files (directive §10).

### 3.4 MR !4 — `oss/w0-e0-local-environment-20261126` @ `8b0dcc6` (based exactly on a0105a7)

- **Files changed (16 files, +1,020/−3):** engine — `src/db.ts` (+39: **schema v2.12** — `webhook_deliveries.status` CHECK widened with `SKIPPED`, presence-guarded table rebuild), `src/index.ts` (+19: `GET /api/health`, provider-mode imports), `src/partners.ts` (+12: provider seam), **new `src/provider-mode.ts`** (54 L); `.gitlab-ci.yml` (+61: new `oss-scripts-syntax` + `oss-env-template` lint jobs); `.gitignore`, `platform/ops/compose.oss.yml`, `scripts/oss/{bootstrap,doctor,teardown,test}.sh`, env template, report/runbook.
- **Overlap with touch-set:** **YES:** `db.ts` (Agent C), `index.ts` (integration lead), `.gitlab-ci.yml` (integration lead; non-overlapping jobs vs R2's, same file).
- **Decision: COORDINATE, never merge for convenience** (directive §12: "do not merge MR !4 merely to make tests convenient"). Binding consequences:
  1. **Migration-slot discipline:** v2.12 is taken by !4; v2.13/v2.14 are taken by the unmerged LR01 prior art. R2's Agent C must number its migrations **above the highest landed slot** and guard each on **feature presence** (inspect `sqlite_master` DDL, as !4 does with `ddl.includes("'SKIPPED'")`), never on a global version counter — this keeps R2 migrations idempotent and order-independent whether or not !4 lands.
  2. `GET /api/health` (if !4 lands) is adjacent to any catalogue health/telemetry routes — no duplicate endpoint names.

### 3.5 Sequencing rules (binding on the integration lead)

1. No cherry-picking, no silent merging, no force-push, no rewriting accepted history (directive §2/§10; standing LR03 discipline).
2. Order of application if MRs merge during execution: re-verify `gitlab/main`, refresh ancestry, re-run the conflict matrix rows for files touched since, then resume. `!3` and `!4` are exact-children of a0105a7, so a merge of either is a clean fast-forward context for reconciliation.
3. The LR01 branch (`feat/th-catalog-ingest-ux-01-lr01` @ `1963918`) is **prior art, not a dependency**: consult as reference only; any salvage decision is an explicit, documented integration-lead choice recorded in the programme register. Default posture: R2 re-derives from main contracts in §5–§6.

---

## 4. Reuse matrix (no-rebuild inventory)

Legend: **EXISTING** = use as-is; **EXTEND** = modify within single-writer ownership; **MISSING** = build new. All paths verified present in the working tree at `a0105a7` (checked file-by-file).

### 4.1 Public consumer discovery (directive §3.1) — all EXISTING

| Capability | Treatment | Verified path |
|---|---|---|
| Editorial discovery homepage (hero, rails, chips, trending/featured) | EXISTING (F: refine only) | `src/components/fan/home-page.tsx` |
| Category/family + city mega-menu | EXISTING (extend via taxonomy) | `src/components/nav/mega-menu.tsx` |
| Location/date/keyword search | EXISTING (server-validated search is engine work) | `src/components/nav/search-bar.tsx` |
| Mobile nav drawer | EXISTING | `src/components/nav/mobile-nav.tsx` |
| Market/utility navigation | EXISTING (R1 framing) | `src/components/nav/utility-bar.tsx` |
| Search results + filtering | EXISTING/EXTEND | `src/components/discovery/search-results-view.tsx` |
| Category/genre discovery | EXISTING | `src/components/discovery/category-view.tsx` |
| City event page / city directory | EXISTING/EXTEND | `src/components/discovery/{city-view.tsx,cities-view.tsx}` |
| Artist/organizer discovery | EXISTING (reconcile with normalized organizers later) | `src/components/discovery/artist-page.tsx` |
| Venue-centric discovery | EXISTING (enrich from verified venue entities) | `src/components/discovery/venue-page.tsx` |
| Shared cards/status/presentation kit | EXISTING — mandatory reuse, no parallel card components | `src/components/discovery/kit.tsx` |
| Taxonomy (music/sports/arts/…) | EXISTING — **do not replace** with worksheet simplification | `src/lib/taxonomy.ts` (217 L) |

### 4.2 Event & fan commerce (directive §3.2) — all EXISTING, preserve; research/demo records never enter these flows

`src/components/fan/{fan-journey,seat-map,group-checkout,passes-view,account-view,my-account-view}.tsx`, `src/components/resale/resale-market.tsx`, `src/components/commerce/{gift-cards-view,vip-view,deals-view}.tsx`. Order/hold/payment/ticket-right/seat-conservation/transfer/ledger invariants are protected by engine modules (§4.4) and Agent H regression battery.

### 4.3 Back-of-house (directive §3.3)

| Capability | Treatment | Verified path |
|---|---|---|
| Staff authentication entry, role tabs, overview | **EXTEND** — add Catalogue/Intelligence workspace capability via `WORKSPACE_TABS` + `workspaceTabsFor(role)`; integration lead is single writer | `src/components/staff/staff-gate.tsx` (523 L; tabs at lines 95–107) |
| Public/BOH separation + view-state navigation | **EXTEND** (integration lead only) | `src/components/app-shell.tsx` (734 L) |
| Promoter event creation/allocations/venue mgmt | EXISTING (authorized draft/claim handoff later — not bulk import) | `src/components/promoter/promoter-console.tsx` |
| Venue-map editing (concurrency, inventory guards) | EXISTING — preserve `VENUE_MAP_LOCKED`/`event_owners` semantics | `src/components/promoter/venue-editor.tsx` |
| Promoter ops metrics / POS-payout | EXISTING | `src/components/promoter/{s7-promoter-ops,s8-pos-payout}.tsx` |
| Corporate clients console (accounts, invoices, receivables) | EXISTING — **do not replace with prospect CRM**; prospect management is a separate new experience with explicit relation to qualified clients | `src/components/clients/clients-console.tsx` |
| Branded corporate portal | EXISTING | `src/components/clients/portal-view.tsx` |
| Gate ops / channels / partner APIs / Track A console | EXISTING | `src/components/ops/{gate-console,track-a-console}.tsx`, `src/components/channels/channels-console.tsx`, `src/components/apis/api-console.tsx` |

### 4.4 Engine services (directive §3.4) — all EXISTING on main; 32 modules in `mini-services/engine-core/src/`

Commerce core: `order-core.ts`, `pricing.ts`, `rails.ts`, `seats.ts`, `group.ts`, `promo.ts`, `commerce.ts` · Credentials & ops: `pass.ts`, `resale.ts`, `pos.ts`, `escpos.ts`, `field.ts`, `drills.ts`, `wallet.ts`, `comps.ts` · Corporate/partner: `clients.ts`, `portal.ts`, `channels.ts`, `partners.ts` · Money: `ledger.ts`, `settlement.ts`, `payout.ts`, `fraud.ts` · Platform: `auth.ts`, `db.ts`, `index.ts` (2914 L — route registry), `venue-editor.ts`, `seed.ts`, `market-entries.ts`, `accounts.ts`, `artifacts.ts`, `runway.ts` · **MISSING on main:** `rate-limit.ts` (exists only in !3), `provider-mode.ts` (exists only in !4), and the entire catalogue domain (below). No `fixtures/` or `tests/` directory exists on main — both are created by this programme (B and H respectively), coordinated with !3's `tests/` if it lands.

### 4.5 Directive §5 Outcomes A–E

| Outcome | Treatment | Basis |
|---|---|---|
| A — Commercial intelligence (browse/search/filter/review orgs, series, editions, venues, observations, contacts, prospects; known/unknown/sourced/duplicate/blocked states) | **MISSING** — new `src/components/catalogue/*` (E) + new engine read endpoints (C/D); no existing surface duplicates it (clients-console is transactional AR, not research CRM) | §4.3 |
| B — Controlled ingestion (import, reconcile, idempotent, quarantine-with-reason) | **MISSING** — new parser package `mini-services/engine-core/src/catalog/` (B) + `catalog/import-api.ts` (D) + staging schema (C). Prior art: LR01 `catalog.ts`/`xlsx-lite.ts` (unmerged, reference only) | §5 |
| C — Premium private event showcases (isolated demo context, no partnership claim) | **MISSING** — new demo studio components (G) with a **read-only preview adapter**; must NOT pass demo records into the real `EventScreen` commerce flow | directive §6-G |
| D — Genuine BOH integration (tabs, tokens, component contracts, prospect→pitch) | **EXTEND** — staff-gate/app-shell/views.ts single-writer via integration lead; `src/lib/views.ts` (51 L, ViewId union, single-writer contract owned by A0-integration) is the only view registry | §6 |
| E — Safe future authorization path (publication separated from sale state) | **MISSING** — engine publication predicate + lifecycle (C). Today `events.status` (`db.ts:62`, default `'ON_SALE'`) conflates sale state with visibility; `GET /api/events` (`index.ts:305–315`) filters only `status !== 'DRILL'`; `GET /api/events/:slug` (`index.ts:317`) serves any slug with no visibility check | §5.5 |

Taxonomy (directive §3.1 note): EXISTING `src/lib/taxonomy.ts` is the classification system; catalogue staging records map onto it; no simplistic worksheet list replaces it.

---

## 5. Domain contract — the bounded upstream registry

### 5.1 Placement rules (binding)

1. **Adjacent to, never replacing** `events`, `clients`, `orders` (directive §7.1): imports write **zero rows** into `events`, `tiers`, `zones`, `orders`, `holds`, `clients` or any commerce table; linkage happens only at authorized creation sites (promoter self-service, admin accept), which already exist.
2. Physical table count is an Agent C engineering decision; the 14 below are the **minimum conceptual set** from directive §7.1 — no unnecessary duplication.
3. All DDL is module-owned additive migration blocks, presence-guarded, forward-and-rollback documented (Agent C; per LR03/!4 precedent).
4. Money: ISO currency + integer minor units; observed price ≠ authorized offer. Dates: original local date/time + IANA tz + nullable derived UTC (only when determined); historical vs prospective flag. No inventory inference from price ranges (directive §7.4).

### 5.2 Proposed tables (Agent C owns physical DDL; names final at C's discretion, semantics locked)

| # | Table | Key fields (beyond §5.4 provenance) |
|---|---|---|
| 1 | `catalog_sources` | id, code, name, kind, url, license_scope, notes |
| 2 | `catalog_import_runs` | id, snapshot_filename, snapshot_sha256, tab_manifest_json, status (PREVIEWED→ACCEPTED→RECONCILED→ROLLED_BACK/FAILED), started_by, started_at, counters (rows_read/valid/invalid/warned) |
| 3 | `catalog_import_rows` | id, run_id, tab, row_index, external_id, content_hash, normalized_json, validation_status (VALID/INVALID/WARN), validation_codes_json, decision (PENDING/ACCEPTED/QUARANTINED/REJECTED), decision_reason, entity_type, entity_id, reviewer_id, reviewed_at |
| 4 | `crm_organizations` | id, external_ref, name, aliases_json, sector, market, country, city, priority, lead_stage (RESEARCH→CONTACTED→QUALIFIED→PROPOSED→CLIENT_CANDIDATE) |
| 5 | `crm_contacts` | id, org_id, name, role, channel, value, is_public_evidence (observations only — no scraping claims) |
| 6 | `crm_outreach` | id, org_id, series_id?, stage, status (UNCONTACTED/ATTEMPTED/IN_CONVERSATION/DECLINED/ONBOARDED), next_action, activity_json — staff-only; never implies contact the workbook does not record |
| 7 | `event_series` | id, external_ref, name, organizer_org_id→crm_organizations, taxonomy ref, description |
| 8 | `event_editions_staged` | id, series_id, external_ref, title, starts_local, tz_iana, starts_at_utc NULL, ends…, venue_ref, historical/prospective, date_confidence |
| 9 | `venues_staged` | id, external_ref, name, city, country, capacity_observed NULL, location evidence (distinct from the `events.venue` TEXT and `venue_map_json` operational model) |
| 10 | `observed_pricing` | id, edition_id, tier_label, amount_minor, currency, price_status (OBSERVED/UNKNOWN/RANGE), observed_at, source_ref |
| 11 | `asset_rights` | id, subject_type+subject_id (series/edition/org), asset_kind, rights_status (UNPROVEN/PERMITTED/RESTRICTED), evidence, expires_at |
| 12 | `event_authorizations` | id, edition_id (or series_id), org_id, scope, status (REQUESTED/RECEIVED/VERIFIED), granted_at, evidence, granted_by — **the gate before any publication action** |
| 13 | `external_refs` | id, subject_type, subject_id, source_system, external_id, url, run_id, content_hash, first_seen, last_confirmed (polymorphic line-of-sight from any domain row to its upstream identity) |
| 14 | `publication_audit` | id, subject_type+subject_id, action, from_state, to_state, actor, at, reason, run_id (append-only) |

### 5.3 Lifecycle states (two axes, never conflated)

- **Publication axis (research→commerce gate):** `RESEARCH → STAGED → REVIEWED → AUTHORIZED → PUBLISHED`, transitions append-logged to `publication_audit`, reviewer decision recorded per row. A record only reaches `AUTHORIZED` via `event_authorizations` evidence.
- **Sale axis (existing, untouched):** `events.status` ∈ ON_SALE / SOLD_OUT / CANCELLED / DRILL — remains the operational sale state, **separate from publication visibility** (directive Agent C: "Separate publication visibility from sales state").
- Staged registry rows live at RESEARCH/STAGED/REVIEWED (+ QUARANTINED at import-row level). No staged row may appear in any public consumer (§5.5).

### 5.4 Provenance fields (required on every imported object — directive §7.3)

`source_system`, `external_id` (workbook IDs preserved verbatim), `run_id`, `content_hash` (sha256 of normalized row), `tab` (+ row_index), normalized payload, validation status, entity linkage, evidence source, reviewer decision, modification/audit history. A repeated unchanged import (same snapshot sha256) must be a **no-op** for the domain model. No slug collision may overwrite an organizer-managed event (`events.slug` UNIQUE, `db.ts:47`).

### 5.5 Canonical publication-visibility predicate (Agent C contract)

Current gap (evidence): `GET /api/events` returns every non-DRILL event (`index.ts:309–310`); `GET /api/events/:slug` performs no visibility check (`index.ts:317–320`); promoter list filters `status != 'DRILL'` (`index.ts:1004`). Contract:

```
isPubliclyVisibleEvent(e) :=
    e.publication_status = 'PUBLISHED'      -- new fail-closed column, default 'STAGED'
AND e.visibility         = 'PUBLIC'          -- new fail-closed column, default 'INTERNAL'
AND e.status            != 'DRILL'           -- existing fixture guard preserved
```

- Exported from **one** module (single source of truth; LR01 prior art named it `publication.ts`) and applied at every public consumer: event list/search, detail, seat maps, pricing, order creation, holds, checkout, partner/MCP discovery, channels feeds, and the public SSR page — plus promoter/admin lists under their own scopes.
- **Compatibility rule:** existing events with accepted commerce history (seeded authorized events; any event with orders/holds) are backfilled to `PUBLISHED`/`PUBLIC` at migration; new and imported records default `STAGED`/`INTERNAL` (fail-closed). Boundary tests must prove zero delisting (LR01 evidence precedent: 114 public events before and after).
- New admin/import routes must be registered in `REQUIRED_ROLE` (`auth.ts:50–135`): today `checkRole()` returns `{ok:true}` for **unmapped** routes (`auth.ts:137–141`, default-allow) — the exact gap the directive flags. The `/api/admin/catalog-imports*` family and all catalogue read endpoints get explicit entries (staff reads / admin accepts + publication actions), with Agent H negative tests (fan/promoter 403, anonymous 403/401 per !3 semantics if merged).

### 5.6 Adjacent-domain relation to existing models

`clients` (corporate relationships) stays the qualified-account home: a `crm_organizations` row may later graduate to a client via the existing admin creation path — the catalogue UI shows the **explicit relationship**, never a silent write. `events.venue` (TEXT) remains the operational venue on real events; `venues_staged` is the research registry a verified venue graduates from. Organizer identity normalization (F) reconciles `discovery/artist-page.tsx` concepts with `crm_organizations` only at authorized-publication time.

---

## 6. Path-ownership map (specialists; binding single-writer boundaries)

| Owner | Owned paths | Notes |
|---|---|---|
| **A (this task, 1-a)** | `platform/ops/research/catalog-r2-implementation-plan-2026-11-26.md` (this doc) | Read-only custody + contracts. No product writes. |
| **B — data intelligence** | `mini-services/engine-core/fixtures/**` (new dir) + parser package `mini-services/engine-core/src/catalog/**` (new dir; parse/normalize/validate/snapshot/dedup — **not** `import-api.ts`, **not** `db.ts`, **not** `index.ts`) + data-quality docs | Parser output = validated normalized rows consumed by D. Versioned immutable snapshot + sha256 checksum lives here. |
| **C — engine safety/RBAC/lifecycle** | `mini-services/engine-core/src/db.ts`, `src/auth.ts`, schema migrations, new `src/publication.ts` (predicate + audit) | **Exclusive owner** of shared schema/security files (directive §6-C). Coordinates migration slots with !4 (§3.4). |
| **D — ingestion API** | `mini-services/engine-core/src/catalog/import-api.ts` (new; **exports route registrations** — integration lead wires them into `index.ts`) + import-related tests | Proposed endpoints (naming reconciled to engine conventions at implementation): `POST /api/admin/catalog-imports/preview`, `POST /api/admin/catalog-imports`, `GET /api/admin/catalog-imports/:id`, `GET .../:id/rows`, `POST .../:id/reconcile`, `POST .../:id/accept`. All routes use C's REQUIRED_ROLE contract. |
| **E — BOH commercial intelligence UI** | `src/components/catalogue/**` **except** the `demo/` subtree: overview, orgs, series, editions, venues, intake/reconciliation, evidence/rights, outreach, data-quality views + dedicated styles/tests | shadcn/Tailwind + `th-*` semantic tokens only; no corporate-client console duplication. |
| **G — private demo studio** | `src/components/catalogue/demo/**` (demo-studio, read-only preview adapter, prototypes, demo constants/fixtures) | Read-only preview adapter; never into `EventScreen`'s commerce path; explicit DEMONSTRATION/non-affiliation disclosure; all 30 demo candidates classified. |
| **F — public discovery** | `src/components/fan/home-page.tsx`, `src/components/discovery/**`, `src/components/nav/**`, `src/lib/taxonomy.ts` (extensions within existing structure) | No primary-shell/global-style/checkout changes without integration lead coordination (directive §6-F). |
| **H — QA/security/a11y** | `mini-services/engine-core/tests/**` (extends !3's harness if merged), browser/security/regression batteries, QA evidence | Hermetic `ENGINE_DB_PATH` fixture pattern; conservation + publication-boundary coverage. |
| **Integration lead** | `src/components/app-shell.tsx`, `src/components/staff/staff-gate.tsx`, `src/lib/views.ts`, `src/lib/engine.ts` cross-module contracts, route registration in `mini-services/engine-core/src/index.ts`, `.gitlab-ci.yml`, shared `th-*` design tokens, integration branch custody, MR assembly | Only the integration lead assembles accepted specialist outputs into the candidate; shared-file changes reconciled through them (directive §6-Integration). |

Discipline (directive §10): topic branches/worktrees per specialist; no simultaneous edits to `db.ts`, `index.ts`, `app-shell.tsx`, `staff-gate.tsx` or the global design system; each return carries agent/task ID, base SHA, changed paths, candidate SHA, interface dependencies, test evidence, known defects, integration readiness.

---

## 7. Workbook blocker statement (confirmed external blocker)

**Blocker:** the master workbook `https://docs.google.com/spreadsheets/d/1AUnP1GEbkIOWu2wD5awp3YOHz1fn_-Jtx1zBlxcrc5o` and its Drive folder (`…/folders/1QIqAHs7TYaEziwSGmpRUY9KvMu1Iic6l`) return 401/sign-in without Google credentials; no snapshot exists in the repo or on this machine (verified 2026-11-26; same state recorded by the LR01 return). **Do not attempt access again from the sandbox; do not fabricate contents.**

**Exact remediation (owner-side, one of):**
1. Owner exports the Google Sheet to `.xlsx` (File → Download → Microsoft Excel) and uploads it into the repo (e.g. `mini-services/engine-core/fixtures/` staging area, gitignored or tracked per data-rights decision), **or**
2. Owner grants link-shared read access ("Anyone with the link — Viewer") so an authenticated export can be pulled once and checksummed.

On receipt: B records the snapshot sha256 into `catalog_import_runs`, and Scenario 1's per-tab accounting (182 master events · 110 organizations · 134 editions · 96 venues · 23 pricing · 17 contacts · 110 outreach · 75 OCR intake · 53 sources · 63 research queue · 30 demo candidates · 30 engine staging; directive-snapshot counts, not authorization counts) becomes executable.

**Honest interim path (until unblocked):**
- A **clearly-labelled, directive-derived fixture** built by B under `mini-services/engine-core/fixtures/` with a provenance README naming it as synthetic (structure and field shapes from the directive's §4/§7 tab descriptions; representative record IDs such as `EVT-0001 Unplugged Zimbabwe`, `EVT-0004 Shoko Festival`, `EVT-0138 Zimfest Live UK` — type-level examples only).
- **No fabricated counts:** fixture rows are the fixture's own; the directive's snapshot counts appear only as expected-reconciliation targets for the real import, never as fixture outputs or completion claims. Import-pipeline correctness (idempotency, quarantine, lineage) is provable on the fixture; **data-population acceptance stays `NOT_BASELINED` until the real snapshot lands** (Scenario 1 explicitly blocked; report it as such — directive rule: report the specific blocker without fabricating success).
- Prior art (reference only, no silent merge): LR01 branch `scripts/make-fixture-workbook.py` (436 L) + `tests/fixtures/lr01-fixture-workbook.xlsx` (sha256 `fa0a431a56e1…`, 15,793 B) with exactly this labeling discipline.

---

## 8. Top risks and mitigations

| # | Risk | Severity | Mitigation (owner) |
|---|---|---|---|
| 1 | **MR !3 hot-file collision** — `db.ts`/`auth.ts`/`index.ts`/`staff-gate.tsx`/`app-shell.tsx`/`engine.ts` are exactly this task's integration surface; !3 is based on the same SHA and may merge mid-flight | High | §3.3 coordination contract: C designs against main and tracks !3; integration lead refreshes ancestry and reconciles before any further edit if !3 lands; no silent adoption (integration lead) |
| 2 | **RBAC default-allow on new routes** — `checkRole()` ok-for-unmapped (`auth.ts:139`) means any unregistered `/api/admin/catalog*` route is fail-open | High | C adds explicit `REQUIRED_ROLE` entries for every new route + a fail-closed guard for the catalog-import family; H negative-tests anonymous/fan/promoter denials (directive §6-C names this gap) |
| 3 | **Publication predicate regression** — retrofitting `PUBLISHED/PUBLIC` could delist or corrupt existing commerce events (list is currently default-visible) | High | Fail-closed defaults only for **new/imported** rows; compatibility backfill for accepted-history events; boundary tests prove public-event count unchanged before/after (LR01 precedent: 114/114) (C + H) |
| 4 | **Migration-slot collision** — v2.11 landed, v2.12 in !4, v2.13/v2.14 in unmerged LR01 prior art | Medium | Presence-guarded idempotent DDL (feature check, not version counter); number above the highest landed slot; forward+rollback docs (C) |
| 5 | **Workbook blocker persists** — Scenario 1 (per-tab accounting) cannot be executed without the real snapshot | Medium (external) | §7 remediation request filed with the orchestrator return; interim labelled fixture; honest `NOT_BASELINED` for data-population acceptance; no fabricated counts (B + orchestrator) |
| 6 | **Demo/commerce leakage** — demo studio or staged records reaching `EventScreen`, order/hold/intent paths or public discovery | High | Read-only preview adapter (G); imports write zero commerce rows (§5.1); predicate at every consumer incl. checkout (C); H scenario-6 negative battery (anonymous denial, no holds/orders/passes/payments) |
| 7 | **Demo-token posture** — `ROLE_TOKENS` static tokens in the client bundle remain live staff credentials; !3 (if merged) disables them without `ENGINE_DEMO_TOKENS=1` | Medium | R2 does not add new token-bearing surfaces; local-run docs carry the env contract; production SSO gate stays owner-side (back-of-house report gap #1; !3) |
| 8 | **Parallel writes on shared files** — multi-agent hot files (`db.ts`, `index.ts`, `app-shell.tsx`, `staff-gate.tsx`, views.ts) | Medium | §6 single-writer ownership; specialist topic branches/worktrees; integration-lead-only assembly; each return carries exact SHAs (directive §10) |
| 9 | **Prior-art confusion** — the LR01 branch (11.8k lines) sits locally with a near-complete implementation of the same programme; risk of silent salvage creating a parallel programme | Medium | Recorded in §1/§3.5: prior art only; explicit integration-lead decision required for any salvage; default = R2 re-derives from main contracts |
| 10 | **Existing-commerce regression** — additive schema/UI work disturbing order/hold/seat-conservation/ledger invariants | Medium | H regression battery reuses the accepted A10 posture (conservation counters, `/api/ops/stats conservation_ok`, recon `all_ok`); no engine order-core edits unless C-owned and regression-cycled |

---

## 9. Agent A return summary

Read-only fact-lock complete: custody verified (`main` = `gitlab/main` = `a0105a7`), four draft MRs diffed, governing sources digested (R1–R7; 51-view blueprint with floor views 27–31; Phase 0 plan; four dated reports), reuse matrix grounded on verified paths, domain contract (14-table bounded upstream registry, two-axis lifecycle, fail-closed publication predicate, provenance fields) and path-ownership map issued for B–H + integration lead, workbook blocker stated with remediation and honest interim path. No product source was modified; no branch, commit, push, build or dev-server operation was performed. The next actor is the orchestrator dispatching Wave 0 (A done; B, E, F, H may start against §5–§6 contracts).

*Filed under R7 — Agent A, task 1-a, TH-CATALOG-INGEST-UX-01-LR01-R2.*
