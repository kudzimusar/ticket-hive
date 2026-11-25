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

## Delivery state (2026-11-25, second return)

Local custody: `main` = `feat/th-rea-gap-closure-r2-r8` = final HEAD (this commit); pure fast-forward from remote `bb284f6`; working tree clean except gitignored disk-only artifacts. Durable preservation: full bundle + thin bundle + source archive + sha256 manifest at `public/downloads/` (served by the running app) and `/home/z/` — checksums recorded in the consolidated report §B. Remote custody: PENDING the founder-side push (the script creates the Draft MR via GitLab push options — no secret transits chat; credentials live founder-side only).
