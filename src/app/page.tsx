"use client"

import type { ReactNode } from "react"
import {
  ArrowRight,
  Banknote,
  BarChart3,
  BookOpenText,
  Building2,
  Check,
  CreditCard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Github,
  Globe,
  KeyRound,
  Menu,
  MessageSquare,
  MonitorSmartphone,
  QrCode,
  Radar,
  Repeat,
  ScanLine,
  ScrollText,
  Server,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Ticket,
  Users,
  Warehouse,
  WifiOff,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react"
import { motion } from "framer-motion"
import Image from "next/image"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { HiveMark, TicketHiveLogo } from "@/components/brand/logo"

/* ------------------------------------------------------------------ */
/* Brand tokens                                                        */
/* ------------------------------------------------------------------ */

const PLAN_HREF = "/tickethive-brand-plan.xlsx"
const BLUEPRINT_HREF = "/blueprint/tickethive-venture-blueprint.html"
const PHASE0_HREF = "/blueprint/tickethive-phase0-master-plan.html"

const PHASE0_WORKSTREAMS = [
  { code: "W1", text: "The When — roadmap rebased on ZW + ZA, Phase 0 detail, critical path" },
  { code: "W2", text: "The How — Rust + TrailBase MVP spec, 16-week sprints, 4 payment rails" },
  { code: "W3", text: "The Open — 61 gap items, 22 verify flags, 9 risks — all owned" },
  { code: "W4", text: "The Money — $1.12M Y1 base case, unit economics, runway" },
]

const BLUEPRINT_RULES = [
  { code: "R1", text: "First markets: Zimbabwe + South Africa — Wave 1 co-anchors, 2027" },
  { code: "R2", text: "First gateways: Paynow (ZW) · Stripe · PayPal · Paystack (ZA)" },
  { code: "R3", text: "Stack: Rust services on TrailBase; PostgreSQL financial ledger" },
  { code: "R4", text: "Channel order: web/PWA first — apps, WhatsApp, USSD follow" },
  { code: "R5", text: "Bar: Ticketmaster carbon copy at minimum, then exceed for Africa" },
  { code: "R6", text: "Brand: TicketHive — one word, no extra \"s\"" },
]

const GOLD = "#F6C453"
const EMBER = "#E8821E"
const TERRA = "#B4471F"
const EMERALD = "#12805E"
const BLACK = "#221A12"
const COCOA = "#6E5A41"
const IVORY = "#FAF5EC"
const SAND = "#F1E6D0"

const FOCUS_VISIBLE =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8821E]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF5EC]"

const NAV_LINKS = [
  { href: "#foundation", label: "Foundation" },
  { href: "#logo", label: "Logo" },
  { href: "#colors", label: "Colors" },
  { href: "#voice", label: "Voice" },
  { href: "#architecture", label: "Architecture" },
  { href: "#platform", label: "Platform" },
  { href: "#plan", label: "The Plan" },
  { href: "#downloads", label: "Downloads" },
]

const MOBILE_NAV_LINKS = [
  { href: "#foundation", label: "Foundation" },
  { href: "#logo", label: "Logo System" },
  { href: "#colors", label: "Color Palette" },
  { href: "#typography", label: "Typography" },
  { href: "#imagery", label: "Imagery" },
  { href: "#voice", label: "Voice & Tone" },
  { href: "#architecture", label: "Brand Architecture" },
  { href: "#market", label: "Market & The Bar" },
  { href: "#platform", label: "Platform" },
  { href: "#plan", label: "The Plan" },
  { href: "#downloads", label: "Downloads" },
]

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const STATS = [
  { value: "1.5B", caption: "people, the world's youngest continent (median age ~19)" },
  { value: "800M+", caption: "registered mobile money accounts in Africa (GSMA est.)" },
  { value: "550M+", caption: "tickets Ticketmaster processes each year — our minimum bar" },
  { value: "550%+", caption: "Afrobeats streaming growth 2017–2022 (Spotify)" },
  { value: "39", caption: "worksheets in the TicketHive business plan" },
  { value: "11", caption: "sections: teardown, market, architecture, brand, financials" },
]

const FOUNDATION = [
  {
    icon: Ticket,
    title: "Mission",
    body: "Make every African event ticketable, payable and trustworthy — and settle every shilling, naira, rand and cedi transparently, in hours, not weeks.",
  },
  {
    icon: Sparkles,
    title: "Vision",
    body: "By 2030, TicketHive is the operating system for live experiences across Africa — the first tap for every ticket and the trusted partner for every venue, promoter and artist.",
  },
  {
    icon: Radar,
    title: "Positioning",
    body: "For Africa's event-goers and organizers let down by tools built elsewhere, TicketHive is the live-experience platform engineered for African realities — mobile-money native, offline-tolerant, fiercely anti-scalping.",
  },
]

const VALUES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Users,
    title: "Ubuntu at Scale",
    body: "We win when the whole ecosystem wins — fans, venues, artists, crews. Copy credits the ecosystem; campaigns feature real organizers, not just stars.",
  },
  {
    icon: Sparkles,
    title: "Golden Moments",
    body: "Every interaction should feel like the encore, not the queue. Micro-interactions celebrate; empty states are warm, never blank.",
  },
  {
    icon: Smartphone,
    title: "Built for Real Africa",
    body: "USSD, offline-first, low-data, local currency, local languages. If it doesn't work on 2G in a blackout, it doesn't ship.",
  },
  {
    icon: ShieldCheck,
    title: "Trust is the Ticket",
    body: "All-in price on the first screen, bank-grade security, anti-scalping by design. The phrase “all-in price” appears at every price point.",
  },
  {
    icon: MessageSquare,
    title: "Swarm Intelligence",
    body: "Community-driven discovery and feedback loops everywhere. Fan councils shape the roadmap; the changelog is public.",
  },
]

const PERSONALITY = [
  { trait: "Warm", score: 90 },
  { trait: "Bold", score: 80 },
  { trait: "Playful", score: 60 },
  { trait: "Premium", score: 70 },
  { trait: "Local-first", score: 95 },
  { trait: "Global-grade", score: 85 },
]

const TAGLINES = [
  { text: "Where Africa Gathers.", note: "Primary tagline — brand lockup, campaigns, OOH" },
  { text: "Every event. Every city. One hive.", note: "Marketplace breadth moments" },
  { text: "Get in. Live it.", note: "Performance ads, social" },
  { text: "Golden moments, guaranteed.", note: "Trust & resale messages" },
]

const PALETTE = [
  { name: "Honey Gold", hex: "#F6C453", rgb: "246, 196, 83", role: "Primary", usage: "CTAs, links, highlights — ~10% of surface", dark: true },
  { name: "Ember Orange", hex: "#E8821E", rgb: "232, 130, 30", role: "Secondary", usage: "Gradient partner only — never alone on large fills", dark: true },
  { name: "Terracotta", hex: "#B4471F", rgb: "180, 71, 31", role: "Deep accent", usage: "Hover & emphasis states, links — under 5%", dark: false },
  { name: "Savanna Emerald", hex: "#12805E", rgb: "18, 128, 94", role: "Signal", usage: "Payment success & confirmation — never decorative", dark: false },
  { name: "Hive Black", hex: "#221A12", rgb: "34, 26, 18", role: "Dark surface", usage: "Dark sections, primary text on light", dark: false },
  { name: "Cocoa", hex: "#6E5A41", rgb: "110, 90, 65", role: "Muted text", usage: "Captions, secondary text on light", dark: false },
  { name: "Ivory", hex: "#FAF5EC", rgb: "250, 245, 236", role: "Light surface", usage: "Dominant background", dark: false },
  { name: "Sand", hex: "#F1E6D0", rgb: "241, 230, 208", role: "Card surface", usage: "Cards, dividers on light", dark: false },
]

const TYPE_SCALE = [
  { level: "Display XL", spec: "64 / 72 · 800", sample: "Where Africa Gathers" },
  { level: "H1", spec: "48 / 56 · 800", sample: "The Golden Comb" },
  { level: "H2", spec: "36 / 44 · 700", sample: "Built for real Africa" },
  { level: "H3", spec: "28 / 36 · 700", sample: "One hive, ten markets" },
  { level: "H4", spec: "22 / 30 · 600", sample: "Verified resale" },
  { level: "Body large", spec: "18 / 30 · 400", sample: "Your golden ticket is ready, Amara." },
  { level: "Body", spec: "16 / 26 · 400", sample: "All-in price on the first screen — no surprises at checkout." },
  { level: "Caption", spec: "13 / 20 · 500", sample: "FEES INCLUDED · SETTLED IN HOURS" },
]

const VOICE = [
  {
    icon: MessageSquare,
    pillar: "Warm",
    principle: "Greet like a friend at the gate.",
    do: "“Your golden ticket to Burna Boy is ready, Amara.”",
    dont: "“Dear customer, your order has been processed.”",
  },
  {
    icon: Sparkles,
    pillar: "Vivid",
    principle: "Paint the moment, not the mechanism.",
    do: "“Front row. Bass in your chest. Saturday night.”",
    dont: "“Tickets are available for purchase for this event.”",
  },
  {
    icon: ShieldCheck,
    pillar: "Honest",
    principle: "All-in price, first screen. No surprises.",
    do: "“All-in ₦18,500 — that's ticket + fees.”",
    dont: "“Plus applicable fees at checkout.”",
  },
  {
    icon: Zap,
    pillar: "Decisive",
    principle: "One clear action per screen.",
    do: "“Get tickets” — never “Submit request”.",
    dont: "“Click here to learn more about options.”",
  },
]

