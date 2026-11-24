# Phase 0 opening readiness — standing automations re-armed + G1 handoff made current

**PHASE** | Horizon 0 — staging freeze · Phase 0 opens Tue 1 Dec 2026 (7 days out) | **OPENING READINESS PASS — CLEARED** | **NEXT:** Phase 0 opens Dec 1 (the gate review fires itself, 09:00 JST — now actually armed); counsel kickoff W1–2 is the first human action; on the founder: the GitLab PAT push (one command lands the stacked commits) + the three pending decisions — D-AM01 (partner/API program), D-AM02 (corporate client administration), D-V6 GO (the TWA store build)

**Stage:** pre-Dec-1 sweep (filed 2026-11-24 JST) — the follow-up task after the 4-step runway completed: nothing new to build, everything must actually fire
**Status:** CLEARED — both standing automations verified armed in the live cron registry; the R5 audit refreshed over the full current tree with verdict PASS; three hygiene findings fixed in-pass; lint clean; browser-verified
**Governing:** master plan view 25 (review cadence — the monthly gate review) · view 16 (CHAOS quarterly) · view 24 (G1 counsel input, W1–2) · Rule R5 (clean-room floor) · Rule R7 (proof) · the skill's standing-automations clause ("do not duplicate, do not remove")

---

## 1. What was found and fixed

### 1a. The standing automations were silently disarmed (the headline find)

The plan's two standing automations — the **monthly gate review** (view 25; runner `platform/ops/gate-review/run-gate-review.ts`; armed 2026-11-20, first fire Dec 1) and **chaos-day drill #1** (view 16; runner `platform/ops/chaos/run-chaos-day.ts`; armed 2026-11-21, one-time Jan 26, 2027) — had been **lost from the live cron registry**: the sandbox recycle that ate the GitLab PAT (2026-11-23, the known founder-side outage) also wiped every cron job created before it. Only the watchdog (created 2026-11-23 18:52, after the wipe) survived. The runner scripts, packages and arming evidence were all intact in-tree — but the schedules did not exist. "The Dec 1 gate review runs itself" was **false at the moment the step-4 report filed it**: the first automated fire would simply never have happened, and the miss would have surfaced Dec 2 — one day late, with no gate-review report for the month Phase 0 opens.

**Fix:** both jobs re-created in the live registry with the exact plan schedules and full operational payloads (run → file → commit; engine-down self-heal via `ensure-engine.sh`; RED escalation within 48h with postmortem; never hand-edit the ledger; never print tokens):

| Job | Schedule | Verified in registry |
|---|---|---|
| Monthly gate review (view 25) | `0 0 9 1 * ?` Asia/Tokyo — 1st of month, 09:00 JST | job 545835 · `next_run_time: 2026-12-01T09:00:00+09:00` read back |
| Chaos-day drill #1 (view 16) | one-time `2027-01-26 09:00:00` Asia/Tokyo | job 545834 · schedule read back |
| (watchdog, untouched) | fixed_rate 8h | job 544326 · next run today 18:52 |

### 1b. The G1 counsel handoff carried a stale audit (the second find)

The 2026-11-20 R5 audit — the input to G1 deliverable 1 (clean-room program approval) — classified a **214-file tree**. Since then the 4-step runway, the v2.4 corporate/partner work and the V6 claim lane landed: the tree is now **488 tracked files** (291 added, 4 deleted, 30 modified). Counsel kickoff is W1–2 (Dec 1–14); the bundle's own §4 commits to re-audit on change.

**Fix:** full audit refresh (`platform/ops/clean-room/audit-2026-11-24.md`), same reproducible method, delta fully classified, verdict **PASS** — with four findings, three remediated in-pass:

