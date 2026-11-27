> **E1 licence/security correction (2026-11-27):** Do NOT boot the currently configured Mailpit `v1.21.0` image; upstream `v1.34.0` (17 November 2026) fixes GHSA-v887-64wg-qqc9, and exact image digest/SBOM scan are still pending. The mutable `redpandadata/redpanda:latest` image is held: Redpanda 26.3.1+ Community Edition is proprietary/free-under-conditions, not OSI-approved open source (50-core organization-wide limit). Keep `outbox` OFF. See [R3 readiness report](../reports/oss-w0-e1-readiness-2026-11-27.md). These are **source-verified holds**, not proof of installed or booted services.

> **R3 SOURCE-TRUTH UPDATE — 2026-11-27 (supersedes historical readiness narrative below):** The consolidated, protected GitLab main is `6198cfdb455ebadb46a77e798ec4c4150d1a57f0`; convergence MR !7 is merged. Main pipeline #3122086025 succeeded in its **configured** 15-job battery, but does NOT run Rust fmt/clippy/tests, real Docker services, PostgreSQL/Mailpit backup-restore or UAT. The R3 W0 security correction is an **unmerged Draft MR candidate**, not an accepted runtime. Historical `bb284f6` and `a0105a7` baseline paragraphs below remain preserved for audit purposes; they are NOT current status. See [R3 readiness report](../reports/oss-w0-e1-readiness-2026-11-27.md) and [access manifest](../integrations/access-manifest.example.yml).

