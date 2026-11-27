# Catalog Ingestion Data Contract — TH-CATALOG-INGEST-UX-01-LR01-R2

**Programme:** TH-CATALOG-INGEST-UX-01-LR01-R2 (TicketHive Catalogue & Commercial Intelligence)
**Task ID:** 1-b — Data Intelligence & Workbook Normalization Specialist (Agent B)
**Date:** 2026-11-26
**Status:** Contract v1.0 (Wave 0 output; binding input to Agents C, D, E, G, H)
**Repo:** `/home/z/my-project`, branch `feat/th-catalog-ingest-ux-01-r2`

---

## 0. Provenance and honesty statement (read first)

1. The authoritative Google workbook (id `1AUnP1GEbkIOWu2wD5awp3YOHz1fn_-Jtx1zBlxcrc5o`) is **not accessible from this machine** (HTTP 401 sign-in required). No snapshot of it exists locally.
2. **Nothing in this document or in the fixture represents real workbook contents.** The demonstration fixture at `mini-services/engine-core/fixtures/catalog-fixture-r2.xlsx` is a **directive-derived demonstration fixture**: its row inventory, event names, tabs and edge cases are derived from directive sections 4 (worksheet contents), 7.1/7.3/7.4/7.5 (contracts) and 11 (scenarios 1/3/4/5/8/9). All attribute values (dates, prices, venues, contacts, URLs) are synthetic and clearly labelled.
3. When the Owner exports the real workbook, it **replaces** the fixture as a drop-in `.xlsx`/CSV through the admin import API (Agent D). This contract is written so that the real export maps in **one reconciliation pass**: every column, type, normalization rule, validation, quarantine condition and dedup key needed to classify each row is defined below and is deterministic. The only human decisions in the pass are (a) alias/duplicate merges and (b) quarantine dispositions.
4. Per directive §4, snapshot counts (182 events, 110 orgs, 134 editions, 23 prices, 96 venues, 17 contacts, 110 outreach, 30 demo, 30 staging, 75 OCR, 53 sources, 63 research) are **starting counts, not authorization counts**. Nothing in the workbook authorizes sale, publication, partnership or contact claims.

---

## 1. Scope

Column-level ingestion contract for all 15 workbook tabs:

| # | Tab | Populated records (workbook snapshot) | Fixture rows (demo) |
|---|---|---:|---:|
| 1 | Read me | documentation | 9 |
| 2 | Master events | 182 | 20 (16 directive-named + 4 internal validation rows) |
| 3 | Organizations | 110 | 14 |
| 4 | Editions | 134 | 18 |
| 5 | Pricing | 23 | 12 |
| 6 | Venues | 96 | 12 |
| 7 | Contacts | 17 | 6 |
| 8 | Outreach | 110 | 14 |
| 9 | Demo catalogue | 30 | 10 |
| 10 | Engine staging | 30 | 10 |
| 11 | OCR intake | 75 | 10 (incl. 1 exact duplicate pair) |
| 12 | Sources | 53 | 12 |
| 13 | Research queue | 63 | 8 |
| 14 | Repo mapping | mapping table | 15 |
| 15 | Dictionary | enum reference | 20 |

Fixture totals: 146 entity data rows + 44 documentation/reference rows = 190 rows across 15 tabs. The per-tab counts mandated by Task 1-b sum to 146 entity rows (the "~110–130" figure in the task brief is superseded by its own explicit per-tab counts).

---

## 2. Global identity, lineage and idempotency contract

### 2.1 External ID scheme (preserved, never minted by the ingest layer)

Workbook row IDs are the **stable external identity** and are preserved verbatim (directive §7.3). Prefixes:

| Prefix | Entity | Tab |
|---|---|---|
| `EVT-` | Event brand / series / league | Master events |
| `ORG-` | Organization / prospect | Organizations |
| `EDT-` | Dated edition / fixture | Editions |
| `PRC-` | Price observation | Pricing |
| `VEN-` | Venue | Venues |
| `CON-` | Contact observation | Contacts |
| `OUT-` | Outreach activity | Outreach |
| `DEM-` | Demo candidate | Demo catalogue |
| `STG-` | Staging item (fixture-extension of the scheme; real workbook rows may reuse source IDs) | Engine staging |
| `OCR-` | OCR queue item | OCR intake |
| `SRC-` | Source reference | Sources |
| `RSQ-` | Research task | Research queue |

Rules:

