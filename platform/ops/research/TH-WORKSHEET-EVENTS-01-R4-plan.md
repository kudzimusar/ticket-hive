# TH-WORKSHEET-EVENTS-01 — Event-Draft Workflow (Worksheet → Draft → Review → Publish)

**Task:** TH-WORKSHEET-EVENTS-01-R4 (continuation of the R3 implementation)
**Controlling work item:** https://gitlab.com/Kudzimusar/tickethive/-/work_items/9
**Source baseline:** `5702f4df5ba195a5b40d8c4764078ed9ddd339dd` (R3 HEAD, verified on both platforms)
**Status:** implemented on `feat/th-worksheet-events-01-r4` — Draft MR, not merged
**Date:** 2026-11-29

---

## 1. Objective

Complete the genuine end-to-end experience for uploading event worksheets
into TicketHive: the missing bridge between the existing catalogue /
submission / promoter / authorization / commerce code and a reviewed,
non-publishing event-creation path.

The gap this plan closes (verified at a clean R3 checkout before any code
was written):

| Surface at R3 | State | Gap |
| --- | --- | --- |
| Staff intake (`POST /api/catalog/imports/*`) | works — the authorized 15-tab master workbook imports (970 rows read, 923 accepted) | research-only by design; no path into commerce |
| Public organizer upload (`POST /api/submissions/upload` + `/:ref/spreadsheet`) | works — template vocabulary, row-level validation, rate windows | a master-catalogue upload produced 223 rows / 0 valid with no explanation why |
| Promoter self-service (`POST /api/promoter/events`) | works — but publishes IMMEDIATELY (`publication_status='PUBLISHED'` at creation) | no unreviewed-safe creation path; explicitly named by the task as a shortcut that must NOT be used for worksheet rows |
| Submission review (BOH queue, transitions, identity linkage) | works up to `APPROVED_FOR_PUBLICATION` | an approved submission authorizes, but nothing converts it into commerce-ready events |

**The missing workflow:** authorized organizer spreadsheet rows →
**unpublished, organizer-owned event drafts** (with related editions,
venues and admission tiers) → row-level review with accurate attribution →
an explicit admin-only publish gate.

## 2. Design decisions

### 2.1 Drafts live in the existing commerce model — no parallel engine

A draft is an `events` row (plus `zones`, `tiers`, `event_owners`) created
by the new authorized creation site with EXPLICIT fail-closed values:

```
publication_status = 'UNPUBLISHED'   (never a column default — §7.2)
published_at       = NULL
status             = 'ON_SALE'       (the sale axis, unchanged semantics)
```

The existing publication axis (`catalog/publication.ts`) already fails
closed: `UNPUBLISHED` events are invisible to every public consumer and
refused at every commerce entry point except admin review. Reusing it means
zero new visibility logic and zero drift between "draft" and "event".

A new adjacent metadata table — `event_draft_meta` — carries ONLY the
workflow state and provenance (source kind/ref, worksheet row, checksum,
organizer, reviewer attribution, decision notes). It is additive and
presence-guarded like every catalog table.

### 2.2 Two authorized sources; research rows cannot sneak in

1. **SUBMISSION** — a public organizer submission that reached
   `APPROVED_FOR_PUBLICATION` (email-verified submitter via the local-dev
   outbox / approved provider, staff-reviewed, admin-approved) with a
   machine-validated spreadsheet bound. Each error-free Events row becomes
   one draft; matching Admissions rows become its admission tiers;
   Venues rows supply venue context.
2. **CATALOG_EDITION** — an accepted registry edition whose organizing
   organization (or the edition itself) carries a `GRANTED`
   `event_authorizations` decision and whose `market_scope` is
   `OPERATIONAL`. `SOURCE_OBSERVED` staged pricing is carried as
   observation context ONLY; tiers require `AUTHORIZED_OFFER` pricing.

Both paths enforce per-row gates with honest dispositions:
`ROW_INVALID`, `RIGHTS_NOT_CONFIRMED`, `MARKET_UNSUPPORTED`,
`RESEARCH_ONLY_BLOCKED`, `AUTHORIZATION_REQUIRED`, `NO_CONFIRMED_DATE`,
`DUPLICATE_SLUG`, `ALREADY_CONVERTED` (idempotent skip),
`CONFLICT_CONTENT` (same row identity, changed content — flagged for the
reviewer, never overwritten).

### 2.3 The publish gate is admin-only, twice

- HTTP layer: `POST /api/catalog/event-drafts/:id/publish` is granted
  `admin` in `auth.ts` REQUIRED_ROLE and re-checked in the handler.
- Function layer: `publishDraft()` re-checks the principal role (defense
  in depth — no caller class can flip the axis without admin).

Publish additionally requires `draft_state='APPROVED'` and at least one
admission tier (unless `FREE_REGISTRATION`), writes the
`event_authorizations` GRANTED gate row and a `publication_audit` row
BEFORE flipping the axis, then emits the `event.published` partner event —
the same Amendment-01 contract the promoter self-service path uses.

### 2.4 Accurate reviewer attribution

