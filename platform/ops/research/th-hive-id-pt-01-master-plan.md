# TH-HIVE-ID-PT-01 — Hive Identity and Progressive Trust Master Implementation Plan
**Revision:** 2.0 source-converged (supersedes v1.0) | **Date:** 2026-11-27 | **Status:** OWNER DIRECTION APPROVED; REVISED PLAN PR_PENDING; NO CODE/DEPLOY/MIGRATION GO
**Programme:** TicketHive consumer identity, organization identities, stakeholder authorization, account lifecycle, security and recovery
**Authority:** RULES.md R1–R7, 51-view Venture Blueprint and view 51 release authority, Phase 0/1 plans, REA Ticketmaster teardown E13/E17/E18/E19/E20, REA R2–R8 replan, founder-approved progressive trust and one identity/specialized workspaces.
**Scope hierarchy:** This document adds a bounded identity programme. It does not repeal Rules, authorize merges, authorize live identity proofing/KYC, or replace the approved financial ledger/commerce contracts.

## 0. Execution contract and status vocabulary
This is a SOURCE-BASED implementation design. The Owner approved the conceptual direction (Option A: shared Hive Identity + specialized workspaces), and then approved progressive trust. The Owner subsequently requested a full source re-audit and revised plan BEFORE dispatch, in order to integrate the newly implemented catalogue/submissions branch. Writing this plan and a subsequent implementer prompt is authorized. No agent has been dispatched merely because this document exists. Every implementation wave requires an explicit Owner GO after source/dependency reconciliation; security, reviewer, merge, staging/UAT, production, live provider, financial, database, and DNS authorities remain separate. Labels:
- VERIFIED: independently examined GitLab tree or current direct source.
- REPORTED: claims in an existing MR/report, not independently rerun for this programme.
- PROPOSED: a future model/route/design, not implemented.
- HELD: requires a separate signed-off gate.
- PR_PENDING: committed on a Draft branch, NOT merged or part of production.
- ACCEPT / REMEDIATE / BLOCK: independent exact-source gate verdicts. A self-reported PASS is not acceptance.
- NOT_BASELINED: until the Founder signs a complete work-package denominator, never fabricate a completion percentage.

No source-code agent is to interpret this plan as blanket permission to edit main or ship. Every task must cite a named subsection here, state exact base SHA, affected paths, assigned specialist, reviewer, tests, evidence and clear stop condition.

## 1. Source and custody inventory (verified 2026-11-27)
Project https://gitlab.com/Kudzimusar/tickethive, project ID 89336472.
- main: a0105a7d9cb764a5f965d55c32f7c12b2ce85074; protected.
- Draft MR !3: governance/lr05-post-landing-20261126 @ 7d873995e909e8641bc63b847d635ac32e5d1edd. Security remediation REPORTED: production-gated demo tokens; portal CAS; trusted-proxy/DB-backed limiter; BOH session decay/revalidation; owner-of-order wall; 98/98 negative tests. Unmerged.
- Draft MR !4: oss/w0-e0-local-environment-20261126 @ 8b0dcc60d98d7585fe894b4ce1699aab36417242. REPORTED W0/E0 only: opt-in loopback Compose, redacted doctor/test scripts, provider modes, CI; no production identity infrastructure. Unmerged.
- Draft MR !2: docs/th-oss-integration-plan-20261126 @ ba338c27dc4a9109be13c0f0a96c308a3e446910. Source of OSS evaluation and Owner access matrix. Unmerged.
- Draft MR !5: feat/th-catalog-ingest-ux-01-r2 @ 926968256ce6fa2a3471a99d8d47aa5a2d0aa71f. REPORTED latest catalogue + stakeholder-submission work. Bounded independent ACCEPT on implementation candidate 1f5d061e70ad026d2bd19d6251fb020ea04acbc6; subsequent docs changes require exact-head scope comparison. Unmerged. Submission email verification is NOT proof of organization authority.
- Main code anchors:
  * mini-services/engine-core/src/accounts.ts: actual register/login/logout (Argon2id, 30-day hashed sessions), favorites/alerts, transfers and ownership.
  * mini-services/engine-core/src/auth.ts and src/index.ts: seeded demo-token path, four-role hierarchy fan/promoter/staff/admin, route guard matrix and exact endpoints.
  * mini-services/engine-core/src/db.ts: operational Bun SQLite users/sessions and other existing domain schema; do not claim running TrailBase merely because target architecture names it.
  * src/lib/fan-auth.ts: client localStorage th_fan_session bearer; src/components/fan/account-view.tsx and my-account-view.tsx: current fan UI.
  * src/components/staff/staff-gate.tsx and src/components/app-shell.tsx: independent BOH token sign-in and workspace; workspace access in UI is NOT the authorization authority.
  * mini-services/engine-core/src/portal.ts and src/components/clients/portal-view.tsx: separate client-scoped hashed portal sessions and one-use access codes, without named human member identities.
  * src/app/api/engine/[...path]/route.ts and src/lib/engine.ts: same-origin Next proxy and engine transport. Preserve binary pass-through, idempotency headers and channel/partner keys.
  * mini-services/engine-core/src/field.ts, pass.ts and platform/{pass,edge}: signed passes, gate/device/offline invariants.
  * mini-services/engine-core/src/{ledger,payout,clients,order-core,resale,channels,partners}.ts: intact money/commerce/claim contracts.
  * platform/ops/research/{rea-tm-teardown-2026-11-25.md,rea-replan-2026-11-25.md,rea-gap-closure-matrix-2026-11-25.md}.
  * platform/ops/blueprint-amendments/amendment-02-corporate-client-administration.md and platform/ops/runbooks, reports, tests.
  * MR !5: src/catalog/schema.ts, src/catalog/api.ts, src/submissions/{schema,store,api,mail}.ts, import contracts and evidence.
These are inspected anchors, NOT a frozen list of all dependencies. The implementer must independently inventory the full live tree and resolve drift before edits.


## REVISION 2.0 — Controlling source reconciliation (2026-11-27)

**Founder instruction:** Re-open and substantially rewrite the plan and handoff to integrate every newly committed catalogue/submission/OSS/security function BEFORE the original implementer receives any task. The Owner has NOT dispatched the old handoff. This revision supersedes its prior source assumptions and package decomposition. It is a DOCUMENTATION change on Draft MR !6, not source integration, an acceptance of MRs !3–!5, or approval to build. If any later §2–§17 wording appears to conflict with this revision, the revised package §11 and revised test §12 control, with conflicts explicitly escalated to the Owner. Source facts below have been inspected in the exact GitLab files; prior agent claims and UAT evidence are separately labelled REPORTED.

