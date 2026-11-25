"use client";

/**
 * R7 GuidedListing (agent A6, facts E13/E14) — "check your tickets for
 * instant listings". Loads the fan's REAL passes and grades each against the
 * engine's listing-eligibility rules (ACTIVE pass · event resale enabled ·
 * on-sale window · not started · no open listing), showing the honest
 * verdict per pass. The listing itself is NOT duplicated here: every
 * "List" target deep-links the My passes view, where the existing
 * SellPassDialog runs the actual capped POST /api/resale/list flow.
 */
import { useEffect, useState } from "react";
import {
  ArrowRight, Check, Clock, ListPlus, Loader2, ShieldAlert, Ticket,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EngineError, fmtMinor, type DisplayPass, type OrderView, type ResaleListing } from "@/lib/engine";
import { fanFetch, getFanSession } from "@/lib/fan-auth";
import type { NavigateFn } from "@/lib/views";

import { ErrorBanner, goSignIn, useFanSignedIn } from "./sell-kit";

interface EventDetailLite {
  title: string;
  transfer_enabled: boolean;
  status: string;
  starts_at: string;
  currency: string;
  tiers: { id: string; name: string; price_minor: number }[];
}

interface PassVerdict {
  rightId: string;
  order: OrderView;
  display: DisplayPass | null;
  event: EventDetailLite | null;
  openListing: ResaleListing | null;
  eligible: boolean;
  reason: string;
  faceMinor: number | null;
  tierName: string | null;
}

/** The engine's listing rules, graded fan-side for the instant check. */
function gradePass(
  order: OrderView,
  display: DisplayPass | null,
  event: EventDetailLite | null,
  openListing: ResaleListing | null,
): PassVerdict {
  const tier = display ? event?.tiers.find((t) => t.id === display.tier_id) ?? null : null;
  const faceMinor = tier?.price_minor ?? null;
  let eligible = false;
  let reason = "Ready to list";
  if (!display) {
    reason = "Pass details unavailable — try again";
  } else if (display.status !== "ACTIVE") {
    reason = `Pass is ${display.status} — only ACTIVE passes may be listed`;
  } else if (openListing) {
    reason = openListing.state === "RESERVED" ? "Reserved by a buyer right now" : "Already listed on the marketplace";
  } else if (!event) {
    reason = "Event details unavailable — try again";
  } else if (!event.transfer_enabled) {
    reason = "Resale disabled by the organizer for this event";
  } else if (event.status !== "ON_SALE") {
    reason = `Event is ${event.status} — resale rides the on-sale window`;
  } else if (new Date(event.starts_at).getTime() < Date.now()) {
    reason = "Event already started — listings close at showtime";
  } else {
    eligible = true;
  }
  return { rightId: display?.right_id ?? order.passes[0]?.right_id ?? "", order, display, event, openListing, eligible, reason, faceMinor, tierName: tier?.name ?? null };
}

/** The data walk: my orders + the live display pass (status + tier) + my
 * listings + per-event detail (the transfer flag and tier face) — one
 * verdict per pass. */
async function gradeMyPasses(): Promise<PassVerdict[]> {
  const ordersData = await fanFetch<{ orders: OrderView[] }>("/api/orders");
  const listingsData = await fanFetch<{ listings: ResaleListing[] }>("/api/resale/my-listings");
  const openByRight = new Map<string, ResaleListing>();
  for (const l of listingsData.listings) {
    if (l.state === "LISTED" || l.state === "RESERVED") openByRight.set(l.right_id, l);
  }
  const paid = ordersData.orders.filter((o) => o.state === "PAID_ISSUED");
  const rightIds = paid.flatMap((o) => o.passes.map((p) => p.right_id));
  const [displays, eventCache] = await Promise.all([
    Promise.all(
      rightIds.map((rightId) =>
        fanFetch<DisplayPass>(`/api/passes/${rightId}/display`).catch(() => null),
      ),
    ),
    (async () => {
      const cache = new Map<string, EventDetailLite | null>();
      await Promise.all(
        [...new Set(paid.map((o) => o.event.slug))].map(async (slug) => {
          try {
            cache.set(slug, await fanFetch<EventDetailLite>(`/api/events/${slug}`));
          } catch {
            cache.set(slug, null);
          }
        }),
      );
      return cache;
    })(),
  ]);
  return paid.flatMap((order) =>
    order.passes.map((p) => {
      const display = displays.find((d) => d?.right_id === p.right_id) ?? null;
      return gradePass(order, display, eventCache.get(order.event.slug) ?? null, openByRight.get(p.right_id) ?? null);
    }),
  );
}

