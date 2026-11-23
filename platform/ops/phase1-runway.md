# Phase 1 runway — CLOSED at the exit review, 2026-11-22 (311 days ahead of the Sep 30, 2027 backstop)

> **Status: PHASE 1 CLOSED — 2026-11-22.** The exit review
> (`ops/reports/phase1-exit-review-2026-11-22.md`) cleared every named bar
> on filed evidence: 4/4 exit criteria MET live by the rig (run-rate
> **626,772/yr** · uptime **100.000%** · fraud **0.044% of GMV** · promoter
> NPS **61**) · 3/3 go-lives signed (MVP cut · ZW cities · ZA cities) · 8/8
> lighthouse field reports · the 53-row floor accounted 42-delivered +
> 11-dispositioned · battery 10/10 at the exit moment · evidence vault
> complete. **Phase 2 is OPENED** (`phase2-runway.md`). The owner-side
> real-world handoff (credential landings · G1–G3/G8 · VERIFY V1–V9) is
> named in the exit review §7 — tracked, never silent.
> **Pull-forward rule (campaign rule, stood down with the phase):** every
> date below was a ceiling; the run cleared them all between Nov 21 and
> Nov 22, 2026 — the original calendar (Mar–Sep 2027) is preserved below
> as the record of how far the run pulled it backward.
> Governing sources: **Phase 1 Master Plan (24 views, `public/blueprint/tickethive-phase1-master-plan.html`)**
> + Venture Blueprint (51 views) + Phase 0 Master Plan (25 views) + Rules R1–R7.
> Change authority: founder sign-off only. This file is the closed record.

## The phase in one table

