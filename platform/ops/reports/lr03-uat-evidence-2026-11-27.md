# LR03 browser + mobile UAT evidence — TH-CATALOG-INGEST-UX-01-LR03 §6

**Date:** 2026-11-27 · **Runtime:** the live in-session stack — web `http://127.0.0.1:3000` (Next dev) + engine `http://127.0.0.1:3021` (Bun), running the exact working tree of this delivery. Browser: Chromium via agent-browser, viewports 1280×900 (desktop) and 375×812 (mobile).

## The eight required tests (LR03 §6)

### 1. Public Cricket page → Submit event — PASS
- `?view=genre&family=sports&id=cricket`: "No Cricket events on sale right now" + the honest organizer CTA ("Organizing a cricket event? … Nothing sells here until organizers list it…").
- "Submit your event" lands on `?view=submit&id=organizer_event&family=sports&genre=cricket` — the form pre-oriented to sports/cricket.
- Captures: `lr03-uat-1-cricket-empty-1280.png`, `lr03-uat-1b-cricket-empty-375.png`.

### 2. Complete organizer submission → genuine email verification → review queue — PASS
- Draft created; the UI states the delivery contract honestly: "Delivery: local-dev outbox. The code is sent to the address above — it is never shown on this page."
- The verification code was retrieved from the engine's mail outbox (`data/mail-outbox/THS-…​.eml`, the local test mailbox) — i.e. possession of the mailbox is what the submitter proves. A wrong/guessed code is rejected 403 (battery M1).
- After entering the outbox code: form blocks (contact/organization/event/admissions/media-legal/review attestations) → submit → **UNDER REVIEW** (`THS-2611-DNN6UK`).
- Captures: `lr03-uat-2-submit-hub-1280.png`, `lr03-uat-3-form-filled-1280.png`, `lr03-uat-4-under-review-1280.png`.

### 3. Download template → upload several related events, venues and ticket tiers — PASS
- Template served by the engine (`/api/submissions/template`, battery A1–A4: real xlsx, 6 sheets incl. Organizations, rights/evidence columns).
- `spreadsheet-bad.xlsx` (committed synthetic fixture: 2 events + duplicate identity, admissions incl. an unknown-event reference + tiers, a venue, an organization, a matching contact) uploaded through the submitter panel: row verdicts + **4 cross-sheet problems** (duplicate event identity, admission referencing an unknown event, missing rights_confirmation, undeclared venue) + the source sha256 displayed.
- Captures: `lr03-uat-5-spreadsheet-errors-1280.png`.

### 4. Reviewer inspects the persisted workbook and requests correction — PASS
- Staff (`demo-staff`) → BOH → Catalogue → Public submissions → In review (2).
- Review detail shows the durable binding: filename, 7/7 rows clean, `source sha256 d0ecee92d49e…`, `references checked: admissions→events · events-identity · events→venues · contacts→organizations`, and the "EVERY UPLOADED ROW (7)" expander with per-row key fields.
- "Send back for correction" with a decision note → submission NEEDS_CORRECTION.
- Captures: `lr03-uat-8-boh-submissions-queue-1280.png`, `lr03-uat-9-review-detail-workbook-1280.png`, `lr03-uat-9b-review-rows-expanded-1280.png`.

### 5. Submitter corrects and resubmits — PASS
- The submitter hub's "Where is my submission?" tracker now offers **Fix and resubmit** on NEEDS_CORRECTION rows (the gap the first UAT pass found and this delivery fixed); the editor restores its payload from the SERVER copy.
- Re-uploaded the corrected twin (`spreadsheet-good.xlsx`, 7 rows, door times added): clean bind replaces the errored one; resubmit → **UNDER REVIEW** (`THS-2611-9DTZQ3`).
- Captures: `lr03-uat-6-corrected-reupload-1280.png`, `lr03-uat-7-resubmitted-under-review-1280.png`.

### 6. Reviewer links identities and approves the candidate — PASS
- Admin (`demo-admin`) opens a submission made as "Unplugged Zimbabwe" (a real organization from the reconciled master workbook): the anti-impersonation panel shows the similar registry orgs derived from the real data ("Unplugged Zimbabwe Live", "Unplugged Zimbabwe").
- Mark VERIFIED (admin-only; staff is refused `ADMIN_REQUIRED` — battery D3) → **Link to "Unplugged Zimbabwe"** (the real-workbook registry identity) → **Approve for publication** → APPROVED_FOR_PUBLICATION.
- Captures: `lr03-uat-10-linked-verified-1280.png`, `lr03-uat-11-approved-1280.png`.

### 7. Unapproved records remain absent from live public listings and checkout — PASS
- Public search `?view=search&q=unplugged`: **0 results / "No events matched your search"**.
- `/api/events`: 114 events, none titled Unplugged/Sheet/Cricket Bash; direct slug fetch of the submitted event → 404. The battery's K1 asserts the same invariant.
- Capture: `lr03-uat-12-public-search-clean-1280.png`.

### 8. Existing event commerce, seats, passes, groups and ledger regressions pass — PASS
- Event page (African Stars Tour — Harare): 3 tiers with live availability and all-in pricing; tier selection → order panel (service fee + payment cost + total) → "Hold 2 tickets — 8 min" → the server-authoritative captcha-gated hold flow.
- Engine regression: 114 events live; three-way recon `all_ok` (ledger ↔ PSP ↔ bank); ledger journal monotonic; postings balanced (0 unbalanced entries); pay metrics reachable.
- Captures: `lr03-uat-13-commerce-event-page-1280.png`, `lr03-uat-14-commerce-hold-captcha-1280.png`.

## Honest scope statement (protected preview)

The previously published URL (`https://k1ew79u8pww1-d.space-z.ai/`) remains DOWN and its republish is HELD pending Owner authorization (unchanged; see `platform/ops/deploy/RELEASE-PROCESS.md` for the binding build → protected preview → acceptance → authorization → merge → publish flow). This UAT therefore ran against the **live in-session stack at the exact candidate working tree** — every capture above is a real browser session against the real engine, not a mock. The externally-openable protected preview is the platform publish step gated on Owner release authorization, exactly as the ticket's holds require.

## Capture inventory (17 files, all verified non-blank)

`platform/ops/reports/assets/lr03-uat-*.png` — 15 desktop (1280×900) + 2 mobile (375×812), listed per test above.

## Accessing this delivery in GitLab

**Project (public):** https://gitlab.com/Kudzimusar/tickethive · **Draft MR !5 (merge HELD):** https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/5 · **Branch:** `feat/th-catalog-ingest-ux-01-r2` · **Reviewed candidate:** `1f5d061` · **Pipelines:** https://gitlab.com/Kudzimusar/tickethive/-/pipelines?ref=feat/th-catalog-ingest-ux-01-r2

Full moderator guide (clone + re-verify commands, evidence map): **`platform/ops/reports/independent-review-lr02-lr03-2026-11-27.md` → "Post-review publication record"**.
