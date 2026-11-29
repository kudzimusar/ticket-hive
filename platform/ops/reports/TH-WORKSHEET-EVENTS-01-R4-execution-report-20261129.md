# TH-WORKSHEET-EVENTS-01-R4 — Execution Report

**Date:** 2026-11-29
**Branch:** `feat/th-worksheet-events-01-r4` (stacked exactly on R3 `5702f4df5ba195a5b40d8c4764078ed9ddd339dd`)
**Controlling work item:** #9 — https://gitlab.com/Kudzimusar/tickethive/-/work_items/9
**Plan:** `platform/ops/research/TH-WORKSHEET-EVENTS-01-R4-plan.md`
**Disposition:** Draft MR — NOT merged; no deploy, no live payments, no real events published, no prospects contacted.

---

## 1. Independent baseline test at a clean R3 checkout (before any code)

Engine (3021) + Next.js dev (3000) booted from the exact R3 SHA on a
scratch DB. Verified live:

- Public fan feed: 114 seeded events visible (`GET /api/events`).
- Staff catalogue overview: `GET /api/catalog/overview` answered (fixture
  bootstrap state: 14 orgs, 19 series, 18 editions, 12 venues).
- **Real 15-tab workbook import through the staff API**
  (`POST /api/catalog/imports/preview` → accept → reconcile):
  - file sha256 `449570923a30c0c1e8e44b408aef399e567061d6128d0e28361a993e7f283544`
    (the authorized original binary from the Owner's upload)
  - preview: 970 rows read · 958 accepted · 12 duplicates · 0 quarantined · 5 warned
  - accept: 923 accepted · 35 linked (reviewer `r4-verification-agent`)
  - registry after: 124 organizations · 23 contacts · 201 series · 108 venues ·
    152 staged editions · 34 staged pricing · 65 sources · 1,066 external refs
  - **write boundary held: `events` (commerce) stayed at 114, all PUBLISHED,
    0 UNPUBLISHED — the import wrote ZERO commerce rows**
- Public organizer upload (`POST /api/submissions/upload`, anonymous):
  - a valid fictional template workbook → 9/10 rows valid, 1 row error
    (intentional undated row) — row-level validation working;
  - the REAL master workbook → 223 rows, **0 valid** (vocabulary mismatch,
    no explanation) — the gap the R4 upload-interface fix addresses.
- Browser evidence: screenshots 01–04 (staff gate, catalogue workspace,
  intake section, import-run rows view with raw-vs-normalized diffs).

## 2. Real workbook integration (checksums + schemas)

| Artifact | sha256 | Disposition |
| --- | --- | --- |
| `TicketsHive — Zimbabwe & Diaspora Master Prospect Catalogue v2.xlsx` (original, 15 tabs) | `44957092…83544` | INGESTED for real — staff API import (above) AND the R4 battery (D12) |
| `TicketsHive — … v2 (1).xlsx` (re-export, 15 tabs) | `8910866e…83e8b5` | cell-diffed against the original: ONE blanked header cell in the Dictionary tab; treated as the same content generation |
| `fixtures/catalog-fixture-expansion-r3.xlsx` (23 tabs, synthetic) | `f7ae0075…cae658` | schema proof ONLY for the expanded profile — labeled synthetic everywhere |

**BLOCKER (carried from R3, unchanged):** the authorized EXPANDED 23-tab
binary has never been delivered to the agent environment (the R3 fixture
generator documents the same). The 23-tab ADAPTER path is proven on the
synthetic fixture (R3 battery, 7/7 green after the harness fix); real-binary
ingestion of the 8 additional tabs remains BLOCKED on Owner delivery. The
genuine 15-tab original IS ingested for real — no success is claimed from
synthetic results for the master schema.

## 3. The event-draft workflow (the new implementation)

New module `mini-services/engine-core/src/catalog/event-drafts.ts` +
routes + RBAC + UI section + client contract (see the plan, §3 for every
file). Verified live through the real HTTP surface and the UI.

### 3.1 End-to-end drive (r4-e2e.py — all steps passed)

A. Anonymous upload of an INVALID fictional workbook → 200 with per-row
   errors (10 read / 9 valid / 1 error) — the public validation surface.
B. Master-catalogue bytes to the public endpoint → 422 `WRONG_TEMPLATE`
   with one actionable message (the understandable-upload fix).
C–F. Organizer creates a `promoter_tour` submission → email verification
   token read from the local-dev outbox → verify → bind spreadsheet
   (sha256 recorded) → submit (machine validation passes) → staff
   `UNDER_REVIEW` → staff→VERIFIED REFUSED (403 `ADMIN_REQUIRED`, the
   release-control gate) → admin VERIFIED → admin APPROVED_FOR_PUBLICATION.
G. Conversion → 2 `DRAFT_CREATED` outcomes (one ZW with 2 tiers, one ZA
   with 1 tier).
H. Draft detail: `publication_status=UNPUBLISHED`, `draft_state=DRAFT_CREATED`,
   tiers correct, owner = the organizer; fan feed unchanged (114, no
   leaks); fan fetch of the draft slug → 404.
I. Idempotent re-conversion → 0 created, 2 `ALREADY_CONVERTED`.
J. Decisions: `request_changes` (with note) then `approve` — attribution
   `staff@tickethive.africa (staff)` recorded server-side.
K. Publish gate: staff publish → 403 FORBIDDEN; admin publish → 200;
   event becomes visible in the fan feed; the UNAPPROVED draft stays hidden.
L. Second draft approved + published → public.
M. Conflict probe: a second approved submission with changed row content →
   `DUPLICATE_SLUG` dispositions with `existing_event_id` — flagged, not merged.

### 3.2 Hermetic battery (13/13 pass, run against the REAL 15-tab workbook)

`tests/event-drafts-r4.test.ts` — D1 conversion happy path; D2
non-publication (feed + `publicEventVisible`/`commerceEventVisible`
predicates: fan/promoter false, admin true); D3 idempotency; D4
CONFLICT_CONTENT; D5 market refusal on the approved path + rights/date/
invalid as defense-in-depth (including the upstream proof that a
rights='no' row cannot even be approved); D6 DUPLICATE_SLUG; D7 staff
publish refused at the function layer; D8 unapproved/ tier-less publish
refused; D9 publish writes `event_authorizations` GRANTED +
`publication_audit` BEFORE flipping the axis, event goes public; D10
attribution; D11/D12 catalog-edition source (real workbook: 14 OPERATIONAL
editions; AUTHORIZATION_REQUIRED without a GRANTED decision;
SOURCE_OBSERVED pricing carried as context, no tiers; RESEARCH_ONLY
refused); D13 list/filter; D14 the 200-draft conversion cap.

### 3.3 Full engine suite after the change

13 files, **149 tests, 0 failures** — including the pre-existing S01–S08
security/consistency batteries (no regressions), the R3 expansion battery
(7/7 after a harness fix, below) and the new R4 battery.

## 4. Regression risk note — a latent harness bug fixed

`tests/catalog-expansion-r3.test.ts` declared a fixture port (3032) via
in-file env assignments, but Bun hoists static `src` imports ABOVE those
assignments, binding db.ts to the DEFAULT dev DB and port 3021. Locally
that manifests as EADDRINUSE (a lane is running) or ConnectionRefused on
T20's localhost:3032 fetch. CI never caught it because the pipelines were
quota-blocked (`ci_quota_exceeded`). Fixed with the same dynamic-import
pattern the R4 battery uses (env first, imports after). No production code
was touched by this fix; the R3 battery is now genuinely hermetic.

## 5. Database reconciliation (scratch run DB)

| Table | before workflow | after |
| --- | --- | --- |
| events (commerce) | 114 | 114 + published drafts (E2E runs) — drafts entered as UNPUBLISHED first |
| event_draft_meta | 0 | 1 per converted row (with source_row_json provenance + checksums) |
| event_owners | seeded only | +1 organizer row per draft |
| tiers / zones | seeded only | +per draft (from Admissions / AUTHORIZED_OFFER) |
| event_authorizations | registry-only | +1 GRANTED per published draft (written at publish) |
| publication_audit | registry-only | +1 row per creation, decision and publish |
| external_refs | registry-only | +1 per draft (source_system, external_id, content_hash) |
| catalog registry (14 tables) | — | unchanged by the draft workflow (research stays outside commerce) |

## 6. Screenshots (download/r4-evidence/)

01 baseline gate · 02 catalogue workspace · 03 intake section ·
04 import-run rows · 05 event-drafts section · 06 conversion result
(per-row dispositions) · 07 drafts list · 08 draft detail (provenance,
tiers, audit) · 09 approved + publish gate · 10 published ·
11 mobile (390×844) · 12 staff-locked publish gate · 13 fan search ·
14 the published event's fan page (zones, tiers, all-in price preview).

## 7. CI status

Honest statement: the GitLab pipeline for this branch is expected to hit
the same `ci_quota_exceeded` block that MR !14's pipeline hit (jobs did
not execute). Local equivalents of the CI jobs were run and are green:

