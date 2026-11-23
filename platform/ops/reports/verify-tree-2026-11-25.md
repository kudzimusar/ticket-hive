# Tree re-verification — deploy-ready evidence at HEAD 79845e2

**Stage:** Step 1 of the 4-step runway (the founder unblock round)
**Date:** 2026-11-23 12:54 UTC (filed in the 11-25 lineage to match its sibling assets)
**Status:** CLEARED — fresh end-to-end verification at current HEAD
**Why this exists:** the founder's re-deploy decision (the external deployment URL still
serves the platform-side deploy failure) needs **current**, not historical, evidence that
the tree is healthy. This is that evidence, per R7.

---

## 1. Verification at HEAD `79845e2` (v2.4 corporate AR depth)

| Check | Result |
|---|---|
| Lint (`bun run lint`) | clean — zero findings |
| Dev server | live, GET / 200, no restart needed |
| Home, Light theme (business default) | white body, **zero horizontal overflow** (scrollWidth 1280 == clientWidth 1280), hero aligned |
| Nav | all 9 destinations live: Discover · My passes · Channels · Resale · Gate ops · Promoter · Clients · APIs · Track A |
| Clients console (Amendment 02 surface) | renders the v2.4 AR posture: KPI strip (4 clients · 2 open invoices · $21,761.30 outstanding · $849.14 overdue · $759.87 settled · 50% settlement rate), command bar (Refresh / Export AR ledger / New client / New corporate invoice), honest real-vs-simulated disclosure, Amendment 02 reference |
| APIs console (Amendment 01 surface) | renders: status page "All systems operational", 1s-jobs heartbeat alive, public status endpoint named, Amendment 01 reference |
| Engine endpoints during the sweep | all 200: clients, clients/orders, clients/metrics, events, partners/status, partners/keys, partners/webhooks/subscriptions, partners/webhooks/deliveries |
| Browser console errors | zero |

Screenshots: `assets/verify-clients-console-2026-11-25.png`,
`assets/verify-apis-console-2026-11-25.png`.

## 2. Mirror + CI state (honest)

- GitLab CI: **8/8 pipelines green** on main (latest: pipeline 8 @ `6604b1f`).
- **Local main is 1 commit AHEAD of the mirror:** `79845e2` (v2.4 corporate AR depth)
  never pushed — the autopush hook logged `SKIPPED (no token file)` at commit time
  (12:38:43Z); the PAT file is absent in this restarted session. One owner-side command
  lands it (together with this report's commit):

  ```bash
  export GITLAB_TOKEN=glpat-… && git push gitlab main
  ```

  (or `bash platform/ops/deploy/push-gitlab.sh`) — exactly the documented §5 pattern
  from `gitlab-mirror-2026-11-25.md`.

## 3. What this clears

- The generation-page **re-deploy can be re-triggered against this tree** with current
  evidence: compile clean, runtime clean, zero console errors, both amendment surfaces
  rendering live.
- If the deploy fails again on this evidence, the failure is platform-side (the snapshot
  pipeline), not the code — escalate with this report.

## 4. Position in the runway

- Phase: **Horizon 0 — staging freeze**; Phase 0 opens **Dec 1, 2026**; Sprint S1 parked
  until the eight gates pass or carry waivers.
- This is **Step 1 of 4** (unblock round). Steps 2–4, in order:
  **2** Runway visibility panel (phase banner, W-calendar, pending decisions, artifact
  status — in the Track A console, so "what phase are we / what's next" is answered from
  the UI); **3** V6 lane (conversational code-entry polish + wallet-pass web-first
  landing); **4** W4 baseline execution + artifact family machinery wired to the Runway
  panel (W4 / W7–8 / W9–10 / W13).

*Step 1 of 4 — filed under R7.*