- IDs are strings, matched by regex `^(EVT|ORG|EDT|PRC|VEN|CON|OUT|DEM|STG|OCR|SRC|RSQ)-[A-Za-z0-9]{2,10}$`.
- An empty/missing ID on an entity row → quarantine `MISSING_EXTERNAL_ID`.
- A malformed ID → quarantine `MALFORMED_EXTERNAL_ID`.
- Internal surrogate keys are minted **only at acceptance** by Agent C's registry (e.g. `catalog_*` table PKs); the `external_id` always remains queryable as the cross-system join key.

### 2.2 Lineage envelope (every accepted row carries all of these)

`source_system` · `external_id` · `import_run_id` · `source_version_hash` · `original_tab` · `original_row_number` · `normalized_payload` · `validation_status` · `entity_linkage` · `evidence_source` (SRC- ids) · `reviewer_decision` · `audit trail` (directive §7.3).

- `source_system`: `"google-workbook"` for the Owner export; `"admin-upload"` for later admin uploads. Deterministic, lowercase.
- `import_run_id`: uuid assigned per import run. Re-import of an unchanged file is a **no-op for the domain model** (see dedup key).
- `original_tab` is carried implicitly by worksheet membership in `.xlsx`, and by the leading `tab` column in the flattened CSV path.

### 2.3 Dedup key (authoritative)

```
dedup_key        = sha256(source_system || US || external_id || US || content_hash)
content_hash     = sha256(canonical_json(normalized_row))
canonical_json   = JSON with sorted keys, UTF-8, no whitespace,
                   dates as ISO strings, amounts as integer minor units,
                   nulls preserved, formula cells stored raw+neutralized pair
US               = 0x1f unit separator
```

Duplicate classes and outcomes:

| Class | Definition | Outcome |
|---|---|---|
| **Exact duplicate** | Same `source_system` + `external_id` + `content_hash` (row identical) | Ingest keeps first occurrence; the repeat is logged `DUPLICATE_ROW` and is a no-op on re-import (idempotency). Fixture: OCR intake contains 2 identical rows sharing `OCR-0009`. |
| **ID collision** | Same `source_system` + `external_id`, different `content_hash` | Both quarantined `ID_COLLISION_CONFLICT`; reviewer must resolve. Never silently overwrite (directive §7.3). |
| **Alias / probable duplicate** | Different IDs but high name+city+country similarity, or an explicit `alias_of` reference | Flagged `ALIAS_REVIEW` (advisory only). Merge is a **reviewer decision**, never automatic. Fixture: `ORG-0004` vs `ORG-0003`, `ORG-0008` vs `ORG-0007`. |

No slug collision may ever overwrite a real organizer-managed event (directive §7.3): slugs for staged/demo entities are namespaced (e.g. `demo-` prefix) and checked against the live `events` table before creation.

---

## 3. Global normalization contracts

### 3.1 Dates and times (directive §7.4)

Every date-bearing field is ingested as **three coordinated values**:

| Field | Type | Rule |
|---|---|---|
| `*_original` | text | Verbatim source cell (e.g. `"2025"`, `"29 Dec 2026"`, `"2026-12-29"`). Never discarded. |
| `date_local` / `time_local` | ISO date / `HH:MM` 24h | **Original local** values only, with `date_precision` ∈ `DAY \| MONTH \| YEAR`. Year-only cells (fixture: `PRC-0012` observed_at `"2025"`) → precision `YEAR`, flag `AMBIGUOUS_DATE`, quarantine-optional (warn). |
| `utc_derived` | ISO 8601 instant | Computed **only when** `date_precision = DAY` **and** `time_local` present **and** `timezone` validated. Otherwise `null` with `utc_status = NOT_DETERMINED`. Inference of missing times/end-dates is **forbidden** (§3.6). |

- End dates (`end_date_local`) are stored only when observed; a multi-day edition without an observed end date is not assumed to be single-day.
- Historical vs prospective is a **status classification** (`HISTORICAL` when the local date is unambiguously past), not an assumption.

### 3.2 Timezones

- `timezone` is an **IANA tz-database zone name** string (e.g. `Africa/Harare`, `Africa/Johannesburg`, `Europe/London`, `Australia/Perth`, `Asia/Dubai`, `America/New_York`).
- Validation: string must exist in the tz database (validated at import, not at render). Failure → quarantine `INVALID_TIMEZONE`.
- A row may be missing `timezone` (unknown) — never default it; `utc_derived` stays `null`.
- DST correctness (e.g. `Europe/London` across BST/GMT) is the reason UTC is *derived*, never stored as a second local time.

### 3.3 Money (directive §7.4)

