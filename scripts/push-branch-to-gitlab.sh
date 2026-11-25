#!/usr/bin/env bash
#
# TH-REA-GAP-CLOSURE-R2-R8-01 — founder-side GitLab delivery (2026-11-25, second return)
# ---------------------------------------------------------------------------
# ONE COMMAND, RUN ON THE FOUNDER'S MACHINE (where GitLab credentials live).
# No secret ever transits chat: this script only reads a local git bundle and
# pushes over the founder's own authenticated remote.
#
# USAGE (from the repo root of your tickethive clone):
#   bash scripts/push-branch-to-gitlab.sh /path/to/th-rea-r2-r8-thin-<sha>.bundle
#   (or the full bundle — both carry the branch ref)
#
# WHAT IT DOES:
#   1. Verifies the bundle is intact (git bundle verify).
#   2. Fetches  feat/th-rea-gap-closure-r2-r8  from the bundle into your clone
#      (pure fast-forward lineage from remote main bb284f6 — no rewrites).
#   3. Pushes the branch to origin WITH GITLAB PUSH OPTIONS that create the
#      Draft MR into main automatically:
#        -o merge_request.create -o merge_request.draft -o merge_request.target=main
#   4. Prints the Draft MR URL.
#
# WHAT IT DELIBERATELY DOES NOT DO:
#   - Never pushes main (remote main advances only through the MR review).
#   - Never merges, never force-pushes, never touches MR !1 / Issue #1 (CI custody).
#
# AFTER THE PUSH: tell the Moderator — server-side verification (branch
# read-back + pipeline + Draft MR URL) is then confirmed from the sandbox
# through the connected GitLab tools, and the independent review request
# targets that exact remote HEAD.

set -euo pipefail

BRANCH="feat/th-rea-gap-closure-r2-r8"
MR_TITLE="Draft: TH-REA-GAP-CLOSURE-R2-R8-01 — R2-R8 consumer, commerce & corporate parity (REA gap closure)"

BUNDLE="${1:-}"
if [ -z "$BUNDLE" ] || [ ! -f "$BUNDLE" ]; then
    echo "usage: bash scripts/push-branch-to-gitlab.sh <path-to-bundle>" >&2
    echo "  bundle: th-rea-r2-r8-thin-<sha>.bundle or th-rea-r2-r8-full-<sha>.bundle" >&2
    echo "  downloaded from the running app at /downloads/ (see public/downloads/)" >&2
    exit 1
fi

echo "== 1/4 Verifying bundle integrity =="
git bundle verify "$BUNDLE"

echo "== 2/4 Fetching $BRANCH from the bundle (fast-forward only) =="
git fetch "$BUNDLE" "+refs/heads/${BRANCH}:refs/heads/${BRANCH}"

echo "== 3/4 Pushing $BRANCH to origin with Draft-MR push options =="
git push origin "${BRANCH}" \
    -o merge_request.create \
    -o merge_request.draft \
    -o merge_request.target=main \
    -o "merge_request.title=${MR_TITLE}"

echo "== 4/4 Done =="
echo "Draft MR: https://gitlab.com/Kudzimusar/tickethive/-/merge_requests"
echo "Branch:   ${BRANCH} @ $(git rev-parse --short "${BRANCH}")"
echo "Next: report to the Moderator for server-side verification + independent review."
