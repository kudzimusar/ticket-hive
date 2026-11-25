"use client";

/** R5 GiftCardsView — A0 import anchor; agent A4 replaces with the real
 * catalog/purchase/balance surface (liability-model backed). */
import type { ViewProps } from "@/lib/views";

export function GiftCardsView({ navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">Gift cards</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          Give live entertainment. Gift-card purchase, balance check and event-branded cards are landing here (R5) on a proper
          balance/liability model — never a fake number.
        </p>
        <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">Back to Discover</button>
      </div>
    </div>
  );
}
