# Gate review — 2026-11-21

**Trigger:** arming verification — cadence armed 2026-11-20 (JST) · **Generated:** 2026-11-21, 08:18:57 JST · **Verdict: GREEN**
**Cadence:** monthly, 1st of each month, 09:00 JST (view 25) · **First automated review:** December 1, 2026 · **Next review:** December 1, 2026

## Gate status (view 24 — registry: `ops/gate-review/gates.json`, updated 2026-11-20)

| Gate | Name | Owner | Due | Status |
|------|------|-------|-----|--------|
| G1 | Legal & clean-room | Counsel | Week 6 | scheduled |
| G2 | Entity & banking | COO | Week 10 | scheduled |
| G3 | Payments | CTO | Week 10 | in_progress |
| G4 | Team | Founder | Week 12 | scheduled |
| G5 | Supply | COO | Week 12 | scheduled |
| G6 | Platform skeleton | CTO | Week 12 | done |
| G7 | Operations drill | COO | Week 12 | drills_ok |
| G8 | Baseline & capital | Founder | Week 12 | scheduled |

## G7 drill rerun (live HTTP surface; immutable reports in `drill_runs`)

| Drill | Verdict | Duration | Steps | Passed | Run |
|-------|---------|----------|-------|--------|-----|
| D1 | PASS | 23ms | 7 | 7/7 | `run_a6dbd6f60ecf` |
| D2 | PASS | 14ms | 7 | 7/7 | `run_dba785b59c80` |
| D3 | PASS | 6025ms | 8 | 8/8 | `run_191423cb07d3` |
| D4 | PASS | 7ms | 6 | 6/6 | `run_2c64a55a2f29` |

**D1 — inventory sealed · sold-out probe 409 · 12/12 atomic holds · 2 queued · ledger==tiers at rest · rollback restored 14/14 seats**
- [x] Pre-flight — waiting-room headroom (runbook: room armed) (0ms) — origin headroom ok: 0/12 non-drill active holds
- [x] Fixture — inventory sealed (tier counts verified, zero negative rows) (0ms) — sealed: tier A 12 seats · tier B 2 seats · zero negative inventory rows
- [x] Sold-out probe — hold beyond capacity → 409, zero oversell by construction (8ms) — tier B sealed at 2/2 → third hold 409 SOLD_OUT; remaining never negative
- [x] Burst — 12 buyers, parallel atomic holds, no oversell (9ms) — 12/12 atomic holds under contention · tier A remaining 0/12
- [x] Waiting room — buyers 13/14 queued (202, bounded admission) (1ms) — two buyers queued at positions 1–2 (threshold: 12 active holds)
- [x] At-rest invariant — ledger inventory accounts == tier counts (1ms) — Inventory.Available 14 == Σ hold escrow 14 · drill holds active 14/14 · all ledger invariants pass
- [x] Rollback rehearsal — kill-switch releases every drill hold exactly once (3ms) — seats restored 12/12 + 2/2 · TTL expiry fired exactly once per hold (13/13) · queue cancelled · invariants hold

**D2 — paystack→ozow failover · replay deduped to one entry · forged signature 400 · recon clean · refund compensated**
- [x] Intent on primary rail — Paystack hosted checkout (ZA) (3ms) — intent LIVE on paystack (order PAYMENT_PENDING)
- [x] Outage — verified decline webhook, order falls back to HELD (hold alive) (3ms) — signed decline verified → intent FAILED, order back to HELD inside hold TTL
- [x] Failover — retry on Ozow instant EFT (runbook R2 fallback) (1ms) — failover intent LIVE on ozow (pi_826753196e46) — one API, second rail
- [x] Capture + duplicate webhook replay — exactly one ledger entry (3ms) — replayed webhook deduped → exactly 1 payment_captured · order PAID_ISSUED (rights only via verified webhook)
- [x] Hard rule — forged webhook signature rejected (1ms) — 400 SIGNATURE_INVALID — no receipt, no ledger entry, no rights
- [x] Three-way reconciliation — zero discrepancies after failover (1ms) — TicketHive Ledger ↔ PSP report ↔ safeguarded bank statement all matched
- [x] Teardown — refund appends compensating events (view 10) (2ms) — refund ref_88a1dc83dabc → order REVERSED, rights revoked, compensating events appended

