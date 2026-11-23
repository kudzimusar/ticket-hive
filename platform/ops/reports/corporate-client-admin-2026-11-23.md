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

---

## v2.4 — the corporate AR depth (same day, founder word: "standard corporate UI")

**Trigger:** the founder judged the first console pass "not thorough or something that is standard UI for a corporate." The rebuild maps to amendment 02 §2.5 (the console row) and EXCEEDS it — the sanctioned direction under R7 (meet or exceed the floor).

### What shipped (engine schema v2.4 + console rebuild)

1. **Persisted itemized quotes** (`corporate_orders.quote_json`, ALTER migration): the all-in breakdown (face + service fee + payments margin + VAT per market) is stored ON the invoice row at issue — an invoice document is evidence and must never be recomputed from a possibly-moved tier price.
2. **Relationship notes** (`client_notes` table + `GET/POST /api/clients/notes`, staff): the account-management record — conversations, terms decisions, chase history.
3. **Account lifecycle** (`POST /api/clients/status`, admin): ACTIVE ⇄ PROSPECT; a PROSPECT is gated out of invoicing (engine 409 `CLIENT_INACTIVE` + the drawer's invoice button disabled — both verified).
4. **Client 360 aggregate** (`GET /api/clients?id=`): profile + per-client stats (now with `overdue_minor`/`overdue_count`) + their orders + notes, one staff-gated read.
5. **Journal order slicing** (`GET /api/ledger/journal?order_id=`): one order's economic history, chained order → intents (capture) → payments (accrual) — the invoice's audit trail. Added to the S5 precision-filter family alongside `?intent_id=`/`?payment_id=`.
6. **Console rebuild** (`src/components/clients/clients-console.tsx`): KPI strip with AR aging (clients · open · outstanding · **overdue with count** · settled · **settlement rate** · seats settled), command bar (search across clients/invoices/POs/events, status chips with live counts, segment + market filters), expandable invoice rows (persisted quote + claim delivery + REA journal slice with Dr→Cr postings), client 360 drawer (contact, KPIs, overdue alert, invoice history with inline settle/cancel, notes with add form, statement CSV, status toggle), AR-ledger CSV export.
7. **Fresh-boot demo book** (`ensureCorporateDemoData()`, idempotent): 4 clients across ZW/ZA segments + invoices in every AR state (settled, **overdue**, open, cancelled) + relationship notes — ALL created through the real paths so ledger/holds/passes/claims are exactly what production traffic produces. One documented fixture liberty: the overdue row's `due_date`/`created_at` are backdated for the aging demo; its hold keeps the real clock, the TTL sweep owns the actual release, the ledger is never touched. (Needed because the failed platform deploy rolled the sandbox to a fresh boot, wiping the previous demo rows.)

### Live verification (2026-11-23, engine curl + browser, agent-browser)

- **Engine:** metrics return the full AR shape (`overdue_minor` 84914 / `overdue_count` 1 on the seeded book); detail aggregate returns client + orders + notes; RBAC holds (anonymous/staff-blocked routes 403 with the honest matrix message; settle/status = admin, notes = staff).
- **Browser golden path:** INV-2026-0005 issued through the form (Grace Cathedral Ministries · Harare Gospel Convention · 6 seats · PO GRACE-CHOIR-2027 · NET-14 · **$52.25 all-in**) → row auto-expands with the persisted quote → settled in the UI on bank ref **EFT-774512-RTGS-VERIFIED** → **6 rotating passes issued**, settled banner with the copyable claim link → claim **THVCORP4ABD05E5** redeemed at `/?claim=` with the client's contact phone (+263 78 330 7712) → passes live in My passes with rotating codes, holder label "Grace Cathedral Ministries (guest · INV-2026-0005)".
- **AR surfaces:** overdue invoice (INV-2026-0002, 12d past due) shows the overdue badge in the table + the KPI ring + the client drawer alert; status chips count correctly (ALL 5 · INVOICED 3 · SETTLED 2 after the settle); settlement rate recomputed 33% → **50%**; PROSPECT toggle verified both directions with the invoicing gate enforced; AR-ledger CSV export clicked clean; relationship note added through the drawer and rendered.
- **Journal slice (settled invoice):** `#1 hold_placed (Inventory.Held → Inventory.Available) · #2 payment_intent_created · #3 payment_captured (RailClearing.invoice.USD → Escrow.ClientMoney) · #4 fees_and_splits_accrued (Escrow.ClientMoney → Platform.Revenue · Promoter.Payable · Artist.Payable · WHT.Payable · Venue.Payable) · #5 order_committed (Inventory.Issued → Inventory.Held)` — the full audit trail on one screen.
- **Zero console errors** through the whole session; layout verified at 375px (KPIs stack, filters wrap, tables scroll) and desktop 1920px. Screenshots: `assets/corporate-clients-console-2026-11-23-v2.png` · `assets/corporate-console-mobile-375-2026-11-23-v2.png` · `assets/corporate-client-360-drawer-2026-11-23.png`.

### Honest finds

1. **Journal chain gap (found live):** the first `?order_id=` filter matched only events carrying `order_id` in payload — the capture (`intent_id`) and accrual (`payment_id`) events were missing from the slice. Fixed by chaining order → intents → payments in the filter; the settled invoice's slice now shows all five events.
2. **Sandbox rollback:** the platform deploy failure rolled the sandbox to a fresh boot (12:11) — the engine was down and the prior demo rows were gone. Root-caused operationally (engine restarted via `ensure-engine.sh`, demo book re-seeded through the real paths); no code defect.

## Owner-side (founder) decisions pending

- [ ] Approve/reject Amendment 02.
- [ ] Name the client-facing self-serve portal (clients creating their own invoices) as P2 or defer.
- [ ] Confirm the settle authority (admin + bank reference) or require true dual-control (two personas) as with payouts.
- [ ] Decide whether the group-hold outside-decrement pattern (the named defect candidate above) gets a dedicated drill case before the next battery.