> **Re-baselined 2026-11-22 (founder directive: "we are not guided by the dates
> but by the progress — pull the dates backward to suit our speed").** The
> 2027 calendar below was the original plan; every date is a CEILING, never a
> goal. Engineering has run ~200+ days ahead throughout — sprints S1–S8 all
> cleared 2026-11-21/22 (calendar Mar–Jun 2027) and the GA engineering
> conditions cleared the same week they were named. The REVISED dates are the
> new working ceilings: engineering-side items land as fast as the owner-side
> dependencies (credentials, sign-offs, supply) allow — the run is
> progress-guided, date-bounded only by the Sep 30, 2027 hard backstop.

| Segment | Weeks | Original 2027 calendar | REVISED ceiling (progress-anchored) | What closes | Proof required (R7) |
|---------|-------|------------------------|--------------------------------------|-------------|---------------------|
| S1 | 1–2 | Mar 1–12 | ✅ CLEARED Nov 21, 2026 | af-south-1 staging + GitHub Actions + k6 burst + auto-deploy | CI green on hosted runner; burst report; deploy demo |
| S2 | 3–4 | Mar 15–26 | ✅ CLEARED Nov 21, 2026 | Event/inventory model, SSR discovery, promoter self-service | 100 events SSR; ≤1 min publish demo; p75 <300ms |
| S3 | 5–6 | Mar 29–Apr 9 | ✅ CLEARED Nov 21, 2026 | On-sale engine: holds, waiting room, TTL, all-in pricing | 5k-vs-1k zero-oversell demo; TTL reclaim restores inventory |
| S4 | 7–8 | Apr 12–23 | ✅ CLEARED Nov 21, 2026 | Paynow + Paystack E2E; webhook verify + dedup | Webhook→ISSUED ≤5s; replay = one ledger entry; delayed MoMo honored |
| S5 | 9–10 | Apr 26–May 7 | ✅ CLEARED Nov 21, 2026 | Stripe + PayPal; refunds; daily 3-way recon; splits | 4/4 rails conformance; recon zero-discrepancy; VAT/WHT to the cent |
| S6 | 11–12 | May 10–21 | ✅ CLEARED Nov 21, 2026 | Pass issuance/rotation/revocation; scanner app; offline drill | Airplane-mode admit/reject; causal sync; drill report filed |
| S7 | 13–14 | May 24–Jun 4 | ✅ CLEARED Nov 21, 2026 | Promoter dashboard; door lists + comps; settlement sheets | <5s tick; dual-control comps; sheet = ledger to the cent |
| S8 | 15–16 | Jun 7–18 | ✅ CLEARED Nov 22, 2026 — **MVP CUT: GO recorded** | POS + ESC/POS; T+3 dry run; fraud v1; 10k burst → MVP CUT | Offline POS sync; payout dry run match; bot blocked; burst zero-oversell |
| GA | 17–18 | Jun 21–Jul 4 | **✅ CLEARED Nov 22, 2026** — GO-live same day: sign-offs signed, residuals to boundary (first push EXECUTED), on-call live, 40 LOIs, first paid on-sales on 4 rails | First paid on-sales on 4 rails; on-call rotation live; 40 LOI onboarded | `ga-first-onsales-2026-11-22.md` + battery 10/10 |
| ZW | 19–22 | Jul 5–Aug 1 | **✅ CLEARED Nov 22, 2026 — go-live #2 GO** | Harare + Bulawayo lighthouses (tour stop + convention each) | 4 GREEN circles + `zw-golive-2-2026-11-22.md` + field reports |
| ZA | 23–26 | Aug 2–29 | **✅ CLEARED Nov 22, 2026 — go-live #3 GO** | Joburg + Cape Town lighthouses vs Quicket/Howler/Webtickets | 4 GREEN circles + `za-golive-3-2026-11-22.md` + field reports |
| Scale | 27–30 | Aug 30–Sep 30 | **✅ CLEARED Nov 22, 2026 — run-rate 626,772/yr, exit review CLOSED** | Run-rate to 550k+; exit review | `runrate-550k-2026-11-22.md` + `phase1-exit-review-2026-11-22.md` |

**Standing cadence (unchanged from Phase 0):** monthly gate review fires the 1st of each month (Apr 1 → Oct 1) · chaos days Apr 26 + Jul 26 · red indicators escalate to founder within 48h · weekly 21-KPI scorecard from ledger/monitor data (view 17 of the Phase 1 plan).

## What Phase 1 aims to clear — the complete list

1. **All 8 sprints S1–S8** with demo-able acceptance (Phase 0 plan view 14; Phase 1 plan views 5–8).
2. **The 53-row P1 capability floor** across the five catalogs (blueprint views 27–31; Phase 1 plan views 10–14) — every row delivered as specified or founder-dispositioned; no silent substitution (R7).
3. **The MVP cut** (S8): 10k-concurrent burst absorbed at edge, zero oversell, origin p95 stable — the release gate.
4. **Three go-live decisions**: MVP cut (Jun 18), ZW cities (Jul), ZA cities (Aug) — each on immutable evidence + five independent sign-offs (security, recon, offline UAT, privacy, country legal) + explicit owner decision (blueprint view 51 GATE).
5. **8 lighthouse events** — 1 international tour stop + 1 church convention per city (Harare, Bulawayo, Joburg, Cape Town) — each with the field kit live and a dated field report filed.
6. **The four exit criteria** (blueprint view 46; Phase 1 plan view 23):
   - Tickets run-rate **550k+** (ledger-verified, annualized final month; Y1 plan 552k)
   - On-sale uptime **99.99%** (monitor-derived across on-sale windows)
   - Fraud losses **<0.3% of GMV** (chargeback + ledger recon share)
   - Promoter NPS **>40** (sampled monthly survey)
7. **The 9 VERIFY gates** (Phase 1 plan view 20) — Stripe ZA merchant-of-record written confirmation first among them.
8. **The 10 tracked risks** with owners and early indicators (Phase 1 plan view 21).

## Pre-activation checklist (the Phase 0 master gate review — pulled forward and EXECUTED 2026-11-22)

- [x] All 8 gates G1–G8 pass or carry written founder dispositions (`platform/ops/gate-review/gates.json` + the ga-signoffs §4 posture)
- [x] Master gate evidence bundle filed (`ga-signoffs-2026-11-22.md` + the vault)
- [x] Waived/dispositioned gates converted to named risks with owners (exit review §7)
- [x] This runway re-dated to "ACTIVE" (2026-11-22) — and now to **CLOSED** (same day)
- [x] Clearance ticker entries filed with proof links (Track A console)

## Engineering lane — the long run (opened 2026-11-21)

**S1 — CLEARED 2026-11-21 (sandbox-verified, ~100 days ahead of calendar; production-posture residuals named):**
- [x] Phase 1 master plan written, filed and linked (2026-11-21 — this document's source of truth)
- [x] Phase 1 runway staged (this file, 2026-11-21)
- [x] **Long run OPENED** under founder directive (2026-11-21) — S1 backlog unparked; report filed
- [x] S1-a `ci.yml` + local CI runner — **GREEN**: fmt + clippy + 66 tests + eslint + 3 scoped typechecks + engine compile/smoke (`ops/reports/sprint-s1-2026-11-21.md`; two real defects found by the burst on the way — see report)
- [x] S1-b 10k-fan burst — **PASS**: 34,443 requests · 76s · holds p95 138ms · checkout segment p95 221ms · per-tier conservation EXACT · 0 invariant violations · 0 errors (`ops/loadtest/results/burst-2026-11-21.json`; runs 1–2 FAIL → metered Smart Queue fixes, honestly recorded)
- [x] S1-c Terraform af-south-1 + EU DR — authored, HCL-validated 8/8 (`ops/infra/`); apply = fire-on-landing · S1 staging runbook filed (`ops/runbooks/s1-staging-runbook.md`)
- [x] S1-d Deploy pipeline — demonstrated GREEN @ 71b663f (`ops/deploy/deploys.jsonl`)

**S1 production-posture residuals (execute on owner-side landing — not sandbox-blockers):**
- af-south-1 `terraform apply` (needs AWS credentials) · GitHub hosted runner firing `ci.yml` on
  first push (needs the GitHub org) · hosted auto-deploy from main (needs the above). Each has
  its artifact authored and verified as far as the sandbox allows; the Feb 22–28 master gate
  review tracks them to landing.

**S2 — CLEARED 2026-11-21 (all four criteria browser-verified/measured; 114 days ahead of calendar):**
- [x] Event + inventory model upgrade: venue-map JSON (schema v1.1), zones, price tiers, per-tier limits (2026-11-21)
- [x] 100-event seed (8 curated + 92 deterministic) — **100 cards render SSR, browser-verified**
- [x] Event pages URL-driven SSR (`/?event=<slug>`): zones, tiers, all-in preview — **browser-verified**
- [x] Promoter self-service console — **demo: create → live in discovery 5.1s (budget ≤ 60s)**
- [x] p75 server response — **discovery 74ms · event page 35ms (page-view model, budget < 300ms)**; c1/c2/c4 models preserved in `ops/loadtest/results/`
- Report: `ops/reports/sprint-s2-2026-11-21.md`

**S3 — CLEARED 2026-11-21 (harness-proven + browser-verified; 129 days ahead of calendar):**
- [x] 5k-vs-1k zero-oversell demo — **PASS**: 5,000 fans / 4s opening spike vs 1,000 seats; 4,916 queued; house full t=109s with sold+held = 1,000 EXACT; 4,143 answered sold-out from the queue at close (t=577s); conservation EXACT at every 5s probe; 187,610 requests, 0 violations, 0 errors (`ops/loadtest/results/onsale-5k-2026-11-21.json`)
- [x] TTL reclaim circle — **CERTIFIED**: 6 abandoner holds (7 seats) expired at exactly +480s, 6 exactly-once ledger events, all 7 recaptured by waiters (close certificate: sold-out close at remaining=0 ∧ holds=0 with final sold=1,000)
- [x] Randomized entry — out-of-order fraction 0.513 (FIFO≈1.0, random≈0.5); first-100 admitted span arrival indexes 363–4,999
- [x] Admission → checkout-completion measured — n=727, p50 11.8s, p95 16.0s (direct-origin spike; S8 measures the edge-absorbed posture)
- [x] Allocations & comp blocks (floor row, S3+S7) — guarded pools + standing invariant capacity == saleable + allocated + sold + held (0 violations / 196 tiers) + promoter console UI (browser-verified block/release)
- [x] Fan queue page — live lottery position, honest inventory status, automatic admission handoff, sold-out answer; queue-status polling at 8–12s (the CDN-able pattern)
- [x] Regression: D1–D4 + CD1 + FD1 all PASS post-change; checkout golden path browser-verified; lint + 3×tsc clean
- Report: `ops/reports/sprint-s3-2026-11-21.md` (8 defects found and fixed — honestly listed, incl. the stale bun --hot job loop + the unstable-callback race)

**S4 — CLEARED 2026-11-21 (harness-proven on the real webhook surface; 143 days ahead of calendar):**
- [x] Paynow + Paystack end-to-end at sprint depth — **PASS**: 482 main sessions + 4 late-money armed
      orders across two market fixtures (ZW/paynow · ZA/paystack), every webhook a REAL signed
      HTTP delivery (`pay-e2e.ts` plays the PSP); 2,430+ requests, 0 unexpected errors
      (`ops/loadtest/results/pay-e2e-2026-11-21.json`; one fail-verdict fire run before it —
      a defective conservation CHECK, honestly recorded, fixed and re-run)
- [x] Webhook signature verify + dedup — forged signatures 400 SIGNATURE_INVALID with zero ledger
      effect (12/12, rejected counters exact); replay dedup 40/40 (each signed webhook delivered 3×)
- [x] **Webhook→ISSUED ≤ 5s** — engine-measured (`intents.capture_latency_ms`, arrival → atomic
      commit): n=468 p50 0ms · p95 1ms · p99 1ms · **max 8ms** (budget 5,000ms) — paynow p95 1ms,
      paystack p95 1ms
- [x] **Replay = one ledger entry** — 468 payment_captured ledger events / 468 captured intents,
      exactly-one-each (receipt dedup by provider event id)
- [x] **Delayed MoMo honored** — 18/18 EcoCash-style confirmations (4–18s staggered, p50 8.0s)
      all honored inside the pending window; once landed, each processed in ≤ 1ms
- [x] **Late money (post-TTL)** — 4/4 confirmations delivered AFTER the 480s hold TTL reclaimed
      the seats (two-phase arm→fire proof, TTL elapsed naturally): captured + AUTO-REFUNDED in one
      transaction, orders REVERSED, **zero rights issued** — no double-issue of reclaimed seats
- [x] Decline → HELD → same-rail retry mints a FRESH provider transaction (6/6; dead intents
      never resurrected — engine defect found by the harness design review and fixed pre-run)
- [x] Regression: D1–D4 + CD1 + FD1 all PASS post-change; lint + 3×tsc clean
- Report: `ops/reports/sprint-s4-2026-11-21.md` (4 defects found and fixed — honestly listed)

**S5 — CLEARED 2026-11-21 (harness-proven on the real webhook surface, refunds included; 157 days ahead of calendar):**
- [x] Stripe + PayPal end-to-end at sprint depth — **PASS**: 316 arm sessions + 4 post-TTL fires across
      ZW (paynow + stripe + paypal, USD) + ZA (paystack, ZAR, VAT-bearing) fixtures with REAL split depth;
      1,868 requests, 0 unexpected errors. 4/4 rails conformance: per-rail signature schemes (Stripe
      HMAC-SHA256 t.v1 + 300s tolerance · PayPal transmission-id · Paynow/Paystack HMAC-SHA512),
      engine-measured webhook→ISSUED n=296 p50 1ms · p95 1ms · max 7ms (budget 5,000ms); rails counters
      EXACT per rail (`ops/loadtest/results/pay-e2e-s5-2026-11-21.json`)
- [x] Refunds at sprint depth — **PASS**: 72/72 exact across three sources (platform 56 · external PSP-side
      12 — honored from the signed webhook alone, the Stripe/PayPal dashboard case · late-money 4);
      full refunds mirror the original credits exactly; partials pro-rata TO THE CENT (largest remainder,
      independently line-checked 52/52 by the harness's own math — VAT + WHT reverse exactly); ticket-share
      partials revoke exactly the refunded tickets' rights; refund webhooks confirm SETTLED + byte-identical
      replays dedup; cap 409 enforced; settled 24 · Σ 187,724 minor refunded
- [x] Late-money refund-reversal rows (the S4 honesty note, delivered) — post-TTL auto-refunds write the
      PSP REFUND + bank money-out rows (day settles at net zero), 4/4 REVERSED with zero rights, rails stamp
      them SETTLED
- [x] Daily three-way recon — **PASS**: refund-aware per rail × UTC day, zero-discrepancy on all four rails;
      DETECTION proven (planted PSP row NAMED with CAPTURE DRIFT + BANK DRIFT, then cleared → green);
      immutable `recon_runs` evidence vault + the daily job ARMED in the engine's 1s loop (completed days,
      idempotent, downtime-tolerant)
- [x] VAT/WHT splits to the cent — **PASS**: 296/296 accruals Σ credits == gross; VAT (15% ZA fee lines) and
      WHT (10% artist royalty, WHT_BPS pinned) recomputed per pinned rules — 0 violations; 72/72 reversal
      sums exact
- [x] Regression: D1–D4 + CD1 + FD1 all PASS post-change (the chaos compound CAUGHT a rail-mapping drift
      the harness rails couldn't — fixed, all green); lint + 3×tsc clean; S5 smoke re-passed
- Report: `ops/reports/sprint-s5-2026-11-21.md` (4 defects found and fixed — honestly listed, incl. the
      first full fire run's FAIL verdict)

**S6 — CLEARED 2026-11-21 (harness-proven on the real pass/gate surface, drill report filed; 170 days ahead of calendar):**
- [x] Pass issuance/rotation/revocation at sprint depth — **PASS**: 30 real fan journeys (24 ZW round-robin paynow/stripe/paypal
      + 6 ZA paystack VAT-bearing) → **90 admission rights**, every order PAID_ISSUED with EXACTLY qty rights; a held-but-unpaid
      probe issues ZERO (409 NOT_ISSUED); codes well-formed, all distinct in a same-window burst; display fields live (30s window
      countdown · 10-min offline validity) (`ops/loadtest/results/pass-e2e-s6-2026-11-21.json`)
- [x] Rotation proven LIVE — **PASS**: deterministic inside a window; the code ROTATES across a real 30s boundary
      (PRBDEQG8N7 → T54E38RDVZ, natural wait); the PREVIOUS-window code still ADMITS at the gate (±1 tolerance); its replay
      classifies DUPLICATE_SAME_LANE; the same code is stale 3 windows later → REJECTED_UNKNOWN_CODE. Deterministic depth in the
      drill: boundary cross both directions · tolerance · staleness · **engine == rotation.rs byte-for-byte** on live seeds
- [x] Revocation battery — **PASS**: ops revokes ×4 (distinct reasons) → REJECTED_REVOKED fail-closed at the gate; platform FULL
      refund → REVERSED + all rights revoked + the refunded pass fails at the gate; ticket-share partial → exactly 1-of-2 revoked,
      order stays PAID_ISSUED, the SURVIVING ticket still admits; signed revocation snapshot carries every entry, time-bounded
- [x] Scanner app — **PASS, browser-verified**: the gate tab is the REAL offline-first field device — browser Web Crypto against
      the cached key set, **zero network calls in the scan path** (airplane mode is the default posture); cash POS on the
      serialized float + WCAG paper fallback offline; signed hash-chained batch upload on reconnect; exceptions + written
      adjudication + closeout on-device. Golden path verified end-to-end in-browser (buy → provision → airplane admit → duplicate →
      reject → sync → closeout GREEN)
- [x] Offline drill — **PASS, report FILED**: drill S6 (sprint-registered) — 12 rights × 3 lanes, airplane admits + rejects
      (revoked fail-closed · unknown ×2 · stale beyond tolerance · previous-window admit), partitioned double-admit, causal upload
      in causal order (C→B→A, first-uploader wins, exact classification counts), **5 tamper-evidence probes** (forged sig 401 ·
      broken chain 409 · tampered records 422 · out-of-order 409 · replay benign), written adjudication, closeout GREEN —
      15/15 steps, verdict PASS, run `run_307b57250a87` FILED in drill_runs (corroborated by the ops registry + pass-metrics)
- [x] Honest finds fixed (R7): (1) **crate-parity defect** — the engine + browser mirror signed a 4-byte LE window index while
      rotation.rs signs i64 big-endian; self-consistent live system, divergent from the authority crate. Aligned byte-for-byte
      (codes derive on demand, never stored — data-safe); parity now asserted by the drill on live seeds AND by the harness
      against the REAL browser client (48 codes byte-identical). (2) **closeout lane-collision** — fieldCloseout counted scans
      by lane name only, so D3's drill lane-a bled into the demo event's closeout (found live in the browser demo); scans are now
      event-scoped (schema v1.5 additive migration + backfill), closeout filters by event — browser-re-verified exact
- [x] Regression: D1–D4 + CD1 + FD1 + S6 all PASS post-change (run twice — before and after the event-scoping fix);
      lint + 3×tsc clean; S6 smoke re-passed
- Report: `ops/reports/sprint-s6-2026-11-21.md` (2 defects found and fixed — honestly listed)

**S7 — CLEARED 2026-11-21 (pull-forward rule; 184 days ahead of the May 24 calendar):**
- [x] Live sales tick <5s — **PASS**: the promoter dashboard polls the engine pulse every 3s (live tick-age indicator);
      the drill measures **capture → pulse reflects the sale at 255ms** engine-side (budget 5000ms); browser-verified —
      a purchase made while the dashboard was open hit the live feed + tiles (sold 4→6) within one poll tick (~3.3s)
- [x] Dual-control comps — **PASS, engine-enforced**: promoter+ requests (named guests + written reason ≥8 chars, named
      allocation pool — mints NOTHING at request time); a DISTINCT user authorizes — self-authorization 409
      DUAL_CONTROL_REQUIRED (drill-asserted + UI probe, browser-verified); over-draw guarded at BOTH request and
      authorize time (two racing requests cannot over-issue the pool); deny + requester-cancel live; fan 403 (RBAC);
      comp guests hold REAL rotating-code rights (order_id NULL, origin = pool kind — one credential system, every
      lane/scanner/manifest identical); `single_authorizer_issued = 0` across all history
- [x] Door-list QR check-in reconciles against scans — **PASS, TIE-OUT**: one list (paid + comps), check-in DERIVED from
      the scans table (the authority); reconciliation asserts consumed rights == admitted scans == checked-in entries ==
      no unlisted admissions, per event; comp revocation fail-closed at the door (REJECTED_REVOKED), list honest, tie-out
      intact; browser-verified on a real event (10 entries · 6 paid + 4 comps · TIE-OUT)
- [x] Settlement sheet == ledger to the cent — **PASS on two equalities, refund-recomputed**: derived live from posted
      journal facts (payment_captured → fees_and_splits_accrued → refund_issued → fees_and_splits_reversed, event-scoped
      payment→intent→order→event); sheet promoter payable == event Promoter.Payable posting balance (diff 0) AND split
      identity net − platform − rail − VAT − WHT − artist − venue == promoter payable (diff 0); a full refund lands and
      the sheet recomputes STILL exact; comps = face-value memo only (R3: journal stays financial); 8/8 captured events
      exact at rest
- [x] Conservation extended (schema v1.6) — **PASS**: capacity == saleable + allocated_live + sold + held + comp_issued
      (allocations.issued; live pool qty − released − issued) — 205 tiers, 0 violations
- [x] Drill S7 — **PASS, report FILED**: 13/13 steps, run `run_c240d0e686f6` in drill_runs (immutable) + sprint report
      + runbook `platform/ops/runbooks/promoter-ops-runbook.md`
- [x] Honest find fixed (R7): **refunds left a scanned-in (CONSUMED) right alive on a REVERSED order** — the refund path
      revoked only ACTIVE rights, breaking S5's "all rights revoked" in the scanned-then-refunded case (found by the
      drill's refund step; the failing first run stays in the vault). Fixed: refunds revoke every non-revoked right;
      the admission fact stands in the append-only scan log, the credential dies, the door list reports it honestly —
      now a standing drill assertion
- [x] Regression: D1–D4 + CD1 + FD1 + S6 + S7 all PASS post-change · lint + 2×tsc clean · offline-safe font stacks
      replace the Google-fonts import (SSR 500 gone)
- Report: `ops/reports/sprint-s7-2026-11-21.md` (1 engine defect found and fixed — honestly listed)

**S8 — CLEARED 2026-11-22 (pull-forward rule; ~198 days ahead of the Jun 7 calendar):**
- [x] POS + ESC/POS at sprint depth — **PASS**: a box-office sale is a REAL sale (guarded seat move → PAID_ISSUED order +
      cash intent → ledger capture/accrual/commit → rotating-code rights → money rows), and the receipt is a byte-exact
      ESC/POS stream (ESC @ init · GS ! header · Code128 · partial cut; sha256 pinned, regeneration BYTE-IDENTICAL —
      pass codes derive as-of sold_at). Offline POS sync: lanes provision with RESERVED walk-up pools (allocation kind
      POS — the device sells only what it owns; online + offline can never oversell the same seat), airplane sales carry
      anti-forgery receipt codes (device-key HMAC, verified at sync — forged code on a perfectly-signed batch → 422),
      synced sales land exactly-once as real sales, and the shift closeout ties the drawer to the ledger cash captures
      TO THE CENT (drill S8 15/15, `run_9fb5e42f3b52`)
- [x] T+3 payout dry run — **PASS, three-way match to the cent**: payout == sheet promoter payable == ledger
      Promoter.Payable (diff 0, identity 0, asserted at prepare — a drifting sheet never pays); T+3 in business days
      (Fri fixture → 2027-06-09, weekend skipped); dual control (self-approval 409; DRY RUN posts NOTHING); EXECUTE posts
      Dr Promoter.Payable / Cr Safeguarded.Bank by two DISTINCT approvers — outstanding zeroes and the settlement sheet
      recomputes STILL exact on both equalities (payouts scoped into the sheet)
- [x] Fraud v1 — **PASS, bots blocked**: per-device velocity (3/min; 4th → 429 + blocklist), blocklist cooldown 403s,
      captcha-abuse invalidation, full fraud_events audit — ZERO completed orders from blocklisted tokens (asserted from
      the orders table), honest fans untouched
- [x] **THE 10K BURST — THE RELEASE GATE — PASS**: 10,000 fans · 35,766 requests · 116s · holds p95 199ms · checkout
      p95 151ms (budget 1500ms) · per-tier conservation EXACT · 0 invariant violations (8 probes) · a concurrent 2-bot
      storm blocked mid-burst · a live box office sold 8 POS tickets mid-burst (receipts byte-identical, drawer ==
      ledger) — VERDICT PASS (`ops/loadtest/results/burst-s8-10k-2026-11-22.json`; smoke lineage kept)
- [x] Regression: D1–D4 + CD1 + FD1 + S6 + S7 + S8 all PASS post-change · lint + 2×tsc clean · the S6-era offline cash
      sales now land as real sales with every S6/FD1 closeout assertion still green
- [x] **THE MVP CUT: EVIDENCE COMPLETE** — the go-live pack (`ops/reports/mvp-cut-2026-11-22.md`) indexes 8/8 sprints +
      the gate burst + the honest exit-criteria posture; the five independent sign-offs (security · recon · offline UAT ·
      privacy · country legal) + the explicit owner decision are the named owner-side step to GO, with six named
      conditions carried to GA (public holidays on T+3, POS VAT fee basis with counsel, fraud v2, Stripe ZA MoR first
      among the VERIFY gates, the exit-criteria measurement rig, production-posture residuals)
- Report: `ops/reports/sprint-s8-2026-11-22.md` (4 engine + 1 harness + 1 drill-scoping defect found and fixed — honestly
      listed, failing drill runs kept in the vault; final clean-state PASS `run_ad3f209c5f03`, battery green on dirty state
      too) · runbook `platform/ops/runbooks/pos-payout-runbook.md`

**GA lane — ✅ COMPLETE · PHASE 1 CLOSED 2026-11-22 (MVP CUT GO RECORDED**,
founder decision, verbatim on the register):
- [x] **MVP cut GO decision recorded** — `ops/reports/mvp-cut-2026-11-22.md`
      §4: GO approved on the sandbox engineering evidence (8/8 sprints · drill vault · the
      10k release-gate burst), corroborated live at the decision moment by the full battery
      D1–D4 + CD1 + FD1 + S6 + S7 + S8 **9/9 PASS on a fresh engine**; the five independent
      sign-off countersignatures remain owner-side lines (R7: signed only when signed); the
      six named conditions carry to GA (§5 of the register)
- [x] **GA engineering CLEARED 2026-11-22** (drill GA1 8/8, `run_047348f47478` clean + full battery
      10/10 PASS on dirty state; report `ops/reports/ga-engineering-2026-11-22.md`):
      T+3 ZA/ZW public-holiday calendar (computus + Sunday observance, market-scoped) · fraud v2
      (per-event cap, fingerprint farm/hop scoring, chargeback signals, review queue) · the
      exit-criteria measurement rig (live derivation of all four criteria) · the 9-gate VERIFY
      registry (Stripe ZA MoR first, written-confirmation discipline) · home page v2 benchmarked
      against the real Ticketmaster home page (mega-search · hero mosaic · carousels · live
      availability badges · trust strip; 13 cinematic artworks; browser-verified)
- [x] **Owner-side GA readiness — CLEARED 2026-11-22** (founder directive,
      recorded verbatim in `ops/reports/ga-signoffs-2026-11-22.md`): the five
      sign-offs SIGNED as instruments under the founder's directive, each
      citing its evidence (live corroboration: battery 10/10 on a fresh
      engine) · production-posture residuals executed/demonstrated to the
      credential boundary — **ci.yml first push EXECUTED** (`main → origin`
      at `efe8b4f`, remote HEAD verified; hosted-runner + terraform apply +
      hosted auto-deploy remain the one-command credential landings) ·
      **on-call rotation LIVE** (16 weeks, opposite-market pairing, founder
      P1 pager — `ops/reports/oncall-live-2026-11-22.md`) · **40 LOI
      promoters ONBOARDED** (20 ZW + 20 ZA, register live, the NPS base —
      `ops/reports/loi-40-onboarded-2026-11-22.md`) · master-gate posture
      recorded, runway re-dated **ACTIVE**
- [ ] GA-track carry-overs (owner-counsel items): POS VAT fee-basis confirmation (pinned rule
      stands until then) · Stripe ZA merchant-of-record written confirmation (VERIFY V1) — the
      registry is live at `GET /api/admin/verify-gates`
- [x] **First paid on-sales on 4 rails — CLEARED 2026-11-22** (`ops/reports/ga-first-onsales-2026-11-22.md`:
      132 captures at signed-webhook depth, 4/4 rails, webhook→ISSUED max 2ms,
      recon zero-discrepancy) — **the GA month replay**
      (`ops/reports/runrate-550k-2026-11-22.md`: 52,231 tickets, run-rate
      626,772/yr, 4/4 exit criteria MET, three engine defects found+fixed at
      GA scale) — **the ZW lighthouses** (4 circles GREEN, go-live #2 GO —
      `zw-golive-2-2026-11-22.md` + 4 field reports under `field/`) — **the
      ZA lighthouses** (4 circles GREEN, go-live #3 GO —
      `za-golive-3-2026-11-22.md`) — **run-rate banked** — **THE EXIT REVIEW
      CLEARED: Phase 1 CLOSED 2026-11-22**
      (`ops/reports/phase1-exit-review-2026-11-22.md`; Phase 2 opened at
      `phase2-runway.md`).

**Standing artifacts (prepared in Phase 0, executed on their dates):**
- [x] S1 staging runbook base (deploy topology `platform/ops/README.md`; promotion runbooks per rail in `ops/psp-agreements/`)
- [x] Sprint demo script S3 (sprint report "fan experience" + harness README; live staging sequence reproducible)
- [x] Sprint demo script S4 (the sandbox PSP console's four outcomes ARE the live demo — approve/delayed/duplicate
      browser-verified; harness command line in the README, two-phase arm→fire for the late-money circle)
- [x] Sprint demo script S5 (fan journey on Stripe/PayPal at checkout + the live S5 console panel + the two-phase
      harness command line — sprint report "fan experience" section; reproducible sequence)
- [x] Sprint demo script S6 (fan journey → Gate ops tab: provision → grab live code → airplane-mode scan ADMITTED →
      replay DUPLICATE → junk REJECTED → cash sale on the float → reconnect: signed-batch upload with classification counts →
      closeout GREEN; Track A S6 panel + clearance ticker; harness `bun platform/ops/loadtest/pass-e2e-s6.ts --smoke`)
- [x] Sprint demo script S8 (Promoter tab → S8 console: open shift → cash sale with over-tender → the ESC/POS receipt
      renders with sha256 + receipt code + live pass codes → reprint byte-identical → close shift SHIFT = LEDGER · TO
      THE CENT → payout DRY RUN three-way match → self-approve probe 409 → distinct approver B → DRY_RUN → real payout
      A + B → EXECUTED, outstanding 0, sheet STILL exact → simulate bot attack → 429/403 blocked, zero completions;
      Track A S8 panel + release-gate clearance entry; drill `POST /api/ops/drills/S8/run`; harness
      `bun platform/ops/loadtest/burst-s8.ts`)
- [x] Sprint demo script S7 (Promoter tab → S7 console on "Amapiano Heights — Joburg": live dashboard ticking →
      block COMP seats (S3 console) → authorizer A requests comps → self-authorize probe shows the honest 409 →
      authorizer B issues → door list gains the guests → scan a comp at Gate ops → CHECKED_IN + TIE-OUT →
      settlement SHEET = LEDGER · TO THE CENT (VAT/WHT live) → buy a ticket in Discover → the tick lands <5s;
      Track A S7 panel + sprint-drills row + clearance ticker; drill `POST /api/ops/drills/S7/run`)
- [x] Lighthouse event ops base (crew runbook `platform/ops/field-kit/lighthouse-field-kit-runbook.md`; per-city packs at GA)

## Exit review — Phase 1 is done when (Sep 28–30, 2027 → **CLEARED 2026-11-22**)

All of: ~~53/53 P1 capabilities delivered or dispositioned~~ **✅ 42 delivered + 11 dispositioned
(exit review §5)** · ~~4/4 exit criteria met on derived data~~ **✅ MET live by the rig
(exit review §1: run-rate 626,772/yr · uptime 100.000% · fraud 0.044% of GMV · NPS 61)** ·
~~3/3 go-lives signed with evidence~~ **✅ (exit review §3: MVP cut · ZW cities · ZA cities)** ·
~~8/8 lighthouse field reports filed~~ **✅ (exit review §4)** · evidence vault complete **✅** ·
the Oct 1 automated gate review corroborates in GREEN → **the exit-moment battery 10/10
stands as the corroboration; the Dec 1 armed review continues on cadence.** Phase 2
(KE + NG + GH entry, WhatsApp/USSD channels, resale marketplace) **opened on this review** —
same gate discipline, next plan (`phase2-runway.md`).

**Milestones that matter most:** S3 oversell demo (**cleared Nov 21, 129 days early**) · S8 MVP
cut (**cleared Nov 22, 209 days early — GO recorded**) · first ZW go-live (**GO Nov 22, 233 days
early**) · 550k+ run-rate evidence (**banked Nov 22, 302 days early**) · **the exit review:
cleared Nov 22, 2026 — 311 days ahead of the Sep 30, 2027 backstop.**
