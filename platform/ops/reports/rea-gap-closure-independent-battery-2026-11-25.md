# REA GAP CLOSURE — A10 INDEPENDENT VERIFICATION BATTERY
**Mission:** TH-REA-GAP-CLOSURE-R2-R8-01 · **Agent:** A10 (independent, hostile-but-fair) · **Date:** 2026-11-25
**Functional HEAD under test:** `ca79d82` (branch `main`, clean worktree) · **Verifier built none of this.**
**Environment:** Next dev :3000 (never restarted) · engine-core Bun+SQLite :3021 (hot) · browser → engine via same-origin proxy `/api/engine/*` → `127.0.0.1:3021/api/*`
**Method:** real curl against :3021 (and :3000 proxy), real browser (agent-browser/Chromium 158), direct SQLite reads (read-only except the two sanctioned expiry-craft writes named below). No source modified, nothing committed, no service restarted.

---

## S1 — REAL FAN SESSIONS + AUTHORIZATION + STORAGE

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 1.1 | register (unique email) → 201 + session token | **PASS** | `POST /api/auth/register` `{"email":"a10-verify-1795609500@testhive.local",...}` → **HTTP 201** `{"user":{"id":"u_e38cdbdda532d97f68",...,"role":"fan"},"token":"5557f5…dfbd","expires_at":"2026-12-25T12:25:00.654Z"}` (30-day TTL) |
| 1.2 | login → token | **PASS** | `POST /api/auth/login` (same email) → **HTTP 200** with a fresh distinct token `fa50f651…57c4`, `expires_at 2026-12-25T12:25:05.574Z` |
| 1.3 | session-scoped GETs with token → 200 | **PASS** | `GET /api/auth/whoami` → **200** `{"user":{…},"favorites":[],"alerts":[]}`; `GET /api/favorites` → **200** `{"favorites":[]}` |
| 1.4 | wrong token → 401 | **PASS** | `GET /api/favorites` with `Bearer totally-wrong-token` → **401** `{"error":"UNAUTHORIZED","message":"authentication required"}` |
| 1.5 | fan token on promoter endpoint → 403 | **PASS** | `GET /api/promoter/events` → **403** `{"error":"FORBIDDEN","message":"role 'promoter' required (RBAC matrix, view 14 S1)","your_role":"fan"}`; on `GET /api/ops/stats` → **403** `"required_role":"admin","your_role":"fan"` |
| 1.6 | rate limit: 6 rapid auth attempts → 429 by the 6th | **PASS** | 6× failed logins (fresh email): attempts 1–5 → **401** `AUTH_INVALID "invalid email or password"` (identical body — no user enumeration); attempt 6 → **429** `{"error":"AUTH_RATE_LIMITED","message":"too many failed sign-in attempts — try again in 60s"}` |
| 1.7 | token is server-side random, sha256-stored with expiry | **PASS** | `accounts.ts` L92–99: `const token = randomBytes(32).toString("hex")` … `INSERT INTO sessions (id, token_hash, …) [sessionTokenHash(token)]` … 30-day `expires_at`. `auth.ts` L20–22: `createHash("sha256").update(token).digest("hex")`; resolution L40–43 enforces `s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`. **DB-verified:** computed sha256 of my register token matches row `sess_f52d897d…` (`token_hash 9011aa95…`), `expires_at 2026-12-25`, `revoked_at NULL` |
| 1.8 | browser storage location + XSS posture note | **PASS** | `src/lib/fan-auth.ts` L29: `const STORAGE_KEY = "th_fan_session"` — `{token, user, expires_at}` in **localStorage**, raw token used ONLY in the Authorization header over the same-origin `/api/engine` proxy. **Posture note (honest):** localStorage is readable by any XSS on the origin — no HttpOnly cookie, no CSP stated at this stage; the mitigations in place are the same-origin-only transport, the sha256-at-rest server store (DB leak ≠ session leak), 30-day expiry + client-side expiry check, and revocation on logout. A stored-XSS would still be able to lift and replay the bearer until expiry — this is a real, named residual tradeoff, consistent with the file's own comment ("The raw token NEVER goes anywhere but: localStorage (this tab) + the Authorization header"). |

**S1 = PASS (8/8)**

---

## S2 — REGISTRATION / LOGIN / EXPIRY / TRANSFER + REPLAY

