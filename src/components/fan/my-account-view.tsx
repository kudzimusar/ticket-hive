"use client";

/**
 * R4 MyAccountView — favorites, ticket alerts, watchlist, reminders. A0
 * import anchor (honest interim state); agent A3 replaces with the real
 * account-scoped surface once sessions are live.
 */
import type { ViewProps } from "@/lib/views";

export function MyAccountView({ navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">My Account</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          Your favorites, ticket alerts, watchlist and reminders live here once fan accounts are active (R4).
        </p>
        <button onClick={() => navigate("account")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">
          Sign in →
        </button>
      </div>
    </div>
  );
}
