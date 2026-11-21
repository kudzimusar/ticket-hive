# Lighthouse field-kit runbook — W11–12 dry runs (Feb 8–21, 2027)

> Owner: Field ops pod · Review: monthly drill cadence (view 25) ·
> Authority: `gate-ops-runbook.md` (view 13) + this kit ·
> Scope: the first of 4 field dry runs across Phase 0/1 (master plan W11–12).
> Engineering rehearsal: FD1 (in-sandbox, PASS 2026-11-21 —
> `ops/reports/field-kit-fd1-2026-11-21.md`). This document is what the crew
> executes at a real event.

## Kit contents (per gate lane)

| Item | Purpose |
|------|---------|
| Steward device (phone/laptop) running the field-kit console (Track A → "Field kit", PWA) | offline scanning + cash POS + paper fallback |
| Signed admission manifest (delivered at bootstrap) | serialized float start, expected admissions, validity window |
| Cached key-set + revocation snapshots | local HMAC verification, fail-closed revocation |
| Paper admission sheets (pre-serialized) + pen | WCAG 2.1 AA fallback — no fan turned away for lacking a smartphone |
| CIT float bag with serialized cash envelope | cash-gate closeout + CIT handling |
| Power bank | the drill kills power mid-event on purpose |

## Pre-event (T-1 day)

1. Sell/issue a small real batch of passes for the lighthouse event.
2. Bootstrap one device **per lane** (`lane-<name>`, steward's name). Verify
   the manifest signature + validity window on screen.
3. Confirm each device's key-set freshness countdown runs (10-minute window)
   and that airplane mode is ON.
4. Print paper sheets; note the serial ranges on each.

## During the event — the drill procedure (view 13)

Mid-event, on cue from the drill lead, execute IN THIS ORDER:

1. **Kill power + LTE** at the venue router and one steward device.
2. **Continue admitting fans** on the offline devices — every code verifies
   locally (HMAC ± 1 rotation window). If a device's key-set window expires
   (10 min without a refresh), it REFUSES to verify: switch that lane to
   assisted paper entry immediately. Never queue fans at a dead lane.
3. **Force partitioned zones**: two lanes disconnected at the same time.
   Deliberately have one fan's code scanned at both lanes. Both devices will
   admit — this is expected and correct (view 13 VERIFY); the conflict is
   adjudicated after reconnect, never at the gate.
4. **Replay a duplicate**: same code, same lane → steward sees "already
   inside" — the fan is never double-rejected.
5. **Stale revocation check**: attempt entry with a revoked right. The device
   must reject fail-CLOSED even on a stale list. Record the outcome.
6. **Cash gate**: sell at least 2 cash admissions on the serialized float;
   count physical cash against the serials at the gate.
7. **Paper/assisted accessibility fallback**: at least one assisted entry for
   a fan without a smartphone — recorded as a first-class paper record.

## Reconnect + closeout

1. Restore power/LTE. Each steward uploads their signed batch (the console
   keeps the batch on failure and retries — replays are benign by design).
2. The exception manager adjudicates every cross-lane conflict **in writing**
   (fan admitted once at the first-uploading lane; the other scan is the
   logged duplicate — right-to-admission fallback).
3. Run the closeout: cash vs digital per gate, float serial continuity
   (no gaps, no dupes), batch-chain verification, admissions vs manifest
   expectation.
4. CIT float handling: cash envelope sealed with the serial range + counts;
   scan audit logs exported with the event closeout.

## Evidence capture (Rule R7 — no proof, didn't happen)

- The drill run itself files an immutable `drill_runs` row.
- Before/after: engine stats + three-way recon export.
- Photos: paper sheets used, sealed CIT envelope, device screens (airplane
  banner + freshness countdown).
- File everything the same day under `platform/ops/reports/` as
  `lighthouse-field-run-<date>.md` — this is the evidence the W13 master
  gate review reads for G7 completion.

## RED conditions (stop + escalate within 48h, view 24 DECISION)

- A revoked right admits anywhere.
- Float serials show a gap or duplicate at closeout.
- A batch chain fails verification (tamper evidence tripped).
- A fan is turned away for lacking a smartphone (WCAG 2.1 AA is a hard floor).
- Cash count ≠ Σ serialized sales for any lane.
