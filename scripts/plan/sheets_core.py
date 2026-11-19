# -*- coding: utf-8 -*-
"""Sheets 1-3: Cover & Guide, Executive Summary, Venture Definition & Brand."""

W6 = [22, 30, 34, 26, 22, 18]          # typical 6-col width profile
W5 = [24, 30, 36, 30, 22]
W4 = [26, 34, 40, 30]
W3 = [26, 40, 44]
W2 = [30, 60]

COVER = dict(
    name="Cover & Guide",
    title="TicketHive — Africa's Live Events Operating System · Business Plan v1.0",
    subtitle="TicketHive · Prepared 19 November 2026 · 39 worksheets · Confidential — internal strategy document",
    col_widths=[24, 32, 30, 30, 24],
    blocks=[
        dict(type="kv", rows=[
            ("Venture", "TicketHive — a pan-African ticketing, payments and settlement platform for live events. Tagline: Where Africa Gathers."),
            ("Mandate", "Clone Ticketmaster's capabilities using REA — Reverse Engineer Anything (github.com/morluto/rea) — then exceed it for Africa. Ticketmaster is the minimum requirement bar."),
            ("Mission", "Make every African event ticketable, payable and trustworthy — and settle every shilling, naira, rand and cedi transparently, in hours, not weeks."),
            ("Method", "Three moves: (1) systematic REA teardown of the leader's public surfaces, (2) clean-room rebuild to full feature parity, (3) Africa-first leapfrog: mobile money, USSD & WhatsApp ordering, offline-tolerant venues, instant payouts, an event-sourced economic ledger."),
            ("Prepared by", "Five parallel research/build agents (Ticketmaster business & legal; Ticketmaster technology; REA toolchain & clean-room program; African market; delivery portal) — November 2026."),
        ]),
        dict(type="section", text="How to use this workbook"),
        dict(type="bullets", items=[
            "Read Executive Summary, then TH·Business Model Canvas for the shape of the venture.",
            "Reviewers asked to find what is missing: go straight to GAP·TM vs TicketHive (capability-by-capability coverage + candidate additions) and GAP·Open Questions (what still needs primary verification).",
            "Ticketmaster teardown sheets (TM· prefix) are the specification of the minimum bar; TH· sheets are our answer; AF· sheets are the market reality; FIN·/EXE· are the numbers and the plan.",
            "Every research-backed row carries a source tag. Numbers marked (est.) or (verify) must be confirmed against primary sources before any external use (investors, partners, press).",
            "Legal clean-room rules in REA·Legal Guardrails are binding on the whole program: features and ideas are fair game; code, patents and trademarks are not.",
        ]),
        dict(type="section", text="Source tags & confidence legend"),
        dict(type="table", header=["Tag", "Meaning", "Detail", "", ""], aligns=["l", "l", "l", "l", "l"], rows=[
            ["[R1]", "Ticketmaster business & legal research", "Corporate history, fees, contracts, IP, brand rules, dependencies, DOJ/FTC litigation status to Nov 2026.", "", ""],
            ["[R2]", "Ticketmaster technology research", "Products, stack, on-sale engineering, SafeTix, payments, security incidents, integrations, client-observable map.", "", ""],
            ["[R3]", "REA toolchain & clean-room legal analysis", "morluto/rea capabilities, teardown program design, legality, two-team clean-room methodology, IP guardrails.", "", ""],
            ["[R4]", "African market research", "Market size, 10 country profiles, payment rails & fees, competitors, regulation, infrastructure, culture, distribution.", "", ""],
            ["[V]", "Verified by live fetch (Nov 2026)", "Checked against a primary or near-primary web source during research.", "", ""],
            ["[K]", "Well-documented knowledge", "Consistent with multiple credible public sources; not re-fetched this session.", "", ""],
            ["[E] / (est.)", "Estimate", "Reasoned inference; material to the plan but requires primary confirmation.", "", ""],
            ["(verify)", "Open item", "Flagged for follow-up; tracked in GAP·Open Questions.", "", ""],
        ]),
        dict(type="section", text="Workbook map — 39 worksheets in 11 sections"),
        dict(type="table", header=["Section", "Sheets", "What is inside", "", ""], aligns=["l", "c", "l", "l", "l"], rows=[
            ["A. Cover & Guide", "1", "This sheet — orientation, legend, map.", "", ""],
            ["B. Executive", "2", "Executive Summary; Venture Definition & Brand.", "", ""],
            ["C. Ticketmaster Teardown", "5", "Company & scale; fees & revenue; contracts, rights & IP; brand rules & dependencies; technology & security. The minimum bar, itemized.", "", ""],
            ["D. REA Program", "3", "REA toolchain capabilities; the teardown program (targets, artifacts, cadence); legal guardrails & clean-room compliance.", "", ""],
            ["E. African Market", "5", "Market size & trends; 10 country profiles; payment rails & costs; competitive landscape; regulation & operating reality.", "", ""],
            ["F. Our Architecture", "7", "Business model canvas; capability catalog (MoSCoW); TM-parity checklist; technology stack; event-sourced ledger data model; payments & settlement; security & trust.", "", ""],
            ["G. Business Systems", "4", "Brand & GTM; partnerships & integrations; contracts & legal framework; team & operations.", "", ""],
            ["H. Financials", "3", "Assumptions; 5-year projections; unit economics & funding.", "", ""],
            ["I. Execution", "3", "Roadmap & milestones; KPIs; risk register.", "", ""],
            ["J. Gap Analysis & Sources", "3", "TM vs TicketHive coverage + candidate additions; open questions; sources & references.", "", ""],
            ["K. TicketHive Brand System", "3", "Brand identity system (name, logo, color, type, voice); brand architecture & naming rules; launch & GTM plan.", "", ""],
        ]),
        dict(type="note", text="Brand name 'TicketHive' — decided 19 November 2026 (supersedes working title 'Ngoma'). The name fuses the category (ticket) with the hive metaphor: hexagon cells tile like venue seats, the swarm is the crowd, honey is the golden moment — 'Where Africa Gathers.' Trademark clearance and first-to-file registrations remain a pre-launch condition in all launch markets (see TH·Brand Architecture). Ticketmaster, SafeTix, Verified Fan, Universe, Front Gate and Account Manager are trademarks of Live Nation Entertainment, Inc. and its subsidiaries. This plan is an independent competitive analysis and is not affiliated with, or endorsed by, Live Nation Entertainment."),
    ],
)