Every decision records the AUTHENTICATED engine principal (email + role,
resolved server-side from the bearer). Client-claimed reviewer names are
never accepted. The audit trail (creation, each decision, publish) is
rendered verbatim in the UI.

### 2.5 Safe limits preserved and extended

Existing: 4 MiB spreadsheet cap, per-IP daily upload windows, per-hour
create windows, 500-row submission cap, prohibited-content scanning.
New: at most 200 drafts per conversion run (`MAX_DRAFTS_PER_CONVERSION`),
per-row reasons for every refusal.

### 2.6 Understandable upload interface

Uploading a master-catalogue workbook to the PUBLIC endpoint now returns
one clear `WRONG_TEMPLATE` error (pointing at the template and the staff
intake) instead of hundreds of per-row vocabulary errors.

## 3. Touch points

| File | Change |
| --- | --- |
| `mini-services/engine-core/src/catalog/event-drafts.ts` | NEW — schema, conversions, decisions, publish gate, routes |
| `mini-services/engine-core/src/index.ts` | register `EVENT_DRAFT_ROUTES` |
| `mini-services/engine-core/src/auth.ts` | 6 REQUIRED_ROLE grants (reads/convert/decide staff; publish admin) |
| `mini-services/engine-core/src/submissions/api.ts` | master-catalogue guard on both public upload routes |
| `mini-services/engine-core/tests/event-drafts-r4.test.ts` | NEW — 13-test hermetic battery (D1–D14) |
| `mini-services/engine-core/tests/catalog-expansion-r3.test.ts` | harness fix: dynamic imports so env binds before db.ts (latent port/DB-binding bug — CI was quota-blocked and never caught it) |
| `src/lib/catalog-client.ts` | typed event-draft contract (6 methods + types) |
| `src/components/catalogue/event-drafts-section.tsx` | NEW — the review workspace section |
| `src/components/catalogue/catalogue-workspace.tsx` | new "Event drafts" section |
| `platform/ops/reports/TH-WORKSHEET-EVENTS-01-R4-execution-report-20261129.md` | dated execution report (this delivery) |

Not touched: payment rails (Stripe/PayPal/Paynow/Paystack), orders, holds,
Ledger, Pass, resale, discovery ranking — the draft path reuses the
existing event/inventory model and nothing else.

## 4. Acceptance evidence

See the execution report for: the clean-R3 baseline run, the real 15-tab
workbook ingestion (checksum-verified), the E2E drive (A–M), the hermetic
battery (D1–D14, run against the REAL workbook), DB reconciliation counts,
CI status, and the screenshots.

---

## LR02 addendum (2026-11-30) — corrections, capacity, isolation and the organizer center

**Disposition honored:** REMEDIATE (LR01 review). Same branch, same Draft
MR !15, same R3 target. Verified starting head `361838d6…`.

### What LR02 adds

1. **A1 — the draft correction & revalidation workflow** (`correctDraft`,
   `submitDraftForReview`): field-level corrections with server-side
   validation, per-correction provenance (previous → corrected, actor,
   timestamp, required reason; worksheet row immutable), optimistic
   concurrency (`event_draft_meta.revision` — 409 on stale), state-based
   unresolved revalidation (a flag clears only when the value validates),
   material-change approval invalidation (APPROVED → UNDER_REVIEW + audit)
   and published-draft immutability.
2. **A2 — the authorized-capacity workflow:** tier capacity is recorded
   only with a mandatory evidence basis and a validated quantity; tiers
   stay at zero inventory until then — never inferred from venues, sales
   or research. Tier add/update/remove with a single-currency contract.
3. **A3 — fail-closed authorization policy:** NULL `rights_scope` and
   malformed `expires_at` are invalid; `recordAuthorization` requires an
   explicit scope; deny-wins precedence across the event → edition →
   organization chain (an explicit REVOKED/DENIED at any level blocks).
4. **A4 — market-aware, order-independent duplicate handling:** the
   collision query filters by market in SQL over all matches on both
   conversion paths.
5. **A5 — isolated UAT staging:** `scripts/uat/staging-guard.ts`
   (authorization, loopback-only base, approved-root DB, live-DB and
   repo-tree denylists, per-database consent marker created only by the
   lane bootstrap, JSONL receipts) — enforced before any write.
6. **TH-EVENT-IMPORT-UX-01 — the Organizer Event Import & Correction
   Center:** a dedicated organizer surface (`/api/organizer/*`,
   ownership-scoped, data-minimized) with the 8-step workflow, import
   history and revision comparison; staff BOH correction workspace; the
   D1–D4 information-exposure rules enforced at the API layer
   (`organizer-center.ts`).

### LR02 touch points