const SUBBRANDS: { icon: LucideIcon; name: string; audience: string; body: string }[] = [
  {
    icon: Ticket,
    name: "TicketHive",
    audience: "Fans (B2C)",
    body: "The consumer marketplace: web, PWA, apps, WhatsApp and USSD. The masterbrand carries the trust promise.",
  },
  {
    icon: Building2,
    name: "HiveBiz",
    audience: "Organizers (B2B)",
    body: "Promoter & venue SaaS: inventory, allocations, season tickets, POS, door lists, CRM.",
  },
  {
    icon: CreditCard,
    name: "HivePay",
    audience: "Merchants, banks, telcos",
    body: "Payments and mobile-money rails — M-Pesa, MoMo, Airtel, Orange, cards, banks — plus the settlement float.",
  },
  {
    icon: QrCode,
    name: "HivePass",
    audience: "Fans (B2C)",
    body: "Fan identity, loyalty and the rotating encrypted ticket credential — our SafeTix equivalent, built as a patent design-around.",
  },
  {
    icon: ShieldCheck,
    name: "HiveProtect",
    audience: "Fans + organizers",
    body: "Anti-fraud, bot defense, identity-bound verified resale that starves touts.",
  },
  {
    icon: ScanLine,
    name: "HiveAccess",
    audience: "Venues (B2B)",
    body: "Offline-tolerant scanners, NFC wristbands and door operations that survive load-shedding.",
  },
  {
    icon: BarChart3,
    name: "HiveScout",
    audience: "Promoters (B2B)",
    body: "Demand heatmaps, pricing guidance and market reports. Insight vocabulary — never sold as fan data.",
  },
]

const TM101_CARDS = [
  {
    icon: Building2,
    title: "The Company",
    body: "Founded 1976. Owned by Live Nation Entertainment since the 2010 merger. The world's largest ticketing marketplace, operating in 30+ countries.",
  },
  {
    icon: Repeat,
    title: "The Business",
    body: "A fee engine and a flywheel: Live Nation promotes the concerts, owns the venues, and Ticketmaster monetizes the chain through fees, resale, B2B licensing and advertising.",
  },
  {
    icon: Banknote,
    title: "The Money",
    body: "Fans pay service fees often 20–30% of face value, plus order processing and facility fees. Venues receive advances and revenue shares. Resale, insurance and upsells stack on top.",
  },
  {
    icon: ScrollText,
    title: "The Contracts",
    body: "Exclusive venue deals running 3–10 years, signing advances recouped from fees, rights of first refusal, league exclusives — the lock-ins at the center of the DOJ's 2024 antitrust case.",
  },
  {
    icon: KeyRound,
    title: "The IP",
    body: "Trademarks, SafeTix rotating-barcode patents, trade secrets around Host and ARCHTICS, and broad rights over fan data. The moat is legal as much as technical.",
  },
  {
    icon: Server,
    title: "The Tech",
    body: "A mainframe-era engine (Host), ARCHTICS box office, Smart Queue for on-sales, SafeTix digital tickets, and deep integrations across payments, CRM and access control.",
  },
]

const REA_STEPS = [
  {
    title: "Teardown",
    body: "Analyze the web bundles, the Android app, .NET assemblies and public APIs of every ticketing surface that matters.",
  },
  {
    title: "Spec",
    body: "Convert evidence into feature specs: UX flows, data models, API contracts, fee logic — each traceable to captured proof.",
  },
  {
    title: "Clean-room rebuild",
    body: "A separate implementation team builds from the specs. No copied code, no trademarks, no patented methods. Ideas are free; code, patents and marks are not.",
  },
  {
    title: "Parity matrix",
    body: "Ticketmaster becomes the minimum bar. Every capability is tracked, matched, then exceeded with Africa-first features.",
  },
]

const PILLARS = [
  {
    icon: Smartphone,
    title: "Mobile-money-first checkout",
    body: "M-Pesa, MTN MoMo, Airtel Money, Orange Money, cards and instant bank transfer in one flow.",
  },
  {
    icon: MessageSquare,
    title: "WhatsApp & USSD ordering",
    body: "Feature phones and chat commerce. No app, no data bundle, no barrier.",
  },
  {
    icon: WifiOff,
    title: "Offline-tolerant venues",
    body: "Load-shedding-proof scanning, box office and door lists that sync when connectivity returns.",
  },
  {
    icon: Globe,
    title: "Multi-currency & cross-border",
    body: "Local pricing with FX-aware settlement; diaspora fans can buy for family back home.",
  },
  {
    icon: Zap,
    title: "Instant, transparent payouts",
    body: "An event-sourced economic ledger shows every fee split. Promoters see their money in hours, not weeks.",
  },
  {
    icon: Users,
    title: "Fair on-sales",
    body: "Smart queue, registration-based presales and bot defense so real fans get tickets.",
  },
  {
    icon: QrCode,
    title: "HivePass rotating passes",
    body: "Rotating encrypted passes, transfer protection and a verified resale market that starves touts.",
  },
  {
    icon: Warehouse,
    title: "B2B suite for venues & promoters",
    body: "Inventory, allocations, season tickets, box office POS, CRM and reporting built for African venue realities.",
  },
]

type Layer = {
  icon: LucideIcon
  name: string
  subtitle?: string
  chips: string[]
  note?: string
  emphasis?: boolean
}

const LAYERS: Layer[] = [
  {
    icon: MonitorSmartphone,
    name: "Experience",
    chips: ["Web/PWA", "Android & iOS", "WhatsApp bot", "USSD", "Box office POS", "Agent kiosk"],
  },
  {
    icon: ShoppingCart,
    name: "Commerce",
    chips: ["Event catalog", "On-sale engine & queue", "Pricing & promos", "Orders & refunds", "Resale marketplace"],
  },
  {
    icon: BookOpenText,
    name: "Economic Ledger",
    subtitle: "event-sourced",
    chips: ["Resources", "Events", "Agents", "Commitments", "Contracts"],
    note: "every ticket, fee and payout is an auditable economic event",
    emphasis: true,
  },
  {
    icon: CreditCard,
    name: "Payments",
    chips: ["M-Pesa", "MTN MoMo", "Airtel", "Orange Money", "Cards", "Banks", "Flutterwave", "Paystack", "DPO"],
  },
  {
    icon: ShieldCheck,
    name: "Trust",
    chips: ["HivePass rotating passes", "Fraud ML", "Bot defense", "KYC/AML"],
  },
  {
    icon: BarChart3,
    name: "Data",
    chips: ["Settlement dashboards", "Promoter analytics", "Market insights", "REA parity matrix"],
  },
]

const COMPETITORS = [
  {
    player: "Ticketmaster / Live Nation",
    footprint: "30+ countries; minimal direct Africa presence (partners via Big Concerts in ZA)",
    strength: "On-sale engineering, SafeTix, venue flywheel, global tours",
    gap: "Card-first, fee opacity, zero USSD/mobile-money depth, no Africa network",
  },
  {
    player: "Quicket (ZA)",
    footprint: "South Africa, strong events & endurance sports",
    strength: "Established local brand, solid DIY tooling",
    gap: "Card-heavy checkout, limited pan-African expansion, no offline door ops at scale",
  },
  {
    player: "TixAfrica (NG/GH)",
    footprint: "Nigeria & Ghana",
    strength: "Local payments, early mover",
    gap: "Thin B2B suite, weak discovery network, no hardware/access platform",
  },
  {
    player: "Webtickets / TicketPro (ZA)",
    footprint: "Southern Africa, retail-network distribution",
    strength: "Retail cash channels, venue relationships",
    gap: "Dated UX, limited data products, opaque fees",
  },
  {
    player: "DMs, spreadsheets & cash at the door",
    footprint: "The real majority market across the continent",
    strength: "Zero fees, human trust",
    gap: "No inventory control, fraud, no data, no scale — exactly who we migrate first",
  },
]

const PHASES = [
  {
    number: "0",
    name: "Build the Comb",
    months: "months 0–6",
    description: "Clean-room program, REA teardown of the leader, core team, entity setup. Trademarks filed, brand system shipped, 25 anchor venues signed, HivePay v1, closed beta of 10,000 fans.",
  },
  {
    number: "1",
    name: "First Swarm",
    months: "months 6–12",
    description: "Public launch in the Nairobi–Lagos–Accra pilot cluster. HivePass launch, Swarm Squad campus program, first arena headline on-sale, verified resale live.",
  },
  {
    number: "2",
    name: "Golden Season",
    months: "months 12–24",
    description: "Ten markets. HiveBiz self-serve SaaS, HiveAccess hardware rollout, HiveScout beta, diaspora ticketing — buy tickets for family back home.",
  },
  {
    number: "3",
    name: "Pan-African Hive",
    months: "months 24–36",
    description: "Twenty-plus markets. Sponsorship and advertising products, telecom bundles (data-free TicketHive), market-level Hive Weeks festival franchises.",
  },
  {
    number: "4",
    name: "The Honey Platform",
    months: "months 36–48",
    description: "Payments licensing in-house, data products, adjacent verticals — the flywheel Ticketmaster built for stadiums, built for Africa's cities.",
  },
]

