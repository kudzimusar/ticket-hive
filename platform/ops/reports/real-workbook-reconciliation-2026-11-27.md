# Real master workbook reconciliation — TH-CATALOG-INGEST-UX-01-LR02/LR03 §4

**Date:** 2026-11-27 · **Branch:** `feat/th-catalog-ingest-ux-01-r2` (Draft MR !5 extension) · **Disposition:** REMEDIATE-held, no merge, no public deploy

## 1. Source custody (LR02 task 1)

| Item | Value |
|---|---|
| Source | *TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2* (Owner's Google Drive, `1AUnP1GEbkIOWu2wD5awp3YOHz1fn_-Jtx1zBlxcrc5o`) |
| Access path | Authenticated Google Drive connector (read-only export) → pre-signed transfer → local disk. **No anonymous export was attempted; no credentials are stored in the repo.** |
| Export file | XLSX, 134,052 bytes |
| **SHA-256** | `979c9dda4ddb80fdcfb1d40d8adc5866ff6bad0f9b367c8f68a1874167a577cb` |
| Local custody | `/home/z/my-project/private/master-catalogue-v2.xlsx` — **outside the repository tree**, never committed |
| Sheets export metadata | version 9, modified 2026-11-26T02:51:25Z by the Owner |
| Git bundle custody | No `.bundle` file exists anywhere in the tree; `.gitignore` has banned `*.bundle` repo-wide since the LR03 containment hardening (2026-11-25). |
| Preserved candidate | The reported local candidate `19639182dc0cf02d887b1d3e9a0d1bf58a88399e` **does not exist** in this sandbox (object store, reflog, fsck all checked) or on GitLab (all refs enumerated). The completed catalogue work it presumably carried is preserved and published in MR !5's lineage (`4944cb2…d2aaced…78145c6 → 1564f43 → 1df350b`), pipeline `3121419440` **SUCCESS** at `1df350b`. Recorded honestly: the candidate itself is unrecoverable from this environment. |

## 2. Structural reconciliation (LR02 task 3 + LR03 §4)

Export parsed with the production `parseIntakeXlsx` + the new MASTER_V2 source-profile adapter (`mini-services/engine-core/src/catalog/intake-profiles.ts`), then `normalizeRow` + `planRows` — the same pipeline the API import routes use.

### 2.1 Tab inventory — 15 tabs, 970 rows

| Tab | Rows | Contract entity | Disposition |
|---|---:|---|---|
| Read me | 20 | documentation | 20 ACCEPTED (doc) |
| Master events | 182 | SERIES | **182 ACCEPTED** (4 carry review-tier flags) |
| Organizations | 110 | ORGANIZATION | **110 ACCEPTED** |
| Editions | 134 | EDITION | **134 ACCEPTED** (78 HISTORICAL advisory) |
| Pricing | 23 | PRICING | **23 ACCEPTED** |
| Venues | 96 | VENUE | **96 ACCEPTED** |
| Contacts | 17 | CONTACT | **17 ACCEPTED** (keyless → CON-\<org\> derived ids) |
| Outreach | 110 | OUTREACH | **110 ACCEPTED** (keyless → OUT-\<org\> derived ids) |
| Demo catalogue | 30 | DEMO_CANDIDATE | **30 ACCEPTED** |
| Engine staging | 30 | ENGINE_STAGING | **30 ACCEPTED** (commerce_blocked all) |
| Repo mapping | 13 | documentation | 1 ACCEPTED + 12 DUPLICATE (doc rows) |
| OCR intake | 75 | OCR | **75 ACCEPTED** |
| Sources | 53 | SOURCE | **53 ACCEPTED** (1 review-tier flag) |
| Research queue | 63 | RESEARCH | **63 ACCEPTED** (keyless → RSQ-### derived ids) |
| Dictionary | 14 | documentation | 14 ACCEPTED (doc) |

**The 12 data tabs sum to exactly 923 rows — the previously reported operational count is confirmed by this independent recount of the exported snapshot. No difference.**

**Totals:** 970 read · **958 ACCEPTED** · 0 QUARANTINED · 0 INVALID · 5 NEEDS_REVIEW (accepted, flagged) · 12 DUPLICATE (documentation rows only) · 0 CONFLICT.

### 2.2 Review-tier flags (honest, per row)

| Row | Flags | Cause |
|---|---|---|
| EVT-0137 | DATE_MISSING | "Historical closed" with no date → MISSING + DISCONTINUED (reviewer decides) |
| EVT-0149, EVT-0150 | UNDATED_FUTURE + MARKET_RESEARCH_ONLY + URL_INVALID | diaspora rows dated from "Uploaded PDF pp. 1–7" references |
| EVT-0153 | UNDATED_FUTURE + URL_INVALID | date unconfirmed; PDF-derived source |
| SRC-R | URL_INVALID | source reference is "Uploaded PDF pp. 1–7", not an http(s) URL |

### 2.3 The 30 Demo catalogue candidates — classification

All 30 reference real Master-events rows (join verified). All carry `checkout=Disabled`, `publish_gate="Requires real organizer authorization; no live publication"`, `label="Illustrative only — unaffiliated"`. Derived `demo_status`:

| Derived status | Count | Basis |
|---|---:|---|
| UNSUPPORTED_MARKET | 8 | `market_gate = "Research only — market extension"` (CA/US/GB/AU diaspora) |
| INCOMPLETE | 22 | Engine staging row reports missing required fields (timestamps, currency, tier inventory, rights) |
| (all) | 30 | `demo_scope = PRIVATE_PREVIEW_ONLY`, commerce blocked, private demo studio only |

**No research observation became a saleable event.** The publication axis (fail-closed `PUBLIC_EVENT_SQL`) is untouched by imports; `events` count before/after the real-data accept: unchanged (114 live on the dev DB).

### 2.4 Field-name and ID mapping repairs (the LR03 §4 core)

The synthetic R2 fixture and the real workbook share tab names but differ in column names, ID formats and value vocabularies. The adapter (`intake-profiles.ts`, pure, 67-check CI contract at `intake-verify-master-v2.ts`) maps:

- **IDs:** `event_id→external_id` (EVT-\#), `ED-#→EDT-#`, `PR-#→PRC-#`, source mnemonics (`R`, `ZITF`) → `SRC-<mnemonic>` (event→source references normalized identically so linkage resolves); keyless tabs get deterministic derived ids (CON-/OUT-/RSQ-) stamped `ID_DERIVED`.
- **Vocabulary:** date statuses ("Past date listed"→DATED, "Upcoming listing"→DATED, "Current listing"→DATED, "Date unconfirmed"→UNDATED_FUTURE, "Historical closed"→MISSING+DISCONTINUED); edition statuses; `market_gate` → declared scope; P1/P2/P3 → HIGH/MEDIUM/LOW; lead/outreach statuses ("Uncontacted"→UNCONTACTED, "Discovery only"→RESEARCHING/UNCONTACTED, "Historical closed"→CLOSED — enum extended); evidence levels → evidence classes (Official-web→VERIFIED_FACT, web/aggregator→OBSERVATION, report-derived→LEGACY_OBSERVATION); "Find original flyer"→QUEUED; "Open"→OPEN.
- **Columns:** `event_name→name`, `suggested_engine_category→sector`, `country_iso2→country`, `listed_start_iso→date_local`, `org_id→organizer_org_id`, `base_city_hint→city`, `venue_name→name`, `city_hint→city`, `observation_or_tier→tier_label`, `min_or_face/max_or_face→amount_min/max`, `edition_date→observed_at`, `url_or_reference→url`, `quality_or_provenance→rights_note`, `reviewed_on→accessed_at`, …
- **Preserved as data:** every unmapped real column stays in `raw_json` (recurrence, pitch hypotheses, incumbent ticketing, social URLs, artwork rights, admission, staging tier fields); CRM-private columns (named contacts, crm_owner, relationship notes) never surface publicly.
- Every translated row is stamped with advisory reason codes (`SOURCE_PROFILE_MASTER_V2`, `VOCAB_MAPPED`, `ID_DERIVED`, `ID_NORMALIZED`, `EVIDENCE_MAPPED`) — reviewers see the derivation, nothing is silently coerced, and unmapped values keep their out-of-enum review tier.

### 2.5 Cross-tab referential integrity (independent Python recount)

0 duplicate IDs in every tab · 0 orphan Edition→Event refs · 0 orphan Edition→Venue refs · 0 orphan Pricing→Event/Edition refs · 0 orphan Event→Org/Venue/Source refs · 0 orphan Contact/Outreach→Org refs · 0 duplicate Sources ids. The earlier synthetic-fixture run's 458 false duplicates and 1,125 ID_MISSING rows were mapping artifacts — eliminated.

### 2.6 The "separate 14-tab catalogue"

No 14-tab artifact exists in the repo or the Drive source; the current export is 15 tabs (the fixture is 15 tabs, README documents both). No silent overwrites are possible: imports are keyed on `snapshot_hash` (identical bytes never create a second run — re-importing the export returned `created=false`), and registry rows are `UNIQUE (source_system, external_id)` with content-hash conflict detection.

### 2.7 Registry landing (dev engine private catalogue, admin-accepted via `/api/catalog/imports`)

| Registry table | Rows (real workbook) |
|---|---:|
| crm_organizations | 110 |
| event_series | 182 |
| venues_catalog | 96 |
| event_editions_staged | 134 |
| staged_pricing | 23 |
| crm_contacts | 17 |
| crm_outreach | 110 |
| catalog_sources | 53 |
| external_refs | **923** (exactly the data-row count) |
| events (commerce) | **unchanged (114)** — import writes zero commerce rows |

Import run on the dev DB: `run_b0828f4ef43042db`, status RECONCILED, `snapshot_hash = 979c9dda…7a577cb`, 923 accepted · 35 linked (documentation rows) · 0 quarantined.

## 3. Comparison against MR !3 and MR !4 (LR02 task 2)

- **MR !3 (security: RBAC 22 routes, DB-backed trusted-proxy limiters, BOH session decay, demo-token gate):** preserved and extended. All existing tests/safeguards kept (R2 fixture verify 36/36). This delivery builds ON !3's posture: the submissions surface now uses a shared `resolveClientIp` trusted-proxy module (env `TH_TRUSTED_PROXY_DEPTH`, default 0 = never trust headers) instead of the leftmost-XFF reads; the static demo-token arm of `authenticate()` is now refused outright under `TH_ENV=public` (the environment boundary LR03 §3 required); the route RBAC matrix is unchanged.
- **MR !4 (OSS environment: compose overlay, oss scripts, env contract, provider seam):** preserved and aligned. The new env knobs (`TH_TRUSTED_PROXY_DEPTH`, `TH_SUBMISSION_MAIL_MODE`, `TH_MAIL_OUTBOX_DIR`, `TH_DB_PATH`, `TH_PORT`, `TH_ENV`) follow the same typed-placeholder contract pattern; `TH_SUBMISSION_MAIL_MODE=smtp` is the seam where an approved provider lands (the local-dev outbox is the isolated test-mail service the ticket required).
- **No existing test was removed.** The R2 fixture verification, intake parser contract and engine checks all still pass; the submissions battery was EXTENDED from 30 to 50 assertions (all prior assertions retained or strengthened — the token-in-response and XFF-spoofing behaviors it relied on were the bugs being repaired, and their replacements are now negatively tested).

## 4. Required next-review inputs

- Independent review of THIS delivery at its exact commit (fresh reviewer, not the implementer).
- Owner authorization remains required for: main merge, public redeploy, live payments, provider activation, production migrations, billing (all still held).
- The real workbook's Contacts/Outreach evidence (emails/phones/relationship notes) now lives only in the engine DB (gitignored `data/`) — never in the repo, never on public surfaces (`crm_contacts` visibility is PUBLIC_EVIDENCE-classified published channels; BOH surfaces are staff/admin-gated).

## 5. Accessing this delivery in GitLab

**Project (public):** https://gitlab.com/Kudzimusar/tickethive · **Draft MR !5 (merge HELD):** https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/5 · **Branch:** `feat/th-catalog-ingest-ux-01-r2` · **Reviewed candidate:** `1f5d061` · **Pipelines:** https://gitlab.com/Kudzimusar/tickethive/-/pipelines?ref=feat/th-catalog-ingest-ux-01-r2

For the full moderator guide — how to clone, which commands re-run every check (lint, R2 fixture 36/36, MASTER_V2 twin 67/67, submissions battery 50/50), and the complete evidence map — see **`platform/ops/reports/independent-review-lr02-lr03-2026-11-27.md` → "Post-review publication record"**.
