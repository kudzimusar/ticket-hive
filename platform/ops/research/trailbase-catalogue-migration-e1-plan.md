# E1 migration preparation — isolated TrailBase catalogue read model

**Programme:** TH-OSS-INTEGRATION-01-R3 · **Status:** PROPOSAL_ONLY / NOT_EXECUTED · **Base:** protected main `6198cfdb455ebadb46a77e798ec4c4150d1a57f0`. Uses only fictional/synthetic catalogue data.

## Boundary and intended mechanism

The existing `mini-services/engine-core/src/catalog/{intake,intake-profiles,store,schema}.ts` and its 14-table operational registry remain the *reference* importer (see `platform/ops/reports/trailbase-importer-plan-2026-11-27.md`). The future TrailBase node hosts only operational catalogue projections and BOH review state. It must not create an inventory/hold/price, issue a pass, initiate payout, approve a payment or write ledger postings. Those remain existing Rust domain code plus PostgreSQL financial authority. This file is NOT an instruction to run a production migration.

## Bounded E1 implementation sequence (separate Draft MR after host/reviewer gates)

1. Pin upstream TrailBase release **and digest** to approved host architecture; verify OSL-3.0 license and any third-party dependencies/EE restrictions. Record resource/cost/bundle-size/rollback; do not use `:latest`.
2. Create isolated profile `catalogue-trailbase-lab` with `127.0.0.1` binding, nonprivileged process, read-only application scope where feasible, bounded memory, persistent scratch volume, no production credentials or endpoints.
3. Export the 14 canonical registry tables from a **fresh synthetic** Bun/SQLite database using the existing `catalog-backup.ts` contract. Compute SHA-256 and per-table row-count manifest; redact addresses/contact/private CRM fields for read projections.
4. Define versioned TrailBase migration files under a separate `catalogue` namespace, preserving `source_system + external_id` uniqueness, snapshot hashes, quarantine/accept/reconcile dispositions, administrative RBAC and immutable provenance. Do not copy financial schemas or modify `platform/ledger/migrate/001_ledger.sql`.
5. Replay synthetic rows only into a scratch TrailBase instance; verify row counts, uniqueness, idempotent second import, orphan/reference negative tests and non-public flags. Assert **zero** changes to `events`, `orders`, `holds`, `intents`, `ledger_events`, `ledger_postings`, or `admission_rights`.
6. Test restart persistence, forced failure/partial import rollback, backup and restore into a **new** scratch volume, source hash parity and route-policy denials. Capture actual CPU/RAM/disk, startup duration, port exposure and image digest.
7. Maintain the Bun catalogue adapter as rollback/source of truth until separate architecture/go-live decisions approve TrailBase adoption. Document zero-downtime dual-read strategy if required; NO dual-write commerce authority.

**Gate for execution:** Owner-approved local Docker host + accepted W0 security correction + independent reviewer. **Gate for any future production cutover:** separate Owner decision on exact schema, data custody, identity/RBAC, migration backup, UAT and rollback.
