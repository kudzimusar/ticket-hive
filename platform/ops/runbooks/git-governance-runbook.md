# Git governance runbook — LR05 (2026-11-26)

**Authority:** moderator directive `TH-REA-GAP-CLOSURE-R2-R8-01-LR05` §2 ·
disposition `REMOTE_SOURCE_RECOVERED — ENGINEERING_REMEDIATE — NO_RELEASE`.

## 1. The deviation that created this runbook

On 2026-11-26 the recovered 10-commit stack (`bb284f6..a0105a7`) was pushed
DIRECTLY to protected `main` (founder-supplied PAT recovery) instead of the
prescribed Draft MR flow. The push itself was legitimate recovery of stranded
work; the LANDING SHAPE was the governance deviation. Recorded in
`platform/ops/reports/lr05-governance-repair-2026-11-26.md`.

## 2. The enforced flow (server-side, not just convention)

`main` is protected on GitLab (verified via API 2026-11-26):

- **push: NO ONE** — direct pushes are impossible for every role, including
  Owner; all changes land through merge requests (Maintainers may merge).
- **force push: disabled** — history is never rewritten.
- The retired autopush post-commit hook (preserved at
  `platform/ops/git/hooks/post-commit.retired-autopush-20261123.sh`) no
  longer exists in any clone that runs
  `bash platform/ops/git/hooks/install.sh` — the installed replacement is
  ADVISORY ONLY (logs a reminder, never pushes).

## 3. How work lands (every change, no exceptions)

1. Branch from `main`, named for purpose: `governance/lr05-…`,
   `feat/…`, `chore/…`, `docs/…`.
2. Commit; the advisory hook reminds (never pushes).
3. Push the BRANCH:
   `git push gitlab <branch> -o merge_request.create -o merge_request.draft -o merge_request.target=main`
   (or open the Draft MR in the GitLab UI).
4. CI runs on the branch (vault → lint → LR05 test set → build).
5. Review; merging requires explicit founder authorization (LR05: no merge
   without separate founder sign-off).

## 4. The safety-net watchdog (superseded mechanics)

The standing 8h watchdog ("sync safety net: if anything is unpushed, push")
predates LR05. Its push step is now structurally dead: local `main` cannot
be ahead of remote `main` except by founder-authorized direct work, and the
server refuses any push to `main` anyway (the watchdog will report the
refusal honestly). Unpushed work now means: a branch needs an MR, not a
push. Update the standing instruction if the founder wants the watchdog to
remind about open MRs instead.

## 5. Credential rules

- The GitLab PAT NEVER transits chat (the 2026-11-26 recovery was the
  documented exception; that token was rotated immediately after — see the
  LR05 report).
- Storage: `~/.gitlab-token`, mode 600, outside the repo, never committed,
  never printed. `platform/ops/ci/secret-scan.sh` fails CI on
  credential-shaped literals.
- Rotation: founder generates a new PAT in the GitLab UI and replaces the
  file (`umask 077; cat > ~/.gitlab-token`, then `chmod 600`); the old one
  is revoked. The sandbox recovery path: paste-free — the token arrives
  through the founder's secure channel of choice, lands in the file, and the
  log/API evidence never contains it.

## 6. Dev-rig engine environment (S01/S03 opt-ins)

The engine's static demo tokens are OFF by default (production-safe). Rigs
that need the demo personas set:

- `ENGINE_DEMO_TOKENS=1` — resolves the seeded demo cast (never under
  `NODE_ENV=production`).
- `ENGINE_TRUSTED_PROXIES=127.0.0.1,::1` — trusts the colocated reverse
  proxy's X-Forwarded-For for limiter keying (the Next.js app proxy scrubs
  to the gateway-appended real client IP before forwarding).

The live sandbox engine runs with both (restart command in the LR05 report);
CI's `next-build` job pins `ENGINE_DEMO_TOKENS=0` and the test batteries
certify BOTH postures (default-off in s01/s03-spoof; opt-in in s02–s06).
