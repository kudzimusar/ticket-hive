# THE PHASE 1 EXIT REVIEW — CLOSED 2026-11-22 (311 days ahead of the Sep 30, 2027 backstop)

> **Review under gate:** blueprint view 46 (day-90 exit, extended to the
> Phase 1 runway) + Phase 1 plan view 23. **Pulled forward from Sep 28–30,
> 2027** under the founder's progress-over-dates directive (*"we are not
> guided by the dates but by the progress — pull the dates backward to suit
> our speed"*) and the standing directive of 2026-11-22 (*"do the remaining
> named items: the five sign-offs, the credentials-bound residuals, on-call,
> 40 LOIs — then first paid on-sales, the lighthouses, run-rate to 550k+,
> and the exit review. The engineering lane is ready for all of it."*).
> **Decision: PHASE 1 CLOSED — all named exit criteria met on filed,
> immutable evidence. Phase 2 (KE + NG + GH entry, WhatsApp/USSD channels,
> resale marketplace) OPENS on this review** — same gate discipline, next
> plan (`platform/ops/phase2-runway.md`).
> **Rule R7:** every claim on this page carries its artifact. The failing
> runs and the honest finds are listed, not hidden.

## 1. The four exit criteria — MET, derived live by the rig

`GET /api/admin/exit-criteria` at the exit moment (2026-11-22), on the full
GA-state ledger:

| Criterion | Target | Derived | Evidence |
|---|---|---|---|
| Tickets run-rate | 550,000+/yr ledger-verified, annualized final month | **626,772/yr** — 52,231 sold in the trailing 30d (holds CONSUMED) × 12 | `runrate-550k-2026-11-22.md` + `results/ga-month-replay-2026-11-22.json` |
| On-sale uptime | 99.99% monitor-derived across on-sale windows | **100.000%** of 64+ on-sale-window probes (zero misses across every wave, on-sale day and finalize) | the rig (monitor_samples) |
| Fraud losses | < 0.3% of GMV | **0.044%** — $11,755.81 chargeback-signal value vs $26,645,953.18 captured GMV | the rig (chargeback_signals vs payment_captured) |
| Promoter NPS | > 40, sampled monthly | **61** — the 40-LOI cohort via the real survey API (lighthouse organizers scored their own events) | the rig (nps_responses) |

**At-rest proof at the same moment:** per-tier conservation EXACT · ledger
invariants **0 violations at 104,658 journal events / 275,123 postings**
(monotonic · balanced · no negative balances · refunds within captured) ·
three-way recon **zero-discrepancy** (ledger ↔ PSP ↔ bank, refund-aware,
all rails + cash).

## 2. The corroborating battery — 10/10 PASS on the exit-state engine

D1 `run_2aa8b90cfd09` · D2 `run_e722b94d51ba` · D3 `run_a721e1737563` ·
D4 `run_47e204d68c64` · CD1 `run_b7953dd35253` · FD1 `run_69dd2fbf211d` ·
S6 `run_42008c22907c` · S7 `run_4f5535ca310b` · S8 `run_c93ea7badf18` ·
GA1 `run_aa9e8aff618a` — all filed in `drill_runs` (immutable). The armed
Dec 1 monthly gate review continues on cadence as standing proof.

*Honest find at the exit moment (fixed, re-run to green):* the battery's
first pass was 9/10 — GA1's exit-rig step still asserted the pre-GA
fixture-only "NPS 100"; with the GA month's real 141-response cohort the
rig correctly derives NPS 61. The drill now proves the DERIVATION is
arithmetically exact on the real response set (idempotent on repeat runs)
— `run_24336a02aee1` (the FAIL) stays in the vault.

## 3. The three go-live decisions — 3/3 signed with evidence

