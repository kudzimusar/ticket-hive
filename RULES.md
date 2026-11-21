# TicketHive — Rules Set (Founder Directives)

**Status:** BINDING · Locked 20 November 2026
**Governing document:** `public/blueprint/tickethive-venture-blueprint.html` — Rules Set is **view 2** of 51
**Precedence:** These rules supersede conflicting rows in the source workbook, legacy views, and any earlier plan. Changes require founder sign-off recorded through the blueprint's release-authority view (view 51).

---

## R1 — First markets: Zimbabwe + South Africa

Wave 1 co-anchors, launching 2027.

- Zimbabwe: Harare/Bulawayo live music, comedy, festivals, gospel, faith gatherings; USD/ZiG multicurrency; diaspora buys for family; cash-gate and offline realities by design.
- South Africa: high digital adoption, established competitors (Quicket, Howler, Webtickets, TicketPro, Ticketmaster ZA); POPIA/SARB/FSCA/SASREA compliance scope.
- Kenya, Nigeria, Ghana remain Wave 2. Wave 3 (TZ/UG/RW/MA/EG/ET) follows licensing gates.
- **Effect:** All Phase 1 budgets, staffing, anchor LOIs and lighthouse events rebase on ZW + ZA. Blueprint views 21–22 govern market readiness; the market-entry supersession (view 7) stands.

## R2 — First payment gateways

| Market | Primary rail | Role |
| --- | --- | --- |
| Zimbabwe | **Paynow** | EcoCash, OneMoney, InnBucks, ZimSwitch, bank transfers |
| International / diaspora | **Stripe + PayPal** | Cards for US/UK/EU/AU buyers purchasing for family |
| South Africa | **Paystack** (chosen for easiest integration) | One API: cards, Ozow EFT, SnapScan, Apple/Google Pay; Stripe-owned, consistent with diaspora Stripe rails |

- Fallbacks (ZA): direct Ozow (instant EFT) and Yoco (cards + POS), contracted before go-live.
- Every rail lands through **Rust payment adapters**: idempotent payment intents, signed-webhook verification, daily three-way reconciliation (TicketHive Ledger ↔ PSP reports ↔ safeguarded bank statement).
- Verify before go-live: Stripe SA onboarding flows through its extended network (Paystack); PayPal receive/withdraw scope per merchant entity; Paynow callback/API capabilities per partner contract.

## R3 — Database is TrailBase; language is Rust

- **Rust** is the primary service language: on-sale engine, atomic seat holds, payment adapters, ledger domain logic.
- **TrailBase** (Rust/SQLite) is the operational database: RBAC, generated APIs, realtime subscriptions, venue edge nodes with signed snapshots and delayed sync.
- **PostgreSQL** remains the authoritative append-only, double-entry financial ledger. SQLite/TrailBase nodes are operating projections/outboxes — never independent money creation.

## R4 — Start with web/PWA

Channel order: **web/PWA (Next.js) → offline box office/scanners → WhatsApp/USSD → native apps.**

- The fan-journey order state machine ships on web/PWA first.
- No launch dependency on app stores; offline scanner drills run in parallel for lighthouse events.

## R5 — Ticketmaster is the floor: carbon copy at minimum, no limitations

- Keep Ticketmaster's original product ideas and re-express them in our way, per the two combined documents: the Ticketmaster teardown research + the 51-view venture blueprint.
- The capability catalogs (blueprint views 27–31) define the minimum feature bar; Africa-first leapfrogs (mobile money, USSD/WhatsApp ordering, offline-tolerant venues, instant payouts, event-sourced ledger) take it beyond.
- Clean-room protocol applies without exception: **features and ideas are fair game; code, patents, trademarks and proprietary assets are not.**

## R6 — The brand is TicketHive

One word, no extra "s". The display layer across the blueprint, the web app and all assets is normalized to **TicketHive**. Legacy "TicketsHive" wording remains only inside the preserved evidence archive (audit integrity).

## R7 — The plan is the guide and the floor; proof or it didn't happen

*Added 21 November 2026 by founder directive.*

- The **Venture Blueprint (51 views)**, the **Phase 0 Execution Master Plan (25 views)** and the **Ticketmaster teardown re-expression (R5)** together are the governing guide **and the minimum standard** for this project. Every build action maps to a named view; every deliverable meets or exceeds the capability floor (views 27–31). Substitutions, de-scoping, or generic web-app patterns in place of blueprint-specified behavior require founder sign-off **before** execution.
- **No generalization:** project-specific only. The TicketHive product is what the blueprint says it is — not a generic ticketing template.
- **Proof rule:** any stage claimed cleared must carry filed evidence — a dated report under `platform/ops/reports/` or an immutable `drill_runs` row — and must appear on the clearance ticker (Track A console). Claims without filed proof do not count as cleared.

---

## Operating implications (quick reference)

1. Any phase plan, budget or build order that conflicts with R1–R6 must be escalated to the founder before execution.
2. New payment rails or markets beyond R1/R2 are additions, not replacements — sequenced after Wave 1 is live.
3. All money movement designs reference the Ledger control flow (accept → confirm → reconcile → allocate → payout).
4. Build order for the platform follows: web/PWA surfaces first (discovery → event → all-in price → hold → pay → pass), then box office/offline, then conversational channels, then native apps.
