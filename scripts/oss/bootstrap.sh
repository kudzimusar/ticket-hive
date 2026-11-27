#!/usr/bin/env bash
# bootstrap.sh — TH-OSS-INTEGRATION-01-R2 W0/E0: one-command local bootstrap.
#
# Contract target (execution-contract "Definition of READY"): fresh clone +
# this script = healthy app (3000) + engine (3021) + SQLite fixtures +
# deterministic mocks — with NO external accounts, NO live credentials, NO
# paid services. Docker is OPTIONAL (only for the opt-in service profiles).
#
# Idempotent: safe to re-run. NEVER prompts for credentials (E0 has none).
# Exit codes: 0 ok · 2 prerequisite fail · 3 service fail.
#
# Usage:
#   bash scripts/oss/bootstrap.sh
#   bash scripts/oss/bootstrap.sh --dry-run
#   bash scripts/oss/bootstrap.sh --profile mailtest        # docker hosts only
#   bash scripts/oss/bootstrap.sh --skip-install            # deps already present
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

DRY=0; SKIP_INSTALL=0; PROFILES=()
usage() { echo "usage: bootstrap.sh [--dry-run] [--profile core|mailtest|search|ai-local|telemetry|outbox|analytics|business] [--skip-install]" >&2; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)      DRY=1 ;;
    --profile)      [ $# -ge 2 ] || usage; PROFILES+=("$2"); shift ;;
    --skip-install) SKIP_INSTALL=1 ;;
    --reseed)       echo "bootstrap does not reset an existing engine database" >&2; exit 2 ;;
    -h|--help)      usage ;;
    *)              usage ;;
  esac
  shift
done

run()  { if [ "$DRY" = 1 ]; then echo "[dry-run] $*"; else "$@"; fi; }
step() { printf '\n=== %s ===\n' "$1"; }
fail2(){ echo "PREREQ-FAIL: $*" >&2; exit 2; }
fail3(){ echo "SERVICE-FAIL: $*" >&2; exit 3; }

step "0/8 repo state"
SHA="$(git rev-parse HEAD 2>/dev/null || echo "not-a-git-repo")"
DIRTY="$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
echo "HEAD=${SHA} dirty_entries=${DIRTY}"
[ "$SHA" = "6198cfdb455ebadb46a77e798ec4c4150d1a57f0" ] || echo "INFO: this is not the R3 parent main SHA (an isolated topic-branch HEAD is expected)"
[ "$DIRTY" = "0" ] || echo "WARN: working tree dirty (${DIRTY} entries)"

# P0: This helper is for an isolated synthetic E0 fixture ONLY. Never source
# arbitrary .env shell statements or follow an external / production DB URL.
step "0a/8 local-only database guard"
for key in APP_ENV TH_ENV NODE_ENV; do
  value="${!key:-}"
  case "$value" in
    public|production|staging) fail2 "$key=$value is not permitted by this synthetic E0 bootstrap" ;;
  esac
done
case "${DATABASE_URL:-}" in
  ""|"file:./db/custom.db"|"file:$ROOT/db/custom.db") ;;
  *) fail2 "DATABASE_URL must be the approved local SQLite fixture (never PostgreSQL/remote/other paths)" ;;
esac
[ ! -L "$ROOT/db" ] && [ ! -L "$ROOT/db/custom.db" ] || fail2 "refusing symlinked SQLite fixture path"
ENGINE_DIR="$ROOT/mini-services/engine-core"
FIXTURE_DB="$ENGINE_DIR/data/engine.db"
for key in TH_DB_PATH ENGINE_DB_PATH; do
  [ -z "${!key:-}" ] || [ "${!key}" = "$FIXTURE_DB" ] || fail2 "$key must point to the repository fixture"
done
for key in TH_PORT ENGINE_PORT; do
  [ -z "${!key:-}" ] || [ "${!key}" = "3021" ] || fail2 "$key must use the E0 fixture port"
done
[ ! -L "$ENGINE_DIR/data" ] && [ ! -L "$FIXTURE_DB" ] || fail2 "refusing symlinked engine fixture path"
export DATABASE_URL="file:$ROOT/db/custom.db"

step "1/8 prerequisites"
command -v bun  >/dev/null 2>&1 || fail2 "bun missing (need bun 1.x)"
command -v node >/dev/null 2>&1 || fail2 "node missing"
command -v git  >/dev/null 2>&1 || fail2 "git missing"
command -v curl >/dev/null 2>&1 || fail2 "curl missing"
echo "bun $(bun --version) · node $(node --version)"
if command -v docker >/dev/null 2>&1; then echo "docker: $(docker --version)"; else echo "WARN: docker absent — E0 core needs NO docker; service profiles are SKIPPED (WARN, not FAIL)"; fi
for t in psql cargo; do
  if command -v "$t" >/dev/null 2>&1; then echo "$t: present"; else echo "WARN: $t absent (optional on this host; see scripts/oss/test.sh)"; fi
done
[ -f platform/ops/compose.oss.yml ]                || fail2 "platform/ops/compose.oss.yml missing"
[ -f platform/ops/environments/.env.oss.example ]  || fail2 "platform/ops/environments/.env.oss.example missing"
[ -f mini-services/engine-core/src/index.ts ]      || fail2 "engine-core source missing"

