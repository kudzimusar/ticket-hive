"use client";

/**
 * R5 DealsView (agent A4) — the deals hub backed by validated promos (fact
 * E16): every card is a REAL active promo code joined to its live event,
 * priced through the same all-in quote the fan pays at checkout. Seasonal
 * section only renders when real promo windows are actually closing. Empty
 * state is honest — nothing is invented.
 */
import { useEffect, useState } from "react";
import {
  ArrowRight, BadgePercent, CalendarClock, Check, Copy, Loader2, MapPin, Ticket, TrendingDown,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EngineError, engineFetch, fmtMinor, fmtMinorRetail, fmtDate, type MarketCode } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";

/* ---------------- engine shapes ---------------- */

interface DealView {
  promo_id: string;
  promo: {
    code: string;
    kind: "PERCENT" | "FIXED_MINOR";
    value: number;
    funded_by: "PROMOTER" | "PLATFORM";
    per_fan_limit: number;
    min_qty: number;
    redemptions_remaining: number;
  };
  event: {
    id: string;
    slug: string;
    title: string;
    city: string;
    venue: string;
    starts_at: string;
    cover: string;
    market: MarketCode;
    currency: string;
  };
  tier: { id: string; name: string; price_minor: number };
  list_from_minor: number;
  discounted_from_minor: number;
  saving_minor: number;
  ends_at: string;
}

function promoLine(d: DealView): string {
  if (d.promo.kind === "PERCENT") return `${Math.round(d.promo.value / 100)}% off tickets`;
  return `${fmtMinor(d.promo.value, d.event.currency)} off tickets`;
}

function DealCard({ deal, navigate }: { deal: DealView; navigate: ViewProps["navigate"] }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(deal.promo.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable — the code is visible to read */
    }
  };
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-th-line bg-th-surface">
      <div className="flex items-center justify-between gap-2 border-b border-th-line bg-th-sunken px-4 py-3">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-th-soft">
          <BadgePercent className="h-3.5 w-3.5 text-th-gold" aria-hidden /> {promoLine(deal)}
        </span>
        <button
          onClick={() => void copy()}
          className="inline-flex min-h-11 items-center gap-1 rounded-full border border-th-line bg-th-surface px-3 font-mono text-xs font-semibold tracking-wider text-th-ink transition-colors hover:border-th-gold-fill"
          aria-label={`Copy code ${deal.promo.code}`}
        >
          {deal.promo.code}
          {copied ? <Check className="h-3.5 w-3.5 text-th-ok" aria-hidden /> : <Copy className="h-3.5 w-3.5 text-th-faint" aria-hidden />}
        </button>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h2 className="text-sm font-semibold text-th-ink">{deal.event.title}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-th-faint">
          <span className="flex items-center gap-1">
            <MapPin className="h-3 w-3" aria-hidden /> {deal.event.city}
          </span>
          <span className="flex items-center gap-1">
            <CalendarClock className="h-3 w-3" aria-hidden /> {fmtDate(deal.event.starts_at)}
          </span>
        </p>
        <div className="mt-3 flex items-end justify-between gap-2">
          <div>
            <p className="text-[11px] text-th-faint">All-in from ({deal.tier.name})</p>
            <p className="text-xl font-bold text-th-ink">
              {fmtMinorRetail(deal.discounted_from_minor, deal.event.currency)}
              <span className="ml-1.5 align-middle text-xs font-normal text-th-faint line-through">
                {fmtMinorRetail(deal.list_from_minor, deal.event.currency)}
              </span>
            </p>
          </div>
          <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">
            <TrendingDown className="mr-1 h-3 w-3" aria-hidden /> save {fmtMinor(deal.saving_minor, deal.event.currency)}
          </Badge>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-th-muted">
          Apply code <span className="font-mono font-semibold text-th-ink">{deal.promo.code}</span> at checkout{deal.promo.min_qty > 1 ? ` on ${deal.promo.min_qty}+ tickets` : ""} —
          the discount shows as its own line before you pay.
        </p>
        <p className="mt-1.5 text-[11px] text-th-faint">
          {deal.promo.redemptions_remaining} redemptions left · ends {fmtDate(deal.ends_at)}
        </p>
        <Button
          onClick={() => navigate("event", { id: deal.event.slug })}
          variant="outline"
          className="mt-4 h-11 w-full border-th-line bg-th-sunken text-th-ink hover:bg-th-surface"
        >
          <Ticket className="mr-1.5 h-4 w-4" aria-hidden /> Get tickets <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function DealsView({ navigate }: ViewProps) {
  const [deals, setDeals] = useState<DealView[]>([]);
  const [seasonal, setSeasonal] = useState<DealView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const d = await engineFetch<{ deals: DealView[]; seasonal: DealView[] }>("/api/deals");
      setDeals(d.deals);
      setSeasonal(d.seasonal);
      setError(null);
    } catch (e) {
      setError(e instanceof EngineError ? e.message : e instanceof Error ? e.message : "could not load deals");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-6">
      {/* header */}
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">Deals</p>
        <h1 className="mt-1 font-outfit text-2xl font-bold text-th-ink sm:text-3xl">Ticket deals</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-th-muted">
          Real promo codes on live events — every price below is the same all-in quote you pay at checkout. Copy the
          code, apply it on the event page, and the discount appears as its own line before payment.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-th-line bg-th-surface p-10 text-xs text-th-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Loading live deals…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-th-danger/50 bg-th-danger/10 p-5 text-sm text-th-danger-soft">
          {error} —{" "}
          <button onClick={() => void load()} className="font-semibold underline">
            retry
          </button>
        </div>
      ) : deals.length === 0 ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-8 text-center">
          <BadgePercent className="mx-auto h-5 w-5 text-th-faint" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-th-ink">No active deals right now</p>
          <p className="mt-1 text-xs text-th-muted">
            Deals appear when promoters run validated promo codes — this list reads the live promo table, so nothing
            here is invented.
          </p>
          <button onClick={() => navigate("home")} className="mt-3 text-xs font-semibold text-th-gold-text hover:underline">
            Browse events instead
          </button>
        </div>
      ) : (
        <>
          <section aria-label="Featured deals" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {deals.map((d) => (
              <DealCard key={d.promo_id} deal={d} navigate={navigate} />
            ))}
          </section>

          {seasonal.length > 0 && (
            <section aria-label="Seasonal deals" className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-th-ink">Seasonal — closing soon</h2>
                <Badge className="border-th-warn/40 bg-th-warn/10 text-[10px] font-semibold uppercase tracking-wide text-th-warn-soft">
                  Windows ending within 45 days
                </Badge>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {seasonal.map((d) => (
                  <DealCard key={`s-${d.promo_id}`} deal={d} navigate={navigate} />
                ))}
              </div>
            </section>
          )}

          <p className="text-[11px] leading-relaxed text-th-faint">
            How it works: pick the event, choose tickets, paste the code in the promo field at checkout. Codes are
            budget-capped and per-fan limited — when a budget is spent the deal disappears from this page. Insurance
            and travel bundles are intentionally absent: they stay gated until real external transactions exist.
          </p>
        </>
      )}
    </div>
  );
}
