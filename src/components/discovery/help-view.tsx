"use client";

/**
 * R3 HelpView — the Get Started / help hub (E18 pattern): real topics from
 * the live product, zero dead links. A0 anchor; A2 upgrades to full guide.
 */
import type { ViewProps } from "@/lib/views";

const TOPICS: { title: string; body: string; action?: { label: string; view: Parameters<ViewProps["navigate"]>[0] } }[] = [
  { title: "Buying tickets", body: "Browse, pick seats on the interactive map, and see the ALL-IN price (every fee) before you pay. Holds expire automatically — nothing is charged if you don't finish.", action: { label: "Discover events", view: "home" } },
  { title: "The queue (waiting room)", body: "For hot on-sales you enter a fair lottery queue. Your live position updates in real time; bots are kept out.", action: { label: "Browse what's on sale", view: "home" } },
  { title: "Your passes", body: "Passes live in My Tickets with a rotating secure code — screenshots go stale. Add them to Apple/Google Wallet, or transfer to a friend.", action: { label: "Open My Tickets", view: "passes" } },
  { title: "Fan-to-fan resale", body: "Can't make it? List your pass at or below face value. You keep the proceeds minus the resale fee — prices are capped so fans stay protected.", action: { label: "Open resale", view: "resale" } },
  { title: "Claiming a ticket sent to you", body: "Got a claim code over WhatsApp? Open the claim link, paste the code, and the pass lands in your wallet.", action: { label: "Go to Discover", view: "home" } },
  { title: "Split the cost with friends", body: "Group checkout lets each friend pay their own share of one order before the hold expires.", action: { label: "Start on an event page", view: "home" } },
];

export function HelpView({ navigate }: ViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Get started with TicketHive</h1>
        <p className="text-sm text-th-muted">Everything you need to buy, hold, transfer and sell — Africa's live-entertainment ticketing, all-in priced.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {TOPICS.map((t) => (
          <div key={t.title} className="rounded-xl border border-th-line bg-th-surface p-5">
            <h2 className="text-sm font-semibold text-th-ink">{t.title}</h2>
            <p className="mt-2 text-xs leading-relaxed text-th-muted">{t.body}</p>
            {t.action && (
              <button onClick={() => navigate(t.action!.view)} className="mt-3 text-xs font-semibold text-th-gold-text hover:underline">
                {t.action.label} →
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-th-line bg-th-sunken p-5">
        <h2 className="text-sm font-semibold text-th-ink">Still stuck?</h2>
        <p className="mt-1 text-xs text-th-muted">Tap the Feedback button in the bottom-right corner — messages reach the team directly and are answered.</p>
      </div>
    </div>
  );
}