**D3 — offline admit · same-lane/cross-lane duplicates classified · revocation fail-closed · unknown rejected · log intact**
- [x] Issue — delayed EcoCash confirmation lands inside PAYMENT_PENDING TTL (6015ms) — signed confirmation verified 6.0s late — rights issued only via verified webhook (never screenshots, view 28)
- [x] Offline display codes — rotating, offline-valid window (2ms) — codes rotate on a 30s window (±1 tolerance) · offline validity 10 min
- [x] First admission — code verified locally (airplane mode) (1ms) — ADMITTED at lane-a — rotating code verified against the cached seed, no network
- [x] Benign replay — same-lane duplicate classified (1ms) — DUPLICATE_SAME_LANE — steward sees 'already inside'; fan never double-rejected
- [x] Partitioned-zone conflict — cross-lane replay to exception manager (2ms) — DUPLICATE_OTHER_LANE → conflict routed to the exception manager (written adjudication policy)
- [x] Revocation fail-closed — revoked right never admits (2ms) — signed revocation snapshot (time-bounded, HMAC) → scan REJECTED_REVOKED — fail-closed
- [x] Unknown code — rejected and logged (1ms) — unknown code rejected — the append-only log carries the attempt
- [x] Scan log — append-only, classifications intact (0ms) — all 5 drill scans present in the append-only log with classifications

**D4 — capture → refund appends compensating events · Σ refunds ≤ captured (409 on replay) · refunded pass rejected · invariants green**
- [x] Capture — PayPal diaspora payment to PAID_ISSUED (3ms) — PAID_ISSUED via verified webhook — 2 rights issued for the diaspora order
- [x] Refund — compensating events appended, history never edited (1ms) — journal: capture #42 → splits #43 → reversed #45 → refund #46
- [x] Order REVERSED — both rights revoked (0ms) — order REVERSED · rights REVOKED — refunded inventory never admits
- [x] Refund cap — second refund rejected (Σ refunds ≤ captured) (0ms) — 409 REFUND_EXCEEDED — property enforced at the ledger boundary
- [x] Refunded pass fails at the gate (1ms) — REJECTED_REVOKED at the lane — no admission on refunded rights
- [x] Invariants + reconciliation after refund (1ms) — journal monotonic · postings balanced · no negative balances · Σ refunds ≤ captured · recon zero discrepancies

## Live engine posture

- **Orders:** EXPIRED: 16 · PAID_ISSUED: 1 · REVERSED: 2
- **Holds:** CONSUMED: 3 · EXPIRED: 13
- **Passes:** CONSUMED: 1 · REVOKED: 4
- **Gate scans:** ADMITTED: 1 · DUPLICATE_OTHER_LANE: 1 · DUPLICATE_SAME_LANE: 1 · REJECTED_REVOKED: 2 · REJECTED_UNKNOWN_CODE: 1
- **Rails:** paynow (intents 1 · captures 1 · deduped webhooks 0) · paystack (intents 2 · captures 1 · deduped webhooks 1) · stripe (intents 0 · captures 0 · deduped webhooks 0) · paypal (intents 1 · captures 1 · deduped webhooks 0) · ozow (intents 0 · captures 0 · deduped webhooks 0)
- **Engine flags:** hold TTL 480s · payment TTL 1800s · waiting-room threshold 12 · per-token limit 4 · negative inventory rows 0

## Ledger invariants (append-only journal, 46 events)

| Invariant | Result |
|-----------|--------|
| Journal monotonic | PASS |
| Postings balanced (Dr = Cr) | PASS |
| No negative balances | PASS |
| Refunds within captured | PASS |

## Three-way reconciliation (ledger ↔ PSP ↔ bank)

| Rail | Ledger gross | PSP gross | Bank net | PSP net | Match |
|------|-------------|-----------|-----------|----------|-------|
| ozow | 5595 | 5595 | 5546 | 5546 | MATCH |
| paynow | 2231 | 2231 | 2194 | 2194 | MATCH |
| paypal | 2714 | 2714 | 2634 | 2634 | MATCH |

---
*Automated by `platform/ops/gate-review/run-gate-review.ts` — Rule R3: SQLite projects, PostgreSQL rules. Partial passes require a written founder waiver naming gate, risk and compensation (view 24 DECISION).*
