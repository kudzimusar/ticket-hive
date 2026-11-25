"use client";

/**
 * R2 public chrome — the mobile navigation drawer (<lg): the five families
 * restructured as expandable sections with the SAME structure as the desktop
 * mega-menu (POPULAR shortlist · divider · DISCOVER MORE alphabetical · a
 * bold "All {Category} →" catch-all; the Cities section is the city picker).
 * Below the families: the fan destinations (My passes · Resale · Sign in ·
 * My account), the utility destinations, and the stacked 3-segment search.
 * Every row is a real navigation with a 44px tap target.
 */

import { useMemo, useState } from "react";
import { ChevronDown, Menu, QrCode, Repeat, Search as SearchIcon, Ticket } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SearchForm } from "@/components/nav/search-bar";
import {
  CITIES,
  FAMILIES,
  OTHER_MARKET_CITIES,
  POPULAR_CITIES,
} from "@/lib/taxonomy";
import type { NavigateFn, ViewId, ViewParams } from "@/lib/views";

export function MobileNav({
  open,
  onOpenChange,
  navigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navigate: NavigateFn;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  const go = (view: ViewId, params?: ViewParams) => {
    onOpenChange(false);
    navigate(view, params);
  };

  const citiesAz = useMemo(() => [...CITIES].sort((a, b) => a.name.localeCompare(b.name)), []);

  const fanLinks: { label: string; view: ViewId; icon: React.ReactNode }[] = [
    { label: "My passes", view: "passes", icon: <QrCode className="h-4.5 w-4.5" aria-hidden /> },
    { label: "Fan-to-fan resale", view: "resale", icon: <Repeat className="h-4.5 w-4.5" aria-hidden /> },
    { label: "Sign in", view: "account", icon: <Ticket className="h-4.5 w-4.5" aria-hidden /> },
    { label: "My account", view: "myaccount", icon: <Ticket className="h-4.5 w-4.5" aria-hidden /> },
  ];

  const utilityLinks: { label: string; view: ViewId }[] = [
    { label: "Help", view: "help" },
    { label: "Sell with us", view: "sell" },
    { label: "Gift cards", view: "giftcards" },
    { label: "VIP", view: "vip" },
    { label: "Deals", view: "deals" },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="flex h-11 w-11 items-center justify-center rounded-full text-th-soft transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill lg:hidden"
          aria-label="Open navigation menu"
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          <Menu className="h-5 w-5" aria-hidden />
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-[88vw] flex-col border-th-line bg-th-surface p-0 sm:max-w-sm"
      >
        <SheetHeader className="border-b border-th-line pr-6">
          <SheetTitle className="text-base font-semibold text-th-ink">Browse TicketHive</SheetTitle>
          <SheetDescription className="sr-only">
            Categories, cities and platform destinations
          </SheetDescription>
        </SheetHeader>

        <div className="thin-scrollbar flex-1 overflow-y-auto p-3">
          {/* the 3-segment search, stacked for phones (E2) */}
          <details className="group rounded-xl border border-th-line bg-th-sunken/40 p-2.5">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-lg text-sm font-semibold text-th-ink [&::-webkit-details-marker]:hidden">
              <SearchIcon className="h-4.5 w-4.5 text-th-faint" aria-hidden />
              Search events
              <ChevronDown
                className="ml-auto h-4 w-4 text-th-faint transition-transform duration-150 group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="mt-2.5">
              <SearchForm navigate={go} layout="stacked" />
            </div>
          </details>

          {/* the five families as expandable sections (E3–E6 structure) */}
          <nav aria-label="Categories" className="mt-2">
            {FAMILIES.map((family) => {
              const isOpen = expanded === family.slug;
              return (
                <div key={family.slug} className="border-b border-th-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : family.slug)}
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? `mn-${family.slug}` : undefined}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    <span className="text-sm font-semibold text-th-ink">{family.label}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-th-faint transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                  {isOpen && (
                    <div id={`mn-${family.slug}`} className="pb-3 pl-1">
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
                        Popular
                      </p>
                      <ul>
                        {family.popular.map((g) => (
                          <li key={g.slug}>
                            <button
                              type="button"
                              onClick={() => go("category", { id: family.slug, q: g.slug })}
                              className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-th-muted transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                            >
                              {g.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="mx-3 my-1 border-t border-th-line" aria-hidden />
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
                        Discover more
                      </p>
                      <ul>
                        {[...family.discoverMore]
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((g) => (
                            <li key={g.slug}>
                              <button
                                type="button"
                                onClick={() => go("category", { id: family.slug, q: g.slug })}
                                className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-th-muted transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                              >
                                {g.name}
                              </button>
                            </li>
                          ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => go("category", { id: family.slug })}
                        className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-bold text-th-ink transition-colors hover:bg-th-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                      >
                        All {family.label}
                        <span aria-hidden>→</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {/* the Cities section (E5) */}
            <div className="border-t border-th-line">
              <button
                type="button"
                onClick={() => setExpanded(expanded === "cities" ? null : "cities")}
                aria-expanded={expanded === "cities"}
                aria-controls={expanded === "cities" ? "mn-cities" : undefined}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                <span className="text-sm font-semibold text-th-ink">Cities</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-th-faint transition-transform duration-150 ${expanded === "cities" ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </button>
              {expanded === "cities" && (
                <div id="mn-cities" className="pb-3 pl-1">
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
                    Popular
                  </p>
                  <ul>
                    {POPULAR_CITIES.map((c) => (
                      <li key={c.slug}>
                        <button
                          type="button"
                          onClick={() => go("city", { id: c.slug })}
                          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-th-muted transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                        >
                          {c.name}
                          <span className="text-xs text-th-faint">{c.country}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mx-3 my-1 border-t border-th-line" aria-hidden />
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
                    Discover more
                  </p>
                  <ul>
                    {citiesAz.map((c) => (
                      <li key={c.slug}>
                        <button
                          type="button"
                          onClick={() => go("city", { id: c.slug })}
                          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-th-muted transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                        >
                          {c.name}
                          <span className="text-xs text-th-faint">{c.country}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
                    Also live
                  </p>
                  <ul className="flex flex-wrap gap-2 px-1 pb-1">
                    {OTHER_MARKET_CITIES.map((c) => (
                      <li key={c.slug}>
                        <button
                          type="button"
                          onClick={() => go("city", { id: c.slug })}
                          className="rounded-full border border-th-line px-3 py-1.5 text-xs font-medium text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                        >
                          {c.name}, {c.country}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => go("cities")}
                    className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-bold text-th-ink transition-colors hover:bg-th-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    All Cities
                    <span aria-hidden>→</span>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* fan destinations */}
          <nav aria-label="Fan" className="mt-2 border-t border-th-line pt-2">
            {fanLinks.map((l) => (
              <button
                key={l.label}
                type="button"
                onClick={() => go(l.view)}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm text-th-soft transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                <span className="flex h-5 w-5 items-center justify-center text-th-faint" aria-hidden>
                  {l.icon}
                </span>
                {l.label}
              </button>
            ))}
          </nav>

          {/* utility destinations */}
          <nav aria-label="Utility" className="mt-2 border-t border-th-line pt-2">
            {utilityLinks.map((l) => (
              <button
                key={l.view}
                type="button"
                onClick={() => go(l.view)}
                className="flex min-h-11 w-full items-center rounded-lg px-2 text-left text-sm text-th-muted transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                {l.label}
              </button>
            ))}
          </nav>
        </div>
      </SheetContent>
    </Sheet>
  );
}
