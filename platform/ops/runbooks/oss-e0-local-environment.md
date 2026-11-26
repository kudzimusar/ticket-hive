# TicketHive E0 local environment — OSS runbook (TH-OSS-INTEGRATION-01-R2 W0)

**Status:** RUNNABLE (W0). **Source baseline:** `main@a0105a7d9cb764a5f965d55c32f7c12b2ce85074` + this branch.
**Contract:** `platform/ops/runbooks/oss-integration-execution-contract.md` (MR !2) — E0 tier: developer host, loopback only, no external accounts, no live keys, $0.

## 1. Startup

```bash
bash scripts/oss/bootstrap.sh                 # everything: 8 idempotent steps
bash scripts/oss/bootstrap.sh --dry-run       # print the plan, run nothing
bash scripts/oss/bootstrap.sh --profile mailtest   # + Mailpit (docker hosts only)
bash scripts/oss/bootstrap.sh --reseed        # fixture reset (demo data only)
```

Steps: repo state → prerequisites (bun/node/git/curl; docker/psql/cargo optional WARNs) → `bun install --frozen-lockfile` → prisma generate + push (`DATABASE_URL`, fallback `file:./db/custom.db`) → engine workspace → engine-core up via `platform/ops/gate-review/ensure-engine.sh` (self-healing, port-identity kill, health-wait) → app :3000 (detects an existing owner — a harness dev server is never killed) → fixtures (engine boot-seeds `seedIfEmpty()`; ~114 events) → optional profiles + final probes (3000/, 3000/api/engine/events, 3021/api/health).

Fresh-clone prerequisites: bun 1.x, node, git, curl. **No Docker, no accounts, no credentials.**

## 2. Ports (all loopback in E0; nothing published externally)

| Port | Service | Profile |
|---|---|---|
| 3000 | Next.js app (harness `bun run dev`) | always (E0 core) |
| 3021 | engine-core (`bun --hot`, `ensure-engine.sh`) | always (E0 core) |
| 5432 | PostgreSQL (ledger acceptance tests) | `core` (docker) |
| 8025 / 1025 | Mailpit web / SMTP sink | `mailtest` (docker) |
| 7700 | Meilisearch CE | `search` (docker) |
| 11434 | Ollama | `ai-local` (docker, heavy) |
| 3002 | Uptime Kuma | `telemetry` (docker) |
| 9092 / 8123 / 3001 | Redpanda / ClickHouse / Metabase (base compose) | `outbox` / `analytics`[+`business`] / `business` |
| 81 | Caddy (harness gateway, `XTransformPort` legacy) | optional; app data path is the same-origin `/api/engine/*` proxy |

## 3. Compose profiles (docker hosts)

```bash
docker compose -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml --profile mailtest up -d
docker compose -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml config --profiles
```

- **Nothing starts without `--profile`** — the overlay assigns a profile to EVERY service (base included).
- All published ports are `127.0.0.1`-bound (the base file binds `0.0.0.0` — that dev-compose defect is superseded here, see §7).
- `!override` on ports needs Compose ≥ v2.24 (older tools duplicate the base bind).
- Image pins + licences + RAM budgets: see the header of `compose.oss.yml`. Base-file `latest` tags (redpanda, metabase) are a known defect to pin in an E1 MR.

## 4. Resource budget (measured host for W0: 2 cores, 3.9 GiB RAM, x86_64)

| Tier | RAM floor |
|---|---|
| E0 core (app + engine + SQLite) | ~0.6 GiB |
| + `mailtest` | +128 MiB |
| + `core` (Postgres) | +512 MiB |
| + `search` (Meilisearch) | +512 MiB |
| + `telemetry` (Kuma) | +256 MiB |
| + `ai-local` (Ollama) | +4 GiB cap — document host headroom before enabling |

## 5. Network egress (E0: none beyond package installs)

- `bun install` (CDN) and optional `apk`/docker image pulls are the ONLY egress.
- Meilisearch runs with `MEILI_NO_ANALYTICS=true`; Ollama pulls NO models in E0.
- Engine outbound HTTP is gated by the provider seam: `TH_PARTNER_WEBHOOK_PROVIDER` (default `disabled` → webhook deliveries are RECORDED as `SKIPPED`, never sent; `mock` restores the in-engine sink demo). Payment rails and channels are deterministic in-process simulations — no PSP/Graph API calls exist in the codebase.
- `scripts/oss/doctor.sh` verifies all of the above read-only.

## 6. Backup / restore (E0)

- Engine SQLite (`mini-services/engine-core/data/engine.db`): **ephemeral by design** (git-ignored, reseedable). Reset: `bash scripts/oss/bootstrap.sh --reseed` (POST `/api/admin/reseed` as demo-admin) or delete the `data/` dir — boot DDL + seed rebuild everything.
- Prisma fixture (`db/custom.db`, git-ignored): `cp db/custom.db db/custom.db.bak`; restore = copy back + `bun run db:push`.
- Postgres ledger (profile `core`): schema regenerates from `platform/ledger/migrate/001_ledger.sql` (compose init mount). Volume deletion is the documented reset (`scripts/oss/teardown.sh --volumes --confirm-destroy-data`).

## 7. Teardown

```bash
bash scripts/oss/teardown.sh                          # stop compose services, volumes kept
bash scripts/oss/teardown.sh --volumes --confirm-destroy-data   # explicit destructive opt-in
```

Never touches: the git tree, SQLite files, the app/engine processes, `~/.gitlab-token`.

## 8. Verification battery

```bash
bash scripts/oss/test.sh --quick     # lint + root tsc
bash scripts/oss/test.sh             # + engine tsc · live engine smoke · ops tsc · Rust (where cargo exists) · leak/vault checks
bash scripts/oss/test.sh --drills    # + D1–D4 gate review (files its own dated report)
```

Diagnostics: `bash scripts/oss/doctor.sh` (read-only, redacted — env values never printed, key counts only).

## 9. Known E0 limitations (honest)

- No mail code exists yet (W2: Mailpit wiring + provider-neutral transport).
- Rust battery needs a cargo-capable host (this W0 host has none — `test.sh` WARN-skips it; run-ci.sh hard-fails there, by design).
- Docker profiles are CONFIGURED but not booted on docker-less hosts (CI job `oss-compose-config` validates the merged config syntax on every push).
- Staff demo tokens / localStorage sessions / in-memory rate limiters remain the main-branch posture — remediated on open MR !3 (LR05), merge-gated before any E2/E3 exposure.
