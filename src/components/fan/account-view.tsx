"use client";

/**
 * R4 AccountView — Sign In / Register. A0 import anchor (honest interim
 * state); agent A3 replaces with the real authentication surface backed by
 * engine sessions. No decorative controls.
 */
import { useState } from "react";
import type { ViewProps } from "@/lib/views";

export function AccountView({ navigate }: ViewProps) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  return (
    <div className="mx-auto max-w-md space-y-6 py-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-th-ink">{mode === "signin" ? "Sign in" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-th-muted">
          {mode === "signin" ? "Your tickets, alerts and favorites in one place." : "One account for buying, transferring and selling."}
        </p>
      </div>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          Real fan accounts are being activated now (R4) — secure sign-in with your own credentials, favorites and ticket alerts.
          Until they land, orders keep working exactly as they do today.
        </p>
        <div className="mt-4 flex justify-center gap-2 text-xs">
          <button onClick={() => setMode(mode === "signin" ? "register" : "signin")} className="font-semibold text-th-gold-text hover:underline">
            {mode === "signin" ? "Create an account instead" : "I already have an account"}
          </button>
        </div>
      </div>
      <button onClick={() => navigate("home")} className="block w-full text-center text-xs font-semibold text-th-muted hover:text-th-ink">
        Continue browsing without an account
      </button>
    </div>
  );
}
