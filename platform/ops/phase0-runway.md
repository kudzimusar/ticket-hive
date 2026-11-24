# Phase 0 runway — the working plan from today to Sprint S1

> Status date: **2026-11-24** (7 days before Phase 0 opens)
> Governing sources: master plan (25 views, execution baseline) + Venture Blueprint (51 views) + Rules R1–R6.
> Change authority: founder sign-off only (view 25 COMMAND).
> This file is the live checklist; the master plan remains the source of truth.

## Where we stand — verified 2026-11-20

| Gate | Name | Status | Evidence |
|------|------|--------|----------|
| G1 | Legal & clean-room | scheduled (Week 6) | owner-side: counsel — repo hygiene audit PASS in hand (`ops/clean-room/`) |
| G2 | Entity & banking | scheduled (Week 10) | owner-side: COO |
| G3 | Payments | **partially staged** | engineering done + drill-verified; 4 agreement packs drafted & routed (`psp-agreements/`); countersignature vendor-side |
| G4 | Team | scheduled (Week 12) | owner-side: founder |
| G5 | Supply (40 LOIs) | scheduled (Week 12) | owner-side: COO |
| G6 | Platform skeleton | **DONE for Phase 0** | monorepo + CI executed live (fmt/clippy clean, 66/66), schema v1, RBAC 10/10, dev env live |
| G7 | Operations drill | **DRILLS + FIELD KIT PASS** | D1–D4 green repeatedly; harness hardened 2026-11-20; **field kit BUILT + FD1 rehearsal PASS 12/12 (2026-11-21)** — offline scanner, cash POS on serialized float, signed-manifest chain, causal upload, written adjudication, closeout GREEN; live lighthouse dry runs pending (W11–12) |
| G8 | Baseline & capital | scheduled (Week 12) | owner-side: founder |

## Horizon 0 — staging freeze (now → Dec 1, 2026) · engineering lane

