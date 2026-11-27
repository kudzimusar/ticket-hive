# TH-CATALOG-INGEST-UX-01 — Public Deployment & Stakeholder Submission — Evidence Report

**Date:** 2026-11-27
**Change vehicle:** Draft MR !5 (`feat/th-catalog-ingest-ux-01-r2`), extended per instruction — NOT restarted. Base: `78145c61a80fdf7f2dd2fc4c1d62ecdf5e94069e` (LR01-R2 round-2 ACCEPT).
**Status:** implemented, self-verified (battery + browser UAT), committed to the MR branch. Release controls unchanged: no merge, no public redeploy without Owner authorization and the §8 gates.

---

## 0. Section 1 — Deployment reconciliation

Delivered as its own filed report: **`platform/ops/reports/deployment-reconciliation-2026-11-27.md`** (findings F1–F6, remediations R1–R4). Headline: the published URL was an r2-era workspace-snapshot preview that has since gone dark (408); MR !5 never reached it because it is a deliberately held draft; the runtime now self-identifies (footer badge + `/api/health` build block) and the build → protected preview → acceptance → release process is documented in **`platform/ops/deploy/RELEASE-PROCESS.md`**.

## 1. Section 2 — the five public submission paths

`/?view=submit` (view id `submit`, registered in the single-writer view system):

| Path | Audience | Blocks |
|---|---|---|
| `organizer_event` | organizers of a single event | contact · organization · event · admissions · media/legal · review |
| `promoter_tour` | promoters with tours / residencies (bulk) | + spreadsheet lane |
| `venue_season` | venues, leagues, sports bodies with fixture schedules | + venue block, spreadsheet lane |
| `partner_program` | verified businesses / client partners (allocation programmes) | standard blocks |
| `public_recommendation` | the public suggesting events for research | contact · event (light) · review |

Entry points: footer ("List an event — organizers"), the hub itself, and the **contextual category empty states** (§7). The Clients console remains a separate workspace tab — untouched, per the ticket.

## 2. Section 3 — the full submission form

`src/components/submit/submission-form-view.tsx` — six blocks in the ticket's order (Organization / Event / Venue / Admissions / Media and legal / Review), with:
- **Draft save** — localStorage per path + engine-side `POST /api/submissions/:ref/save`; "submit implies save" (bug found and fixed in UAT).
- **Email verification gate** — one-time token (hashed at rest, 48h expiry) before SUBMITTED; sandbox delivery shows the code inline with an honest label (hosted stack wires mail/WhatsApp).
- **Never asked, never stored** — no bank-credential fields, no ID-photo fields, stated in the form AND enforced server-side (prohibited-content scan → NEEDS_CORRECTION with removal instructions; battery H1/H2).

## 3. Section 4 — spreadsheet submission

- **Template**: `GET /api/submissions/template` — generated server-side (xlsx, 27,755 bytes, PK-verified): Read me · Events · Admissions · Venues · Contacts · Examples sheets, required columns marked `*`, honesty rules embedded.
- **Upload**: `POST /api/submissions/upload` (base64 JSON through the same-origin proxy — the transport the catalog intake already uses). Row-level validation: required fields, category/admission vocabularies, **date normalization (ISO passthrough, DD/MM and YYYY/MM resolved, ambiguous MM/DD rejected with a reason — never guessed)**, **currency normalization (usd→USD, rand→ZAR, ZiG case)**, IANA timezone checks, phone/email formats, per-row prohibited-content scan, **in-file duplicate detection**. Capped: 4 MiB, 500 rows, 20 uploads/day/IP.
- **UI**: `spreadsheet-panel.tsx` — per-row error/warning table inside the form; parsed schedule travels with the submission into review.

## 4. Section 5 — lifecycle & security

State machine (single source of truth in `store.ts` `STATE_MACHINE`):
`DRAFT → SUBMITTED → VALIDATING → NEEDS_CORRECTION ⇄ (resubmit) → UNDER_REVIEW → VERIFIED → APPROVED_FOR_PUBLICATION`, plus `REJECTED` and `WITHDRAWN` terminals; every transition append-only audited (`submission_events`).

| Control | Implementation | Battery |
|---|---|---|
| Email/account verification | hashed token, 48h, resend-capped | G1, B3 |
| Rate limiting & anti-spam | durable windows: 5 creates/h/IP · 10 submits/h/email · 20 uploads/day/IP · 3 resends/h/ref | I1 |
| Safe attachments | kind allowlist, extension + **magic-byte sniffing**, 2 MiB cap, 5 files, random server names outside the webroot, sha256 recorded, re-sniffed on download, reviewer-only access | (API surface) |
| Submitter isolation | every read/write requires the manage token (sha256 at rest); unguessable references; unknown ref → 404 (no existence oracle) | F1, F2 |
| Audit logs | every state change + create/save/attachment/link | L1, L2 |
| Anti-impersonation | verified-email gate; reviewer sees IP hash, user agent, content hash, **similar-org hints**; linkage is an explicit recorded reviewer decision | D-series + browser |
| Unapproved ≠ public | submissions write ONLY their own tables; **`/api/events` never sees them** (verified) | K1 |
| Prohibited content | bank/PIN/card/SWIFT patterns rejected with removal guidance | H1, H2 |

