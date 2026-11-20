# TicketHive Platform — Track A (Rust + TrailBase skeleton)

Phase 0, Track A platform skeleton. Governing plans: master plan view 9
(monorepo + build order), view 10 (on-sale engine + REA event schema), view 11
(PSP rails + ALLOCATE split rules), view 12 (fan journey + PWA budgets),
view 13 (venue edge + passes), view 14 (S1/S3 acceptance criteria),
view 16 (SLOs + ledger invariants); blueprint view 33 (architecture),
view 36 (VERIFY rule).

## Monorepo map

| Package | Contents | Language |
| --- | --- | --- |
| `engine/` | On-sale engine: atomic holds, waiting-room admission, seat/GA allocation, all-in pricing | Rust |
| `ledger/` | REA double-entry domain: event schemas, postings, split rules, payout calculation | Rust |
| `adapters/` | `paynow` / `paystack` / `stripe` / `paypal` behind one `PaymentRail` trait | Rust |
| `web/` | Next.js PWA: discovery, checkout, passes, promoter dashboard | TypeScript |
| `edge/` | Venue sync: signed snapshots, delayed sync, scanner/POS sync contracts | Rust |
| `pass/` | Credential service: issuance, rotation, revocation, signed admission manifests | Rust |
| `ops/` | Deploy (af-south-1 + EU DR), observability, runbooks, load tests | Terraform + Rust (est.) |

Note on `web/`: the Next.js PWA **lives at the repository root**
(`src/app` + `src/components` + `next.config.ts`). In the production monorepo
it is mounted as `web/`. The placeholder `web/README.md` in this skeleton
documents that mount contract.

## Rule R3 — the control split

- **TrailBase / SQLite (operational store)**: RBAC, generated APIs, realtime,
  venue edge nodes. Holds projections of authority data plus **transactional
  outboxes** for events flowing toward the authority.
- **PostgreSQL (the sole financial authority)**: the append-only, double-entry
  REA ledger. Every economic fact (view 10 event schema) is committed here,
  immutably, and journal replay reproduces every balance.
- SQLite/TrailBase nodes are **operating projections — they never
  independently create money**. Inventory counters, hold state and admission
  manifests are operational facts; the only place a payment, refund, split or
  payout becomes economically real is a `ledger` append inside PostgreSQL.

## Build order (master plan view 9)

1. **web/PWA surfaces first**: discovery → event → all-in price → hold → pay →
   pass. The all-in price is shown *before* checkout (anti-drip stance,
   view 12).
2. **Box office / offline** (venue edge nodes, cash gates, scanner sync).
3. **Conversational channels** (WhatsApp / USSD ordering).
4. **Native apps**.

## Sprint S1 acceptance criteria (master plan view 14)

| Criterion | Where it is met |
| --- | --- |
| Fresh clone → CI green (fmt + clippy + tests + web build) | `.github/workflows/ci.yml` runs `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, then the web PWA lint + build |
| TrailBase schema v1 (users, events, inventory, orders) migrates up/down cleanly | Lands with the S1 TrailBase service; the migration discipline (up + down files) is already exercised by `ledger/migrate/001_ledger.sql` + `001_ledger.down.sql` |
| RBAC matrix (fan 403 on promoter routes, staff 403 on admin routes) | Enforced by the TrailBase RBAC layer wired in S1; the matrix is pinned in the ops runbooks |
| Staging auto-deploys from main | `staging-deploy` job in CI (gated on the two build jobs; wired to infra in S1) |

## Local development

```bash
# Rust workspace (engine, ledger, adapters, pass, edge)
cargo test --workspace
cargo clippy --all-targets -- -D warnings

# Full local stack: postgres:16 (ledger), redpanda (outbox relay),
# clickhouse + metabase (consented analytics), trailbase (venue projection)
docker compose -f ops/docker-compose.dev.yml up -d
```

The ledger DDL (append-only `ledger_events` / `ledger_postings` with an
immutability trigger) is at `ledger/migrate/001_ledger.sql` and is applied by
`PgJournal::connect` via `sqlx` migrations.

## Evidence

This skeleton is committed as **Phase 0 Track A evidence for gate G6**
(master plan view 24): the crate structure, event schema, rail contracts and
unit tests here are the executable proof that the architecture in blueprint
view 33 can be built as specified.
