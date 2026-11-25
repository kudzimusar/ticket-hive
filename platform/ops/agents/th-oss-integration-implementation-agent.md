# TH-OSS-INTEGRATION-01 — bounded implementation agent handoff
**Status:** PREPARED / NOT DISPATCHED / BUILD BLOCKED
**Controlling GitLab:** [Issue #2](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2)
**Planning branch:** `docs/th-oss-integration-plan-20261126` from `bb284f641b6d3b5ab57477664bf6a0093fe096f5` (docs-only, not product integration).
**Current main source:** `bb284f641b6d3b5ab57477664bf6a0093fe096f5` (as inspected 2026-11-26).
**Source recovery:** reported GLM R2–R8 candidate `a0105a7d9cb764a5f965d55c32f7c12b2ce85074` is **UNVERIFIED on GitLab**. It is not authority to rebuild nor permission to fabricate recovered tests.
**Current owner authority:** `rea-replan-2026-11-25.md` is DRAFT; NO PRODUCT BUILD. No merge/release/provider billing/DB mutations/deploy.

## Mission
Integrate the COMPLETE named OSS catalogue gradually into the actual restored TicketHive project. 'Complete' means every catalogue item is accounted for by an explicit adoption/rejection/defer decision, **not** installing every server. Existing ticketing, financial and account authorities must not be replaced. Deliver a maintainable free-to-run local stack and measured costs for later launch.

## Stage A — permissible now, no installation or code
1. Read `RULES.md`, blueprint views 2, 7, 21–22, 27–31, 33, 36, 50–51, Phase 0/1 plans, R2–R8 REA replan + E1–E20 evidence, GitLab Issue #1, amendment 01, `platform/ops/research/tickethive-open-source-integration-register.md` and environment runbook. Identify conflicts before execution; rules R1–R7 prevail.
2. Independently inspect live GitLab branch SHA, compare with recovered GLM candidate and its Git ancestry/snapshot. If branch is absent, mark `BLOCK_SOURCE_RECOVERY`; preserve reported-vs-verified, do not invent access or cherry-pick old/rebuilt code.
3. For every row in register, inspect source actual class/function/paths and current unit/integration behavior; attach objective read receipts; distinguish PRESENT, CONFIGURED, RUNNING, TESTED and RELEASE_CERTIFIED.
4. Verify each tool's current tag/digest, SPDX and commercial/network use obligations, model weights, 2026 maintenance/CVEs, free features vs enterprise tiers, local RAM/disk and external charges. Choose one primary per capability, alternatives as contingency.
5. Produce a short recommended G1 engineering plan with per-phase owner, effort, dependencies, accepted evidence, rollback and named impacted files; ask Owner for plan decision through Issue #2 / view 51. **STOP**. Do not execute Stage B without documented G0 sign-off.

## Stage B — authorized only after verified custody, REA sign-off and G0 approval
**W0 / P0 environment (one MR):** New topic branch off *accepted recovered HEAD*. Reproduce full Rust, Bun, engine and browser baseline; add opt-in pinned Compose overlays and ignored env templates, loopback-only services, healthchecks, CI security tests (coordinate CI-GATE-01), restore drills (Restic and optional pgBackRest), Mailpit sink, deterministic fixtures. No cloud resources, live secrets or live traffic. Evidence: exact commit, toolchain lock, `docker compose config`, clean install, smoke + negative tests, rollback without ledger data loss.

**W1 / P1 R2–R3 discovery (separate MR):** Benchmark built-in SQLite/TrailBase search first; if failed against documented event/artist/city/venue queries, add Meilisearch CE as read-only outbox-fed index with scoped query API and fallback. MapLibre/OpenFreeMap/OSM venue map with attribution and no unauthorized network terms. E2/E8–E10, approved taxonomy/market D-R1/D-R2. Test stale/delete/reindex, typo, filters, low bandwidth and accessibility.

**W2 / P1 R4 identity & PWA (separate MR):** Confirm single current fan identity authority; no demo sessions. Add SimpleWebAuthn only after server challenge lifecycle, replay/cross-account/expired origin negatives, account recovery, ratelimit. Add consent-based web push and Mailpit email. Verify R4 E13/E17/E18.

**W3 / P1 R6 scanner (separate MR):** ZXing Browser camera decode → existing signed pass verifier; offline signed snapshot/TTL, revocation, same-lane/cross-lane replay, lost network, camera permission. No rights granted from QR decode alone. Verify R6 E11–E13 + existing D3 drill.

**W4 / P2 partner/support/analytics (multiple bounded MRs):** Reuse `src/components/apis`, amendment 01, `src/components/channels`, `src/components/clients`. Generate OpenAPI + Swagger + SDK from verified engine contracts; evaluate Chatwoot/listmonk/Payload/Umami/Metabase read-only integration. Each integration must add one measurable capability and privacy/consent proof.

**W5 / P2 AI and voice (one optional bounded MR at a time):** Introduce `AiProvider` with disabled default / mock / local Ollama, swap interface for NVIDIA permitted dev and later vLLM/llama.cpp. Add whisper.cpp only after language test evidence; other translation/OCR/vector services remain conditional. Never send private payments, biometrics or customer records to unmanaged models.

**W6 / P3 enterprise/scale:** Evaluate Keycloak **or** ZITADEL, OpenFGA, Hyperswitch, NATS/Kafka, Valkey, Qdrant, CRM and self-hosted delivery only when business/security/cost triggers proven; founder-approved architecture change required.

## Exact return format for each specialist
```
TASK ID / owner / reviewer / R phase / E# / blueprint view:
Authorized source branch + BASE SHA:
Candidate branch + HEAD SHA + Draft MR URL:
Changed files and integration seams:
Upstream tool/version/image digest/licence/allowed edition + model licences:
Cost: license | hardware | cloud | per-transaction/telecom | ongoing operations:
Tests: exact commands + counts + failure and negative cases:
Security: secrets/authz/tenant isolation/financial invariants/privacy:
Evidence: platform/ops/reports/<dated-report>.md and CI URL:
State: BLOCKED/READY_FOR_REVIEW; do not self-ACCEPT:
Rollback and unmerged feature flags:
Unresolved founder decision and next action:
```

## Moderator/reviewer duties
- Independent reviewer must inspect exact remote SHA, diff and running test evidence; one disposition **ACCEPT / REMEDIATE / BLOCK**. Draft PR ≠ accepted and green mirror ≠ production ready.
- Maintain agent/task ledger, real status, exact SHA, accepted N/M or `NOT_BASELINED`, risks and next custody handoff in GitLab. No assigned agent until a real account receives and acknowledges a task.
- After any material return, update Issue #2 plus the current repo handoff before the next specialist assignment.
- No merges, deploys, migrations, DNS, payment/telecom switch, billed infrastructure, cash movement or main history rewrite without separate Owner authorization.

**One immediate authorized task:** source preservation/recovery first; complete read-only inventory and licensing research while blocked. 
