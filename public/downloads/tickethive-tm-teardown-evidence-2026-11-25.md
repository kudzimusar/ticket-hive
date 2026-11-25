# REA teardown — Ticketmaster customer & corporate surfaces

**Status:** RESEARCH COMPLETE · 2026-11-25 · analysis-only (clean-room, R5)
**Trigger:** founder directive 2026-11-25 10:13 — "rebuild the development plan based on real
facts and not guesses… let's research again using REA plan so we can truly reverse engineer this
thing. Do not build anymore."
**Method:** REA (Reverse Engineer Anything, morluto/rea) applied as an evidence-based teardown:
live DOM crawls of ticketmaster.com (browser UA, analysis-only), the founder's six screenshots
(archived in `upload/`), and public documentation. No proprietary code, assets, or data enters
the tree; facts below are re-expressed observations.
**Companion:** [`rea-replan-2026-11-25.md`](rea-replan-2026-11-25.md) — the rebuilt development
plan this corpus feeds.

---

## Part A — the customer side (the founder's six screenshots, made factual)

### A1. Global shell (every page, first screen)

| Element | Observed facts (source: live homepage DOM) |
|---|---|
| Utility bar (top, black) | Country/locale selector ("US — United States selected, change country") · **Hotels** (travel.ticketmaster.com, own subdomain with session uid) · **Sell** · **Gift Cards** · **Help** (help.ticketmaster.com, own help-center domain) · **VIP** · **PayPal — Preferred Payments Partner** badge (sponsorship lockup, also in mobile drawer) |
| Main header (blue) | logo · **Concerts** · **Sports** · **Arts, Theater & Comedy** · **Family** · **Cities** · **Sign In/Register** (person icon) |
| Global search | ONE composite 3-segment bar: **LOCATION** ("City or Zip Code", autocomplete + suggestions) · **DATES** ("All Dates" + dropdown, date-range picker with Clear) · **SEARCH** ("Artist, Event or Venue") + blue Search button; voice affordance in screenshot 6 |
| Persistent feedback | Blue "Feedback" pill widget, bottom-right, on every page |
| Browser support strip | Chrome/Firefox/Safari/Edge download links (IE-class deprecation posture) |

**The pattern:** commerce, support and cross-sell live in a utility bar *above* the category nav;
discovery categories are only five; account entry is one item. Everything else in the IA hangs
off these two bars + the footer.

### A2. Navigation taxonomy — counted, not guessed (live category-page DOMs)

| Category | Taxonomy size | Pattern |
|---|---|---|
| Concerts | **23 genres** — Alternative, Ballads/Romantic, Blues, Children's Music, Classical, Country, Dance/Electronic, Folk, Hip-Hop/Rap, Holiday, Jazz, Latin, Medieval/Renaissance, Metal, New Age, Other, Pop, R&B, Reggae, Religious, Rock, World (each a real URL with `classificationId` filter param) | Mega-menu drawer: back-chevron + panel title + X close; **POPULAR** curated shortlist (5) above the fold; **DISCOVER MORE** full alphabetical list below divider; **"All {Category} →"** blue catch-all link; A–Z jump rail behind the modal (screenshot 2) |
| Sports | **48 subgenres** — Baseball, Basketball, Boxing, Equestrian, eSports, Football, Golf, Gymnastics, Hockey, Ice Skating, Lacrosse, Martial Arts, Motorsports/Racing, Rodeo, Rugby, Soccer, Softball, Swimming, Tennis, Track & Field, Wrestling + 27 more | Same drawer pattern |
| Arts, Theater & Comedy | **19 subgenres** — Children's Theater, Circus & Specialty Acts, Classical, Comedy, Cultural, Dance, Espectaculo, Fashion, Fine Art, Magic & Illusion, Multimedia, Opera, Performance Art, Puppetry, Spectacular, Theater, Variety, … | Same drawer pattern |
| Family | **11 subgenres** — Children's Music, Children's Theater, Circus/Specialty Acts, Fairs/Festivals, Film/Family, Ice Shows, Latin Children's, Magic/Illusion, Puppetry, Rodeo, Misc (screenshot 5) | Same drawer pattern |
| Cities | **75 US cities** in the full directory + 8 popular (NYC, LA, Las Vegas, Chicago, Atlanta, Nashville, Denver, Miami) each a dedicated `/discover/{city}` page | Picker modal: POPULAR cities, alphabetical DISCOVER MORE, "All Cities →" (screenshot 3) |

**In-menu affordances** (screenshots 2/3/5): an edit/customize control (personalizable genre
shortlist) and a voice-input control, as a floating two-icon pill inside every mega-menu.

