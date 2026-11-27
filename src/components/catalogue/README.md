# Catalogue workspace — Back-of-House Commercial Intelligence UI

Agent E deliverable for **TH-CATALOG-INGEST-UX-01-LR01-R2, Task 2-c**.
Everything in this directory is the staff/admin Back-of-House surface for the
upstream research registry — kept strictly separate from live commerce
(`events`, tiers, inventory, checkout). Records rendered here are research
observations and staged data: never on-sale inventory, never partnership
claims.

## Component inventory

| File | Lines (approx) | Purpose |
|---|---|---|
| `catalogue-workspace.tsx` | 191 | Host component: left-rail section nav (lg+), mobile select, mounts the 9 sections. Exports `CatalogueWorkspace`, `CatalogueSectionId`, `useCatalogue`. |
| `kit.tsx` | 317 | Shared primitives: context (`CatalogueProvider` / `useCatalogue`), formatting helpers (`asText`, `prettifyEnum`, `fmtDatePrecision`, `fmtStamp`, `fmtMinorUnits`, `fmtPriceRange`), `Pill` + typed status pills, `SectionHeader`, `StatCard`, `FieldRow`, `LoadingRows`, `EmptyState`, `ErrorState` (403/404-aware), `ScrollBox`, `CountBadge`, filter vocabularies. |
| `overview-section.tsx` | 375 | §1 Overview — research totals, evidence quality, market spread, upcoming observations, incomplete editions, outreach progress, authorization blockers, recent imports. |
| `organizations-section.tsx` | 581 | §2 Organizations — directory (query/sector/market/stage/priority), profile drawer: aliases, contacts, series, outreach, rights, authorizations, sources, demo shortcut. |
| `series-section.tsx` | 392 | §3 Event series — parent brands/leagues; detail drawer with editions, price observations, validation codes. |
| `editions-section.tsx` | 551 | §4 Editions — filters (status/market/series/query) + optional **group by series**; full-provenance drawer (opens from the row — `EditionSummary` carries the provenance envelope). |
| `venues-section.tsx` | 395 | §5 Venues — query/city/country filters, verified badges, detail drawer with linked editions + source conflicts. |
| `intake-section.tsx` | 779 | §6 Intake & reconciliation — upload → preview (xlsx as base64, csv as text), run list, run drawer: counters, warnings, validation rows with **expandable verbatim raw vs normalized diff**, disposition/validation filters, admin-gated "Re-run reconciliation pass" + "Accept into internal staging" (visible-but-disabled for staff). |
| `evidence-section.tsx` | 417 | §7 Evidence & rights — tabs: asset rights (UNPROVEN/PERMITTED/RESTRICTED), sources registry, OCR queue (queue semantics), research queue. |
| `outreach-section.tsx` | 618 | §8 Outreach — honest pipeline (UNCONTACTED stays uncontacted), org/stage/query filters, record drawer, "Log activity" dialog (`POST /api/catalog/outreach`). |
| `demo-studio-section.tsx` | 645 | §9 Demo Studio — candidate gallery (every classified candidate, six DemoStatus badges, verbatim reasons), status filters, disclosure banner, and the private preview overlay host (**Agent G — see the Demo Studio section below**). |
| `demo-studio/demo-kit.tsx` | 269 | Agent G shared primitives: status tone/hints, TicketHive brand-library artwork map, deterministic mock seeds, mock tiers, honest date/place lines, disclosure banners. |
| `demo-studio/demo-event-preview.tsx` | 382 | Agent G attendee-facing read-only event page — cinematic hero, info dl, source-observed or clearly-fictional pricing, disabled checkout CTA, mock QR illustration. |
| `demo-studio/demo-promoter-preview.tsx` | 348 | Agent G example promoter dashboard — illustrative metrics, attendance curve, sales funnel, allocation and settlement panels (all labelled fiction). |
| `demo-studio/demo-pitch-summary.tsx` | 274 | Agent G rights-safe pitch summary with client-side "Copy summary" / "Download .md" exports (`buildSummaryMarkdown`). |
| `demo-studio/demo-qr-illustration.tsx` | 127 | Agent G decorative mock QR/admission illustration (static SVG, encodes nothing). |

