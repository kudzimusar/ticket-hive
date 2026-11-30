"use client";

/**
 * R2 public chrome — the footer (teardown fact E1): four columns of ONLY
 * real destinations (zero dead links, zero fake socials) —
 *   Platform (Discover · My Tickets · My Account · Resale · Sell with us),
 *   Popular cities (live city views + All cities),
 *   Help & guides (Help hub · Developer APIs · Corporate portals · the filed
 *   blueprint documents),
 *   Markets & Trust (the existing status/trust lines, kept verbatim).
 * Bottom bar: the existing legal/status line. NO staff entry anywhere in the
 * public footer (D-R3). In the back-of-house workspace the footer swaps its
 * first column for the stakeholder workspace destinations.
 */

import type { NavigateFn } from "@/lib/views";
import { POPULAR_CITIES } from "@/lib/taxonomy";

interface SiteFooterProps {
  navigate: NavigateFn;
  /** TH-CATALOG-INGEST-UX-01 §1: the SSR-computed build badge string
   * ("build <sha8> · <date> · <source>") — the deployed runtime identifies
   * itself; omitted renders nothing (back-compat). */
  buildBadge?: string;
  buildSha?: string;
  previewMode?: boolean;
  /** present only inside the back-of-house workspace */
  workspace?: {
    tabs: { id: string; label: string }[];
    onSelect: (id: string) => void;
    onExit: () => void;
    onSignOut: () => void;
  } | null;
}

function FooterButton({
  label,
  onClick,
  bold,
}: {
  label: string;
  onClick: () => void;
  bold?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex min-h-11 items-center text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill rounded ${
          bold ? "font-semibold text-th-ink" : "text-xs"
        }`}
      >
        {label}
      </button>
    </li>
  );
}

function ColumnHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-th-faint">{children}</p>
  );
}

const BLUEPRINT_DOCS = [
  {
    label: "Venture blueprint (51 views)",
    href: "/blueprint/tickethive-venture-blueprint.html",
  },
  {
    label: "Phase 1 plan (24 views)",
    href: "/blueprint/tickethive-phase1-master-plan.html",
  },
  {
    label: "Phase 0 plan (25 views)",
    href: "/blueprint/tickethive-phase0-master-plan.html",
  },
];

export function SiteFooter({ navigate, buildBadge, buildSha, previewMode, workspace }: SiteFooterProps) {
  return (
    <footer className="mt-auto border-t border-th-line bg-th-deep pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto max-w-6xl px-4 pt-8 pb-5 sm:px-6">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {workspace ? (
            <nav aria-label="Back of house">
              <ColumnHeading>Back of house</ColumnHeading>
              <ul className="text-xs">
                {workspace.tabs.map((t) => (
                  <FooterButton key={t.id} label={t.label} onClick={() => workspace.onSelect(t.id)} />
                ))}
                <FooterButton label="Back to fan site" onClick={workspace.onExit} />
                <FooterButton label="Sign out" onClick={workspace.onSignOut} />
              </ul>
            </nav>
          ) : (
            <nav aria-label="Platform">
              <ColumnHeading>Platform</ColumnHeading>
              <ul className="text-xs">
                <FooterButton label="Discover events" onClick={() => navigate("home")} />
                <FooterButton label="My tickets" onClick={() => navigate("passes")} />
                <FooterButton label="My account" onClick={() => navigate("myaccount")} />
                <FooterButton label="Fan-to-fan resale" onClick={() => navigate("resale")} />
                <FooterButton label="Sell with us" onClick={() => navigate("sell")} />
                <FooterButton bold label="List an event — organizers" onClick={() => navigate("submit")} />
                <FooterButton label="Event import & correction center" onClick={() => navigate("organizer")} />
              </ul>
            </nav>
          )}

          {/* popular cities — live city views */}
          <nav aria-label="Popular cities">
            <ColumnHeading>Popular cities</ColumnHeading>
            <ul className="text-xs">
              {POPULAR_CITIES.map((c) => (
                <FooterButton key={c.slug} label={c.name} onClick={() => navigate("city", { id: c.slug })} />
              ))}
              <FooterButton label="All cities" onClick={() => navigate("cities")} />
            </ul>
          </nav>

          {/* help & guides — real destinations + the filed blueprint documents */}
          <nav aria-label="Help and guides">
            <ColumnHeading>Help & guides</ColumnHeading>
            <ul className="text-xs">
              <FooterButton label="Help hub" onClick={() => navigate("help")} />
              <FooterButton label="Developer APIs" onClick={() => navigate("developer")} />
              <FooterButton label="Corporate portals" onClick={() => navigate("portal")} />
              {BLUEPRINT_DOCS.map((d) => (
                <li key={d.href}>
                  <a
                    href={d.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center rounded text-th-muted transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    {d.label}
                  </a>
                </li>
              ))}
              {!workspace && !previewMode && (
                <li className="pt-2 font-mono text-[10px] text-th-ghost">Evidence: /api/ops/evidence</li>
              )}
            </ul>
          </nav>

          {/* markets & trust — the existing lines, kept verbatim */}
          <div>
            <ColumnHeading>Markets</ColumnHeading>
            <ul className="mb-4 space-y-1.5 text-xs text-th-muted">
              <li>Zimbabwe — Harare · Bulawayo <span className="font-semibold text-th-ok">live</span></li>
              <li>South Africa — Joburg · Cape Town <span className="font-semibold text-th-ok">live</span></li>
              <li>Kenya — Nairobi <span className="font-semibold text-th-ok">live</span> (M-Pesa)</li>
              <li>Nigeria — Lagos · Abuja <span className="font-semibold text-th-ok">live</span> (Flutterwave · Paystack)</li>
              <li>Ghana — Accra <span className="font-semibold text-th-ok">live</span> (MoMo)</li>
              <li>Fan-to-fan resale, capped at face <span className="font-semibold text-th-ok">live</span> (P2-S2)</li>
              <li>Promo codes + split-pay groups <span className="font-semibold text-th-ok">live</span> (P2-S7)</li>
            </ul>
            <ColumnHeading>Trust & principles</ColumnHeading>
            <ul className="space-y-1.5 text-xs text-th-muted">
              <li>All-in pricing, itemized pre-checkout</li>
              <li>Rotating passes — screenshots go stale</li>
              <li>Offline-tolerant gates</li>
              <li>Client money safeguarded, daily recon</li>
              <li>POPIA posture · PCI SAQ-A by architecture</li>
            </ul>
          </div>
        </div>

        <div className="mt-7 flex flex-col items-center justify-between gap-3 border-t border-th-line pt-4 sm:flex-row">
          <p className="text-center text-xs text-th-faint sm:text-left">
            <span className="font-semibold text-th-gold">TicketHive</span> — Phase 1 CLOSED Nov 22, 2026 (4/4 exit criteria, 311 days early) · Phase 2 OPEN · Rule R3: SQLite projects, PostgreSQL rules.
          </p>
          <div className="flex flex-col items-center gap-1 sm:items-end">
            <p className="font-mono text-[10px] text-th-ghost">ZW · ZA · KE · NG · GH live — resale live</p>
            {/* build badge (TH-CATALOG-INGEST-UX-01 §1): the deployed runtime
             * identifies ITSELF — source sha + build stamp, so “which build is
             * live” is answered by the page, not by guesswork. SSR-computed
             * (env > build-info.json > “dev”); the engine agrees via
             * /api/health → build. */}
            {buildBadge ? (
              <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-th-ghost" title="Engine self-report: /api/health → build" data-build-sha={buildSha}>
                {buildBadge}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
