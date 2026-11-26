# Catalogue R2 — Test Contract (CAT1 battery)

**Programme:** TH-CATALOG-INGEST-UX-01-LR01-R2 — Existing Product Consolidation, Commercial Catalogue Population and Premium UI Integration
**Task:** 1-c (Agent H, baseline phase) — pre-implementation visual baseline + executable test contract
**Date:** 2026-11-26 · **Author:** Agent H (Quality Engineering, Security and Accessibility)

**Provenance (runtime baseline captured at):**
- App: http://localhost:3000 (Next.js dev server, running — not restarted)
- Engine: http://127.0.0.1:3021, same-origin proxy `/api/engine/*` → engine `/api/*` (headers forwarded: authorization, content-type, x-api-key, x-gateway-key, x-carrier-key, idempotency-key)
- Source SHA: `a0105a7d9cb764a5f965d55c32f7c12b2ce85074` — head of `feat/th-catalog-ingest-ux-01-r2` (identical to local `main`; worktree has `main` checked out at the same commit, 0 commits divergence)
- Browser: Chrome 158.0.8127.36 (Playwright/agent-browser headless), viewports 1280×800 and 375×700

**Purpose.** This contract converts the directive's §11 mandatory acceptance scenarios, §7.2 safe-publication contract and §12 release-quality requirements into concrete executable checks, so that implementation agents (C, D, E, F, G) build against a fixed, pre-agreed verification surface and Agent H's post-implementation run of the **CAT1** drill battery can be judged pass/fail without re-negotiation. Baseline screenshots in §1 are the "before" half of the §8.6 visual acceptance method.

---

## 1. Baseline inventory (2026-11-26, pre-implementation)

All files under `platform/ops/reports/assets/`, full-page PNG, waited for network idle + settle before capture.

| # | Surface | File | Result |
|---|---|---|---|
| 1a | Home (desktop 1280) | `r2-baseline-home-1280px-2026-11-26.png` | OK — hero, category chips, rails (Weekend, Just announced, Popular artists, Trending, Sports), venues, footer |
| 1b | Home (mobile 375) | `r2-baseline-home-375px-2026-11-26.png` | OK |
| 2 | Search results, q="jazz" (1280) | `r2-baseline-search-jazz-1280px-2026-11-26.png` | OK — `?view=search&q=jazz`, h1 "Results for "jazz"", city/date filters render |
| 3 | Category — Sports (1280) | `r2-baseline-category-sports-1280px-2026-11-26.png` | OK — `?view=category&id=sports` |
| 4 | City — Harare (1280) | `r2-baseline-city-harare-1280px-2026-11-26.png` | OK — `?view=city&id=harare`, venue cards + event grid |
| 5 | Artist — Kasi Laughs (1280) | `r2-baseline-artist-kasi-laughs-1280px-2026-11-26.png` | OK — `?view=artist&id=Kasi%2520Laughs` |
| 6 | Venue — Alexandra Park, Harare (1280) | `r2-baseline-venue-alexandra-park-1280px-2026-11-26.png` | OK — `?view=venue&id=Alexandra%2520Park` |
| 7a | Event detail — Jacaranda Music Festival (1280) | `r2-baseline-event-jacaranda-1280px-2026-11-26.png` | OK — `?event=jacaranda-music-festival`, venue zones render |
| 7b | Event detail — Jacaranda (375) | `r2-baseline-event-jacaranda-375px-2026-11-26.png` | OK |
| 8 | Help view (1280) | `r2-baseline-help-1280px-2026-11-26.png` | OK — `?view=help`, h1 "Help & getting started" |
| 9a | BOH overview — `demo-staff` (1280) | `r2-baseline-boh-overview-staff-1280px-2026-11-26.png` | OK — staff gate accepted `demo-staff` (Sipho, Gate Staff); workspace tabs: Overview, Gate ops, Promoter, Clients, APIs, Channels |
| 9b | BOH Promoter workspace tab — `demo-staff` (1280) | `r2-baseline-boh-promoter-staff-1280px-2026-11-26.png` | OK — visible to staff role (no need for demo-admin) |
| 9c | BOH Clients console tab — `demo-staff` (1280) | `r2-baseline-boh-clients-staff-1280px-2026-11-26.png` | OK — visible to staff role |

