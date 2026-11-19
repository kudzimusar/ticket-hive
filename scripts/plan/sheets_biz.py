# -*- coding: utf-8 -*-
"""Sheets 24-27: Business systems — brand/GTM, partnerships, contracts, team."""

BIZ1 = dict(
    name="TH·Brand & GTM",
    title="Business Systems 1 — Brand, Marketing & Go-To-Market",
    subtitle="Supply-first, WhatsApp-native, diaspora-aware. The fair ticketing company.",
    col_widths=[22, 34, 30, 18],
    blocks=[
        dict(type="section", text="Positioning & messaging house"),
        dict(type="kv", rows=[
            ("Positioning statement", "For African fans, promoters and venues failed by cash gates, WhatsApp DMs and card-centric foreign platforms, TicketHive is the live-events operating system that makes buying, selling and settling tickets instant, transparent and local."),
            ("Message pillars", "1) Fair: all-in price, fee capped at 8%, no drip pricing. 2) Local: M-Pesa/MoMo/USSD/WhatsApp/cash agents. 3) Fast: instant payouts, instant refunds to wallet. 4) Honest: the ledger shows where every shilling went. 5) Undefeatable: tickets that cannot be faked."),
            ("Proof points", "Fee cap 8% vs TM's US-capped 15% (and historical 20–30%); T+0 payouts vs T+weeks; non-exclusive contracts; promoter-owned fan data; offline gates that never stop scanning."),
            ("Tone", "Warm, plain-spoken, multilingual. No dark patterns anywhere in the funnel — ever."),
        ]),
        dict(type="section", text="Launch wedges (ranked by impact × feasibility, /5 each) — from the opportunity map"),
        dict(type="table", header=["Wedge", "Impact", "Feasibility", "Score", "Phase"], aligns=["l", "c", "c", "c", "c"], rows=[
            ["Mobile-money-first checkout with instant C2B webhooks (kills screenshot verification)", 5, 5, 25, "P1"],
            ["WhatsApp-native ticketing (catalog, payment link, delivery, reminders, resale)", 5, 4, 20, "P2"],
            ["Offline-first box office & scanning (load-shedding/3G-proof, queued sync)", 4, 5, 20, "P1"],
            ["Instant payouts + settlement transparency (escrow, splits, dashboards)", 5, 4, 20, "P1"],
            ["Religious events vertical (group blocks, multi-gate, free+paid tiers)", 4, 4, 16, "P2"],
            ["Diaspora buy-for-family (dual-rail acquiring, local-currency delivery)", 4, 4, 16, "P1"],
            ["Anti-fraud suite (SIM-swap checks, rotating QR, door-list audit trails)", 4, 4, 16, "P1"],
            ["USSD + agent-assisted ordering for feature phones", 3, 4, 12, "P2"],
            ["Sports season tickets, memberships & installments (WC2030 catalyst)", 4, 3, 12, "P2–P3"],
            ["Secondary market with KYC identity + price caps", 4, 3, 12, "P2"],
            ["Cross-border multi-currency settlement for tours (netting, FX hedge)", 5, 2, 10, "P3"],
            ["BNPL installments (PayJustNow SA, Lipa Later EA)", 3, 3, 9, "P3"],
        ]),
        dict(type="section", text="Go-to-market by phase — supply-first playbook"),
        dict(type="bullets", items=[
            "Pre-launch (Phase 0–1): sign 20 anchor promoters per launch market on non-exclusive transparent terms; land 2 lighthouse events per city (one international tour, one church/convention) to prove rails at peak.",
            "Church vertical: dedicated sales desk; department block-booking tools; steward gate management; the largest recurring attendances on the continent are religious.",
            "Universities & campuses: ambassador program for comedy/Amapiano/freshers cycles; student tiers.",
            "Supermarket syndication: wholesale till API (Pick n Pay/Boxer model proven by Webtickets) — cash customers get agents, not exclusion.",
            "Telco & bank bundles: co-marketing with Safaricom/MTN and bank super-apps (white-label module); the settlement synergy with safeguarding accounts is the bank pitch.",
            "Diaspora: targeted campaigns in UK/US/EU December corridors; 'buy for family' flows with local delivery.",
            "PR: the fair-ticketing angle — every TM regulatory headline (fee caps, FTC suit) is our press hook; never trade on their marks (clean-room rule).",
        ]),
        dict(type="section", text="Channel economics (targets)"),
        dict(type="table", header=["Channel", "CAC", "Conversion expectation", "Note"], aligns=["l", "r", "l", "l"], rows=[
            ["Fan (WhatsApp/organic/referral)", "$0.45 (target)", "Group invites compound", "Viral loop: transfers happen in WhatsApp anyway"],
            ["Fan (paid social, December)", "$1.20 (target)", "Seasonal peaks", "Cap paid share <30% of fan acquisition"],
            ["Promoter/venue (enterprise sales)", "$2,500 (target)", "20 anchors per market pre-launch", "CAC amortized over multi-year non-exclusive relationship"],
            ["Church/league partnership", "$5,000 (target)", "Block revenue from day one", "Dedicated desk"],
        ]),
        dict(type="section", text="Pricing strategy"),
        dict(type="bullets", items=[
            "All-in pricing from day one: the displayed price is the paid price (regulatory tailwind, trust wedge).",
            "Fan fee hard-capped at 8% of face — undercuts TM's US-capped 15% and historical 20–30% blended all-in.",
            "Client fee transparent 2.5–3.0% with volume tiers — no advance-recoupment games, no exclusivity discounts that lock venues in.",
            "Instant payout priced as a service (0.5%) — working capital value, honestly sold.",
            "Free tier for free events (below a threshold) — churches' free conventions become tomorrow's paid inventory.",
        ]),
    ],
)