## 5. Section 6 — review workspace integration

New tenth Catalogue workspace section — **Public submissions** — with the seven panels: **Queue · In review · Corrections · Verified · Approved · Closed · Audit**. Detail view carries provenance, machine-validation results, the full payload, the parsed spreadsheet summary, attachments, the audit trail, decision notes, and the admin-gated actions (VERIFIED / APPROVED_FOR_PUBLICATION / identity linkage — staff attempts are 403'd server-side). Approved submissions **link to existing organization identities** (demonstrated live: linked to "Zimbabwe Cricket", recorded in the audit feed). Clients console untouched.

## 6. Section 7 — Cricket page empty state

`category-view.tsx` (the flagged 154–168 region): the dishonest "land weekly" promises are gone. Cricket now renders:
- honest empty state — "No Cricket events on sale right now … listings appear when organizers publish real inventory";
- a **professionally designed organizer submission entry** (gold-accented CTA card) with "Submit your event" (pre-oriented: `family=sports&genre=cricket` rides into the form) and the spreadsheet lane;
- the **same contextual behavior on every family and genre empty state** (Concerts, Arts, Family, all 60+ genres);
- no research fixture is ever marked "On sale" anywhere (public surfaces only render engine-published rows; the Demo Studio remains BOH-private with its permanent disclosure).

## 7. Section 8 — verification gates

| Gate | Status this wave |
|---|---|
| 1. Real workbook reconciliation | **NOT_BASELINED (unchanged, pre-existing blocker)** — the Google workbook remains 401-inaccessible from this machine; the directive-derived fixture stands in. Same landing as MR !5: one Owner export + one admin preview+accept. |
| 2. Release backfill security fix | The §7.2 fail-closed publication predicate from LR01-R2 remains in force; re-verified: **114/114 commerce events published, zero delisting**. |
| 3. Independent security review | The LR01-R2 round-2 ACCEPT stands for the prior waves; **this wave's additions are battery-verified (30/30) and need their own review pass** — stated honestly as the next review's input. |
| 4. Existing commerce regression | `tsc` strict (web + engine + ops) clean · eslint clean · engine compiles · **114 events live** · ledger invariants all true (journal_monotonic · postings_balanced · no_negative_balances · refunds_within_captured) · web 200. (Rust gate unchanged — no cargo in this sandbox; hosted runner's job, as before.) |
| 5. Public submission security | Battery A–L: **30/30 PASS, VERDICT GREEN** (results filed: `assets/submissions-battery-2026-11-27.txt`). |
| 6. Browser + mobile verification | 19 captures at 1280px and 375px (below), including the full submitter journey and the full reviewer journey. |
| 7. Protected preview acceptance | The stack is live in this session's workspace (badge + health agree on `78145c61a80f…`); reviewer protocol in RELEASE-PROCESS §3. The old published URL stays down — republishing requires gate 8. |
| 8. Explicit release authorization | **NOT GRANTED — merge and public redeploy remain HELD** pending Owner authorization. |

**Bugs found and fixed during verification (honest record):**
1. `catalog_import_runs` missing `accepted_at`/`accepted_by` on FRESH databases → fixture bootstrap failed silently ("no such column") → fixed additively in `catalog/schema.ts`; fresh boot now seeds (190 rows read, 143 accepted).
2. Form: submit did not push unsaved edits to the engine → fixed (submit implies save).
3. Form: local draft was cleared on NEEDS_CORRECTION, breaking reload-restore of the correction loop → kept until past the gate.
4. `saveDraft` rejected saves while NEEDS_CORRECTION (correction loop dead end) → now allows DRAFT + NEEDS_CORRECTION.

## 8. Evidence index

- **API battery:** `tests/submissions-battery.sh` → `platform/ops/reports/assets/submissions-battery-2026-11-27.txt` — 30 PASS / 0 FAIL, GREEN.
- **Browser captures** (`platform/ops/reports/assets/`): cricket empty 1280/375 · submit hub 1280/375 · form verify/blocks/filled 1280 · form 375 · NEEDS_CORRECTION status · UNDER_REVIEW status · BOH catalogue → submissions queue · review detail · verified · approved · linked · audit.
- **Reconciliation:** `platform/ops/reports/deployment-reconciliation-2026-11-27.md`.
- **Process:** `platform/ops/deploy/RELEASE-PROCESS.md`.
- **Live self-report:** footer badge + `GET /api/engine/health` → `build.sha 78145c61a80fdf7f2dd2fc4c1d62ecdf5e94069e` (branch HEAD + this change set at capture time; the commit that files this report supersedes the dirty label).

## 9. What is NOT claimed

- No merge, no public redeploy, no publication — held for Owner authorization.
- The real workbook remains unreconciled (Gate 1) — unchanged, Owner-side landing.
- Email delivery is sandbox-inline (hosted stack wires the sender); the security property (hashed token, possession proof) is real either way.
- The Rust CI stages (fmt/clippy/test) could not run in this sandbox (no cargo) — unchanged hosted-runner scope; all web/engine/ops TypeScript gates ran green locally.
