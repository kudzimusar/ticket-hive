# TH-WORKSHEET-EVENTS-01-R4-LR01 — Corrective Execution Report

**Date:** 2026-11-29
**Branch:** `feat/th-worksheet-events-01-r4` (stacked on R3 `5702f4df…`, verified source `b2b7675f…` corrected in-place — same branch, Draft MR !15, target `work/th-discovery-relevance-r3-20261129` preserved)
**Controlling work item:** #9
**Moderator decision honored:** REMEDIATE — no merge, no production release, no deploy, no real-event publication, no live payments, no third-party outreach, no unauthorized source-data publication.

---

## 0. Exact heads

| Commit | Subject |
| --- | --- |
| `b2b7675` | the verified R4 source under review (defects as listed by the reviewer) |
| `b70f156` | TH-WORKSHEET-EVENTS-01-R4-LR01: P0 functional and publication-gate corrections (all 7 mandatory corrections + the 2 R3 carryovers) |
| `31f9b4f` | R4-LR01: real-workbook importer evidence script |
| (this commit) | this execution report + plan annotation |

All verification below ran against the corrected head `31f9b4f…` (code identical to
`b70f156`; the only intermediate commit adds an evidence script). Transcripts:
`download/r4lr01-transcripts/` (outside the repo, referenced here) —
engine-tests.log (13 files / 157 tests / 0 fail), tsc-root.log, tsc-engine.log,
next-build.log, real-workbook-run.log, r4lr01-e2e-log-*.json,
r4lr01-real-workbook-evidence.json.

## 1. Mandatory correction 1 — no invented data

- `toIsoInstant`'s **18:00 default and UTC `+00:00` fallback are gone**. The new
  `resolveWhen` writes a **date-only `starts_at` with `date_precision='DAY'`**
  when the start time or the IANA zone is missing/invalid, and records the gap
  (`START_TIME` / `TIMEZONE`) on the draft's `unresolved` list. When both are
  present, the offset is resolved **at the event's own local datetime**
  (two-pass, DST-exact — proven by the London battery cases: July `+01:00`,
  January `+00:00`).
- The **"TBA" venue, "Harare"/"Johannesburg" city, "music" category and "paid"
  admission substitutions are gone**: missing values stay empty and unresolved
  (`CITY`, `VENUE`, `CATEGORY`, `ADMISSION_KIND`), visibly, and block
  publication.
- `insertDraftEvent` writes the computed precision, never a hardcoded `FULL`.
- Publication refuses any draft with unresolved material fields:
  `UNRESOLVED_FIELDS` (negative test N1 — proven over HTTP and in the battery).

## 2. Mandatory correction 2 — organizer FK + recorded authorization

- **The FK bug is fixed**: `draftsFromEditions` reads
  `event_series.organizer_org_id` (the `series.org_id` column never existed, so
  organization-level grants could never resolve). Integration test N9 proves an
  org-level GRANTED authorization converts through the corrected FK, with
  `event_owners.owner_id = org:<crm_organizations.id>`.
- The submission path resolves a **real organization row** (staff-linked org →
  registry name match → organization created from the submission's own
  Organizations block); the `organizer:<sha>` pseudo-principal is gone. A
  submission with no resolvable organization is refused wholesale
  (`ORGANIZER_NOT_LINKED`) — fail-closed.
- **Recorded authorization is enforced**, revocation-aware: the lookup takes
  the **latest** decision for the subject chain (event → edition →
  organization), so a later `REVOKED`/`DENIED` supersedes an earlier grant;
  `rights_scope` must cover the market; `expires_at` is honored; the evidence
  `basis` is mandatory. Enforcement runs at **approval** and is
  **re-verified at release** (N10: approve → revoke → publish refused).

## 3. Mandatory correction 3 — repeated series editions

- The stable edition identity is **title + date (+ market)**. The same event
  title on different dates converts as **separate drafts with distinct,
  date-suffixed slugs** (N3: `kwekwe-arena-series-edition-a-…-2027-08-14` and
  `…-2027-09-11`, both created). Only **same title + same date + same market**
  is flagged `DUPLICATE_SLUG` (D6, and the E2E M probe across two submissions).
  Same-source-row re-conversion remains idempotent (D3) with content conflicts
  flagged `CONFLICT_CONTENT` (D4).