const FINANCIALS = [
  { metric: "Markets", y1: "2", y3: "7", y5: "14" },
  { metric: "GMV", y1: "$8M", y3: "$70M", y5: "$220M" },
  { metric: "Revenue", y1: "$1.1M", y3: "$8M", y5: "$25M" },
  { metric: "Status", y1: "Pre-seed + seed", y3: "Series A", y5: "EBITDA positive" },
]

const LAUNCH_KPIS = [
  { kpi: "Registered fans / MAU", m6: "10,000 waitlist", m12: "150,000 MAU", north: "1M MAU by month 24" },
  { kpi: "Events on platform", m6: "100", m12: "500", north: "5,000 by month 36" },
  { kpi: "Venues & organizers", m6: "25", m12: "120", north: "2,500 by month 36" },
  { kpi: "GMV (cumulative)", m6: "$250K", m12: "$2M", north: "$60M by year 3" },
  { kpi: "Blended take rate", m6: "7–8%", m12: "9.4%", north: "10%+ with SaaS mix" },
  { kpi: "Payment success rate", m6: "≥ 95%", m12: "≥ 98.5%", north: "99%" },
  { kpi: "Repeat purchase rate", m6: "20%", m12: "35%", north: "45%+" },
  { kpi: "NPS (fans / organizers)", m6: "40 / 45", m12: "50 / 60", north: "60 / 70" },
]

const CALENDAR = [
  { q: "Q1", theme: "The Hive Awakens", beats: "Trademark filings · waitlist campaign “Founding Swarm” (first 10K fans get lifetime HivePass perks) · 25 venue signings announced as a slate." },
  { q: "Q2", theme: "Golden Tickets", beats: "Closed beta · “You are the swarm” beta stories · first on-sale stress test livestreamed · radio reads begin." },
  { q: "Q3", theme: "Where Africa Gathers", beats: "Public launch + hero brand film · Swarm Squad campus tour · first arena headline with countdown swarm UI." },
  { q: "Q4", theme: "Hive Season", beats: "HiveBiz self-serve launch · verified resale campaign “Starve the touts” · year-end “Golden Moments” personal ticket-story recaps." },
]

const RISKS = [
  { risk: "FX volatility & settlement delays", mitigant: "Multi-currency wallets; HivePay float hedging; local-currency settlement option" },
  { risk: "Fraud & scalping arms race", mitigant: "HiveProtect device fingerprinting, rotating HivePass QR, identity-bound resale caps" },
  { risk: "USSD / telecom reliability", mitigant: "Multi-channel fallback: USSD → WhatsApp → web → agent kiosks" },
  { risk: "Incumbent price wars on fees", mitigant: "Compete on speed-to-cash and trust, not fee discounting; HivePass locks loyalty" },
  { risk: "Data regulation (NDPR, POPIA, Kenya DPA)", mitigant: "Privacy-by-design, local data residency, consent-first fan profiles" },
  { risk: "Power & connectivity outages", mitigant: "Offline-first access control (HiveAccess caches), load-shedding kits for venues" },
  { risk: "Cash culture", mitigant: "Cash-in agents at venues, HiveCash vouchers via retail kiosks" },
]

const LOGO_CONCEPTS = [
  { src: "/brand/logo-mark-gold.png", title: "Primary mark — gold on charcoal", note: "Hexagonal admission ticket, perforated notches, honeycomb cells" },
  { src: "/brand/logo-mark-cream.png", title: "Light mark — on ivory", note: "For light surfaces and print" },
  { src: "/brand/app-icon.png", title: "App icon", note: "Rounded square, glowing comb — iOS / Android" },
  { src: "/brand/emblem-3d.png", title: "3D emblem", note: "Merch, event screens, motion idents" },
  { src: "/brand/logo-lockup-ai.png", title: "AI lockup study", note: "Concept exploration — production lockup is the SVG system" },
]

const IMAGERY_CATEGORIES = [
  { src: "/brand/cat-music.png", title: "Music & Concerts", note: "Afrobeats headline energy, warm amber stage wash" },
  { src: "/brand/cat-sports.png", title: "Sports", note: "Matchday joy — flags, floodlights, full stands" },
  { src: "/brand/cat-arts.png", title: "Arts & Theatre", note: "Contemporary African dance, terracotta & gold costumes" },
  { src: "/brand/cat-festivals.png", title: "Festivals & Food", note: "Night markets, string lights, shared tables" },
]

const IMAGERY_PRINCIPLES = [
  "Real crowds, real joy, golden-hour warmth — people of the market in the frame.",
  "Grading: warm amber highlights, deep charcoal shadows; saturation high, skin tones true.",
  "No stock-photo coldness, no blue-graded nightlife clichés.",
  "Illustration: flat geometric honeycomb motifs in palette colors only; wax-print inspired patterns at ≤ 8% opacity.",
  "Motion: 150–250 ms ease-out; swarm transitions where cards scatter like bees; honey-drip progress bars.",
]

const WORKBOOK_SECTIONS = [
  { name: "Cover & Guide", description: "Orientation, legend, and the map of all 39 worksheets." },
  { name: "Executive", description: "Executive Summary; Venture Definition & Brand." },
  { name: "Ticketmaster Teardown (5 sheets)", description: "Company, fees, contracts & IP, brand rules, technology — the minimum bar, itemized." },
  { name: "REA Program (3 sheets)", description: "Toolchain, teardown program, legal guardrails." },
  { name: "African Market (5 sheets)", description: "Market size, 10 country profiles, payment rails, competition, regulation." },
  { name: "Our Architecture (7 sheets)", description: "Business model canvas, capability catalog, parity checklist, stack, ledger model, payments, security." },
  { name: "Business Systems (4 sheets)", description: "Brand & GTM, partnerships, contracts, team & operations." },
  { name: "Financials (3 sheets)", description: "Assumptions, 5-year projections, unit economics & funding." },
  { name: "Execution (3 sheets)", description: "Roadmap, KPIs, risk register." },
  { name: "Gap Analysis & Sources", description: "TM vs TicketHive coverage, open questions, every source cited." },
  { name: "TicketHive Brand System (3 sheets)", description: "Brand identity, brand architecture, launch & GTM plan." },
]

const ASSET_FILES = [
  { href: "/brand/logo-mark-gold.png", label: "Primary mark (PNG)" },
  { href: "/brand/logo-mark-cream.png", label: "Light mark (PNG)" },
  { href: "/brand/app-icon.png", label: "App icon (PNG)" },
  { href: "/brand/emblem-3d.png", label: "3D emblem (PNG)" },
  { href: "/brand/logo-lockup-ai.png", label: "Lockup study (PNG)" },
  { href: "/brand/pattern-hex.png", label: "Honeycomb pattern (PNG)" },
  { href: "/brand/hero-festival.png", label: "Hero image (PNG)" },
  { href: "/brand/cat-music.png", label: "Category — Music (PNG)" },
  { href: "/brand/cat-sports.png", label: "Category — Sports (PNG)" },
  { href: "/brand/cat-arts.png", label: "Category — Arts (PNG)" },
  { href: "/brand/cat-festivals.png", label: "Category — Festivals (PNG)" },
]

/* ------------------------------------------------------------------ */
/* Primitives                                                           */
/* ------------------------------------------------------------------ */

function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-64px" }}
      transition={{ duration: 0.5, delay, ease: [0.21, 0.47, 0.32, 0.98] }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

function Section({
  id,
  className,
  labelledBy,
  children,
}: {
  id: string
  className?: string
  labelledBy?: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy ?? `${id}-heading`}
      className={cn("scroll-mt-20 py-16 lg:py-24", className)}
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">{children}</div>
    </section>
  )
}

function SectionHeader({
  id,
  index,
  eyebrow,
  title,
  description,
}: {
  id: string
  index: string
  eyebrow: string
  title: ReactNode
  description?: ReactNode
}) {
  return (
    <Reveal className="mx-auto mb-12 flex max-w-3xl flex-col items-center gap-4 text-center lg:mb-16">
      <p className="inline-flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#B4471F]">
        <span className="font-mono">{index}</span>
        <span aria-hidden="true" className="h-px w-6 bg-current opacity-50" />
        <span>{eyebrow}</span>
      </p>
      <h2 id={id} className="font-display text-balance text-3xl font-bold tracking-tight text-[#221A12] sm:text-4xl">
        {title}
      </h2>
      {description ? (
        <p className="text-pretty text-base leading-relaxed text-[#6E5A41]">{description}</p>
      ) : null}
    </Reveal>
  )
}

function IconTile({ icon: Icon, dark = false }: { icon: LucideIcon; dark?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg border",
        dark
          ? "border-[#F6C453]/30 bg-[#221A12] text-[#F6C453]"
          : "border-[#E8821E]/25 bg-gradient-to-br from-[#FDF0CF] to-[#F6C453]/40 text-[#B4471F]"
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </span>
  )
}

function FeatureCard({ icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <Card className="gap-4 border-[#E9DCC3] bg-white/70 py-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-[#E8821E]/50 hover:shadow-lg hover:shadow-[#B4471F]/5">
      <CardContent className="flex h-full flex-col gap-3 px-5">
        <IconTile icon={icon} />
        <h3 className="text-base font-semibold leading-snug text-[#221A12]">{title}</h3>
        <p className="text-sm leading-relaxed text-[#6E5A41]">{body}</p>
      </CardContent>
    </Card>
  )
}