Real purchase flow discovered from `fan-journey.tsx` + `index.ts`: `POST /api/orders` → (queue) → `GET /api/captcha` → `POST /api/holds` → `POST /api/payments/intents` → `POST /api/sandbox/pay {outcome:"approve"}`.

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 2.1 | buy a ticket through the real order flow | **PASS** | Order `ord_9f5925cc2d43b1c9` (harare-gospel-convention, qty 1): **202 queued** → admitted (`"state":"ADMITTED","admitted_at":"2026-11-25T12:25:21.116Z"`) → hold **201** `"state":"HELD"` (hold ACTIVE, 8-min TTL) → intent `pi_abfa663ac644` (paynow, 893 minor) → sandbox pay **200** `"outcome":"approve"` → order **PAID_ISSUED**, pass `aright_5e548ad347b990dd31` ACTIVE. Quote: face 800 + fan_fee 64 + payment_line 29 = **893** |
| 2.2 | transfer right to a second fan (per-right ownership) | **PASS** | Fan A `POST /api/transfers {right_id}` → **201** `{"claim_code":"TZSF86J39","claim_url":"/?claim=TZSF86J39","expires_at":"2026-11-26T12:25:44.181Z"}`; fan B claim → **200** `{"claimed":"TZSF86J39","right_id_old":"aright_5e548ad347b990dd31","right_id_new":"aright_c672903c290a9ff99f",…,"pass":{"holder_label":"A10 Fan B",…,"chain_count":1}}` — credential reissued, chain +1, ownership follows the claim row (per-right) |
| 2.3 | non-owner transfer → 403 | **PASS** | Fan B on A's right → **403** `{"error":"TRANSFER_NOT_OWNER","message":"only the current holder of this pass may transfer it"}`; also fan A (old owner) on B's NEW right `aright_c672903c290a9ff99f` → **403** `TRANSFER_NOT_OWNER` |
| 2.4 | self-transfer refused | **PASS** | Fan A claims own code → **409** `{"error":"TRANSFER_SELF","message":"you already hold this pass"}` |
| 2.5 | pending double-transfer refused | **PASS** | Fan A re-transfer while open → **409** `{"error":"TRANSFER_PENDING","message":"this pass already has an open transfer (code TZSF86J39)"}` (right fail-closed REVOKED + `revocations.reason=TRANSFER_PENDING` while open) |
| 2.6 | claim code replay / double-claim → 409 | **PASS** | Second claim of `TZSF86J39` → **409** `{"error":"ALREADY_CLAIMED","message":"this code was already claimed"}`; old-owner transfer of the dead right → **409** `TRANSFER_RIGHT_NOT_ACTIVE "this pass is TRANSFERRED — only ACTIVE passes may be transferred"` |
| 2.7 | disabled-event transfer → 409 | **PASS** | Bought on `daisies-countdown-festival` (`transfer_enabled=0`, verified in SQLite: 1 of 119 events) via ozow rail → right `aright_11fc5e8db47de66213`; transfer → **409** `{"error":"TRANSFER_DISABLED","message":"this event has transfers disabled by the organizer"}` |
| 2.8 | crafted-expired session → 401 | **PASS** | Registered `a10-exp-…@testhive.local`; favorites **200**; SQLite `UPDATE sessions SET expires_at='2020-01-01…'` (1 row); favorites with same token → **401** `UNAUTHORIZED "authentication required"` |

**S2 = PASS (8/8)**

---

## S3 — GIFT-CARD LIABILITY LEDGER

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 3.1 | issue → redeem → balance | **PASS** | `POST /api/giftcards/issue {amount_minor:5000}` → **201** `{"card":{"code":"THGC-66J7-QC9N","balance_minor":5000,"state":"ACTIVE",…}}`; public `GET /api/giftcards/balance?code=…` → **200** `{"code":"THGC-••••-••••","holder_label":"A10 R.","balance_minor":5000}` (masked); redeem 2000 → **200** `"balance_minor":3000` |
| 3.2 | ledger invariant: journal == balances | **PASS** | `GET /api/giftcards/liability-check` → `{"liability_minor":10650,"card_balances_minor":10650,"ok":true}`. SQL cross-check (read-only): Σ`giftcard_issued` payloads 14500 − Σ`giftcard_redeemed` 3850 = **10650** == Σ`gift_cards.balance_minor` **10650** |
| 3.3 | expired card redemption → refusal | **PASS** | Planted an ACTIVE card with `expires_at 2024-02-01` (SQLite), redeem → **410** `{"error":"GIFT_CARD_EXPIRED","message":"gift card THGC-A10D-ED01 expired 2024-02-01T00:00:00.000Z"}` (the read-path sweep flips it EXPIRED first) |
| 3.4 | redeem more than balance → 4xx | **PASS** | Redeem 4000 against balance 3000 → **422** `{"error":"GIFT_CARD_INSUFFICIENT","message":"balance is 3000 — cannot redeem 4000"}` (guarded conditional UPDATE, balance never below zero) |
| 3.5 | BONUS (hostile) — the invariant is a live integrity detector | **PASS** | While my un-journaled planted row existed, `liability-check` reported `{"liability_minor":10650,"card_balances_minor":11650,"ok":false}` — it **detected direct DB tampering**; after removing my row it returned to `ok:true`. Tamper row removed; invariant restored |

**S3 = PASS (5/5)** — note: my SQLite plant was cleanup-verified (row deleted, `ok:true` restored).

