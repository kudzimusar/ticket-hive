# Amendment 02 — Corporate Client Administration (Box Office Accounts)

**Status:** **FOUNDER APPROVED 2026-11-24** (chat GO — the blanket plan approval, recorded in the decision log as D-AM02) — **IN FORCE** · demo live on the sandbox engine
**Filed by:** build side (Track A), under Rule R7
**Scope:** the stakeholder surface the blueprint gestures at but never names as a view.

---

## 1. Why this amendment exists

The user's question — "I am not seeing the stakeholder UI, such as admin, for corporate clients" — surfaced an honest gap the document audit confirmed: **no view in the Venture Blueprint (51), Phase 0 (25) or Phase 1 (24) names a corporate-client admin console, partner portal, or tenant RBAC.** The sanctioned B-side surfaces are: "TicketHive Box Office" B2B control plane (views 1/6 — event setup, seats, POS, access, CRM), the promoter console + door-lists/comps console (S7), and the 4-role RBAC (fan / promoter / staff / admin, master plan view 14 S1).

Two rows make a corporate-client surface *legitimate without founder invention*:

- Venture Blueprint **view 30** (Catalog IV, B2B mandates): "Self-service event setup · Promoter dashboard · CRM ownership · **group sales** · B2B mandates" — and "Season tickets, renewals — Account Manager parity, P2."
- Venture Blueprint **view 50** row 10 (61-gap register): "Group sales desks … School/**corporate group invoicing** — candidate add-on."

The candidate row is exactly what a corporate block-buyer needs: a client account, a block of seats on **invoice terms**, and passes only after verified settlement. This amendment names that surface so it can be built, demoed and verified rather than gestured at.

## 2. What this amendment specifies

1. **Corporate client accounts.** Company name, contact person, email, phone, market (ZW/ZA/KE/NG/GH), segment (CORPORATE / SCHOOL / FAITH / NGO / GOVERNMENT), account manager, status (ACTIVE/PROSPECT). Admin-managed (create = admin; read = staff+).
2. **Corporate invoice orders (block bookings on NET terms).** A corporate order is a first-class order kind (`CORPORATE`) on the **one order state machine**: qty 4–50 seats, terms 7/14/30 days, PO number optional, invoice number `INV-YYYY-NNNN`, all-in invoice amount computed by the same itemized pricing rule as fans (face + service fee + payments margin + VAT — the anti-drip discipline applied to invoicing). Seats are held atomically at invoice issue (zero oversell by construction) for the invoice window + grace; an unpaid invoice past its window releases its seats honestly (the standing TTL sweep already does this — corporate rides it).
3. **Settlement = written attestation, then the proven money path.** Corporate settlement is EFT/bank transfer: an admin marks the invoice settled **only** with a bank reference (≥6 chars) — the "callbacks, not screenshots" rule expressed for invoices: no admission rights issue from a customer's claim of payment. The settle action then fires the **invoice rail** through the same verified-capture core every channel uses (`startPayment → signed webhook → ledger → issuance`): payment_captured + fees_and_splits_accrued posted to the REA journal, psp_report/bank_statement rows for the three-way recon (the invoice rail carries zero processing cost — face + fees only), order → PAID_ISSUED, one rotating pass per seat issued.
4. **Claim-code delivery.** On settlement the client's contact receives a claim code (`/?claim=<code>`, the existing claim bridge) bound to the client's contact phone — the coordinator redeems and holds the rotating passes; per-guest transfer/resale remain available. Same surface as conversational pass delivery (floor row 32), no new machinery.
5. **Console (the stakeholder UI you asked to see).** A **Clients** tab in the one-route shell: client accounts table + creation, corporate order builder (client, event, tier with live remaining, qty, PO, terms), orders table with statuses (INVOICED → SETTLED / CANCELLED / VOID), settle (bank-reference dialog) + cancel actions, per-client metrics (invoiced / settled / outstanding). Honest sandbox badges name what is simulated (the EFT bank confirmation) versus real (state machine, ledger, issuance, claim).
   **v2.4 (2026-11-23, founder word "standard corporate UI") — the console exceeds this row:** the AR posture a corporate expects — receivables-aging KPI strip (outstanding vs overdue vs settlement rate), command bar (search + status chips + segment/market filters), expandable invoice rows carrying the PERSISTED itemized quote (schema v2.4 `quote_json`) and the order's REA journal slice (`?order_id=` chained order→intents→payments), the client 360 drawer (per-client KPIs + overdue alert + invoice history + relationship notes + statement CSV + ACTIVE/PROSPECT lifecycle gating invoicing), AR-ledger CSV export, and a fresh-boot demo book seeded through the real paths. Evidence: `platform/ops/reports/corporate-client-admin-2026-11-23.md` (v2.4 section).
6. **RBAC posture.** No new role: create/settle/cancel = admin (dual-control-adjacent: the bank reference is the written evidence); read = staff. A "client-lead" login tier is explicitly OUT of scope at this stage (named for the P2 Box Office control-plane build, where per-tenant RBAC rides the real auth work).

## 3. What this deliberately is NOT

- Not season tickets / Account Manager parity (view 30 rates those P2 — untouched).
- Not white-label venue/bank stores (view 30, P3).
- Not multi-tenant RBAC or SSO (owner-side + P2 auth work).
- Not corporate *self-service* purchasing — this is the platform-admin side of corporate block sales; a client-facing self-serve portal is the natural P2 follow-on once the founder names it.

## 4. Clean-room posture (R5)

Corporate group invoicing is a universal industry pattern (TM's group-sales desks, venue box-office invoicing) re-expressed on our own state machine, ledger and claim bridge. No proprietary assets involved.

## 5. Founder sign-off (owner-side decision)

- [x] **Approve / reject this amendment** — **APPROVED 2026-11-24** (the founder chat GO, blanket plan approval; recorded in the decision log as D-AM02).
- [x] Client-facing self-serve portal (invoiced block purchase by the client themselves) — **named P2** (the amendment's natural follow-on, per the filed recommendation).
- [x] Settle authority — **admin + written bank reference confirmed** (the bank reference is the written evidence; true dual-control not required at this stage).

*Amendment 02 — filed under R7, IN FORCE since the founder GO 2026-11-24 (the chat word is the release authority; the decision log row D-AM02 is the machine record). The demo surface is evidence-backed.*
