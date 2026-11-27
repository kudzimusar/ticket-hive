# TH-OSS-INTEGRATION-01-R3 — W0 corrective evidence and E1 host-readiness first return

**Captured:** 2026-11-27 JST · **Source:** protected main `6198cfdb455ebadb46a77e798ec4c4150d1a57f0` · **Candidate:** `oss/th-oss-integration-01-r3-w0-security-20261127` · **State:** PR_PENDING, not accepted. **Controlling:** [work item #2](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2).

## Verified versus not verified

- **VERIFIED through live GitLab:** main is protected at the SHA above; source convergence !7 merged; [main pipeline #3122086025](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3122086025) SUCCESS for configured 15 jobs: vault, lint, typecheck, engine-tests, artifact-leak, secret-scan, next-build, OSS scripts/env/Compose *client-side config*, catalogue intake x2, submissions battery, optional allow_failure SAST and secret_detection. This pipeline is NOT a full Rust/Compose/UAT certificate. The R3 candidate requires its own exact-head pipeline and independent review.
- **HISTORICAL ONLY:** 2026-11-26 W0 report witnessed Next.js :3000 and Bun engine :3021 boot with local fixtures on an earlier sandbox host; it reported 8 pass / 1 Rust skip and no Docker or Cargo. That does not establish a cold start, current host, Rust success, mail/postgres boot or service consumption now.
- **MEASURED this session in a separate, NOT Owner-approved execution environment:** Debian 13 x86_64, 5 logical CPUs, 5.8 GiB RAM (about 4.7 GiB available), 30 GiB disk free, Git available, Node 22.16.0; Docker/Compose, Podman, Rust/Cargo and Bun ABSENT. Observed listener ports included 8080 and other session-internal ports; TicketHive ports 3000/3021/5432/8025/1025 NOT observed. No app/engine/Compose service was booted. The environment does not have GitLab DNS resolution for a direct clone. This is **not a measurement of the Owner's Mac/development rig**.
- **Actual measured Docker service consumption:** NOT_MEASURED. Zero services were launched during this R3 assessment. Compose `mem_limit` values are *caps*, not observed usage. Never substitute these for actual `docker stats`.

## R3 P0 corrections in the Draft candidate (NOT independently accepted yet)

1. **Prisma bootstrap fail closed:** `scripts/oss/bootstrap.sh` rejects remote/nonfixture `DATABASE_URL`, public/production/staging env, symlinked target and unconfirmed reseeding. It never shell-sources `.env`, uses only the local SQLite fixture, and calls `bunx prisma db push --skip-generate` without the root `db:push --accept-data-loss` alias. Existing live/financial PostgreSQL data is untouched.
2. **Outbound SSRF isolation:** `mock` delivers only to byte-exact first-party local sink (engine port); `disabled` sends nothing; `sandbox` is deliberately HELD until Owner-authorized E2 with independently reviewed DNS-safe / network-enforced egress. HTTP redirect following is prohibited. Non-approved destinations leave auditable `SKIPPED` rows, never HTTP requests. A subscription URL by itself grants no network authority.
3. **Truthful gates:** missing Cargo fails the **full** OSS battery rather than claiming green; requested Compose profile with no Docker fails; the GitLab Compose config job now fails when CLI is missing. Added isolated webhook egress negative/positive tests to the existing engine-test enumeration and bootstrap guard regression job.
4. **Historical register/access reconciliation:** manifest target SHA corrected; named states use the R3 seven-state vocabulary. Earlier reports remain unmodified.

## Readiness manifest as of this report

| Service or boundary | Exact state | Evidence and remaining requirement |
|---|---|---|
| Next.js web, :3000 | CONFIGURED | Source + successful main next-build; historical local BOOTED receipt; no current host boot |
| Bun engine-core, :3021 | CONFIGURED | Source, engine typecheck/security batteries; historical BOOTED; no current host |
| Rust platform (engine/ledger/rails/pass/edge) | CONFIGURED | Cargo source present; missing Cargo and no Rust job on main CI |
| GitLab CI baseline | WIRED | Main pipeline passed configured checks, NOT full gate |
| PostgreSQL ledger (Compose core) | CONFIGURED | Base+overlay composed in CI; no daemon boot, SQL proof, isolated backup/restore or exact immutable digest |
| Mailpit (Compose mailtest) | CONFIGURED | Local-only profile present; no SMTP message capture yet |
| Submission email RFC822 outbox | WIRED | Local filesystem mail path in source and submissions battery; NOT Mailpit |
| Partner webhook provider seam | WIRED | `partners.ts` runtime source; R3 fail-closed candidate/test pending exact CI and independent review |
| Meilisearch Community | CONFIGURED | Opt-in profile, no measured in-app search adapter or actual boot |
| Uptime Kuma | CONFIGURED | Opt-in profile, setup not performed |
| Ollama | CONFIGURED | Profile only, no model downloaded; 4 GiB cap makes host suitability conditional |
| TrailBase operational catalogue | NOT_CONFIGURED | No actual TrailBase container/data migration, only a tested Bun/SQLite reference importer and separate migration proposal |
| Metabase/ClickHouse/Redpanda | CONFIGURED | Prior base configs, not booted; unresolved mutable/untested image tags and licensing/role controls |
| Payment provider sandboxes | NOT_CONFIGURED | Rust adapter source, no Owner-issued sandbox credentials or PSP egress |
| WhatsApp/SMS/USSD provider delivery | NOT_CONFIGURED | Existing order/channel mock; no external send/telecom |
| Protected preview / device UAT | NOT_CONFIGURED | Owner GO, site and devices absent |

No service is marked SANDBOX_VERIFIED, UAT_VERIFIED or RELEASE_APPROVED. Past BOOTED observations are retained separately as history, not transferred to this host.

## First host-bound E1 request — environment only, no provider secrets

**Request ID:** `TH-OSS-ENV-E1-001` · **Owner action:** approve/identify a trusted local dev host/runner and bounded install authority for Docker Engine + Compose v2.24+, Bun 1.x, Rust/Cargo stable, Node, disk limits and loopback ports; record OS/arch, RAM/CPU/disk free, Docker resource allocation and available ports. **Access:** GitLab build plane / host shell only, least privilege and time-bounded; no TicketHive runtime tokens, merchant creds, developer PAT in app env, external MCP write or cost changes. **Purpose:** fresh clone at exact reviewed SHA, frozen installs, full tests, boot ONLY `core` and `mailtest`, `docker stats --no-stream`, non-production PG/Mailpit health, SQL fixture/backup/restore and controlled shutdown. **Cost:** existing local host only; no cloud invoice. **No PIN/password/host address to be put in GitLab.**

## Minimum E1 package once host authorized (separate Draft MR)

1. Resolve immutable digest pins and verify PostgreSQL/Mailpit upstream versions, licences and image platforms against approved host; do not boot unpinned/red-flag images. Never pull Ollama models, Redpanda, Metabase or the entire catalogue by default.
2. Add synthetic PostgreSQL test-ledger data initializer/read probes without touching production or relocating financial authority; native PG backup/restore into a SECOND isolated scratch database, journal invariants and checksum; no `prisma db:push` against PostgreSQL.
3. Boot Mailpit on loopback; prove SMTP capture through an explicit fixture sender; preserve existing submission verification token confidentiality; only wire app mail transport after W2 tests and separate review.
4. Prove clean clone/start/restart, provider-off negative paths, bridge isolation, persistence, backup/restore, `docker stats --no-stream`, teardown preserving volumes, then explicit destructive-fixture cleanup drill. Capture logs with secrets/PII redacted.
5. Add Docker-backed CI/service test jobs on an approved isolated runner, not merely Compose `config --quiet`. Execute Rust fmt/clippy/tests and browser flows; skipped/missing required toolchains = failing/not-certified.
6. Independent exact-HEAD ACCEPT/REMEDIATE/BLOCK; merge, preview, external network, DNS, PSP, production migrations and bills remain Owner HELD.

## Open blockers / control decision

- **P0:** no identified/verified approved Docker-capable E1 host; no actual resource measurements from it.
- **P0:** no candidate exact-head CI or independent review yet (must recheck final Draft MR).
- **P1:** Rust/Compose runtime and PG backup-restore not on protected main test gate.
- **P0 E1 BOOT HOLD — Mailpit image:** The checked-in `axllent/mailpit:v1.21.0` is an old release; upstream `v1.34.0` (2026-11-17) explicitly patches a crafted-message SMTP server crash (GHSA-v887-64wg-qqc9). Do not boot v1.21.0. Select a patched tag AND verify immutable architecture-specific/multiarch image digest, SBOM, licence and vulnerability scan before any first boot. Upstream: https://github.com/axllent/mailpit/releases
- **P0 E1 BOOT HOLD — Redpanda:** The base file uses mutable `redpandadata/redpanda:latest`. Effective version 26.3.1 (released 2026-11-20), Redpanda stopped publishing streaming/operator source and introduced Community Edition licensing with a 50-core organization-wide ceiling; this must **not** be classified as OSI open-source. Keep the `outbox` profile OFF, assess a genuinely open-source alternative only if a measured outbox requirement warrants a broker, and do not replace the current outbox/ledger through speculative tooling. Sources: https://www.redpanda.com/blog/r2-the-engine-of-engines and https://docs.redpanda.com/streaming/current/get-started/licensing/overview/
- **P1:** Other Docker tags are not yet immutable digests; TrailBase OSL-3.0 requires version/licence signoff before use; verify PG and Mailpit version-specific licences at first pull.
- **P1:** no secure network-enforced partner webhook sandbox egress (intentionally disabled).
- **P2:** no Owner PSP, WhatsApp, email, UAT or external AI authority requested or needed at W0.

**Accepted coverage:** NOT_BASELINED (Owner-approved numerator/denominator not recorded for this OSS programme).
**Independent reviewer:** NOT_ASSIGNED in work item #2; this author cannot self-certify.
**Reversion:** discard the isolated Draft branch if rejected; no main/host/data/billing mutation.