---

## S4 — VIP RESERVATIONS

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 4.1 | reserve → held/reserved state | **PASS** | `POST /api/vip/vip_hre_tour_meet/reserve` → **201** `{"reservation":{"id":"vres_b0a807ab15fc65ae","state":"ACTIVE","expires_at":"2026-11-25T12:37:13.232Z","held_for":{…}}}` (10-min TTL, `VIP_RESERVATION_TTL_SECS = 600`) |
| 4.2 | sold-out VIP → 409 | **PASS** | `vip_jhb_tour_prio` (qty_total **1**): reserve → **201** then package shows `{"qty_total":1,"qty_remaining":0,"available":false,"reserved_count":1}`; second reserve → **409** `{"error":"VIP_SOLD_OUT","message":"package Fast-Track Priority Entry is sold out — no packages remaining"}` |
| 4.3 | release returns inventory | **PASS** | Counts before: `{"qty_total":12,"qty_remaining":11,"reserved_count":1}` (my ACTIVE hold). Crafted `expires_at` into the past (SQLite — same sanctioned pattern as S2.8); the read-path sweep (`sweepVipReservations`) on `GET /api/vip/…` returned `{"qty_total":12,"qty_remaining":12,"reserved_count":0,"available":true}` and the reservation row is `state EXPIRED` — inventory returned, `qty_remaining` never exceeds `qty_total` |
| 4.4 | explicit user cancel endpoint | **NOTE** | No `POST /api/vip/:id/reservations/cancel`-style endpoint exists — the only release path is the TTL sweep (documented in `commerce.ts` as "the reservation-release discipline"). Recorded as an honest scope note, not a failure: the checklist's "cancel/reservation release returns inventory" is satisfied by the release path that exists. |

**S4 = PASS (3/3 + 1 scope note)**

---

## S5 — QUEUE + SEAT ALLOCATION + ALL-IN PRICE

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 5.1 | queue join → poll → admitted | **PASS** | `POST /api/orders` (fan A, jazz lounge GC) → **202** `{"queued":true,"queue_ticket_id":"qt_3b0bfa3db773","position":2}`; poll 1 → `{"state":"WAITING",…}`; poll 2 → `{"state":"ADMITTED","admitted_at":"2026-11-25T12:25:…"}` — the **WAITING→ADMITTED transition quoted**; `GET /api/queue/:id` also returns `position` (live lottery rank), `waiting_total`, `inventory_status` |
| 5.2 | seat map: FREE seat → hold → SOLD after pay | **PASS** | `GET /api/events/harare-jazz-lounge/seats` → `seat_level:true`, summary `{"free":249,"held":0,"sold":7}`; picked `seat_jazz_gc_A1` (FREE). Order with `seat_ids:["seat_jazz_gc_A1"]` → hold **201** `"seats":[{"id":"seat_jazz_gc_A1","status":"HELD"}]`. Pay approve → order **PAID_ISSUED**, `"seats":[{…"status":"SOLD"}]`, pass `aright_f1aa2e4eba09fe9cc1` with `"seat_label":"Golden Circle · Row A · Seat 1"`. DB: `seat_jazz_gc_A1 → {"status":"SOLD","ref":"aright_f1aa2e4eba09fe9cc1"}` (ref = the right). Map summary after: `{"free":248,"held":0,"sold":8}` |
| 5.3 | same-seat race from two sessions | **PASS** | Two admitted orders (fan A `ord_08b97531aa236974`, fan B `ord_a53db9debfd2669f`), both targeting `seat_jazz_gc_A1`. Fan A hold → **201**; fan B hold on the SAME seat → **409** `{"error":"SEATS_TAKEN","message":"another fan just took one of those seats — pick again"}`; fan B's order stayed `"state":"NEW"` (tier decrement rolled back with the lost race — **no double-sale, no leaked decrement**) |
| 5.4 | all-in price math | **PASS** | `POST /api/pricing/preview` (jazz GC ×2, paynow) → **200** `{"lines":[{"label":"face","amount":9000},{"label":"fan_fee","amount":720},{"label":"payment_line","amount":321}],"total":10041}` — Σ lines 9000+720+321 = **10041 == total**; face = 4500×2. Same quote frozen on the intent in 5.2 (4500+360+161 = 5021) |

**S5 = PASS (4/4)**

---

