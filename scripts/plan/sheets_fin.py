# -*- coding: utf-8 -*-
"""Sheets 28-30: Financials — assumptions, 5-year projections (live formulas), unit economics."""

FIN1 = dict(
    name="FIN·Assumptions",
    title="Financials 1 — Assumptions Register",
    subtitle="Every number the model runs on, with basis and sensitivity. Illustrative planning model — challenge everything.",
    col_widths=[22, 30, 20, 26, 14],
    blocks=[
        dict(type="section", text="Volume & market"),
        dict(type="table", header=["Assumption", "Basis", "Y1", "Sensitivity", "Confidence"], aligns=["l", "l", "r", "l", "c"], rows=[
            ["Markets live", "Launch sequencing (AF·Country Profiles)", "ZA + NG (2)", "Wave-2 slippage = -20% Y2 volume", "[plan]"],
            ["Tickets sold", "Anchor promoter LOIs x event calendar; SA digital share ~50-60%, NG ~20-35% (est.)", "552,000", "+/-30% Y1", "[plan]"],
            ["Average face value", "Local concerts $5-25; international tours $30-120; blended mix shifts to tours", "$14.55", "+/-15%", "[E]"],
            ["December seasonality", "25-40% of annual volume in December (est.)", "Included", "Support/opex phasing", "[E]"],
        ]),
        dict(type="section", text="Take rates (the transparent fee stack)"),
        dict(type="table", header=["Assumption", "Basis", "Y1", "Sensitivity", "Confidence"], aligns=["l", "l", "r", "l", "c"], rows=[
            ["Fan service fee (hard cap 8%)", "Undercuts TM US-capped 15% / historical 20-30% [R1]", "8.0% -> 6.5% by Y5", "Each -1pt = -8% revenue", "[plan]"],
            ["Client fee (promoter/venue)", "Volume-tiered; non-exclusive", "3.0% -> 2.6% by Y5", "Price war risk with TM ZA", "[plan]"],
            ["Payments net margin", "Rail costs (AF·Payment Rails) + thin margin", "0.8% -> 0.6%", "MNO fee changes", "[E]"],
            ["Resale share of GMV", "KYC resale adoption from Y2", "0% -> 8% by Y5", "Resale fee 8% of resale GMV", "[plan]"],
            ["Advertising & sponsorship", "Phase 3+ consent-gated products", "From Y3", "Market conditions", "[plan]"],
            ["SaaS / white-label", "Bank apps, venue stores from Y2", "From Y1 (small)", "Pipeline dependent", "[plan]"],
        ]),
        dict(type="section", text="Costs & operations"),
        dict(type="table", header=["Assumption", "Basis", "Y1", "Sensitivity", "Confidence"], aligns=["l", "l", "r", "l", "c"], rows=[
            ["Technology & infrastructure", "Cloud (af-south-1), licenses, REA program tooling", "$450k -> $4.4M Y5", "On-sale burst costs", "[plan]"],
            ["People", "Headcount plan (TH·Team & Operations)", "$1.0M -> $7.0M Y5", "Senior hiring market", "[plan]"],
            ["Sales & marketing", "Supply-first GTM; fan CAC $0.45 target", "$700k -> $5.0M Y5", "CAC inflation", "[plan]"],
            ["Support & operations", "24/7 gate-hour; December surge; hardware-as-a-service", "$350k -> $2.6M Y5", "Ticket volume", "[plan]"],
            ["G&A & legal", "Counsel retainers, insurance (E&O/IP/cyber), filings", "$500k -> $2.8M Y5", "Licensing timelines", "[plan]"],
            ["Fraud losses", "Target <0.3% of GMV", "0.30% of GMV", "SIM-swap waves", "[target]"],
        ]),
        dict(type="section", text="Externalities"),
        dict(type="table", header=["Assumption", "Basis", "Y1", "Sensitivity", "Confidence"], aligns=["l", "l", "r", "l", "c"], rows=[
            ["FX (NGN, ETB, EGP)", "Volatility 2023-25; local-currency pricing with margin booked at sale", "Managed", "Diaspora FX margin +/-", "[E]"],
            ["Regulatory / licensing", "Partner-PSP model avoids license capital until Phase 4", "Partner model", "Own-license capital if accelerated", "[plan]"],
            ["TM ZA competitive response", "TM ZA live Nov 2026; expect international-tour inventory lock-in [R1][V]", "Excluded from base", "Bear case: price war on client fees", "[R1][V]"],
            ["Church vertical ramp", "Dedicated desk from Phase 2; largest recurring attendances", "Excluded from base", "Bull case: +15% Y3 volume", "[plan]"],
        ]),
        dict(type="section", text="Scenarios"),
        dict(type="table", header=["Scenario", "Y3 GMV", "Y3 Revenue", "Y5 Revenue", "Driver"], aligns=["l", "r", "r", "r", "l"], formats=["@", "money", "money", "money", "@"], rows=[
            ["Base", 70200000, 8000000, 25000000, "As modeled"],
            ["Bull", 88000000, 10100000, 31500000, "Church vertical lands; TM ZA stumbles on local rails; WC2030 Morocco uplift"],
            ["Bear", 49000000, 5500000, 16500000, "Licensing delays; FX shocks; price war; December concentration miss"],
        ]),
    ],
)


