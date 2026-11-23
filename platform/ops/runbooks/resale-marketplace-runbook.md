# RUNBOOK — Resale marketplace (P2-S2, drill P2R1)

> Scope: fan-to-fan resale, capped at face value, ledger-exact at every
> step. Registered drill: **P2R1** (`POST /api/ops/drills/P2R1/run`,
> Bearer demo-drill). Catalog: `mini-services/engine-core/src/drills.ts`.

## The product rules this runbook exercises

1. **The cap (anti-scalper).** A listing's ask may not exceed the original
   face value (`RESALE_CAP_BPS` = 100% of face, all markets). The refusal
   carries the cap math. Comps/guest-pool passes (origin ≠ ORDER/RESALE)
   never list — no free-ticket profiteering.
2. **Fail-closed while listed.** A listed pass cannot admit: the gate
   refuses `REJECTED_LISTED_FOR_RESALE` engine-side and the signed
   revocation snapshot carries `RESALE_LISTED` for offline scanners.
   Delisting re-admits the pass immediately.
3. **One money path.** A resale purchase is a REAL order (`orders.kind =
   'RESALE'`, `listing_id` set): same rails, same captcha gate, same
   fraud v2 screen (buyer velocity + per-event caps), same signed-webhook
   capture, same recon. The quote basis is the ask (face = ask, qty 1).
4. **The reissue.** On capture: `payment_captured` → `resale_settled`
   (seller proceeds = ask − 5% fee, credited to `Resale.SellerPayable`;
   platform takes fan fee + resale fee + margin; rail fee + VAT on fee
   lines) → `resale_reissued` (old right TRANSFERRED, chain+1; new right
   origin `RESALE`, fresh seed) — strictly ordered, one transaction.
5. **The honest unwind.** Refund of a resale payment reverses the
   `resale_settled` lines pro-rata to the cent, revokes the buyer's right
   and returns the ORIGINAL right home to the seller (TRANSFERRED →
   ACTIVE, listing CANCELLED). Revoking a listed right cancels its
   listing atomically.

## The drill ladder (P2R1, 10 steps)

1. Primary sale first — the seller buys 3 GA on the exact web path.
2. OVER-CAP refusal — ask > face refused 422 with the cap math, zero
   side effects (no listing row, no journal event).
3. REVOKED-RIGHT refusal — 403, revoked passes are not inventory.
4. LIST at a discount — `resale_listed` memo; the seller's own code
   REJECTED_LISTED_FOR_RESALE at the gate; snapshot carries RESALE_LISTED;
   fixture quarantined from the public feed (the seller's own listings
   show it).
5. CANCEL — delisting re-admits the pass (gate scan ADMITTED).
6. RESERVE — wrong captcha 400; the buyer's reserve is a real RESALE
   order (HELD, 480s TTL); a second buyer 409 RESALE_LISTING_TAKEN (the
   conditional UPDATE is the atomicity proof).
7. THE CAPPED-PRICE SALE — intent on the ask → signed-webhook capture →
   payment_captured < resale_settled < resale_reissued strictly ordered;
   old right TRANSFERRED chain 1; new right ACTIVE origin RESALE chain 1.
8. THE GATE — old code REJECTED_NOT_ACTIVE (classified, fail-closed);
   the reissued code ADMITS.
9. LEDGER-EXACT at rest — resale_settled Dr=Cr=gross; SellerPayable
   credited ask − 5% fee EXACTLY; invariants + per-tier conservation +
   three-way recon + splits exactness green.
10. POST-SALE refusal — the TRANSFERRED right can never list again.

## Ops surface

- Feed: `GET /api/resale/listings?market=&event=` (LISTED only, drill
  fixtures quarantined) · seller: `GET /api/resale/my-listings`
- Quote: `POST /api/resale/quote {listing_id, rail}` (all-in on the ask)
- List / cancel / reserve: `POST /api/resale/list`,
  `POST /api/resale/listings/:id/cancel`, `POST /api/resale/listings/:id/reserve`
- Metrics: `GET /api/resale/metrics` (policy, listings, GMV, fees,
  seller payables — all derived live)
- Sweep: RESERVED past TTL returns to LISTED and expires the buyer's
  order (a late capture then rides the late-money auto-refund path).

## Settlement posture

The promoter sheet covers PRIMARY sales only; the event's resale
activity reports in the sheet's `resale` block (count, gross, seller
proceeds) — the seat was paid for exactly once. Seller payables accrue
on `Resale.SellerPayable` (a real ledger liability); execution rides the
payout core's Phase 2 extension (T+0 premium is the owner-side row 60).