Type companion: `src/lib/catalog-client.ts` — the typed API client **and the
endpoint contract Agent D implements** (and Agent H tests). Do not fork these
types in components; import from there.

## Wiring instructions (integration lead)

The only file the host needs is the workspace component:

```tsx
import { CatalogueWorkspace } from "@/components/catalogue/catalogue-workspace";

// inside an authorized staff/admin workspace tab (directive §8.1 — alongside
// Overview / Promoter / Clients / APIs / Channels / ops, via the existing
// workspaceTabsFor role logic — the engine still enforces authorization):
<CatalogueWorkspace
  role="staff"                 // or "admin" from the live session
  token={sessionToken}         // optional; falls back to the role demo token
  onToast={(msg) => notify(msg)}
  onOpenDemoCandidate={(c) => openDemoStudio(c)}  // optional — Agent G / demo host wiring
/>
```

- `role: CatalogRole` ("staff" | "admin") — read floor; admin unlocks the
  reviewer-pass buttons in Intake (server enforces regardless).
- `token?: string` — live session token; omit to use the role's demo token.
- `onToast?: (msg: string) => void` — wire to the app's notice surface.
- `onOpenDemoCandidate?: (candidate: { external_id: string; candidate_title: string }) => void`
  — deep-link hook used by the Organizations profile drawer and the Demo
  Studio section to open a private preview.

No global CSS or token changes are needed: only existing `th-*` semantic
tokens, shadcn/ui primitives and the repo `thin-scrollbar` class.

## Agent G integration slot (Demo Studio)

`demo-studio-section.tsx` is a deliberate **shell** — G replaces its candidate
table with the real private pitch experience. The slot contract:

1. **Data** — `catalogClient.demoCandidates()` / `catalogClient.demoCandidate(id)`
   (`GET /api/catalog/demo/candidates[/:id]` → `DemoCandidate` /
   `DemoCandidateDetail` with `event`, `edition`, `organization`, `venue`,
   `pricing[]`, `mock_tiers_allowed`).
2. **Trigger** — consume `onOpenDemoCandidate` from `useCatalogue()` (the
   workspace passes the host callback through), or replace the "Open private
   preview" button row. The Organizations section already emits this callback.