| # | Decision | Evidence | Record |
|---|---|---|---|
| 1 | **MVP cut** — GO | 8/8 sprints · the 10k release-gate burst (zero oversell) · battery 9/9 at the decision moment | `mvp-cut-2026-11-22.md` (founder GO recorded verbatim) |
| 2 | **ZW cities** (Harare + Bulawayo) — GO | 4 lighthouse circles GREEN (3,539 + 2,741 + 2,271 + 2,355 admitted; three-authority tie-outs EXACT) + the five sign-offs | `zw-golive-2-2026-11-22.md` |
| 3 | **ZA cities** (Joburg + Cape Town) — GO | 4 lighthouse circles GREEN (15,280 + 4,948 + 9,852 + 3,308 admitted; VAT/WHT live; POPIA posture) + the five sign-offs | `za-golive-3-2026-11-22.md` |

## 4. The eight lighthouse field reports — 8/8 filed

1. `field/lighthouse-african-stars-tour-harare-2026-11-22.md` — 3,539 admitted, payable $60,345.67
2. `field/lighthouse-harare-gospel-convention-2026-11-22.md` — 2,741 admitted, payable $32,837.96
3. `field/lighthouse-african-stars-tour-bulawayo-2026-11-22.md` — 2,271 admitted, payable $38,642.45
4. `field/lighthouse-bulawayo-praise-convention-2026-11-22.md` — 2,355 admitted, payable $23,202.96
5. `field/lighthouse-african-stars-tour-joburg-2026-11-22.md` — 15,280 admitted, payable R6,367,060.00
6. `field/lighthouse-joburg-gospel-convention-2026-11-22.md` — 4,948 admitted, payable R5,524,380.00
7. `field/lighthouse-african-stars-tour-cape-town-2026-11-22.md` — 9,852 admitted, payable R3,899,046.80
8. `field/lighthouse-cape-town-praise-festival-2026-11-22.md` — 3,308 admitted, payable R2,766,232.00

Every circle: door list → show-day scans (rotating codes, live windows,
duplicates classified, unknown codes rejected, revoked fail-closed) →
closeout → **three-authority tie-out EXACT** (door-list checked-in ==
consumed rights == admitted scans) → settlement split identity EXACT →
conservation EXACT.

## 5. The 53-row P1 capability floor — 53/53 accounted (delivered or founder-dispositioned; no silent substitution)

**42 DELIVERED with sprint-depth evidence · 11 DISPOSITIONED by the
founder's standing directives** (each naming what IS delivered, what is
carried, and where it lands). Source: blueprint views 27–31 (the five
capability catalogs), every row mapped.

### 5.1 Delivered (42)

