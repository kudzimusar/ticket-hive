# RUNBOOK — Market entry, KE · NG · GH (P2-S3/S4/S5, drills P2KE1/P2NG1/P2GH1)

> One runbook, three drills — the entries share the proven R2 pattern;
> per-market specifics at the bottom. Registered drills:
> **P2KE1** · **P2NG1** · **P2GH1** (`POST /api/ops/drills/{id}/run`,
> Bearer demo-drill).

## The R2 pattern, per market (the 8-step ladder)

1. **Entry check** — the market's anchor events live in discovery with
   the market's own currency and rails (local rail + diaspora cards;
   ZW/ZA rails absent); the anchor LOI register rows exist (the 40-LOI
   playbook re-run locally).
2. **Approve at signed-webhook depth** — a real order on the local rail;
   capture verified + committed atomically; VAT EXACT on the fee line
   (per-market map); psp_report + bank_statement rows on the rail.
3. **Replay** — the same provider event id lands exactly once (the
   webhook_receipts wall; `already_settled`).
4. **Forged** — attacker-signed webhook refused 400 SIGNATURE_INVALID,
   zero side effects, the rail's rejected counter ticks.
5. **Decline → retry** — the local rail declines → the order returns to
   HELD (hold alive) → a fresh intent on the alternate rail captures:
   the fan finishes the purchase (R2 failover, local-first).
6. **Delayed** — the async mobile-money confirmation lands inside the
   TTL and captures (STK-push / MoMo semantics).
7. **Resale in the market's currency** — list at the cap boundary
   (ask == face, allowed — recover exactly), buyer pays on the local
   rail, settlement balanced to the cent with the market's VAT, reissue
   chain 1, listing SOLD.
8. **At rest** — ledger invariants, per-tier conservation, three-way
   recon (the new rails included), splits exactness per market.

## Per-market specifics

| | KE (P2KE1) | NG (P2NG1) | GH (P2GH1) |
|---|---|---|---|
| Local rail | `mpesa` — Daraja STK Push (Safaricom) | `flutterwave` — card/bank/USSD | `momo` — MTN MoMo |
| Alternate rail | `stripe` (diaspora) | `paystack_ng` (local failover) | `stripe` (diaspora) |
| Currency | KES | NGN | GHS |
| VAT on fee lines | 16% | 7.5% | 12% |
| Wall scheme | `x-mpesa-signature` HMAC-SHA256 over raw body | `verif-hash` (Flutterwave's documented header) + `x-paystack-signature` SHA-512 | `x-momo-signature` HMAC-SHA256 over raw body |
| Anchors (lighthouses) | Nairobi ×2 (tour + praise festival) | Lagos + Abuja | Accra |
| LOI register | 8 (Nairobi 6 · Mombasa 2) | 8 (Lagos 6 · Abuja 2) | 8 (Accra 6 · Kumasi 2) |

Rail cost bps are the sandbox tariff posture (documented public list
rates, rounded); production rates + signature posture ride the G3 PSP
countersignatures. VAT basis is the ZA pattern (fee lines only); the G1
counsel program confirms per-market fee-basis before production.

## Owner-side dependencies (resource pack H10-class)

M-Pesa shortcode + Daraja production keys (KE) · Flutterwave/Paystack NG
merchant accounts · MTN MoMo API user + subscription key (GH). The
sandbox walls run on the documented public callback contracts until the
keys land; every drill above is already proven at that depth.
