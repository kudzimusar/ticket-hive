#!/usr/bin/env bash
# TicketHive local CI — executes the IDENTICAL gate as .github/workflows/ci.yml
# (S1 acceptance: "fresh clone → CI green — fmt + clippy + tests + web build").
#
# One documented sandbox substitution: `next build` is forbidden in this
# sandbox (operator constraint — dev server only), so the web job runs
# lint + `tsc --noEmit` locally; the build step itself runs on the hosted
# runner via ci.yml. Everything else is the same gate, same failure conditions.
#
# Usage: bash platform/ops/ci/run-ci.sh
set -uo pipefail
cd "$(dirname "$0")/../../.."
FAIL=0
t_start=$(date +%s)

step()  { printf '\n\033[1;36m=== %s ===\033[0m\n' "$1"; }
ok()    { printf '\033[1;32mPASS\033[0m %s\n' "$1"; }
bad()   { printf '\033[1;31mFAIL\033[0m %s\n' "$1"; FAIL=1; }

# --- 1. Rust workspace: fmt + clippy + tests -------------------------------
if ! command -v cargo >/dev/null 2>&1; then
  bad "cargo not on PATH — install the toolchain first (rustup, stable profile)"
  exit 1
fi

step "cargo fmt --all -- --check"
if (cd platform && cargo fmt --all -- --check >/tmp/ci-fmt.log 2>&1); then
  ok "rustfmt clean"
else
  bad "rustfmt — diff in /tmp/ci-fmt.log"; head -20 /tmp/ci-fmt.log
fi

step "cargo clippy --all-targets --all-features -- -D warnings"
if (cd platform && cargo clippy --all-targets --all-features -- -D warnings >/tmp/ci-clippy.log 2>&1); then
  ok "clippy clean (-D warnings)"
else
  bad "clippy — see /tmp/ci-clippy.log"; tail -30 /tmp/ci-clippy.log
fi

step "cargo test --all --all-features"
if (cd platform && cargo test --all --all-features >/tmp/ci-test.log 2>&1); then
  tests_passed=$(rg -o '[0-9]+ passed' /tmp/ci-test.log | rg -o '[0-9]+' | paste -sd+ | bc)
  ok "cargo test — ${tests_passed} passed"
else
  bad "cargo test — see /tmp/ci-test.log"; tail -30 /tmp/ci-test.log
fi

# --- 2. Web: lint + typecheck (build = hosted runner, see header) ----------
step "web — bun run lint"
if bun run lint >/tmp/ci-lint.log 2>&1; then
  ok "eslint clean"
else
  bad "eslint — see /tmp/ci-lint.log"; tail -30 /tmp/ci-lint.log
fi

step "web — tsc --noEmit (scoped: the Next.js app)"
rm -f tsconfig.tsbuildinfo   # no stale incremental state in a CI gate
if bunx tsc --noEmit >/tmp/ci-tsc.log 2>&1; then
  ok "typescript strict clean (web app)"
else
  bad "tsc (web) — see /tmp/ci-tsc.log"; tail -30 /tmp/ci-tsc.log
fi

step "engine-core — tsc -p mini-services/engine-core (bun target)"
if bunx tsc -p mini-services/engine-core/tsconfig.json >/tmp/ci-tsc-engine.log 2>&1; then
  ok "engine-core typescript strict clean"
else
  bad "tsc (engine-core) — see /tmp/ci-tsc-engine.log"; tail -30 /tmp/ci-tsc-engine.log
fi

step "ops scripts — tsc -p platform/ops (bun target)"
if bunx tsc -p platform/ops/tsconfig.json >/tmp/ci-tsc-ops.log 2>&1; then
  ok "ops scripts typescript strict clean"
else
  bad "tsc (ops) — see /tmp/ci-tsc-ops.log"; tail -30 /tmp/ci-tsc-ops.log
fi

# --- 3. Engine-core: compile + smoke against the LIVE service --------------
step "engine-core — compile check"
if bun build mini-services/engine-core/src/index.ts --target bun --outdir /tmp/engine-ci-dist >/tmp/ci-engine.log 2>&1; then
  ok "engine-core compiles (bun build, target bun)"
else
  bad "engine-core compile — see /tmp/ci-engine.log"; tail -20 /tmp/ci-engine.log
fi

step "engine-core — live smoke (health · events · ledger invariants)"
smoke_fail=0
curl -sf -m 5 http://127.0.0.1:3021/api/health >/dev/null || { bad "engine health"; smoke_fail=1; }
curl -sf -m 5 http://127.0.0.1:3021/api/events  >/dev/null || { bad "engine events"; smoke_fail=1; }
curl -sf -m 8 -H "Authorization: Bearer demo-admin" http://127.0.0.1:3021/api/ledger/replay | rg -q '"journal_len"' >/dev/null \
  || { bad "ledger replay/invariants"; smoke_fail=1; }
[ "$smoke_fail" = 0 ] && ok "live engine smoke — health, events, ledger replay all 200"

# --- verdict ----------------------------------------------------------------
t_end=$(date +%s)
echo
if [ "$FAIL" = 0 ]; then
  printf '\033[1;32mCI GREEN\033[0m — gate identical to ci.yml (sandbox substitution: web build → lint+typecheck) · %ss\n' "$((t_end - t_start))"
  exit 0
else
  printf '\033[1;31mCI RED\033[0m — fix above before any deploy\n'
  exit 1
fi
