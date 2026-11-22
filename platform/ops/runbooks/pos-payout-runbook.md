# POS + payout ops runbook (S8 — the release-gate drill)

> Drill: **S8** (sprint-registered, `cadence: sprint`) — POS + ESC/POS · T+3
> payout dry run · fraud v1 · the 10k release-gate burst.
> Report evidence: `drill_runs` (immutable) + the sprint report
> `platform/ops/reports/sprint-s8-2026-11-22.md`.
> Console: Promoter tab → "Box office, payouts & the bot wall" (the S8
> console); Track A → S8 panel + the release-gate clearance entry.

## What this drill proves (Phase 1 plan view 9, verbatim)

"Offline POS sync; payout dry run match; bot blocked; burst zero-oversell."

## Operating procedure (the runbook the drill walks)

### 1. Box office shift (staff)
- `POST /api/pos/shift {event_id, lane}` — opens the (event, lane) shift: a
  serialized serial range (deterministic per lane, never colliding) + the
  live tier price list. Idempotent; re-open after close.
- The online terminal sells from LIVE saleable inventory via the same guarded
  decrement that makes online oversell impossible.

### 2. POS sale (cash or card)
- `POST /api/pos/sale {event_id, tier_id, qty, tender, tendered_minor?, buyer_name?}`
- ONE transaction: guarded seat move → PAID_ISSUED order + CONSUMED hold (the
  "sold" bucket) → cash intent (CAPTURED) → ledger depth
  (`hold_placed` → `payment_captured` rail=cash → `fees_and_splits_accrued`
  → `order_committed`) → rotating-code admission rights → pos_sales row
  (serialized float, UNIQUE(event,lane,serial) = exactly-once) → PSP/bank
  money rows (fees 0 — no PSP in the loop) → rails_state cash counters.
- The fan pays FACE VALUE (no fan fee, no payment line); the promoter pays the
  3% client fee; artist/venue shares + WHT accrue from face exactly like
  online sales. VAT stays 15%-of-fan-fee per the pinned S5 rule — no fan fee
  at the door means no VAT line (GA refines the fee basis with tax counsel).

### 3. ESC/POS receipt
- Byte-exact Epson ESC/POS stream: `ESC @` init · CP437 · `ESC a` justification
  · `GS !` double header · `ESC E` bold total · tender/change lines · float
  serial + anti-forgery receipt code · `GS k 73` Code128 (HRI above) · feed +
  `GS V 66` partial cut. 80mm/42-column layout.
- sha256 pinned at sale time; `GET /api/pos/receipt/:id` re-derives the stream
  and must be BYTE-IDENTICAL (pass codes derive as-of `sold_at` — a
  deterministic function of the seed and the 30s window).

### 4. Offline lane device (S6 field kit, S8 depth)
- Bootstrap with `pos_seats: N` reserves a walk-up pool (allocation kind POS,
  guarded carve from saleable) — the device sells ONLY what it owns; online +
  offline can never oversell the same seat.
- Airplane-mode sales carry a receipt code = HMAC-SHA256(device key,
  event|lane|serial) → 8 Crockford chars. The device enforces its own seat
  guard (the sale beyond the reservation is refused ON-DEVICE).
- On reconnect the signed, hash-chained batch syncs causally; the engine
  verifies the receipt code (a forged code on an otherwise perfectly-signed
  batch → 422 RECEIPT_FORGED), checks the price list for staleness, then
  lands every sale as a REAL sale (money + order + rights) exactly-once.
  Replayed batches are benign (digest-matched).

### 5. Shift closeout
- `POST /api/pos/shift/close` — per-lane: Σ pos_sales == Σ ledger cash
  captures, every sale individually tied, float serials contiguous. The
  drawer is the ledger.

### 6. T+3 payout (dual control)
- `POST /api/admin/payouts/prepare {event_id, dry_run?}` — the amount is the
  OUTSTANDING promoter payable from the LIVE settlement sheet; the three-way
  match (payout == sheet payable == ledger Promoter.Payable, diff 0, identity
  0) is asserted at prepare — a drifting sheet never pays. payout_date =
  starts_at + 3 business days (weekends skipped; public holidays = named GA
  refinement).
- `POST /api/admin/payouts/:id/approve` — approver A first (DRAFT →
  APPROVED_A); the SAME user approving again → 409 PAYOUT_DUAL_CONTROL; a
  DISTINCT user releases: DRY_RUN (records everything, posts NOTHING) or
  EXECUTED (posts `payout_executed` Dr Promoter.Payable / Cr
  Safeguarded.Bank, event-scoped). The release re-verifies the match (an
  AMOUNT_STALE 409 if the sheet moved since prepare).
- After EXECUTE the settlement sheet recomputes STILL exact: outstanding
  payable 0 == ledger balance 0, identity whole (the paid leg carries the
  promoter term).

### 7. Fraud v1 (the online channel only — POS is supervised)
- Velocity: > 3 order sessions per device token per 60s → 429 FRAUD_VELOCITY
  + blocklist (cooldown 300s); blocklisted tokens → 403 FRAUD_BLOCKED.
- Captcha abuse: 3 wrong answers on ONE challenge → the challenge is
  invalidated (even the right answer is refused) + filed.
- Evidence: `GET /api/admin/fraud-metrics` — zero completed orders from
  blocklisted tokens is ASSERTED from the orders table, not assumed.

### 8. The release-gate burst (harness, not the drill)
- `bun platform/ops/loadtest/burst-s8.ts` — 10,000-fan on-sale (the REAL
  path) WHILE two bot storms hammer single tokens and a live box office
  sells POS tickets mid-burst. Budgets: holds p95 < 1500ms, checkout p95 <
  1500ms. A single invariant violation fails the run (view 16).
- Results archive: `platform/ops/loadtest/results/burst-s8-10k-<date>.json`.

## Rollback / kill-switch
- Drill fixtures are status DRILL events (hidden from discovery); the standing
  `rollbackDrillEvent` kill-switch (expire holds exactly-once, terminate
  orders) remains available; a reseed restores the demo catalog (drill_runs +
  recon_runs survive — the immutable vaults).
