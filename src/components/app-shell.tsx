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
 *
 * SURFACE SEPARATION (2026-11-25 — founder report 21:50/21:52): the public
 * tab bar is FAN-ONLY (Discover · My passes · Resale), matching the TM
 * benchmark the founder screenshotted — Ticketmaster's public menu carries
 * consumer categories only, never back-of-house tools. Every stakeholder
 * console (gate ops, promoter, clients, APIs, channels ops, Track A) moved
 * BEHIND the back-of-house staff gate (`/?staff=1`, footer "Staff sign-in"):
 * sign-in validates a live engine token (GET /api/auth/whoami, view 14 S1
 * RBAC — fan tokens refused), then the role-scoped workspace renders, with
 * the BackOfHouseHome stakeholder dashboard as its landing. Master plan
 * view 14 S1; teardown matrix row 1 (fan journey) vs rows 4–6 (enterprise
 * surfaces); report: platform/ops/reports/back-of-house-separation-2026-11-25.md.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hexagon, Lock, LogOut, Menu, QrCode, Repeat, ScanLine, Search, Store } from "lucide-react";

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
import {
  BackOfHouseHome,
  StaffSignIn,
  clearStaffSession,
  loadStaffSession,
  saveStaffSession,
  workspaceTabsFor,
  type StaffSession,
  type WorkspaceTab,
} from "@/components/staff/staff-gate";
import type { EventDetail, EventSummary, OrderView, PriceQuote, Tier } from "@/lib/engine";

/** PUBLIC fan tabs only — the TM benchmark (founder screenshot 21:52):
 * the consumer menu carries categories, passes and fan resale; every
 * stakeholder surface lives behind the back-of-house gate. */
type Tab = "discover" | "passes" | "resale";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "discover", label: "Discover", icon: <Search className="h-4 w-4" aria-hidden /> },
  { id: "passes", label: "My passes", icon: <QrCode className="h-4 w-4" aria-hidden /> },
  { id: "resale", label: "Resale", icon: <Repeat className="h-4 w-4" aria-hidden /> },
];

/** Back-of-house mode: "none" (fan site) · "signin" (the staff gate) ·
 * "workspace" (role-scoped stakeholder consoles). */