function StepCard({ index, title, body }: { index: number; title: string; body: string }) {
  return (
    <Card className="gap-4 border-[#E9DCC3] bg-white/70 py-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-[#E8821E]/50 hover:shadow-lg hover:shadow-[#B4471F]/5">
      <CardContent className="flex h-full flex-col gap-3 px-5">
        <span className="flex size-9 items-center justify-center rounded-full border border-[#E8821E]/40 bg-[#FDF0CF] font-display text-sm font-bold text-[#B4471F]">
          {index}
        </span>
        <h3 className="text-base font-semibold leading-snug text-[#221A12]">{title}</h3>
        <p className="text-sm leading-relaxed text-[#6E5A41]">{body}</p>
      </CardContent>
    </Card>
  )
}

function MobileNav() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Open navigation menu"
          className={cn("size-11 border-[#E9DCC3] bg-white/70 md:hidden", FOCUS_VISIBLE)}
        >
          <Menu className="size-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-72 gap-0 border-[#E9DCC3] bg-[#FAF5EC]">
        <SheetHeader className="border-b border-[#E9DCC3] pb-4">
          <SheetTitle>
            <TicketHiveLogo variant="light" className="scale-110 origin-left" />
          </SheetTitle>
          <SheetDescription className="text-xs text-[#6E5A41]">
            Where Africa Gathers — brand book & business plan
          </SheetDescription>
        </SheetHeader>
        <nav aria-label="Mobile navigation" className="flex flex-col gap-1 px-3 py-4">
          {MOBILE_NAV_LINKS.map((link) => (
            <SheetClose asChild key={link.href}>
              <a
                href={link.href}
                className={cn(
                  "flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-[#4A3B28] transition-colors hover:bg-[#F1E6D0] hover:text-[#221A12]",
                  FOCUS_VISIBLE
                )}
              >
                {link.label}
              </a>
            </SheetClose>
          ))}
        </nav>
        <div className="mt-auto border-t border-[#E9DCC3] p-4">
          <SheetClose asChild>
            <Button
              asChild
              className={cn("h-11 w-full bg-[#E8821E] text-white hover:bg-[#B4471F]")}
            >
              <a href={PLAN_HREF} download>
                <Download className="size-4" aria-hidden="true" />
                Download the Plan
              </a>
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function LayerRow({ layer }: { layer: Layer }) {
  const Icon = layer.icon
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-[#E9DCC3]/80 px-5 py-4 last:border-b-0 md:grid md:grid-cols-[220px_1fr] md:items-center md:gap-6 md:px-6",
        layer.emphasis &&
          "border-b-[#E8821E]/40 bg-gradient-to-r from-[#FDF0CF] via-[#F6C453]/15 to-transparent"
      )}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-md",
            layer.emphasis
              ? "bg-[#B4471F] text-white"
              : "bg-[#F1E6D0] text-[#6E5A41]"
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="flex flex-col">
          <span className="text-sm font-semibold leading-tight text-[#221A12]">{layer.name}</span>
          {layer.subtitle ? (
            <span className="text-[11px] text-[#B4471F]">{layer.subtitle}</span>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <ul className="flex flex-wrap gap-1.5">
          {layer.chips.map((chip) => (
            <li
              key={chip}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium",
                layer.emphasis
                  ? "border-[#E8821E]/40 bg-white text-[#B4471F]"
                  : "border-[#E9DCC3] bg-white/70 text-[#4A3B28]"
              )}
            >
              {chip}
            </li>
          ))}
          {layer.emphasis ? (
            <li className="rounded-full border border-[#E8821E]/60 bg-[#E8821E] px-2.5 py-1 text-xs font-semibold text-white">
              Core differentiator
            </li>
          ) : null}
        </ul>
        {layer.note ? (
          <p className="text-xs font-medium italic text-[#B4471F]">— {layer.note}</p>
        ) : null}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF5EC]">
      <a
        href="#main-content"
        className={cn(
          "sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-[#B4471F] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
        )}
      >
        Skip to main content
      </a>
      <div
        aria-hidden="true"
        className="h-1 bg-gradient-to-r from-[#B4471F] via-[#F6C453] to-[#B4471F]"
      />

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-[#E9DCC3] bg-[#FAF5EC]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <a href="#overview" className={cn("flex items-center gap-2.5", FOCUS_VISIBLE)} aria-label="TicketHive — back to top">
            <TicketHiveLogo variant="light" />
          </a>
          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-md px-3 py-2.5 text-sm font-medium text-[#6E5A41] transition-colors hover:bg-[#F1E6D0] hover:text-[#221A12]",
                  FOCUS_VISIBLE
                )}
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Button
              asChild
              size="sm"
              className={cn("hidden h-10 bg-[#E8821E] px-4 text-white hover:bg-[#B4471F] sm:inline-flex", FOCUS_VISIBLE)}
            >
              <a href={PLAN_HREF} download>
                <Download className="size-4" aria-hidden="true" />
                Download Plan
              </a>
            </Button>
            <MobileNav />
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1">
        {/* ---------------- Hero ---------------- */}
        <section
          id="overview"
          aria-labelledby="overview-heading"
          className="relative scroll-mt-20 overflow-hidden bg-[#221A12]"
        >
          <Image
            src="/brand/pattern-hex.png"
            alt=""
            aria-hidden="true"
            width={1344}
            height={768}
            className="absolute inset-0 h-full w-full object-cover opacity-[0.16]"
            priority
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#221A12]/40 via-[#221A12]/70 to-[#221A12]"
          />
          <div
            aria-hidden="true"
            className="absolute -top-32 left-1/2 h-80 w-[42rem] -translate-x-1/2 rounded-full bg-[#E8821E]/20 blur-3xl"
          />
          <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 py-20 text-center sm:px-6 lg:px-8 lg:py-28">
            <Reveal className="flex flex-col items-center">
              <Badge
                variant="outline"
                className="gap-2 border-[#F6C453]/40 bg-[#221A12]/60 px-3 py-1.5 text-xs font-medium text-[#F6C453]"
              >
                <span className="size-1.5 rounded-full bg-[#F6C453]" aria-hidden="true" />
                Brand Identity System v1.0 — November 2026
              </Badge>
              <TicketHiveLogo variant="dark" stacked className="mt-10 scale-125 sm:scale-150" />
              <h1
                id="overview-heading"
                className="font-display mt-14 max-w-3xl text-balance text-4xl font-bold leading-tight tracking-tight text-[#FAF5EC] sm:text-5xl lg:text-6xl"
              >
                Where{" "}
                <span className="bg-gradient-to-r from-[#F6C453] via-[#E8821E] to-[#F6C453] bg-clip-text text-transparent">
                  Africa
                </span>{" "}
                Gathers.
              </h1>
              <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-[#F1E6D0]/80 sm:text-lg">
                TicketHive is a pan-African ticketing, payments and settlement platform —
                Ticketmaster-grade capability, cloned clean-room with REA, then rebuilt for
                African realities: mobile-money checkout, offline-first venues, WhatsApp and
                USSD ordering, instant transparent payouts.
              </p>
              <div className="mt-10 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
                <Button
                  asChild
                  className={cn("h-11 w-full bg-[#E8821E] px-6 text-white hover:bg-[#B4471F] sm:w-auto", FOCUS_VISIBLE)}
                >
                  <a href={PLAN_HREF} download>
                    <Download className="size-4" aria-hidden="true" />
                    Download the Business Plan (XLSX)
                  </a>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className={cn("h-11 w-full border-[#F6C453]/40 bg-transparent px-6 text-[#F6C453] hover:bg-[#F6C453]/10 hover:text-[#F6C453] sm:w-auto", FOCUS_VISIBLE)}
                >
                  <a href="#foundation">
                    Explore the brand system
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </a>
                </Button>
              </div>
            </Reveal>
            <Reveal delay={0.15} className="mt-16 w-full max-w-4xl">
              <div className="overflow-hidden rounded-2xl border border-[#F6C453]/25 shadow-2xl shadow-black/40">
                <Image
                  src="/brand/hero-festival.png"
                  alt="A joyful crowd with raised hands at an outdoor African music festival at golden hour"
                  width={1344}
                  height={768}
                  className="h-auto w-full object-cover"
                  priority
                />
              </div>
              <p className="mt-3 text-xs text-[#F1E6D0]/50">
                Brand imagery: real crowds, real joy, golden-hour warmth — never stock-photo coldness.
              </p>
            </Reveal>
          </div>
        </section>

        {/* ---------------- Stats ---------------- */}
        <section aria-labelledby="stats-heading" className="border-b border-[#E9DCC3] bg-[#F1E6D0]/50">
          <h2 id="stats-heading" className="sr-only">
            TicketHive by the numbers
          </h2>
          <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
              {STATS.map((stat) => (
                <div key={stat.value} className="flex flex-col items-center gap-2 text-center">
                  <span aria-hidden="true" className="order-first h-px w-8 bg-[#E8821E]/50" />
                  <dd className="order-2 font-display text-3xl font-bold tracking-tight tabular-nums text-[#B4471F] sm:text-4xl">
                    {stat.value}
                  </dd>
                  <dt className="order-3 text-xs leading-snug text-[#6E5A41]">{stat.caption}</dt>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ---------------- Foundation ---------------- */}
        <Section id="foundation">
          <SectionHeader
            id="foundation-heading"
            index="01"
            eyebrow="Brand Foundation"
            title="The hive: one heartbeat, 54 countries"
            description="The hexagon is the ticket, the seat, the cell. The swarm is the crowd. The honey is the golden moment. A hive is never empty and never sleeps — that is the brand we are building."
          />
          <div className="grid gap-4 sm:gap-6 md:grid-cols-3">
            {FOUNDATION.map((item) => (
              <Reveal key={item.title}>
                <Card className="h-full gap-4 border-[#E9DCC3] bg-white/70 py-5 shadow-sm">
                  <CardContent className="flex h-full flex-col gap-3 px-5">
                    <IconTile icon={item.icon} />
                    <h3 className="font-display text-lg font-bold text-[#221A12]">{item.title}</h3>
                    <p className="text-sm leading-relaxed text-[#6E5A41]">{item.body}</p>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>

          <Reveal className="mt-10">
            <h3 className="font-display text-xl font-bold text-[#221A12]">Values — operating principles, not posters</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {VALUES.map((v) => (
                <Card key={v.title} className="gap-3 border-[#E9DCC3] bg-white/70 py-5 shadow-sm">
                  <CardContent className="flex h-full flex-col gap-3 px-4">
                    <IconTile icon={v.icon} />
                    <h4 className="text-sm font-semibold text-[#221A12]">{v.title}</h4>
                    <p className="text-xs leading-relaxed text-[#6E5A41]">{v.body}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </Reveal>

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <Reveal>
              <Card className="h-full border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Personality</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    If a message can't be said warmly and decisively, it isn't on-brand.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {PERSONALITY.map((p) => (
                    <div key={p.trait} className="flex items-center gap-4">
                      <span className="w-24 shrink-0 text-sm font-medium text-[#221A12]">{p.trait}</span>
                      <div
                        className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#F1E6D0]"
                        role="meter"
                        aria-label={`${p.trait}: ${p.score} out of 100`}
                        aria-valuenow={p.score}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#F6C453] to-[#E8821E]"
                          style={{ width: `${p.score}%` }}
                        />
                      </div>
                      <span className="w-8 shrink-0 text-right text-sm font-semibold tabular-nums text-[#B4471F]">
                        {p.score}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </Reveal>
            <Reveal delay={0.1}>
              <Card className="h-full border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Taglines</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    One primary, three situational — never invent new ones without brand council sign-off.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {TAGLINES.map((t, i) => (
                    <div
                      key={t.text}
                      className={cn(
                        "flex flex-col gap-1 rounded-lg border px-4 py-3",
                        i === 0
                          ? "border-[#E8821E]/50 bg-[#221A12]"
                          : "border-[#E9DCC3] bg-[#FAF5EC]"
                      )}
                    >
                      <span
                        className={cn(
                          "font-display text-base font-bold",
                          i === 0 ? "text-[#F6C453]" : "text-[#221A12]"
                        )}
                      >
                        {t.text}
                      </span>
                      <span className={cn("text-xs", i === 0 ? "text-[#F1E6D0]/60" : "text-[#6E5A41]")}>
                        {t.note}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </Reveal>
          </div>
        </Section>

        {/* ---------------- Logo system ---------------- */}
        <Section id="logo" className="border-y border-[#E9DCC3] bg-[#F1E6D0]/40">
          <SectionHeader
            id="logo-heading"
            index="02"
            eyebrow="Logo System"
            title="The Golden Comb"
            description="A pointy-top hexagon shaped as an admission ticket — perforated notches left and right, three honeycomb cells cut out. The production mark is an SVG system (crisp at any size); the AI-generated suite is concept exploration and campaign art."
          />

          <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
            <Reveal>
              <div className="flex h-full flex-col items-center justify-center gap-6 rounded-xl border border-[#F6C453]/20 bg-[#221A12] p-10 shadow-md">
                <TicketHiveLogo variant="dark" className="scale-125 sm:scale-150" />
                <p className="text-xs text-[#F1E6D0]/50">Primary lockup — on Hive Black</p>
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              <div className="flex h-full flex-col items-center justify-center gap-6 rounded-xl border border-[#E9DCC3] bg-white p-10 shadow-sm">
                <TicketHiveLogo variant="light" className="scale-125 sm:scale-150" />
                <p className="text-xs text-[#6E5A41]">Primary lockup — on white / Ivory</p>
              </div>
            </Reveal>
          </div>

          <Reveal className="mt-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-[#F6C453]/20 bg-[#221A12] p-8">
                <HiveMark className="size-16" tone="gold" />
                <p className="text-[11px] text-[#F1E6D0]/50">Mark — gold gradient</p>
              </div>
              <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-[#E9DCC3] bg-white p-8">
                <HiveMark className="size-16" tone="black" />
                <p className="text-[11px] text-[#6E5A41]">Mark — Hive Black mono</p>
              </div>
              <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-[#F6C453]/20 bg-[#221A12] p-8">
                <HiveMark className="size-16" tone="ivory" />
                <p className="text-[11px] text-[#F1E6D0]/50">Mark — ivory mono</p>
              </div>
              <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-[#E9DCC3] bg-white p-8">
                <TicketHiveLogo variant="light" stacked />
                <p className="text-[11px] text-[#6E5A41]">Stacked lockup</p>
              </div>
            </div>
          </Reveal>

          {/* Clear space demo */}
          <Reveal className="mt-10">
            <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
              <Card className="border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Clear space & minimum size</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    Protect the comb with one honeycomb cell (mark height ÷ 3) on all sides.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-center gap-8 py-6">
                  <div className="rounded-lg border-2 border-dashed border-[#E8821E]/50 p-6">
                    <HiveMark className="size-20" />
                  </div>
                  <div className="flex flex-col gap-2 text-sm text-[#6E5A41]">
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full bg-[#E8821E]" aria-hidden="true" />
                      Clear space: 1 cell (mark ÷ 3)
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full bg-[#E8821E]" aria-hidden="true" />
                      Mark min: 24 px digital / 8 mm print
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full bg-[#E8821E]" aria-hidden="true" />
                      Lockup min: 120 px wide / 30 mm print
                    </span>
                  </div>
                </CardContent>
              </Card>
              <Card className="border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Misuse — never do this</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    The brand council rules on exceptions within 48 hours. Until then: don't.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="grid gap-2.5 sm:grid-cols-2">
                    {[
                      "Stretch, squash or rotate the mark",
                      "Recolor outside the approved palette",
                      "Add drop shadows, outlines or glows",
                      "Place the gold mark on busy imagery",
                      "Enclose the mark in other shapes",
                      "Recreate the wordmark in another typeface",
                    ].map((rule) => (
                      <li key={rule} className="flex items-start gap-2 text-sm text-[#4A3B28]">
                        <X className="mt-0.5 size-4 shrink-0 text-[#B4471F]" aria-hidden="true" />
                        {rule}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          </Reveal>

          {/* AI concept gallery */}
          <Reveal className="mt-12">
            <h3 className="font-display text-xl font-bold text-[#221A12]">Concept suite — AI-assisted explorations</h3>
            <p className="mt-2 max-w-2xl text-sm text-[#6E5A41]">
              Generated with the image-generation toolkit as concept art and campaign assets. The
              production logo remains the SVG system above; these explore mood, dimension and
              merch applications.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {LOGO_CONCEPTS.map((c) => (
                <figure key={c.src} className="group overflow-hidden rounded-xl border border-[#E9DCC3] bg-white shadow-sm transition-shadow hover:shadow-lg">
                  <Image
                    src={c.src}
                    alt={`TicketHive logo concept — ${c.title}`}
                    width={1024}
                    height={1024}
                    className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                  <figcaption className="flex flex-col gap-1 px-4 py-3">
                    <span className="text-sm font-semibold text-[#221A12]">{c.title}</span>
                    <span className="text-xs text-[#6E5A41]">{c.note}</span>
                  </figcaption>
                </figure>
              ))}
              <figure className="overflow-hidden rounded-xl border border-[#E9DCC3] bg-white shadow-sm">
                <Image
                  src="/brand/pattern-hex.png"
                  alt="TicketHive honeycomb brand pattern in honey gold, terracotta and sand tones"
                  width={1344}
                  height={768}
                  className="aspect-[4/3] w-full object-cover"
                  loading="lazy"
                />
                <figcaption className="flex flex-col gap-1 px-4 py-3">
                  <span className="text-sm font-semibold text-[#221A12]">Honeycomb pattern</span>
                  <span className="text-xs text-[#6E5A41]">Backgrounds at ≤ 16% opacity on dark, ≤ 8% on light</span>
                </figcaption>
              </figure>
            </div>
          </Reveal>
        </Section>

        {/* ---------------- Colors ---------------- */}
        <Section id="colors">
          <SectionHeader
            id="colors-heading"
            index="03"
            eyebrow="Color Palette"
            title="Honey, ember, and the warmth of real Africa"
            description="A warm palette — no cold blues. Gold leads, ivory breathes, terracotta emphasizes, emerald signals money moving safely. Eight approved colors; nothing else ships."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PALETTE.map((c, i) => (
              <Reveal key={c.hex} delay={i * 0.04}>
                <Card className="gap-0 overflow-hidden border-[#E9DCC3] bg-white/70 py-0 shadow-sm">
                  <div
                    className="flex h-24 items-end justify-end p-3"
                    style={{ backgroundColor: c.hex }}
                  >
                    <span
                      className={cn(
                        "rounded-md px-2 py-1 font-mono text-[11px] font-semibold",
                        c.dark ? "bg-[#221A12]/85 text-[#F6C453]" : "bg-white/85 text-[#221A12]"
                      )}
                    >
                      {c.hex}
                    </span>
                  </div>
                  <CardContent className="flex flex-col gap-1 px-4 py-4">
                    <span className="font-display text-base font-bold text-[#221A12]">{c.name}</span>
                    <span className="text-xs font-medium text-[#B4471F]">{c.role}</span>
                    <span className="text-xs leading-relaxed text-[#6E5A41]">{c.usage}</span>
                    <span className="mt-1 font-mono text-[11px] text-[#6E5A41]/70">rgb({c.rgb})</span>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-6">
            <Card className="border-[#E9DCC3] bg-white/70 shadow-sm">
              <CardContent className="flex flex-col gap-4 px-6 py-6">
                <div>
                  <p className="text-sm font-semibold text-[#221A12]">Gradient of record</p>
                  <p className="text-xs text-[#6E5A41]">Honey Gold → Ember Orange, 135°. Mark and hero moments only — never body text or large fills.</p>
                </div>
                <div
                  aria-hidden="true"
                  className="h-10 w-full rounded-lg bg-gradient-to-br from-[#F6C453] to-[#E8821E]"
                />
                <ul className="grid gap-2 text-sm text-[#4A3B28] sm:grid-cols-2">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    Honey Gold text only on Hive Black; body text is Hive Black on Ivory (WCAG AAA)
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    Dark surfaces: Hive Black + ivory text + gold accents; Sand forbidden on dark
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    Savanna Emerald owns payment success; Terracotta owns urgent — never swap
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    60/30/10 discipline: ivory dominates, sand supports, gold accents
                  </li>
                </ul>
              </CardContent>
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- Typography ---------------- */}
        <Section id="typography" className="border-y border-[#E9DCC3] bg-[#F1E6D0]/40">
          <SectionHeader
            id="typography-heading"
            index="04"
            eyebrow="Typography"
            title="Outfit speaks, Geist works"
            description="Outfit — a geometric sans with hexagon-friendly roundness — carries headlines. Geist Sans and Geist Mono run the interface, the ledger and the order codes."
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <Reveal>
              <Card className="h-full border-[#E9DCC3] bg-[#221A12] shadow-md">
                <CardContent className="flex h-full flex-col gap-4 px-8 py-8">
                  <div className="flex items-baseline justify-between">
                    <span className="font-display text-7xl font-extrabold text-[#F6C453]">Aa</span>
                    <span className="text-sm font-medium text-[#F1E6D0]/60">Outfit — Display</span>
                  </div>
                  <p className="font-display text-3xl font-bold leading-tight text-[#FAF5EC]">
                    Where Africa Gathers.
                  </p>
                  <p className="font-display text-lg font-semibold text-[#F1E6D0]/80">
                    Weights 400–800 · tracking -1% to -2% · sentence case, never ALL CAPS
                  </p>
                  <p className="text-xs text-[#F1E6D0]/50">
                    Headlines, taglines, campaign lockups, stat numerals.
                  </p>
                </CardContent>
              </Card>
            </Reveal>
            <Reveal delay={0.08}>
              <Card className="h-full border-[#E9DCC3] bg-white shadow-sm">
                <CardContent className="flex h-full flex-col gap-4 px-8 py-8">
                  <div className="flex items-baseline justify-between">
                    <span className="text-7xl font-medium text-[#221A12]">Aa</span>
                    <span className="text-sm font-medium text-[#6E5A41]">Geist Sans — Body & UI</span>
                  </div>
                  <p className="text-lg leading-relaxed text-[#221A12]">
                    All-in price on the first screen — that's ticket + fees. Your golden ticket to
                    Burna Boy is ready, Amara.
                  </p>
                  <p className="font-mono text-sm text-[#B4471F]">
                    Geist Mono · TH-2026-ORD-01942 · *384*1234# (USSD)
                  </p>
                  <p className="text-xs text-[#6E5A41]">
                    16 px base, 1.6 line height, tabular figures. Mono owns settlement IDs, order
                    codes and USSD strings.
                  </p>
                </CardContent>
              </Card>
            </Reveal>
          </div>
          <Reveal className="mt-6">
            <Card className="border-[#E9DCC3] bg-white/70 shadow-sm">
              <CardContent className="px-6 py-2">
                <Table>
                  <TableHeader>
                    <TableRow className="border-[#E9DCC3]">
                      <TableHead className="text-[#6E5A41]">Level</TableHead>
                      <TableHead className="text-[#6E5A41]">Spec (size / leading · weight)</TableHead>
                      <TableHead className="text-[#6E5A41]">Sample</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {TYPE_SCALE.map((t) => (
                      <TableRow key={t.level} className="border-[#E9DCC3]/70">
                        <TableCell className="font-medium text-[#221A12]">{t.level}</TableCell>
                        <TableCell className="font-mono text-xs text-[#6E5A41]">{t.spec}</TableCell>
                        <TableCell className="font-display text-sm text-[#4A3B28]">{t.sample}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- Imagery ---------------- */}
        <Section id="imagery">
          <SectionHeader
            id="imagery-heading"
            index="05"
            eyebrow="Imagery"
            title="Real crowds. Real joy. Golden hour."
            description="The photography style is the brand's biggest emotional asset — the exact moment our product delivers, captured before the encore ends."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {IMAGERY_CATEGORIES.map((c, i) => (
              <Reveal key={c.src} delay={i * 0.05}>
                <figure className="group h-full overflow-hidden rounded-xl border border-[#E9DCC3] bg-white shadow-sm transition-shadow hover:shadow-lg">
                  <Image
                    src={c.src}
                    alt={`${c.title} — TicketHive category imagery: ${c.note}`}
                    width={1344}
                    height={768}
                    className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                  <figcaption className="flex flex-col gap-1 px-4 py-3">
                    <span className="text-sm font-semibold text-[#221A12]">{c.title}</span>
                    <span className="text-xs text-[#6E5A41]">{c.note}</span>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-6">
            <Card className="border-[#E9DCC3] bg-white/70 shadow-sm">
              <CardContent className="flex flex-col gap-3 px-6 py-6">
                <p className="text-sm font-semibold text-[#221A12]">Imagery principles</p>
                <ul className="grid gap-2 text-sm text-[#4A3B28] sm:grid-cols-2">
                  {IMAGERY_PRINCIPLES.map((p) => (
                    <li key={p} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                      {p}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- Voice ---------------- */}
        <Section id="voice" className="border-y border-[#E9DCC3] bg-[#F1E6D0]/40">
          <SectionHeader
            id="voice-heading"
            index="06"
            eyebrow="Voice & Tone"
            title="Warm, vivid, honest, decisive"
            description="The voice survives translation — English, French, Portuguese, Swahili, Amharic and Arabic at launch. Warmth before wordplay."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VOICE.map((v, i) => (
              <Reveal key={v.pillar} delay={i * 0.05}>
                <Card className="h-full gap-4 border-[#E9DCC3] bg-white/70 py-5 shadow-sm">
                  <CardContent className="flex h-full flex-col gap-3 px-5">
                    <IconTile icon={v.icon} />
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#221A12]">{v.pillar}</h3>
                      <p className="text-xs font-medium text-[#B4471F]">{v.principle}</p>
                    </div>
                    <div className="mt-auto flex flex-col gap-2">
                      <div className="rounded-lg border border-[#12805E]/30 bg-[#12805E]/5 px-3 py-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#12805E]">
                          <Check className="size-3" aria-hidden="true" /> We say
                        </span>
                        <p className="mt-1 text-sm text-[#221A12]">{v.do}</p>
                      </div>
                      <div className="rounded-lg border border-[#B4471F]/25 bg-[#B4471F]/5 px-3 py-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#B4471F]">
                          <X className="size-3" aria-hidden="true" /> Never
                        </span>
                        <p className="mt-1 text-sm text-[#4A3B28]">{v.dont}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-6">
            <p className="mx-auto max-w-3xl text-center text-sm text-[#6E5A41]">
              Never scalper slang (“cheap tickets”, “last-minute deals”) — resale is always
              <span className="font-semibold text-[#221A12]"> verified resale</span>. Currency is
              localized with symbol + code on first mention (₦ NGN, KSh, R, GH₵, RWF).
            </p>
          </Reveal>
        </Section>

        {/* ---------------- Brand architecture ---------------- */}
        <Section id="architecture">
          <SectionHeader
            id="architecture-heading"
            index="07"
            eyebrow="Brand Architecture"
            title="A branded house with a hive prefix"
            description="One masterbrand, six product sub-brands, endless descriptive extensions. The hive keeps the family resemblance; the suffix does the work."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SUBBRANDS.map((s, i) => (
              <Reveal key={s.name} delay={i * 0.04} className={cn(i === 0 && "sm:col-span-2 lg:col-span-2")}>
                <Card
                  className={cn(
                    "h-full gap-4 py-5 shadow-sm",
                    i === 0
                      ? "border-[#F6C453]/30 bg-[#221A12]"
                      : "border-[#E9DCC3] bg-white/70"
                  )}
                >
                  <CardContent className="flex h-full flex-col gap-3 px-5">
                    <div className="flex items-center justify-between gap-3">
                      <IconTile icon={s.icon} dark={i === 0} />
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                          i === 0
                            ? "bg-[#F6C453] text-[#221A12]"
                            : "bg-[#F1E6D0] text-[#6E5A41]"
                        )}
                      >
                        {s.audience}
                      </span>
                    </div>
                    <h3 className={cn("font-display text-lg font-bold", i === 0 ? "text-[#F6C453]" : "text-[#221A12]")}>
                      {s.name}
                    </h3>
                    <p className={cn("text-sm leading-relaxed", i === 0 ? "text-[#F1E6D0]/80" : "text-[#6E5A41]")}>
                      {s.body}
                    </p>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-6">
            <Card className="border-[#E9DCC3] bg-white/70 shadow-sm">
              <CardContent className="flex flex-col gap-4 px-6 py-6">
                <p className="text-sm font-semibold text-[#221A12]">Naming rules — binding</p>
                <ul className="grid gap-2.5 text-sm text-[#4A3B28] sm:grid-cols-2">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    One word, two capitals: TicketHive. Never “Ticket Hive” or “TH” in copy
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    “The hive” is the community, lowercase — never the company
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    No African-cliché marks (safari, lion, zulu-style) — for anyone, ever
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    No Live Nation look-alikes or sound-alikes, including internal docs
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    Domains: tickethive.com + .africa + 10 launch ccTLDs, all redirects
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#12805E]" aria-hidden="true" />
                    Trademarks: word + device marks filed before any public marketing
                  </li>
                </ul>
              </CardContent>
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- Market & the bar ---------------- */}
        <Section id="market" className="border-y border-[#E9DCC3] bg-[#221A12]">
          <SectionHeader
            id="market-heading"
            index="08"
            eyebrow="Market & The Bar"
            title="Ticketmaster is the minimum requirement"
            description="We respect the incumbent by studying it completely — business, contracts, IP, technology — then beating it where Africa is concerned."
          />
          <div className="grid gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
            {TM101_CARDS.map((card) => (
              <Reveal key={card.title}>
                <Card className="h-full gap-4 border-[#F6C453]/15 bg-[#2A2117] py-5 shadow-sm">
                  <CardContent className="flex h-full flex-col gap-3 px-5">
                    <IconTile icon={card.icon} dark />
                    <h3 className="text-base font-semibold text-[#FAF5EC]">{card.title}</h3>
                    <p className="text-sm leading-relaxed text-[#F1E6D0]/70">{card.body}</p>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-10">
            <h3 className="font-display text-xl font-bold text-[#FAF5EC]">The African competitive field</h3>
            <Card className="mt-5 border-[#F6C453]/15 bg-[#2A2117] shadow-sm">
              <CardContent className="px-4 py-2 sm:px-6">
                <Table>
                  <TableHeader>
                    <TableRow className="border-[#F6C453]/15">
                      <TableHead className="text-[#F6C453]">Player</TableHead>
                      <TableHead className="text-[#F6C453]">Footprint</TableHead>
                      <TableHead className="hidden text-[#F6C453] md:table-cell">Strengths</TableHead>
                      <TableHead className="hidden text-[#F6C453] lg:table-cell">Gaps we exploit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {COMPETITORS.map((c) => (
                      <TableRow key={c.player} className="border-[#F6C453]/10">
                        <TableCell className="font-semibold text-[#FAF5EC]">{c.player}</TableCell>
                        <TableCell className="text-sm text-[#F1E6D0]/70">{c.footprint}</TableCell>
                        <TableCell className="hidden text-sm text-[#F1E6D0]/70 md:table-cell">{c.strength}</TableCell>
                        <TableCell className="hidden text-sm text-[#F1E6D0]/70 lg:table-cell">{c.gap}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- Platform ---------------- */}
        <Section id="platform">
          <SectionHeader
            id="platform-heading"
            index="09"
            eyebrow="Platform"
            title="Cloning it with REA, then going further"
            description={
              <>
                REA (
                <a
                  href="https://github.com/morluto/rea"
                  className={cn("font-medium text-[#B4471F] underline underline-offset-4 hover:text-[#E8821E]", FOCUS_VISIBLE)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  github.com/morluto/rea
                  <Github className="ml-1 inline size-3.5" aria-hidden="true" />
                </a>
                ) is an open-source MCP toolkit that lets AI agents analyze software without source
                code — native binaries, Android APKs, JavaScript web apps, .NET assemblies and
                websites. We point it at the leader's public surfaces, extract verified feature
                specifications, and rebuild them clean-room.
              </>
            }
          />
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
            {REA_STEPS.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.05}>
                <StepCard index={i + 1} title={step.title} body={step.body} />
              </Reveal>
            ))}
          </div>
          <Reveal className="mx-auto mt-8 flex max-w-2xl items-start gap-3 rounded-xl border border-[#E9DCC3] bg-white/70 px-4 py-3.5">
            <Shield className="mt-0.5 size-4 shrink-0 text-[#B4471F]" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-[#6E5A41]">
              <span className="font-semibold text-[#221A12]">Clean-room policy:</span> feature-level
              analysis of lawfully distributed software only. No auth bypass, no leaked code, no
              license contamination.
            </p>
          </Reveal>

          <Reveal className="mt-14">
            <h3 className="font-display text-xl font-bold text-[#221A12]">Eight pillars of the African advantage</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PILLARS.map((pillar) => (
                <FeatureCard key={pillar.title} icon={pillar.icon} title={pillar.title} body={pillar.body} />
              ))}
            </div>
          </Reveal>

          <Reveal className="mt-14">
            <h3 className="font-display text-xl font-bold text-[#221A12]">Six layers, one economic ledger</h3>
            <Card className="mt-5 overflow-hidden border-[#E9DCC3] bg-white/70 py-0 shadow-sm">
              {LAYERS.map((layer) => (
                <LayerRow key={layer.name} layer={layer} />
              ))}
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- The Plan ---------------- */}
        <Section id="plan" className="border-y border-[#E9DCC3] bg-[#F1E6D0]/40">
          <SectionHeader
            id="plan-heading"
            index="10"
            eyebrow="The Plan"
            title="From first comb to pan-African hive"
            description="Supply first, demand second, network effect third. A ticketing marketplace with empty shelves is dead on arrival — anchors before ads."
          />
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-5">
            {PHASES.map((phase, i) => (
              <Reveal key={phase.number} delay={i * 0.06}>
                <Card
                  className={cn(
                    "h-full gap-4 py-5 shadow-sm",
                    i === 0 ? "border-[#E8821E]/50 bg-[#221A12]" : "border-[#E9DCC3] bg-white/70"
                  )}
                >
                  <CardContent className="flex h-full flex-col gap-3 px-5">
                    <span
                      className={cn(
                        "flex size-9 items-center justify-center rounded-lg font-display text-sm font-extrabold",
                        i === 0 ? "bg-[#F6C453] text-[#221A12]" : "bg-[#221A12] text-[#F6C453]"
                      )}
                    >
                      {phase.number}
                    </span>
                    <div>
                      <h3 className={cn("font-display text-base font-bold", i === 0 ? "text-[#F6C453]" : "text-[#221A12]")}>
                        {phase.name}
                      </h3>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#B4471F]">
                        {phase.months}
                      </p>
                    </div>
                    <p className={cn("text-xs leading-relaxed", i === 0 ? "text-[#F1E6D0]/75" : "text-[#6E5A41]")}>
                      {phase.description}
                    </p>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <Reveal>
              <Card className="h-full border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Five-year financial arc</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    Conservative case; full model with unit economics in the workbook (FIN· sheets).
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-4 py-2 sm:px-6">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-[#E9DCC3]">
                        <TableHead className="text-[#6E5A41]">Metric</TableHead>
                        <TableHead className="text-right text-[#6E5A41]">Year 1</TableHead>
                        <TableHead className="text-right text-[#6E5A41]">Year 3</TableHead>
                        <TableHead className="text-right text-[#6E5A41]">Year 5</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {FINANCIALS.map((f) => (
                        <TableRow key={f.metric} className="border-[#E9DCC3]/70">
                          <TableCell className="font-medium text-[#221A12]">{f.metric}</TableCell>
                          <TableCell className="text-right tabular-nums text-[#4A3B28]">{f.y1}</TableCell>
                          <TableCell className="text-right tabular-nums text-[#4A3B28]">{f.y3}</TableCell>
                          <TableCell className="text-right tabular-nums text-[#4A3B28]">{f.y5}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </Reveal>
            <Reveal delay={0.08}>
              <Card className="h-full border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Launch KPIs — pilot cluster</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    Month 6 / Month 12 targets and the north star. Tracked weekly in EXE· sheets.
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-4 py-2 sm:px-6">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-[#E9DCC3]">
                        <TableHead className="text-[#6E5A41]">KPI</TableHead>
                        <TableHead className="text-right text-[#6E5A41]">M6</TableHead>
                        <TableHead className="text-right text-[#6E5A41]">M12</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {LAUNCH_KPIS.map((k) => (
                        <TableRow key={k.kpi} className="border-[#E9DCC3]/70">
                          <TableCell className="font-medium text-[#221A12]">{k.kpi}</TableCell>
                          <TableCell className="text-right tabular-nums text-[#4A3B28]">{k.m6}</TableCell>
                          <TableCell className="text-right tabular-nums text-[#4A3B28]">{k.m12}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </Reveal>
          </div>

          <Reveal className="mt-6">
            <h3 className="font-display text-xl font-bold text-[#221A12]">Year-one marketing calendar</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CALENDAR.map((c, i) => (
                <Card key={c.q} className="gap-3 border-[#E9DCC3] bg-white/70 py-5 shadow-sm">
                  <CardContent className="flex h-full flex-col gap-2 px-5">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-[#F6C453] to-[#E8821E] font-display text-sm font-extrabold text-[#221A12]">
                        {c.q}
                      </span>
                      <h4 className="font-display text-sm font-bold text-[#221A12]">{c.theme}</h4>
                    </div>
                    <p className="text-xs leading-relaxed text-[#6E5A41]">{c.beats}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </Reveal>

          <Reveal className="mt-6">
            <h3 className="font-display text-xl font-bold text-[#221A12]">Risk register — headline risks</h3>
            <Card className="mt-5 border-[#E9DCC3] bg-white/70 shadow-sm">
              <CardContent className="px-4 py-2 sm:px-6">
                <Table>
                  <TableHeader>
                    <TableRow className="border-[#E9DCC3]">
                      <TableHead className="w-1/3 text-[#6E5A41]">Risk</TableHead>
                      <TableHead className="text-[#6E5A41]">Mitigant</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {RISKS.map((r) => (
                      <TableRow key={r.risk} className="border-[#E9DCC3]/70">
                        <TableCell className="font-medium text-[#221A12]">{r.risk}</TableCell>
                        <TableCell className="text-sm text-[#6E5A41]">{r.mitigant}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </Reveal>
        </Section>

        {/* ---------------- Downloads ---------------- */}
        <Section id="downloads">
          <SectionHeader
            id="downloads-heading"
            index="11"
            eyebrow="Downloads"
            title="Take the whole hive with you"
            description="The governing 51-view venture blueprint with the founder rules set, the business plan workbook, plus every brand asset in this book."
          />
          <Reveal className="mb-6">
            <Card className="border-[#E8821E]/40 bg-gradient-to-br from-[#221A12] via-[#2A1F13] to-[#1A140D] shadow-md">
              <CardContent className="flex flex-col gap-5 px-8 py-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#F6C453] to-[#E8821E] text-[#221A12]">
                      <ScrollText className="size-6" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-display text-xl font-bold text-[#FAF5EC]">Venture Blueprint — Master Document</h3>
                      <p className="text-xs text-[#F1E6D0]/60">51 interactive views · HTML · Rules locked Nov 20, 2026</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-[#F6C453]/40 bg-[#F6C453]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#F6C453]">
                    Governing document
                  </span>
                </div>
                <p className="max-w-3xl text-sm leading-relaxed text-[#F1E6D0]/75">
                  The company charter, technology and payments blueprint, financial model and execution playbook —
                  with the founder <strong className="text-[#FAF5EC]">Rules Set as view 2</strong>. This one document
                  governs every phase, budget and build decision for the venture.
                </p>
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {BLUEPRINT_RULES.map((r) => (
                    <li
                      key={r.code}
                      className="flex items-start gap-2.5 rounded-lg border border-[#E9DCC3]/15 bg-[#FAF5EC]/5 px-3.5 py-3"
                    >
                      <span className="mt-0.5 rounded bg-[#E8821E]/20 px-1.5 py-0.5 font-display text-[10px] font-extrabold tracking-wide text-[#F6C453]">
                        {r.code}
                      </span>
                      <span className="text-xs leading-relaxed text-[#F1E6D0]/85">{r.text}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  asChild
                  className={cn("mt-auto h-11 w-full bg-[#E8821E] text-white hover:bg-[#B4471F] sm:w-auto sm:self-start", FOCUS_VISIBLE)}
                >
                  <a href={BLUEPRINT_HREF} target="_blank" rel="noopener">
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Open the 51-view blueprint
                  </a>
                </Button>
              </CardContent>
            </Card>
          </Reveal>
          <Reveal className="mb-6" delay={0.05}>
            <Card className="border-[#57CDB2]/30 bg-gradient-to-br from-[#0E2A26] via-[#122B2A] to-[#0B1D1C] shadow-md">
              <CardContent className="flex flex-col gap-5 px-8 py-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#57CDB2] to-[#2E9C83] text-[#0B1D1C]">
                      <Radar className="size-6" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-display text-xl font-bold text-[#FAF5EC]">Phase 0 Execution Master Plan</h3>
                      <p className="text-xs text-[#F1E6D0]/60">25 interactive views · 4 parallel workstreams · Locked Nov 20, 2026</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-[#57CDB2]/40 bg-[#57CDB2]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#57CDB2]">
                    Execution baseline
                  </span>
                </div>
                <p className="max-w-3xl text-sm leading-relaxed text-[#F1E6D0]/75">
                  The build-ready plan: roadmap rebased on <strong className="text-[#FAF5EC]">Zimbabwe + South Africa</strong>,
                  the 16-week MVP engineering spec on <strong className="text-[#FAF5EC]">Rust + TrailBase</strong> with
                  all four payment rails, every open item dispositioned, and the five-year model rebased —
                  every view traceable to the blueprint and founder rules.
                </p>
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {PHASE0_WORKSTREAMS.map((w) => (
                    <li
                      key={w.code}
                      className="flex items-start gap-2.5 rounded-lg border border-[#E9DCC3]/15 bg-[#FAF5EC]/5 px-3.5 py-3"
                    >
                      <span className="mt-0.5 rounded bg-[#57CDB2]/20 px-1.5 py-0.5 font-display text-[10px] font-extrabold tracking-wide text-[#57CDB2]">
                        {w.code}
                      </span>
                      <span className="text-xs leading-relaxed text-[#F1E6D0]/85">{w.text}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  asChild
                  className={cn(
                    "mt-auto h-11 w-full bg-[#2E9C83] text-white hover:bg-[#1F7A66] sm:w-auto sm:self-start",
                    FOCUS_VISIBLE
                  )}
                >
                  <a href={PHASE0_HREF} target="_blank" rel="noopener">
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Open the Phase 0 master plan
                  </a>
                </Button>
              </CardContent>
            </Card>
          </Reveal>
          <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
            <Reveal>
              <Card className="h-full border-[#E8821E]/40 bg-[#221A12] shadow-md">
                <CardContent className="flex h-full flex-col gap-5 px-8 py-8">
                  <div className="flex items-center gap-3">
                    <span className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#F6C453] to-[#E8821E] text-[#221A12]">
                      <FileSpreadsheet className="size-6" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-display text-xl font-bold text-[#FAF5EC]">TicketHive Business Plan</h3>
                      <p className="text-xs text-[#F1E6D0]/60">39 worksheets · 11 sections · XLSX · 170 KB</p>
                    </div>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {WORKBOOK_SECTIONS.map((s) => (
                      <li key={s.name} className="flex items-start gap-2 text-sm text-[#F1E6D0]/75">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#F6C453]" aria-hidden="true" />
                        <span>
                          <span className="font-semibold text-[#FAF5EC]">{s.name}</span> — {s.description}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    asChild
                    className={cn("mt-auto h-11 w-full bg-[#E8821E] text-white hover:bg-[#B4471F] sm:w-auto sm:self-start", FOCUS_VISIBLE)}
                  >
                    <a href={PLAN_HREF} download>
                      <Download className="size-4" aria-hidden="true" />
                      Download tickethive-brand-plan.xlsx
                    </a>
                  </Button>
                </CardContent>
              </Card>
            </Reveal>
            <Reveal delay={0.08}>
              <Card className="h-full border-[#E9DCC3] bg-white/70 shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="font-display text-lg font-bold text-[#221A12]">Brand asset pack</CardTitle>
                  <CardDescription className="text-sm text-[#6E5A41]">
                    The full AI-assisted concept suite and brand imagery (PNG).
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {ASSET_FILES.map((a) => (
                    <a
                      key={a.href}
                      href={a.href}
                      download
                      className={cn(
                        "flex min-h-11 items-center justify-between gap-3 rounded-lg border border-[#E9DCC3] bg-[#FAF5EC] px-4 py-2.5 text-sm font-medium text-[#221A12] transition-colors hover:border-[#E8821E]/50 hover:bg-[#FDF0CF]",
                        FOCUS_VISIBLE
                      )}
                    >
                      {a.label}
                      <Download className="size-4 shrink-0 text-[#B4471F]" aria-hidden="true" />
                    </a>
                  ))}
                </CardContent>
              </Card>
            </Reveal>
          </div>
        </Section>
      </main>

      {/* Footer — sticky to bottom */}
      <footer className="mt-auto bg-[#221A12] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
            <div className="flex flex-col gap-3">
              <TicketHiveLogo variant="dark" />
              <p className="max-w-xs text-sm text-[#F1E6D0]/60">
                Where Africa Gathers — a Ticketmaster-grade ticketing, payments and settlement
                platform engineered for African realities.
              </p>
            </div>
            <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-12 gap-y-2 sm:grid-cols-3">
              {MOBILE_NAV_LINKS.slice(0, 9).map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className={cn("text-sm text-[#F1E6D0]/70 transition-colors hover:text-[#F6C453]", FOCUS_VISIBLE)}
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </div>
          <div className="mt-10 flex flex-col gap-3 border-t border-[#F6C453]/10 pt-6 text-xs text-[#F1E6D0]/40">
            <p>
              Ticketmaster, SafeTix, Verified Fan, Universe, Front Gate and Account Manager are
              trademarks of Live Nation Entertainment, Inc. This is an independent competitive
              analysis and brand plan — not affiliated with, or endorsed by, Live Nation.
            </p>
            <p>© 2026 TicketHive. Brand Identity System v1.0 · Confidential — internal strategy document.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