- [x] Track A skeleton complete + browser-verified end-to-end (2026-11-20)
- [x] Rust CI executed live on the sandbox toolchain (2026-11-20)
- [x] G7 drill harness hardened; D1–D4 green (2026-11-20)
- [x] G3 agreement packs drafted + routed (2026-11-20)
- [x] This runway plan filed (2026-11-20)
- [x] Clean-room repo hygiene pass (R5) — **PASS 2026-11-20**: no third-party proprietary code/assets in-tree; 4 findings, all remediated same-day; report at `ops/clean-room/audit-2026-11-20.md` (counsel kickoff input). Dated plan filed: `ops/phase0-plan.md`
- [x] Monthly gate-review cadence **armed** (2026-11-20): runner `ops/gate-review/run-gate-review.ts` (D1–D4 rerun + invariants + three-way recon + red-indicator escalation, view 25) · self-heal `ensure-engine.sh` · gate registry `gates.json` · schedule: 1st of month, 09:00 JST, first fire **Dec 1, 2026** · arming verification run **GREEN** — D1–D4 PASS, invariants + recon clean (`ops/reports/gate-review-2026-11-21.md`) · **re-verified at schema v2.8 depth 2026-11-24** (pre-fire verification run GREEN — the 11-21 arming predates the v2.7 seat-conservation red check + the v2.8 wallet tables: `ops/reports/gate-review-2026-11-24.md`)
- [x] Chaos-day drill #1 **packaged & armed** (2026-11-21): scenario cards CX-1…CX-7 drawn from the three runbooks + CD1 compounded capstone executable (drill catalog) + runner `ops/chaos/run-chaos-day.ts` · package `ops/chaos/chaos-day-1-2027-01-26.md` · quarterly (view 16), first run **Jan 26, 2027** — one-time automation scheduled 09:00 JST · arming verification run **GREEN** (`ops/reports/chaos-day-1-2026-11-21.md`) · **re-verified at v2.8 depth 2026-11-24** (pre-fire run GREEN incl. the CD1 compounded capstone: `ops/reports/chaos-day-1-2026-11-24.md`)
- [x] **G1 counsel handoff bundle staged** (2026-11-21): cover brief `ops/clean-room/g1-counsel-handoff.md` + draft **teardown target matrix** `ops/clean-room/teardown-target-matrix.md` (studied floor vs. re-expression map, prohibited classes, Pass FTO review item, sign-off block) — counsel kickoff is a working session, not a document request
- [x] **Clearance ticker live** (2026-11-21): Track A console opens with a proof-carrying stage ticker (Rule R7) — every cleared stage links to its filed evidence, viewable in-app via the evidence API (`/api/ops/evidence`)
- [x] **Rule R7 added + project skill** (2026-11-21, founder directive): the Venture Blueprint (51 views) + Phase 0 Master Plan (25 views) + Ticketmaster teardown re-expression are the guide AND the minimum; no generalization; proof-or-it-didn't-happen. Skill: `skills/tickethive-plan-floor/SKILL.md`
- [x] **Pass FTO tech brief staged** (2026-11-21): `ops/clean-room/pass-fto-tech-brief.md` — the rotating-code construction documented for counsel from `pass/` source (exact math, claim-chart distinctions, WCAG contingency, source map); feeds G1 deliverable 3 (FTO memo, W5–6)
- [x] **PSP legal-review brief staged** (2026-11-21): `ops/psp-agreements/legal-review-brief-2026-12-18.md` — one-session review brief for the Dec 18 counsel review: four packs at a glance, per-pack + cross-cutting checklists, calendar it protects, amendment protocol
- [x] **FIELD KIT BUILT + FD1 REHEARSAL PASS** (2026-11-21, W11–12 scope delivered ~11 weeks early per the approved long-run campaign): offline scanner client (Web Crypto local verification, mirrors `pass/` + `edge/`) + cash POS on the serialized float + signed-manifest batch chain + causal upload (duplicates benign, conflicts → written adjudication) + event closeout + crew console (Track A "Field kit") · engine surface `/api/field/*` (staff RBAC) · FD1 drill in catalog (cadence: field — NOT in the Dec 1 rerun) · report `ops/reports/field-kit-fd1-2026-11-21.md` (honest history: first fire RED caught 2 build defects — uninvoked tx + misbound query params — fixed, rerun GREEN) · drill script `ops/field-kit/fd1-field-rehearsal.md` + crew runbook `ops/field-kit/lighthouse-field-kit-runbook.md` · regression D1–D4 all PASS
- [x] **CAMPAIGN BLOCKS A–C FRONT-LOADED** (2026-11-21 — every remaining calendar support artifact staged ahead of its wall date): **W4 baseline export pack** `ops/baseline/` (executable snapshot script + procedure; arming verification GREEN — `ops/reports/baseline-snapshot-2026-11-21.md`, invariants ALL PASS, recon clean; real run at the Dec 22–28 lock) · **PSP promotion runbook** `ops/psp-agreements/promotion-runbook.md` (per-rail sequence: countersign → credential intake → webhook registration → smoke capture → duplicate/forgery probes → refund probe → recon dry run; rollback; executes Feb 1–7) · **credential handoff runbook** `ops/psp-agreements/credential-handoff-runbook.md` (secrets protocol: nothing in-tree, role-based portals, two-channel handoff, rotation events, breach procedure) · **three-way recon dry-run script** `ops/psp-agreements/recon-dry-run-2027-02.md` (clean + planted-discrepancy + storm + slow-money fixture days — proves detection, not just clean passes)
- [x] **AMENDMENTS 01 + 02 STAGED + v2.4 CORPORATE AR DEPTH** (2026-11-23): the partner & platform API program (keys with enforced quotas, outbound signed webhooks, MCP server, status page — `ops/reports/api-partner-program-2026-11-23.md`) and corporate client administration (NET-terms invoice orders on the one state machine, settle = written bank reference through the verified-capture wall, claim-code delivery — `ops/reports/corporate-client-admin-2026-11-23.md`). v2.4 same day on the founder's "standard corporate UI" word: the console rebuilt to a corporate AR posture (aging KPIs, command bar, persisted itemized quotes, REA journal slices per order, client 360 drawer with relationship notes + lifecycle + statement exports, fresh-boot demo book through the real paths) — browser-verified end-to-end, zero console errors, evidence in the same report. Both amendments remain **founder sign-off pending**. Post-deploy-failure recovery: engine restarted, sandbox rollback root-caused in the report's honest-finds section.
- [x] **RUNWAY VISIBILITY PANEL LIVE** (2026-11-23, Step 2 of 4): the phase/next-steps surface at the top of the Track A console — phase banner with live countdown, the 4-step build sequence, the pending founder decisions with an append-only decision log (`GET /api/runway` staff-read / `POST /api/runway/decisions` admin-record, schema v2.5), the 13-week owner-side calendar with computed states, the armed automation and the four dated artifact families, every row evidence-linked (`ops/reports/runway-panel-2026-11-25.md`). The standing complaint "what phase are we / followup is difficult" is answered from the UI itself.
- [x] **V6 WEB-FIRST CLAIM LANE LIVE** (2026-11-24, Step 3 of 4): the conversational claim bridge polished into a fan surface — paste-tolerant code entry (the whole pasted WhatsApp/SMS message, a forwarded claim link or a corporate THVCORP delivery extracts the code; the P2W1 drill now re-claims a mangled paste and asserts the normalized receipt) plus the branded `/?claim=<code>` wallet landing (phone-bound redemption with the wrong-number refusal stated as the security, live rotating wallet cards, My-passes handoff) — floor rows 30 + 32 served web-first, no store in the path; delivery copy updated, `TICKETHIVE_PUBLIC_ORIGIN` composes real claim links once the domain lands owner-side (`ops/reports/v6-claim-landing-2026-11-24.md`). The TWA store build remains the founder's D-V6 GO + the owner-side Play Console landing.
- [x] **W4 ARTIFACT MACHINERY LIVE — THE 4-STEP RUNWAY COMPLETE** (2026-11-24, Step 4 of 4): every dated owner-side deliverable is a one-click, evidence-filing action on the Runway panel — the four families (A-W4 baseline export · A-W78 promotion checklists · A-W910 credential handoff + recon dry run · A-W13 master gate pack) gather LIVE engine data (ledger replay, invariants, three-way recon, rail counters, drill trail, founder decisions — never caller-supplied numbers), render a dated markdown pack, FILE it under `ops/reports/` (never overwriting) and append an honest GREEN/RED run row (schema v2.6; `POST /api/runway/artifacts/:id/run` admin · `GET …/latest` staff). A RED pack files RED and surfaces RED — the staged-CLI discipline, browser-verified: click Run → card updates + pack filed → Download pulls the .md → the filed pack opens in the evidence viewer; RBAC fan-403 + unknown-family 404 proven; full drill battery 17/17 rerun green post-change. In-pass hardening: engine boot recreates a wiped `data/` (sandbox recycle crashed every boot with SQLITE_CANTOPEN); reseed fixed (schema v2.4 corporate/partner tables were never in the reset — `DELETE FROM orders` FK-crashed after any corporate-console usage); the conversational-channel webhook wall row is recreated by the reset (missing row crashed P2W1 post-reseed). First real runs at their wall dates: the W4 lock Dec 22–28 cites the trigger "W4 baseline lock" (`ops/reports/w4-artifact-machinery-2026-11-24.md`).
- [x] **PHASE 0 OPENING READINESS PASS** (2026-11-24, pre-Dec-1 sweep): the two standing automations had been **silently disarmed** — the sandbox recycle that ate the GitLab PAT also wiped the cron registry (only the 2026-11-23 watchdog survived), so "the Dec 1 gate review runs itself" was false for both jobs at the claim's own file date — both RE-ARMED and verified in the live registry with exact plan schedules (monthly gate review: first fire **Dec 1 09:00 JST**, next_run_time read back; chaos-day #1: one-time **Jan 26 09:00 JST**). The R5 audit **refreshed over the 488-file tree** (the 11-20 baseline covered 214 — the full runway + v2.4 + V6 delta now classified; 4 findings: tracked `.env` + runtime `dev.pid` untracked, fan-facing metadata trademark regression reworded, provenance-discipline note; verdict PASS) — the G1 counsel handoff carries the current attestation (`ops/clean-room/audit-2026-11-24.md` · R7 report `ops/reports/opening-readiness-2026-11-24.md`).
- [x] **PRE-FIRE VERIFICATION OF BOTH STANDING AUTOMATIONS** (2026-11-24, the arming-re-verification pattern): the runners changed after their 11-21 arming runs (the v2.7 seat-conservation red check, the v2.8 wallet tables) — both executed at the exact tree depth the Dec 1 / Jan 26 fires will hit, with explicit pre-fire trigger labels so the reports read as verifications, not cadence fires: gate review **D1–D4 ALL PASS, verdict GREEN** (`ops/reports/gate-review-2026-11-24.md` — 4/4 ledger invariants, 11-rail three-way recon all MATCH, gate table from the current registry) · chaos day **CX-1…CX-7 + the CD1 compounded capstone ALL PASS, verdict GREEN** (`ops/reports/chaos-day-1-2026-11-24.md`). Lint clean; browser-verified at HEAD 290434e (ticker REV/CD1 armed entries live, 375px zero overflow, zero page errors — `assets/prefire-ticker-2026-11-24.png` · `assets/prefire-mobile-375-2026-11-24.png`, agent-browser captures in-session). The Dec 1 fire is proven at depth; the founder stack lands with one PAT push.

