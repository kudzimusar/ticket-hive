# Catalog Public Integration Proposal — TH-CATALOG-INGEST-UX-01-LR01-R2

**Programme:** TH-CATALOG-INGEST-UX-01-LR01-R2 (TicketHive Catalogue & Commercial Intelligence)
**Task ID:** 3-b — Public Discovery and Experience Specialist (Agent F)
**Date:** 2026-11-26
**Status:** Forward integration proposal (design contract only — **no release authorization**; nothing here publishes research or demo records)
**Repo:** `/home/z/my-project`, branch `feat/th-catalog-ingest-ux-01-r2`
**Directive anchors:** §3.1 (public surface inventory — PRESERVE), §6 (Agent F charter), §8.2 (homepage), §8.4 (profiles & discovery), §8.5 (design quality)

---

## 0. Scope and preservation statement

The public consumer experience is accepted, working product. This document proposes **how future Owner-authorized catalogue records eventually enter the existing surfaces** — it does not change them today. Every proposal below obeys three invariants:

1. **Presentation stability** — the view system (`src/lib/views.ts`), the shared discovery kit (`src/components/discovery/kit.tsx`), the editorial hero, photographic cards, gold-accented hierarchy, th-\* tokens, light/dark themes and mobile model all stay as-is. New catalogue data enters through the *data layer*, never through a new homepage or a re-skinned card.
2. **Truth before presentation** — a surface may only render what the live, predicate-guarded engine returns. No badge, count, rail or "trending" claim is ever derived from worksheet frequency, research status or optimism (directive §8.2).
3. **Authorization gates publication** — nothing that originates in the research catalogue (`catalog_*` tables) is publicly visible until it has been authorized, converted to a real engine event row, and passes the public predicate. Sequence: Owner authorization → engine commerce row → public surface. Never the reverse.

Grounding facts verified in this working tree (2026-11-26):

- Public surfaces fetch exclusively via `engineFetch()` → same-origin `/api/engine/*` proxy (`src/app/api/engine/[...path]/route.ts`) and, SSR-side, `engineServer()` — both to the `/api/events` family.
- The engine applies `PUBLIC_EVENT_SQL` (`publication_status = 'PUBLISHED' AND status != 'DRILL'`) on `GET /api/events`, and `publicEventVisible()` 404s non-published detail rows (no existence oracle) — Agent C, task 2-a.
- The engine lists published events **regardless of date**; the client surfaces already separate "upcoming" from labelled "Past" history (Agent F, task 3-b, landed 2026-11-26 in `venue-page.tsx` / `artist-page.tsx` via `kit.isPastEvent` + `kit.PastBadge`).

---

## 1. Canonical event-route / SEO migration proposal

### 1.1 What exists today (the contract to stay compatible with)

- One Next route per the operating baseline: `src/app/page.tsx` (SSR, `force-dynamic`). Event detail is URL-driven: **`/?event=<slug>`** with server-fetched detail + all-in price preview; every other surface is an AppShell *view* deep-linked as `?view=<id>&id=<slug>&…` via `history.replaceState` (`app-shell.viewUrl`).
- The view system (`src/lib/views.ts`) is the single-writer navigation contract; `navigate("event", { id: slug })` is how every card, rail and search row opens an event. Deep links (`?event=`, `?claim=`, `?group=&share=&t=`) are load-bearing and must keep resolving.

### 1.2 The proposal — canonical `/event/<slug>` routes, sequenced AFTER Owner authorization

**Phase E0 (today, no change):** `/?event=<slug>` remains the canonical URL. It is SSR-rendered, shareable, and crawler-visible. Nothing is renamed before there is authorized inventory worth indexing.

**Phase E1 (when the first authorized editions publish):** add a dedicated Next route `src/app/event/[slug]/page.tsx` that reuses the *same* server data path as `page.tsx` today (`engineServer` `/api/events/:slug` + `/api/pricing/preview`) and renders the *same* `AppShell`/event view. `/?event=<slug>` keeps working and issues a permanent redirect (308) to `/event/<slug>`. Zero view-system changes: `navigate("event", …)` gains a URL form, not a new behavior.

