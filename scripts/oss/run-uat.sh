#!/usr/bin/env bash
# Run one TicketHive lane in the foreground on a trusted Linux engineering host.
set -euo pipefail
umask 077

root="$(cd "$(dirname "$0")/../.." && pwd -P)"
cd "$root"

fail() { printf '%s\n' "$*" >&2; exit 1; }

if [[ $# != 2 || ( "$1" != full-uat && "$1" != owner-preview ) || "$2" != /* ]]; then
  fail "Usage: bash scripts/oss/run-uat.sh {full-uat|owner-preview} /absolute/private/state"
fi

lane="$1"
state="$2"
[[ -d "$state" && -O "$state" && "$(realpath "$state")" == "$state" &&
   "$(stat -c '%a' "$state")" == 700 ]] || fail "State root must exist, be canonical, owner-only and mode 700"
case "$state/" in "$root/"*) fail "State must be outside the checkout";; esac
[[ -z "$(git status --porcelain)" ]] || fail "Use a clean Git checkout"

bun="$(command -v bun)" || fail "Bun is required"
node="$(command -v node)" || fail "Node.js is required"
command -v curl >/dev/null || fail "curl is required"

fixture="$state/$lane"
marker="$fixture/.tickethive-synthetic-${lane#owner-}"
if mkdir -m 700 "$fixture" 2>/dev/null; then
  : > "$marker"
fi
[[ -d "$fixture" && ! -L "$fixture" && -O "$fixture" && "$(stat -c '%a' "$fixture")" == 700 &&
   -f "$marker" && ! -L "$marker" && -O "$marker" ]] || fail "Existing fixture is not marked and owner-only"
# R4-LR02 Task A5: the staging consent marker. stage-prospect-catalogue.ts
# (registry purge/reset/staging) REFUSES to operate on any database without
# this marker — created here, by the isolated-lane bootstrap, never by the
# staging script itself.
consent="$fixture/engine.sqlite.uat-consent"
if [[ ! -f "$consent" ]]; then
  printf '%s\ncreated %s\n' \
    "This database is an isolated TicketHive UAT fixture. Staging operations (registry purge/reset/staging/client seeding) are authorized against it. It is not a production database and will never hold live data." \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$consent"
fi
for path in engine.sqlite engine.sqlite-wal engine.sqlite-shm next.sqlite next.sqlite-wal next.sqlite-shm mail-outbox; do
  [[ ! -L "$fixture/$path" ]] || fail "Fixture path is a symbolic link"
done
for port in 3000 3021; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    fail "Loopback port $port is in use. Stop the other lane before starting this one."
  fi
done

sha="$(git rev-parse --verify HEAD)"
preview=0
runtime_env=dev
node_env=development
demo_tokens=1
partner_webhooks=mock
web=("$node" node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000)
if [[ "$lane" == owner-preview ]]; then
  preview=1
  runtime_env=public
  node_env=production
  demo_tokens=0
  partner_webhooks=disabled
  [[ -f .next/standalone/server.js && -f .next/standalone/.tickethive-build-sha &&
     "$(<.next/standalone/.tickethive-build-sha)" == "$sha" ]] ||
    fail "Build and stamp the standalone preview for this checkout first"
  web=("$node" .next/standalone/server.js)
fi

common=(env -i "PATH=$PATH" "HOME=$HOME" "BUILD_SHA=$sha" "NODE_ENV=$node_env"
        "NEXT_TELEMETRY_DISABLED=1" "TH_PREVIEW_MODE=$preview" "TH_ENV=$runtime_env"
        "ENGINE_DEMO_TOKENS=$demo_tokens" "TH_ENGINE_HOST=127.0.0.1" "TH_PORT=3021"
        "TH_PREVIEW_DATA_DIR=$fixture" "TH_DB_PATH=$fixture/engine.sqlite"
        "TH_MAIL_OUTBOX_DIR=$fixture/mail-outbox" "TH_SUBMISSION_MAIL_MODE=local-dev"
        "TH_PARTNER_WEBHOOK_PROVIDER=$partner_webhooks" "TH_SEARCH_PROVIDER=disabled"
        "TH_MAIL_TRANSPORT=disabled" "TH_AI_PROVIDER=disabled" "TH_MAP_PROVIDER=disabled"
        "TH_UAT_STAGING_ROOTS=$state")

if [[ "$lane" == full-uat ]]; then
  common+=("DATABASE_URL=file:$fixture/next.sqlite")
  # Keep Next's first-party feedback store separate from engine and ledger.
  "${common[@]}" "$node" node_modules/prisma/build/index.js db push --skip-generate
fi

pids=()
shutdown() {
  if (( ${#pids[@]} )); then
    kill -TERM "${pids[@]}" 2>/dev/null || true
    wait "${pids[@]}" 2>/dev/null || true
  fi
}
trap shutdown EXIT
trap 'exit 0' INT TERM

(cd mini-services/engine-core && exec "${common[@]}" "$bun" src/index.ts) &
pids+=("$!")
"${common[@]}" HOSTNAME=127.0.0.1 PORT=3000 "${web[@]}" &
pids+=("$!")

for attempt in {1..45}; do
  for pid in "${pids[@]}"; do
    kill -0 "$pid" 2>/dev/null || fail "$lane failed to start"
  done
  if curl -fsS --max-time 3 http://127.0.0.1:3000/api/engine/health 2>/dev/null |
    "$node" -e '
      const d = JSON.parse(require("node:fs").readFileSync(0, "utf8") || "null");
      if (!d?.ok || d.build?.sha !== process.argv[1] ||
          d.runtime?.preview !== (process.argv[2] === "1")) process.exit(1);
    ' "$sha" "$preview"; then
    printf '%s ready at http://127.0.0.1:3000/ (%s)\n' "$lane" "$sha"
    wait -n "${pids[@]}" || fail "$lane service exited with an error"
    fail "$lane service exited"
  fi
  sleep 1
done
fail "$lane did not become healthy"