## Horizon 1 — Phase 0 (Dec 1, 2026 → Feb 28, 2027) · 13 weeks

Owner-side actions carry the dates; engineering prepares every artifact and verifies every result.

| Week | Dates | What closes | Owner | Engineering supports with |
|------|-------|-------------|-------|---------------------------|
| W1–2 | Dec 1–14 | Counsel retained; clean-room program approved | Counsel (G1) | repo hygiene pass; teardown target matrix input — **handoff bundle staged 2026-11-21** (`ops/clean-room/g1-counsel-handoff.md`) |
| W3–4 | Dec 15–28 | Counsel review of PSP packs (**Dec 18**); W4 financial baseline locked (**Dec 22–28**) | Counsel / Founder (G8) | pack amendments; baseline data exports — **legal-review brief staged 2026-11-21** (`ops/psp-agreements/legal-review-brief-2026-12-18.md`) |
| W5–6 | Jan 4–17 | **G1 closes Week 6**: FTO memo for Pass design, teardown matrix sign-off | Counsel | Pass design docs — **FTO tech brief staged 2026-11-21** (`ops/clean-room/pass-fto-tech-brief.md`) |
| W7–8 | Jan 18–31 | G2 banking live, safeguarded accounts both markets; G3 negotiation round 1 (**Jan 15**) → countersignatures Paynow + Paynow-stack (**Feb 1**) | COO / CTO | promotion checklists staged per rail |
| W9–10 | Feb 1–7 | **G3 closes Week 10** (Stripe + PayPal by Feb 5); **G2 closes Week 10** | CTO / COO | production credential handoff, three-way recon dry runs |
| W11–12 | Feb 8–21 | G4 Core 8 onboarded; G5 40 LOIs signed (20 ZW incl. faith + 20 ZA); **G7 first field dry-run event** (offline scanner kit + POS + signed manifest) | Founder / COO | scanner kit software, drill script, evidence capture |
| W13 | Feb 22–28 | **Gate review: all 8 pass or written founder waiver** | Founder | evidence vault bundle, drill reruns, status pack |