step "2/8 lockfile install (frozen)"
if [ "$SKIP_INSTALL" = 1 ]; then
  echo "skip (--skip-install)"
else
  run bun install --frozen-lockfile
fi
[ -f bun.lock ] || fail2 "bun.lock missing — never resolve fresh on this branch"

step "3/8 prisma (generate + push the local SQLite fixture)"
# The only accepted path is the repo-local, synthetic Prisma SQLite fixture.
# No shell-sourcing of .env, no "db:push --accept-data-loss" alias from
# package.json, and no automatic destructive resets or production migrations.
run mkdir -p "$ROOT/db"
run bun run db:generate
run bunx prisma db push --skip-generate

step "4/8 engine-core workspace"
run mkdir -p "$ENGINE_DIR/data"
if [ "$SKIP_INSTALL" = 0 ]; then
  (cd "$ENGINE_DIR" && run bun install --frozen-lockfile)
fi

step "5/8 engine-core up :3021"
if [ "$DRY" = 1 ]; then
  echo "[dry-run] start loopback engine with repository fixture"
elif curl -fsS -m 3 http://127.0.0.1:3021/api/health >/dev/null 2>&1; then
  echo "existing healthy listener on :3021; leaving it untouched"
else
  (
    cd "$ENGINE_DIR"
    TH_DB_PATH="$FIXTURE_DB" ENGINE_DB_PATH="$FIXTURE_DB" TH_PORT=3021 ENGINE_PORT=3021 \
      TH_ENGINE_HOST=127.0.0.1 ENGINE_DEMO_TOKENS=1 nohup bun src/index.ts > data/bootstrap.log 2>&1 &
    engine_pid=$!
    for _ in $(seq 1 25); do
      kill -0 "$engine_pid" 2>/dev/null || exit 1
      if curl -fsS -m 2 http://127.0.0.1:3021/api/health >/dev/null 2>&1; then exit 0; fi
      sleep 1
    done
    kill "$engine_pid" 2>/dev/null || true
    exit 1
  ) || fail3 "engine-core failed to become healthy on :3021"
fi

step "6/8 app :3000 (detect an existing owner; never kill it)"
if ss -tln 2>/dev/null | grep -q ':3000 '; then
  echo "port 3000 already LISTENING — existing dev server detected, NOT touching it"
else
  echo "starting: nohup bun run dev  (package.json: next dev -p 3000 | tee dev.log)"
  if [ "$DRY" = 1 ]; then
    echo "[dry-run] nohup bun run dev"
  else
    nohup bun run dev >/dev/null 2>&1 &
    UP=0
    for _ in $(seq 1 60); do
      sleep 1
      if curl -sf -m 3 http://127.0.0.1:3000/ >/dev/null 2>&1; then UP=1; break; fi
    done
    [ "$UP" = 1 ] || fail3 "app failed to answer on http://127.0.0.1:3000/"
  fi
fi

step "7/8 fixtures (engine boot-seeds itself: index.ts seedIfEmpty)"
if [ "$DRY" = 0 ]; then
  N="$(curl -sf -m 8 http://127.0.0.1:3021/api/events 2>/dev/null | grep -o '"id"' | wc -l | tr -d ' ' || echo 0)"
  if [ "${N:-0}" -gt 0 ]; then echo "fixtures present: ${N} events"; else fail3 "engine serving zero events (seed failed)"; fi
fi

step "8/8 optional service profiles + final probes"
if [ ${#PROFILES[@]} -gt 0 ]; then
  if command -v docker >/dev/null 2>&1; then
    ENVFILE_ARGS=()
    [ -f .env.oss.local ] && ENVFILE_ARGS=(--env-file .env.oss.local)
    for p in "${PROFILES[@]}"; do
      echo "profile ${p}: docker compose ${ENVFILE_ARGS[*]:-} -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml --profile ${p} up -d"
      run docker compose "${ENVFILE_ARGS[@]}" -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml --profile "$p" up -d \
        || fail3 "profile ${p} failed to start"
    done
  else
    fail2 "docker/compose absent — requested profiles [${PROFILES[*]}] NOT BOOTED"
  fi
fi
if [ "$DRY" = 0 ]; then
  curl -sf -m 10 http://127.0.0.1:3000/                  >/dev/null || fail3 "http://127.0.0.1:3000/ not answering 200"
  curl -sf -m 10 http://127.0.0.1:3000/api/engine/events >/dev/null || fail3 "same-origin engine proxy not answering 200"
  curl -sf -m 5  http://127.0.0.1:3021/api/health        >/dev/null || fail3 "engine health not answering 200"
  echo "PROBES OK — 3000/ (HTML) · 3000/api/engine/events (proxy) · 3021/api/health (engine)"
fi

echo "BOOTSTRAP OK (E0 core${PROFILES:+ with profiles: ${PROFILES[*]}})"
echo "Next: bash scripts/oss/doctor.sh · bash scripts/oss/test.sh"
exit 0
