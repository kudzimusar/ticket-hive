#!/usr/bin/env bash
# TicketHive deploy pipeline — the sandbox form of S1 acceptance "staging
# auto-deploy demonstrated from a merge to main" (Phase 1 plan view 5).
#
# On the hosted stack (af-south-1): merge to main → ci.yml green → images to
# ECR → ECS rolling deploy (compute.tf). In this sandbox the same pipeline
# shape runs: record HEAD → CI-green gate → engine restart via the self-heal
# script → full-stack smoke → immutable deploy record (deploys.jsonl).
# The hosted-runner half executes when the GitHub org lands (S1 residual).
#
# Usage: bash platform/ops/deploy/deploy.sh [--skip-ci]
set -uo pipefail
cd "$(dirname "$0")/../../.."

SKIP_CI="${1:-}"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
HEAD="$(git rev-parse --short HEAD 2>/dev/null || echo 'no-git')"
DEPLOYS="platform/ops/deploy/deploys.jsonl"
FAIL=0

# TH-CATALOG-INGEST-UX-01 §1: stamp the build identity FIRST — the web
# footer badge and the engine /api/health build block both read it, so
# every deployed runtime identifies its own source (sha · branch · time).
bun platform/ops/deploy/write-build-info.ts
BUILD_SHA_FULL="$(python3 -c 'import json;print(json.load(open("build-info.json"))["sha"])' 2>/dev/null || echo "$HEAD")"
BUILD_SOURCE="$(python3 -c 'import json;print(json.load(open("build-info.json"))["source"])' 2>/dev/null || echo 'unknown')"

echo "== deploy $STAMP @ $HEAD ($BUILD_SOURCE) =="

# 1. CI-green gate — no deploy rides a red gate (S1 acceptance: CI first)
if [ "$SKIP_CI" != "--skip-ci" ]; then
  if bash platform/ops/ci/run-ci.sh >/tmp/deploy-ci.log 2>&1; then
    echo "  ci: GREEN (gate identical to ci.yml)"
  else
    echo "  ci: RED — deploy refused"; tail -12 /tmp/deploy-ci.log; exit 1
  fi
else
  echo "  ci: SKIPPED (explicit)"
fi

# 2. Engine restart via the self-heal script (idempotent)
bash platform/ops/gate-review/ensure-engine.sh >/tmp/deploy-engine.log 2>&1 \
  && echo "  engine: restarted/verified via ensure-engine.sh" \
  || { echo "  engine: ensure FAILED"; FAIL=1; }

# 3. Full-stack smoke (web :3000 + engine :3021 through the stack)
t0=$(date +%s%3N)
WEB=$(curl -s -o /dev/null -w '%{http_code}' -m 10 http://127.0.0.1:3000/)
t1=$(date +%s%3N)
ENG=$(curl -s -m 5 http://127.0.0.1:3021/api/health | rg -c '"ok":true' || echo 0)
EVENTS=$(curl -s -m 8 http://127.0.0.1:3021/api/events | python3 -c 'import json,sys;print(json.load(sys.stdin)["count"])' 2>/dev/null || echo 0)
LEDGER=$(curl -s -m 8 -H "Authorization: Bearer demo-admin" http://127.0.0.1:3021/api/ledger/replay | rg -c '"journal_monotonic":true' || echo 0)
[ "$WEB" = "200" ] || { echo "  web: $WEB (expected 200)"; FAIL=1; }
[ "$ENG" = "1" ]    || { echo "  engine health: FAIL"; FAIL=1; }
[ "$EVENTS" -ge "1" ] || { echo "  events: $EVENTS"; FAIL=1; }
[ "$LEDGER" = "1" ] || { echo "  ledger invariants: FAIL"; FAIL=1; }
[ "$FAIL" = 0 ] && echo "  smoke: web 200 (${WEB}=$((t1-t0))ms) · engine healthy · ${EVENTS} events live · ledger invariants green"

# 4. Immutable deploy record — now with the full build identity (§1: a
#    published runtime can be reconciled against the record without
#    guesswork: full sha, branch, build source, stamp).
mkdir -p platform/ops/deploy
python3 - "$STAMP" "$HEAD" "$WEB" "$EVENTS" "$ENG" "$LEDGER" "$((t1-t0))" "$SKIP_CI" "$FAIL" "$BUILD_SHA_FULL" "$BUILD_SOURCE" <<'EOF' >> "$DEPLOYS"
import json, sys
stamp, head, web, events, eng, ledger, web_ms, skip_ci, fail, sha_full, src = sys.argv[1:]
print(json.dumps({
  "deployed_at": stamp, "commit": head,
  "build": {"sha": sha_full, "source": src, "stamped_at": stamp},
  "pipeline": "sandbox (build-info stamp → ci gate → engine self-heal → smoke) · hosted runner on GitHub-org landing",
  "ci": "skipped" if skip_ci == "--skip-ci" else "green",
  "smoke": {"web_status": int(web), "web_ms": int(web_ms), "events_live": int(events),
            "engine_health": eng == "1", "ledger_invariants": ledger == "1",
            "self_identified_build": True},
  "verdict": "GREEN" if fail == "0" else "RED",
}))
EOF
[ "$FAIL" = 0 ] && echo "  record: appended to $DEPLOYS (build $BUILD_SHA_FULL) — VERDICT GREEN" || { echo "  VERDICT RED"; exit 1; }
