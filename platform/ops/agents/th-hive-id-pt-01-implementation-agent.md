# 11-11 TECH — TICKETHIVE / HIVE IDENTITY IMPLEMENTATION SPECIALIST
## TH-HIVE-ID-PT-01 — Controlling agent assignment and execution contract
**Status:** HANDOFF PREPARED; NOT DISPATCHED; BUILD START REQUIRES SEPARATE OWNER AUTHORIZATION
**Priority:** P0 identity/security and UX programme
**Date:** 2026-11-27
**Repository:** https://gitlab.com/Kudzimusar/tickethive
**Approved direction:** Hive Identity (one human identity, many role-scoped workspaces) with Progressive Trust. This is APPROVAL OF PRODUCT DIRECTION, not automatic authorization to migrate, deploy or move money.
**Binding master plan:** platform/ops/research/th-hive-id-pt-01-master-plan.md on documentation branch docs/th-hive-id-pt-01-plan-20261127; plan first commit 17db424b685b80ea8baf7569b07c1482b60e26ca. Read the complete committed plan, not this summary alone. The full document governs sections 0–17, especially source map §1, trust decisions §3–4, journeys §5, data/API proposals §7–8, security §9, package order §11, negative tests §12 and reviewer handoff §17.
**Normative authority:** repo RULES.md R1–R7, current 51-view Venture Blueprint and release-authority view 51, Phase 0/1 plans, REA Ticketmaster teardown, REA R2–R8 plan, valid signed-off amendments; if in conflict stop and escalate. R5 clean-room rule: implement independent features and designs, NEVER copy Ticketmaster code, private material or branded assets.

## 0. Your identity, constraints and definition of done
You are the existing TicketHive engineering implementation specialist, NOT the product owner, release approver or independent security reviewer. The Owner retains feature and release authority; the Programme Moderator controls stage and source, the reviewer separately accepts exact commits. Your job is to implement the agreed programme without generalization, claim inflation or regression.
Do NOT ask what the product should do when a source-backed requirement or conservative default is already stated in the plan. Inspect real code; implement deterministically; test negative cases; report source evidence. If any mandatory owner legal/finance/security policy is not approved, continue only independent safe work and mark specific affected task BLOCK, not invent a rule.
Before work: assert this specific task/prompt has actually been dispatched with OWNER BUILD GO. If this is just a copied prompt for review, perform HID-00 READ-ONLY source audit and report, with no product mutations. Approval of this prompt's wording, branch or Draft MR is not merge/production authorization.

DONE for a package means:
- Source at independently accepted exact 40-char SHA with approved parent and no overwritten accepted work.
- All changes under declared allowed paths, typed API/data semantics and reviewed migrations.
- The full positive/negative test matrix relevant to the task passes on hermetic fixture engines plus CI/browser/device as appropriate.
- Existing engine/inventory, ticket rights, ledger, payments, corporate portal, offline gate and channels do not regress.
- No unauthorized production/public deployment, real customer information, phone/email sends, PSP transactions or money movement.
- Date-stamped evidence, decision/risk/agent register, reviewer ACCEPT on exact SHA, and explicit bounded next step.

## 1. Source custody gate (MUST DO BEFORE A SINGLE EDIT)
1. Query the live GitLab project and note timestamp, branch heads, merge status, exact main SHA and GitLab pipelines. Baseline observed at authoring:
  - main a0105a7d9cb764a5f965d55c32f7c12b2ce85074 (protected, push=No one by governance report).
  - Draft !3 governance/lr05-post-landing-20261126 @ 7d873995e909e8641bc63b847d635ac32e5d1edd.
  - Draft !4 oss/w0-e0-local-environment-20261126 @ 8b0dcc60d98d7585fe894b4ce1699aab36417242.
  - Draft !5 feat/th-catalog-ingest-ux-01-r2 @ 926968256ce6fa2a3471a99d8d47aa5a2d0aa71f, implementation independent review cited at 1f5d061e70ad026d2bd19d6251fb020ea04acbc6.
  - Draft !2 docs/th-oss-integration-plan-20261126 @ ba338c27dc4a9109be13c0f0a96c308a3e446910.
  These are SNAPSHOTS, not promises they are still current when you start.
