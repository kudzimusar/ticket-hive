# Load test — on-sale burst (master plan view 16)

Target: **10k concurrent fans** (planning target at lighthouse scale).
Burst absorbed at the CDN edge; bounded admission to origin; **zero
oversell** asserted continuously.

## Harnesses

| Harness | Sprint | Acceptance it proves |
|---|---|---|
| `burst.ts` | S1/S8 | 10k-fan burst, checkout p95 < 1.5s, zero-oversell conservation |
| `ssr-p75.ts` | S2 | SSR p75 < 300ms (page-view model, c1/c2/c4) |
| `onsale-5k.ts` | **S3** | 5k parallel hold attempts on 1k seats → exactly 1k held, zero oversell, remainder queued; TTL reclaim at 8 min restores inventory; waiters recapture; sold-out close answers the remainder |
| `pay-e2e.ts` | **S4** | Paynow + Paystack E2E at sprint depth: webhook signature verify + dedup, webhook→ISSUED ≤ 5s (engine-measured), replay = one ledger entry, delayed MoMo honored, late money after TTL auto-refunded with zero double-issue |

### onsale-5k.ts — the S3 acceptance demo

`bash platform/ops/gate-review/ensure-engine.sh restart && ulimit -n 16384 && bun platform/ops/loadtest/onsale-5k.ts [--smoke]`

- **Opening spike**: 5,000 fans over 2s (a real on-sale open; a spread ramp
  never stacks 12 concurrent holds on this fast a box, so the waiting room
  never latches — `queueDepth > 0` is self-latching once anyone waits).
- **One worker per fan** — a queued fan occupies its worker for the whole
  wait; fewer workers turns the parallel wave into a worker-starved trickle.
- **Cart abandoners** (every 100th fan) hold seats and never pay — the TTL
  reclaim fuel. Their holds expire at exactly +480s, restore inventory, and
  the queue (still open: the house is *held*, not *empty*) admits waiters who
  recapture the reclaimed seats. The sold-out sweep closes the queue only
  when remaining = 0 AND no ACTIVE holds remain.
- **Queue-page polling at 8–12s with jitter** — the cadence a CDN-served page
  imposes on origin. (The first full run polled at 3–5s × 4,900 waiters ≈
  1,200 req/s and saturated the 2-core box — queue status p95 18.6s; found
  and fixed 2026-11-21. In production the edge absorbs the crowd; the
  sandbox drives origin directly, which is the harder test.)
- **Pre-flight**: asserts the engine's 1s job loop is alive
  (`jobs.ticks` advances) — a stale `bun --hot` session can serve routes
  with a dead sweep loop (found 2026-11-21); always `restart` before a run.
- **Evidence filed**: `results/onsale-5k-<date>.json` — per-tier conservation
  (EXACT), 5s probes, house-full/restored/closed timestamps, TTL block
  (exactly-once ledger events), randomized-entry statistics (arrival vs
  admission order), admission → checkout-completion timings, fan outcomes.

### pay-e2e.ts — the S4 acceptance demo

`bash platform/ops/gate-review/ensure-engine.sh restart && bun platform/ops/loadtest/pay-e2e.ts --phase arm`
… wait out the 480s hold TTL …
`bun platform/ops/loadtest/pay-e2e.ts --phase fire` (smoke: single-phase `--smoke`)