| Field | Type | Rule |
|---|---|---|
| `currency` | ISO-4217 alpha-3, uppercase | Validated against the ISO-4217 table. Anything else (fixture: `"ZWL99"`) → quarantine `INVALID_CURRENCY`. Historical/withdrawn codes (`ZWL`) valid only with an explicit `historical_currency` flag. |
| `minor_unit_exponent` | int, looked up | From the ISO-4217 table (USD/ZAR/GBP/AUD/AED = 2; KWD/BHD = 3; JPY = 0). **Never guessed.** |
| `amount_min` / `amount_max` | int, **minor units** | `"ZWL99"`-style or decimal strings are parsed to integer minor units using the exponent; unparseable → quarantine `UNPARSEABLE_AMOUNT`. |
| `observation_type` | enum | `SOURCE_OBSERVED` \| `AUTHORIZED_OFFER`. **All worksheet pricing is `SOURCE_OBSERVED` by default.** `AUTHORIZED_OFFER` exists only when a recorded organizer authorization (rights/authorization record, Agent C) backs it. |
| `price_basis` | enum | `ADVANCE` \| `DOOR` \| `VIP` \| `TABLE` \| `UNSPECIFIED` — only as observed. |

Forbidden inferences: no inventory, tiers, fees or on-sale status may be derived from an observed historical price range (directive §7.4). A price range is an observation about the **past**, not an offer.

### 3.4 Markets and rights

- Allowed-country matrix (binding, from R1 + directive §7.4):

| Country set | market_scope | Treatment |
|---|---|---|
| `ZW`, `ZA` | `OPERATIONAL_MARKET` | Wave 1 markets; eligible for future authorization path. |
| `GB`, `AU`, `AE`, `US` | `RESEARCH_ONLY` | Approved diaspora research/demo markets. Private demo only; **no live-market sales**. |
| anything else (fixture: `BR`) | — | Quarantine `UNSUPPORTED_MARKET_COUNTRY`; demo candidates get `UNSUPPORTED_MARKET`. |

- Validation: `country` ∉ matrix, or `market_scope` inconsistent with `country` (e.g. `RESEARCH_ONLY` + `ZW`) → quarantine `MARKET_SCOPE_MISMATCH`.
- **Diaspora attendance locations** (an event physically in London) and **diaspora buyers paying for ZW/ZA events** are different concepts: the former is `RESEARCH_ONLY` event market data; the latter stays inside the existing payment-rail strategy for `ZW`/`ZA` events (R2). The ingest layer must never conflate them.
- Rights: no official poster, logo, artwork or media reuse without a recorded rights entry referencing a `SRC-` source with sufficient rights. Missing rights is a **displayed limitation** (directive scenario 9), never a silent default image.

### 3.5 Formula-injection defense (CSV/XLSX)

- Any cell whose raw string form begins with `=`, `+`, `-`, `@` (or contains TAB/CR/LF control characters) is **untrusted**.
- On ingestion it is stored as a raw text pair (`raw_value`, `neutralized_value` where neutralized = `'` + raw) and flagged `FORMULA_INJECTION_NEUTRALIZED`.
- On any export (xlsx, CSV, JSON→UI) the **neutralized** form is written; the cell is never written as a spreadsheet formula and never evaluated. UI renders such values as plain text with no link interpretation.
- The leading `'` is the escape convention in both xlsx and CSV so downstream spreadsheet apps cannot re-interpret the payload.
- Fixture: Master events `EVT-9003` `notes` = `=HYPERLINK("http://evil.example","click")` (stored as a real formula cell in the fixture xlsx to exercise the parser; the fixture CSV carries the neutralized `'=HYPERLINK(...)` form).

### 3.6 Eligibility classification (evidence classes)

Every fact row is classified `evidence_class`:

| Class | Definition | Consequence |
|---|---|---|
| `VERIFIED_FACT` | Official first-party source, **or** ≥2 independent sources agree | May drive linked entity creation and (with rights) demo visuals. |
| `OBSERVATION` | Single source, unconfirmed | Staged as research data; shown as "observed", never as confirmed. |
| `LEGACY_OBSERVATION` | Historical/past-dated observation | Historical-reference only; no prospective claims. |

**Inference-forbidden list** (the engine may NEVER synthesize these; absence must surface as *unknown* in the UI — directive §4 "Do not infer", scenario 9):

`start times · end dates · capacities · prices · ticket tiers · inventory · on-sale status · sold-out status · promoted/trending status · contact person details · personal data · rights/authorizations · partnerships · venue assignments · category/genre assignments not observed`

### 3.7 Demo-candidate classification statuses (directive Agent G)