BIZ2 = dict(
    name="TH·Partnerships",
    title="Business Systems 2 — Partnerships & Integration Map",
    subtitle="What we need, from whom, by when — with fallbacks",
    col_widths=[22, 30, 26, 10, 20],
    blocks=[
        dict(type="table", header=["Category", "Partner options", "What we need", "Phase", "Deal shape & fallback"], aligns=["l", "l", "l", "c", "l"], rows=[
            ["Mobile money operators", "Safaricom (Daraja), MTN MoMo, Airtel Money, Orange Money, Vodacom", "C2B collections + webhooks; B2C disbursements; agent network access", "P1", "Standard API terms; collections-first; disbursement licences where separate; fallback: aggregator (Cellulant)"],
            ["Payment gateways", "Paystack, Flutterwave, DPO, Yoco, Ozow, Interswitch", "Cards, EFT, NIP, local acquiring per market; settlement accounts", "P1", "Multi-PSP orchestration avoids single-rail dependency"],
            ["Banks", "Equity (KE), Standard Bank / Investec (ZA), GTB/Access (NG), local banks per market", "Safeguarding/segregated accounts; settlement; FX; co-marketing", "P1", "Partner-bank model; float revenue share; fallback: tier-2 banks hungry for event flows"],
            ["Retail distribution", "Pick n Pay/Boxer, Shoprite/Checkers, telco agent networks", "Till-based sales of our inventory; agent cash-in", "P2", "Wholesale API + commission split (Webtickets-proven)"],
            ["WhatsApp / Meta", "WhatsApp Business API (Cloud)", "Template approvals; bot commerce; utility messaging", "P2", "Pre-approve event templates; per-message pricing budgeted"],
            ["SMS / USSD", "Africa's Talking, Twilio, telco SDPs", "Sender ID registration per country; USSD gateway", "P2", "DND filters (NG) — register sender IDs early"],
            ["Scanner & POS hardware", "OEM scanner vendors, Epson thermal printers, local distributors", "Venue kits (~$600–1,200 BOM est.); MDM", "P1", "Hardware-as-a-service rental; insurance; local SIM data"],
            ["RFID / cashless", "Wristband vendors (Front Gate-class)", "Festival pilots", "P3", "Partner-led pilots"],
            ["KYC / identity", "Smile ID-class vendors, national ID APIs (NIN/BVN, Ghana Card)", "Tiered KYC for payouts & resale", "P1", "Multi-vendor per country coverage"],
            ["Insurance", "Local underwriters; XCover-class platforms", "Refund protection product; E&O + IP + cyber cover", "P2", "Premium split underwriting deals"],
            ["BNPL", "PayJustNow (ZA), Lipa Later (EA)", "Installment checkout", "P3", "Attach-rate play for international tours"],
            ["Cloud & infra", "AWS af-south-1 + EU region", "Data residency, CDN, on-sale burst", "P1", "Standard terms; multi-region DR"],
            ["Universities / churches / leagues", "Church networks (RCCG-class), PSL/KPL clubs, university athletics", "Season/membership/block inventory", "P2", "Revenue-share partnerships, dedicated desks"],
            ["Counsel & compliance", "IP/antitrust counsel (US + per-market), patent agent, local regulatory advisors", "Clean-room program sign-offs; FTO memos; licensing filings", "P0", "Retainers; the REA program depends on this"],
        ]),
        dict(type="section", text="Integration priority order"),
        dict(type="bullets", items=[
            "P1 rails: Safaricom Daraja + Paystack + Flutterwave + Ozow/cards + bank safeguarding (KE, ZA, NG launch set).",
            "P1 ops: scanner fleet + MDM, thermal printers, WhatsApp utility messaging (confirmations).",
            "P2: MTN MoMo + Airtel (multi-market), supermarket till API, USSD gateway, WhatsApp commerce templates, Smile ID KYC.",
            "P3: Orange Money (francophone entry), RFID cashless, BNPL, sponsorship ad server.",
        ]),
    ],
)

