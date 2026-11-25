#!/usr/bin/env bash
# TH-REA-GAP-CLOSURE-R2-R8-01 / LR03 §3 — artifact-leak check.
# Purpose: prevent reintroduction of preservation artifacts (git bundles,
# source archives, checksum manifests, runtime databases, env files) into
# the tracked tree or the publicly served static root.
# Run from anywhere inside the repo. Exit 0 = clean; exit 1 = findings.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
fail=0

# 1) Tracked files must never include sensitive artifact classes.
while IFS= read -r f; do
  echo "LEAK(tracked): ${f}"
  fail=1
done < <(git ls-files | grep -Ei '\.(bundle|tgz|tar\.gz|sqlite3?|db)$|^\.env' || true)

# 2) The public static root must not carry preservation artifacts
#    (untracked on-disk copies count too — they are web-served).
while IFS= read -r f; do
  echo "LEAK(public): ${f}"
  fail=1
done < <(find public -type f \( -name '*.bundle' -o -name '*.tar.gz' \
  -o -name '*.tgz' -o -name 'th-rea-r2-r8-checksums-*.txt' \) 2>/dev/null || true)

# 3) Ignore rules that block accidental tracking must stay present.
for rule in 'public/downloads/*.bundle' 'public/downloads/*.tar.gz' '*.bundle'; do
  if ! grep -qxF "${rule}" .gitignore; then
    echo "MISSING-IGNORE-RULE: ${rule}"
    fail=1
  fi
done

if [ "${fail}" -eq 0 ]; then
  echo "artifact-leak-check: PASS (no sensitive artifacts tracked or publicly served)"
fi
exit "${fail}"
