# PSP promotion runbook — sandbox → production, per rail (W7–W10)

> Master plan: W7–8 negotiation round 1 (Jan 15) → Paynow + Paystack
> countersigned **Feb 1**, Stripe + PayPal **Feb 5** (G3 closes W10).
> This is the unified EXECUTION procedure for promoting each rail from the
> drill-verified sandbox to production credentials. The per-pack contract
> checklists live in each agreement pack §3 — this runbook sequences them.
> Staged 2026-11-21 (front-loaded); executes W9–10 (Feb 1–7).

## Preconditions (hard stops — do not proceed without them)

- [ ] Agreement countersigned for THIS rail (dates above; no signature, no promotion)
- [ ] G2 safeguarded client-money account mandate verified for the settlement
      account named in the pack (Paynow: ZW operating + weekly sweep; others
      per pack §1)
- [ ] Fee schedule in the signed pack matches the adapter constants
      (`platform/adapters` — paynow 2.50% · paystack 2.90% + R1.50 /
      Ozow 1.70% · stripe 3.90% · paypal 3.90%) — any drift stops here

## Promotion sequence (per rail)

1. **Credential intake** — per `credential-handoff-runbook.md` (secrets
   never in-tree; vendor portal invite to the ops role, not individuals).
2. **Webhook registration** — production endpoint registered; HMAC secret
   received via the handoff protocol; first verification event recorded
   (a `webhook_receipts` row must exist from the vendor's test ping).
3. **Smoke capture** — one live minimum-value capture through the real
   checkout (fan journey → rail → verified webhook → `PAID_ISSUED`). The
   rights must issue ONLY from the verified webhook (view 28 hard rule).
4. **Duplicate + forgery probe** — replay the vendor's webhook event id
   once: exactly one ledger entry (dedup `(rail, provider_event_id)`); send
   one forged-signature callback: rejected. These are the D2 assertions,
   executed against production.
5. **Refund probe** — refund the smoke capture: compensating ledger events
   append; Σ refunds ≤ captured holds (D4 assertions).
6. **Recon dry run** — per `recon-dry-run-2027-02.md` against the
   production-shaped PSP report + bank statement; zero discrepancies.
7. **Rail marked live** — update `gates.json` G3 note + the PSP tracker in
   the Track A console (same commit), citing the probe evidence (run ids).

## Rollback (per rail)

- Disable the rail at the router (adapters route per market — fans fall to
  the contracted fallback per Rule R2: e.g. paystack → Ozow).
- The smoke capture refunds out (step 5 already proved the path).
- Rollback is a written decision in the runway with a reason code.

## Order of execution (Feb 1–7)

Feb 1 Paynow → Paystack (countersign day, same sequence each) ·
Feb 5 Stripe → PayPal · Feb 6–7 full four-rail recon dry run + G3 closure
evidence bundle.
