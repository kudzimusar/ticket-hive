# LR05 independent review — venue ownership & financial consistency (Task 5-b)

**Reviewer:** fresh subagent, no prior-implementation exposure · 2026-11-26
**Target:** a0105a7 (sole disclosed delta: db.ts env overrides)

## 1. Scope & method

Independent certification of the two LR05 §4 concerns on the exact review
target (branch `governance/lr05-post-landing-20261126`, cut from `a0105a7`;
verified `git diff a0105a7 --stat` → only `mini-services/engine-core/src/db.ts`,
+11/−3, the disclosed `ENGINE_DB_PATH`/`ENGINE_PORT` overrides — defaults
byte-identical). Prior-agent evidence files (the independent battery
report, `.lr03-*` addenda, the LR03 post-review addendum section) were NOT
read; every claim below was re-derived from source and re-executed.

Method: source review of `venue-editor.ts`, `order-core.ts`, `commerce.ts`,
`resale.ts`, `accounts.ts`, `rails.ts`, `partners.ts`, `index.ts`,
`auth.ts`, `seats.ts`, `fraud.ts`, `seed.ts`, `db.ts`; then a fresh
negative-test battery written from scratch and executed against the REAL
HTTP route wall on isolated fixtures (`/tmp/tht-s05.db`, `/tmp/tht-s06.db`,
port 3024, fresh boot per file, per `tests/README.md` rules 1–4):

- `mini-services/engine-core/tests/s05-venue-ownership.test.ts` — 15 tests, 95 expect() calls
- `mini-services/engine-core/tests/s06-financial-consistency.test.ts` — 14 tests, 171 expect() calls

Commands (real results captured in §3): `cd mini-services/engine-core &&
bun test tests/s05-venue-ownership.test.ts` / `… s06-financial-consistency.test.ts`.
All DB-state and zero-delta assertions read the engine's own tables
(`tiers`, `seats`, `holds`, `orders`, `ledger_events`, `webhook_receipts`,
`gift_cards`, `admission_rights`, `pass_claims`, `rails_state`,
`event_owners`, `venue_map_revisions`) via the in-process handle. The
engine's own conservation/liability surfaces (`/api/ops/stats` as admin,
`/api/giftcards/liability-check`) were used as independent oracles.
Additional one-off HTTP probes (scratch files, deleted after evidence
capture — only the two battery files remain in the tree) verified the
horizontal-authorization findings in §2/S06 with real requests.

## 2. Findings by concern

### S05 — Venue ownership

**Verdict: PASS**

Independently reproduced every required negative behavior through the route
wall, with zero state delta asserted after every refusal:

- **Cross-promoter 403 (GET+PUT).** `assertWriteScope`/`assertReadScope`
  (venue-editor.ts:303–317): a second promoter (`demo-loi-01`, u_loi_01)
  PUT on a `demo-promoter`-owned house → 403 `FORBIDDEN`; GET → 403; the
  stored map byte-identical, revision count, owner row and tier sums
  unchanged (S05.05/S05.06). Staff keep the collaboration READ (200);
  staff cannot write (write scope is owner|admin, S05.07).
- **First-write ownership.** Seeded houses are unowned (`event_owners`
  empty on the fresh fixture); the first PUT claims (S05.04, owner row +
  revision filed in one transaction); a genuine `Promise.all` first-write
  race between two different promoters yields exactly one 200 + one 403,
  a single owner row and a single revision row, and the surviving map is
  the winner's payload (S05.11). `POST /api/promoter/events` records the
  creator at birth (index.ts:1084–1086) — consistent with the module docs.
- **Revision conflict 409.** Stale `base_revision` → 409
  `VENUE_MAP_REVISION_CONFLICT` with the winner's map byte-identical
  (S05.08); the same guard resolves a concurrent same-owner race to
  exactly one 200 + one 409 (S05.10). Missing/non-integer `base_revision`
  → 400 `VALIDATION` before any write (S05.09). The guard is re-checked
  INSIDE the write transaction (venue-editor.ts:497–513), so races cannot
  interleave between pre-check and commit.