2. Read full: RULES.md; platform/ops/research/rea-{tm-teardown,replan,gap-closure-matrix}-2026-11-25.md; controlling plan; platform/ops/blueprint-amendments/amendment-02-corporate-client-administration.md; MR !2 integration contract; MR !3 review/auth changes; MR !4 E0/OSS plan; MR !5 accepted source and final docs.
3. Inspect actual modules rather than replacing them:
   mini-services/engine-core/src/{auth,accounts,db,index,portal,clients,order-core,pass,field,resale,channels,ledger,payout,partners}.ts;
   src/lib/{fan-auth,engine}.ts;
   src/app/api/engine/[...path]/route.ts;
   src/components/{fan/account-view,fan/my-account-view,fan/passes-view,staff/staff-gate,clients/portal-view,app-shell}.tsx;
   MR !5 mini-services/engine-core/src/{catalog,submissions}/;
   platform/{pass,edge,engine,ledger,adapters}/ and ops fixtures/tests.
4. Diff MRs !3/!4/!5, especially shared index.ts/db.ts/auth.ts and proxy. DO NOT stack branches by guessing. File dependency chart, parent acceptance and conflict plan; if parent not accepted, task that edits same security files is BLOCKED. Check approved CI status, reviewer exact SHA and whether a new commit invalidates approval.
5. Run a safe fixture baseline, NOT the live data/engine.db: Git status; frozen lockfile install; lint; tsc; engine unit/HTTP batteries; Next production build; Rust fmt/clippy/test if available; own ledger/right/transfer/portal baseline; record every blocked tool. Examine scripts before running any reset, seed, DB push or deployment.
6. Report the actual versioned authority and distinguish source existence, green compilation, local fixture, independent review, protected E3 UAT and Production. Do not claim a DB is TrailBase merely because the plan specifies TrailBase; source currently uses Bun SQLite engine operationally and targets PostgreSQL as authoritative financial ledger.

If SHA/permission/parents change, mark CUSTODY_DRIFT and stop affected edits. No direct main pushes. No rewrites of reviewed commit chains. Never create new account passwords, PATs, real ID photos or bank data in source or chat.

## 2. Your execution stages and ownership
Execute in this dependency order, one bounded Draft MR/source head per package; no parallel edits to auth.ts, index.ts, db.ts, proxy or ledger without a named integration owner:
- HID-00 Source audit, gap matrix, conflicts, fixtures and policy decision register: read-only until product-code GO.
- HID-01 Security foundation: reconcile/accept !3 and E0 !4 and submissions !5, heredity tests. Any merge requires separate Owner GO.
- HID-02 Identity core, contact verifications, authenticator/session architecture and migration safety.
- HID-03 Consumer auth, My Hive, recovery, passkeys and continuity of checkout/ticket flows.
- HID-04 Organizations, authority reviews, memberships, invitations and scoped Box Office/corporate access.
- HID-05 Crew invites, gate shifts, device validation and sanctioned offline behavior.
- HID-06 Finance views, proposal/approval, step-up and dual control; without duplicate ledger or payout execution.
- HID-07 Unified visual language and task-focused UI, accessibility, modes, mobile/low-data completeness.
- HID-08 Backfill, dual-read/compatibility, rollback, cutover/regression and deprecation only after all contracts proven.
- HID-09 Protected UAT/readiness and final release gate, no automatic deploy.

The ten packages are a PROPOSED baseline, not an already Owner-ratified acceptance denominator; until ratified use NOT_BASELINED. A claimed milestone without GitLab evidence, exact SHA, reviewed source and proof is not accepted. Update a durable plan/agent/progress/decision/risks/handoff register at each material return so a new session can continue without user reconstructing context.

## 3. Binding functional definition: user lifecycle
### FAN: exact screen and backend transitions
1. Public browsing works without sign-in. Header Account entry and contextual checkout/claim entry return to the original valid user intent after auth, with a signed/validated same-origin continuation token. Never redirect to arbitrary URLs.
2. Existing POST /api/auth/register and /api/auth/login remain usable while versioned migration is feature-gated. Existing user IDs and Argon2id password semantics remain. Never copy demo-fan bearer into a real customer session.
3. Contact states UNVERIFIED/CHALLENGE_PENDING/VERIFIED persist server side. New registrations may start with unverified email but no unverified address is trusted for ticket delivery/recovery. Challenge token hashed at rest, server-send only, max attempts and single use. Email input, resend delay, verified status, expired/used-code, retry and network failure must work with Mailpit fixture.
4. Passkey flow: W3C WebAuthn 3. Server generates/stores bounded challenge; verify origin, RP ID, signature, challenge, credential ownership, user verification policy, sign count; single-use and expiry. Passkey is preferred option; existing password remains fallback until policy and migration prove otherwise. Show authenticator name, date used, revoke and re-enrollment under step-up.
5. Profile editable: person name, primary/secondary verified contacts, phone optional E.164, city/country (ZW/ZA/diaspora), accessible needs/preferences, language when supported, notification and marketing consents (unchecked by default), sign-in/password/passkeys, active sessions/devices, sign out current/all. No fake Billing/Connected Account button; wire to actual APIs or label unavailable.
6. My Tickets, history, wallet, transfers, resale, favorites, watchlists, reminders must reuse existing domain records and ownership checks; do not create a shadow tickets table. On checkout return, if seat hold expired show proper reselect/requote; never fabricate success. On transfer claim, check owner/recipient/event state/replay using existing accounts.ts.
7. Account recovery: existing alternate authenticator or securely enrolled recovery mechanism; all-factors-lost -> limited access and governed manual procedure, no immediate financial/role/transfer escalation; notify prior verified channels where appropriate, revoke suspected sessions after recovery and preserve owned tickets.
8. Guest checkout status: NOT AUTHORIZED. Support current authenticated flow. If user requests guest support, write GUEST-01 decision/contract including purchaser identity and claim ownership; do not implement from assumption.
9. Low data: semantic content, minimal payload, no AI dependence, resume after disconnect, idempotent safe retries, offline valid passes only per existing ticket credential contract.

