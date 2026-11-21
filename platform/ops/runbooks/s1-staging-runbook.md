# S1 staging runbook — promoting the proven core to af-south-1 (fire-on-landing)

> Scope: S1 deliverable "af-south-1 staging wiring (Terraform, ops/); EU DR
> topology per ops/README" — Phase 1 plan view 5. Everything below executes
> the day owner-side prerequisites land; the sandbox artifacts (Terraform,
> ci.yml, deploy.sh, burst harness) are already authored and validated as far
> as the sandbox allows. Maps to master plan views 9/14/16.

## Prerequisites (owner-side — tracked by the Feb 22–28 master gate review)

- [ ] AWS organization + account, credentials via the secrets protocol
      (`ops/psp-agreements/credential-handoff-runbook.md` — nothing in-tree)
- [ ] GitHub organization; repo pushed to `main` (first push fires `ci.yml`)
- [ ] ECR repositories `tickethive/web` + `tickethive/engine`
- [ ] Route53 zone + ACM cert for `staging.tickethive.africa`
- [ ] S3 state bucket + DynamoDB lock for Terraform (`envs/staging.backend.hcl`)

## Sequence

1. **CI fires on first push** — `.github/workflows/ci.yml`: fmt + clippy +
   cargo test (66) + web lint/typechecks/build + engine compile/smoke. The
   identical gate already ran GREEN in-sandbox (`platform/ops/ci/run-ci.sh`,
   2026-11-21). Divergence between hosted and sandbox gate = defect (view 5).
2. **Terraform apply** —
   `cd platform/ops/infra && terraform init -backend-config=envs/staging.backend.hcl && terraform plan -var-file=environments/staging.tfvars -out=tfplan && terraform apply tfplan`
   → VPC, RDS PostgreSQL (ledger, KMS, EU snapshot replication), ECS Fargate
   (web+engine), ALB, CloudFront + WAF, alarms. HCL syntax-validated in-sandbox.
3. **Images** — ci.yml pushes `web:main` + `engine:main` to ECR on green main.
4. **DNS** — `staging.tickethive.africa` CNAME → CloudFront domain (output
   `cloudfront_domain`).
5. **Smoke vs staging** — health, 100-event discovery SSR, RBAC matrix
   (fan 403 on promoter routes, staff 403 on admin — view 14 S1), schema
   up/down migration check on the staging DB.
6. **The 10k burst vs staging** — `bun platform/ops/loadtest/burst.ts` with
   `ENGINE=https://staging.tickethive.africa` (k6 sketch parity: checkout p95
   < 1.5s at the edge, zero-oversell probe). In-sandbox precedent: PASS
   2026-11-21 (34,443 requests · holds p95 138ms · conservation EXACT).
7. **Auto-deploy demonstrated from a merge to main** — merge any branch →
   CI green → new task definition revision → ECS rolling deploy (100% min
   healthy). Sandbox form demonstrated 2026-11-21 (`platform/ops/deploy/deploy.sh`,
   `deploys.jsonl`).

## Rollback

- Task definition: previous revision (ECS keeps history; `deployment_maximum_percent=200` rolls back without downtime).
- Database: PITR restore window = backup retention (35d); EU replica is the
  break-glass copy. **Never** roll the ledger forward by hand (R3: journal
  appends only).
- Edge: CloudFront distribution disable → direct ALB (degraded, queue-less —
  on-sales must pause).

## S8 completion (before MVP cut)

- DR restore drill from the EU snapshot copy (timed, evidenced).
- Chaos-day rerun against staging topology.
