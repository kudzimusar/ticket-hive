# TH-DISCOVERY-RELEVANCE-MAP-01-R3 — Discovery & UI UAT Report

**Date:** 29 November 2026
**Exact SHA under test:** working tree of `work/th-discovery-relevance-r3-20261129` at staging parent `063b4f9e56fe9331cfa51e5d593db28a1419d98f` + the R3 working set (committed before push; see the handoff for the candidate HEAD).
**Lane:** engine-core (Bun) on 127.0.0.1:3021 + Next 16 dev on 127.0.0.1:3000, isolated UAT state (`uat-state/full-uat`), demo tokens on, all providers disabled (`TH_MAP_PROVIDER=disabled` included).
**Browser/device:** headless Chromium via agent-browser 0.43.0 — desktop 1440×900, mobile 390×844.
**Screenshots:** `platform/ops/reports/uat-r3-2026-11-29/` (also in the delivery bundle `download/uat-r3-2026-11-29/`).

---

## 1. Test-case results (directive §12 mapping)

| Case | Expected | Actual | Verdict | Evidence |
|---|---|---|---|---|
| Homepage upcoming-first | Hero + rails show only upcoming; past events only in the dedicated historical rail | Hero "Mega Doek & Slay" (Dec 13, "IN 15 DAYS"); hero-grid dates all future; "Previously on TicketsHive" rail below; API `T01 past-in-upcoming violations: []` | **PASS** | 01, 02; API transcript |
| Upcoming results (search default) | Ranked upcoming feed; honest labels | 12 upcoming, ranked (window order); "On sale now" rail replaced the fabricated trending rail | **PASS** | 01, 07; API |
| Finished directory | Title "Finished events", directive description, red-ribbon cards, facets, most-recent-first | Title + description render; 10 events; filters (Year/Country/City/Genre/Organizer); order ZIFF (Nov 25) → Chibuku (Nov 28) → GZ Marathon (Oct 18) | **PASS** | 03; API |
| Finished event detail | FINISHED ribbon, no purchase CTA, "Next date not announced", previous editions | Red FINISHED banner; side card "This event has finished" / "Ticket sales are closed"; "NEXT EDITION — Next date not announced"; no Buy/Hold buttons | **PASS** | 04; DOM text verified |
| Map Upcoming mode | Markers + synchronized list + parity counts | Gold approximate-area pins (Harare, Bulawayo, Victoria Falls, Johannesburg) labelled "APPROX AREA"; side panel; parity line "12 events · 0 at verified venues · 12 approximate-city · 0 location not confirmed · 3 clusters"; server parity invariants OK | **PASS** | 05; API |
| Map Finished mode | Red markers, historical layer only | 10 historical events only; parity OK | **PASS** | 06; API (`finished: list=10 … parity=OK`) |
| Map All mode | Distinct layers, separate counts | 22 events; layers upcoming 12 / finished 10; parity OK | **PASS** | API |
| Official-image card | Only OFFICIAL_APPROVED art renders | 0 approved assets ⇒ all cards text-led; live check `real events with generic art served: []` | **PASS** (fail-closed state) | 01/03/05/07; API |
| Text-only/rights-restricted fallback | Elegant typographic identity card, never unrelated stock imagery | Typographic cards across all surfaces (category eyebrow + name + city on the house palette) | **PASS** | 01, 03, 07 |
| Search Finished mode | Finished rows carry ribbons + "View past event" | Upcoming/Finished toggle; finished rows show the red ribbon chip and "View past event"; no "Get tickets" on finished rows | **PASS** | 07; DOM verified |
| Upcoming event detail | Existing purchase journey intact | Hold/checkout panel, all-in preview, tiers, rails render as before | **PASS** | 09 |
| Mobile | Responsive, touch targets, map/list switch | 390×844 home renders; map view carries the mobile Map/List switch | **PASS** | 08; component code |
| Series editions | Previous editions + next VERIFIED edition or honest not-announced line | `/api/discovery/series/EVT-0010` → "Zimbabwe Agricultural Show", 1 edition, `next: None`, `status: NOT_ANNOUNCED` — no invented 2027 date | **PASS** | API transcript |
| Low-data mode | Imagery strippable | Existing toggle unchanged; text-led cards degenerate gracefully | **PASS** | code path (view 12) |

