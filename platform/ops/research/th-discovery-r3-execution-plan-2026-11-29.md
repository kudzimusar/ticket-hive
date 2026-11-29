# TH-DISCOVERY-RELEVANCE-MAP-01 — R3 Execution Plan

**Programme:** 11-11 TECH — TICKETSHIVE
**Task ID:** TH-DISCOVERY-RELEVANCE-MAP-01-R3
**Priority:** P0 — product accuracy, commercial presentation and catalogue completeness
**Date:** 29 November 2026
**Governing issue:** https://gitlab.com/Kudzimusar/tickethive/-/work_items/7 (Issue #7)
**Implementation branch:** `work/th-discovery-relevance-r3-20261129` (from staging HEAD `063b4f9`)
**Delivery:** Draft Merge Request only — no merge, no production deploy, no client contact.

---

## 1. Owner requirements (directive summary)

1. Upcoming-first, chronologically honest discovery — past events never promoted as upcoming.
2. Complete, accurate event locations on a geographic map with accounting for unmappable records.
3. Authentic event imagery only where rights are established; honest text-led fallbacks otherwise.
4. Expanded-catalogue integration without duplication, plus a client-acquisition pipeline.

## 2. Source custody (verified at implementation time)

| Ref | Value | Verified |
|---|---|---|
| Protected `main` (GitLab) | `6198cfdb455ebadb46a77e798ec4c4150d1a57f0` | yes — `origin/main` re-fetched 2026-11-29 |
| Staging base (parent branch) | `work/th-prospect-catalogue-staging-20261129` @ `063b4f9` | yes — ancestry: main → !10 → !11 → staging |
| Draft MR !11 head | `58f2c881301f5f075a86d1a50d1f4fb4274bde54` | yes — ancestor of the R3 branch |
| Overlapping MRs !8/!9/!10/!11 | open drafts; none touch the discovery/catalog modules this task modifies (verified per-file) | yes |
| GitHub mirror `main` | `6198cfdb455ebadb46a77e798ec4c4150d1a57f0` | yes — API check |
| Working tree at delivery | clean; all R3 work committed on the R3 branch | yes |

File A (master workbook) verified present at delivery time with SHA-256
`8910866e21b1fa8386fbf9ae1d1e7c2d1b7cf2053a757bf0a0ac2b8f1d83e8b5`
(matches the directive). **File B (expanded workbook) was NOT delivered to
this work package — that ingestion is BLOCKED** (see the reconciliation
report); the adapter layer is implemented and proven with a synthetic
23-tab fixture.

## 3. Existing architecture honoured (no parallel systems)

- Reused the engine's route registry (`mini-services/engine-core/src/index.ts`), the publication gate (`catalog/publication.ts`, `PUBLIC_EVENT_SQL` untouched), the catalog registry (`catalog/schema.ts`), the intake pipeline (`catalog/intake.ts` + `intake-profiles.ts` + `store.ts`) and the R2/R8 discovery kit (`src/components/discovery/kit.tsx`).
- No new auth, payment, event-card library or parallel CRM. New code is additive: 4 new server modules under `src/discovery/`, 7 new registry tables, 2 new client views.
- Clean-room, RBAC, publication and payment-safety contracts preserved; the catalogue remains ADJACENT to commerce (no import writes events/tiers/orders).

## 4. Task dependencies and file ownership

| Phase | Owner modules | New/changed files |
|---|---|---|
| C — lifecycle, ranking, geo, media | `src/discovery/*` (new), `src/db.ts`, `src/index.ts`, `src/auth.ts` | lifecycle.ts, ranking.ts, geo.ts, media.ts, db.ts (schema v3.1), index.ts routes, auth.ts RBAC keys |
| B — expanded catalogue | `catalog/schema.ts`, `catalog/intake.ts`, `catalog/intake-profiles.ts`, `catalog/store.ts`, `catalog/api.ts` | 7 tables, 7 entity types, 8-tab adapters, 8 staff read routes |
| D — media manifest | `src/discovery/media.ts`, `event_media_assets` table, staging phase 4b | fail-closed resolver + registry API |
| E — consumer UI | `src/lib/engine.ts`, `src/lib/views.ts`, `src/components/discovery/*`, `src/components/fan/*`, `src/components/nav/mega-menu.tsx`, `src/components/app-shell.tsx` | finished-view, event-map-view, kit ribbons/text-cards, home rails, EventScreen finished journey |
| F — commercial intelligence | `catalog/api.ts` prospect-pipeline route | evidence-derived §9.1 statuses |
| G — validation | `tests/discovery-r3-policy.test.ts`, `tests/catalog-expansion-r3.test.ts`, `fixtures/*`, `scripts/uat-r3-capture.sh` | 33 new tests + synthetic expansion fixture + UAT harness |

## 5. Data contracts

