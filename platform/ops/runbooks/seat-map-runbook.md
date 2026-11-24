# Runbook — seat-level pick (floor row 8, engine schema v2.7)

> **Scope:** interactive seat maps with seat-level selection — the fan-facing
> selection surface, the atomic seat claim, and the seat-carrying rotating pass.
> **Drill:** `P2M1` (drill catalog; POST /api/ops/drills/P2M1/run).
> **Design doc:** `platform/ops/reports/seat-level-pick-2026-11-24.md`.

## 1. The model (one paragraph)

The `seats` table (schema v2.7) is the per-seat display layer of a tier's
inventory. `tier.remaining` stays the single guarded counter — the money-side
invariant (capacity == remaining + allocated + sold + held) is unchanged. The
**conservation law** the seats add: for every seated tier,
`remaining == COUNT(seats WHERE status = 'FREE')`. `seats.ref` names the owner:
a hold id while HELD, an admission-right id once SOLD.

## 2. Seeding a seated house

- A curated/created event whose `venue_map_json` carries `seat_level: true`
  and sections with `rows`/`seats_per_row` derives real seat rows at creation
  (seed + `POST /api/promoter/events` with `seat_level: true`) — the map IS
  the inventory: `seedSeatsForEvent` sets `remaining = capacity = seat count`.
- Section.zone maps to the tier by zone **name or id**.

## 3. The fan path (web)

1. `GET /api/events/:slug` → `seat_level: true` → the fan journey renders the
   interactive SVG seat map (`GET /api/events/:slug/seats` for live statuses).
2. Tap seats: one price tier per order (a pick in another section switches the
   tier and clears picks), capped at the tier's per-order limit.
3. `POST /api/orders` with `seat_ids` → NEW (membership-validated only — the
   binding claim happens at the hold).
4. Captcha → `POST /api/holds` — **the atomic claim**: decrement + seat claim
   + hold row + the real-seat `hold_placed` ledger memo in ONE transaction.
   A lost race answers **409 SEATS_TAKEN** (zero side effects) → the fan
   re-picks on the refreshed map.
5. Pay on any market rail → capture flips the seats SOLD (ref = right id) and
   stamps `seat_label` on every issued right — the pass says
   `Stalls · Row B · Seat 4`, scans ADMITTED like any credential.

## 4. Channel parity (no picks — every other channel)

Conversational, group, corporate and POS orders on a seated tier claim
**best-available** seats deterministically (section/row/num order) inside the
same hold transaction — one order state machine across channels.

## 5. The lifecycle hooks (where seats move)

| Path | Seat movement |
|---|---|
| hold (any channel) | FREE → HELD (ref = hold id), with the decrement, in one tx |
| TTL expiry / corporate cancel / drill rollback | HELD → FREE, with the counter restore |
| capture (webhook wall · POS · group last share) | HELD → SOLD (ref = right id) + `seat_label` on the right |
| refund | rights revoked; seats STAY SOLD (the engine's standing posture — remaining is not restored on refund; conservation holds on both axes) |
| resale | the seat follows the right (chain_count +1, same seat, new holder) |

## 6. Standing invariant + monitoring

- `GET /api/ops/stats` → `seats: { seated_tiers, free, held, sold,
  conservation_ok, violations }` and `engine.seat_conservation_ok`.
- The monthly gate review and chaos-day runners treat `conservation_ok: false`
  as a RED indicator (48h founder escalation, view 25).

## 7. Named residuals (honest scope)

- Pooled allocations (`POST /api/promoter/allocations`) and comp pools refuse
  on seated tiers — 409, conservation never approximated.
- Offline POS walk-up pools (field float reservation + pool-draw sales) refuse
  on seated houses; the box office sells online-best-available instead.
- Seating a pooled comp/holdback house is a later landing (named in the report).