**Standing cadence (view 25):** weekly scorecard · monthly gate review with drill rerun (1st of each month, automated) · any red indicator escalates to founder within 48h · partial passes require a written waiver naming gate, risk and compensation (view 24 DECISION).

**Drill schedule (G7):** in-sandbox D1–D4 monthly (automated); chaos-day drill #1 **packaged & armed 2026-11-21** — 7 scenario cards from the three runbooks + CD1 compounded capstone + runner (`ops/chaos/`), quarterly (view 16), first run **Jan 26, 2027** (one-time automation 09:00 JST); field-kit dry runs at lighthouse events — 4 across Phase 0/1 (runbook), first at W11–12.

## Horizon 2 — Sprint S1 opens Mar 1, 2027

Entry condition: all eight gates pass (or carry founder waivers). S1 scope (parked until then — do not pull forward):

1. af-south-1 staging environment wiring (Terraform, `ops/`)
2. GitHub Actions runner live — `ci.yml` fires on first push; staging auto-deploys from main
3. Load test against staging: k6 10k-fan burst, checkout p95 < 1.5s, zero oversell invariant probe (view 16 / S8 release gate)
4. MVP build per view 14 acceptance: fresh clone → CI green; schema v1 in production posture; RBAC demonstrated live; staging auto-deploy
5. af-south-1 + EU DR topology live per `ops/README.md`

## Horizon 3 — build order after MVP (Rule R4)

Box office / offline POS → conversational channels (WhatsApp/USSD) → native apps. No launch dependency on app stores.

## Lane split — who does what next

- **Engineering (this sandbox, ready now):** monthly drills + gate reports; artifact prep for every owner-side date; S1 backlog parked.
- **Founder:** G4 hires; G8 investor pack + PRE-RAISE items; gate waivers where needed; W4 baseline lock.
- **Counsel:** G1 clean-room + FTO memo; PSP pack legal review (Dec 18).
- **COO:** G2 entities + safeguarded banking; G5 promoter LOIs.
- **CTO (+ vendors):** G3 countersignatures (Feb 1 / Feb 5).

**Horizon 0 is fully clear — and the W11–12 field kit (the last remaining new engineering in Phase 0) is already built and drill-verified.** The Dec 1 gate review runs itself (armed, with self-heal); the chaos-day package is armed for Jan 26; the G1 counsel handoff bundle is staged; the clearance ticker (Rule R7) makes every cleared stage provable from the console. The next human action is counsel kickoff in W1–2. Build-side continues on the calendar: artifact prep for every owner-side date (W4 baseline exports, W7–8 promotion checklists, W9–10 credential handoff + recon dry runs, W13 master gate pack).
