# TH-WORKSHEET-EVENTS-01-R4-LR02 + TH-EVENT-IMPORT-UX-01 — Execution Report

**Date:** 2026-11-30
**Programme:** 11-11 TECH — TicketHive
**Branch:** `feat/th-worksheet-events-01-r4` (stacked on R3 `5702f4df…`; LR02 continues the SAME branch and Draft MR !15, target `work/th-discovery-relevance-r3-20261129` preserved)
**Controlling work item:** #9
**Verified starting HEAD:** `361838d633f67d30ad5f3959df2770c6ba2de262` (the LR01 head under REMEDIATE review)
**Moderator disposition honored:** REMEDIATE — no merge, no production migration, no deployment, no real-event publication, no live money, no external outreach, no credentials exposure, no destructive database changes.

---

## 0. What this round delivered

The LR01 review listed seven outstanding P0/P1 findings. LR02 closes six of
them in source and adds the Owner-requested Organizer Event Import &
Correction Center (TH-EVENT-IMPORT-UX-01). The seventh — the genuine 23-tab
expanded workbook — remains **Owner-blocked** (see §8): no file with the
required SHA-256 exists in the execution environment, and no success is
claimed for it.

| LR01 review finding | LR02 status |
| --- | --- |
| 1. Unresolved draft dead-end — no correction/resolution endpoint | **CLOSED** — the controlled correction & revalidation workflow (A1) + the authorized-capacity pathway (A2), staff and organizer surfaces |
| 2. UAT isolation still unenforced (unrestricted `--db`, deletes, republish posture) | **CLOSED** — the fail-closed staging guard: explicit UAT authorization, loopback-only base, approved-root DB, live-DB + repo-tree denylists, per-database consent marker, receipt of every attempt (A5) |
| 3. Legacy scope fail-open (`rights_scope` NULL → valid); malformed `expires_at` ignored | **CLOSED** — fail-closed on both; `recordAuthorization` now REQUIRES an explicit scope (A3) |
| 4. Authorization hierarchy — any valid GRANTED wins; DENIED/REVOKED merely logged | **CLOSED** — deny-wins precedence: an explicit REVOKED/DENIED at ANY level of the event → edition → organization chain blocks approval and release, with a named reason (A3) |
| 5. Slug-collision query returns one arbitrary match, unfiltered by market | **CLOSED** — market-filtered SQL over all matches on both conversion paths; multi-market + reordered-row tests (A4) |
| 6. Real expanded 23-tab workbook not supplied to the runtime | **STILL BLOCKED on Owner delivery** (§8) — the real 15-tab binary re-ingested at this head meanwhile |
| 7. Evidence only in the agent workspace; not review-accessible | **CLOSED** — the full evidence package is committed at `platform/ops/evidence/r4-lr02/` (E2E log, browser captures, test/build transcripts, real-workbook evidence, environment record) |

Exact heads for this round (final SHA in the agent return / MR):

| Commit | Subject |
| --- | --- |
| `361838d` | LR01 head (verified starting point) |
| (LR02-1) | A1–A4: correction/revalidation engine + capacity workflow + fail-closed authorization policy + market-aware duplicates |
| (LR02-2) | A5: the staging isolation guard + lane consent marker |
| (LR02-3) | TH-EVENT-IMPORT-UX-01: organizer center (engine + UI) + staff correction panel + D1/D3 response contracts |
| (LR02-4) | tests: the LR02 battery + updated R4 battery |
| (LR02-5) | this report + the committed evidence package |

---

## 1. Task A1 — the draft correction and revalidation workflow

`correctDraft` (`mini-services/engine-core/src/catalog/event-drafts.ts`) is
the single correction site. Contract, all enforced server-side:

- **Editable fields:** start date, start time, timezone, city, venue,
  category, admission kind, description, artwork, currency (single-currency
  contract), tier add/update/remove, and authorized capacity.
