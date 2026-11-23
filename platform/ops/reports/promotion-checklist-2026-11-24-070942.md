# PSP promotion checklists — sandbox → production, per rail (W7–8)

> Generated 2026-11-24 07:09:42 JST · trigger: **Step 4 machinery proof — post-battery (17/17 PASS this boot)** · the unified execution
> procedure of `platform/ops/psp-agreements/promotion-runbook.md`, rendered
> per rail with the LIVE sandbox posture each promotion starts from. The
> per-pack contract checklists live in each agreement pack §3 — this pack
> sequences them. Executes at the Feb 1 / Feb 5 countersignatures (G3 closes
> W10).

## Preconditions (hard stops — do not proceed without them)

- [ ] Agreement countersigned for THIS rail (no signature, no promotion)
- [ ] G2 safeguarded client-money account mandate verified for the settlement account named in the pack (Paynow: ZW operating + weekly sweep; others per pack §1)
- [ ] Fee schedule in the signed pack matches the adapter constants (paynow 2.50% · paystack 2.90% + R1.50 / Ozow 1.70% · stripe 3.90% · paypal 3.90%) — any drift stops here

## The sandbox posture each promotion starts from (live engine data — what green looks like)

| Rail | Intents | Captures | Deduped webhooks | Rejected webhooks | Three-way recon |
|------|--------:|---------:|-----------------:|------------------:|-----------------|
| cash | 14 | 14 | 0 | 0 | match |
| flutterwave | 4 | 3 | 0 | 1 | match |
| momo | 4 | 3 | 0 | 1 | match |
| mpesa | 4 | 3 | 0 | 1 | match |
| ozow | 0 | 0 | 0 | 0 | match |
| paynow | 13 | 13 | 0 | 0 | match |
| paypal | 1 | 1 | 0 | 0 | match |
| paystack | 15 | 12 | 2 | 2 | match |
| paystack_ng | 1 | 1 | 0 | 0 | match |
| stripe | 5 | 5 | 1 | 0 | match |
| whatsapp | 0 | 0 | 1 | 1 | — |

Three-way reconciliation: zero discrepancies — the T+1 accuracy posture promotion step 6 must reproduce against production-shaped fixtures.

## Promotion sequence (per rail — sign every line)

### Paynow (ZW) — countersignature Feb 1, 2027 (ZW (EcoCash + bank), fee 2.50%)