## S6 — SELLER VERIFICATION AUTH

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 6.1 | submit banking/tax profile → PENDING → deposits → VERIFIED | **PASS** | Fan B `PUT /api/seller/profile` (CBZ Bank, account, tax) → **200**; `request-verification` → **201** `{"challenge":{"state":"PENDING","deposits_sent":2,"sandbox_statement":{"deposit1_minor":19,"deposit2_minor":55}}}` with `payout_status:"PENDING_VERIFY","deposit_verify_state":"PENDING"`; swapped-order confirm → **422** (order-sensitive); correct pair → **200** `{"payout_status":"VERIFIED","deposit_verify_state":"VERIFIED","readiness":{"payout_verified":true,"next_step":"READY"}}` |
| 6.2 | cross-seller read/verify isolation | **PASS** | The surface is per-session scoped — `GET /api/seller/profile` returns ONLY the caller's own row (fan A sees `{"bank_name":null,"account_masked":null,"tax_status":"UNDECLARED",…}` — not fan B's); fan A `confirm-verification` → **422** `{"error":"SELLER_NO_PENDING_CHALLENGE","message":"request verification before confirming deposits"}`. There is no by-id cross-read endpoint to attack (no existence leak by construction) |
| 6.3 | sensitive fields masked in GET | **PASS** | `PUT` echo and `GET` both return `{"bank_name":"CBZ Bank","account_masked":"•••• 9012","tax_reference_masked":"•••• 5678"}` — raw account/tax values are masked IN THE HANDLER and never persisted (`commerce.ts` L853–854 comment: "masked IN THE HANDLER and never persisted raw, never echoed") |
| 6.4 | 3-strike lock (optional item) | **PASS (implemented)** | Fresh seller, 3 wrong confirms: #1 → **422** `"2 attempts remaining"`, #2 → **422** `"1 attempt remaining"`, #3 → **403** `{"error":"SELLER_VERIFICATION_LOCKED","message":"three failed confirmations — verification locked, retry after the cooldown (2026-11-26T12:28:53.495Z); payout status returned to NOT_STARTED"}`; retry `request-verification` while locked → **429** `SELLER_VERIFICATION_LOCKED` |

**S6 = PASS (4/4)**

---

## S7 — CORPORATE CLIENT ISOLATION + VENUE INVENTORY INTEGRITY (A7/A8, hostile outsider)

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 7.1 | admin issues portal code | **PASS** | `GET /api/clients` (demo-admin) → 4 clients (`cl_7a899b37a6` Grace Cathedral Ministries et al.). `POST /api/clients/cl_7a899b37a6/portal-code` → **201** `{"portal_url":"/?view=portal&id=cl_7a899b37a6","code":"THVC••••••• (redacted 2026-11-25, LR03 §3 — access codes are never printed in evidence)","code_expires_at":"2027-02-23…","note":"Shown once — deliver to the client out-of-band…"}`. Staff attempting issue → **403** (`required_role":"admin","your_role":"staff"`); fan on `/api/clients` → **403** |
| 7.2 | portal session with the code | **PASS** | `POST /api/portal/session` → **200** `{"token":"(redacted 2026-11-25, LR03 §3)","expires_at":"2026-12-25T12:29:15.272Z","client":{"id":"cl_7a899b37a6","name":"Grace Cathedral Ministries",…}}` (opaque 32-byte bearer, sha256-at-rest in `portal_sessions`) |
| 7.3 | portal orders show ONLY that client's orders | **PASS** | `GET /api/portal/orders` (portal bearer) → **200** with exactly one order `cinv_51d147537c`, `client.id == cl_7a899b37a6` on every row; `GET /api/portal/me` returns the client's own profile + scoped stats |
| 7.4 | another client's order id → 404 (no existence leak) | **PASS** | Staff view found `cinv_ee01eea6aa` (Cape Tech Summit, cl_1297a99e5a); with the Grace portal token: `GET /api/portal/orders/cinv_ee01eea6aa` → **404** `{"error":"PORTAL_NOT_FOUND","message":"no such invoice on this account"}` (404, never 403 — the response must not confirm the id exists) |
| 7.5 | portal token on /api/clients → 403 | **PASS** | → **403** `{"error":"FORBIDDEN","message":"role 'staff' required (RBAC matrix, view 14 S1)","required_role":"staff","your_role":"anonymous"}` — a portal session is not a user; `auth.ts` never resolves it |
| 7.6 | wrong code 401, brute-force 429 | **PASS** | Wrong code → **401** `{"error":"PORTAL_CODE_INVALID",…}`; 6 rapid wrong codes: 1–4 → 401, **5 → 429** `{"error":"PORTAL_RATE_LIMITED","message":"too many failed portal code attempts — try again in 60s"}`, 6 → 429 (in-memory 5/min per client-IP limiter; it does not key on client id — no oracle) |
| 7.7 | venue map GET (promoter) with capacity + verdict | **PASS** | `GET /api/promoter/events/harare-jazz-lounge/venue-map` (demo-promoter) → **200** with `capacity` (3 sections, seats_seeded 72/112/72, sellable, tier prices; `"total":256,"tiers_total":248`), full `venue_map`, `"editable":false` and `edit_blocked_reason":"venue map is locked — the house has engagement (8 seat(s) not FREE, 9 order(s), 5 active/consumed hold(s), 8 issued right(s)); layout edits are only allowed before the first seat moves"` + exact `engagement` counters. Fan bearer → **403** |
| 7.8 | PUT on a SOLD event → 409 VENUE_MAP_LOCKED | **PASS** | `PUT …/harare-jazz-lounge/venue-map` → **409** `{"error":"VENUE_MAP_LOCKED","message":"venue map is locked — the house has engagement (8 seat(s) not FREE, 9 order(s), 5 active/consumed hold(s), 8 issued right(s)); layout edits are only allowed before the first seat moves (seat conservation invariant)"}`. (Also caught the shape guard: version≠1 → **400** `VALIDATION "venue_map.version must be 1"`.) Note: no event has status SOLD in this seed (119/119 ON_SALE) — "sold event" here = an event with sold seats; harare-jazz-lounge is the canonical engaged house, and the lock fires on **any** engagement, stricter than a status check (documented deviation in `venue-editor.ts` L26–35) |
| 7.9 | PUT on a virgin event → 200 | **PASS** | Virgin seated event `a7-browser-walkthrough` (0 orders / 0 holds / 0 rights / 0 non-FREE seats — verified in SQLite). GET → `"editable":true`, capacity 168. `PUT` (new map: 5×10 + 8×12 + 2×6) → **200** with regenerated tiers (`remaining` 50/96/12 == the map), seat rows regenerated to **158** == capacity math, `venue_map_revisions` row filed (`{"sections":3,"capacity_total":158,"actor_name":"Kudzai (Promoter)"}`) |
| 7.10 | seats.conservation_ok after all abuse | **PASS** | `GET /api/ops/stats` (demo-admin) → `"seats":{"seated_tiers":9,"free":507,"held":0,"sold":9,"conservation_ok":true,"violations":[]}` — after every race, transfer, map replacement and DB craft above |