## 4. Mandatory correction 4 — currency, minor units, capacities, quantities

- The **Admissions `currency` column is honored** (it was ignored): tier
  currencies must agree — conflicts surface as `CURRENCY_CONFLICT` + block
  publication; the event currency is the tiers' currency, never silently the
  market default (a paid event without a resolvable currency keeps `""`).
- Prices convert with **exact decimal-string parsing** to minor units (no float
  drift); non-plain amounts surface `INVALID_PRICE` and create no tier.
- Quantities: **zero** → tier created at zero inventory with
  `AUTHORIZED_CAPACITY` unresolved (blocks publish); **non-numeric** →
  `INVALID_QUANTITY`, tier refused; **above the 1,000,000 maximum** →
  `QUANTITY_OVERFLOW`, refused — **the silent 100,000 clamp is gone**.
- Edition `AUTHORIZED_OFFER` tiers are created at **ZERO inventory**
  (`remaining = capacity = 0`) with `NEEDS_AUTHORIZED_CAPACITY` recorded —
  **the fabricated `remaining: 200` is gone**. Publication additionally refuses
  when every tier has zero authorized quantity (`NEEDS_AUTHORIZED_CAPACITY`).

## 5. Mandatory correction 5 — Wave 1 markets

- Publication is restricted to **`WAVE1_PUBLICATION_MARKETS = [ZW, ZA]`** unless
  a **separate market approval is recorded** on the authorization ledger
  (`subject_type='market'`). Conversion still creates drafts for KE/NG/GH (the
  review surface stays usable), but approval and release both refuse with
  `MARKET_NOT_APPROVED` until the market grant exists (negative test: the KE
  draft is created, approval is blocked, the recorded market approval unblocks
  approve → publish). The gate state (`market_approved`) is exposed in the list
  and detail read models and the UI.

## 6. Mandatory correction 6 — the publication gate

- **`publishDraft` no longer INSERTs a `GRANTED` `event_authorizations` row.**
  The release operation now VERIFIES independently recorded evidence
  (latest-decision GRANTED, unexpired, in-scope, basis-cited) and is refused
  otherwise; the audit trail cites the verified evidence
  (`verified recorded authorization … (basis: …)`).
- The evidence is recorded through a **distinct admin-only surface**
  (`POST /api/catalog/event-authorizations`, basis mandatory, separately
  attributed, plus `publication_audit` entries of its own) — completely
  separate from review/release, so **an approval action can never manufacture
  the evidence it is supposed to verify**. Approve-time and publish-time both
  check it (D9 asserts the authorization count is unchanged by publish; N5
  asserts the refusal itself writes nothing).
- `event_authorizations` gains additive `rights_scope` + `expires_at` columns
  (presence-guarded, same migration discipline as the rest of the registry).

## 7. Mandatory correction 7 — form submissions + R3 carryovers

- The **form fallback now maps the six-block payload correctly**: `event.name`
  (not `event_name`), `mediaLegal.rights_confirmation` (the attestation),
  `admissions.tiers` + `admissions.currency`, `mediaLegal.poster_url` as
  artwork, `event.description` as notes — then runs through the SAME strict
  field/unresolved/currency gates (N10 proves the full path, including that
  approval still requires the recorded authorization).
- **R3 carryover A (fail-open lifecycle):** `classifyEventRow` treated NULL
  `completion_verified` as verified; now NULL is **UNVERIFIED — fail-closed**
  (a past event without recorded completion evidence routes to the review
  queue, never straight into the public finished archive). Seeded events are
  future-dated (no archive regression; the full suite incl. the 26-test
  discovery battery is green).
- **R3 carryover B (staging republish):** `scripts/uat/stage-prospect-catalogue.ts`
  force-flipped `publication_status='PUBLISHED'` on unpublished events; it now
  **never republishes** — unpublished rows are skipped with a log line (sandbox
  isolation; publication goes through the review surface only).

## 8. Real workbook test

