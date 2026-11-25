"use client";

/** R8 ClientPortalView — A0 import anchor; agent A8 replaces with the real
 * per-client branded portal (purchase/upgrade/manage/invoices). */
import type { ViewProps } from "@/lib/views";

export function ClientPortalView({ params, navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">{params.id ? `${decodeURIComponent(params.id)} portal` : "Client portal"}</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          Per-client branded portals — purchase, upgrade, manage tickets and view invoices — land here (R8).
        </p>
        <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">Back to Discover</button>
      </div>
    </div>
  );
}
