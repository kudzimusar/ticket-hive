# W4 artifact machinery — one-click, evidence-filing generation on the Runway panel (Step 4 of 4)

**PHASE** | Horizon 0 — staging freeze · Phase 0 opens Tue 1 Dec 2026 (7 days out on the engine clock at filing) | **STEP 4 of 4 — CLEARED** | **NEXT:** the build lane is clear into Phase 0 (opens Dec 1). On the founder: re-deploy + the GitLab PAT push (one command lands the stacked commits) and the three pending decisions — D-AM01 (partner/API program), D-AM02 (corporate client administration), D-V6 GO (the TWA store build)

**Stage:** Step 4 of the 4-step runway (filed 2026-11-24 JST) — the final step of the sequence that unblocked, made visible, polished and now armed the runway
**Status:** CLEARED — browser-verified end to end (Run → file → Download → view) + full drill battery 17/17 rerun green post-change + API battery incl. RBAC and error paths
**Governing:** master plan W3–4 (financial baseline), W7–8 (promotion), W9–10 (credentials + recon), W13 (gate review) · Rule R7 (every run files evidence) · view 24 (the eight gates) · the standing promise from Step 2: "followup on any dated deliverable becomes *open the runway, download the pack*."

---

## 1. What was built

**The artifact generators (engine `mini-services/engine-core/src/artifacts.ts`):** four families, one
contract — gather LIVE engine data (REA ledger replay, the four invariants, three-way recon, rail
counters, order/hold/pass/gate state, the drill trail, the founder decision log, the artifact run
history — **never caller-supplied numbers**), render a dated markdown pack, FILE it under
`platform/ops/reports/` with a dated filename that never overwrites an earlier run, and append an
honest row to `artifact_runs` (schema v2.6, append-only, immune to demo reseeds like every vault).

- **A-W4 baseline export** — the financial snapshot the founder's G8 lock cites; same shape as the
  staged CLI pack (`platform/ops/baseline/`), with the live drill history + gate registry folded in.
- **A-W78 promotion checklists** — the per-rail 7-step sandbox→production sequence rendered with the
  LIVE sandbox posture each promotion starts from (hard-stop preconditions, rollback, the Feb 1/5
  order of execution).
- **A-W910 credential handoff + recon dry run** — the two-channel secrets protocol (6 signed steps,
  aliases never values) + the 4-fixture-day recon plan (clean / planted-discrepancy / webhook-storm /
  slow-money), with the live dedup + forged-rejection counters as the reference posture.
- **A-W13 master gate pack** — the eight-gate roll-up assembled live from `gates.json`, the drill
  trail, the ledger, recon, the founder decision log and the artifact run history. Green only when
  every drill's latest verdict is PASS — and it names every red by drill id.

**The Run/Download cards (Runway panel, `src/components/ops/runway-panel.tsx`):** the four families
are now one-click actions — **Run pack now** (admin) fires the generator and the card updates in
place (verdict chip, run id, count, trigger, summary); **Download latest** pulls the newest filed
pack as .md; **view the filed pack** opens it in the in-app evidence viewer; the staged source of
each family stays linked. A RED pack is surfaced RED (destructive chip + summary) — the same
discipline as the staged CLI script: a RED baseline cannot pass silently.

**The API surface:** `POST /api/runway/artifacts/:id/run` (admin) · `GET
/api/runway/artifacts/:id/latest` (staff) · `/api/runway` now merges the run history per family
(latest verdict + count). Triggers are recorded per run — the Dec 22–28 lock run will carry
`trigger: "W4 baseline lock"`.

## 2. What this changes

- **Functionality:** every dated owner-side deliverable on the 13-week calendar now has a one-click,
  evidence-filing generation path. The W4 lock (Dec 22–28) is a button; the Feb countersignature
  checklists are a button; the gate-review roll-up is a button.
- **Governance:** the run log is append-only and vaulted — the history of what was generated, when,
  by whom and what it said is preserved across demo reseeds, exactly like `drill_runs` and
  `recon_runs` before it.
- **UI:** no new tab; the Runway panel's four family cards became active surfaces. Everything else
  unchanged.

## 3. Verification (browser + API + drill battery, R7)

