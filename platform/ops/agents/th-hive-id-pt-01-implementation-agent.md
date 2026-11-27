# 11-11 TECH — TICKETHIVE / HIVE IDENTITY + PROGRESSIVE TRUST
## TH-HIVE-ID-PT-01-LR01-R2 — SOURCE-CONVERGED IMPLEMENTATION SPECIALIST BRIEF
**Revision:** 2.0 (completely supersedes the unpublished v1.0 agent handoff)
**Programme:** TH-HIVE-ID-PT-01 | **Priority:** P0 identity, security, stakeholder journeys and existing-programme integration
**Prepared:** 2026-11-27 | **Assignment status:** HANDOFF PREPARED, NOT DISPATCHED; FIRST TASK HID-00 READ-ONLY
**GitLab:** https://gitlab.com/Kudzimusar/tickethive
**Controlling documentation MR:** https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/6 (Draft; unmerged)
**Controlling plan:** \`platform/ops/research/th-hive-id-pt-01-master-plan.md\`, REVISION 2.0, on branch \`docs/th-hive-id-pt-01-plan-20261127\` (revision authored at \`c83cb0b6b9cede467bfff6ce93b8681beee3e841\`; always re-fetch and verify latest exact HEAD).
**Normative source priority:** Owner's Option A and Progressive Trust direction → repo \`RULES.md\` R1–R7 and full 51-view Blueprint including release-authority view 51 → agreed REA clean-room teardown and R2–R8 replan → source-exact reviews/reports → **controlling revised master plan** → this bounded prompt. Never substitute AI judgment for Owner policy or source evidence.
**Release hold:** NO unapproved main push/merge, product-code change, production/protected-preview deployment, real database migration, live ID collection, SMS/email provider activation, financial movement, billing, Play Store publication, secrets/DNS or policy change.

## 0. READ THIS BEFORE ANY ACTION
You are the EXISTING TicketHive engineering specialist, not an autonomous replacement programme moderator, independent reviewer, founder or release authority. The Owner specifically stopped before dispatch of the prior Hive Identity prompt and ordered this new source-grounded revision because substantial recent GitLab commits implemented catalogue, submissions, email-verification, workbook, OSS and security capabilities. Never carry out the old v1 prompt or assume its ten-package map is valid. The v2 plan controls FOURTEEN proposed packages HID-00..HID-13. No accepted percentage can be reported until the Owner ratifies the denominator: \`NOT_BASELINED\`.

This is NOT authorization to implement the application. First and ONLY currently authorized response from an engineer receiving this brief is \`HID-00\`: READ-ONLY custody, source/data/API/security contract inventory and a specific implementation recommendation. Any source edit needs explicit, separate Owner BUILD GO with named paths, parent SHA, reviewer and package. Writing draft documentation on a branch is not a deployment or dispatch.

The goal is not to reproduce Ticketmaster's screens. The benchmark is the comprehensible full registration→email/phone verification→completion→account security/tickets journey shown in Owner screenshots, and the implemented REA teardown. TicketHive must exceed that floor through account continuity, optional phone, passkeys, recoverability, inclusive low-data UX, named and scoped human permissions and financial segregation. Implement original code and branding; do NOT copy Ticketmaster source, CSS, proprietary art or credentials.

## 1. Exact live GitLab inventory you MUST refresh
Source snapshot independently read on 2026-11-27:
| Asset | Pinned exact 40-character SHA | State at authoring |
|---|---|---|
| main | a0105a7d9cb764a5f965d55c32f7c12b2ce85074 | Protected, does NOT contain latest !3/!4/!5 changes |
| MR !3 \`governance/lr05-post-landing-20261126\` | 7d873995e909e8641bc63b847d635ac32e5d1edd | Draft, CI SUCCESS, source-level security corrections |
| MR !4 \`oss/w0-e0-local-environment-20261126\` | 8b0dcc60d98d7585fe894b4ce1699aab36417242 | Draft, CI SUCCESS, opt-in local infrastructure only |
| MR !5 \`feat/th-catalog-ingest-ux-01-r2\` | 926968256ce6fa2a3471a99d8d47aa5a2d0aa71f | Draft, CI #3121792135 SUCCESS; implementation independent review at 1f5d061e70ad026d2bd19d6251fb020ea04acbc6, later docs-only commits claimed |
| MR !2 \`docs/th-oss-integration-plan-20261126\` | ba338c27dc4a9109be13c0f0a96c308a3e446910 | Draft, integration register and permissions |
| MR !6 \`docs/th-hive-id-pt-01-plan-20261127\` | Verify at start | Draft, v2 programme design, not a source code parent |
The user may have newer work after this snapshot. Query branch HEADs, ALL open/merged MRs, latest CI jobs and commit trees now. Verify latest candidate/post-review differences before accepting any report. No branch SHA is "accepted main" merely because a pipeline is green. Record check timestamp and classification VERIFIED / REPORTED / UNKNOWN.

READ full:
- \`RULES.md\`, \`platform/ops/research/rea-{tm-teardown,replan,gap-closure-matrix}-2026-11-25.md\`; approved design/amendments and phase0/phase2 plans, user release authority.
- \`platform/ops/research/th-hive-id-pt-01-master-plan.md\` REVISION 2, especially R2.1–R2.7 and §11–§12.
- MR !3 security reports and diffs, \`mini-services/engine-core/tests\`, \`platform/ops/ci/engine-tests.sh\`.
- MR !4 \`platform/ops/compose.oss.yml\`, \`platform/ops/environments/.env.oss.example\`, \`scripts/oss/*\`, and OSS runbook.
- MR !5 \`platform/ops/reports/{real-workbook-reconciliation,trailbase-importer-plan,lr03-uat-evidence,independent-review-lr02-lr03}-2026-11-27.md\`, \`platform/ops/deploy/RELEASE-PROCESS.md\`, catalogue contracts and source.
- Current relevant client/server/Rust source, tests and CI listed in §2 below.

FIRST RULE: source and existing behavior dictate modifications. Anything already built, tested and accepted remains a reuse/adapter task, not an excuse to scaffold a duplicate service. If the source conflict is unresolved, STOP the affected work rather than choosing the newest writer.

## 2. Existing functions that must be preserved—not rebuilt
### 2.1 Account + ticketing in main
Main contains \`mini-services/engine-core/src/{accounts,auth,db,index}.ts\` with Bun/SQLite users, Argon2id passwords, hashed revocable 30-day sessions, favorites, alerts, transfer and pass-claim behavior; \`src/lib/fan-auth.ts\`, \`src/components/fan/{account-view,my-account-view,passes-view}.tsx\`; existing Next AppShell view navigation and proxy; \`orders\`, \`admission_rights\`, ticket/pass/field, user-owned resale, corporate order/portal, payouts/ledger. Some current browser sessions use localStorage; improve with audited BFF session, do not falsely describe current cookie auth as live.

Keep exact IDs, orders, admission_rights, transfer history, pass rotation/revocations, existing signed offline gate contracts and financial journal. Preserve legacy deep links \`?event=\`, \`?claim=\`, \`?group=\`, \`?view=\`, \`?staff=1\`. Never convert a submitted event or workbook pricing observation directly into a sale offer.

### 2.2 NEW MR !5 implemented catalogue and submission system
**Source paths:** \`mini-services/engine-core/src/catalog/{schema,store,api,intake,intake-profiles,publication}.ts\`, \`src/catalogue\` components, \`mini-services/engine-core/src/submissions/{schema,store,api,mail}.ts\`, \`src/components/submit/{submission-hub-view,submission-form-view,spreadsheet-panel}.tsx\`, \`src/lib/{catalog-client,submission-client}.ts\`, \`tests/submissions-battery.sh\`.

Five PUBLIC paths with EXACT machine identifiers:
1. \`organizer_event\`: an organizer applies to list one event.
2. \`promoter_tour\`: several shows/tours using form or spreadsheet.
3. \`venue_season\`: a venue/club/league fixtures or event series with spreadsheet support.
4. \`partner_program\`: existing/commercial partner interest, but does NOT authorize invoices or settlement.
5. \`public_recommendation\`: a member of the public suggests an event, but does NOT become organizer or publisher.

Existing \`public_submissions\` status states and allowed legal transitions are mandatory:
- DRAFT→SUBMITTED→VALIDATING→UNDER_REVIEW or NEEDS_CORRECTION
- NEEDS_CORRECTION→VALIDATING after corrected resubmission
- UNDER_REVIEW→VERIFIED, NEEDS_CORRECTION or REJECTED
- VERIFIED→APPROVED_FOR_PUBLICATION or further allowed reviewer action
- WITHDRAWN/REJECTED/APPROVED_FOR_PUBLICATION terminal according to existing state machine.
Respect source \`STATE_MACHINE\` exactly if this prose simplifies details. Each transition appends a separate audit event. Email verification is a gate to submission, not legal person proof, corporate officer authority or KYC.

Existing guest submitter flow:
- User can begin without a TicketHive account.
- POST /api/submissions creates a draft and issues an opaque manage token (only hashed at rest) plus a separate email verification token delivered only server-side.
- Verification challenge expires in 48h; local-dev .eml outbox supports tests; \`smtp\` mode QUEUES but does not prove real mail delivery; \`disabled\` fails closed.
- The browser stores a per-path draft plus manage reference/token in localStorage; users can manually resume with reference+manage key on another device. These are bearer secrets and privacy risks. Preserve the working flow during migration; never copy raw keys into new account DB/analytics.
- Form has six logical blocks with inline validation, save/reload, error/correction/resubmit, withdraw and status tracker.
- XLSX template has six sheets, relationships between organizations/events/venues/admissions/contacts; upload preview, binding under a managed draft, checksum and row-level errors; cannot edit reviewed artifact.
- Staff/admin reviewer has seven panels: Queue, In review, Corrections, Verified, Approved, Closed and Audit; similarity hints, provenance and explicit link to researched \`crm_organizations\`. \`VERIFIED\` and \`APPROVED_FOR_PUBLICATION\` require admin; access to reviewer private attachments is staff-gated.
- Publishing to checkout is SEPARATE: \`catalog/publication.ts\` defines \`publication_status\` PUBLISHED/UNPUBLISHED/STAGED and \`PUBLIC_EVENT_SQL\`; research submissions do not directly mutate \`events\`, \`orders\`, \`holds\`, \`tiers\` or ledger. Newly NULL publication remains fail-closed after the one-time legacy backfill.

RESEARCH DATA source fact: MR !5's Owner workbook reconciliation reads 15 tabs / 970 rows, with 12 data tabs / 923 data rows, 958 ACCEPTED classifications (including documentation), 5 review flags and 12 documentation duplicates, 0 quarantine/invalid. It links 110 researched orgs, 182 event series and 923 external references in scratch tested import, with source hashes and private provenance. These figures are NOT 923 verified organizers, approved events or saleable tickets. ZW+ZA are operational markets; diaspora event locations research-only. A researched "verified" source means data provenance, not business ownership. The real workbook/contacts stay outside public repo.

This newly implemented flow should become an elegant ONRAMP to Hive Identity, not a casualty of a forced registration redesign.

### 2.3 Corporate, venue and other commercial systems
Keep \`portal.ts\` client-scoped one-time code access and independent client sessions until human-member migration is proven; preserve portal purchasing, upgrades, invoices and settle REQUEST, not settle action.
Keep promoter event-creation/edit and venue map/inventory conservation in main; the new submission workflow must not silently publish through these existing APIs.
Keep gift cards, VIP, tiers, seats, group/diaspora checkout, resale, scanner sync, API partner keys/MCP and payment adapter interfaces. Do not replace existing Back of House with one generic side menu or add internal staff link to public consumer navigation.

## 3. CRITICAL conflicting recent implementations — integration guard
MR !3 and !5 both change \`auth.ts\`, \`accounts.ts\`, \`portal.ts\`, \`db.ts\`, \`index.ts\`, \`src/app/api/engine/[...path]/route.ts\`, \`app-shell.tsx\` and \`.gitlab-ci.yml\`. They are independent branch candidates based on the same main. **You are explicitly prohibited from naive cherry-picks or "last writer wins".**
Produce a file-by-file three-way conflict map with the exact first/last changed lines, behavior, security expectation, chosen merged algorithm and review tests, then request an authorized integration parent.

Collisions:
A. **Static demos:** !3 authenticates demos ONLY with explicit \`ENGINE_DEMO_TOKENS=1\` AND not NODE_ENV=production; !5 blocks demos with \`TH_ENV=public\` but defaults dev. Unify into default-deny, explicitly opted-in local developer fixtures only; public/prod always deny even with contradictory flags. Test every env permutation; no static bearer in public JS.
B. **IP identity/throttling:** !3 DB-backed \`rate-limit.ts\` with trusted direct-peer allowlist \`ENGINE_TRUSTED_PROXIES\`; !5 \`client-ip.ts\`, \`TH_TRUSTED_PROXY_DEPTH\` and durable submission-only windows but fan/portal counters may remain in-memory. Preserve ALL protections with one audited server-observed client/IP model, persistent windows for every credential endpoint, spoof/resend tests across two processes and restart; do not blindly trust the leftmost XFF.
C. **Corporate portal single use:** !3 fixes cross-process one-use code consumption by atomic CAS + session insert. !5 still has a clear-by-client pattern. Preserve !3's transaction or independently stronger equivalent and prove exactly one winner in two competing processes.
D. **Environment:** !3 \`ENGINE_DB_PATH/ENGINE_PORT\`, !5 \`TH_DB_PATH/TH_PORT\`; build an explicit canonical env schema with safe backwards-compatible aliases and conflict refusal. Never accidentally open the live \`data/engine.db\` for tests.
E. **Routes/security:** !5 adds dynamic catalogue/:id grants and public submission in-handler secrets; !3 fixes guards on /api/gate/scans and order ownership. Every guard must survive. Ensure no RBAC prefix shadows or public shell accidentally bypasses sensitive handler auth.
F. **Proxy:** reconcile trusted forwarding in same-origin Next route without weakening binary pass-through, partner/WhatsApp/carrier headers, rate limit, idempotency or cache no-store.
G. **CI:** preserve !3 negative batteries (reported 98 tests) PLUS !5 \`catalog-intake\` fixture 36/36, MASTER_V2 twin 67/67, submissions 50/50, PLUS !4 OSS jobs; make composite CI run without deleting assertions. Older standalone green pipelines are not composite evidence.
H. **Staff UI:** preserve !5 Catalogue and submission reviewer views; incorporate !3 BOH session decay/revalidation; never re-expose BOH in public nav.
I. **Publication:** preserve !5's one-time marker-guarded legacy backfill and new event fail-closed behavior. Identity linking must never indirectly set \`PUBLISHED\` or \`ON_SALE\`.

HID-01 must be independently reviewed before any HID-02+ source work on shared modules. The Reviewer decides exact SHA ACCEPT/REMEDIATE/BLOCK, not the implementer.

## 4. The ONE IDENTITY / SIX OBJECTS model — do not conflate
Person (\`users.id\`) ≠ anonymous submission (\`public_submissions.id\`) ≠ research organization (\`crm_organizations.id\`) ≠ commercial client (\`clients.id\`) ≠ authorized operating organization (PROPOSED canonical record) ≠ published/owned commerce event and admission rights.
A contact's email verified ≠ identity proof; a CRM source VERIFIED_FACT ≠ legal entity claim; \`public_submissions.status=VERIFIED\` ≠ company representative authorization; \`APPROVED_FOR_PUBLICATION\` ≠ published sales, payouts or even ownership of the organization; client portal code ≠ named human officer role.

**Proposed new relation (must get schema/API signoff):**
- \`identity_contacts\`: unique contact addresses and verification history linked to stable user_id.
- \`identity_challenges\`: one-use hashed, expiring purpose-bound tokens; delivery through an approved transport.
- \`identity_authenticators\`/\`webauthn_challenges\`: server-verified credentials, RP/origin/ownership/counter status.
- \`sessions\` metadata and server-side BFF cookie/csrf boundary, with old session API coexistence.
- \`identity_recovery_events\`, \`identity_consents\` and append-only security audit.
- \`submission_account_links\` (PROPOSED): id, submission_id UNIQUE active ownership policy, user_id, grant_kind=OWNER_OF_SUBMISSION, proof_of_manage_key_timestamp, contact_verification_evidence_id or safe alternative, challenge_consumed_id, linked_at, revoked_at, source_attribution; no raw manage tokens. The old \`public_submissions\` row and audit survive unaltered.
- \`operating_organizations\`, \`organization_source_links\`, \`organization_claims\` and \`organization_memberships\` + event/resource scoped grants; use explicit accepted references to CRM/clients and user, never name auto-join.
- \`organization_invitations\`, \`staff_shift_assignments\`, device sessions and finance requests/approvals/step-ups, without duplicating pass or ledger source-of-truth.
- Reviewed, additive migrations and immutable source IDs only; never write business/financial data to make UI demonstrations appear complete.

This is a candidate schema, not permission to install database changes. Produce a Data Contract RFC: exact tables, nullable vs not null, FKs, UNIQUE constraints, indexes, CAS SQL, token hashing/key derivation, normalized contact uniqueness policy, audit retention, transition ownership and upgrade/rollback. Source compatibility proof is required before its acceptance.

## 5. HERO FEATURE: "Connect my submission to My Hive" (NEW, EXACT)
The previous plan understated this capability. It now has its own stage HID-03. Preserve all five anonymous entry paths while making submission management better over time.
1. User opens existing submitter status tracker and can continue with reference + manage key without an account.
2. User explicitly chooses "Connect to My Hive" (not automatic).
3. Login/register with existing personal identity; preserve original reference and continuation without exposing manage secret in query string/logs.
4. Server verifies authenticated user session, the ORIGINAL submission reference+manage key, an expiring single-use purpose-bound link challenge and contact-proof policy; any mismatch/expired/replay/second claimant denied.
5. Atomic transition links EXACT submission ID to user_id in a standalone link table and emits audit event. Do NOT rewrite reviewer attribution, state, payload, screenshot, workbook SHA, import provenance or organization ownership.
6. My Hive shows "My submissions" and actual statuses: Draft, Under review, Needs correction, Verified for catalogue, Approved for publication, Rejected, Withdrawn. Include update/withdraw actions ONLY when the existing state machine permits them. Use existing submitter API or scoped authenticated adapter; no duplicate workflow engine.
7. Transition away from raw localStorage manage secret only after verified server access is safe; retain manual reference+key for existing anonymous users during compatibility, with explicit controlled sunset and recovery policy.
8. A lost submitter key may require a governed recovery. Matching email alone must not auto-claim because that could allow phishing/account takeover and organization impersonation. An already linked, properly authenticated user may recover their own status without key, limited to granted submission scope.
9. No new automatic rights: a linked \`partner_program\` query does not grant invoice access; a linked \`organizer_event\` does not make user the promoter; a \`public_recommendation\` never creates organizer rights.

**Accept HID-03 only when:** N67–N76 pass on real API and two-engine CAS tests; every current anonymous Draft/correction/resend/spreadsheet/withdraw path still passes; reviewer histories and source hashes unchanged; no raw secret in account API.

## 6. END-TO-END journeys the code must enable
### FAN / DIASPORA
- Public event discovery while anonymous. Sign-in/register from header, ticket claim or checkout, same-origin validated return path, no lost valid hold, no invented success for expired hold. Existing fan password auth preserved; passkey preference when RP/HTTPS approved.
- Initial email verification when needed for trusted delivery/recovery; optional phone with E.164 ZW/ZA/diaspora context, no mandatory US ZIP. Distinguish purchase contact validation from legal KYC.
- My Hive: Tickets upcoming/past, passes, transfers, resale, personalized discovery, preferences, editable profile, notification consent, contact/security status, devices/sessions, password/passkeys/recovery, linked submissions, organizations, accessibility/help. Each control real or honestly unavailable.
- Lost-device recovery through alternate authenticators/enrolled recovery, restricted high-risk actions if all factors lost, preserved ticket-right ownership. Existing passes and revocations remain authoritative. Signed offline pass only inside existing validity window, never stale screenshot.
- Low bandwidth: light, semantic/text-first, optimistic draft with conflict handling, resumable after failure, no forced AI, duplicate order=0.

### ORGANIZER / PROMOTER / CHURCH / CLUB / VENUE
- Start from existing five-path submission hub, not a new blank business-registration wizard. Anonymous beginning with reference+email verification remains supported.
- Optionally link the submission to personal My Hive through HID-03.
- Apply for or find an operating organization; research record is only a suggestion. Distinct representative claim and independent authorized reviewer; no public ID collection until legal/retention/privacy gate. Allow drafts before full commercial verification but NO public sales or accidental on-sale.
- On approval, invite named team members and scope by org, event and action, with one-time invitation/expiry/revocation. Roles include org administrator, event editor, licensed publisher, marketing, ticketing operator, gate supervisor, finance viewer/initiator/approver (not single rank hierarchy).
- Preserve research→submission→review→publication phases: \`APPROVED_FOR_PUBLICATION\` is only approval of the submission. Real event creation must use existing authorized \`/api/promoter/events\` and inventory/rights/payment prerequisites; \`publication_status=PUBLISHED\` only through explicit authorization. \`SOURCE_OBSERVED\` prices and unaffiliated artwork never become ticket offers.
- Bulk XLSX import/verification: six sheets; preserve checksum and cross-sheet relationships, row-level error feedback, corrected resubmission and immutable reviewed versions. No parallel importer or implicit historical event calendars.
- Corporate and partner Box Office access via explicit client/organization links, with named human scopes, not by possessing a portal access code alone.
- Organization lost-owner recovery is independent/reviewed; second verified admin per approved policy, else manual restriction.

### CREW / VOLUNTEER
- Personal identity accepts a named, expiring, event/venue/gate/shift/device-bounded invitation. No generic staff privilege.
- Reuse \`field.ts\`, pass rotation, signed offline snapshots, scan replay and batch audit. Gate device proves validity via signed TTL; server revocation at first opportunity. Lost device replaced and logged; offline never creates money, tickets, publication or role grants.

### FINANCE / SETTLEMENT
- A user gets finance view/propose/approve only via explicit operating-org membership and exact resource scope; no promoter rank inheritance.
- Strong fresh action-bound step-up for beneficiary, payout and settlement-sensitive changes, with org/session/resource/request hash/expiry and atomic consumption.
- Two different human actors for actions requiring dual control; self-approval under multiple roles denied.
- Existing \`clients.ts\`, \`payout.ts\`, ledger authority, bank-reference rules, provider callbacks and reconciliation remain unchanged until independently authorized extension. Client portal settle-request is request-only.
- No live bank or PSP integrations without separate review/Owner GO; no offline finance mutations; compromise/recovery restricts rights.

## 7. UI contract (the actual TicketHive experience)
Retain the single-route Next \`AppShell\` view system, \`th-*\` styling, brand identity and responsive event discovery; do not start new independent React/Next application or reinstall design system. R5 Ticketmaster floor is functionality, not copying.

Consumer screen inventory: Welcome/sign-in, password, register, email verify/resend/expired/replay, optional phone verify, passkey create/authenticate/rename/revoke, recovery, complete, My Hive overview, My Tickets, My submissions (optional linked), My Organizations, Personal Details, Contact/Security, Devices/Sessions, Preferences/Consent, Billing/receipts, Accessibility, Help/Privacy, Sign out (current/all).
Submission screen inventory: Existing public five-path hub, form block flow, 48h email verification, Manage by reference+key, XLSX download/preview/bind/row errors/corrected resubmit, Review status. Add contextual "Connect to My Hive" only when safe, and clear what organization proof is NOT yet granted.
Box Office screen inventory: Search or create org, "Request to represent", progress/evidence, reviewer decisions, members/invites, event drafts, publish readiness and explicit authority state; existing branded portal orders/invoices, settle requests.
Crew: shift and gate context, device approval, online/offline scan, sync result and expiry/lost device.
Finance: role/organization context, read-only statements, proposal/step-up/independent review, outcome linked to ledger evidence, refusal state.

For EACH screen: exact API it invokes, input and persisted transition, safe retry behavior and idempotency, loading/empty/401/403/404/409/410/422/428/429/5xx/offline, keyboard/focus/screen-reader interactions, refresh/deep link behavior, success/failure honesty, cancellation and recovery. NO dead buttons and no global VERIFIED badge. Distinguish "email verified" vs "submission reviewed" vs "organization representative approved" vs "payout verified".

Visual: warm premium TicketHive ink/gold consumer expression and neutral precise stakeholder surface, same tokens; avoid decorative generic app sidebars and unnecessary honeycomb, preserve venue/artist/event information hierarchy. Breakpoints 320/360/375/390/768/1280/1920; WCAG 2.2 AA; low-end Android/PWA/TWA parity and iPhone browsers, no native rebuild without separate V6 authority.

## 8. Proposed stage sequence — FOURTEEN packages, only HID-00 now read-only
HID-00 SOURCE/CUSTODY READ-ONLY: collect latest MRs, code line inventory, conflicts, decisions, tests; report no product writes.
HID-01 SECURITY COMPOSITION: approved shared-file integration of MR !3 + !5 + !4, one env/cookie/rate/CAS safety posture, full CI; separate BUILD GO required.
HID-02 HUMAN IDENTITY CORE: additive contacts/authenticators/verification/consent/security audit/server sessions + passkey and recovery integration; stable user ID.
HID-03 ANONYMOUS SUBMISSION BRIDGE: optional secure account link with manage secret, challenge, CAS and legacy transition, no org grant.
HID-04 OPERATING ORGANIZATION AUTHORITY: reviewed researched/operating/client linkage, claims, membership, invitations, scoped permissions.
HID-05 CONSUMER MY HIVE: complete personal account, tickets, device/security, consent, linked submissions and continuity.
HID-06 ORGANIZER/SUBMISSION/BOX OFFICE: preserve five paths and bulk verification, add approved operator readiness and separate event publication.
HID-07 CORPORATE CLIENT HUMAN PORTAL: extend client-scoped portal to named humans, preserve invoices and code CAS.
HID-08 CREW AND OFFLINE GATE: explicit invite/shift/device/event scope, existing signed pass and edge sync.
HID-09 FINANCE AUTHORITY: scoped role, step-up, independent approvals, no duplicate money engine.
HID-10 COHERENT UX: consumer/operations mode, account switch and cross-role consistency, all state screens/accessibility.
HID-11 LOW-DATA/RECOVERY: reconnect, stored drafts, offline policy, lost factor/phone device, safety and performance.
HID-12 ADDITIVE MIGRATION/DEPRECATION: backups, verified referential mappings, old token compatibility, reversible cutover and regression.
HID-13 PROTECTED REVIEW/RELEASE READINESS: accepted exact build + review, protected UAT, legal/cost/retention decisions, separate release GO.

Task cross-ownership:
- Single Backend/Security owner for HID-01/02 and all critical shared files (\`auth,db,index,accounts,portal,client-ip,rate-limit,proxy\`).
- Catalogue specialist can own non-overlapping submission bridge after approval but NOT replace MR !5 route state.
- UX specialist only after stable API/DTO; may write prototypes on isolated design docs while gates held.
- Independent security reviewer separate from implementer; independent finance reviewer for HID-09; separate device/replay reviewer HID-08.
- Moderator owns exact HEAD, decision/acceptance ledgers, review and next task. Nobody self-approves.

For each package the Moderator issues a new bounded task with approved start SHA, branch, allowed/prohibited paths, migration, test list, reviewer, no-deploy boundaries. Never implement future packages simply because this list exists.

## 9. Binding negative tests and existing accepted evidence
The master plan REV2 N01–N100 is an explicit proposed regression catalog, NOT 100 executed tests. Test the full family in code across packages. Special N67–N100 must defend newly introduced source connections:
- N67–N76 anonymous submitter continuity, wrong-link/key/email proof, dual claimant concurrency, source state untouched, partner/recommendation not elevated.
- N77–N86 distinct verification states, CRM proof not legal power, RESEARCH_ONLY market, status publication guard, non-sale observed pricing and media rights.
- N87–N95 workbook idempotency, aliases, xlsx cross-sheet rejection, immutable review, corrections/reupload, attachment ACL, mail disabled/token secrecy, XFF spoof at both hops.
- N96–N100 preserved portal CAS, preserved order ownership, composite migration/CI, safe env contradictions and build SHA readbacks.

Preserve and independently rerun pre-existing suites on approved composite source:
- MR !3 REPORTED 98-test negative suite, plus order/portal/gate security.
- MR !5 R2 fixture 36/36, MASTER_V2 twin 67/67, submission battery 50/50, and its independent review at implementation SHA 1f5d061.
- MR !4 OSS CI shell/Compose/env jobs; lint/typecheck/root+engine, build, SAST/secret scanning.
- Existing ticket/pass/seat/group/resale/payout/ledger/account and full REA drills. Run exact fixtures and new malicious probes. DO NOT rewrite tests to force green.
- New tests on scratch DB, no production DB or mail; online/offline scanner UAT and mobile browser UAT staged when authorized.
Tests must assert: expected status, actual outcome, no incorrect state deltas, entity ownership/foreign-key invariant, audit event and evidence ID; include 401 vs 403 vs non-disclosive 404 vs 409 vs 410 vs 422 vs 428 vs 429, not generic error for all.

**Never claim all these test families passed together until independently run against the SAME GitLab candidate SHA**. Original source UAT captured 17 screenshots (15 desktop, 2 mobile) in a local stack, NOT a complete responsive/physical/staging certification.

## 10. Infrastructure integration discipline
- Local development retains Bun engine/SQLite operational store with TrailBase target in the existing plan; Postgres remains planned/defined authoritative financial ledger per Rule R3. Confirm what actually runs before claiming real DB/production auth.
- MR !4 W0 E0 composes only approved optional local services; do not create parallel external Supabase/Auth0/Firebase/Keycloak/Clerk or new ledger. Consider an external IdP only under Owner-approved mini-RFC showing data authority, schema migration, licence/cost/capacity, ops/runbook, no double-sessions and rollback.
- Use SimpleWebAuthn only after license/version checks; local TLS/RP origin correctness, signed challenge, policy. Mailpit or audited .eml outbox local, approved SMTP only in E2; disabled provider must fail closed.
- No ID photo upload for anonymous submission. Any future official KYB/ID pipeline needs separate approved storage, consent, retention/privacy, reviewer step-up and access controls; do not store ID photos in public workbook/CRM attachments.
- Existing PWA-first/TWA plan applies, with no independent native app rewrite. Normal production security, HTTPS, cookie domain/RP ID, CORS/CSRF and same-origin proxy plans must be tested.
- Do not insert identity verification AI into finance or business approvals. Assistive AI can explain status, never override a denial.

## 11. Mandatory first HID-00 read-only return (NO CODE WRITES)
Produce one source-backed review, filed on approved documentation branch only if separately permitted; otherwise return in chat without claiming a commit:
A. LIVE SOURCE CUSTODY: current full SHAs main, !2, !3, !4, !5, !6, CI job URL/status, reviewed candidate vs docs commit, merge/protection policy, check time, parent graph and source drift.
B. SOURCE CAPABILITY MATRIX: 15 columns required in plan §11: capability, main file:line, MR file:line, implemented vs proposed, auth, object IDs, owner, storage, route, guard, CI, risk, gap, migration, Owner gate.
C. INTEGRATION CONFLICT MAP: !3 vs !5 vs !4 exact diff of auth, db, account, portal, proxy, route guards, app-shell and CI; present one safe merged algorithm for each and the negative tests. Do not hand-wave "merge all".
D. USER/WORKFLOW MAP: for each of five submission paths list steps, actual live status and existing public/API routes, optional identity-link insertion point, legacy compatibility, person/org authority boundary, bulk form behavior and where user sees data in My Hive/Box Office.
E. PROPOSED SCHEMA/API RFC: document explicit old/new versioned identity/claim/membership DTOs, exact endpoints and HTTP response codes, session/cookie and CSRF, authorization/transition state machines, DB migration/rollback, no duplicate financial source.
F. SECURITY THREAT MODEL: attacker, asset, edge/actor, current control, missing control and owner decision, including takeover of an anonymous submission, claimed organization, source import, finance, pass and staff.
G. TEST-FIRST MATRIX: commands that can be run on synthetic fixture DBs, independent existing evidence counts separated from composite verification; identify blocked tests without guessing.
H. DECISION REGISTER: OD-01..OD-17, explicit product/legal/finance/proxy/RP/sender rules needing Owner, safe default and package blocked. Do not ask to repeat already-approved shared identity and progressive trust direction.
I. PROPOSED NEXT TASK: exactly HID-01 with accepted prerequisite, one implementation branch, allowed paths and reviewer, acceptance checks, release hold and rollback; request Owner BUILD GO, not permission to do every package.
J. PROGRAMME CONTROL: task/agent/progress/handoff registers and a single \`ACCEPT/REMEDIATE/BLOCK\` candidate recommendation for the HID-00 receipt; final independent decision comes from Moderator/reviewer. \`NOT_BASELINED\` until Owner ratifies 14 package count.

HID-00 is substantive: reconstruct from exact GitLab files, not prior ChatGPT memory or generic best practices. If tools cannot access a source, state the unavailable file and effect; do not invent its contents.

## 12. Mandatory per-package return format / stop rules
Every later return must include exact SHA, parent, source diff, accepted changes vs new, scoped API+schema, feature flags, deep-link/UX screenshots, a11y and low-data check, session/tenant/security negative tests, original !3/!4/!5 suite status, ticket/ledger invariants, backup/restore and reviewer status. Keep detailed dated reports under \`platform/ops/reports\` and update programmes' registers with an independently confirmed \`ACCEPT / REMEDIATE / BLOCK\` on exact candidate. A green pipeline, agent self-test and mock runtime are not identical to independent E3 hardware/runtime certification.

STOP the affected task when:
- SHA/parent or reviewed candidate changed;
- a proposed API bypasses existing publication predicate or order-owner checks;
- any role automatically derives from a researched org, email match, client code or submission review;
- new caller-controlled bearer stored in public response/log or account API;
- legacy submission correction/claim or checkout breaks;
- any production/demo security control weakens under environment combinations;
- test opens wrong DB or real OTP/ID/PSP provider;
- migration risks deleting users, passes, receipts, ledger or source provenance;
- cross-org privilege or finance approval is unreviewed;
- required negative test fails;
- Owner's source merge, protected preview, live money, E2, staging or production authority is absent.

Do not tell the Owner a task has been dispatched unless an actual agent was assigned. The next safe action must be singular and dependent on the last reviewed gate.

## 13. Continuity rule / all future follow-ups
Every new task or return starts by reopening the exact latest **GitLab** controlling plan REV2 and THIS handoff, verifying HEADs and accepted source. Then map request to package ID, owner policy decision and tests. Changes in source mean CUSTODY_DRIFT until reconciled; new capabilities via approved amendment and mini-RFC. Record stable citations and successor-ready handoff, not chat-only state.

**First instruction to implementer:** Perform HID-00 read-only audit, not product code edits. The Owner approved REWRITING the programme, not bypassing build/release gates.
**Definition of programme success:** One safe, expressive, inclusive TicketHive identity experience serving fans, organizers, corporate clients, crew and finance while preserving all recently implemented catalogue/submissions functionality and the existing REA engine's tickets, finance and trust boundaries.
**END — Revision 2.0, SOURCE-CONVERGED, READY FOR OWNER REVIEW, NO DISPATCH YET.**
