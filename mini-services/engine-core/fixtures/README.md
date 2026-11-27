# Catalog Fixture R2 — README

**Programme:** TH-CATALOG-INGEST-UX-01-LR01-R2 · **Task:** 1-b (Agent B — Data
Intelligence & Workbook Normalization Specialist) · **Date:** 2026-11-26

## What this is — and what it is NOT

This is a **directive-derived demonstration fixture**. It is **NOT** a
snapshot of the Google workbook
(`1AUnP1GEbkIOWu2wD5awp3YOHz1fn_-Jtx1zBlxcrc5o`), which returned 401 sign-in
from this machine and was never accessed. No real workbook contents are
represented here.

The fixture stands in for the workbook while the ingestion contract is
exercised end-to-end:

- Tab names, tab order and record IDs follow **directive §4** (the 16
  directive-named `EVT-` records are included verbatim by ID and name).
- Edge cases and normalization rules follow **directive §7.1/7.3/7.4/7.5**
  and **§11 scenarios 1/3/4/5/8/9**.
- All attribute values (dates, prices, venues, contacts, URLs) are
  **synthetic, realistic-but-fixture data**. Every source URL uses the
  reserved `https://fixture.example/…` domain.

Authoritative column-level rules: **`platform/ops/research/catalog-ingest-data-contract-2026-11-26.md`**.

## Files

| File | Purpose |
|---|---|
| `generate-fixture.py` | Deterministic openpyxl generator (Python 3.12 + openpyxl). Re-runs reproduce identical content. |
| `catalog-fixture-r2.xlsx` | 15 tabs, same names/order as the workbook; header row frozen. |
| `catalog-fixture-r2.csv` | Flattened single CSV: leading `tab` column + union column set, same rows — the CSV ingestion path's exact input shape. |
| `verify-fixture.py` | Parse-back check: per-tab row counts + edge-case assertions. |

## Per-tab rows (146 entity rows + 44 documentation rows = 190)

| Tab | Rows | Notes |
|---|---:|---|
| Read me | 9 | Provenance/labels/replacement instructions |
| Master events | 20 | 16 directive-named + `EVT-9001..EVT-9004` validation rows |
| Organizations | 14 | Includes 2 alias variants (`ORG-0004`, `ORG-0008`) |
| Editions | 18 | Multiple annual editions: Shoko ×3, Jacaranda ×2, VFC ×2, ZITF ×2, ZAS ×2; sports fixtures as dated editions |
| Pricing | 12 | Source-observed ranges, integer minor units; USD/ZAR/GBP/AUD/AED |
| Venues | 12 | incl. diaspora venues (London/Perth/Dubai) + Johannesburg |
| Contacts | 6 | Public-domain published office channels only |
| Outreach | 14 | 12 UNCONTACTED / 2 CONTACTED (workbook truth: mostly uncontacted) |
| Demo catalogue | 10 | 5 READY + 1 each INCOMPLETE / RIGHTS_RESTRICTED / HISTORICAL_ONLY / UNSUPPORTED_MARKET / DEFERRED |
| Engine staging | 10 | All `commerce_blocked=TRUE`, visibility PRIVATE_DEMO/STAFF_ONLY |
| OCR intake | 10 | Extraction QUEUE (queued/failed) incl. exact duplicate pair |
| Sources | 12 | Evidence chain for every entity row |
| Research queue | 8 | One BLOCKED with reason |
| Repo mapping | 15 | Tab → target-entity mapping |
| Dictionary | 20 | Validation vocabulary (enums + rules) |

## Edge cases exercised

1. **2 exact duplicate rows** — OCR intake: `OCR-0009` appears twice, identical → `DUPLICATE_ROW`.
2. **1 event with missing date** — `EVT-9001` (`date_status=MISSING`, blank `date_local`).
3. **1 invalid currency** — `PRC-0011` currency cell `"ZWL99"` → quarantine `INVALID_CURRENCY`.
4. **1 formula-injection cell** — `EVT-9003` notes = `=HYPERLINK("http://evil.example","click")` (stored as a real formula in the xlsx; neutralized to `'=HYPERLINK(…)` in the CSV per contract §3.5).
5. **1 unsupported market country** — `EVT-9002` (`country=BR`) + demo `DEM-0009` (`UNSUPPORTED_MARKET`).
6. **1 historical past-dated edition** — `EDT-0001` (2024-09-27, `HISTORICAL`) among others.
7. **1 undated future series** — `EVT-9004` (`date_status=UNDATED_FUTURE`; no editions invented).
8. Bonus: year-only ambiguous date (`PRC-0012` observed_at `"2025"`), org alias variants, league-vs-fixture separation, diaspora `RESEARCH_ONLY` rows (GB/AU/AE/US with Europe/London, Australia/Perth, Asia/Dubai, America/New_York).

## How the real workbook replaces this fixture

1. The **Owner exports the real workbook** (15 tabs) as `.xlsx` (or the
   flattened CSV in the same shape as `catalog-fixture-r2.csv`).
2. An authorized staff user uploads it through the **admin catalog-import
   API** (Agent D: preview → import → reconcile → accept). Nothing is parsed
   from this fixture directly into commerce tables.
3. Ingestion follows **one reconciliation pass** per the data contract:
   normalize (IANA timezones, ISO-4217 minor units, original local dates),
   validate, dedup (`source_system + external_id + content_hash`), quarantine
   with reason codes, then reviewer decisions for alias merges and quarantine
   dispositions. Re-import of an unchanged file is a no-op (idempotency).
4. This fixture is then retired — it must never be mixed with real workbook
   data in the same import run (its `source_system` differs, so accidental
   cross-contamination is detectable).

## Safety properties

- No fixture row represents an authorized offer, published event, ticket
  inventory, or recorded contact beyond published public-domain channels.
- Staged/demo rows are `PRIVATE_PREVIEW_ONLY`, `commerce_blocked`, and
  `STAFF_ONLY`/`PRIVATE_DEMO` — they can never enter events, tiers, orders,
  holds, passes, payments or public listing paths.
