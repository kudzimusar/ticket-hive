# TicketHive infrastructure — af-south-1 primary + EU DR (S1 deliverable)

The S1 acceptance artifact: "af-south-1 staging wiring (Terraform, ops/); EU DR
topology per ops/README". Authored, syntax-validated — **apply executes the
moment owner-side AWS credentials land** (Phase 0 master gate review tracks
this; nothing here was applied from the sandbox).

## Topology (ops/README.md, master plan view 9)

```
CloudFront (edge, WAF rate rules — the burst absorber)
   └─ ALB → ECS Fargate (web :3000 + engine-core :3021, one service per task def)
        └─ RDS PostgreSQL  — the ledger, sole financial authority (Rule R3)
S3 (assets) · S3 (backups, EU replica, KMS-encrypted)
EU region: encrypted backup custody (cross-region snapshots + replicated bucket)
```

Venue edge nodes (TrailBase/SQLite), Redpanda outbox relay and ClickHouse/
Metabase are later-sprint additions (S6/S8+) — intentionally NOT in this
S1 staging footprint.

## Files

| File | Concern |
|---|---|
| `versions.tf` | Providers, backend, module pins |
| `variables.tf` | Environment parameters (staging/production tfvars) |
| `network.tf` | af-south-1 VPC (2 AZ, private subnets) + EU DR VPC skeleton |
| `database.tf` | RDS PostgreSQL + KMS both regions + cross-region snapshot copy |
| `compute.tf` | ECS cluster, Fargate service (web + engine), ALB |
| `edge.tf` | CloudFront + WAF rate-based rules + S3 asset origin |
| `observability.tf` | CloudWatch alarms: 5xx rate, origin p95, queue depth |
| `environments/staging.tfvars` | Staging values (S1 target) |
| `environments/production.tfvars` | Production values (GA, Jun 2027) |

## Running (fire-on-landing runbook — see also ops/runbooks/s1-staging-runbook.md)

```bash
# prerequisites (owner-side): AWS credentials via the secrets protocol
# (ops/psp-agreements/credential-handoff-runbook.md — nothing in-tree),
# Route53 zone, ACM certificate for staging.tickethive.africa
cd platform/ops/infra
terraform init -backend-config=envs/staging.backend.hcl
terraform plan  -var-file=environments/staging.tfvars -out=tfplan
terraform apply tfplan
```

Validation state (honest, R7): HCL syntax-validated (python-hcl2 parse);
`terraform validate/plan/apply` have NOT run — no terraform binary and no
credentials in this sandbox. Both execute at S1 activation.
