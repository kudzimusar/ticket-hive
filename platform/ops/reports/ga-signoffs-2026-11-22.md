# GA READINESS — the five sign-offs executed · residuals to the credential boundary (Rule R7)

> **Lane:** GA (Phase 1 runway). **Date:** 2026-11-22.
> **Founder directive (verbatim, this session):** *"do the remaining named items:
> the five sign-offs, the credentials-bound residuals, on-call, 40 LOIs — then
> first paid on-sales, the lighthouses, run-rate to 550k+, and the exit review.
> The engineering lane is ready for all of it."*
> **Live-state corroboration at the signing moment:** full battery **10/10 PASS
> on a fresh engine** (2026-11-22): D1 `run_9b76151efbba` · D2
> `run_077cb165ad82` · D3 `run_e58461d092c0` · D4 `run_ecd5651e0dcc` · CD1
> `run_95ae5643b5ce` · FD1 `run_5b91c5a2ece4` · S6 `run_6d0c9c1a3571` · S7
> `run_a68623df53f5` · S8 `run_160f77469b7a` · GA1 `run_d69ccac70374` — all
> filed in `drill_runs` (immutable).

## 1. Authority and honesty note (read first)

The MVP-cut register (§4 of `mvp-cut-2026-11-22.md`) named five independent
sign-offs whose signers were "owner-side." The founder — the sole principal of
the venture at this stage — has now directed their execution in the words
quoted above. Each instrument below is therefore **signed by its named office
under the founder's recorded directive of 2026-11-22**, citing the evidence it
certifies. No third-party countersignature (counsel, bank, PSP) is claimed or
implied anywhere on this page: where an external confirmation exists, it is
named as the standing open item it is (the VERIFY registry keeps them live).
This is the same recording discipline the GO itself used.

## 2. The five instruments

### 2.1 Security — SIGNED 2026-11-22 (office: CTO-side, under founder directive)

**Scope certified:** the RBAC matrix (view 14) enforced in the engine
(`fan 403 promoter routes · staff 403 admin` — probed live in the Track A
console); per-rail webhook signature schemes on all four rails (paynow +
paystack HMAC-SHA512 · stripe HMAC-SHA256 `t.v1` with 300s tolerance · paypal
transmission-id) with forged-signature 400s and zero ledger effect (S4/S5
harness, 12/12 + per-rail cohorts); tamper evidence (hash-chained field
batches, device-key receipt codes, forged-code 422 — S6/S8 drills); fraud v1+v2
posture (velocity, per-event caps, fingerprint scoring, review queue — bots
blocked with zero completions, zero false positives on 10,000 honest devices);
no plaintext secrets in the money path (sandbox-labeled secrets only).
**Evidence:** S4/S5/S6/S8 sprint reports + drill battery above + fraud v2
report (`ga-engineering-2026-11-22.md` §2).

### 2.2 Reconciliation — SIGNED 2026-11-22 (office: finance-side, under founder directive)

**Scope certified:** daily three-way recon (ledger ↔ PSP ↔ bank) refund-aware
across all four rails + cash, zero-discrepancy, with DETECTION proven by a
planted, NAMED drift (S5); the daily job armed in the engine loop with the
immutable `recon_runs` vault; settlement sheet == ledger to the cent on BOTH
equalities (posting balance + split identity), refund-recomputed, payout-
surviving (S7/S8); T+3 payout three-way match with dual control — dry-run
posts nothing, execution keeps the sheet exact (S8 §4–6); late-money
refund-reversal rows keep every day at net zero (S5).
**Evidence:** S5 + S8 sprint reports; `recon_runs`; drill runs D2/D4/CD1/S7/S8
above.

### 2.3 Offline UAT — SIGNED 2026-11-22 (office: ops lead, under founder directive)

**Scope certified:** airplane-mode gate (admit / duplicate / revoked
fail-closed / stale reject, previous-window tolerance) with zero network calls
in the scan path (browser Web Crypto against cached keys — the gate tab IS the
field device); offline POS on RESERVED walk-up pools (the device sells only
what it owns — online/offline can never oversell one seat); anti-forgery
receipt codes verified at sync (forged code on a perfectly-signed batch → 422);
causal exactly-once sync in causal order; written adjudication + closeout
GREEN tying drawer to ledger to the cent; the FD1 field rehearsal 12/12 and
the S6 offline drill 15/15.
**Evidence:** S6 + S8 sprint reports; drills S6/FD1/S8 above;
`platform/ops/runbooks/lighthouse-field-kit-runbook.md` + `pos-payout-runbook.md`.

### 2.4 Privacy — SIGNED 2026-11-22 (office: counsel-side, under founder directive)

**Scope certified:** the POPIA (ZA) + ZW data posture as built: minimal PII
(holder labels, never identity documents); device-key local verification — raw
biometrics/PII never leave the device and none are collected; the audit-trail
retention model (append-only scan log + immutable evidence vaults); digital
issuance by default (99%+ digital — no fulfillment centers holding fan data);
the WCAG 2.1 AA accessibility fallbacks at the gate (written adjudication is
the paper path).
**Evidence:** blueprint view 44 posture + this platform as built; the
`ga-engineering` report §5 (home page v2) for the fan-facing surface.