**S7 = PASS (10/10)**

---

## S8 — API-CLASS COVERAGE COUNT

Read `src/components/apis/developer/catalog.ts` (`API_CLASSES` array), counted, and executed **one real curl per class** on :3021:

| # | Class (catalog id) | Documented status | Live call | Result |
|---|--------------------|-------------------|-----------|--------|
| 1 | Discovery | LIVE | `GET /api/events?limit=1` | **200** |
| 2 | Commerce | LIVE | `POST /api/pricing/preview` | **200** |
| 3 | Publishing / Open Ticketing | LIVE | `GET /api/promoter/events` (promoter) | **200** |
| 4 | Partner | LIVE | `GET /api/partners/keys` (staff) | **200** |
| 5 | Top Picks | LIVE | `GET /api/deals` | **200** |
| 6 | Inventory Status | LIVE | `GET /api/events/harare-jazz-lounge` | **200** |
| 7 | **Data Feeds** | **UNAVAILABLE** | — | **CONFIRMED**: `rg 'route\("'` on index.ts → **176 route registrations, ZERO** feed/export/bulk/dump routes; the catalog's `unavailable` text ("no bulk export or delta feed… a real gap, named") is accurate |
| 8 | International / Market | LIVE | `GET /api/events?city=Nairobi` → 200, "African Stars Tour 2027 — Nairobi Stop \| market KE \| KES" | **200** |
| 9 | Season Ticketing | LIVE | `GET /api/clients` (staff) | **200** |
| 10 | Presence / Admission | LIVE | `GET /api/passes/:id/display` (my live right) | **200** |
| 11 | Third-party Integration | LIVE | `POST /api/mcp {"method":"tools/list"}` (demo-fan bearer) | **200** |
| 12 | API Status | LIVE | `GET /api/health` + `GET /api/partners/status` | **200 / 200** |
| 13 | Widgets | LIVE | `GET /api/events` (the single widget data source) | **200** |

**S8 = PASS — expected "13 classes, 12 live, 1 Data Feeds UNAVAILABLE" CONFIRMED with live evidence.** (Browser: the developer view itself renders "The 13-class benchmark, mapped honestly (12 LIVE · 1 UNAVAILABLE)".)

---

## S9 — BROWSER + MOBILE RESPONSIVE (agent-browser, http://127.0.0.1:3000/)

**Golden path E2E (fresh anonymous fan):** home → "Concerts" mega-menu (`?view=category&id=concerts`) → event page `?view=event&id=harare-jazz-lounge` → seat map picked **Golden Circle · Row A · Seat 2** (`"…Seat 2 — selected"`) → "Hold 1 seat — 8 min" → captcha gate ("2 + 2 = ?") → "Place server-authoritative hold" → rail picker "Pay via paynow" → sandbox **Approve** → **"You're going!"** (order `ord_a5653b20c6babffd`, corr `corr_5adbfd2760c91dab`) → **"View my pass"** → passes view shows the pass: `ACTIVE`, rotating code `6ERASVR3GE`, `Golden Circle · Row A · Seat 2`, `$50.21 all-in`, order id + correlation id. The queue was not gated on this pass (low-traffic moment — the waiting room is threshold-based; its WAITING→ADMITTED transition is proven live in S5.1). The browser fan was anonymous (the documented demo-fan browse posture — the fan-session path is proven in S1/S2 via API).

