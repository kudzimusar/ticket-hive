import type { ReactNode } from "react"
import {
  ArrowRight,
  Banknote,
  BarChart3,
  BookOpenText,
  Building2,
  CreditCard,
  Download,
  Drum,
  ExternalLink,
  FileSpreadsheet,
  Github,
  Globe,
  KeyRound,
  Menu,
  MessageSquare,
  MonitorSmartphone,
  QrCode,
  Repeat,
  ScrollText,
  Server,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Users,
  Warehouse,
  WifiOff,
  Zap,
  type LucideIcon,
} from "lucide-react"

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

const PLAN_HREF = "/ngoma-business-plan.xlsx"

const NAV_LINKS = [
  { href: "#overview", label: "Overview" },
  { href: "#tm101", label: "Ticketmaster 101" },
  { href: "#rea", label: "REA Program" },
  { href: "#platform", label: "Platform" },
  { href: "#plan", label: "The Plan" },
]

const FOCUS_VISIBLE =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:focus-visible:ring-amber-500/70"

const STATS = [
  { value: "1.5B", caption: "people, the world's youngest continent (median age ~19)" },
  { value: "800M+", caption: "registered mobile money accounts in Africa (GSMA est.)" },
  { value: "70–80%", caption: "Ticketmaster share of major US venue primary ticketing (DOJ suit)" },
  { value: "550M+", caption: "tickets Ticketmaster processes each year" },
  { value: "550%+", caption: "Afrobeats streaming growth 2017–2022 (Spotify)" },
  { value: "36", caption: "worksheets in this business plan" },
]

type IconCard = { icon: LucideIcon; title: string; body: string }

