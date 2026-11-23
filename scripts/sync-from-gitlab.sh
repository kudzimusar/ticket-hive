#!/bin/bash
#
# TicketHive — sync-from-gitlab.sh  (Task 2-b, 2026-11-23)
#
# USAGE:
#   bash scripts/sync-from-gitlab.sh      (from anywhere inside your clone)
#   ./scripts/sync-from-gitlab.sh        (if the executable bit survived the pull)
#
# WHAT IT DOES (one command, four jobs):
#   1. Fast-forward-only pull of origin/main (never merges, never rebases,
#      never rewrites history — if you have diverged, it stops and says so)
#   2. Lists which commits were new in this pull
#   3. Prints your current HEAD hash
#   4. Asks GitLab's PUBLIC API for the latest pipeline on main and prints
#      its status + web URL + the sha it ran for, so you can see whether CI
#      has run for the very commit you just pulled
#
# THREE-COPY ARCHITECTURE (how this project is kept safe):
#   sandbox builds  ->  GitLab saves + CI checks  ->  this Mac pulls
#   The sandbox is where work happens; every commit there is auto-pushed to
#   GitLab within seconds (retry-hardened post-commit hook), and GitLab CI
#   verifies it. This script is the last leg: it brings this Mac up to date
#   and reports CI health in one shot.
#
# SCHEDULING HINT: run it any time you sit down to work — no schedule needed.
#   (Optional: it can be automated on macOS with cron or launchd, but manual
#    runs whenever you want the latest code are usually enough.)
#
# REQUIREMENTS: git + curl. No jq, no auth (the GitLab project is public).
# Compatible with macOS bash 3.2: no associative arrays, no mapfile,
# no GNU-only flags.
#
set -u

PROJECT_ID=89336472
REF="main"
API_URL="https://gitlab.com/api/v4/projects/${PROJECT_ID}/pipelines?ref=${REF}&per_page=1"
PIPELINES_URL="https://gitlab.com/Kudzimusar/tickethive/-/pipelines"

say() { printf '%s\n' "$*"; }

say "TicketHive sync — $(date '+%Y-%m-%d %H:%M:%S')"
say "=================================================="

# --- sanity: are we inside a git clone? --------------------------------------
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    say "ERROR: this does not look like a git clone — cd into your tickethive clone first."
    exit 1
fi

# --- [1/4] fast-forward-only pull of origin/main -----------------------------
old_head=$(git rev-parse HEAD 2>/dev/null || echo unknown)

say "[1/4] Pulling latest from GitLab (fast-forward only)..."
pull_out=$(git pull --ff-only origin "${REF}" 2>&1)
pull_rc=$?
if [ "$pull_rc" -ne 0 ]; then
    say ""
    say "  Pull FAILED. Reason:"
    printf '%s\n' "$pull_out" | sed 's/^/    /'
    say ""
    say "  Your local branch and GitLab have diverged (or the network is down)."
    say "  Nothing was changed locally — your repo is exactly as it was before this run."
    say "  Next steps:  git status   /   git log --oneline -5 origin/${REF}"
    exit 1
fi

# --- [2/4] which commits are new ---------------------------------------------
say "[2/4] New commits pulled:"
new_head=$(git rev-parse HEAD 2>/dev/null || echo unknown)
if [ "$old_head" = "unknown" ] || [ "$old_head" = "$new_head" ]; then
    say "  (none — you were already up to date)"
else
    git log --oneline "${old_head}..${new_head}" | sed 's/^/  /'
    new_count=$(git log --oneline "${old_head}..${new_head}" 2>/dev/null | wc -l | tr -d ' ')
    say "  -> ${new_count} new commit(s)"
fi

# --- [3/4] current HEAD -------------------------------------------------------
head_full=$(git rev-parse HEAD 2>/dev/null || echo unknown)
head_short=$(git rev-parse --short HEAD 2>/dev/null || echo '?')
say "[3/4] Local HEAD:"
say "  full:  ${head_full}"
say "  short: ${head_short}"

# --- [4/4] GitLab pipeline health (public API, no auth needed) ---------------
say "[4/4] Latest GitLab CI pipeline on ${REF}:"

json=""
if command -v curl >/dev/null 2>&1; then
    # Brief retry: transient network errors (and GitLab/CDN hiccups) usually
    # clear within seconds. Plain shell loop — no curl-version-dependent
    # flags, so this works on the curl bundled with macOS too.
    api_attempt=0
    while [ "$api_attempt" -lt 3 ]; do
        api_attempt=$((api_attempt + 1))
        json=$(curl -fsS --max-time 20 "${API_URL}" 2>/dev/null)
        [ -n "$json" ] && break
        [ "$api_attempt" -lt 3 ] && sleep 3
    done
fi

if [ -z "$json" ]; then
    say "  Could not reach the GitLab API (network hiccup?). Your code sync is fine;"
    say "  check CI manually at: ${PIPELINES_URL}"
    say ""
    say "Done — code synced; CI status UNKNOWN."
    exit 0
fi

p_sha=$(printf '%s' "$json" | grep -o '"sha":"[0-9a-fA-F]*"' | head -1 | sed 's/^"sha":"//; s/"$//')
p_status=$(printf '%s' "$json" | grep -o '"status":"[a-z_]*"' | head -1 | sed 's/^"status":"//; s/"$//')
p_url=$(printf '%s' "$json" | grep -o '"web_url":"[^"]*"' | head -1 | sed 's/^"web_url":"//; s/"$//')

if [ -z "$p_status" ]; then
    say "  No pipeline found for ${REF} yet."
    say "  Check manually at: ${PIPELINES_URL}"
else
    say "  status:  ${p_status}"
    say "  sha:     ${p_sha}"
    say "  web URL: ${p_url}"
    if [ -n "$p_sha" ] && [ "$head_full" != "unknown" ] && [ "$p_sha" != "$head_full" ]; then
        say "  hint: CI still processing your latest pull — check again shortly."
    fi
fi

say ""
say "Done."
exit 0