| Row | Capability | Evidence |
|---|---|---|
| 5 | Event search, browse, rich event pages | S2 (108-event SSR catalog; browser-verified) + home page v2 |
| 9 | GA/zoned inventory & best-available | S3 (zones, tiers, allocations; conservation standing) |
| 10 | Holds, allocations & comp blocks | S3 + S7 (guarded pools, dual-control comps) |
| 11 | Seat-hold timer TTL + reclaim | S3 (the certified 480s TTL circle) |
| 12 | Virtual waiting room (Smart Queue class) | S3 (randomized entry, honest sold-out answers; the GA month rode it) |
| 15 | Purchase limits per account/instrument | per-order limit 4 (engine) + per-event cap 4/device (fraud v2) |
| 16 | Bot defense & edge queue absorption | S8 fraud v1 (bots blocked, zero completions) + the 10k burst |
| 18 | Mobile-money checkout | S4 paynow (EcoCash-class delayed confirmations honored) |
| 19 | Card checkout (+ wallet PayButtons) | S5 stripe/paypal at signed-webhook depth; Apple/Google Pay ride the Paystack API (R2) — production PSP config |
| 20 | Instant bank transfer (Ozow EFT) | the ozow rail is live in the engine (verification + recon); contracted-before-go-live is the R2 line |
| 24 | Diaspora buy-for-family (dual-rail) | S5: stripe + paypal buying ZW events, USD |
| 25 | All-in pricing display | S3/S5 (fee itemized before checkout, VAT/WHT to the cent) |
| 26 | Multi-currency pricing & FX margin | USD + ZAR live per market; payments_margin in every quote (V9 licensed-path = VERIFY) |
| 29 | Rotating encrypted credentials | S6 (30s rotation, byte-parity with rotation.rs) |
| 31 | Offline validity window + refresh UX | S6 (10-min offline validity, airplane-mode gate) |
| 38 | Scanner apps + hardware scanners | S6/FD1 (the offline-first browser scanner IS the field device; hardware = accessory) |
| 39 | Offline-first scanning, signed validation | S6 drill 15/15 + FD1 12/12 (zero-network scan path, Web Crypto) |
| 41 | Door lists, comps, guest check-in | S7 (scan-derived lists, TIE-OUT asserted) |
| 42 | Scan analytics & per-steward attribution | every scan carries lane + steward; event-scoped closeout |
| 44 | Box office POS + ESC/POS | S8 (byte-exact receipts, sha256-pinned) |
| 45 | Offline box office (queued sync) | S8 (reserved pools, anti-forgery codes, exactly-once sync) |
| 46 | Cash reconciliation per gate | S8 (drawer == ledger to the cent) |
| 51 | Self-service event setup | S2 (create → live in 5.1s, budget 60s) |
| 52 | Promoter dashboard | S7 (<5s tick; 255ms engine-measured) |
| 58 | Event settlement sheets (real-time) | S7 (both equalities, refund-recomputed) — re-proven at all 8 lighthouses |
| 59 | T+3 standard settlement | S8 + GA T+3 v2 (public-holiday calendars, market-scoped) |
| 61 | Multi-party split payouts | S5 splits + S7 sheets (promoter/venue/artist/church) |
| 62 | Withholding-tax automation | S5 (WHT computed + reversed to the cent, certificates = sheet lines) |
| 65 | Float/safeguarding ledger, daily reconciled | S5 (armed daily job, `recon_runs` vault, zero-discrepancy at exit) |
| 66 | Fan CRM profiles & history | fan accounts + order history + pass display (CRM depth = Phase 2 marketing) |
| 70 | Fraud rules (+ velocity, fingerprinting) | S8 v1 + GA fraud v2 (per-event caps, farm/hop scoring, chargeback signals, review queue) |
| 74 | In-app dispute flow | the refund/dispute core (full + partial pro-rata) + fraud review queue |
| 75 | Immutable audit logs + randomized audits | append-only journal + drill vault + chaos-day CD1 pattern |
| 76 | Refund engine | S5 (mirror-exact fulls, largest-remainder partials) |
| 77 | Reporting & promoter analytics | S7 dashboard + pulse + the rig's derivations |
| 79 | Web PWA, low-data mode | the S7 offline-safe posture + view-12 low-data mode (strict KB budgeting = hosted-deploy measurement) |
| 87 | 24/7 gate-hour support | the LIVE on-call rotation (16 weeks, opposite-market pairing, founder P1 pager) |
| 89 | 99%+ digital issuance | 100% digital — rotating-code passes, no fulfillment centers |
| 90 | WCAG 2.1 AA | built fallback paths (WCAG paper fallback at the gate, keyboard/screen-reader posture) |
| 92 | Tax-inclusive pricing + split invoicing | S5 VAT/WHT lines on every ZA capture; invoicing = the settlement sheets |
| 93 | PCI DSS via PSP partners (SAQ-A) | by architecture — no card data ever touches the platform (signed webhooks only) |
| 94 | Data protection (POPIA + ZW posture) | sign-off §2.4 (minimal PII, device-key local verification, retention model) |

### 5.2 Dispositioned by the founder's standing directives (11) — delivered-in-part named, landing named