### R2.1 Live GitLab truth, baseline and independent confidence
Project \`Kudzimusar/tickethive\` (ID 89336472), inspected 2026-11-27. **Main has NOT advanced:** \`a0105a7d9cb764a5f965d55c32f7c12b2ce85074\`. New major functionality lives on Draft branches, NOT merged main:
- **!3** security/governance \`7d873995e909e8641bc63b847d635ac32e5d1edd\`, pipeline 3116894085 SUCCESS; independent-negative tests reported 98/98 after remediation, unmerged. It guards demo credentials, uses DB-backed rate limits and a trusted-proxy peer allowlist, fixes portal single-use concurrency, order ownership and BOH session lifecycle. Confidence: GitLab source plus pipeline VERIFIED; security self/agent evidence REPORTED unless independently reproduced on composite source.
- **!4** E0 OSS \`8b0dcc60d98d7585fe894b4ce1699aab36417242\`, pipeline 3117080940 SUCCESS; opted-in loopback Compose/mock/sandbox/disabled and local scripts; no approved SMTP/SMS production sender, live TrailBase or PSP identity authority.
- **!5** catalogue/submit \`926968256ce6fa2a3471a99d8d47aa5a2d0aa71f\`, pipeline 3121792135 SUCCESS. Independent review ACCEPT documented for implementation SHA \`1f5d061e70ad026d2bd19d6251fb020ea04acbc6\` (plus later documentation commits). No main merge, external preview or publication approval. Exact-head review scope must be rechecked.
- **!2** OSS integration register \`ba338c27dc4a9109be13c0f0a96c308a3e446910\`; policy/reference, Draft.
- **!6** this plan and handoff, Draft. The old text was authored against !5's SHA but did not sufficiently contract its implemented capabilities. New revisions must be judged as source-grounded work, not cosmetic renaming.
Do not claim any combined working state of !3 + !4 + !5 until independently checked on an approved integration branch. Green standalone pipelines are insufficient for composite authorization.

### R2.2 New functions that are NOW IMPLEMENTED ON !5 (do not rebuild)
| Source path and code anchor | Observed implementation | Must preserve and connect |
|---|---|---|
| \`mini-services/engine-core/src/submissions/store.ts\` ~85–138, \`submission-hub-view.tsx\` | Five distinct PUBLIC paths: \`organizer_event\`, \`promoter_tour\`, \`venue_season\`, \`partner_program\`, \`public_recommendation\` | All five entry modes stay optional and intuitive; public recommendation never grants org authority. |
| \`submissions/store.ts\` ~47–68, ~946–984; \`submissions/api.ts\` ~383–621 | DRAFT → SUBMITTED → VALIDATING → NEEDS_CORRECTION/UNDER_REVIEW → VERIFIED → APPROVED_FOR_PUBLICATION; reject/withdraw; reviewer transitions | Exact status semantics and audit preserved; VERIFIED is submission-review state, not national ID/KYB. |
| \`submissions/store.ts\` ~821–944; \`submissions/mail.ts\` | Anonymous draft gets hashed manage token, 48-hour expiring email verification token, server-side .eml outbox; \`TH_SUBMISSION_MAIL_MODE=local-dev|smtp|disabled\`; SMTP mode queues but does not itself prove external delivery | Use existing submitter credentials during bridge, never expose raw verification token; no falsely claimed live SMTP. |
| \`src/components/submit/submission-form-view.tsx\` ~125–263; \`submission-hub-view.tsx\` | Draft persistence, server truth on restore, corrections, resumed uploads; manage credentials in localStorage; manual reference+key access across devices | Preserve existing anonymous flow; explicitly mitigate client-stored manage-key exposure; migrate to account ownership only with dual proof and explicit consent. |
| \`src/components/submit/spreadsheet-panel.tsx\`, \`submissions/api.ts\` | Downloadable XLSX, pre-draft preview, draft-bound durable upload, six sheets, cross-sheet validation, integrity checksum, atomic replacement before review | Do NOT write duplicate XLSX importer or lose row-level error feedback; no unreviewed bulk form becomes event inventory. |
| \`src/components/catalogue/submissions-section.tsx\`, \`submissions/store.ts\` ~1164–1299 | Seven reviewer views, provenance/possible impersonation, separate staff and admin decisions and explicit link to CRM organization | Preserve reviewer queue, display distinct account/representative proof; do not promote CRM linking to legal control. |
| \`catalog/store.ts\`, \`catalog/schema.ts\`, \`catalog/intake-profiles.ts\`, \`catalog/publication.ts\` | Separate 14-table research registry, source lineage, \`MASTER_V2\` profile, hashes, idempotent import, stage/read-only research and \`PUBLIC_EVENT_SQL\` visibility guard | Preserve entire research/published-commerce separation and external IDs, no implicit event publish from a linked profile. |
| \`submissions/schema.ts\` | Public submission records, hashed manage/verify, durable rate windows and outbox/audit | Link via additive foreign references; never repurpose submission table as a user/password/organization authorization authority. |
| \`src/app/api/engine/[...path]/route.ts\`, \`client-ip.ts\`, \`auth.ts\` | A trusted-proxy-depth resolver, \`TH_ENV=public\` demo restriction, catalog role-pattern guards; changes overlap !3 | Integrate deliberately, not by copying last writer's file. |
| \`platform/ops/deploy/RELEASE-PROCESS.md\`, \`src/lib/build-info.ts\` | Build SHA badge, engine /api/health build identity, protected preview gate, CI, release record | Require browser + engine SHA agreement and actual preview; do not claim a dead old z.ai URL as deployed !5. |

Report-backed catalogue evidence: Owner's authenticated Drive export (not in GitLab), **15 sheets, 970 rows read; 12 data tabs, 923 data rows; 958 ACCEPTED classification (includes documentation labels), 5 review-tier flags, 12 documentation duplicates, 0 invalid/quarantined**; scratch-DB import 923 external references, 110 researched organizations and 182 event series. These numbers have different grains and must NEVER be conflated. \`events\` remained unchanged in reported import tests (114 in dev; 5 in independent scratch fixture). Research data is not proof of organizer identity, ticket price, partnership, licensed rights, availability, live markets or actual future dates.
Independent reviewer REPORT at 1f5d061: 36/36 R2 fixture, 67/67 MASTER_V2 twin, 50/50 hermetic submission tests, provenance/anti-spoof negative checks; branch CI confirmed green at 9269682. Browser UAT report: **17 screenshots: 15 desktop, 2 phone**, not a full multi-device accessibility or release certificate. Preview published previously is unavailable/historical; main has not received this branch.
Market scoping: ZW+ZA operational Wave 1; research/diaspora event locations marked RESEARCH_ONLY while diaspora buyers of ZW/ZA events may legitimately participate subject to payment rules. Observed prices are SOURCE_OBSERVED and **never sale offers**; unlicensed artwork and OCR-source leads are not public content.

### R2.3 MANDATORY three-authority model for connecting the new catalogue to Hive Identity
Existing live/business objects are distinct and must REMAIN distinct:
1. \`users.id\` — an authenticated natural person, with contact/passkey/session evidence.
2. \`public_submissions.id/reference\` — an anonymous-origin stakeholder proposal with a hashed manage token, email verification, payload, workflow and audit. This is NOT a personal account.
3. \`crm_organizations.id\` / \`event_series\` / \`external_refs\` — researched or staged source identity/provenance. The \`verified\` field / evidence class may mean source reliability, NOT registered company authority.
4. \`clients.id\` / \`portal_sessions\` — existing commercial-client account/session, which currently identifies client scope rather than an individual human and must not auto-elevate a signer.
5. PROPOSED \`operating_organizations.id\` — a reviewed real operating entity and its rights; PROPOSED \`organization_memberships\` and \`grants\` attach specific humans to that entity and event.
6. \`events.id\`, \`event_owners\`, \`admission_rights\`, \`orders\`, and PostgreSQL financial authority are independent existing commerce/ownership controls. Existing promoter role alone must not let a catalogue applicant bypass them.

A particular submitted event may be recorded as reviewed and linked to a researched org without ever making the submitter that org's representative. Conversely, a legitimate member can work on event drafts without being allowed to publish or initiate payouts. No string/name/email similarity is authority.

**Proposed transition diagram — design, NOT implemented:**
GUEST submitter → \`public_submissions\` draft + manage key + email challenge → machine review → human catalogue review → optional **link-to-My-Hive** (requires authenticated personal user AND proof of possession of the specific submission manage key AND contact confirmation or governed exception; explicit consent and atomic one-time link) → submission visible to **that person's My Hive** → separate claim of operating organization → independent representative approval → time/organization/event-scoped membership → promoter/venue/corporate Box Office draft → existing separately authorized event creation/onsale check → published commerce event only when \`publication_status=PUBLISHED\`, actual inventory/payment prerequisites fulfilled. At every step, old states and prior rights remain intact.

**Never make registration mandatory to *begin* the five submission paths.** A user can continue securely with their reference and manage token. Optional account linking provides My Hive persistence and easier recovery but does not invalidate existing reference+key access before an approved measured cutover.
For previously anonymous submissions, do not match records to account solely by verified email, public contact, corporation domain, organization name, or source email. No takeover by controlling one contact channel. Account linking must consume a server-side purpose-specific short-lived challenge, require possession of existing manage token, enforce intended user's authentication and contact policy, protect concurrent claims via compare-and-swap, audit and notify, allow controlled unlink/recovery and deny other users.
No raw manage tokens should be replicated into new user/session rows, API list responses, analytics, support tickets, logs or browser query strings. Once safely linked, new authenticated sessions should use server-side access; the legacy localStorage key can be retired through a documented migration with explicit consent. Do not break current localStorage form recovery or tracker's manual key path while the migration is incomplete.
\`public_recommendation\` is a research suggestion, never publish request or org representative verification. \`partner_program\` does not confer corporate client finance access.

### R2.4 New source collisions: STOP if not resolved
There is a genuine HIGH-RISK integration collision on the exact files:
- \`auth.ts\`: MR !3 demos accepted only with \`ENGINE_DEMO_TOKENS=1\` **and** not \`NODE_ENV=production\`; MR !5 defaults \`TH_ENV=dev\` and blocks the demo cast only for \`TH_ENV=public\`. Union must never weaken: safe candidate = explicitly opted-in dev mode AND no public/prod runtime; public/prod must deny irrespective of inconsistent env; independently test every permutation. Do not simply choose one env by last writer.
- \`accounts.ts\`, \`portal.ts\`, \`src/app/api/engine/[...path]/route.ts\`: MR !3 persistent \`rate-limit.ts\` and trusted direct-proxy peer allowlist; MR !5 \`client-ip.ts\` with \`TH_TRUSTED_PROXY_DEPTH\`, and existing in-memory login/portal limiters. Integrate one verified durable limiter and one topology-validated IP resolution model; test direct engine, app proxy, two engine processes, browser with XFF forgery, rotation of forged headers and restart. Preserve port/proxy binary transport and idempotency headers.
- \`portal.ts\`: MR !3 atomically consumes portal code and creates session in a transaction, while MR !5 still contains a pre-CAS clear/read pattern. Preserve !3 CAS; demonstrate simultaneous redemption of same code yields exactly one session.
- \`db.ts\`: !3 uses \`ENGINE_DB_PATH\`/\`ENGINE_PORT\`, !5 \`TH_DB_PATH\`/\`TH_PORT\`. Define canonical environment contract with explicit alias migration and conflict rejection, never silently point a test/maintenance script at live \`data/engine.db\`. Fresh and upgraded DBs must carry ALL new tables and triggers.
- \`auth.ts\` route normalization, \`index.ts\`: keep MR !5 catalogue dynamic \`:id\` route protections, 22-route matrix, public submission handler checks, fail-closed public event predicate AND MR !3's unauthorized \`/api/gate/scans\`/order protections. No \`REQUIRED_ROLE\` shadow.
- \`.gitlab-ci.yml\`: both MR !3 engine negative suite and MR !5 two catalogue verifiers + submission battery must remain; MR !4 OSS jobs added without YAML collision; no test silently deleted to make composite pipeline pass.
- \`src/components/app-shell.tsx\` / staff-gate: preserve !5 submit view and BOH catalogue tab while retaining !3 staff session revalidation and no public BOH navigation.
- \`TH_ENV=public\`, \`NODE_ENV=production\`, provider modes, trusted proxy flags, and feature flags must have an **environment truth table** adopted before code: safe behavior on unset, conflicting, and unknown values (fail closed). Test exact preview/production effective config, not only source grep.
No universal "merge MR !3 then MR !5" instruction is sufficient; the acceptance gate is a merged **composite diff** independently inspected with BOTH test families and domain behavior, while every upstream MR remains unmerged until authorized. The Moderator must choose an approved integration parent and named merge/conflict owner; no parallel specialists editing these files.

### R2.5 Catalogue/verification/commerce identity rights matrix (MANDATORY)
| Actor/evidence | Can discover/submit | Can link submission | Can claim org | Can publish | Can see private CRM | Can view finance | Can initiate/approve payout |
|---|---|---|---|---|---|---|---|
| Anonymous visitor | public browsing + draft with manage key | NO (auth required) | NO | NO | NO | NO | NO |
| Verified-email submitter with manage key | manage only owned reference; resubmit/correct within status rules | YES only with separately authenticated user and purpose-bound proof | request only | NO | NO | NO | NO |
| Authenticated fan | browse, personal purchases, own rights | only owned/key-proven submission | request only | NO | NO | NO | NO |
| CRM contact, researched verified source, or workbook-listed director | public browsing only without additional authority | NO automatic | request only | NO | NO | NO | NO |
| Approved operating-org member (event editor) | authorized draft/edit | own scoped submissions | approved as member | NO unless publish grant | NO unless explicitly staffed | NO unless finance view grant | NO |
| Approved authorized publisher | scoped event actions | own scoped submissions | inherited only from explicit grant | ONLY after publication and market/payment/rights checks | NO generic staff read | NO automatic | NO |
| Catalogue reviewer staff | review/NEEDS_CORRECTION, limited source reads | NO silent ownership | reviewer cannot self-approve privileged claim | NO self-publish | scoped sensitive records, audited | NO automatic | NO |
| Independent catalogue admin | source accept/link + submission verification/approval | not submitter ownership | independently review representative claim under separate policy | approval != on-sale | approved scope | NO automatic | NO |
| Venue/gate volunteer | only assigned event operation | NO | NO | NO | NO | NO | NO |
| Authorized finance viewer/initiator/approver | scoped org reports | NO auto owner | membership already approved | NO from finance role alone | least necessary | scoped finance | purpose-specific + independent second approver |
Every sensitive read/write must authorize object and tenant on server. Response visibility from UI is not security. Distinguish CRM source \`verified\`, submission \`VERIFIED\`, user email verified, representative APPROVED, market licensing, and payout VERIFIED in APIs, DTOs, DB, badges, dashboards and reports.

### R2.6 Source-defined onboarding surfaces and exact reuse decision
- **Public consumer**: \`src/components/fan/{account-view,my-account-view,passes-view}.tsx\`; keep continuity with order/claim/wallet. Add passkeys/profile/security/real recovery; do not recreate these components as an unrelated Next app.
- **Public organizer**: \`?view=submit\` already exists and has five paths, a six-block application, 48-hour email verification, manual tracking, correction/resubmit and bulk upload; **do not rebuild**. Extend with a progressive "Connect submission to My Hive" action and clear split between application state and business authority.
- **Back of House catalogue**: \`src/components/catalogue/{catalogue-workspace,submissions-section,organizations-section,...}.tsx\` already exists. Add representative authority review in a distinct, auditable module/panel without deleting or renaming the existing seven submission review states.
- **Commercial client portal**: \`src/components/clients/portal-view.tsx\` and \`portal.ts\` own invoices, purchases/upgrades and settle requests; add named individuals with scoped roles AFTER explicit link and safeguards, not a second corporate portal.
- **Business data**: Current import consumes \`MASTER_V2\` through existing adapters and separate research store. No new direct OCR-to-commerce pipeline. OCR remains a queue with human review; rights/published dates cannot be inferred.
- **Search/event surfaces**: only \`PUBLISHED\` non-DRILL real events in public queries, no source-observed price pretending to be a ticket offer; no unapproved diaspora event sale.
- **Staff/crew**: event-scoped invitation and gate functions reusing \`field.ts\` and pass snapshot logic, not public admin invitation registration.
- **Finance**: existing clients/payouts/ledger, preserving settlement-only authority and no portal settle-request moving money.
- **Release and operator UAT**: both footer build badge and engine health \`build.sha\` match actual expected build; no stale "main" preview mistaken for reviewed MR. Protected preview and release remains separate Owner GO.

### R2.7 Additional explicit policy decisions introduced by source
OD-11 Submission ownership bridge: personal-account linking is OPTIONAL and never retrospectively automatic. Submitter must authenticate, prove possession of reference+manage key, complete purpose-bound challenge, and explicitly consent. Challenge/replay/restore/unlink design reviewed in HID-03.
OD-12 Security composition: authorize one accepted unified environment and rate-limiting/proxy design before code, with MR !3 and !5 tests. BLOCK other shared-source waves until HID-01 acceptance.
OD-13 Mail sender readiness: local-dev outbox is TEST; SMTP "queued" is NOT "sent"; live email/SMS provider selection and deliverability are separate E2/Owner gates, no implied email success in public.
OD-14 Catalogue approval versus legal authority: \`APPROVED_FOR_PUBLICATION\` is not company officer approval or live inventory. Separate review records and dual-stage approval where warranted.
OD-15 Data and artwork provenance: real workbook must remain private; source-observed prices, logo rights and diaspora research cannot become consumer content or saleable inventory by identity linkage.
OD-16 Existing portal migration: client-scoped legacy session continues behind permission-controlled compatibility until named human memberships and all-client isolation/revocation tested.
OD-17 Composite release: no shared source merged without a reviewer-accepted integration SHA with BOTH negative suites, current project deployment process and explicit Owner merge GO.
All unresolved OD-01–OD-17 remain logged with safe deny-by-default choices; no law/KYB/finance policy guessed from a competitor screenshot.

## 2. Business outcome / success criteria
Build a cohesive account system where:
(a) a fan can discover, create an account, secure/verify a contact, buy/receive/transfer/resell a valid ticket, view/update profile, manage notifications, recover, revoke devices and sign out without returning to generic or dead pages;
(b) a church, promoter, venue, sports club, federation, school or corporate buyer can draft, submit, prove authority, onboard named people and operate only its own events and business records;
(c) an event worker gets invited for a shift, performs strictly scoped functions, can function on authorized offline gear, and loses access on revocation/expiry;
(d) finance officers can prepare/view only the authorized ledger-derived data, with strong step-up and independently approved beneficiary/payout changes, while money still flows exclusively through existing payment/ledger contracts;
(e) ZW/ZA + diaspora scenarios work on low-end Android, phone and desktop, with slow connectivity and non-SMS fallback where permitted.
Maintain R5 Ticketmaster capability floor by clean-room analysis; do not import Ticketmaster code, logos, private data, HTML/CSS or proprietary assets.

Out of scope unless separately approved: generic guest checkout release, fully automated legal identity verification, real bank account onboarding without an approved provider, native store apps, new financial source of truth, live money movement, breaking TrailBase switch, new SSO platform, new organization lookup from scraped private personal data, automatic AI identity decisions. Draft/previews may show planned capabilities explicitly as unavailable, never fake green.

## 3. Product tenets and decisive defaults
D01 Shared identity = one human user ID, not an all-powerful access token; one person may belong to N organizations and have N event-scoped roles.
D02 Public discovery = guest; initial account = verified or pending contact as explicit state; contact verification needed before trusting that contact for delivery/recovery; optional phone, never a universal ZW/ZA/diaspora registration requirement.
D03 Passkey preference with password fallback during migration; WebAuthn challenge origin/RP policy tied to approved HTTPS domain. Do not auto-enroll passkeys without user interaction or promise passkey works on HTTP remote preview.
D04 Person authentication, organization authority, commercial eligibility, and transaction-specific step-up are independent controls. No numeric universal trust score or misleading blanket VERIFIED badge.
D05 Show a user only relevant verification tasks. Fan should not see unfinished tax/organization checks; organizer can draft before approval; finance cannot create/approve money changes offline.
D06 A catalogue researched organization, known email domain, name match, event poster, or organizer submission email challenge NEVER grants representative authority.
D07 The current role rank hierarchy is a compatibility boundary only; final business permissions are explicit org/event/resource/action checks. Never give staff global power merely because staff currently outranks promoter.
D08 Existing accounts, user IDs, order IDs, rights, pass claims, client IDs, event IDs and journal references remain stable. Preserve ledger replay and reconciliation.
D09 All high-risk actions are deny-by-default: missing, ambiguous, expired, revoked, wrong-tenant, wrong-event, wrong-actor, replayed, or insufficiently authenticated -> no mutation.
D10 Marketing consent separate, granular, unbundled and OFF until chosen; transactional notifications remain distinguishable.
D11 No internal or external AI can issue identity decisions, bank approval, pass rights or permission grants.
D12 Any content or visuals representing identity proofs should be fictional/sanitized; public repo never contains real ID, OTP, phone, bank credentials or access tokens.

Open Owner policy gates (do not silently assume): GUEST-01 true guest pay-and-claim vs authenticated checkout, ORG-PROOF-01 accepted ZW/ZA corporate/church/sports legal evidence by counsel, FIN-SEP-01 exact payout approval roles and cool-down, IDP-01 future TrailBase-native vs current engine authority, RECOVERY-01 permitted higher-risk recovery path, RETENTION-01 records/PII retention and erasure holds, SSO-01 enterprise federation threshold. Candidate safe default for all unresolved issues is fail-closed for privileged/financial mutations, preserve existing authenticated checkout behavior, allow safe drafts, and write a decision memo. Never make up law.

## 4. Trust model and concrete gates
Do NOT call these NIST AALs or legal KYC levels; they are TicketHive product states, separately assessed against NIST requirements.

CONTACT: UNSET -> UNVERIFIED -> CHALLENGE_PENDING -> VERIFIED; also CHANGE_PENDING, REVOKED. Verified-at and evidence source required, normalized + uniquely bound with account takeover defense.
AUTHENTICATOR: PASSWORD_LEGACY / PASSKEY_ACTIVE / RECOVERY_PENDING / REVOKED / COMPROMISED. Track method and recent authentication time, not a permanent "strong" bit.
ORGANIZATION CLAIM: NOT_REQUESTED -> DRAFT -> SUBMITTED -> UNDER_REVIEW -> NEEDS_EVIDENCE / APPROVED / REJECTED / WITHDRAWN. The grant becomes active ONLY after independent approval.
MEMBERSHIP: INVITED -> ACCEPTED -> ACTIVE -> SUSPENDED / EXPIRED / REVOKED. Role/tenant/event-scopes evaluated on EVERY privileged request and during offline token issuance.
FINANCIAL ELIGIBILITY: NOT_STARTED -> PENDING_PROVIDER_OR_MANUAL_REVIEW -> VERIFIED / FAILED / EXPIRED / REVOKED. Provider/approval evidence stored as minimal references; not every fan needs it.
STEP-UP: purpose-specific challenge bound to actor, session, organization, resource, specific action/request hash and expiry; consume atomically; no cross-resource replay; no raw proof in URLs/logs.

Authorization requirements (proposed defaults):
- Browse: guest.
- Favorite/watchlist: authenticated personal user. For contact-alert delivery: confirmed deliverable channel + opt-in.
- Standard checkout: existing authenticated purchase flow until GUEST-01 approval; no invented guest ownership.
- View own tickets: authenticated holder ownership or existing authorized claim contract; never rely on user-selected order ID.
- Transfer: current-owner check, valid right, transfer-enabled policy, fraud/cooldown decision, fresh auth for risk triggers.
- Sell: ownership + event resale policy + payout verification only before actual proceeds withdrawal as applicable.
- Organizer draft: authenticated person + explicit draft scope; no automatic publish.
- Organizer publish/onsale: approved organization, representative membership, event permission, verified business/payout readiness as required by policy.
- Gate worker: active invitation/membership, event scope, device/shift policy; never admin.
- Finance view: resource-scoped membership; finance propose: privileged step-up; finance approve: different independent approver + step-up; external execution remains existing payment adapter and verified ledger flow.
- Platform admin: explicitly provisioned, phishing-resistant auth, session revalidation, immutable admin/security audit. Never public self-registration.

Always show precise reason and next action to user without exposing protected organization existence, identifiers, contact addresses or security hints to an untrusted caller. Distinguish 401 no/expired login, 403 authenticated insufficient authority, 404 non-disclosive foreign resource, 409 conflict/replay/state, 422 invalid form, 429 throttled retry.

## 5. Exact stakeholder journeys — positive, refusal, recovery, offline
### J-FAN: fan and diaspora purchaser
F0 guest browses / events / artists; no auth request and no hidden static demo credential requirement.
F1 sign-in/register entry from header, checkout, claim link or My Hive; preserve post-auth return intent via validated same-origin nonce, NEVER raw arbitrary open redirect.
F2 email/password or passkey authentication; registration creates unchanged-or-new users.id and contact UNVERIFIED; verification challenge goes through server outbox/transport; no raw code in API response; challenge expiry, attempt cap and single use.
F3 optional phone with E.164 country picker (ZW +263, ZA +27, diaspora +others), SMS provider later if approved; do not make phone mandatory or format all addresses as US ZIP.
F4 optional recovery method/passkey enrollment and notification preferences; genuine consent, no auto-opt-in.
F5 checkout resumes existing event/hold/price; if hold expired, show honest repricing/reselect, never resurrect an expired seat.
F6 on confirmed pay/issue, My Hive shows ticket under existing admission-right ownership; transfer/resale/wallet reuse existing domain APIs; no fraudulent "issued" before capture.
F7 profile edit (preferred name, contact changes with verify old/new policy, location, preferences, devices), sign-out revoke server side, all-devices revoke.
F8 recovery: second passkey/authenticator or pre-enrolled recovery; if every factor lost, gated evidence review, no immediate transfer or payout change; a phone loss cannot create duplicate ticket.
F9 low bandwidth: server-render essential content, saved draft state with timeout/idempotency, lightweight account and ticket pages, optional images, skeletons, no mandatory AI; offline display only inside established credential validity, not stale static QR screenshots.
Negative: unknown login generic, verify challenge replay, change-email takeover, transfer foreign right, code theft, expired checkout hold, old device after revoke, duplicate submit, cross-account favorites, no accepted marketing consent.

### J-ORG: promoter, church, federation, sports club, venue, school
O0 authenticate as personal user; organization search returns PUBLIC safe catalogue data only.
O1 select existing record or apply for new entity; MR !5 source/CRM is research/ingestion, not identity; do not auto-clone duplicates or auto-approve from verified email.
O2 draft event/submission using existing submission lifecycle: DRAFT -> SUBMITTED -> UNDER_REVIEW etc; save/resume and file provenance; do not publish from submission state alone.
O3 claim authority with representative relationship evidence; privacy-reviewed private evidence store (NOT existing public form attachment by default) and manual/admin review; approval independently attributed and audited. No ID uploads before legal/retention gate.
O4 establish canonical operating organization linkage to current clients/CRM, with stable original IDs, explicit reviewed mapping and anti-impersonation.
O5 invite distinct named people by unique, expiring, one-use invitation bound to intended person and exact org/event permissions. Recheck on acceptance and revoke/expire server-side.
O6 grant least privileges: organizer_owner, event_editor, marketing, ticketing_operator, gate_supervisor, finance_viewer, finance_initiator, finance_approver; effective permission = grant AND scope AND org state AND event state AND operation-specific guard.
O7 event publishing requires verified organization, appropriate event authority, existing inventory/pricing/gate checks and approval; no direct catalog-to-commerce write bypass.
O8 organization recovery: existing second independent admin reassigns within policy; none -> manual governed recovery, no "email domain matches" auto-restoration.
O9 slow network: draft local autosave / server synchronization with etag/revision + conflict resolution; no offline publish/permission grants.
Negative: user claiming someone else's church, same-name org, research contact becoming owner, forged authorization doc, unauthorized co-admin, cross-tenant invoice, stale invitation, concurrent role removal, publication while pending.

### J-CREW: staff, volunteers and door personnel
C0 organizer with appropriate authority creates named invite with event/site/gate/shift/device/time scope; TTL and revoke.
C1 worker signs in personally (existing or new user) and accepts one-use invitation; cannot elevate to staff/admin hierarchy.
C2 UI shows event/shift/lane and permissions, privacy-minimized attendee scan outputs; source of authorizing assignment shown.
C3 approved scanner device receives signed offline snapshot/manifest only after server verifies worker, event and device; duration and revocation policies exist in platform/edge + engine field.
C4 online scan uses existing gate scan checks; offline scan uses existing signed snapshot and local replay log, never invents rights; return explicit accept/reject/pending-sync.
C5 supervisor closeout -> signed batch sync + collision/duplicate resolution and audit; revoke expired shift. Failing sync does not misrepresent final attendance.
C6 lost device: supervisor revokes assignment, issues fresh scoped device session, records incident; other staff not permitted to impersonate user.
C7 connectivity outage: pre-provisioned device only, signed TTL, limit data at rest, deny after expiry; no offline privilege changes, resale, new issues or settlement.
Negative: expired invite, another event's manifest, device clone, replayed scan, lost phone, wrong shift, disconnected beyond TTL, revoked volunteer after reconnect.

### J-FIN: corporate finance and operations
M0 user identity + independent proof of authorized org membership before finance grant, with passkey/strong sign-in and reauth.
M1 finance viewer sees exact org/event scope, ledger-derived statements and invoice states; only legal/compliant data.
M2 finance initiator proposes change with purpose-specific fresh step-up; immutable proposal holds old/new beneficiary fingerprint, reason, supporting review reference, actor, org, timestamp; not a money event.
M3 independent finance approver (different human, never same user even multiple roles) inspects evidence, reauth, accepts/rejects before expiry; missing/replayed/cross-org approvals denied.
M4 beneficiary payout data checked by approved bank/PSP process, not fake 2-deposit sandbox verification; no live provider until E2 authorization.
M5 execute only via current authorized payout/settlement core with verified-provider callbacks, idempotency, double-entry and three-way reconciliation; never by changing My Hive preferences.
M6 compromised device, lost authenticator or revoked membership: immediately suspend affected privileged sessions/challenges; sensitive authority restoration via independent review; controlled exception escalation documented.
M7 slow/offline: read previously authorized appropriately cached redacted reports only as policy allows; no offline payout, bank changes, approve, refund, reconciliation finalization or privilege changes.
Negative: same actor proposes/approves, approval replay, stale role, wrong org, stale step-up, unsigned webhook, payout without verified beneficiary, unauthorized bank-reference attestation, portal-settle request executing settlement.

## 6. Account and workspace information architecture (PROPOSED)
Public site remains consumer-first; staff/BOH must not reappear in public navigation. Auth entry is accessible but does not expose internal tools.
- Auth: Welcome/sign-in, email entry, password entry, passkey start, create account, email verify, optional phone add/verify, completion, recovery choice, expired/used challenge, security check, signed-out confirmation.
- My Hive: overview (next event/tickets), My Tickets (upcoming/past/transfer/resale), Profile (editable name/contact/localization), Sign-in & Security (passkeys, password, sessions/devices, all-device sign-out, recovery), Verification Centre (per-action and meaningful only), Billing/Receipts, Saved artists/teams/events, Alerts/consents, Accessibility, Connected services, Organizations, Privacy/Support.
- Organization entry: choose/apply/claim; review progress, authority evidence, invited team members, event drafts, event approval/publish readiness, venue configuration, access matrix, organization profile and billing.
- Crew: shift overview, gate mode with scan statuses, device trust and sync, incident escalation, shift closed, expired assignment.
- Finance: read-only balance/statement and reconciliation status, payout-readiness, change proposals, approval queue, transaction-bound step-up, ledger-linked receipt/audit.
- Corporate portal: keep brand and existing invoices/orders; add named human identity/member access behind feature flag, preserve existing client-scoped session during migration.
- Mobile screen widths 320, 360, 375, 390, 768; desktop 1280, 1920; keyboard/voiceover and WCAG 2.2 AA; no arbitrary third-party hero assets.
- Visual language: reuse current th-* design tokens and src/app/globals.css; warm ink/gold on consumer, precise neutral surface for BOH; same recognizable brand, no copied Ticketmaster HTML/CSS/graphics; avoid generic SaaS sidebars, decorative honeycomb overload, dead settings.
- Every screen must define: load/empty/error/401/403/409/429/offline/retry/success/recovery state, page title, focus management, cancel/back, progress, screen-reader message and behavior after refresh.
- Account switching must surface active organization name/role; authorization always server-side; UI nav is an aid, never the guard.
- No universal "verified" medal; display Contact verified, Representative approved, Payout eligible, Step-up needed separately.

## 7. Proposed canonical data contract (additive; NOT deployed schema)
Prefer current engine SQLite operational data for initial changes; align future TrailBase under Rule R3. Do not mutate PostgreSQL ledger schema as a shortcut.
Tables or equivalent versioned structures, final naming subject to documented migration review:
1. identity_contacts(id,user_id,type,normalized_value,value_hash,masked_value,status,verified_at,created_at,updated_at,revoked_at); uniqueness semantics, change-history and email-login continuity explicit.
2. identity_challenges(id,user_id,contact_id,purpose,token_hash,expires_at,attempts,max_attempts,consumed_at,created_at,destination_hash,rate_bucket); hashed one-time token, atomic consume, single active policy; never return raw secret in JSON.
3. identity_authenticators(id,user_id,credential_id UNIQUE,public_key,sign_count,transports_json,backed_up,device_type,nickname,created_at,last_used_at,revoked_at); strict credential ownership and counter risk handling.
4. identity_webauthn_challenges(id,user_id_or_flow_hash,operation,challenge_hash,origin,rp_id,expires_at,consumed_at); server-side replay-proof challenge storage.
5. Extend sessions additively (or introduce purpose-bound session records) to track user_id, auth_time, method, last_seen_at, revoked_at/reason, bound device label, rotation/version, client type; preserve old token_hash / expires_at reads in compatibility window.
6. identity_recovery_methods + identity_recovery_events: recovery-method enrollment/revocation, recovery case status and sealed evidence references; no permanent plaintext backup codes.
7. identity_consents(id,user_id,purpose,channel,version,affirmative_action_at,revoked_at,source,market) with precise marketing vs transactional semantics.
8. identity_security_audit append-only id/actor/subject/action/context/outcome/time/request correlation; strict PII minimization and redaction, NOT a financial ledger.
9. operating_organizations(id,legal_name,display_name,market,kind,status,created_at,updated_at); explicit operating entity distinct from CRM observation.
10. organization_source_links(org_id,source_system,source_id,reviewer_id,evidence_ref,linked_at): reference catalog/clients; no implicit name/email match, no rewrite of historical source IDs.
11. organization_claims(id,org_id,applicant_user_id,status,evidence_ref,reviewer_id,reviewed_at,decision_reason,created_at) with immutable review events.
12. organization_memberships(id,org_id,user_id,status,starts_at,expires_at,granted_by,revoked_at,version) and scoped organization_grants(id,membership_id,permission,event_id nullable,scope_json,expires_at).
13. organization_invitations(id,org_id,intended_contact_hash,token_hash,role_grants_json,scope,expires_at,accepted_by,consumed_at,revoked_at) with one-use CAS.
14. staff_shift_assignments(id,org_id,event_id,user_id,gate_ids,device_binding_id,start,end,state,revision); reconcile with existing field_devices, never duplicate pass source.
15. finance_action_requests(id,org_id,action,target_fingerprint,requested_by,approved_by,status,expires_at,evidence_ref,version,idempotency_key) plus finance_action_approvals linked to server-side action-bound step-up.
16. action_stepups(id,session_id,user_id,org_id,action,resource_id,request_hash,auth_method,auth_time,expires_at,consumed_at) with atomic consume.
17. optional device_session registry to enable secure sign-out-other-devices, but never an independent identity authority.

Schema acceptance: forward-only additive migration with explicit down/restore plan, FKs/indexes/uniqueness, stable IDs, never log secrets, security transaction CAS, fresh DB+upgrade DB proof, cross-instance tests, multi-tenant isolation, no data loss; private columns never show in catalog/demo/API or public GitLab; unchanged ledger postings and event conservation.

## 8. Candidate API contract (design interfaces; DO NOT CLAIM ALREADY IMPLEMENTED)
Preserve existing routes POST /api/auth/register|login|logout and GET /api/auth/whoami during adapter migration. Introduce namespaced /api/identity/v1 only if route and identity-authority audit finds no collision, with versioned DTOs and OpenAPI/typed shared contracts:
POST /contacts/email/challenge -> 202 generic, rate-limited, server delivery; POST /contacts/email/confirm -> 200 verified / 409 consumed / 410 expired / 429 attempts.
POST /contacts/phone/challenge and confirm -> only when provider configured or explicit local test mode; disable without pretending send.
POST /passkeys/registration/options, /passkeys/registration/verify, /passkeys/authentication/options, /passkeys/authentication/verify -> server challenge/origin/RP/credential ownership/counter replay checks.
GET /me -> viewer identity, safe contacts (masked), memberships (authorized only), security status, no tokens; PATCH /me/profile -> allowlist; POST /me/email/change/start and finish -> old/new proof and risk control; password change/reset request/complete.
GET /me/sessions, DELETE /me/sessions/:id and POST /me/sessions/revoke-all -> server revocation, session-consistency tests.
POST /recovery/start, /recovery/complete, /recovery/review-case -> robust anti-enumeration, strict evidence and officer workflow; restricted release state.
GET /organizations/mine and POST /organizations/claims, GET /organizations/claims/:id, POST /organizations/claims/:id/submit -> no auto-approve; privileged review/decision endpoints isolated.
POST /organizations/:orgId/invitations, POST /invitations/accept, PATCH/DELETE /organizations/:orgId/members/:id -> server permission and CAS, one-use, self-demotion policy.
GET /organizations/:orgId/effective-access?event_id= -> caller's own scopes only, no client-side trust; each privileged mutation checks those scopes again.
POST /finance/requests, POST /finance/requests/:id/stepup, POST /finance/requests/:id/approve|reject -> idempotent, distinct actor, evidence; actual financial effects via existing admin payout/clients/ledger routes, never an alternate engine.
Staff shift create/assign/revoke/read APIs through existing /api/field and gate domains where possible, with scopes and device policy.
Each endpoint must document method/path, input schemas, positive response, 400/401/403/404/409/410/422/429 semantics, idempotency key, auth requirement, tenant scope, audit, retry behavior, rate limits, CSRF, cache-control, data minimization, and compatibility. Approve exact route catalog before coding.

## 9. Session, security and abuse contract
- Move browser user session toward secure server-managed same-origin BFF/cookie boundary: __Host- prefixed if eligible, Secure, HttpOnly, SameSite=Lax or Strict per measured flow, Path=/, server opaque session and server revocation. No bearer in browser JS when migrated. Check HTTPS/RP ID/subdomains. Do not expose cookie or raw token through endpoint DTOs, SSR or service worker.
- Protect state-changing requests from CSRF with Origin/Referer validation and explicit anti-CSRF policy; consider same-site cross-subdomain, double-submit or synchronizer token as documented. POST not GET for mutations. Cookie rotation at privilege changes, session fixation prevention, logout ALL surfaces, cross-tab coherence.
- Existing API clients/channels/partner keys retain appropriately scoped bearer/API-key authentication. Do NOT disable them by a browser-only cookie rewrite.
- Each session validates user ACTIVE, org membership current, grant revision, scope, event, auth strength and action step-up at the server. UI gating insufficient.
- Challenge TTL/attempt limits and per-contact/account/IP buckets shared DB or approved persistent limiter, no blindly trusted X-Forwarded-For; honor MR !3 accepted fixes. Avoid username/email enumeration, timing leaks and raw secret logging.
- Account lifecycle: ACTIVE, RECOVERY_LIMITED, SUSPENDED, CLOSED_PENDING, CLOSED, with explicit impact on sessions, transfer, recovery, payouts and financial retention. "Delete account" is governed request, not destructive deletion of financial/event evidence.
- Two independent approvals for specified finance changes; no same human in two roles as sole approver; step-up bound to exact request hash, session, action, org and expiry.
- Token theft, SIM swap, lost device, spoofed organization claimant, malicious invoice portal user, session fixation, XSS/localStorage leakage, CSRF, brute force, offline replay, stale organization grant, concurrent invitation acceptance, OAuth account linking confusion, proxy IP forgery, compromised email, and prompt injection are mandatory threat cases.
- No OTP or SMS is categorically phishing-resistant; use WebAuthn as preferred option and policy risk assessment. Passkey setup/recovery never relies solely on a bearer present in a compromised session.
- Avoid PII in telemetry, URL query strings, browser storage, GitLab artifacts or QR screenshots.

## 10. Infrastructure and integration choices
Use existing MR !2 register and MR !4 E0/E1. Prioritize audited SimpleWebAuthn (server/client, version/license/pinned dependencies), Mailpit fixture sink, approved transactional email adapter, server-side feature flags and existing login/engine. Do not install new IdP until documented comparison proves need and maps user/token/claims/migration, security/licensing/operational cost.
Existing React/Next, Tailwind design tokens, shadcn/Radix, Bun engine, SQL, Rust authority and PWA remain. No unapproved Supabase/Firebase/Auth0/Clerk/Keycloak/NextAuth dual authority by default; next-auth dependency presence alone is not an implementation.
TrailBase: later driver migration ONLY after authenticated runtime proof, canonical policy equivalence, user/session migration audit, SQLite backup/restore and ledger separation. Never conflate configured PostgreSQL/TrailBase with live operational infrastructure.
Email, SMS, WhatsApp, identity proofing providers and PSP sandboxes each need test-only credentials, provider mode MOCK/SANDBOX/DISABLED, documented cost and no real personal data or external sending without Owner approval. Existing MR !5 submitter mailer has a useful transport pattern but submission contact proof must not be rebranded as personal identity or org KYC.
OSS acceptance: official upstream, pinned version/digest, SPDX/licence and model-weights obligations, SBOM/CVE, commercial suitability, minimal CPU/RAM, rollback, mock tests, egress and no new hidden service.

## 11. REVISION 2 work packages, dependency graph and exact acceptance gates (SUPERSEDES the old ten-package model)
**Proposed denominator: FOURTEEN packages HID-00 through HID-13. No accepted N/M until Owner ratifies denominator.** Owner-approved direction does not equal Owner BUILD GO. Independent security, authorized merge, protected preview, production migration and live rails remain separate decisions.

| ID | Package, sources / dependency | Bounded output | Gate (independent acceptance) |
|---|---|---|---|
| HID-00 | Latest source custody and composite risk audit, all MRs, read-only | Exact main/MR SHA/CI graph, overlap conflict table, source-to-capability inventory, 17 decision owners, existing fixture/runbook map, seven-stage submission truth map | Date-stamped evidence and accepted safe integration strategy; source writes HELD |
| HID-01 | Security composition and CI baseline, after Owner picks integration branch/parent | Compose !3 demo/CAS/rate/owner gates + !5 dynamic RBAC/publication/proxy/verified mail + !4 E0; one canonical DB/env policy, all CI jobs | Two-process adversarial test, all original CI+test batteries, no weakened security; only Owner-approved merge |
| HID-02 | Human identity/contact/session foundation, after HID-01 | Stable users.id, email verify, optional phone, WebAuthn, recovery/consents/session BFF; additive schema and cookie CSRF boundary | Unknown/expired/replayed challenges, complete signout and no browser token leak; legacy fan/portal paths intact |
| HID-03 | **NEW** anonymous submission → My Hive secure account bridge, after HID-02 and !5 ancestry | Purpose-bound explicit proof of manage key and authenticated user; atomic link/unlink, no auto membership; legacy cross-device manual key still works | N67–N76; current five submission flows, correction, resend and audit unchanged |
| HID-04 | Canonical operating organization, representative authority and membership, after HID-03 | Reviewed CRM→operating org→clients/events explicit links; separate approval, invitations/grants, safe claims and recovery | Anti-impersonation, cross-client/tenant/event access and source immutability |
| HID-05 | Consumer My Hive complete product, after HID-02/03 | Tickets, profile, security, recovery, preferences, consent, sessions, optional linked submissions; checkout continuation | End-to-end existing order/claim/transfer/resale/wallet invariant and accessible UAT |
| HID-06 | **NEW** business application/Box Office readiness bridge, after HID-04 | Preserve all five public paths, bulk templates/corrections, reviewer panels; add verified human authority and separate publish readiness | N77–N95 plus existing R2 36/36, MASTER_V2 67/67, submissions 50/50; no research sales |
| HID-07 | Corporate partner/named-user portal migration, after HID-04, HID-01 portal CAS | Branded client portal preserved, named members, safe invite/scope, purchase/upgrade/invoice/settle request | Cross-client 404, portal on admin denied, old code single use, no settle execution |
| HID-08 | Crew and gate assignments, after HID-04 | Authorized event/shift invites and devices through existing field/pass snapshot | Offline signed TTL, revocation, no global staff elevation, replay/refund |
| HID-09 | Finance authorization, after HID-04 and accepted !3 order controls | Independently approved request/step-up, beneficiary qualification, existing payout/ledger only | Two distinct humans, no payment writes on denial, three-way reconciliation |
| HID-10 | Unified interaction/design across public/organization/crew/finance, after stable API contracts | Shared design tokens, responsive/workspace switch, verification states, no dead forms | Browser UAT all viewports, WCAG 2.2 AA, no loss of public submit/BOH tabs |
| HID-11 | Low-data/offline and real recovery hardening, after HID-05/06/07/08/09 | Resumable drafts and reviews, low-end Android, recovery for fan/org/crew/finance, offline policy | Disconnect/retry duplicate=0, pass validity policy, no offline money |
| HID-12 | Data migration/old-client compatibility + operational cutover, after HID-01..11 | Backups, one-time guarded backfills, stable foreign refs, old anon manage key compatibility, exact release rollback | N65–N66/N97–N100 + all pre-existing product/financial tests, restored counts/hash |
| HID-13 | Protected preview and release readiness; after HID-12 | SHA-stamped preview, full security/license/privacy review, separate Owner policies and regulated provider checks | Actual reviewed build in both badge/health, independent ACCEPT, Owner release GO separate |

**Owner/stage control:** Every wave MUST return exact SHA + Draft MR and a single ACCEPT/REMEDIATE/BLOCK from independent reviewer; in particular HID-00 is READ-ONLY, HID-01 shared-source edits require explicit GO. Do not parallelize auth.ts, db.ts, index.ts, portal.ts, app-shell.tsx, .gitlab-ci.yml or proxy updates across independent agents. UI-only contracts may parallelize after approved API DTOs.
**Dependency-safe order:** HID-00→HID-01→HID-02→HID-03→HID-04 (and HID-05 after HID-03); then HID-06/07/08/09 with non-overlap gates; HID-10→11→12→13. Finance and gate backend must each get independent domain reviewer. The moderator updates the working dependency DAG after each exact-head review.

**HID-00 first receipt:** a 15-column current-source inventory (feature, main source, MR source, status, auth mechanism, object ID, owner, data location, existing API, exact route guard, CI, threat, gap, consent/recovery, proposed change, required approval), plus matrix of !3 vs !4 vs !5 collisions and an executable test-first acceptance plan. Do not write new product code during HID-00.
**HID-01 preconditions:** Explicit approval of integration parent, named engineer who owns shared files, reviewer, fixture DB, target env policies, and a frozen no-money/no-public deployment scope.
**HID-03 bridge contract:** New link may be user-visible after optional sign-in, but starting a submission stays anonymous; linking is reversible with audit, CAS and multi-device test. Do not auto-merge multiple submissions by email; retain independent reviewer history and raw workbook provenance. Do not change submission email verification status as a side effect of Hive Identity verified email.
**HID-06 publication contract:** \`APPROVED_FOR_PUBLICATION\` is a review decision only. Separate organizer representation approval + event ownership + authorized event creation + populated real inventory + market/rights/payment gates + explicit \`PUBLISHED\` status required. \`PUBLIC_EVENT_SQL\` must remain fail closed through restart and migration.
**HID-12 migration contract:** No direct import from catalogue into commerce or user identity; data-link mapping must be reviewed and rollback-safe, references unchanged, original audit immutable, strict no auto-join by strings.
**HID-13 signed-off gate:** The existing release workflow is binding; do not claim the old z.ai workspace URL represents current branch. Identify SHA via web footer and engine \`/api/health\`, reconcile build artifact and GitLab pipeline, protect preview and record release authority. No production approval implicit.
**Delivery status:** NOT_BASELINED until Owner ratifies this 14-package denominator. No code agent assigned/started by writing this doc.


## 12. Negative test register — no waiver without recorded Owner/security exception
N01 unknown email vs bad password indistinguishable; N02 failed challenge throttled; N03 expired challenge; N04 reused challenge; N05 cross-user challenge; N06 credential-id duplicate; N07 WebAuthn wrong RP; N08 wrong origin; N09 invalid signature; N10 sign counter anomaly; N11 passkey from revoked user; N12 reset link replay; N13 contact change from stolen session; N14 all-sessions revoke works cross-device; N15 CSRF against state change; N16 cookie attributes and fixation; N17 injected return_to external URL; N18 old bearer after cutover beyond approved coexistence; N19 demo-admin blocked in public; N20 forged XFF cannot evade throttling.
N21 foreign ticket/order read denied without data leak; N22 claim replay refused; N23 transfer while LISTED fails; N24 unpaid/expired hold not revived; N25 claim wrong phone with phone binding; N26 unauthorized private favorite/alert; N27 clickjacking/insecure cross-origin state changes.
N28 researched org auto-claim denied; N29 public submission email verification not org authority; N30 forged authority evidence denied; N31 pending claim cannot publish; N32 wrong tenant membership denied; N33 wrong event scope denied; N34 expired invitation; N35 invitation reused concurrently in two processes; N36 revoked membership with old session; N37 org suspended; N38 same person acting as two approvers denied; N39 arbitrary client portal bearer on staff route denied; N40 corporate cross-client order read 404.
N41 volunteer revoked shift; N42 offline scanner stale/expired manifest; N43 replayed admission; N44 signed sync collision; N45 wrong venue/gate lane; N46 lost device; N47 volunteer escalates staff role; N48 offline event publish forbidden.
N49 finance propose/self-approve denied; N50 expired/replayed step-up; N51 cross-org action fingerprint denied; N52 missing beneficiary validation; N53 no ledger delta on rejected action; N54 forged PSP callback; N55 duplicate webhook idempotent; N56 portal settle REQUEST not settlement.
N57 recovery all factors lost, no silent privileged reinstatement; N58 disconnected form reconnect duplicates none; N59 broken 2G path doesn't lose confirmed server draft; N60 full offline finance mutate fails closed; N61 dark/light/a11y auth surfaces; N62 logout API failure clears browser but locks authorized server state on next validation; N63 time drift/expiry boundary; N64 privacy scrub logs and exports; N65 legacy accounts preserve ticket ownership; N66 migration rollback restores counts/IDs and no role expansion.
Each negative case must have executable script/test reference, expected status and invariant; report PASS/FAIL/BLOCKED, never mark merely covered by UI.


### REVISION 2 catalogue/submit/source-composition requirements N67–N100
N67 anonymous submission with valid manage token can still manage status after identity feature enabled; N68 user without account preserves correction/resubmit; N69 link requires authenticated user AND reference+manage secret AND fresh server proof; N70 matching verified email alone never links; N71 consumed link challenge replay refused; N72 two users concurrently attempting link: one winner, no privilege leak; N73 successfully linked submission does not confer organization membership; N74 linking does not mutate submission review state, provenance or reviewer; N75 unlink/recovery does not delete valid submission or original audit; N76 public recommendation/partner inquiry cannot create business rights.
N77 catalogue \`verified\` or \`VERIFIED_FACT\` not representative proof; N78 client portal code alone not human organization membership; N79 staff review and admin publish approval remain separate from org claim approval; N80 RESEARCH_ONLY diaspora venue cannot be made live by user profile flag; N81 APPROVED_FOR_PUBLICATION submission remains absent from \`/api/events\` until separate authorized commerce write; N82 newly unclassified \`events.publication_status=NULL\` still invisible after restart; N83 STAGED and UNPUBLISHED absent from public search/detail/checkout; N84 DRILL event not in public search while sanctioned drills remain internal; N85 SOURCE_OBSERVED pricing never sold as real tier; N86 rights-restricted media/illustrative demo not presented as official listing.
N87 identical workbook snapshot import idempotent and \`events\` unchanged; N88 same-name organization alias never silently merged; N89 cross-sheet wrong references/duplicate event identities block submission, not just show warnings; N90 no post-review spreadsheet mutation; N91 NEEDS_CORRECTION restores server source and allows corrected resubmit; N92 unauthorized attachment download denied, integrity type checked; N93 mail mode disabled returns explicit unavailable/no pretend sent; N94 verification token absent from all API response shapes and normal logs including resend; N95 proxy+engine spoofed XFF cannot mint fresh rate buckets across processes.
N96 MR !3 single-use corporate portal code CAS persists after !5; N97 MR !3 order-ownership wall persists after !5; N98 combined MR !3/!4/!5 schema migrations idempotent on fresh and upgraded fixture DBs, tests never access live DB through env alias drift; N99 public/production runtime with ANY contradictory demo/proxy env denies demo and privileged actions; N100 \`build.sha\` disagreement between footer, engine health and verified source blocks protected UAT/release.
These 34 source-specific negatives are ADDED to original N01–N66, yielding **100 proposed individually executable scenarios**, not 100 completed tests. Each must have explicit expected status/invariant and actual evidence. Preserve existing MR !3 engine 98-test battery, MR !5 36/36 and 67/67 verifiers and 50-assertion battery, and MR !4 OSS checks: do not count suites as one another or claim they all passed on composite code until physically rerun. Tests must run on disposable database/port/mail outbox fixtures, with no live SMTP, SMS, PSP or money.

## 13. Test/quality and evidence protocol
At baseline execute lint, typecheck, Next build, Bun engine tests, Rust fmt/clippy/tests where toolchain available, migration tests, security and ledger batteries, GitLab CI and browser smoke; if tooling unavailable mark BLOCKED rather than fabricate green.
Every phase must include unit, API integration (real engine on disposable fixture DB), cross-process transactions, unauthorized/tenant adversarial tests, replay/concurrency/expiry/time travel, contract tests, E2 mock mail, accessibility, performance and reconnect.
Browser matrix: Chromium/WebKit/Firefox when runners available; widths 320/360/375/390/768/1280/1920; keyboard (focus/Enter/Escape) and mobile screen-reader; slow 3G/2G and offline using controlled service worker/network harness; physical low-end Android and iPhone E3 when Owner supplies devices.
Financial invariants after every mutation relevant to commerce: inventory seat conservation true, issued rights==paid-eligible order qty, ledger balanced, refunds revoke rights, captured payments reconciled three-way, foreign resource mutation zero delta, explicit idempotency keys stable.
File dated public-redacted reports in platform/ops/reports/ with exact baseline/candidate SHA, commands, environment, fixture-only counts, screenshots (redacted), CI/job URLs, defects/severity, all exceptions, reviewer decision. Update acceptance/progress/decision/handoff registers and Track A evidence ticker as existing product contracts require. No percentage until ratified baseline; then accepted N/M only. Reviewers should run tests independently and read code; no agent can self-ACCEPT its own code.

## 14. Rollback and deployment boundary
Feature flags off by default per journey, with measured reversible cutover; verify additive migrations against fresh and upgraded DB, record before/after counts, hashes, backup restore check. Rollback must not delete business/identity audit or revert issued rights. If auth integration is unhealthy, fail closed for privilege changes and financial operations, preserve safe read paths under policy; do not "fail open" to demo tokens. Always produce restore/incident/runbook, session revocation instructions, fallback communication, and evidence of compatibility before deprecating old system.
No merges, main push, public or production deploy, DNS edits, signing keys, real customer OTP, real KYC data, bank changes, paid provider, real money or automated approvals from plan approval alone. Even when tests PASS, Owner authorizes separately.

## 15. Open decisions and source-change control register
Owner product decisions outstanding:
OD-01 authenticated purchase vs true guest checkout/claim; default current authenticated flow.
OD-02 high-risk financial approvals, dual-control policy, independence, cool-down; default no new live finance capabilities.
OD-03 permissible ZW/ZA identity/organization proof + evidence retention and counsel-approved provider; default human-reviewed demo only, no personal ID collected.
OD-04 recovery when all factors lost, payout freeze window and operator rights; default manual review and restricted access.
OD-05 canonical org vs CRM client mapping, duplicate conflict resolution; default manual reviewed explicit link only.
OD-06 TrailBase auth timeline versus existing engine; default current engine, no parallel authority.
OD-07 SMS/mail providers, country coverage, fees; default Mailpit/mock and no real send.
OD-08 final visual signoff, account shell and workspace mode. Current proposal is exploratory; browser proof required.
OD-09 production cookie domain/RP ID/HTTPS, dedicated subdomains vs one origin; default same-origin planning, E3 must use approved HTTPS.
OD-10 organization memberships, financial approval role matrix approval by Owner/security.
Each decision must have explicit Owner answer/approval ID, date, impacted packages, alternative, consequence and tests. Ambiguity = stop affected operation; do not manufacture a default that expands privileges.

Change-control requirement: new integration/tool or cross-programme change is a mini-RFC mapping to existing architecture, licence/cost, threat/data flow, rollback and owner approval. Read the latest GitLab repo/MRs before each assignment. If SHA changed: CUSTODY_DRIFT, reconcile then reissue bounded task.

## 16. External standards and references (design inputs, not asserted certification)
- W3C Web Authentication Level 3 Recommendation, 2026-08-25: https://www.w3.org/TR/2026/REC-webauthn-3-20260825/
- NIST SP 800-63B-4, authentication/recovery/assurance: https://pages.nist.gov/800-63-4/sp800-63b.html
- OWASP Session Management: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Forgot Password: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
- OWASP Multifactor: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
- TrailBase Auth/Endpoints for later seam evaluation, NOT installed-state proof: https://trailbase.io/documentation/auth/ ; https://trailbase.io/documentation/apis_overview/
- TicketHive own RULES R1–R7 and repo REA teardown are controlling local product standards. Where standards conflict with current behavior, file a risk and migration proposal rather than silently overriding repo/Owner authority.

## 17. Required implementer deliverable template and handoff
For each bounded work package return:
1. Package ID/Owner-approved scope, original goal and stage; exact starting main+MR refs, starting commit and candidate full 40-char SHA; branch and Draft MR URL.
2. Verified source file inventory and accepted parent, changed file manifest/stat, prohibited paths unchanged, migrations and backup/rollback.
3. Detailed implementation with API and data schema diff, trust/permission matrix delta, authored UX states and screenshots.
4. Automated test IDs, command/output, CI links, negative tests, multi-process and real DB fixtures, mobile/low-bandwidth UAT evidence.
5. Threat/privacy/licence and costs, actual tool/provider status MOCK/SANDBOX/DISABLED, no secrets.
6. Regressions: ledger/inventory/pass/portal/channel and existing security suite; exact invariant readbacks.
7. Reviewer sign-off: ACCEPT / REMEDIATE / BLOCK on exact SHA by different agent; rejected cases itemized.
8. Source/agent/progress/risk/decision/handoff register update; NOT_BASELINED until Owner approves denominator.
9. One safe next dependent task and explicit withheld authorities.
10. No silent claim of shipped/production/real SMS/banking/verification.

**Revision 2 binding precedence:** §R2.1–R2.7 and the replacement §11/§12 govern any earlier v1 phrasing. Any unresolved contradiction = HOLD affected code task and file an Owner decision, not silent guessing.

**Final binding principle:** Ticketmaster's observed onboarding is the minimum comprehensible journey. TicketHive's differentiator is an inclusive, progressive, risk-proportionate identity and named-authority system built on existing engine/REA contracts. User experience MUST correspond to working behavior, and any permission or money change MUST be independently proven before release.
