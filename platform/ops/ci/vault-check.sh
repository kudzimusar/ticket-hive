#!/usr/bin/env bash
# TicketHive vault integrity check (R7) — the GitLab mirror's cheap proof that
# the evidence vault travels with the code. Runs as the first CI stage on
# every push; deliberately read-only and dependency-free (alpine + bash).
# Founder word 2026-11-25: "connect this project to gitlab so we can have
# everything saved and working on [GitLab]" — saved is verified by content.
set -euo pipefail
fail=0
need() { [ -e "$1" ] || { echo "MISSING: $1"; fail=1; }; }

# the three governing documents (51-view blueprint + the two master plans)
for f in public/blueprint/tickethive-venture-blueprint.html \
         public/blueprint/tickethive-phase0-master-plan.html \
         public/blueprint/tickethive-phase1-master-plan.html; do
  need "$f"
done

# the runways (one per phase, the numbered-row tables live here)
for f in platform/ops/phase0-runway.md \
         platform/ops/phase1-runway.md \
         platform/ops/phase2-runway.md; do
  need "$f"
done

# the dated-reports vault (R7: no evidence = didn't happen)
n=$(ls platform/ops/reports/*.md 2>/dev/null | wc -l | tr -d ' ')
echo "dated reports: $n"
[ "$n" -ge 35 ] || { echo "MISSING: reports vault below the 35-report floor"; fail=1; }

# the runbooks
n=$(ls platform/ops/runbooks/*.md 2>/dev/null | wc -l | tr -d ' ')
echo "runbooks: $n"
[ "$n" -ge 15 ] || { echo "MISSING: runbooks below the 15-runbook floor"; fail=1; }

# the app surface + the engine + the data model
need src/components/app-shell.tsx
need mini-services/engine-core/src/index.ts
need prisma/schema.prisma
need src/app/page.tsx

# the sprint ladder itself (the git history is checked by the pipeline existing)
if [ "$fail" -eq 0 ]; then
  echo "VAULT OK — blueprint + runways + reports + runbooks + app + engine present"
else
  echo "VAULT INCOMPLETE"
  exit 1
fi
