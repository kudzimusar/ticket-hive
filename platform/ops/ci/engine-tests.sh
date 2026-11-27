#!/usr/bin/env bash
# TH-REA-GAP-CLOSURE-R2-R8-01-LR05 §5 — engine negative-test battery runner.
# Runs each test file in its OWN bun process (one file = one process = one
# fresh ENGINE_DB_PATH fixture + one isolated port — see
# mini-services/engine-core/tests/README.md rule 3; never `bun test` bare,
# which would share one engine across files). Exit 0 = all files green.
# The live rig is never touched: fixtures live in /tmp, ports are 3022/3024
# class, never 3021 (see each file's harness header).
#
# CI note: the oven/bun image carries no git binary — the repo root comes
# from CI_PROJECT_DIR when set (GitLab runners) and falls back to
# git rev-parse locally (sandbox rig).
set -uo pipefail
ROOT="${CI_PROJECT_DIR:-}"
if [ -z "$ROOT" ]; then
  ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || true
fi
[ -n "$ROOT" ] || { echo "engine-tests: no repo root (CI_PROJECT_DIR unset and git unavailable)"; exit 2; }
cd "$ROOT/mini-services/engine-core" || exit 2

# belt-and-braces per-file timeout (coreutils present locally; optional in CI)
TIMEOUT_BIN="$(command -v timeout 2>/dev/null || true)"
run_one() { if [ -n "$TIMEOUT_BIN" ]; then "$TIMEOUT_BIN" 180 bun test "$1"; else bun test "$1"; fi; }

pass=0; fail=0; failed_files=()
for f in tests/*.test.ts; do
  [ -e "$f" ] || continue
  echo "── $f"
  if run_one "$f" > /tmp/engine-test-out.log 2>&1; then
    pass=$((pass + 1))
    grep -E "^ *[0-9]+ (pass|fail)" /tmp/engine-test-out.log | tail -2 | sed 's/^/   /'
  else
    fail=$((fail + 1)); failed_files+=("$f")
    echo "   FAILED — tail:"
    tail -25 /tmp/engine-test-out.log | sed 's/^/   /'
  fi
done
echo ""
echo "engine-tests: $pass file(s) passed, $fail failed"
[ "$fail" -gt 0 ] && { printf 'failed: %s\n' "${failed_files[*]}"; exit 1; }
exit 0
