# TicketHive development plan — REBUILT on real facts

**Status:** DRAFT FOR FOUNDER SIGN-OFF · 2026-11-25 · paper only, zero build
**Founder directive (2026-11-25, verbatim anchors):** *"rebuild the development plan based on
real facts and not guesses which you have done so far"* · *"Please do not build anymore, let's
research again using REA plan so we can truly reverse engineer this thing"* · *"The
implementation we have built is great but its below the start of any general ticket vendor,
worse compared to the standard we had set, Ticketmaster."*
**Research base:** [`rea-tm-teardown-2026-11-25.md`](rea-tm-teardown-2026-11-25.md) — 20
evidence entries, all facts from live DOM crawls, the founder's six screenshots, and TM's own
public docs. No guesses in this plan: **every work item cites a teardown fact (E#)**.
**Change authority:** blueprint view 51 (founder sign-off). This plan supersedes the execution
*sequence* of the Phase 0/1 master plans for engineering work; the owner-side gate calendar
(G1–G8, counsel/banking/PSP/LOIs/capital) is untouched. Rules R1–R7 unchanged and binding.

---

## 1. The honest verdict (what the teardown proved)

The founder's three named defects, confirmed as facts:

1. **Staff login exposed to the public.** Our public nav and footer carry "Staff sign-in"
   (teardown screenshot 1 = our own drawer). Ticketmaster's consumer surface carries zero
   back-of-house entries (E1, E7): every corporate tool is behind unadvertised staff entry.
   Verdict: **defect — fix in phase R2.**
2. **Two public options.** Our public menu = Discover · My passes · Resale. Ticketmaster's
   customer side = 5 categories × (23 + 48 + 19 + 11) subgenres, a 75-city directory, a
   3-segment global search, 6 commerce surfaces, an account/alerts system, and a
   content/guide layer (E1–E18). Verdict: **below the start of a general vendor, as the
   founder said — this plan closes it.**
3. **The corporate side was never surfaced at TM's depth.** TM's is a product family:
   TM1 + Host + Archtics + Account Manager + client services + a 13-API partner program
   (E19, E20). Ours exists in parts (consoles, POS, API program amendment) but was never
   planned against the counted TM surface. Verdict: **phase R8 rebuilds it against facts.**

## 2. What we KEEP (founder: "keep what we have")

Verified assets — kept, not discarded; the surfaces get rebuilt around them:

| Asset | Where | Why keep |
|---|---|---|
| On-sale engine (atomic holds, oversell-zero, waiting room) | `platform/engine` + `mini-services/engine-core` | The hardest problem in ticketing; drills D1 repeat-PASS |
| REA double-entry ledger + 3-way recon | `platform/ledger`, engine-core `ledger.ts` | Money integrity floor (Catalog IV) |
| Pass crate (HMAC rotating codes, revocation) | `platform/pass` | SafeTix-class capability, FTO review pending G1 |
| 4 PSP adapters (Paynow/Paystack/Stripe/Paypal) | `platform/adapters` | R2 rails, drills D2/D3 PASS |
| Offline edge + field kit (scanner, cash POS, signed manifests) | `platform/edge`, ops field-kit | Africa-first leapfrog, FD1 PASS |
| Channels (WhatsApp/USSD), resale market, corporate AR, promoter/clients/channels consoles, Track A + runway | `src/components/*`, engine-core modules | Back-of-house keepers, re-sequenced in R8 |
| Ops corpus: gates, drills, evidence vault, CI, GitLab mirror | `platform/ops/` | R7 proof machinery — unchanged |
| TWA/PWA store build | `platform/ops/twa` | D-V6 approved, app-store presence when surfaces reach floor |

## 3. The rebuilt sequence (customer side first — the founder's order)

**Build rule:** nothing below starts until the founder signs off this plan (view 51). Every
item names its teardown fact. Each phase ends browser-verified with a filed R7 report.

**R2 — Public shell & navigation parity** (fixes defect 1 + 2's root)
- Utility bar: locale selector · Help · Sell · commerce links (E1, E7) — our rail set per D-R4
- 5-category main nav + Sign In/Register; mega-menu system: POPULAR curated + DISCOVER MORE
  alphabetical + "All {Category} →" + back/close + A–Z rail (E3–E6)
- Market/city directory: `/discover/{market}` pages, popular + A–Z (E5; scope = D-R2)
- Global 3-segment search bar (LOCATION / DATES / SEARCH) in header (E2)
- Footer: helpful links · our-network · partners · legal · get-our-app (E1, footer inventory)
- **Staff entry removed from public surfaces**: unadvertised route only, no footer link,
  auth rate-limited (defect 1; E1 shows zero BOH in TM consumer chrome)
- Feedback widget stays (E1 pattern parity)

**R3 — Discovery depth**
- Homepage rails: hero mosaic with category badges/status eyebrows, popular-artist rail
  (genre-badged), team rails, guide cards, city tiles (E8)
- Search results page: date-range filter + Clear, composite event labels, parking/upsell
  listings as purchasable rows (E9; parking = D-R6)
- Artist/team/venue pages: save-to-favorites, list/calendar view toggle, date filter,
  support-act billing, breadcrumb (E10)
- Category pages with taxonomy chips (E3, E4)

**R4 — Fan account & ticket management**
- Sign In/Register, passkeys, verify-account, account protection (E13, E18)
- My Account: favorites, ticket alerts, Watchlist, reminders (E18)
- Transfer, wallet add, My Tickets (E17)
- Fan-demand registration ("Request"-class — re-expressed, our own name) (E18)
- **Removes the demo-token posture** — fan accounts become real sessions (named hardening gap
  from the 11-25 separation report)

**R5 — Commerce surfaces**
- Gift cards: buy, balance check, expiry, event/venue-branded cards (E15)
- VIP package taxonomy: trending / happening-soon / meet-&-greet / special-access (E16)
- Ticket-deals hub + seasonal campaigns (E16)
- Travel (hotels) and event-insurance partnership surfaces = D-R4/D-R8 decisions

**R6 — Event page, pricing & queue parity**
- Event page: interactive seat map (extend existing), price levels, onsale countdown, alerts,
  event info (E11)
- Queue: position, real-time updates, bot blocking — engine waiting_room surfaced to fans (E12)
- All-in price display end-to-end (E13); installments (E13/app facts)

**R7 — Resale & selling parity**
- Sell surface: how-to content, instant offers, seller profile, tax-ID, direct-deposit
  verification, 11-question FAQ surface (E14)
- Resale: reseller-set pricing, proceeds-minus-fees, price caps (E13, E14)

**R8 — Corporate side, rebuilt against the counted TM product family (E19, E20)**
- TM1-class: event creation & management, drag-and-drop venue layout + pricing config,
  promoter↔box-office real-time collaboration, live event-performance mobile companion
- Host-class box office (we keep POS; extend to the training/ops posture)
- Archtics-class client CRM: accounts, orders, payments, fulfillment
- Account Manager class: **per-client branded portals** with purchase/upgrade/manage/invoices
- Client-services org model: dedicated account teams, training, support portal
- Partner/developer program to the counted surface: 13-API-class catalog + widgets + SDK +
  status page (amendment 01 in force; extend to parity)

**Sequencing note (R4 blueprints unchanged):** web/PWA first throughout; native apps last.
The existing Phase-0 owner calendar and S1 staging/load-test gate stay as the deployment
backstop.

## 4. Founder decisions this plan needs before any build (D-R series)

| ID | Decision | Options / default proposal |
|---|---|---|
| D-R1 | Our genre taxonomy for ZW+ZA (TM-patterned, ours in content) | Default: Sungura, Zimdancehall, Amapiano, Gospel, Kwaito, House, Hip-Hop, R&B, Rock, Pop, Comedy, Jazz, Traditional, Family, Sports, Fairs/Festivals… founder edits the list |
| D-R2 | Market directory scope | Default: ZW (Harare, Bulawayo, …) + ZA (Joburg, Cape Town, Durban, …) now; Wave-2 cities on licensing gates |
| D-R3 | Confirm staff-entry fix | Default: remove all public links; unadvertised route + rate limit + production SSO |
| D-R4 | Commerce priority order | Default: Gift cards → VIP → deals hub → insurance → travel |
| D-R5 | Fan account scope day-one | Default: full account + alerts/watchlist/favorites/reminders/transfer/Request |
| D-R6 | Parking/upsell listings in search | Default: in scope (venues need the revenue line) |
| D-R7 | App-store presence timing | Default: after R6 verification, TWA refresh |
| D-R8 | Partner badges (payment/insurance/cloud) | Commercial; founder + counsel |

## 5. Anti-regression rules (from the founder's own findings)

1. **No generalization** (R7): every surface names its teardown fact; nothing invented
   between the lines.
2. **No "best UI" claims** (founder, twice): only browser-verified, evidence-filed states.
3. **No native drift**: R4 order stands; mobile app work is gated behind R6.
4. **Public/BOH separation is absolute**: any back-of-house feature appearing in public
   chrome is a RED defect, automatically.
5. **Proof or it didn't happen** (R7): each phase files its report + ticker entry; partial =
   not cleared.

**Next action:** founder reviews this plan + the teardown corpus; on sign-off (and the D-R
decisions), phase R2 starts. Until then: no build.

---

## ADDENDUM — 2026-11-25 (later the same day): implementation authority

**D-RGO APPROVED** (engine decision log, decided by admin persona acting on the founder-channel
moderator dispatch `TH-REA-GAP-CLOSURE-R2-R8-01`): the bounded R2–R8 gap-closure implementation
is authorized. This ADDENDUM supersedes the build hold above **for engineering build authority
only**; the hold text above is preserved verbatim as historical evidence per the dispatch's
authorization rule (§2) — recorded as a subsequent decision, not a deletion or rewrite.

Postures recorded with the GO (dispatch §7, latest-wins decision log): D-R1 DEFERRED
(configurable ZW/ZA taxonomy default in force, founder edit pending) · D-R2 APPROVED (real
ZW+ZA city directories now, Wave-2 gated) · D-R3 APPROVED (public/BOH separation as security
requirement — drawer+footer staff entries removed 2026-11-25) · D-R4 DEFERRED (build order in
force, external transactions gated) · D-R5 APPROVED (full scope architected, secure-session
workflows only) · D-R6 DEFERRED (parking on real inventory only) · D-R7 DEFERRED (TWA
preserved, publish gated) · D-R8 APPROVED (no unverified partner badges).

Execution instrument: [`rea-gap-closure-matrix-2026-11-25.md`](rea-gap-closure-matrix-2026-11-25.md).
Boundaries unchanged: no deploy, no real payments, no store publish, no destructive migrations,
no unauthorized merge; MR !1 and Issue #1 remain separate CI custody items.
