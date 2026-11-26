#!/usr/bin/env bash
# doctor.sh — TH-OSS-INTEGRATION-01-R2 W0: read-only E0 diagnostics.
#
# NEVER prints environment VALUES (counts only, by design); never mutates
# anything; always exits 0 (informational). Absent services are reported
# "(down/absent — may be intentional)": opt-in profiles not being up is a
# healthy E0 state, not an error.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

say()  { printf '%s\n' "$*"; }
probe() { # label url [extra-header]
  local label="$1" url="$2" hdr="${3:-}"
  if command -v curl >/dev/null 2>&1; then
    local code
    code="$(curl -s -o /dev/null -w '%{http_code}' -m 5 ${hdr:+-H "$hdr"} "$url" 2>/dev/null)"
    [ -n "$code" ] || code="000"
    if [ "$code" = "200" ]; then say "  ${label}: HTTP ${code} OK"
    else say "  ${label}: HTTP ${code} (down/absent — may be intentional)"; fi
  else
    say "  ${label}: curl missing"
  fi
}

say "== TicketHive E0 doctor (read-only) =="
say "git:  $(git rev-parse HEAD 2>/dev/null || echo unknown) · $([ -z "$(git status --porcelain 2>/dev/null)" ] && echo clean || echo "DIRTY:$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ') entries")"

say "toolchain:"
for t in bun node git curl docker psql cargo shellcheck sqlite3; do
  if command -v "$t" >/dev/null 2>&1; then
    say "  $t: $("$t" --version 2>&1 | head -1 | cut -c1-60)"
  else
    case "$t" in
      docker)   say "  $t: MISSING (WARN: service profiles unavailable; the E0 core is unaffected)" ;;
      cargo)    say "  $t: MISSING (WARN: Rust battery skipped in scripts/oss/test.sh on this host)" ;;
      *)        say "  $t: missing (optional)" ;;
    esac
  fi
done

say "ports listening (planned: 3000 app · 3021 engine · 5432 pg · 8025/1025 mailpit · 7700 meili · 11434 ollama · 3002 kuma · 9092/8123/3001 base profiles):"
ss -tln 2>/dev/null | grep -E ':(3000|3002|3021|5432|7700|8025|1025|11434|9092|8123|3001) ' || say "  (none of the planned ports listening)"

say "service probes:"
probe "app           http://127.0.0.1:3000/"                   "http://127.0.0.1:3000/"
probe "engine proxy  http://127.0.0.1:3000/api/engine/events"  "http://127.0.0.1:3000/api/engine/events"
probe "engine        http://127.0.0.1:3021/api/health"         "http://127.0.0.1:3021/api/health"
probe "ledger replay http://127.0.0.1:3021/api/ledger/replay"  "http://127.0.0.1:3021/api/ledger/replay" "Authorization: Bearer demo-admin"
probe "fixtures      http://127.0.0.1:3021/api/events"         "http://127.0.0.1:3021/api/events"
probe "mailpit       http://127.0.0.1:8025/api/v1/messages"    "http://127.0.0.1:8025/api/v1/messages"
probe "meilisearch   http://127.0.0.1:7700/health"             "http://127.0.0.1:7700/health"
probe "ollama        http://127.0.0.1:11434/api/tags"          "http://127.0.0.1:11434/api/tags"
probe "uptime-kuma   http://127.0.0.1:3002/"                   "http://127.0.0.1:3002/"

say "env contract (.env.oss.local — key COUNTS only, values never printed):"
if [ -f .env.oss.local ]; then
  KEYS="APP_ENV WEB_ORIGIN ENGINE_ORIGIN DATABASE_URL TICKETHIVE_PUBLIC_ORIGIN WALLET_APPLE_PASS_TYPE WALLET_APPLE_TEAM_ID WALLET_GOOGLE_ISSUER_ID TH_PARTNER_WEBHOOK_PROVIDER OSS_PG_PASSWORD LEDGER_DATABASE_URL TH_SEARCH_PROVIDER TH_MEILI_URL TH_MEILI_MASTER_KEY TH_MAIL_TRANSPORT TH_MAILPIT_SMTP TH_MAILPIT_UI TH_AI_PROVIDER TH_OLLAMA_URL TH_MAP_PROVIDER"
  SET=0; MISS=0
  for k in $KEYS; do
    if grep -q "^${k}=" .env.oss.local; then SET=$((SET+1)); else MISS=$((MISS+1)); fi
  done
  say "  ${SET} set · ${MISS} missing (of 21 canonical keys) — missing is FINE in E0: code defaults apply"
else
  say "  .env.oss.local ABSENT — fine for the E0 core; create it only when using opt-in profiles:"
  say "    cp platform/ops/environments/.env.oss.example .env.oss.local"
fi

say "provider seam (read from the live engine health JSON — redacted by design):"
if command -v curl >/dev/null 2>&1; then
  curl -sf -m 5 http://127.0.0.1:3021/api/health 2>/dev/null \
    | tr ',' '\n' | grep -E 'partner_webhooks|search|mail|ai|map' \
    || say "  (engine down or providers field absent — mode is disabled by default)"
fi

say "compose config validation:"
if command -v docker >/dev/null 2>&1; then
  if docker compose -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml config --quiet 2>/tmp/oss-doctor-compose.err; then
    say "  MERGED CONFIG VALID · profiles: $(docker compose -f platform/ops/docker-compose.dev.yml -f platform/ops/compose.oss.yml config --profiles 2>/dev/null | tr '\n' ' ')"
  else
    say "  CONFIG INVALID: $(head -3 /tmp/oss-doctor-compose.err)"
  fi
else
  say "  docker absent — compose validation SKIPPED (WARN; covered by the CI job oss-compose-config)"
fi

say "secrets posture: gitleaks is not vendored (no new deps). Standing backstops:"
say "  GitLab SAST + Secret-Detection includes (.gitlab-ci.yml) ·"
say "  platform/ops/ci/artifact-leak-check.sh · .gitignore rules (.env*, *.bundle, data dirs)."
say "  This doctor prints no values by design."

say "doctor exit 0 (informational)"
exit 0
