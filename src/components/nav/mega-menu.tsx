"use client";

/**
 * R2 public chrome — the desktop mega-menu (teardown facts E3–E6): the five
 * nav families (Concerts · Sports · Arts, Theatre & Comedy · Family · Cities),
 * each opening an accessible full-width drawer with
 *   POPULAR curated shortlist (family.popular) above the fold,
 *   a divider, DISCOVER MORE — the full alphabetical directory with an A–Z
 *   jump rail (26 letters, scroll-to-letter),
 *   a bold "All {Category} →" catch-all.
 * The Cities family opens the city picker (POPULAR cities + DISCOVER MORE
 * alphabetical + "All Cities →"). Every genre/city row is a real button that
 * navigates — genre rows carry q=<genre slug> so the category view (A2) can
 * preselect it. Keyboard: Esc closes and refocuses the trigger; the drawer
 * also opens on hover-intent and closes on click-outside / mouse-leave.
 *
 * Mount position note: the panel is an absolutely-positioned child resolved
 * against the sticky <header> (the only positioned ancestor), so it spans
 * the full header width directly beneath it. Mobile gets the Sheet drawer
 * (mobile-nav.tsx) with the same five families — this component is lg+.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronDown, ChevronLeft, History, Map as MapIcon, X } from "lucide-react";

import {
  CITIES,
  FAMILIES,
  OTHER_MARKET_CITIES,
  POPULAR_CITIES,
  type Family,
  type TaxonomyEntry,
} from "@/lib/taxonomy";
import type { NavigateFn, ViewId, ViewParams } from "@/lib/views";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
type PanelKey = string; // family slug, or "cities"

interface MegaMenuProps {
  navigate: NavigateFn;
  currentView: ViewId;
  currentParams: ViewParams;
}

export function MegaMenu({ navigate, currentView, currentParams }: MegaMenuProps) {
  const [open, setOpen] = useState<PanelKey | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hoverTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const menuId = useId();

  const clearTimers = () => {
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    hoverTimer.current = null;
    closeTimer.current = null;
  };

  /** open by click — moves focus into the panel for keyboard users */
  const openPanel = (key: PanelKey, focusPanel: boolean) => {
    clearTimers();
    setOpen(key);
    if (focusPanel) {
      window.requestAnimationFrame(() => panelRef.current?.focus());
    }
  };

  const close = (refocusTrigger = false) => {
    clearTimers();
    const key = open;
    setOpen(null);
    if (refocusTrigger && key) triggerRefs.current[key]?.focus();
  };

  /* Esc closes + refocuses the trigger; click/mousedown outside the menu
   * (panel or any trigger) closes it. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        triggerRefs.current[open]?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (Object.values(triggerRefs.current).some((t) => t?.contains(target))) return;
      clearTimers();
      setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  /* hover intent: an open menu switches families instantly; a closed one
   * opens after a short dwell. Leaving the whole menu area (triggers +
   * panel) closes after a grace delay. */
  const onTriggerEnter = (key: PanelKey) => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (open) {
      if (open !== key) setOpen(key);
      return;
    }
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpen(key), 150);
  };

  const onRootLeave = () => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    if (!open) return;
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(null), 260);
  };

  useEffect(() => clearTimers, []);

  const go = (view: ViewId, params?: ViewParams) => {
    close();
    navigate(view, params);
  };

  const navItems: { key: PanelKey; label: string; isCurrent: boolean }[] = [
    ...FAMILIES.map((f) => ({
      key: f.slug,
      label: f.label,
      isCurrent: currentView === "category" && currentParams.id === f.slug,
    })),
    {
      key: "cities",
      label: "Cities",
      isCurrent: currentView === "cities" || currentView === "city",
    },
  ];

  return (
    <div
      ref={rootRef}
      className="hidden min-w-0 flex-1 justify-center lg:flex"
      onMouseLeave={onRootLeave}
    >
      <nav aria-label="Browse" className="flex items-center gap-0.5">
        {navItems.map((item) => {
          const active = open === item.key;
          return (
            <button
              key={item.key}
              ref={(el) => {
                triggerRefs.current[item.key] = el;
              }}
              type="button"
              aria-expanded={active}
              aria-haspopup="true"
              aria-controls={active ? `${menuId}-panel` : undefined}
              aria-current={item.isCurrent ? "page" : undefined}
              onClick={() => (active ? close() : openPanel(item.key, true))}
              onMouseEnter={() => onTriggerEnter(item.key)}
              className={`flex h-11 items-center gap-1 whitespace-nowrap rounded-full px-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                active || item.isCurrent
                  ? "bg-th-pill font-semibold text-th-ink"
                  : "font-medium text-th-soft hover:bg-th-surface hover:text-th-ink"
              }`}
            >
              {item.label}
              <ChevronDown
                className={`h-3 w-3 shrink-0 transition-transform duration-150 ${active ? "rotate-180" : ""}`}
                aria-hidden
              />
            </button>
          );
        })}
        {/* R3 (TH-DISCOVERY-RELEVANCE-MAP-01 §5.2/§7): the persistent Finished
            archive entry (a lifecycle category, not a genre) and the event
            map — direct views, no dropdown. */}
        <button
          type="button"
          aria-current={currentView === "finished" ? "page" : undefined}
          onClick={() => go("finished")}
          className={`flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
            currentView === "finished"
              ? "bg-th-pill font-semibold text-th-ink"
              : "font-medium text-th-soft hover:bg-th-surface hover:text-th-ink"
          }`}
        >
          <History className="h-3.5 w-3.5" aria-hidden />
          Finished
        </button>
        <button
          type="button"
          aria-current={currentView === "map" ? "page" : undefined}
          onClick={() => go("map")}
          className={`flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
            currentView === "map"
              ? "bg-th-pill font-semibold text-th-ink"
              : "font-medium text-th-soft hover:bg-th-surface hover:text-th-ink"
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" aria-hidden />
          Map
        </button>
      </nav>

      {open && (
        <div
          id={`${menuId}-panel`}
          ref={panelRef}
          tabIndex={-1}
          role="group"
          aria-label={`${navItems.find((i) => i.key === open)?.label} menu`}
          className="absolute inset-x-0 top-full z-10 border-b border-th-line bg-th-surface shadow-xl focus:outline-none"
        >
          <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
            <div className="flex items-center gap-1.5 border-b border-th-line pb-3">
              <button
                type="button"
                onClick={() => close(true)}
                aria-label="Back to all categories"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-th-soft transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                <ChevronLeft className="h-4.5 w-4.5" aria-hidden />
              </button>
              <h2 className="text-base font-bold text-th-ink">
                {open === "cities" ? "Cities" : FAMILIES.find((f) => f.slug === open)?.label}
              </h2>
              <button
                type="button"
                onClick={() => close(true)}
                aria-label="Close menu"
                className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-th-soft transition-colors hover:bg-th-sunken hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                <X className="h-4.5 w-4.5" aria-hidden />
              </button>
            </div>

            {open === "cities" ? (
              <CityPicker navigate={go} />
            ) : (
              <FamilyPanel
                family={FAMILIES.find((f) => f.slug === open) as Family}
                navigate={go}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* shared row                                                                 */
/* -------------------------------------------------------------------------- */

function MenuRow({
  children,
  onGo,
  bold,
}: {
  children: React.ReactNode;
  onGo: () => void;
  bold?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onGo}
      className={`flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm transition-colors hover:bg-th-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
        bold ? "font-semibold text-th-ink" : "text-th-muted hover:text-th-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">
      {children}
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* family panel (E3–E6): POPULAR · divider · DISCOVER MORE (A–Z) · catch-all   */
/* -------------------------------------------------------------------------- */

function FamilyPanel({
  family,
  navigate,
}: {
  family: Family;
  navigate: NavigateFn;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const sorted = useMemo(
    () => [...family.discoverMore].sort((a, b) => a.name.localeCompare(b.name)),
    [family],
  );
  const byLetter = useMemo(() => {
    const map = new Map<string, TaxonomyEntry[]>();
    for (const g of sorted) {
      const L = g.name[0].toUpperCase();
      const bucket = map.get(L);
      if (bucket) bucket.push(g);
      else map.set(L, [g]);
    }
    return map;
  }, [sorted]);

  const jumpTo = (letter: string) => {
    const list = listRef.current;
    const group = groupRefs.current[letter];
    if (list && group) list.scrollTo({ top: Math.max(0, group.offsetTop - 4), behavior: "smooth" });
  };

  return (
    <div className="mt-3 grid gap-x-10 gap-y-2 lg:grid-cols-[230px_1fr]">
      {/* POPULAR — curated shortlist above the fold + the catch-all */}
      <div>
        <Eyebrow>Popular</Eyebrow>
        <ul>
          {family.popular.map((g: TaxonomyEntry) => (
            <li key={g.slug}>
              <MenuRow onGo={() => navigate("category", { id: family.slug, q: g.slug })}>{g.name}</MenuRow>
            </li>
          ))}
        </ul>
        <div className="my-2 border-t border-th-line" aria-hidden />
        <button
          type="button"
          onClick={() => navigate("category", { id: family.slug })}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-bold text-th-ink transition-colors hover:bg-th-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
        >
          All {family.label}
          <ArrowRight className="h-4 w-4 text-th-gold" aria-hidden />
        </button>
      </div>

      {/* DISCOVER MORE — full alphabetical list + the A–Z jump rail */}
      <div className="min-w-0">
        <Eyebrow>Discover more</Eyebrow>
        <div
          className="flex flex-wrap gap-0.5 px-1"
          role="group"
          aria-label="Jump to names starting with a letter"
        >
          {LETTERS.map((L) => {
            const has = byLetter.has(L);
            return (
              <button
                key={L}
                type="button"
                disabled={!has}
                onClick={() => jumpTo(L)}
                aria-label={`Jump to ${L}`}
                className={`flex h-8 w-8 items-center justify-center rounded-md font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                  has
                    ? "text-th-soft hover:bg-th-sunken hover:text-th-ink"
                    : "cursor-default text-th-ghost"
                }`}
              >
                {L}
              </button>
            );
          })}
        </div>
        <div
          ref={listRef}
          className="thin-scrollbar relative mt-2 max-h-64 overflow-y-auto pr-1"
          aria-label={`${family.label} — full alphabetical list`}
        >
          <div className="grid grid-cols-2 gap-x-10">
            {[...byLetter.entries()].map(([L, entries]) => (
              <div
                key={L}
                ref={(el) => {
                  groupRefs.current[L] = el;
                }}
                className="scroll-mt-1"
              >
                <p className="px-3 pb-0.5 pt-2 font-mono text-[11px] font-bold text-th-gold" aria-hidden>
                  {L}
                </p>
                <ul className="pb-1">
                  {entries.map((g) => (
                    <li key={g.slug}>
                      <MenuRow onGo={() => navigate("category", { id: family.slug, q: g.slug })}>
                        {g.name}
                      </MenuRow>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* city picker (E5): POPULAR cities · DISCOVER MORE alphabetical · catch-all   */
/* -------------------------------------------------------------------------- */

function CityPicker({ navigate }: { navigate: NavigateFn }) {
  const az = useMemo(() => [...CITIES].sort((a, b) => a.name.localeCompare(b.name)), []);
  return (
    <div className="mt-3 grid gap-x-10 gap-y-2 lg:grid-cols-[230px_1fr]">
      <div>
        <Eyebrow>Popular</Eyebrow>
        <ul>
          {POPULAR_CITIES.map((c) => (
            <li key={c.slug}>
              <MenuRow onGo={() => navigate("city", { id: c.slug })}>
                {c.name}
                <span className="ml-2 text-xs text-th-faint">{c.country}</span>
              </MenuRow>
            </li>
          ))}
        </ul>
        <div className="my-2 border-t border-th-line" aria-hidden />
        <button
          type="button"
          onClick={() => navigate("cities")}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-bold text-th-ink transition-colors hover:bg-th-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
        >
          All Cities
          <ArrowRight className="h-4 w-4 text-th-gold" aria-hidden />
        </button>
      </div>
      <div className="min-w-0">
        <Eyebrow>Discover more</Eyebrow>
        <div className="grid max-h-64 grid-cols-2 gap-x-10 overflow-y-auto thin-scrollbar pr-1" aria-label="All cities A to Z">
          <ul className="pb-1">
            {az.slice(0, Math.ceil(az.length / 2)).map((c) => (
              <li key={c.slug}>
                <MenuRow onGo={() => navigate("city", { id: c.slug })}>
                  {c.name}
                  <span className="ml-2 text-xs text-th-faint">{c.country}</span>
                </MenuRow>
              </li>
            ))}
          </ul>
          <ul className="pb-1">
            {az.slice(Math.ceil(az.length / 2)).map((c) => (
              <li key={c.slug}>
                <MenuRow onGo={() => navigate("city", { id: c.slug })}>
                  {c.name}
                  <span className="ml-2 text-xs text-th-faint">{c.country}</span>
                </MenuRow>
              </li>
            ))}
          </ul>
        </div>
        <Eyebrow>Also live</Eyebrow>
        <ul className="flex flex-wrap gap-2 px-1">
          {OTHER_MARKET_CITIES.map((c) => (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => navigate("city", { id: c.slug })}
                className="rounded-full border border-th-line px-3 py-1.5 text-xs font-medium text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                {c.name}, {c.country}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