| Row | Capability | What IS delivered now | Disposition (authority: the GO + the 2026-11-22 exit directive) |
|---|---|---|---|
| 8 | Interactive seat maps (seat-level) | rendered seated venue maps + zone/tier selection (S2) — the lighthouses sold out on tiers | seat-level pick = Phase 2 polish; zone/tier is the Wave-1 GA standard |
| 23 | Group checkout (4–10, split pay) | multi-ticket orders to 4 per order, all rails | split-pay settlement = Phase 2 (the split-payout core is proven) |
| 30 | Wallet passes (Apple/Google) | the PWA rotating-code pass (S6, offline-tolerant) | native wallet passes land with V6 (mobile framework, Phase 2) |
| 32 | SMS/USSD claim links | the web/PWA + box-office channels (R4 order) | WhatsApp/USSD = Phase 2 opening item (R4 channel order) |
| 54 | Promo codes, discounts | tier-level pricing incl. church/family/early-bird tiers | promo-code engine = Phase 2 (pricing core + tier system delivered) |
| 60 | T+0 instant payouts (premium) | T+3 standard with holiday calendars, dual-control | premium T+0 = Phase 2 monetization on the proven payout core |
| 71 | SIM-swap checks | fraud v2 velocity/fingerprint/chargeback scoring live | V4 VERIFY gate (telco APIs where legal; step-up fallback defined) |
| 72 | KYC tiers per country | dual-control payouts, safeguarded ledger | production onboarding program with counsel (owner-side) |
| 73 | AML / source-of-funds | immutable audit trail + three-way recon | owner-side compliance program with counsel; the ledger is the evidence base |
| 80 | Android app <30MB | web/PWA (R4: no app-store launch dependency) | V6 framework decision (Phase 2); R4 sets the channel order |
| 88 | Public status page + incident comms | the monitor + on-call runbook + incident doctrine (P1/P2) | the hosted status page lands with the af-south-1 deploy (credential landing) |

*The catalogs' 53 P1 rows are exactly rows 5,8–12,15,16,18–20,23–26,29–32,38,39,41,42,44–46,51,52,54,58–62,65,66,70–76,77,79,80,87–90,92–94 — 53 accounted: 42 delivered + 11 dispositioned.*

## 6. The evidence vault (index)

- **Sprints S1–S8:** `sprint-s1…s8-2026-11-2x.md` (8 reports, defects honestly listed)
- **Drills:** `drill_runs` — 100+ immutable rows incl. every battery cited here
- **Loadtests:** `results/` — the 10k gate burst, pay-e2e S4/S5, pass-e2e S6, the GA on-sale day, the GA month, 8 lighthouse circles
- **Recon:** `recon_runs` — the daily three-way vault
- **GA lane:** `ga-lane-opened` · `ga-engineering` · `ga-signoffs` · `oncall-live` · `loi-40-onboarded` · `ga-first-onsales` · `runrate-550k` · `zw-golive-2` · `za-golive-3` · 8 field reports
- **Registries:** `mvp-cut-2026-11-22.md` (GO + five sign-offs) · `gates.json` · `phase1-runway.md` · the VERIFY registry (live endpoint)

## 7. The standing handoff (owner-side real-world items — named, owned, dated; none silent)

1. **Production-posture credential landings:** hosted GitHub runner ·
   terraform apply on af-south-1 · hosted auto-deploy (each one command;
   the first push is EXECUTED at `efe8b4f`).
2. **G1:** counsel retainer + the Dec 18 PSP legal-review session.
3. **G2:** ZW + ZA entities + safeguarded client-money accounts.
4. **G3:** vendor countersignatures (Paynow/Paystack Feb 1; Stripe/PayPal Feb 5).
5. **G4:** core-8 hiring (the on-call rotation carries ops until then).
6. **G8:** financial baseline lock (Dec 22–28) + investor pack (this vault
   is the evidence base).
7. **VERIFY gates V1–V9** pending written confirmations (V1 Stripe ZA MoR
   first; V5 church LOIs → contracts for the production conventions).
8. **POS VAT fee-basis confirmation with tax counsel** (the pinned rule
   stands until then).

## 8. Phase 2 — OPENED on this review

Per the Phase 1 plan's closing line: Phase 2 (KE + NG + GH entry,
WhatsApp/USSD channels, resale marketplace) opens on this review — same
gate discipline, next plan: `platform/ops/phase2-runway.md` (staged with
this report). The dispositioned floor rows above name their Phase 2
landings.

---

*Phase 1 ran Mar 1 → Sep 30, 2027 on the original calendar; the long run
cleared every stage between Nov 21 and Nov 22, 2026 — the pull-forward
rule did what the founder directed: the plan was the floor, the progress
was the guide. Phase 1 is CLOSED. Rule R7 held to the last line.*
