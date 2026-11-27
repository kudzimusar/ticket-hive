#!/usr/bin/env bash
# teardown.sh — TH-OSS-INTEGRATION-01-R2 W0: non-destructive teardown.
#
# Stops ONLY the OSS compose stack (opt-in profile services). By default
# volumes are PRESERVED (no -v). NEVER touches:
#   the git tree · db/custom.db · mini-services/engine-core/data/ ·
#   the app (:3000) or engine (:3021) processes · ~/.gitlab-token.
# Deleting volumes requires the explicit double opt-in:
#   --volumes --confirm-destroy-data
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

VOLS=0; CONFIRM=0
for a in "$@"; do
  case "$a" in
    --volumes)               VOLS=1 ;;
    --confirm-destroy-data)  CONFIRM=1 ;;
    *) echo "usage: teardown.sh [--volumes --confirm-destroy-data]" >&2; exit 2 ;;
  esac
done

FILES="-f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml"

if ! command -v docker >/dev/null 2>&1; then
  echo "docker absent — nothing to tear down (the E0 core is untouched by design)"
  exit 0
fi

RUNNING="$(docker compose $FILES ps -q 2>/dev/null | wc -l | tr -d ' ')"
if [ "${RUNNING:-0}" = "0" ]; then
  echo "no compose services running for this project (project: tickethive-dev)"
  exit 0
fi

if [ "$VOLS" = 1 ]; then
  if [ "$CONFIRM" != 1 ]; then
    echo "REFUSED: --volumes requires --confirm-destroy-data"
    echo "  (would delete: oss-meili-data, oss-ollama-models, oss-kuma-data, pgdata, chdata)"
    exit 2
  fi
  echo "DESTROYING volumes (explicit opt-in)…"
  docker compose $FILES down -v
else
  echo "stopping services (volumes preserved)…"
  docker compose $FILES down
fi

echo "teardown done. Untouched by design: git tree, db/custom.db,"
echo "mini-services/engine-core/data/, ports 3000/3021, ~/.gitlab-token."
exit 0
