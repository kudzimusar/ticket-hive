# ROWS 23 + 54 — SPLIT-PAY GROUP CHECKOUT + PROMO CODES (Rule R7 sprint report)

> **Date:** 2026-11-24 · **Sprint:** the P2-S7 lane window — floor rows 23
> ("Group checkout (4–10, split pay)") + 54 ("Promo codes, discounts"),
> executed on the founder's word (*"rows 23 + 54, then the V6/P2-S6
> decision window"*) · **Blueprint:** views 27–31 (the capability
> catalogs — the two re-audited rows delivered at/above their TM-class
> definitions), views 10/12/13/16/21/32 (ledger · order machine · pass ·
> invariants · fee-cap posture · one machine across channels) ·
> **Verdict: CLEARED — drills P2G1 PASS 12/12 (run_6fd39599daeb) · P2C1
> PASS 9/9 (run_227e7fc59317) · full battery 17/17 post-change ·
> browser-verified golden paths on both surfaces.**
>
> Also filed this window: **the V6/P2-S6 decision memo**
> (`v6-p2s6-decision-memo-2026-11-24.md` — alternatives weighed, one
> chosen, dated; the store build waits on the founder's GO + the owner-side
> Play Console landing).

## 1. What shipped — promo codes + discounts (floor row 54)

**Event-scoped discount instruments on the one pricing core.** A code
discounts the FACE, never the fees (a code buys cheaper tickets, not
cheaper rails); fees, payment line and VAT all recompute on the
discounted face, so every downstream split (client fee, artist share,
promoter settlement, VAT basis) stays ledger-exact by construction. The
itemization carries the discount as its own negative line — the fan sees
list face, the code, and the saving before checkout (anti-drip, view 12).

**Real budgets, real limits — the hold pattern applied to codes.**
`max_redemptions` counts REDEEMED + PENDING uses: a pending redemption
holds a budget slot exactly as a hold holds a seat, created in the same
transaction where pricing freezes (the intent step for single orders, the
hold step for groups — where the slices freeze), committed WITH the
capture (the `promo_redeemed` memo + payment_id land inside the money
transaction), released when the order dies. Per-fan limits fire at the
intent step (where money is mid-flight) and count REFUNDED uses — a fan
cannot drain a code by buying and refunding; a FULL refund returns the
budget slot but the fan's anti-abuse count keeps the use.

**The funding party is explicit.** PROMOTER-funded by default (the
promoter authorized the code; the accrual-derived promoter split nets it
exactly like TM promoter codes). PLATFORM-funded codes post the
make-whole at capture through the new **`Promo.Funding`** account
(debit-natural platform promo spend — deliberately outside the
credit-natural set): Dr Promo.Funding / Cr Promoter.Payable, so the
promoter is made whole at LIST face while **Platform.Revenue can never go
negative on a generous code**. The settlement sheet carries the
make-whole as its own line (`platform_promo_make_whole_minor`) + a promo
activity block; BOTH equalities (split identity, sheet==ledger) hold
EXACT with the make-whole in.

**Every refusal names itself** (never a silent no-discount):
`PROMO_NOT_FOUND` (404) · `PROMO_EVENT_SCOPE` · `PROMO_EXPIRED` ·
`PROMO_NOT_YET_VALID` · `PROMO_DISABLED` · `PROMO_MIN_QTY` ·
`PROMO_EXHAUSTED` (with the math) · `PROMO_FAN_LIMIT` ·
`PROMO_NO_DISCOUNT`. Budget + window + scope fail FAST at order creation;
per-fan re-fires at the intent step.

**The surfaces:** the promo entry on every event page (validate → the
discount chip + itemized preview; honest refusal text), the code riding
the order into checkout (frozen into the quote at rail pick, discount
line in the receipt), the admin/promoter console (`POST/GET /api/promos`,
budget facts per code), public validate + preview endpoints, metrics
(`GET /api/admin/promo-metrics`), and five REAL demo codes seeded
idempotently on live events (CHURCH20 · FAMILY500 · JOZICREW10 —
platform-funded · CAPETEAM15 · NAIRABOBI) so every market has material.

