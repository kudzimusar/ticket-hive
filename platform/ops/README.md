# ops — Deploy, observability, runbooks, load tests

## Deploy topology (master plan view 9)

- **Primary:** AWS `af-south-1` (Cape Town) — on-sale bursts are absorbed at
  the CDN edge with **bounded admission** (waiting room): never billions of
  requests at the primary transaction database.
- **DR:** EU region with encrypted backup custody.
- **Ledger:** PostgreSQL — the sole financial authority (Rule R3).
- **Operating nodes:** TrailBase/SQLite (venue edge, box office, scanners) —
  projections + transactional outboxes with signed snapshots and delayed
  sync; never independent money creation.
- **Outbox relay:** Redpanda (Kafka API) — transactional outbox → analytics.
- **Analytics:** ClickHouse + Metabase (consented analytics only).

## Non-functional targets (master plan view 16)

| Target | Threshold |
| --- | --- |
| On-sale availability | 99.99% during on-sale windows |
| Page speed | p95 < 2s on 3G-class; checkout p95 < 1.5s |
| On-sale queue | 10k concurrent fans (planning target) |
| Oversell | Zero — including shard failover |
| Scanner endurance | ≥ 8h offline on battery + venue UPS kit |
| Settlement recon | 100% T+1 accuracy (three-way) |
| PWA weight | First load ≤ 150KB under the 200KB-on-3G cap |
| Accessibility | WCAG 2.1 AA from first release |

## Observability

Prometheus + Grafana dashboards (queue depth, origin admission rate, hold
TTL health, PSP latency, webhook dedup counters, ledger invariant probes),
OpenTelemetry traces, public status page. Error-budget review per release.

## Local stack

**E0 local core (no Docker, no accounts, $0):** app (Next, :3000) + engine
(Bun engine-core, :3021) + SQLite fixtures + deterministic mocked rails.

```bash
bash scripts/oss/bootstrap.sh     # one command: install → prisma → engine → app → probes
bash scripts/oss/doctor.sh        # read-only diagnostics
bash scripts/oss/test.sh          # lint · tsc · engine smoke · leak/vault checks
bash scripts/oss/teardown.sh      # non-destructive
```

See `runbooks/oss-e0-local-environment.md` for ports, profiles, resource
budgets, network egress and backup/restore.

**Opt-in OSS service profiles (Docker hosts, loopback-only, pinned images):**

```bash
docker compose -f platform/ops/docker-compose.dev.yml \
  -f platform/ops/compose.oss.yml --profile mailtest up -d
```

Profiles: `core` (Postgres ledger tests) · `mailtest` (Mailpit) · `search`
(Meilisearch) · `ai-local` (Ollama) · `telemetry` (Uptime Kuma) · `outbox` /
`analytics` / `business` (base-file services, gated). Nothing starts without
an explicit `--profile`. The old bare
`docker compose -f ops/docker-compose.dev.yml up -d` started everything on
open host ports — do not use it.
