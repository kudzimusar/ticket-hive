"use client";

/** R8 DeveloperView — A0 import anchor; agent A9 replaces with the real
 * public API catalog, docs, widgets and sandbox surface. */
import type { ViewProps } from "@/lib/views";

export function DeveloperView({ navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">TicketHive for developers</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          The developer ecosystem — the API catalog, authentication & scopes, rate limits, widgets, sandbox and status — documents here (R8).
        </p>
        <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">Back to Discover</button>
      </div>
    </div>
  );
}