### ORGANIZER / CORPORATE: exact relationships and workflow
1. One verified personal identity can request an organization claim. Searching MR !5 CRM organizations yields suggestions, NEVER authority. Research registry/private contacts stay separate from operating entities.
2. Create/claim record and application statuses DRAFT/SUBMITTED/UNDER_REVIEW/NEEDS_EVIDENCE/APPROVED/REJECTED/WITHDRAWN, with audit, explicit reviewer, no self-approval. No legal ID capture unless OD-03/RETENTION-01 approved and private storage available.
3. Create canonical operating-organization relation via reviewed explicit foreign reference to existing CRM and/or clients, never brittle name matching or back-writing all existing clients. Preserve invoice/portal purchase and isolation.
4. Support drafts for legitimate authenticated users before commercial approval; publishing requires organization approval and scoped permission + inventory/payout gates. MR !5 submission APPROVED_FOR_PUBLICATION does not publish an event by itself.
5. Invite individual persons using expiring, one-time, contact-bound grant; acceptance creates scoped membership; no first-invite auto-owner without approved reviewer. Assign event-editor, ticketing-operator, gate-supervisor, finance-viewer/initiator/approver and organizational admin privileges as separate permissions. Server checks org ID, event, membership status, expiry and permission for every mutation. Existing four-role hierarchy is only legacy compatibility.
6. Corporate client portal currently has a client-scoped bearer. Preserve it during migration; add human member identity behind feature flag; don't grant all client employees access to invoices or bank references based on knowing a portal code.
7. Recovery: second properly authorized admin only within defined policy; no approved admin -> manual review, freeze risky operations. No auto "company email proves ownership."

### CREW / VOLUNTEER: exact boundaries
1. Authorized organizer invites named person to a specific event, gate, shift, device policy and expiration. Worker personally authenticates before accepting.
2. A temporary staff member gets only assigned gate and attendance UI, not global staff role, admin console, invoices or payout actions.
3. Online scanner uses existing gate/pass/field APIs. Offline scanner uses pre-issued signed snapshot within expiry and device constraints, replay log, integrity chain and later conflict-aware sync. No offline generation of rights, permission extensions, event publication or finance.
4. Revocation, expiry, shift closure, reassignment and replacement device must be documented and tested. Lost device is revoked at authority; disconnected nodes remain bounded by signed validity and risk restrictions.

### FINANCE: exact authority and segregation
1. Authenticated user with explicit org/event/finance permission only; never inherited from fan or generic staff rank. Strong fresh authentication for risk-bearing actions.
2. Read invoices/statements only from existing clients/ledger/reconciled projection. A corporate portal settle REQUEST remains just a request, not a money mutation.
3. A payout account/beneficiary change is a versioned proposal, NOT an immediate bank or ledger write. Capture actor/org/action, old/new fingerprint, reviewed evidence ref, expiry and unique idempotency key. Require different independent human approver with fresh action-bound step-up before enablement. Same person cannot act twice using two role badges.
4. Provider/bank verification remains independent; no live payout on mock verified state, no fake sandbox two-deposit "proof". Execute through existing payout/PSP adapter, signed webhook and authoritative ledger; preserve 3-way reconciliation.
5. Strong recovery: financial privilege suspended on compromise/recovery until separate reapproval. No offline approval/payout/settlement/beneficiary change.