- **Validation per value:** calendar dates, `HH:MM` times, recognized IANA
  zones (DST-exact instant recomputed at the event's own local datetime — a
  batch may fix date+time+zone together; order within the batch never
  matters), bounded text, category/admission/currency enums, plain 0–2-decimal
  prices, per-order limits 1–20, quantities 1…1,000,000.
- **No fabricated defaults:** a blank or invalid value is refused
  (`INVALID_VALUE`), never substituted.
- **Provenance per correction:** previous value, corrected value, actor
  (the authenticated principal), timestamp and a required reason (≥3 chars);
  the original worksheet row stays immutable in `source_row_json`; the
  append-only `correction_log_json` carries the full history.
- **Audit:** `publication_audit` rows for every batch
  (`event_draft.correction`), every capacity authorization
  (`event_draft.capacity_authorized`) and every approval invalidation
  (`event_draft.approval_invalidated`).
- **Optimistic concurrency:** `event_draft_meta.revision` (new column,
  presence-guarded ALTER) — a stale `expected_revision` is refused with
  `REVISION_CONFLICT` (HTTP 409) before any validation, and nothing is
  written.
- **Unresolved revalidation:** `recomputeUnresolved` recomputes the flag
  list from the CURRENT state after every batch — a flag clears only when
  the corresponding value now passes validation (e.g. `START_TIME` clears
  only when a valid time exists AND precision reached FULL).
- **Approval invalidation:** a material correction (dates/time/zone, city,
  venue, category, admission kind, currency, any tier operation, capacity)
  on an APPROVED draft resets it to `UNDER_REVIEW` with an audit row;
  publishing then requires renewed approval (`NOT_APPROVED`).
- **Published immutability:** corrections on a PUBLISHED draft (either
  axis) are refused (`PUBLISHED_IMMUTABLE`) — published events change
  through the amendment pathway, never the draft editor.
- **Resubmission:** `submitDraftForReview` moves a corrected draft
  (DRAFT_CREATED / CHANGES_REQUESTED / REJECTED) to `UNDER_REVIEW` with
  audit; honest refusals (`ALREADY_APPROVED`, `ALREADY_IN_REVIEW`).

New routes: `POST /api/catalog/event-drafts/:id/corrections` (staff floor)
and `POST /api/catalog/event-drafts/:id/submit-for-review` (staff floor);
RBAC grants in `auth.ts`.