| Status | Rule (data-driven, computed + reviewer-confirmed) |
|---|---|
| `READY` | Dated edition + venue + in-scope country + no rights block + evidence ≥ OBSERVATION. Pricing shown must be labelled `SOURCE_OBSERVED` or clearly fictional mock tiers. Private preview only. |
| `INCOMPLETE` | Missing required render inputs (date/venue/organizer). UI shows the gap. |
| `RIGHTS_RESTRICTED` | Artwork/media rights not recorded for the candidate. |
| `HISTORICAL_ONLY` | Most recent observed edition is past; no confirmed future edition. Reference rendering only. |
| `UNSUPPORTED_MARKET` | Country outside the operational + research matrix. Preview prohibited. |
| `DEFERRED` | Explicit documented reason (e.g. authorization pending). |

All demo candidates render inside the isolated, non-commerce demo context (scenario 6: no order/hold/pass/payment intent from demo records).

### 3.8 OCR queue semantics (directive §7.5)

OCR intake rows are an **extraction queue**, not processed posters. `queue_status` ∈ `QUEUED \| FAILED \| EXTRACTED_PENDING_REVIEW`. Extracted text is untrusted until staff review; it can never publish content or create entities directly — extraction feeds Research queue tasks.

---

## 4. Per-tab column contracts

Legend: **Type** = storage type after normalization · **Req** = required for staging (else warn) · Q-code = quarantine condition. All tabs carry the lineage envelope (§2.2); `notes` (free text, injection-guarded) exists on every data row; `source_tab` is implicit (xlsx worksheet name / CSV `tab` column).

### 4.1 Tab `Read me` — import metadata (documentation only)

Not entity data. Parsed as key/value documentation; the ingest run records its declared fields (provenance, generation date, edge-case inventory) into the import-run summary.

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `key` | text | Y | Trimmed, snake_case |
| `value` | text | Y | Injection-guarded (§3.5) |
| `notes` | text | N | Free text |

Target: import-run metadata. Dedup: n/a (never a domain row). Quarantine: malformed rows → `MALFORMED_README_ROW` (non-blocking).

### 4.2 Tab `Master events` → `catalog_event_series` (event brand/series/league level)

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `EVT-` id | Y | §2.1 |
| `name` | text | Y | Trimmed; title case preserved as observed |
| `sector` | enum | Y | `music \| festival \| sports \| exhibition \| awards \| gala` |
| `entity_type` | enum | Y | `SERIES \| BRAND \| LEAGUE` — league/festival brands are **series-level**, never single saleable events |
| `city` | text | N | As observed; may be blank for multi-city leagues |
| `country` | ISO-3166 alpha-2 | Y | §3.4 matrix |
| `timezone` | IANA name | N | §3.2; blank = unknown |
| `primary_currency` | ISO-4217 | N | §3.3 |
| `organizer_org_id` | `ORG-` ref | N | FK check → `catalog_org`; unresolved ref → warn `UNLINKED_ORGANIZER` (not quarantine — linkage is research work) |
| `market_scope` | enum | Y | §3.4 |
| `date_status` | enum | Y | `DATED \| RECURRING \| UNDATED_FUTURE \| MISSING` — `MISSING` (date cell absent on a row implying a dated event, fixture `EVT-9001`) → warn + research task |
| `date_local` | ISO date | N | §3.1; only next/last known edition date as observed |
| `series_parent_id` | `EVT-` ref | N | Self-referencing FK for sub-brands; cycle check |
| `status` | enum | Y | `ACTIVE \| DISCONTINUED` as observed |
| `source_id` | `SRC-` ref | Y | FK → `catalog_source` |
| `source_url` | URL | N | Scheme-validated; fixture URLs use `https://fixture.example/…` |
| `evidence_class` | enum | Y | §3.6 |
| `notes` | text | N | Injection-guarded |

Target: `catalog_event_series` (1 row : 1 workbook row). Dedup: §2.3. Quarantine: `MISSING_EXTERNAL_ID`, `MALFORMED_EXTERNAL_ID`, `UNSUPPORTED_MARKET_COUNTRY` (fixture `EVT-9002`, BR), `INVALID_TIMEZONE`, `INVALID_CURRENCY`, `SECTOR_OUT_OF_ENUM`. Warnings: `MISSING_DATE` (`EVT-9001`), `FORMULA_INJECTION_NEUTRALIZED` (`EVT-9003`), `UNDATED_FUTURE_SERIES` (`EVT-9004`).

Sports league-vs-fixture separation (directive §8.4, scenario 4): a league row (`EVT-0104`, entity_type `LEAGUE`) is a series; dated fixtures live in Editions (`EDT-0012`). A league row is never itself a ticketable event, and undated "future fixtures" are never generated.