- [ ] **1. Credential intake (per credential-handoff-runbook.md — secrets never in-tree; vendor portal invite to the ops role)** — Paynow (ZW) — done by ____ · date ____ · run id ____
- [ ] **2. Webhook registration (production endpoint + HMAC secret via handoff protocol; first verification event = a webhook_receipts row from the vendor's test ping)** — Paynow (ZW) — done by ____ · date ____ · run id ____
- [ ] **3. Smoke capture (one live minimum-value capture: fan journey → rail → verified webhook → PAID_ISSUED; rights issue ONLY from the verified webhook — view 28 hard rule)** — Paynow (ZW) — done by ____ · date ____ · run id ____
- [ ] **4. Duplicate + forgery probe (replay the vendor event id once: exactly one ledger entry, dedup (rail, provider_event_id); one forged-signature callback: rejected — the D2 assertions against production)** — Paynow (ZW) — done by ____ · date ____ · run id ____
- [ ] **5. Refund probe (refund the smoke capture: compensating ledger events append; Σ refunds ≤ captured — the D4 assertions)** — Paynow (ZW) — done by ____ · date ____ · run id ____
- [ ] **6. Recon dry run (per recon-dry-run-2027-02.md against the production-shaped PSP report + bank statement; zero discrepancies)** — Paynow (ZW) — done by ____ · date ____ · run id ____
- [ ] **7. Rail marked live (gates.json G3 note + the Track A PSP tracker updated in the same commit, citing the probe run ids)** — Paynow (ZW) — done by ____ · date ____ · run id ____

### Paystack (card/ZA) — countersignature Feb 1, 2027 (ZA + NG, fee 2.90% + R1.50 (Ozow 1.70%))

- [ ] **1. Credential intake (per credential-handoff-runbook.md — secrets never in-tree; vendor portal invite to the ops role)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____
- [ ] **2. Webhook registration (production endpoint + HMAC secret via handoff protocol; first verification event = a webhook_receipts row from the vendor's test ping)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____
- [ ] **3. Smoke capture (one live minimum-value capture: fan journey → rail → verified webhook → PAID_ISSUED; rights issue ONLY from the verified webhook — view 28 hard rule)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____
- [ ] **4. Duplicate + forgery probe (replay the vendor event id once: exactly one ledger entry, dedup (rail, provider_event_id); one forged-signature callback: rejected — the D2 assertions against production)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____
- [ ] **5. Refund probe (refund the smoke capture: compensating ledger events append; Σ refunds ≤ captured — the D4 assertions)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____
- [ ] **6. Recon dry run (per recon-dry-run-2027-02.md against the production-shaped PSP report + bank statement; zero discrepancies)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____
- [ ] **7. Rail marked live (gates.json G3 note + the Track A PSP tracker updated in the same commit, citing the probe run ids)** — Paystack (card/ZA) — done by ____ · date ____ · run id ____

### Stripe — countersignature Feb 5, 2027 (global card, fee 3.90%)

- [ ] **1. Credential intake (per credential-handoff-runbook.md — secrets never in-tree; vendor portal invite to the ops role)** — Stripe — done by ____ · date ____ · run id ____
- [ ] **2. Webhook registration (production endpoint + HMAC secret via handoff protocol; first verification event = a webhook_receipts row from the vendor's test ping)** — Stripe — done by ____ · date ____ · run id ____
- [ ] **3. Smoke capture (one live minimum-value capture: fan journey → rail → verified webhook → PAID_ISSUED; rights issue ONLY from the verified webhook — view 28 hard rule)** — Stripe — done by ____ · date ____ · run id ____
- [ ] **4. Duplicate + forgery probe (replay the vendor event id once: exactly one ledger entry, dedup (rail, provider_event_id); one forged-signature callback: rejected — the D2 assertions against production)** — Stripe — done by ____ · date ____ · run id ____
- [ ] **5. Refund probe (refund the smoke capture: compensating ledger events append; Σ refunds ≤ captured — the D4 assertions)** — Stripe — done by ____ · date ____ · run id ____
- [ ] **6. Recon dry run (per recon-dry-run-2027-02.md against the production-shaped PSP report + bank statement; zero discrepancies)** — Stripe — done by ____ · date ____ · run id ____
- [ ] **7. Rail marked live (gates.json G3 note + the Track A PSP tracker updated in the same commit, citing the probe run ids)** — Stripe — done by ____ · date ____ · run id ____

### PayPal — countersignature Feb 5, 2027 (global wallet, fee 3.90%)

- [ ] **1. Credential intake (per credential-handoff-runbook.md — secrets never in-tree; vendor portal invite to the ops role)** — PayPal — done by ____ · date ____ · run id ____
- [ ] **2. Webhook registration (production endpoint + HMAC secret via handoff protocol; first verification event = a webhook_receipts row from the vendor's test ping)** — PayPal — done by ____ · date ____ · run id ____
- [ ] **3. Smoke capture (one live minimum-value capture: fan journey → rail → verified webhook → PAID_ISSUED; rights issue ONLY from the verified webhook — view 28 hard rule)** — PayPal — done by ____ · date ____ · run id ____
- [ ] **4. Duplicate + forgery probe (replay the vendor event id once: exactly one ledger entry, dedup (rail, provider_event_id); one forged-signature callback: rejected — the D2 assertions against production)** — PayPal — done by ____ · date ____ · run id ____
- [ ] **5. Refund probe (refund the smoke capture: compensating ledger events append; Σ refunds ≤ captured — the D4 assertions)** — PayPal — done by ____ · date ____ · run id ____
- [ ] **6. Recon dry run (per recon-dry-run-2027-02.md against the production-shaped PSP report + bank statement; zero discrepancies)** — PayPal — done by ____ · date ____ · run id ____
- [ ] **7. Rail marked live (gates.json G3 note + the Track A PSP tracker updated in the same commit, citing the probe run ids)** — PayPal — done by ____ · date ____ · run id ____

## Rollback (per rail)

- Disable the rail at the router (adapters route per market — fans fall to the contracted fallback per Rule R2: e.g. paystack → Ozow).
- The smoke capture refunds out (step 5 already proved the path).
- Rollback is a written decision in the runway with a reason code.

## Order of execution (Feb 1–7, 2027)

Feb 1 Paynow → Paystack (countersign day, same sequence each) · Feb 5 Stripe → PayPal · Feb 6–7 full four-rail recon dry run + G3 closure evidence bundle.

---
**Verdict: GREEN — sandbox posture clean (invariants ALL PASS, recon zero discrepancies); the checklists are ready to execute at countersignature**
*Generated by the Runway panel's one-click promotion pack (engine artifacts.ts, Step 4 of 4). Source runbook: ops/psp-agreements/promotion-runbook.md. Filed under Rule R7.*