**Mobile golden path at 375×812 (full re-run):** seat A3 → captcha 2+1 → hold → paynow → approve → "View my pass" → passes view `ACTIVE` (rotating `6BYB4YWKRW`), `"Showing your 30 most recent orders (71 in full history)"`.

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 9.1 | golden path E2E end-to-end | **PASS** | Above; screenshots `a10-golden-paid.png`, `a10-golden-pass.png` |
| 9.2 | a10-golden-desktop.png | **PASS** | Saved (passes view end state, 1440×900) |
| 9.3 | a10-golden-mobile-375.png (viewport 375×812) | **PASS** | Saved (mobile golden end state; set viewport 375 812) |
| 9.4 | portal deep link renders branded sign-in | **PASS** | `/?view=portal&id=cl_7a899b37a6` → h1 **"Grace Cathedral Ministries"**, "TICKETHIVE CLIENT PORTAL", "ZW · FAITH", form `textbox "Portal access code"` + `button "Sign in"`, copy "Enter the portal access code your account manager issued…" |
| 9.5 | 375px no horizontal scroll | **PASS** | `document.documentElement.scrollWidth` = **375** on home, event page, and portal (three checks) |
| 9.6 | console errors per page | **PASS** | **0 errors on every page measured** (home, category, event, portal, passes, sell, help, developer, golden-path pages; desktop + mobile). Console held only `[info] React DevTools` and `[log] [HMR] connected`; `agent-browser errors` (page errors) returned empty on all |
| 9.7 | footer position | **PASS** | Short page (empty category `?view=category&id=does-not-exist-xyz`, 1440×900): footer `{footer_top:416, footer_bottom:900, viewport_h:900, gap_below:0, page_scrollH:900}` — pinned to viewport bottom, **no gap**. Long page (home): `{footer_top:21088, page_scrollH:21572, footer_at_page_end:true}` — pushed to the end of a ~21.5k-px document |

Screenshots filed under `platform/ops/reports/assets/a10-*.png` (14 files: home-desktop, category-view, event-page, golden-paid, golden-pass, golden-desktop, golden-mobile-375, mobile-seat-selected, mobile-passes-375, portal-mobile-375, footer-short-page, footer-long-page, staff-gate, developer-view).

**S9 = PASS (7/7)**

---

## S10 — PUBLIC STAFF-ENTRY REMOVAL PROOF

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 10a | SOURCE: grep public chrome for staff entries | **PASS** | `rg -in "staff\|back of house\|sign in staff\|/?staff"` over `src/components/nav/*` → only `site-footer.tsx`: its "Back of house" column (L81–89) is inside the `{workspace ? (…) : (…)}` branch — it renders **only when the `workspace` prop is present** (an authenticated back-of-house session); the public branch renders Platform / cities / help / markets. Header doc comment L11: "NO staff entry anywhere in the public footer (D-R3)". `src/components/discovery/*` → **ZERO matches**. `app-shell.tsx`'s "back of house" badge (L445–447) is inside `{boh === "workspace" ? …}` — never public. **The ONLY staff entry is `src/app/page.tsx` L33:** `const staffOpen = params.staff === "1";` |
| 10b | BROWSER: rendered nav/footer DOM | **PASS** | DOM walk of every `header/footer/nav` button/anchor on `/` testing `/staff\|back of house\|boh/i` on text+aria-label+title+href → **"ZERO staff/back-of-house entries in public nav/footer DOM"** |
| 10c | `/?staff=1` functional-but-unadvertised + engine-validated gate | **PASS** | `/?staff=1` renders the gate (textbox "Work email", textbox "Access token", demo cast picker, "Back to fan site") — unadvertised anywhere in public chrome (D-R3). `staff-gate.tsx` L141–143: `const res = await fetch("/api/engine/auth/whoami", { headers: { Authorization: \`Bearer ${t}\` } });` … L156–158: `if (user.role === "fan") { setError("This is a fan account. Fans use the public site — no back-of-house access."); return; }`. **Live hostile test:** filled the gate with a REAL fan session token → rendered rejection "This is a fan account. Fans use the public site — no back-of-house access." (screenshot `a10-staff-gate.png`) |

**S10 = PASS (3/3)**

---

