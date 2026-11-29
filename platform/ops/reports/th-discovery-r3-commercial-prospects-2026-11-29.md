# TH-DISCOVERY-RELEVANCE-MAP-01-R3 — Commercial Prospects Report

**Date:** 29 November 2026
**Pipeline API:** `GET /api/catalog/prospect-pipeline` (staff RBAC)
**Source of truth:** the Master Prospect Catalogue v2 registry (File A, checksum-verified) + the storefront manifest.

---

## 1. Confirmation of discipline

- **No outreach was sent.** Zero emails, messages or calls to any prospect. The outreach table records only the workbook's own historical observations (121 UNCONTACTED, 2 historical CONTACTED-class rows, 1 CLOSED).
- **No prospect is presented as a client.** The pipeline derives every status from recorded evidence: CONTACTED requires a logged outreach row; SIGNED_CLIENT requires a recorded GRANTED authorization. Today: **110 organizations, all `VERIFIED_PUBLIC_IDENTITY`** — researched prospects with public identities, none contacted, none contracted.
- **No automatic promotion.** The pipeline's rules block ships with the response (`promotion: "evidence-only…"`; `outreach_sent: false`).

## 2. Segmentation (from the File A registry, live counts)

| Segment | Count | Notes |
|---|---:|---|
| Football organizations | 18 | incl. ZIFA-adjacent bodies, PSL, clubs |
| Music promoters/organizers | 14 | |
| Churches / faith bodies | 11 | gospel programs, conventions |
| Agricultural shows | 10 | ZAS-class recurring exhibitions |
| Education | 9 | |
| Venue operators | 8 | |
| Festivals | 6 | |
| Culture / arts / exhibition / cricket / sports (others) | 34 | combined tail |

By market: ZW 110 · GB 8 · AU 4 · US 1 · CA 1 (diaspora rows are market-extension research, never operational sale markets).

## 3. Priority ranking for outreach preparation (directive §9.2 order)

Evidence-derived from the storefront manifest (upcoming confirmed events first, ticketed scale, recurrence):

1. **Upcoming confirmed ZW/ZA events with observed paid admission** — Mega Doek & Slay (Dec 13, Glamis Arena, PAID, P1), Unplugged Zimbabwe (Dec 20, recurring live-music series, GA-to-VIP observed), Victoria Falls Carnival (Dec 31).
2. **Popular ticketed events with commercial-scale evidence** — Chibuku Super Cup final class (PSL-announced gate charges USD 10–50 observed), Warriors home internationals (ZIFA ticketing incumbent observed).
3. **Recurring festivals/promoters with multiple annual events** — ZITF Company (ZITF + Mine Entra, both ZITF Grounds), Zimbabwe Agricultural Society (Agricultural Show, 600+ exhibitors observed), Magamba Network (Shoko), Intwasa.
4. **Multi-city/multi-programme tours** — Zimbabwe Cricket (Harare/Bulawayo series), diaspora operators (ZIDO business expo, Johannesburg).
5. **Large church conventions / gospel programs** — the 11 church-sector organizations (faith organizer anchors already present in the LOI cohort).
6. **Sports organizations** — football (18) + cricket (6) bodies; season-ticket and fixture opportunities.
7. **Diaspora operators** — GB/AU/US/CA research rows (future expansion; research-only market scope).

Each storefront event carries its researched organizer, source URL and admission model in the registry — the pitch material derives from those facts, never invented ones.

## 4. High-value upcoming dates (verified storefront)

| Date | Event | Market | Admission |
|---|---|---|---|
| 2026-12-13 | Mega Doek & Slay | ZW | PAID |
| 2026-12-18 | Zimbabwe Diaspora Homecoming Celebration & Business Summit | ZW | PAID |
| 2026-12-20 | Unplugged Zimbabwe | ZW | PAID |
| 2026-12-31 | Victoria Falls Carnival | ZW | PAID |
| 2027-01-16 | Castle Lager Premier Soccer League | ZW | PAID |
| 2027-02-19 | Shoko Festival | ZW | MIXED |
| 2027-03-11 | South Africa Zimbabwe Business Expo | ZA | UNKNOWN |
| 2027-03-27 | Warriors home internationals | ZW | PAID |

## 5. Rights / management evidence (what we actually know)

- Ticketing incumbents and decision roles are recorded per series in the master workbook (`incumbent_ticketing`, `target_decision_role` columns — e.g. ZIFA's own ticketing portal observed); these ride the registry's raw rows and the CRM organizations.
- Talent identities are now first-class (`catalog_talent`, `catalog_talent_appearances`) and SEPARATE from organizer identities — artists are never conflated with the companies holding ticketing rights (directive §9.2).
- The expanded workbook's talent/management relationships (File B) are BLOCKED pending the file handoff — no talent-to-management claims are made here.

## 6. Outreach readiness

| Asset | Status |
|---|---|
| Prospect pipeline endpoint + §9.1 status vocabulary | live (staff RBAC) |
| Organization research cards (sector, city, priority, website, evidence class) | live via `/api/catalog/organizations` |
| Public-contact evidence | only recorded public evidence (Contacts sheet, PUBLIC_EVIDENCE visibility) — no scraped claims |
| Demo Studio pitch experience | live, private-preview-only, with the "Unofficial TicketsHive demonstration — no partnership implied" banner; illustrative figures labelled |
| Missing artwork / authorization | all 22 storefront events need organizer-supplied branding (see the media-rights CSV) |
| Client registry (corporate side) | 98 client PROSPECT rows seeded from the workbook organizations (pre-R3 staging, unchanged) |

## 7. Proposed pitch/demo treatment (private, illustrative only)

Per the existing Demo Studio: organizer onboarding → event publishing → multi-day/multi-city management → permitted-or-text-only branding → seating/tier configuration → mobile-money/card payment experience → validation/gate ops → reporting/payouts → follow-series/recurring editions. All unsourced figures stay labelled illustrative; no fake inventory, sales or contracts.

## 8. Decision requested

Authorization to (a) receive File B, (b) begin the organizer artwork-rights request campaign, and (c) approve the first CONTACTED outreach batch — each an explicit Owner action; none performed by this task.
