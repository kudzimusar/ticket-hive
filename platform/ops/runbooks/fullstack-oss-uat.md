# TicketHive full-stack UAT operations

TH-FULLSTACK-OSS-UAT-01 extends [the E0–E3 contract](oss-integration-execution-contract.md). Read the [Owner preview runbook](owner-private-preview.md) for the external acceptance and tester identity gates.

## Host and state

Use an Owner-controlled Debian or Ubuntu host, or a persistent Linux VM on the Owner’s Mac. Use a dedicated unprivileged account, a clean GitLab checkout, Git, Bun, Node.js, curl and Bash 4.4+. The tested toolchain was Bun 1.4.5, Node 24.22.3 and Rust 1.95.0. Use Compose 2.24 or newer with the base file and overlay together. Treat the base file and legacy root Caddyfile as separate historical development configuration.

Create a canonical directory outside the checkout, owned by the service account with mode 700. Give each persistent host its own directory on a disk covered by the Owner’s backup policy. The launcher creates and marks separate `full-uat` and `owner-preview` fixture directories there. The lanes use the same loopback ports. Run them sequentially on one host or use separate Linux VMs or network namespaces for simultaneous access. Keep the checked-out commit identical.

## Start, verify and stop

Use the reviewed commit and install frozen dependencies once in both the root and engine directories. In the root, generate Prisma with `bun run db:generate`. Provision only the synthetic databases needed by your tests. The launcher uses the engine’s existing SQLite boot migration and seed path. FULL-UAT initializes a separate Prisma SQLite fixture for Next’s feedback endpoint and fails closed if its schema push would require accepting data loss. PostgreSQL starts separately from the `core` profile and uses an isolated volume.

| Lane | Start | Application boundary |
| --- | --- | --- |
| FULL-UAT | `bash scripts/oss/run-uat.sh full-uat "$TH_UAT_STATE_ROOT"` | Next development UI at 127.0.0.1:3000. Real Bun at 127.0.0.1:3021 with fixture credentials and simulated rails. Keep this on a trusted private host. |
| OWNER-PREVIEW | Build and stamp below, then `bash scripts/oss/run-uat.sh owner-preview "$TH_UAT_STATE_ROOT"` | Standalone Next and real Bun on the same loopback ports with separate synthetic data, disabled demo authentication and disabled outbound providers. |

Build OWNER-PREVIEW from the clean checkout immediately before starting the lane.

```bash
TH_PREVIEW_MODE=1 NEXT_TELEMETRY_DISABLED=1 bun run build &&
  git rev-parse --verify HEAD > .next/standalone/.tickethive-build-sha
```

The launcher compares the readiness response at `/api/engine/health` through the Next proxy with Git HEAD and the selected runtime mode. For OWNER-PREVIEW, also inspect the footer SHA, provider state and protected route denials. Use `platform/ops/environments/Caddyfile.owner-preview` as an optional fixed loopback gateway on port 3080. Caddy forwards to Next only. The outer private HTTPS transport supplies authentication and TLS. A successful local HTTP check grants no exposure authority.

Stop through the supervisor or send TERM to the foreground launcher. To update, stop both lanes, back up their data, check out the new reviewed commit, reinstall frozen dependencies, regenerate and rebuild as required, and repeat health and smoke tests. Retain the previous source and a pre-update backup for rollback. Keep the external exposure gate closed until exact-head independent source and security acceptance is recorded and the approved host and tester identity are verified.

## Compose and recovery

Validate the existing profiles with both Compose files. Start only the authorized profile by passing it explicitly. The `core` profile pins PostgreSQL 16 Alpine by manifest digest and binds port 5432 to loopback. Configure a local test password outside Git before initializing its named volume. The supplied SQL migration is intended for a fresh synthetic ledger. Keep supporting profiles opt-in and observe the Mailpit, broker and TrailBase gates in the integration register. Use `stop` to keep Compose volumes.

- **SQLite** — Stop the lane before copying data. Use SQLite’s backup API or a consistent copy of the stopped database with its sidecars. Verify SQLite integrity, restore to a separate marked fixture directory, start that fixture and compare known event IDs and expected fixture records. Keep the original until verification passes.
- **PostgreSQL** — Use a private custom-format `pg_dump`, then restore with `pg_restore --exit-on-error` to a separate empty synthetic database. Check posting totals, event counts and immutability triggers. Never point the synthetic initializer or restore drill at a persistent financial database.
- **Provider tests** — Use the existing engine test runner, S5/S6 harnesses and drill registry against separate synthetic Full UAT fixtures. Some domain harnesses reseed fixtures and file results. Run them against a throwaway fixture whose loopback engine identity you have verified. Keep all raw receipts that contain tokens or fixture-level identifiers in private storage. File summary receipts under the programme work items.

## Software and cost

Operating-system packaging and internal host operation incurred $0 in this execution. The TicketHive Rust workspace declares a proprietary licence. Next.js, Bun and Mailpit use MIT, Caddy uses Apache-2.0, Rust is MIT/Apache-2.0, SQLite is public domain and PostgreSQL uses the PostgreSQL License. Compose is available as an Apache-2.0 CLI. Check distributed packages and images for third-party notices before redistribution.

TrailBase uses OSL-3.0, including terms for external deployment. Review the version and proposed integration before activation. Redpanda community releases are source-available under their applicable release licence. Kafka (Apache-2.0) remains an evaluated substitute subject to compatibility and separate approval. Review the Metabase edition’s AGPL obligations, the broker and optional image pins, and model-weight licences independently. The local gateway validation grants no approval for optional profiles or hosted services.