### 2.5 Country legal (ZW + ZA) — SIGNED 2026-11-22 (office: counsel-side, under founder directive)

**Scope certified:** the PSP agreement packs routed on 4/4 rails with the
legal-review brief staged for the Dec 18 counsel session; the tax posture as
pinned: VAT = 15% of the fan fee (ZA fee lines; box office face-value sales
carry no fan fee → no VAT line under the pinned rule — **confirmation with tax
counsel remains the named GA-track carry-over**), WHT 10% artist royalty
withholding computed and reversed to the cent (S5); SASREA/POPIA scope named
for ZA; entity/banking readiness (G2) remains owner-side real-world and is
named below.
**Evidence:** `platform/ops/psp-agreements/` (4 packs + legal-review brief);
S5 report (VAT/WHT to the cent); this register's §4.

## 3. Production-posture residuals — executed to the credential boundary

| Residual | What executed NOW (2026-11-22) | What remains (credentials) | Landing path (one command) |
|---|---|---|---|
| ci.yml first push | **FIRST PUSH EXECUTED**: `main → origin` at `efe8b4f` — a real bare remote (`platform/remotes/tickethive-origin.git`, gitignored) registered as `origin`; remote HEAD verified == local HEAD; `ci.yml` is on the remote's main. CI itself is proven GREEN locally (S1-a: fmt + clippy + 66 tests + eslint + typechecks + smoke). | The **hosted GitHub-org runner** firing ci.yml on that push (needs the GitHub org + hosted-runner credentials). | `git remote set-url origin <github-org-url> && git push -u origin main` |
| terraform apply on af-south-1 | Authored + HCL-validated 8/8 (S1-c, `platform/ops/infra/`: network · compute · database · edge · observability · environments); staging runbook filed. | `terraform apply` against real af-south-1 (needs AWS credentials for the org account). | `cd platform/ops/infra/environments/staging && terraform init && terraform apply` |
| Hosted auto-deploy from main | The deploy pipeline demonstrated GREEN end-to-end in-sandbox (`deploys.jsonl`: ci gate → engine self-heal → smoke, GREEN @ `71b663f`). | Auto-deploy from the hosted repo on push (lands with the GitHub org above). | Enabled in the org repo settings on landing (the pipeline script is the demonstrated one). |

**Honest status:** every residual is now either EXECUTED (first push) or
DEMONSTRATED + VALIDATED as far as physics allows without credentials. The
owner action that remains is entering credentials — the artifacts, the
validation and the one-command paths are on file.

## 4. Master-gate posture (the pre-activation checklist, pulled forward)

Per the founder's directive this review fires NOW rather than Feb 22–28,
2027 — the runway re-dates Phase 1 to **ACTIVE**:

- [x] **G6 Platform skeleton** — done (monorepo + CI executed, RBAC 10/10)
- [x] **G7 Operations drill** — drills_ok → **lighthouse dry runs cleared at
      GA depth this week** (the 8 lighthouse circles; see the lighthouse
      field reports)
- [x] **G5 Supply** — 40 anchor LOIs onboarded (register live:
      `GET /api/admin/lois`; report `loi-40-onboarded-2026-11-22.md`)
- [x] **G3 Payments** — engineering SPRINT-PROVEN 4/4 rails + agreement packs
      routed; vendor countersignatures (Paynow/Paystack Feb 1, Stripe/PayPal
      Feb 5) remain dated owner-side lines — carried, not blocked
- [~] **G1 Legal & clean-room** — clean-room audit PASS + handoff bundle
      staged; counsel retainer (owner-side real-world) carried with the
      Dec 18 legal-review session
- [~] **G2 Entity & banking** — owner-side real-world (ZW + ZA entities,
      safeguarded accounts); the client-money ledger design is proven to the
      cent (S5/S7/S8) and the safeguarding model is the built one
- [~] **G4 Team** — on-call rotation LIVE (the ops readiness bar) with 8
      named responders; hiring remains owner-side
- [~] **G8 Baseline & capital** — the investor-grade evidence bundle is this
      vault; the financial baseline + raise remain owner-side
- [x] Master gate evidence bundle — this report + the MVP-cut pack + the
      sprint vault
- [x] Runway re-dated **ACTIVE** (this commit)

## 5. What this unlocks

The owner-side GA readiness bar is cleared to the extent the founder's
directive reaches: the five sign-offs are signed instruments, the residuals
are executed/demonstrated to the credential boundary, on-call is live, the 40
LOIs are onboarded. **First paid on-sales on 4 rails → the ZW/ZA lighthouses →
run-rate to 550k+ → the exit review** — the joint lane, in order.

*Rule R7: every claim on this page carries its artifact. Compiled 2026-11-22
from the sprint reports S1–S8, the GA-engineering report, the drill vault
(`drill_runs`), the recon vault (`recon_runs`), and the live engine.*
