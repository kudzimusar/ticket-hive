"use client";

/**
 * TicketHive app shell — the client interactive layer over the SSR data
 * (S2). Event pages are URL-driven (`/?event=<slug>`) so the server
 * component in page.tsx renders them server-side; tabs, checkout and the
 * consoles stay client-side. One route: everything the founder approved.
 * v3 (P2-S0): the rich footer (TM benchmark, real links only) + the
 * floating fan-feedback widget (first-party store).
 * P2-S1 (2026-11-23): the Channels tab (WhatsApp + USSD conversational
 * ordering on the one order state machine, view 32) + `/?claim=<code>`
 * deep links from conversational pass delivery.
 * P2-S7 (2026-11-24): promo codes at checkout (floor row 54) + split-pay
 * group checkout (floor row 23) — the lead's board on Discover, and
 * `/?group=<order>&share=<id>&t=<token>` deep links a payer straight to
 * their share (the claim link IS the access).
 * V6 web-first lane (Step 3 of 4, 2026-11-24): `/?claim=<code>` now opens
 * the branded fan wallet LANDING (paste-tolerant entry + live rotating
 * cards) instead of dropping on the channels console — floor rows 30 + 32
 * served web-first; the store build stays behind the founder's D-V6 GO.
 * Amendments 01 + 02 (2026-11-23, founder sign-off pending): the Clients
 * tab (corporate client accounts + NET-terms invoice orders — view 50 row
 * 10's "corporate group invoicing" candidate, named as a surface) and the
 * APIs tab (partner keys + published quotas, outbound signed webhooks, the
 * MCP agent surface, the public status page — view 27's developer-portal
 * parity row, executable). platform/ops/blueprint-amendments/.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hexagon, Building2, Megaphone, Menu, MessageCircle, QrCode, Repeat, ScanLine, Search, Webhook } from "lucide-react";

import { TicketHiveLogo } from "@/components/brand/logo";
import { PwaRegister } from "@/components/pwa-register";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Checkout, Confirmation, EventScreen } from "@/components/fan/fan-journey";
import { GroupCheckout, SharePayment } from "@/components/fan/group-checkout";
import { HomePage } from "@/components/fan/home-page";
import { PassesView } from "@/components/fan/passes-view";
import { ClaimLanding } from "@/components/fan/claim-landing";
import { FeedbackWidget } from "@/components/fan/feedback-widget";
import { GateConsole } from "@/components/ops/gate-console";
import { TrackAConsole } from "@/components/ops/track-a-console";
import { PromoterConsole } from "@/components/promoter/promoter-console";
import { ChannelsConsole } from "@/components/channels/channels-console";
import { ResaleMarket } from "@/components/resale/resale-market";
import { ClientsConsole } from "@/components/clients/clients-console";
import { ApiConsole } from "@/components/apis/api-console";
import type { EventDetail, EventSummary, OrderView, PriceQuote, Tier } from "@/lib/engine";

type Tab = "discover" | "passes" | "channels" | "resale" | "gate" | "promoter" | "clients" | "apis" | "console";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "discover", label: "Discover", icon: <Search className="h-4 w-4" aria-hidden /> },
  { id: "passes", label: "My passes", icon: <QrCode className="h-4 w-4" aria-hidden /> },
  { id: "channels", label: "Channels", icon: <MessageCircle className="h-4 w-4" aria-hidden /> },
  { id: "resale", label: "Resale", icon: <Repeat className="h-4 w-4" aria-hidden /> },
  { id: "gate", label: "Gate ops", icon: <ScanLine className="h-4 w-4" aria-hidden /> },
  { id: "promoter", label: "Promoter", icon: <Megaphone className="h-4 w-4" aria-hidden /> },
  { id: "clients", label: "Clients", icon: <Building2 className="h-4 w-4" aria-hidden /> },
  { id: "apis", label: "APIs", icon: <Webhook className="h-4 w-4" aria-hidden /> },
  { id: "console", label: "Track A console", icon: <Hexagon className="h-4 w-4" aria-hidden /> },
];

/** ops evidence ticker (R7) — corporate-quiet status strip: neutral sunken
 * surface, muted mono text, one semantic status dot (th-ok, never gold).
 * Content is the phase log verbatim; the title attribute carries the full
 * record for hover/focus reading. Rendered above the fold on Discover. */
