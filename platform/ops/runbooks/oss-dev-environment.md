> **2026-11-26 SOURCE AND OWNER-GO UPDATE — READ FIRST:** GitLab `main` is now `a0105a7d9cb764a5f965d55c32f7c12b2ce85074` (R2–R8 source published, main pipeline #21 green for the configured mirror jobs). **Do not treat earlier "source absent" text as current.** The source-delta matrix records D-RGO for R2–R8, but that is not blanket authority for installing new OSS products, paid accounts or deployment. Use the [environment-first contract](../runbooks/oss-integration-execution-contract.md) and the [Owner access register](../integrations/owner-access-matrix.md). This docs Draft MR remains unmerged. Any old NO-BUILD text is historical custody and does not override the revised gate analysis below.

# TicketHive — cost-minimal open-source development environment (PREPARATION)
**Status:** DOCUMENTED, NOT PROVISIONED · [Issue #2](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2)
**Authority gate:** read `RULES.md`, `platform/ops/research/rea-replan-2026-11-25.md` and verified source recovery first. Current GitLab main is a0105a7d and contains the reported R2–R8 source; independent product acceptance and separate OSS implementation authority still need a gate. The below commands are proposed for the agent **only after release of the NO-BUILD hold**.

## 0. Custody before installing anything
- Compare actual GitLab main exact SHA, recovered source branch, Git ancestry / diff, signatures and source tree. File verification receipt. Never force-push or overwrite main or GLM candidate.
- Use a new **topic branch off the independently accepted recovered source**, not this documentation branch and not an old baseline. Open Draft MR; no merges or deployments.
- Record host OS/arch, available RAM/disk, Docker Engine/Compose plugin, Bun, Rust/cargo/rustfmt/clippy, Node (if required by tooling), psql, Git and browser versions. Use pinned versions matching lockfiles/CI where available. Source `bun.lock` is authoritative for the web.

## 1. Smallest possible boot
- Base: Next.js/PWA + existing engine-core + local SQLite fixture/projection; add PostgreSQL **only for ledger acceptance tests**. Preserve working domain services.
- Operational services by documented `--profile` opt-in: `core` (Postgres), `search` (Meilisearch), `mailtest` (Mailpit), `telemetry` (Uptime Kuma / metrics), `ai-local` (Ollama), `business` (Metabase). Do **not** run all profiles by default.
- `platform/ops/docker-compose.dev.yml` presently binds host ports broadly, uses a literal `dev-only` PG password and mutable `latest` images for Redpanda/Metabase. Treat it as a **development skeleton**, not secure deployable infrastructure. In a future bounded MR: bind only `127.0.0.1`, use local ignored secret values, pin digests, set memory limits, use health checks, mount named volumes and keep opt-in services on a non-public network.
- TrailBase is commented in Compose: first verify effective auth/RBAC/projection contracts in recovered source, version and OSL-3.0 obligations before activation.
- Port planning (override on conflict): PWA 3000; engine 3021; PostgreSQL 5432 (loopback only); Meilisearch 7700 (loopback); Mailpit web 8025 / SMTP 1025 (loopback); Ollama 11434 (loopback). None is to be publicly published in development.

## 2. Safe configuration
- Copy `platform/ops/environments/.env.oss.example` into ignored local `.env.oss.local` **after** sign-off. This template has no real credentials and does not initiate service startup.
- Keep all API keys, SMTP/PSP/provider credentials, session keys and financial/IDV signing seeds out of GitLab public repository and CI logs. `git status --ignored` + Gitleaks preflight. Never display secrets on screen or paste them into issues.
- External providers: use mocked webhook recordings and officially permitted sandbox credentials; deny external network egress to dev sinks where practical. No real money or customer information.

## 3. Stepwise approved bootstrap command outline
```bash
# Run ONLY on an approved recovered checkout; NOT an instruction to execute while hold remains
git rev-parse HEAD && git status --porcelain=v1
bun install --frozen-lockfile
(cd platform && cargo fmt --all -- --check)
(cd platform && cargo clippy --workspace --all-targets -- -D warnings)
(cd platform && cargo test --workspace)
bun run lint
bunx tsc --noEmit
# inspect new Compose overlays before any execution
docker compose -f platform/ops/docker-compose.dev.yml config
# start only a selected, reviewed profile after source/secret/port checks
# docker compose -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml --profile core up -d
```
All observed pass/fail statuses must be captured on the exact running HEAD; commands here are **not evidence of execution**. Existing `platform/ops/ci/run-ci.sh` expects a live engine and contains specific sandbox assumptions; never treat failure or success as equivalent to full GitLab CI. Track CI-GATE-01 (#1).

## 4. Integration seams (proposed future MRs)
- `src/components/fan/` → discovery/search/map passkey UI; server `src/app/api/` proxies to backend services. Never expose search admin tokens in browser.
- `mini-services/engine-core/src/` and Rust `platform/engine/` → canonical events, inventory, holds, order state, authenticated account and outbox; do not write through Meilisearch or map cache.
- `platform/adapters/` → PSP adapters only; signed webhook and idempotency callbacks. `platform/ledger/` → financial receipts and reconciliation. Existing end-to-end patterns must remain valid.
- `platform/pass/`, `platform/edge/` → signed ticket/scanner verification; ZXing only camera decoding/transport.
- `src/components/channels/`, `src/components/clients/`, `src/components/apis/` → link optional messaging/CRM/OpenAPI tools, not new independent customer records or payment state.
- `platform/ops/` → local Compose overlays, CI, dependency lock report, budget, runbooks, immutable evidence.

## 5. Per-service acceptance before calling it connected
- Explicit pinned image/library, license/permissions and SBOM, nonroot/container network review, ports and memory limit, health check, startup and teardown, persistence/backup strategy, secret handling.
- Integration contract: caller, server-side adapter, data-owner, authentication, rate-limiting, outage fallback, retries, timeout, idempotency, GDPR/POPIA/ZW privacy controls as applicable.
- Unit + integration + Playwright low-end mobile and accessibility; error/negative path + data isolation; finance/scanner extra tests; a dated exact-SHA receipt under `platform/ops/reports/`.
- Verify a service **after** stopping it: checkout and pass validation should fail safe or degrade to documented fallback. Successful `docker ps` is not integration proof.

## 6. Genuine cash-cost gates
| Category | Software cost | Real-world cost / gate |
|---|---|---|
| OSS packages on developer workstation | Usually $0 licence fees | RAM, CPU, disk, power, maintenance, licences and model weights |
| Free GitLab + optional self-managed Runner | Free software | Runner hardware & updates; GitLab-hosted minute quotas may apply |
| Local Meilisearch, Mailpit, Ollama | Free software; model-dependent | RAM/GPU, disk, backups, production hosting |
| Maps / OSM / OpenFreeMap | Public options can be free | Provider ToS/attribution/availability; commercial SLA/hosting |
| PSP, WhatsApp, USSD, SMS, email delivery | Adapter software can be free | Per-transaction, carrier, deliverability, telecom charges |
| AWS / Coolify | Coolify software free | AWS or server cost; AWS Terraform in repo is **not** applied |
| Identity, banking, escrow, settlement | OCR/tools can be free | Regulatory licensing, counsel, merchant-bank contract |

No paid resource is to be created during this preparation phase. Backups include actual verified restore, not a nominal archive.