### 4.3 Tab `Organizations` → `catalog_org`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `ORG-` id | Y | §2.1 |
| `name` | text | Y | As observed; canonical form chosen by reviewer on alias merge |
| `legal_name` | text | N | Registered form, as observed |
| `alias_of` | `ORG-` ref | N | Explicit alias link; triggers `ALIAS_REVIEW` (§2.3) |
| `org_type` | enum | Y | `PROMOTER \| FOUNDATION \| ASSOCIATION \| GOVERNING_BODY \| LEAGUE_BODY \| VENUE_OPERATOR` |
| `sector` | enum | Y | §4.2 enum |
| `city` / `country` | text / ISO-2 | Y | §3.4 matrix |
| `priority` | enum | Y | `HIGH \| MEDIUM \| LOW` |
| `lead_stage` | enum | Y | `NEW \| RESEARCHING \| UNCONTACTED \| CONTACTED \| QUALIFIED` — workbook says most are uncontacted; `CONTACTED`/`QUALIFIED` only where an outreach record evidences it |
| `website` | URL | N | Scheme-validated |
| `source_id` | `SRC-` ref | Y | FK |
| `evidence_class` | enum | Y | §3.6 |
| `notes` | text | N | Injection-guarded |

Target: `catalog_org` + alias link table. Dedup: §2.3 (exact / collision / alias). Quarantine: ID/country/enums as above. Alias variants (fixture `ORG-0004`→`ORG-0003`, `ORG-0008`→`ORG-0007`) are flagged, not auto-merged.

### 4.4 Tab `Editions` → `catalog_edition`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `EDT-` id | Y | §2.1 |
| `event_id` | `EVT-` ref | Y | FK → `catalog_event_series` |
| `edition_label` | text | Y | e.g. `"Shoko Festival 2024"`, `"Dynamos vs Highlanders (representative fixture)"` |
| `date_local` / `time_local` / `end_date_local` | ISO date / `HH:MM` | date Y | §3.1 — original local only; UTC derived downstream |
| `timezone` | IANA | N | §3.2 |
| `venue_id` | `VEN-` ref | N | FK → `catalog_venue`; unresolved → warn `UNLINKED_VENUE` |
| `city` / `country` | text / ISO-2 | Y | §3.4 |
| `status` | enum | Y | `HISTORICAL \| CONFIRMED \| PROVISIONAL \| UNCONFIRMED` — past-dated rows (`EDT-0001` 2024-09-27, `EDT-0018`) are `HISTORICAL` |
| `price_ref` | `PRC-` ref | N | FK → price observation |
| `capacity_observed` | int | N | Only when observed; §3.6 forbids inference |
| `source_id` | `SRC-` ref | Y | FK |
| `evidence_class` | enum | Y | §3.6 |
| `notes` | text | N | Injection-guarded |

Target: `catalog_edition`. Dedup: §2.3 **plus** semantic key `(event_id, date_local, edition_label)` for cross-import duplicate detection. Quarantine: missing `date_local` on a dated edition → `EDITION_WITHOUT_DATE` (only when `status ≠ PROVISIONAL`); bad FKs/enums/country as above. Warnings: `HISTORICAL_EDITION` (fixture edge), `UNCONFIRMED_EDITION`.

### 4.5 Tab `Pricing` → `catalog_price_observation`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `PRC-` id | Y | §2.1 |
| `edition_id` | `EDT-` ref | N | FK; blank allowed for event-level observations |
| `event_id` | `EVT-` ref | Y | FK (lineage) |
| `tier_label` | text | Y | As observed (e.g. `"General access"`, `"VIP table"`) |
| `observation_type` | enum | Y | `SOURCE_OBSERVED` (default) \| `AUTHORIZED_OFFER` (§3.3) |
| `currency` | ISO-4217 | Y | `"ZWL99"` (fixture `PRC-0011`) → quarantine `INVALID_CURRENCY` |
| `minor_unit_exponent` | int | Y | Looked up (§3.3) |
| `amount_min` / `amount_max` | int minor units | Y | min ≤ max else quarantine `INVERTED_RANGE`; unparseable → `UNPARSEABLE_AMOUNT` |
| `observed_at` | date | Y | §3.1; year-only (`"2025"`, fixture `PRC-0012`) → `AMBIGUOUS_DATE` warn |
| `price_basis` | enum | N | §3.3 |
| `source_id` | `SRC-` ref | Y | FK |
| `notes` | text | N | Injection-guarded |

Target: `catalog_price_observation`. Never linked to `tiers`/inventory (directive §7.4). Dedup: §2.3. Quarantine: `INVALID_CURRENCY`, `UNPARSEABLE_AMOUNT`, `INVERTED_RANGE`, `OBSERVATION_WITHOUT_SOURCE`.

