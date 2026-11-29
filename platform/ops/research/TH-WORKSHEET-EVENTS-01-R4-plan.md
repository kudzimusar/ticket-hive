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
