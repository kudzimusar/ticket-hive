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
| `demo-studio-section.tsx` | 373 | §9 Demo Studio shell — candidate list with eligibility badges, disclosure banner, **Agent G integration slot** (see below). |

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
