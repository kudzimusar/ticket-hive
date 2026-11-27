/**
 * TicketHive — the app root (server component, S2: SSR discovery + event
 * pages). The 100-event catalog renders server-side; event pages are
 * URL-driven (`/?event=<slug>`) with server-fetched detail + all-in price
 * preview. Interactive layers (tabs, checkout, consoles) live in the AppShell
 * client component. One route, per the operating baseline.
 * Surface separation (2026-11-25): `/?staff=1` opens the back-of-house
 * staff gate — the public menu stays fan-only (TM benchmark).
 */

import { AppShell } from "@/components/app-shell";
import { engineServer } from "@/lib/engine-server";
import { getBuildBadge, getBuildInfo } from "@/lib/build-info";
import type { EventDetail, EventSummary, PriceQuote } from "@/lib/engine";

// on-sale state must never be served stale
export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ event?: string; claim?: string; group?: string; share?: string; t?: string; staff?: string }>;
}) {
  const params = await searchParams;
  const slug = params.event?.trim() || null;
  const claimCode = params.claim?.trim().toUpperCase() || null;
  // P2-S7 (floor row 23): a payer's share deep link — `/?group=&share=&t=` —
  // the claim token is the access; the share surface takes it from here
  const shareLink = params.group && params.share && params.t
    ? { orderId: params.group.trim(), shareId: params.share.trim(), token: params.t.trim() }
    : null;
  // surface separation: `/?staff=1` — the back-of-house entry (the gate
  // cleans the URL after handoff so a refresh lands back on the fan site)
  const staffOpen = params.staff === "1";

  let initialEvents: EventSummary[] | null = null;
  let initialEvent: EventDetail | null = null;
  let initialPreview: PriceQuote | null = null;

  try {
    if (slug) {
      initialEvent = await engineServer<EventDetail>(`/api/events/${encodeURIComponent(slug)}`);
      const tier = initialEvent.tiers[0];
      if (tier) {
        const q = await engineServer<{ quote: PriceQuote }>("/api/pricing/preview", {
          method: "POST",
          body: { slug: initialEvent.slug, tier_id: tier.id, qty: 2, rail: initialEvent.rails[0]?.id },
        });
        initialPreview = q.quote;
      }
    } else {
      const data = await engineServer<{ events: EventSummary[] }>("/api/events");
      initialEvents = data.events;
    }
  } catch {
    // the shell falls back to client-side loading states
    initialEvents = slug ? null : initialEvents;
    initialEvent = null;
  }

  return (
    <AppShell
      initialEvents={initialEvents}
      initialEvent={initialEvent}
      initialPreview={initialPreview}
      eventSlug={slug}
      initialClaimCode={claimCode}
      initialShareLink={shareLink}
      initialStaffOpen={staffOpen}
      buildBadge={getBuildBadge()}
      buildSha={getBuildInfo().sha}
      previewMode={process.env.TH_PREVIEW_MODE === "1"}
    />
  );
}
