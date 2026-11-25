"use client";

/** R5 VipView — A0 import anchor; agent A4 replaces with the real package
 * taxonomy (trending / happening soon / meet-&-greet / special access). */
import type { ViewProps } from "@/lib/views";

export function VipView({ navigate }: ViewProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <h1 className="text-2xl font-bold text-th-ink">VIP packages</h1>
      <div className="rounded-xl border border-th-line bg-th-surface p-6 text-center">
        <p className="text-xs leading-relaxed text-th-muted">
          The VIP hub — trending packages, meet-&-greet and special-access experiences — lands here (R5), tied to real event inventory.
        </p>
        <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">Back to Discover</button>
      </div>
    </div>
  );
}