## 2. What shipped — split-pay group checkout (floor row 23)

**One order, one atomic hold, per-payer money.** A group is 4–10 tickets,
2–10 payers (each share ≥ 1 ticket, Σ == qty — every bound refuses by
name with zero side effects). The LEAD passes the same fraud v2 screen +
waiting room every channel rides, then the SAME captcha gate for one
atomic hold over the whole quantity — with a **1-hour collection window**
(`GROUP_WINDOW_SECS`): collecting 4–10 payments is not an 8-minute job,
and inventory honesty is kept by fail-closure + the unwind, not by
pretending friends pay fast.

**Frozen largest-remainder slices.** At hold time the group face
(discounted, if a code rides it) splits across shares by ticket count
cent-exactly: **Σ face slices == group face ALWAYS**; per-share fan fee +
VAT recompute on the slice; each payer's all-in itemization carries their
own rail's payment cost. Claim-token share links
(`/?group=…&share=…&t=…`) ARE the access (wrong token 403); every payer
passes their OWN fraud screen + captcha at the share gate — a blocklisted
device with a valid link is refused, the share stays PENDING.

**Fail-closed until complete — the core doctrine.** Nothing issues while
any share is unpaid: money from two payers and still zero rights is the
honest mid-group state (drill-asserted). At the LAST share's capture:
ONE `order_committed` (the qty seats), one rotating-code right PER PAYER
mapped in `group_share_rights`, `PAID_ISSUED`, hold CONSUMED. A group can
ride two, three, ten different rails at once (the split-pay proof:
EcoCash here, the diaspora card there — drill- and browser-proven).

**The honest unwind.** Window lapse → the real 1s job loop: captured
shares AUTO-REFUND to the cent (the shared refund core; the reversal
mirrors that share's accrual), pending/in-flight shares RELEASE, the
seats return EXACTLY, `group_unwound` files the memo, zero rights ever
issue. A late webhook on a released share rides the late-money
auto-refund path (capture + refund in one transaction — money in, money
straight back out, both journaled; no double-issue). Per-share declines
touch only that share (retryable on any rail); per-share refunds after
completion revoke exactly that payer's passes — the other payers still
admit, the order honestly keeps PAID_ISSUED until every share's money
came back.

**The surfaces:** the group entry on every event page ("Buy for a group
(4–10) — split the payment"), the lead's setup (payers + tickets +
code) → captcha → share board (claim links with copy buttons, live
progress polling, window countdown, honest expire/complete panels), and
the payer's share surface (their slice itemized, per-rail totals,
captcha → rail → pay → rail console → "You're in").

## 3. The drills (registered, immutable)

| Drill | Verdict | Run | Steps |
|---|---|---|---|
| P2G1 — split-pay group checkout at sprint depth | **PASS** | run_6fd39599daeb | 12/12 |
| P2C1 — promo codes at sprint depth | **PASS** | run_227e7fc59317 | 9/9 |

**The honest ladder (P2G1):** `run_469de64a5def` · `run_5f0430193c57` ·
`run_54a0b3d382b8` · `run_ca6a05235113` — four FAIL runs, all harness
truth: the drill asserted the sandbox response's `outcome` field, which
is the REQUEST echo (the engine's real disposition lives in the ledger —
the drill now asserts share/order states and posted facts); a `.get()`
parameterless bug in a count helper; and the tier-return assertion was
off by exactly the returned 4 seats (the engine was right). Then PASS
`run_b54b2216f597`, superseded by the definitive battery run.