### A3. Homepage anatomy (live DOM, above + below fold)

- **Hero mosaic / promo carousel** (screenshot 6): large hero tile (artist photo, category
  badge "ROCK", headline, blue accent) + stacked event tiles (category badges, status eyebrows
  like "NOW ON DEMAND", gifting teaser "TICKET DEALS ARRIVE ON …").
- **Popular artists rail** — genre-badged artist cards: Rock (Oasis, Zach Bryan), Pop (P!NK,
  Eagles, U2, Z100's Jingle Ball, Noah Kahan), Heavy Metal (Metallica), Country (Lady A),
  R&B (Usher Raymond & Chris Brown). Each → dedicated artist page.
- **Team rails** — NBA (Nets, Suns, Hawks, Warriors, Heat, Hornets, Magic, Spurs), NFL
  (Giants, Raiders): team → artist-style season page.
- **Arts rail** — Musicals (Hamilton Touring/NY), Ice Shows (Disney On Ice ×3 variants),
  Comedy (Giggly Squad, John Mulaney, Matt Rife, Franco Escamilla, Gabriel Iglesias, Jo Koy),
  Spectacular (Wizard of Oz at Sphere).
- **Family rail** — Coachella (filed under Family!), PBR bullriding, Westminster Dog Show,
  Harlem Globetrotters, rodeos.
- **Guide cards** — league ticket guides (NBA/NHL/MLS/MLB "ac_link=hpguide"), **Black Friday
  Deals** (`/holiday` — "up to 50% off"), **All In Prices Explained** (`/welcome/all-in`),
  blog content cards (what to bring to a concert, account manual, Broadway NYC).
- **City tiles** — 8 popular cities.
- **Commercial strip** — Gift Card, Ticket Deals, VIP Packages, Sell on Ticketmaster.

### A4. Discovery surfaces

- **Search results page** (live DOM): country switcher, toggle search bar, date-range filter
  with Clear, event rows showing full composite label ("Zach Bryan, Philadelphia, PA Lincoln
  Financial Field 5/25/27, 7:00 PM") + "Open additional information for …" a11y pattern;
  **parking as separate purchasable listings** ("Zach Bryan Parking", "South Lot Parking").
- **Artist page** (live DOM, 836KB): **Save {artist} to favorites** · list view / calendar view
  toggle · date-range filter · event rows with venue + support-act billing ("w/ John Fogerty")
  · breadcrumb · "Artist content navigation" rail · search suggestions · location suggestions
  · ad slot. Festival pages appear as artist-style pages (GoldenSky).
- **Category pages**: taxonomy chips (A2), event grids, guide content.
- **City pages**: `/discover/{city}` per-city event hubs.

### A5. Event page + onsale queue (public docs; event URLs are bot-gated, 401 from sandbox)

- "See Tickets" / arrow → **interactive seat map** (zoom, choose-your-own seats) — help article
  9663268097681; business.ticketmaster.com/interactive-seat-maps (2025-12-10): "real-time
  onsale insights… Interactive Seat Maps and **Smart Queue**… enhance the fan experience and
  boost conversions."
- **Queue / waiting room** (blog 2025-10-02 "how ticketmaster queue works"): queue positions,
  bots kept out, "know where you are in line" (all-in page), real-time updates in queue.
- Event page facts from screenshot 6 + welcome hub: onsale countdown, alerts/favorites,
  setlists (blog), event info (age, venue).

### A6. Pricing & fees — the all-in standard (live `/welcome/all-in` page)

- **All In Price = total price including fees** (service fee, facility charge, order
  processing fee); local taxes and delivery fees added at checkout. CBS News/fee-report:
  $65 face can land at $224 with mandatory charges — the reason all-in exists.
- All-in page sections observed: "See The Total Price Up Front", "Know Where You Are in Line",
  "Get Real-Time Updates", "How We're Keeping Bots Out", "Sign in faster with **passkeys**".
- Resale pricing: "Priced by the reseller who sets the base ticket price and earns all
  proceeds minus fees" (help 9663528775313). Dynamic pricing / Platinum during presales
  (Verified Fan) — documented in market reporting; treat as capability, re-express policy
  ourselves.
- **Price alerts / Deal Scores / filters+sort** surfaced by price-tracking ecosystems.

### A7. Checkout & payment

- Delivery fee only on chosen delivery; mobile ticketing free (Account Manager enterprise
  page: "Mobile ticketing is FREE").
- App snippet: **installments** ("…installments and more"); PayPal preferred partner; card,
  Apple/Google Pay (Paystack-equivalent rails in our stack); passkeys for sign-in speed.

### A8. Account & ticket management (welcome hub — live DOM)

Topics enumerated by TM's own "Get Started" hub: Account User Guide · Keep It All Up To Date ·
**Verify Your Account** · **Account Protection** (security tips, password) · Manage Your
Account · **Transfer Tickets** · Ticketmaster App · **Favorites & Alerts** · GET TICKET
ALERTS · **SET A REMINDER** · Buying Tickets · **GET READY FOR THE SALE** · HOW TO GET INTO
THE PRESALE · **TICKETMASTER REQUEST** (fan-demand registration) · FIND CONCERT SETLISTS ·
INTERACTIVE SEAT MAP GUIDE · VIP PACKAGES & UPGRADES · SELLING TICKETS · Refunds and
Exchanges (purchase-policy article) · contact-us · help center categories (My Account …).
Plus: **Watchlist** for on-sale alerts (app page), personalized event picks (app page),
**passkeys** (all-in page), My Account at `/member`, Sign In/Register combined entry.

### A9. Selling & resale (live `/sell` page)

- Landing: "Sell on Ticketmaster. When you're out, get other fans in" · sell CTA ·
  illustrations + **four how-to videos** (how to sell, how to list, how to set prices, how
  sales are handled) · **Check your tickets for instant offers** · seller profile ·
  **tax identification information** (1099-class reporting) ·
- **11-question FAQ** (the seller-ops surface): listing · editing/removing listings · how and
  when paid · **verify two ticketmaster deposits to get paid by direct deposit** · listing
  fee (none to list) · ticket-type eligibility · **price caps on listings** · bank-country
  matching · resale eligibility · transfer vs sell distinction · selling from mobile.

### A10. Commerce surfaces (live pages)

| Surface | Facts |
|---|---|
| Gift Cards (`/giftcards`) | Buy · Terms of Use · **Check Balance** · Expiry Information · **Event / Venue Cards** (venue-branded gift cards) |
| VIP (`/vip`) | VIP GUIDE · Trending packages · **Happening Soon** · **Meet & Greet** packages · **Special Access** packages — package taxonomy across artists (Megadeth … Bon Jovi) |
| Ticket Deals (`/ticketdeals`) | Featured deals hub; **Black Friday deals up to 50% off** at `/holiday` |
| Hotels | travel.ticketmaster.com — hotel/travel cross-sell with its own booking flow |
| Event insurance | **Allianz** "event ticket protection" in footer partners |
| Parking | sold as separate line items in search results (A4) |

### A11. Passes & entry

- **SafeTix**: rotating barcode — refreshes "every 15 seconds" (help 26584309038353; marketed
  "every few seconds"), animated live element signalling authenticity; device-binding and
  transfer-window controls (20-hour transfer cutoff reported); copy/screenshot-proof.
- Wallet: **Add to Apple Wallet / Add to Google Wallet** per ticket (help 9612381551761);
  ticket copy always remains in-app.
- App: "Buy, Sell, Transfer… simply and safely" (App Store page); watchlist; personalized
  picks; My Tickets.

### A12. Trust & safety (public posture)

"Verified Tickets" title tag (homepage) · queue keeps bots out · Verified Fan registration
presales · all-in price transparency · feedback widget · "Do Not Sell or Share My Personal
Information" privacy portal link (footer, OneTrust) · privacy/cookie policy domains · Ad
Choices.

### A13. Footer — the network moat, itemized (live DOM)

- **Helpful links:** Terms of Use · Help/FAQ · My Account · Contact Us · Do Not Sell or Share
  My Personal Information · Get Started.
- **Our Network:** Live Nation · House of Blues · **Front Gate Tickets** · **TicketWeb** ·
  **universe** · NFL hub · NBA hub · NHL hub · Ticketmaster Blog · **Ticketing Truths** · Ad
  Choices · Careers (Workday) · **Ticket Your Event** (business contact) · Innovation
  (business future-focused).
- **Partners:** PayPal · **Allianz insurance** · **AWS** · **Affiliates**
  (developer.ticketmaster.com/partners).
- **Legal:** Our Policies · Privacy Policy · Cookie Policy. **Social:** 5 networks + blog.
  **Get Our App:** App Store + Play Store links.
- **Network reading (R5):** TM's consumer footer doubles as a B2B lead-gen surface ("Ticket
  Your Event") and a partner ecosystem display (insurance, cloud, payments, affiliates).

## Part B — the corporate side (map-level; direct business site 403 from sandbox, facts via search + developer site)

1. **TM1** — "enterprise-grade platform" for venues/promoters: **drag-and-drop venue layout
   design**, inline editors, floor plans + pricing configuration, all event types;
   **real-time collaboration between promoters and box office managers** on pricing; companion
   **TM1Reports mobile app** for live event-performance data.
2. **Host** — box-office POS platform (5-session training: selling basics, working with
   accounts, …); the venue-side terminal system.
3. **Archtics** — primary ticketing system + CRM: account maintenance (name/address/email
   attributes), order and payment processing, ticket fulfillment; exposed to partners via the
   **Season Ticketing API**.
4. **Account Manager** (am.ticketmaster.com) — a **per-team/venue/theatre branded site**
   ("Each Account Manager site is specific to a team, venue or theatre"): purchase, upgrade,
   manage tickets; **view and pay invoices**; mobile management; free mobile ticketing.
5. **Client services org** — every client gets a **dedicated account team** (account lead +
   operations specialist); flexible training options; support portal.
6. **Interactive Seat Maps + Smart Queue** — client-facing revenue tooling.
7. **SafeTix client controls** — resale/transfer policy controls from the client side
   (business article "Harness the power of SafeTix in 2025").
8. **All-in pricing for clients** — B2B rollout of consumer price transparency.
9. **Event creation & management** — "venues, teams, and promoters collaborate, customize,
   and optimize every live event" (business solutions page).

## Part C — the developer/partner program (live developer.ticketmaster.com)

**13 public APIs:** Discovery API v2 · Commerce API · Publish API · **Open Ticketing Service**
(+ testing harness) · Partner API · Top Picks API · **Inventory Status API** · Discovery Feed ·
International Discovery API · **Season Ticketing API** (Archtics) · **Presence API** · 3rd
Party Integration API · API status page. **Presence SDK** (mobile entry). **5 widgets:**
event discovery · countdown · calendar · map · WordPress. API Explorer sandbox.

---

## Evidence register (fact → source)

| # | Fact | Source |
|---|---|---|
| E1 | Utility bar + 5-category nav + Sign In/Register | live DOM `ticketmaster.com/` 2026-11-25 |
| E2 | 3-segment global search (location/dates/search) | live DOM + founder screenshot 10.13.42 |
| E3 | Concerts 23 genres w/ classificationId URLs | live DOM `/discover/concerts` |
| E4 | Sports 48 / Arts 19 / Family 11 subgenres | live DOM category pages |
| E5 | 75-city directory + 8 popular | live DOM `/discover/cities` |
| E6 | POPULAR + DISCOVER MORE + "All X →" + A–Z rail + back/close + edit + voice pills | founder screenshots 10.12.32/.42, 10.13.03 |
| E7 | Mobile drawer: categories + Hotels/Sell/Gift Cards/Help/VIP + PayPal badge | founder screenshot 10.12.54 |
| E8 | Homepage mosaic/artist/team/guide/city rails + Black Friday + all-in card | live DOM homepage |
| E9 | Search results: date filter, composite labels, parking listings | live DOM `/search?q=zach%20bryan` |
| E10 | Artist page: favorites, list/calendar toggle, date filter, billing, breadcrumb | live DOM artist page |
| E11 | Interactive seat map + Smart Queue | help 9663268097681 · business TM interactive-seat-maps 2025-12-10 |
| E12 | Queue: position, bots, real-time updates | blog "how ticketmaster queue works" 2025-10-02 · all-in page |
| E13 | All-in price def + fee stack + passkeys | live DOM `/welcome/all-in` · help 9663528775313 |
| E14 | Sell page 11-question FAQ + instant offers + tax ID + deposit verification | live DOM `/sell` |
| E15 | Gift cards: balance check, expiry, event/venue cards | live DOM `/giftcards` |
| E16 | VIP package taxonomy; ticket deals; Black Friday | live DOM `/vip`, `/ticketdeals`, `/holiday` links |
| E17 | SafeTix 15s rotating barcode, wallet add, app copy | help 26584309038353 · 9612381551761 · conduition.io 2024 |
| E18 | Account feature topics incl. Request, reminders, presale guides, setlists | live DOM `/welcome` |
| E19 | TM1, Host, Archtics, Account Manager, account teams | business.ticketmaster.com via search · am.ticketmaster.com · developer season-ticketing page |
| E20 | 13 APIs + Presence SDK + 5 widgets | live DOM developer.ticketmaster.com |

**Could not verify from this sandbox (honesty):** event-page DOM (bot-gated, 401),
business.ticketmaster.com direct pages (Cloudflare 403 — facts via search results), checkout
DOM (auth-gated). Founder's Mac can capture these on request; nothing in this plan depends on
guesses about them — the flow is documented by TM's own help/welcome/queue pages.
