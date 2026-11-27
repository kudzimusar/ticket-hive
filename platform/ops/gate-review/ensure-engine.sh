#!/usr/bin/env bash
# ensure-engine.sh — self-healing start for engine-core (:3021).
# Used by the monthly gate review; safe to run any time.
#
# Identity is the PORT (3021), never the command string: "bun run dev" is also
# the Next.js dev command, so we never pkill that pattern blindly. We kill
# whatever holds :3021 (found 2026-11-21: manual starts and orphaned hot-reload
# parents escape a single pattern) and only engine-scoped "bun run dev"
# parents (matched by their working directory).
#
# `restart` (or `--restart`): ALWAYS kill + fresh-start, even if healthy.
# Required before any harness/drill run — found 2026-11-21 (S3): a long-lived
# bun --hot session can serve routes with a STALE 1s job loop after many hot
# reloads (TTL sweep / sold-out sweep / admission silently dead). A clean
# process is the only trustworthy state; /api/ops/stats exposes jobs.alive.
set -u

MODE="${1:-}"
HEALTH="http://localhost:3021/api/health"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
ENGINE_DIR="$ROOT/mini-services/engine-core"

port_pids() {
  ss -tlnp 2>/dev/null | grep ':3021 ' | grep -o 'pid=[0-9]*' | grep -o '[0-9]*' | sort -u
}

kill_engine() {
  echo "[ensure-engine] killing engine-core process tree (port owners + engine-scoped leftovers)"
  local pids
  pids="$(port_pids)"
  # engine-scoped process entries (exact engine entry lines, plus engine-dir cwd)
  for pat in "bun --hot src/index.ts" "bun src/index.ts"; do
    pids="$pids $(pgrep -f "$pat" 2>/dev/null || true)"
  done
  for p in $(pgrep -f "bun run dev" 2>/dev/null || true); do
    if [ "$(readlink "/proc/$p/cwd" 2>/dev/null)" = "$ENGINE_DIR" ]; then
      pids="$pids $p"
    fi
  done
  # unique, non-empty
  pids=$(echo "$pids" | tr ' ' '\n' | grep -v '^$' | sort -u)
  if [ -n "$pids" ]; then
    echo "[ensure-engine] killing: $pids"
    kill $pids 2>/dev/null || true
    sleep 0.5
    kill -9 $pids 2>/dev/null || true
  fi
  # wait for the port to be free (max 10s)
  for _ in $(seq 1 20); do
    [ -z "$(port_pids)" ] && break
    sleep 0.5
  done
}

start_engine() {
  echo "[ensure-engine] starting engine-core ($ENGINE_DIR)"
  cd "$ENGINE_DIR" || { echo "[ensure-engine] engine-core dir missing"; exit 1; }
  # The sandbox re-materializes the workspace from git periodically; ignored
  # runtime paths (data/) get wiped. Recreate + let boot seed() rebuild content.
  mkdir -p data
  # TH-SOURCE-CONVERGENCE-01: this is the SANDBOX DEV RIG — the one place the
  # demo cast (demo-admin/-staff/…) must resolve, so the OSS smoke, gate-review
  # drills and BOH demos keep working. The unified auth gate (LR05 S01 +
  # LR03 §3) requires the explicit ENGINE_DEMO_TOKENS=1 opt-in here; public/
  # production boots never set it, and CI pins ENGINE_DEMO_TOKENS=0.
  ENGINE_DEMO_TOKENS=1 nohup bun run dev > /tmp/engine-core.log 2>&1 &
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
}

if [ "$MODE" = "restart" ] || [ "$MODE" = "--restart" ]; then
  kill_engine
  start_engine
fi

if curl -sf -m 3 "$HEALTH" >/dev/null 2>&1; then
  echo "[ensure-engine] engine-core already healthy on :3021"
  exit 0
fi

kill_engine
start_engine
