# TicketHive platform monorepo — Track A skeleton

> Phase 0 · Foundation · master plan view 9 · blueprint view 33 · Rule R3
> Committed as gate **G6** evidence (master plan view 24: monorepo + CI deployed,
> TrailBase schema v1, RBAC auth, dev environment live).

## Monorepo map — seven packages

| Package | Contents | Language | Owner |
| --- | --- | --- | --- |
| `engine/` | On-sale engine: atomic holds, waiting-room admission, seat/GA allocation, all-in pricing | Rust | Core pod |
| `ledger/` | REA double-entry domain: event schemas, postings, split rules, payout calculation | Rust | Ledger pod |
| `adapters/` | `paynow/` `paystack/` `stripe/` `paypal/` behind one `PaymentRail` trait | Rust | Payments pod |
| `web/` | Next.js PWA: discovery, checkout, passes, promoter dashboard — **lives at the repository root** (`src/app`, `src/components`), mounted as `web/` in the production monorepo | TypeScript | Web pod |
| `edge/` | Venue sync: signed snapshots, delayed sync, scanner/POS sync contracts | Rust | Field ops pod |
| `pass/` | Credential service: issuance, rotation, revocation, signed admission manifests | Rust | Security pod |
| `ops/` | Deploy (af-south-1 + EU DR), observability, runbooks, load tests | Terraform + Rust (est.) | SRE pod |

## Rule R3 — the control split, enforced in code

**TrailBase/SQLite nodes are operating projections and transactional outboxes —
never independent money creation.** Every financial posting commits only to the
PostgreSQL ledger (`ledger/`). SQLite/TrailBase nodes (venue edge, box office,
scanner caches) hold projections and the outbox; no SQLite node can create a
posting. Sub-millisecond TrailBase reads are local vendor benchmarks, not global
consistency guarantees; correctness for money lives only in PostgreSQL.

## Build order (Rule R4)

web/PWA surfaces first — **discovery → event → all-in price → hold → pay → pass** —
then box office/offline, then conversational channels (WhatsApp/USSD), then
native apps. No launch dependency on app stores.

## Sprint S1 acceptance criteria mapping (master plan view 14)

1. **Fresh clone → CI green** — `.github/workflows/ci.yml` runs
   `cargo fmt --check` + `cargo clippy -D warnings` + `cargo test --workspace`
   and the web lint; per-crate unit tests are committed here as S1 evidence.
   **Executed on the Phase 0 sandbox toolchain (Rust 1.100.0): fmt clean,
   clippy clean, 66/66 tests green** (engine 21 · ledger 10 · adapters 17 ·
   pass 12 · edge 6) — re-executed live and re-verified 2026-11-20 — plus
   three domain fixes surfaced by that run: TTL
   reclaim now restores inventory, the fan fee is clamped at the exact 8%
   cap, and the revocation-snapshot signature compare was un-inverted.
2. **TrailBase schema v1** — users, events, inventory, orders (see the
   engine-core reference service and `engine/src/inventory.rs`; migrations up/down).
3. **RBAC matrix** — fan 403 on promoter routes, staff 403 on admin routes
   (demonstrated live in the engine-core reference service + web console).
4. **Staging auto-deploys from main** — CI `staging-deploy` job (wired to
   af-south-1 infra during S1).

## Commands

```bash
cargo test --workspace                 # fmt + clippy + tests are the CI gate
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all
docker compose -f ops/docker-compose.dev.yml up -d   # postgres · redpanda · clickhouse · metabase
```

## Dev environment

The deployed dev environment for this skeleton is live (Next.js PWA + the
engine-core reference service implementing the Rust domain rules — order state
machine, REA journal, payment-rail webhooks, pass rotation — against SQLite as
the TrailBase-style projection layer). Production target: AWS af-south-1
(Cape Town) primary + EU DR (`ops/README.md`).
