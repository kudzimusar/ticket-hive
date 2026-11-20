# Runbook — Gate operations (master plan view 13)

Owner: Field ops pod · Review: monthly drill

## Scanner airplane-mode procedure

1. Scanner verifies rotating display codes locally (HMAC window ±
   tolerance) against cached issuer key sets
2. Local append-only scan log keeps working — no network required
3. Revocation snapshots are time-bounded: refresh before `valid_until`;
   stale list = fail-closed for revoked rights, fail-open timing is a
   release-gate metric
4. Causal upload on reconnect: duplicates classified benign; conflicts
   routed to the exception manager

## Partitioned-zone duplicate adjudication

- Two simultaneous scans of one right on disconnected nodes cannot be
  globally prevented (view 13 VERIFY)
- Zone/device partitioning limits the blast radius; every conflict gets a
  written adjudication decision (duplicate-scan adjudication policy)
- Right-to-admission fallback: the fan is admitted once and the duplicate
  is logged — never double-reject a legitimate holder

## Cash gate (signed manifests)

- Time-bounded signed venue admission manifests admit valid passes when
  fully disconnected
- Serialized float assigned per gate; cash vs digital reconciliation per
  gate at close
- CIT float handling and scan audit logs filed with the event closeout

## Drill procedure (Phase 0/1 lighthouse events)

- Kill power + LTE mid-event
- Force partitioned zones; replay duplicate scans; stale revocation lists
- Paper/assisted accessibility fallback tested (no fan turned away for
  lacking a smartphone — WCAG 2.1 AA from first release)
- 4 dry runs across Phase 0/1; reports filed in the evidence vault