BIZ3 = dict(
    name="TH·Contracts & Legal",
    title="Business Systems 3 — Contracts & Legal Framework (Our Paper)",
    subtitle="The anti-Ticketmaster contract stack — every clause is a sales pitch",
    col_widths=[24, 34, 30, 16],
    blocks=[
        dict(type="section", text="Venue ticketing agreement (our paper)"),
        dict(type="table", header=["Term", "Our position", "Why it wins", ""], aligns=["l", "l", "l", "l"], rows=[
            ["Exclusivity", "None by default (optional preferred-partner tiers)", "Regulators and venues both sour on exclusives (DOJ forced divestitures 2026)", ""],
            ["Term", "2–3 years initial", "Low commitment beats 3–10 year lock-ins", ""],
            ["Advances", "No signing advances; service-level credits instead", "No recoupment waterfalls to poison renewals", ""],
            ["Revenue share", "Transparent client fee 2.5–3.0% (volume tiers); facility charge 100% venue", "Simplicity as a weapon", ""],
            ["Fan data", "Promoter/venue owns fan data; we are processor; opt-in shared graph", "TM 'owns the list' grievance — reversed", ""],
            ["Settlement", "T+3 standard; T+0 premium (0.5%); live settlement sheets", "Cash velocity sells", ""],
            ["Renewal", "No ROFR; continuous-terms with 90-day exit assistance (data export, transition scanning)", "Confidence, not handcuffs", ""],
            ["Hardware", "Venue kit as-a-service (rental + insurance + MDM)", "Capex-free for venues", ""],
        ]),
        dict(type="section", text="Promoter MSA, fan ToS & channel agreements"),
        dict(type="table", header=["Agreement", "Key terms", "Notes", ""], aligns=["l", "l", "l", "l"], rows=[
            ["Promoter MSA", "Non-exclusive; escrow milestones (on-sale close, event day, +48h recon); promoter credit scoring for advances; WHT automation; force-majeure aligned to local law", "Standard spine per market with country schedules", ""],
            ["Fan ToS", "All-in pricing promise (fee ≤8%); instant wallet-credit refunds default; transfer & resale rules per event; arbitration opt-in (no class-action waiver optics); data consent granular", "The anti-TM ToS — every clause is marketable", ""],
            ["Resale listing terms", "KYC required; caps per event; escrow payout post-verified-admission", "Starves touts", ""],
            ["Retail/agent agreement", "Commission 2–5%; float custody & reconciliation duties; dual-control cash handling; termination for audit failures", "Cash networks need governance", ""],
            ["Sponsorship docs (P3)", "Category exclusivity per event; consent-gated activation; measurement via ledger", "Telcos, banks, breweries", ""],
            ["PSP/bank agreements", "Safeguarding, settlement, FX, indemnification (IP-infringement indemnity flows to us)", "Negotiate float revenue share", ""],
        ]),
        dict(type="section", text="Licensing roadmap (payments)"),
        dict(type="bullets", items=[
            "Phase 0–3: partner-PSP model everywhere (PSPs/MNOs/aggregators hold the licenses; we orchestrate).",
            "Phase 4: own PSP license Kenya (CBK category per volume) and South Africa (SARB PSO) where volumes justify; Nigeria PSSP evaluated at scale.",
            "Client money: segregated/safeguarding accounts per market from day one — partner banks, daily-reconciled escrow ledger, zero float recognition as revenue.",
        ]),
        dict(type="section", text="IP strategy (ours)"),
        dict(type="bullets", items=[
            "Trademarks: file 'TicketHive' (and final brand) nationally in ZA, NG, KE, GH, EG, MA, ET + ARIPO/OAPI designations + Madrid where available — BEFORE any public marketing (first-to-file regimes).",
            "Patents (PCT): TicketHive Pass rotating-credential design-around; offline settlement sync; USSD ordering flows; mobile-money payout orchestration. File before any public demo (narrow grace periods).",
            "Defensive publications for non-patented heuristics (queue fairness, anti-fraud rules).",
            "OSS compliance: SPDX/SBOM scanning every release (also protects against contamination claims).",
            "Clean-room documentation: spec/impl separation records, evidence vault, FTO memos — maintained indefinitely.",
        ]),
        dict(type="section", text="Corporate structure & tax"),
        dict(type="bullets", items=[
            "HoldCo options: Mauritius (treaty network, Africa-familiar) vs Delaware (investor familiarity) — decision with tax counsel before Seed.",
            "Country subsidiaries: TicketHive (Pty) Ltd ZA; TicketHive Ltd KE; TicketHive Ltd NG; branch/partner entities per Wave 2–3 market.",
            "VAT engine: split invoicing face value vs fees vs facility charges per market rate; WHT certificates auto-issued for artist payouts.",
            "Transfer pricing policy for intercompany platform fees — set up before multi-market operations.",
        ]),
    ],
)