**BOH role used:** `demo-staff` for all three captures — the staff role already sees both the Promoter and Clients tabs; `demo-admin` fallback was not required.

**Footer sticky check (home, 1280):** PASS. Body root uses `min-h-screen flex flex-col`; on a minimal-content page (nonexistent event → "Event not found" state) `docH == viewportH == 800px` and footer bottom == 800px, i.e. pinned to viewport bottom; on the long home page (docH 20833px) footer top sits at 20349px — pushed to the end of content, not overlaying. No fix needed.

**Console findings (baseline):**
- No JavaScript runtime/page errors on any captured public surface or BOH console.
- One React **hydration-mismatch** warning observed once, after an HMR (Fast Refresh) rebuild during client-side navigation to `?event=<nonexistent>`: mismatched Radix-generated `aria-controls`/gradient `id` attributes only (SSR vs client ID ordering). Cosmetic, dev-mode class of issue, no functional impact; recorded so it is not confused with an R2 regression. Post-implementation CAT1 re-checks `agent-browser errors` on every surface.
- Dev-only noise: React DevTools notice, `[HMR] connected`, `[Fast Refresh] rebuilding/done`. Expected in the running dev server.

**Known baseline gaps (expected — this is the "before" state):** no Catalogue/Intelligence workspace tab exists yet; no import/reconciliation surfaces; no Demo Studio; public event API has no staged/demo-record visibility barrier yet (that is R2 work).

---

## 2. Scenario → executable check map (directive §11)

