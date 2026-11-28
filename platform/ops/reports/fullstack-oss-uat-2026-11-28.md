# TicketHive full-stack OSS UAT execution receipt

**Date** 28 November 2026 JST
**Task** TH-FULLSTACK-OSS-UAT-01
**Baseline under test** `b03415404ee58be6891bb61caaaeff2ca6db72e5`
**Disposition** Local engineering evidence recorded. External preview and programme acceptance remain open.

[Programme #2](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2) · [Preview #6](https://gitlab.com/Kudzimusar/tickethive/-/work_items/6) · [Operations runbook](../runbooks/fullstack-oss-uat.md)

## Custody and host

Protected main is `6198cfdb455ebadb46a77e798ec4c4150d1a57f0`. [Draft !9](https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/9) is open at `fef1836e34848b60bf4c889ae3d89571033f77d5`, with 16 successful jobs on pipeline #3122224830. [Draft !10](https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/10) includes !9 and is open at the exact test baseline. [Pipeline #3123091293](https://gitlab.com/Kudzimusar/tickethive/-/pipelines/3123091293) passed 17/17 jobs. GitLab returned 404 for the historical SHA `969853d7e9b43d12020a22aae35412edd49ac9d8`, which remains in the custody record. No attributable exact-head independent acceptance was visible for !9 or !10.

The visible desktop and execution shell reported the same machine identity. The available host was the temporary Work XFCE environment on Debian 13 x86-64, with 9 logical CPUs, approximately 9.7 GiB RAM and 14 GiB free at initial measurement. Bun 1.4.5, Node 24.22.3 and Git 2.56.1 were usable. Rust 1.95.0, PostgreSQL 17.12, Caddy 2.6.2, Docker Compose 2.26.1 and Chromium 156 were run from local tool directories. Next and Bun bound to loopback on ports 3000 and 3021. A startup sample measured about 148 MiB RSS for Next and 78 MiB for Bun. This is a point sample, not a sustained capacity result. Caddy ran on loopback port 3080. The Work environment has transient storage and no usable Docker daemon socket, KVM or TUN device. Rootless Podman reached binary startup but lacked the required subordinate-ID mapping helper. An Owner-controlled persistent host was unavailable. Existing GitLab connector access was authenticated.

## Service receipt

| Service | Highest status observed | Remaining gate |
| --- | --- | --- |
| Next.js + Bun engine-core + SQLite | UAT_VERIFIED | Local engineering scope. Persistent host commissioning and Owner acceptance open. |
| Next Prisma feedback SQLite | WIRED | Synthetic POST returned 201 and its record persisted in a separate database. Protected preview leaves this route closed. |
| Caddy fixed loopback gateway | WIRED | Real preview proxy used for browser tests. External HTTPS and tester allowlist pending. |
| Rust workspace | UAT_VERIFIED | Formatting, Clippy and 66 tests passed across five crates. Independent acceptance pending. |
| PostgreSQL and Rust PgJournal | WIRED | Native isolated 17.12 migration, authentication, restart, dump and restore passed. Real Rust adapter appended, deduped and replayed journal totals. Account-identity verification failed. Bun commerce remains on its existing SQLite reference runtime. PostgreSQL 16 Compose image was pinned and configuration-validated. |
| Playwright and Chromium | UAT_VERIFIED | Local 390px and 1280px browser routes, staff and admin journeys. External devices and Owner UAT pending. |
| Engine filesystem mail outbox | WIRED | Submission verification used the real local outbox. Mailpit W2 adapter and SMTP test open. |
| GitLab SAST and secret scanners | UAT_VERIFIED | Both jobs ran successfully on the baseline. Focused finding comparison completed locally. Hosted JSON and independent security acceptance remain open. |
| Mailpit and Meilisearch | CONFIGURED | Image/licence/security and Docker host gates, then application wiring. The tested path used built-in search and filesystem outbox. |
| Redpanda, ClickHouse, Metabase, Uptime Kuma and Ollama | CONFIGURED | Profiles passed Compose validation. Broker licence and optional service integration gates apply. |
| TrailBase | NOT_CONFIGURED | Existing plan and licence review remain. Keep SQLite as the current operational runtime until reviewed migration and parity evidence exist. |
| PSP, Meta telecom and identity sandboxes | NOT_CONFIGURED | Internal simulations and contracts exercised. Authorized external sandbox access and test credentials remain outstanding. |
| External preview tunnel | NOT_CONFIGURED | Independent exact-head acceptance, approved persistent host, named tester and external denial/allowlist verification pending. |

Statuses apply only to the tested scope. Independent review, provider certification, Owner UAT and release readiness are separate.

## Functional matrix

| Capability | Exact-baseline evidence | Remaining |
| --- | --- | --- |
| Marketplace, events and pricing | Actual Next plus the same-origin Bun proxy returned 114 public events. Browser rendering passed at 390px and 1280px. Separate Playwright FULL-UAT registered a synthetic fan, searched for a real fixture event, viewed itemized prices, placed a hold, approved a simulated payment and opened the issued passes. | More search variants and physical-device checks pending. |
| Accounts and RBAC | 103 assertions in 10 isolated Bun engine files, including session and venue ownership checks. Protected Back Office staff and admin sign-in and Catalogue navigation passed. | External identity and physical-device checks pending. |
| Inventory and checkout | Existing S5/S6 harnesses exercised real holds, purchase, isolation and conservation. S5 smoke replay audited 68 captured intents with one entry each. | Natural expiry and late settlement receipts are tracked separately from smoke. |
| Payment, refund and reconciliation | S5 smoke passed 4/4 simulated rails, 24 refunds, 16 independent pro-rata refund checks and synthetic discrepancy detection and clearance. | No provider sandbox certification. |
| Promoter, Box Office and payout | S7 passed 13 steps for allocation, comps, door list, attendance and settlement. S8 passed 15 steps including simulated POS, offline replay, closeout, dual-control T+3 payout and conservation. | Physical till/receipt hardware and authoritative ledger gate outstanding. |
| Signed passes and offline admission | S6 passed with 30 issued orders, 90 rights, live rotation/staleness, revocation, replay and 48 browser/authority-spec parity checks. S6 offline drill passed 15 steps. | Physical scanner and device sync UAT pending. |
| Submissions and Catalogue | 50/50 submissions, 36/36 synthetic parser and 67/67 MASTER_V2 checks. CAT1 passed 9 steps; Back Office Catalogue, Demo Studio and Public submissions worked as staff and admin in the local browser. | Owner review and external delivery pending. |
| WhatsApp and USSD | P2W1 passed 10 engine-contract steps using signed synthetic message delivery, shared commerce and ledger flows, deduplication and claims. | No live telecom or external test account exercised. |
| Partner API and webhooks | Local API issued a synthetic discovery key, authorized discovery/MCP tool listing, denied anonymous access and denied use after revocation. The existing partner webhook regression verified same-engine delivery, signature and egress boundaries. | External sandbox delivery and partner programme activation pending. |
| Persistence and recovery | SQLite backup integrity and reopened API verified 114 identical public IDs. PostgreSQL restart and separate dump restore verified one balanced synthetic ledger event, two postings and both immutability triggers. | Work storage is transient. Host-level persistence, backup retention and recovery-time objectives are pending. |
| Failure and security | Local proxy denied financial routes and unauthorized Catalogue access. Matching footer and health SHA, disabled providers and disabled demo tokens were verified in preview. During SQLite restore the proxy returned 503 while the engine restarted and recovered once healthy. | Sustained load, cross-device ingress, container network isolation, hosted SAST JSON and independent source/security review remain. |

## Finding comparison and release gates

The hosted Semgrep traces reported 117 findings each. A focused rerun using the same analyzer version on all three snapshots mapped eight findings by rule, path and Git blob across the base, !9 and !10. Existing findings moved with source lines. The full-tree reruns showed additional scan variability. Unmatched candidate-side records were on unchanged files, while the two high-severity focused findings mapped to existing proxy call sites. This is finding-level local comparison. GitLab’s hosted JSON artifacts remained inaccessible and allowlisted external ingress was never exercised. Work item #6 is the independent review and external access record.

E0 locally exercised across both app lanes and isolated storage. E1 partially exercised through Caddy and the PostgreSQL/Rust journal contract, with a functional ledger gap and container-host dependency. E2 external providers held. E3 local browser journeys passed; externally authenticated URL and Owner acceptance pending. New expenditure $0. No production deploy, merge, data migration, DNS modification or live payment occurred.
