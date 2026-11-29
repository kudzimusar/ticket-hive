"use client";

/**
 * Demo Studio shared kit — Agent G, TH-CATALOG-INGEST-UX-01-LR01-R2, Task 3-a.
 *
 * Isolated primitives for the private pitch experience. Everything here is
 * read-only presentation over `catalogClient.demoCandidates()` /
 * `catalogClient.demoCandidate(id)` payloads (src/lib/catalog-client.ts —
 * Agent E's typed contract, Agent D's endpoint target).
 *
 * SAFETY INVARIANTS (directive §6 Agent G, §8.3, §11 scenarios 2/5/6/9):
 *  - No import from src/components/fan/fan-journey.tsx, seat-map.tsx or
 *    group-checkout.tsx — the real EventScreen legitimately drives pricing
 *    and checkout APIs; demo previews must never touch them.
 *  - No network calls of any kind happen from this kit or the components
 *    built on it — the ONLY fetches in the Demo Studio are the two
 *    read-only catalog demo endpoints, issued by the section host.
 *  - Artwork comes exclusively from the TicketHive brand library under
 *    /brand and /events (category placeholders) — never third-party or
 *    research-source imagery (rights are UNPROVEN for staged records).
 *  - Mock tiers exist ONLY where DemoCandidateDetail.mock_tiers_allowed is
 *    true; amounts are deterministic fiction, labelled "not an offer".
 *  - Every record string renders as plain text (injection-safe).
 *  - No emojis.
 */

import { ShieldAlert } from "lucide-react";

import { Pill, fmtDatePrecision, type PillTone } from "@/components/catalogue/kit";
import type { DemoStatus } from "@/lib/catalog-client";

/* ================================================================== */
/* Demo status vocabulary (six values — contract-mandated, verbatim)   */
/* ================================================================== */

export const DEMO_STATUS_ORDER: DemoStatus[] = [
  "READY", "INCOMPLETE", "RIGHTS_RESTRICTED", "HISTORICAL_ONLY", "UNSUPPORTED_MARKET", "DEFERRED",
];

export function demoTone(status: DemoStatus): PillTone {
  switch (status) {
    case "READY": return "ok";
    case "INCOMPLETE": return "info";
    case "RIGHTS_RESTRICTED": return "danger";
    case "HISTORICAL_ONLY": return "neutral";
    case "UNSUPPORTED_MARKET": return "warn";
    default: return "gold"; // DEFERRED
  }
}

/** Verbatim, honest status labels — never softened into "coming soon". */
export const STATUS_HINTS: Record<DemoStatus, string> = {
  READY: "Eligible for private research-based preview",
  INCOMPLETE: "Needs data before any preview",
  RIGHTS_RESTRICTED: "Restricted by rights — no preview",
  HISTORICAL_ONLY: "Historical reference only",
  UNSUPPORTED_MARKET: "Market outside approved operating scope — research/demo only",
  DEFERRED: "Deferred for another explicit reason",
};

/* ================================================================== */
/* TicketHive brand-library artwork (category placeholders)            */
/* ================================================================== */

/**
 * Rights-safe category artwork from the TicketHive brand library. The real
 * event pages render organizer-managed covers; demo candidates are research
 * records whose artwork rights are UNPROVEN, so the preview shows a
 * category placeholder from /brand and /events instead — never a source
 * image and never a third-party asset.
 */
const SECTOR_ART: Record<string, string> = {
  music: "/events/art-amapiano.png",
  festival: "/events/art-festival.png",
  sports: "/events/art-sports.png",
  exhibition: "/brand/cat-arts.png",
  awards: "/events/art-theatre.png",
  gala: "/events/art-theatre.png",
};

const FALLBACK_ART = "/brand/pattern-hex.png";

export function sectorArtwork(sector: string | null | undefined): string {
  if (!sector) return FALLBACK_ART;
  return SECTOR_ART[sector] ?? FALLBACK_ART;
}

const SECTOR_LABEL: Record<string, string> = {
  music: "Music", festival: "Festival", sports: "Sports",
  exhibition: "Exhibition", awards: "Awards", gala: "Gala",
};

export function sectorLabel(sector: string | null | undefined): string {
  if (!sector) return "Unclassified sector";
  return SECTOR_LABEL[sector] ?? sector;
}

/* ================================================================== */
/* Deterministic mock seeds (no Date.now, no Math.random — SSR-stable)  */
/* ================================================================== */

/** FNV-1a 32-bit — stable across renders and SSR for mock visuals. */
export function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/* ================================================================== */
/* Market presentation                                                 */
/* ================================================================== */

/** ISO-3166 alpha-2 → display name for the contract's market matrix. */
const COUNTRY_NAMES: Record<string, string> = {
  ZW: "Zimbabwe", ZA: "South Africa", GB: "United Kingdom",
  AU: "Australia", AE: "United Arab Emirates", US: "United States",
  BR: "Brazil", KE: "Kenya", NG: "Nigeria", GH: "Ghana",
};

export function countryLabel(country: string | null | undefined): string {
  if (!country) return "—";
  return COUNTRY_NAMES[country] ?? country;
}

