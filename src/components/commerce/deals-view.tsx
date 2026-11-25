"use client";

/** R5 DealsView — A0 import anchor; agent A4 replaces with the real deals
 * hub (validated promo-backed offers from live inventory). */
import type { ViewProps } from "@/lib/views";

export function DealsView({ navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">Ticket deals</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          Featured deals and seasonal campaigns land here (R5) — every offer backed by a real, validated promo on live inventory.
        </p>
        <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">Back to Discover</button>
      </div>
    </div>
  );
}
