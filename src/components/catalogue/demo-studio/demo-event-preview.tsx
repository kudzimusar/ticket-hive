"use client";

/**
 * Demo event preview — the attendee-facing, READ-ONLY event page for a
 * private demo candidate (Agent G, Task 3-a).
 *
 * VISUAL PARITY, ZERO COMMERCE: this component deliberately mirrors the
 * presentation grammar of the real fan event page (cinematic th-photo hero,
 * category + city badges, event-information dl, tier cards, purchase rail)
 * so a prospect sees exactly what TicketHive would look like — but it is a
 * pure renderer over `DemoCandidateDetail`. It imports nothing from
 * src/components/fan/fan-journey.tsx (or seat-map/group-checkout), performs
 * no fetches, invokes no pricing/hold/checkout/pass APIs, and its single
 * CTA is a permanently disabled demonstration notice.
 *
 * Honesty rules (directive §7.1/§7.4/§7.5, data contract §3.6):
 *  - observed prices are labelled "Source-observed pricing (not an offer)"
 *  - mock tiers appear only when mock_tiers_allowed is true AND no
 *    observations exist — labelled "Illustrative only — not an offer"
 *  - unproven artwork rights → TicketHive brand-library category art
 *  - every value renders as plain text; nothing is link-interpreted
 */

import { Building2, CalendarDays, Lock, MapPin, ShieldCheck, Ticket } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

import {
  asText, fmtDatePrecision, fmtMinorUnits, fmtPriceRange, prettifyEnum, EvidencePill, MarketPill, EditionStatusPill, Pill,
} from "@/components/catalogue/kit";
import type { DemoCandidateDetail } from "@/lib/catalog-client";

import {
  DemoDisclosure, IllustrativeBadge, countryLabel, demoPlaceLine, demoWhenLine,
  mockTiersFor, sectorArtwork, sectorLabel,
} from "@/components/catalogue/demo-studio/demo-kit";
import { DemoQrIllustration } from "@/components/catalogue/demo-studio/demo-qr-illustration";

/* ------------------------------------------------------------------ */
/* small presentational atoms                                          */
/* ------------------------------------------------------------------ */

function MetaRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="flex w-32 shrink-0 items-center gap-1.5 pt-0.5 text-th-faint">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 break-words text-th-ink">{value}</dd>
    </div>
  );
}

/** One observed price rendered like a real tier card — but inert. */
function ObservedPriceCard({
  tierLabel,
  range,
  basis,
  observedAt,
  observedPrecision,
  sourceId,
}: {
  tierLabel: string;
  range: string;
  basis: string | null;
  observedAt: string | null;
  observedPrecision: string | null;
  sourceId: string;
}) {
  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-th-ink">{asText(tierLabel)}</p>
          <p className="mt-0.5 text-xs text-th-faint">
            {basis ? `${prettifyEnum(basis)} basis · ` : ""}observed {fmtDatePrecision(observedAt, observedPrecision)} · {sourceId}
          </p>
        </div>
        <p className="shrink-0 text-right font-outfit text-lg font-bold tabular-nums text-th-ink">{range}</p>
      </div>
    </div>
  );
}