/**
 * Display currency for CLEARLY FICTIONAL mock tiers only (the same market
 * mapping the contract's §3.4 matrix defines). Sourced price observations
 * always carry their own ISO-4217 record fields — never this map.
 */
const MARKET_CCY: Record<string, { code: string; exponent: number }> = {
  ZW: { code: "USD", exponent: 2 },
  ZA: { code: "ZAR", exponent: 2 },
  GB: { code: "GBP", exponent: 2 },
  AU: { code: "AUD", exponent: 2 },
  AE: { code: "AED", exponent: 2 },
  US: { code: "USD", exponent: 2 },
};

export function mockMarketCurrency(country: string | null | undefined): { code: string; exponent: number } {
  if (!country) return { code: "USD", exponent: 2 };
  return MARKET_CCY[country] ?? { code: "USD", exponent: 2 };
}

/* ================================================================== */
/* Clearly fictional mock tiers (mock_tiers_allowed === true only)     */
/* ================================================================== */

export interface MockTier {
  name: string;
  blurb: string;
  /** Integer minor units of `currency` — fictional by construction. */
  amount: number;
  currency: string;
  exponent: number;
}

const MOCK_TIER_SETS: { name: string; blurb: string; base: number }[][] = [
  [
    { name: "Early bird", blurb: "Limited first release", base: 20 },
    { name: "General admission", blurb: "Standing, full programme", base: 35 },
    { name: "VIP table", blurb: "Seated table for four", base: 120 },
  ],
  [
    { name: "Standard", blurb: "General admission", base: 25 },
    { name: "Concession", blurb: "Students and seniors", base: 12 },
    { name: "Premium", blurb: "Closest to the stage", base: 60 },
  ],
  [
    { name: "Tier 1", blurb: "Early entry", base: 30 },
    { name: "Tier 2", blurb: "General entry", base: 45 },
    { name: "Hospitality", blurb: "Lounge and refreshments", base: 150 },
  ],
];

/**
 * Deterministic, clearly-fictional tier set for unpriced candidates where
 * `mock_tiers_allowed` is true. Amounts derive from a stable hash of the
 * candidate id — they are NOT source-observed, NOT an offer, and are
 * labelled as illustrative wherever rendered.
 */
export function mockTiersFor(candidateId: string, country: string | null | undefined): MockTier[] {
  const set = MOCK_TIER_SETS[stableHash(candidateId) % MOCK_TIER_SETS.length];
  const { code, exponent } = mockMarketCurrency(country);
  const jitter = (stableHash(`${candidateId}:${code}`) % 7) - 3; // -3..+3
  return set.map((t) => ({
    name: t.name,
    blurb: t.blurb,
    amount: Math.max(1, t.base + jitter) * 10 ** exponent,
    currency: code,
    exponent,
  }));
}

/* ================================================================== */
/* Honest date/place lines shared by the gallery and the preview       */
/* ================================================================== */

export interface DemoWhenFields {
  date_local?: string | null;
  date_precision?: string | null;
  time_local?: string | null;
  timezone?: string | null;
}

/** "29 Dec 2026 · 19:30 · Africa/Harare" with honest precision and tz. */
export function demoWhenLine(edition: DemoWhenFields | null | undefined): string {
  if (!edition || !edition.date_local) return "No dated edition observed";
  const date = fmtDatePrecision(edition.date_local, edition.date_precision);
  const time = edition.time_local ? ` · ${edition.time_local}` : "";
  const tz = edition.timezone ? ` · ${edition.timezone}` : "";
  return `${date}${time}${tz}`;
}

/** "Harare, Zimbabwe" — country rendered via the market-matrix label. */
export function demoPlaceLine(city: string | null | undefined, country: string | null | undefined): string {
  const c = city?.trim() || null;
  if (!c && !country) return "—";
  if (!c) return countryLabel(country);
  if (!country) return c;
  return `${c}, ${countryLabel(country)}`;
}

/* ================================================================== */
/* Disclosure + illustrative framing (always visible, never skippable) */
/* ================================================================== */

/**
 * The overlay's prominent disclosure banner — the exact mandated wording.
 * Rendered at the top of every demo view and pinned in the overlay header.
 */
export function DemoDisclosure({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-gold">
        Unofficial TicketsHive demonstration — no partnership implied
      </p>
    );
  }
  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-xl border border-th-gold/40 bg-th-gold/10 p-3.5"
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-th-gold" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-th-gold">
          Unofficial TicketsHive demonstration — no partnership implied. PRIVATE DEMO — no
          official partnership, event listing, or ticket sale is represented.
        </p>
        <p className="mt-0.5 text-xs text-th-muted">
          Read-only research record scoped PRIVATE_PREVIEW_ONLY. No inventory exists, no
          pricing or checkout APIs are reachable, and nothing here is publicly listed.
        </p>
      </div>
    </div>
  );
}

/** Gold tag marking every illustrative/fictional panel and figure. */
export function IllustrativeBadge({ label = "Illustrative" }: { label?: string }) {
  return (
    <Pill tone="gold" title="Illustrative presentation — not real data, not an offer">
      {label}
    </Pill>
  );
}