| File | Change |
| --- | --- |
| `mini-services/engine-core/src/catalog/event-drafts.ts` | corrections, capacity, revalidation, revision/correction-log columns, hardened authorization + duplicates, 2 new staff routes |
| `mini-services/engine-core/src/catalog/organizer-center.ts` | NEW — the ownership-scoped, minimized organizer surface (6 routes) |
| `mini-services/engine-core/src/catalog/api.ts` | no raw exceptions in responses (D3) |
| `mini-services/engine-core/src/index.ts`, `src/auth.ts` | route registration + RBAC grants (2 staff, 6 organizer) |
| `scripts/uat/staging-guard.ts` | NEW — the A5 guard |
| `scripts/uat/stage-prospect-catalogue.ts` | guard wired before any write |
| `scripts/oss/run-uat.sh` | lane consent marker + approved-root export |
| `src/lib/views.ts`, `src/components/organizer/import-center-view.tsx`, `src/lib/organizer-client.ts` | NEW — the organizer center |
| `src/components/submit/submission-hub-view.tsx`, `src/components/nav/site-footer.tsx`, `src/components/app-shell.tsx` | center entry points + view wiring |
| `src/components/catalogue/event-drafts-section.tsx`, `src/lib/catalog-client.ts` | staff correction workspace + correction history |
| `mini-services/engine-core/tests/event-drafts-r4-lr02.test.ts` | NEW — 17-test battery (L1–L16) |
| `mini-services/engine-core/tests/event-drafts-r4.test.ts` | updated for the hardened codes (AUTHORIZATION_REVOKED, mandatory scope) |
| `platform/ops/evidence/r4-lr02/` | NEW — committed evidence package |
| `platform/ops/reports/TH-WORKSHEET-EVENTS-01-R4-LR02-execution-report.md` | this round's execution report |

Still not touched: payment rails, orders, holds, Ledger, Pass, resale,
discovery ranking.

### LR02 status

Six of the seven LR01 review findings closed in source and verified at the
exact head (engine suite 14 files / 174 tests / 0 fail; E2E 113 steps /
0 fail; browser UAT 22 captures / 0 console errors; real 15-tab workbook
re-ingested identically). The seventh — the genuine 23-tab expanded
workbook — remains BLOCKED on Owner delivery (required SHA-256
`01eb8bcd…`; not present in the runtime; no synthetic substitute claimed).
See the LR02 execution report for the gate-by-gate table.

## LR03 addendum — corrective closeout (2026-11-30)

**Trigger:** the independent exact-head review of `c9ee01e` (MR !15, Draft,
target `work/th-discovery-relevance-r3-20261129`) returned REMEDIATE with two
functional defects. **Code head of this round:** `2c0772133f1756034ea6a299c6f0a41dad4bea40`.

### Scope delivered

1. **Defect 1 — the complete organizer upload pathway**
   (`src/components/organizer/import-center-view.tsx`): upload → identity form
   (genuine, reachable email — never fabricated; `.invalid` refused) →
   server-side code delivery (local-dev outbox in UAT) → wrong code refused →
   code from the email accepted → three EXPLICIT confirmations (accuracy /
   terms / rights) → durable bind + save (payload assembled only from the
   organizer's own inputs) → SUBMIT into the existing review workflow
   (`DRAFT → SUBMITTED → VALIDATING → UNDER_REVIEW / NEEDS_CORRECTION`),
   landing the submission in the staff review queue. Anonymous drafts badge
   no longer fires a pointless 403.
2. **Defect 2 — recurring-edition identity in the revision comparison**
   (`mini-services/engine-core/src/catalog/organizer-center.ts`):
   `compareSpreadsheets` keys rows by name + start date + market (country) —
   the platform's edition identity — so recurring editions across dates and
   markets stay distinct; edition descriptors (`name · date · city`) in every
   human-readable list; order-independent.
3. **Tests:** NEW `event-drafts-r4-lr03.test.ts` (M1 complete HTTP pathway
   incl. 428-before-verification and the staff review queue; M2 recurring
   editions across dates AND markets, order-independent; M3 ownership +
   L14 re-assertions); L14 updated for the edition descriptor.

### Touch points this round

| File | Change |
| --- | --- |
| `src/components/organizer/import-center-view.tsx` | the corrected pathway + anonymous-badge guard |
| `mini-services/engine-core/src/catalog/organizer-center.ts` | edition-identity comparison |
| `mini-services/engine-core/tests/event-drafts-r4-lr02.test.ts` | L14 edition-descriptor expectations |
| `mini-services/engine-core/tests/event-drafts-r4-lr03.test.ts` | NEW — M1/M2/M3 battery |
| `platform/ops/evidence/r4-lr03/` | NEW — exact-head evidence package (engine 15 files / 177 tests / 0 fail; tsc x2 clean; next build clean; browser UAT 14 captures / 37 checks / 0 fail; 23-tab workbook check) |
| `platform/ops/reports/TH-WORKSHEET-EVENTS-01-R4-LR03-execution-report.md` | this round's execution report |

### LR03 status

Both review defects closed in source and verified at the exact final head
(engine suite 15 files / 177 tests / 0 fail; browser UAT 37 checks / 0 fail
with ACTUAL browser interaction of the corrected pathway; tsc + build clean;
secret/artifact scans PASS). Still blocked, unchanged from LR02: the genuine
23-tab expanded workbook (never delivered to the runtime — digest
`01eb8bcd…` matches nothing present) and push credentials for GitLab/GitHub
synchronization (the ephemeral PAT is gone; the GitHub mirror repository
does not exist). See the LR03 execution report for the five closeout
answers and the GitHub-claim reconciliation.
