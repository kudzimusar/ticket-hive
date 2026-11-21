/**
 * TicketHive — the app root (server component, S2: SSR discovery + event
 * pages). The 100-event catalog renders server-side; event pages are
 * URL-driven (`/?event=<slug>`) with server-fetched detail + all-in price
 * preview. Interactive layers (tabs, checkout, consoles) live in the AppShell
 * client component. One route, per the operating baseline.
 */

import { AppShell } from "@/components/app-shell";
import { engineServer } from "@/lib/engine-server";
import type { EventDetail, EventSummary, PriceQuote } from "@/lib/engine";

// on-sale state must never be served stale
export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const params = await searchParams;
  const slug = params.event?.trim() || null;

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
    />
  );
}
