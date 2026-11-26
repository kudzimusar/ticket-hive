#!/usr/bin/env bash
# test.sh — TH-OSS-INTEGRATION-01-R2 W0: E0 verification battery.
#
# Orchestrates EXISTING checks only (zero new test files):
#   bun run lint · root tsc --noEmit · engine-core tsc · ops tsc ·
#   live engine smoke (health/events/ledger replay — the run-ci.sh set) ·
#   Rust fmt/clippy/test WHERE the toolchain exists (WARN-skip otherwise —
#   run-ci.sh hard-fails without cargo; this runner degrades honestly) ·
#   artifact-leak-check.sh · vault-check.sh.
# Optional: --drills runs the existing gate-review D1–D4 battery (files its
# own dated report under platform/ops/reports/).
# Exit: 0 green · 1 red · 2 prereq.
#
# Usage:
#   bash scripts/oss/test.sh            # full battery
#   bash scripts/oss/test.sh --quick    # lint + root tsc only
#   bash scripts/oss/test.sh --drills   # + D1–D4 gate review
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

QUICK=0; DRILLS=0
for a in "$@"; do
  case "$a" in
    --quick)  QUICK=1 ;;
    --drills) DRILLS=1 ;;
    *) echo "usage: test.sh [--quick] [--drills]" >&2; exit 2 ;;
  esac
done

PASS=0; FAIL=0; SKIP=0
ok()   { PASS=$((PASS+1)); printf 'PASS  %s\n' "$1"; }
bad()  { FAIL=$((FAIL+1)); printf 'FAIL  %s\n' "$1"; }
skip() { SKIP=$((SKIP+1)); printf 'WARN  %s\n' "$1"; }
step() { printf '\n=== %s ===\n' "$1"; }

command -v bun >/dev/null 2>&1 || { echo "PREREQ: bun missing" >&2; exit 2; }

step "web lint (bun run lint)"
if bun run lint >/tmp/oss-lint.log 2>&1; then ok "eslint clean"; else bad "eslint — tail: $(tail -5 /tmp/oss-lint.log | tr '\n' ' ')"; fi

step "web typecheck (root tsc --noEmit)"
rm -f tsconfig.tsbuildinfo
if bunx tsc --noEmit >/tmp/oss-tsc.log 2>&1; then ok "tsc web clean"; else bad "tsc web — tail: $(tail -5 /tmp/oss-tsc.log | tr '\n' ' ')"; fi

if [ "$QUICK" = 1 ]; then
  printf '\nQUICK RESULT: %s pass · %s fail · %s skip\n' "$PASS" "$FAIL" "$SKIP"
  [ "$FAIL" = 0 ] && echo "OSS TEST GREEN (quick)" || echo "OSS TEST RED (quick)"
  exit $([ "$FAIL" = 0 ] && echo 0 || echo 1)
fi

step "engine-core typecheck (tsc -p mini-services/engine-core)"
if bunx tsc -p mini-services/engine-core/tsconfig.json >/tmp/oss-tsc-eng.log 2>&1; then ok "tsc engine clean"; else bad "tsc engine — tail: $(tail -5 /tmp/oss-tsc-eng.log | tr '\n' ' ')"; fi

step "engine reachability"
if curl -sf -m 3 http://127.0.0.1:3021/api/health >/dev/null 2>&1; then
  ok "engine already healthy on :3021"
elif bash platform/ops/gate-review/ensure-engine.sh >/tmp/oss-engine.log 2>&1; then
  ok "engine started via ensure-engine.sh"
else
  bad "engine unreachable and ensure-engine.sh failed — tail: $(tail -5 /tmp/oss-engine.log | tr '\n' ' ')"
fi

step "live engine smoke (the run-ci.sh command set)"
SMOKE=0
curl -sf -m 5 http://127.0.0.1:3021/api/health >/dev/null 2>&1 || { bad "engine health"; SMOKE=1; }
curl -sf -m 5 http://127.0.0.1:3021/api/events  >/dev/null 2>&1 || { bad "engine events";  SMOKE=1; }
curl -sf -m 8 -H "Authorization: Bearer demo-admin" http://127.0.0.1:3021/api/ledger/replay >/dev/null 2>&1 || { bad "ledger replay/invariants"; SMOKE=1; }
[ "$SMOKE" = 0 ] && ok "live engine smoke — health, events, ledger replay all 200"

step "ops scripts typecheck (tsc -p platform/ops)"
if bunx tsc -p platform/ops/tsconfig.json >/tmp/oss-tsc-ops.log 2>&1; then ok "tsc ops clean"; else bad "tsc ops — tail: $(tail -5 /tmp/oss-tsc-ops.log | tr '\n' ' ')"; fi

step "Rust workspace (cargo fmt --check · clippy -D warnings · cargo test)"
if command -v cargo >/dev/null 2>&1; then
  (cd platform && cargo fmt --all -- --check) >/tmp/oss-fmt.log 2>&1     && ok "rustfmt clean"        || bad "rustfmt — tail: $(tail -3 /tmp/oss-fmt.log | tr '\n' ' ')"
  (cd platform && cargo clippy --all-targets --all-features -- -D warnings) >/tmp/oss-clippy.log 2>&1 && ok "clippy clean" || bad "clippy — tail: $(tail -3 /tmp/oss-clippy.log | tr '\n' ' ')"
  (cd platform && cargo test --all --all-features) >/tmp/oss-cargo-test.log 2>&1 && ok "cargo test pass" || bad "cargo test — tail: $(tail -3 /tmp/oss-cargo-test.log | tr '\n' ' ')"
else
  skip "cargo absent on this host — Rust battery SKIPPED (host-dependent; runs where the toolchain exists — mirrors run-ci.sh's cargo section)"
fi

step "security baseline (existing scripts)"
if bash platform/ops/ci/artifact-leak-check.sh >/tmp/oss-leak.log 2>&1; then ok "artifact-leak-check clean"; else bad "artifact-leak-check — tail: $(tail -5 /tmp/oss-leak.log | tr '\n' ' ')"; fi
if bash platform/ops/ci/vault-check.sh        >/tmp/oss-vault.log 2>&1; then ok "vault-check clean";        else bad "vault-check — tail: $(tail -5 /tmp/oss-vault.log | tr '\n' ' ')"; fi

if [ "$DRILLS" = 1 ]; then
  step "gate-review D1–D4 drill battery (existing runner; files its own dated report)"
  if bun platform/ops/gate-review/run-gate-review.ts --trigger "oss-w0" >/tmp/oss-drills.log 2>&1; then
    ok "drills GREEN (report filed under platform/ops/reports/)"
  else
    bad "drills RED — tail: $(tail -5 /tmp/oss-drills.log | tr '\n' ' ')"
  fi
fi

printf '\nRESULT: %s pass · %s fail · %s skip\n' "$PASS" "$FAIL" "$SKIP"
[ "$FAIL" = 0 ] && echo "OSS TEST GREEN" || echo "OSS TEST RED"
exit $([ "$FAIL" = 0 ] && echo 0 || echo 1)
