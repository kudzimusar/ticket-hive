# Runway visibility panel — the phase/next-steps surface (Step 2 of 4)

**Stage:** Step 2 of the 4-step runway (filed 2026-11-23; sibling evidence: `verify-tree-2026-11-25.md`)
**Status:** CLEARED — browser-verified end to end
**The founder's word this answers:** *"Its difficult for me to approve or reject if i a not seeing the direction. You r reports are not clear what is coming next and what phase we are. Followup is difficult."*

---

## 1. What was built

**Engine (queryable, not just rendered):**
- `GET /api/runway` (staff+): the runway registry — phase (horizon, Phase 0 opens Dec 1
  2026 with a live day countdown, S1 Mar 1 2027, entry rule, cadence, build-lane state),
  the build-side 4-step sequence, the eight gates (view 24), the 13-week owner-side
  calendar with computed `done / current / up_next / upcoming` states, the four artifact
  families, the armed automation, and the pending founder decisions merged with the
  recorded decision log.
- `POST /api/runway/decisions` (admin): records `APPROVED / REJECTED / DEFERRED` + an
  optional note into the append-only `runway_decisions` table (schema v2.5). Latest
  entry per decision = the answer of record; revision history kept. Validation: unknown
  decision 404, bad choice 422, choice-not-offered 422.
- The registry itself is code (`runway.ts`) mirroring `platform/ops/phase0-runway.md`,
  updated in the same commit when the runway moves — the same discipline as the
  clearance ticker (R7).

**Frontend (`src/components/ops/runway-panel.tsx`, mounted at the TOP of the Track A console):**
- The phase banner: horizon + live countdown ("Phase 0 opens Tue, 1 Dec 2026 — 8 days
  out"), the build-lane line, the S1 entry rule, the cadence — and the **standing report
  format box** (PHASE / STEP / NEXT / ON YOU), which is the format every report now
  opens with.
- The 4-step strip (S1 done · S2 this surface · S3 next · S4 planned), each with its
  evidence link.
- The decisions card: question, what else it decides, a "test first" hint pointing at
  the live preview surfaces, evidence links (both amendment docs + their reports), an
  optional note field, record buttons (D-V6 correctly offers GO / Defer), and the
  recorded stamp (choice, who, when, revision #, note).
- The 13-week calendar with UP NEXT / CURRENT highlighting + the armed automation
  (gate review Dec 1, chaos day Jan 26) with arming evidence links.
- The four dated artifact families (W4 · W7–8 · W9–10 · W13) with status, window,
  next action and evidence link.

## 2. What this changes

- **UI:** the Track A console opens with the runway — the first screen answers "what
  phase are we, what's next, what's on me." No other tab changed.
- **Functionality:** the runway is now queryable via API and the decision log is real
  (append-only, DB-backed, RBAC-gated).
- **Usability:** approve/reject becomes a 2-minute flow — read the question, open the
  evidence in-app, test in the preview, record. Followup on any dated deliverable =
  open the runway.

## 3. Verification (browser + API, R7)

| Check | Result |
|---|---|
| `GET /api/runway` staff token | 200 — full registry served |
| `GET /api/runway` fan token | 403 (RBAC matrix holds) |
| `POST /api/runway/decisions` admin | 201 — decision + recorded stamp |
| POST bad choice | 422 |
| POST unknown decision | 404 |
| Live countdown | "8 days out" (Nov 23 → Dec 1) — matches the runway math |
| Week states | W1–2 = UP NEXT (pre-Dec 1); W3–4…W13 upcoming |
| UI record flow (browser) | note + Approve → "RECORDED — APPROVED by Thandi (Admin) · Mon, 23 Nov 2026 · revision #1"; pending count 3 → 2; note rendered in the stamp |
| Evidence dialog | Amendment 01 document opens in-app, full text rendered |
| 375px | zero horizontal overflow (scrollWidth 375 == clientWidth 375) |
| Browser console errors | zero |
| Lint | clean |
| Engine | clean restart via `ensure-engine.sh`; schema v2.5 migrated (log line present) |

**Honesty note:** the verification decisions were **removed after capture** — the
decision log is the founder's, not ours. The panel returns to 3 of 3 pending (verified
post-clean via API: 0 rows in `runway_decisions`).

## 4. Honest residuals

- The gates table is served by the API but deliberately NOT re-rendered in the panel —
  the console's own "Master acceptance gates" card (view 24) owns that surface; no
  duplication.
- The mirror is still behind local main (Step 1's finding): this commit lands on GitLab
  with the founder's one-command PAT push.
- The decision log records the admin persona acting on the founder's word — true
  multi-persona founder identity is the P2 auth work, named in amendment 02 §6.

## 5. Evidence

- Screenshots: `assets/runway-panel-2026-11-25.png` (full console),
  `assets/runway-panel-decision-recorded-2026-11-25.png` (the recorded stamp),
  `assets/runway-panel-mobile-375-2026-11-25.png` (mobile).
- Registries updated in the same commit: clearance ticker (`RWY` entry),
  `phase0-runway.md` Horizon 0 checkbox, engine schema v2.5.

*Step 2 of 4 — filed under R7. Next: Step 3, the V6 lane (conversational code-entry
polish + wallet-pass web-first landing).*
