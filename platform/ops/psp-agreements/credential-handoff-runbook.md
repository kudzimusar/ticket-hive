# Production credential handoff runbook — secrets protocol (W9–W10)

> Master plan W9–10: "production credential handoff, three-way recon dry
> runs" (engineering supports G3/G2 close). Staged 2026-11-21; executes at
> the Feb 1 / Feb 5 countersignatures. Rule R3 posture: the repo carries
> NO secrets — production credentials live outside the tree, always.

## Principles

1. **Nothing sensitive in-tree.** No API keys, HMAC secrets, account
   numbers or portal passwords in git, in `platform/`, in engine-core or
   in any report. Reports reference credential *aliases*, never values.
2. **Vendor portal access is role-based**, held by the ops role (CTO +
   one deputy), never personal accounts; 2FA mandatory; access review at
   each promotion and each quarterly chaos day.
3. **Two-channel handoff.** Secrets arrive split: credential material via
   the vendor portal or password manager share; the unlock phrase via a
   different channel (phone). Single-channel secrets are rejected.
4. **Rotation events are pre-declared:** countersignature, any team
   change (G4 onboarding/offboarding), any suspected exposure (immediate),
   and the quarterly chaos day (verify rotation works before you need it).

## Handoff sequence (per rail, at promotion)

| Step | Who | What |
|------|-----|------|
| 1 | CTO | Vendor portal invite accepted by the ops role; named credential alias recorded in the credential register (outside the tree) |
| 2 | Vendor | Production API key + webhook HMAC secret issued via the portal (channel A) |
| 3 | CTO → deputy | Unlock phrase via phone call (channel B); both parties log the handoff date + alias in the register |
| 4 | Build | Secret enters the runtime secret store ONLY (`env` at deploy time — never a file in the repo); adapter reads it at boot and fails closed if absent |
| 5 | Build | Webhook signature verification live-proved during promotion step 4 (forged callback rejected) — a credential that cannot verify is not "handed off" |
| 6 | CTO | Rotation date set per policy; register updated |

## Evidence (R7)

Each handoff files a line in the runway commit: rail, alias, handoff date,
rotation due — NO secret material. The promotion runbook's probe run ids
are the proof the credentials actually work.

## Breach procedure

Any suspected exposure: rotate immediately (portal), re-verify webhook
signatures (forged-callback probe), file the incident + postmortem in
`platform/ops/reports/` within 48h (view 24 DECISION escalation path).
