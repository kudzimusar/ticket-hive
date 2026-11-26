#!/usr/bin/env bash
#
# TicketHive — install the LR05-compliant (advisory, NON-pushing) post-commit
# hook into this clone. TH-REA-GAP-CLOSURE-R2-R8-01-LR05 §2 retired the
# 2026-11-23 autopush hook (direct push of every main commit to protected
# main — the unauthorized-automatic-push class behind the 2026-11-26
# governance deviation). The retired original is preserved alongside for the
# audit record.
#
# USAGE (from the repo root of any clone):
#   bash platform/ops/git/hooks/install.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
hook=".git/hooks/post-commit"
src="platform/ops/git/hooks/post-commit"
[ -f "$src" ] || { echo "MISSING: $src" >&2; exit 1; }
mkdir -p .git/hooks
cp "$src" "$hook"
chmod +x "$hook"
echo "installed: $hook (advisory only — NEVER pushes; see platform/ops/runbooks/git-governance-runbook.md)"
