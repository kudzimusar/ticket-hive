> **R3 2026-11-27 controlling custody addendum:** Protected main is `6198cfdb455ebadb46a77e798ec4c4150d1a57f0`; prior `a0105a7` references record the 26 November contract baseline, NOT the active source. MR !7 has landed. R3 W0 security regression work is held on a new Draft MR pending independent review. Local full Rust, Docker boot, persistence, PostgreSQL/Mailpit UAT and external providers remain unverified. See `platform/ops/reports/oss-w0-e1-readiness-2026-11-27.md`. No change to Owner release/billing/migration authority.

# TH-OSS-INTEGRATION-01-R2 — environment-first integration & UAT contract

**Updated:** 2026-11-27 · **State:** W0 R3 corrective candidate / E1 host pending · **Source target:** `main@6198cfdb455ebadb46a77e798ec4c4150d1a57f0`.
**Custody:** On 2026-11-26 GitLab main was verified at `a0105a7d`, with the R2–R8 ten-commit fast-forward lineage from `bb284f6` and [pipeline #21](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3116690568) SUCCESS for mirror CI. **Source recovery is no longer an absence-of-code blocker.** Historical LR03 reports were filed before upload and retain their original statements; this update supersedes only their remote-publication status, not their test/acceptance claims.
**Governance:** `RULES.md` (R1–R7), blueprint view 51, `rea-replan-2026-11-25.md`, source-delta matrix and latest LR03 addendum. R2–R8 D-RGO is recorded as approved in the gap matrix; that does **not** automatically approve all new OSS integrations or public/paid environments. Use a bounded Owner GO for implementation and separately approve live external actions and source merges.

## Revised owner outcome (supersedes "audit all candidates, then wait")
Prepare a **working integration-ready development system** around the current TicketHive code. Implement and test every **required integration seam** now that its owner phase and GO are ready; have optional tools installed only in isolated opt-in profiles. When the Owner grants account/API/MCP access, the implementer connects it through **pre-existing provider adapters, typed env contracts, mock fallbacks and automated tests**, not ad-hoc patches. Aim for $0 licence fees and $0 *default* cloud bills, not an untrue promise of $0 telecom/PSP/hosting usage.

**Definition of READY:** fresh clone + one documented bootstrap; healthy local app/engine; deterministic mock providers; fully described per-tool config and secrets path; CI verifies baseline; tests demonstrate one real integration per authorized sandbox rail; approved Owner UAT can launch independently. A documented Compose file alone is NOT READY. Mark individual services `NOT_CONFIGURED | CONFIGURED | BOOTED | WIRED | SANDBOX_VERIFIED | UAT_VERIFIED | RELEASE_APPROVED`.

## The exact current implementation — reuse before installing
| Need | Source on a0105a7d | Reuse contract / gap |
|---|---|---|
| Frontend search/cities/discovery | `src/components/nav/search-bar.tsx`, `src/components/discovery/`, `src/lib/taxonomy.ts` | 3-segment query UI + real event API; measure built-in query performance. Date-range filtering is presently client-side. Only then Meilisearch read-only index / maps |
| Fan account, ownership, transfer | `mini-services/engine-core/src/accounts.ts`, `src/lib/fan-auth.ts` | Password/session/transfer already real; plan WebAuthn; localStorage bearer threat; do not create second identity authority |
| Payment/ledger/wallet | `platform/adapters/`, `platform/ledger/`, `mini-services/engine-core/src/rails.ts`, `platform/pass/` | Reuse four rails and signatures; sandboxes only; ledger is financial authority, no duplicate money records |
| Corporate Box Office | `mini-services/engine-core/src/{venue-editor,portal,clients}.ts`, `src/components/promoter/venue-editor.tsx`, `src/components/clients/portal-view.tsx` | Implemented venue editor, version conflicts, branded tenant portal, session isolation; dnd-kit already installed |
| Partner API + MCP | `mini-services/engine-core/src/partners.ts`, `src/components/apis/developer/` | Existing `POST /api/mcp` with `search_events`, `get_event`, `preview_pricing`; signed outbound partner webhooks; scoped API keys. Harden/contract-test, do **not** build another MCP domain authority |
| Channel order state | `mini-services/engine-core/src/channels.ts`, `src/components/channels/` | WhatsApp/USSD share order engine; adapt delivery only after provider sandbox, avoid second checkout |
| Local infra/CI | `platform/ops/docker-compose.dev.yml`, `Caddyfile`, `.gitlab-ci.yml` | Existing file uses open host ports and `latest` tags, PostgreSQL example password; TrailBase commented. Mirror CI green does not prove production build, full Rust battery, licensed OSS or external-provider UAT |
| Evidence | `platform/ops/reports/rea-gap-closure-*`, `platform/ops/research/rea-gap-closure-matrix-2026-11-25.md` | 68/68 A10 checks and 11/11 LR03 rechecks reported with source evidence; 12 live API classes of 13 (Data Feeds absent). Review previous reports, do not rebrand as independently accepted release |

## Environment target: four tiers, progressive enablement
| Tier | Target | Running services / security | Outcome |
|---|---|---|---|
| **E0 — local core** | Developer laptop / private build agent | Next/Bun app + Bun engine-core on ports 3000/3021; local fixture SQLite for projection; isolated PostgreSQL test ledger when relevant; Caddy optional; Mailpit local sink; mock PSP/channel/webhooks; no real keys; loopback only | Fully reproducible build/test without any external account |
| **E1 — local integration** | Same host, Compose profiles | Opt-in `search` (Meilisearch), `maps` (MapLibre client with verified tiles), `mail` (Mailpit), `ai` (Ollama), `metrics` (minimal uptime/metrics), `analytics` (existing Metabase stack). Never start every candidate by default | Test actual adapters, fallback, incremental indexing, timeouts, shutdown, resource limits |
| **E2 — restricted provider sandbox** | Dedicated private staging/test namespace | Same source, controlled test identities and event fixtures, approved PSP sandbox + Meta WhatsApp dev + test email sender + any named external MCP server; read-only bank/PSP reports as needed; dedicated secrets store | Automated integration and positive/negative provider contract verification, with evidence |
| **E3 — owner UAT** | Access-controlled web preview + real physical scanner/low-end Android/iPhone | HTTPS domain, authenticated tester accounts, fixture-only event data, tested rollback, synthetic transactions, loss-of-network drills; protected by least-privilege policies | Owner signs off journeys individually; NEVER equivalent to production or live settlement |

Do not create E2/E3 hosting, DNS, certificates or bills without separate Owner authorization; prepare templates and recipes now. Design ports, resource budget and Compose profile boundaries based on measured host OS/CPU/RAM/architecture, not guesses.

## Environment automation deliverables (W0, owner-authorized)
1. `platform/ops/compose.oss.yml` with pinned image versions/digests and explicit profiles. Propose as overlay of existing dev compose; tighten insecure ports/secrets and document migrations. Include healthy start/stop, nonroot and memory caps wherever feasible.
2. `scripts/oss/bootstrap.sh` (idempotent, checks prerequisites, versions, lockfiles, ignores, disk resources; NEVER asks for live credentials), `scripts/oss/doctor.sh` (read-only service/port/health/license/config diagnostics, redacted output), `scripts/oss/test.sh` (unit + integration + browser smoke + security baseline), `scripts/oss/teardown.sh` (non-destructive by default).
3. Typed `platform/ops/environments/.env.oss.example` with all canonical environment keys used by actual adapters. Future secrets: private local ignored file, protected environment variables or approved external vault. No inline real values, no client-exposed sensitive `NEXT_PUBLIC_*` fields.
4. Provider interface abstraction `mock | sandbox | disabled` first for all external rails; explicit `live` prohibited without separate production GO. Use feature flags for search/AI/notifications and graceful failure; no hard dependency in checkout on AI/maps/analytics.
5. Document service startup, resource usage, network egress and backup/restore. Clean reproducible host run and GitLab CI jobs with precise success/failure states; coordinate Issue #1. Do not skip Rust fmt/clippy/tests, engine compile/smoke and production web build where runner permits.
6. `platform/ops/integrations/owner-access-matrix.md` and `platform/ops/integrations/access-manifest.example.yml` are the onboarding authority for external accounts, MCP servers, test users, domains, callback URLs, UAT devices and approvals. Add one row for every **required** external provider and every deployed component. These contain no credentials.

## Distinguish engineering-agent tools from TicketHive product integrations
There are **two separate access planes** and neither implies permission on the other:
- **Build-time implementer tools (Agent Plane):** GitLab repository and MRs, local dev host/terminal, approved CI runner, test browser, documentation, code-review tools, selected read-only external MCP services for research/testing, secure secrets-vault **references** and explicit permission grants. The Owner can supply agent-access invitations. Access is scoped, expires when task ends, and is never used to promote code, change billing or view customer data unless expressly permitted. Tool connectivity inside ChatGPT or another agent product is **not automatically a credential or runtime connector available to TicketHive**; agent must prove authenticated access in its own execution environment.
- **Product runtime integrations (Application Plane):** TicketHive `POST /api/mcp` read-only discovery endpoint, external runtime MCP tools, PSP/WhatsApp/USSD/emails, maps, analytics and AI. Each integration gets a vetted adapter, server-side auth, data-flow contract, environment key names, mock, sandbox and UAT results. **Never pass an engineering agent's personal access token into the app's runtime.**

Access lifecycle for either plane: `IDENTIFIED → MINIMAL_SCOPE_APPROVED → CONNECTED_TO_CORRECT_ENVIRONMENT → HEALTH_PROBE → AUTHORIZATION_NEGATIVE_TEST → UAT EVIDENCE → REVOKE/ROTATE`; proof and costs recorded separately. Do not auto-install or invoke third-party MCP servers based solely on untrusted docs or tool descriptions; review their permissions and data paths first.

## External API / MCP integration life cycle
`NEEDED → ACCOUNT_REQUESTED → ACCESS_GRANTED_SECURELY → SANDBOX_CONFIGURED → CONNECTIVITY_VERIFIED → CONTRACT_TEST_PASS → NEGATIVE_TEST_PASS → OWNER_UAT_PASS → PRODUCTION_GATE_HELD/APPROVED`.
For each:
- Owner provides account membership, sandbox enablement, server/client IDs **without secret values in GitLab/public chat**, allowed API scopes, official docs, sandbox callback restrictions, quota/fees and region-specific availability. Agent configures credentials securely when permissions exist; agent **does not** obtain access by guessing or using reused accounts.
- Record `provider_id, version, credentials_location_reference, environment, scopes, data controller, endpoint, transport, webhook signature, inbound/outbound routing, rate-limit/retry, data retention, fee ceiling, test fixture, smoke evidence, expiry/rotation, owner approvals`.
- External MCP: list server URI/stdio transport + OAuth/API key scopes, protocol/tool discovery, threat model (prompt injection/tool permissions), network reachability, action classification read-only/write/money, allowlist and audit logs. Internal TicketHive MCP remains the **canonical** read-only discovery API and cannot execute checkout, ledger writes or payouts merely by attaching external MCP.
- PSP callback and partner webhook signing tests must use independently generated **test** secrets, tamper/replay/refund/idempotency tests, separate tenant boundary and three-way ledger reconciliation. Outbound webhooks cannot target metadata/internal service ranges (SSRF) or insecure endpoints in shared stages; local sink exception explicit.
- No public/static hosting of source archives, reports containing bearer tokens, API keys, credit-card/identity material or confidential UAT evidence. Preflight `platform/ops/ci/artifact-leak-check.sh` and Gitleaks.

## Dependencies and gates
- **Immediate:** reconcile GitLab `main@a0105a7d`; verify ten-commit fast-forward and fresh CI, independently review LR03 security and remaining production holds, prepare provider onboarding templates. R2–R8 D-RGO reported in matrix; confirm separate Owner GO for OSS W0. This doc is preparation, not an implicit lift of original build/merge controls.
- **W0/E0** first: executable core + mock integrations, no Owner accounts needed.
- **W1/E1** then: opt-in free local tools; real search/map/AI only when requirement/test ready, no paid keys.
- **W2/E2**: connector sandbox tickets issued per provider after access arrives; each is a bounded MR.
- **W3/E3**: UAT only after site/device and privacy security gates; no live payment or business messaging traffic unless specially approved.
- **W4**: harden gaps (staff demo tokens, localStorage tokens, distributed rate limits, WebAuthn, reminder delivery, missing data feeds) with exact R2–R8 mapping and owner-approved order; avoid making staff SSO a PWA checkout prerequisite.

## Nonnegotiable acceptance
- **Operational proof**: service starts, can be called through application code, returns expected data, restarts and falls back safely; monitor/CI verifies. A running Docker container isn't integrated.
- **Financial invariant**: signed callback → exactly-once receipt → authorized right issuance; replay/tamper fails; financial PostgreSQL ledger sole authority. No PII or payments through external AI/MCP.
- **Evidence and ownership**: one topic branch / Draft MR per bounded work package, base/head SHAs, build/test logs, negative tests, dependency licence/SBOM, costs, secrets-protection check, rollback, independent `ACCEPT / REMEDIATE / BLOCK` disposition.
- **Goal fidelity**: TicketHive's ZW/ZA wave 1, 51-view blueprint and R2–R8 parity take precedence over generic demo implementations. **No parallel platform**.
- **Continuity**: update Issue #2, agent roster, exact source head, blockers, UAT matrix, next authorized action and latest handoff after each stage.