3. **Hard rules** — never route candidates through the real `EventScreen` or
   any pricing/checkout API; previews are read-only renderers; clearly
   fictional mock tiers only where `mock_tiers_allowed` is true; the
   disclosure banner ("Private demonstration only — no official partnership
   or ticket sale is represented.") must stay visible.
4. **Keep** — the banner, the six `DemoStatus` values and verbatim
   `status_reason` rendering are contract-mandated.

## API contract summary (client → engine)

| Client method | HTTP (engine path) | Response type |
|---|---|---|
| `overview()` | `GET /api/catalog/overview` | `CatalogOverview` |
| `organizations(params)` | `GET /api/catalog/organizations?query&sector&market&stage` | `{ organizations: OrganizationSummary[] }` |
| `organization(id)` | `GET /api/catalog/organizations/:id` | `OrganizationProfile` |
| `series(params)` | `GET /api/catalog/series?query&market` | `{ series: SeriesSummary[] }` |
| `seriesDetail(id)` | `GET /api/catalog/series/:id` | `SeriesDetail` |
| `editions(params)` | `GET /api/catalog/editions?status&market&seriesId&query` | `{ editions: EditionSummary[] }` |
| `venues(params)` | `GET /api/catalog/venues?query&city&country` | `{ venues: VenueSummary[] }` |
| `venue(id)` | `GET /api/catalog/venues/:id` | `VenueDetail` |
| `imports()` | `GET /api/catalog/imports` | `{ runs: ImportRun[] }` |
| `previewImport(input)` | `POST /api/catalog/imports/preview` | `ImportRun` |
| `importRun(runId)` | `GET /api/catalog/imports/:runId` | `ImportRunDetail` |
| `importRows(runId, params)` | `GET /api/catalog/imports/:runId/rows?disposition&status` | `{ rows: ImportRow[] }` |
| `acceptImport(runId, reviewer)` | `POST /api/catalog/imports/:runId/accept` (admin) | `{ run: ImportRun }` |
| `reconcileImport(runId)` | `POST /api/catalog/imports/:runId/reconcile` (admin) | `{ run: ImportRun }` |
| `ocr()` | `GET /api/catalog/ocr` | `{ items: OcrItem[] }` |
| `sources()` | `GET /api/catalog/sources` | `{ sources: SourceRecord[] }` |
| `researchQueue()` | `GET /api/catalog/research-queue` | `{ items: ResearchItem[] }` |
| `outreach(orgId?)` | `GET /api/catalog/outreach?orgId` | `{ records: OutreachRecord[] }` |
| `logOutreach(input)` | `POST /api/catalog/outreach` | `{ record: OutreachRecord }` |
| `rights()` | `GET /api/catalog/rights` | `{ rights: AssetRight[] }` |
| `demoCandidates()` | `GET /api/catalog/demo/candidates` | `{ candidates: DemoCandidate[] }` |
| `demoCandidate(id)` | `GET /api/catalog/demo/candidates/:id` | `DemoCandidateDetail` |

Browser calls travel through the same same-origin engine proxy as
`src/lib/engine.ts` (`engineFetch` → `/api/engine/catalog/…`) with the Bearer
token from the workspace role/token.

## Honesty rules baked into every section

- Price observations are **source-observed facts**, never offers — no
  inventory, tiers or fees are derived from them.
- Readiness vocabulary is HISTORICAL / CONFIRMED / PROVISIONAL / UNCONFIRMED —
  never "On sale" / "Sold out".
- `utc_derived` renders only when fully determined (day precision + observed
  time + validated tz).
- Outreach records never imply contact the data does not evidence;
  UNCONTACTED is rendered as the honest floor.
- Import previews write nothing; acceptance is admin-gated and visible-but-
  disabled for staff (hiding UI is not authorization).
- All cell values render as plain text — no link interpretation, no HTML.
- Demo candidates are PRIVATE_PREVIEW_ONLY with the disclosure banner always
  visible.

## Demo Studio (Agent G) — Task 3-a integration contract

`demo-studio-section.tsx` is no longer a shell: it is the Demo Studio host,
and everything under `src/components/catalogue/demo-studio/` is Agent G's
isolated, commerce-free pitch experience. The old slot rules still bind
(and are enforced in code):

- **Data** — the ONLY network calls the Demo Studio makes are
  `catalogClient.demoCandidates()` (gallery) and
  `catalogClient.demoCandidate(id)` (card enrichment + preview payload),
  both read-only `GET /api/catalog/demo/candidates[/:id]`. Gallery
  enrichment uses `Promise.allSettled`, so partial detail failures degrade
  to summary-only cards; a failed list call renders the shared
  `ErrorState` with retry.
- **Never commerce** — nothing imports from
  `src/components/fan/fan-journey.tsx`, `seat-map.tsx` or
  `group-checkout.tsx`; no `/api/engine/orders|holds|payments|pricing`
  fetch exists anywhere under `demo-studio/`; the single checkout-style CTA
  is permanently disabled with no handler ("Demonstration only — ticket
  sales are disabled in private preview"). Visual parity with the real
  event page is re-created with the same `th-*` tokens, `th-photo`
  cinematic hero, `font-outfit` headings and tier-card grammar — not by
  reusing its code or hooks.
- **Mock tiers** — rendered only when `mock_tiers_allowed` is true AND
  `pricing[]` is empty; every card is dashed-gold and labelled
  "Illustrative only — not an offer" / "Fictional amount". Observed prices
  render as "Source-observed pricing (not an offer)". When neither is
  available, the honest gap is shown (scenario 9).

### Component map

| File | Role |
|---|---|
| `demo-studio-section.tsx` | Section host: candidate gallery grid (title/org/place/date+tz/status/verbatim reason), status filter pills + search, classification-coverage note ("Fixture candidates: N classified" — counts mirror the payload, never invented), the full-viewport preview overlay (shadcn Dialog, focus trap + Esc), sticky "Return to Demo Studio" control, org-context header with prospect link-back. |
| `demo-studio/demo-kit.tsx` | Shared primitives + the six-status vocabulary, brand-library artwork map, deterministic FNV-1a hash, mock tiers, `DemoDisclosure` banners. |
| `demo-studio/demo-event-preview.tsx` | Tab 1 — attendee-facing read-only event page (cinematic hero, info dl, pricing presentation, organizer card with prospect link, inert checkout rail, mock QR). |
| `demo-studio/demo-promoter-preview.tsx` | Tab 2 — example promoter dashboard: illustrative stat cards, SVG attendance curve, funnel, allocation and settlement panels, "Illustrative" badges + watermarks, deterministic values. |
| `demo-studio/demo-pitch-summary.tsx` | Tab 3 — rights-safe pitch summary; "Copy summary" (async clipboard) and "Download .md" (client-side Blob) — no server writes. Exports `buildSummaryMarkdown(detail)`. |
| `demo-studio/demo-qr-illustration.tsx` | Decorative static-SVG mock admission pass (deterministic from the candidate id; encodes nothing, calls nothing). |

### onOpenDemoCandidate flow

1. The workspace host may pass `onOpenDemoCandidate` through
   `CatalogueWorkspaceProps` → `useCatalogue()`.
2. The Demo Studio section CONSUMES it: every preview opened from the
   gallery calls it with
   `{ external_id, candidate_title }` AFTER the overlay opens — the host
   can deep-link, route or log demo usage. When no callback is wired the
   gallery still opens previews self-hosted (nothing is disabled).
3. The Organizations profile drawer emits the same callback; because the
   context callback flows host-ward, a host that wants org-drawer
   shortcuts to open previews should render `CatalogueWorkspace` and route
   that callback back into the Demo Studio (e.g. switch the workspace to
   the `demo` section and open the candidate id). The section itself never
   routes.

Overlay anatomy: shadcn `Dialog` at `max-w-[1200px]` / `94dvh` with a
non-scrolling header (compact disclosure + candidate title + external ids +
org context + "Prospect record" + "Return to Demo Studio" `DialogClose`)
and a `Tabs` body (Attendee preview / Promoter example / Pitch summary)
whose content panes scroll with `thin-scrollbar`. Esc and the X-free header
button close; focus trap and aria labelling are Radix/shadcn defaults.

### DemoCandidateDetail fields the preview consumes (Agent D must deliver)

All fields from `DemoCandidate` (external_id, event_id, candidate_title,
demo_status, status_reason, demo_scope, prepared_at, source_id, notes)
plus the detail envelope — the preview renders **only** these, and every
null below must stay null (honest gaps render, never fabricated values):

| Path | Used for |
|---|---|
| `event.name`, `event.sector`, `event.entity_type`, `event.city`, `event.country`, `event.market_scope`, `event.organizer_name`, `event.evidence_class`, `event.external_id` | Hero badges, place fallback, organizer fallback, evidence pill, pitch context. |
| `edition.edition_label`, `edition.date_local`, `edition.date_precision`, `edition.time_local`, `edition.timezone`, `edition.utc_derived`, `edition.city`, `edition.country`, `edition.market_scope`, `edition.status` | "Local date + IANA timezone + historical/prospective status" line, hero meta, market-scope badge, pitch context. |
| `organization.name`, `organization.external_id`, `organization.org_type`, `organization.sector`, `organization.city`, `organization.country`, `organization.market_scope`, `organization.lead_stage`, `organization.evidence_class` | Organizer card, prospect link-back, pitch summary, gallery enrichment. |
| `venue.name`, `venue.venue_type`, `venue.city`, `venue.country`, `venue.capacity_observed`, `venue.verified` | Venue line, verified/unverified + capacity-observed pills, gallery enrichment. |
| `pricing[].tier_label`, `pricing[].observation_type`, `pricing[].currency`, `pricing[].minor_unit_exponent`, `pricing[].amount_min`, `pricing[].amount_max`, `pricing[].price_basis`, `pricing[].observed_at`, `pricing[].observed_at_precision`, `pricing[].source_id`, `pricing[].external_id` | "Source-observed pricing (not an offer)" cards and pitch summary lines. |
| `mock_tiers_allowed` | Gate for the clearly-fictional mock tier set (deterministic amounts in the market-mapped display currency — never an offer). |

Null/empty behaviour: missing event/edition/organization/venue renders
honest "no … observed" floors; missing pricing with `mock_tiers_allowed`
false renders the scenario-9 limitation note; `demo_status` gates the open
action (READY only) while every non-READY candidate stays visible with its
verbatim `status_reason`.
