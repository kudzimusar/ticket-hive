# TicketHive R2 verification matrix

Baseline is Draft !11 at `5f8649145084b4a850bcb709f91f789a1e8de825`, which includes Draft !10 `b03415404ee58be6891bb61caaaeff2ca6db72e5` and Draft !9 `fef1836e34848b60bf4c889ae3d89571033f77d5`. The [prior browser and domain UAT](fullstack-oss-uat-2026-11-28.md) and the [full TTL and restart receipt](https://gitlab.com/Kudzimusar/tickethive/-/work_items/2#note_4343994916) remain part of the evidence chain. R2 changes the Rust journal, its synthetic database test and CI.

| Area | R2 evidence | Remaining acceptance |
| --- | --- | --- |
| PostgreSQL journal | Isolated PostgreSQL 17 test exercised 30 chart identities, duplicate payment events, concurrent refund limits, per-event dual approval, invalid amounts, posting conservation, injected write failure, audit errors, custom dump and restore, and restart. Two fixture tests passed. | Independent financial review, trusted approval service integration and historical reconciliation. |
| Rust workspace | Formatting, Clippy with warnings denied and 66 unit tests passed. | Exact-head hosted CI and review. |
| Web and Bun | Standalone Next build and web, engine and ops typechecks passed. ESLint returned zero errors and one inherited warning. 103 engine assertions, 50 submission assertions and both catalogue suites passed. | External and physical-device UAT. |
| Operations and security | Compose configuration checks, deployment and preview guards, vault, leak scan and repository secret scan passed locally. ShellCheck passed for the new fixture runner. Full ShellCheck reported inherited warnings in existing OSS scripts. | Hosted CI/SAST receipt and independent review. |
| Application journeys | Prior evidence covers end-to-end simulated checkout, passes, promoter/POS, offline admission, expiry, partner and channel flows; it remains attached to its tested SHA. No Rust-to-Bun authority switch in R2. | Persistent-host and external repeat UAT. |
| Host and external preview | Work Linux ran local fixtures. No reachable approved persistent host was identified. | Host connection, reviewer decision, accepted CI, authenticated external URL and external Owner receipts. |

See the [R2 operations runbook](../runbooks/fullstack-oss-uat-r2.md) for runner isolation, replay audit handling and rollback. The last observed baseline pipeline was rejected before job execution because of instance-runner quota. No new charge, credentials, live payment, merge, tunnel or production operation.
