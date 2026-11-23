# RUNBOOK — Split-pay group checkout (P2-S7, floor row 23, drill P2G1)

> Scope: group checkout for 4–10 tickets where every friend pays THEIR OWN
> share on THEIR OWN rail — one order, one atomic hold, per-payer shares,
> fail-closed until the whole group has paid. Registered drill: **P2G1**
> (`POST /api/ops/drills/P2G1/run`, Bearer demo-drill). Catalog:
> `mini-services/engine-core/src/drills.ts` · module:
> `mini-services/engine-core/src/group.ts` · schema v2.2.

## The product rules this runbook exercises

1. **The bounds (floor row 23: "Group checkout (4–10, split pay)").** A group
   is 4–10 tickets (`GROUP_MIN_QTY`/`GROUP_MAX_QTY`), 2–10 payers, each
   share ≥ 1 ticket, Σ shares == qty. Every bound violation refuses by name
   (`GROUP_QTY_BOUNDS` · `GROUP_SHARES_BOUNDS` · `GROUP_SHARE_SUM`) with
   zero side effects.
2. **One hold, one window.** The LEAD passes the same fraud v2 screen +
   waiting room as every channel, then solves the SAME captcha gate for one
   atomic hold of the whole quantity (oversell impossible by construction).
   The collection window is `GROUP_WINDOW_SECS` (1 hour) — inventory
   honesty is kept by fail-closure + the unwind, not a short timer. The
   `hold_placed` inventory posting fires exactly like the single-order
   hold (the v2.2 battery catch — see the sprint report's honest ladder).
3. **Frozen largest-remainder slices.** At hold time the group face (already
   discounted if a promo code rides the order) splits across shares by
   ticket count with cent-exactness: Σ face slices == group face ALWAYS;
   per-share fan fee + VAT recompute on the slice; each payer's all-in
   itemization (with their rail's payment cost) renders BEFORE they pay.
4. **The claim links are the access.** Each share has a claim token; the
   payer's link (`/?group=…&share=…&t=…`) IS the capability — wrong token
   403 `SHARE_CLAIM_INVALID`. Every payer passes their OWN fraud screen +
   captcha at the share gate (channel-blind: a blocklisted device with a
   valid link is refused; the share stays PENDING).
5. **Fail-closed until complete.** Nothing issues while any share is unpaid
   — zero rights mid-group (money from 2 payers and still no passes is the
   honest state). At the LAST share's capture: ONE `order_committed` (the
   qty seats), one rotating-code right PER PAYER (mapped in
   `group_share_rights`), `PAID_ISSUED`, hold CONSUMED.
6. **The honest unwind.** Window lapse → the sweep (the real 1s job loop)
   auto-refunds captured shares to the cent (the shared refund core,
   reversal mirrors the share's accrual), releases pending/in-flight
   shares, returns the seats EXACTLY, files `group_unwound`, issues ZERO
   rights. A late webhook on a released share rides the late-money
   auto-refund path (capture + refund in one transaction, no
   double-issue). Per-share declines touch only that share (retryable);
   per-share refunds after completion revoke exactly that payer's passes
   — the order stays PAID_ISSUED until every share's money came back.
7. **One money path, per-payer splits.** Each share's capture posts its own
   `payment_captured` + `fees_and_splits_accrued` (its slice economics,
   per-market VAT on its fee) behind the same signed-webhook wall; the
   promoter's payable across the accruals == Σ(slice face − client fee)
   EXACT. A promo code on the group commits ONCE (at the first share's
   capture) with its discount sliced across shares.

## The drill ladder (P2G1, 12 steps)

1. BOUNDS — qty 3 → 422, qty 11 → 422, share-sum mismatch → 422, one
   payer → 422 — zero order rows.
2. CREATE + HOLD — wrong captcha 400; the atomic hold decrements the tier
   by 6; the 1-hour window set; `group_created` memo; Σ frozen slices ==
   group face EXACT.
3. SHARE VIEWS — wrong claim token 403; the payer's view carries their
   slice with per-rail itemized totals (EcoCash vs diaspora card differ by
   rail cost).
4. THE SPLIT-PAY PROOF — two payers on TWO rails in one group (paynow +
   stripe); each share's accrual balanced (Dr=Cr=gross); order
   PAYMENT_PENDING 2/3; ZERO rights issued.
5. PAYER REFUSALS — a velocity-blocked device is refused at the share gate;
   the share stays PENDING; wrong captcha at the share 400.
6. COMPLETION — the last share captures: ONE order_committed, per-payer
   rights via the mapping, PAID_ISSUED, hold CONSUMED.
7. THE GATE — each payer's own rotating code ADMITS.
8. LEDGER-EXACT — Σ faces == group face; promoter payable == Σ slice
   splits; conservation green.
9. PER-SHARE REFUND — that payer's passes REVOKED, others ACTIVE, order
   keeps PAID_ISSUED.
10. THE UNWIND — a short group's window lapses: captured share
    auto-refunded to the cent, in-flight share RELEASED, seats back
    EXACTLY (+4), zero rights, `group_unwound` memo.
11. LATE MONEY — a webhook on the released share: captured + auto-refunded
    in one transaction (fail-closed).
12. AT REST — invariants + per-tier conservation + three-way recon +
    VAT/WHT splits green.

## Ops notes

- **Metrics:** `GET /api/admin/group-metrics` (policy, group states, GMV,
  unwind refunds).
- **The lead's board:** `GET /api/group/orders/:id` (share claim links +
  progress; claim links render only for the lead).
- **Force-expiry (ops):** set the hold's `expires_at` to the past; the
  sweep owns the unwind (never hand-edit shares).
- **Known bounds:** one live group hold per device per event
  (`GROUP_SQUAT`, anti-squatting); group orders pay per share — the
  single-order intent path refuses them by design.
