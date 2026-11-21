# Teardown target matrix — Rule R5 clean-room scope

**Status:** DRAFT FOR COUNSEL SIGN-OFF · prepared 2026-11-21 · Build side
**Companion to:** [`audit-2026-11-20.md`](audit-2026-11-20.md) (repo hygiene audit — PASS)
**Governing rule:** R5 — *Ticketmaster is the floor: carbon copy at minimum, no limitations. Features and ideas are fair game; code, patents, trademarks and proprietary assets are not.*
**G1 exit evidence (master plan view 24 / view 46):** counsel sign-off on this matrix.

---

## 1. What this matrix is

The single document that defines, for legal review, **what was studied from the
incumbent (Ticketmaster) and how each studied capability is re-expressed as
original work**. It exists so that counsel signs off on a defined scope — not
on a vague assurance. Every row names the studied target, our re-expression,
where the re-expression lives (blueprint view / in-tree code), and its
clean-room status as verified by the 2026-11-20 audit.

## 2. Study inputs and their custody

| Input | Form | Custody | In-tree? |
|---|---|---|---|
| Ticketmaster teardown research (founder-commissioned) | Re-expressed analysis only: capability catalogs, parity checklist, master-plan views | `public/blueprint/` (generated HTML) | Yes — **analysis only** |
| Raw third-party materials (screenshots, pages, assets, code) | Never committed | Not in repository | **No** |
| Source workbook (founder's own) | `NG·Capability Catalog`, `TM-Parity Checklist`, etc. | Evidence archive `upload/` (tracked, never served, never shipped) | Archive only |

The 2026-11-20 audit (§3, §4) verified: no third-party proprietary code, no
patented implementations copied, no third-party trademarks in fan-facing copy
(the one nominative use was reworded, finding F3), all dependencies
permissively-licensed OSS.

## 3. The matrix — studied floor vs. our re-expression

The floor is defined by the five capability catalogs (blueprint views 27–31,
90 capabilities, MoSCoW-rated). Phase 0 implements the foundation; the
catalogs define the minimum bar the product must reach — Africa-first
leapfrogs take it beyond.

| # | Studied target (floor) | Re-expressed as | Where it lives | Clean-room status |
|---|---|---|---|---|
| 1 | Discovery, event pages, all-in pricing, seat/inventory maps (Catalog I, view 27 · rows 5–17) | Next.js PWA fan journey: discovery → event → all-in price → hold → pay → pass (Rule R4 order) | `src/app`, `src/components/fan` · live demo | ✅ original |
| 2 | On-sale surge handling, waiting rooms, queue admission, inventory integrity under contention | Rust on-sale engine: atomic holds, bounded waiting room, oversell-by-construction-zero | `platform/engine` · drill D1 (repeat-PASS) | ✅ original |
| 3 | Checkout, saved payment methods, currency display, conversion funnels (Catalog II, view 28 · rows 18–28) | One `PaymentRail` trait; four adapters (Paynow · Paystack · Stripe · PayPal); mobile-money-first UX | `platform/adapters` · drill D2/D3 (repeat-PASS) | ✅ original |
| 4 | Digital tickets, rotating entry codes, transfer, resale, gate access (Catalog III, view 29 · rows 29–46) | Pass crate: HMAC-SHA256 rotating display codes (30s rotation, 10-min offline validity, view 13), signed admission manifests, revocation snapshots | `platform/pass` · drill D3 (repeat-PASS) | ✅ original — **FTO review item §5** |
| 5 | Enterprise accounts, season tickets, B2B, settlement (Catalog IV, view 30 · rows 47–65) | REA event-sourced ledger: double-entry postings, split rules, three-way daily reconciliation per rail/currency | `platform/ledger` · invariant drill D4 | ✅ original |
| 6 | Trust & safety, data rights, channels, compliance (Catalog V, view 31 · rows 66–94) | Append-only journal, RBAC, POPIA/POPDM scope notes, WCAG 2.1 AA fallbacks (paper/assisted admission) | `platform/*`, ops corpus | ✅ original |
| 7 | Offline / poor-connectivity operations (incumbent-market gap, our leapfrog) | Venue edge: hash-chained signed snapshots, causal upload, conflict classification; offline scanner kit | `platform/edge` · drill D3 offline steps | ✅ original |

**Africa-first leapfrogs (beyond the floor, named so counsel sees the delta):**
USSD/WhatsApp ordering, instant payouts, mobile-money confirmation windows,
cash-gate realities, diaspora purchase-for-family flows (Rules R1/R2).

## 4. Prohibited classes and their enforcement

| Prohibited class | Enforcement (audit §2 method, standing tree policy §6) |
|---|---|
| Third-party source code | Dependency manifests audited — OSS only; no vendored proprietary code |
| Patents / patented implementations | §5 FTO review for the one patent-thicket area (rotating entry codes); all crypto constructions are standard primitives (HMAC-SHA256) composed originally |
| Trademarks | Fan-facing copy swept clean (F3 remediated); incumbent name appears only in internal governance text (nominative, this corpus) |
| Proprietary assets (art, fonts, media, data) | Binary sweep classified all 26 assets: AI-generated brand assets, original SVGs, MIT fonts |
| Scraped/extracted data | None — no third-party datasets in-tree |

## 5. Freedom-to-operate review item (the Pass design)

The one area flagged for explicit FTO analysis before S1 ships: **short-lived
rotating display codes for event admission** is a known patent-thicket area
among incumbent ticketing companies. Our construction (documented in
`platform/pass/src/rotation.rs`): HMAC-SHA256 over right-id + lane + time
window, 30-second rotation, ±1-window tolerance, 10-minute offline validity,
fail-closed revocation snapshots — standard cryptographic primitives, written
from the algorithm description in our own blueprint (view 13), with **no
reference to any proprietary implementation**. Counsel to confirm FTO or
prescribe design changes before Pass hardening in S1. WCAG 2.1 AA
paper/assisted fallback (view 29) is the contingency if the rotating-code
claim space requires avoidance.

## 6. Standing obligations this sign-off creates

1. Any new binary/asset entering `public/` carries provenance in the commit
   description (R5 provenance discipline).
2. Competitor trademarks stay out of fan-facing copy absent specific counsel
   approval.
3. Raw third-party teardown materials never enter the tree — analysis only.
4. Re-audit on any bulk import of external code or assets (same method as
   audit-2026-11-20).

---

## Counsel sign-off

> I have reviewed the teardown target matrix, the accompanying repo hygiene
> audit (2026-11-20), and the enforcement obligations above. The clean-room
> posture documented here is sufficient for the TicketHive Phase 0 → Phase 1
> build, subject to the FTO review in §5.
>
> **Counsel:** ______________________ **Date:** ____________
>
> Exceptions / conditions: _______________________________________________
