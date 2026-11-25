"use client";

/**
 * R7 SellLandingView (agent A6, facts E13/E14) — the seller's front door on
 * the EXISTING capped resale engine. Every number quoted here (cap, fee,
 * reserve TTL) is interpolated from GET /api/resale/metrics so the landing
 * can never drift from engine policy. Sections: the hero + how-it-works ·
 * the guided instant-listing check (deep-links My passes, where the real
 * SellPassDialog lists) · the seller dashboard (readiness stepper, listings,
 * metrics) · the 11-question FAQ.
 */
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight, BadgePercent, HandCoins, ListPlus, Loader2, Minus, Repeat, Tag, Timer,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { engineFetch, type ResaleMetrics } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";

import { SellFaq } from "./sell-faq";
import { GuidedListing } from "./guided-listing";
import { SellerDashboard } from "./seller-dashboard";
import { policySummary } from "./sell-kit";

const STEPS = [
  {
    icon: ListPlus,
    title: "List",
    body: (p: ReturnType<typeof policySummary>) => (
      <>
        Pick an eligible pass in My passes, set your ask — at most {p.capPct}% of face — and it lists on the marketplace
        instantly. Listing is free; while listed your pass is fail-closed at the gate.
      </>
    ),
  },
  {
    icon: Tag,
    title: "Sell",
    body: (p: ReturnType<typeof policySummary>) => (
      <>
        A buyer reserves (captcha-gated, locked to them for {p.ttl}) and pays the all-in price on the same rails as a
        primary order. On capture a fresh pass reissues to them — your rotating code dies.
      </>
    ),
  },
  {
    icon: HandCoins,
    title: "Get paid",
    body: (p: ReturnType<typeof policySummary>) => (
      <>
        Proceeds — your ask minus the {p.feePct}% resale fee — credit to your seller payable balance the moment payment
        captures, ledger-exact. Verify your bank once and payouts release to it.
      </>
    ),
  },
];

export function SellLandingView({ navigate }: ViewProps) {
  const [metrics, setMetrics] = useState<ResaleMetrics | null>(null);
  const [metricsError, setMetricsError] = useState(false);
  const instantRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    engineFetch<ResaleMetrics>("/api/resale/metrics")
      .then((m) => { if (!cancelled) setMetrics(m); })
      .catch(() => { if (!cancelled) setMetricsError(true); });
    return () => { cancelled = true; };
  }, []);

  const p = policySummary(metrics ? metrics.policy : null);

  return (
    <div className="mx-auto max-w-6xl space-y-8 py-6 px-4 sm:px-6">
      {/* ---------------- hero ---------------- */}
      <section className="space-y-4">
        <p className="text-[11px] uppercase tracking-[0.16em] text-th-eyebrow font-mono">TicketHive resale</p>
        <h1 className="font-outfit text-3xl sm:text-4xl font-bold text-th-ink leading-tight">
          Sell on TicketHive — when you&apos;re out, get another fan in
        </h1>
        <p className="text-sm sm:text-base text-th-muted max-w-2xl leading-relaxed">
          Plans change; your ticket shouldn&apos;t go to waste. List it on the fan-to-fan marketplace, capped at what you
          paid, paid out on the same ledger that sells every primary ticket. No scalping, no shady meetups, no dead
          links — just another fan in your seat.
        </p>

        {/* the policy strip — every figure from the live engine policy */}
        <div className="flex flex-wrap gap-2.5 text-xs">
          {metricsError ? (
            <span className="rounded-full border border-th-line bg-th-surface px-3 py-1.5 text-th-faint font-mono">
              policy unavailable — the engine did not answer
            </span>
          ) : !metrics ? (
            <span className="rounded-full border border-th-line bg-th-surface px-3 py-1.5 text-th-faint font-mono inline-flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> loading resale policy…
            </span>
          ) : (
            [
              { icon: Tag, text: `asks capped at ${p.capPct}% of face — recover, never profit` },
              { icon: Minus, text: `${p.feePct}% resale fee, only when it sells` },
              { icon: BadgePercent, text: "listing is free — no listing fee, ever" },
              { icon: Timer, text: `buyer reserve holds the listing for ${p.ttl}` },
            ].map((chip) => (
              <span
                key={chip.text}
                className="rounded-full border border-th-line bg-th-surface px-3 py-1.5 text-th-soft inline-flex items-center gap-1.5"
              >
                <chip.icon className="h-3.5 w-3.5 text-th-gold" aria-hidden /> {chip.text}
              </span>
            ))
          )}
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <Button
            className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
            onClick={() => instantRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            Check your tickets for instant listings <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
          </Button>
          <Button variant="outline" className="h-11 border-th-line text-th-soft hover:bg-th-gold-fill/10" onClick={() => navigate("resale")}>
            <Repeat className="h-4 w-4 mr-1.5" aria-hidden /> Browse the marketplace
          </Button>
        </div>
      </section>

      {/* ---------------- how it works ---------------- */}
      <section aria-label="How selling works" className="space-y-3">
        <h2 className="font-outfit text-xl font-semibold text-th-ink">How it works</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <Card key={s.title} className="border-th-line bg-th-surface">
              <CardContent className="p-4 sm:p-5 space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-th-gold-fill/50 bg-th-gold-fill/10">
                    <s.icon className="h-4.5 w-4.5 text-th-gold" aria-hidden />
                  </span>
                  <span className="font-mono text-[11px] text-th-eyebrow">STEP {i + 1}</span>
                  <span className="font-outfit text-lg font-semibold text-th-ink">{s.title}</span>
                </div>
                <p className="text-sm text-th-muted leading-relaxed">{s.body(p)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* ---------------- instant listings check ---------------- */}
      <section ref={instantRef} aria-label="Your instant listings" className="space-y-3 scroll-mt-24">
        <div>
          <h2 className="font-outfit text-xl font-semibold text-th-ink">Your instant listings</h2>
          <p className="text-sm text-th-muted mt-0.5">
            We check every pass you hold against the engine&apos;s resale rules and surface the ones ready to list right
            now.
          </p>
        </div>
        <GuidedListing navigate={navigate} />
      </section>

      {/* ---------------- the seller dashboard ---------------- */}
      <section aria-label="Seller dashboard" className="space-y-3">
        <div>
          <h2 className="font-outfit text-xl font-semibold text-th-ink">Seller dashboard</h2>
          <p className="text-sm text-th-muted mt-0.5">
            Payout readiness (bank, tax, the two-deposit verification), your listings and proceeds, and the marketplace
            metrics — one place.
          </p>
        </div>
        <SellerDashboard navigate={navigate} onViewPasses={() => navigate("passes")} />
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section aria-label="Selling FAQ" className="space-y-3">
        <div>
          <h2 className="font-outfit text-xl font-semibold text-th-ink">Selling FAQ</h2>
          <p className="text-sm text-th-muted mt-0.5">Eleven honest answers — the same rules the engine enforces.</p>
        </div>
        <SellFaq policy={metrics ? metrics.policy : null} />
      </section>
    </div>
  );
}
