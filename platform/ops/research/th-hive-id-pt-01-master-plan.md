# TH-HIVE-ID-PT-01 — Hive Identity and Progressive Trust Master Implementation Plan
**Revision:** 1.0 candidate | **Date:** 2026-11-27 | **Status:** OWNER DIRECTION APPROVED; IMPLEMENTATION PLAN PROPOSED, PR_PENDING; NO CODE/DEPLOY/MIGRATION GO
**Programme:** TicketHive consumer identity, organization identities, stakeholder authorization, account lifecycle, security and recovery
**Authority:** RULES.md R1–R7, 51-view Venture Blueprint and view 51 release authority, Phase 0/1 plans, REA Ticketmaster teardown E13/E17/E18/E19/E20, REA R2–R8 replan, founder-approved progressive trust and one identity/specialized workspaces.
**Scope hierarchy:** This document adds a bounded identity programme. It does not repeal Rules, authorize merges, authorize live identity proofing/KYC, or replace the approved financial ledger/commerce contracts.

## 0. Execution contract and status vocabulary
This is a SOURCE-BASED implementation design. The Owner approved the conceptual direction (Option A: shared Hive Identity + specialized workspaces), and then approved progressive trust. Writing this plan and a subsequent implementer prompt is authorized. No agent has been dispatched merely because this document exists. Every implementation wave requires an explicit Owner GO after source/dependency reconciliation; security, reviewer, merge, staging/UAT, production, live provider, financial, database, and DNS authorities remain separate. Labels:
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

## 11. Work packages, exact dependency and acceptance gates
Each package below is PROPOSED; Owner must approve package denominator and implementation start. Do not parallel edit auth.ts, db.ts, index.ts, proxy or payment sensitive source across agents.

HID-00 REBASE/CUSTODY (P0, no product writes)
- Re-query GitLab main exact SHA and MRs !2/!3/!4/!5, compare branch diffs and statuses; classify accepted/mergable/concurrent, choose integration parent only after Reviewer/Owner approval.
- Read all files in §1, relevant route guards, DB migrations, proof reports and tests; audit current auth/session/profile/portal/finance/gate flows; create current-contract and defect matrix with grep line references.
- Record unresolved product decisions, data migration risks and attempted reproduction; do not alter source until approved gate.
- Exit: exact custody sheet, environment proof, source-to-capability mapping, test inventory, owner decision register and initial independent review; blocked if branch head or acceptance unclear.

HID-01 SECURITY/INFRA PREREQUISITES (P0)
- Independently accept/reconcile MR !3 security fixes before changing auth flow. Preserve its demo guard, rate-limit, portal CAS and order ownership correction. Reconcile MR !4 E0 and MR !5 submissions with clean conflict sequence; do not merge on behalf of Owner.
- Build a hermetic reproducible fixture runner, Mailpit capture, database backup/restore, nonpublic env contract, clean CI lane; baseline engine/consumer/finance tests.
- Exit: all existing tests and negative probes green at accepted parent, no regression, exact source/ref documented. Missing parent GO -> BLOCK.

HID-02 IDENTITY CORE AND SESSION BOUNDARY (P0)
- Add and test additive identity-contact, challenge, session, audit, authenticator and consent contracts. Keep user IDs and current endpoints; introduce BFF cookie behind disabled-by-default feature flag.
- Implement reliable rate limits, challenges, profile API, session list/revoke, logout all; failed login generic and no cleartext verification code.
- Compare dual-route compatibility and security against main; no browser auth token leaked after cookie path activates.
- Exit: identity safety battery, fresh+existing DB migrate and restore, multi-instance token replay and CSRF, old login/transfer pass tests all pass; independent exact-SHA review.

HID-03 CONSUMER EXPERIENCE + PASSKEYS + RECOVERY (P0)
- Complete UI auth screens, verified contact, password recovery, passkeys, explicit recovery setup, My Hive profile/security/preferences, tickets entry, help states and signout.
- Keep existing fan checkout, wallet, transfer, resale and alert APIs. Preserve return-to-checkout and hold expiration honesty. No true guest checkout until GUEST-01 GO.
- Build Mailpit tests, accessible copy and step-up for sensitive actions.
- Exit: desktop/mobile/keyboard/low-bandwidth UAT plus security negatives; no fake verified badges; exact-head independent acceptance.

HID-04 OPERATING ORGANIZATIONS + AUTHORITIES (P0)
- Implement explicit accepted mapping of MR !5 CRM org/source and corporate clients to canonical operating organizations; never auto-merge by similar names or verified email.
- Organization claim/reviewer/invitation/member lifecycle, scoped permissions and denial tests. Keep MR !5 submission state machine isolated from event publication.
- New org and existing client upgrade path behind flag; preserve corporate portal invoices and status.
- Exit: organization anti-impersonation, forged invite, cross-tenant 404, double acceptance, stale grant, suspended org, dual-role denial; independent review.

HID-05 CREW/GATE WORKSPACE (P1)
- Build scoped volunteer staff invitations, shift assignments, device trust and restricted UI. Reuse existing field.ts/pass/edge instead of creating another admission validator.
- Test signed offline, expiry, duplicate scan, sync, revocation, lost device, two events and two shifts. No global staff privilege from temporary invitation.
- Exit: simulated offline + real device UAT at controlled E3, gate/rights invariants, independent review.

