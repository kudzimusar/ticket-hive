# RUNBOOK — Promo codes + discounts (P2-S7, floor row 54, drill P2C1)

> Scope: event-scoped promo codes with real budgets, per-fan limits and an
> explicit funding party — the TM-class catalog row on our one pricing
> core. Registered drill: **P2C1** (`POST /api/ops/drills/P2C1/run`, Bearer
> demo-drill). Catalog: `mini-services/engine-core/src/drills.ts` · module:
> `mini-services/engine-core/src/promo.ts` · schema v2.2.

## The product rules this runbook exercises

1. **Event-scoped instruments.** A code is created against ONE event (admin/
   promoter console: `POST /api/promos`); PERCENT codes carry bps (2000 =
   20%), FIXED_MINOR codes carry market minor units. Cross-event use
   refuses `PROMO_EVENT_SCOPE`; malformed 422; duplicates 409.
2. **The discount hits the FACE, never the fees.** `promoDiscount()` is
   the ONE pinned rounding rule (half-up bps for PERCENT, clamped for
   FIXED_MINOR): fees, payment line and VAT recompute on the discounted
   face, so the downstream split math (client fee, artist share, promoter
   split, VAT basis) stays EXACT by construction. The itemization carries
   the discount as its own negative line — the fan sees list face, the
   code, and the saving before checkout (anti-drip, view 12).
3. **Budgets are real.** `max_redemptions` counts REDEEMED + PENDING uses
   — the hold pattern applied to codes (a pending redemption holds a slot
   exactly as a hold holds a seat; it releases when the order dies). The
   battery fires fail-fast at order CREATION (the refusal carries the
   math: "2 of 2 redemptions used").
4. **Per-fan limits are anti-abuse.** They count REDEEMED + REFUNDED +
   PENDING and fire at the INTENT step (where pricing freezes, with money
   mid-flight) — a fan cannot drain a code by buying and refunding: a full
   refund RETURNS the budget slot but the fan's count KEEPS the use.
5. **The funding party is explicit.** PROMOTER-funded (default — the
   promoter authorized the code and nets the discount in settlement,
   exactly like TM promoter codes: the accrual-derived promoter split
   carries the discounted face). PLATFORM-funded codes post the
   make-whole at capture — `promo_funded`: Dr `Promo.Funding` (debit-
   natural platform promo spend — never checked against the credit-natural
   set) / Cr `Promoter.Payable` — so the promoter is made whole at LIST
   face while `Platform.Revenue` can never go negative.
6. **The redemption commits WITH the money.** The PENDING row is created
   in the intent transaction (single orders) / the hold transaction
   (groups — where slices freeze); it flips REDEEMED + payment_id inside
   the capture transaction and files the `promo_redeemed` memo. Death
   paths release the slot (TTL sweep, kill-switch rollbacks); full
   refunds flip it REFUNDED (budget returns, fan-count keeps).
7. **Honest scope, named.** Resale quotes on the ask and take NO codes;
   POS cash sales ride their own pricing path; the conversational
   channels call the same `createOrder`/`startPayment` so a code passed in
   an order body prices identically (the in-chat code-entry UX is the
   named next landing with the channel polish — same posture resale
   shipped with).

## The drill ladder (P2C1, 9 steps)

1. INSTRUMENTS — the admin battery creates percent/fixed/group codes;
   malformed 422; duplicate 409; planted expired · disabled · cross-event.
2. THE PREVIEW — the discount is its own negative line; fees + 15% VAT
   recomputed on the discounted face; every refusal names itself (unknown
   404 · scope · window · disabled · min-qty).
3. PROMOTER-FUNDED REDEMPTION — the quote freezes discounted; capture
   commits the redemption WITH the money (budget 1/2); the accrual nets the
   discount by construction (promoter payable == discounted face − client
   fee EXACT).
4. PER-FAN LIMIT — the same fan's second use refuses at the intent step;
   the refused attempt consumes no slot.
5. BUDGET EXHAUSTION — the N+1 fan is refused at creation with the math.
6. PLATFORM-FUNDED — `promo_funded` posts Dr Promo.Funding / Cr
   Promoter.Payable; the promoter whole at list face; the settlement sheet
   carries the make-whole line + promo block; identity 0 and ledger
   equality 0.
7. REFUND — reversal pro-rata to the cent; the budget slot RETURNS (a
   fresh fan redeems); the refunded fan's re-use refuses PROMO_FAN_LIMIT.
8. COMPOSITION — a GROUP order on a code: largest-remainder discount
   slices (Σ EXACT), ONE redemption for the group, per-share accruals with
   per-market VAT exact, PAID_ISSUED.
9. AT REST — invariants + conservation + recon + splits + settlement
   sheets green.

## Ops notes

- **Create/list:** `POST /api/promos` (admin/promoter/staff) ·
  `GET /api/promos[?event_slug=]` (budget facts per code).
- **Validate (public):** `POST /api/promos/validate {event_slug, tier_id,
  qty, code}` → the discounted itemized quote or the named refusal.
- **Preview rides codes:** `POST /api/pricing/preview` takes `promo_code`.
- **Metrics:** `GET /api/admin/promo-metrics` (codes by funder,
  redemptions, discounts given, `Promo.Funding` spend off the ledger
  balance).
- **Demo codes (idempotent, live events):** CHURCH20 (ZW gospel, 20%
  promoter) · FAMILY500 (ZW praise, $5 fixed) · JOZICREW10 (ZA, 10%
  PLATFORM-funded) · CAPETEAM15 (ZA, 15%, 2/fan) · NAIRABOBI (KE tour,
  10%).
- **Windows:** codes created through the console default to a 365-day
  window; the window battery (`PROMO_NOT_YET_VALID`/`PROMO_EXPIRED`) is
  enforced at creation fail-fast AND at the intent freeze.