- **VENUE_MAP_LOCKED.** On the engaged lighthouse (corporate demo book:
  3 orders, ACTIVE/CONSUMED/EXPIRED holds, 10 rights) PUT → 409
  `VENUE_MAP_LOCKED` naming the engagement counters, zero delta
  (S05.12); and the "moment a single seat moves" lock: after ONE fan hold
  (2 seats) the owner's PUT with a CORRECT fresh base_revision is still
  409 `VENUE_MAP_LOCKED`, seats stay HELD, map/tiers untouched (S05.14).
- **Inventory conservation.** An accepted seat-level map replacement
  regenerates the inventory (`remaining == COUNT(FREE seats)` per tier,
  totals 120 across the new geometry) and the engine's own surfaces stay
  green (`/api/ops/stats`: `seat_conservation_ok`, `capacity_consistent`,
  zero negative rows) — with live engagement as well (S05.13/S05.14).
- **RBAC wall.** Unauthenticated PUT → 401, fan PUT → 403 with
  `required_role` (S05.01/S05.02), fan GET → 403 (S05.03) — all with zero
  claims/revisions filed.

Findings (none requiring a fix):

| Severity | Finding | Location | Note |
|---|---|---|---|
| INFO | `assertReadScope`'s unauthenticated-owned → 404 branch is unreachable via HTTP: the `normalizePath` RBAC wall 403s non-promoters first (index.ts:2829, auth.ts:51–53) | venue-editor.ts:303–309 | Defense-in-depth only; no exploit surface |
| INFO | Admin overwrite of a promoter-owned map is by design (owner\|admin scope) but remains concurrency-guarded: an admin with a stale base_revision still gets 409 (verified, S05.15) | venue-editor.ts:312–317 | Documented posture, not a defect |
| INFO | On a virgin GA house a PUT carrying `tiers` can set arbitrary `remaining` (clamped ≥ 0, capacity==remaining at rebuild) — but the engagement guard means no sold/held seat can ever be repriced or removed through this surface | venue-editor.ts:541–559 | Design consequence of "map is the inventory before first sale" |

Production exploitability: no cross-promoter write, no silent overwrite, no
engagement bypass found. All refusals were total (transactional re-checks
inside the write lock).

### S06 — Financial consistency

**Verdict: DEFECT-FIX-REQUIRED**

All mandated invariants were independently reproduced and hold (details
below), but the review found ONE horizontal-authorization defect on the
fan order journey that warrants a fix (F-1), plus one low-severity privacy
observation (F-2).

**F-1 (MEDIUM) — the hold and payment-intent steps do not verify that the
caller owns the order.**

- Evidence (real HTTP probes, fresh fixture, two distinct fans):
  - fan B holds fan A's fresh order → **201**, order row still
    `fan_user_id = u_fan`, state `HELD` (probe P1b);
  - fan B opens a payment intent on fan A's order → **201**
    (`PAYMENT_PENDING`, owner unchanged) (probe P2);
  - fan B sandbox-pays that intent → **200**, rights issued to A's name
    (probe P4).
- Source: `holdSeats(_user, …)` ignores the caller entirely
  (order-core.ts:240–243); `startPayment(user, orderId, rail)` performs no
    ownership check (order-core.ts:368–371); routes POST /api/holds and
    POST /api/payments/intents (index.ts:444–453, 500–517) pass the
    authenticated user straight through; POST /api/sandbox/pay
    (index.ts:521–530) checks auth but not order ownership.
- Production exploitability: any authenticated fan can (a) drive a
  VICTIM's order through hold→intent→(sandbox) pay, consuming the victim's
  hold TTL window and per-order journey (griefing/state-corruption), and
  (b) in the sandbox rails, complete another fan's purchase — passes land
  on the order's owner (fan_user_id), so this is an authorization gap on
  the money path rather than credential theft. In production the capture
  rides external PSP webhooks (G3 countersignatures), so B cannot mint
  money movement directly — but B can still corrupt order state
  (PAYMENT_PENDING, declines) on A's order. The conversational channel
  would NOT break under a route-level ownership check: channels.ts calls
  the same core functions with the SAME synthetic session principal that
  created the order (channels.ts:526–528, 592–594, 641–645).
- Recommendation: at the route wall (index.ts), for POST /api/holds, POST
  /api/payments/intents and POST /api/sandbox/pay, require
  `order.fan_user_id === user.id` unless `user.role` is staff/admin →
  403 `ORDER_NOT_YOURS`. Patch sketch in §4.