### 4.6 Tab `Venues` → `catalog_venue`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `VEN-` id | Y | §2.1 |
| `name` | text | Y | As observed |
| `venue_type` | enum | Y | `STADIUM \| GROUND \| ARENA \| HALL \| OPEN_AIR \| CONVENTION_CENTRE \| EXHIBITION_PARK \| BALLROOM` |
| `city` / `country` | text / ISO-2 | Y | §3.4 |
| `timezone` | IANA | N | §3.2 |
| `capacity_observed` | int | N | Observed only; conflicts flagged (`RSQ-0005`) |
| `address_observed` | text | N | Observed only |
| `source_id` | `SRC-` ref | Y | FK |
| `evidence_class` | enum | Y | §3.6 |
| `notes` | text | N | Injection-guarded |

Target: `catalog_venue` (supports multiple real editions per venue, directive §8.4). Dedup: §2.3 + semantic `(name, city, country)`. Quarantine: standard ID/enum/country rules.

### 4.7 Tab `Contacts` → `catalog_contact_observation`

**Public-domain information only** (Task 1-b rule): published office/role channels (e.g. `info@` addresses). No personal emails, phone numbers of individuals, or scraped private data.

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `CON-` id | Y | §2.1 |
| `org_id` | `ORG-` ref | Y | FK |
| `contact_point` | text | Y | e.g. `"General enquiries"` |
| `role` | text | N | Published role |
| `public_email` | email | N | RFC-validated; must be role/office address — personal-pattern addresses (e.g. `firstname.lastname@`) → quarantine `PERSONAL_DATA_SUSPECTED` |
| `public_phone` | phone | N | Blank in fixture (never fabricated) |
| `evidence` | enum | Y | `PUBLISHED_OFFICIAL \| PUBLIC_DIRECTORY` |
| `source_id` | `SRC-` ref | Y | FK |
| `notes` | text | N | Injection-guarded |

Target: `catalog_contact_observation`. Dedup: §2.3. Quarantine: `PERSONAL_DATA_SUSPECTED`, `CONTACT_WITHOUT_EVIDENCE`, `CONTACT_WITHOUT_SOURCE`.

### 4.8 Tab `Outreach` → `catalog_outreach_activity`

Workbook truth: most organizations are **uncontacted**. The system must never render a contact/relationship claim that an outreach row does not evidence (directive scenario 2, Agent E).

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `OUT-` id | Y | §2.1 |
| `org_id` | `ORG-` ref | N | FK; blank allowed for event-scoped rows |
| `event_id` | `EVT-` ref | N | FK |
| `channel` | enum | N | `EMAIL \| WHATSAPP \| PHONE \| IN_PERSON \| NONE` |
| `status` | enum | Y | `UNCONTACTED \| CONTACTED \| RESPONDED \| BOUNCED` — `CONTACTED` requires `last_attempt_date` |
| `last_attempt_date` | date | N | §3.1 |
| `next_action` | text | N | Planned action (does not imply it occurred) |
| `owner` | text | N | Assignee label |
| `source_id` | `SRC-` ref | Y | FK |
| `notes` | text | N | Injection-guarded |

Target: `catalog_outreach_activity`. Dedup: §2.3. Quarantine: `CONTACTED_WITHOUT_DATE`, `NO_ORG_NO_EVENT`. Fixture: 12 × `UNCONTACTED`, 2 × `CONTACTED`.

### 4.9 Tab `Demo catalogue` → `catalog_demo_candidate`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `DEM-` id | Y | §2.1 |
| `event_id` | `EVT-` ref | Y | FK |
| `candidate_title` | text | Y | Preview title |
| `demo_status` | enum | Y | §3.7 — all 30 real-workbook candidates must be classified (fixture: 5 READY, 1 each of INCOMPLETE / RIGHTS_RESTRICTED / HISTORICAL_ONLY / UNSUPPORTED_MARKET / DEFERRED) |
| `status_reason` | text | Y | Mandatory machine-readable-ish reason |
| `demo_scope` | enum | Y | `PRIVATE_PREVIEW_ONLY` (constant — no public listing, no sale) |
| `prepared_at` | date | Y | §3.1 |
| `source_id` | `SRC-` ref | Y | FK |
| `notes` | text | N | Injection-guarded |

Target: `catalog_demo_candidate`. Dedup: §2.3. Quarantine: `DEMO_STATUS_OUT_OF_ENUM`, `READY_WITHOUT_DATED_EDITION` (a READY candidate must resolve to a dated edition), `UNSUPPORTED_MARKET` (fixture `DEM-0009` ↔ `EVT-9002`).