# TH-OSS-INTEGRATION-01 — complete open-source technology register
**Stage:** W0 CORRECTIVE CANDIDATE / E1 HOST BLOCKED · 2026-11-27 · [controlling Issue #2](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2)
**GitLab inspection baseline:** `main@6198cfdb455ebadb46a77e798ec4c4150d1a57f0` (historical `bb284f6` and `a0105a7` retained in prior reports).
**Governing precedence:** `RULES.md` R1–R7; 51-view venture blueprint; Phase 0 / Phase 1 plans; `rea-tm-teardown-2026-11-25.md` (E1–E20); `rea-replan-2026-11-25.md` (DRAFT, founder sign-off outstanding); source recovery gate TH-REA-SOURCE-RECOVERY-01.
**Historical 2026-11-25 NO-BUILD finding (superseded):** The R2–R8 candidate was then not recovered; source is now consolidated on main. This register remains **not evidence of runtime, full Rust/Compose tests, licence certification or Owner UAT**. R3 permits only the bounded local W0 correction on an isolated Draft MR.

## Hard rules
1. Reuse the existing `platform/engine` atomic holds, `platform/ledger` PostgreSQL financial authority, `platform/adapters` PaymentRail (Paynow, Paystack, Stripe, PayPal), `platform/pass` signing/rotation, `platform/edge` offline scanner contracts and `mini-services/engine-core`. New OSS products never become independent commerce, money, ticket-rights or identity authorities.
2. Web/PWA is first: R2 shell → R3 discovery → R4 accounts → R5 commerce → R6 event/queue → R7 resale → R8 Box Office/client APIs. No tool may reshuffle approved product sequencing. R2/R3 fact IDs E1–E10; R4 E13/E17/E18; R5 E15/E16; R6 E11–E13; R7 E13/E14; R8 E19/E20.
3. **Decisions below are target choices, not installed state.** `KEEP` existing code/config; `INTEGRATE` when upstream phase & signed-off gate open; `EVALUATE` only if requirement gap measured; `REFERENCE` clean-room research; `DEFER` conditional; `NO_PARALLEL` avoid duplicate competing system.
4. Each tool requires official upstream repo URL, exact immutable version/image digest, SPDX licence + obligations (commercial use, GPL/AGPL/OSL/network copyleft, EE/community features, model-weight licence), SBOM, CVE and maintenance review, CPU/RAM/disk/backup estimates, cash cost, test evidence and rollback. **No `latest` in implementation.** Blank claims are `UNVERIFIED`, not PASS.
5. GitLab repository is public. Never commit API keys, credentials, personal data, document images, bank exports, signing seed, emulator fixtures tied to people or sensitive security findings. Sandbox/mock data and local-only ports; GitLab protected/masked variables only after separate approval.
6. Free software ≠ free operations. External payments, WhatsApp delivery, telecom SMS/USSD, bank safeguarding, merchant onboarding, mail deliverability, commercial maps SLA, GPU hardware and regulatory compliance are external-cost/approval lines.

## Verified repo footprint on baseline (presence is not functional acceptance)
| Domain | Source evidence | Inference limit |
|---|---|---|
| Consumer web + existing drag/drop | `src/app/`, `src/components/fan/{home-page,seat-map,fan-journey}.tsx`; `package.json` already lists `@dnd-kit/*` | No new seat-layout framework needed until gaps measured |
| Operational/reference engine | `mini-services/engine-core/src/`; `platform/engine/`; `src/app/api/engine/[...path]/route.ts` | Proxy and domain source present; no current end-to-end certification |
| Payment adapter / financial ledger | `platform/adapters/src/{paynow,paystack,stripe,paypal}.rs`, `platform/ledger/` | Retain sole payment and ledger ownership |
| Passes + scanners | `platform/pass/`, `platform/edge/`, `src/components/fan/passes-view.tsx`, `platform/ops/field-kit/` | ZXing can be a reader, never the admission authority |
| Channels, corporate, APIs | `src/components/{channels,clients,apis,promoter}/`; `platform/ops/blueprint-amendments/amendment-01-partner-platform-api-program.md` | Extend existing order flow and partner contracts |
| Database / dev | `platform/ops/docker-compose.dev.yml`: PostgreSQL, Redpanda, ClickHouse, Metabase; TrailBase commented out | PostgreSQL is available as a *configuration*, not proof of running DB; no verified TrailBase instance |
| CI / deployment | `.gitlab-ci.yml`, `Caddyfile`, `platform/ops/infra`, `platform/ops/ci/run-ci.sh` | Mirror CI #18 green; full Rust/build/drill gap tracked by Issue #1 |

## P0 — retain source and make it safe (first dependency package)
| Tool (upstream) | Decision | Integration contract / evidence to produce |
|---|---|---|
| [Rust engine](https://www.rust-lang.org/) + existing TrailBase/SQLite strategy | KEEP | Preserve Rust service architecture, TrailBase operational projection and RBAC; audit TrailBase [OSL-3.0](https://trailbase.io/license/) obligations before deployment; fix any divergence only via approved R2–R8 source |
| [PostgreSQL](https://www.postgresql.org/) | KEEP | Only ledger financial posting authority; migrations reviewed and reversible; no `prisma db:push --accept-data-loss` on financial DB |
| Existing Paynow / Paystack / Stripe / PayPal adapter code | KEEP | Preserve `PaymentRail`; signed callback verification, idempotency, immutable receipts, 3-way recon; provider sandbox fees/terms separate |
| [GitLab](https://docs.gitlab.com/) + [GitLab Runner](https://docs.gitlab.com/runner/) | KEEP / EVALUATE runner | GitLab source custodian; consider self-managed runner only after isolation/maintenance/runner trust review; no CI secrets on public unprotected jobs |
| [Caddy](https://caddyserver.com/) | KEEP | Keep existing `Caddyfile`; document HTTPS/reverse proxy, local loopback, no open admin ports |
| [Restic](https://restic.net/) | INTEGRATE after G0 | Encrypted local/dev-backup workflow with mock-only data, successful restore test, off-machine recovery plan; never back up raw sensitive evidence into repo |
| [pgBackRest](https://pgbackrest.org/) | EVALUATE when PostgreSQL persistence hardened | PITR/WAL integrity/restore drill; owner sign-off on production recovery target |
| [Gitleaks](https://github.com/gitleaks/gitleaks) | INTEGRATE after G0 | Secret scanning with fail-on-real-leak, scope entire Git history where feasible; do not log actual values |
| [Trivy](https://github.com/aquasecurity/trivy) | INTEGRATE after G0 | SBOM/dependency/container scans with severity policy and exception audit |
| [Playwright](https://playwright.dev/) | INTEGRATE after G0 | Browser flows R2–R8 + access control; real/fixture backend clearly labeled; 320–390px mobile/keyboard |
| [k6](https://grafana.com/oss/k6/) | KEEP/EVALUATE | Reuse existing `platform/ops/loadtest/` scripts; independently verify runner/version and load envelopes, no live on-sale traffic |
| [OWASP ZAP](https://www.zaproxy.org/) | EVALUATE | Authenticated automated security scanning against local fixture only, no public target without approval |
| [Mailpit](https://github.com/axllent/mailpit) | INTEGRATE after patched image / digest review | Mail sink in dev/test; no outbound external delivery; receipt, transfer, account verify and negative-path assertions |
| [Uptime Kuma](https://github.com/louislam/uptime-kuma) | INTEGRATE later P1 ops | Minimum synthetic health endpoints; no publicly exposed admin |
| [Prometheus](https://prometheus.io/) + [Grafana OSS](https://grafana.com/oss/grafana/) | EVALUATE / INTEGRATE at reliable-hosting gate | Metrics for queue, hold TTL, PSP errors, webhook dedup and ledger invariant alerting; review Grafana AGPL licence; avoid high-cardinality personal labels |

## P1 — consumer R2/R3/R4/R6, after owner approvals and G0–G2
| Tool | Decision | Why / where / proof |
|---|---|---|
| [Meilisearch Community](https://github.com/meilisearch/meilisearch) | INTEGRATE only after native-search gap is benchmarked | R2 E2 + R3 E8–E10 event/artist/venue/city taxonomy; read-only index projected from canonical event DB, event publication/revocation updates, typo/location/date/permission tests; MIT CE, *not EE* |
| [Typesense](https://github.com/typesense/typesense) | EVALUATE alternate | One search engine maximum; assess GPL-3.0 obligations + actual search benchmarks, not both engines |
| [MapLibre GL JS](https://maplibre.org/) | INTEGRATE R3 | Event and venue maps fed by canonical venue records; low-data fallback, accessibility, latitude/longitude privacy constraints |
| [OpenFreeMap](https://openfreemap.org/) | INTEGRATE/EVALUATE tile source | Public free tier or self-host; review commercial use, ToS, attribution, tile availability/cache policies; no paid map key silently provisioned |
| [OpenStreetMap](https://www.openstreetmap.org/) | KEEP as data ecosystem | Map attribution/ODbL, geocoding and usage policies separately verified; not a free bulk-geocoding API |
| [dnd-kit](https://github.com/clauderic/dnd-kit) | KEEP | Already in `package.json`; later R6/R8 venue-layout editing; inventory locks stay in Rust |
| [ZXing Browser](https://github.com/zxing-js/browser) | INTEGRATE later R6/offline drill | Scan QR in PWA with camera permission; pass code to existing signed validation engine; camera-offline, replay/revocation and no-network tests |
| [TrailBase Auth](https://trailbase.io/) | KEEP/EVALUATE | Audit actual auth source before claiming running TrailBase; no competing NextAuth+TrailBase identities; R4 real-session remediation |
| [SimpleWebAuthn](https://github.com/MasterKale/SimpleWebAuthn) | INTEGRATE R4 | Passkey registration/login via existing identity authority; RP origin, challenge TTL/replay/cross-account tests; server-side attestation policy |
| [web-push](https://github.com/web-push-libs/web-push) | INTEGRATE after R4 consent | Saved-event/on-sale alert delivery; opt-in/out, unsubscribe, no private data in payload |
| [Swagger UI](https://github.com/swagger-api/swagger-ui) | INTEGRATE R8 partner docs | View generated contracts from authenticated source of truth; no anonymous sensitive partner endpoints |
| [OpenAPI Generator](https://github.com/OpenAPITools/openapi-generator) | INTEGRATE R8 | SDKs from pinned/tested partner APIs in existing amendment 01, with backward-compatibility tests |

## P2 — operations/commercial/AI (one capability need at a time)
| Tool | Decision | How to use without a second authority |
|---|---|---|
| [Payload CMS](https://github.com/payloadcms/payload) | EVALUATE R3 editorial | Headless guides/artist content only if existing authoring inadequate; never inventory/price/seat authority |
| [Ollama](https://github.com/ollama/ollama) | INTEGRATE optional local AI | Provider-neutral internal AI interface; CPU-friendly local model for prototypes; model-weight commercial licence, cost, prompt injection and no personal/PSP data |
| [NVIDIA Build / NIM](https://build.nvidia.com/) | EVALUATE development only | Allowed sandbox quota/terms; not presumed free production or OSS; use same provider interface |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | INTEGRATE optional voice | Bounded upload/stream STT for search, local device quality & consent, test ZW/ZA accents and languages |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | EVALUATE alternative local serving | Low-RAM inference if Ollama unsuitable; not parallel production orchestration |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | EVALUATE STT alternative | Compare latency/accuracy before choosing one transcription runtime |
| [LibreTranslate](https://github.com/LibreTranslate/LibreTranslate) | EVALUATE translation API | Self-host, test target-language availability, AGPL compliance and real user translation accuracy |
| [Argos Translate](https://github.com/argosopentech/argos-translate) | EVALUATE offline translation | Same language quality gate; one supported translation strategy |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) | EVALUATE document parsing | OCR is not KYC, age verification or AML; legal/storage gate and negative tests |
| [Qdrant](https://github.com/qdrant/qdrant) | DEFER | Only after semantic retrieval scale cannot use simpler existing indexes |
| [LibreChat](https://github.com/LibreChat-AI/LibreChat) | DEFER internal only | Optional staff experimentation, never customer authority or PII sink |
| [Chatwoot](https://github.com/chatwoot/chatwoot) | EVALUATE support | Adapter to existing cases/clients, channel permissions and opt-in; assess CE feature limits |
| [RapidPro](https://github.com/rapidpro/rapidpro) | EVALUATE channel orchestration | Existing WhatsApp/USSD order-state machine remains canonical; AGPL and provider charges review |
| [Jasmin SMS Gateway](https://github.com/jookies/jasmin) | EVALUATE when telecom contract exists | SMPP/HTTP adapter; operator connection charged, no free SMS promise |
| [Postal](https://github.com/postalserver/postal) | DEFER real mail | Production email requires IP reputation, deliverability, abuse management and hosting |
| [listmonk](https://github.com/knadh/listmonk) | EVALUATE R5 campaigns | Consent-only fan marketing export, source-of-truth profile/opt-out reconciliation; AGPL licence |
| [Metabase](https://www.metabase.com/) | KEEP (configured) | Compose service present, but readiness not certified; read-only ledger-derived views; separate app DB and permissions; no write authority |
| [Umami](https://github.com/umami-software/umami) | EVALUATE analytics | Anonymous/consented funnel metrics; no payment/token capture |
| [GlitchTip](https://glitchtip.com/) | EVALUATE diagnostics | Error reporting with payload scrubbing, retention policy and self-host cost |
| [Activepieces Community](https://github.com/activepieces/activepieces) | EVALUATE automation | Non-financial back-office automations only; MIT CE feature scope verified |
| [Windmill](https://github.com/windmill-labs/windmill) | EVALUATE alternative workflow | Choose one automation backend; AGPL/community vs commercial restrictions |
| [Coolify](https://coolify.io/) | DEFER to first self-host host | Hosting control plane, not required for local dev or an existing functioning Caddy path; no server provision without approval |

## P3 — conditional enterprise/scale/alternatives; *do not deploy speculatively*
| Tool | Decision | Trigger and non-negotiable boundary |
|---|---|---|
| [vLLM](https://github.com/vllm-project/vllm) | DEFER | Measured throughput + funded GPU, same AI adapter; model licence separately |
| [Keycloak](https://www.keycloak.org/) | DEFER | Required enterprise workforce SSO; no parallel consumer auth database |
| [ZITADEL](https://github.com/zitadel/zitadel) | EVALUATE alternative IAM | Compare Keycloak; current AGPL/community obligations; do not run both |
| [OpenFGA](https://openfga.dev/) | DEFER | Verified multi-venue/multi-org relationship-policy complexity; retain domain authz checks |
| [Hyperswitch](https://github.com/juspay/hyperswitch) | EVALUATE only | Verify actual Paynow/Paystack/Stripe/PayPal methods, refunds, callbacks, idempotency and audit with sandbox; do not replace Rust PSP adapters/ledger without owner architecture decision |
| [pretix](https://github.com/pretix/pretix) | REFERENCE | Clean-room UX/process study only; AGPL/core additional licence terms, no code copying |
| [Alf.io](https://github.com/alfio-event/alf.io) | REFERENCE | Clean-room organizer flow study; no new ticketing engine |
| [Eventyay](https://github.com/fossasia/eventyay) | REFERENCE | Clean-room operations and scheduling study |
| [EspoCRM](https://github.com/espocrm/espocrm) | EVALUATE R8 | External CRM only when existing `src/components/clients` insufficient; client identities, retention and sync conflict protocol |
| [Twenty](https://github.com/twentyhq/twenty) | EVALUATE CRM alternative | Choose one CRM; AGPL/commercial licence review |
| [mailcow](https://github.com/mailcow/mailcow-dockerized) | DEFER | Separate full mail server/admin burden, not needed to test receipts |
| [SeaweedFS](https://github.com/seaweedfs/seaweedfs) | DEFER | S3-compatible media only after measured object-volume and ops review; preserve existing object API |
| [Valkey](https://valkey.io/) | DEFER | Shared cache only after consistency-safe measure; never authoritative seat/hold state |
| [NATS](https://nats.io/) | EVALUATE | Existing transactional outbox first; later event-bus switch after replay/idempotency benchmarks |
| [Apache Kafka](https://github.com/apache/kafka) | EVALUATE Redpanda alternative | Strict OSI policy + evidence of migration worth operational cost |
| [Redpanda](https://github.com/redpanda-data/redpanda) | DEFER / LICENCE HOLD (current 26.3.1+ CE is not OSI open-source) | Currently in dev Compose, licensing not automatically OSI; do not rewrite outbox/broker without tested requirement |
| [MinIO](https://github.com/minio/minio) | NO_NEW_DEPLOY | Legacy/archive-risk noted in catalogue; retain working S3 API, prefer evaluation of maintained alternatives |
| [Grafana/Prometheus expanded observability](https://prometheus.io/) | DEFER expanded footprint | Integrate after baseline health metrics and on-sale load/cost need |

## Required per-tool line-items before adoption
For EACH item above create/update these fields, even for REFERENCE/DEFER:
`id | R-phase | blueprint view | E# or NOT_APPLICABLE | existing exact path | existing verified behavior | chosen tool | official repo/URL | immutable version/digest | SPDX/license obligations | source/changes | KEEP/INTEGRATE/EVALUATE/REFERENCE/DEFER/NO_NEW_DEPLOY | endpoints+auth+data owner | no-cost runtime requirements (CPU/RAM/disk) | third-party fees | data-protection risk | test evidence | rollback | reviewer disposition`.
Never silently turn a named candidate into an active container. Tests use mock-provider or sandbox fixtures; financial/provider contracts remain external and fee-bearing.

## Authorisation and readiness
- `G0` source custody + founder sign-off: **BLOCKED**. Recovered R2–R8 source is not in GitLab main; no code changes permitted by this plan.
- `G1–G6`: **NOT_STARTED**; this register is a prepared backlog.
- Accepted packages: `NOT_BASELINED` (founder has not approved OSS work-package denominator).
- Next authorized action: owner-approved recovery and independent reconciliation of final R2–R8 source, followed by explicit founder replan decision.
