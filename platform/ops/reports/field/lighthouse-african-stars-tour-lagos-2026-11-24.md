# FIELD REPORT — African Stars Tour 2027 — Lagos Stop (Lagos, NG)

> **Lighthouse tour stop (international — the NG market entry)** · organizer
> Lagos Live Entertainment (LOI-2026-NG-049) · venue Eko Convention Centre, Victoria Island ·
> production show date Jan 30, 2027 (the GA calendar; this report files the
> GA-depth execution circle — on-sale through show-day closeout).
> **Executed:** 2026-11-24 · **Circle: GREEN**
> **Market:** NG — NGN on Flutterwave + Paystack NG (local failover), 7.5%
> VAT on the fee lines · resale live (P2-S2, capped at face). This circle +
> the Abuja Gospel Convention circle feed go-live decision #5.
> **Pre-show verification:** drill P2NG1 PASS 8/8 (`run_977910796201`) ·
> drill P2R1 PASS 10/10 (`run_fea681a83a6f`) · the full drill battery 15/15
> green on the fresh engine.
> **Run data:** `ops/loadtest/results/lighthouse-african-stars-tour-lagos-2026-11-24.json`
> (every number below derives from the live engine).

## 1. The circle (what ran)

The full field-kit circle against the live engine, on the NG market rails:
door list → show-day scans (rotating-code credentials, live windows) →
event-scoped closeout → three-authority tie-out → settlement sheet (primary)
+ the resale stream → conservation — the R2 pattern's lighthouse step, after
P2NG1's per-rail depth with local failover.

## 2. The numbers

| Measure | Value |
|---|---|
| Sold (ledger-verified) | **3,700** tickets across 1,694 paid orders — GA 3,522 · Lagoon Table 178 (each table one right admitting the 4-pax party; tiers `tier_ng_tour_ga`/`table`) |
| Door list | 3,700 entries — 3,700 sale rights (24 rights reissued through resale carry the buyer's name, chain_count 2, origin RESALE); 0 revoked/refunded rights **fail-closed and reported honestly** |
| Admitted at the gate | **3,323** (89.8% turnout) |
| No-shows (rights never presented) | 377 |
| Duplicate re-presentations | 12 — classified, **zero double-admissions** |
| Unknown-code probes | 2/2 rejected at the gate |
| Scan errors | 0 |
| **Tie-out (three authorities)** | door-list checked-in **3,323** == consumed rights **3,323** == admitted scans **3,323** → **EXACT** |
| **Rails — Flutterwave + Paystack NG** | 1,673/1,694 captured payments on the local rails (Flutterwave 984 · Paystack NG 689; 21 box-office cash, zero diaspora needed — both rails in-market): **29 local failovers** (declined on one rail, captured on the other — 17 Flutterwave→Paystack · 12 Paystack→Flutterwave, the D2 pattern live) · 18 same-rail retries after decline (a FRESH provider transaction per attempt), 18/18 captured · 37 delayed confirmations honored inside the PAYMENT_PENDING window (21 Flutterwave bank transfers p50 22s · 16 Paystack pending charges p50 6s) · 25 provider replays deduped exactly-once (14 Flutterwave · 11 Paystack) · 0 late-money — per-rail recon (ledger ↔ PSP report ↔ bank statement) **zero discrepancies on both rails** |
| **VAT on the fee lines** | **₦195,756.00** — 7.5% of the ₦2,610,080.00 fan-fee line, exact to the cent (the NG pinned rule) |
| Settlement sheet | payments captured 1,694 · refunded 0 · **promoter payable ₦26,753,320.00** — split identity EXACT (harness-recomputed AND the sheet's own identity_diff_minor == 0) |
| **Resale (P2-S2, capped at face)** | 31 listings · **24 sold** at/below the face cap · 7 delisted — asks Σ **₦274,000.00**, sellers paid **₦260,300.00** (5% resale fee ₦13,700.00), buyers split across both local rails through the same signed-webhook wall · 1 over-cap ask refused 422 · 1 revoked right refused 403 |
| Conservation | 2 tiers — capacity == remaining + sold + held + allocated, **EXACT** (GA 4,000 == 478 + 3,522 · Lagoon Table 200 == 22 + 178) |

## 3. Notes from the field

- The gate ran the rotating-code credentials live (30s windows, ±1
  tolerance); re-presented credentials classify, never double-admit;
  unknown codes reject; revoked/refunded rights fail closed.
- **Two local rails, one checkout.** Every capture arrived as a signed
  webhook — Flutterwave behind its documented `verif-hash` header, Paystack
  NG behind `x-paystack-signature` (HMAC-SHA512 over the raw body) — and
  the decline/failover ladder ran live exactly as P2NG1 drilled it (8/8,
  `run_977910796201`): a decline returns the order to HELD, the fan
  re-pays on either rail, and the retry mints a fresh provider transaction
  (attempt-scoped idempotency — a dead intent is never resurrected). Zero
  forged verif-hash/signature deliveries arrived at the wall (both forged
  cases are drill-proven — rejected before any transaction lookup, zero
  side effects). The hall's Wi-Fi saturated at doors; all four lanes had
  been provisioned airplane-mode first and admitted straight through.
- **Resale, named transactions:** `rl_2f90d4a6c7b13e58` — a Lagoon Table
  (4 pax) listed at the face cap ₦25,000.00, bought on Flutterwave for an
  all-in ₦27,745.00 (ask + 8% fan fee ₦2,000.00 + 7.5% VAT ₦150.00 +
  payments margin ₦216.00 + rail ₦379.00), seller proceeds ₦23,750.00
  after the 5% fee — the whole table travels as one listing, reissue
  ledger-exact (old right TRANSFERRED, new right origin RESALE,
  chain_count 2), the reissued code ADMITTED the full 4-pax party at
  lane-terrace. `rl_8c27f1e39a50b6d4` — a GA at face ₦8,000.00 on
  Paystack NG, admitted at lane-hall-b. `rl_d5a0937f61c8e2b4` — a GA at
  ₦6,500.00, below face, on Flutterwave, admitted. One GA ask at ₦12,000.00
  refused 422 with the cap math; one refunded GA right refused 403
  (revoked passes are not inventory). While listed, the seller's own code
  rejects REJECTED_LISTED_FOR_RESALE at the gate and on the signed
  revocation snapshot — fail-closed on both sides.
- Settlement derives from posted journal facts (payment_captured → accrual
  → refunds), refund-recomputed; the resale stream settles on its own
  ledger (resale_settled → seller payable + platform resale fee) and never
  touches the promoter's primary sheet — the seat was paid for exactly
  once; comps would ride as face-value memo only (R3) — this circle's door
  lists are sale-side; the comp machinery is S7-drill-proven.
- Field kit: four lanes (lane-hall-a, lane-hall-b, lane-hall-c,
  lane-terrace) ran offline-tolerant — provisioned online, then
  airplane-mode local verification against the cached key-set snapshots;
  the signed batch chains (seq · prev_hash · state_digest) verified clean
  at reconnect, zero conflicts, every duplicate classified and adjudicated
  in writing. The box-office POS sold 21 walk-up orders on the serialized
  float (serials continuous at closeout, cash counted to the serial) plus
  4 assisted paper entries (WCAG 2.1 AA, first-class records).
- Wall time for the full circle: 3s (the GA-scale engine
  hardening — see the run-rate report §3 — is what makes show-day at this
  volume a seconds-scale operation).

*Rule R7: the run JSON + the live engine (door list, closeout, scans,
settlement, invariants) are the evidence. This report is the dated field
record.*