**Status of the verified 23-tab expanded workbook: BLOCKED on Owner delivery.**
Required SHA-256 `01eb8bcd38705a28b6007b157b2921dc908735ad3cd4b45e9410b9c5514bcfed`;
no file with that digest exists in the executing environment (every available
binary was checksummed: the 15-tab original `44957092…83544`, its re-export
`8910866e…83e8b5`, and a third 15-tab copy `979c9dda…77cb`). Per the task the
workbook must arrive through an authorized private channel from the Owner; it
has not. **No success is claimed for the 23-tab binary.**

What WAS run for real, at the corrected head, through the actual pipeline
(`mini-services/engine-core/scripts/real-workbook-evidence.ts`, transcript +
JSON evidence):

| Step | Result |
| --- | --- |
| Preview the real 15-tab original (`44957092…`) | 15 tabs, 970 rows; 965 VALID, 5 NEEDS_REVIEW (4 Master events + 1 Sources) — every row's validation status recorded per tab |
| Accept + reconcile | 958 ACCEPTED, 35 LINKED, **12 DUPLICATE (all Repo mapping)** — the only non-accepted rows, each flagged with its identity, never merged |
| Registry after | 124 orgs · 23 contacts · 201 series · 152 editions (135 OPERATIONAL / 17 RESEARCH_ONLY) · 108 venues · 34 staged pricing (0 AUTHORIZED_OFFER — observed only) · 65 sources · 1,066 external refs |
| Idempotent re-import (identical bytes) | same run returned, `created=false` — duplicate import safe |
| Re-export re-import (`8910866e…`) | new run → 958 PENDING + 12 DUPLICATE → accepted → **registry counts unchanged (no multiplication)** |
| Authorization checks | 25 OPERATIONAL editions without a recorded grant → **14 AUTHORIZATION_REQUIRED**, 11 ROW_INVALID (no title/confirmed date — explained per row); with an org-level grant → 1 DRAFT_CREATED, UNPUBLISHED, zero tiers (observed pricing stays context), owner = real org principal |
| Commerce boundary | events before 114 PUBLISHED / 0 UNPUBLISHED → after 114 PUBLISHED + **1 UNPUBLISHED (the single authorized conversion draft)** — the import itself wrote zero commerce rows |

The R4 battery was additionally re-run with `R4_REAL_WORKBOOK` pointing at the
real 15-tab binary: **21/21 pass** (D11/D12 exercised the real data).

## 9. Exact-head functional verification (desktop + mobile UAT)

Lane: engine :3021 + Next.js :3000 booted from the corrected head on a clean
scratch DB. Driver `r4lr01-e2e.py` — **128 logged steps, 0 failures**, each
with method, path, expected/actual status, timing. Key evidence:

- **All 10 required negative tests over the live HTTP surface:** unknown start
  time/timezone (date-only draft, publish `UNRESOLVED_FIELDS`), zero authorized
  capacity (`NEEDS_AUTHORIZED_CAPACITY`), recurring editions (5 rows → 5
  drafts, distinct date-suffixed slugs), invalid/conflicting currency
  (`CURRENCY_CONFLICT`, empty event currency, no tiers invented), unauthorized
  organizer (approve+publish `AUTHORIZATION_REQUIRED`, nothing manufactured),
  missing/revoked rights (grant → approve → revoke → publish refused, message
  names the REVOKED decision), Wave 2 market (KE blocked until the separate
  market approval), unauthenticated access (anonymous 401/403, fan 403, staff
  cannot record evidence), duplicate import (idempotent, 0 created), unauthorized
  publication (staff publish 403 FORBIDDEN).
- **Publication manufactures no evidence:** the authorization row count is
  unchanged across admin publish; the audit reason cites the verified grant.
- **DB reconciliation (clean lane):** events 114→123 (6 published drafts + 3
  blocked/holding drafts as designed), `event_draft_meta` 0→9, `event_owners`
  0→9, tiers 240→244, `event_authorizations` 0→6 (1 market GRANTED, 4 org
  GRANTED, 1 org REVOKED — all recorded through the admin evidence surface,
  none by publish), `publication_audit` 0→43, external_refs 80→152. Events by
  axis: 117 PUBLISHED / 6 UNPUBLISHED.
