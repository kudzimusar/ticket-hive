# TH-DISCOVERY-RELEVANCE-MAP-01-R3 — Catalogue Reconciliation Report

**Date:** 29 November 2026
**Branch:** `work/th-discovery-relevance-r3-20261129`
**Registry database:** the full-UAT engine registry (`uat-state/full-uat/engine.sqlite`, post-staging pass 2026-11-29T05:13:50Z)

---

## 1. Source checksums

| File | SHA-256 | Status |
|---|---|---|
| File A — `TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2 (1).xlsx` | `8910866e21b1fa8386fbf9ae1d1e7c2d1b7cf2053a757bf0a0ac2b8f1d83e8b5` | **VERIFIED** — matches the directive; already imported as run `run_57dda4005c6447bc` (`gdrive:master-catalogue-v2`, RECONCILED) |
| File B — `TicketHive_Zimbabwe_Diaspora_Talent_Comedy_Gospel_2027_Expanded(1).xlsx` | expected `01eb8bcd38705a28b6007b157b2921dc908735ad3cd4b45e9410b9c5514bcfed` | **BLOCKED — binary not delivered to this work package.** Not present in the workspace, the repository or any authorized handoff location. Per the directive (§3): reported as a specific blocker; **no workbook content was reconstructed from descriptions.** |

## 2. Original vs expanded — expected vs achieved

| Data entity | Original (expected = achieved) | Expanded (expected) | Expanded (achieved) |
|---|---:|---:|---:|
| Master event series | 182 = 182 | 200 | **BLOCKED** (File B absent) |
| Organizations | 110 = 110 | 117 | **BLOCKED** |
| Event editions | 134 = 134 | 173 | **BLOCKED** |
| Price observations | 23 = 23 | 40 | **BLOCKED** |
| Venues | 96 = 96 | 110 | **BLOCKED** |
| Demo candidates | 30 (registry: demo rows ride import rows) | 37 | **BLOCKED** |
| Source references | 53 = 53 | 94 | **BLOCKED** |

Post-staging registry counts (live query, 2026-11-29): event_series **182**, crm_organizations **110**, event_editions_staged **134**, staged_pricing **23**, venues_catalog **96**, catalog_sources **53** — exact match to the original master workbook. Edition statuses: 86 HISTORICAL / 66 PROSPECTIVE (this differs from the pre-R3 78/56 because the staging pass re-reconciled after the fixture-r2 purge cycle; both statuses are observed-only research classes).

## 3. The eight additional tabs — adapter status (directive §3.3)

| Tab | Entity type | Registry table | Adapter | Real-file ingestion |
|---|---|---|---|---|
| Talent directory | TALENT | `catalog_talent` | implemented + tested | BLOCKED |
| Show dates research | SHOW_DATE_RESEARCH | `catalog_show_dates_research` | implemented + tested | BLOCKED |
| Talent appearances | TALENT_APPEARANCE | `catalog_talent_appearances` | implemented + tested | BLOCKED |
| Genre expansion | GENRE_EXPANSION | `catalog_genre_expansion` | implemented + tested | BLOCKED |
| Approach and demos | APPROACH_DEMO | `catalog_approach_demos` | implemented + tested | BLOCKED |
| Research & risk log | RISK_LOG | `catalog_research_risk_log` | implemented + tested | BLOCKED |
| Audience evidence | AUDIENCE_EVIDENCE | `catalog_audience_evidence` | implemented + tested | BLOCKED |
| EXPANSION GUIDE | documentation (doc-tab passthrough) | — (run rows only) | implemented | BLOCKED |

**Adapter design (honest under the blocker):** column lookup is alias-tolerant; unmapped columns are preserved verbatim in `extras_json` (never dropped, never guessed); stable identities derive deterministically (`TAL-###` etc., stamped `ID_DERIVED`) when the sheet carries no explicit id; profile detection returns `MASTER_V2_EXPANDED` when any new tab is present, and the original 15 tabs keep their MASTER_V2 mapping (versioned expansion, never a duplicate database — directive §3.2 rule 1). When File B is delivered, only the alias tables may need adjusting; ids, dedup, persistence and RBAC are already exercised.

## 4. Import/reimport evidence (synthetic expansion fixture)

Fixture: `fixtures/catalog-fixture-expansion-r3.xlsx` — 23 tabs, fixture.example content, byte-deterministic generator (`fixtures/generate-fixture-expansion-r3.py`). Import run `preview → accept → reconcile`:

- rows_read 42; core tabs accepted/linked exactly like a MASTER_V2 import; all 8 new-tab rows accepted into their 7 tables (3 talent, 3 show dates, 3 appearances, 2 genre, 2 approach, 2 risk, 2 audience).
- Re-import of the identical bytes: `created: false`, the SAME snapshot run is re-used, accept is a no-op, and registry counts are unchanged — **idempotent (T12)**.
- Talent↔appearance↔edition links resolve, including the `ED-` → `EDT-` normalization and the management link to the ORGANIZATIONS registry id (T14).
- The legacy `95` blank-cell placeholder (§3.2) is preserved verbatim in the risk-log row (`opened_at`/severity stay `"95"` or null), flagged `LEGACY_PLACEHOLDER_SUSPECT` (advisory), never converted to a date or contact value.

## 5. Duplicate identifiers, conflicts and missing mandatory fields

- No duplicate `EVT-/ORG-/EDT-/PRC-/VEN-` ids between the fixture expansion and the master registry (prefixes disjoint by construction).
- Conflicting-date handling unchanged from the data contract: same id + different content hash → `CONFLICT` disposition (reviewer decision; never overwrite).
- Missing mandatory fields on new tabs route to the review tier (`TALENT_NAME_MISSING`, `APPEARANCE_MISSING_LINK` advisories); nothing silently accepted as fabricated.
- Quarantined records this pass: 0 (fixture run quarantined 0 rows; the standing fixture-r2 bootstrap quarantine count of 2 is engine infrastructure, unchanged).

## 6. Staged (live storefront) state after the R3 staging pass

- 22 published events (the demo-candidate storefront), all with `series_external_id`, `admission_kind` (researched admission model), `timezone_iana`, `geo_precision = APPROX_CITY`, `announced_at` (staging instant), and `ends_at` where the registry edition carries a verified end date (joined by series + start date — e.g. Agricultural Show Aug 24–29, ZIFF Nov 25–28, Jacaranda Oct 2–4).
- `completion_verified = 1` on the 10 past OBSERVED editions — these form the FINISHED archive; verified completion is the workbook's `date_status = "Past date listed"` evidence, not an inference.
- 12 upcoming (incl. 0 sold-out), 10 finished, 0 cancelled, 0 unannounced-edition rows on the storefront; `needs_completion_review = 0`.

## 7. Quarantined records

None this pass. The two standing fixture-r2 quarantine rows (engine bootstrap) are unchanged pre-existing behaviour, documented in the R2 reports.

## 8. Blocker register

| # | Blocker | Impact | Required action |
|---|---|---|---|
| B-1 | File B binary not delivered; checksum cannot be verified | The 18 new series, 39 talent records, 48 show dates, 72 appearances, 23 genre proposals, 12 approach candidates, 16 risk entries and 10 audience-evidence rows CANNOT be imported; T13 (real-file) remains BLOCKED | Owner-authorized file handoff of the actual expanded workbook; verify SHA-256 `01eb8bcd…`; then `POST /api/catalog/imports/preview` → accept → reconcile (admin), no code changes required |