function PhaseRibbon() {
  return (
    <div className="relative flex items-center gap-2.5 rounded-full border border-th-line bg-th-sunken px-3.5 py-2 min-w-0 overflow-hidden">
      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-th-ok" aria-hidden />
      <p
        className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-th-muted"
        title="Phase 2 — the dead-interface regression repaired at the root (engine bootstrap order + fresh-boot seed fixed, RBAC cast re-landed, 113-event catalog) · corporate light theme live: cool-neutral tokens, gold discipline, AA contrast, System/Light/Dark · responsive fixed at every width · drill battery 17/17 green, vault re-filed 2026-11-25 · amendments 01+02 live 2026-11-23: partner API program (keys · outbound webhooks · MCP · status page) + corporate client administration (NET-terms invoice orders) — founder sign-off pending · V6 web-first claim lane live 2026-11-24 (Step 3 of 4: paste-tolerant claim + the /?claim wallet landing) · next: Step 4 W4 artifact machinery · V6 store build on founder GO · pull-forward rule in force"
      >
        Phase 2 — interface restored at the root (engine bootstrap + fresh-boot seed fixed, 113 events live) · corporate light theme: cool-neutral system, gold discipline, AA contrast · responsive at every width · battery 17/17 green (vault re-filed) · amendments 01+02 live: API program + MCP + corporate clients (founder sign-off pending) · V6 web-first claim lane live (Step 3 of 4) · next: Step 4 W4 artifact machinery · pull-forward rule in force
      </p>
      {/* soft fade instead of a hard mid-word truncation cut (VLM audit
          2026-11-25: "CORPOR…" read as a rendering bug) */}
      <div className="pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-th-sunken to-transparent" aria-hidden />
    </div>
  );
}