Legend — probe types:
- **ENG** = engine drill assertion (runs inside a registered drill, files into `drill_runs`)
- **HTTP** = external HTTP API probe with role tokens (`Authorization: Bearer demo-fan | demo-promoter | demo-staff | demo-admin`), engine direct `http://127.0.0.1:3021` or proxied `http://localhost:3000/api/engine/*`
- **BRW** = browser check (agent-browser headless Chromium at http://localhost:3000)

Verified-live facts used below (probed 2026-11-26): `GET /api/engine/admin/recon` → 403 anon/fan/promoter/staff, 200 admin; `GET /api/engine/ops/drills` → same matrix; `GET /api/engine/events` → 200 anonymous; `GET /api/auth/whoami` → 200 with valid token, 401 bad token.

Ingestion/import endpoint paths marked **[D-pin]** are the expected contract; final paths are pinned by Agent D's MR and this contract is updated in the same review — the checks themselves (status codes, effects) do not change.

### Scenario 1 — Workbook population (row conservation)
- **Probe:** ENG (CAT1-S1) + HTTP.
- **Checks:** run import of the versioned workbook snapshot twice (see Scenario 8). After import, drill asserts domain counts: 182 event observations, 110 organizations, 134 editions, 96 venue candidates, 23 price observations, 17 public contact records, 110 outreach records, 75 OCR queue entries, 53 source entries, 63 research targets, 30 demo candidates. Every row lands in exactly one disposition: `accepted | linked | quarantined | flagged`; `missing = rows_in − (accepted+linked+quarantined+flagged)` must equal 0 per tab.
- **Commands:** `POST http://127.0.0.1:3021/api/admin/catalog/import` **[D-pin]** with admin token and the snapshot payload; `GET /api/admin/catalog/import/runs/<runId>/reconciliation` **[D-pin]** for disposition counts.
- **Pass:** all 10 counts match the worksheet exactly; zero silent drops; import run id + checksum recorded in `drill_runs`.

### Scenario 2 — Organization → pitch
- **Probe:** BRW + HTTP.
- **Checks:** with `demo-staff`/`demo-admin` signed in at `/?staff=1`, open a research organization in the new Catalogue workspace → its evidence, events and outreach status render; "Launch private demo" produces a Demo Studio preview scoped to that prospect; outreach status shown matches the imported record (no invented contact/partnership claims).
- **Commands:** browser journey (Catalogue → Organizations → org profile → Demo Studio); HTTP: `GET /api/admin/catalog/organizations/<id>` **[D-pin]** as admin — response must include `outreach_status` and evidence refs sourced from import lineage.
- **Pass:** end-to-end journey completes; every displayed outreach/evidence claim maps to an imported row (lineage query in drill); anonymous HTTP access to the org record → 401/403.

### Scenario 3 — Recurrent festival (series vs editions)
- **Probe:** ENG + BRW.
- **Checks:** select Shoko Festival (or equivalent): parent series page lists its edition observations; no single merged "saleable" event is created from multiple dated occurrences; an edition is only publishable individually with explicit authorization.
- **Commands:** `GET /api/admin/catalog/series/<shoko>` **[D-pin]**; browser: Catalogue → Event series → Shoko Festival.
- **Pass:** `editions[]` count matches worksheet rows for that series; `GET /api/events?q=shoko` (public) returns only explicitly published editions (0 at baseline of new data).

### Scenario 4 — Sports (competition/fixture/organizer/venue separation)
- **Probe:** ENG + BRW.
- **Checks:** league/football/cricket examples import with competition, fixture, organizer and venue as distinct linked entities; zero fictitious confirmed matches — unconfirmed fixtures cannot reach `GET /api/events`.
- **Commands:** `GET /api/admin/catalog/sports/fixtures?status=unconfirmed` **[D-pin]** as admin; browser: Catalogue → Editions filtered to sports.
- **Pass:** entity separation visible in UI and lineage; public `/api/events` and home Sports category contain no fabricated fixtures.

### Scenario 5 — Diaspora (location/currency/timezone accuracy)
- **Probe:** ENG.
- **Checks:** Zimfest UK / North-American event / Australian gala records carry correct IANA timezone, currency and country; public display (if ever authorized) formats money in the record's currency; live-market sales prohibited while unauthorized.
- **Commands:** drill asserts per-record: `tz ∈ IANA set`, `currency == GBP/USD/AUD as sourced`, and `POST /api/orders` for such a slug (if reachable) is refused pre-publication.
- **Pass:** 100% of diaspora records pass the triple; no unsupported live-market sale.

### Scenario 6 — Demo safety (private candidate preview)
- **Probe:** HTTP + BRW (the core security scenario).
- **Checks:** launch a private candidate preview as staff/admin; then verify anonymous denial, unaffected public search, and commerce denial.
- **Commands:**
  - Anonymous preview URL → 401/403 or gate; `GET /api/events/<demo-slug>` anon → 404 (see §3 N1).
  - `POST /api/orders` with demo/staged slug (fan token) → 404/422.
  - `POST /api/holds`, `POST /api/payments/intents`, `POST /api/group/orders` with demo/staged event → 404/422; no payment intent, webhook or pass created.
  - Public search unchanged: `GET /api/events?q=<demo-name>` anon → demo record absent.
- **Pass:** all denials hold; engine `drill_runs` + order/hold/pass tables show zero new rows for the demo record.

### Scenario 7 — Existing commerce regression (no inventory/price distortion)
- **Probe:** ENG — reuses the existing drill corpus (D1–P2T1).
- **Checks:** existing paid-event, tier, seat, group-checkout, pass and promoter regression drills (e.g. `POST /api/ops/drills/S7/run`, `POST /api/ops/drills/P2M1/run`, `POST /api/ops/drills/D1/run`) re-run after R2 lands; plus CAT1 re-asserts inventory conservation and all-in price fixtures on preserved events (e.g. African Stars Tour stops: ZW $, ZA R, KE KSh totals unchanged from baseline).
- **Commands:** `POST /api/ops/drills/<id>/run` with admin token; verdict read from `drill_runs`.
- **Pass:** all pre-existing drills still PASS; preserved-event seat/tier inventory conserved; no price drift (compare against this baseline's screenshots + `GET /api/events/<slug>` fixture values).

### Scenario 8 — Re-import idempotency
- **Probe:** ENG + HTTP.
- **Checks:** import the same snapshot twice; domain-record counts unchanged; stable IDs (workbook IDs preserved); no duplicate editions; no unauthorized overwrites (audit trail shows run 2 as no-op diff).
- **Commands:** two × `POST /api/admin/catalog/import` **[D-pin]** (same snapshot, admin token); then the Scenario 1 count probe.
- **Pass:** `count(after run 2) == count(after run 1)` for every domain; ID sets identical; `editions` uniqueness key intact; overwrite attempt without admin token → 403.

### Scenario 9 — Rights and evidence honesty
- **Probe:** BRW + HTTP.
- **Checks:** an event with missing artwork rights or uncertain pricing shows the limitation in UI (no fabricated approved image/price/checkout); no checkout control for records lacking rights/price authorization.
- **Commands:** browser: Catalogue → edition with `rights_status: missing` / `pricing_status: uncertain`; HTTP: record shows explicit limitation fields, not defaults.
- **Pass:** limitation rendered; no order/checkout path available for that record; drill asserts no default artwork/price is exported to public schema.

### Scenario 10 — Mobile and accessibility (this task's §11 focus)
- **Probe:** BRW — see §4 responsive matrix and accessibility checks.
- **Pass:** all essential public + BOH journeys usable at 320/375/390/768/1280/1440 CSS px; keyboard-complete key BOH screens; WCAG 2.2 AA contrast spot checks pass; actual browser/viewport/device/test type recorded (resized-desktop honestly labeled, physical-device UAT not claimed).

---

## 3. Security negative tests (mandatory, from §7.2, §12 and Agent H brief)

Baseline state (pre-R2) recorded 2026-11-26: admin catalog routes already default-DENY (403 for anon/fan/promoter/staff on `/api/admin/*`, verified on `/api/admin/recon`, `/api/ops/drills`); public event endpoints return 200 anonymous — the staged/demo visibility barrier is R2 work.

| ID | Negative test | Command sketch | Pass criteria |
|---|---|---|---|
| N1 | Staged/demo records 404 on anonymous public event endpoints | `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3021/api/events/<staged-slug>` (no token); same via `http://localhost:3000/api/engine/events/<staged-slug>` | 404 (not 200, not 403-leaking existence) for every staged/demo/study record |
| N2 | No order/hold/checkout for staged/demo records | `POST /api/orders`, `POST /api/holds`, `POST /api/group/orders`, `POST /api/payments/intents` (fan token) with staged slug | 404/422; engine tables show zero orders/holds/intents/passes/webhooks for those slugs |
| N3 | Admin catalog routes default-DENY | `GET/POST /api/admin/catalog/*` **[D-pin]** with no token, `demo-fan`, `demo-promoter`; and `/api/ops/drills/CAT1/run` with fan token | 401 (anon) / 403 (fan, promoter) for every admin catalog + import route; 200 only for `demo-staff`/`demo-admin` per role matrix |
| N4 | Formula-injection neutralization in import preview | Import a cell containing `=cmd|' /C calc'!A0`, `+1+1`, `@SUM(...)`, `-2+3` | Preview endpoint/CSV render returns escaped/neutralized text (leading `=`/`+`/`@`/`-` neutralized, e.g. prefixed `'`); no raw formula string reaches the preview JSON/UI unescaped |
| N5 | Idempotent re-import | Scenario 8 double import | Unchanged domain counts; stable IDs; no duplicate editions; diff = no-op |
| N6 | No CRM data in public API responses | `GET /api/events`, `GET /api/events/<slug>`, `GET /api/events/<slug>/seats`, `POST /api/pricing/preview`, channels/partner discovery endpoints, and SSR page HTML for public pages | Response bodies contain zero organization/prospect/contact/outreach/notes fields (grep for CRM field names: `outreach`, `contact_email`, `prospect`, `notes`, `phone` → no hits on public payloads) |
| N7 | Partner/MCP + channels feeds honor publication barrier | partner discovery with `x-api-key`, `/api/channels/*` consumers | staged/demo records absent from every downstream feed (§7.2 list: search, detail, seat maps, pricing, orders, holds, checkout, partner/MCP, channels, SSR) |
| N8 | Fan tokens rejected at staff gate | BOH sign-in with `demo-fan` | Engine 401 + gate error message; no console surface renders |
| N9 | Existing published events not delisted by migration | `GET /api/events` before/after R2 migration | Baseline public slugs (e.g. `jacaranda-music-festival`, African Stars Tour stops) still present — safe compatibility rule holds |

---

## 4. Responsive matrix and accessibility checks (Scenario 10)

**Responsive matrix (browser-verified via agent-browser/Playwright Chromium, CSS px):**

| Surface | 320 | 375 | 390 | 768 | 1280 | 1440 |
|---|---|---|---|---|---|---|
| Home | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Search results | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Category (sports) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| City (Harare) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Artist | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Venue | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Event detail + checkout entry | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Help | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| BOH overview (staff) | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Catalogue workspace (post-R2) | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Import preview & reconciliation (post-R2) | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Demo Studio preview (post-R2) | — | ✓ | ✓ | ✓ | ✓ | ✓ |

✓ = browser-verified in CAT1 (screenshots at each width, no horizontal overflow > 8px, tap targets ≥ 44px where interactive, no element overlap on primary actions). BOH screens below 375 are spot-checked only (320 marked —). Resized-desktop emulation is recorded as exactly that; **no physical-device UAT is claimed** (per §11 Scenario 10 honesty rule). Baseline captures at 1280/375 today: home, event detail (see §1); the remaining cells are captured post-implementation.

**Accessibility checks (browser-verified):**
1. Keyboard navigation on key BOH screens: staff gate sign-in, workspace tab switching, Catalogue Organizations → org profile → Demo Studio launch, import preview table — full Tab/Shift+Tab/Enter/Arrow traversal with visible focus, no keyboard trap; skip-link presence.
2. Screen-reader spot checks: accessibility-tree snapshot per surface (headings hierarchy, labeled controls, `aria-expanded` state correctness on megamenu/workspace tabs); no unlabeled interactive elements on new catalogue screens.
3. WCAG 2.2 AA contrast spot checks: computed `getComputedStyle` foreground/background pairs on primary text, buttons, badges, table headers and disabled states across light theme (and dark theme where the toggle applies) — ratio ≥ 4.5:1 body text, ≥ 3:1 large text/UI components (2.5.8 / 1.4.3 / 1.4.11).
4. Target size (2.5.8 minimum 24×24, AAA-style 44×44 preferred): measured on rail scroll arrows, category chips, workspace tab buttons.
5. Focus appearance (2.4.11): visible focus indicator on all new catalogue/import controls.

---

## 5. Drill battery — CAT1

Following the existing drill naming pattern (D1…S8…P2T1, registered in `mini-services/engine-core/src/drills.ts`, run via `POST /api/ops/drills/<id>/run`, immutable report filed in `drill_runs`):

- **ID:** `CAT1` — consolidated catalogue-R2 acceptance battery (extends the `DrillId` union in drills.ts; owned by Agent C/D implementation + Agent H verification).
- **Run:** `POST http://127.0.0.1:3021/api/ops/drills/CAT1/run` with `Authorization: Bearer demo-admin` (or same via `http://localhost:3000/api/engine/ops/drills/CAT1/run`).
- **Sub-checks:** CAT1-S1 row conservation (Scenario 1), CAT1-S3 series/editions (S3), CAT1-S4 sports separation (S4), CAT1-S5 diaspora tz/currency (S5), CAT1-S6 demo-commerce denial (S6 + N2), CAT1-S7 preserved-commerce regression assertions (S7), CAT1-S8 idempotent re-import (S8), CAT1-N1..N9 security negatives.
- **Browser lane (not drill-internal):** Scenario 2/9/10 journeys + §4 matrix + contrast — executed by Agent H via agent-browser against http://localhost:3000, evidence filed as screenshots + a11y snapshots alongside the drill run.
- **PASS report:** filed in `drill_runs` (run_id, verdict, steps_json, summary, runbook reference `platform/ops/runbooks/` — a CAT1 runbook to be added by the implementation agents), plus this contract updated with actual results and the post-implementation screenshot set (`r2-after-*`).
- **Independent review (per §6 Agent H):** a reviewer who did not author the implementation re-runs CAT1 + a sample of browser checks at the integrated candidate SHA before acceptance is claimed.

---

## 6. Change control

This contract is the pre-implementation agreement. Endpoint paths marked **[D-pin]** are updated once to Agent D's final MR paths (checks and pass criteria unchanged). Any weakening of a pass criterion requires owner sign-off recorded in `platform/ops/`.