### 4.10 Tab `Engine staging` → `catalog_staging_item`

Bounded hand-off of demo-ready records to the demo renderer. **Every row is commerce-blocked and non-public by construction** (scenario 6).

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `STG-` id | Y | §2.1 (fixture extension; real workbook rows may carry source IDs — collision rule still applies) |
| `source_tab` | enum | Y | `Demo catalogue \| Editions \| Organizations \| Venues` |
| `source_external_id` | id | Y | FK to the source row's external id |
| `staging_entity` | enum | Y | `DEMO_EVENT \| DEMO_ORG \| DEMO_VENUE \| REFERENCE_EDITION` |
| `visibility` | enum | Y | `PRIVATE_DEMO \| STAFF_ONLY` — never `PUBLIC` |
| `commerce_blocked` | bool | Y | **Must be `TRUE`; a false value is a hard quarantine `COMMERCE_NOT_BLOCKED`** |
| `normalized_payload` | JSON text | Y | Canonical JSON (§2.3); injection-guarded on every string inside |
| `staged_at` | date | Y | §3.1 |
| `notes` | text | N | Injection-guarded |

Target: `catalog_staging_item` → consumed only by the read-only demo preview adapter (Agent G). Dedup: §2.3 + `(source_tab, source_external_id, staging_entity)`.

### 4.11 Tab `OCR intake` → `catalog_ocr_queue_item`

Extraction **queue** semantics (§3.8): rows are queued/failed artifacts, not processed posters.

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `OCR-` id | Y | §2.1 — exact duplicate rows (fixture: `OCR-0009` twice) collapse per §2.3 |
| `artifact_filename` | text | Y | Basename only; no paths |
| `artifact_type` | enum | Y | `POSTER \| FLYER \| BROCHURE` |
| `event_ref` | `EVT-` ref | N | Optional tentative association |
| `source_id` | `SRC-` ref | Y | FK |
| `queue_status` | enum | Y | `QUEUED \| FAILED \| EXTRACTED_PENDING_REVIEW` |
| `queued_at` | date | Y | §3.1 |
| `extraction_error` | text | N | Populated for `FAILED` (fixture `OCR-0008`) |
| `confidence` | text | N | Extraction confidence label; untrusted |
| `notes` | text | N | Injection-guarded |

Target: `catalog_ocr_queue_item`. Dedup: §2.3 (exact dup → `DUPLICATE_ROW`, kept once). Quarantine: `OCR_WITHOUT_ARTIFACT`, `EXTRACTED_WITHOUT_REVIEW` (extracted text may never auto-create entities or publish).

### 4.12 Tab `Sources` → `catalog_source`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `SRC-` id | Y | §2.1 |
| `source_name` | text | Y | As observed |
| `source_type` | enum | Y | `OFFICIAL_SITE \| NEWS \| SOCIAL \| PUBLIC_DIRECTORY \| PRIMARY_EMAIL \| ARCHIVE` |
| `url` | URL | Y | Scheme-validated |
| `publisher` | text | N | As observed |
| `accessed_at` | date | Y | §3.1 |
| `reliability` | enum | Y | `HIGH \| MEDIUM \| LOW` |
| `rights_note` | text | N | What may be reused; empty = **no rights recorded** |
| `notes` | text | N | Injection-guarded |

Target: `catalog_source`; referenced by every entity's evidence chain. Dedup: §2.3 + semantic `(source_type, url)`.

### 4.13 Tab `Research queue` → `catalog_research_task`

| Column | Type | Req | Normalization / validation |
|---|---|---|---|
| `external_id` | `RSQ-` id | Y | §2.1 |
| `topic` | text | Y | Task description |
| `target_ref` | id | N | `EVT-/ORG-/VEN-/OCR-…/` or tab name |
| `priority` | enum | Y | `HIGH \| MEDIUM \| LOW` |
| `status` | enum | Y | `OPEN \| IN_PROGRESS \| BLOCKED \| DONE` — `BLOCKED` requires `blocked_reason` |
| `opened_at` | date | Y | §3.1 |
| `blocked_reason` | text | N | Mandatory when `BLOCKED` (fixture `RSQ-0006`) |
| `owner` | text | N | Assignee |
| `notes` | text | N | Injection-guarded |

Target: `catalog_research_task`. Dedup: §2.3 + semantic `topic`. Quarantine: `BLOCKED_WITHOUT_REASON`.

### 4.14 Tab `Repo mapping` — ingestion metadata (documentation)

