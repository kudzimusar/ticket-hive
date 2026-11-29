"use client";

/**
 * Catalogue workspace — the Back-of-House Commercial Intelligence surface
 * (Agent E, TH-CATALOG-INGEST-UX-01-LR01-R2, Task 2-c).
 *
 * The integration lead hosts this as an authorized workspace tab alongside
 * Overview / Promoter / Clients / APIs / Channels / ops (directive §8.1):
 *
 *   import { CatalogueWorkspace } from "@/components/catalogue/catalogue-workspace";
 *   <CatalogueWorkspace role="staff" token={session.token} onToast={notify} />
 *
 * Internal structure: a left-rail section nav on desktop (lg+) and a compact
 * select on mobile, over nine sections — Overview · Organizations · Event
 * Series · Editions · Venues · Intake & Reconciliation · Evidence & Rights ·
 * Outreach · Demo Studio. All data flows through src/lib/catalog-client.ts
 * (the typed contract Agent D implements); every section owns its loading,
 * empty and error states. This workspace never writes to commerce surfaces;
 * admin-gated actions render visible-but-disabled for staff (the engine
 * enforces authorization regardless of what the UI shows).
 */

import { useCallback, useMemo, useState } from "react";
import {
  Building2, CalendarDays, FileSpreadsheet, Handshake, Inbox, Layers,
  LayoutDashboard, MapPin, MonitorPlay, PenLine, ShieldCheck,
} from "lucide-react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import {
  CatalogueProvider, SectionHeader, useCatalogue, type CatalogueContextValue,
} from "@/components/catalogue/kit";
import { OverviewSection } from "@/components/catalogue/overview-section";
import { OrganizationsSection } from "@/components/catalogue/organizations-section";
import { SeriesSection } from "@/components/catalogue/series-section";
import { EditionsSection } from "@/components/catalogue/editions-section";
import { VenuesSection } from "@/components/catalogue/venues-section";
import { IntakeSection } from "@/components/catalogue/intake-section";
import { EvidenceSection } from "@/components/catalogue/evidence-section";
import { OutreachSection } from "@/components/catalogue/outreach-section";
import { DemoStudioSection } from "@/components/catalogue/demo-studio-section";
import { SubmissionsSection } from "@/components/catalogue/submissions-section";
import { EventDraftsSection } from "@/components/catalogue/event-drafts-section";
import type { CatalogRole } from "@/lib/catalog-client";

/* ---------------- section nav ---------------- */

export type CatalogueSectionId =
  | "overview" | "organizations" | "series" | "editions" | "venues"
  | "intake" | "submissions" | "drafts" | "evidence" | "outreach" | "demo";

interface SectionDef {
  id: CatalogueSectionId;
  label: string;
  icon: React.ReactNode;
  blurb: string;
}

const SECTIONS: SectionDef[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" aria-hidden />, blurb: "Research totals, evidence quality and authorization blockers" },
  { id: "organizations", label: "Organizations", icon: <Building2 className="h-4 w-4" aria-hidden />, blurb: "Prospect and promoter directory" },
  { id: "series", label: "Event series", icon: <Layers className="h-4 w-4" aria-hidden />, blurb: "Parent brands with their editions" },
  { id: "editions", label: "Editions", icon: <CalendarDays className="h-4 w-4" aria-hidden />, blurb: "Date-specific research observations" },
  { id: "venues", label: "Venues", icon: <MapPin className="h-4 w-4" aria-hidden />, blurb: "Venue directory with verified locations" },
  { id: "intake", label: "Intake & reconciliation", icon: <FileSpreadsheet className="h-4 w-4" aria-hidden />, blurb: "Workbook imports, validation and staging acceptance" },
  { id: "submissions", label: "Public submissions", icon: <Inbox className="h-4 w-4" aria-hidden />, blurb: "Stakeholder submission queue — review, verify, approve, link identities" },
  { id: "drafts", label: "Event drafts", icon: <PenLine className="h-4 w-4" aria-hidden />, blurb: "Authorized worksheet rows → unpublished organizer-owned drafts → review → publish gate" },
  { id: "evidence", label: "Evidence & rights", icon: <ShieldCheck className="h-4 w-4" aria-hidden />, blurb: "Sources, rights, OCR queue and research tasks" },
  { id: "outreach", label: "Outreach", icon: <Handshake className="h-4 w-4" aria-hidden />, blurb: "Business development pipeline (honest statuses)" },
  { id: "demo", label: "Demo Studio", icon: <MonitorPlay className="h-4 w-4" aria-hidden />, blurb: "Private pitch previews (loads candidates)" },
];