- `bunx tsc --noEmit` (root) — clean
- `bunx tsc --noEmit` (engine-core) — clean
- `bash platform/ops/ci/engine-tests.sh` equivalent (every test file, one
  process each) — 13 files, 149 tests, 0 failures

## 8. Known blockers and limits

1. The authorized 23-tab expanded workbook binary is not in the agent
   environment (R3-carried blocker) — expanded-profile ingestion beyond
   the synthetic fixture remains Owner-blocked.
2. Organizer accounts: `event_owners.owner_id` prefers the submitter's
   engine user (by email); organizers without accounts get an
   org-scoped principal until they register — visible to staff/admin only,
   never to other promoters.
3. `informational` admission kind maps to `UNKNOWN` on the commerce
   admission axis (the commerce model has no informational class) —
   recorded, not invented.
4. No production deploy, no real event publication, no payment activity —
   per the task's safety rules.

## 9. Follow-ups recommended

- Record `AUTHORIZED_OFFER` staged pricing through a staff UI affordance
  (currently the authorized-offer path is engine-verifiable; the battery
  proves the gate).
- Deliver the authorized expanded 23-tab workbook to unblock real
  expanded-schema ingestion.
- Once CI quota is restored, let the pipeline run the full suite (the
  harness fix makes the expansion battery reliably green).