EXEC = dict(
    name="Executive Summary",
    title="Executive Summary — the play in one page",
    subtitle="Africa's live events economy is large, young and still 75–85% offline. Ticketmaster just arrived in South Africa. We build the local-rails alternative first — and match the global leader feature-for-feature.",
    col_widths=[30, 34, 30, 26, 22],
    blocks=[
        dict(type="section", text="The opportunity"),
        dict(type="table", header=["Fact", "Value", "Why it matters", "Source", ""], aligns=["l", "l", "l", "c", "l"], rows=[
            ["Africa live-events ticket & gate pool", "$2.8–4.8B / year", "Concerts, festivals, sports, religious conventions, comedy, theatre, conferences — fragmented, cash-heavy, under-measured.", "[R4]", ""],
            ["Share transacted digitally today", "≈15–25% (est.)", "Digital ticketing TAM ≈$0.6–1.2B today, credible path to $2.5B+ by 2030. Most tickets: cash at the gate or WhatsApp DMs.", "[R4]", ""],
            ["Registered mobile money accounts", "Africa-dominated; industry >2B accounts, >$2T annual value (2025)", "Merchant mobile money grew ~50% to $155B in 2025 — exactly the rail ticketing needs. Card-centric players cannot follow.", "[R4][V]", ""],
            ["Demographics", "~1.5B people; median age ≈19; ~60% under 25", "The world's youngest continent is a live-events growth engine (Afrobeats streams +550% 2017–2022 [V]; Amapiano export wave).", "[R4][V]", ""],
            ["Catalysts", "AFCON biennial; Morocco co-hosts FIFA World Cup 2030; Detty December; megachurch conventions", "Structural demand events that incumbents cannot serve well (no season tickets, no group flows, no church vertical).", "[R4]", ""],
        ]),
        dict(type="section", text="The strategy — three moves"),
        dict(type="table", header=["Move", "What", "How we win", "", ""], aligns=["l", "l", "l", "l", "l"], rows=[
            ["1 · Parity", "Match Ticketmaster's capability set — it is the minimum bar.", "REA-driven teardown program (web bundles, Android APK via JADX, public APIs) produces evidence-backed specs; a separate team rebuilds clean-room. See REA· sheets.", "", ""],
            ["2 · Leapfrog", "Build what Ticketmaster structurally cannot: African rails and realities.", "Mobile-money-first checkout; USSD & WhatsApp ordering; offline-tolerant scanning and box office (load-shedding, 3G-proof); low-bandwidth PWA (<200KB pages); cash-in agent networks; diaspora buy-for-family.", "", ""],
            ["3 · Win supply", "Promoters, venues, churches, leagues choose us — and stay.", "Transparent all-in pricing (fan fee ≤8% vs TM's capped-at-15% in the US); instant T+0 payouts vs T+weeks; non-exclusive contracts; promoters own their fan data; event-sourced ledger makes every fee split auditable.", "", ""],
        ]),
        dict(type="section", text="Scale reference — the minimum bar, quantified (Ticketmaster, FY2025)"),
        dict(type="table", header=["Metric", "Ticketmaster / Live Nation", "Our reference point", "Source", ""], aligns=["l", "r", "l", "c", "l"], rows=[
            ["Fee-bearing tickets", "346.0M", "Y1 target: 0.55M (Kenya + South Africa)", "[R1][V]", ""],
            ["Fee-bearing GTV", "$37.1B (+6% YoY)", "Y1 target: $8M GMV", "[R1][V]", ""],
            ["Ticketing segment margin", "≈40%+ AOI (est.)", "Our Y5 target: ~13% EBITDA margin at far lower fees — growth over margin extraction", "[R1][E]", ""],
            ["US major-venue primary share", "~70–80% (DOJ complaint)", "0% today — we are the challenger; exclusivity is their game, not ours", "[R1][K]", ""],
            ["Legal environment", "DOJ settlement Mar 2026: $280M fund, 13 amphitheater exclusivity divestitures, 15% fee cap; states' jury verdict Apr 2026; FTC resale suit Sep 2025", "Fee-transparency regulation is a tailwind for an all-in-pricing challenger", "[R1][V]", ""],
            ["Africa entry", "ticketmaster.co.za live (Nov 2026); Live Nation majority stake in Big Concerts (~2017, verify); Duke Concept JV 2021", "They own international-tour ticketing supply in SA; they lack M-Pesa/MoMo/USSD/cash rails and mass-market verticals — that is our lane", "[R1][V]", ""],
        ]),
        dict(type="section", text="Financial highlights (illustrative — full model in FIN· sheets)"),
        dict(type="table", header=["Metric", "Year 1", "Year 3", "Year 5", ""], aligns=["l", "r", "r", "r", "l"], formats=["@","money","money","money","@"], rows=[
            ["Markets live", "2 (KE, ZA)", "7", "14", ""],
            ["Tickets sold", "550,000", "3.6M", "10.0M", ""],
            ["GMV", 8000000, 70000000, 220000000, ""],
            ["Revenue", 1100000, 8000000, 25000000, ""],
            ["EBITDA", -1900000, -1760000, 3200000, ""],
            ["Funding stage", "Pre-seed + Seed", "Series A deployed", "EBITDA positive", ""],
        ]),
        dict(type="section", text="Funding to profitability"),
        dict(type="table", header=["Round", "Amount", "Purpose", "Timing", ""], aligns=["l", "r", "l", "l", "l"], formats=["@","money","@","@","@"], rows=[
            ["Pre-seed", 750000, "Clean-room program, REA teardown campaigns, entity & banking setup, core team of 8, anchor promoter LOIs.", "Months 0–3", ""],
            ["Seed", 3000000, "MVP build + Kenya/South Africa launch: mobile money & card checkout, scanning, box office, settlement.", "Year 1", ""],
            ["Series A", 12000000, "Five to seven markets, WhatsApp/USSD channels, resale marketplace, season tickets, licensing groundwork.", "Years 2–3", ""],
        ], total=["Total to profitability", 15750000, "", "", ""]),
        dict(type="section", text="The ask of this document's reviewers"),
        dict(type="bullets", items=[
            "GAP·TM vs TicketHive lists every Ticketmaster capability and minute business detail we could identify, our coverage status, and candidate additions — mark what is still missing that we should add.",
            "GAP·Open Questions lists every (verify) item — assign owners for primary confirmation.",
            "FIN·Assumptions — challenge the numbers; the model is transparent by design (same spirit as the product).",
        ]),
    ],
)

