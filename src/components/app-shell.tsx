"use client";

/**
 * TicketHive app shell — the client interactive layer over the SSR data
 * (S2). Event pages are URL-driven (`/?event=<slug>`) so the server
 * component in page.tsx renders them server-side; tabs, checkout and the
 * consoles stay client-side. One route: everything the founder approved.
 */

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Hexagon, Megaphone, QrCode, ScanLine, Search, Sparkles } from "lucide-react";

import { TicketHiveLogo } from "@/components/brand/logo";
import { PwaRegister } from "@/components/pwa-register";
import { Checkout, Confirmation, Discover, EventScreen } from "@/components/fan/fan-journey";
import { PassesView } from "@/components/fan/passes-view";
import { GateConsole } from "@/components/ops/gate-console";
import { TrackAConsole } from "@/components/ops/track-a-console";
import { PromoterConsole } from "@/components/promoter/promoter-console";
import type { EventDetail, EventSummary, OrderView, PriceQuote, Tier } from "@/lib/engine";

type Tab = "discover" | "passes" | "gate" | "promoter" | "console";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "discover", label: "Discover", icon: <Search className="h-4 w-4" aria-hidden /> },
  { id: "passes", label: "My passes", icon: <QrCode className="h-4 w-4" aria-hidden /> },
  { id: "gate", label: "Gate ops", icon: <ScanLine className="h-4 w-4" aria-hidden /> },
  { id: "promoter", label: "Promoter", icon: <Megaphone className="h-4 w-4" aria-hidden /> },
  { id: "console", label: "Track A console", icon: <Hexagon className="h-4 w-4" aria-hidden /> },
];

export function AppShell({
  initialEvents,
  initialEvent,
  initialPreview,
  eventSlug,
}: {
  initialEvents: EventSummary[] | null;
  initialEvent: EventDetail | null;
  initialPreview: PriceQuote | null;
  eventSlug: string | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("discover");
  const [passesKey, setPassesKey] = useState(0);
  // stable identity — Checkout's queue-polling effect depends on this callback;
  // an unstable inline arrow tears the effect down mid-admission-handoff
  // (found live in the S3 browser demo, 2026-11-21)
  const handleOrderUpdated = useCallback(() => setPassesKey((k) => k + 1), []);
  const [checkout, setCheckout] = useState<{ event: EventDetail; tier: Tier; qty: number } | null>(null);
  const [confirmation, setConfirmation] = useState<OrderView | null>(null);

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

  const startCheckout = useCallback((event: EventDetail, tier: Tier, qty: number) => {
    setCheckout({ event, tier, qty });
  }, []);

  const openPasses = useCallback(() => {
    setPassesKey((k) => k + 1);
    setTab("passes");
    window.scrollTo({ top: 0 });
  }, []);

  const onEventPage = tab === "discover" && !!eventSlug && !checkout && !confirmation;

  return (
    <div className="min-h-screen flex flex-col bg-[#221A12] text-[#FAF5EC]">
      <PwaRegister />

      {/* header */}
      <header className="sticky top-0 z-40 border-b border-[#3A2E1E] bg-[#221A12]/95 backdrop-blur supports-[backdrop-filter]:bg-[#221A12]/85">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-3">
            <button
              onClick={goDiscover}
              className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6C453] rounded-lg"
              aria-label="TicketHive home"
            >
              <TicketHiveLogo variant="dark" />
            </button>
            <nav aria-label="Primary" className="flex items-center gap-1 overflow-x-auto">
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
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm transition-colors ${
                    tab === t.id
                      ? "bg-[#F6C453] text-[#221A12] font-semibold"
                      : "text-[#C9B896] hover:text-[#FAF5EC] hover:bg-[#2A2117]"
                  }`}
                >
                  {t.icon}
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      </header>

      {/* main */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-8">
        {tab === "discover" && checkout && (
          <Checkout
            event={checkout.event}
            tier={checkout.tier}
            initialQty={checkout.qty}
            onDone={(order) => {
              setConfirmation(order);
              setCheckout(null);
            }}
            onCancel={goDiscover}
            onOrderUpdated={handleOrderUpdated}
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
          />
        )}

        {tab === "discover" && !checkout && !confirmation && !onEventPage && (
          <>
            <section className="mb-7">
              <div className="flex items-start gap-2 mb-2">
                <Sparkles className="h-4 w-4 text-[#F6C453] mt-1 shrink-0" aria-hidden />
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#C9A96A] font-mono">
                  Phase 1 long run — S1–S8 cleared · the MVP CUT evidence complete (owner sign-offs pending) · Zimbabwe + South Africa, 2027
                </p>
              </div>
              <h1 className="font-outfit text-3xl sm:text-4xl font-bold leading-tight">
                Where Africa gathers.
                <span className="text-[#F6C453]"> All-in, from the first tap.</span>
              </h1>
              <p className="mt-2 text-[#A89878] max-w-2xl text-sm sm:text-base">
                Discovery to rotating pass in one honest flow: itemized all-in pricing, server-authoritative
                holds, mobile money to cards, and offline-tolerant gates. The global standard for ticketing,
                re-expressed for African realities.
              </p>
            </section>
            <Discover onOpenEvent={openEvent} initialEvents={initialEvents} />
          </>
        )}

        {tab === "passes" && <PassesView refreshKey={passesKey} />}
        {tab === "gate" && <GateConsole />}
        {tab === "promoter" && <PromoterConsole onOpenEvent={openEvent} />}
        {tab === "console" && <TrackAConsole />}
      </main>

      {/* footer — sticky to bottom on short pages, pushed naturally on long ones */}
      <footer className="mt-auto border-t border-[#3A2E1E] bg-[#1A140D] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-[#8A7A5C]">
            <span className="text-[#F6C453] font-semibold">TicketHive</span> — Phase 1 long run (opened Nov 21,
            founder directive) · sprints S1–S8 · Rule R3: SQLite projects, PostgreSQL rules.
          </p>
          <div className="flex items-center gap-4 text-xs text-[#6E6148]">
            <a href="/blueprint/tickethive-phase0-master-plan.html" target="_blank" rel="noreferrer" className="hover:text-[#F6C453]">
              Phase 0 plan
            </a>
            <a href="/blueprint/tickethive-phase1-master-plan.html" target="_blank" rel="noreferrer" className="hover:text-[#F6C453]">
              Phase 1 plan
            </a>
            <a href="/blueprint/tickethive-venture-blueprint.html" target="_blank" rel="noreferrer" className="hover:text-[#F6C453]">
              Blueprint
            </a>
            <span className="font-mono">ZW · ZA — 2027</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
