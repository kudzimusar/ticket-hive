# TrailBase operational-DB seam + tested importer — TH-CATALOG-INGEST-UX-01-LR02 tasks 4-5

**Date:** 2026-11-27 · **Branch:** `feat/th-catalog-ingest-ux-01-r2` (Draft MR !5) · **Scope:** proposal + tested reference implementation inside the current engine-core; no production migration (held).

## 1. Rule R3 recap (binding)

- **TrailBase (Rust/SQLite)** is the operational database: RBAC, generated APIs, realtime subscriptions, venue edge nodes.
- **PostgreSQL** remains the SOLE authoritative append-only, double-entry financial ledger. SQLite/TrailBase nodes are operating projections/outboxes — never independent money creation.

This delivery keeps that boundary: everything the importer writes is research/registry data in the engine's SQLite store (the operational side). Zero writes to `events`, `tiers`, `orders`, `holds`, `ledger_*` — verified live (registry landing table in the reconciliation report: `events` unchanged at 114).

## 2. Where the catalogue registry lives today (the tested reference)

`mini-services/engine-core` (Bun + SQLite) already implements the TrailBase-shaped operational role for the catalogue:

| Property | Implementation (this delivery) | Evidence |
|---|---|---|
| **Idempotency** | Import runs keyed on `snapshot_hash` (sha256 of source bytes): identical content never creates a second run — re-importing the export returns `created=false`. Registry rows are `UNIQUE (source_system, external_id)` with content-hash conflict detection (`CONFLICT` disposition). | import-real-workbook run + battery J7/J8 |
| **Source provenance** | Every run records source system, label, file sha256, format, requested-by, per-tab manifest, and `source_profile` (SYNTHETIC_R2 vs MASTER_V2). Row-level `raw_json` + `external_refs` carry per-row provenance. | run `run_b0828f4ef43042db` (sha256 `979c9dda…`) |
| **Privacy controls** | Contacts/Outreach evidence lands ONLY in the gitignored engine DB; CRM-private columns never map into public payloads (advisory-stamped mapping, total-column map documented in `intake-profiles.ts`); formula-injection neutralization on every cell; submitter IPs stored only as sha256. | adapter 67-check battery; `no private CRM columns leak` check |
| **Staging isolation** | `catalog_import_runs/rows` is a review queue — nothing enters registry tables until an authenticated reviewer ACCEPTS (staff read, admin accept); publication to commerce is a separate, fail-closed axis. | battery D1–D6, K1 |
| **Restart persistence** | Durable SQLite (WAL) + presence-guarded additive migrations; the marker-guarded backfill survives restarts; rate windows and outbox rows are durable. | battery re-runs across engine restarts |
| **Backup/restore** | `scripts/catalog-backup.ts` — deterministic gzip JSON bundle of the 14 registry tables (`backup` / `restore` / `verify` modes), 0600, gitignored location. Tested: 2,753 rows round-tripped to a fresh DB with counts identical. | backup 260,842 bytes; verify MATCH |

## 3. The importer contract (tested, in-tree)

```
bytes ──▶ parseIntakeXlsx/Csv ──▶ adaptRowsForProfile ──▶ normalizeRow ──▶ planRows
                                   (MASTER_V2 adapter:      (contract       (ACCEPTED /
                                    ids, vocab, columns)     vocabulary)     DUPLICATE /
                                                                            QUARANTINED)
        ──▶ runPreviewPipeline (durable run + row queue; idempotent on snapshot_hash)
        ──▶ runAcceptPipeline(runId, reviewer)  (staff-gated route; admin accept)
        ──▶ runReconcilePipeline(runId)         (linkage + final RECONCILED state)
```

- **Hermetic portability:** `TH_DB_PATH` + `TH_PORT` env overrides let any rig run the whole pipeline on scratch state (used by CI and the battery).
- **Local tools committed:** `scripts/run-real-workbook.ts` (parse/plan report), `scripts/import-real-workbook.ts` (full preview→accept→reconcile against a scratch DB), `scripts/catalog-backup.ts`, `scripts/gen-battery-spreadsheets.ts` (fixture generator).

## 4. TrailBase adoption seam (proposal — smallest bounded next package)

When the platform moves the operational store to TrailBase proper, the seam is deliberately narrow because the importer is already pure + durable:

1. **Keep the contract, swap the driver.** `intake.ts` / `intake-profiles.ts` are PURE (no DB imports, no clock). TrailBase's generated APIs replace only `catalog/store.ts`'s SQL (the same 14 tables, same vocabularies, same dispositions).
2. **Move RBAC to TrailBase's built-in auth** for `/api/catalog/*` (its row-level policies express staff-read/admin-accept natively); retire the route-matrix grants for those routes only.
3. **Realtime:** TrailBase subscriptions replace the BOH's poll-based queue refresh (the catalogue workspace already degrades gracefully when polling).
4. **Venue edge nodes:** signed snapshots + delayed sync land as a TrailBase replica of `venues_catalog`/`event_editions_staged` — the registry's read model; writes stay central.
5. **Financial boundary unchanged:** PostgreSQL stays the sole ledger authority. TrailBase nodes keep expressing money only as projections (existing `ledger_postings`/`ledger_events` remain in PG scope).

**Operating costs (current, $0 OSS posture):** engine SQLite = no infra cost; the battery + CI jobs add ~2–3 min of shared-runner time per pipeline (three `test` jobs total). TrailBase adds a single Rust service per environment when adopted (compose profile already patterned in MR !4's `compose.oss.yml` opt-in services). No paid infrastructure is introduced by this delivery.

## 5. What stays held

No main merge, no public redeploy, no production data migration to TrailBase, no live payments, no provider activation — all require separate Owner authorization (unchanged holds). The importer is delivered against the engine's operational store only.

## 6. Accessing this delivery in GitLab

**Project (public):** https://gitlab.com/Kudzimusar/tickethive · **Draft MR !5 (merge HELD):** https://gitlab.com/Kudzimusar/tickethive/-/merge_requests/5 · **Branch:** `feat/th-catalog-ingest-ux-01-r2` · **Reviewed candidate:** `1f5d061` · **Pipelines:** https://gitlab.com/Kudzimusar/tickethive/-/pipelines?ref=feat/th-catalog-ingest-ux-01-r2

Full moderator guide (clone + re-verify commands, evidence map): **`platform/ops/reports/independent-review-lr02-lr03-2026-11-27.md` → "Post-review publication record"**.