- **The harness plays the PSP**: it mints provider transactions and delivers
  SIGNED webhooks over the real HTTP endpoint (`POST /api/webhooks/:rail`) —
  the engine's per-rail HMAC verification, receipt dedup and atomic capture
  run for real on every delivery. Two fixtures, one per market: ZW/paynow,
  ZA/paystack (the plan's S4 rails).
- **Cohorts** (~490 sessions, full run): approve 200×rail · replay 20×rail
  (the same signed webhook delivered 3×) · forged 6×rail (tampered signature
  on fabricated transactions → 400 at the signature wall, upstream of any
  txn lookup) · decline 6×rail with 3 same-rail retries each (a FRESH
  provider transaction must be minted — dead intents are never resurrected)
  · delayed 12 paynow + 6 paystack (EcoCash-style 4–18s, honored inside the
  pending window) · late-money 2×rail (success webhook AFTER the 480s hold
  TTL — captured + auto-refunded, order REVERSED, ZERO rights issued).
- **Two-phase late-money circle**: `--phase arm` (fixtures, armed cohort,
  main cohorts — ~50s) writes an armed-state file timestamping the cohort
  BEFORE any expiry could fire; the TTL then elapses NATURALLY (no live
  process needed — also robust against the sandbox's orphan-process reaper);
  `--phase fire` proves every armed order EXPIRED, then delivers the
  confirmations and runs the full verification. The engine must not be
  reseeded between the phases.
- **Engine-measured latency**: the webhook→ISSUED clock is the engine's own
  (`intents.capture_latency_ms`, arrival → atomic commit; the commit IS the
  ISSUED moment). Acceptance ≤ 5s asserted on p95 AND max, per rail and
  overall, via `GET /api/admin/pay-metrics`.
- **No hard stall by cohort design**: permanent pins (4 late + 6 declined
  per rail total) stay under the 12-hold origin cap, so the latched waiting
  room keeps admitting (~78 fans queued-then-admitted in the arm phase).
  (The first design pinned 26 holds for the full TTL and stalled origin
  admission — correct engine behavior, miscalibrated harness; honestly
  recorded in the sprint report.)
- **Evidence filed**: `results/pay-e2e-<date>.json` — per-cohort verdicts,
  engine metrics snapshot (embedded before the end-of-run reseed),
  rails_state deltas vs expected, conservation for both fixtures, ledger
  invariants + three-way recon, late-money detail.

## pay-e2e-s5.ts — S5: Stripe + PayPal E2E, refunds, daily 3-way recon, splits to the cent

```bash
bun platform/ops/loadtest/pay-e2e-s5.ts --smoke        # single-phase, ~15s
bun platform/ops/loadtest/pay-e2e-s5.ts --phase arm     # full run, ~35s — then WAIT ≥480s
bun platform/ops/loadtest/pay-e2e-s5.ts --phase fire    # post-TTL circle + full verification
```

- **The harness plays the PSP on all four rails** — including the refund
  event types (stripe `charge.refunded` · paypal `PAYMENT.CAPTURE.REFUNDED`
  · paynow refunded-status · paystack `charge.refunded`). ZW fixture drives
  paynow + stripe + paypal; ZA fixture drives paystack with REAL split depth
  (artist 25%/venue 15% + ZA VAT on fees) so royalty/WHT/VAT lines exist and
  reverse pro-rata.
- **Stripe + PayPal at S4 depth**: approve 40×rail · replay 10×rail (3
  byte-identical deliveries) · forged 4×rail · decline 3×rail + 2 same-rail
  retries (fresh transactions) · delayed (async hosted-flow, honored inside
  the pending window) · late-money 1×rail.
- **Refunds at sprint depth** (dedicated captures per cohort, all four
  rails): `rfull` full refunds (mirror-exact reversal, REVERSED, all rights
  revoked) · `rodd` 37% odd-amount partials · `rticket` one-ticket share of
  a 2-ticket order (exactly 1 right revoked, order still admits) ·
  `rconfirm` platform refund → signed refund-webhook confirmation →
  byte-identical replay dedups · `rext` EXTERNAL PSP-side refunds honored
  from the webhook alone (2 half + 1 full per rail) · `rcap` second refund →
  409 REFUND_EXCEEDED.
- **Independent to-the-cent check**: the harness recomputes every partial
  refund's expected reversal lines with its own largest-remainder math from
  the original accrued credit postings and compares line by line —
  VAT.Payable and WHT.Payable to the cent, sums exact.
- **Late-money refund-reversal rows** (the S4 honesty note, delivered): the
  fire phase proves post-TTL captures + auto-refunds now write the PSP
  REFUND + bank money-out rows (per rail × day recon stays green at net
  zero), and the rails' refund webhooks stamp the LATE_MONEY refunds SETTLED.
- **Detection, not just clean passes** (the recon-dry-run discipline): the
  harness plants a PSP row that ties to no ledger fact; the day index must
  NAME it (rail + CAPTURE DRIFT + BANK DRIFT), then clearing restores green.
- **Daily recon filing**: `POST /api/admin/recon/run` files an immutable
  `recon_runs` row before the end-of-run reseed; the engine's 1s job loop
  owns completed UTC days (files them automatically at midnight + after
  downtime, idempotently).
- **Pin budget**: un-retried declines + the armed late cohort = 8 permanent
  pins < the 12-hold origin cap (retried declines un-pin on capture), so the
  waiting room keeps admitting (~34 queued-then-admitted in the arm phase).
- **Evidence filed**: `results/pay-e2e-s5-<date>.json` — per-cohort verdicts,
  independent pro-rata line checks, engine metrics (embedded pre-reseed),
  rails_state deltas vs expected, refunds vs expected, conservation for both
  fixtures, planted-probe record, recon run, invariants + three-way recon.

## pass-e2e-s6.ts — S6: pass issuance/rotation/revocation, scanner app, offline drill

```bash
bun platform/ops/loadtest/pass-e2e-s6.ts --smoke   # ~6s — no live rotation wait
bun platform/ops/loadtest/pass-e2e-s6.ts           # full run, ~100s — waits out a REAL
                                                    # 30s rotation window + a 3-window staleness
```

- **Issuance at sprint depth**: 30 real fan journeys (24 ZW round-robin
  paynow/stripe/paypal + 6 ZA paystack, VAT-bearing), qty 2–4 → 90 admission
  rights — every order PAID_ISSUED with EXACTLY qty rights; a held-but-unpaid
  probe issues ZERO (409 NOT_ISSUED); codes well-formed, all distinct in a
  same-window burst; display fields live (30s window countdown, 10-min
  offline validity).
- **Rotation, LIVE** (full run): deterministic inside a window; the code
  ROTATES across a real boundary (natural 30s wait, e.g. H29VSNQJHY →
  W63DJ4291R); the PREVIOUS-window code still ADMITS at the gate (±1
  tolerance); its replay classifies DUPLICATE_SAME_LANE; the same code is
  stale 3 windows later → REJECTED_UNKNOWN_CODE.
- **Revocation battery**: ops revokes ×4 (distinct reasons) → fail-closed
  REJECTED_REVOKED at the gate; platform FULL refund → REVERSED + every
  right revoked + refunded pass fails at the gate; ticket-share partial
  refund → exactly 1 of 2 revoked, order stays PAID_ISSUED and the SURVIVING
  ticket still admits; the signed revocation snapshot carries every entry,
  time-bounded.
- **Parity — the honest S6 find**: the harness re-implements `rotation.rs`
  (BE-i64 window index → HMAC-SHA256 → Crockford) independently and compares
  against the REAL browser scanner math (`src/lib/field-device.ts`, Web
  Crypto) on synthetic seeds — 48 codes, byte-identical. This cohort exists
  because the first run EXPOSED a real defect: the engine and browser mirror
  were signing a 4-byte LE window index while the crate signs i64
  big-endian — self-consistent live system, divergent from the authority
  crate. Fixed in pass.ts + field-device.ts (codes derive on demand, never
  stored — data-safe), and drill S6 now asserts engine == crate byte-for-byte
  on live seeds.
- **Offline drill, report FILED**: `POST /api/ops/drills/S6/run` — the
  sprint-registered drill (12 rights, 3 lanes, airplane admits + rejects,
  partitioned double-admit, causal upload C→B→A with exact classification
  counts, 5 tamper-evidence probes, written adjudication, closeout GREEN);
  the harness then corroborates the `drill_runs` record through the ops
  registry AND `GET /api/admin/pass-metrics`.
- **Auditor reads**: pass-metrics (zero issuance mismatches · rotation
  charset+uniqueness over live seeds · field batch chains intact · no open
  exceptions), per-fixture conservation EXACT, ledger invariants, standing
  three-way recon.
- **Evidence filed**: `results/pass-e2e-s6-<date>.json` — per-criterion
  verdicts, live rotation detail (before/after codes), revocation detail,
  the 48 parity checks, the drill record, engine metrics (embedded
  pre-reseed; drill_runs survives the reseed as the immutable vault).

## k6 scenario sketch

```js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    burst: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 10000 },
        { duration: '10m', target: 10000 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    http_req_duration: ['p(95)<1500'], // checkout p95 < 1.5s (view 16)
  },
};

export default function () {
  // queue page (CDN-served) → admitted fans hold → pay
  const queue = http.get('https://staging.tickethive.africa/queue');
  check(queue, { 'queue served': (r) => r.status === 200 });
  const hold = http.post('https://staging.tickethive.africa/api/holds', JSON.stringify({
    event_id: 'evt-loadtest', tier_id: 'ga', qty: 1,
  }), { headers: { 'Content-Type': 'application/json' } });
  check(hold, { 'no oversell path': (r) => [200, 409, 429].includes(r.status) });
  sleep(1);
}
```

## Invariant probe (run alongside k6)

Every 5s hit the engine's invariant endpoint and assert:

- `holds ≤ inventory` per tier — a single violation pages on-call and
  **blocks release** (S8: edge-absorbed burst with zero oversell is the
  release gate, view 14 DECISION)
- origin p95 stable under burst (bounded admission working)
- journal monotonicity: seq strictly increasing, no gaps
