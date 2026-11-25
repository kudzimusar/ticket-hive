"use client";

/**
 * R3 HelpView (agent A2) — the Get Started / help hub (E18 pattern): real
 * topics from the live product and ZERO dead links — every action navigates
 * to a real view (discover, passes, resale, account, sell, gift cards, …).
 */
import { ArrowRight, BadgeCheck, Building2, CalendarHeart, CreditCard, HeartHandshake, MapPin, QrCode, ReceiptText, RefreshCcw, Ticket, Users, Wallet } from "lucide-react";
import type { ViewProps, ViewId } from "@/lib/views";

interface Topic {
  icon: React.ReactNode;
  title: string;
  body: string;
  action: { label: string; view: ViewId };
}

const TOPICS: Topic[] = [
  {
    icon: <Ticket className="h-4 w-4" aria-hidden />,
    title: "Buying tickets",
    body: "Browse, pick seats on the interactive map where the house is seated, and see the ALL-IN price (every fee) before you pay. Holds expire automatically — nothing is charged if you don't finish.",
    action: { label: "Discover events", view: "home" },
  },
  {
    icon: <Users className="h-4 w-4" aria-hidden />,
    title: "The queue (waiting room)",
    body: "For hot on-sales you enter a fair lottery queue. Your live position updates in real time; bots are kept out. Nothing to configure — it just appears when a show needs it.",
    action: { label: "Browse what's on sale", view: "home" },
  },
  {
    icon: <QrCode className="h-4 w-4" aria-hidden />,
    title: "Your passes",
    body: "Passes live in My Tickets with a rotating secure code — screenshots go stale. Add them to Apple/Google Wallet, or transfer one to a friend.",
    action: { label: "Open My Tickets", view: "passes" },
  },
  {
    icon: <RefreshCcw className="h-4 w-4" aria-hidden />,
    title: "Fan-to-fan resale",
    body: "Can't make it? List your pass at or below face value. You keep the proceeds minus the resale fee — prices are capped so fans stay protected.",
    action: { label: "Open resale", view: "resale" },
  },
  {
    icon: <HeartHandshake className="h-4 w-4" aria-hidden />,
    title: "Claiming a ticket sent to you",
    body: "Got a claim code over WhatsApp? Open the claim link, paste the code, and the pass lands in your wallet.",
    action: { label: "Go to Discover", view: "home" },
  },
  {
    icon: <CreditCard className="h-4 w-4" aria-hidden />,
    title: "Split the cost with friends",
    body: "Group checkout lets each friend pay their own share of one order before the hold expires — one order, many wallets.",
    action: { label: "Start on an event page", view: "home" },
  },
  {
    icon: <CalendarHeart className="h-4 w-4" aria-hidden />,
    title: "Favorites & alerts",
    body: "Save artists and events to favorites, and set ticket alerts so you hear first when new dates go on sale. Sign in to your fan account to manage them.",
    action: { label: "Sign in / register", view: "account" },
  },
  {
    icon: <MapPin className="h-4 w-4" aria-hidden />,
    title: "Finding shows near you",
    body: "Browse by city (ZW and ZA live now) or by category — every filter runs over live inventory, and empty results say so honestly.",
    action: { label: "Browse all cities", view: "cities" },
  },
  {
    icon: <Wallet className="h-4 w-4" aria-hidden />,
    title: "Paying your way",
    body: "Mobile money to cards: EcoCash & Paynow (ZW), Paystack, Stripe & PayPal (ZA) — every rail in one checkout, offline-tolerant at the gate.",
    action: { label: "See gift cards", view: "giftcards" },
  },
  {
    icon: <Building2 className="h-4 w-4" aria-hidden />,
    title: "Selling tickets for your show",
    body: "Promoters and venues list events with tiered pricing, door lists and same-day settlement — the sell landing explains the flow.",
    action: { label: "Open the sell guide", view: "sell" },
  },
];

const QUICK_LINKS: { label: string; view: ViewId }[] = [
  { label: "All events", view: "search" },
  { label: "Cities directory", view: "cities" },
  { label: "My tickets", view: "passes" },
  { label: "Resale market", view: "resale" },
  { label: "VIP experiences", view: "vip" },
  { label: "Deals", view: "deals" },
  { label: "My account", view: "myaccount" },
];

export function HelpView({ navigate }: ViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">Get started</p>
        <h1 className="mt-1 font-outfit text-2xl sm:text-3xl font-bold text-th-ink">Help &amp; getting started</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-th-muted">
          Everything you need to buy, hold, transfer and sell — Africa's live-entertainment ticketing, all-in priced. Every link below goes somewhere real.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {TOPICS.map((t) => (
          <div key={t.title} className="flex flex-col rounded-2xl border border-th-line bg-th-surface p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-th-line bg-th-sunken text-th-soft">{t.icon}</span>
              <h2 className="text-sm font-semibold text-th-ink">{t.title}</h2>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-th-muted">{t.body}</p>
            <button
              onClick={() => navigate(t.action.view)}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 self-start text-xs font-semibold text-th-gold-text hover:underline"
            >
              {t.action.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        ))}
      </div>

      <section aria-label="Quick links" className="rounded-2xl border border-th-line bg-th-sunken p-5">
        <h2 className="text-sm font-semibold text-th-ink">Popular destinations</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK_LINKS.map((l) => (
            <button
              key={l.label}
              onClick={() => navigate(l.view)}
              className="inline-flex min-h-11 items-center rounded-full border border-th-line bg-th-surface px-4 text-xs font-semibold text-th-muted transition-colors hover:text-th-ink"
            >
              {l.label}
            </button>
          ))}
        </div>
      </section>

      <div className="rounded-2xl border border-th-line bg-th-surface p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-th-ink">
          <BadgeCheck className="h-4 w-4 text-th-ok" aria-hidden /> Still stuck?
        </h2>
        <p className="mt-1.5 text-xs text-th-muted">
          Tap the Feedback button in the bottom-right corner — messages reach the team directly and are answered. No ticket queues about ticket queues.
        </p>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-th-faint">
          <ReceiptText className="h-3.5 w-3.5" aria-hidden /> All-in pricing applies on every surface — the number you see is the number you pay.
        </p>
      </div>
    </div>
  );
}
