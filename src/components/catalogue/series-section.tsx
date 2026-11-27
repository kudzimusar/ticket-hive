"use client";

/**
 * Catalogue section 3 — Event series.
 * Parent event brands/leagues with edition counts and the past-vs-prospective
 * split. A series row is never itself a ticketable event (league rows sit at
 * series level; dated fixtures live in Editions — data contract §4.2). The
 * detail drawer loads the full SeriesDetail: editions, price observations,
 * observed next/last date with precision, and advisory validation codes.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EditionStatusPill, EmptyState, ErrorState, EvidencePill, FieldRow,
  LoadingRows, MarketPill, Pill, ScrollBox, SectionHeader, asText, fmtDatePrecision,
  fmtPriceRange, prettifyEnum, useCatalogue, COUNTRY_OPTIONS,
} from "@/components/catalogue/kit";
import { catalogClient, type SeriesDetail, type SeriesSummary } from "@/lib/catalog-client";

/* ---------------- mobile stacked card ---------------- */

function SeriesCard({ s, onOpen }: { s: SeriesSummary; onOpen: (id: string) => void }) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <button
          type="button"
          onClick={() => onOpen(s.external_id)}
          className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          aria-label={`Open series record ${s.name}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-th-ink">{s.name}</p>
              <p className="font-mono text-[10px] text-th-faint">{s.external_id} · {prettifyEnum(s.entity_type)}</p>
            </div>
            <MarketPill value={s.market_scope} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Pill tone="neutral">{s.edition_count} editions</Pill>
            <Pill tone="neutral">{s.historical_editions} past</Pill>
            <Pill tone={s.prospective_editions > 0 ? "gold" : "neutral"}>{s.prospective_editions} prospective</Pill>
          </div>
          <p className="mt-2 text-xs text-th-muted">
            {prettifyEnum(s.sector)} · {asText(s.city)} · {s.country}
            {s.organizer_name ? ` · ${s.organizer_name}` : ""}
          </p>
        </button>
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function SeriesSection() {
  const { role, token } = useCatalogue();

  const [series, setSeries] = useState<SeriesSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [query, setQuery] = useState("");
  const [market, setMarket] = useState<string>("ALL");

  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SeriesDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.series(
        { query: query.trim() || undefined, market },
        { role, token },
      );
      setSeries(d.series);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [query, market, role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    if (!series) return null;
    return {
      series: series.length,
      editions: series.reduce((a, s) => a + s.edition_count, 0),
      prospective: series.reduce((a, s) => a + s.prospective_editions, 0),
      historical: series.reduce((a, s) => a + s.historical_editions, 0),
    };
  }, [series]);

  const openDetail = useCallback(async (id: string) => {
    setOpenId(id);
    setDetail(null);
    setDetailBusy(true);
    try {
      setDetail(await catalogClient.seriesDetail(id, { role, token }));
    } catch {
      setDetail(null);
    } finally {
      setDetailBusy(false);
    }
  }, [role, token]);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Catalogue"
        title="Event series"
        description="Parent event brands, festivals and leagues. A series is a container for dated editions — it is never a single saleable event, and undated future series generate no invented editions."
        actions={totals ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            {totals.series} series · {totals.editions} editions ({totals.historical} past / {totals.prospective} prospective)
          </span>
        ) : null}
      />

      {/* filter bar */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Label htmlFor="series-query" className="sr-only">Search series</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="series-query"
              className="pl-9"
              placeholder="Search series name, organizer…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="series-market" className="sr-only">Market</Label>
            <Select value={market} onValueChange={setMarket}>
              <SelectTrigger id="series-market" className="w-full">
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
        </CardContent>
      </Card>

      {loading ? (
        <LoadingRows rows={6} label="Loading event series" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !series || series.length === 0 ? (
        <EmptyState
          title="No series match"
          message="Adjust the search or filters, or accept a workbook import to populate the registry."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">Rows are series-level research records</p>
            <CountBadge n={series.length} />
          </div>

          {/* desktop table */}
          <Card className="hidden border-th-line bg-th-surface md:block">
            <CardContent className="p-0">
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Series</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Sector</TableHead>
                      <TableHead>Market</TableHead>
                      <TableHead>Organizer</TableHead>
                      <TableHead className="text-right">Editions</TableHead>
                      <TableHead className="text-right">Past</TableHead>
                      <TableHead className="pr-4 text-right">Prospective</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {series.map((s) => (
                      <TableRow
                        key={s.external_id}
                        className="cursor-pointer"
                        onClick={() => void openDetail(s.external_id)}
                      >
                        <TableCell className="pl-4">
                          <button
                            type="button"
                            className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                            onClick={(e) => { e.stopPropagation(); void openDetail(s.external_id); }}
                            aria-label={`Open ${s.name} series record`}
                          >
                            <p className="font-medium text-th-ink">{s.name}</p>
                            <p className="font-mono text-[10px] text-th-faint">
                              {s.external_id} · {prettifyEnum(s.date_status)} · {prettifyEnum(s.status)}
                            </p>
                          </button>
                        </TableCell>
                        <TableCell className="text-[13px] text-th-muted">{prettifyEnum(s.entity_type)}</TableCell>
                        <TableCell className="text-[13px] text-th-muted">{prettifyEnum(s.sector)}</TableCell>
                        <TableCell><MarketPill value={s.market_scope} /></TableCell>
                        <TableCell className="max-w-40 truncate text-[13px] text-th-muted">{asText(s.organizer_name)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-muted">{s.edition_count}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-faint">{s.historical_editions}</TableCell>
                        <TableCell className="pr-4 text-right font-mono tabular-nums text-th-gold">{s.prospective_editions}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {series.map((s) => (
              <SeriesCard key={s.external_id} s={s} onOpen={(id) => void openDetail(id)} />
            ))}
          </div>
        </>
      )}

      {/* series detail drawer */}
      <Sheet open={openId !== null} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
        <SheetContent
          side="right"
          className="w-full border-th-line bg-th-bg p-0 overflow-y-auto thin-scrollbar sm:max-w-lg"
        >
          <SheetHeader className="space-y-1 border-b border-th-line p-4">
            <SheetTitle className="text-lg text-th-ink">{detail?.name ?? openId ?? "Series"}</SheetTitle>
            <SheetDescription className="text-xs text-th-faint">
              Series-level research record — dated editions, observed pricing and validation notes.
            </SheetDescription>
          </SheetHeader>

          {detailBusy ? (
            <div className="p-4"><LoadingRows rows={6} label="Loading series detail" /></div>
          ) : detail ? (
            <div className="space-y-4 p-4">
              <section aria-labelledby="series-identity">
                <h3 id="series-identity" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Identity</h3>
                <FieldRow label="External ID">{detail.external_id}</FieldRow>
                <FieldRow label="Entity type / sector">{prettifyEnum(detail.entity_type)} · {prettifyEnum(detail.sector)}</FieldRow>
                <FieldRow label="Location">{asText(detail.city)} · {detail.country}</FieldRow>
                <FieldRow label="Market scope"><MarketPill value={detail.market_scope} /></FieldRow>
                <FieldRow label="Date status / life status">{prettifyEnum(detail.date_status)} · {prettifyEnum(detail.status)}</FieldRow>
                <FieldRow label="Observed date">
                  {detail.date_local ? fmtDatePrecision(detail.date_local, detail.date_precision) : "—"}
                </FieldRow>
                <FieldRow label="Timezone">{asText(detail.timezone)}</FieldRow>
                <FieldRow label="Primary currency">{asText(detail.primary_currency)}</FieldRow>
                <FieldRow label="Organizer">{asText(detail.organizer_name)}</FieldRow>
                <FieldRow label="Evidence"><EvidencePill value={detail.evidence_class} /></FieldRow>
                {detail.series_parent_id ? (
                  <FieldRow label="Parent series">{detail.series_parent_id}</FieldRow>
                ) : null}
              </section>

              {detail.validation_reasons.length > 0 ? (
                <div className="rounded-lg border border-th-warn/30 bg-th-warn/10 p-2.5">
                  <p className="mb-1 text-xs font-semibold text-th-warn">Validation notes</p>
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-th-warn">
                    {detail.validation_reasons.map((r) => (
                      <li key={r} className="font-mono">{r}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <section aria-labelledby="series-editions">
                <h3 id="series-editions" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Editions ({detail.editions.length})
                </h3>
                {detail.editions.length === 0 ? (
                  <p className="text-xs text-th-muted">No dated editions observed — undated series never invent editions.</p>
                ) : (
                  <ScrollBox>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Edition</TableHead>
                          <TableHead>Observed date</TableHead>
                          <TableHead className="text-right">Readiness</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.editions.map((ed) => (
                          <TableRow key={ed.external_id}>
                            <TableCell>
                              <p className="text-[13px] text-th-ink">{ed.edition_label}</p>
                              <p className="font-mono text-[10px] text-th-faint">{ed.external_id}</p>
                            </TableCell>
                            <TableCell className="text-[13px] text-th-muted">
                              {fmtDatePrecision(ed.date_local, ed.date_precision)}
                            </TableCell>
                            <TableCell className="text-right"><EditionStatusPill value={ed.status} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ScrollBox>
                )}
              </section>

              <section aria-labelledby="series-pricing">
                <h3 id="series-pricing" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Price observations ({detail.price_observations.length})
                </h3>
                {detail.price_observations.length === 0 ? (
                  <p className="text-xs text-th-muted">No observed pricing — absence stays unknown; no tiers are inferred.</p>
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
                        {detail.price_observations.map((p) => (
                          <TableRow key={p.external_id}>
                            <TableCell className="text-[13px] text-th-ink">{p.tier_label}</TableCell>
                            <TableCell className="font-mono text-[13px] text-th-muted">
                              {fmtPriceRange(p)}
                            </TableCell>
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
                  Source-observed prices are facts about the past, never offers — no inventory, tiers or fees are derived from them.
                </p>
              </section>

              {detail.notes ? (
                <section aria-labelledby="series-notes">
                  <h3 id="series-notes" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Notes</h3>
                  <p className="whitespace-pre-wrap break-words rounded-lg border border-th-line bg-th-surface p-2.5 text-xs text-th-muted">
                    {detail.notes}
                  </p>
                </section>
              ) : null}

              <p className="pb-2 text-[10px] text-th-faint">
                Record {detail.external_id} · source {detail.source_id} · {detail.source_system}
              </p>
            </div>
          ) : (
            <div className="p-4">
              <EmptyState title="Series unavailable" message="The series detail could not be loaded. Close and retry." />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh series
        </Button>
      </div>
    </div>
  );
}