BIZ4 = dict(
    name="TH·Team & Operations",
    title="Business Systems 4 — Team, Hiring & Operations",
    subtitle="18 people at MVP to ~105 at Year 5; gate-hour support across GMT–GMT+3",
    col_widths=[22, 30, 30, 16],
    blocks=[
        dict(type="section", text="Founding team (mandates)"),
        dict(type="table", header=["Role", "Mandate", "Background sought", ""], aligns=["l", "l", "l", "l"], rows=[
            ["CEO", "Supply acquisition, fundraising, regulator relationships", "Live events or fintech operator; pan-African network", ""],
            ["CTO", "Platform, ledger, REA program executive owner", "Distributed systems; payments; event-sourcing", ""],
            ["Head of Payments & Compliance", "Rail integrations, safeguarding, licensing, KYC/AML", "PSP/central-bank experience in ≥2 launch markets", ""],
            ["Head of Supply (venues/promoters)", "Anchor deals, church/league desks", "Promotion or venue management background", ""],
            ["Head of Growth", "Fan acquisition, WhatsApp/diaspora channels, PR", "Consumer growth in African markets", ""],
            ["REA Analysis Lead (Team A)", "Teardown campaigns, evidence vault, spec pipeline", "Reverse engineering + agent tooling; owns clean-room discipline", ""],
        ]),
        dict(type="section", text="Headcount plan by function"),
        dict(type="table", header=["Function", "Y1 (18)", "Y2 (32)", "Y3 (55)", "Y5 (105)"], aligns=["l", "r", "r", "r", "r"], formats=["@","int","int","int","int"], rows=[
            ["Engineering (incl. Team A analysis)", 8, 14, 22, 38],
            ["Supply & partnerships", 4, 7, 12, 22],
            ["Support & ops (incl. gate-hour)", 3, 6, 11, 22],
            ["Growth & marketing", 1, 3, 6, 13],
            ["Compliance & finance", 1, 1, 2, 5],
            ["G&A / exec", 1, 1, 2, 5],
        ]),
        dict(type="section", text="Key hires & timing"),
        dict(type="bullets", items=[
            "P0: REA Analysis Lead + IP counsel (retained) — clean-room program cannot start without them.",
            "P1: Settlement engineer (ledger core); country managers KE + ZA; fraud lead.",
            "P2: WhatsApp/USSD product lead; church vertical lead; retail/agent network manager.",
            "P3: licensing lead (own PSP filings); sponsorship sales; data products lead.",
        ]),
        dict(type="section", text="Operating model"),
        dict(type="bullets", items=[
            "Support: 24/7 during gate hours across GMT to GMT+3; December surge staffing (25–40% of annual volume); WhatsApp-first support in local languages.",
            "On-sale war rooms: rehearsed runbooks per event tier; status page; incident comms templates.",
            "Ops: hardware-as-a-service logistics (customs, in-country SIM data, rental/insurance); cash CIT partnerships; venue kit SLAs.",
            "Culture & training: clean-room onboarding for every hire; annual reverse-engineering law training; no-prior-exposure attestations for Team B.",
            "Advisors to recruit: IP/antitrust counsel, payments executive (MNO/PSP background), live events veteran (promoter side), event-sourced ledger architect, church relations, sports club executive.",
        ]),
    ],
)

SHEETS = [BIZ1, BIZ2, BIZ3, BIZ4]
