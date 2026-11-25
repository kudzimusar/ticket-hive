"use client";

/**
 * R2 public chrome — the utility bar (teardown fact E1). A slim deep band
 * above the main header: the market/locale selector plus the quiet
 * account/commerce destinations (Help · Sell · Gift cards · VIP · Deals).
 * Every entry is a real in-app destination — no dead links, and NO
 * third-party payment or brand badges anywhere in the strip (policy D-R8).
 * Public chrome only: never rendered in the back-of-house workspace.
 */

import { useState } from "react";
import { ChevronDown, Globe } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { NavigateFn, ViewId } from "@/lib/views";

/** Live markets (D-R2: ZW/ZA first, KE/NG/GH also live). Choosing one opens
 * the full city directory so the fan lands on real market cities. */
const MARKETS = [
  { code: "ZW", label: "Zimbabwe", note: "Harare · Bulawayo" },
  { code: "ZA", label: "South Africa", note: "Johannesburg · Cape Town · Durban" },
  { code: "KE", label: "Kenya", note: "Nairobi" },
  { code: "NG", label: "Nigeria", note: "Lagos · Abuja" },
  { code: "GH", label: "Ghana", note: "Accra" },
] as const;

const LINKS: { label: string; view: ViewId }[] = [
  { label: "Help", view: "help" },
  { label: "Sell", view: "sell" },
  { label: "Gift cards", view: "giftcards" },
  { label: "VIP", view: "vip" },
  { label: "Deals", view: "deals" },
];

export function UtilityBar({ navigate }: { navigate: NavigateFn }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border-b border-th-line bg-th-deep">
      <div className="mx-auto flex h-11 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Market and language — every TicketHive market is live"
              aria-expanded={open}
              aria-haspopup="dialog"
              className="flex h-11 items-center gap-1.5 rounded-md text-xs font-medium text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">English · ZW · ZA</span>
              <span className="sm:hidden">ZW · ZA</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
                aria-hidden
              />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} className="w-64 border-th-line bg-th-surface p-2">
            <p className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
              Markets
            </p>
            <ul>
              {MARKETS.map((m) => (
                <li key={m.code}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate("cities");
                    }}
                    className="flex w-full min-h-11 flex-col justify-center rounded-lg px-2 py-1 text-left transition-colors hover:bg-th-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-th-ink">
                      {m.label}
                      <span className="text-[9px] font-bold uppercase tracking-wider text-th-ok">live</span>
                    </span>
                    <span className="text-xs text-th-muted">{m.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>

        {/* right side: quiet destinations. On the narrowest screens only Help
            stays in the strip (44px target); the rest live in the mobile drawer. */}
        <nav aria-label="Utility" className="flex items-center gap-0.5 sm:gap-1">
          {LINKS.map((l, i) => (
            <button
              key={l.view}
              type="button"
              onClick={() => navigate(l.view)}
              className={`${i === 0 ? "inline-flex" : "hidden sm:inline-flex"} h-11 items-center rounded-md px-2.5 text-xs font-medium text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill`}
            >
              {l.label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
