"use client";

/**
 * TicketHive app shell (R2 rebuild — TH-REA-GAP-CLOSURE-R2-R8-01) — the client
 * interactive layer over the SSR data (S2). One route per the operating
 * baseline: every public surface is a VIEW (src/lib/views.ts) rendered from
 * client state, deep-linkable via history.replaceState(`?view=…&id=…`), with
 * the `/?event=<slug>` SSR path kept URL-driven exactly as before.
 *
 * PUBLIC CHROME (teardown E1–E6, re-expressed with TicketHive's own brand):
 * utility bar (market selector · Help · Sell · Gift cards · VIP · Deals — no
 * third-party payment badges, D-R8) above a main header carrying the logo,
 * the five nav families with full mega-menus (POPULAR · DISCOVER MORE A–Z ·
 * catch-all · jump rail; the Cities family opens the city picker), the
 * 3-segment global search, the theme toggle and Sign In. Below lg the same
 * families restructure into the Sheet drawer. The footer is four columns of
 * real destinations only (zero dead links, zero fake socials).
 *
 * PRESERVED FLOWS (extension, not a rewrite of behavior): the back-of-house
 * staff gate via `/?staff=1` with its role-scoped workspace chrome; the
 * `/?claim=<code>` wallet landing; `/?group=…&share=…&t=…` payer landing;
 * group checkout; checkout/confirmation; the event screen (view "event",
 * params.id = slug — the existing rendering path/props); passes; resale; the
 * feedback widget; the theme toggle. The PhaseRibbon ops strip moved OUT of
 * public chrome into the back-of-house workspace only (public/BOH separation
 * is absolute). The staff entry stays unadvertised (D-R3): `/?staff=1` only.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, LogOut, Menu, Store } from "lucide-react";

import { TicketHiveLogo } from "@/components/brand/logo";
import { PwaRegister } from "@/components/pwa-register";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { MegaMenu } from "@/components/nav/mega-menu";
import { MobileNav } from "@/components/nav/mobile-nav";
import { SearchBar } from "@/components/nav/search-bar";
import { SiteFooter } from "@/components/nav/site-footer";
import { UtilityBar } from "@/components/nav/utility-bar";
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
import { CatalogueWorkspace } from "@/components/catalogue/catalogue-workspace";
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
import { CategoryView } from "@/components/discovery/category-view";
import { CitiesView } from "@/components/discovery/cities-view";
import { CityView } from "@/components/discovery/city-view";
import { SearchResultsView } from "@/components/discovery/search-results-view";
import { ArtistPage } from "@/components/discovery/artist-page";
import { VenuePage } from "@/components/discovery/venue-page";
import { HelpView } from "@/components/discovery/help-view";
// R3 (TH-DISCOVERY-RELEVANCE-MAP-01): the FINISHED archive + the geographic map
import { FinishedView } from "@/components/discovery/finished-view";
import { EventMapView } from "@/components/discovery/event-map-view";
import { AccountView } from "@/components/fan/account-view";
import { MyAccountView } from "@/components/fan/my-account-view";
import { GiftCardsView } from "@/components/commerce/gift-cards-view";
import { VipView } from "@/components/commerce/vip-view";
import { DealsView } from "@/components/commerce/deals-view";
import { SellLandingView } from "@/components/sell/sell-landing-view";
import { SubmissionHubView } from "@/components/submit/submission-hub-view";
import { SubmissionFormView } from "@/components/submit/submission-form-view";
import { ImportCenterView } from "@/components/organizer/import-center-view";
import { DeveloperView } from "@/components/apis/developer-view";
import { ClientPortalView } from "@/components/clients/portal-view";
import type { EventDetail, EventSummary, OrderView, PriceQuote, Tier } from "@/lib/engine";
import type { NavigateFn, ViewId, ViewParams } from "@/lib/views";

/** Back-of-house mode: "none" (public fan site) · "signin" (the staff gate) ·
 * "workspace" (role-scoped stakeholder consoles). */