- **Lifecycle axis** (`PublicLifecycle`): UPCOMING · HAPPENING_NOW · FINISHED · CANCELLED · DATE_NOT_ANNOUNCED · SOLD_OUT — server-authoritative, clock-injected, event-local timezones; independent from the publication axis and the sale axis.
- **Ranking contract**: window order (happening-now → 7d → 30d → 90d → later) dominates; within-window initial weights 40% proximity / 25% verified popularity / 20% paid availability / 10% data confidence / 5% announcement recency; popularity absent ⇒ renormalized (never inferred from inventory).
- **Map contract** (`MapPayload`): markers (VENUE | APPROX_CITY), unlocated list, layers, and parity invariants `listTotal == pinEvents + unlocated` and `pinEvents == venuePinEvents + approxCityPinEvents` — asserted server-side and displayed client-side.
- **Media contract** (`event_media_assets`): the full §8.4 manifest columns; public rendering ONLY through `resolvePublicPresentation` (fail-closed: OFFICIAL_APPROVED + review APPROVED + unexpired + market-scoped, else TEXT_ONLY).
- **Expanded-catalogue contract**: 8 new tabs → 7 new entity types with deterministic `TAL-/SDR-/TAP-/GEX-/APD-/RRL-/AUE-` identities, `extras_json` preservation of unmapped columns, and the `95` legacy placeholder rule (advisory `LEGACY_PLACEHOLDER_SUSPECT`, value preserved verbatim).

## 6. Acceptance matrix (directive §12) — evidence map

| ID | Result | Evidence |
|---|---|---|
| T01 | PASS | policy test "past events never classify into the upcoming feed" + live API `T01 past-in-upcoming violations: []` |
| T02 | PASS | policy test + UAT screenshot 03 (red FINISHED ribbons) |
| T03 | PASS | policy test "cancelled events are NEVER labelled FINISHED" |
| T04 | PASS | policy test "multi-day events stay active until their verified end" |
| T05 | PASS | live API finished directory: most-recent-first order verified (ZIFF Nov 25 → Chibuku Nov 28 sorted by end) |
| T06 | PASS | UAT screenshot 04: no purchase CTA, "Ticket sales are closed", View past event |
| T07 | PASS | policy test + live series API: `status: NOT_ANNOUNCED`, no invented dates |
| T08 | PASS | policy test "window order dominates" + "paid above free, free discoverable" |
| T09 | PASS | policy tests "popularity is never fabricated" + "inventory is not popularity"; home rail replaced |
| T10 | PASS | live map API parity OK across upcoming/finished/all; counts line rendered in UI |
| T11 | PASS | live map API finished mode: 10 historical events only |
| T12 | PASS | expansion test: snapshot re-use, registry counts unchanged |
| T13 | PARTIAL/BLOCKED | synthetic-fixture reconciliation PASS (23 tabs, 7 tables); real File B ingestion BLOCKED (binary not delivered) |
| T14 | PASS | expansion test: talent↔appearance↔edition links + management org resolution |
| T15 | PASS | nulls stay null end-to-end (schema v3.1 nullable columns; classifier DATE_NOT_ANNOUNCED) |
| T16 | PASS | policy tests T16/T16b/T16c (unclear/expired/unreviewed → TEXT_ONLY) |
| T17 | PASS | live API: `T17 real events with generic art served: []`; text-led cards in UI |
| T18 | PASS | policy test "AI concepts never render publicly"; demo banner carries the §8.5 wording |
| T19 | PASS (pre-existing) | commerce predicates unchanged; DRILL/sandbox isolation covered by s01–s08 battery (all green per-file) |
| T20 | PASS | expansion test "expansion research rows never appear in public commerce" |
| T21 | PASS (manual) | desktop 1440×900 + mobile 390×844 screenshots; low-data mode unchanged; light/dark themes unchanged |
| T22 | PASS | policy test "classification is timezone-stable" |
| T23 | PASS | media registry + expansion reads behind staff RBAC (auth.ts REQUIRED_ROLE); public payloads carry no rights documentation |
| T24 | PASS | reconciliation report + CSV matrix reconcile to the DB (counts above) |
| T25 | PASS | 33 new tests + 103 pre-existing (per-file) + 9 browser screenshots + API transcripts |
| Negative: missing media | PASS | TEXT_ONLY default renders typographic cards (screenshots 01/03) |
| Negative: unavailable map provider | PASS | MAP_PROVIDER=disabled in the lane; the built-in projection canvas renders (screenshot 05) |
| Negative: duplicate venue coords | PASS | policy test: two events at one coordinate cluster, both accessible |
| Negative: conflicting dates | PASS | dedup → CONFLICT path unchanged (store.ts); snapshot re-use prevents re-execution |
| Negative: expired artwork | PASS | policy test T16b |
| Negative: future event, sales closed | PASS | lifecycle test: SOLD_OUT stays upcoming; EventScreen waiting-room path unchanged |

## 7. Change and release boundaries

- **In scope:** discovery correctness, finished archive, map contracts, media gating, expanded-catalogue adapters, prospect pipeline, reports.
- **Out of scope / not done (by design):** merging any MR; production deploy; live payments; contacting prospects; publishing third-party artwork; geocoding calls; new external providers.
- **Release gates preserved:** publication axis fail-closed; RBAC default-deny on `/api/catalog/*`; the Draft MR is the only delivery channel.