Workbook's own tab→repo mapping. Ingested as documentation and cross-checked against this contract's §4 mappings; drift is reported, not auto-applied. Columns: `workbook_tab`, `target_entity`, `proposed_table`, `proposed_api_route`, `owner_agent`, `notes` (all text, injection-guarded). Not a domain entity; no dedup key.

### 4.15 Tab `Dictionary` — validation vocabulary

Reference enums used by the validator (§3.6–§3.8, §4.2–§4.13). Ingested into the import-run manifest so the validator and the workbook agree on allowed values. Drift between Dictionary and this contract → `ENUM_DRIFT` warning for reviewer. Columns: `term`, `allowed_values`, `definition`, `notes`. Not a domain entity.

---

## 5. One-reconciliation-pass design (directive Outcome B, scenario 8)

```
Owner-exported .xlsx/CSV
  → import run (source_system=google-workbook, run id, file sha256 recorded)
  → per row: normalize (this contract) → content_hash → dedup_key
  → classify: ACCEPT | LINK | DUPLICATE_ROW | QUARANTINE(reason-code) | CONFLICT
  → staging tables (Agent C) — nothing touches events/clients/tiers/ledger
  → ONE reviewer reconciliation pass:
       • resolve ALIAS_REVIEW merges (org/venue/source)
       • resolve ID_COLLISION and quarantine dispositions
       • confirm demo-candidate statuses
  → acceptance into catalog_* registry with lineage envelope
```

Determinism guarantees enabling the single pass:

1. Every transformation is a pure function of the cell values (dates §3.1, money §3.3, markets §3.4, injection §3.5).
2. Every classification outcome is one of the five above — a row can never silently disappear (scenario 1).
3. Re-import of an unchanged file: every row's `dedup_key` already exists → all rows classify `DUPLICATE_ROW`/no-op → domain-record counts, IDs and editions unchanged (scenario 8).
4. No quarantined or staged row can reach `events`, `clients`, commerce, publication or payment paths (Agents C/D/H enforce; this contract defines the flags: `market_scope`, `visibility`, `commerce_blocked`, `demo_scope`, `observation_type`).

## 6. Edge-case traceability (fixture ↔ contract)

| Edge case (Task 1-b) | Fixture row | Contract rule |
|---|---|---|
| 2 exact duplicate rows (same external_id) | OCR intake: `OCR-0009` ×2 (identical) | §2.3 exact duplicate → `DUPLICATE_ROW` |
| 1 event with missing date | Master events `EVT-9001` (`date_status=MISSING`, blank `date_local`) | §4.2 warn `MISSING_DATE` |
| 1 invalid currency | Pricing `PRC-0011` (`currency="ZWL99"`) | §3.3 quarantine `INVALID_CURRENCY` |
| 1 formula-injection cell | Master events `EVT-9003` `notes` = `=HYPERLINK("http://evil.example","click")` | §3.5 neutralize on export |
| 1 unsupported-market country | Master events `EVT-9002` (`country=BR`) + Demo `DEM-0009` | §3.4 quarantine `UNSUPPORTED_MARKET_COUNTRY`; demo `UNSUPPORTED_MARKET` |
| 1 historical past-dated edition | Editions `EDT-0001` (2024-09-27, `HISTORICAL`) (+ others) | §4.4 `HISTORICAL` status |
| 1 undated future series | Master events `EVT-9004` (`date_status=UNDATED_FUTURE`) | §4.2; no editions invented |
| Alias variants (dedup exercise) | `ORG-0004`→`ORG-0003`, `ORG-0008`→`ORG-0007` | §2.3 `ALIAS_REVIEW` |
| Year-only ambiguous date | Pricing `PRC-0012` (`observed_at="2025"`) | §3.1 `AMBIGUOUS_DATE` |
| League-vs-fixture separation | `EVT-0104` (LEAGUE) + `EDT-0012` (dated fixture) | §4.2/§4.4 |
| Series with multiple annual editions | Shoko ×3, Jacaranda ×2, VFC ×2, ZITF ×2, ZAS ×2 | §4.4 semantic key |
| Diaspora RESEARCH_ONLY | `EVT-0138` GB · `EVT-0141` AU · `EVT-0142` AE · `EVT-0154` US | §3.4 matrix |

## 7. Hand-off notes

- **Agent C:** target tables are proposals; physical schema/count is your decision (directive §7.1) — the column contracts above are the required *logical* content and flags.
- **Agent D:** the flatten CSV path (leading `tab` column, union column set, neutralized formula cells) is the exact shape the CSV ingestion path will receive.
- **Agent G:** staging payloads are the demo renderer input; `visibility`/`commerce_blocked` must be enforced in your adapter.
- **Agent H:** the edge-case table in §6 is a ready-made negative-test matrix.
