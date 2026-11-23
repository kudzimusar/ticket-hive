# On-call runbook — the GA rotation (Track A ops)

> **Status:** LIVE 2026-11-22 · schedule derived from the engine's
> `oncall_rotation` table · `GET /api/ops/oncall` (staff) is the surface the
> pager console reads. Report of record: `ops/reports/oncall-live-2026-11-22.md`.

## 1. The rotation

- **Cadence:** weekly, handoff Mondays 09:00 CAT (Africa/Johannesburg).
- **Coverage:** 24/7 across both markets (ZW + ZA) through 2027-03-01, seeded
  16 weeks; the rotation re-seeds ahead of the curve at each monthly gate
  review.
- **Pairing rule:** primary and secondary are ALWAYS from opposite markets —
  a ZW incident never loses the ZA deputy and vice versa.
- **The pool (8 named responders):** Ops Leads (ZW/ZA) · Platform Eng (ZW/ZA) ·
  Field Ops (ZW) · Field Kit Eng (ZA) · Payments Eng (ZW/ZA).

## 2. Severity ladder

| Sev | Definition | Ack / mobilize | Who |
|---|---|---|---|
| **P1** | money at risk (ledger invariant, oversell signal, safeguarding), a live on-sale down, a lighthouse gate down | ack **15 min**, mobilize **1 h** | primary → founder pager |
| **P2** | degraded (queue latencies above budget, one rail degraded, monitor amber) | ack **30 min** | primary, handoff to secondary if > 2 h |
| **P3** | routine (a failed recon probe that self-clears, device RMA) | next business day | owning responder |

## 3. The first 15 minutes (P1)

1. **Ack the page** (the pager names the window's primary + secondary).
2. **Read the console:** Track A → invariants + rails + monitor; the engine's
   `/api/health`, `/api/ledger/replay` (invariants), `/api/ops/stats`.
3. **Freeze, don't fix:** if a ledger invariant is red, STOP writes that touch
   the affected account/event (the engine fail-closes on invariant drift by
   design — S3/S5); never hand-edit the ledger (Rule: evidence vaults are
   immutable).
4. **Page the founder** with one paragraph: what fired, what's frozen, what
   the evidence says. If comms are down, the standing decision is
   **fail-closed** (stop selling, keep admitting offline — the S6 posture).

## 4. Rails and windows (what "degraded" means per rail)

- **paynow (ZW MoMo):** EcoCash confirmations arrive 4–18s late normally
  (S4-measured); the pending window honors them — delayed is NOT degraded.
  Degraded = confirmations landing post-TTL (auto-refund path — fans are
  never double-charged).
- **paystack (ZA):** hosted checkout; a webhook outage > 5 min is P2 (the
  receipt dedup makes replay safe when they return).
- **stripe/paypal (diaspora):** signature tolerance 300s (stripe); replay
  storms dedup exactly — never re-ingest manually.
- **cash (POS/box office):** offline-first by design; a lane sync failure is
  P3 unless the closeout can't tie (then P2).

## 5. Handoff checklist (Mondays 09:00 CAT)

- Open items list handed primary → secondary (the console journal is the log).
- Monitor samples reviewed for the week (`/api/admin/exit-criteria` uptime
  row).
- Field devices charged/provisioned for the week's shows (field-kit runbook).
- The monthly gate review (1st of each month) corroborates the rotation.

## 6. Evidence discipline (R7)

Every P1/P2 gets a postmortem in `platform/ops/reports/` within 48h, naming
the runbook step that fired and the drill that covers it; if none covers it,
that gap becomes a new drill (the chaos-day pipeline).
