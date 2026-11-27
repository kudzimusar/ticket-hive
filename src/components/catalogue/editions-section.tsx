"use client";

/**
 * Catalogue section 4 — Editions.
 * Date-specific staged editions: one row per dated observation, never a
 * saleable event. Filters cover readiness status, market, parent series and
 * free-text query; an optional "group by series" toggle nests rows under
 * their parent series. The detail drawer opens from the list row itself —
 * EditionSummary already carries the full provenance envelope (external_id,
 * source_system, source_id, source_url, validation_reasons, price
 * observations), so no extra fetch is required.
 *
 * Honesty rules (directive §7.4): dates render with their observed
 * precision; utc_derived shows only when fully determined; price cells are
 * source-observed facts, never offers; readiness is HISTORICAL /
 * CONFIRMED / PROVISIONAL / UNCONFIRMED — never "On sale" / "Sold out".
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Loader2, RefreshCw, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EditionStatusPill, EmptyState, ErrorState, EvidencePill, FieldRow,
  LoadingRows, MarketPill, Pill, ScrollBox, SectionHeader, asText, fmtDatePrecision,
  fmtPriceRange, prettifyEnum, useCatalogue, COUNTRY_OPTIONS, EDITION_STATUS_OPTIONS,
} from "@/components/catalogue/kit";
import {
  catalogClient, type EditionSummary, type SeriesSummary,
} from "@/lib/catalog-client";

/* ---------------- helpers ---------------- */

/** Observed price summary for a table cell: "2 obs · R150.00 – R300.00". */
function priceCell(ed: EditionSummary): string {
  if (ed.price_observations.length === 0) return "—";
  const first = fmtPriceRange(ed.price_observations[0]);
  if (ed.price_observations.length === 1) return first;
  return `${ed.price_observations.length} obs · ${first}`;
}

function dateCell(ed: EditionSummary): string {
  if (!ed.date_local) return "—";
  return fmtDatePrecision(ed.date_local, ed.date_precision);
}

/** Honest precision annotation beside the rendered date. */
function precisionLabel(ed: EditionSummary): string {
  if (!ed.date_precision) return "";
  if (ed.date_precision === "DAY") return "day";
  if (ed.date_precision === "MONTH") return "month";
  return "year";
}

/* ---------------- mobile stacked card ---------------- */

