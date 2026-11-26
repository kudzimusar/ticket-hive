"use client";

/**
 * Catalogue section 5 — Venues.
 * Venue directory of observed locations with verified-location badges
 * (verified = location evidence is a verified fact, e.g. official source or
 * 2+ sources). The detail drawer loads the full VenueDetail via the client's
 * venue endpoint: observed address, timezone, capacity, advisory validation
 * conflicts (e.g. differing capacities between sources) and the linked
 * editions observed at this venue. URLs render as plain text only.
 */

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Loader2, RefreshCw, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EditionStatusPill, EmptyState, ErrorState, EvidencePill, FieldRow,
  LoadingRows, MarketPill, Pill, ScrollBox, SectionHeader, asText, fmtDatePrecision,
  prettifyEnum, useCatalogue, COUNTRY_OPTIONS,
} from "@/components/catalogue/kit";
import { catalogClient, type VenueDetail, type VenueSummary } from "@/lib/catalog-client";

/* ---------------- mobile stacked card ---------------- */

function VenueCard({ v, onOpen }: { v: VenueSummary; onOpen: (id: string) => void }) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <button
          type="button"
          onClick={() => onOpen(v.external_id)}
          className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          aria-label={`Open venue record ${v.name}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-th-ink">{v.name}</p>
              <p className="font-mono text-[10px] text-th-faint">{v.external_id} · {prettifyEnum(v.venue_type)}</p>
            </div>
            {v.verified ? (
              <Pill tone="ok" title="Location evidence is a verified fact (official source or 2+ sources)">
                Verified
              </Pill>
            ) : (
              <Pill tone="info" title="Location evidence is a single-source observation">
                Unverified
              </Pill>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <EvidencePill value={v.evidence_class} />
            <Pill tone="neutral">{v.edition_count} editions</Pill>
          </div>
          <p className="mt-2 text-xs text-th-muted">
            {asText(v.city)} · {v.country}
            {v.timezone ? ` · ${v.timezone}` : ""}
            {v.capacity_observed !== null ? ` · capacity ${v.capacity_observed.toLocaleString("en-US")} (observed)` : ""}
          </p>
        </button>
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function VenuesSection() {
  const { role, token } = useCatalogue();

  const [venues, setVenues] = useState<VenueSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // filters
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState<string>("ALL");

  // detail drawer
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<VenueDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.venues(
        { query: query.trim() || undefined, city: city.trim() || undefined, country },
        { role, token },
      );
      setVenues(d.venues);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [query, city, country, role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = useCallback(async (id: string) => {
    setOpenId(id);
    setDetail(null);
    setDetailBusy(true);
    try {
      setDetail(await catalogClient.venue(id, { role, token }));
    } catch {
      setDetail(null);
    } finally {
      setDetailBusy(false);
    }
  }, [role, token]);

  const verifiedCount = venues?.filter((v) => v.verified).length ?? 0;

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Directory"
        title="Venues"
        description="Observed venues with location evidence, timezone and observed capacity. A verified badge marks location facts confirmed by an official source or two or more sources — everything else stays a labeled observation."
        actions={venues ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            {venues.length} venues · {verifiedCount} verified locations
          </span>
        ) : null}
      />

      {/* filter bar */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Label htmlFor="venue-query" className="sr-only">Search venues</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="venue-query"
              className="pl-9"
              placeholder="Search venue name…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="venue-city" className="sr-only">City</Label>
            <Input
              id="venue-city"
              placeholder="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="venue-country" className="sr-only">Country</Label>
            <Select value={country} onValueChange={setCountry}>
              <SelectTrigger id="venue-country" className="w-full">
                <SelectValue placeholder="Country" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All countries</SelectItem>
                {COUNTRY_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingRows rows={6} label="Loading venues" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !venues || venues.length === 0 ? (
        <EmptyState
          title="No venues match"
          message="Adjust the search or filters, or accept a workbook import to populate the venue directory."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">Rows are observed venue records, not bookable facilities</p>
            <CountBadge n={venues.length} />
          </div>

          {/* desktop table */}
          <Card className="hidden border-th-line bg-th-surface md:block">
            <CardContent className="p-0">
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Venue</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Timezone</TableHead>
                      <TableHead className="text-right">Capacity (obs)</TableHead>
                      <TableHead>Verification</TableHead>
                      <TableHead className="pr-4 text-right">Editions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {venues.map((v) => (
                      <TableRow
                        key={v.external_id}
                        className="cursor-pointer"
                        onClick={() => void openDetail(v.external_id)}
                      >
                        <TableCell className="pl-4">
                          <button
                            type="button"
                            className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                            onClick={(e) => { e.stopPropagation(); void openDetail(v.external_id); }}
                            aria-label={`Open ${v.name} venue record`}
                          >
                            <p className="font-medium text-th-ink">{v.name}</p>
                            <p className="font-mono text-[10px] text-th-faint">{v.external_id}</p>
                          </button>
                        </TableCell>
                        <TableCell className="text-[13px] text-th-muted">{prettifyEnum(v.venue_type)}</TableCell>
                        <TableCell className="text-[13px] text-th-muted">{asText(v.city)} · {v.country}</TableCell>
                        <TableCell className="font-mono text-[11px] text-th-muted">{asText(v.timezone)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-muted">
                          {v.capacity_observed !== null ? v.capacity_observed.toLocaleString("en-US") : "—"}
                        </TableCell>
                        <TableCell>
                          {v.verified ? (
                            <Pill tone="ok" title="Location evidence is a verified fact (official source or 2+ sources)">
                              <BadgeCheck className="mr-1 h-3 w-3" aria-hidden />
                              Verified
                            </Pill>
                          ) : (
                            <Pill tone="info" title="Location evidence is a single-source observation">
                              Unverified
                            </Pill>
                          )}
                        </TableCell>
                        <TableCell className="pr-4 text-right font-mono tabular-nums text-th-muted">{v.edition_count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {venues.map((v) => (
              <VenueCard key={v.external_id} v={v} onOpen={(id) => void openDetail(id)} />
            ))}
          </div>
        </>
      )}

      {/* venue detail drawer */}
      <Sheet open={openId !== null} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
        <SheetContent
          side="right"
          className="w-full border-th-line bg-th-bg p-0 overflow-y-auto thin-scrollbar sm:max-w-lg"
        >
          <SheetHeader className="space-y-1 border-b border-th-line p-4">
            <SheetTitle className="text-lg text-th-ink">{detail?.name ?? openId ?? "Venue"}</SheetTitle>
            <SheetDescription className="text-xs text-th-faint">
              Observed venue record — capacity and address are observations with sources, never operational claims.
            </SheetDescription>
          </SheetHeader>

          {detailBusy ? (
            <div className="p-4"><LoadingRows rows={6} label="Loading venue detail" /></div>
          ) : detail ? (
            <div className="space-y-4 p-4">
              <section aria-labelledby="venue-identity">
                <h3 id="venue-identity" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Identity &amp; location</h3>
                <FieldRow label="External ID">{detail.external_id}</FieldRow>
                <FieldRow label="Venue type">{prettifyEnum(detail.venue_type)}</FieldRow>
                <FieldRow label="City / country">{asText(detail.city)} · {detail.country}</FieldRow>
                <FieldRow label="Address (observed)"><span className="break-words">{asText(detail.address_observed)}</span></FieldRow>
                <FieldRow label="Timezone">{asText(detail.timezone)}</FieldRow>
                <FieldRow label="Capacity (observed)">
                  {detail.capacity_observed !== null ? detail.capacity_observed.toLocaleString("en-US") : "—"}
                </FieldRow>
                <FieldRow label="Location verification">
                  {detail.verified ? (
                    <Pill tone="ok" title="Location evidence is a verified fact">
                      <BadgeCheck className="mr-1 h-3 w-3" aria-hidden />
                      Verified fact
                    </Pill>
                  ) : (
                    <Pill tone="info" title="Single-source observation">Unverified observation</Pill>
                  )}
                </FieldRow>
                <FieldRow label="Evidence"><EvidencePill value={detail.evidence_class} /></FieldRow>
              </section>

              <Separator className="bg-th-line" />

              {detail.validation_reasons.length > 0 ? (
                <>
                  <section aria-labelledby="venue-validation">
                    <h3 id="venue-validation" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Source conflicts</h3>
                    <div className="rounded-lg border border-th-warn/30 bg-th-warn/10 p-2.5">
                      <ul className="list-inside list-disc space-y-0.5 text-xs text-th-warn">
                        {detail.validation_reasons.map((r) => (
                          <li key={r} className="font-mono">{r}</li>
                        ))}
                      </ul>
                    </div>
                  </section>
                  <Separator className="bg-th-line" />
                </>
              ) : null}

              <section aria-labelledby="venue-editions">
                <h3 id="venue-editions" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Linked editions ({detail.editions.length})
                </h3>
                {detail.editions.length === 0 ? (
                  <p className="text-xs text-th-muted">No editions observed at this venue yet.</p>
                ) : (
                  <ScrollBox>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Edition</TableHead>
                          <TableHead>Observed date</TableHead>
                          <TableHead>Market</TableHead>
                          <TableHead className="text-right">Readiness</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.editions.map((ed) => (
                          <TableRow key={ed.external_id}>
                            <TableCell>
                              <p className="text-[13px] font-medium text-th-ink">{ed.series_name} — {ed.edition_label}</p>
                              <p className="font-mono text-[10px] text-th-faint">{ed.external_id}</p>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-[13px] text-th-muted">
                              {fmtDatePrecision(ed.date_local, ed.date_precision)}
                            </TableCell>
                            <TableCell><MarketPill value={ed.market_scope} /></TableCell>
                            <TableCell className="text-right"><EditionStatusPill value={ed.status} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollBox>
                )}
              </section>

              {detail.notes ? (
                <>
                  <Separator className="bg-th-line" />
                  <section aria-labelledby="venue-notes">
                    <h3 id="venue-notes" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Notes</h3>
                    <p className="whitespace-pre-wrap break-words rounded-lg border border-th-line bg-th-surface p-2.5 text-xs text-th-muted">
                      {detail.notes}
                    </p>
                  </section>
                </>
              ) : null}

              <p className="pb-2 text-[10px] text-th-faint">
                Record {detail.external_id} · source {detail.source_id} · {detail.source_system}
                {detail.source_url ? " · URL rendered as text only (no link interpretation)" : ""}
              </p>
            </div>
          ) : (
            <div className="p-4">
              <EmptyState title="Venue unavailable" message="The venue detail could not be loaded. Close and retry." />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh venues
        </Button>
      </div>
    </div>
  );
}
