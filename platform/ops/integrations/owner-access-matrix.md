# TicketHive integration access and UAT onboarding register
**Status:** TEMPLATE — NO ACCOUNTS REQUESTED, NO CREDENTIALS STORED · **Work item:** [#2](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2)

This is the **Owner/agent handshake**. The implementer prepares adapters, env flags, local mock fixtures, test scripts and exact requests. The Owner enables accounts/sandboxes and invites explicitly authorized staff. **Do not paste tokens, passwords, signing keys, seed phrases, merchant secrets or personal details into this public GitLab repo, its issues, ChatGPT or CI logs.** Use approved least-privilege secrets channels, record only the vault reference/status.

| Priority | Provider/account | What agent must have ready before requesting access | What Owner supplies/approves | How to prove connection | Fee boundary |
|---|---|---|---|---|---|
| E0 P0 | Implementer agent MCP/tools access (build plane) | Allowlisted agent tool names, read-only/writable scopes, test workspace, audit logging, expiry | Owner invites implementer to specific GitLab/CI/dev-box/approved MCP providers; no shared personal credentials | Agent executes read probe and constrained write in isolated task branch, denied unauthorized mutations, records revocation | Service/API quota and per-call costs |
| E0 P0 | GitLab project + CI runner | Tested source checkout at `6198cfdb455ebadb46a77e798ec4c4150d1a57f0`, CI scripts, sanitized artifact log, bounded job timeout | Approved implementer/reviewer membership; optional trusted self-host runner | Exact HEAD, lint, tsc, Rust, build, tests, secret checks | GitLab quotas/runner hardware |
| E0 P0 | Developer machine / private runner | OS/arch/RAM/disk prerequisite checker, loopback ports, install docs, opt-in Compose | Host access/location, Docker permission, allowed resource budget | Bootstrap + doctor + teardown, reproducible on fresh clone | Local machine/electricity |
| E0 P0 | Internal dev database | SQLite fixtures + isolated PostgreSQL ledger, seed/reset + restore drill | No external account by default; permission for local fixture-only data | Postings and reconciliation invariants on isolated fixtures | $0 software; disk |
| E0 P0 | Domain/mail capture | Mailpit local SMTP sink, receipt templates and tests | No email account for Mailpit | Receipt/verify/transfer mail captured without sending | $0 software |
| E1 P1 | Search/venue maps | Meilisearch index adapter, MapLibre view, tile attribution, event sync tests | Public tile provider acceptance or optional permitted hosting | Search freshness/delete, map venue and offline fallback | Self-host RAM, tile provider limits |
| E1 P1 | Local AI/voice | Provider abstraction with disabled/mock, Ollama and whisper.cpp test harness | Permitted models/weights and workstation hardware; optional NVIDIA dev key later | Response/time/memory + language quality, privacy and fallback | Local CPU/RAM/GPU or provider quota |
| E1 P1 | Fan/passkey/test notification | WebAuthn RP-ID/origin docs, local HTTPS method, in-app opt-in; Mailpit ready | UAT domain/origin and passkey recovery policy | WebAuthn challenge and replay/expired/cross-user negative tests | Domain/HTTPS host if external |
| E2 P1 | Paynow Zimbabwe | Adapter test-mode, callback simulator, reconciliation fixture | Paynow test merchant access, scopes, allowed callback URL | Intent→signed webhook→ledger→pass; retries, duplicates, refund | Merchant processing costs if live |
| E2 P1 | Paystack South Africa | Existing Paystack sandbox adapter + SA methods test matrix | Paystack test merchant credentials/ownership/region/method approvals | ZA payment/recon/method-specific checks | Transaction fees live |
| E2 P1 | Stripe international | Existing test-mode PaymentIntent/webhook adapter | Stripe **test** account access, webhook registration approval | Signed event, retries, disputes/refunds, amount and currency controls | Charges live |
| E2 P1 | PayPal diaspora | Existing sandbox Orders adapter / callback tests | PayPal developer sandbox app access, test buyer/seller | Auth/capture/refund/reconciliation negative checks | Charges live |
| E2 P2 | WhatsApp Cloud API | Existing `channels.ts` order state, webhook verification, fixture emulator | Meta Business developer/test app, sandbox number and webhook allowlist | Receive inquiry→hold→payment reference; webhook spoof/replay refusal | Meta/provider fees beyond tests |
| E2 P2 | SMS + USSD network | Existing channel contract with RapidPro/Jasmin alternative mocked | Licensed provider account, numbers/shortcode, region/usage approval | Multi-turn order/timeout/replay and receipt delivery on test code | Telecom usage and shortcode charges |
| E2 P2 | Transactional email | Provider-neutral SMTP/API transport and mail templates (Mailpit first) | Approved sender domain, DNS/SPF/DKIM/DMARC control, test provider credentials | Delivery, unsubscribe/complaint and retry tests; never use real fan addresses in test | Hosting/reputation/deliverability |
| E2 P2 | External MCP servers | Registry, explicit trusted-server allowlist, OAuth scopes, read-only tool discovery, timeout audit | Approved provider/server URI, scopes and secure auth; business purpose per tool | Handshake/tools list + authorized invocation/denied write call, audit | Provider-specific |
| E2 P2 | TicketHive internal MCP / Partner API | Reuse `partners.ts` and /api/mcp, key issue/revoke; signed partner webhook test sink | Approved first external partner tester and test callback endpoint | search_events/get_event/preview_pricing, rate limits, key revoke, tamper | Local software $0 |
| E2 P2 | Analytics/CRM/support | Opt-in Metabase/Umami/Chatwoot read-only integration, events anonymization | Role-restricted operator/tester accounts when scope approved | No raw PII leakage, retention policy, tenant isolation | Host/ops and paid service tiers |
| E3 P1 | Device UAT + preview | Test matrix, protected preview, test-event fixtures, screenshot/trace capture w/o secrets, offline drill kit | UAT reviewers, dedicated low-end Android/iPhone, venue scanner/camera, approved protected URL | Full fan/BOH/portal/channel checkout, offline admit, refunds, accessibility and tenant negative tests | Devices + hosting |
| Later P3 | Production hosting, bank, legal/regulatory and settlement | Separately approved launch architecture, AWS/Coolify comparison, DR and rollback | Licences/contracts, bill ceiling, banking/PSP production GO, DNS certificates | Production readiness certification, never inferred from sandbox | Real costs unavoidable |

## One request at a time
For any access request, the agent files this **redacted** template before the Owner is asked to act:
```
REQUEST_ID:
WORK_PACKAGE / R-PHASE / SOURCE_SHA:
PROVIDER / ACCOUNT & PURPOSE:
ENVIRONMENT: local | test | protected-UAT
PERMISSION SCOPES NEEDED (least privilege):
OWNER ACTION: create account | invite agent | approve sandbox | DNS | callback | device
SAFE CALLBACK URL / DOMAIN (if approved):
COST/QUOTA: $0 expected | unknown | billable (owner GO required)
CREDENTIAL HANDOFF: approved vault reference ONLY, never raw value
SUCCESS PROBE: concrete endpoint / expected test result
NEGATIVE TEST: invalid key | expired token | cross-tenant | replay | outage
ROLLBACK/REVOCATION: how to disable token, callback, service safely
EVIDENCE PATH/DATE + NEXT ACTION:
```

## UAT acceptance buckets (no fabricated completion)
- **Consumer**: location/category/date search, saved events, true user login, event/seat/queue/all-in total, payment sandbox, ticket/wallet/pass and transfer; mobile low-bandwidth.
- **Admission**: camera off/denied, online and offline, expired or revoked pass, duplicate in same lane vs cross-lane, 8h battery drill as specified.
- **Promoter / Box Office**: event/venue editor, optimistic concurrency, locked venue, tenant isolation, POS cash workflows, reports.
- **Corporate / partner**: branded portal tenancy, signed partner webhooks, API key issuance/revocation, MCP read-only calls and out-of-scope denial.
- **Payments / money**: every authorized sandbox provider, webhook signatures, replay/idempotency, quote/ledger parity, refunds/chargebacks and three-way recon.
- **Security / privacy**: static BOH demo token disabled in restricted environments, HttpOnly/session strategy decision, MFA/passkey lifecycle, XSS/CSRF/SSRF checks, backup restore, secrets scrub, PII-retention proof.

Each bucket has states `NOT_READY / LOCAL_PASS / SANDBOX_PASS / UAT_PASS / BLOCKED`, attached exact SHA, test-data proof, and a separate Owner verdict. Do not call UAT 'passed' before Owner-representative testing.
