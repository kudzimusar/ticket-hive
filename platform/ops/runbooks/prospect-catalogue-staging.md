# Prospect Catalogue Staging — full-uat lane (owner workbook)

**Date:** 2026-11-29
**Programme:** TH-CATALOG-INGEST-UX-01 follow-up (owner UAT request)
**Applies to:** `scripts/uat/stage-prospect-catalogue.ts`, branch `work/th-prospect-catalogue-staging-20261129`

## Context

The full-uat preview lane boots from the repo's synthetic demonstration seed:
114 storefront events ("African Stars Tour 2027" class), 4 corporate demo
clients, and — until the owner exported it — a directive-derived fixture-r2
catalogue stand-in (the real Google workbook was 401-inaccessible at contract
time; `platform/ops/research/catalog-ingest-data-contract-2026-11-26.md` §0).

The owner has now exported the authoritative workbook ("TicketsHive —
Zimbabwe & Diaspora Master Prospect Catalogue v2") and asked that the UAT
surfaces run on that clientele instead of the legacy demo. The data contract
anticipated exactly this: *"Owner exports the real workbook as .xlsx and
imports it via the admin catalog-import API; one reconciliation pass."*

## What the staging pass does

`bun scripts/uat/stage-prospect-catalogue.ts [--xlsx PATH] [--base URL] [--db SQLITE]`

1. **Import** — pushes the real workbook through the admin catalog-import API
   (preview → accept → reconcile) when no real run exists. Skipped when the
   `gdrive:master-catalogue-v2` run (or a prior `master-catalogue-v2.xlsx`
   admin-upload) is already ACCEPTED/RECONCILED.
2. **Purge** — removes the synthetic `fixture-r2` registry rows. Dedup in the
   accept pipeline is keyed by `(source_system, external_id)`, so the real
   import coexists with (never replaces) the stand-in; this phase completes
   the contract's "drop-in replacement" semantics. Also removes the synthetic
   `loi_promoters` demo rows (the workbook records zero signed LOIs).
3. **Reset** — removes the synthetic storefront: seed events are identified by
   the id pattern `evt_<region>_*` (e.g. `evt_hre_praise`); every event
   created through the promoter route is `evt_<hex>` and is **never touched**,
   so owner/promoter activity during UAT survives re-runs. Legacy demo
   corporate clients, their CORPORATE-kind orders, holds, claim codes and
   event-bound artifacts are removed with them.
4. **Stage** — materializes the 22 ZW/ZA demo candidates (of the workbook's
   curated 30) onto the storefront through `POST /api/promoter/events` — the
   sanctioned self-service write path into the commerce model. The 8 diaspora
   candidates (GB/AU/AE/CA/US) stay **registry-only**, per the workbook's own
   market gate ("research only — market extension"; engine markets ZW ZA KE
   NG GH).
5. **Clients** — seeds the corporate client registry from the imported
   workbook organizations (98 ZW orgs; sector → segment: Church/Gospel→FAITH,
   Education→SCHOOL, Charity/Community→NGO, else CORPORATE), lifecycle
   PROSPECT because the workbook records every org as uncontacted. Overseas
   orgs cannot become client rows (the `clients.market` CHECK allows
   ZW/ZA/KE/NG/GH) — they remain visible in the catalogue organizations
   console.

## Honesty rules carried from the workbook

- Real organizer/event names appear for **discovery in the owner's sandbox
  only**; every staged description carries the "illustrative and unaffiliated,
  no organizer authorization implied" label plus the catalogue source URL.
- No real posters/artwork are reused — generic repo art only (the workbook's
  own `generic_art_candidate` column).
- Observed dates are staged as observed; date-unconfirmed candidates get a
  clearly-labelled **provisional sandbox date (TBC)**.
- Observed price ranges become tiers labelled "source-observed — not a live
  offer"; everything else is labelled **demonstration pricing**.
- The workbook file itself is **not committed** to this public repository —
  it is owner-supplied runtime input (`--xlsx`), exactly like live provider
  credentials. Default path: the owner upload location in the UAT sandbox.

## Lane wiring

`.zscripts/dev.sh` (platform-supervisor-restartable lane) runs the staging pass
once the engine is healthy. The pass is idempotent: on a recycled lane with a
persisted `engine.sqlite` it is a no-op; on a fresh database it re-imports the
workbook (if present at the upload path), purges the seed, and re-stages.

## Verification checklist (run after staging)

- `GET /api/engine/events` → 22 published events; categories music 6 /
  festival 10 / sports 6; titles match the worksheet.
- Home page: worksheet events on the mosaic, non-zero category counts.
- Sports category page: 6 fixtures (the owner's "0 live events" complaint).
- Catalogue console (`?staff=1` → catalogue): 110 real organizations, 182
  series, 134 editions, 96 venues — no fixture-r2 rows.
- Clients console (`?staff=1` → clients): 98 PROSPECT rows from the workbook,
  zero legacy demo clients.
- Event detail + checkout: rails visible (sandbox rails; checkout exercisable
  with simulated payment only).
