# Gate review — 2026-11-24

**Trigger:** pre-Dec-1 verification fire — arming re-verified at schema v2.8 depth (view 25; the 11-21 arming run predates the seat-conservation red check + wallet v2.8) · **Generated:** 2026-11-24, 18:32:44 JST · **Verdict: GREEN**
**Cadence:** monthly, 1st of each month (view 25) · **Next review:** December 1, 2026

## Gate status (view 24 — registry: `ops/gate-review/gates.json`, updated 2026-11-24 — floor row 8 SEAT-LEVEL PICK CLEARED (engine schema v2.7): interactive seat maps with seat-level selection — the structured JSON map derives real per-seat rows (the map IS the inventory: FREE == remaining per seated tier, a standing conservation invariant + red indicator in the gate-review/chaos runners), the custom SVG fan map with atomic seat claims (409 SEATS_TAKEN on a lost race, zero side effects), channel parity via deterministic best-available, seat-carrying rotating passes; drill P2M1 PASS 9/9, full battery 18/18, browser-verified golden path + race banner + 375px — ops/reports/seat-level-pick-2026-11-24.md. Prior: V6 web-first claim lane CLEARED (Step 3 of 4): paste-tolerant claim entry + the branded /?claim=<code> fan wallet landing (rows 30+32 web-first, no store in the path); P2W1 extended with the mangled-paste re-claim proof, battery rerun green — ops/reports/v6-claim-landing-2026-11-24.md; UI deployment hardening cleared (dead-interface regression: .gitignore 409MB tree breaking the deploy builder + stale-SW chunks + XTransformPort fragility — all fixed, same-origin /api/engine proxy, browser-verified incl. degradation drill; ui-deployment-hardening-2026-11-23.md); external deploy URL awaits the founder's re-trigger)

| Gate | Name | Owner | Due | Status |
|------|------|-------|-----|--------|
| G1 | Legal & clean-room | Counsel | Week 6 | in_progress |
| G2 | Entity & banking | COO | Week 10 | scheduled |
| G3 | Payments | CTO | Week 10 | in_progress |
| G4 | Team | Founder | Week 12 | in_progress |
| G5 | Supply | COO | Week 12 | done |
| G6 | Platform skeleton | CTO | Week 12 | done |
| G7 | Operations drill | COO | Week 12 | drills_ok |
| G8 | Baseline & capital | Founder | Week 12 | scheduled |
| UIH | Corporate interface hardening (founder-directed) | Build | 2026-11-25 | cleared |
| UID | UI deployment hardening — dead-interface regression (founder-reported) | Build | 2026-11-23 | cleared |

## G7 drill rerun (live HTTP surface; immutable reports in `drill_runs`)

| Drill | Verdict | Duration | Steps | Passed | Run |
|-------|---------|----------|-------|--------|-----|
| D1 | PASS | 26ms | 7 | 7/7 | `run_2c9e9191a546` |
| D2 | PASS | 10ms | 7 | 7/7 | `run_69b5d797d6f8` |
| D3 | PASS | 6026ms | 8 | 8/8 | `run_6e36c92ea485` |
| D4 | PASS | 10ms | 6 | 6/6 | `run_9cb3ea931686` |

**D1 — inventory sealed · sold-out probe 409 · 12/12 atomic holds · 2 queued · ledger==tiers at rest · rollback restored 14/14 seats**
- [x] Pre-flight — waiting-room headroom (runbook: room armed) (0ms) — origin headroom ok: 2/12 non-drill active holds
- [x] Fixture — inventory sealed (tier counts verified, zero negative rows) (0ms) — sealed: tier A 12 seats · tier B 2 seats · zero negative inventory rows
- [x] Sold-out probe — hold beyond capacity → 409, zero oversell by construction (3ms) — tier B sealed at 2/2 → third hold 409 SOLD_OUT; remaining never negative
- [x] Burst — 12 buyers, parallel atomic holds, no oversell (15ms) — 12/12 atomic holds under contention · tier A remaining 0/12
- [x] Waiting room — buyers 13/14 queued (202, bounded admission) (2ms) — two buyers queued at positions 1–2 (threshold: 12 active holds)
- [x] At-rest invariant — ledger inventory accounts == tier counts (1ms) — Inventory.Available 148 == Σ hold escrow 148 · drill holds active 14/14 · all ledger invariants pass
- [x] Rollback rehearsal — kill-switch releases every drill hold exactly once (4ms) — seats restored 12/12 + 2/2 · TTL expiry fired exactly once per hold (13/13) · queue cancelled · invariants hold

**D2 — paystack→ozow failover · replay deduped to one entry · forged signature 400 · recon clean · refund compensated**
- [x] Intent on primary rail — Paystack hosted checkout (ZA) (2ms) — intent LIVE on paystack (order PAYMENT_PENDING)
- [x] Outage — verified decline webhook, order falls back to HELD (hold alive) (1ms) — signed decline verified → intent FAILED, order back to HELD inside hold TTL
- [x] Failover — retry on Ozow instant EFT (runbook R2 fallback) (1ms) — failover intent LIVE on ozow (pi_cccb76be549e) — one API, second rail
- [x] Capture + duplicate webhook replay — exactly one ledger entry (2ms) — replayed webhook deduped → exactly 1 payment_captured · order PAID_ISSUED (rights only via verified webhook)
- [x] Hard rule — forged webhook signature rejected (0ms) — 400 SIGNATURE_INVALID — no receipt, no ledger entry, no rights
- [x] Three-way reconciliation — zero discrepancies after failover (1ms) — TicketHive Ledger ↔ PSP report ↔ safeguarded bank statement all matched
- [x] Teardown — refund appends compensating events (view 10) (3ms) — refund ref_673808207188 → order REVERSED, rights revoked, compensating events appended

