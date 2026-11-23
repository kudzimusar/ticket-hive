# P2W1 Runbook — conversational channels (WhatsApp Cloud API + USSD)

> **Drill:** P2W1 · **Gate:** G7 · **Cadence:** sprint (re-runs with the monthly
> battery on every engine change) · **Blueprint:** view 32 (one order state
> machine across channels) + R4 channel order + floor row 32 (SMS/USSD
> claim links) · **Filed with the P2-S1 sprint report,
> `ops/reports/p2-s1-whatsapp-ussd-2026-11-23.md`.**

## Scope

One conversational surface, two transports, both riding the EXACT web order
path (`order-core.ts`): browse → quote → captcha-gated hold → rail pick →
signed-webhook capture → rotating passes, with the claim-code bridge
(WhatsApp + USSD → web/PWA) and the S4/S5 signature wall on the Cloud API
webhook (raw-byte `X-Hub-Signature-256` verification + wamid dedup in
`webhook_receipts`, the same table the PSP rails use).

## Surfaces exercised

| Surface | Entry | Auth model |
|---|---|---|
| Cloud API webhook (GET) | `/api/channels/whatsapp/webhook` | Meta onboarding handshake (`hub.verify_token`) |
| Cloud API webhook (POST) | `/api/channels/whatsapp/webhook` | raw-byte signature — the S4/S5 wall |
| Sandbox phone (fan device) | `/api/channels/whatsapp/simulate` | fan token; signs + runs the real webhook entry |
| USSD gateway | `/api/channels/ussd` | `x-gateway-key` (carrier contract in production) |
| Claim redemption | `/api/channels/claim` | fan token + phone-bound claim code |
| Ops reads | `/api/channels/sessions` · `/api/channels/session/:id` · `/api/channels/metrics` | staff (RBAC view 14 S1) |

## Procedure

1. **Pre-flight** — hub.challenge echo on the right verify token, 403 on a
   wrong one; origin quiet (active holds under 12, no formed queue) so
   conversational orders admit directly (otherwise the Smart Queue path is
   exercised honestly).
2. **WhatsApp golden conversation** over REAL signed webhooks: `hi` →
   deep link (`buy <slug>`, the poster/wa.me pattern — hidden drill fixtures
   are reachable only this way) → tier → qty → the SAME arithmetic captcha the
   web app gates holds with, solved in-chat → atomic hold with the honest
   from-price (face + service fee + all-in from the cheapest rail) → paynow
   rail pick → exact all-in total → `PAY` (the fan's EcoCash approval) →
   signed-webhook capture → `pass_delivery` template in-conversation with the
   claim code.
3. **Ledger parity (view 32 proof)** — the conversational order replays the
   exact web event sequence, strictly ordered: `hold_placed` →
   `payment_intent_created` → `payment_captured` → `fees_and_splits_accrued`
   → `order_committed`. Indistinguishable from a web order in every table.
4. **Replay** — the same wamid re-delivered: deduped by the receipt wall,
   zero transcript growth, no second order.
5. **Forgery** — wrong-secret signature: 401 SIGNATURE_INVALID, wall counter
   ticks, zero side effects.
6. **USSD menu tree** to a REAL catalog event (paged browse, reading menus
   like a human): event → tier → qty → captcha → hold → paynow → `P` →
   capture in-session → claim code at session end. Assert EVERY gateway page
   ≤160 chars (a longer menu is a thrown defect, never truncated) and the
   tree ≤8 turns.
7. **Claims** — wrong-number 403 WRONG_NUMBER (the code is bound to the
   phone that ordered) on both codes; right-number claims bind the orders
   to the claiming fan account (My passes).
8. **Gate** — the claimed rotating codes ADMIT at the scan lane.
9. **At rest** — invariants 0 violations · conservation EXACT · three-way
   recon zero discrepancies.
10. **Metrics** — every number derived live from the tables (`GET
    /api/channels/metrics`).

## Honest boundaries (named, not hidden)

- **Transport:** the sandbox RECORDS the Graph API calls (`meta.graph` on
  each outbound row) — the live BSP transport is the owner-side H10 landing
  (WhatsApp Business Platform account, BSP choice, display-name
  verification; Econet/NetOne short codes for USSD).
- **Browser rails on USSD:** cards/EFT genuinely need a screen — the menu
  hands the payment link + claim code and the conversation says so; EcoCash
  completes in-session.
- **Delivery poller:** in-memory by design — a restart mid-'delayed' loses
  only the proactive push (the capture itself is durable in the ledger; the
  next inbound re-arms).