| Check | Result |
|---|---|
| Lint | clean (`bun run lint`, zero findings) |
| Engine | cold restart via `ensure-engine.sh restart` (the required pre-drill); health OK; schema v2.6 migration live at boot |
| **Full battery** | **17/17 PASS post-change** — D1 run_f4df93f272be · D2 run_eb3def2331b8 · D3 run_0c6bb601bce4 · D4 run_31b3a856275 · CD1 run_697696b5ba62 · FD1 run_b7f8c9bea0c4 · S6 run_e11733bea70c · S7 run_6cc56c91ce08 · S8 run_942f5b36b78b · GA1 run_bc0bab3dfe3e · P2W1 run_59c417fb9db1 · P2R1 run_70798da3bc95 · P2KE1 run_854934a94651 · P2NG1 run_986adf520da9 · P2GH1 run_8d78a3ece015 · P2G1 run_dee36f77e256 · P2C1 run_88540a07ad8a |
| API — the four families | A-W4 · A-W78 · A-W910 **GREEN** (invariants ALL PASS, recon clean); A-W13 honestly **RED first** ("no drill runs in the current engine boot — run the battery"), then **GREEN after the 17/17 battery** ("17 drills latest PASS") — the RED→GREEN proof of the honest-verdict contract |
| API — error paths | unknown family → 404 UNKNOWN_ARTIFACT · fan POST run → **403** (RBAC) · staff GET latest → 200 |
| Same-day re-runs | never overwrite: `baseline-snapshot-2026-11-24-094831.md` then `-100910.md` (timestamp suffix) |
| **Browser golden path** | Track A → Runway panel → the four cards render (Run + Download + view-the-filed-pack + source links) → **click "Run pack now" (A-W4)** → card updates to "2 runs on record" with the new GREEN chip + run id → the pack is FILED (`baseline-snapshot-2026-11-24-100910.md`, trigger "runway panel one-click") → **Download latest** fires `GET …/A-W4/latest` 200 → **view the filed pack** opens the full markdown in the evidence viewer (ledger balances, invariants, rail table with recon matches, 17-drill history all PASS, verdict GREEN) |
| Reseed vault immunity | `POST /api/admin/reseed` → drill vault + artifact vault + decision log all preserved (counts unchanged) |
| 375px | scrollWidth == clientWidth == 375 (zero overflow); screenshot filed |
| Console/page errors | zero across every phase |

**Honest finds, fixed in-pass (all three were pre-existing, exposed by this step's battery prep):**

1. **Engine boot crashed on a wiped `data/`** — the sandbox recycle removes the ignored runtime dir;
   SQLite `{create:true}` does not create parent directories, so every boot after a recycle died
   with SQLITE_CANTOPEN until the dir was hand-made. Fixed: `db.ts` recreates `data/` at boot
   (no-op when present).
2. **`reseed` FK-crashed after any corporate-console usage** — the schema v2.4 tables
   (`corporate_orders`, `client_notes`, `clients`, `partner_key_calls`, `partner_keys`,
   `webhook_deliveries`, `webhook_subscriptions`, `webhook_sink_log`) were never added to the seed
   reset; with 4 corporate orders on the books, `DELETE FROM orders` threw
   SQLITE_CONSTRAINT_FOREIGNKEY and the reseed 500'd forever. Fixed: the v2.4 block now leads the
   reset (children first), same as the v2.2 lesson. Corporate demo content re-lands at the next
   engine boot (the demo book seeds at module load).
3. **P2W1 crashed post-reseed on a missing wall row** — `channels.ts` creates the `whatsapp`
   rails_state wall row at module load, but the reset wipes rails_state and a hot reload does not
   re-run module init: every `bumpWall()` UPDATE no-oped and the drill's counter read crashed on
   `null`. Fixed: the reset recreates the wall row (counters honestly restart at 0 on a reseed —
   the drill re-proves them).

Also observed, not a defect: a long-lived `bun --hot` engine can serve routes with a stale 1s job
loop after many hot reloads (the TTL sweep silently dies — documented in `ensure-engine.sh`); the
cold restart before the battery is the standing cure and was applied.

## 4. Honest residuals

- **The artifact runs live in the engine DB (ephemeral by design)** — the DB wipes on recycle, but
  every run FILES its pack into the repo tree before recording itself, so the durable evidence is
  the filed pack + this report; a fresh engine starts at 0 runs until the next one-click run.
- **A-W13's GREEN depends on the drill trail** — on a fresh boot it honestly files RED until the
  battery runs (proven live this session); the Dec 1 gate review's monthly rerun keeps the trail
  warm.
- **The lock itself is a founder decision** — this machinery produces the data the G8 lock cites
  (Dec 22–28, trigger "W4 baseline lock"); it does not and must not lock anything itself.
- Gate statuses in the packs remain owner-side truths read from `gates.json` — the packs are the
  evidence, not the decision.

## 5. Evidence

- In-commit filed packs from this session's runs: `baseline-snapshot-2026-11-24-{094831,100910}.md`
  (the second is the browser-clicked run), `promotion-checklist-2026-11-24-094839.md`,
  `credential-recon-pack-2026-11-24-094839.md`,
  `master-gate-pack-2026-11-24-{094839,094846,095031,100827}.md` (the RED→GREEN trail).
- Screenshots: `assets/w4-artifacts-panel-2026-11-24.png` (desktop — the four Run/Download cards),
  `assets/w4-artifacts-mobile-375-2026-11-24.png` (375px).
- Registries updated in the same commit: `phase0-runway.md` (Step 4 line — the 4-step runway
  complete), engine `runway.ts` (S4 done, artifacts "one-click live", `/api/runway` run-history
  merge), schema v2.6 (`artifact_runs`). `gates.json` unchanged (no gate status moved).

*Step 4 of 4 — filed under R7. The build-side runway is complete: unblocked (S1), visible (S2),
polished (S3), armed (S4). Phase 0 opens Dec 1, 2026.*
