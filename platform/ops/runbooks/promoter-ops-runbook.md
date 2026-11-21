# Promoter operations runbook — door lists, comps, settlement (S7)

> **Scope:** the promoter-side operating procedure for show days and
> settlement. Serves sprint drill **S7** (registered in the engine drill
> catalog; every run files into `drill_runs`). Views: Phase 1 plan view 8
> (S7 row), capability floor views 29–30 (door lists/comps console; promoter
> dashboard; live settlement sheets), blueprint views 34/36 (pre-event door
> list + comp policy; settlement control tower).
> **Roles:** promoter (authorizer A) · admin (authorizer B) · staff (gate) ·
> fan. The engine enforces RBAC and dual control — the UI never substitutes
> for it.

## 1. Pre-event — pools and the comp policy

1. **Block the pools before the on-sale** (S3 allocations): COMP / ARTIST /
   PROMO / HOLDBACK seats leave saleable inventory by the guarded move
   (zero-oversell construction). Keep the house within the 5–10% parity band
   — the console badges above-band.
2. **Load the door-list + comp policy** (view 34): every comp request carries
   a WRITTEN reason (≥ 8 chars, engine-enforced). No blank-check requests:
   guests are named, one door-list entry per guest, max 20 per request.
3. **Printed fallback door lists** (view 34): the door list endpoint renders
   the full list (paid + comps) — print before doors; scans stay the
   authority at the lanes.

## 2. Dual-control comps (the two-authorizer rule — view 8 acceptance)

1. **Request** (authorizer A — promoter+): name the allocation pool, the
   guests, the written reason. The request mints NOTHING: zero rights, zero
   door-list entries, pool untouched.
2. **Decide** (authorizer B — a DISTINCT user): authorize or deny.
   - The requester can NEVER authorize their own request —
     `409 DUAL_CONTROL_REQUIRED`, engine-enforced. The promoter console
     carries a self-authorize probe that surfaces this 409 honestly.
   - Authorization draws from the pool under the guarded decrement
     (`issued` only rises if live headroom exists). Two racing requests can
     never over-issue: the second authorization 409s `INSUFFICIENT_POOL`
     and stays PENDING for an honest deny.
   - Issuance mints REAL rotating-code admission rights (same credential
     system as paid tickets: every lane, every scanner, every field-device
     manifest treats them identically — `origin` names the pool kind,
     `order_id` NULL) plus one door-list entry per guest.
3. **Cancel**: the requester may withdraw their own PENDING request.
4. **Conservation** (standing invariant, extended in S7): capacity ==
   saleable + allocated_live + sold + held + **comp_issued** — exactly, on
   every tier, every write.

## 3. Doors — the list reconciles against scans

1. The door list is ONE list: paid ticket holders + comp guests, check-in
   state DERIVED from gate scans (never stored twice; the scans table is the
   authority).
2. QR check-in: the guest shows the rotating code; the lane scans; an
   ADMITTED scan marks the entry CHECKED_IN with lane + time.
3. **Reconciliation verdict** (asserted per event): every consumed right ==
   every ADMITTED scan == every checked-in entry, and every admitted scan
   belongs to a listed entry (no unlisted admissions). The console shows
   TIE-OUT or DRIFT.
4. **Revocation is fail-closed at the door**: a revoked comp (ops removes a
   guest, or the refund path revokes) fails the scan REJECTED_REVOKED. A
   refunded ticket whose holder was already admitted shows REVOKED with the
   admission fact intact in the append-only scan log — the credential dies,
   history never edits.
5. No-shows stay EXPECTED — the post-show list is the honest attendance
   record.

## 4. Settlement — live, to the cent (view 8 acceptance)

1. The settlement sheet is DERIVED from posted journal facts on every tick
   (payment_captured → fees_and_splits_accrued → refund_issued →
   fees_and_splits_reversed, scoped payment → intent → order → event).
   Live, not post-event PDFs (floor view 30).
2. **Two equalities, both asserted per event:**
   - the sheet's promoter payable == the event's ledger `Promoter.Payable`
     posting balance (cr − dr), diff 0 — "sheet = ledger to the cent";
   - the split identity: net sales − platform fees − rail fees − VAT − WHT −
     artist − venue == promoter payable, EXACTLY (pro-rata largest-remainder
     refunds keep it whole).
3. **Comps are a memo line** — face value only, never money rows (R3: the
   journal stays financial; comps move no money). Blueprint view 13: comps
   can trigger tax-reporting obligations — the written reasons + face-value
   memo are the audit trail.
4. Refunds recompute the sheet: the reversal lines land, net moves, both
   equalities must STILL hold. The S7 drill proves exactly this sequence.
5. Payout batches (ACCEPT→CONFIRM→RECONCILE→ALLOCATE→PAYOUT, view 36) with
   dual control on every batch are the **S8** T+3 dry run — this runbook
   covers the sheet side only.

## 5. Live operations — the <5s tick

1. The promoter dashboard polls the engine pulse every **3s** (budget <5s,
   view 8): tickets sold, captured revenue, attendance, comps, remaining,
   held — plus the live feed (sales, comps, scans, refunds).
2. Engine-side reflection is sub-second (measured 255ms in the S7 drill:
   capture → pulse shows the sale). Worst case end-to-end = poll interval +
   pulse latency < 5s.
3. Pause the tick when on battery/metered data; Refresh forces a tick.

## 6. Drill S7 — acceptance, filed as immutable evidence

Fire from the Track A console (drills panel → sprint drills) or
`POST /api/ops/drills/S7/run`. Every run files into `drill_runs` (survives
reseed). The drill walks the FULL battery: allocation → dual-control
(request · self-authorize 409 · distinct authorizer issues · request-guard +
authorize-guard over-draws · deny · fan 403) → real paid sales with the
<5s tick measured → door list → QR check-in → tie-out → comp revocation
fail-closed → settlement equal to the ledger to the cent → full refund lands
→ sheet recomputes STILL exact → invariants + conservation + three-way recon
green at rest.