**The honest ladder (P2C1):** `run_73236c15191b` — caught a REAL ENGINE
BUG: the `createPromo` INSERT had 16 values for 15 columns (every admin
code creation 500'd) — fixed at the source. `run_1ea082d14835` —
harness: the drill's direct-SQL code lookups missed the uppercase
normalization (API lookups normalize; the drill's joins didn't) and the
"different fans" were all one user (the shared `orderAndHold` helper now
takes the owning actor — per-fan batteries key on the authenticated
user). `run_e16eb635c6e2` — choreography: the exhaustion refusal fires
fail-fast at creation (the engine's own doctrine — garbage codes never
cart), and the anti-abuse proof must precede the slot-reuse (or the full
budget masks the per-fan refusal). Then PASS `run_17a6a08c065a`,
superseded by the definitive battery run.

**THE BATTERY CATCH (the S8-class one, the battery doing its job):**
the first post-change battery ran **15/17** — `run_a718c371b7b0` (D1)
and `run_041b544999ca` (CD1) failed their at-rest ledger-vs-tiers checks
with a **66-seat drift**: the group hold path had shipped WITHOUT its
`hold_placed` inventory posting — real tier seats left the pools, the
ledger never recorded the move. Fixed the honest way: (1) the group hold
now posts `hold_placed` exactly like the single-order hold (view 10);
(2) the append-only journal was healed by APPENDING the missing facts —
`backfillGroupHoldPlacedEvents()` posts each historical group hold's
`hold_placed` keyed by hold_id (idempotent, logged, never hand-edited),
pairing with the already-posted `hold_expired`s (unwinds net to zero)
and `order_committed`s (completions balance Held → Issued). D1 re-proven
`run_c29c02ae4a01` 7/7; then the full battery.

**Full battery 17/17 post-change** (all verdicts immutable in
`drill_runs`): D1 `run_0bdfd8a57c9b` · D2 `run_ea006fb7d083` · D3
`run_806afa506dd7` · D4 `run_4cf519110dad` · CD1 `run_b073103685c8` ·
FD1 `run_94fb136afbeb` · S6 `run_41af01da2636` · S7 `run_4da79858da94`
· S8 `run_ca1a63b157c3` · GA1 `run_82d723542fad` · P2W1
`run_f2eace536e0c` · P2R1 `run_5422b05b2f30` · P2KE1
`run_7be7d476656b` · P2NG1 `run_85a5b0996aa7` · P2GH1
`run_7f4f9fce4e2f` · **P2G1 `run_6fd39599daeb`** · **P2C1
`run_227e7fc59317`**.

## 4. The proof, in numbers

- **P2G1 ledger-exactness:** Σ face slices == group face EXACT
  (largest-remainder, no path exists to drift); per-share accruals
  Dr=Cr=gross each; Promoter.Payable across the accruals == Σ(slice
  face − 3% client fee) EXACT; ONE order_committed per group; per-share
  refunds revoke exactly the mapping's rights; the unwind's refund
  mirrors the captured share's accrual to the cent and returns the seats
  EXACTLY (tier remaining observed +4).
- **P2C1 ledger-exactness:** the promoter-funded accrual's derived face
  == the discounted face (VAT 15% exact on the discounted fee, ZA
  fixture); the platform-funded make-whole posts balanced (Dr=Cr=500)
  with the promoter whole at LIST face; the settlement sheet's identity
  AND ledger equality both 0 with the make-whole line in; the refund
  reversal pro-rata exact; the budget slot returns, the fan-count keeps.
- **The composition (rows 23 × 54 together):** a GROUP order on a code —
  the discount slices largest-remainder across shares (Σ EXACT), ONE
  redemption commits for the whole group at the first share's capture,
  per-share accruals carry per-market VAT exact, PAID_ISSUED.
- **Schema v2.2:** orders.kind gains 'GROUP' + promo_code (FK-safe
  rebuild, foreign_key_check clean) · intents.share_id · promo_codes +
  promo_redemptions · group_shares + group_share_rights. The ledger gains
  `promo_redeemed` (memo) · `promo_funded` (the only new REAL postings:
  Dr Promo.Funding / Cr Promoter.Payable) · `group_created` ·
  `group_share_captured` · `group_completed` · `group_unwound` (memos —
  the money posts per-share as payment_captured + accrual, the inventory
  once as order_committed).
- **Browser-verified golden paths (zero console errors on clean loads):**
  the promo checkout (CHURCH20 applied → itemized −$3.20 → hold → paynow
  → PAID/ISSUED with the discount in the receipt) and the split-pay
  group (lead creates 4 tickets/2 payers with the code → captcha hold →
  share links → Sipho pays EcoCash, Thandi pays the diaspora card →
  "You're in" → per-payer rotating passes under their own names in My
  passes). Screenshots:
  `assets/p2s7-promo-event-page-2026-11-24.png` ·
  `assets/p2s7-promo-checkout-2026-11-24.png` ·
  `assets/p2s7-group-setup-2026-11-24.png` ·
  `assets/p2s7-group-board-2026-11-24.png` ·
  `assets/p2s7-share-paid-complete-2026-11-24.png`.

## 5. Honest finds, fixed live (the R7 record)

1. **The hold_placed omission** (the D1/CD1 battery catch, above) — the
   S8-class find of this sprint: the group hold moved real seats with no
   ledger posting. Fixed at the source + the journal healed by appended
   facts; re-proven through the full battery.
2. **The createPromo INSERT** (16 values / 15 columns) — every admin code
   creation 500'd until P2C1's first run caught it; fixed; the admin
   battery then passed with its 422/409 refusal cases.
3. **The drill harness itself** — four P2G1 + three P2C1 FAIL runs
   teaching the honest-assertion discipline: assert POSTED FACTS and
   states, not response-echo fields; bind SQL params; normalize code
   casing in direct joins; own the fan identity the batteries key on.
   All seven FAIL runs stay in the vault.

## 6. What is NOT claimed

- **Conversational code-entry UX:** a fan cannot yet TYPE a code inside a
  WhatsApp/USSD conversation — the plumb is real (the channels call the
  same `createOrder`, so a code passed in an order body prices
  identically), but the in-chat entry step is the named next landing
  with the channel polish (the same posture resale shipped with:
  web-first sprint, conversational next).
- **Codes on resale:** resale quotes on the ask and take no codes — a
  listing is a fan's recovery of what they paid, not a discount surface.
  Named, deliberate.
- **Codes at POS:** box-office cash sales ride their own pricing path;
  POS code entry is not in this landing.
- **The seller-payable EXECUTION** (P2-S2's standing note) and rows 60/71/
  72/73 remain owner-side exactly as filed.
- **The TWA build:** the V6 memo chooses the path; nothing packages or
  ships until the founder's GO + the Play Console landing.

## 7. Owner-side dependencies (never blocking, carried dated)

Unchanged from the standing handoff: the PSP countersignatures (Paynow/
Paystack Feb 1; Stripe/PayPal Feb 5), the Dec 18 legal review, G2
entities/banking, the credential landings — plus this window's one NEW
owner-side line: **the Google Play Console account** (resource pack §9,
the V6 row) is the only real-world step the chosen TWA path needs.

## 8. Clearance

- Runway: rows 23 + 54 → **DELIVERED** (the P2-S7 table updates from
  "re-staged" to delivered with this report's evidence); the V6/P2-S6
  decision window → **OPENED, memo filed** (the store build waits on the
  founder's GO).
- Evidence: this report + the two drill ladders + the 17/17 battery + the
  decision memo + the runbooks (`runbooks/group-checkout-runbook.md` ·
  `runbooks/promo-codes-runbook.md`) + the screenshots under `assets/`.
- Registries updated in the same commit: `phase2-runway.md` ·
  `gate-review/gates.json` · the Track A clearance ticker · the marquee.
