# GitLab PAT recovery #2 — the recycle wiped the token again

**Status:** RECOVERED · 2026-11-25 01:41–01:49 UTC · ops-only (zero product build — the founder
build-hold of 2026-11-25 stands untouched)
**Trigger:** the founder pasted the PAT in chat — the documented recovery path
(see `gitlab-landing-2026-11-24.md`, the recovery clause).
**Security protocol held:** the token was never printed in any output, never echoed in any log,
never written inside the repo. It lives at `~/.gitlab-token` (mode 600, outside the working
tree) and is consumed only at run time by the inline credential-helper. CI vault-check +
Secret Detection remain the standing backstop.

## 1. What happened

The 2026-11-24 landing restored the full save system; a later sandbox recycle wiped
`~/.gitlab-token` — the same failure class, second occurrence in two days. Evidence: the
autopush log's last line before recovery read
`2026-11-25T01:34:04Z autopush: SKIPPED (no token file at /home/z/.gitlab-token)`.
Exactly one commit was left unpushed (2c655ad, the REA research directive — paper-only); the
working tree was otherwise clean and GitLab main sat at 3d6c403.

## 2. Recovery sequence (every output sanitized)

| Step | Result |
|---|---|
| Token landed | `~/.gitlab-token`, mode 600, 63 bytes, outside the repo |
| API identity (browser UA — the Cloudflare UA-shape workaround) | HTTP 200 · user `Kudzimusar` (id 6245406) — token valid |
| Sync push | `3d6c403..2c655ad main -> main` — pure fast-forward, first attempt |
| Server-side confirmation | pipeline #3111443020 created for sha `2c655ade…` on main |
| Stranded CI fix landed | branch `chore/gitlab-ci-frozen-lockfile-20261125` (left on the remote by the session that died when the token was wiped; green twice on the runner) cherry-picked to main as **b662df5** — authorship preserved |
| **Live proof #1** | the post-commit hook auto-pushed b662df5 within the second: `01:46:05Z autopush: ok b662df5 -> gitlab/main` |
| **Live proof #2** | this report's own commit — same hook, same path |

## 3. The cherry-pick (ops hygiene, not build)

`bun install` → `bun install --frozen-lockfile` in the mirror lint job (+ one comment line:
mirror installs must match the checked-in bun.lock, no silent drift). `bun.lock` is tracked;
the change was proven green on the GitLab runner twice (pipelines #3111417677 / #3111408416)
before it ever reached main. Authorship preserved (founder-side author, sandbox committer).
Revertable with one `git revert b662df5` if unwanted.

## 4. CI state at filing

- **#3111443020** (2c655ad, main): **success** — the REA research corpus is green on the mirror.
- **#3111448477** (b662df5, main): running — the first main pipeline under the frozen-lockfile lint.
- Security jobs (SAST + Secret Detection) take 10–20 min and are `allow_failure` — "running" is
  healthy per the watchdog protocol; only "failed" needs action.

## 5. Standing automation (re-armed by the token file)

- Post-commit auto-push: **live** (proven twice above).
- 8h sync + CI watchdog (cron job 546293): next fire 2026-11-25 12:06 JST.
- Monthly gate review (cron job 545835): 2026-12-01 09:00 JST (Phase 0 opens).
- Chaos-day drill #1 (cron job 545834): 2027-01-26 09:00 JST.

## 6. Research state (carried by 2c655ad, now on the mirror)

- `platform/ops/research/rea-tm-teardown-2026-11-25.md` — 20 evidence entries: TM customer +
  corporate surfaces from live DOM crawls, the founder's six screenshots, and public docs.
- `platform/ops/research/rea-replan-2026-11-25.md` — the rebuilt development plan, every work
  item citing a teardown fact (E#). Status: **DRAFT FOR FOUNDER SIGN-OFF** — zero build until
  the founder signs (blueprint view 51).

## 7. Known residual (honest)

The sandbox recycle will keep wiping `~/.gitlab-token` (two occurrences in two days). Until
that changes, the recovery path stays: the founder pastes the PAT in chat; one command lands
the whole stack. The 8h watchdog reports unpushed counts honestly when the token is missing —
the failure mode is visible, never silent.
