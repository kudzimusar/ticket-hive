"use client";

/**
 * Demo pitch summary — a rights-safe, copy/exportable summary for the
 * private demo candidate (Agent G, Task 3-a).
 *
 * The summary is deliberately honest: it states the research provenance,
 * the evidence class, the absence of any authorization, and frames the
 * TicketHive capabilities as FUTURE work contingent on authorization —
 * never as an existing partnership (directive §6 Agent G, scenario 2:
 * "No unrecorded contact or partnership claim should appear").
 *
 * Exports are CLIENT-SIDE ONLY: "Copy summary" uses the async clipboard
 * API, "Download .md" builds a Blob and triggers a local download. No
 * server writes, no catalogue endpoints, no telemetry.
 */

import { useCallback, useState } from "react";
import { Check, Copy, Download, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

import { EvidencePill, MarketPill, asText, fmtDatePrecision, fmtPriceRange, prettifyEnum } from "@/components/catalogue/kit";
import type { DemoCandidateDetail } from "@/lib/catalog-client";

import { DemoDisclosure, demoPlaceLine, demoWhenLine, sectorLabel } from "@/components/catalogue/demo-studio/demo-kit";

/* ------------------------------------------------------------------ */
/* the markdown document (pure, plain text, injection-safe)            */
/* ------------------------------------------------------------------ */

export function buildSummaryMarkdown(detail: DemoCandidateDetail): string {
  const event = detail.event;
  const edition = detail.edition;
  const org = detail.organization;
  const venue = detail.venue;
  const city = edition?.city ?? event?.city ?? venue?.city ?? null;
  const country = edition?.country ?? event?.country ?? org?.country ?? null;
  const lines: string[] = [];

  lines.push(`# TicketHive pitch summary — ${detail.candidate_title}`);
  lines.push("");
  lines.push("PRIVATE DEMO — TicketHive demonstration preview. No official partnership, event listing, or ticket sale is represented.");
  lines.push("");
  lines.push("## Organization and event context");
  lines.push(`- Candidate: ${detail.candidate_title} (${detail.external_id}, event ${detail.event_id})`);
  if (org) {
    lines.push(`- Organization: ${org.name} (${org.external_id}) — ${prettifyEnum(org.org_type)}, ${prettifyEnum(org.sector)} sector, ${demoPlaceLine(org.city, org.country)}`);
    lines.push(`- Lead stage: ${prettifyEnum(org.lead_stage)} · priority ${prettifyEnum(org.priority)}`);
  } else {
    lines.push("- Organization: none linked in the research registry yet");
  }
  if (event) {
    lines.push(`- Event series: ${event.name} (${event.external_id}) — ${sectorLabel(event.sector)}, ${demoPlaceLine(event.city, event.country)}, ${prettifyEnum(event.market_scope)}`);
  }
  if (edition) {
    lines.push(`- Edition: ${edition.edition_label} — ${demoWhenLine(edition)} (${prettifyEnum(edition.status)})`);
  }
  if (venue) {
    lines.push(`- Venue: ${venue.name} (${venue.external_id}) — ${demoPlaceLine(venue.city, venue.country)}${venue.capacity_observed != null ? `, observed capacity ${venue.capacity_observed.toLocaleString("en-US")}` : ""}`);
  }
  lines.push(`- Market scope: ${prettifyEnum(edition?.market_scope ?? event?.market_scope ?? "NOT_RECORDED")}`);
  lines.push("");
  lines.push("## Evidence status");
  lines.push(`- Evidence class: ${prettifyEnum(event?.evidence_class ?? edition?.evidence_class ?? "NOT_RECORDED")} — a research observation, not a confirmed booking.`);
  lines.push(`- Sources: prepared ${fmtDatePrecision(detail.prepared_at, "DAY")} from ${detail.source_id} (${prettifyEnum(detail.demo_status)}: ${detail.status_reason})`);
  if (detail.pricing.length > 0) {
    lines.push(`- Price observations (${detail.pricing.length}) — source-observed facts, not offers:`);
    for (const p of detail.pricing) {
      lines.push(`  - ${p.tier_label}: ${fmtPriceRange(p)} (${prettifyEnum(p.observation_type)}${p.price_basis ? `, ${prettifyEnum(p.price_basis)} basis` : ""}, source ${p.source_id})`);
    }
  } else {
    lines.push("- Price observations: none on record — no price is claimed or offered.");
  }
  lines.push("- Authorization: none on record. No partnership, listing or sale is claimed or implied.");
  lines.push("");
  lines.push("## What TicketHive would power (after authorization)");
  lines.push("- Tiered on-sale with server-authoritative inventory and per-order limits.");
  lines.push("- Holds with a live countdown and captcha gate; unpaid holds release automatically.");
  lines.push("- All-in itemized pricing (ticket + fees + payment cost) before checkout — no drip pricing.");
  lines.push("- Group bookings (4-10) with split payment.");
  lines.push("- Single-use QR passes issued per order.");
  lines.push("- Reseller allocation with per-allocation caps and full inventory conservation.");
  lines.push("- Promoter console: live sales funnel, attendance and settlement reporting.");
  lines.push("");
  lines.push("## Next step");
  lines.push("Request authorization: approach the organizer through the recorded outreach channel and obtain written authorization before any listing, sale or publication.");
  lines.push("");
  lines.push("Scope: PRIVATE_PREVIEW_ONLY. Read-only demonstration record — no commerce, publication or partnership is represented by this summary.");
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* the rendered summary                                                */
/* ------------------------------------------------------------------ */

const POWERS: string[] = [
  "Tiered on-sale with server-authoritative inventory",
  "Holds with a live countdown; unpaid holds release automatically",
  "All-in itemized pricing before checkout — no drip pricing",
  "Group bookings (4–10) with split payment",
  "Single-use QR passes issued per order",
  "Reseller allocation with per-allocation caps",
  "Promoter console: funnel, attendance and settlement reporting",
];

export interface DemoPitchSummaryProps {
  detail: DemoCandidateDetail;
  /** Optional notice hook from the workspace context. */
  onToast?: (msg: string) => void;
}

export function DemoPitchSummary({ detail, onToast }: DemoPitchSummaryProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const markdown = buildSummaryMarkdown(detail);
  const fileName = `tickethive-pitch-${detail.external_id}.md`;

  const copySummary = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setCopyFailed(false);
      onToast?.("Pitch summary copied to clipboard — client-side only.");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyFailed(true);
      onToast?.("Clipboard unavailable in this browser — use Download .md instead.");
    }
  }, [markdown, onToast]);

  const downloadSummary = useCallback(() => {
    // Client-side Blob download — no server writes, no fetch.
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast?.(`Downloaded ${fileName} — generated locally, nothing was stored server-side.`);
  }, [markdown, fileName, onToast]);

  const event = detail.event;
  const edition = detail.edition;
  const org = detail.organization;
  const venue = detail.venue;

  return (
    <div className="space-y-4">
      <DemoDisclosure />

      {/* export actions — client-side only */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="border-th-line" onClick={() => void copySummary()}>
          {copied ? (
            <Check className="mr-1.5 h-3.5 w-3.5 text-th-ok" aria-hidden />
          ) : (
            <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          )}
          Copy summary
        </Button>
        <Button variant="outline" size="sm" className="border-th-line" onClick={downloadSummary}>
          <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Download .md
        </Button>
        <p className="text-[11px] text-th-faint">
          Both actions run entirely in this browser — no server writes.
        </p>
        {copyFailed ? (
          <p className="w-full text-[11px] text-th-warn" role="alert">
            Clipboard access was refused — the Download .md action carries the same content.
          </p>
        ) : null}
      </div>

      {/* document preview */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="space-y-4 p-5">
          <div className="flex items-start gap-2.5">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-th-gold" aria-hidden />
            <div className="min-w-0">
              <h2 className="font-outfit text-lg font-semibold text-th-ink">
                Rights-safe pitch summary
              </h2>
              <p className="text-xs text-th-muted">
                What this document states — and deliberately does not state.
              </p>
            </div>
          </div>

          <section aria-labelledby="pitch-context">
            <h3 id="pitch-context" className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
              1 · Organization and event context
            </h3>
            <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
              {[
                ["Candidate", `${detail.candidate_title} (${detail.external_id})`],
                ["Organization", org ? `${org.name} — ${prettifyEnum(org.org_type)}, ${demoPlaceLine(org.city, org.country)}` : "None linked yet"],
                ["Event series", event ? `${event.name} (${event.external_id}) — ${sectorLabel(event.sector)}` : "None linked"],
                ["Edition", edition ? `${edition.edition_label} · ${demoWhenLine(edition)}` : "No dated edition"],
                ["Venue", venue ? `${venue.name} — ${demoPlaceLine(venue.city, venue.country)}` : "None observed"],
                ["Market", prettifyEnum(edition?.market_scope ?? event?.market_scope ?? "NOT_RECORDED")],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-th-muted">{k}</dt>
                  <dd className="min-w-0 break-words text-right font-mono text-[13px] text-th-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-2 flex flex-wrap gap-2">
              {edition?.market_scope ? <MarketPill value={edition.market_scope} /> : null}
              <EvidencePill value={event?.evidence_class ?? edition?.evidence_class ?? "OBSERVATION"} />
            </div>
          </section>

          <section aria-labelledby="pitch-evidence">
            <h3 id="pitch-evidence" className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
              2 · Evidence status
            </h3>
            <ul className="space-y-1.5 text-sm text-th-muted">
              <li>
                Research observation (class {prettifyEnum(event?.evidence_class ?? edition?.evidence_class ?? "NOT_RECORDED")})
                prepared {fmtDatePrecision(detail.prepared_at, "DAY")} from {detail.source_id} — status{" "}
                {prettifyEnum(detail.demo_status)}: “{detail.status_reason}”.
              </li>
              <li>
                {detail.pricing.length > 0
                  ? `${detail.pricing.length} source-observed price observations on record (facts about the past, not offers).`
                  : "No price observations on record — no price is claimed or offered."}
              </li>
              <li>Authorization: none on record. No partnership, listing or sale is claimed or implied.</li>
            </ul>
          </section>

          <section aria-labelledby="pitch-powers">
            <h3 id="pitch-powers" className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
              3 · What TicketHive would power (after authorization)
            </h3>
            <ul className="grid gap-1.5 text-sm text-th-muted sm:grid-cols-2">
              {POWERS.map((p) => (
                <li key={p} className="flex items-start gap-2">
                  <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-th-gold" />
                  {p}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="pitch-next">
            <h3 id="pitch-next" className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
              4 · Next step — request authorization
            </h3>
            <p className="text-sm text-th-muted">
              Approach {org ? org.name : "the organizer"} through the recorded outreach channel and
              obtain written authorization before any listing, sale or publication. Until then this
              record stays PRIVATE_PREVIEW_ONLY.
            </p>
          </section>

          <p className="border-t border-th-line pt-3 text-[11px] leading-relaxed text-th-faint">
            Scope: {asText(detail.demo_scope)} — read-only demonstration record. No commerce,
            publication or partnership is represented by this summary. {fileName} is generated
            locally in the browser.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