**Example (the assignment's Harare Music Festival):** proven end-to-end in
the battery (L1) and the E2E drive — a draft uploaded without a confirmed
value shows "confirmation required", an authorized organizer/staff member
supplies the real value with a reason, the change is validated, the flag
clears, and the event stays unpublished until every other gate is satisfied.

## 2. Task A2 — the authorized ticket-capacity workflow

- `capacity` corrections set a tier's authorized quantity **only** with a
  mandatory evidence basis (`BASIS_REQUIRED` — the capacity sheet,
  allocation letter or approval reference) and a validated quantity
  (whole > 0, ≤ 1,000,000; `QUANTITY_OVERFLOW` above).
- The tier is created at ZERO inventory by conversion (worksheet quantity 0
  or `AUTHORIZED_OFFER` without quantity) and stays at zero until capacity
  is recorded — **never inferred** from venue capacity, past sales, research
  or defaults (the UI copy states this to the organizer).
- `AUTHORIZED_CAPACITY` clears only when a tier carries positive authorized
  quantity; publication additionally refuses while every tier is zero.
- Payment, Ledger, checkout and Pass integrations are untouched (the
  commerce-write boundary is asserted by the E2E and the real-workbook
  evidence).

## 3. Task A3 — authorization and publication hardening

- **Fail-closed scope:** `scopeCoversMarket(NULL, …) → false`. Legacy rows
  recorded before scopes existed no longer satisfy the gate; they must be
  re-recorded with an explicit scope. `recordAuthorization` now REQUIRES
  `rights_scope` (`BAD_SCOPE`) and validates comma lists against the market
  registry (also fixes the latent list-validation defect).
- **Malformed expiry:** `Date.parse` NaN on `expires_at` → invalid
  (fail-closed), message names the malformed value.
- **Deny-wins precedence (documented in code):** (1) the LATEST decision per
  subject governs that subject; (2) an explicit DENIED or REVOKED latest
  decision ANYWHERE in the chain (event → edition → organization) blocks —
  a narrower or more-specific grant can never silently bypass an explicit
  revocation; (3) otherwise at least one valid GRANTED (unexpired +
  parseable, scope covering the market, evidence basis) is required. The
  refusal names the subject and decision (`AUTHORIZATION_REVOKED` /
  `AUTHORIZATION_DENIED`).
- The publish operation still VERIFIES recorded evidence and writes no
  authorization of its own (LR01 correction 6 preserved — the E2E
  re-asserts it).
- Duplicate/concurrent publication remains guarded by the
  `draft_state === "APPROVED"` precondition (idempotent second publish
  refuses `NOT_APPROVED` because the first flip moves the state).

## 4. Task A4 — recurring editions and duplicates

- Both conversion paths now filter the collision query by market IN SQL
  over all matches: same title + same date + **same market** is the only
  duplicate; a different market (or date) converts as a legitimate separate
  edition (L10: same title+date in ZW and ZA both convert; a second ZW copy
  is flagged `DUPLICATE_SLUG`, never merged).
- Row-order independence: re-converting the same submission is idempotent
  by content hash (`ALREADY_CONVERTED`); a different submission carrying
  the same rows in reversed order is still flagged (L11).
- Same-title-different-dates, same-title-date-different-markets,
  genuinely-different organizers, re-imported identical bytes,
  modified-content re-imports (`CONFLICT_CONTENT`), multiple editions and
  reordered rows are all covered by tests (R4 battery D3/D4/D6/N3 + LR02
  L10/L11).

## 5. Task A5 — isolated UAT staging enforcement

`scripts/uat/staging-guard.ts` (`assertUatStagingTarget`) runs at the very
top of `stage-prospect-catalogue.ts` — before any connection, API call or
write:

- **G1** explicit non-production authorization (`--env uat` or
  `TH_UAT_STAGING=1`);
- **G2** loopback-only API base (localhost/127.0.0.1/[::1]) — an external
  or production host can never be staged;
- **G3** the DB path must resolve inside an approved UAT root
  (`/home/z/my-project/uat-state`, `/tmp/th-`, operator-extended via
  `TH_UAT_STAGING_ROOTS` set by the lane runner), with a live-DB denylist
  and a repository-tree exclusion;
- **G4** a per-database consent marker (`<db>.uat-consent`) created ONLY by
  the lane bootstrap (`scripts/oss/run-uat.sh`) — never by the staging
  script — recording that the database is an isolated fixture;
- **G5** a JSONL receipt of every attempt (allowed or refused) at
  `<db>.staging-receipts.json`.

The lane runner creates the marker and exports the approved root. The
guard is unit-tested (L16: production path, live dev DB, external host,
missing authorization, unmarked DB all refused BEFORE any write; a properly
marked authorized loopback target passes; the marker can never be written
outside the approved roots) and live-probed in the E2E (E15: the live dev
DB and the default invocation both refuse with "The staging script wrote
NOTHING").

## 6. TH-EVENT-IMPORT-UX-01 — the Organizer Event Import & Correction Center

A dedicated organizer surface — **not** the internal staff Catalogue
workspace:

**Engine** (`mini-services/engine-core/src/catalog/organizer-center.ts`,
RBAC floor promoter, ownership re-enforced in every handler):

| Route | Purpose |
| --- | --- |
| `GET /api/organizer/event-drafts` | the organizer's own drafts (ownership-filtered) |
| `GET /api/organizer/event-drafts/:id` | one draft — minimized view |
| `POST /api/organizer/event-drafts/:id/corrections` | corrections through the organizer surface |
| `POST /api/organizer/event-drafts/:id/submit-for-review` | resubmit a corrected draft |
| `GET /api/organizer/import-history` | the organizer's uploads + linked drafts |
| `POST /api/organizer/imports/compare` | revision comparison between two of their uploads |

- **Ownership:** the `event_owners` row (direct user ownership) OR the
  submitting email. Cross-organizer probes return **404 with a generic
  message** (no existence leakage); fans are below the RBAC floor (403);
  anonymous 401/403. Staff use the internal `/api/catalog/*` surface (the
  organizer surface is not theirs — progressive disclosure per D2).
- **The 8 steps (C1):** choose how to add events (manual / Excel / CSV /
  continue / review attention) · template download with plain-language
  column, tier, date and currency guidance · drag-and-drop upload with
  file-picker fallback, filename, events detected / ready / needing
  corrections / duplicates, loading and retry states · event preview cards
  (name, date+local time, location, organizer, admission, prices, capacity,
  missing-information status) · a correction workspace where every issue
  links to its field, with a reason required for every change · drafts
  saved unpublished and resumable · a human-readable review checklist
  (accuracy, authority, prices, capacity, artwork, venue, readiness) ·
  status tracking.
- **Statuses (C1 step 8) are presentation labels** mapped to verified
  backend draft states — Draft / Needs your attention / Submitted for
  review / Approved / Published / Rejected. No parallel state machine.
- **Import history & revision comparison (C2):** every import shows
  filename, upload date, event rows, drafts and review status; comparing
  two uploads reports unchanged / updated (with human-readable field diffs)
  / new / needs review / removed. Nothing is applied by viewing a
  comparison; published events are never overwritten.
- **Mobile & low bandwidth (C3):** responsive at 1440×900, 768×1024 and
  390×844 (verified by capture), bounded lists, skeleton loading states,
  recoverable upload failures.
- Plain English throughout — no developer terminology (verified: zero
  internal-detail strings in the browser console/network during UAT).

**Frontend:** new `organizer` view (`src/lib/views.ts`,
`src/components/organizer/import-center-view.tsx`, typed client
`src/lib/organizer-client.ts`), reachable from the sell/footer navigation
and the public submission hub. The staff BOH Event Drafts section gains
the correction workspace, the capacity form and the correction history
(`event-drafts-section.tsx` + `catalog-client.ts`).

## 7. Section 6 — privacy and information-exposure rules

- **D1 (organizer interface):** the organizer view is an allowlisted
  business object — no database ids beyond the opaque handle, no source-row
  JSON, no checksums, no refs, no gate internals, no audit actor emails, no
  reviewer rules, no raw backend JSON. Assertions in the battery (L12) and
  E2E (K2). User-facing errors are fixed, actionable strings
  (`SAFE_MESSAGES` map; internal codes ride only in `X-Error-Code` for
  staff diagnosis) — e.g. `"This draft was updated while you were editing.
  Reload it, then apply your changes again."` Row-level worksheet errors
  render as field + suggestion.
- **D2 (staff/admin):** the ordinary BOH workflow prioritizes review
  decisions, readiness and audit summaries; deep provenance stays on the
  staff surface, gated by RBAC (the organizer surface refuses staff as
  non-owners — internal diagnostics remain on `/api/catalog/*`).
- **D3 (backend contract):** server-side ownership checks on every
  organizer route; role-based endpoint permissions; no credentials or
  tokens in responses; no raw exception/stack responses (the intake preview
  catch now logs server-side and returns a bounded actionable message; the
  organizer handlers are fully guarded); bounded file sizes, decompression
  and row limits inherited from the submissions intake; IDOR covered by
  L12/E09. Backend audit records remain fully available to authorized
  staff — the objective is data minimization, not deletion.
- **D4 (UI quality):** the center uses the existing TicketHive design
  system (th-* tokens, 44px targets, focus rings, skeletons, honest copy),
  confirm-before-impact, helpful empty states, and clear
  organizer/staff/admin separation.
- **E13-style console/network hygiene:** the browser UAT recorded **0
  console errors and 0 internal-detail leaks** across the drive.

## 8. Task B — the real 23-tab workbook (still Owner-blocked)

**Status: BLOCKED — unchanged from LR01.** Required SHA-256
`01eb8bcd38705a28b6007b157b2921dc908735ad3cd4b45e9410b9c5514bcfed`; every
available binary in the execution environment was checksummed again this
round (the 15-tab original `44957092…83544`, its re-export `8910866e…83e8b5`,
a third 15-tab copy `979c9dda…77cb`), and the authorized Google Drive
storage was searched (only the 15-tab v2 sheet exists there). The genuine
23-tab binary has still not been delivered to this runtime; per the task it
must arrive through an authorized private transfer from the Owner. **No
success is claimed for the 23-tab binary and no synthetic substitute is
presented as it.**

What WAS re-run for real, at this head, through the actual pipeline
(`platform/ops/evidence/r4-lr02/real-15tab-workbook-evidence.json`): the
real 15-tab original previews, accepts and reconciles identically to LR01
(970 rows, 958 ACCEPTED / 35 LINKED / 12 DUPLICATE — all Repo-mapping),
the registry is unchanged after the re-export re-import (no multiplication),
25 OPERATIONAL editions without a grant stay blocked (14
AUTHORIZATION_REQUIRED / 11 ROW_INVALID with per-row reasons), the single
authorized conversion is UNPUBLISHED with zero tiers (observed pricing is
context, never an offer), and the commerce boundary holds (114 PUBLISHED
seed events untouched; +1 UNPUBLISHED draft; zero commerce writes).

## 9. Verification at the exact head (local lanes — hosted CI remains quota-blocked)

| Gate | Result | Evidence |
| --- | --- | --- |
| Engine suite (`platform/ops/ci/engine-tests.sh`) | **14 files, 174 tests, 0 failures** (157 prior + the 17-test LR02 battery) | `evidence/r4-lr02/engine-tests.log` |
| LR02 battery (new) | **17/17** — L1–L16 as listed in the file header | in the suite |
| R4 battery (updated for the hardened codes) | **21/21** | in the suite |
| `tsc --noEmit` | clean at root and engine-core | `evidence/r4-lr02/tsc.log` |
| `next build` | clean (6 routes) | `evidence/r4-lr02/next-build.log` |
| Real 15-tab workbook evidence | reproduced identically at this head | `evidence/r4-lr02/real-15tab-workbook-evidence.json` |
| Exact-head E2E drive | **113 steps, 88 assertions, 0 failures** — A–L sections incl. E03/E04/E05/E09/E13/E15/E16/E18/E19/E20 | `evidence/r4-lr02/e2e-log.json` |
| Browser UAT | **22 captures** at 1440×900 / 768×1024 / 390×844; 0 console errors; 0 internal-detail leaks | `evidence/r4-lr02/browser-uat/` |
| GitLab CI on the branch | expected `ci_quota_exceeded` (same project-wide block as every prior branch) — never reported as green | pipeline status in the MR |

The E2E covers, over the real HTTP surface: the full correction chain
(reason required → invalid refused → valid applied with provenance → flags
cleared → revision conflict → capacity with evidence → approve → staff
publish 403 → admin publish → fan visibility → published immutability), the
material-change approval reset with renewed-review enforcement, the
organizer surface (ownership, minimization, IDOR 404s, fan/anonymous
refusals), the organizer-side correction + submit-for-review, import
history + revision comparison (1 updated / 1 new with field diffs,
cross-organizer comparison refused), safe errors, the malformed-upload
guard, and the live staging-guard refusals.

## 10. Known limits and honest disclosures

1. **The 23-tab expanded workbook remains Owner-blocked** (§8). The
   expanded-profile adapter is proven on the synthetic fixture; the real
   15-tab binary is genuinely ingested; nothing is claimed for the 23-tab
   binary.
2. Hosted CI is quota-blocked project-wide; every CI job is
   `ci_quota_exceeded`. All verification above is local-at-exact-head,
   with transcripts committed.
3. GitHub parity of this branch is delivered as a **content-parity
   snapshot** (same tree SHA) through the authorized GitHub connection —
   SHA-parity mirroring remains blocked on the Owner's deploy-key
   registration (TH-DUAL-REMOTE-01-R1). See §12.
4. The organizer's browser session is the demo promoter persona on the dev
   lane (`ENGINE_DEMO_TOKENS=1`); on a public deployment the demo cast is
   refused outright and real password sessions are required (existing
   boundary).
5. `per_order_limit` defaults to 4 (ops policy parameter, stated in the
   UI); informational admission kinds still surface as UNKNOWN and block
   publication (recorded, never invented).

## 11. Gate-by-gate recommendation

| # | Gate (LR02 assignment) | Verdict | Proof |
| --- | --- | --- | --- |
| A1 | Draft correction & revalidation with provenance, concurrency, reapproval | **ACCEPT** | L1–L5, L13 battery; E2E B–H; captures 05–07 |
| A2 | Authorized capacity workflow (evidence-based, never inferred) | **ACCEPT** | L6, L7 battery; E2E D; captures 08–09 |
| A3 | Fail-closed scope/expiry; deny-wins revocation precedence | **ACCEPT** | L8/L8b/L9 battery; E2E revocation probes |
| A4 | Market-aware, order-independent duplicate handling | **ACCEPT** | L10/L11 battery (with D3/D4/D6/N3) |
| A5 | Isolated UAT staging (fail-closed before any write) | **ACCEPT** | L16 battery; E2E E15 live refusals |
| B | Genuine 23-tab workbook ingestion & reconciliation | **BLOCK** (Owner delivery of `01eb8bcd…`) | §8; real 15-tab re-ingested meanwhile |
| C1 | The 8-step organizer experience | **ACCEPT** | E2E G–H; captures 01–09, 17–22 |
| C2 | Import history + revision comparison | **ACCEPT** | L14 battery; E2E I; captures 10–11 |
| C3 | Desktop / tablet / mobile + low-bandwidth behavior | **ACCEPT** | captures at all three viewports; 0 console errors |
| D1–D4 | Privacy & information-exposure rules | **ACCEPT** | L12/L15 battery; E2E K2/J; 0 console leaks |
| §7 matrix | E01–E20 | see §9 — all executable locally are green; E02 (23-tab) blocked on Owner delivery | E2E + battery mapping |
| — | Evidence committed & review-accessible | **ACCEPT** | `platform/ops/evidence/r4-lr02/` |

**Overall recommendation: REMEDIATE → the six source-level findings are
closed and independently verified at the exact head; final ACCEPT of the
real-data leg remains gated on the Owner-delivered 23-tab workbook, not on
code.**

## 12. Source custody

- GitLab: `feat/th-worksheet-events-01-r4`, Draft MR !15, target
  `work/th-discovery-relevance-r3-20261129` — unchanged.
- No protected-main merge, no force-push, no deploy, no production
  migration, no real-event publication, no live payments, no outreach.
- GitHub: the branch tree is published as a content-parity snapshot (same
  tree SHA as the GitLab HEAD; single delivery commit) through the
  authorized GitHub connection, because SHA-parity mirroring is still
  blocked on the Owner's deploy-key registration (TH-DUAL-REMOTE-01-R1,
  unchanged). The exact SHAs are in the agent return.
