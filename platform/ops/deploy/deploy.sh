#!/usr/bin/env bash
# Controlled local rig only. External preview processes use a separate host
# and its reviewed configuration, with the static demo credentials disabled.
# Usage: bash platform/ops/deploy/deploy.sh [--skip-ci]
set -euo pipefail
cd "$(dirname "$0")/../../.."

refuse() { printf 'deploy refused: %s\n' "$1" >&2; exit 2; }

[ "$#" -le 1 ] || refuse "expected at most one argument"
CI_RESULT=green
case "${1:-}" in
  "") ;;
  --skip-ci)
    [ "${TH_DEPLOY_ALLOW_SKIP_CI:-0}" = 1 ] || refuse "--skip-ci requires TH_DEPLOY_ALLOW_SKIP_CI=1"
    CI_RESULT=skipped-authorized
    ;;
  *) refuse "unrecognized argument" ;;
esac
case "${TH_ENV:-dev}:${NODE_ENV:-unset}" in
  dev:unset|dev:development|dev:test) ;;
  *) refuse "the local deploy smoke requires a development environment" ;;
esac

HEAD_FULL=$(git rev-parse --verify HEAD) || refuse "could not resolve Git HEAD"
STAMP=$(date -u +%Y-%m-%dT%H:%M:%SZ)
DEPLOYS="platform/ops/deploy/deploys.jsonl"
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

# Stamp before the web and engine runtime identity checks. Do not read a
# stale build-info.json after a failed stamp.
bun platform/ops/deploy/write-build-info.ts || refuse "could not stamp build identity"
BUILD_SOURCE=$(python3 - "$HEAD_FULL" <<'PY'
import json, sys
with open("build-info.json") as stamp:
    build = json.load(stamp)
if build["sha"] != sys.argv[1]:
    sys.exit("build stamp does not match Git HEAD")
print(build["source"])
PY
) || refuse "invalid build stamp"

check_runtime() {
  curl -fsS -m 5 http://127.0.0.1:3021/api/health |
    python3 -c '
import json, sys
health = json.load(sys.stdin)
runtime = health.get("runtime") or {}
if health.get("ok") is not True or health.get("build", {}).get("sha") != sys.argv[1]:
    sys.exit("engine health does not match Git HEAD")
if (runtime.get("env") != "dev"
    or runtime.get("node_env") not in {"unset", "development", "test"}
    or runtime.get("demo_tokens") is not True):
    sys.exit("engine is not a demo-enabled development rig")
' "$HEAD_FULL"
}

# The existing local CI runner also sends a demo bearer during its smoke.
# Verify the active listener before both that call and the later ledger smoke.
check_runtime || refuse "start the stamped development engine before running this smoke"
echo "== deploy $STAMP @ $HEAD_FULL ($BUILD_SOURCE) =="
if [ "$CI_RESULT" = green ]; then
  if ! bash platform/ops/ci/run-ci.sh >"$TMP_DIR/ci.log" 2>&1; then
    echo "ci: RED — deploy refused" >&2
    tail -12 "$TMP_DIR/ci.log" >&2
    exit 1
  fi
else
  echo "ci: SKIPPED (explicitly authorized)"
fi

bash platform/ops/gate-review/ensure-engine.sh
check_runtime || refuse "development engine identity or mode changed before smoke"

START_NS=$(python3 -c 'import time; print(time.monotonic_ns())')
WEB=$(curl -sS -o "$TMP_DIR/web.html" -w '%{http_code}' -m 10 http://127.0.0.1:3000/)
WEB_MS=$(python3 -c 'import sys,time; print((time.monotonic_ns()-int(sys.argv[1]))//1000000)' "$START_NS")
[ "$WEB" = 200 ] || refuse "web smoke failed"
grep -Fq "data-build-sha=\"$HEAD_FULL\"" "$TMP_DIR/web.html" || refuse "web footer does not match Git HEAD"

EVENTS=$(curl -fsS -m 8 http://127.0.0.1:3021/api/events | python3 -c 'import json,sys; print(int(json.load(sys.stdin)["count"]))')
[ "$EVENTS" -ge 1 ] || refuse "no events returned"
curl -fsS -m 8 -H "Authorization: Bearer demo-admin" http://127.0.0.1:3021/api/ledger/replay |
  python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("invariants", {}).get("journal_monotonic") is True else 1)' ||
  refuse "ledger invariants failed"
[ "$(git rev-parse --verify HEAD)" = "$HEAD_FULL" ] || refuse "Git HEAD changed during smoke"

python3 - "$STAMP" "$HEAD_FULL" "$BUILD_SOURCE" "$CI_RESULT" "$EVENTS" "$WEB_MS" <<'PY' >>"$DEPLOYS"
import json, sys
stamp, sha, source, ci, events, web_ms = sys.argv[1:]
print(json.dumps({
    "deployed_at": stamp,
    "commit": sha[:7],
    "build": {"sha": sha, "source": source, "stamped_at": stamp},
    "pipeline": "sandbox (build stamp, local CI, engine and web smoke)",
    "ci": ci,
    "smoke": {"web_status": 200, "web_ms": int(web_ms), "events_live": int(events),
              "engine_health": True, "ledger_invariants": True, "self_identified_build": True},
    "verdict": "GREEN",
}))
PY
echo "record: appended to $DEPLOYS (build $HEAD_FULL) — VERDICT GREEN"
