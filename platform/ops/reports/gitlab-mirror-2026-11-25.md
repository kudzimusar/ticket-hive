# GitLab mirror — the vault made push-ready + the one-command connect kit (2026-11-25)

> **Founder word (verbatim):** *"connect this prpject to gigtlab so we can
> have everything saved and working on [GitLab]"*
> **Scope:** connect the whole working repo — the app, the engine, the
> blueprint documents, and the R7 evidence vault — to GitLab as a private
> mirror, so every future `git push gitlab main` fast-forwards the save.
> **Rule R7:** every claim below carries its artifact; the one remaining
> owner-side landing is named, owned, and one command — never silent.

## 1. Forensics first (why a plain push would have failed)

Repo state at the founder's word: 31 commits, clean tree, **zero remotes**
(the `efe8b4f` hosted-runner push of §5 was a separate landing). Scan of
history:

| Blob | Size | Path | Carried by |
|---|---|---|---|
| `e90264f1…` | 132.4MB | `mini-services/engine-core/data/engine.db` | only `49c6faa` → `d29ba72` |
| `0e0aeda0…` | 101.8MB | `platform/remotes/tickethive-origin.git/objects/pack/…` | only `49c6faa` → `d29ba72` |

This is the **UID regression root at hash level** (per
`ui-deployment-hardening-2026-11-23.md`: the mangled `.gitignore` line
tracked the live engine DB + the remotes mirror), now removed at HEAD — but
the blobs lived on in history, and **GitLab hard-rejects any file >100MB**.
A plain push would fail on both blobs.

## 2. The surgery (minimal, evidence-preserving)

1. **Full pre-rewrite backup first:**
   `/home/z/tickethive-pre-gitlab-backup-2026-11-25.bundle` — 302MB,
   sha256 `43c98459f650ee7429f78dd67b44e6da50329c245eeaf6e1313ff821bd74ab83`
   (every original object preserved byte-for-byte).
2. `git filter-repo --force --invert-paths --path platform/remotes
   --strip-blobs-bigger-than 50M`
3. **Result: 31/31 commits preserved** (identical messages, authors, dates).
   **Only the 4 tail commits remapped** — the 27 earlier commits keep their
   hashes byte-for-byte, including every hash cited in the reports
   (`a5f5f9d` Phase 1 opened · `ec6ecb9` S2 · `f1315a2` S3 · `3245a74`
   clean-room · `acda371` Campaign Blocks · …):

| Old hash | New hash | Commit |
|---|---|---|
| `49c6faa…` | `e060c9b…` | Corporate interface hardening + P2 lane evidence sweep |
| `d29ba72…` | `476c7c5…` | UID — dead-interface regression fixed at the root |
| `d5d0bb4…` | `936d2c8…` | UI restored at the root + corporate theme system |
| `6030abc…` | `0f05733…` | R7 report finalized (deployment post-commit re-test) |

4. Repo: **347.76MiB loose → 100.71MiB packed · zero blobs >50MB** · tree clean.
   (Full map also at `.git/filter-repo/commit-map`.)

## 3. The connect kit (staged, token-free URLs only)

- **Remote:** `gitlab` → `https://gitlab.com/Kudzimusar/tickethive.git` (private target, no embedded credential).
- **`platform/ops/deploy/push-gitlab.sh`** — the ONE COMMAND: token check →
  create-if-missing (private, `Kudzimusar/tickethive`, default branch main)
  → push full history → server-side verify (commit count + file spot-check
  + project page). Token from `$GITLAB_TOKEN` or `~/.gitlab-token` (600),
  used via an inline credential helper — **never written to any config**.
- **`.gitlab-ci.yml`** — the mirror's heartbeat, two honest stages:
  `vault` (content floor: 3 blueprint documents · 3 runways · ≥35 dated
  reports · ≥15 runbooks · app + engine + schema present —
  `platform/ops/ci/vault-check.sh`) then `lint` (`bun install` + `bun run
  lint`). The drill battery stays in the sandbox rig — it runs against the
  live engine DB, which is deliberately **not** in git (the UID fix; a
  fresh boot re-seeds per the restoration report).

## 4. The one remaining step (owner-side credential landing, §5 pattern)

The session's GitLab tooling is **read-only by design** (GET-scoped) —
project creation and push need the founder's write credential, exactly like
the hosted GitHub runner landed at `efe8b4f`. One command once provided:

```bash
export GITLAB_TOKEN=glpat-…   # scopes: api + write_repository
bash platform/ops/deploy/push-gitlab.sh
```

(CREATE the PAT at gitlab.com → User settings → Access tokens. Or: create
the empty project in the GitLab UI and the script pushes to it either way.)

## 5. Verification plan (closes this report's loop)

1. `GITLAB_GET_PROJECT` → `Kudzimusar/tickethive`, private, default main.
2. `GITLAB_LIST_REPOSITORY_COMMITS` → 32+ commits (this report's commit included).
3. `GITLAB_GET_FILE` → `platform/ops/phase2-runway.md` readable on the mirror.
4. Pipeline green: `vault` + `lint` (`GITLAB_LIST_PROJECT_PIPELINES`).
5. Runway checkbox flipped checked with the push's evidence.

## 6. Residual honesty

- Small `engine.db`/WAL versions (≤15.8MB) remain in pre-`49c6faa` history —
  Phase-0-era tracking, below every push limit; kept to preserve the cited
  hashes. The two >100MB blobs are gone.
- Reports citing the four old tail hashes are historical prose; §2's remap
  table resolves them, and the backup bundle holds the originals.
- The inline credential helper exposes the token in the process list during
  the push itself (sandbox-acceptable; documented; never persisted).

*The vault travels whole: code, blueprint, evidence. The founder's token
turns the key; from then on, every push is a save.*