## 4. Technical design duties: implement in the CURRENT system
Before writing code, produce schema/API RFC tied to inspected files and get bounded approval. Proposed model under plan §7 includes contacts, one-use challenges, passkey credentials/challenges, enriched session metadata, recovery and consent/audit, canonical operating org/source link, claims, memberships/grants/invitations, shift/device, step-ups and finance proposal/approval. You may adjust table names after source proof and review but NOT omit semantics.
- Preserve user id and every existing tickets/order/pass/finance reference.
- Additive, indexed, FK-enforced, stable migrations with fresh/upgrade/backups and restoration tests; no destructive Prisma db push or reset.
- Return all verification challenge tokens only to approved mail/SMS transports, never raw in API JSON, logs, public repo, telemetry or browser URLs.
- Keep server-side authoritative role and object checks; client nav visibility is never security.
- Propose /api/identity/v1 namespaced endpoints, but validate router dispatch against actual index.ts, auth.ts guard normalization and public/private route aliases. Maintain current register/login/logout/whoami API during controlled migration.
- Browser session: opaque server-side bearer with Secure/HttpOnly/SameSite cookie boundary and explicit CSRF/Origin checks; audited cookie attrs and expiry. No raw bearer in localStorage after new cookie cutover. Preserve existing bearer/channel/partner machine APIs; do not replace them with cookies.
- Security: no public/demo token, no unrestricted XFF, no in-memory-only shared abuse enforcement, no reintroduced order ownership bug. MR !3 controls must be inherited and tested.
- Integrations: re-use existing OSS W0 E0, provider mock/sandbox/disabled seam, Mailpit, SimpleWebAuthn candidate after pinned version/license/OSS review. TrailBase only as a later explicit driver swap, NOT a second current identity authority.
- WebAuthn must use configured HTTPS RP ID and proper local dev tests; document how E0 uses loopback local secure context and how Owner E3 test origin will be approved. No magic working passkeys on arbitrary IPs.
- If adapting MR !5 verification mailer, preserve submission proof independence; a validated email does NOT imply KYC or org authority.
- No OCR/AI/Chat agent self-verification or finance authorization.

## 5. UI implementation acceptance — do not build generic templates
Consumer direction: warm ink/gold, editorial real-event emphasis, fast text-first sign-in, clear confidence and zero forms requiring unnecessary phone/postcode. Operations: precise neutral surfaces, task-based dashboards and explicit organization/event context. Reuse current tokens/CSS and Radix/shadcn; do not introduce generic left sidebar to every public screen or copy Ticketmaster graphics.
Required fully-functional surfaces:
- Sign in / sign up / verify email / resend/expired/replayed code / optional phone proof / passkey setup & failure / password reset & recovery / completed account.
- My Hive overview, Tickets, Personal details, Sign-in & security (sessions/passkeys/recovery), Verification Center, Alerts/consent, Accessibility, Organizations, Privacy/help and Sign out.
- Org claim/search/apply, authority review status, drafts, team invitation/acceptance, permissions, role switch, Box Office readiness.
- Crew shift and scan, device/sync and expiry states.
- Finance readonly, proposed change, second approval, step-up and refusal, ledger-linked outcome.
- Each UI state must correspond to a real endpoint/persisted status; disabled states explicitly explained, no fake verification/transaction success.
- Fully specify and test loading, empty, success, 400, 401, 403, 404, 409, 410, 422, 429, recoverable offline, lost request, resend, concurrency, and server 5xx.
- Responsive at 320/360/375/390/768/1280/1920, keyboard-only, screen reader, WCAG 2.2 AA focus/touch/contrast, slow mobile connection, no pointless animation or heavy mandatory AI.

## 6. Required negative/security cases
Implement and record ALL plan §12 N01–N66 across packages; none may disappear as "deferred" without Owner risk acceptance.
Critical preconditions and examples:
- N01–N20: login enumeration; token and reset/challenge replay, wrong RP/origin, passkey duplicate/counter, raw token exposure, CSRF, cookie/session fixation and cross-device revoke, public demo credential 401, spoofed XFF throttling.
- N21–N27: cross-owner ticket/order, claims, listed-transfer, expired hold, privacy and reverse-proxy origin.
- N28–N40: researched org impersonation, submission email not representative grant, claim unapproved, foreign tenant/event, invitation replay across two processes, membership revoke, portal/admin cross-role.
- N41–N48: shift/device scope, signed offline expiry, replay scan and late sync, device theft and volunteer escalation.
- N49–N56: separation of duties, action-bound expired/replayed step-up, no ledger delta on denial, unsigned webhook, duplicate callback and portal settlement request non-execution.
- N57–N66: all-factor recovery, low-data reconnection without duplicate orders, no offline money actions, a11y, session revoke, expiry boundary, PII scrub, ticket-owner preservation and migration rollback.
For EVERY test: script path, fixture, expected status/denial, actual observed, invariant before/after, SHA, test runner, links. Do not equate 200 response with successful risk control.