**Phase E2 (SEO metadata, same trigger):** with a canonical route, attach real SSR metadata — `<title>`, description, Open Graph/Twitter image from the event cover, JSON-LD `MusicEvent`/`SportsEvent`/`Festival` schema (event status mirrors the *engine's* status, never research data), and `rel=canonical`. Market-aware `hreflang` alternates only if multi-market slugs ever diverge (they do not today).

**Phase E3 (profile routes, only if the SEO case is proven):** optionally extend the same pattern to `/artist/<organizer-slug>` and `/venue/<venue-slug>` backed by verified identity entities (§3). The existing `?view=artist|venue&id=` links redirect 308; the view components are reused verbatim.

**What stays stable throughout:** the view system, `ViewId` vocabulary, `navigate()` call sites, the checkout deep links (`?claim=`, `?group=&share=&t=`), and the 12 baseline captures' visual behavior. Migration is URL-layer only, owner-authorized, and each phase ships behind a feature flag reviewed by the integration lead.

**Sitemap/robots:** generated server-side from the public predicate (`PUBLISHED`, non-DRILL) — the same guard the JSON API uses — so a research row can never be surfaced by SEO infrastructure either.

---

## 2. Authorized-catalogue-to-rails contract

An authorized edition becomes an engine commerce row (`events` table, `publication_status = 'PUBLISHED'`) and then — and only then — the standard discovery math already in the surfaces picks it up. **No rail code changes are required for authorized inventory to appear.** The contract below defines *eligibility* and *guardrails*.

### 2.1 Verified fields that admit an edition to each surface

| Surface (existing) | Entry conditions (all engine-verified, post-authorization) |
|---|---|
| Home hero / featured | `status = 'ON_SALE'`, upcoming `starts_at`, real tier inventory (`tiers[].remaining > 0`), verified organizer identity, legitimate featured placement (a real placement decision recorded by an authorized operator — see §2.2) |
| Event rails (weekend, just-announced, arts/comedy, family) | upcoming `starts_at`, `ON_SALE`, real availability — computed by the existing `soonest()`/weekend-window logic |
| "Popular artists" rail | `organizer` field resolved to a **verified organizer identity**; rank = live upcoming event count (`kit.organizerStats`), never worksheet frequency |
| "Trending" rail | remains what it is today: a computed on-platform signal from live catalog data (counts of on-sale upcoming events per city). Worksheet row frequency is **not** a trending input |
| Category/genre chips & pages | `category` mapped through the existing taxonomy vocabulary (incl. `CATEGORY_ALIAS` normalization); genre keyword matching via `lib/taxonomy.ts` |
| City pages / tiles | `city` + `market` (five-market codes), live per-city counts |
| Venue page | `venue` resolved to a **verified venue entity**; upcoming/past split per task 3-b |
| Artist/organizer page | `organizer` resolved to a **verified organizer identity**; upcoming count, past editions labelled |
| Search results | engine `q`/`city` filters over the public row set (today) → validated search contract (§4) when inventory grows |
| Status pills (kit `statusEyebrow`) | "On sale now" only from `status = 'ON_SALE'` + real `remaining`; "Ends soon" only inside the existing ≤3-day window; "Sold out" only from `status = 'SOLD_OUT'` or zero remaining — all as already implemented |

### 2.2 Guardrails (directive §8.2, binding)

1. **No "Trending" from worksheet frequency.** Research presence, lead stage, outreach status or import counts never feed any popularity, ranking or trending computation. Trending stays derived from live on-sale inventory only.
2. **No "On sale"/"Sold out" without operational evidence.** These states come from the engine's real status + tier pools. A price *observation* from the catalogue is `SOURCE_OBSERVED` research data — it can never produce a price display, an "all-in from" figure or an availability claim on a public surface.
3. **No promoted placement without legitimate basis.** A "featured"/"promoted" slot requires (a) an authorized placement decision by a role with that right, (b) a recorded basis (commercial agreement, editorial programme), and (c) rendering that does not imply organic popularity. If any of the three is missing, the slot renders nothing — empty beats fake.
4. **Price display** uses the existing all-in pricing pipeline (`/api/pricing/preview` → `fmtMinorRetail`) only; catalogue price observations never render publicly.
5. **Identity claims** (organizer name, venue, city) render only from the verified engine row; normalized catalogue identities are the *reconciliation source*, not a display source.

---

## 3. Organizer / venue identity readiness (directive §8.4)

### 3.1 Mapping normalized entities onto the existing surfaces

- **Organizer (multi-series) → `artist-page`**. The page is keyed by the organizer display name today; once verified identities exist, the engine row carries a stable `organizer_id` while the display name stays the join key for the URL (`?view=artist&id=<name>` → later `/artist/<slug>` per §1.2 E3). The page's upcoming/past split (task 3-b), favorites, calendar and genre stats all operate per-organizer already — a normalized organizer with multiple series renders as one profile with all its series' authorized editions, which is the directive's intent ("an organizer should support multiple event series").
- **Venue (multi-edition) → `venue-page`**. Same pattern: `venue` display name is the URL key; a verified `venue_id` rides on the engine row. The venue page already groups every edition at that venue, computes "next up", splits past editions into the labelled history section, and derives per-event seat-map hints from the real detail — i.e. it is already edition-aware. A normalized venue entity adds verified location metadata and canonical identity, not a new surface.
- **Series → editions.** Annual editions (e.g. `…-convention-2027`) already exist as engine rows; the catalogue's series/edition graph becomes the *reconciliation* layer that links them, and can later drive an "Other editions" affordance on the event/profile pages. That affordance is deliberately **not** proposed for this wave — it is a presentation addition that waits until authorized multi-edition inventory actually exists.

### 3.2 Sports: league vs fixture (directive §8.4)

- A **league/competition** (catalogue `SERIES`/`LEAGUE` entity) is never a bookable row; it maps to the organizer/series identity layer. The existing home "Sports teams and fixtures" rail (`organizerStats` over `category = 'sports'`) and the artist page for a club/league body render the *identity*, with its authorized **fixtures** as the event rows.
- A **fixture** (edition) is the bookable unit: real `starts_at`, venue, tiers, on-sale status. The surface vocabulary already separates them: identity = profile page; fixture = EventCard with honest status pill.
- **Authorized home-club inventory** means the club (or its appointed promoter) holds the engine event row; a league body's research record about a fixture does not. Only the holder's row passes the public predicate.

### 3.3 Festivals: programme vs separately ticketable performance

- A **festival programme** (the umbrella) maps to the series/organizer identity layer (and may later render as a linked festival profile). It is not itself a bookable row unless it is separately on sale.
- **Separately ticketable performances** (day/stage/performance editions) are individual engine rows that may reference the same series identity. The existing surfaces render each as an honest EventCard; the future "part of {festival}" relationship is a display addition gated on authorized inventory (same discipline as §3.1's "Other editions").
- **Church events** (directive §8.4) follow the same rule with an honesty axis: public attendance / free registration / invitation-only / paid admission are *admission kinds on the engine row*, and only the paid and free-registration kinds carry a ticket CTA. An invitation-only edition must never render "Find tickets" — it renders as informational (the kit's `StatusEyebrow` "renders nothing when unknown" pattern is the precedent).

---

## 4. Search scaling: client-side today → server-side validated contract

### 4.1 What exists today (preserved, honest, and correct at current scale)

- `search-results-view.tsx` fetches `GET /api/events?q=&city=` (engine-side keyword/city filters over the predicate-guarded row set) and applies the date-range filter client-side over the returned rows; the city `<datalist>` is seeded from the live catalog. At ~10² events this is instant, always-fresh (`no-store`), and needs no index.
- Nav `search-bar.tsx` navigates into that view; it fetches nothing itself.

### 4.2 The proposed server-side validated search contract (triggered only when authorized inventory grows)

**Trigger:** authorized, published inventory grows past the point where a full-list fetch + client filtering stops being low-data-friendly (directive §8.5: mobile/low-data aware) — concretely, a few hundred rows. Until then, **nothing changes.**

**Contract (additive, engine-side — mirrors Agent B's normalization vocabulary):**

```
GET /api/events/search?q=&city=&category=&from=&to=&page=&page_size=
→ { events: EventSummary[], page, page_size, total, facets: { city: [...], category: [...] } }
```

- **Validated inputs** (zod-style, fail-closed): `q` length-bounded, `city` matched against the city registry, `category` against the engine category vocabulary (with `CATEGORY_ALIAS` normalization server-side), `from`/`to` ISO dates; unknown params rejected, never ignored.
- **Indexed**: SQLite FTS5 (or a covering index over `title, city, venue, organizer, category, starts_at`) inside the existing engine — no new service.
- **Paginated** with a stable `starts_at`-ascending order and a page cap; the UI renders the existing result-row anatomy with a "load more" control in the current list style — a pagination affordance, not a redesign.
- **Same predicate**: the query sits *behind* `PUBLIC_EVENT_SQL`; search can never find an unpublished/staged/DRILL row.
- **Client adoption**: `search-results-view.tsx` swaps its fetch URL and drops the client-side date filter in favor of server params — one contained diff in one file, sequenced after the engine endpoint lands and is contract-tested (Agent H).

Facets (live city/category counts) replace the current full-catalog datalist seeding, so the search filter bar stays honest as the catalog grows.

---

## 5. Sequencing summary

| # | Change | Precondition | Owner |
|---|---|---|---|
| 0 | (landed 2026-11-26) Past/upcoming split + "Past" labels on venue/artist pages | none — engine lists published events regardless of date | Agent F (done, task 3-b) |
| 1 | Authorized edition → engine `events` row (`PUBLISHED`) | Owner authorization + verified fields (§2.1) | Agents C/D + Owner |
| 2 | Rails/category/city/venue/artist surfaces pick it up | #1 only — **no UI change needed** | (automatic) |
| 3 | Canonical `/event/<slug>` route + SSR metadata + 308 from `/?event=` | ≥1 authorized edition live + integration-lead sign-off | Integration lead + Agent F |
| 4 | Verified organizer/venue identity ids on engine rows | normalized catalogue entities authorized | Agents C/D |
| 5 | Server-side validated search endpoint + adoption | authorized inventory scale threshold | Agent D (engine) + Agent F (view) |

---

## 6. Appendix — Agent F continuity audits (2026-11-26)

1. **Leak audit (task 3-d): clean.** All public surfaces (`fan/home-page.tsx`, `discovery/*`, `nav/*`, SSR `app/page.tsx`) fetch only the `/api/engine/events` family (list, detail, seats, favorites) via the same-origin proxy or `engineServer`; `city`/`category`/`q` are plain filters applied *after* the server-side `PUBLIC_EVENT_SQL` predicate. No public component imports `@/lib/catalog-client` or `@/components/catalogue/*`; the catalogue/CRM/staged data paths are BOH-only (`?staff=1`, staff/admin roles). Unpublished/staged/DRILL rows are invisible at both list and detail (404, no existence oracle). No leak found; no code change required.
2. **Empty states (task 3-a): already compliant — no change.** `search-results-view` (icon + "No events matched your search" + contextual suggestion + "Clear all filters"), `category-view` (kit `EmptyState` for zero-genre and zero-family, with honest "new shows land weekly" copy), `city-view` (kit `EmptyState` with "Browse all cities"). None are blank, raw, or marketing-claim-led; all use kit vocabulary.
3. **Date formatting (task 3-c): already consistent — no change.** Every public surface renders dates through `dayParts`/`fmtDate`/`fmtTime` (en-GB, "Sat, 5 Dec 2026" / "19:30"); no raw ISO string is rendered anywhere (grep-verified). Introducing date-fns now would add a second formatting system without fixing an inconsistency, so the existing Intl-based single vocabulary is preserved. **Forward item for the SEO phase (§1.2 E2):** render event-local times from the row's IANA timezone so absolute correctness follows the market (the catalogue contract's tz fields make this possible once authorized rows carry them).
4. **Historical events (task 3-b): landed.** `kit.isPastEvent` + `kit.PastBadge` (muted pill, status-eyebrow anatomy); venue/artist heroes count upcoming only ("· N past" when history exists); past editions render in a separated, labelled, still-deep-linkable section with no ticket CTA. With today's all-future catalog, both pages render byte-identically to the r2 baseline captures.
