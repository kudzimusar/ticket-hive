#!/usr/bin/env bash
# Exercise the local deploy guard against an isolated Git fixture and stubbed
# web/engine responses. No listeners, application data or credentials needed.
set -euo pipefail
SOURCE_ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
FIXTURE=$(mktemp -d)
trap 'rm -rf "$FIXTURE"' EXIT
cd "$FIXTURE"
mkdir -p bin platform/ops/{deploy,ci,gate-review}
cp "$SOURCE_ROOT/platform/ops/deploy/deploy.sh" platform/ops/deploy/
git init -q
git -c user.name=fixture -c user.email=fixture@example.invalid commit --allow-empty -qm fixture
export FIXTURE_SHA
FIXTURE_SHA=$(git rev-parse HEAD)
export PATH="$FIXTURE/bin:$PATH"
unset TH_DEPLOY_ALLOW_SKIP_CI TH_ENV NODE_ENV

cat >bin/bun <<'STUB'
#!/usr/bin/env bash
set -eu
[ "${STAMP_FAIL:-0}" = 0 ] || exit 1
printf '{"sha":"%s","source":"fixture"}\n' "${STAMP_SHA:-$FIXTURE_SHA}" >build-info.json
STUB
cat >bin/curl <<'STUB'
#!/usr/bin/env bash
set -eu
case "${*: -1}" in
  */api/health)
    printf '{"ok":true,"build":{"sha":"%s"},"runtime":{"env":"%s","node_env":"%s","demo_tokens":%s}}\n' \
      "${HEALTH_SHA:-$FIXTURE_SHA}" "${HEALTH_ENV:-dev}" "${HEALTH_NODE:-test}" "${DEMO_MODE:-true}"
    ;;
  */api/events) printf '{"count":114}\n' ;;
  */api/ledger/replay)
    touch privileged-called
    printf '{"balances":{},"invariants":{"journal_monotonic":%s}}\n' "${LEDGER_OK:-true}"
    ;;
  */)
    printf '<p data-build-sha="%s">fixture</p>\n' "${WEB_SHA:-$FIXTURE_SHA}" >"$3"
    printf '200'
    ;;
  *) exit 1 ;;
esac
STUB
chmod +x bin/bun bin/curl
printf 'touch local-ci-called\n' >platform/ops/ci/run-ci.sh
printf 'exit 0\n' >platform/ops/gate-review/ensure-engine.sh

refuses() {
  local reason="$1"
  shift
  if "$@" >output 2>&1; then
    echo "unexpected success: $reason" >&2
    exit 1
  fi
  grep -Fq -- "$reason" output || { cat output >&2; exit 1; }
  test ! -e privileged-called
  test ! -e local-ci-called
  test ! -e platform/ops/deploy/deploys.jsonl
}
refuses "requires TH_DEPLOY_ALLOW_SKIP_CI=1" bash platform/ops/deploy/deploy.sh --skip-ci
refuses "unrecognized argument" bash platform/ops/deploy/deploy.sh --typo
refuses "requires a development environment" env NODE_ENV=production bash platform/ops/deploy/deploy.sh
refuses "requires a development environment" env TH_ENV=public bash platform/ops/deploy/deploy.sh
refuses "invalid build stamp" env STAMP_SHA=wrong bash platform/ops/deploy/deploy.sh
refuses "could not stamp build identity" env STAMP_FAIL=1 bash platform/ops/deploy/deploy.sh
refuses "engine health does not match Git HEAD" env HEALTH_SHA=wrong bash platform/ops/deploy/deploy.sh
refuses "engine is not a demo-enabled development rig" env HEALTH_ENV=public bash platform/ops/deploy/deploy.sh
refuses "engine is not a demo-enabled development rig" env HEALTH_NODE=production bash platform/ops/deploy/deploy.sh
refuses "engine is not a demo-enabled development rig" env DEMO_MODE=false bash platform/ops/deploy/deploy.sh
refuses "web footer does not match Git HEAD" env TH_DEPLOY_ALLOW_SKIP_CI=1 WEB_SHA=wrong bash platform/ops/deploy/deploy.sh --skip-ci

if LEDGER_OK=false TH_DEPLOY_ALLOW_SKIP_CI=1 bash platform/ops/deploy/deploy.sh --skip-ci >output 2>&1; then
  echo "unexpected success: ledger invariant failed" >&2
  exit 1
fi
grep -Fq "ledger invariants failed" output
test -e privileged-called
test ! -e platform/ops/deploy/deploys.jsonl
TH_DEPLOY_ALLOW_SKIP_CI=1 bash platform/ops/deploy/deploy.sh --skip-ci
test -e privileged-called
test ! -e local-ci-called
grep -Fq '"ci": "skipped-authorized"' platform/ops/deploy/deploys.jsonl
grep -Fq "\"sha\": \"$FIXTURE_SHA\"" platform/ops/deploy/deploys.jsonl
bash platform/ops/deploy/deploy.sh
test -e local-ci-called
grep -Fq '"ci": "green"' platform/ops/deploy/deploys.jsonl
echo "PASS: deploy refuses unsafe flags, runtime, stamp and footer; records verified dev runs"
