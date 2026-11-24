# Floor row 8 — seat-level pick, interactive seat maps (engine schema v2.7)

**PHASE** | Phase 2 build lane · the P2-S6 window (decision memo filed 2026-11-24) | **FLOOR ROW 8 — CLEARED** | **NEXT:** the dispositioned floor rows standing at 10 — row 30 (wallet passes, sequenced behind the TWA ship by the V6 memo) and row 80 (TWA store build, founder D-V6 GO + Play Console) ride the P2-S6 window; 60/71–73 owner-side; 88 the credential landing; the Phase 2 exit review waits its bars (run-rate ✓ · 3/3 go-lives ✓ · VERIFY confirmations + dispositioned-row re-audit pending)

**Stage:** floor row 8 — the last unblocked below-floor capability (founder standing directive: *the plan is the minimum, the Ticketmaster benchmark, don't go lower*)
**Status:** CLEARED — drill P2M1 PASS 9/9 · full battery 18/18 post-change · browser-verified golden path + the race banner + 375px both themes · lint clean
**Governing:** Venture Blueprint views 27–31 (the 53-row capability floor — row 8: "Interactive seat maps (seat-level selection) | Inventory | Must"; the TM teardown names the technical shape: custom canvas/SVG renderer + structured JSON map data) · the Phase 1 exit disposition ("venue maps render today; seat-level pick = Phase 2 polish, rides the P2-S6 window") · view 32/R4 (one order state machine across channels) · view 12 (captcha-gated atomic hold) · view 13 (the rotating pass) · Rule R7 (proof).

---

## 1. What was built

**The engine (schema v2.7 — additive, battery-safe):**

- **`seats` table** — one row per physical seat on a seated tier: section, row,
  seat number, status (FREE/HELD/SOLD) and `ref` (the owning hold id while
  HELD, the admission-right id once SOLD). `admission_rights` gains
  `seat_label` (the pass carries its seat); `orders` gains `seat_ids_json`
  (the fan's explicit picks, bound only at the hold). Seated rows exist only
  where the venue map says `seat_level: true` — every existing event keeps the
  proven tier-level path byte-for-byte (the whole 17-drill battery ran green
  unchanged before P2M1 joined it).
- **The conservation law:** for every seated tier, `remaining == FREE seat
  count`. tier.remaining stays the single guarded counter; the seats are the
  per-seat display layer of the same inventory. Enforced by construction at
  every mutation site and asserted by a standing read model surfaced at
  `GET /api/ops/stats` (`seats.{free, held, sold, conservation_ok, violations}`)
  — and the monthly gate review + chaos-day runners now treat
  `seat_conservation_ok: false` as a **RED indicator** (48h escalation, view 25).
- **The live map API:** `GET /api/events/:slug/seats` — sections (priciest
  first) with tier id/name/price/limit/remaining, rows, per-seat id + status,
  and house summary. `GET /api/events/:slug` declares `seat_level`.
- **The atomic seat claim (order-core.holdSeats, the seat branch):** the
  guarded tier decrement, the seat claim (the fan's explicit picks, or
  best-available for every pick-less channel), the hold row and the
  `hold_placed` ledger memo — which now carries the REAL seat labels
  ("Stalls · Row B · Seat 4", not the synthetic `tier#N`) — land in ONE
  transaction. A lost race throws, the whole hold rolls back: **409
  SEATS_TAKEN, zero side effects** — never a leaked decrement, never a
  double-held seat.
- **Channel parity (R4/view 32):** group holds, corporate invoice holds and
  POS sales claim best-available seats deterministically (section/row/num
  order) inside their existing transactions; conversational orders ride the
  same order-core path. ONE money path, every channel, seats included.
- **Seat-carrying passes:** `issueRights` now assigns the order's claimed
  seats to the issued rights inside every capture transaction (web webhook
  wall · POS cash sale · group last-share issuance) — seats flip SOLD
  (ref = right), each right carries `seat_label`; the pass display, My-passes
  cards, the claim-landing wallet cards and the order view all render it; the
  gate scan admits a seated pass like any credential (P2M1 proves it).
- **Lifecycle hooks:** TTL expiry, corporate cancel and the drill kill-switch
  release claimed seats with the counter; refunds keep the engine's standing
  posture (rights revoked, inventory NOT restored — seats stay SOLD,
  conservation holds on both axes); resale transfers the right and the seat
  follows it.
- **Generalization:** `POST /api/promoter/events` accepts `seat_level: true`
  (+ per-zone rows/seats_per_row) — self-service event setup (floor row 51)
  can open a seated house; the seed grows a curated public demo: **Harare Jazz
  & Soul Lounge** (Reprieve Theatre, 3 sections, 256 seats — Golden Circle
  6×12, Stalls 8×14, Balcony 6×12), the map IS its inventory.

**The fan surface (web/PWA):**

- **`src/components/fan/seat-map.tsx`** — the custom **SVG renderer** over the
  engine's structured JSON map data: sections as cards (stage strip behind the
  priciest block), rows with labels, seats as status-colored circles (FREE
  outline · HELD warn · SOLD struck · SELECTED gold), a shared legend, zoom
  controls, per-section horizontal scroll on narrow screens, live refresh
  (races happen — the honest re-pick). Accessibility: every seat is a
  focusable group with a section-qualified aria-label ("Stalls — Row B Seat
  4 — available"), Enter/Space toggles, aria-pressed state; sold seats are
  non-interactive images.
- **The journey integration:** seat-level events replace the tier card list
  with the map (its sections ARE the price tiers); one price tier per order
  (a pick in another section switches tiers and clears picks), the pick count
  capped by the per-order limit; the sticky purchase panel shows "N selected"
  and "Hold N seats — 8 min"; the picks ride `POST /api/orders`
  (`seat_ids`); the checkout renders the order's seats as status chips
  (HELD warn → SOLD ok) under the title, the PAID_ISSUED panel lists the
  seat labels, and a lost race renders the honest banner ("another fan just
  took one of those seats — pick again… you were never charged") with the
  back-to-map recovery. My-passes and the claim-landing wallet cards carry
  the seat under the holder label (Armchair icon).

## 2. What this changes

- **UI:** seated events (the jazz demo today; any promoter-created
  `seat_level` house) sell by seat, not by quantity — the map is the
  selection surface on desktop and 375px. Unseated/GA events are untouched.
- **Functionality:** per-seat inventory with the same zero-oversell
  construction (atomic conditional claims), honest race semantics, and
  seat-carrying rotating credentials end-to-end (map → hold → rail → pass →
  gate).
- **Floor accounting:** the 53-row P1 floor moves **42 → 43 delivered** (10
  dispositioned) — the P1 exit's "seat-level pick = Phase 2 polish" is
  delivered. The G1 FTO posture: an original SVG renderer over our own JSON
  schema with our own claim semantics (the teardown's "custom canvas/SVG
  renderer; structured JSON map data" is the *shape*, not the code) — the
  seat-maps patent-attention row rides the existing G1 counsel review.

## 3. Verification (R7)

| Check | Result |
|---|---|
| Drill **P2M1** | **PASS 9/9 · run_29ea4453fb26** (first fire FAIL 8/9 — a too-strict null-vs-undefined assertion on the sweep probe; mechanics were already green; fixed, re-run PASS; run_b674852a299e the honest FAIL stays in the vault) — the seated house derives (map IS the inventory, 112 + the 256-seat public demo) · the live map API · the explicit pick held atomically (real-seat memo, 72→70) · the race 409 SEATS_TAKEN zero side effects · capture flipping seats SOLD with seat-carrying rights · channel parity (best-available Stalls · Row A · Seat 1) · the pass display + gate ADMIT · TTL release (seats return with the counter, order EXPIRED) · at-rest invariants + capacity + seat conservation + recon |
| **Full battery** | **18/18 PASS post-change** — D1 · D2 · D3 · D4 · CD1 · FD1 · S6 · S7 · S8 · GA1 · P2W1 · P2R1 · P2KE1 · P2NG1 · P2GH1 · P2G1 · P2C1 · **P2M1** (the engine restarted clean via ensure-engine.sh; the reseed regrew the demo book incl. the jazz house) |
| Browser — golden path | `?event=harare-jazz-lounge` → the SVG map renders (per-seat buttons, section-qualified labels) → pick GC Row B 4+5 → "Hold 2 seats" → captcha → HELD (seat chips warn + countdown) → paynow intent → Approve → **PAID_ISSUED** with "Golden Circle · Row B · Seat 4 · Golden Circle · Row B · Seat 5" → My-passes cards carry the seat labels |
| Browser — the race | two fresh sessions pick the same free Stalls B4/B5; the faster fan holds; the slower fan's hold answers the honest banner ("another fan just took one of those seats… you were never charged") — screenshot filed |
| Browser — responsive | 375px: `scrollWidth == clientWidth == 375` (zero page overflow; sections scroll internally); zoom controls; screenshots at desktop + 375px + Dark theme |
| Browser — errors | `page errors: []` on every visit; console clean (one transient dev hydration warning on a mid-session navigation, not reproducible on reload, absent from the plain home) |
| Engine stats | `seats: { seated_tiers 9, free 579, held 2, sold 11, conservation_ok: true, violations: [] }` — the standing invariant green after the whole battery + browser flows |
| Lint | clean (`bun run lint`, zero findings) |
| Screenshots | `assets/seat-level-pass-2026-11-24.png` (My-passes with seat labels) · `assets/seat-level-mobile-375-2026-11-24.png` · `assets/seat-level-dark-2026-11-24.png` · `assets/seat-level-race-banner-2026-11-24.png` — agent-browser captures of this app, in-session |

## 4. Honest residuals

- **Pooled allocations + comp pools refuse on seated tiers** (409) and
  **offline POS walk-up pools refuse on seated houses** — the honest refusals
  keep conservation exact; seating a pooled comp/holdback house is a later
  landing (the lighthouses and field kit ride GA houses; FD1 unaffected).
- **Refunds do not return seats to saleable inventory** — the engine's
  standing posture since S5 (rights revoked, remaining untouched); the seats
  match it. A "resell returned seats" posture is a named future decision.
- The map's row geometry is generated (rows × seats_per_row, section/row/num
  order) — curved/perspective venue art and per-seat pricing are future
  polish, not floor rows.
- Drill fixture houses accumulate per run (status DRILL, out of public
  discovery) — consistent with every existing drill fixture.

## 5. Registries updated in the same commit

`platform/ops/phase2-runway.md` (row 8 DELIVERED in the P2-S7 table + the
checklist line: 42→43 of the 53-row floor delivered) · clearance ticker
(`src/components/ops/track-a-console.tsx`: the **R8** entry with proof link) ·
`platform/ops/gate-review/gates.json` (updated line) · drill catalog (P2M1 +
runbook) · the gate-review + chaos-day runners (the seat-conservation red
indicator) · seed (the jazz house) · runbook
`platform/ops/runbooks/seat-map-runbook.md` (this file's companion).

*Filed under R7 — floor row 8, the last unblocked below-floor capability, delivered at drill depth. The 53-row floor now reads 43 delivered + 10 dispositioned (30 · 60 · 71–73 · 80 · 88), every disposition naming its landing.*