def _fin2():
    """Build the 5-year P&L with live formulas.
    Row layout is deterministic: section band at row 5, table header at row 6, data rows from row 7 (base)."""
    years = ["Y1 (2027)", "Y2 (2028)", "Y3 (2029)", "Y4 (2030)", "Y5 (2031)"]
    cols = ["C", "D", "E", "F", "G"]
    base = 7  # first data row of the P&L table

    def row_of(n):  # n = 1-based data row index within the P&L table
        return base + n - 1

    tickets = [552000, 1500000, 3600000, 6300000, 10000000]
    avg_price = [14.55, 16.00, 19.50, 21.50, 22.00]
    fan_rate = [0.080, 0.075, 0.070, 0.068, 0.065]
    client_rate = [0.030, 0.029, 0.028, 0.027, 0.026]
    pay_rate = [0.008, 0.008, 0.007, 0.0065, 0.006]
    resale_share = [0.0, 0.03, 0.06, 0.07, 0.08]
    ads = [0, 0, 150000, 500000, 1000000]
    saas = [156000, 254000, 150000, 700000, 1300000]
    tech = [450000, 900000, 1800000, 3100000, 4400000]
    people = [1000000, 1900000, 3400000, 5200000, 7000000]
    sales = [700000, 1200000, 2200000, 3600000, 5000000]
    support = [350000, 600000, 1100000, 1800000, 2600000]
    ga = [500000, 800000, 1300000, 2000000, 2800000]
    cash_need = [1900000, 4300000, 6100000, 6100000, 2900000]

    R_TICKETS, R_AVG, R_GMV = 1, 2, 3
    R_FANR, R_FANV = 4, 5
    R_CLIR, R_CLIV = 6, 7
    R_PAYR, R_PAYV = 8, 9
    R_RESS, R_RESV = 10, 11
    R_ADS, R_SAAS, R_TOTREV = 12, 13, 14
    R_TECH, R_PEOPLE, R_SALES, R_SUP, R_GA, R_TOTOPEX = 15, 16, 17, 18, 19, 20
    R_EBITDA, R_MARGIN, R_TAKE, R_CASH = 21, 22, 23, 24

    def L(idx, label, values, note):
        return [label] + list(values) + [note]

    rows = [
        L(R_TICKETS, "Tickets sold", tickets, "Anchor promoters x calendars"),
        L(R_AVG, "Average face value ($)", avg_price, "Blend shifts to international tours"),
        L(R_GMV, "Gross merchandise value", [f"={c}{row_of(R_TICKETS)}*{c}{row_of(R_AVG)}" for c in cols], "tickets x average face"),
        L(R_FANR, "Fan fee rate", fan_rate, "Hard cap 8%"),
        L(R_FANV, "Fan fee revenue", [f"={c}{row_of(R_GMV)}*{c}{row_of(R_FANR)}" for c in cols], "GMV x rate"),
        L(R_CLIR, "Client fee rate", client_rate, "Volume tiers"),
        L(R_CLIV, "Client fee revenue", [f"={c}{row_of(R_GMV)}*{c}{row_of(R_CLIR)}" for c in cols], "GMV x rate"),
        L(R_PAYR, "Payments net margin rate", pay_rate, "Rail cost + thin margin"),
        L(R_PAYV, "Payments margin revenue", [f"={c}{row_of(R_GMV)}*{c}{row_of(R_PAYR)}" for c in cols], "GMV x rate"),
        L(R_RESS, "Resale share of GMV", resale_share, "KYC resale from Y2"),
        L(R_RESV, "Resale revenue", [f"={c}{row_of(R_GMV)}*{c}{row_of(R_RESS)}*0.08" for c in cols], "resale GMV x 8% fee"),
        L(R_ADS, "Advertising & sponsorship", ads, "Phase 3+, consent-gated"),
        L(R_SAAS, "SaaS & white-label", saas, "Bank apps, venue stores"),
        L(R_TOTREV, "Total revenue", [f"=SUM({c}{row_of(R_FANV)},{c}{row_of(R_CLIV)},{c}{row_of(R_PAYV)},{c}{row_of(R_RESV)}:{c}{row_of(R_SAAS)})" for c in cols], "Sum of revenue lines"),
        L(R_TECH, "Technology & infrastructure", tech, "Cloud, licenses, REA tooling"),
        L(R_PEOPLE, "People", people, "Headcount plan"),
        L(R_SALES, "Sales & marketing", sales, "Supply-first GTM"),
        L(R_SUP, "Support & operations", support, "24/7 gate-hour, hardware"),
        L(R_GA, "G&A & legal", ga, "Counsel, insurance, filings"),
        L(R_TOTOPEX, "Total operating expenses", [f"=SUM({c}{row_of(R_TECH)}:{c}{row_of(R_GA)})" for c in cols], "Sum of cost lines"),
        L(R_EBITDA, "EBITDA", [f"={c}{row_of(R_TOTREV)}-{c}{row_of(R_TOTOPEX)}" for c in cols], "Revenue - opex"),
        L(R_MARGIN, "EBITDA margin", [f"=IF({c}{row_of(R_TOTREV)}=0,0,{c}{row_of(R_EBITDA)}/{c}{row_of(R_TOTREV)})" for c in cols], "EBITDA / revenue"),
        L(R_TAKE, "Effective take rate", [f"=IF({c}{row_of(R_GMV)}=0,0,{c}{row_of(R_TOTREV)}/{c}{row_of(R_GMV)})" for c in cols], "Revenue / GMV"),
        L(R_CASH, "Peak incremental funding need (cumulative EBITDA deficit)", cash_need, "Before buffer; see FIN·Unit Economics"),
    ]
    fmt_map = {
        R_TICKETS: "int", R_AVG: "money2", R_GMV: "money", R_FANR: "pct", R_FANV: "money",
        R_CLIR: "pct", R_CLIV: "money", R_PAYR: "pct", R_PAYV: "money", R_RESS: "pct",
        R_RESV: "money", R_ADS: "money", R_SAAS: "money", R_TOTREV: "money", R_TECH: "money",
        R_PEOPLE: "money", R_SALES: "money", R_SUP: "money", R_GA: "money", R_TOTOPEX: "money",
        R_EBITDA: "money", R_MARGIN: "pct", R_TAKE: "pct", R_CASH: "money",
    }

    checks = []
    for label, expr in [
        ("Revenue build check", lambda c: f"=IF(ABS(SUM({c}{row_of(R_FANV)},{c}{row_of(R_CLIV)},{c}{row_of(R_PAYV)},{c}{row_of(R_RESV)}:{c}{row_of(R_SAAS)})-{c}{row_of(R_TOTREV)})<0.01,\"PASS\",\"FAIL\")"),
        ("Opex build check", lambda c: f"=IF(ABS(SUM({c}{row_of(R_TECH)}:{c}{row_of(R_GA)})-{c}{row_of(R_TOTOPEX)})<0.01,\"PASS\",\"FAIL\")"),
        ("EBITDA check", lambda c: f"=IF(ABS(({c}{row_of(R_TOTREV)}-{c}{row_of(R_TOTOPEX)})-{c}{row_of(R_EBITDA)})<0.01,\"PASS\",\"FAIL\")"),
    ]:
        checks.append([label] + [expr(c) for c in cols])

    spec = dict(
        name="FIN·5-Year Projections",
        title="Financials 2 — Five-Year Projections (Live Model)",
        subtitle="All derived cells are live Excel formulas; the cross-check rows recompute the totals and must all read PASS. Illustrative base case.",
        col_widths=[36, 15, 15, 15, 15, 15, 26],
        blocks=[
            dict(type="section", text="Profit & loss — base case"),
            dict(type="table",
                 header=["Line item"] + years + ["Basis"],
                 aligns=["l", "r", "r", "r", "r", "r", "l"],
                 rows=rows),
            dict(type="section", text="Cross-checks (live formulas — all must read PASS)"),
            dict(type="table",
                 header=["Check"] + years,
                 aligns=["l", "c", "c", "c", "c", "c"],
                 rows=checks),
            dict(type="note", text="Milestones: EBITDA breakeven during Y4; cumulative funding trough ~= $6.1M (Y3-Y4) before buffer; Y5 EBITDA ~= +$3.2M. Peak cash need including $1.5M buffer ~= $7.6M against $15.75M raised — the difference funds capex (venue kits), licensing (Phase 4) and working capital for instant-payout float."),
        ],
    )
    spec["blocks"][1]["row_formats"] = [fmt_map.get(i + 1) for i in range(len(rows))]
    return spec