const TM101_CARDS: IconCard[] = [
  {
    icon: Building2,
    title: "The Company",
    body: "Founded 1976. Owned by Live Nation Entertainment since the 2010 merger. The world's largest ticketing marketplace, operating in 30+ countries.",
  },
  {
    icon: Repeat,
    title: "The Business",
    body: "A fee engine and a flywheel: Live Nation promotes the concerts, owns and operates the venues, and Ticketmaster monetizes the chain through ticketing fees, resale, B2B licensing and advertising.",
  },
  {
    icon: Banknote,
    title: "The Money",
    body: "Fans pay service fees often 20-30% of face value, plus order processing and facility fees. Venues receive advances and revenue shares. Resale, insurance and upsells stack on top.",
  },
  {
    icon: ScrollText,
    title: "The Contracts",
    body: "Exclusive venue deals running 3-10 years, signing advances recouped from fees, rights of first refusal, league exclusives — the lock-ins at the center of the DOJ's 2024 antitrust case.",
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

const PILLARS: IconCard[] = [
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
    title: "SafeTicket",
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
    chips: ["SafeTicket rotating passes", "Fraud ML", "Bot defense", "KYC/AML"],
  },
  {
    icon: BarChart3,
    name: "Data",
    chips: ["Settlement dashboards", "Promoter analytics", "Market insights", "REA parity matrix"],
  },
]

const PHASES = [
  {
    number: "0",
    name: "Foundation",
    months: "months 0-3",
    description: "Legal clean-room program, REA teardown of the leader, core team, entity setup.",
  },
  {
    number: "1",
    name: "MVP",
    months: "months 3-9",
    description: "Kenya + South Africa launch. Mobile money and card checkout, scanning, box office, promoter settlement.",
  },
  {
    number: "2",
    name: "Scale",
    months: "months 9-18",
    description: "Five markets. WhatsApp and USSD ordering, resale marketplace, season tickets.",
  },
  {
    number: "3",
    name: "Pan-African",
    months: "months 18-30",
    description: "Ten or more markets. Sponsorship products and B2B SaaS for venues.",
  },
  {
    number: "4",
    name: "Platform",
    months: "months 30-48",
    description: "Payments licensing in-house, data products, adjacent verticals.",
  },
]

const FINANCIALS = [
  { metric: "Markets", y1: "2", y3: "7", y5: "14" },
  { metric: "GMV", y1: "$8M", y3: "$70M", y5: "$220M" },
  { metric: "Revenue", y1: "$1.1M", y3: "$8M", y5: "$25M" },
  { metric: "Status", y1: "Pre-seed + seed", y3: "Series A", y5: "EBITDA positive" },
]

const WORKBOOK_SECTIONS = [
  { name: "Cover & Guide", description: "How to navigate the workbook and its 36 worksheets." },
  { name: "Executive Summary", description: "The thesis, the market and the ask, condensed." },
  { name: "Ticketmaster Teardown (5 sheets)", description: "Company, business model, fees, contracts and technology." },
  { name: "REA Program (3 sheets)", description: "Teardown targets, method and clean-room policy." },
  { name: "African Market (5 sheets)", description: "Demographics, mobile money, events and regulation." },
  { name: "Our Architecture (7 sheets)", description: "Six layers, the economic ledger and the data model." },
  { name: "Business Systems (4 sheets)", description: "Pricing, sales, support and operations." },
  { name: "Financials (3 sheets)", description: "Revenue model, unit economics and five-year projections." },
  { name: "Execution (3 sheets)", description: "Phases, hiring, milestones and risks." },
  { name: "Gap Analysis & Sources", description: "Open questions, assumptions and every source cited." },
]

function MobileNav() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Open navigation menu"
          className="size-11 border-stone-300 md:hidden dark:border-stone-700"
        >
          <Menu className="size-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-72 gap-0 border-stone-200 dark:border-stone-800"
      >
        <SheetHeader className="border-b border-stone-200 pb-4 dark:border-stone-800">
          <SheetTitle className="text-base font-black tracking-[0.25em]">
            NGOMA
          </SheetTitle>
          <SheetDescription className="text-xs">
            Africa's Live Events Operating System
          </SheetDescription>
        </SheetHeader>
        <nav aria-label="Mobile navigation" className="flex flex-col gap-1 px-3 py-4">
          {NAV_LINKS.map((link) => (
            <SheetClose asChild key={link.href}>
              <a
                href={link.href}
                className={cn(
                  "flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800/60 dark:hover:text-stone-50",
                  FOCUS_VISIBLE
                )}
              >
                {link.label}
              </a>
            </SheetClose>
          ))}
        </nav>
        <div className="mt-auto border-t border-stone-200 p-4 dark:border-stone-800">
          <SheetClose asChild>
            <Button
              asChild
              className="h-11 w-full bg-orange-700 text-white hover:bg-orange-800 dark:bg-amber-600 dark:text-stone-950 dark:hover:bg-amber-500"
            >
              <a href={PLAN_HREF} download>
                <Download className="size-4" aria-hidden="true" />
                Download Plan
              </a>
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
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
  title: string
  description?: ReactNode
}) {
  return (
    <div className="mx-auto mb-12 flex max-w-3xl flex-col items-center gap-4 text-center lg:mb-16">
      <p className="inline-flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-orange-700 dark:text-amber-500">
        <span className="font-mono">{index}</span>
        <span aria-hidden="true" className="h-px w-6 bg-current opacity-50" />
        <span>{eyebrow}</span>
      </p>
      <h2 id={id} className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
        {title}
      </h2>
      {description ? (
        <p className="text-pretty text-base leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
    </div>
  )
}

function IconTile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-orange-200/80 bg-linear-to-br from-orange-100 to-amber-100 text-orange-700 dark:border-amber-900/50 dark:from-orange-950/60 dark:to-amber-950/40 dark:text-amber-500">
      <Icon className="size-5" aria-hidden="true" />
    </span>
  )
}