VENTURE = dict(
    name="Venture Definition & Brand",
    title="Venture Definition, Positioning & Brand",
    subtitle="What we are, what we refuse to be, and the name we put on it",
    col_widths=[26, 34, 34, 26],
    blocks=[
        dict(type="section", text="Identity"),
        dict(type="kv", rows=[
            ("Mission", "Make every African event ticketable, payable and trustworthy — and settle every shilling transparently."),
            ("Vision", "The operating system of African live events: the rails on which tickets, money and trust move from fan to promoter to artist."),
            ("Positioning statement", "For African fans, promoters and venues who are failed by cash gates, WhatsApp DMs and card-centric foreign platforms, TicketHive is the live-events operating system that makes buying, selling and settling tickets instant, transparent and local — because it is built on mobile money, works offline, and shows everyone exactly where the money went."),
            ("What we refuse to be", "A fee machine with drip pricing and exclusive lock-ins. All-in pricing from day one. Fan service fee capped at 8%. No exclusivity clauses. Promoters own their fan data. The ledger is the proof."),
            ("Legal form (planned)", "HoldCo (Mauritius or Delaware — tax/regulatory decision pending advice) with country subsidiaries: TicketHive (Pty) Ltd South Africa, TicketHive Ltd Kenya, TicketHive Ltd Nigeria, etc. Partner-PSP licensing model first; own payment licenses in KE/ZA from Phase 4."),
        ]),
        dict(type="section", text="Objectives (3-year horizon)"),
        dict(type="bullets", items=[
            "7 markets live (ZA, NG, KE, GH, TZ, UG, MA); 3.6M tickets; $70M GMV; $8M revenue run-rate.",
            "T+0 instant payouts available in every live market; standard settlement T+3 (vs industry T+weeks).",
            "Promoter NPS ≥ 60; fan NPS ≥ 50; fraud losses < 0.3% of GMV; on-sale uptime ≥ 99.99%.",
            "REA parity matrix: 100% of Ticketmaster must-have capabilities at parity or better; Africa-first layer shipped (USSD, WhatsApp, offline, agent cash-in).",
        ]),
        dict(type="section", text="Values (operating principles, not posters)"),
        dict(type="table", header=["Value", "In practice", "Anti-pattern we reject", ""], aligns=["l", "l", "l", "l"], rows=[
            ["Transparency first", "All-in price displayed before checkout; itemized fee breakdown in the ledger for every ticket.", "Drip pricing (drew FTC suit and $4.5M CAD fine on Ticketmaster [R1]).", ""],
            ["Fan-first fairness", "Randomized queue entry; registration-based presales; per-instrument purchase limits; identity-bound resale with caps.", "Blind-eye broker policies (FTC: $3.7B resale fees 2019–2024 [R1][V]).", ""],
            ["Promoter prosperity", "Instant payouts, escrow milestones, settlement sheets in real time, no exclusivity handcuffs.", "T+weeks remittance and one-sided data ownership [R1][E].", ""],
            ["Built for Africa", "USSD, WhatsApp, M-Pesa/MoMo, offline scanning, load-shedding kits, local languages, group checkout.", "Card-centric assumptions (15–30% international card declines on African merchants [R4][E]).", ""],
            ["Trust as product", "Immutable audit trails, randomized gate audits, dual-control payouts, in-app dispute flow.", "Screenshot-verified M-Pesa payments and gate corruption [R4].", ""],
        ]),
        dict(type="section", text="Name decision — record of choice"),
        dict(type="table", header=["Option", "Meaning / rationale", "Verdict", ""], aligns=["l", "l", "l", "l"], rows=[
            ["TicketHive (DECIDED)", "Ticket (category clarity) + Hive (community, honeycomb hexagon = ticket shape, swarm = crowd, honey = golden moments). Tagline: 'Where Africa Gathers.'", "Selected 19 Nov 2026. Distinctive, pronounceable across English/French/Portuguese/Swahili/Amharic/Arabic launch markets; .com/.africa/socials secured (verify); logo system delivered (TH·Brand Identity).", ""],
            ["Ngoma (former working title)", "Bantu-family word: drum, music, dance, celebration.", "Retired — multiple local meanings; weaker trademark distinctiveness; superseded by TicketHive.", ""],
            ["Sawa / Tiketi / Kanga Live", "Alternatives held in reserve.", "Keep on file for future sub-brands or market-specific products.", ""],
            ["Decision criteria", "Trademark clearance in all 10 launch markets + ARIPO/OAPI designations; domains and socials; pronunciation across launch languages; no Live Nation confusion.", "First-to-file regimes dominate in Africa — file before any public marketing (see REA·Legal Guardrails, Africa IP).", ""],
        ]),
        dict(type="section", text="Sub-brand architecture (the Hive family)"),
        dict(type="table", header=["Sub-brand", "Product", "Naming rule", ""], aligns=["l", "l", "l", "l"], rows=[
            ["TicketHive", "Consumer marketplace (web, PWA, apps, WhatsApp, USSD).", "Masterbrand carries the trust promise.", ""],
            ["HiveBiz", "B2B suite for promoters/venues: inventory, allocations, season tickets, POS, door lists, CRM.", "'Hive' prefix + functional suffix; hive keeps the family resemblance.", ""],
            ["HivePay", "Payments & mobile-money rails (M-Pesa, MoMo, Airtel, Orange, cards, banks) + settlement float.", "Never a consumer-facing bank brand; regulated entity names may differ.", ""],
            ["HivePass", "Fan identity, loyalty & rotating encrypted ticket credential (our SafeTix-equivalent, patent design-around).", "Deliberately distinct from any Live Nation mark.", ""],
            ["HiveProtect", "Anti-fraud, bot defense, identity-bound resale.", "Trust vocabulary lives at product level.", ""],
            ["HiveAccess", "Access control: offline-tolerant scanners, NFC wristbands, door lists.", "Hardware family brand.", ""],
            ["HiveScout", "Data & insights for promoters: demand heatmaps, pricing guidance, market reports.", "Insight vocabulary; never sold as fan data (privacy promise).", ""],
        ]),
        dict(type="note", text="Brand rule of the clean-room program: no Ticketmaster marks, trade dress, look-alike naming or copied microcopy anywhere — including internal documents that might leak (see REA·Legal Guardrails)."),
    ],
)

SHEETS = [COVER, EXEC, VENTURE]
