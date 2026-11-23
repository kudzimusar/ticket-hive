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
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hexagon, Megaphone, MessageCircle, QrCode, Repeat, ScanLine, Search, Sparkles } from "lucide-react";

import { TicketHiveLogo } from "@/components/brand/logo";
import { PwaRegister } from "@/components/pwa-register";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Checkout, Confirmation, EventScreen } from "@/components/fan/fan-journey";
import { GroupCheckout, SharePayment } from "@/components/fan/group-checkout";
import { HomePage } from "@/components/fan/home-page";
import { PassesView } from "@/components/fan/passes-view";
import { FeedbackWidget } from "@/components/fan/feedback-widget";
import { GateConsole } from "@/components/ops/gate-console";
import { TrackAConsole } from "@/components/ops/track-a-console";
import { PromoterConsole } from "@/components/promoter/promoter-console";
import { ChannelsConsole } from "@/components/channels/channels-console";
import { ResaleMarket } from "@/components/resale/resale-market";
import type { EventDetail, EventSummary, OrderView, PriceQuote, Tier } from "@/lib/engine";

type Tab = "discover" | "passes" | "channels" | "resale" | "gate" | "promoter" | "console";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "discover", label: "Discover", icon: <Search className="h-4 w-4" aria-hidden /> },
  { id: "passes", label: "My passes", icon: <QrCode className="h-4 w-4" aria-hidden /> },
  { id: "channels", label: "Channels", icon: <MessageCircle className="h-4 w-4" aria-hidden /> },
  { id: "resale", label: "Resale", icon: <Repeat className="h-4 w-4" aria-hidden /> },
  { id: "gate", label: "Gate ops", icon: <ScanLine className="h-4 w-4" aria-hidden /> },
  { id: "promoter", label: "Promoter", icon: <Megaphone className="h-4 w-4" aria-hidden /> },
  { id: "console", label: "Track A console", icon: <Hexagon className="h-4 w-4" aria-hidden /> },
];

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
  const [tab, setTab] = useState<Tab>(initialShareLink ? "discover" : initialClaimCode ? "channels" : "discover");
  const [passesKey, setPassesKey] = useState(0);
  // stable identity — Checkout's queue-polling effect depends on this callback;
  // an unstable inline arrow tears the effect down mid-admission-handoff
  // (found live in the S3 browser demo, 2026-11-21)
  const handleOrderUpdated = useCallback(() => setPassesKey((k) => k + 1), []);
  const [checkout, setCheckout] = useState<{ event: EventDetail; tier: Tier; qty: number; promoCode?: string } | null>(null);
  const [groupCheckout, setGroupCheckout] = useState<{ event: EventDetail; tier: Tier; qty: number; promoCode?: string } | null>(null);
  const [shareLink, setShareLink] = useState(initialShareLink ?? null);
  const [confirmation, setConfirmation] = useState<OrderView | null>(null);

  /** footer tab navigation (v3): real in-app destinations, no dead links */
  const goTab = useCallback(
    (next: Tab) => {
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

  const startCheckout = useCallback((event: EventDetail, tier: Tier, qty: number, promoCode?: string) => {
    setCheckout({ event, tier, qty, promoCode });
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

  // a `/?claim=<code>` deep link lands on the channels tab with the code
  // prefilled (conversational pass delivery sends this link shape); a
  // `/?group=…&share=…&t=…` deep link lands on the payer's share surface —
  // clean the URL once consumed so refreshes don't pin the view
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
    tab === "discover" && !checkout && !confirmation && !onEventPage && !groupCheckout && !shareLink;

  return (
    <div className="overflow-x-clip min-h-screen flex flex-col bg-th-bg text-th-ink">
      <PwaRegister />

      {/* header — translucent chrome in both themes, sticky */}
      <header className="sticky top-0 z-40 border-b border-th-line bg-th-chrome backdrop-blur supports-[backdrop-filter]:bg-th-chrome-soft">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-3">
            <button
              onClick={goDiscover}
              className="shrink-0 flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill rounded-lg"
              aria-label="TicketHive home"
            >
              <TicketHiveLogo variant="auto" />
            </button>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
              {/* icon-only below lg so all seven destinations stay visible
                  in a minimized window; labels return at lg+ */}
              <nav aria-label="Primary" className="flex items-center gap-1 overflow-x-auto thin-scrollbar">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setTab(t.id);
                      if (t.id === "discover") {
                        setCheckout(null);
                        setConfirmation(null);
                        if (eventSlug) router.push("/");
                      }
                      if (t.id === "passes") setPassesKey((k) => k + 1);
                    }}
                    aria-current={tab === t.id ? "page" : undefined}
                    aria-label={t.label}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 sm:px-3 py-2 text-sm transition-colors ${
                      tab === t.id
                        ? "bg-th-gold-fill text-th-on-gold font-semibold"
                        : "text-th-soft hover:text-th-ink hover:bg-th-surface"
                    }`}
                  >
                    {t.icon}
                    <span className="hidden lg:inline">{t.label}</span>
                    <span className="sr-only lg:hidden">{t.label}</span>
                  </button>
                ))}
              </nav>
              <ThemeToggle />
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
            phaseRibbon={
              <div className="th-photo flex items-start gap-2">
                <Sparkles className="h-4 w-4 text-th-gold mt-0.5 shrink-0" aria-hidden />
                <p
                  className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono truncate"
                  title="Phase 2 — promo codes + split-pay group checkout live (drills P2C1 + P2G1 pass, battery 17/17 green) · resale + five markets live · corporate interface hardened: responsive at every width, System/Light/Dark themes, deployment regression fixed (same-origin engine proxy + stale-cache purge + repo deployable again) · next: the V6/P2-S6 native-app decision window · pull-forward rule in force"
                >
                  Phase 2 — promo codes + split-pay group checkout LIVE (drills P2C1 + P2G1 PASS, battery 17/17 green) · resale + five markets LIVE · corporate interface hardened: responsive + themes + deploy fix (same-origin engine proxy) · next: the V6/P2-S6 native-app decision window · pull-forward rule in force
                </p>
              </div>
            }
          />
        ) : (
        <div>
        {tab === "discover" && checkout && (
          <Checkout
            event={checkout.event}
            tier={checkout.tier}
            initialQty={checkout.qty}
            promoCode={checkout.promoCode}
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
            phaseRibbon={
              <div className="th-photo flex items-start gap-2">
                <Sparkles className="h-4 w-4 text-th-gold mt-0.5 shrink-0" aria-hidden />
                <p
                  className="text-[11px] uppercase tracking-[0.18em] text-th-eyebrow font-mono truncate"
                  title="Phase 2 — promo codes + split-pay group checkout live (drills P2C1 + P2G1 pass, battery 17/17 green) · resale + five markets live · corporate interface hardened: responsive at every width, System/Light/Dark themes, deployment regression fixed (same-origin engine proxy + stale-cache purge + repo deployable again) · next: the V6/P2-S6 native-app decision window · pull-forward rule in force"
                >
                  Phase 2 — promo codes + split-pay group checkout LIVE (drills P2C1 + P2G1 PASS, battery 17/17 green) · resale + five markets LIVE · corporate interface hardened: responsive + themes + deploy fix (same-origin engine proxy) · next: the V6/P2-S6 native-app decision window · pull-forward rule in force
                </p>
              </div>
            }
          />
        )}

        {tab === "passes" && <PassesView refreshKey={passesKey} />}
        {tab === "channels" && <ChannelsConsole initialClaimCode={initialClaimCode} onViewPasses={openPasses} />}
        {tab === "resale" && <ResaleMarket onViewPasses={openPasses} />}
        {tab === "gate" && <GateConsole />}
        {tab === "promoter" && <PromoterConsole onOpenEvent={openEvent} />}
        {tab === "console" && <TrackAConsole />}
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
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {/* platform */}
            <nav aria-label="Platform">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow mb-2.5">Platform</p>
              <ul className="space-y-1.5 text-xs">
                <li><button onClick={() => goTab("discover")} className="text-th-muted hover:text-th-gold transition-colors">Discover events</button></li>
                <li><button onClick={() => goTab("passes")} className="text-th-muted hover:text-th-gold transition-colors">My passes</button></li>
                <li><button onClick={() => goTab("channels")} className="text-th-muted hover:text-th-gold transition-colors">WhatsApp + USSD channels</button></li>
                <li><button onClick={() => goTab("resale")} className="text-th-muted hover:text-th-gold transition-colors">Resale marketplace</button></li>
                <li><button onClick={() => goTab("promoter")} className="text-th-muted hover:text-th-gold transition-colors">Promoter console</button></li>
                <li><button onClick={() => goTab("gate")} className="text-th-muted hover:text-th-gold transition-colors">Gate operations</button></li>
                <li><button onClick={() => goTab("console")} className="text-th-muted hover:text-th-gold transition-colors">Track A console</button></li>
              </ul>
            </nav>
            {/* markets */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow mb-2.5">Markets</p>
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
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow mb-2.5">Trust & principles</p>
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
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow mb-2.5">Documents</p>
              <ul className="space-y-1.5 text-xs">
                <li><a href="/blueprint/tickethive-venture-blueprint.html" target="_blank" rel="noreferrer" className="text-th-muted hover:text-th-gold transition-colors">Venture blueprint (51 views)</a></li>
                <li><a href="/blueprint/tickethive-phase1-master-plan.html" target="_blank" rel="noreferrer" className="text-th-muted hover:text-th-gold transition-colors">Phase 1 plan (24 views)</a></li>
                <li><a href="/blueprint/tickethive-phase0-master-plan.html" target="_blank" rel="noreferrer" className="text-th-muted hover:text-th-gold transition-colors">Phase 0 plan (25 views)</a></li>
                <li className="text-th-ghost font-mono text-[10px]">Evidence: /api/ops/evidence</li>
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