- **Browser UAT (17 screenshots, `download/r4lr01-shots/`)**: staff gate →
  admin BOH → catalogue workspace → event-drafts section (desktop 1440×900);
  drafts list with **"N unresolved" + "market not approved" badges**; the
  Mixed Money Festival detail showing *"Unresolved — blocks publication:
  conflicting tier currencies · admission currency"*; Edition B (approved,
  unknown start time) showing *"Unresolved — blocks publication: start time"*,
  DAY precision, and the **publication-gate evidence panel** ("Verified:
  organization · … basis 'signed LOI …' … scope ZW,KE"); published draft
  detail; fan home, fan search for the published organizer event, the event
  page with tiers and all-in pricing; mobile (iPhone 14, 390×844): fan event
  page, BOH drafts section, drafts list with badges, unresolved detail.
- Observation (not a regression): the fan site renders start times in the
  viewer's timezone (the headless browser is UTC → "17:30" for a 19:30+02:00
  instant); the stored instant is correct and asserted as
  `2027-05-14T19:30:00+02:00`.

## 10. Full suite retest (independently executed, local)

- `bash platform/ops/ci/engine-tests.sh` — **13 files, 157 tests, 0 failures**
  (S01–S08 security/consistency batteries, R3 discovery + expansion batteries,
  the rewritten R4 battery with 21 tests).
- `tsc --noEmit` — clean at the root and in engine-core.
- `next build` — clean (6 routes).
- **GitLab CI:** the branch pipeline is expected to hit the same
  `ci_quota_exceeded` block as every previous branch in this project (the R4
  reviewer verified 19 jobs / 0 started on !15's pipeline). The local runs
  above are the independent equivalent; the quota failure will be reported
  separately, never as a green claim.

## 11. Known limits and honest disclosures

1. **The 23-tab expanded workbook remains Owner-blocked** (see §8) — the
   expanded-profile adapter is proven on the synthetic fixture (R3 battery)
   and the real 15-tab binary is ingested for real; nothing is claimed for the
   23-tab binary.
2. Organizer authorizations recorded through the new admin surface cite a
   basis string; the basis's underlying documents live outside the engine
   (the ledger records the reference, not the artifact).
3. `per_order_limit` remains the platform default (4) — an ops policy
   parameter, not source data.
4. The informational admission kind still maps to `UNKNOWN` on the commerce
   axis (recorded, blocks publication — no invention).
5. No merge, no deploy, no production migration, no real events published, no
   live payments, no outreach — per the moderator decision.

## 12. Gate-by-gate recommendation

| # | Mandatory correction | Verdict |
| --- | --- | --- |
| 1 | Remove invented times/offsets/quantities/venues/categories; unresolved blocks publication | **ACCEPT** — proven in battery (N1, D1), live HTTP, and UI |
| 2 | Organizer FK + recorded authorization (ownership, rights, scope, revocation) | **ACCEPT** — FK fixed and integration-tested (N9); latest-decision revocation, scope and expiry enforced at approve+publish (N5, N10) |
| 3 | Repeated series with multiple editions/dates | **ACCEPT** — title+date identity (N3, D6); same-title different dates convert separately |
| 4 | Currency/minor-units/capacities/quantities; no silent clamping | **ACCEPT** — worksheet currency honored, conflicts block, exact minor units, zero/overflow surfaced (N4, N2) |
| 5 | Wave 1 market restriction until separate approval | **ACCEPT** — ZW/ZA only until a recorded market grant (KE negative test + unblock) |
| 6 | Distinct, evidence-backed publication gate; approval never manufactures evidence | **ACCEPT** — publish verifies and writes nothing; separate admin recording surface (D9, N9-count assertions) |
| 7 | Form-submission fallback + R3 lifecycle/UAT defects | **ACCEPT** — form path mapped and tested (N10); classifyEventRow fail-closed; staging script never republishes; full suite green |
| — | Real 23-tab workbook test | **BLOCK** (Owner delivery of `01eb8bcd…` through the authorized private channel) — 15-tab real binary fully ingested and reconciled meanwhile |
| — | Exact-head evidence package | **ACCEPT** — 128-step E2E log, 17 screenshots, DB counts, transcripts, real-workbook evidence JSON, all at the corrected head |

**Overall: REMEDIATE → the seven functional/publication-gate corrections are
complete and independently verified at the exact head; the single remaining
blocker is the Owner-delivered 23-tab workbook, which gates final ACCEPT of
the real-data leg, not the code.**