export function AppShell({
  initialEvents,
  initialEvent,
  initialPreview,
  eventSlug,
  initialClaimCode,
  initialShareLink,
}: {
  initialEvents: EventSummary[] | null;
  initialEvent: EventDetail | null;
  initialPreview: PriceQuote | null;
  eventSlug: string | null;
  initialClaimCode?: string | null;
  /** P2-S7 (floor row 23): `/?group=…&share=…&t=…` — a payer's claim link. */
  initialShareLink?: { orderId: string; shareId: string; token: string } | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("discover");
  const [passesKey, setPassesKey] = useState(0);
  /** V6 web-first lane (Step 3): `/?claim=<code>` opens the fan wallet
   * landing as the main surface; the channels console keeps the ops/driver
   * view with its own paste-tolerant claim widget. */
  const [claimOpen, setClaimOpen] = useState(!!initialClaimCode && !initialShareLink);
  /** mobile navigation sheet (open state) — the header nav collapses into it
   * below lg so every destination keeps a 44px tap target */
  const [navOpen, setNavOpen] = useState(false);
  // stable identity — Checkout's queue-polling effect depends on this callback;
  // an unstable inline arrow tears the effect down mid-admission-handoff
  // (found live in the S3 browser demo, 2026-11-21)
  const handleOrderUpdated = useCallback(() => setPassesKey((k) => k + 1), []);
  const [checkout, setCheckout] = useState<{ event: EventDetail; tier: Tier; qty: number; promoCode?: string; seatIds?: string[] } | null>(null);
  const [groupCheckout, setGroupCheckout] = useState<{ event: EventDetail; tier: Tier; qty: number; promoCode?: string } | null>(null);
  const [shareLink, setShareLink] = useState(initialShareLink ?? null);
  const [confirmation, setConfirmation] = useState<OrderView | null>(null);

  /** footer tab navigation (v3): real in-app destinations, no dead links.
   * Any navigation away closes the claim landing (the fan surfaced it from a
   * link; the header nav is an explicit exit — found in the Step 3 browser
   * pass: a nav click under the landing looked dead). */
  const goTab = useCallback(
    (next: Tab) => {
      setClaimOpen(false);
      setTab(next);
      if (next === "discover") {
        setCheckout(null);
        setConfirmation(null);
        router.push("/");
      }
      if (next === "passes") setPassesKey((k) => k + 1);
      window.scrollTo({ top: 0 });
    },
    [router],
  );

  /** shared tab selection for the header nav and the mobile sheet — the
   * exact logic of the former inline nav handlers, kept 1:1 through the
   * responsive restyle so no destination changes behavior */
  const selectTab = useCallback(
    (next: Tab) => {
      setClaimOpen(false);
      setTab(next);
      if (next === "discover") {
        setCheckout(null);
        setConfirmation(null);
        if (eventSlug) router.push("/");
      }
      if (next === "passes") setPassesKey((k) => k + 1);
    },
    [eventSlug, router],
  );

  /** URL is the source of truth for the event page (SSR navigation). */
  const openEvent = useCallback(
    (slug: string) => {
      setTab("discover");
      setCheckout(null);
      setConfirmation(null);
      router.push(`/?event=${encodeURIComponent(slug)}`);
      window.scrollTo({ top: 0 });
    },
    [router],
  );

  const goDiscover = useCallback(() => {
    setCheckout(null);
    setConfirmation(null);
    router.push("/");
  }, [router]);

  const startCheckout = useCallback((event: EventDetail, tier: Tier, qty: number, promoCode?: string, seatIds?: string[]) => {
    // v2.7 (floor row 8): the fan's explicit seat picks ride the order
    setCheckout({ event, tier, qty, promoCode, seatIds });
  }, []);

  /** P2-S7 (floor row 23): the lead opens the group flow (split the payment). */
  const startGroupCheckout = useCallback((event: EventDetail, tier: Tier, qty: number, promoCode?: string) => {
    setGroupCheckout({ event, tier, qty, promoCode });
    window.scrollTo({ top: 0 });
  }, []);

  const exitShareLink = useCallback(() => {
    setShareLink(null);
    router.replace("/");
  }, [router]);

  const openPasses = useCallback(() => {
    setPassesKey((k) => k + 1);
    setTab("passes");
    window.scrollTo({ top: 0 });
  }, []);

  // a `/?claim=<code>` deep link opens the fan wallet landing (V6 web-first
  // lane, Step 3); a `/?group=…&share=…&t=…` deep link lands on the payer's
  // share surface — clean the URL once consumed so refreshes don't pin the view
  useEffect(() => {
    if (((initialClaimCode && window.location.search.includes("claim=")) || (initialShareLink && window.location.search.includes("share=")))) {
      router.replace("/");
    }
  }, []);

  const onEventPage = tab === "discover" && !!eventSlug && !checkout && !confirmation && !groupCheckout;

  /* the home view owns its own width (full-bleed hero band + centered
   * content column) — no wrapper container, so the hero never needs the
   * fragile negative-margin viewport escape (founder screenshot 2026-11-23) */
  const isHomeView =
    tab === "discover" && !checkout && !confirmation && !onEventPage && !groupCheckout && !shareLink && !claimOpen;

  return (
    <div className="overflow-x-clip min-h-screen flex flex-col bg-th-bg text-th-ink">
      <PwaRegister />

      {/* header — translucent chrome in both themes, sticky */}
      <header className="sticky top-0 z-40 border-b border-th-line bg-th-chrome backdrop-blur supports-[backdrop-filter]:bg-th-chrome-soft">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-2 sm:gap-3">
            <button
              onClick={goDiscover}
              className="shrink-0 flex min-h-11 min-w-11 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              aria-label="TicketHive home"
            >
              <TicketHiveLogo variant="auto" />
            </button>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
              {/* labeled nav at lg+; below lg the seven destinations move into
                  the mobile sheet so every tap target is 44px, not the old
                  cramped icon row */}
              <nav aria-label="Primary" className="hidden lg:flex items-center gap-1 overflow-x-auto thin-scrollbar">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => selectTab(t.id)}
                    aria-current={tab === t.id ? "page" : undefined}
                    aria-label={t.label}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 sm:px-3 py-2 text-sm transition-colors ${
                      tab === t.id
                        ? "bg-th-pill text-th-ink font-semibold"
                        : "text-th-soft hover:text-th-ink hover:bg-th-surface"
                    }`}
                  >
                    {t.icon}
                    <span className="hidden lg:inline">{t.label}</span>
                    <span className="sr-only lg:hidden">{t.label}</span>
                  </button>
                ))}
              </nav>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {/* theme control: 44px touch area, inset from the viewport
                    edge by the hamburger beside it */}
                <div className="flex items-center [&>button]:h-11 [&>button]:w-11">
                  <ThemeToggle />
                </div>
                {/* mobile navigation sheet */}
                <Sheet open={navOpen} onOpenChange={setNavOpen}>
                  <SheetTrigger asChild>
                    <button
                      className="lg:hidden flex h-11 w-11 items-center justify-center rounded-full text-th-soft transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                      aria-label="Open navigation menu"
                      aria-expanded={navOpen}
                      aria-haspopup="dialog"
                    >
                      <Menu className="h-5 w-5" aria-hidden />
                    </button>
                  </SheetTrigger>
                  <SheetContent side="right" className="border-th-line bg-th-surface w-[85vw] sm:max-w-xs">
                    <SheetHeader className="border-b border-th-line pb-3">
                      <SheetTitle className="text-base font-semibold text-th-ink">Browse TicketHive</SheetTitle>
                      <SheetDescription className="sr-only">Primary navigation and platform destinations</SheetDescription>
                    </SheetHeader>
                    <nav aria-label="Primary mobile" className="flex flex-col gap-1 p-3">
                      {TABS.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => {
                            selectTab(t.id);
                            setNavOpen(false);
                          }}
                          aria-current={tab === t.id ? "page" : undefined}
                          className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
                            tab === t.id
                              ? "bg-th-pill text-th-ink font-semibold"
                              : "text-th-soft hover:bg-th-sunken hover:text-th-ink"
                          }`}
                        >
                          <span
                            aria-hidden
                            className={`flex h-5 w-5 items-center justify-center ${
                              tab === t.id ? "text-th-ink" : "text-th-faint"
                            }`}
                          >
                            {t.icon}
                          </span>
                          <span>{t.label}</span>
                        </button>
                      ))}
                    </nav>
                  </SheetContent>
                </Sheet>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* main — the home view owns its full-bleed layout: the hero band is
   * a real full-width block (no viewport-margin trick), the content column
   * centers inside it; every other view keeps the max-w-6xl column */}
      <main className={`flex-1 w-full ${isHomeView ? "py-0" : "mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8"}`}>
        {isHomeView ? (
          <HomePage
            onOpenEvent={openEvent}
            initialEvents={initialEvents}
            phaseRibbon={<PhaseRibbon />}
          />
        ) : (
        <div>
        {/* V6 web-first lane (Step 3 of 4): the fan wallet landing takes over
         * the content area — branded, paste-tolerant, phone-bound */}
        {claimOpen ? (
          <ClaimLanding
            initialCode={initialClaimCode ?? ""}
            onViewPasses={() => {
              setClaimOpen(false);
              openPasses();
            }}
            onExit={() => {
              setClaimOpen(false);
              goDiscover();
            }}
          />
        ) : (
        <>
        {tab === "discover" && checkout && (
          <Checkout
            event={checkout.event}
            tier={checkout.tier}
            initialQty={checkout.qty}
            promoCode={checkout.promoCode}
            seatIds={checkout.seatIds}
            onDone={(order) => {
              setConfirmation(order);
              setCheckout(null);
            }}
            onCancel={goDiscover}
            onOrderUpdated={handleOrderUpdated}
          />
        )}

        {/* P2-S7 (floor row 23): the group lead's board */}
        {tab === "discover" && !checkout && groupCheckout && (
          <GroupCheckout
            event={groupCheckout.event}
            tier={groupCheckout.tier}
            initialQty={groupCheckout.qty}
            promoCode={groupCheckout.promoCode ?? ""}
            onViewPasses={openPasses}
            onCancel={goDiscover}
          />
        )}

        {/* P2-S7 (floor row 23): a payer's share — the claim link IS the access */}
        {shareLink && (
          <SharePayment
            shareId={shareLink.shareId}
            claimToken={shareLink.token}
            onViewPasses={openPasses}
            onExit={exitShareLink}
          />
        )}

        {tab === "discover" && !checkout && confirmation && (
          <Confirmation order={confirmation} onViewPasses={openPasses} />
        )}

        {tab === "discover" && !checkout && !confirmation && onEventPage && (
          <EventScreen
            slug={eventSlug}
            initialEvent={initialEvent}
            initialPreview={initialPreview}
            onBack={goDiscover}
            onStartCheckout={startCheckout}
            onStartGroupCheckout={startGroupCheckout}
          />
        )}

        {tab === "discover" && !checkout && !confirmation && !onEventPage && !groupCheckout && (
          <HomePage
            onOpenEvent={openEvent}
            initialEvents={initialEvents}
            phaseRibbon={<PhaseRibbon />}
          />
        )}

        {tab === "passes" && <PassesView refreshKey={passesKey} />}
        {tab === "channels" && <ChannelsConsole initialClaimCode={initialClaimCode} onViewPasses={openPasses} />}
        {tab === "resale" && <ResaleMarket onViewPasses={openPasses} />}
        {tab === "gate" && <GateConsole />}
        {tab === "promoter" && <PromoterConsole onOpenEvent={openEvent} />}
        {tab === "clients" && <ClientsConsole />}
        {tab === "apis" && <ApiConsole />}
        {tab === "console" && <TrackAConsole />}
        </>
        )}
        </div>
        )}
      </main>

      {/* floating fan feedback (TM benchmark, ours: first-party + persisted) */}
      <FeedbackWidget />

      {/* footer v3 — sticky to bottom on short pages, pushed naturally on long ones.
   * Every link is REAL: in-app tabs, live cities (set via Discover), or the
 * filed blueprint documents — zero dead links, zero fake socials (R7). */}
      <footer className="mt-auto border-t border-th-line bg-th-deep pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            {/* platform — 44px tap rows, quiet link styling (no gold) */}
            <nav aria-label="Platform">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint mb-1">Platform</p>
              <ul className="text-xs">
                <li><button onClick={() => goTab("discover")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Discover events</button></li>
                <li><button onClick={() => goTab("passes")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">My passes</button></li>
                <li><button onClick={() => goTab("channels")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">WhatsApp + USSD channels</button></li>
                <li><button onClick={() => goTab("resale")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Resale marketplace</button></li>
                <li><button onClick={() => goTab("promoter")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Promoter console</button></li>
                <li><button onClick={() => goTab("gate")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Gate operations</button></li>
                <li><button onClick={() => goTab("clients")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Corporate clients</button></li>
                <li><button onClick={() => goTab("apis")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">API &amp; partners</button></li>
                <li><button onClick={() => goTab("console")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Track A console</button></li>
              </ul>
            </nav>
            {/* markets */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint mb-2.5">Markets</p>
              <ul className="space-y-1.5 text-xs text-th-muted">
                <li>Zimbabwe — Harare · Bulawayo <span className="text-th-ok font-semibold">live</span></li>
                <li>South Africa — Joburg · Cape Town <span className="text-th-ok font-semibold">live</span></li>
                <li>Kenya — Nairobi <span className="text-th-ok font-semibold">live</span> (M-Pesa)</li>
                <li>Nigeria — Lagos · Abuja <span className="text-th-ok font-semibold">live</span> (Flutterwave · Paystack)</li>
                <li>Ghana — Accra <span className="text-th-ok font-semibold">live</span> (MoMo)</li>
                <li>Fan-to-fan resale, capped at face <span className="text-th-ok font-semibold">live</span> (P2-S2)</li>
                <li>Promo codes + split-pay groups <span className="text-th-ok font-semibold">live</span> (P2-S7)</li>
              </ul>
            </div>
            {/* trust */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint mb-2.5">Trust & principles</p>
              <ul className="space-y-1.5 text-xs text-th-muted">
                <li>All-in pricing, itemized pre-checkout</li>
                <li>Rotating passes — screenshots go stale</li>
                <li>Offline-tolerant gates</li>
                <li>Client money safeguarded, daily recon</li>
                <li>POPIA posture · PCI SAQ-A by architecture</li>
              </ul>
            </div>
            {/* documents */}
            <nav aria-label="Documents">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint mb-2.5">Documents</p>
              <ul className="text-xs">
                <li><a href="/blueprint/tickethive-venture-blueprint.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Venture blueprint (51 views)</a></li>
                <li><a href="/blueprint/tickethive-phase1-master-plan.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Phase 1 plan (24 views)</a></li>
                <li><a href="/blueprint/tickethive-phase0-master-plan.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Phase 0 plan (25 views)</a></li>
                <li className="text-th-ghost font-mono text-[10px] pt-2">Evidence: /api/ops/evidence</li>
              </ul>
            </nav>
          </div>

          <div className="mt-7 pt-4 border-t border-th-line flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-th-faint text-center sm:text-left">
              <span className="text-th-gold font-semibold">TicketHive</span> — Phase 1 CLOSED Nov 22, 2026 (4/4 exit criteria, 311 days early) · Phase 2 OPEN · Rule R3: SQLite projects, PostgreSQL rules.
            </p>
            <p className="font-mono text-[10px] text-th-ghost">ZW · ZA · KE · NG · GH live — resale live</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
