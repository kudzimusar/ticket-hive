"use client";

/** R7 SellLandingView — A0 import anchor; agent A6 replaces with the real
 * seller onboarding/listing/dashboard/FAQ surface. */
import type { ViewProps } from "@/lib/views";

export function SellLandingView({ navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">Sell on TicketHive</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          When you're out, get another fan in. The full selling surface — how-to, guided listing, seller dashboard, payouts and FAQ — lands here (R7).
        </p>
        <button onClick={() => navigate("passes")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">
          List a pass from My Tickets today →
        </button>
      </div>
    </div>
  );
}
