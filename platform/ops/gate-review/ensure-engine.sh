#!/usr/bin/env bash
# ensure-engine.sh — self-healing start for engine-core (:3021).
# Used by the monthly gate review; safe to run any time.
#
# Identity is the PORT (3021), not the command string: "bun run dev" is also
# the Next.js dev command, so we never pkill that pattern. We only clean the
# engine-core hot-reload child ("bun --hot src/index.ts" — engine-core is the
# only mini-service with this entry today; revisit if more are added).
set -u

HEALTH="http://localhost:3021/api/health"
ENGINE_DIR="$(cd "$(dirname "$0")/../../.." && pwd)/mini-services/engine-core"

if curl -sf -m 3 "$HEALTH" >/dev/null 2>&1; then
  echo "[ensure-engine] engine-core already healthy on :3021"
  exit 0
fi

echo "[ensure-engine] engine-core down — cleaning stale process tree"
pkill -f "bun --hot src/index.ts" 2>/dev/null || true
sleep 1

echo "[ensure-engine] starting engine-core ($ENGINE_DIR)"
cd "$ENGINE_DIR" || { echo "[ensure-engine] engine-core dir missing"; exit 1; }
# The sandbox re-materializes the workspace from git periodically; ignored
# runtime paths (data/) get wiped. Recreate + let boot seed() rebuild content.
mkdir -p data
nohup bun run dev > /tmp/engine-core.log 2>&1 &

for i in $(seq 1 25); do
  sleep 1
  if curl -sf -m 3 "$HEALTH" >/dev/null 2>&1; then
    echo "[ensure-engine] engine-core healthy (attempt $i)"
    exit 0
  fi
done

echo "[ensure-engine] FAILED to bring engine-core up — last log lines:"
tail -15 /tmp/engine-core.log 2>/dev/null
exit 1
