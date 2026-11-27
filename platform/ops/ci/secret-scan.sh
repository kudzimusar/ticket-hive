#!/usr/bin/env bash
# TH-REA-GAP-CLOSURE-R2-R8-01-LR05 §5 — strict secret scan.
# Purpose: the SAST + Secret-Detection templates run with allow_failure:true
# (founder's project settings) — this job FAILS the pipeline on
# credential-shaped literals in the tracked tree or the branch delta, so
# critical findings can never silently pass. Exit 0 = clean; exit 1 = found.
# Scope note: header NAMES ("PRIVATE-TOKEN:") and command substitutions
# ("$(cat ...)") are not secrets — the patterns require literal VALUE-shaped
# strings (15+ credential-class characters after the prefix).
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
fail=0

# 1) Credential-shaped literals in the tracked tree.
while IFS= read -r line; do
  echo "SECRET(tracked): ${line:0:200}"
  fail=1
done < <(git grep -nIE '(glpat|ghp|gho|ghs)_[A-Za-z0-9_-]{15,}|PRIVATE-TOKEN:[[:space:]]*[A-Za-z0-9_-]{15,}|-----BEGIN[[:space:]]*[A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}' -- . ':!platform/ops/ci/secret-scan.sh' 2>/dev/null || true)

# 2) The branch delta (vs origin/main when it exists) — catches secrets that
#    ride in a commit even if later removed from the tree.
if git rev-parse --verify -q origin/main >/dev/null 2>&1; then
  while IFS= read -r line; do
    echo "SECRET(branch-delta): ${line:0:200}"
    fail=1
  done < <(git log -p --format='COMMIT %h' origin/main..HEAD 2>/dev/null | grep -nE '(glpat|ghp|gho|ghs)_[A-Za-z0-9_-]{15,}|PRIVATE-TOKEN:[[:space:]]*[A-Za-z0-9_-]{15,}|-----BEGIN[[:space:]]*[A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}' || true)
fi

if [ "${fail}" -eq 0 ]; then
  echo "secret-scan: PASS (no credential-shaped literals in tree or branch delta)"
fi
exit "${fail}"