**D3 — offline admit · same-lane/cross-lane duplicates classified · revocation fail-closed · unknown rejected · log intact**
- [x] Issue — delayed EcoCash confirmation lands inside PAYMENT_PENDING TTL (6018ms) — signed confirmation verified 6.0s late — rights issued only via verified webhook (never screenshots, view 28)
- [x] Offline display codes — rotating, offline-valid window (1ms) — codes rotate on a 30s window (±1 tolerance) · offline validity 10 min
- [x] First admission — code verified locally (airplane mode) (2ms) — ADMITTED at lane-a — rotating code verified against the cached seed, no network
- [x] Benign replay — same-lane duplicate classified (1ms) — DUPLICATE_SAME_LANE — steward sees 'already inside'; fan never double-rejected
- [x] Partitioned-zone conflict — cross-lane replay to exception manager (0ms) — DUPLICATE_OTHER_LANE → conflict routed to the exception manager (written adjudication policy)
- [x] Revocation fail-closed — revoked right never admits (1ms) — signed revocation snapshot (time-bounded, HMAC) → scan REJECTED_REVOKED — fail-closed
- [x] Unknown code — rejected and logged (2ms) — unknown code rejected — the append-only log carries the attempt
- [x] Scan log — append-only, classifications intact (1ms) — all 5 drill scans present in the append-only log with classifications

**D4 — capture → refund appends compensating events · Σ refunds ≤ captured (409 on replay) · refunded pass rejected · invariants green**
- [x] Capture — PayPal diaspora payment to PAID_ISSUED (5ms) — PAID_ISSUED via verified webhook — 2 rights issued for the diaspora order
- [x] Refund — compensating events appended, history never edited (2ms) — journal: capture #431 → splits #432 → reversed #434 → refund #435
- [x] Order REVERSED — both rights revoked (0ms) — order REVERSED · rights REVOKED — refunded inventory never admits
- [x] Refund cap — second refund rejected (Σ refunds ≤ captured) (0ms) — 409 REFUND_EXCEEDED — property enforced at the ledger boundary
- [x] Refunded pass fails at the gate (1ms) — REJECTED_REVOKED at the lane — no admission on refunded rights
- [x] Invariants + reconciliation after refund (2ms) — journal monotonic · postings balanced · no negative balances · Σ refunds ≤ captured · recon zero discrepancies

## Live engine posture

- **Orders:** EXPIRED: 53 · HELD: 2 · NEW: 13 · PAID_ISSUED: 54 · REVERSED: 8
- **Holds:** ACTIVE: 2 · CONSUMED: 57 · EXPIRED: 40
- **Passes:** ACTIVE: 62 · CONSUMED: 27 · REVOKED: 24 · TRANSFERRED: 4
- **Gate scans:** ADMITTED: 29 · ASSISTED_ENTRY: 4 · DUPLICATE_OTHER_LANE: 5 · DUPLICATE_SAME_LANE: 4 · REJECTED_LISTED_FOR_RESALE: 1 · REJECTED_NOT_ACTIVE: 1 · REJECTED_REVOKED: 9 · REJECTED_UNKNOWN_CODE: 6
- **Rails:** paynow (intents 21 · captures 21 · deduped webhooks 0) · paystack (intents 17 · captures 13 · deduped webhooks 3) · stripe (intents 5 · captures 5 · deduped webhooks 1) · paypal (intents 2 · captures 2 · deduped webhooks 0) · ozow (intents 0 · captures 0 · deduped webhooks 0) · cash (intents 14 · captures 14 · deduped webhooks 0) · mpesa (intents 4 · captures 3 · deduped webhooks 0) · flutterwave (intents 4 · captures 3 · deduped webhooks 0) · paystack_ng (intents 1 · captures 1 · deduped webhooks 0) · momo (intents 4 · captures 3 · deduped webhooks 0) · whatsapp (intents 0 · captures 0 · deduped webhooks 1)
- **Engine flags:** hold TTL 480s · payment TTL 1800s · waiting-room threshold 12 · per-token limit 4 · negative inventory rows 0

## Ledger invariants (append-only journal, 435 events)

| Invariant | Result |
|-----------|--------|
| Journal monotonic | PASS |
| Postings balanced (Dr = Cr) | PASS |
| No negative balances | PASS |
| Refunds within captured | PASS |

## Three-way reconciliation (ledger ↔ PSP ↔ bank)

| Rail | Ledger gross | PSP gross | Bank net | PSP net | Match |
|------|-------------|-----------|-----------|----------|-------|
| cash | 445000 | 445000 | 445000 | 445000 | MATCH |
| flutterwave | 2663724 | 2663724 | 2647872 | 2647872 | MATCH |
| invoice | 70762 | 70762 | 70762 | 70762 | MATCH |
| momo | 40296 | 40296 | 39849 | 39849 | MATCH |
| mpesa | 841065 | 841065 | 832560 | 832560 | MATCH |
| ozow | 16785 | 16785 | 5448 | 5448 | MATCH |
| paynow | 92822 | 92822 | 86835 | 86835 | MATCH |
| paypal | 5428 | 5428 | -160 | -160 | MATCH |
| paystack | 341655 | 341655 | 210411 | 210411 | MATCH |
| paystack_ng | 888772 | 888772 | 882624 | 882624 | MATCH |
| stripe | 314334 | 314334 | 296216 | 296216 | MATCH |

---
*Automated by `platform/ops/gate-review/run-gate-review.ts` — Rule R3: SQLite projects, PostgreSQL rules. Partial passes require a written founder waiver naming gate, risk and compensation (view 24 DECISION).*
