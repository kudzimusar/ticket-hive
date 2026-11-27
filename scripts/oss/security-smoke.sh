#!/usr/bin/env bash
# R3 P0: stand-alone negative-path proof for synthetic Prisma bootstrap.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
bash -n scripts/oss/bootstrap.sh
failed() {
  if "$@" >/tmp/th-oss-bootstrap-guard.out 2>&1; then
    echo "FAIL: unsafe bootstrap settings accepted" >&2; exit 1
  fi
}
failed env DATABASE_URL='postgresql://invalid.example.test/ledger' bash scripts/oss/bootstrap.sh --dry-run
failed env DATABASE_URL='file:/tmp/foreign-customer.db' bash scripts/oss/bootstrap.sh --dry-run
failed env APP_ENV=production bash scripts/oss/bootstrap.sh --dry-run
failed env NODE_ENV=production bash scripts/oss/bootstrap.sh --dry-run
failed env TH_ENV=public bash scripts/oss/bootstrap.sh --dry-run
failed env TH_ALLOW_RESEED_FIXTURES=1 bash scripts/oss/bootstrap.sh --dry-run --reseed
failed env TH_DB_PATH=/tmp/foreign-engine.db bash scripts/oss/bootstrap.sh --dry-run
failed env ENGINE_DB_PATH=/tmp/foreign-engine.db bash scripts/oss/bootstrap.sh --dry-run
failed env ENGINE_PORT=3040 bash scripts/oss/bootstrap.sh --dry-run
! grep -Fq '/api/admin/reseed' scripts/oss/bootstrap.sh
! grep -Fq 'run bun run db:push' scripts/oss/bootstrap.sh
! grep -Fq -- '--accept-data-loss' package.json
grep -Fq '"db:push": "prisma db push"' package.json
! grep -Fq 'set -a; . ./.env' scripts/oss/bootstrap.sh
grep -Fq 'run bunx prisma db push --skip-generate' scripts/oss/bootstrap.sh
echo "PASS: dangerous bootstrap paths fail closed, destructive alias absent"
