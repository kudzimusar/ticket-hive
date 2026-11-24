# FOUNDER GO — D-V6 + Amendments 01/02 IN FORCE (2026-11-24)

> **The founder word (chat, 2026-11-24, verbatim):**
> *"I approve proceeding with the plan. as usual. Lets proceed according to the
> plan. The plan is the minimum and the ticketmaster is the benchmark, we dont
> dont go lower. Implement now."* — blanket GO on the three named pending
> decisions (D-V6 GO · D-AM01 · D-AM02), restating the standing quality bar
> (R5/R7) as part of the approval itself.

## What was decided — through the real path

All three recorded via `POST /api/runway/decisions` (the admin persona acting
on the founder word — the append-only decision log; the founder word is the
release authority) and read back live from `GET /api/runway`:

| Decision | Choice | Decided (UTC) | Sub-postures (the filed recommendations, now in force) |
|---|---|---|---|
| D-AM01 — Partner & platform API program | **APPROVED** | 2026-11-24T12:12:30Z | MCP surface stays **P2-leapfrog** (beyond the enumerated TM floor, under R5's no-limitations posture); the **60/min default quota** ratified as the B17 "policy now" (per-key override at issuance) |
| D-AM02 — Corporate client administration | **APPROVED** | 2026-11-24T12:12:30Z | The client-facing **self-serve portal is named P2** (the amendment's natural follow-on); **settle authority = admin + written bank reference** (the bank reference is the written evidence; dual-control not required at this stage) |
| D-V6 — PWA-first + TWA (the store build) | **APPROVED** | 2026-11-24T12:12:30Z | The **TWA store build starts** per the 2026-11-24 decision memo (PWA-first + TWA wrapper of the proven PWA; native rebuilds deferred with the named re-entry test); the **Google Play Console landing stays the owner-side dependency** — the sandbox packages and verifies the wrapper, nothing ships without the owner account |

The decision log is append-only and latest-wins: any later founder refinement
re-records over these rows without erasing history.

## What is now in force

- **Amendment 01** (`ops/blueprint-amendments/amendment-01-partner-platform-api-program.md`):
  the partner & platform API program is the in-force spec for view 27's
  developer-portal parity row — partner keys with enforced quotas, outbound
  signed webhooks from the one verified-capture core, the MCP server, the
  public API status page.
- **Amendment 02** (`ops/blueprint-amendments/amendment-02-corporate-client-administration.md`):
  corporate client administration is the in-force spec for view 50 row 10 —
  NET-terms invoice orders on the one state machine, settle = written bank
  reference through the verified-capture wall, claim-code delivery.
- **V6 / P2-S6**: the build half of the store build is unblocked — the
  packaging rehearsal the memo held ready ("the packaging rehearsal can run
  in the sandbox the moment the founder says the word") runs next, at drill
  depth, with the Play Console landing ($25, one form) carried as the named
  owner-side line.

## Registries updated in the same commit

- Amendment 01/02 docs: status lines → APPROVED / IN FORCE, sign-off blocks filled.
- `mini-services/engine-core/src/runway.ts` — S3 note: D-V6 GO received.
- `platform/ops/phase0-runway.md` — the FOUNDER GO line (Horizon 0 checklist).
- `platform/ops/phase2-runway.md` — P2-S6 GO note (the build half under way).
- `src/components/ops/track-a-console.tsx` — ticker A1/A2 approved stamps (+ the
  W30 tail updated off "waits the founder's GO").
- The decision-log rows themselves (engine DB, append-only — recorded live
  before this file was written, read back APPROVED with timestamps).

*Filed under R7 — the founder word is the release authority (view 51); the
decision log rows are the machine record.*