HID-06 FINANCE AUTHORISATION (P0 RELEASE BLOCKER)
- Extend financial-view/propose/approve permissions with explicit org boundaries, step-up bound to action/request hash and two distinct people. Reuse payout, clients, PSP/ledger code.
- No live bank/provider integration before separate security/counsel/Owner signoff.
- Exit: every finance negative case, immutable audit, no journal delta on rejected/replayed approval, event/seat invariants, 3-way reconciliation unchanged; independent security/finance review.

HID-07 EXPERIENCE CONSOLIDATION (P1)
- Unify visual system, account navigation, organization switcher, verification center and contextual support; remove generic/inert account controls; preserve public BOH isolation and event discovery.
- No client-side security claim; mobile and accessible authentication; mode switch never changes authorization implicitly.
- Exit: browser matrix, screen-reader/keyboard, snapshot screenshot compare at fixed breakpoints, no broken deep links, international contact forms, offline copy; UX review.

HID-08 INTEGRATION, MIGRATION AND DEPRECATION (P0 RELEASE BLOCKER)
- Build compatibility adapter and migration with checksum, backfill marker, referential integrity, reversible data-level plan, session/token cutover, existing portal-to-human membership mapping with deliberate human verification.
- Do not remove old portal/bearer paths before every dependent consumer is proven migrated. Demo tokens remain unavailable in public/production.
- End-to-end regression: held/pay/issued/refund/claim/resale/corporate settle/gate; no duplicated user/organization/order; cross-tenant denies; backed-up DB restore equality.
- Exit: independent exact-head release-candidate review, migration dry run, rollback drill; production DB migration still separate Owner GO.

HID-09 PROTECTED PREVIEW/UAT/RELEASE READINESS (NO AUTOMATIC PROMOTION)
- Owner-authorized E3 preview only, after E0 tests and independent security review; fictional identities and transactions; no live bank/payment, no personal data in logs.
- Document product metrics, threat model, security review, privacy/legal signoff, measured performance, hardware UAT, backup/restore, support runbook and Owner decision.
- Exit: ACCEPT on exact head, explicit separate Owner release/deploy/migration authorization and verified post-release telemetry; otherwise hold.

Default one specialist owns HID-02/HID-04 cross-cutting schema; independent reviewer separate. Other UI work may parallelize only after stable DTO/contracts; finance/security reviewers must be independent. Proposed programme has 10 packages but is NOT an approved denominator until Owner ratifies it.

## 12. Negative test register — no waiver without recorded Owner/security exception
N01 unknown email vs bad password indistinguishable; N02 failed challenge throttled; N03 expired challenge; N04 reused challenge; N05 cross-user challenge; N06 credential-id duplicate; N07 WebAuthn wrong RP; N08 wrong origin; N09 invalid signature; N10 sign counter anomaly; N11 passkey from revoked user; N12 reset link replay; N13 contact change from stolen session; N14 all-sessions revoke works cross-device; N15 CSRF against state change; N16 cookie attributes and fixation; N17 injected return_to external URL; N18 old bearer after cutover beyond approved coexistence; N19 demo-admin blocked in public; N20 forged XFF cannot evade throttling.
N21 foreign ticket/order read denied without data leak; N22 claim replay refused; N23 transfer while LISTED fails; N24 unpaid/expired hold not revived; N25 claim wrong phone with phone binding; N26 unauthorized private favorite/alert; N27 clickjacking/insecure cross-origin state changes.
N28 researched org auto-claim denied; N29 public submission email verification not org authority; N30 forged authority evidence denied; N31 pending claim cannot publish; N32 wrong tenant membership denied; N33 wrong event scope denied; N34 expired invitation; N35 invitation reused concurrently in two processes; N36 revoked membership with old session; N37 org suspended; N38 same person acting as two approvers denied; N39 arbitrary client portal bearer on staff route denied; N40 corporate cross-client order read 404.
N41 volunteer revoked shift; N42 offline scanner stale/expired manifest; N43 replayed admission; N44 signed sync collision; N45 wrong venue/gate lane; N46 lost device; N47 volunteer escalates staff role; N48 offline event publish forbidden.
N49 finance propose/self-approve denied; N50 expired/replayed step-up; N51 cross-org action fingerprint denied; N52 missing beneficiary validation; N53 no ledger delta on rejected action; N54 forged PSP callback; N55 duplicate webhook idempotent; N56 portal settle REQUEST not settlement.
N57 recovery all factors lost, no silent privileged reinstatement; N58 disconnected form reconnect duplicates none; N59 broken 2G path doesn't lose confirmed server draft; N60 full offline finance mutate fails closed; N61 dark/light/a11y auth surfaces; N62 logout API failure clears browser but locks authorized server state on next validation; N63 time drift/expiry boundary; N64 privacy scrub logs and exports; N65 legacy accounts preserve ticket ownership; N66 migration rollback restores counts/IDs and no role expansion.
Each negative case must have executable script/test reference, expected status and invariant; report PASS/FAIL/BLOCKED, never mark merely covered by UI.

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

**Final binding principle:** Ticketmaster's observed onboarding is the minimum comprehensible journey. TicketHive's differentiator is an inclusive, progressive, risk-proportionate identity and named-authority system built on existing engine/REA contracts. User experience MUST correspond to working behavior, and any permission or money change MUST be independently proven before release.