function EditionCard({ ed, onOpen }: { ed: EditionSummary; onOpen: (ed: EditionSummary) => void }) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <button
          type="button"
          onClick={() => onOpen(ed)}
          className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          aria-label={`Open edition record ${ed.series_name} ${ed.edition_label}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-th-ink">
                {ed.series_name} — {ed.edition_label}
              </p>
              <p className="font-mono text-[10px] text-th-faint">{ed.external_id}</p>
            </div>
            <EditionStatusPill value={ed.status} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <MarketPill value={ed.market_scope} />
            <EvidencePill value={ed.evidence_class} />
          </div>
          <p className="mt-2 text-xs text-th-muted">
            {dateCell(ed)}{ed.timezone ? ` · ${ed.timezone}` : ""} · {asText(ed.city)} · {ed.country}
          </p>
          <p className="mt-1 font-mono text-[11px] text-th-muted">
            {ed.venue_name ? ed.venue_name : "venue not observed"} · {priceCell(ed)}
          </p>
        </button>
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function EditionsSection() {
  const { role, token } = useCatalogue();

  const [editions, setEditions] = useState<EditionSummary[] | null>(null);
  const [seriesOptions, setSeriesOptions] = useState<SeriesSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // filters
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>("ALL");
  const [market, setMarket] = useState<string>("ALL");
  const [seriesId, setSeriesId] = useState<string>("ALL");
  const [groupBySeries, setGroupBySeries] = useState(false);

  // detail drawer (row already carries full provenance)
  const [openRow, setOpenRow] = useState<EditionSummary | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.editions(
        {
          status,
          market,
          seriesId: seriesId === "ALL" ? undefined : seriesId,
          query: query.trim() || undefined,
        },
        { role, token },
      );
      setEditions(d.editions);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [query, status, market, seriesId, role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // series filter options come from the series endpoint (best effort, once)
  useEffect(() => {
    let cancelled = false;
    void catalogClient
      .series({}, { role, token })
      .then((s) => {
        if (!cancelled) setSeriesOptions(s.series);
      })
      .catch(() => {
        if (!cancelled) setSeriesOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [role, token]);

  const totals = useMemo(() => {
    if (!editions) return null;
    return {
      rows: editions.length,
      series: new Set(editions.map((e) => e.series_id)).size,
      withVenue: editions.filter((e) => e.venue_id !== null).length,
      withPrice: editions.filter((e) => e.price_observations.length > 0).length,
    };
  }, [editions]);

  /** Optional grouping: parent series blocks (stable first-appearance order). */
  const groups = useMemo(() => {
    if (!editions) return null;
    if (!groupBySeries) return null;
    const map = new Map<string, { series: string; rows: EditionSummary[] }>();
    for (const ed of editions) {
      const g = map.get(ed.series_id) ?? { series: ed.series_name, rows: [] };
      g.rows.push(ed);
      map.set(ed.series_id, g);
    }
    return Array.from(map.values());
  }, [editions, groupBySeries]);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Catalogue"
        title="Editions"
        description="Date-specific research observations for staged events — historical facts and prospective candidates with their observed dates, timezones, venues and source-observed pricing. Readiness states are classifications, never on-sale claims."
        actions={totals ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            {totals.rows} rows · {totals.series} series · {totals.withVenue} with venue · {totals.withPrice} with price obs
          </span>
        ) : null}
      />

      {/* filter bar */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2 xl:grid-cols-5">
          <div className="relative sm:col-span-2">
            <Label htmlFor="edition-query" className="sr-only">Search editions</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="edition-query"
              className="pl-9"
              placeholder="Search edition, series, city, venue…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="edition-status" className="sr-only">Readiness status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="edition-status" className="w-full">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {EDITION_STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="edition-market" className="sr-only">Market</Label>
            <Select value={market} onValueChange={setMarket}>
              <SelectTrigger id="edition-market" className="w-full">
                <SelectValue placeholder="Market" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All markets</SelectItem>
                {COUNTRY_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="edition-series" className="sr-only">Series</Label>
            <Select value={seriesId} onValueChange={setSeriesId}>
              <SelectTrigger id="edition-series" className="w-full">
                <SelectValue placeholder="Series" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All series</SelectItem>
                {seriesOptions.map((s) => (
                  <SelectItem key={s.external_id} value={s.external_id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2.5 sm:col-span-2 xl:col-span-5">
            <Switch
              id="edition-group"
              checked={groupBySeries}
              onCheckedChange={setGroupBySeries}
              aria-label="Group editions by parent series"
            />
            <Label htmlFor="edition-group" className="text-xs text-th-muted">
              Group by parent series
            </Label>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingRows rows={8} label="Loading editions" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !editions || editions.length === 0 ? (
        <EmptyState
          title="No editions match"
          message="Adjust the search or filters, or accept a workbook import to populate dated editions. Undated series never invent editions."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">
              Rows are dated research observations — not ticketable events
            </p>
            <CountBadge n={editions.length} />
          </div>

          {/* desktop table */}
          <Card className="hidden border-th-line bg-th-surface md:block">
            <CardContent className="p-0">
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Edition</TableHead>
                      <TableHead>Series</TableHead>
                      <TableHead>Local date</TableHead>
                      <TableHead>TZ</TableHead>
                      <TableHead>Where</TableHead>
                      <TableHead>Venue</TableHead>
                      <TableHead>Price obs</TableHead>
                      <TableHead>Readiness</TableHead>
                      <TableHead className="pr-4">Source</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {groups ? (
                      groups.map((g) => (
                        <EditionGroupBlock key={g.series} label={g.series} rows={g.rows} onOpen={setOpenRow} />
                      ))
                    ) : (
                      editions.map((ed) => (
                        <EditionTableRow key={ed.external_id} ed={ed} onOpen={setOpenRow} />
                      ))
                    )}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards (grouped when the toggle is on) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {groups ? (
              groups.map((g) => (
                <div key={g.series} className="space-y-2">
                  <p className="px-1 font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
                    {g.series} ({g.rows.length})
                  </p>
                  {g.rows.map((ed) => (
                    <EditionCard key={ed.external_id} ed={ed} onOpen={setOpenRow} />
                  ))}
                </div>
              ))
            ) : (
              editions.map((ed) => (
                <EditionCard key={ed.external_id} ed={ed} onOpen={setOpenRow} />
              ))
            )}
          </div>
        </>
      )}

      {/* edition detail drawer — full provenance from the row itself */}
      <Sheet open={openRow !== null} onOpenChange={(open) => { if (!open) setOpenRow(null); }}>
        <SheetContent
          side="right"
          className="w-full border-th-line bg-th-bg p-0 overflow-y-auto thin-scrollbar sm:max-w-lg"
        >
          <SheetHeader className="space-y-1 border-b border-th-line p-4">
            <SheetTitle className="text-lg text-th-ink">
              {openRow ? `${openRow.series_name} — ${openRow.edition_label}` : "Edition"}
            </SheetTitle>
            <SheetDescription className="text-xs text-th-faint">
              Dated research record with full provenance — nothing here is published or on sale.
            </SheetDescription>
          </SheetHeader>

          {openRow ? (
            <div className="space-y-4 p-4">
              <section aria-labelledby="edition-identity">
                <h3 id="edition-identity" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Identity &amp; schedule</h3>
                <FieldRow label="External ID">{openRow.external_id}</FieldRow>
                <FieldRow label="Series">{openRow.series_name} ({openRow.series_id})</FieldRow>
                <FieldRow label="Local date">
                  {dateCell(openRow)}
                  {openRow.date_local ? ` (${precisionLabel(openRow)} precision)` : ""}
                </FieldRow>
                {openRow.end_date_local ? (
                  <FieldRow label="End date (local)">
                    {fmtDatePrecision(openRow.end_date_local, openRow.date_precision)}
                  </FieldRow>
                ) : null}
                <FieldRow label="Local time">{asText(openRow.time_local)}</FieldRow>
                <FieldRow label="Timezone">{asText(openRow.timezone)}</FieldRow>
                <FieldRow label="UTC (derived)">
                  {openRow.utc_derived ?? "— not derived (requires day precision + observed time + validated tz)"}
                </FieldRow>
              </section>

              <Separator className="bg-th-line" />

              <section aria-labelledby="edition-place">
                <h3 id="edition-place" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Place &amp; market</h3>
                <FieldRow label="City / country">{asText(openRow.city)} · {openRow.country}</FieldRow>
                <FieldRow label="Market scope"><MarketPill value={openRow.market_scope} /></FieldRow>
                <FieldRow label="Venue">
                  {openRow.venue_name ? `${openRow.venue_name} (${openRow.venue_id ?? "—"})` : "not observed"}
                </FieldRow>
                <FieldRow label="Capacity observed">
                  {openRow.capacity_observed !== null ? openRow.capacity_observed.toLocaleString("en-US") : "—"}
                </FieldRow>
                <FieldRow label="Readiness"><EditionStatusPill value={openRow.status} /></FieldRow>
              </section>

              <Separator className="bg-th-line" />

              <section aria-labelledby="edition-pricing">
                <h3 id="edition-pricing" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Price observations ({openRow.price_observations.length})
                </h3>
                {openRow.price_observations.length === 0 ? (
                  <p className="text-xs text-th-muted">
                    No observed pricing — absence stays unknown; no tiers, fees or inventory are inferred.
                  </p>
                ) : (
                  <ScrollBox>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Tier (observed)</TableHead>
                          <TableHead>Range</TableHead>
                          <TableHead className="text-right">Observed</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {openRow.price_observations.map((p) => (
                          <TableRow key={p.external_id}>
                            <TableCell className="text-[13px] text-th-ink">{p.tier_label}</TableCell>
                            <TableCell className="font-mono text-[13px] text-th-muted">{fmtPriceRange(p)}</TableCell>
                            <TableCell className="text-right text-[11px] text-th-faint">
                              {fmtDatePrecision(p.observed_at, p.observed_at_precision)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollBox>
                )}
                <p className="mt-1.5 text-[10px] text-th-faint">
                  Source-observed prices are facts about the past, never offers — no inventory is derived from them.
                </p>
              </section>

              <Separator className="bg-th-line" />

              <section aria-labelledby="edition-provenance">
                <h3 id="edition-provenance" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Provenance &amp; validation</h3>
                <FieldRow label="Evidence"><EvidencePill value={openRow.evidence_class} /></FieldRow>
                <FieldRow label="Source system">{openRow.source_system}</FieldRow>
                <FieldRow label="Source ref">{openRow.source_id}</FieldRow>
                <FieldRow label="Source URL">
                  <span className="break-all">{asText(openRow.source_url)}</span>
                </FieldRow>
                {openRow.validation_reasons.length > 0 ? (
                  <div className="mt-2 rounded-lg border border-th-warn/30 bg-th-warn/10 p-2.5">
                    <p className="mb-1 text-xs font-semibold text-th-warn">Validation state</p>
                    <ul className="list-inside list-disc space-y-0.5 text-xs text-th-warn">
                      {openRow.validation_reasons.map((r) => (
                        <li key={r} className="font-mono">{r}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-th-muted">No validation flags on this row.</p>
                )}
              </section>
            </div>
          ) : (
            <div className="p-4">
              <EmptyState title="Edition unavailable" message="The edition record could not be shown. Close and retry." />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 px-1 text-xs text-th-faint">
          <CalendarClock className="h-3 w-3" aria-hidden />
          Dates keep their observed precision; derived UTC shows only when fully determined.
        </p>
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh editions
        </Button>
      </div>
    </div>
  );
}

/* ---------------- table row + grouped block ---------------- */

function EditionTableRow({ ed, onOpen }: { ed: EditionSummary; onOpen: (ed: EditionSummary) => void }) {
  return (
    <TableRow
      className="cursor-pointer"
      onClick={() => onOpen(ed)}
    >
      <TableCell className="pl-4">
        <button
          type="button"
          className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          onClick={(e) => { e.stopPropagation(); onOpen(ed); }}
          aria-label={`Open ${ed.series_name} ${ed.edition_label} edition record`}
        >
          <p className="font-medium text-th-ink">{ed.edition_label}</p>
          <p className="font-mono text-[10px] text-th-faint">{ed.external_id}</p>
        </button>
      </TableCell>
      <TableCell className="max-w-44 truncate text-[13px] text-th-muted">{ed.series_name}</TableCell>
      <TableCell className="whitespace-nowrap text-[13px] text-th-muted">
        {dateCell(ed)}
        {ed.date_local ? (
          <span className="ml-1 text-[10px] text-th-faint">{precisionLabel(ed)}</span>
        ) : null}
      </TableCell>
      <TableCell className="font-mono text-[11px] text-th-muted">{asText(ed.timezone)}</TableCell>
      <TableCell className="text-[13px] text-th-muted">
        {asText(ed.city)} · {marketCell(ed)}
      </TableCell>
      <TableCell className="max-w-40 truncate text-[13px] text-th-muted">{asText(ed.venue_name)}</TableCell>
      <TableCell className="whitespace-nowrap font-mono text-[12px] text-th-muted">{priceCell(ed)}</TableCell>
      <TableCell><EditionStatusPill value={ed.status} /></TableCell>
      <TableCell className="pr-4 font-mono text-[11px] text-th-faint">{ed.source_id}</TableCell>
    </TableRow>
  );
}

/** Country cell renders the market-scope pill beside it. */
function marketCell(ed: EditionSummary) {
  return (
    <span className="inline-flex items-center gap-1">
      {ed.country}
      <MarketPill value={ed.market_scope} />
    </span>
  );
}

function EditionGroupBlock({
  label,
  rows,
  onOpen,
}: {
  label: string;
  rows: EditionSummary[];
  onOpen: (ed: EditionSummary) => void;
}) {
  return (
    <>
      <TableRow className="bg-th-sunken/60 hover:bg-th-sunken/60">
        <TableCell colSpan={9} className="py-2 pl-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            {label}
            <Pill tone="neutral">{rows.length} editions</Pill>
          </p>
        </TableCell>
      </TableRow>
      {rows.map((ed) => (
        <EditionTableRow key={ed.external_id} ed={ed} onOpen={onOpen} />
      ))}
    </>
  );
}
