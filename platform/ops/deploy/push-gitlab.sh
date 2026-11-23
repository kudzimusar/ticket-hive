#!/usr/bin/env bash
# push-gitlab.sh — the ONE-COMMAND GitLab connection for the TicketHive vault.
# Founder word (2026-11-25): "connect this project to gitlab so we can have
# everything saved and working on [GitLab]".
#
# Idempotent, four steps, token never written to any config file:
#   1/4 resolve the founder's GitLab PAT (scopes: api + write_repository)
#      from $GITLAB_TOKEN or ~/.gitlab-token (chmod 600)
#   2/4 create the PRIVATE project Kudzimusar/tickethive if it does not exist
#   3/4 push main (fast-forward mirror from here on: git push gitlab main)
#   4/4 verify server-side (commit list + file spot-check)
#
# Usage:
#   export GITLAB_TOKEN=glpat-...        # or: printf glpat-... > ~/.gitlab-token && chmod 600 ~/.gitlab-token
#   bash platform/ops/deploy/push-gitlab.sh
set -euo pipefail

API="https://gitlab.com/api/v4"
NS="Kudzimusar"
PROJECT="tickethive"
ENC=$(printf '%s%%2F%s' "$NS" "$PROJECT")
REMOTE_URL="https://gitlab.com/${NS}/${PROJECT}.git"

TOKEN="${GITLAB_TOKEN:-}"
if [ -z "$TOKEN" ] && [ -f "$HOME/.gitlab-token" ]; then
  TOKEN=$(head -1 "$HOME/.gitlab-token" | tr -d '[:space:]')
fi
if [ -z "$TOKEN" ]; then
  echo "ERROR: no GitLab token found. Create a Personal Access Token at"
  echo "  https://gitlab.com/-/user_settings/personal_access_tokens"
  echo "with scopes: api, write_repository — then either:"
  echo "  export GITLAB_TOKEN=glpat-..."
  echo "  printf glpat-... > ~/.gitlab-token && chmod 600 ~/.gitlab-token"
  exit 1
fi

gl() { curl -sS -H "PRIVATE-TOKEN: $TOKEN" "$@"; }

echo "[1/4] token check:"
WHO=$(gl "$API/user")
echo "$WHO" | grep -q '"username"' || { echo "token invalid: $WHO"; exit 1; }
echo "  authenticated as $(echo "$WHO" | grep -o '"username":"[^"]*"' | head -1)"

echo "[2/4] ensure private project ${NS}/${PROJECT}:"
CODE=$(gl -o /dev/null -w '%{http_code}' "$API/projects/$ENC")
if [ "$CODE" = "200" ]; then
  echo "  exists (HTTP 200)"
else
  echo "  creating (current HTTP $CODE)..."
  gl -X POST "$API/projects" \
    --data-urlencode "name=TicketHive" \
    --data-urlencode "path=$PROJECT" \
    --data-urlencode "visibility=private" \
    --data-urlencode "default_branch=main" \
    --data-urlencode "description=TicketHive — live-event ticketing platform (ZW · ZA · KE · NG · GH). Venture blueprint + engineering + the R7 evidence vault." \
    | head -c 300; echo
fi

echo "[3/4] push main (full history, all 30+ commits):"
git remote remove gitlab 2>/dev/null || true
git remote add gitlab "$REMOTE_URL"
# inline credential helper: the token is used for this push only, never stored
git -c "credential.helper=!f() { echo username=oauth2; echo password=$TOKEN; }; f" \
  push gitlab main

echo "[4/4] verify server-side:"
COUNT=$(gl "$API/projects/$ENC/repository/commits?per_page=100" | grep -o '"id"' | wc -l | tr -d ' ')
echo "  commits visible on GitLab: $COUNT (expect 32+)"
gl -o /dev/null -w '  phase2-runway.md on GitLab: HTTP %{http_code} (expect 200)\n' \
  "$API/projects/$ENC/repository/files/platform%2Fops%2Fphase2-runway.md?ref=main"
gl -o /dev/null -w '  project page: HTTP %{http_code} (expect 200)\n' \
  "https://gitlab.com/${NS}/${PROJECT}"
echo
echo "DONE — vault saved on GitLab: https://gitlab.com/${NS}/${PROJECT}"
echo "CI (vault + lint) starts on this push; from here on: git push gitlab main"