type BohMode = "none" | "signin" | "workspace";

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
  initialStaffOpen,
}: {
  initialEvents: EventSummary[] | null;
  initialEvent: EventDetail | null;
  initialPreview: PriceQuote | null;
  eventSlug: string | null;
  initialClaimCode?: string | null;
  /** P2-S7 (floor row 23): `/?group=…&share=…&t=…` — a payer's claim link. */
  initialShareLink?: { orderId: string; shareId: string; token: string } | null;
  /** Surface separation (2026-11-25): `/?staff=1` opens the back-of-house
   * gate — sign-in, then the role-scoped stakeholder workspace. */
  initialStaffOpen?: boolean;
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

  /* ---- back-of-house state (surface separation, 2026-11-25) ---- */
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [boh, setBoh] = useState<BohMode>("none");
  const [workTab, setWorkTab] = useState<WorkspaceTab>("home");

  /** fan deep links (claim/share) outrank the staff entry; a stored session
   * never auto-opens the workspace — entry is always explicit (?staff=1 or
   * the footer link), exactly like a real staff portal. Runs once on mount
   * (sessionStorage/localStorage read is client-only; the SSR pass renders
   * the fan site, so hydration stays consistent before this fires). */
  useEffect(() => {
    const stored = loadStaffSession();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from client-only storage
    setStaffSession(stored);
    if (initialStaffOpen && !initialClaimCode && !initialShareLink) {
      setBoh(stored ? "workspace" : "signin");
    }
  }, []);

  const enterWorkspace = useCallback((session: StaffSession) => {
    saveStaffSession(session);
    setStaffSession(session);
    setWorkTab("home");
    setBoh("workspace");
    window.scrollTo({ top: 0 });
  }, []);

  const exitToFan = useCallback(() => {
    setBoh("none");
    setTab("discover");
    window.scrollTo({ top: 0 });
  }, []);

  const signOutStaff = useCallback(() => {
    clearStaffSession();
    setStaffSession(null);
    setWorkTab("home");
    setBoh("none");
    window.scrollTo({ top: 0 });
  }, []);

  const openStaffGate = useCallback(() => {
    setBoh(staffSession ? "workspace" : "signin");
    window.scrollTo({ top: 0 });
  }, [staffSession]);

  const selectWorkTab = useCallback((next: WorkspaceTab) => {
    setWorkTab(next);
    window.scrollTo({ top: 0 });
  }, []);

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

  /** from inside the workspace, an event link exits to the PUBLIC event
   * page (stakeholder tools link out to the fan surface, like TM Host). */
  const openEventFromWorkspace = useCallback(
    (slug: string) => {
      setBoh("none");
      openEvent(slug);
    },
    [openEvent],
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

  const openPassesFromWorkspace = useCallback(() => {
    setBoh("none");
    openPasses();
  }, [openPasses]);

  // a `/?claim=<code>` deep link opens the fan wallet landing (V6 web-first
  // lane, Step 3); a `/?group=…&share=…&t=…` deep link lands on the payer's
  // share surface — clean the URL once consumed so refreshes don't pin the view
  useEffect(() => {
    if (((initialClaimCode && window.location.search.includes("claim=")) || (initialShareLink && window.location.search.includes("share=")))) {
      router.replace("/");
    }
  }, []);

  // same URL hygiene for the staff entry: `/?staff=1` hands off to the gate,
  // then the URL cleans so refresh lands on the fan site (entry is explicit)
  useEffect(() => {
    if (initialStaffOpen && window.location.search.includes("staff=")) {
      router.replace("/");
    }
     
  }, []);

  const onEventPage = tab === "discover" && !!eventSlug && !checkout && !confirmation && !groupCheckout;

  /* the home view owns its own width (full-bleed hero band + centered
   * content column) — no wrapper container, so the hero never needs the
   * fragile negative-margin viewport escape (founder screenshot 2026-11-23) */
  const isHomeView =
    tab === "discover" && !checkout && !confirmation && !onEventPage && !groupCheckout && !shareLink && !claimOpen;

  const workspaceNav = staffSession ? workspaceTabsFor(staffSession.role) : [];

  return (
    <div className="overflow-x-clip min-h-screen flex flex-col bg-th-bg text-th-ink">
      <PwaRegister />

      {/* header — translucent chrome in both themes, sticky. Three states:
          fan site (3 public tabs) · staff gate (minimal chrome) · workspace
          (role-scoped console nav + identity + exits). */}
      <header className="sticky top-0 z-40 border-b border-th-line bg-th-chrome backdrop-blur supports-[backdrop-filter]:bg-th-chrome-soft">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-2 sm:gap-3">
            {boh === "workspace" ? (
              /* ---- back-of-house workspace chrome ---- */
              <>
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    onClick={exitToFan}
                    className="shrink-0 flex min-h-11 min-w-11 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                    aria-label="TicketHive fan site"
                    title="Exit to the public fan site"
                  >
                    <TicketHiveLogo variant="auto" />
                  </button>
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-sunken px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-th-muted">
                    <Lock className="h-3 w-3" aria-hidden /> back of house
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
                  <nav aria-label="Workspace" className="hidden lg:flex items-center gap-1 overflow-x-auto thin-scrollbar">
                    {workspaceNav.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => selectWorkTab(t.id)}
                        aria-current={workTab === t.id ? "page" : undefined}
                        aria-label={t.label}
                        className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 sm:px-3 py-2 text-sm transition-colors ${
                          workTab === t.id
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
                    <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-sunken px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-th-muted">
                      {staffSession?.name.split(" (")[0]} · {staffSession?.role}
                    </span>
                    <button
                      onClick={exitToFan}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-th-soft transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                      aria-label="Exit to fan site"
                      title="Exit to fan site (stays signed in)"
                    >
                      <Store className="h-5 w-5" aria-hidden />
                    </button>
                    <button
                      onClick={signOutStaff}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-th-soft transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                      aria-label="Sign out of back of house"
                      title="Sign out (clears this session)"
                    >
                      <LogOut className="h-5 w-5" aria-hidden />
                    </button>
                    <div className="flex items-center [&>button]:h-11 [&>button]:w-11">
                      <ThemeToggle />
                    </div>
                    {/* mobile workspace navigation sheet */}
                    <Sheet open={navOpen} onOpenChange={setNavOpen}>
                      <SheetTrigger asChild>
                        <button
                          className="lg:hidden flex h-11 w-11 items-center justify-center rounded-full text-th-soft transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                          aria-label="Open workspace navigation menu"
                          aria-expanded={navOpen}
                          aria-haspopup="dialog"
                        >
                          <Menu className="h-5 w-5" aria-hidden />
                        </button>
                      </SheetTrigger>
                      <SheetContent side="right" className="border-th-line bg-th-surface w-[85vw] sm:max-w-xs">
                        <SheetHeader className="border-b border-th-line pb-3">
                          <SheetTitle className="text-base font-semibold text-th-ink">Back of house</SheetTitle>
                          <SheetDescription className="sr-only">
                            Workspace navigation for {staffSession?.name}
                          </SheetDescription>
                        </SheetHeader>
                        <nav aria-label="Workspace mobile" className="flex flex-col gap-1 p-3">
                          {workspaceNav.map((t) => (
                            <button
                              key={t.id}
                              onClick={() => {
                                selectWorkTab(t.id);
                                setNavOpen(false);
                              }}
                              aria-current={workTab === t.id ? "page" : undefined}
                              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
                                workTab === t.id
                                  ? "bg-th-pill text-th-ink font-semibold"
                                  : "text-th-soft hover:bg-th-sunken hover:text-th-ink"
                              }`}
                            >
                              <span
                                aria-hidden
                                className={`flex h-5 w-5 items-center justify-center ${
                                  workTab === t.id ? "text-th-ink" : "text-th-faint"
                                }`}
                              >
                                {t.icon}
                              </span>
                              <span>{t.label}</span>
                            </button>
                          ))}
                          <div className="my-2 border-t border-th-line" aria-hidden />
                          <button
                            onClick={() => {
                              exitToFan();
                              setNavOpen(false);
                            }}
                            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-th-soft transition-colors hover:bg-th-sunken hover:text-th-ink"
                          >
                            <Store className="h-5 w-5 text-th-faint" aria-hidden />
                            <span>Fan site</span>
                          </button>
                          <button
                            onClick={() => {
                              signOutStaff();
                              setNavOpen(false);
                            }}
                            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-th-soft transition-colors hover:bg-th-sunken hover:text-th-ink"
                          >
                            <LogOut className="h-5 w-5 text-th-faint" aria-hidden />
                            <span>Sign out</span>
                          </button>
                        </nav>
                      </SheetContent>
                    </Sheet>
                  </div>
                </div>
              </>
            ) : boh === "signin" ? (
              /* ---- staff gate chrome — minimal, no public nav ---- */
              <>
                <button
                  onClick={exitToFan}
                  className="shrink-0 flex min-h-11 min-w-11 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  aria-label="TicketHive fan site"
                >
                  <TicketHiveLogo variant="auto" />
                </button>
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-sunken px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-th-muted">
                    <Lock className="h-3 w-3" aria-hidden /> staff sign-in
                  </span>
                  <div className="flex items-center [&>button]:h-11 [&>button]:w-11">
                    <ThemeToggle />
                  </div>
                </div>
              </>
            ) : (
              /* ---- public fan chrome — 3 destinations, nothing corporate ---- */
              <>
                <button
                  onClick={goDiscover}
                  className="shrink-0 flex min-h-11 min-w-11 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  aria-label="TicketHive home"
                >
                  <TicketHiveLogo variant="auto" />
                </button>
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
                  {/* labeled nav at lg+; below lg the destinations move into
                      the mobile sheet so every tap target is 44px */}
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
                    {/* mobile navigation sheet — fan destinations + the quiet
                        staff entry at the bottom (a real company pattern) */}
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
                          <div className="my-2 border-t border-th-line" aria-hidden />
                          <button
                            onClick={() => {
                              openStaffGate();
                              setNavOpen(false);
                            }}
                            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-th-muted transition-colors hover:bg-th-sunken hover:text-th-ink"
                          >
                            <Lock className="h-5 w-5 text-th-faint" aria-hidden />
                            <span>Staff sign-in</span>
                          </button>
                        </nav>
                      </SheetContent>
                    </Sheet>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* main — the home view owns its full-bleed layout: the hero band is
       * a real full-width block (no viewport-margin trick), the content column
       * centers inside it; every other view keeps the max-w-6xl column */}
      <main className={`flex-1 w-full ${isHomeView && boh === "none" ? "py-0" : "mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8"}`}>
        {boh === "signin" ? (
          <StaffSignIn onAuthenticated={enterWorkspace} onCancel={exitToFan} />
        ) : boh === "workspace" && staffSession ? (
          <>
            {workTab === "home" && <BackOfHouseHome session={staffSession} onOpen={selectWorkTab} />}
            {workTab === "gate" && <GateConsole />}
            {workTab === "promoter" && <PromoterConsole onOpenEvent={openEventFromWorkspace} />}
            {workTab === "clients" && <ClientsConsole />}
            {workTab === "apis" && <ApiConsole />}
            {workTab === "channels" && (
              <ChannelsConsole initialClaimCode={null} onViewPasses={openPassesFromWorkspace} />
            )}
            {workTab === "console" && <TrackAConsole />}
          </>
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
        {tab === "resale" && <ResaleMarket onViewPasses={openPasses} />}
        </>
        )}
        </div>
        )}
      </main>

      {/* floating fan feedback (TM benchmark, ours: first-party + persisted) —
       * fan site only, never inside the back-of-house workspace */}
      {boh === "none" && <FeedbackWidget />}

      {/* footer v3 — sticky to bottom on short pages, pushed naturally on long ones.
   * Every link is REAL: in-app tabs, live cities (set via Discover), or the
   * filed blueprint documents — zero dead links, zero fake socials (R7).
   * The public footer carries fan destinations + the quiet staff entry; the
   * workspace footer carries the stakeholder destinations instead. */}
      <footer className="mt-auto border-t border-th-line bg-th-deep pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            {boh === "workspace" && staffSession ? (
              <nav aria-label="Workspace">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint mb-1">Back of house</p>
              <ul className="text-xs">
                {workspaceTabsFor(staffSession.role).map((t) => (
                  <li key={t.id}>
                    <button onClick={() => selectWorkTab(t.id)} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">
                      {t.label}
                    </button>
                  </li>
                ))}
                <li>
                  <button onClick={exitToFan} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">
                    Back to fan site
                  </button>
                </li>
                <li>
                  <button onClick={signOutStaff} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">
                    Sign out
                  </button>
                </li>
              </ul>
              </nav>
            ) : (
              /* platform — fan destinations + the quiet staff entry */
              <nav aria-label="Platform">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint mb-1">Platform</p>
              <ul className="text-xs">
                <li><button onClick={() => goTab("discover")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Discover events</button></li>
                <li><button onClick={() => goTab("passes")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">My passes</button></li>
                <li><button onClick={() => goTab("resale")} className="inline-flex min-h-11 items-center text-th-muted hover:text-th-ink transition-colors">Fan-to-fan resale</button></li>
                <li>
                  <button onClick={openStaffGate} className="inline-flex min-h-11 items-center gap-1.5 text-th-faint hover:text-th-ink transition-colors">
                    <Lock className="h-3 w-3" aria-hidden /> Staff sign-in
                  </button>
                </li>
              </ul>
              </nav>
            )}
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
