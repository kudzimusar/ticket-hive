# GA engineering runbook — T+3 holidays · fraud v2 · exit-criteria rig · VERIFY gates

> Drill: **GA1** (sprint-registered, 2026-11-22) · Runbook owner: engineering
> lane · Related: `pos-payout-runbook.md` (S8), `promoter-ops-runbook.md` (S7)
> Report: `platform/ops/reports/ga-engineering-2026-11-22.md`

## What this covers

The GA lane's named engineering conditions (MVP-cut register §5): the T+3
public-holiday calendar, fraud v2, the exit-criteria measurement rig, and the
VERIFY gate registry — plus the home page v2 (the founder's Ticketmaster
benchmark).

## T+3 public-holiday calendar (`engine-core/src/payout.ts`)

- `publicHolidays(market, year)` computes each market's statutory holidays for
  ANY year: fixed dates with the shared **Sunday → Monday observance** rule,
  plus the Easter-dependent days via the Meeus/Jones/Butcher computus
  (Good Friday both markets · ZW Easter Monday · ZA Family Day).
- `tPlus3BusinessDays(startsAt, market)` skips weekends + the EVENT market's
  holidays; year-boundary safe (holidays resolve per visited calendar year);
  no market = both markets' holidays (conservative).
- ZA fixed: New Year · Human Rights (Mar 21) · Freedom (Apr 27) · Workers
  (May 1) · Youth (Jun 16) · Women's (Aug 9) · Heritage (Sep 24) ·
  Reconciliation (Dec 16) · Christmas · Goodwill (Dec 26).
- ZW fixed: New Year · Independence (Apr 18) · Workers (May 1) · Africa Day
  (May 25) · Heroes' (Aug 11) · Defence Forces (Aug 12) · National Unity
  (Dec 22) · Christmas · Boxing (Dec 26).
- Rule string on payout metrics now states the v2 behavior.

## Fraud v2 (`engine-core/src/fraud.ts`, schema v1.8)

Deterministic, auditable — every score point is a NAMED weighted signal:

| Signal | Weight | Effect |
|---|---|---|
| Per-event cap: ≥4 prior orders on one event by one device | — | 5th order 429 FRAUD_PER_EVENT_CAP + blocklist |
| Farm sharing: ≥6 distinct tokens on one fingerprint (24h) | +45 | ≥40 → FLAG to review queue (order stands) |
| Token hopping: one token across ≥3 fingerprints (24h) | +40 | ≥40 → FLAG to review queue |
| Chargeback signals on the device family (30d) | +30 each, cap +60 | filed by the refund core in the same transaction |
| Linked blocklist: blocked tokens share the fingerprint | +25 | contributes to the composite |
| Composite score | ≥90 | 429 FRAUD_FINGERPRINT + blocklist |

- Review queue: `GET /api/admin/fraud-queue` · `POST /api/admin/fraud-review/:id`
  `{action: APPROVED|REJECTED}` — REJECTED files a fraud event; the money
  reversal ALWAYS runs through the standing admin refund path (rights revoked).
- The order route accepts an optional `fingerprint` (≤128 chars) and stores it
  on the order; POS (supervised staff channel) never lands on this path.

## Exit-criteria measurement rig

- `GET /api/admin/exit-criteria` derives all four Phase 1 exit criteria live:
  run-rate (ledger-verified CONSUMED holds, annualized trailing 30d) · uptime
  (monitor samples, trailing 30d) · fraud share (chargeback-signal value vs
  captured GMV) · promoter NPS (survey responses).
- `POST /api/ops/monitor/probe` `{probe, ok, latency_ms, window_start?}` — the
  hosted uptime monitor posts here from the GA deploy.
- `POST /api/admin/nps` `{event_id?, score 0–10, comment?}` — promoter role;
  one response per promoter per event (re-response replaces).
- Honest postures: uptime/NPS read NOT MEASURED until the monitor/survey base
  exists (both are GA-deploy artifacts).

## VERIFY gate registry (Phase 1 plan view 20 — 9 gates)

- `GET /api/admin/verify-gates` — the 9 gates with owner + status
  (V1 Stripe ZA merchant-of-record + ZAR settlement FIRST).
- `POST /api/admin/verify-gates/:id/confirm` `{evidence_ref}` — flips
  CONFIRMED; a missing evidence ref is 400 (R7).
- `POST /api/admin/verify-gates/:id/waive` `{reason}` — founder waiver path.

## Running the drill

```bash
bash platform/ops/gate-review/ensure-engine.sh restart   # clean engine (S3 lesson)
curl -s -X POST http://localhost:3021/api/ops/drills/GA1/run \
  -H "Authorization: Bearer demo-drill" -H "Content-Type: application/json" -d '{}'
```

8 steps: T+3 fixtures (10/10) → per-event cap 429 → farm flag → hop flag →
review resolution (APPROVED/REJECTED/409) → chargeback signal from the refund
core → exit-criteria rig derivation → VERIFY gates discipline (V1 confirmed
then honestly returned to PENDING — the real confirmation is owner-side).

## Home page v2 (the TM benchmark)

`src/components/fan/home-page.tsx` — mega-search (city + catalog month + free
text, all client-side instant), full-bleed hero mosaic (feature + 2×2 with
PROMOTED label), category chips with counts, Just Announced + Trending
carousels, event card v2 (calendar chip · venue · all-in from · hover CTA ·
SELLING FAST/LAST CHANCE from live tier data), trust strip (all-in pricing ·
rails · rotating passes · offline gates), low-data mode preserved. Artwork:
`public/events/art-*.png` (13 cinematic pieces, brand palette).