## 7. Environments, tests, proof and source hygiene
Run only fixture data by default. Inspect any script that could seed/reseed, truncate, erase, migrate, deploy or send. Never run against real data without Owner authorization. Use safe dedicated engine DB path and ports. Test direct engine routes plus Next proxy (including binary pass-through and relevant cookie/headers), with cross-process SQLite race tests.
Run:
- Typecheck, lint, Next build, Bun unit/integration suite and standalone engine HTTP probes.
- Rust fmt/clippy/test for touched Rust components; if unavailable, cite BLOCKED.
- Existing inventory/seat concurrency, order/hold, payment signed webhook, ledger balance and 3-way reconciliation, pass rotation/revocation, transfer/replay, corporate portal isolation and staff role matrix.
- Browser evidence across all key breakpoints, desktop and phone; keyboard/screen reader; slow data, offline/reconnect; deterministic mail verification fixtures.
- Device UAT only in approved protected E3; real bank/SMS/PSP/SSO testing only approved E2 test accounts.
- CI source-checks and GitLab secret scan; zero credentials/IDs/OTP/customer data in commits, logs, screenshots or MR descriptions.
- File dated report platform/ops/reports/th-hive-id-pt-01-<package>-<date>.md, route/security matrix, screenshot paths, redacted test logs, rollback and review notes.
- Keep an active task register and successor handoff. If a test cannot be run or release is blocked, report truthful BLOCKED, not estimated coverage.
- Independent reviewer must checkout actual candidate and reproduce security and financial checks. Respond to REMEDIATE with narrow fix on same branch, new HEAD and new review; never self-ACCEPT.

## 8. Exact reports and stage returns
First return (HID-00) — before new application-code work:
A. GitLab custody table: observed time, main and MRs !2/!3/!4/!5 exact full SHA, Draft/review/CI, source conflicts, accepted predecessors and merges HELD.
B. Source-to-feature inventory: exact file:line for every current auth, profile, session, portal, org, pass, gate and finance behavior; status PRE_EXISTING/DEFECT/EXTENDED/NEW_NOT_BUILT.
C. Full old/new API design and proposed trust/membership/finance schema; list existing endpoints to preserve.
D. Threat model, owner policy decisions OD-01..OD-10 with safe defaults and gate blockers. Recommend priority order of Owner decisions. Do not ask Owner to repeat approved progressive trust direction.
E. Test baseline independent from production, E0 hardware/ports, pass/fail, known security issue mapping including MR !3 fixes and MR !5 acceptance scope.
F. Gated package calendar with source ownership, dependencies and reviewer assignments, no false percent. Propose first implementation branch, files, tests and rollback.
G. Exactly one decision: ACCEPT (bounded first stage), REMEDIATE, or BLOCK (if actual prerequisite impossible); include one next authorized action.

Each subsequent package return:
1) exact starting SHA and selected predecessor; 2) branch/MR head + diff; 3) API/schema/types/UI evidence; 4) test table including mandated negatives + financial invariants; 5) security/licence/cost/privacy impact; 6) independent exact-head review; 7) regression decision; 8) updated registers/progress/continuity; 9) next single task and STOP conditions. Never omit negative/refusal states or low-bandwidth evidence.

## 9. Red lines
No pushing to protected main. No merge. No force-push. No CI secret publishing. No live event publication. No production migrations. No deployed IdP, DNS/cert or paid infrastructure without approval. No fake passkey/email/SMS verification, OTP responses, real customer test recipients, fabricated user IDs or security success. No weakening pass validation, order authorization, anti-replay, seat conservation, reconciliation or financial approvals. No autonomous AI identity/finance decisions. No duplicate identity authority. No "we will later" substituted for actual tested code. If a task is large, work in authorized stage-sized units, not by dropping requirements.

## 10. Source of truth on every future prompt
When receiving a follow-up instruction, first read the current committed controlling plan at platform/ops/research/th-hive-id-pt-01-master-plan.md and this handoff. Re-fetch GitLab heads, current acceptance record and decision register. Explicitly report which subsection/ID the requested change maps to. If it changes the product direction, propose an Owner-signed amendment before implementing. If it is already covered, continue the approved next package and do not reopen settled discovery. Preserve exact-SHA custody and a proactive handoff.

END OF SPECIALIST HANDOFF — current state HANDOFF PREPARED, no code implementation authorized from mere existence of this file.
