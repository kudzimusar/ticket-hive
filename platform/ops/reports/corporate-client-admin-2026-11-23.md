# Amendment 02 — Corporate client administration (2026-11-23)

**Stage:** corporate client accounts + NET-terms invoice orders on the one state machine + the Clients console
**Status:** demo-live + browser-verified · **founder sign-off on the amendment PENDING**
(`platform/ops/blueprint-amendments/amendment-02-corporate-client-administration.md`)
**Mapped floor:** Venture Blueprint view 50 row 10 ("School/**corporate group invoicing** — candidate add-on") under view 30's B2B mandates · views 1/6 (Box Office control plane) · view 28/29 (the claim bridge + credential family) · the R4 one-money-path rule.
**Console:** the **Clients** tab. Screenshots: `assets/corporate-clients-console-2026-11-23.png` · `assets/corporate-console-mobile-375-2026-11-23.png`.

## What shipped (engine-core + frontend)

1. **Client accounts** (`src/clients.ts` + schema v2.3): company, contact person, email, phone (the claim binding), market, segment (CORPORATE · SCHOOL · FAITH · NGO · GOVERNMENT), account manager, status. Admin-created, staff-readable.
2. **Corporate invoice orders** — a `CORPORATE` order kind on the ONE state machine:
   - seats held **atomically at invoice issue** (guarded decrement, zero oversell by construction) for the invoice window + 2-day settle grace; the standing TTL sweep owns expiry (an unpaid invoice releases its seats honestly; the console sweep names the row VOID);
   - the **invoice rail** (marketless — never listed to fans; zero processing cost: an EFT carries no rail fee), invoiced at the same itemized all-in math fans see (face + service fee + payments margin + VAT per market — the anti-drip rule applied to invoicing);
   - **settle = a written bank-reference attestation** (≥6 chars, from the CONFIRMED EFT — screenshots and promises never issue admission rights) that fires `startPayment(order, "invoice") → sandboxPay → the verified-capture wall`: payment_captured + fees_and_splits_accrued + order_committed → PAID_ISSUED + one rotating pass per seat, psp_report/bank_statement rows land for the three-way recon exactly as every channel;
   - **claim-code delivery**: on settle, a `THVCORP…` claim code is minted bound to the client's contact phone through the existing claim bridge (`pass_claims.channel` gains 'corporate') — the coordinator redeems at `/?claim=<code>`, wrong phone 403;
   - cancel returns seats with a recorded reason; dual-control settle posture (admin-only + written bank reference) named for the founder to harden.
3. **The Clients console**: metrics strip · client onboarding · invoice builder (client, live event catalog, tier with live remaining, qty 4–50, PO, NET-7/14/30) · invoices table with settle/cancel inline panels · the settled banner with the copyable claim link · an honest sandbox badge naming what is simulated (the bank confirmation) vs real (state machine, ledger, issuance, claim).

## Live verification (2026-11-23, curl + browser)

- **INV-2026-0001** (curl): Kudzi Logistics Group · 10 × East Stand (African Stars Tour Harare) · **$130.64 all-in** (face 120.00 + service fee 9.60 + payments margin 1.04) · NET-14 due Dec 7. Settle refused short bank ref (`EFT1` → 422 with the honest message); settle on `EFT-882133-HBZ-CONFIRMED` → order **PAID_ISSUED**, invoice **SETTLED**, claim `THVCORPB4155B36`; **10 rotating passes issued** with holder label "Kudzi Logistics Group (guest · INV-2026-0001)"; wrong-phone claim 403 `WRONG_NUMBER`, right-phone claim claimed the order; **ledger invariants green** (postings_balanced, no negative balances) after the invoice-rail capture; claim redemption verified through `/api/channels/claim`.
- **INV-2026-0002** (browser, the golden path): issued through the Clients console form (harare-gospel-convention · Delegate Pass · 10 seats · NET-14) → settled through the UI settle panel (`EFT-991245-RTGS-SETTLED`) → SETTLED with claim `THVCORP8099D0FB`; the settled banner rendered the claim link; the console showed both invoices SETTLED. The settle's `order.paid` + `corporate.invoice.settled` partner-webhook deliveries landed **DELIVERED · 200** on the sink subscription (amendment 01 loop, real evidence).
- RBAC: fan 403 on `/api/clients`; staff 403 on settle (admin-only) — the matrix holds.
- Responsive: Clients console + nav verified at 375px (mobile sheet nav + footer links).

## Honest finds, fixed live (the smoke battery earned its keep)

1. **FK ordering:** the corporate hold was inserted before its order row — `holds.order_id REFERENCES orders(id)` failed the first attempt (FOREIGN KEY constraint). Fixed: order row first, then hold.
2. **Inventory leak:** the tier decrement sat OUTSIDE the create transaction (mirroring a latent pattern in `holdGroupSeats` whose comment claims otherwise) — the FK failure left 10 seats stranded (2490 ≠ 2500). Fixed at the source (guarded decrement moved INSIDE the transaction, `SoldOutSignal` typed) and the leaked seats healed to conservation (2500). The same outside-decrement pattern in the group hold path is now a NAMED defect candidate for the next D1/CD1 battery run — filed here rather than silently patched, since the group path is drill-protected surface.
3. **Claim-code shape:** minted codes contained dashes, but `redeemClaim` normalizes by stripping non-alphanumerics — a dashed code could never match its own stored row. Fixed: codes mint in the normalized shape (`THVCORP…`); the one already-minted row healed; wrong-phone/right-phone then verified through the real bridge.

## Clean-room (R5)

Corporate group invoicing is a universal industry pattern (group-sales desks, box-office invoicing) re-expressed on our own state machine, ledger, rails and claim bridge. No proprietary assets involved.

## Owner-side (founder) decisions pending

- [ ] Approve/reject Amendment 02.
- [ ] Name the client-facing self-serve portal (clients creating their own invoices) as P2 or defer.
- [ ] Confirm the settle authority (admin + bank reference) or require true dual-control (two personas) as with payouts.
- [ ] Decide whether the group-hold outside-decrement pattern (the named defect candidate above) gets a dedicated drill case before the next battery.