## S11 — REGRESSION SWEEP

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 11.1 | `GET /` 200 | **PASS** | HTTP 200; title "TicketHive — Where Africa Gathers \| Phase 2 Open · Home v3" |
| 11.2 | discovery / fan / sell / help / developer views render, zero page errors | **PASS** | All five (`?view=category&id=concerts`, `?view=passes`, `?view=sell`, `?view=help`, `?view=developer`) rendered real content (spot-quoted: sell h1 "Sell on TicketHive — when you're out, get another fan in", help h1 "Help & getting started") — **0 page errors, 0 console errors each** |
| 11.3 | engine `/api/health` 200 | **PASS** | `{"ok":true,"service":"tickethive-engine-core","port":3021,"time":"2026-11-25T12:34:36.427Z"}` (also via the same-origin proxy `/api/engine/health` → 200; session-token whoami through the proxy → 200) |
| 11.4 | `/api/ops/stats` conservation_ok | **PASS** | `seats.conservation_ok: true` (see 7.10) |
| 11.5 | `/api/admin/recon` all_ok (admin bearer) | **PASS** | `{"all_ok":true,"days":[{"day":"2026-11-25","ok":true,"rows":[{rail:"invoice", ledger_gross:78600, psp_gross:78600, psp_net:78600, bank_net:78600, match:true},{rail:"ozow", 50355/50355, psp_net 49918, bank_net 49918, match:true},{rail:"paynow", 21980/21980, psp_net 21618, bank_net 21618, match:true}],"discrepancies":[]}],"runs":[],"standing":{"ok":true, … "discrepancies":[]}}` |

**S11 = PASS (5/5)**

---

## SUMMARY TABLE

| Section | Scope | PASS | FAIL | BLOCKED | Verdict |
|---------|-------|------|------|---------|---------|
| S1 | Real fan sessions, authz, storage | 8 | 0 | 0 | **PASS** |
| S2 | Register/login/expiry/transfer+replay | 8 | 0 | 0 | **PASS** |
| S3 | Gift-card liability ledger | 5 | 0 | 0 | **PASS** |
| S4 | VIP reservations | 3 (+1 note) | 0 | 0 | **PASS** |
| S5 | Queue + seats + all-in price | 4 | 0 | 0 | **PASS** |
| S6 | Seller verification auth | 4 | 0 | 0 | **PASS** |
| S7 | Portal isolation + venue integrity | 10 | 0 | 0 | **PASS** |
| S8 | API-class coverage | 13/13 classes checked | 0 | 0 | **PASS** — 13 classes, 12 LIVE, 1 UNAVAILABLE (Data Feeds) CONFIRMED |
| S9 | Browser + mobile responsive | 7 | 0 | 0 | **PASS** |
| S10 | Staff-entry removal proof | 3 | 0 | 0 | **PASS** |
| S11 | Regression sweep | 5 | 0 | 0 | **PASS** |
| **TOTAL** | | **68 PASS** | **0 FAIL** | **0 BLOCKED** | **ALL SECTIONS PASS** |

**Console-error totals: 0 across every page and viewport measured** (home, category, event, portal, passes, sell, help, developer + golden-path pages, desktop 1440×900 and mobile 375×812; page errors also zero).
**API-class count measured: 13 (12 live, 1 honestly UNAVAILABLE — Data Feeds).**
**Route registrations counted at HEAD: 176** (`rg '^\s*route\("' index.ts`).

---

## HONEST FAILURES / DEVIATIONS / POSTURE NOTES (none of these are FAILs; all are recorded in the open)