function FeatureCard({ icon, title, body }: IconCard) {
  return (
    <Card className="gap-4 border-stone-200 py-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-orange-300/70 hover:shadow-lg hover:shadow-orange-900/5 dark:border-stone-800 dark:hover:border-amber-700/50 dark:hover:shadow-black/30">
      <CardContent className="flex h-full flex-col gap-3 px-5">
        <IconTile icon={icon} />
        <h3 className="text-base font-semibold leading-snug">{title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  )
}

function StepCard({
  index,
  title,
  body,
}: {
  index: number
  title: string
  body: string
}) {
  return (
    <Card className="gap-4 border-stone-200 py-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-orange-300/70 hover:shadow-lg hover:shadow-orange-900/5 dark:border-stone-800 dark:hover:border-amber-700/50 dark:hover:shadow-black/30">
      <CardContent className="flex h-full flex-col gap-3 px-5">
        <span className="flex size-9 items-center justify-center rounded-full border border-orange-300/60 bg-orange-50 text-sm font-bold text-orange-800 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-300">
          {index}
        </span>
        <h3 className="text-base font-semibold leading-snug">{title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  )
}

function LayerRow({ layer }: { layer: Layer }) {
  const Icon = layer.icon
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-stone-200/80 px-5 py-4 last:border-b-0 dark:border-stone-800/80 md:grid md:grid-cols-[220px_1fr] md:items-center md:gap-6 md:px-6",
        layer.emphasis &&
          "border-b-orange-300/60 bg-linear-to-r from-orange-100/80 via-amber-100/50 to-transparent dark:border-b-amber-900/50 dark:from-orange-950/60 dark:via-amber-950/25"
      )}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-md",
            layer.emphasis
              ? "bg-orange-700 text-white dark:bg-amber-600 dark:text-stone-950"
              : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="flex flex-col">
          <span className="text-sm font-semibold leading-tight">{layer.name}</span>
          {layer.subtitle ? (
            <span className="text-[11px] text-orange-800/80 dark:text-amber-400/80">
              {layer.subtitle}
            </span>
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
                  ? "border-orange-300/70 bg-white text-orange-900 dark:border-amber-800/60 dark:bg-orange-950/50 dark:text-amber-200"
                  : "border-stone-200 bg-white/70 text-stone-700 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-300"
              )}
            >
              {chip}
            </li>
          ))}
          {layer.emphasis ? (
            <li className="rounded-full border border-orange-400/60 bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white dark:border-amber-600 dark:bg-amber-600 dark:text-stone-950">
              Core differentiator
            </li>
          ) : null}
        </ul>
        {layer.note ? (
          <p className="text-xs font-medium italic text-orange-800 dark:text-amber-300/90">
            — {layer.note}
          </p>
        ) : null}
      </div>
    </div>
  )
}

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-orange-700 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      <div
        aria-hidden="true"
        className="h-1 bg-linear-to-r from-orange-800 via-amber-500 to-orange-800"
      />

      <header className="sticky top-0 z-50 border-b border-stone-200/80 bg-background/80 backdrop-blur-md dark:border-stone-800/80">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <a href="#overview" className={cn("flex items-center gap-3", FOCUS_VISIBLE)}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-orange-700 via-orange-600 to-amber-600 text-white shadow-sm">
              <Drum className="size-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-base font-black tracking-[0.25em]">NGOMA</span>
              <span className="mt-1 hidden text-[10px] font-medium tracking-wide text-muted-foreground sm:block">
                Africa's Live Events Operating System
              </span>
            </span>
          </a>
          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-md px-3 py-2.5 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800/60 dark:hover:text-stone-50",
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
              className="hidden h-10 bg-orange-700 px-4 text-white hover:bg-orange-800 sm:inline-flex dark:bg-amber-600 dark:text-stone-950 dark:hover:bg-amber-500"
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
        {/* Hero */}
        <section
          id="overview"
          aria-labelledby="overview-heading"
          className="relative scroll-mt-20 overflow-hidden border-b border-stone-200/80 dark:border-stone-800/80"
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-b from-amber-100/70 via-amber-50/40 to-transparent dark:from-orange-950/30 dark:via-stone-900/40 dark:to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-60 dark:opacity-30"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, rgba(154, 52, 18, 0.16) 1px, transparent 0)",
              backgroundSize: "26px 26px",
            }}
          />
          <div
            aria-hidden="true"
            className="absolute -top-40 left-1/2 h-96 w-[46rem] -translate-x-1/2 rounded-full bg-orange-300/25 blur-3xl dark:bg-orange-800/15"
          />
          <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 py-20 text-center sm:px-6 lg:px-8 lg:py-28">
            <Badge
              variant="outline"
              className="gap-2 border-orange-300/70 bg-orange-50/80 px-3 py-1.5 text-xs font-medium text-orange-800 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-300"
            >
              <span
                className="size-1.5 rounded-full bg-orange-600 dark:bg-amber-400"
                aria-hidden="true"
              />
              Business Plan v1.0 — Working Title
            </Badge>
            <h1
              id="overview-heading"
              className="mt-6 max-w-3xl text-balance text-4xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-6xl"
            >
              Something better than Ticketmaster.{" "}
              <span className="bg-linear-to-r from-orange-700 via-orange-600 to-amber-600 bg-clip-text text-transparent dark:from-amber-400 dark:via-orange-400 dark:to-amber-300">
                Built for Africa.
              </span>
            </h1>
            <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Ngoma is a pan-African ticketing, payments and settlement platform.
              We tear down the global leader feature-by-feature with the REA
              toolkit, rebuild it clean-room, then go further: mobile money
              checkout, offline-first venues, WhatsApp and USSD ordering, and
              instant, transparent payouts.
            </p>
            <div className="mt-10 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              <Button
                asChild
                className="h-11 w-full bg-orange-700 px-6 text-white hover:bg-orange-800 sm:w-auto dark:bg-amber-600 dark:text-stone-950 dark:hover:bg-amber-500"
              >
                <a href={PLAN_HREF} download>
                  <Download className="size-4" aria-hidden="true" />
                  Download the Business Plan (XLSX)
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-11 w-full border-stone-300 bg-transparent px-6 hover:bg-stone-100 sm:w-auto dark:border-stone-700 dark:hover:bg-stone-800/60"
              >
                <a href="#architecture">
                  Explore the architecture
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </Button>
            </div>
          </div>
        </section>

        {/* Stat band */}
        <section
          aria-labelledby="stats-heading"
          className="border-b border-stone-200/80 bg-amber-50/60 dark:border-stone-800/80 dark:bg-white/[0.02]"
        >
          <h2 id="stats-heading" className="sr-only">
            Ngoma by the numbers
          </h2>
          <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
              {STATS.map((stat) => (
                <div
                  key={stat.value}
                  className="flex flex-col items-center gap-2 text-center"
                >
                  <span
                    aria-hidden="true"
                    className="order-first h-px w-8 bg-orange-600/40 dark:bg-amber-500/40"
                  />
                  <dd className="order-2 text-3xl font-bold tracking-tight tabular-nums text-orange-700 sm:text-4xl dark:text-amber-500">
                    {stat.value}
                  </dd>
                  <dt className="order-3 text-xs leading-snug text-muted-foreground">
                    {stat.caption}
                  </dt>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Ticketmaster 101 */}
        <Section id="tm101">
          <SectionHeader
            id="tm101-heading"
            index="01"
            eyebrow="The Minimum Bar"
            title="What exactly is Ticketmaster?"
          />
          <div className="grid gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
            {TM101_CARDS.map((card) => (
              <FeatureCard key={card.title} icon={card.icon} title={card.title} body={card.body} />
            ))}
          </div>
        </Section>

        {/* REA Program */}
        <Section
          id="rea"
          className="border-y border-stone-200/70 bg-amber-50/50 dark:border-stone-800/70 dark:bg-white/[0.02]"
        >
          <SectionHeader
            id="rea-heading"
            index="02"
            eyebrow="The Method"
            title="Cloning it with REA: Reverse Engineer Anything"
            description={
              <>
                REA (
                <a
                  href="https://github.com/morluto/rea"
                  className={cn("font-medium text-orange-700 underline underline-offset-4 hover:text-orange-800 dark:text-amber-500 dark:hover:text-amber-400", FOCUS_VISIBLE)}
                >
                  github.com/morluto/rea
                </a>
                ) is an open-source MCP toolkit that lets AI agents analyze
                software without source code — native binaries, Android APKs,
                JavaScript web apps, .NET assemblies and websites. We point it
                at the leader's public surfaces, extract verified feature
                specifications, and rebuild them clean-room.
              </>
            }
          />
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
            {REA_STEPS.map((step, i) => (
              <StepCard key={step.title} index={i + 1} title={step.title} body={step.body} />
            ))}
          </div>
          <div className="mx-auto mt-8 flex max-w-2xl items-start gap-3 rounded-xl border border-stone-200/80 bg-white/60 px-4 py-3.5 dark:border-stone-800 dark:bg-white/[0.03]">
            <Shield
              className="mt-0.5 size-4 shrink-0 text-orange-700 dark:text-amber-500"
              aria-hidden="true"
            />
            <p className="text-sm leading-relaxed text-muted-foreground">
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                Clean-room policy:
              </span>{" "}
              feature-level analysis of lawfully distributed software only. No
              auth bypass, no leaked code, no license contamination.
            </p>
          </div>
        </Section>

        {/* Platform */}
        <Section id="platform">
          <SectionHeader
            id="platform-heading"
            index="03"
            eyebrow="Beyond Parity"
            title="Eight pillars of the African advantage"
          />
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
            {PILLARS.map((pillar) => (
              <FeatureCard
                key={pillar.title}
                icon={pillar.icon}
                title={pillar.title}
                body={pillar.body}
              />
            ))}
          </div>
        </Section>

        {/* Architecture */}
        <Section
          id="architecture"
          className="border-y border-stone-200/70 bg-amber-50/50 dark:border-stone-800/70 dark:bg-white/[0.02]"
        >
          <SectionHeader
            id="architecture-heading"
            index="04"
            eyebrow="How It's Built"
            title="Architecture at a glance"
          />
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-card shadow-sm dark:border-stone-800">
            {LAYERS.map((layer) => (
              <LayerRow key={layer.name} layer={layer} />
            ))}
          </div>
        </Section>

        {/* The Plan */}
        <Section id="plan">
          <SectionHeader
            id="plan-heading"
            index="05"
            eyebrow="Execution"
            title="Five phases, five years"
          />
          <div className="grid gap-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10">
            <ol className="flex flex-col">
              {PHASES.map((phase, i) => (
                <li key={phase.name} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < PHASES.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-[22px] top-12 h-[calc(100%-3rem)] w-px bg-stone-200 dark:bg-stone-800"
                    />
                  ) : null}
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-orange-700 to-orange-600 text-lg font-bold text-white shadow-sm dark:from-amber-600 dark:to-amber-500 dark:text-stone-950">
                    {phase.number}
                  </span>
                  <div className="flex flex-col gap-1 pt-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <h3 className="text-base font-semibold leading-snug">{phase.name}</h3>
                      <span className="text-xs font-semibold tracking-wide text-orange-700 uppercase dark:text-amber-500">
                        {phase.months}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {phase.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <Card className="h-fit border-stone-200 dark:border-stone-800">
              <CardHeader>
                <CardTitle className="text-base">
                  Financial highlights (illustrative)
                </CardTitle>
                <CardDescription>
                  Full five-year model in the workbook's Financials sheets.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-0 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        Metric
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        Year 1
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        Year 3
                      </TableHead>
                      <TableHead className="pr-0 text-right text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                        Year 5
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {FINANCIALS.map((row) => (
                      <TableRow key={row.metric}>
                        <TableCell className="pl-0 font-medium">{row.metric}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {row.y1}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {row.y3}
                        </TableCell>
                        <TableCell className="pr-0 text-right tabular-nums text-muted-foreground">
                          {row.y5}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <div className="mt-16 lg:mt-24">
            <div className="flex flex-col items-center gap-2 text-center">
              <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">
                Inside the workbook
              </h3>
              <p className="text-sm text-muted-foreground">
                Ten sections, thirty-six worksheets, one file.
              </p>
            </div>
            <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
              {WORKBOOK_SECTIONS.map((section) => (
                <li
                  key={section.name}
                  className="flex gap-3 rounded-xl border border-stone-200 bg-card/50 p-4 transition-colors hover:border-orange-300/70 dark:border-stone-800 dark:bg-card/30 dark:hover:border-amber-700/50"
                >
                  <FileSpreadsheet
                    className="mt-0.5 size-4 shrink-0 text-orange-700 dark:text-amber-500"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-1">
                    <span className="text-sm leading-snug font-semibold">{section.name}</span>
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      {section.description}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        {/* Final CTA */}
        <section aria-labelledby="cta-heading" className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-br from-orange-700 via-orange-600 to-amber-600 dark:from-orange-800 dark:via-orange-700 dark:to-amber-600"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, rgba(255, 255, 255, 0.10) 1px, transparent 0)",
              backgroundSize: "22px 22px",
            }}
          />
          <div
            aria-hidden="true"
            className="absolute -top-24 right-0 h-72 w-72 rounded-full bg-amber-300/30 blur-3xl"
          />
          <div className="relative mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-16 text-center sm:px-6 lg:py-24">
            <h2
              id="cta-heading"
              className="text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl"
            >
              Assess the plan. Find what's missing. Then we build.
            </h2>
            <p className="mt-4 text-pretty text-base leading-relaxed text-orange-50/90 sm:text-lg">
              36 worksheets covering Ticketmaster's fee economics and
              contracts, the REA teardown program, African payment rails and
              regulation, the full platform architecture, 5-year financials,
              and the gap analysis you asked for.
            </p>
            <Button
              asChild
              className="mt-8 h-11 bg-white px-6 text-sm font-semibold text-orange-900 hover:bg-amber-50 dark:bg-amber-50 dark:text-orange-950 dark:hover:bg-amber-100"
            >
              <a href={PLAN_HREF} download>
                <Download className="size-4" aria-hidden="true" />
                Download ngoma-business-plan.xlsx
              </a>
            </Button>
          </div>
        </section>
      </main>

      <footer className="mt-auto border-t border-stone-200 bg-stone-100/60 dark:border-stone-800 dark:bg-white/[0.02]">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid gap-10 md:grid-cols-3 md:gap-8">
            <div className="flex flex-col gap-4">
              <a
                href="#overview"
                className={cn("flex items-center gap-3", FOCUS_VISIBLE)}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-orange-700 via-orange-600 to-amber-600 text-white shadow-sm">
                  <Drum className="size-4" aria-hidden="true" />
                </span>
                <span className="flex flex-col leading-none">
                  <span className="text-sm font-black tracking-[0.25em]">NGOMA</span>
                  <span className="mt-1 text-[10px] font-medium tracking-wide text-muted-foreground">
                    Africa's Live Events Operating System
                  </span>
                </span>
              </a>
              <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                A working title for an African live-events operating system.
                Built on the REA teardown methodology.
              </p>
            </div>
            <nav aria-label="Footer resources">
              <h3 className="text-xs font-semibold tracking-[0.15em] text-stone-500 uppercase dark:text-stone-400">
                Resources
              </h3>
              <ul className="mt-4 flex flex-col gap-1">
                <li>
                  <a
                    href={PLAN_HREF}
                    download
                    className={cn(
                      "flex min-h-11 items-center gap-2 text-sm font-medium text-stone-700 transition-colors hover:text-orange-700 dark:text-stone-300 dark:hover:text-amber-500",
                      FOCUS_VISIBLE
                    )}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    Download the plan
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/morluto/rea"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      "flex min-h-11 items-center gap-2 text-sm font-medium text-stone-700 transition-colors hover:text-orange-700 dark:text-stone-300 dark:hover:text-amber-500",
                      FOCUS_VISIBLE
                    )}
                  >
                    <Github className="size-4" aria-hidden="true" />
                    REA on GitHub
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
                <li>
                  <a
                    href="https://investors.livenation.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      "flex min-h-11 items-center gap-2 text-sm font-medium text-stone-700 transition-colors hover:text-orange-700 dark:text-stone-300 dark:hover:text-amber-500",
                      FOCUS_VISIBLE
                    )}
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Live Nation 10-K reference
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
              </ul>
            </nav>
            <div>
              <h3 className="text-xs font-semibold tracking-[0.15em] text-stone-500 uppercase dark:text-stone-400">
                Fine print
              </h3>
              <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                Ticketmaster is a trademark of Live Nation Entertainment, Inc.
                This page is an independent business plan document and is not
                affiliated with, or endorsed by, Live Nation Entertainment. ©
                2026.
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
