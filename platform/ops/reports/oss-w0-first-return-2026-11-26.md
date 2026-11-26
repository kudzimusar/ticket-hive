# TH-OSS-INTEGRATION-01-R2 — W0/E0 first return: source & environment readiness, implementation evidence

**Date:** 2026-11-26 (JST) · **Program:** TH-OSS-INTEGRATION-01-R2 (11-11 TECH)
**Base:** `main@a0105a7d9cb764a5f965d55c32f7c12b2ce85074` (verified: local == remote, pipeline [#3116690568](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3116690568) SUCCESS for the configured mirror jobs)
**Branch:** `oss/w0-e0-local-environment-20261126` (7 commits off base — implementation + the honest fix/bisect history recorded in §3; Draft MR → `main`, pipeline [#37](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3117070259) **SUCCESS**)
**Governing docs:** MR !2 (`docs/th-oss-integration-plan-20261126`) — execution contract, implementing-agent handoff, owner-access matrix, access manifest, env template, integration register. This branch implements the W0/E0 tier of that contract; the docs themselves land via MR !2.

---

## 1. Verified source & environment-readiness assessment (independent)

**Source custody (verified this session):**
- GitLab remote `main` HEAD == local HEAD == `a0105a7d9cb…` (fetch + rev-parse, working tree clean before work).
- Ten-commit fast-forward lineage `bb284f6 → a0105a7` present on remote; pipeline #21 (3116690568) green for the configured mirror CI (vault + lint + SAST/Secret-Detection includes).
- Adjacent custody (not touched): MR !2 (docs, 7 files, head `ba338c27`, pipeline green) and MR !3 (LR05 governance repair, 31 files, head `7d87399`, pipeline #27 green incl. first CI production build) — both Draft, both unmerged, merge order is the Owner's call.

**What actually runs today (measured, not assumed):**

| Component | Status | Evidence |
|---|---|---|
| Next.js app :3000 | LIVE, 200 | `GET /` 200; `GET /api/engine/events` 200 via same-origin proxy (`src/app/api/engine/[...path]/route.ts` → `ENGINE_ORIGIN` default `http://127.0.0.1:3021`) |
| engine-core :3021 | LIVE, 200, 176 routes | `GET /api/health` 200; `GET /api/events` 200 (boot-seeded fixtures); `GET /api/ledger/replay` 200 (admin bearer) |
| Payment rails | **All mocked in-engine** — zero PSP network calls | `rails.ts` deterministic `sandboxPay` (approve/decline/delayed/duplicate), per-rail HMAC verification, idempotent `webhook_receipts`; Rust `platform/adapters` = production-posture reference, not invoked at runtime |
| Channels (WhatsApp/USSD) | Mocked delivery, real order state | `channels.ts` records the exact Graph-API call it *would* make; no fetch exists; order state rides `order-core.ts` |
| MCP `POST /api/mcp` | LIVE, 3 read-only tools | `search_events` / `get_event` / `preview_pricing`; partner keys `thpk_*` + signed outbound webhooks (the ONLY outbound fetch in engine-core) |
| Mail | **Nothing exists** (W2 gap, honest) | repo-wide grep: no smtp/mail code |
| Tests | lint/tsc/engine-smoke/drills/gate-review | `run-ci.sh` (hard-fails without cargo), drills D1–D4 + 13 more in-engine, `vault-check`, `artifact-leak-check` |
| Host toolchain | bun 1.3.14 · node 24.22.3 · tsc 5.9.3 · **no cargo · no docker · no sqlite3 CLI** | 2 cores, 3.9 GiB RAM, x86_64, ~6.4 GiB disk free |

**E0 readiness verdict BEFORE this branch:** functionally near-E0 (self-seeding engine, deterministic mocks, healthy app+engine) but **not reproducible**: no bootstrap/doctor/test/teardown scripts, no typed env contract, no provider-mode abstraction, no Compose overlay/profiles, no mail sink, `.env*` ignore rule silently swallowing the intended tracked template, insecure dev-compose defaults (0.0.0.0 binds, `latest` tags, literal password).

## 2. Exact W0 implementation scope — delivered on this branch

Mapped 1:1 to the execution contract's "Environment automation deliverables (W0)":

| # | Contract deliverable | Delivered (file) | State |
|---|---|---|---|
| 1 | Compose overlay, pinned versions, profiles, loopback, healthchecks, mem caps | `platform/ops/compose.oss.yml` (8 profiles: core/mailtest/search/ai-local/telemetry/outbox/analytics/business; base services gated too — nothing starts without `--profile`) | CONFIGURED (boot deferred to docker-capable hosts; CI validates merged config syntax every push) |
| 2 | bootstrap / doctor / test / teardown scripts | `scripts/oss/{bootstrap,doctor,test,teardown}.sh` | **RUNNABLE — executed, see §3** |
| 3 | Typed `.env.oss.example`, no real values, no sensitive NEXT_PUBLIC_* | `platform/ops/environments/.env.oss.example` (21 canonical keys; `.gitignore` negation added so it actually tracks — see §5) | CONFIGURED |
| 4 | Provider modes `mock\|sandbox\|disabled`, live prohibited, feature flags, graceful failure | `mini-services/engine-core/src/provider-mode.ts` + `partners.ts` gate + `db.ts` schema v2.12 + health readout | **WIRED + live-proven (fail-closed default)** |
| 5 | CI jobs + docs: startup, resources, egress, backup/restore | 3 inline jobs in `.gitlab-ci.yml` (oss-scripts-syntax, oss-env-template, oss-compose-config — inline per the pattern MR !3 proved green) + `runbooks/oss-e0-local-environment.md` + `platform/ops/README.md` fix | **GREEN — pipeline #37 SUCCESS** on `f948a07` (full job set: vault, lint, oss-scripts-syntax, oss-env-template, oss-compose-config + SAST/Secret-Detection) |
| 6 | Owner access matrix / access manifest | Arrive via MR !2 (docs branch) — this branch references them and the first-return Owner asks are in §6 | REFERENCED |

**Code touched (additive only — no checkout/ledger/order logic changed):** `provider-mode.ts` (new, 54 lines), `partners.ts` (+12 lines: import + fail-closed gate), `index.ts` (+19 lines: import + health providers readout), `db.ts` (schema v2.12: `webhook_deliveries.status` CHECK gains `SKIPPED`, house-pattern guarded rebuild for existing DBs).

## 3. Verification evidence (this host, exact commands + outcomes)

| Command | Outcome |
|---|---|
| `bash -n scripts/oss/{bootstrap,doctor,test,teardown}.sh` | silent OK ×4 |
| `bash scripts/oss/doctor.sh` | read-only, exit 0: git clean, bun/node versions, ports 3000+3021 LISTEN, probes app/proxy/engine/ledger/fixtures **HTTP 200**, absent profiles HTTP 000 "may be intentional", `.env.oss.local` absent (correct), provider seam all `disabled`, docker/cargo WARN |
| `bash scripts/oss/bootstrap.sh --dry-run` | plan printed, 8 steps, EXIT 0 |
| `bash scripts/oss/bootstrap.sh` | **EXIT 0**: frozen install "no changes" (96 ms), prisma generate + push in sync, engine "already healthy", app detected (existing owner never killed), "fixtures present: 347 id-hits", "PROBES OK — 3000/ · 3000/api/engine/events · 3021/api/health" |
| `bash scripts/oss/test.sh --quick` | 2 pass · 0 fail — GREEN |
| `bash scripts/oss/test.sh` (full) | **8 pass · 0 fail · 1 skip** (cargo absent on this host — honest WARN, not a gate here) — GREEN |
| `bunx tsc -p mini-services/engine-core/tsconfig.json` | clean (validates the provider seam + v2.12 migration) |
| Provider seam live proof | `POST /api/partners/webhooks/test` (admin, existing subscription) → `{"fired":0}`; deliveries row: `webhook.test \| **SKIPPED** \| TH_PARTNER_WEBHOOK_PROVIDER=disabled` — recorded, never thrown, fail-closed |
| Health readout | `GET /api/health` → `providers:{partner_webhooks,search,mail,ai,map: "disabled"}` (mode names only — no secrets) |
| `bash platform/ops/ci/artifact-leak-check.sh` | **PASS** (with all new files staged) |
| `bash platform/ops/ci/vault-check.sh` | **PASS** (runbook/report floors raised, not lowered) |
| Browser smoke (agent-browser/Chromium) | Title "TicketHive — Where Africa Gathers | Phase 2 Open · Home v3"; live engine-fed events rendered (African Stars Tour 2027 — ON SALE NOW, all-in from R503.55); console clean (React devtools info + HMR only, zero errors); browser-context `fetch('/api/engine/events')` → **114 events**; screenshot `platform/ops/reports/assets/oss-w0-browser-home-2026-11-26.png` |
| GitLab CI | Bisect pipeline [#33](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3117030464) (base config, same tree) **SUCCESS**; final pipeline [#37](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3117070259) on `f948a07` — **SUCCESS** (vault, lint, oss-scripts-syntax, oss-env-template, oss-compose-config + SAST/Secret-Detection) |

**Found-and-fixed during verification (honest record):**
1. The first live emit proof crashed with `CHECK constraint failed: status IN ('PENDING','DELIVERED','FAILED')` — the `webhook_deliveries.status` constraint predated `SKIPPED`. Fixed by schema v2.12 (DDL widened for fresh DBs + guarded idempotent table rebuild for existing DBs, the established db.ts migration pattern); re-proof green above. One `PENDING` row from the failed first attempt remains in the ephemeral dev DB (resseedable fixture data, not tracked anywhere).
2. **CI pipelines #29-#32 failed at creation** (instant, zero jobs, `yaml_errors: null`) on both config variants. Bisection on the branch settled it: commit `3bbc98e` reverted `.gitlab-ci.yml` to the byte-exact base while keeping every other W0 file — pipeline #33 ran green on the same tree, proving the failure was the CI file content, not the include mechanism, branch, push, MR or repository (the earlier `include: - local:` theory is retracted). Machine-checking the config then exposed the real defect: three script steps (`echo "WARN: …"` lines carrying colon+space) parsed as **YAML maps, not strings** — unquoted plain scalars turn `key: value` shapes into mappings, and GitLab rejects non-string `script` steps at pipeline creation with exactly the silent instant-fail signature observed. Python `yaml.safe_load` had not caught it because a map is valid YAML and only the top-level keys were checked. Fix (`5329f30`): the three lines are single-quoted; every script step of every job is now asserted string-typed as a pre-push check. Pipeline #34 then created and ran the job set (vault, lint, oss-scripts-syntax SUCCESS) with `oss-env-template` still red.
3. **`oss-env-template` kept failing** (pipelines #34–#36). Two stacked causes, both fixed: (a) the CI check `grep -q '^TH_PARTNER_WEBHOOK_PROVIDER=disabled$'` anchors to end-of-line while the template line carried a trailing inline comment — no match, exit 1 (`8451666`: the template line is now bare with its comment on the previous line — also safer dotenv semantics — and the grep tolerates trailing whitespace); (b) the alpine:3.20 job image **ships no git binary**, so `git ls-files --error-unmatch` exited 127 before the greps ever ran (`f948a07`: `apk add --no-cache git` precedes the check). The exact job script was re-run locally green before each push.
4. **Result: pipeline [#37](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3117070259) on `f948a07` — SUCCESS (196 s, all jobs).** The `!override` port-override tag in compose.oss.yml validated cleanly against the runner's docker-cli-compose (Compose ≥ v2.24 confirmed in practice).

## 4. Compose overlay design (E1 tooling, W0 proves config only)

| Service | Profile | Image pin | Licence | RAM cap | W0 proof |
|---|---|---|---|---|---|
| PostgreSQL (base) | core | `16-alpine` (base; pin at E1) | PostgreSQL Licence | 512m | merged-config valid (CI) |
| Mailpit | mailtest | `axllent/mailpit:v1.21.0` | MIT | 128m | merged-config valid |
| Meilisearch CE | search | `getmeili/meilisearch:v1.12.0` | MIT | 512m | merged-config valid |
| Ollama | ai-local | `ollama/ollama:0.5.7` | MIT | 4g | merged-config valid |
| Uptime Kuma | telemetry | `louislam/uptime-kuma:1.23.13` | MIT | 256m | merged-config valid |
| Redpanda / ClickHouse / Metabase (base) | outbox / analytics[+business] / business | base tags (`latest` defects documented; pin at E1) | BSL / Apache-2.0 / AGPL-3.0 | 768m/1g/1g | gated, loopback-bound |

All published ports `127.0.0.1`-bound; `!override` (Compose ≥ v2.24) prevents the base `0.0.0.0` binds from duplicating; `MEILI_NO_ANALYTICS=true`; Ollama pulls no models. Docker is absent on THIS host — the CI job `oss-compose-config` validates the merged configuration client-side on every push (WARN-skip only if docker tooling is unavailable on the runner).

## 5. Secrets & configuration posture

- Tracked template is placeholders-only; the CI job `oss-env-template` greps for real-looking secret shapes and fails on any hit, and asserts the default `TH_PARTNER_WEBHOOK_PROVIDER=disabled`.
- **`.gitignore` defect found and fixed:** the blanket `.env*` rule (line 34) was behaviorally verified to swallow `platform/ops/environments/.env.oss.example` — the W0 env contract would have silently never landed in git. Negation added; `git ls-files` now lists the template; artifact-leak-check still PASS (its `^\.env` pattern is root-anchored).
- Real local values → `.env.oss.local` (ignored, verified). No `NEXT_PUBLIC_*` keys exist in the codebase (verified). Engine env stays server-side. E2+ credentials: vault reference only per `psp-agreements/credential-handoff-runbook.md` (two-channel handoff; never chat/git/CI).
- Backstops standing: GitLab SAST + Secret-Detection includes, `artifact-leak-check.sh`, `vault-check.sh`, `.gitignore` rules.

## 6. Owner access requests (first return)

**E0/W0 (now): NO Owner accounts or credentials required.** The environment is self-sufficient (loopback, SQLite fixtures, deterministic mocks, $0). Non-blocking confirmations requested:
1. Acknowledge this W0/E0 plan and the Draft MR as within the dispatched implementation responsibilities (the dispatch grants exactly this — no billing, no merges, no live authority).
2. Name the independent reviewer for MR dispositions (ACCEPT/REMEDIATE/BLOCK per the contract).
3. Decide the optional trusted self-hosted runner (also removes the sandbox egress fragility, blocker B-04).

**E1 (next, still no accounts):** tile-provider terms acceptance (OpenFreeMap/OSM attribution), local-HTTPS method decision for the future passkey RP origin, Ollama hardware headroom confirmation.

**E2 (per-provider, one at a time, each a bounded MR + redacted request filed before Owner acts):** Paynow test merchant → Paystack test → Stripe test keys → PayPal sandbox app → WhatsApp Cloud API test app → SMS/USSD telecom test account → transactional email sender domain (SPF/DKIM/DMARC) → external MCP server approvals (read-only) → first external partner tester for the internal MCP. Full redacted templates (REQUEST_ID / scopes / probes / negative tests / rollback) are prepared in MR !2's `owner-access-matrix.md`; the phased schedule with all ten E2 request skeletons was delivered in this return's chat report.

**E3 (UAT):** protected preview domain, tester accounts, low-end Android/iPhone, scanner hardware, rollback acceptance.

## 7. Unresolved security / architectural blockers (register)

| ID | Sev | Blocker | Owner action |
|---|---|---|---|
| B-01 | P0 | This session's GitLab PAT was again transmitted via chat (4th documented occurrence) — installed at `~/.gitlab-token` (600), never printed, never in tree; revocation/rotation of the previous one is recorded on MR !3 | **Rotate this PAT after the session**; future handoffs via the runbook two-channel path only |
| B-02 | P1 | Three Draft MRs target main (!2 docs, !3 LR05 security+CI, !4 this W0); all unmerged | Disposition in order !2 → !3 → !4 (W0 CI include-line keeps the conflict surface to one line) |
| B-03 | P1 | main-branch security gaps (static demo tokens, localStorage sessions, in-memory rate limiters) — remediated on unmerged !3 | Merge !3 before any E2/E3 exposure (hard gate) |
| B-06 | P1 | Sandbox exposes a single port; E2 staging/E3 UAT hosting has no path (by design) | Authorize E2 host / E3 protected domain when the first requests are filed |
| B-08 | P1 | Capability contract items absent: passkeys, reminder delivery, 13th Data Feeds API class (12/13 live) | Confirm hardening order after !3 merges (W2/W4 packages) |
| B-04/B-05/B-07/B-09/B-10/B-11 | P2 | egress/UA fragility · dev-compose insecurity (superseded by this overlay) · CI full-gate gap (Issue #1, !3 adds engine-tests + secret-scan) · scanner-scope gaps · `public/` custody rule | none blocking W0; tracked in the first-return chat report |

## 8. Acceptance-state table (contract lifecycle vocabulary)

| Component | NOT_CONFIGURED | CONFIGURED | BOOTED | WIRED | SANDBOX_VERIFIED | UAT_VERIFIED |
|---|---|---|---|---|---|---|
| Next app :3000 | | | ✔ (live) | | | |
| engine-core :3021 | | | ✔ (live, smoke-proven) | | | |
| SQLite fixtures (engine + prisma) | | | ✔ (bootstrap-verified) | | | |
| Provider-mode seam | | | | ✔ (disabled default, live SKIPPED proof) | | |
| Compose profiles (mail/search/ai/telemetry/core) | | ✔ (config-validated) | *(docker hosts)* | | | |
| PostgreSQL ledger (profile core) | | ✔ | *(docker hosts)* | | | |
| CI oss jobs | | ✔ (first pipeline = proof) | | | | |
| Mail wiring / search index / AI | ✔ (W1/W2/W5 packages) | | | | | |

**Definition of READY progress:** fresh clone + one documented bootstrap → **achieved** (`scripts/oss/bootstrap.sh`, executed end-to-end EXIT 0 on a warm host; dry-run for cold hosts; no accounts, no credentials, $0). Deterministic mock providers ✔. Fully described per-tool config/secrets path ✔. CI verifies baseline ✔ (vault/lint/SAST/Secret-Detection + 3 new oss jobs). Tests demonstrate the integration seam per authorized rail → seam proven for the only outbound rail that exists; remaining rails are E2-gated by design. Approved Owner UAT can launch independently → E3 not provisioned (correct — separate authorization).

## 9. Rollback

`git branch -D oss/w0-e0-local-environment-20261126` (branch only; nothing merged, nothing deployed) + `bash scripts/oss/teardown.sh` (compose services only, volumes kept by default). No production data, no external accounts, no bills exist to undo. The engine schema v2.12 migration is additive (CHECK widened; pure row copy) and idempotent.

## 10. Next single authorized action

Independent reviewer disposition on Draft MR !4 (this branch) — ACCEPT / REMEDIATE / BLOCK — alongside the Owner confirmations in §6. No merge, no deployment, no external provisioning without separate Owner authorization.