/** One clearly-fictional mock tier — inert, labelled, deterministic. */
function MockTierCard({
  name,
  blurb,
  amount,
}: {
  name: string;
  blurb: string;
  amount: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-th-gold/50 bg-th-gold/5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-th-ink">{name}</p>
          <p className="mt-0.5 text-xs text-th-faint">{blurb}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-outfit text-lg font-bold tabular-nums text-th-ink">{amount}</p>
          <p className="text-[10px] uppercase tracking-wider text-th-gold">Fictional amount</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* the preview                                                         */
/* ------------------------------------------------------------------ */

export interface DemoEventPreviewProps {
  detail: DemoCandidateDetail;
  /** Host hook — links back to the prospect record in the organizations section. */
  onOpenProspect?: (orgExternalId: string, orgName: string) => void;
}

export function DemoEventPreview({ detail, onOpenProspect }: DemoEventPreviewProps) {
  const event = detail.event;
  const edition = detail.edition;
  const org = detail.organization;
  const venue = detail.venue;

  const city = edition?.city ?? event?.city ?? venue?.city ?? null;
  const country = edition?.country ?? event?.country ?? org?.country ?? null;
  const marketScope = edition?.market_scope ?? event?.market_scope ?? null;
  const organizerName = org?.name ?? event?.organizer_name ?? null;
  const sector = event?.sector ?? org?.sector ?? null;

  const observed = detail.pricing;
  const hasObserved = observed.length > 0;
  const showMock = !hasObserved && detail.mock_tiers_allowed;
  const mockTiers = showMock
    ? mockTiersFor(detail.external_id, country)
    : [];

  return (
    <div className="space-y-4">
      <DemoDisclosure />

      {/* ---- cinematic hero (parity with the real event page) ---- */}
      <div className="overflow-hidden rounded-2xl border border-th-line">
        <div className="th-photo relative aspect-[21/9] max-h-72 bg-th-deep">
          {/* TicketHive brand-library category art — research-record artwork
              rights are unproven, so no source imagery is ever shown. */}
          <img
            src={sectorArtwork(sector)}
            alt={`${sectorLabel(sector)} category artwork — TicketHive brand library (not event artwork)`}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-th-bg via-transparent to-transparent" />
          <div className="absolute bottom-4 left-5 right-5">
            <p className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-th-eyebrow">
              Private demo preview — read only
            </p>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge className="border-0 bg-th-gold-fill capitalize text-th-on-gold hover:bg-th-gold-fill">
                {sectorLabel(sector)}
              </Badge>
              {city ? (
                <Badge variant="outline" className="border-th-ink/30 bg-th-bg/60 text-th-ink">
                  {city}
                </Badge>
              ) : null}
              {marketScope ? <MarketPill value={marketScope} /> : null}
              {edition?.status ? <EditionStatusPill value={edition.status} /> : null}
            </div>
            <h1 className="font-outfit text-2xl font-bold text-th-ink sm:text-3xl">
              {detail.candidate_title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-th-soft">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-th-gold" aria-hidden />
                {demoWhenLine(edition)}
              </span>
              {venue?.name ? (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-th-gold" aria-hidden />
                  {venue.name}
                </span>
              ) : null}
            </div>
            {edition?.utc_derived ? (
              <p className="mt-1 font-mono text-[11px] tabular-nums text-th-faint">
                UTC derived only when fully determined: {edition.utc_derived}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        {/* ---- main column ---- */}
        <div className="min-w-0 space-y-5">
          {/* event information — parity dl, honest "not stated" floors */}
          <div className="rounded-xl border border-th-line bg-th-surface p-4">
            <h2 className="mb-3 font-outfit text-base font-semibold text-th-ink">Event information</h2>
            <dl className="grid gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
              <MetaRow icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />} label="Date & time" value={demoWhenLine(edition)} />
              <MetaRow icon={<MapPin className="h-3.5 w-3.5" aria-hidden />} label="Venue" value={venue?.name ?? "No venue observed"} />
              <MetaRow icon={<MapPin className="h-3.5 w-3.5" aria-hidden />} label="City" value={demoPlaceLine(city, country)} />
              <MetaRow icon={<Building2 className="h-3.5 w-3.5" aria-hidden />} label="Organizer" value={organizerName ? asText(organizerName) : "No organizer observed"} />
              <div className="flex items-start gap-2 sm:col-span-2">
                <dt className="flex w-32 shrink-0 items-center gap-1.5 pt-0.5 text-th-faint">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                  Source status
                </dt>
                <dd className="min-w-0 text-th-ink">
                  Research record — no official partnership
                  <span className="mt-0.5 block text-xs text-th-faint">
                    Evidence {event?.evidence_class ? prettifyEnum(event.evidence_class) : "—"} ·
                    prepared {fmtDatePrecision(detail.prepared_at, "DAY")} · {detail.source_id}
                  </span>
                </dd>
              </div>
            </dl>
            {venue ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {venue.verified ? (
                  <Pill tone="ok" title="Location evidence is a verified fact (2+ sources or official)">
                    Verified location
                  </Pill>
                ) : (
                  <Pill tone="info" title="Location evidence is a single observation">
                    Unverified location
                  </Pill>
                )}
                {venue.venue_type ? <Pill tone="neutral">{prettifyEnum(venue.venue_type)}</Pill> : null}
                {venue.capacity_observed != null ? (
                  <Pill tone="neutral" title="Observed capacity — a research fact, not live inventory">
                    Capacity observed {venue.capacity_observed.toLocaleString("en-US")}
                  </Pill>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* ---- pricing: observed facts, sanctioned fiction, or honest gap ---- */}
          {hasObserved ? (
            <section aria-labelledby="demo-observed-pricing">
              <h2 id="demo-observed-pricing" className="mb-1 font-outfit text-lg font-semibold text-th-ink">
                Source-observed pricing (not an offer)
              </h2>
              <p className="mb-3 text-xs text-th-faint">
                Historical price observations from research sources. No inventory, tiers or fees
                are derived from them, and none of these amounts can be purchased.
              </p>
              <div className="space-y-2.5">
                {observed.map((p) => (
                  <ObservedPriceCard
                    key={p.external_id}
                    tierLabel={p.tier_label}
                    range={fmtPriceRange(p)}
                    basis={p.price_basis}
                    observedAt={p.observed_at}
                    observedPrecision={p.observed_at_precision}
                    sourceId={p.source_id}
                  />
                ))}
              </div>
            </section>
          ) : showMock ? (
            <section aria-labelledby="demo-mock-tiers">
              <h2 id="demo-mock-tiers" className="mb-1 flex flex-wrap items-center gap-2 font-outfit text-lg font-semibold text-th-ink">
                Illustrative only — not an offer
                <IllustrativeBadge label="Mock tiers" />
              </h2>
              <p className="mb-3 text-xs text-th-faint">
                No price observations exist for this candidate, and its record permits mock tiers.
                These tiers demonstrate the TicketHive layout only — amounts are fictional and
                derived from no source.
              </p>
              <div className="space-y-2.5">
                {mockTiers.map((t) => (
                  <MockTierCard
                    key={t.name}
                    name={t.name}
                    blurb={t.blurb}
                    amount={fmtMinorUnits(t.amount, t.currency, t.exponent)}
                  />
                ))}
              </div>
            </section>
          ) : (
            <section aria-labelledby="demo-no-pricing">
              <h2 id="demo-no-pricing" className="mb-1 font-outfit text-lg font-semibold text-th-ink">Pricing</h2>
              <div className="rounded-xl border border-dashed border-th-line bg-th-sunken/50 p-4 text-sm text-th-muted">
                No pricing observed for this record and mock tiers are not permitted — the
                limitation is shown instead of a fabricated price (scenario 9).
              </div>
            </section>
          )}

          {/* ---- organizer context ---- */}
          <div className="rounded-xl border border-th-line bg-th-surface p-4">
            <h2 className="mb-3 font-outfit text-base font-semibold text-th-ink">Organizer</h2>
            {org ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-th-ink">{org.name}</p>
                  <Pill tone="neutral">{prettifyEnum(org.org_type)}</Pill>
                  <EvidencePill value={org.evidence_class} />
                  <MarketPill value={org.market_scope} />
                </div>
                <p className="text-xs text-th-muted">
                  {demoPlaceLine(org.city, org.country)} · sector {prettifyEnum(org.sector)} ·
                  lead stage {prettifyEnum(org.lead_stage)} · {org.external_id}
                </p>
                <p className="text-xs text-th-faint">
                  Research record — no official partnership is represented by this preview.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1 border-th-line text-th-soft hover:text-th-ink hover:border-th-gold-fill/50"
                  onClick={() => onOpenProspect?.(org.external_id, org.name)}
                >
                  <Building2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Open prospect record
                </Button>
              </div>
            ) : (
              <p className="text-sm text-th-muted">
                No organization linked to this candidate yet — the research record is the only
                source of truth shown.
              </p>
            )}
          </div>
        </div>

        {/* ---- purchase rail equivalent — permanently inert ---- */}
        <div className="h-fit space-y-4 lg:sticky lg:top-4">
          <Card className="border-th-line bg-th-surface">
            <CardContent className="p-5">
              <h3 className="mb-3 font-outfit text-base font-semibold text-th-ink">Checkout (disabled)</h3>
              <p className="mb-4 text-[11px] leading-relaxed text-th-faint">
                On an authorized TicketHive event this rail would show the all-in price preview
                (ticket + fees + payment cost, itemized before checkout), a server-authoritative
                hold with a live countdown, and payment-rail selection.
              </p>
              {/* The single CTA: permanently disabled, no onClick, no API path. */}
              <Button
                className="h-11 w-full bg-th-gold-fill font-semibold text-th-on-gold hover:bg-th-gold-strong"
                disabled
                aria-disabled="true"
              >
                <Lock className="mr-2 h-4 w-4" aria-hidden />
                Demonstration only — ticket sales are disabled in private preview
              </Button>
              <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-th-faint">
                <Ticket className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                No order, hold, pass, payment intent or webhook can be created from this preview
                (scenario 6). This button has no handler by construction.
              </p>
              <Separator className="my-4 bg-th-pill" />
              <DemoQrIllustration seed={detail.external_id} />
            </CardContent>
          </Card>

          <div className="rounded-xl border border-th-line bg-th-sunken/50 p-3.5 text-xs leading-relaxed text-th-muted">
            <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
              Market scope
            </p>
            {marketScope === "RESEARCH_ONLY"
              ? "RESEARCH_ONLY — this market is an approved diaspora research market. Private demo only; live-market sales are prohibited."
              : marketScope
                ? `${prettifyEnum(marketScope)} — in approved operating scope, but this record itself is still PRIVATE_PREVIEW_ONLY.`
                : "Market scope not recorded."}
            {country ? <span className="mt-1 block text-th-faint">{countryLabel(country)} · {country}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