**F-2 (LOW) — GET /api/orders/:id answers unauthenticated.** Anyone holding
the (unguessable, 16-hex) order id reads the full order view incl. frozen
quote, seats and event (probe P3, 200). Capability-URL posture is a
legitimate pattern and no PII beyond amounts/seat labels is exposed;
recommend owner-or-authenticated-scoped read if the product posture
requires it. index.ts:455–460.

**Everything else in the S06 scope — verified PASS:**

- **Duplicate-hold (LR03 §7 regression):** retry on a live hold → 409
  `HOLD_EXISTS` with a FRESH valid captcha, and a full before/after
  snapshot (tier remaining, hold rows, order row incl. `updated_at`,
  ledger `hold_placed` count, intents, used-captcha rows) proved ZERO
  state delta (S06.02).
- **Seat race:** two fans racing the SAME explicit seat picks → exactly
  one 201 + one 409 `SEATS_TAKEN`; loser's order intact (NEW, no hold, no
  ledger event); inventory decremented exactly once; both contested seats
  HELD under the winner's hold id only (S06.03).
- **Last-unit race (unseated):** one 201 + one 409 `SOLD_OUT`, remaining
  0 and never negative, zero oversell (S06.04).
- **Checkout ownership binding:** orders land on the AUTHENTICATED fan
  (server-side binding in `createOrder`, order-core.ts:218/228); spoofed
  body `fan_user_id` is ignored; B's history never shows A's order
  (S06.01). (The hold/intent gap is F-1, above.)
- **Webhook HMAC walls (rails.ts):** flipped signature → 400
  `SIGNATURE_INVALID` with order untouched, no receipt, and
  `rails_state.rejected_webhooks` incremented; a mutated BODY under a
  valid signature is also rejected — the HMAC is message-bound
  (S06.05/S06.06). Verified capture via a correctly-signed paynow webhook
  → `captured`; byte-identical REPLAY with the same provider event id →
  `deduped:true / already_settled` with exactly ONE `payment_captured`
  ledger event, ONE receipt, ONE hold CONSUMED, ONE right issued
  (S06.07). Dedup key verified: `webhook_receipts PK (rail,
  provider_event_id)` (db.ts:133–139).
- **Gift-card liability (commerce.ts):** issue→redeem keeps
  `journal liability == Σ card balances` green at every step
  (S06.08); refusals are named (422 insufficient / 422 amount / 404
  unknown / 410 expired) with zero delta (S06.09); concurrent
  double-redeem of the full balance → exactly one redemption, balance 0,
  `REDEEMED`, one REDEEM txn row (S06.10). Tamper detection proven BOTH
  ways: an entire un-journaled card row (balance +7777, no journal pair)
  and a silent +123 balance bump on a live card each flip
  `/api/giftcards/liability-check` to `ok:false` with the journal
  unchanged; removal restores `ok:true` (S06.11) — the invariant
  (commerce.ts:385–395) detects, rather than trusts, the at-rest state.
- **Transfer replay (accounts.ts):** self-claim → 409 `TRANSFER_SELF`;
  claim → exactly one hand-off (old right TRANSFERRED, new right ACTIVE,
  chain + 1, exactly 2 rights for the order); replay by the winner AND by
  a third fan → 409 `ALREADY_CLAIMED` with zero further credential
  movement (S06.12); a genuine parallel claim race → exactly one 200 +
  one 409 and a single minted right (S06.13).
- **Partner webhook HMAC (partners.ts):** delivery signed via the
  message-bound `.update(`${t}.${payload}`)` (partners.ts:169); the
  staff verify endpoint recomputes over the STORED payload — honest
  delivery `match:true`; DB-tampered payload → `match:false` (expected ≠
  provided); forged signature (valid shape, wrong digest) → `match:false`
  (S06.14).

## 3. Negative-test inventory

Run commands: `cd mini-services/engine-core && bun test tests/<file>.test.ts`
(one file = one process = one fresh fixture). Actual results, 2026-11-26:

| file | test name | result |
|---|---|---|
| s05-venue-ownership.test.ts | S05.01 unauthenticated PUT on the venue-map surface is 401 | **pass** |
| s05-venue-ownership.test.ts | S05.02 fan-role PUT is 403 at the RBAC wall (no claim, no revision) | **pass** |
| s05-venue-ownership.test.ts | S05.03 fan-role GET of the venue-map surface is 403 (map console is promoter-class) | **pass** |
| s05-venue-ownership.test.ts | S05.04 first PUT claims the unowned house: 200 + owner row + revision 1 | **pass** |
| s05-venue-ownership.test.ts | S05.05 cross-promoter PUT on an owned house is 403 with ZERO state delta | **pass** |
| s05-venue-ownership.test.ts | S05.06 cross-promoter GET is 403; staff and admin retain the collaboration READ | **pass** |
| s05-venue-ownership.test.ts | S05.07 staff canNOT write an owned map (write scope is owner\|admin) | **pass** |
| s05-venue-ownership.test.ts | S05.08 stale base_revision PUT is 409 VENUE_MAP_REVISION_CONFLICT, zero delta | **pass** |
| s05-venue-ownership.test.ts | S05.09 missing / non-integer base_revision is 400 VALIDATION before any write | **pass** |
| s05-venue-ownership.test.ts | S05.10 concurrent competing PUTs (same owner, same base): exactly one 200 + one 409 | **pass** |
| s05-venue-ownership.test.ts | S05.11 concurrent first-write claims: exactly one 200, the other 403 — single owner, single revision | **pass** |
| s05-venue-ownership.test.ts | S05.12 PUT on an ENGAGED house is 409 VENUE_MAP_LOCKED, zero state delta | **pass** |
| s05-venue-ownership.test.ts | S05.13 seat-level map replacement regenerates inventory conservation (remaining == FREE seats) | **pass** |
| s05-venue-ownership.test.ts | S05.14 the moment a seat moves the map LOCKS: PUT after a hold is 409 with the hold intact | **pass** |
| s05-venue-ownership.test.ts | S05.15 admin may write an owned map (owner\|admin scope) — and only with a fresh base | **pass** |
| s06-financial-consistency.test.ts | S06.01 an order placed while authenticated lands on the AUTHENTICATED fan (spoof fields ignored) | **pass** |
| s06-financial-consistency.test.ts | S06.02 duplicate hold on the same order: 409 HOLD_EXISTS and ZERO state delta | **pass** |
| s06-financial-consistency.test.ts | S06.03 two fans race the SAME seat picks: one 201, one 409 SEATS_TAKEN, inventory moves once | **pass** |
| s06-financial-consistency.test.ts | S06.04 two fans race the LAST ticket: one 201, one 409 SOLD_OUT, remaining never negative | **pass** |
| s06-financial-consistency.test.ts | S06.05 tampered webhook signature: 400 SIGNATURE_INVALID, no capture, no receipt, counter incremented | **pass** |
| s06-financial-consistency.test.ts | S06.06 mutated BODY under a valid signature: rejected — the HMAC is message-bound | **pass** |
| s06-financial-consistency.test.ts | S06.07 webhook replay with the same event id: deduped, exactly ONE capture in the ledger | **pass** |
| s06-financial-consistency.test.ts | S06.08 gift card issue→redeem keeps the liability invariant green and the balance public surface masked | **pass** |
| s06-financial-consistency.test.ts | S06.09 redemption refusals are named and leave ZERO state delta | **pass** |
| s06-financial-consistency.test.ts | S06.10 concurrent double-redeem of the full balance: exactly one redemption lands | **pass** |
| s06-financial-consistency.test.ts | S06.11 un-journaled balance tampering is DETECTED by the engine's liability check | **pass** |
| s06-financial-consistency.test.ts | S06.12 transfer claim REPLAY is refused; the credential hand-off happens exactly once | **pass** |
| s06-financial-consistency.test.ts | S06.13 concurrent claim race on one open transfer: exactly one hand-off | **pass** |
| s06-financial-consistency.test.ts | S06.14 partner webhook delivery: HMAC verifies on the honest payload, FAILS on tampering | **pass** |

Totals: **29 tests, 29 pass, 0 fail** (95 + 171 expect() calls). One-off
evidence probes for findings F-1/F-2 (5 probes: P1b hold-hijack 201, P2
intent-hijack 201, P3 anon order read 200, P4 cross-fan pay 200 with rights
to the owner, P0 baseline) ran as scratch files and were deleted after
capture — they are findings evidence, not battery tests, because they
assert the CURRENT (defective) behavior rather than a negative expectation.

