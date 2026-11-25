"use client";

/**
 * R3 CitiesView — the full A–Z market directory (E5): popular cities +
 * alphabetical DISCOVER MORE + other live markets. A0 anchor; A2 upgrades.
 */
import { CITIES, OTHER_MARKET_CITIES, POPULAR_CITIES } from "@/lib/taxonomy";
import type { ViewProps } from "@/lib/views";

export function CitiesView({ navigate }: ViewProps) {
  const az = [...CITIES].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-th-ink">Cities</h1>
        <p className="text-sm text-th-muted">Every TicketHive market city — Zimbabwe & South Africa live now, more on licensing gates.</p>
      </div>
      <section aria-label="Popular cities">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-th-faint">Popular</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {POPULAR_CITIES.map((c) => (
            <button key={c.slug} onClick={() => navigate("city", { id: c.slug })}
              className="rounded-xl border border-th-line bg-th-surface p-4 text-left transition-colors hover:bg-th-sunken">
              <p className="text-sm font-semibold text-th-ink">{c.name}</p>
              <p className="text-xs text-th-muted">{c.country}</p>
            </button>
          ))}
        </div>
      </section>
      <section aria-label="All cities A to Z">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-th-faint">Discover more</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
          {az.map((c) => (
            <button key={c.slug} onClick={() => navigate("city", { id: c.slug })}
              className="min-h-11 text-left text-sm text-th-muted transition-colors hover:text-th-ink hover:underline">
              {c.name}
            </button>
          ))}
        </div>
      </section>
      <section aria-label="Other live markets">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-th-faint">Also live</h2>
        <div className="flex flex-wrap gap-2">
          {OTHER_MARKET_CITIES.map((c) => (
            <button key={c.slug} onClick={() => navigate("city", { id: c.slug })}
              className="rounded-full border border-th-line px-3 py-1.5 text-xs font-medium text-th-muted transition-colors hover:text-th-ink">
              {c.name}, {c.country}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