FIN2 = _fin2()

FIN3 = dict(
    name="FIN·Unit Economics",
    title="Financials 3 — Unit Economics, Pricing & Funding",
    subtitle="Per-ticket economics, CAC/LTV, break-even, and the funding plan",
    col_widths=[32, 15, 15, 15, 30],
    blocks=[
        dict(type="section", text="Per-ticket economics (blended)"),
        dict(type="table", header=["Line", "Y1", "Y3", "Y5", "Note"], aligns=["l", "r", "r", "r", "l"], formats=["@", "money2", "money2", "money2", "@"], rows=[
            ["Revenue per ticket", 1.99, 2.22, 2.50, "Total revenue / tickets"],
            ["- of which fan fee", 1.16, 1.37, 1.43, "Capped at 8% of face"],
            ["- of which client fee", 0.44, 0.55, 0.57, "Promoter/venue side"],
            ["- of which payments margin", 0.12, 0.14, 0.13, "Rail cost + thin margin"],
            ["- of which resale/ads/SaaS", 0.03, 0.17, 0.37, "Mix grows with scale"],
            ["Payment processing cost per ticket", -0.17, -0.20, -0.19, "Mobile money ~1-1.5%; cards higher"],
            ["Support & ops cost per ticket", -0.64, -0.31, -0.26, "Scale + self-service"],
            ["Fraud losses per ticket", -0.04, -0.04, -0.05, "<0.3% of GMV target"],
            ["Contribution per ticket (before fixed costs)", 1.14, 1.68, 2.00, "Contribution margin ~57% -> 80%"],
        ]),
        dict(type="section", text="Customer economics"),
        dict(type="table", header=["Metric", "Value", "LTV/CAC", "Note", ""], aligns=["l", "r", "r", "l", "l"], formats=["@", "money2", "dec1", "@", "@"], rows=[
            ["Fan CAC (blended)", 0.45, "-", "WhatsApp/organic/referral dominant", ""],
            ["Fan 3-year LTV", 6.30, 14.0, "~3.2 tickets/yr x contribution + resale attach", ""],
            ["Promoter CAC", 2500.00, "-", "Enterprise sales + onboarding", ""],
            ["Promoter 3-year LTV", 21000.00, 8.4, "Non-exclusive multi-year relationships", ""],
        ]),
        dict(type="section", text="Break-even analysis"),
        dict(type="bullets", items=[
            "Fixed cost base Y3 ~= $9.8M; contribution per ticket Y3 ~= $1.68 -> break-even ~= 5.8M tickets/yr ~= Y4 volume.",
            "Market-level break-even: a market turns contribution-positive at ~35k tickets/month (~ one mid-size promoter roster).",
            "Instant-payout float working capital: peak exposure = T+0 payouts before escrow release; sized at 3 days of GMV, funded from Series A.",
        ]),
        dict(type="section", text="Funding plan & use of funds"),
        dict(type="table", header=["Round", "Amount", "Use of funds", "Timing", ""], aligns=["l", "r", "l", "l", "l"], formats=["@", "money", "@", "@", "@"], rows=[
            ["Pre-seed", 750000, "Clean-room program + REA teardown campaigns; entity & banking; core team (8); anchor promoter LOIs (20/market).", "Months 0-3", ""],
            ["Seed", 3000000, "MVP build; KE+ZA launch: mobile money & card checkout, scanning, box office, ledger settlement; first venue kits.", "Year 1", ""],
            ["Series A", 12000000, "5-7 markets; WhatsApp/USSD; resale; season tickets; instant-payout float; licensing groundwork (KE/ZA).", "Years 2-3", ""],
        ], total=["Total", 15750000, "To EBITDA-positive operations", "", ""]),
        dict(type="section", text="Pricing summary (what a fan actually pays — the trust display)"),
        dict(type="table", header=["Line", "Example ($10 face)", "Example ($50 face)", "Displayed as", ""], aligns=["l", "r", "r", "l", "l"], formats=["@", "money2", "money2", "@", "@"], rows=[
            ["Face value", 10.00, 50.00, "Set by promoter", ""],
            ["Fan service fee (<=8%)", 0.80, 4.00, "All-in price, itemized", ""],
            ["Payments (rail cost + margin)", 0.14, 0.55, "All-in price, itemized", ""],
            ["Fan pays", 10.94, 54.55, "THE price shown first", ""],
            ["Compare: TM-style all-in", 12.70, 63.50, "20-30% fees (historical) / 15% cap (US 2026 settlement)", ""],
        ]),
    ],
)

SHEETS = [FIN1, FIN2, FIN3]