## 2. API transcripts (live lane, 2026-11-29 ~05:05–05:13 UTC)

```
GET /api/engine/events                     → counts: classified=22 upcoming=12 finished=10 review=0
                                             top3: Mega Doek & Slay / Zim Diaspora Homecoming / Unplugged Zimbabwe (all UPCOMING, PAID, TEXT_ONLY)
                                             T01 past-in-upcoming violations: []
GET /api/engine/events/finished            → total: 10 | years: [{2026,10}]
                                             top3: ZIFF 2026-11-25, Chibuku Super Cup final 2026-11-28, Great Zimbabwe Marathon 2026-10-18
GET /api/engine/discovery/series/EVT-0010  → Zimbabwe Agricultural Show | editions: 1 | next: None | status: NOT_ANNOUNCED
GET /api/engine/discovery/map?mode=upcoming→ list=12 pins=12 (venue 0 + approx 12) unlocated=0 markers=5 clusters=3 parity=OK
GET /api/engine/discovery/map?mode=finished→ list=10 pins=10 (venue 0 + approx 10) unlocated=0 markers=5 clusters=2 parity=OK
GET /api/engine/discovery/map?mode=all     → list=22 pins=22 markers=9 clusters=4 parity=OK
GET /api/engine/events?lifecycle=all       → media modes: {TEXT_ONLY: 22}; T17 real events with generic art served: []
GET /api/engine/catalog/prospect-pipeline  (admin) → total: 110 | by_status: {VERIFIED_PUBLIC_IDENTITY: 110}
```

## 3. Automated batteries

| Suite | Result |
|---|---|
| `tests/discovery-r3-policy.test.ts` (new) | **26 pass / 0 fail** (lifecycle, ranking, map parity, media fail-closed) |
| `tests/catalog-expansion-r3.test.ts` (new) | **7 pass / 0 fail** (profile detection, e2e import, 7 tables, links, `95` placeholder, idempotency, commerce isolation) |
| `tests/s01–s08 + harness-probe` (pre-existing) | **103 pass / 0 fail when run per-file** (identical results on the pre-R3 base — zero regressions) |
| Combined single-process run | pre-existing cross-file DB/port interference (55 fails) — **identical on the unmodified base**, an environmental harness limitation documented since R2, NOT introduced by this task; CI runs files in isolated jobs |

## 4. Failures and corrective commits

| Finding | Correction |
|---|---|
| Route `/api/discovery/series/:externalId` never matched (camelCase param broke the lowercase `:[a-z_]+` route-pattern compiler) | renamed to `:extid`; re-verified live |
| Search view rendered its own rows without ribbons/finished CTAs and with empty thumbnails for TEXT_ONLY events | rows reworked onto the ribbon + text-led + "View past event" treatment; re-verified |
| Initial UAT screenshots captured mid-scroll/mid-navigation states | capture harness re-run with scroll reset + direct deep-link URLs |

## 5. Accessibility & modes

- Marker/cluster elements carry titles and aria labels; mode tabs use `role=tablist`/`aria-selected`; filters are labelled selects; the FINISHED ribbon carries `aria-label="This event has finished"`.
- Light/dark themes unchanged (house palette); low-data mode unchanged; min touch targets preserved (min-h-11 buttons).

## 6. Reviewer verdict (self-assessment — independent review still required)

All directive-listed UAT surfaces behave as specified on the exact working tree under test, with server-authoritative lifecycle, parity-checked map data and fail-closed media. Independent exact-head review remains a decision gate (see the moderator handoff).