export function GuidedListing({ navigate }: { navigate: NavigateFn }) {
  const session = useFanSignedIn();
  const [verdicts, setVerdicts] = useState<PassVerdict[] | null>(null);
  const [pageError, setPageError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    if (!getFanSession()) return;
    let cancelled = false;
    gradeMyPasses()
      .then((v) => {
        if (cancelled) return;
        setVerdicts(v);
        setPageError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setVerdicts([]);
        setPageError(
          e instanceof EngineError
            ? { code: e.code, message: e.message }
            : { code: "REQUEST_FAILED", message: e instanceof Error ? e.message : "failed to check your passes" },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (!session) {
    return (
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-6 sm:p-8 text-center space-y-3">
          <Ticket className="h-10 w-10 mx-auto text-th-gold" aria-hidden />
          <h3 className="font-outfit text-lg font-semibold text-th-ink">Sign in to check your tickets</h3>
          <p className="text-sm text-th-muted max-w-md mx-auto">
            We check every pass you hold against the resale rules — active, resale-enabled, not started — and surface the
            ones you can list right now.
          </p>
          <Button
            className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
            onClick={() => goSignIn(navigate)}
          >
            Sign in to sell <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
          </Button>
        </CardContent>
      </Card>
    );
  }

  const eligibleCount = verdicts?.filter((v) => v.eligible).length ?? 0;

  return (
    <div className="space-y-3">
      {pageError && <ErrorBanner error={pageError} />}
      {verdicts === null ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-8 flex items-center justify-center text-th-faint">
          <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> Checking your tickets…
        </div>
      ) : verdicts.length === 0 ? (
        <div className="text-center rounded-2xl border border-dashed border-th-line px-4 py-10">
          <Ticket className="h-9 w-9 text-th-ghost mx-auto mb-3" aria-hidden />
          <p className="text-th-soft font-outfit text-lg">No paid passes to check yet</p>
          <p className="text-sm text-th-faint mt-1 max-w-sm mx-auto">
            Buy a ticket on TicketHive and it lands here the moment it is eligible to resell.
          </p>
          <Button variant="outline" className="mt-4 h-11 border-th-line text-th-soft hover:bg-th-gold-fill/10" onClick={() => navigate("home")}>
            Browse events <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
          </Button>
        </div>
      ) : (
        <>
          <p className="text-xs text-th-faint">
            {verdicts.length} pass{verdicts.length === 1 ? "" : "es"} checked against the resale rules —{" "}
            <span className="text-th-ok-soft font-medium">{eligibleCount} ready to list</span>
          </p>
          <ul className="space-y-2">
            {verdicts.map((v) => {
              const ccy = v.order.event.currency;
              return (
                <li
                  key={v.rightId}
                  className={`rounded-xl border bg-th-surface px-3.5 py-3 flex flex-wrap sm:flex-nowrap items-center gap-3 ${
                    v.eligible ? "border-th-ok/40" : "border-th-line"
                  }`}
                >
                  <img
                    src={v.order.event.cover}
                    alt=""
                    loading="lazy"
                    className="hidden sm:block h-10 w-16 rounded-md object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-th-ink truncate font-medium">{v.order.event.title}</p>
                    <p className="text-[11px] text-th-faint font-mono">
                      {v.order.event.city} · {v.tierName ?? ""}
                      {v.faceMinor !== null ? ` · face (your cap) ${fmtMinor(v.faceMinor, ccy)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {v.eligible ? (
                      <>
                        <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">
                          <Check className="h-3 w-3" aria-hidden /> Eligible
                        </Badge>
                        <Button
                          size="sm"
                          className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
                          onClick={() => navigate("passes")}
                          title="Opens My passes — the Sell button on the pass card runs the capped listing"
                        >
                          <ListPlus className="h-4 w-4" aria-hidden />
                          <span className="ml-1.5">List this pass</span>
                        </Button>
                      </>
                    ) : (
                      <span className="max-w-[16rem] sm:max-w-xs text-[11px] text-th-faint flex items-center gap-1.5">
                        {v.openListing ? (
                          <Clock className="h-3.5 w-3.5 shrink-0 text-th-warn" aria-hidden />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-th-ghost" aria-hidden />
                        )}
                        {v.reason}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-th-ghost font-mono">
            Listing runs in My passes (Sell on the pass card) — the same capped, fail-closed flow; this check never lists
            on its own.
          </p>
        </>
      )}
    </div>
  );
}