type BohMode = "none" | "signin" | "workspace";

const VIEW_IDS: readonly ViewId[] = [
  "home", "category", "genre", "city", "cities", "search", "artist", "venue",
  "event", "finished", "map", "account", "myaccount", "passes", "resale", "giftcards", "vip",
  "deals", "sell", "help", "developer", "submit", "organizer", "portal",
] as const;

/** deep-link URL for a view — `?view=…&id=…` (event keeps its own `?event=`
 * SSR URL, so it is deliberately excluded from replaceState navigation). */
function viewUrl(view: ViewId, params: ViewParams): string {
  const sp = new URLSearchParams({ view });
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === "string" && v) sp.set(k, v);
  }
  return `/?${sp.toString()}`;
}

/** ops evidence ticker (R7) — corporate-quiet status strip: neutral sunken
 * surface, muted mono text, one semantic status dot (th-ok, never gold).
 * Content is the phase log verbatim; the title attribute carries the full
 * record for hover/focus reading. BOH WORKSPACE ONLY (R2 public/BOH
 * separation — moved out of the public Discover page). */
function PhaseRibbon() {
  return (
    <div className="relative flex items-center gap-2.5 rounded-full border border-th-line bg-th-sunken px-3.5 py-2 min-w-0 overflow-hidden">
      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-th-ok" aria-hidden />
      <p
        className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-th-muted"
        title="Phase 2 — the dead-interface regression repaired at the root (engine bootstrap order + fresh-boot seed fixed, RBAC cast re-landed; storefront restaged 2026-11-29 from the owner's Master Prospect Catalogue v2) · corporate light theme live: cool-neutral tokens, gold discipline, AA contrast, System/Light/Dark · responsive fixed at every width · drill battery 17/17 green, vault re-filed 2026-11-25 · amendments 01+02 live 2026-11-23: partner API program (keys · outbound webhooks · MCP · status page) + corporate client administration (NET-terms invoice orders) — founder sign-off pending · V6 web-first claim lane live 2026-11-24 (Step 3 of 4: paste-tolerant claim + the /?claim wallet landing) · next: Step 4 W4 artifact machinery · V6 store build on founder GO · pull-forward rule in force"
      >
        Phase 2 — interface restored at the root (engine bootstrap + fresh-boot seed fixed; storefront restaged from the Master Prospect Catalogue v2, 2026-11-29) · corporate light theme: cool-neutral system, gold discipline, AA contrast · responsive at every width · battery 17/17 green (vault re-filed) · amendments 01+02 live: API program + MCP + corporate clients (founder sign-off pending) · V6 web-first claim lane live (Step 3 of 4) · next: Step 4 W4 artifact machinery · pull-forward rule in force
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
  buildBadge,
  buildSha,
  previewMode = false,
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
  /** TH-CATALOG-INGEST-UX-01 §1: the SSR-computed build badge (sha · date ·
   * source) — the deployed runtime identifies itself in the footer. */
  buildBadge?: string;
  buildSha?: string;
  previewMode?: boolean;
}) {
  const router = useRouter();
  /* ---- the view system (R2/R3): view + params state, deep-linked ------- */
  const [view, setView] = useState<ViewId>(eventSlug ? "event" : "home");
  const [params, setParams] = useState<ViewParams>(eventSlug ? { id: eventSlug } : {});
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
    if (previewMode) {
      if (!initialStaffOpen || initialClaimCode || initialShareLink) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the requested entry from client storage
      setBoh("signin");
      if (!stored) return;
      let cancelled = false;
      void fetch("/api/engine/auth/whoami", { headers: { Authorization: `Bearer ${stored.token}` } })
        .then(async (response) => {
          const user = response.ok ? (await response.json()).user : null;
          if (cancelled) return;
          if (user?.role !== "staff" && user?.role !== "admin") {
            clearStaffSession();
            return;
          }
          setStaffSession({ id: user.id, name: user.name, email: user.email, role: user.role, token: stored.token });
          setBoh("workspace");
        })
        .catch(() => { /* require explicit sign-in if validation fails */ });
      return () => { cancelled = true; };
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from client-only storage
    setStaffSession(stored);
    // LR05 (S04): server-side revalidation of a restored BOH session — the
    // engine is the authority (a credential it no longer accepts signs the
    // workspace out here, not just out of storage). Network failures keep the
    // session (offline tolerance — the engine checks on every call anyway).
    if (stored) {
      void fetch("/api/engine/auth/whoami", { headers: { Authorization: `Bearer ${stored.token}` } })
        .then((r) => {
          if (r.ok) return;
          if (r.status === 401) {
            clearStaffSession();
            setStaffSession(null);
          }
        })
        .catch(() => { /* engine unreachable — keep the session for now */ });
    }
    if (initialStaffOpen && !initialClaimCode && !initialShareLink) {
      setBoh(stored ? "workspace" : "signin");
    }
  }, []);

  /** fresh-open deep-link restore: `?view=…&id=…` URLs (written by
   * navigate's history.replaceState) re-open their surface on a cold load —
   * SSR paints Discover first, then the client swaps to the linked view.
   * Fan/staff deep links (?event/?claim/?group/?staff) keep their own
   * dedicated paths and outrank this. */
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("event") || sp.get("claim") || sp.get("group") || sp.get("staff")) return;
    const v = sp.get("view");
    if (v && v !== "home" && (VIEW_IDS as readonly string[]).includes(v)) {
      const rest: ViewParams = {};
      sp.forEach((value, key) => {
        if (key !== "view" && value) rest[key] = value;
      });
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore of a deep-linked view from the URL
      setView(v as ViewId);
      setParams(rest);
    }
  }, []);

  // Back/forward restores the active public URL and drops any old checkout.
  useEffect(() => {
    function restoreHistory() {
      const search = new URLSearchParams(window.location.search);
      if (search.has("claim") || search.has("group") || search.has("staff")) return;
      const slug = search.get("event")?.trim();
      const requestedView = search.get("view");
      const nextParams: ViewParams = {};
      if (slug) {
        nextParams.id = slug;
        setView("event");
      } else if (requestedView && requestedView !== "event" && (VIEW_IDS as readonly string[]).includes(requestedView)) {
        search.forEach((value, key) => { if (key !== "view" && value) nextParams[key] = value; });
        setView(requestedView as ViewId);
      } else {
        setView("home");
      }
      setParams(nextParams);
      setCheckout(null);
      setGroupCheckout(null);
      setConfirmation(null);
    }
    window.addEventListener("popstate", restoreHistory);
    return () => window.removeEventListener("popstate", restoreHistory);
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
    setView("home");
    window.scrollTo({ top: 0 });
  }, []);

  const signOutStaff = useCallback(() => {
    if (previewMode && staffSession) {
      void fetch("/api/engine/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${staffSession.token}` },
      }).catch(() => { /* the operator can revoke this short-lived fixture session */ });
    }
    clearStaffSession();
    setStaffSession(null);
    setWorkTab("home");
    setBoh("none");
    window.scrollTo({ top: 0 });
  }, [previewMode, staffSession]);

  const selectWorkTab = useCallback((next: WorkspaceTab) => {
    setWorkTab(next);
    window.scrollTo({ top: 0 });
  }, []);

  /* ---- navigation (the shell's NavigateFn) ----------------------------- */

  /** URL is the source of truth for the event page (SSR navigation): the
   * `/?event=<slug>` path page.tsx renders server-side stays exactly as-is;
   * the shell mirrors it as view "event" with params.id = slug. */
  const openEvent = useCallback(
    (slug: string) => {
      setView("event");
      setParams({ id: slug });
      setCheckout(null);
      setGroupCheckout(null);
      setConfirmation(null);
      router.push(`/?event=${encodeURIComponent(slug)}`);
      window.scrollTo({ top: 0 });
    },
    [router],
  );

  const navigate = useCallback<NavigateFn>(
    (next, nextParams = {}) => {
      // an explicit nav click always exits the claim landing (the link is the access)
      setClaimOpen(false);
      if (next === "event") {
        const slug = nextParams.id ?? nextParams.slug;
        if (slug) {
          openEvent(slug);
          return;
        }
      }
      setView(next);
      setParams(nextParams);
      setGroupCheckout(null);
      if (next === "home") {
        setCheckout(null);
        setConfirmation(null);
        router.push("/");
      } else {
        // every non-event surface is deep-linkable: ?view=…&id=… (replaces
        // any lingering ?event= URL so the link matches the screen)
        window.history.replaceState(null, "", viewUrl(next, nextParams));
      }
      if (next === "passes") setPassesKey((k) => k + 1);
      window.scrollTo({ top: 0 });
    },
    [openEvent, router],
  );

  /** the discover exit used by the event/checkout flows (goDiscover, v3):
   * real in-app destination, overlay state cleared, URL reset. */
  const goDiscover = useCallback(() => navigate("home"), [navigate]);

  /** from inside the workspace, an event link exits to the PUBLIC event
   * page (stakeholder tools link out to the fan surface, like TM Host). */
  const openEventFromWorkspace = useCallback(
    (slug: string) => {
      setBoh("none");
      openEvent(slug);
    },
    [openEvent],
  );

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

  const openPasses = useCallback(() => navigate("passes"), [navigate]);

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

  /** the event the event-view is showing: params.id (client target) with the
   * SSR slug as fallback — the ?event= path and navigate("event") agree. */
  const activeEventSlug = view === "event" ? (params.id ?? params.slug ?? eventSlug) : null;

  /* the home view owns its own width (full-bleed hero band + centered
   * content column) — no wrapper container, so the hero never needs the
   * fragile negative-margin viewport escape (founder screenshot 2026-11-23) */
  const isHomeView =
    view === "home" && !checkout && !confirmation && !groupCheckout && !shareLink && !claimOpen && boh === "none";

  const workspaceNav = staffSession
    ? workspaceTabsFor(staffSession.role).filter(({ id }) => !previewMode || id === "home" || id === "catalogue")
    : [];

  /** the public fan views (R2/R3): the shell renders the matching view
   * component; each consumes ViewProps (params + navigate) and fetches its
   * own data. The checkout-family overlays sit above these. */
  const renderFanView = () => {
    switch (view) {
      case "home":
        return (
          <HomePage
            onOpenEvent={openEvent}
            initialEvents={initialEvents}
            phaseRibbon={null}
            navigate={navigate}
          />
        );
      case "category":
        return <CategoryView params={params} navigate={navigate} />;
      case "genre":
        // genre pages land as A2 builds them; until then the family page with
        // the genre preselect (q) is the honest target
        return <CategoryView params={{ id: params.family ?? params.id, q: params.id }} navigate={navigate} />;
      case "city":
        return <CityView params={params} navigate={navigate} />;
      case "cities":
        return <CitiesView params={params} navigate={navigate} />;
      case "search":
        return <SearchResultsView params={params} navigate={navigate} />;
      case "artist":
        return <ArtistPage params={params} navigate={navigate} />;
      case "venue":
        return <VenuePage params={params} navigate={navigate} />;
      case "finished":
        // R3 §5.2: the FINISHED archive — a lifecycle category, not a genre
        return <FinishedView params={params} navigate={navigate} />;
      case "map":
        // R3 §7: the geographic event map (upcoming/finished/all modes)
        return <EventMapView params={params} navigate={navigate} />;
      case "event":
        return (
          <div className="py-10 text-center">
            <p className="text-sm text-th-muted">Event not found.</p>
            <button onClick={() => navigate("home")} className="mt-3 text-sm font-semibold text-th-ink underline">
              Back to Discover
            </button>
          </div>
        );
      case "account":
        return <AccountView params={params} navigate={navigate} />;
      case "myaccount":
        return <MyAccountView params={params} navigate={navigate} />;
      case "passes":
        return <PassesView refreshKey={passesKey} />;
      case "resale":
        return <ResaleMarket onViewPasses={openPasses} />;
      case "giftcards":
        return <GiftCardsView params={params} navigate={navigate} />;
      case "vip":
        return <VipView params={params} navigate={navigate} />;
      case "deals":
        return <DealsView params={params} navigate={navigate} />;
      case "sell":
        return <SellLandingView params={params} navigate={navigate} />;
      case "help":
        return <HelpView params={params} navigate={navigate} />;
      case "developer":
        return <DeveloperView params={params} navigate={navigate} />;
      case "submit":
        /* TH-CATALOG-INGEST-UX-01: the public submission hub (no id) or the
         * six-block form for a chosen path (params.id = path id; family/genre
         * pre-orientation from the category empty states). */
        return params.id ? (
          <SubmissionFormView params={params} navigate={navigate} />
        ) : (
          <SubmissionHubView params={params} navigate={navigate} />
        );
      case "organizer":
        /* TH-EVENT-IMPORT-UX-01 (R4-LR02): the organizer Event Import &
         * Correction Center — a dedicated organizer surface (never the
         * internal staff Catalogue workspace; see import-center-view.tsx). */
        return <ImportCenterView params={params} navigate={navigate} />;
      case "portal":
        return <ClientPortalView params={params} navigate={navigate} />;
      default:
        return null;
    }
  };

  return (
    <div className="overflow-x-clip min-h-screen flex flex-col bg-th-bg text-th-ink">
      {!previewMode && <PwaRegister />}

      {/* PUBLIC CHROME — utility bar (E1): slim deep strip above the sticky
          main header. Back-of-house modes render no public chrome at all. */}
      {boh === "none" && <UtilityBar navigate={navigate} />}

      {/* header — translucent chrome in both themes, sticky. Three states:
          public fan site (logo · 5 families · search · theme · Sign In) ·
          staff gate (minimal chrome) · workspace (role-scoped console nav +
          identity + exits). The mega-menu panels resolve against this sticky
          header (its only positioned ancestor) so they span the full width
          directly beneath it. */}
      <header className="sticky top-0 z-40 border-b border-th-line bg-th-chrome backdrop-blur supports-[backdrop-filter]:bg-th-chrome-soft">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-2">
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
              /* ---- public fan chrome (R2): logo · the five nav families ·
                    3-segment search · theme · Sign In · mobile drawer ---- */
              <>
                <button
                  onClick={goDiscover}
                  className="shrink-0 flex min-h-11 min-w-11 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  aria-label="TicketHive home"
                >
                  <TicketHiveLogo variant="auto" />
                </button>
                <MegaMenu navigate={navigate} currentView={view} currentParams={params} />
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {/* 3-segment global search (E2): compact bar at xl+, icon
                      trigger below — LOCATION · DATES · SEARCH */}
                  <SearchBar navigate={navigate} />
                  <div className="flex items-center [&>button]:h-11 [&>button]:w-11">
                    <ThemeToggle />
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("account")}
                    className="hidden lg:inline-flex h-11 items-center rounded-full border border-th-line px-4 text-sm font-semibold text-th-ink transition-colors hover:bg-th-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    Sign In
                  </button>
                  {/* mobile navigation sheet — the five families (expandable,
                      identical POPULAR/DISCOVER-MORE structure) + fan and
                      utility destinations. Staff entry stays OUT of public
                      chrome (R2/D-R3): the back-of-house is reachable only
                      via the unadvertised /?staff=1 route. */}
                  <MobileNav open={navOpen} onOpenChange={setNavOpen} navigate={navigate} />
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* main — the home view owns its full-bleed layout: the hero band is
       * a real full-width block (no viewport-margin trick), the content column
       * centers inside it; every other view keeps the max-w-6xl column */}
      <main className={`flex-1 w-full ${isHomeView ? "py-0" : "mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8"}`}>
        {boh === "signin" ? (
          <StaffSignIn onAuthenticated={enterWorkspace} onCancel={exitToFan} />
        ) : boh === "workspace" && staffSession ? (
          <>
            {/* the R7 ops status strip lives in the workspace chrome only
                (public/BOH separation, R2) — above the fold on BOH home */}
            {!previewMode && <PhaseRibbon />}
            <div className="h-5" aria-hidden />
            {workTab === "home" && <BackOfHouseHome session={staffSession} onOpen={selectWorkTab} previewMode={previewMode} />}
            {workTab === "gate" && <GateConsole />}
            {workTab === "promoter" && <PromoterConsole onOpenEvent={openEventFromWorkspace} />}
            {workTab === "clients" && <ClientsConsole />}
            {workTab === "catalogue" && (
              <CatalogueWorkspace
                role={staffSession.role === "admin" ? "admin" : "staff"}
                token={staffSession.token}
              />
            )}
            {workTab === "apis" && <ApiConsole />}
            {workTab === "channels" && <ChannelsConsole onViewPasses={openPassesFromWorkspace} />}
            {workTab === "console" && <TrackAConsole />}
          </>
        ) : claimOpen ? (
          /* V6 web-first lane (Step 3 of 4): the fan wallet landing takes over
           * the content area — branded, paste-tolerant, phone-bound */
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
        ) : shareLink ? (
          /* P2-S7 (floor row 23): a payer's share — the claim link IS the access */
          <SharePayment
            shareId={shareLink.shareId}
            claimToken={shareLink.token}
            onViewPasses={openPasses}
            onExit={exitShareLink}
          />
        ) : view === "event" && checkout ? (
          /* checkout-family overlays live on the event view (they start from
           * the event screen) — navigating elsewhere parks them in memory,
           * exactly like the old discover-tab gating */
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
        ) : view === "event" && groupCheckout ? (
          /* P2-S7 (floor row 23): the group lead's board */
          <GroupCheckout
            event={groupCheckout.event}
            tier={groupCheckout.tier}
            initialQty={groupCheckout.qty}
            promoCode={groupCheckout.promoCode ?? ""}
            onViewPasses={openPasses}
            onCancel={goDiscover}
          />
        ) : view === "event" && confirmation ? (
          <Confirmation order={confirmation} onViewPasses={openPasses} />
        ) : view === "event" && activeEventSlug ? (
          /* the event view — the existing EventScreen rendering path, props
             exactly as before; keyed by slug so view-based navigation between
             events remounts the screen with fresh SSR/client data */
          <EventScreen
            key={activeEventSlug}
            slug={activeEventSlug}
            initialEvent={initialEvent}
            initialPreview={initialPreview}
            onBack={goDiscover}
            onStartCheckout={startCheckout}
            onStartGroupCheckout={startGroupCheckout}
          />
        ) : (
          renderFanView()
        )}
      </main>

      {/* floating fan feedback (TM benchmark, ours: first-party + persisted) —
       * fan site only, never inside the back-of-house workspace */}
      {boh === "none" && !previewMode && <FeedbackWidget />}

      {/* footer v3 → R2 (E1): four columns, real destinations only — zero
       * dead links, zero fake socials. Public chrome carries fan
       * destinations ONLY (staff entry stays unadvertised, D-R3); the
       * workspace footer carries the stakeholder destinations instead. */}
      <SiteFooter
        navigate={navigate}
        buildBadge={buildBadge}
        buildSha={buildSha}
        previewMode={previewMode}
        workspace={
          boh === "workspace" && staffSession
            ? {
                tabs: workspaceNav.map((t) => ({ id: t.id, label: t.label })),
                onSelect: (id) => selectWorkTab(id as WorkspaceTab),
                onExit: exitToFan,
                onSignOut: signOutStaff,
              }
            : null
        }
      />
    </div>
  );
}
