# GA engineering — T+3 holidays · fraud v2 · exit-criteria rig · VERIFY gates · home page v2 (GA-lane report, Rule R7)

> **Lane:** GA (Phase 1 runway, original calendar Jun 21–Jul 4, 2027 —
> **engineering CLEARED 2026-11-22**, ~210 days ahead; revised GA ceiling
> Jan 2027, gated on owner-side sign-offs + credentials).
> **Trigger:** founder relay 2026-11-22 — the GA lane opens with the named
> engineering conditions + the real-Ticketmaster home-page benchmark ("I am
> patient that you will beat that quality"), and the directive to re-baseline
> all dates to actual speed ("we are not guided by the dates but by the
> progress").
> **Proof:** drill **GA1 — 8/8 PASS** (clean `run_047348f47478`), full battery
> **10/10 PASS on dirty state**, lint clean, home page browser-verified.

## 1. T+3 public-holiday calendar (register §5.2 — the named GA condition)

v1 skipped weekends only (honestly scoped at S8). v2 computes each market's
calendar for **any year**:

- **Meeus/Jones/Butcher Easter computus** → Good Friday (both markets), ZW
  Easter Monday, ZA Family Day. Verified for 2027: Good Friday Mar 26, Family
  Day/Easter Monday Mar 29 (Easter Sunday Mar 28).
- **Sunday → Monday observance** on fixed dates (both markets' convention):
  ZA Human Rights Day Mar 21 2027 (Sunday) → observed Mon Mar 22; ZW
  Independence Day Apr 18 2027 (Sunday) → observed Mon Apr 19.
- **Market-scoped**: the payout date uses the EVENT's market calendar — same
  fixture on ZA and ZW lands differently (Fri 2027-04-16 → ZA Apr 21, ZW Apr
  22). No market = both markets' holidays (conservative).
- **Year-boundary safe** (holidays resolve per visited calendar year).
- 10/10 drill fixtures exact, including the S8 fixture unchanged
  (Fri 2027-06-04 → 2027-06-09 — no holidays in that window), so the S8
  payout evidence stands.

## 2. Fraud v2 (register §5.4 — the named scope, delivered)

Deterministic and auditable, same discipline as v1 — no black boxes, every
score point a named weighted signal:

| Capability | Delivered | Drill proof |
|---|---|---|
| Per-event heuristics | 4 orders/device/event; the 5th is **429 FRAUD_PER_EVENT_CAP** + blocklist (resale-scale hoarding) | seeded 4 prior orders beyond the velocity window → the 5th refused, the CAP tripped (not velocity) |
| Device fingerprinting — farm sharing | ≥6 distinct tokens on one fingerprint (24h) = +45 → the 6th order FLAGGED to the review queue | 5 unflagged orders, the 6th flagged with `farm_sharing:6 (+45)`; order stands, human decides |
| Device fingerprinting — token hopping | one token across ≥3 fingerprints (24h) = +40 → the 3rd order FLAGGED | `token_hopping:3 (+40)` queued |
| Chargeback-signal scoring | every refund (manual · external PSP-side · late-money reversal) files a chargeback signal on the device family **in the same transaction**; +30 each (cap +60) | admin refund on a fingerprinted paid order → the signal lands on the exact token+fingerprint (source MANUAL_REFUND) |
| Review queue | PENDING → APPROVED (order stands) / REJECTED (fraud event filed; the money reversal runs through the standing admin refund path — rights revoked, S5/S7-proven); double-resolution honest 409 | both resolutions exercised; REVIEW_REJECTED filed |
| Composite blocking | score ≥90 blocks (429 FRAUD_FINGERPRINT + blocklist) — weak evidence never blocks an honest fan | thresholds proven by the flagged (40–89) vs blocked (≥90) gradient |

Schema v1.8 (additive): `device_fingerprints` · `chargeback_signals` ·
`fraud_review_queue` · `orders.fingerprint`; `fraud_events.kind` extended by
table rebuild (the v1.6/v1.7 pattern).

## 3. Exit-criteria measurement rig (register §5.6)

`GET /api/admin/exit-criteria` derives all four Phase 1 exit criteria LIVE —
and states each one's honest posture until real production data exists:

| Criterion | Derivation | Sandbox posture at clearance |
|---|---|---|
| Run-rate 550k+/yr | ledger-verified CONSUMED holds, annualized trailing 30d | sandbox ledgers only — meaningful from first paid GA on-sales |
| Uptime 99.99% | monitor samples (trailing 30d) via `POST /api/ops/monitor/probe` | probe API live; the hosted monitor is a GA deploy — NOT MEASURED until it stands up |
| Fraud <0.3% of GMV | chargeback-signal value vs captured GMV (ledger) | fraud v2 files the signals live; the loss-share is real from the first chargeback |
| Promoter NPS >40 | `POST /api/admin/nps` (promoter role, one response per promoter per event) | survey API live; the 40-LOI onboarding is the measurement base |

The console carries a live panel (Track A console → "GA lane — the four exit
criteria, derived live").

## 4. The VERIFY gate registry (Phase 1 plan view 20 — 9 gates)

Seeded at migration, live in the engine + a console panel:

- **V1 (first among them): Stripe ZA extended network — merchant-of-record +
  ZAR settlement in writing** (does onboarding run through Paystack?)
- V2 PayPal receive/withdraw scope · V3 Paynow callback/currency terms ·
  V4 SIM-swap telco APIs · V5 church LOIs → contracts · V6 mobile app
  framework · V7 Computicket status · V8 TrailBase sync at production scale ·
  V9 multi-currency FX margin path.
- Confirmation discipline: `POST .../confirm` requires an evidence-vault
  reference — **400 without it (R7)**; V1 flips CONFIRMED with its ref, and
  the drill then honestly returns it to PENDING (the real confirmation is
  owner-side). Waiver path exists for founder calls.

## 5. Home page v2 — the real-Ticketmaster benchmark

The founder attached the real TM home page (2026-11-22) as the quality bar.
VLM-analyzed structure, then re-expressed in our gold-on-espresso language —
matching every TM pattern and adding what TM's static marketing cannot do
(live inventory truth):

| TM pattern | TicketHive v2 | Beyond TM |
|---|---|---|
| 3-part mega-search (location+dates+query) | city select (ZW/ZA cities) + catalog months + free text — all client-side instant off the SSR catalog | SSR first paint, zero spinner on filter change |
| Dark cinematic hero mosaic (feature + 2×2) | full-bleed hero: feature card + 2×2 with genre eyebrows | live countdown chip, all-in from price, "Find tickets" CTA |
| PROMOTED badges (ad transparency) | honest PROMOTED label on one grid card | every card carries live availability (SELLING FAST / LAST CHANCE from tier truth) |
| Genre eyebrows | category chips with live counts (Music 18 · Festivals 12 …) | carousels: Just Announced + Trending (scarcity-derived) |
| PayPal "preferred partner" strip | trust strip: all-in pricing · 4 rails named · rotating passes · offline-tolerant gates | every claim is a built, drilled capability |
| Event cards (image + eyebrow + title) | card v2: calendar chip, venue·city, all-in from, hover CTA | low-data mode (view 12) preserved |

Artwork: **13 cinematic AI-generated pieces** in the brand palette
(`public/events/art-*.png`) — afrobeats, amapiano, gospel, jazz, sungura,
comedy, sports, festival, theatre, family, hip hop, reggae + the hero finale.
The seed maps curated + generated events to genre art; the fresh catalog
carries them all.

## 6. Honest finds and fixes (R7 — partial passes are not cleared)

1. **S7 drill was not re-runnable on dirty state** (found by the battery after
   the sandbox-restart recovery): two asserts used global "oldest PENDING
   request" lookups and a global door-list-entries count — on a live DB with
   earlier runs' state they grabbed the wrong request and failed. Fixed by
   event-scoping + carrying this run's request id directly (the S6
   lane-collision lesson, applied). The full battery now re-runs green on
   dirty state — which is the monthly gate review's exact posture.
2. **`INSERT OR IGNORE` silently swallowed a NOT NULL violation** in the
   verify-gates seed (the insert omitted `why_it_matters`) — found live when
   the drill reported 0 gates. Fixed with proper 5-field rows; noted here
   because OR IGNORE hides constraint errors by design.
3. **Sandbox restart (03:55 UTC) wiped the engine's live DB** (untracked
   runtime state — all FILE evidence survived). Recovery: fresh seed, battery
   re-run (9/9 then 10/10), drill vault repopulated. Recorded honestly; the
   R7 evidence base (reports + results JSONs) was never at risk.

## 7. Regression posture

- Full battery **10/10 PASS on dirty state**: D1 · D2 · D3 · D4 · CD1 · FD1 ·
  S6 · S7 · S8 · **GA1** (latest clean sweep 2026-11-22: `run_084f4661839a` ·
  `run_8f6ca3bbaee5` · `run_701cea6985d2` · `run_c4864b983999` ·
  `run_963f8a297c56` · `run_21b29985832f` · `run_fe873ae89621` ·
  `run_190bb8af5732` · `run_7be8eee00a99` · `run_c7ead723671a`).
- Lint clean · engine typecheck clean · home page golden path browser-verified
  (search → filter → event page → SSR).
- The Dec 1 monthly gate review fires on cadence with the extended battery.

## 8. Where this leaves the GA lane

Engineering-side **done**: the four named conditions + the benchmark surface.
What remains is owner-side (as the founder's relay named): the five sign-off
countersignatures, the production-posture residuals (credentials), on-call,
40-LOI onboarding — then first paid on-sales on 4 rails, the ZW/ZA
lighthouses, run-rate to 550k+, and the exit review (revised ceilings in the
runway table; Sep 30, 2027 unchanged as the hard backstop).

*Rule R7: no evidence = didn't happen. Drill GA1 8/8 in `drill_runs`; battery
10/10 on dirty state; this report + the runbook + the live console panels are
the artifact set.*
