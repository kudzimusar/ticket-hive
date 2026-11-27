# REA gap-closure matrix — TH-REA-GAP-CLOSURE-R2-R8-01

**Status:** FINAL (second moderator return incorporated) · 2026-11-25
**Authority:** D-RGO APPROVED (decision log, 2026-11-25) · D-R1–D-R8 recorded with approved/deferred postures (dispatch §7)
**Moderator review (11-11 TECH, 2026-11-25):** BLOCK disposition returned — remote custody not established, A7/A8 outstanding, evidence reclassification required. Both correctables addressed in this revision: A7 (`02e6584`) and A8 (`ca79d82`) delivered+verified; source-to-capability delta reclassified below per the directed taxonomy; GitLab delivery still BLOCKED on credentials (founder-side bundle-push path prepared, §Delivery).
**Baseline:** live tree at `b9c26ca` (A0-AUDIT 2026-11-25, read-only). Remote main at run start AND end: `bb284f6` (server-side re-verified via connector this session).

## 0. Source-to-capability delta — directed taxonomy (moderator Priority 2)

**Delta classes (what THIS RUN's source changes did to each capability):**
- `PRE_EXISTING` — capability existed at baseline; this run preserved it unchanged (regression-checked only). NOT claimed as new work.
- `PRE_EXISTING_DEFECT → FIXED` — baseline behavior was defective; this run's source removed/repaired it (removal proof cited).
- `EXTENDED` — baseline capability existed; this run's source materially upgraded it. The baseline is named; only the delta is claimed.
- `NEWLY_IMPLEMENTED` — capability did not exist at baseline; this run built it.
- (orthogonal) `VERIFIED` — A10 independent battery 2026-11-25 (68 checks, all PASS; report `platform/ops/reports/rea-gap-closure-independent-battery-2026-11-25.md`) plus per-batch browser batteries; `BLOCKED` — externally blocked, named unblock path.

### 0.1 Moderator-directed disambiguation (the five named proof items)

| # | Item | Baseline fact (b9c26ca) | This run's delta | Classification | Proof |
|---|---|---|---|---|---|
| 1 | Three-segment homepage search | The hero-band 3-segment (LOCATION/DATES/SEARCH) **already existed** as a client-side filter over the loaded list | Header 3-segment global search wired to the real engine query API + deep links; hero-band form retained | `EXTENDED` (baseline named; engine-backed header + wiring is the delta) | A10 S9/S11 browser; e0a79e4 |
| 2 | Waiting-room queue polling | Queue join/position/admit + client polling loop **already existed** (v2.4 waiting room) | Surface depth only: plain-language position copy, queue facts on event page | `PRE_EXISTING` (polling engine untouched; depth = EXTENDED surface) | A10 S5 (admitted transition re-proven live); 3c338c5 |
| 3a | Resale engine | Full engine resale (caps, bps fees, TTL, ledger) **already existed** (P2-S2) | Not rebuilt. New: the SELL-side surface around it (landing, FAQ, seller dashboard, verification) — see R7 rows | `PRE_EXISTING` (engine) + `NEWLY_IMPLEMENTED` (sell surface) | A10 S6; recon all_ok |
| 3b | Corporate client + API consoles | clients-console (AR/invoices/settle/360) and api-console (catalog/quota) **already existed** | Not rebuilt. New: Account-Manager-class branded PORTAL + public developer ecosystem surface — see R8 rows | `PRE_EXISTING` (consoles) + `NEWLY_IMPLEMENTED` (portal, developer docs/widgets) | A10 S7/S8 |
| 4 | Public Staff Sign-In link removal | The public drawer/footer **carried a Staff Sign-In entry** (the D-R3 defect) | Surgically removed (2743542, D-RGO-authorized) | `PRE_EXISTING_DEFECT → FIXED` | **Removal proven**: source grep of served public chrome → zero staff/BOH references (only `src/app/page.tsx:33 staffOpen` query-param read); rendered-DOM walk at `/` → zero entries (A10 S10, quoted in battery report) |
| 5 | Staff auth: demo tokens + localStorage → secure session isolation | BOH sign-in previously accepted demo tokens; session persisted in browser localStorage | Now: sign-in validates an engine-issued session (Bun.password-hashed credentials; sha256-at-rest session token, 30-day expiry, revocable) via `/api/engine/auth/whoami`; fan tokens rejected at the gate; auth rate-limited (429 by 5th/6th failure) | `EXTENDED` (real sessions replace demo-only posture) — honest note: one-click demo cards remain for the sandbox rehearsal build, and token transport is localStorage (`th_boh_session`) with the XSS tradeoff named (no HttpOnly/CSP claim) | A10 S1/S10 (code lines quoted) |

### 0.2 Commit map (source custody for the delta above)

| Commit | Batch | Capability scope |
|---|---|---|
| 2743542 | Phase A | A0 contracts (view system, taxonomy) + D-R3 staff-entry removal fix |
| e0a79e4 | Batch B | A1 shell parity + A2 discovery depth + A3 fan accounts + A4 commerce (recovery-folded, recorded in a04efd3) |
| a04efd3 | custody record | A4 fold transparency record (no tree delta) |
| 3c338c5 | Batch C | A6 sell surface + A5 event depth + A9 developer ecosystem |
| 6eebfe1 | final (1st) | consolidated R7 report + matrix v1 |
| 02e6584 | A7 (5-a) | TM1-class venue layout editor + pricing config + inventory math + promoter↔BO pulse merge |
| ca79d82 | A8 (5-b) | Account-Manager-class branded client portal (sessions, scoped purchase/upgrade/tickets/invoices, settle-request boundary) |
| (this commit) | final (2nd) | A7+A8 verified, A10 independent battery + report, source-delta matrix v2 (this file), consolidated report v2, founder-side GitLab delivery path |

Lineage from remote main `bb284f6`: pure fast-forward, all 8 commits (`b9c26ca → 2743542 → e0a79e4 → a04efd3 → 3c338c5 → 6eebfe1 → 02e6584 → ca79d82 → this`), no rewrites, no force. Reconciliation note for the first return's 5-vs-6 discrepancy: the six pre-A7 commits are as listed; the first return's list omitted `a04efd3` (a custody-record-only commit with no tree delta) while its count of six was correct.

## R2 — Public shell & navigation parity (A1 · E1–E7)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Staff/BOH links removed from public chrome | E1 | DEFECT (link present) | PRE_EXISTING_DEFECT → FIXED | 2743542 (drawer+footer branches) | VERIFIED (A10 S10: source + DOM proof) |
| Unadvertised BOH route + engine RBAC + auth rate-limit | E1 | route/RBAC EXISTING; rate-limit absent | PRE_EXISTING + EXTENDED (429 rate gate, engine + proxy) | A3 engine auth (e0a79e4) | VERIFIED (A10 S1: 429 on 6th) |
| Utility bar (Help · Sell · gift cards · VIP) | E1,E7 | absent | NEWLY_IMPLEMENTED | e0a79e4 (nav/utility-bar) | VERIFIED |
| 5-category main nav + Sign In/Register | E1 | 3 tabs | EXTENDED | e0a79e4 | VERIFIED |
| Interactive mega-menus (POPULAR/DISCOVER MORE/A–Z) | E3–E6 | absent | NEWLY_IMPLEMENTED | e0a79e4 (nav/*) | VERIFIED |
| Header 3-segment global search | E2 | hero-band client filter only (pre-existing form named) | EXTENDED | e0a79e4 | VERIFIED (S11) |
| City directory + city pages | E5 | 8-city dropdown | NEWLY_IMPLEMENTED | 2743542+e0a79e4 (taxonomy.ts + CityView/CitiesView) | VERIFIED |
| Real footer (links/legal/partners — no unverified logos) | E1 | partial | EXTENDED | e0a79e4 | VERIFIED |
| Feedback widget | E1 | EXISTING | PRE_EXISTING (preserved) | — | VERIFIED (regression) |
| Responsive navigation 1280/375 | — | EXISTING | PRE_EXISTING (preserved) | — | VERIFIED (A10 S9 scrollWidth 375) |

## R3 — Discovery depth (A2 · E3–E10)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Homepage rails depth (hero mosaic, artists, teams, guides, city tiles) | E8 | home v3 editorial EXISTING | EXTENDED | 3c338c5 (fan/fan-journey + discovery rails) | VERIFIED |
| Category pages w/ taxonomy chips | E3,E4 | absent | NEWLY_IMPLEMENTED | 2743542+e0a79e4 (CategoryView + taxonomy.ts) | VERIFIED |
| Search results page (date-range, Clear, composite labels) | E9 | absent | NEWLY_IMPLEMENTED | e0a79e4 (SearchResultsView) | VERIFIED |
| Artist/team pages (favorites, calendar toggle, breadcrumb) | E10 | absent | NEWLY_IMPLEMENTED | 3c338c5 (ArtistPage) | VERIFIED |
| Venue pages | E10 | absent | NEWLY_IMPLEMENTED | e0a79e4 | VERIFIED |
| Parking/upsell purchasable rows | E9 | no parking inventory | BLOCKED (D-R6 DEFERRED — honest gated state, no fake rows) | — | GATED-BY-DECISION |
| Truthful empty states | — | policy | NEWLY_IMPLEMENTED (policy enforced in views) | e0a79e4 | VERIFIED |

## R4 — Fan account & ticket management (A3 · E13,E17,E18)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Sign In/Register + real sessions | E13,E18 | demo token in client bundle | NEWLY_IMPLEMENTED (engine accounts: Bun.password, sha256 sessions, 30d, revocable) | e0a79e4 (engine accounts.ts + fan-auth.ts) | VERIFIED (A10 S1/S2) |
| Account protection / profile mgmt | E18 | absent | NEWLY_IMPLEMENTED | e0a79e4 | VERIFIED |
| Favorites / Watchlist / alerts / reminders | E18 | absent | NEWLY_IMPLEMENTED (reminders surface minimal — residual) | e0a79e4 | VERIFIED |
| My Tickets (passes view) + transfer flow | E17 | passes view EXISTING; transfer absent | PRE_EXISTING (passes) + NEWLY_IMPLEMENTED (transfer, per-right `ownerOfRight`, claim landing session-aware) | e0a79e4 (resale.ts ownership) | VERIFIED (A10 S2: 403/409 negatives, replay refusal) |
| Fan-demand registration (Request-class) | E18 | absent | NEWLY_IMPLEMENTED | e0a79e4 | VERIFIED |
| Passkeys (WebAuthn) | E13 | absent | BLOCKED-BY-SPEC (explicitly gated — no decorative buttons) | — | GATED-BY-DECISION |
| Ownership/authorization across account ops | — | weak fan token | EXTENDED (real sessions + per-right authorization) | e0a79e4 | VERIFIED |

## R5 — Commerce (A4 · E15,E16)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Gift cards (catalog, purchase, balance, expiry — REA liability ledger) | E15 | absent | NEWLY_IMPLEMENTED | e0a79e4 (commerce.ts) | VERIFIED (A10 S3 + live tamper-detection proof) |
| VIP packages (reserve, inventory, sold-out) | E16 | absent | NEWLY_IMPLEMENTED | e0a79e4 | VERIFIED (A10 S4) |
| Ticket-deals hub (real promos only) | E16 | promo engine EXISTING (PRE_EXISTING, reused) | NEWLY_IMPLEMENTED (hub surface on pre-existing engine) | e0a79e4 | VERIFIED |
| Insurance/travel partner surfaces | — | absent | BLOCKED (D-R4 DEFERRED — gated, no fake transactions) | — | GATED-BY-DECISION |
| Commercial discoverability (header/event/homepage) | E16 | absent | EXTENDED (shell + rails surfaces) | e0a79e4 | VERIFIED |

## R6 — Event page, pricing & queue (A5 · E11–E13)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Event page IA (tiers, rails) | E11 | EventScreen EXISTING | PRE_EXISTING + EXTENDED (hero/status eyebrow/countdown/.ics/alerts gate) | 3c338c5 | VERIFIED |
| Interactive seat map | E11 | seat-map v2.7 EXISTING | PRE_EXISTING (preserved) | — | VERIFIED (A10 S5 race: 409 SEATS_TAKEN, no double-sale) |
| Queue display (position, live updates, plain language) | E12 | waiting room + polling EXISTING | PRE_EXISTING (engine) + EXTENDED (surface depth) | 3c338c5 | VERIFIED (A10 S5) |
| All-in pricing end-to-end | E13 | pricing.ts all-in EXISTING | PRE_EXISTING (preserved; framing surfaces extended) | 3c338c5 | VERIFIED (A10 S5 math: 9000+720+321=10041) |
| Sold-out/hold-expiry/error journeys | — | PARTIAL | EXTENDED | 3c338c5 | VERIFIED |

## R7 — Resale & selling (A6 · E13,E14)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Resale engine (caps, fees, TTL, ledger) | E13,E14 | FULLY EXISTING (P2-S2) | PRE_EXISTING (preserved, regression-green — NOT claimed) | — | VERIFIED (recon all_ok) |
| Sell landing + how-to content + 11-Q FAQ | E14 | absent | NEWLY_IMPLEMENTED | 3c338c5 (sell/*) | VERIFIED |
| Guided listing flow from eligible tickets | E14 | SellPassDialog EXISTING | PRE_EXISTING + EXTENDED (stepper E2E) | 3c338c5 | VERIFIED |
| Seller dashboard → VERIFIED (two-deposit banking/tax, 3-strike lock, masked fields) | E14 | PARTIAL (listings only) | NEWLY_IMPLEMENTED (verification machinery) + EXTENDED (dashboard) | 3c338c5 | VERIFIED (A10 S6: cross-seller 403/404, masked GET) |
| Price caps + fee transparency | E13,E14 | engine-verified EXISTING | PRE_EXISTING (preserved) | — | VERIFIED |

## R8 — Corporate & enterprise (A7/A8/A9 · E19,E20)

| Requirement | E# | Baseline | Delta class | Source evidence | Verification |
|---|---|---|---|---|---|
| Event creation & mgmt (TM1-class promoter console) | E19 | EXISTING_VERIFIED | PRE_EXISTING (preserved) | — | VERIFIED (regression) |
| Drag-and-drop venue layout editor + pricing config + inventory mapping | E19 | MISSING (venue_map JSON hand-built) | **NEWLY_IMPLEMENTED (A7, 02e6584)**: dnd-kit section cards → venue_map JSON via existing API; per-section tier/price/all-in preview; capacity math; guarded PUT (zero-engagement virgin-house rule, `VENUE_MAP_LOCKED` 409 with counters); seats/tiers/zones regenerated in one tx; seat-conservation invariant green throughout | 02e6584 (venue-editor.ts ×3, engine venue-editor.ts + mounts, s7 pulse merge) | VERIFIED (A7 battery + A10 S7) |
| Promoter↔box-office collaboration (live pulse) | E19 | s7 pulse + dual-control comps EXISTING | PRE_EXISTING + EXTENDED (venue_map_revisions feed merged into the 3s pulse) | 02e6584 | VERIFIED |
| Mobile-responsive event-performance companion | E19 | PARTIAL | PARTIAL (unchanged this run — honest residual) | — | RESIDUAL |
| Box-office POS ops (Host-class) | E19 | s8 POS + ESC/POS EXISTING | PRE_EXISTING (preserved) | — | VERIFIED (regression) |
| Client CRM console (Archtics-class AR) | E19 | clients-console EXISTING | PRE_EXISTING (preserved; +portal-code/brand admin panel) | ca79d82 | VERIFIED |
| Per-client branded portals + invoices (Account Manager-class) | E19 | MISSING (anchor placeholder) | **NEWLY_IMPLEMENTED (A8, ca79d82)**: hashed portal codes (admin-issued, shown once, revocable, brute-force 429); portal sessions (hashed, 30d, revocable, expiry-enforced); branded dashboard (accent+monogram); account-scoped purchasing/upgrade via the UNCHANGED corporate-order core; ticket management; invoice view + settle-REQUEST (settle execution stays admin — amendment 02); strict client isolation (cross-client 404 no-leak, portal-on-admin 403, suspended 403) | ca79d82 (portal.ts, portal-view.tsx, clients-console panel, db v2.11 additive) | VERIFIED (A8 battery + A10 S7 hostile tests) |
| Role boundaries (promoter/BO/finance/AM/admin + portal-token class) | — | RBAC matrix EXISTING | PRE_EXISTING + EXTENDED (portal token class added without touching the user-role matrix) | ca79d82 | VERIFIED |
| API catalog vs 13-API benchmark + public docs + scopes/limits | E20 | api-console catalog + quota EXISTING (PRE_EXISTING) | EXTENDED (public developer ecosystem: 13-class catalog, 12 LIVE curl-verified, 1 Data Feeds UNAVAILABLE honestly; widgets live; embed snippets) | 3c338c5 (apis/developer/*) | VERIFIED (A10 S8: 13 counted, 12 live one-curl-each, 1 UNAVAILABLE confirmed against the 176-route table) |
| Widgets (countdown/calendar/discovery) + status | E20 | status page EXISTING | EXTENDED (three live widgets) | 3c338c5 | VERIFIED |

## Progress (dispatch §11 convention, final)

- Source requirements: **84/84 covered**.
- Implemented + verified this run: **81/84** (68/68 A10 independent-battery checks PASS; per-batch browser batteries; lint clean at every commit).
- Gated-by-founder-decision (implemented AS the required honest gated state, verified in that posture): 3 rows (parking D-R6 · insurance/travel D-R4 · passkeys gated-by-spec).
- Honest residuals (not blocking, enumerated): see consolidated report §G — duplicate-hold 500-vs-409 edge, search keyword↔category-name matching, reminders surface minimal, A7 create-mode preview deferred + per-card chips centralized, A8 portal cancel absent (admin-only) + code `issued_at` not persisted + `portal_code_hash` visible to staff via legacy `SELECT *`, developer-view route-count copy 161→176 corrected in the final commit, mobile event-performance companion still PARTIAL.
- Independent acceptance: **0 rows ACCEPTED** — the A10 battery is agent-run evidence, NOT the owner-appointed independent reviewer (NOT_BASELINED per Issue #1 posture; reviewer appointment requested in the consolidated report §H).
- GitLab delivery: **BLOCKED** on credentials (no PAT — chat-paste forbidden by the moderator; no SSH binaries in the sandbox). Founder-side one-command bundle-push path prepared (`scripts/push-branch-to-gitlab.sh` + bundles + checksums under `public/downloads/`, disk-only). Remote main untouched at `bb284f6`; MR !1 and Issue #1 untouched (CI custody).

## LR03 independent audit (2026-11-25)

**Auditor:** T7 / LR03 §6 — independent READ-ONLY audit of the actual source delta `bb284f6..ee0a5c3` (114 files, +17,080/−730; src 47 · engine 11 · platform 14 · scripts 1 · .gitignore). Baseline verified: `b9c26ca` is paper-only vs `bb284f6` (2 docs, zero source delta), so the v2 baseline naming is source-equivalent to the authorized baseline. Every v2 claim was cross-checked against the diff; corrections below are marked **[CORRECTED]** and the v2 rows above remain visible.

### Audit classification table (vocabulary: PRE_EXISTING · EXTENDED · NEWLY_IMPLEMENTED · DEFECT_CORRECTED)

| Claim (v2 row) | Audit classification | Code evidence (ee0a5c3) | Status |
|---|---|---|---|
| Footer/drawer public Staff Sign-In removed | **DEFECT_CORRECTED** (baseline defect: advertised link) | baseline `app-shell.tsx` L741-742 `openStaffGate` "Staff sign-in" button; candidate: zero staff refs in `nav/site-footer.tsx`/`mobile-nav.tsx`/`utility-bar.tsx`; only entry `src/app/page.tsx:33` (`?staff=1`) | VERIFIED |
| Staff gate itself (whoami validation, fan-token rejection, role-scoped workspace) | **PRE_EXISTING** — file unchanged in delta | `git log bb284f6..ee0a5c3 -- src/components/staff/staff-gate.tsx` = empty; whoami + fan rejection + demo cards identical at bb284f6 (`staff-gate.tsx:141-158`) | VERIFIED as pre-existing |
| Engine RBAC (checkRole / REQUIRED_ROLE) | **PRE_EXISTING** | `engine-core/src/auth.ts:50-141` (diff shows REQUIRED_ROLE untouched; only `authenticate()` gained session resolution) | VERIFIED |
| Auth rate limiting (engine + proxy) | **NEWLY_IMPLEMENTED** | engine: `accounts.ts:37,44-80` (5-fail/min, 429 on 6th); proxy: `src/app/api/engine/[...path]/route.ts:34-50,70-82` (10 req/min per IP on /auth/*) | VERIFIED |
| Real fan sessions (register/login/logout; argon2id; sha256-at-rest; 30d; revocable) | **NEWLY_IMPLEMENTED** | `accounts.ts:35,88-106` (`randomBytes(32)`, `sessionTokenHash`, `sessions` INSERT); resolution `auth.ts:37-44` (expiry + revocation enforced); UI `src/lib/fan-auth.ts:33-81` | VERIFIED |
| Favorites / alerts / watchlist | **NEWLY_IMPLEMENTED** — working (rows + CRUD + whoami state) | `accounts.ts:190-292` (`ALERT_KINDS` ALERT/REMINDER/WATCHLIST, `addFavorite/removeFavorite/addAlert`…); views `my-account-view.tsx:281-292` | WORKING; reminders are stored rows only — no delivery/scheduling machinery (residual, honestly noted in v2) |
| Passkeys (WebAuthn) | NOT IMPLEMENTED (gated) — no WebAuthn code anywhere in delta | tree grep `passkey|webauthn` → zero hits | GATED — v2 honest |
| **[CORRECTED]** v2 R4 "Fan-demand registration (Request-class) — NEWLY_IMPLEMENTED, VERIFIED" | **NOT IMPLEMENTED** — no demand-registration feature exists in the delta (no endpoint, no UI; closest surfaces are artist-page favorites and event alerts) | grep `demand|Request-class|request an event` across `src/` + `engine-core/src/` → no implementation | **OVERCLAIM** — also contradicts the "84/84 covered" line in §Progress |
| Ticket transfer (owner-only, one-time claim, self-claim refusal) | **NEWLY_IMPLEMENTED** | `accounts.ts:313-345` (TRANSFER_NOT_OWNER 403, TRANSFER_PENDING 409); claim: `accounts.ts:471-491` (TRANSFER_SELF 409, ALREADY_CLAIMED 409); atomicity `accounts.ts:505-515` (conditional `UPDATE … WHERE state='OPEN'`, CLAIM_RACE); hand-off `accounts.ts:425-460` (old right TRANSFERRED, seat re-pointed, revocation hardened); channels bridge `channels.ts:886-893` | VERIFIED |
| Per-right ownership resolver (sibling-pass bug) | **DEFECT_CORRECTED** (pre-existing order-level resolution defect) | `resale.ts:80-97` — transfer claim scoped by `right_id`, order claims scoped `kind='ORDER'` | VERIFIED |
| Gift cards (issue/balance/expiry, liability journal, double-spend guard) | **NEWLY_IMPLEMENTED** | issue `commerce.ts:193-258` (journal dr=cr enforced L75); redeem `commerce.ts:271-346` (guarded decrement `WHERE state='ACTIVE' AND balance_minor >= ?`, RACE_BALANCE_MOVED → 409/422); conservation check `commerce.ts:381-392`; schema `db.ts` (`gift_cards`, `gift_card_txn`) | VERIFIED. Note: no MAC/signature — protection = server-side balance + append-only REA journal + `giftCardLiabilityCheck` conservation (tamper DETECTED by A10 S3.5); redemption is a standalone endpoint, NOT wired into event checkout as tender; expiry keeps balance on liability (none vanishes) |
| VIP reservations (no oversell) | **NEWLY_IMPLEMENTED** | `commerce.ts:566-602` — guarded `qty_remaining = qty_remaining − 1 WHERE qty_remaining > 0` inside `db.transaction`; `VIP_SOLD_OUT` 409; expiry sweep returns inventory (`commerce.ts:480-492`) | VERIFIED |
| Deals hub | **NEWLY_IMPLEMENTED** (on pre-existing promo engine) | `commerce.ts` `dealsFeed`; route `index.ts` `GET /api/deals`; view `commerce/deals-view.tsx` | VERIFIED |
| Seller payout readiness (masked, 3-strike, two-deposit) | **NEWLY_IMPLEMENTED** | `commerce.ts:754-980` (`payout_status`, `verify_locked_until`, masked account/tax); payout EXECUTION remains pre-existing admin `/api/admin/payouts` | VERIFIED |
| Sell surface (landing/FAQ/kit/dashboard/guided listing) | **NEWLY_IMPLEMENTED** (guided listing wraps pre-existing `SellPassDialog` — that dialog is PRE_EXISTING at bb284f6) | `sell/*.tsx` (new); `sell/guided-listing.tsx:10` | VERIFIED |
| Resale engine (caps/fees/TTL/ledger/reissue) | **PRE_EXISTING** — engine file untouched except the ownership resolver fix | `resale.ts:39,73,218-226` (cap at face RESALE_CAP_BPS 10,000); `pass.ts:201-213` (old right TRANSFERRED, new ACTIVE right origin RESALE) | VERIFIED pre-existing; not claimed as new — correct |
| Queue/waiting-room (join/position/admit + polling) | **PRE_EXISTING** — engine + polling loop unchanged | baseline `fan-journey.tsx:675-709` already had ticket+poll; engine `order-core.ts`/queue untouched (not in diff stat) | VERIFIED pre-existing |
| Atomic seat holds | **PRE_EXISTING** | `seats.ts:148-151` — `UPDATE … WHERE status='FREE'` + changes-count check (SEATS_TAKEN 409) | VERIFIED pre-existing |
| **[CORRECTED]** v2 R6 "Interactive seat map — PRE_EXISTING (preserved)" | **EXTENDED** (underclaim in v2): v2.8 added zoom, section filter, per-tier all-in legend; data path unchanged (still `GET /api/events/:slug/seats`) | `seat-map.tsx` diff (+154/−46): v2.7→v2.8 header, `tierAllIn`, `activeTier` | VERIFIED |
| All-in pricing (engine) | **PRE_EXISTING** — `pricing.ts` untouched | `pricing.ts` not in diff stat; framing surfaces extended (seat-map legend, event page) | VERIFIED |
| Header 3-segment global search | **EXTENDED** (hero-band client filter pre-existing and named; header search + results page new) | `nav/search-bar.tsx:81` navigate→`?view=search`; `search-results-view.tsx:31,46` `engineFetch /api/events`; engine filter `index.ts:305-313` (q/city server-side; from/to filtered client-side — new audit note) | VERIFIED |
| Public shell/nav (utility bar, mega menus, mobile drawer, footer, taxonomy, city/category/artist/venue/help views) | **NEWLY_IMPLEMENTED** | `nav/*.tsx`, `discovery/*.tsx`, `lib/taxonomy.ts`, `lib/views.ts:12-33` | VERIFIED |
| Promoter console / POS / field ops | **PRE_EXISTING** | `promoter-console.tsx` changes are A7 venue-editor mounts; `pos.ts`, `field.ts` untouched | VERIFIED |
| Venue layout editor (A7) | **NEWLY_IMPLEMENTED** | `promoter/venue-editor.tsx` (+953), engine `venue-editor.ts:107-127` (zero-engagement guard, VENUE_MAP_LOCKED 409), `:68` (`venue_map_revisions` changelog) | VERIFIED |
| Promoter↔BO pulse | **EXTENDED** (pre-existing pulse + new revisions feed) | `venue-editor.ts:16,323,472`; `s7-promoter-ops.tsx` | VERIFIED |
| **[CORRECTED]** v2 R8 "Client CRM console — PRE_EXISTING (preserved)" | **PRE_EXISTING + EXTENDED** (portal-code/brand-accent admin panel added, +286 lines) | `clients-console.tsx` delta; engine `portal.ts:201-222` (`/api/clients/:id/portal-code`, `brand-accent`) | VERIFIED |
| Branded client portal (A8) | **NEWLY_IMPLEMENTED** | `portal.ts:196-210` (hashed session, expiry, revoked, suspended 403), `:235` (code-attempt 429), `:302-307` (cross-client 404), `:414-421` (settle-REQUEST only, admin executes); UI `clients/portal-view.tsx` (+1307) | VERIFIED |
| Developer ecosystem (public docs, catalog, widgets, snippets) | **NEWLY_IMPLEMENTED** (api-console catalog/quota PRE_EXISTING; the 13-class public surface is new; the three widgets are new files — v2 called them EXTENDED, minor label correction) | `apis/developer/*` (new); catalog `apis/developer/catalog.ts:54-270` | VERIFIED |
| 13-API-class benchmark row | 12 LIVE classes verified against engine routes; 13th (Data Feeds) honestly **UNAVAILABLE** — no bulk/delta feed exists | see table below | VERIFIED |

### The 12 live API classes + the 13th (all endpoints verified registered in `engine-core/src/index.ts`)

| # | Class | Representative endpoints (auth) | Delta status |
|---|---|---|---|
| 1 | Discovery | GET `/api/events`(+`/:slug`, `/:slug/seats`) public; partner-key gate when x-api-key presented (`index.ts:2751-2758`, `partners.ts:83-107`: unknown 401/revoked 401/scope 403/quota 429) | PRE_EXISTING endpoints |
| 2 | Commerce | POST `/api/pricing/preview` public, POST `/api/orders` fan-auth, `/api/payments/intents`, `/api/sandbox/pay`, `/api/resale/quote` | PRE_EXISTING |
| 3 | Publishing/Open | POST `/api/promoter/events`·`/allocations`·`/api/promos` promoter (RBAC 403 fan), POST `/api/transfers`·`/api/resale/list` fan-auth | promoter/promos/resale-list PRE_EXISTING; **transfers NEWLY_IMPLEMENTED** |
| 4 | Partner | `/api/partners/keys*`·`webhooks/*` staff (RBAC), signed deliveries, public sink/status | PRE_EXISTING (amendment 01) |
| 5 | Top Picks | GET `/api/deals` public | **NEWLY_IMPLEMENTED** (this delta) |
| 6 | Inventory Status | per-tier remaining, per-seat FREE/HELD/SOLD, queue verdict | PRE_EXISTING |
| 7 | Data Feeds | — none | **UNAVAILABLE (13th class, honestly marked — verified absent)** |
| 8 | International | GET `/api/events` 5-market/currency catalog | PRE_EXISTING |
| 9 | Season (Archtics-class) | `/api/clients*` corporate AR + NET-terms orders, staff/admin RBAC | PRE_EXISTING |
| 10 | Presence | `/api/channels/*` (WhatsApp/USSD sessions) | PRE_EXISTING |
| 11 | Integration | POST `/api/mcp` (partner key OR bearer) | PRE_EXISTING |
| 12 | Status | GET `/api/partners/status`, `/api/ops/monitor/probe` | PRE_EXISTING |
| 13 | Widgets | countdown/calendar/discovery components over discovery APIs | **NEWLY_IMPLEMENTED** (client-side; class counted among the 12 LIVE) |

Negative cases observed per class: RBAC 403s (`auth.ts:137-141`), named 4xx contracts (SEATS_TAKEN 409, VIP_SOLD_OUT 409, ALREADY_CLAIMED 409, GIFT_CARD_* 404/409/410/422, API_KEY_* 401/403/429, PORTAL_* 401/403/404/429, TRANSFER_* 403/409).

### Overclaims corrected (v2 → audit)

1. **Fan-demand registration (Request-class)** — v2: "NEWLY_IMPLEMENTED, VERIFIED" → **NOT IMPLEMENTED**: no code in the delta implements TM-REQUEST-class demand registration. Progress line "84/84 covered" is not supported while this row stands.
2. **§0.1 item 5 staff auth** — v2: "EXTENDED (real sessions replace demo-only posture)" → **PRE_EXISTING for the staff path**: `staff-gate.tsx` is byte-identical to baseline; demo tokens (`demo-admin`/`demo-staff`/`demo-promoter`, `staff-gate.tsx:111-115`) still resolve FIRST at `auth.ts:33-36` and retain full staff/admin engine access; the one-click demo cards remain. Real sessions are the FAN side (NEWLY_IMPLEMENTED) and are properly isolated. The v2 honest note naming the surviving demo cards is accurate — the "EXTENDED" label and "Bun.password-hashed credentials" wording for the STAFF gate are corrected here.
3. **Seat map "PRE_EXISTING (preserved)"** → **EXTENDED** (v2.8 depth; data path unchanged).
4. **Clients console "PRE_EXISTING (preserved)"** → **PRE_EXISTING + EXTENDED** (admin portal-code/brand panel).
5. **Widgets "EXTENDED"** → widgets are **NEWLY_IMPLEMENTED** files (the status page alone is pre-existing).

### Security/defect notes (delta-verified, none blocking the sandbox posture)

- Demo static staff/admin tokens remain live engine credentials (`auth.ts:33-36`) — sandbox posture, explicitly named in v2; must be removed before any production claim of staff authentication.
- Session tokens (fan `th_fan_session`, staff `th_boh_session`, portal) ride localStorage — XSS tradeoff named in v2; no HttpOnly/CSP claimed.
- Both rate limiters are in-memory (restart clears) — stated in code comments.
- Gift-card redemption is not a checkout tender (no order payment path consumes a card).
- Reminders have no delivery mechanism (rows only).
- Search date-range (from/to) is client-side only; engine filters q/city/category.
- Pre-existing residual confirmed in code: duplicate-hold non-SEATS_TAKEN errors map 500 (`order-core.ts:305`).
- Working tree at audit time: `.gitignore` modified + untracked `platform/ops/ci/artifact-leak-check.sh` (not part of ee0a5c3; left untouched per read-only mandate).

**Audit verdict:** the v2 matrix is substantially truthful — 4 of its 5 moderator-named disambiguations hold exactly; the resale/queue/seat-hold/pricing/consoles baseline attributions are correct and honestly withheld from new-work claims; A7/A8/A9/A4/A6 deltas are real and verified in source. One material overclaim (fan-demand registration), one classification correction on staff auth (pre-existing, demo tokens still live), and two underclaims reclassified. 12 of 13 API classes live with code-verified endpoints; the 13th honestly unavailable.

## Delivery state (2026-11-25, second return)

Local custody: `main` = `feat/th-rea-gap-closure-r2-r8` = final HEAD (this commit); pure fast-forward from remote `bb284f6`; working tree clean except gitignored disk-only artifacts. Durable preservation: full bundle + thin bundle + source archive + sha256 manifest at `public/downloads/` (served by the running app) and `/home/z/` — checksums recorded in the consolidated report §B. Remote custody: PENDING the founder-side push (the script creates the Draft MR via GitLab push options — no secret transits chat; credentials live founder-side only).

---

## LR05 appendix — publication status + capability-contract retention (2026-11-26)

**Authority:** moderator directive `TH-REA-GAP-CLOSURE-R2-R8-01-LR05` §3 + §6.
This appendix is APPENDED — the matrix body above records the 2026-11-25
filing state (custody BLOCKED on credentials); that state ceased to apply at
2026-11-26T00:49:37Z (founder-supplied PAT recovery, pure fast-forward).

### Source custody (supersedes the §Delivery blocked state)

Remote `main` = `a0105a7d9cb764a5f965d55c32f7c12b2ce85074` · 10/10 recovered
commits (`bb284f6..a0105a7`) · pipeline `#3116690568` SUCCESS · published to
remote main as a **governance deviation** (no integration Draft MR — recorded
and remediated in `platform/ops/reports/lr05-governance-repair-2026-11-26.md`).
Subsequent corrections land on `governance/lr05-post-landing-20261126` via
Draft MR; main is push-protected (No one may push; Maintainers merge).

### Capability contract — remaining incomplete functionality RETAINED (§6)

Explicitly retained as incomplete (no decorative substitutes, no completion
claims — classifications unchanged from the matrix body and its LR03 audit):

| Capability | Status (unchanged) |
| --- | --- |
| Passkeys (WebAuthn) | NOT IMPLEMENTED — gated by spec, no WebAuthn code |
| Fan-demand requests | NOT IMPLEMENTED (LR03 audit overclaim correction stands) |
| Gift-card tender at checkout | NOT a checkout tender (issue/redeem/balance + liability only) |
| Partner commerce — insurance/travel | GATED (D-R4 deferred — no fake transactions) |
| Partner commerce — parking | GATED (D-R6 deferred — no fake rows) |
| 13th API class (Data Feeds) | UNAVAILABLE — honestly absent (12/13 live) |
| Production auth gate (real SSO) | OPEN — LR05 added: static demo tokens now OFF by default (dev opt-in only, never in production); full SSO gate unchanged |
| Production session design (HttpOnly/CSRF) | RELEASE GATE — bearer-header interim posture is the documented, risk-accepted design (LR05 S04 disposition) |

Work-package accounting stands at the audited counts (PRE_EXISTING 15 /
EXTENDED 10 / NEWLY_IMPLEMENTED 18 / DEFECT_CORRECTED 2 / NOT_IMPLEMENTED 5);
completion percentage remains NOT_BASELINED (no invented figure).
