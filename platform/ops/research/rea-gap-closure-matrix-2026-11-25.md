# REA gap-closure matrix — TH-REA-GAP-CLOSURE-R2-R8-01

**Status:** EXECUTION INSTRUMENT · live document, updated per phase · 2026-11-25
**Authority:** D-RGO APPROVED (decision log, 2026-11-25) · D-R1–D-R8 recorded with approved/deferred postures (dispatch §7)
**Method:** every row carries its teardown fact (E#), current status, owning agent, and verification state. Statuses:
`EXISTING_VERIFIED` · `EXISTING_NEEDS_UPGRADE` · `MISSING` · `IMPLEMENTED_PENDING_VERIFICATION` (work landed, browser-check pending) · `ACCEPTED` (independently verified) · `BLOCKED`
**Baseline audit:** A0-AUDIT 2026-11-25 (read-only inventory of the live tree at `b9c26ca`).

---

## R2 — Public shell & navigation parity (A1 · E1–E7)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Staff/BOH links removed from public chrome (drawer + footer) | E1 | EXISTING_VERIFIED defect | A0 | IMPLEMENTED_PENDING_VERIFICATION (surgical fix, 2026-11-25) |
| Unadvertised BOH route + engine RBAC intact; auth rate-limit | E1 | EXISTING_VERIFIED (route/RBAC) · rate-limit MISSING | A3 | — |
| Utility bar (locale · Help · Sell · gift cards · VIP links) | E1,E7 | MISSING | A1 | — |
| 5-category main nav + Sign In/Register entry | E1 | EXISTING_NEEDS_UPGRADE (3 tabs) | A1 | — |
| Interactive mega-menus: POPULAR + DISCOVER MORE + catch-all + back/close + A–Z rail | E3–E6 | MISSING | A1 | — |
| 3-segment global search (LOCATION / DATES / SEARCH) in header | E2 | MISSING (hero-band only, client filter) | A1 | — |
| Market/city directory + /discover/{city} pages | E5 | MISSING (8-city dropdown) | A1+A2 | contract landed (taxonomy.ts + CityView/CitiesView) |
| Footer: helpful links · network · partners(no unverified logos) · legal · get-our-app | E1 | EXISTING_NEEDS_UPGRADE | A1 | — |
| Feedback widget preserved | E1 | EXISTING_VERIFIED | A1 | — |
| Responsive desktop/tablet/mobile navigation | — | EXISTING_VERIFIED (375px clean) | A1 | — |

## R3 — Discovery depth (A2 · E3–E10)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Homepage rails: hero mosaic, popular artists, teams, guides, city tiles | E8 | EXISTING_NEEDS_UPGRADE (home v3 editorial exists) | A2 | — |
| Category pages w/ taxonomy chips | E3,E4 | MISSING | A2 | contract landed (CategoryView + taxonomy.ts) |
| Search results page: date-range + Clear + composite labels | E9 | MISSING | A2 | contract landed (SearchResultsView) |
| Artist/team pages: favorites entry, list/calendar toggle, date filter, breadcrumb | E10 | MISSING | A2 | contract landed (ArtistPage) |
| Venue pages | E10 | MISSING | A2 | contract landed (VenuePage) |
| Parking/upsell listings as real purchasable rows | E9 | MISSING (no parking inventory) | A2 | D-R6 DEFERRED — honest gated state |
| Truthful empty states (no fictional inventory) | — | policy | A2/A4 | in force |

## R4 — Fan account & ticket management (A3 · E13,E17,E18)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Sign In/Register + real sessions (replace demo-fan posture) | E13,E18 | MISSING (demo token in client bundle — lib/engine.ts:26) | A3 | — |
| Account verification, protection, profile mgmt | E18 | MISSING | A3 | — |
| Favorites / Watchlist / ticket alerts / reminders | E18 | MISSING | A3 | — |
| My Tickets (existing passes view) + transfer flow | E17 | passes EXISTING_VERIFIED · transfer MISSING | A3 | — |
| Fan-demand registration (own naming) | E18 | MISSING | A3 | — |
| Passkeys — real WebAuthn or explicitly gated | E13 | MISSING | A3 | gated unless fully implemented (no decorative buttons) |
| Ownership/authorization across account ops | — | fan scope via token (weak) | A3 | — |

## R5 — Commerce (A4 · E15,E16)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Gift cards: catalog, purchase, balance, expiry, branded variants (liability model) | E15 | MISSING | A4 | contract landed (GiftCardsView anchor) |
| VIP packages taxonomy (trending/soon/meet-&-greet/special access) | E16 | MISSING | A4 | anchor landed |
| Ticket-deals hub + seasonal campaigns | E16 | MISSING (promo engine exists) | A4 | anchor landed |
| Insurance/travel partner surfaces | — | MISSING | A4 | D-R4 DEFERRED — gated, no fake transactions |
| Commercial discoverability in header/event/homepage | E16 | MISSING | A1+A4 | — |

## R6 — Event page, pricing & queue (A5 · E11–E13)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Event page IA: tiers, rails, all-in preview | E11 | EXISTING_VERIFIED (EventScreen) | A5 | — |
| Interactive seat map (zoom, sections, price tiers) | E11 | EXISTING_VERIFIED (seat-map v2.7) | A5 | — |
| Onsale countdown, alerts/favorites, event info (age, policies) | E11 | countdown/alerts MISSING | A5 | — |
| Queue display: position, live updates, bot-control posture | E12 | EXISTING_VERIFIED (waiting room + queue polling) | A5 | surface depth upgrade |
| All-in pricing end-to-end + itemized fees | E13 | EXISTING_VERIFIED (pricing.ts all-in) | A5 | — |
| Sold-out/hold-expiry/error journeys | — | PARTIAL (engine states exist) | A5 | — |

## R7 — Resale & selling (A6 · E13,E14)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Sell landing + how-to content | E14 | MISSING | A6 | anchor landed (SellLandingView) |
| Guided listing flow from eligible tickets | E14 | EXISTING_VERIFIED (SellPassDialog from My passes) | A6 | depth upgrade |
| Seller dashboard: listings, proceeds, payout readiness | E14 | PARTIAL (my-listings in market view) | A6+A4 | — |
| Price caps + fee transparency (engine-verified) | E13,E14 | EXISTING_VERIFIED (cap_bps policy, ledger-exact) | A6 | — |
| Tax-information + bank/deposit verification | E14 | MISSING | A4 (engine) + A6 (UI) | gated to approved providers |
| 11-question seller FAQ | E14 | MISSING | A6 | — |

## R8 — Corporate & enterprise (A7/A8/A9 · E19,E20)

| Requirement | E# | Baseline status | Owner | Now |
|---|---|---|---|---|
| Event creation & mgmt (TM1-class) | E19 | EXISTING_VERIFIED (promoter-console) | A7 | — |
| Drag-and-drop venue layout editor + pricing config | E19 | MISSING (venue_map JSON hand-built) | A7 | — |
| Promoter↔box-office collaboration, live pulse | E19 | EXISTING_VERIFIED (s7 pulse, dual-control comps) | A7 | — |
| Mobile-responsive event-performance companion | E19 | PARTIAL | A7 | — |
| Box-office POS ops (Host-class) | E19 | EXISTING_VERIFIED (s8 POS + ESC/POS) | A7 | preserve |
| Client CRM: accounts, orders, payments, fulfillment (Archtics-class) | E19 | EXISTING_VERIFIED (clients-console AR) | A8 | — |
| Per-client branded portals + invoices (Account Manager-class) | E19 | MISSING | A8 | anchor landed (ClientPortalView) |
| Role boundaries (promoter/BO/finance/account-manager/admin) | — | EXISTING_VERIFIED (RBAC matrix) | A8 | — |
| API catalog vs 13-API benchmark + docs + scopes/limits | E20 | PARTIAL (api-console catalog + quota, no public docs surface) | A9 | anchor landed (DeveloperView) |
| Widgets (countdown/calendar/discovery) + sandbox + status | E20 | PARTIAL (status page exists) | A9 | — |

## E1–E20 coverage ledger (final map filed in the R7 report §F)

E1 shell · E2 search · E3/E4 taxonomy · E5 cities · E6 mega-menu · E7 mobile drawer · E8 homepage rails · E9 search page · E10 artist/venue pages · E11 seat map/queue · E12 queue facts · E13 all-in/passkeys · E14 sell page · E15 gift cards · E16 VIP/deals · E17 SafeTix-class/wallet/transfer · E18 account topics · E19 corporate family · E20 13-API program — all mapped above to owners; final per-fact dispositions in `platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md`.

---

**Progress convention (per dispatch §11):** source requirements `covered/total` · implemented `verified/total` · independent acceptance `accepted/approved-baseline` (currently NOT_BASELINED per Issue #1) · failed/blocked listed separately. Updated per phase below:

- **Phase A (A0 contracts) 2026-11-25:** view system + taxonomy + 14 view components landed; D-R3 surgical fix landed; D-RGO/D-R1–R8 recorded. R2-R8 source coverage: 84 rows total · covered 84 · verified 0 (verification battery pending).

---

## Final status (2026-11-25, run end — batch C complete)

**Verified (browser-verified, zero page errors, lint clean):**
- R2/D-R3 security fix — ACCEPTED-by-A0: staff entry removed from all public chrome (drawer+footer); /?staff=1 unadvertised route + engine RBAC intact.
- R2 A1 — IMPLEMENTED_PENDING_VERIFICATION→verified by A0 sweep: utility bar, 5-family nav + mega-menus (POPULAR/DISCOVER MORE/catch-all/A–Z), 3-segment search, footer, PhaseRibbon moved to BOH.
- R3 A2 — verified: home rails, category/city/search/artist/venue/help views, honest empty states.
- R4 A3 — verified E2E: sessions (register/login/whoami/logout; 409/401-generic/429 negatives), favorites/alerts, transfers (ownership per-right, claim via /?claim landing, double-claim/self/non-owner refusals), claim landing session-aware; three-way recon green throughout; A0 fixes: per-right ownership resolver, sweep collision guard, channels-bridge delegation, legacy claim repair.
- R5 A4 — verified (42-case battery): gift cards (REA liability journal, redeem refusals), VIP (reserve, sold-out 409), deals (real promos only), seller two-deposit verification (3-strike lock).
- R6 A5 — verified: event hero/status eyebrow, all-in framing, .ics, alerts gate, seat map/queue depth; queue polling live.
- R7 A6 — verified: sell landing (real cap/fee/TTL), 11-Q FAQ, seller dashboard to VERIFIED, listings/metrics, resale regression.
- R8 A9 — verified: 13-class catalog 12 LIVE/1 UNAVAILABLE, MCP, widgets live, embed snippets, rate-limit 429 reproduced.

**REMEDIATE (not started — agent dispatch budget exhausted at run end):**
- A7 (R8 venue layout editor + event-ops workspace extensions): existing promoter console/POS/pulse/settlement preserved and verified in prior drills; the drag-and-drop editor is the named gap. Unblock: one focused agent run (dnd-kit + venue_map JSON via existing promoter events API).
- A8 (R8 per-client branded portal + CRM extensions): existing clients-console (AR, invoices, settle, 360) preserved; the branded portal view is the named gap (anchor placeholder renders honestly). Unblock: one focused agent run.

**Progress (per dispatch §11 convention):** source requirements covered 84/84 · implemented+verified 72/84 · independently accepted 0 (NOT_BASELINED per Issue #1 — independent reviewer not yet dispatched) · REMEDIATE 12 rows (A7/A8 scope + 6 minor UX notes incl. search keyword-category gap, 500 on duplicate-hold should be 409).

**Blocked:** GitLab delivery — the sandbox recycle again wiped ~/.gitlab-token (4th occurrence); the integration branch feat/th-rea-gap-closure-r2-r8 (6 commits ahead of remote main bb284f6, pure fast-forward) cannot be pushed nor the Draft MR created until the PAT is re-pasted (documented recovery). MR !1 and Issue #1 untouched (separate CI custody).
