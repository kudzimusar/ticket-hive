# FD1 — Field-kit rehearsal (in-sandbox lighthouse dry run)

> Drill id: `FD1` · Cadence: **field** (rehearsal now; live at lighthouse events W11–12,
> Feb 8–21, 2027 — master plan view 24 gate 7 remainder) · Runbook authority:
> `platform/ops/runbooks/gate-ops-runbook.md` (master plan view 13) ·
> Rust authority: `platform/pass` (manifest), `platform/edge` (snapshot chain +
> sync contracts) · Executable: `mini-services/engine-core` (drill catalog +
> `/api/field/*`), crew console: Track A console → "Field kit".
>
> Filed 2026-11-21 with the field-kit build. FD1 is run on demand (console
> button or `POST /api/ops/drills/FD1/run`); it is NOT part of the monthly
> gate-review rerun (that stays D1–D4) nor the quarterly chaos day (CD1).

## What FD1 proves

The device-side half of gate operations — the piece D3 cannot cover, because
D3 proves the *service* endpoints while FD1 proves the *steward's device*
behaving correctly when the network is gone. Every step executes the
gate-ops runbook procedure:

| # | Step | Runbook clause it proves |
|---|------|--------------------------|
| 1 | 4 rights issued via delayed EcoCash (real HTTP: hold → intent → verified webhook) | rights exist only via verified webhooks (view 28) |
| 2 | One right revoked **before** bootstrap — the snapshot must carry it | "revocation snapshots are time-bounded" |
| 3 | Fan display codes fetched (30s rotation, ±1 tolerance) | rotating display codes (view 13) |
| 4 | Two devices bootstrapped: issuer-signed admission manifest + cached key-set snapshot + serialized float per lane | "time-bounded signed venue admission manifests"; "serialized float assigned per gate" |
| 5 | **Airplane mode**: admit · same-lane replay → "already inside" · revoked fails **CLOSED** on the cached list · unknown rejected — zero network | "scanner verifies rotating display codes locally (HMAC window ± tolerance) against cached issuer key sets" |
| 6 | **Partitioned zones**: two disconnected lanes both admit the same right | "two simultaneous scans of one right on disconnected nodes cannot be globally prevented" (view 13 VERIFY) |
| 7 | **Cash gate offline**: 2 sales on the serialized float + assisted paper entry | "cash vs digital reconciliation per gate"; WCAG 2.1 AA paper fallback |
| 8 | **Stale snapshot**: past `valid_until` the device refuses to verify and routes to assisted entry — the fail-open bound is the 10-minute key-set window | "refresh before `valid_until`; stale list = fail-closed for revoked rights, fail-open timing is a release-gate metric" |
| 9 | **Reconnect**: causal upload from both devices — server verifies every batch signature + chain link, then classifies: accepted · benign duplicate · **conflict → exception manager** | "causal upload on reconnect: duplicates classified benign; conflicts routed to the exception manager" |
| 10 | Network retry: replayed batch (same digest, same seq) is benign — idempotent upload | causal upload never double-counts |
| 11 | **Written adjudication** of the partitioned-zone conflict (fan admitted once, duplicate logged — never double-rejected) | "every conflict gets a written adjudication decision"; right-to-admission fallback |
| 12 | **Closeout**: batch chains verified · float serials continuous · cash $30.00 = 2 sales · admissions ≤ manifest expected · all conflicts adjudicated | "CIT float handling and scan audit logs filed with the event closeout" |

## Verdict rule

All 12 steps green → **PASS**. Any red → FAIL, founder escalation within 48h
(view 24 DECISION), postmortem filed in `platform/ops/reports/`.

## Field sync semantics (mirrors platform/edge)

- **Batch chain** (`edge/snapshot.rs`): each device batch = `seq · prev_hash ·
  state_digest · HMAC(device_key, device|seq|prev_hash|state_digest)`; genesis
  digest = sha256(`device|genesis`). The server recomputes the digest from the
  records, verifies the link to the previous stored digest, and verifies the
  signature — a compromised device cannot rewrite history without detection.
- **Classification** (`edge/sync.rs`): dedup key = right+lane (benign replay);
  conflict = same right, different lane, within 120s of a first_scan/conflict
  row → `field_exceptions` (OPEN until a written adjudication lands).
- **Serialized float** (`pass/manifest.rs`): POS sales consume serials in
  strict sequence from the signed manifest; gaps or dupes are closeout RED.

## Evidence

Every run files an immutable row in `drill_runs` (the Phase 0 evidence vault);
this rehearsal's report: `platform/ops/reports/field-kit-fd1-2026-11-21.md`.
The crew-facing procedure for the real lighthouse events:
`platform/ops/field-kit/lighthouse-field-kit-runbook.md`.
