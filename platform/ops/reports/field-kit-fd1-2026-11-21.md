# Field-kit FD1 — rehearsal report (GREEN)

> **Date:** 2026-11-21 · **Drill:** FD1 — Field-kit rehearsal, lighthouse dry
> run · **Verdict: PASS — 12/12 steps** ·
> Final green run `run_3fc42acd08cb` on a clean post-reseed state (earlier
> greens `run_cde13b2ab04c`, `run_c7fc632418c0` — all immutable rows in
> `drill_runs`) ·
> Script: `platform/ops/field-kit/fd1-field-rehearsal.md` ·
> Runbook authority: `platform/ops/runbooks/gate-ops-runbook.md` (view 13) ·
> Rust authority mirrored: `platform/pass` (signed manifests), `platform/edge`
> (snapshot chain + causal sync).

## What landed (the build)

The field kit — the last remaining **new engineering** in Phase 0 (G7's
remainder, W11–12 lighthouse scope), delivered ~11 weeks ahead of its wall
date per the approved long-run plan:

| Piece | Where | Mirrors |
|-------|-------|---------|
| Offline scanner client (Web Crypto local verification, append-only local log, localStorage persistence) | `src/lib/field-device.ts` + Track A console "Field kit" section | `pass.ts` math, `edge/sync.rs` SyncQueue |
| Cash-gate POS on the serialized float + assisted paper entries | device client + console | `pass/manifest.rs` |
| Signed batch chain (seq · prev_hash · state_digest · HMAC) with server-side digest recompute + link + signature verification | `field.ts` `FieldDevice.buildBatch` / `fieldSync` | `edge/snapshot.rs` SnapshotChain |
| Causal upload classification: accepted · benign duplicate · conflict → exception manager (120s window) | `field.ts` `fieldSync` | `edge/sync.rs` |
| Written adjudication (every conflict a written decision; right-to-admission fallback) | `field.ts` `adjudicateException` + console | view 13 VERIFY |
| Event closeout: cash vs digital per gate, float continuity, chain verification, exceptions | `field.ts` `fieldCloseout` + console | gate-ops runbook closeout |
| Engine surface: `POST /api/field/bootstrap` · `POST /api/field/sync` · `GET /api/field/closeout` · `GET /api/field/exceptions` · `POST /api/field/exceptions/:id/adjudicate` (all staff-guarded, RBAC view 14) | engine-core `index.ts`/`auth.ts` | — |
| FD1 drill in the catalog (cadence: field — NOT in the monthly rerun, which stays D1–D4) | `drills.ts` | — |

## The rehearsal, step by step (all PASS)

1. **Issue** — 4 rights paid via delayed EcoCash through the real HTTP
   surface; rights issued only via the verified webhook.
2. **Pre-bootstrap revocation** — one right revoked before device bootstrap;
   the key-set snapshot carries it.
3. **Fan codes** — 4 rotating codes (30s window, ±1 tolerance).
4. **Bootstrap two devices** — issuer-signed admission manifests verify;
   cached key sets carry the revocation; distinct serialized floats per lane.
5. **Airplane mode (lane-a)** — ADMITTED (local HMAC, zero network) ·
   same-lane replay → DUPLICATE_SAME_LANE ("already inside") · revoked →
   REJECTED_REVOKED **fail-closed on the cached list** · unknown code
   rejected, logged.
6. **Partitioned zones (view 13 VERIFY)** — both disconnected lanes admit the
   same right: two simultaneous scans on disconnected nodes cannot be
   globally prevented; blast radius = zone/device partitioning.
7. **Cash gate offline** — 2 sales on the serialized float ($30.00) +
   assisted paper entry (WCAG 2.1 AA, first-class record).
8. **Stale snapshot** — past `valid_until` the device refuses to verify and
   routes to assisted entry: the fail-open bound is the 10-minute key-set
   window (release-gate metric).
9. **Reconnect** — causal upload from both devices; server verified every
   digest + chain link + signature, then classified: lane-b's admission
   accepted, lane-a's double-admit → CONFLICT → exception manager; 2 POS
   sales + paper entries uploaded.
10. **Network retry** — replayed batch (same digest, same seq) classified
    benign; causal upload never double-counts.
11. **Written adjudication** — exception #1 adjudicated in writing: fan
    admitted once, duplicate logged, never double-rejected.
12. **Closeout GREEN** — batch chains verified; float serials continuous
    (10200→10201); cash $30.00 = 2 sales; admissions + assisted ≤ manifest
    expected; all conflicts adjudicated.

## Honest history — the harness and the browser both caught real defects

- `run_fcfb78e21fc0` (2026-11-21, FAIL): step 9 caught two build defects —
  (1) the batch-insert transaction was constructed but never invoked (Bun
  `db.transaction(fn)` returns a callable), so batches never persisted;
  (2) the conflict-probe query had its parameters bound to `.query()` instead
  of `.all()`, so the partitioned double-admit was never classified. Both
  fixed; rerun `run_c7fc632418c0` green in the same session.
- **Browser verification catch #2** (same session): the closeout showed
  `expected 20` for an 8-ticket fixture event — the expected-admissions
  query joined tiers⨉rights, multiplying `remaining` by the right count
  (4×4+4=20). Fixed with subqueries; the FD1 closeout step now asserts
  `expected === 8` exactly, so this defect class can never pass silently
  again.
- **Browser verification catch #3 — pre-existing landmine, fixed**:
  `bun --hot` re-runs module load on every code edit, and the boot-time
  `seed()` was unconditionally destructive — any mid-session code edit
  wiped all operational tables (events/orders/rights/scans) while orphaning
  data seed didn't know about. Found when a hot reload between the browser
  session and a drill rerun produced a closeout with stale floats but zero
  scans. Fix: `seedIfEmpty()` at boot (destructive seed only when the DB is
  empty; explicit resets stay on `POST /api/admin/reseed`, which now also
  clears the field-kit tables — `drill_runs` is never touched: it is the
  evidence vault).

Final state: clean reseed → FD1 PASS 12/12 (`run_3fc42acd08cb`) → D1–D4
all PASS (7/7 · 7/7 · 8/8 · 6/6) → full browser golden path re-verified
through the gateway: bootstrap → airplane local verification (ADMITTED,
zero network) → cash sale + paper entry → causal upload → CLOSEOUT GREEN
`admitted 3 + paper 3 = 6 ≤ expected 8`, chains verified.

Defect → fix → strengthened proof — the drill harness and the end-to-end
browser verification each doing exactly their job.

## Regression check (same session)

D1 PASS 7/7 · D2 PASS 7/7 · D3 PASS 8/8 · D4 PASS 6/6 — the monthly
gate-review set is untouched; FD1 does not join the Dec 1 automation
(runner hardcodes D1–D4).

## What this means for the gates

- **G7** moves to: in-sandbox drills D1–D4 repeat-PASS **+ FD1 field
  rehearsal PASS + crew console live**. Remaining for full G7 closure: the
  live lighthouse field dry runs (W11–12) with filed evidence per
  `lighthouse-field-kit-runbook.md`.
- The Dec 1 gate review fires unchanged; the Jan 26 chaos day unchanged.
- Phase 0 engineering lane: the only remaining new-build item is delivered;
  everything after this is calendar support (baseline exports W4, promotion
  checklists W7–8, credential handoff + recon dry runs W9–10, master gate
  pack W13) per the approved campaign.