- **F1** `.env` **tracked since the initial commit** (content: a local SQLite path — no credential). The 11-20 audit's "no .env tracked" claim was **wrong** — `.gitignore` rules never untrack an already-tracked file and the sweep missed it. Untracked; the error is disclosed in the refresh, not papered over.
- **F2** `.zscripts/dev.pid` tracked (runtime PID churn). Untracked + `.zscripts/*.pid` ignore rule added.
- **F3** **Fan-facing trademark regression**: `layout.tsx` page metadata shipped "…past the Ticketmaster benchmark" (rendered page source + search snippets). Reworded to "…at the global standard for ticketing…" — the same remediation pattern as the 11-20 hero-copy fix. Post-fix sweep: fan-facing rendered text clean; two non-rendered source comments remain (internal class, allowed).
- **F4** Discipline note: the 13-file `public/events/art-*.png` series entered via a bare-UUID commit message — no provenance in the description as the tree policy requires. The assets are in-session AI-generated (ours), now classified and reference-verified; the rule stands for future commits.

The G1 handoff bundle now cites the 2026-11-24 refresh as the current attestation (the 11-20 baseline retained in the evidence record). Secret sweep of the expanded tree: 7 hits, all sandbox placeholders / generator templates / loadtest fixtures — zero live keys. No new dependencies since the baseline (engine-core: zero deps). Served-tree cross-reference: every `public/` file referenced. VLM classification of the newest upload: internal build-session capture.

## 2. Verification (R7)

| Check | Result |
|---|---|
| Lint | clean (`bun run lint`, zero findings) |
| Cron registry | 3 jobs live (gate review + chaos day + watchdog); `next_run_time` for the gate review read back as **2026-12-01T09:00:00+09:00** — the plan's first fire |
| Metadata fix (browser) | `meta[name=description]` contains the reworded string, "Ticketmaster" absent — verified live in the served page |
| Ticker (browser) | the new **RDY** entry renders; **R5 refreshed** entry renders; **REV "ARMED · FIRES DEC 1"** and **CD1 "ARMED · FIRES JAN 26"** render — and are now true in the registry |
| Runway panel (browser) | phase banner renders; the four W4 artifact families intact (4 × "Run pack now" + 4 × "Download latest" cards) |
| 375px | `scrollWidth == clientWidth == 375`, zero overflow |
| Page errors / console | zero errors across every phase (console clean except dev-tools info + HMR) |
| dev.log | all engine API calls 200 during the visit; no errors |
| Tracked tree after fixes | `.env` and `dev.pid` untracked (486 files + this pass's additions) |
| Screenshots | `assets/opening-readiness-ticker-2026-11-24.png` (desktop) · `assets/opening-readiness-mobile-375-2026-11-24.png` |

## 3. Honest residuals

- **The cron registry is platform-side state, not vaulted** — the same recycle class that disarmed these jobs can strike again (it also took the PAT). This pass proves the detection-to-fix pattern is cheap (list jobs → re-arm → read back `next_run_time`); the Dec 1 fire itself is the next live proof. The watchdog job's founder-authored payload does not include a registry check, so a future wipe would again be silent until manually checked — noted here as the known limitation rather than silently editing the founder's job.
- **The one-time chaos-day job fires once** — the quarterly re-arm after Jan 26 is a later founder-visible decision (stated in the job payload itself).
- **Code-comment trademark mentions remain** in two fan components — internal doc language per policy (not rendered); counsel may tighten this at G1 if desired.
- **7 unpushed commits (now 8) await the founder's PAT fix** — `export GITLAB_TOKEN=glpat-… && bash platform/ops/deploy/push-gitlab.sh` lands the whole stack as one fast-forward.

## 4. Registries updated in the same commit

`platform/ops/phase0-runway.md` (opening-readiness line + status date 2026-11-24) · clearance ticker (`src/components/ops/track-a-console.tsx`: R5 entry refreshed, new RDY entry) · `platform/ops/clean-room/g1-counsel-handoff.md` (current-audit citation) · `platform/ops/clean-room/audit-2026-11-24.md` (the refresh itself) · `.gitignore` (PID rule). `gates.json` unchanged — no gate status moved (G1 remains owner-side, now with a current input).

*Filed under R7 — the pre-Dec-1 sweep. The runway said "the Dec 1 gate review runs itself"; now it actually does.*