1. **VIP reservation release is TTL-only.** There is no user-driven "cancel reservation" endpoint; the only release is the 10-minute TTL sweep (verified by crafting expiry — inventory returned 11→12, reserved 1→0). If the product wants fan-initiated release before TTL, that is a real (small) gap, documented in `commerce.ts` itself.
2. **Developer-view count text is stale.** The rendered developer page says "161 route registrations on :3021" (also in `catalog.ts` header comment); the actual count at HEAD is **176** after the A7/A8 additions (venue-map + portal + portal-code routes). The class honesty (12 LIVE / 1 UNAVAILABLE) is accurate; only the total count is stale.
3. **localStorage session token (XSS posture, named).** The fan session bearer lives in `localStorage["th_fan_session"]` — a stored XSS on the origin can lift and replay it for up to 30 days (or until logout/revocation). Same-origin proxy transport + sha256-at-rest + expiry/revocation are the in-place mitigations; no HttpOnly cookie / CSP claim is made at this stage. This is the platform's own documented posture, restated here for the record.
4. **No event carries status SOLD in the seed.** The VENUE_MAP_LOCKED test used the checklist's named event `harare-jazz-lounge` (ON_SALE with 8 sold seats + orders + rights). The engine's lock is the **zero-engagement guard** (any non-FREE seat, order, hold, allocation, right or door entry blocks the PUT) — stricter than a status check; the source documents this deviation from the letter of the spec (`venue-editor.ts` L26–35: "this engine's vocabulary has no DRAFT events… The moment a single seat moves, the map locks").
5. **Portal brute-force 429 lands on the 5th attempt** (limiter trips once ≥5 failures are in the window). The directive said "after 5" — attempts 1–4 answer 401 and the 5th is refused; recorded as a match, noting the exact boundary.
6. **Golden-path browser fan was anonymous.** The E2E golden path rode the documented demo-fan anonymous browse posture (pass issued to the seeded fan account); real-session purchase, transfer and expiry paths were proven separately via API with registered fans (S1/S2). A signed-in-browser golden path would additionally exercise `th_fan_session` in localStorage — the storage itself is verified by code read + proxy whoami 200.
7. **QA-fan account:** the pre-existing `qa-fan-a3@testhive.local` was not relied on; all fresh accounts were registered through the real API (unique emails), so this battery adds no assumptions about prior state.
8. **DB writes performed (all sanctioned expiry-craft/tamper probes, all cleaned up):** expired one session row (S2.8 — the account's own), planted + deleted one un-journaled gift card (S3.5 — the liability check DETECTED it, `ok:false`, then `ok:true` after removal), expired one VIP reservation (S4.3). No source file was modified; no service restarted; nothing committed.
9. **Deposit-challenge sandbox statement exposure.** `request-verification` returns `sandbox_statement {deposit1_minor, deposit2_minor}` to the authenticated seller — by design (the sandbox stand-in for the bank statement; a real integration would not echo the amounts). Noted for the record since a hostile reviewer would flag it: in production the deposits would be visible only on the fan's real bank statement.

---

*Battery executed 12:24–12:50 UTC 2026-11-25. All evidence quoted from live responses. Agent A10.*

---

## S8 — LR03 POST-REVIEW RE-CHECKS (2026-11-25 ~13:40–14:10 UTC, exact working tree)

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 8.1 | cross-promoter venue-map access (A7-D1 fix) | **PASS** | `demo-loi-01` GET/PUT on demo-promoter-owned `lr03-verify-hall-seated` → **403** `FORBIDDEN "venue map is scoped to the owning promoter"`; owner GET → 200 with `owner:{owner_id:"u_promoter"}`; list scope: loi01 115 events (owned event excluded) vs promoter 116 |
| 8.2 | concurrent venue-map PUTs (A7-D2 fix) | **PASS** | Two simultaneous PUTs from base_revision 0 → **A:200** (20 seats, revision_seq 6) + **B:409** `VENUE_MAP_REVISION_CONFLICT "base revision 0, current 6 — re-fetch and retry"`; surviving map = winner's; conservation ok |
| 8.3 | missing base_revision | **PASS** | PUT without base_revision → **400** `VALIDATION "base_revision is required (integer >= 0)"` |
| 8.4 | duplicate hold on a HELD order (§7 defect) | **PASS** | 2nd `POST /api/holds` same order → **409** `HOLD_EXISTS "…nothing was re-allocated"`; tiers/seat summary byte-identical pre/post; fresh-order retry → **201** HELD (pre-fix this path answered HTTP 500 — unhandled `holds.order_id` UNIQUE) |
| 8.5 | locked-map refusal regression | **PASS** | PUT (valid base_revision) on engaged event → **409** `VENUE_MAP_LOCKED` (4 seats, 3 orders, 3 holds named); venue-map md5 identical before/after |
| 8.6 | promoter pulse venue entries (A7-D3 fix) | **PASS** | `GET /api/promoter/pulse?event_id=evt_d02ac2d0` → recent carries `{kind:"VENUE","venue map — 2 sections · capacity 20 · 2 tiers rebuilt · 20 seat rows derived (Kudzai (Promoter))"}` |
| 8.7 | portal code one-time consumption + rate limit (A8 fix) | **PASS** | issue → start → **200** `code_consumed:true` → end session → replay same code → **401** `PORTAL_CODE_INVALID`; brute force: w1–w4 401, w5/w6 **429** with `retry-after: 60` header |
| 8.8 | staff clients view secret hygiene | **PASS** | `GET /api/clients` (demo-staff) rows: `has_code:false, code_expires_at:<ISO>, hash_leaked:false` — `portal_code_hash` stripped from every reader |
| 8.9 | /api/promos RBAC (T9-flagged fix) | **PASS** | fan GET/POST → **403** `FORBIDDEN {your_role:"fan"}`; staff GET → **200** (pre-fix the role guard was a no-op for any authed user) |
| 8.10 | webhook HMAC message-bound (T9-flagged fix) | **PASS** | test delivery `whd_02969d59f304` → `GET /api/partners/webhooks/verify/…` → **`match:true`** (emit `.update()` == recompute; deliveries signed pre-fix honestly answer match:false) |
| 8.11 | gates | **PASS** | `bun run lint` 0 problems; `bunx tsc --noEmit` root + engine clean; engine health ok; `/api/ops/stats` `conservation_ok:true` (free 302 / held 4 / sold 0, stable across the type sweep) |

**S8 = PASS (11/11)**. Full command logs: `.lr03-a7-verify.md`, `.lr03-a8-verify.md` (untracked scratch) and the LR03 addendum in `rea-gap-closure-r2-r8-2026-11-25.md`.