## 4. Proposed patches

NOT applied (reviewer may not modify product source) — sketches for the
implementing agent.

**F-1 — route-wall ownership check on the fan order journey**
(`mini-services/engine-core/src/index.ts`, POST /api/holds, POST
/api/payments/intents, POST /api/sandbox/pay):

```diff
 route("POST", "/api/holds", ({ body, user }) => {
   if (!user) return err("UNAUTHORIZED", "authentication required", 401);
+  const order = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(body?.order_id) as any;
+  if (order && order.fan_user_id !== user.id && user.role !== "staff" && user.role !== "admin") {
+    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
+  }
   const result = holdSeats(user, { … });

 route("POST", "/api/payments/intents", ({ body, user }) => {
   if (!user) return err("UNAUTHORIZED", "authentication required", 401);
+  const order = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(body?.order_id) as any;
+  if (order && order.fan_user_id !== user.id && user.role !== "staff" && user.role !== "admin") {
+    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
+  }
   const rail = body?.rail as RailId;

 route("POST", "/api/sandbox/pay", ({ body, user }) => {
   if (!user) return err("UNAUTHORIZED", "authentication required", 401);
   const intent = db.query("SELECT * FROM intents WHERE id = ? OR provider_txn_id = ?").get(body?.intent_id, body?.intent_id) as any;
   if (!intent) return err("NOT_FOUND", "intent not found", 404);
+  const order = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(intent.order_id) as any;
+  if (order && order.fan_user_id !== user.id && user.role !== "staff" && user.role !== "admin") {
+    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
+  }
```

Compat note: the conversational channel (channels.ts:592/641) calls the
core functions directly with the same synthetic principal that created the
order, so it is unaffected; POS/ops paths act as staff. A follow-up
negative test (`s06-…ORDER_NOT_YOURS`) should assert 403 + zero state delta
for a cross-fan hold/intent/pay attempt.

**F-2 (optional hardening) — scope the order read** (index.ts:455–460):

```diff
 route("GET", "/api/orders/:id", ({ params, user }) => {
   const id = params.id;
   const view = orderView(id);
   if (!view) return err("NOT_FOUND", "order not found", 404);
+  const row = db.query("SELECT fan_user_id FROM orders WHERE id = ?").get(id) as any;
+  if (row && (!user || (user.id !== row.fan_user_id && user.role !== "staff" && user.role !== "admin"))) {
+    return err("ORDER_NOT_YOURS", "this order belongs to another fan", 403);
+  }
   return json({ order: view });
```

(Watch for deliberate anonymous consumers — e.g. sandbox checkout
redirects — before adopting; capability-URL reads are a defensible
posture, hence LOW / optional.)

## 5. What could not be tested

- **Production PSP verification.** Only the sandbox rail walls
  (rails.ts `RAIL_SECRETS` demo values, e.g. the seeded
  `sandbox-paynow-secret`) could be exercised; the G3 production
  countersignature posture is out of the tree. The five sandbox rails not
  used in the battery (paypal, momo, mpesa, flutterwave, paystack_ng)
  share the same verified `verifyWebhook` shape (signature over raw body,
  rails.ts:200–307) — code-reviewed, not individually re-executed.
- **True process-level concurrency.** Bun's single-threaded event loop
  serializes handlers; the "parallel" `Promise.all` races exercise the
  conditional-UPDATE/transaction re-check guards as they are actually
  reachable over HTTP (exactly-one-winner outcomes), not multi-process
  write contention. SQLite file-level locking under multi-engine access
  is out of scope.
- **DRILL-status events** on the venue editor (no DRILL fixtures exist on
  a fresh seed) and the stripe 300s timestamp-tolerance branch
  (rails.ts:230) were not exercised.
- **Group-order and resale-claim journeys** (P2-S2/P2-S7 paths around the
  same money wall) are outside the two LR05 concerns; the transfer
  replay/claim surface (accounts.ts) is covered instead.
- **F-1 remediation cannot be regression-tested by me** — the patch is
  proposed, not applied; the implementing agent should add the follow-up
  negative test named in §4.