/* ---------------- the workspace ---------------- */

export interface CatalogueWorkspaceProps {
  /** Workspace role — admin unlocks the staging-acceptance actions (server enforced). */
  role: CatalogRole;
  /** Toast hook — the host wires this to its notice surface; optional. */
  onToast?: (msg: string) => void;
  /** Live staff session token; falls back to the role's demo token when omitted. */
  token?: string;
  /** Private-demo shortcut — the integration lead / Agent G wire this to open the Demo Studio. */
  onOpenDemoCandidate?: (candidate: { external_id: string; candidate_title: string }) => void;
}

export function CatalogueWorkspace({
  role,
  onToast,
  token,
  onOpenDemoCandidate,
}: CatalogueWorkspaceProps) {
  const [section, setSection] = useState<CatalogueSectionId>("overview");
  /* integration (task 3-c): deep-link focus for the private-demo journey —
   * the organizations drawer emits onOpenDemoCandidate; the workspace
   * routes it to the Demo Studio section and focuses the candidate. */
  const [demoFocus, setDemoFocus] = useState<string | null>(null);
  const openDemo = useCallback((c: { external_id: string; candidate_title: string }) => {
    setSection("demo");
    setDemoFocus(c.external_id);
  }, []);

  const ctx = useMemo<CatalogueContextValue>(
    () => ({ role, token, onToast, onOpenDemoCandidate: openDemo }),
    [role, token, onToast, openDemo],
  );

  const active = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const selectSection = useCallback((id: CatalogueSectionId) => setSection(id), []);

  return (
    <CatalogueProvider value={ctx}>
      <div className="space-y-4">
        {/* workspace masthead */}
        <SectionHeader
          eyebrow="Back of house — catalogue"
          title="Commercial intelligence"
          description="Research, prospects, editions, venues, evidence and outreach — a bounded upstream registry kept separate from live commerce. Records here are research observations and staged data, never on-sale inventory."
          actions={
            <span className="inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-sunken px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-th-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-th-ok" aria-hidden />
              {role} access
            </span>
          }
        />

        <div className="flex gap-4">
          {/* desktop left rail — section navigation */}
          <nav
            aria-label="Catalogue sections"
            className="hidden w-56 shrink-0 lg:block"
          >
            <ul className="sticky top-4 space-y-1 rounded-xl border border-th-line bg-th-surface p-2">
              {SECTIONS.map((s) => {
                const isActive = s.id === section;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => selectSection(s.id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                        isActive
                          ? "bg-th-sunken font-semibold text-th-ink"
                          : "text-th-muted hover:bg-th-sunken/60 hover:text-th-ink"
                      }`}
                    >
                      <span className={isActive ? "text-th-gold" : "text-th-faint"} aria-hidden>
                        {s.icon}
                      </span>
                      <span className="min-w-0 truncate">{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="min-w-0 flex-1 space-y-4">
            {/* mobile section selector (dropdown/sheet pattern per directive) */}
            <div className="lg:hidden">
              <label htmlFor="catalogue-section" className="sr-only">
                Catalogue section
              </label>
              <Select value={section} onValueChange={(v) => selectSection(v as CatalogueSectionId)}>
                <SelectTrigger id="catalogue-section" className="h-11 w-full border-th-line bg-th-surface">
                  <SelectValue placeholder="Choose a section" />
                </SelectTrigger>
                <SelectContent>
                  {SECTIONS.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      <span className="flex items-center gap-2">
                        <span className="text-th-faint" aria-hidden>{s.icon}</span>
                        {s.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1.5 px-1 text-xs text-th-faint">{active.blurb}</p>
            </div>

            {/* the active section — keyed so each remounts with fresh state */}
            <div key={section}>
              {section === "overview" && <OverviewSection />}
              {section === "organizations" && <OrganizationsSection />}
              {section === "series" && <SeriesSection />}
              {section === "editions" && <EditionsSection />}
              {section === "venues" && <VenuesSection />}
              {section === "intake" && <IntakeSection />}
              {section === "submissions" && <SubmissionsSection />}
              {section === "drafts" && <EventDraftsSection />}
              {section === "evidence" && <EvidenceSection />}
              {section === "outreach" && <OutreachSection />}
              {section === "demo" && (
                <DemoStudioSection focusExternalId={demoFocus} onFocusConsumed={() => setDemoFocus(null)} />
              )}
            </div>
          </div>
        </div>
      </div>
    </CatalogueProvider>
  );
}

/** Convenience export for hosts that want the catalogue context in a hook. */
export { useCatalogue };
