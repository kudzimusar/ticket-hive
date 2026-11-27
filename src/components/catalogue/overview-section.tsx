"use client";

/**
 * Catalogue section 1 — Commercial Intelligence Overview.
 * Research totals, evidence quality, market spread, upcoming candidate
 * observations, incomplete editions, outreach progress and authorization
 * blockers (directive §6-E "Overview"). Every number here is a research
 * count, never a sales claim: nothing in the upstream registry is on sale.
 */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Globe2 } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EditionStatusPill, EmptyState, ErrorState, FieldRow, LoadingRows,
  MarketPill, Pill, ScrollBox, SectionHeader, StatCard, fmtDatePrecision, prettifyEnum,
  useCatalogue,
} from "@/components/catalogue/kit";
import { catalogClient, type CatalogOverview } from "@/lib/catalog-client";

export function OverviewSection() {
  const { role, token } = useCatalogue();

  const [data, setData] = useState<CatalogOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await catalogClient.overview({ role, token }));
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4">
        <SectionHeader
          eyebrow="Overview"
          title="Commercial intelligence"
          description="Research totals, evidence quality and blockers."
        />
        <LoadingRows rows={8} label="Loading overview" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <SectionHeader
          eyebrow="Overview"
          title="Commercial intelligence"
          description="Research totals, evidence quality and blockers."
        />
        <ErrorState error={error} onRetry={() => void load()} />
      </div>
    );
  }

  if (!data) return null;

  const t = data.totals;
  const totalRecords =
    t.organizations + t.series + t.editions + t.venues + t.price_observations;
  const evidenceTotal =
    data.evidence.verified_facts + data.evidence.observations + data.evidence.legacy_observations;
  const verifiedPct = evidenceTotal > 0 ? Math.round((data.evidence.verified_facts / evidenceTotal) * 100) : 0;
  const outreachTotal = data.outreach_progress.reduce((a, r) => a + r.count, 0);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Overview"
        title="Commercial intelligence"
        description="Snapshot of the upstream research registry — counts of observed records, their evidence classes, market spread and what still blocks authorization."
        actions={
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            research registry · not commerce
          </span>
        }
      />

      {/* research totals */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Organizations" value={t.organizations} hint="Prospects & promoters" />
        <StatCard label="Event series" value={t.series} hint="Brands & leagues" />
        <StatCard label="Editions" value={t.editions} hint="Date-specific rows" />
        <StatCard label="Venues" value={t.venues} hint="Observed locations" />
        <StatCard label="Price observations" value={t.price_observations} hint="Source-observed only" />
        <StatCard label="Contacts" value={t.contacts} hint="Published channels" />
      </div>

      {/* evidence quality + market spread */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              <Globe2 className="h-4 w-4 text-th-muted" aria-hidden />
              Evidence quality
              <CountBadge n={evidenceTotal} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <div className="mb-1 flex items-baseline justify-between text-xs text-th-muted">
                <span>Verified facts (official or 2+ sources)</span>
                <span className="font-mono tabular-nums text-th-ok">{data.evidence.verified_facts} · {verifiedPct}%</span>
              </div>
              <Progress value={verifiedPct} aria-label={`${verifiedPct}% verified facts`} className="h-2 bg-th-sunken" />
            </div>
            <FieldRow label="Observations (single source)">{data.evidence.observations}</FieldRow>
            <FieldRow label="Legacy observations (historical)">{data.evidence.legacy_observations}</FieldRow>
            <FieldRow label="Research tasks open">{t.research_tasks}</FieldRow>
            <FieldRow label="OCR queue items">{t.ocr_queue}</FieldRow>
            <FieldRow label="Sources registered">{t.sources}</FieldRow>
          </CardContent>
        </Card>

        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-th-ink">Market spread</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.markets.length === 0 ? (
              <div className="px-4 pb-4">
                <EmptyState title="No market rows yet" message="Market spread appears once a workbook import is accepted." />
              </div>
            ) : (
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Country</TableHead>
                      <TableHead>Scope</TableHead>
                      <TableHead className="text-right">Series</TableHead>
                      <TableHead className="pr-4 text-right">Editions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.markets.map((m) => (
                      <TableRow key={`${m.country}-${m.market_scope}`}>
                        <TableCell className="pl-4 font-mono text-[13px] text-th-ink">{m.country}</TableCell>
                        <TableCell><MarketPill value={m.market_scope} /></TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-muted">{m.series}</TableCell>
                        <TableCell className="pr-4 text-right font-mono tabular-nums text-th-muted">{m.editions}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            )}
          </CardContent>
        </Card>

        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-th-ink">
              Outreach progress
              <CountBadge n={outreachTotal} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {data.outreach_progress.length === 0 ? (
              <EmptyState title="No outreach records" message="Outreach progress appears once outreach activity is recorded." />
            ) : (
              data.outreach_progress.map((row) => (
                <FieldRow key={row.stage} label={prettifyEnum(row.stage)}>
                  {row.count}
                </FieldRow>
              ))
            )}
            <p className="pt-1 text-xs text-th-faint">
              Stage counts are honest workbook states — uncontacted organizations stay uncontacted until an activity is logged.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* upcoming candidate observations + incomplete editions */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-th-ink">Upcoming candidate observations</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.upcoming_observations.length === 0 ? (
              <div className="px-4 pb-4">
                <EmptyState title="No upcoming observations" message="Prospective editions with observed future dates will list here." />
              </div>
            ) : (
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Edition</TableHead>
                      <TableHead>Observed date</TableHead>
                      <TableHead>Where</TableHead>
                      <TableHead className="pr-4">Readiness</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.upcoming_observations.map((o) => (
                      <TableRow key={o.external_id}>
                        <TableCell className="pl-4">
                          <p className="font-medium text-th-ink">{o.series_name}</p>
                          <p className="font-mono text-[10px] text-th-faint">{o.external_id}</p>
                        </TableCell>
                        <TableCell className="text-[13px] text-th-muted">
                          {fmtDatePrecision(o.date_local, o.date_precision)}
                          {o.timezone ? <p className="text-[10px] text-th-faint">{o.timezone}</p> : null}
                        </TableCell>
                        <TableCell className="text-[13px] text-th-muted">
                          {o.city ? `${o.city} · ` : ""}{o.country}
                        </TableCell>
                        <TableCell className="pr-4"><EditionStatusPill value={o.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            )}
          </CardContent>
        </Card>

        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-th-ink">Incomplete editions</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.incomplete_editions.length === 0 ? (
              <div className="px-4 pb-4">
                <EmptyState title="No incomplete editions" message="Editions missing observed inputs (date, venue, organizer) will surface here." />
              </div>
            ) : (
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Edition</TableHead>
                      <TableHead className="pr-4">Missing observed inputs</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.incomplete_editions.map((ed) => (
                      <TableRow key={ed.external_id}>
                        <TableCell className="pl-4">
                          <p className="font-medium text-th-ink">{ed.edition_label}</p>
                          <p className="text-[10px] text-th-faint">{ed.series_name} · {ed.external_id}</p>
                        </TableCell>
                        <TableCell className="pr-4">
                          <div className="flex flex-wrap gap-1">
                            {ed.gaps.map((g) => (
                              <Pill key={g} tone="warn" title={`Not observed: ${g}`}>{prettifyEnum(g)}</Pill>
                            ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            )}
          </CardContent>
        </Card>
      </div>

      {/* authorization blockers */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-th-ink">
            <AlertTriangle className="h-4 w-4 text-th-warn" aria-hidden />
            Authorization blockers
          </CardTitle>
          <p className="text-xs text-th-faint">
            What stands between staged research and any publication decision. Counts only — no record here is published, on sale or partnered.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {data.authorization_blockers.length === 0 ? (
            <div className="px-4 pb-4">
              <EmptyState title="No blockers recorded" message="Rights and authorization gaps will list here as the registry grows." />
            </div>
          ) : (
            <ScrollBox>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Kind</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Detail</TableHead>
                    <TableHead className="pr-4 text-right">Count</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.authorization_blockers.map((b, i) => (
                    <TableRow key={`${b.kind}-${i}`}>
                      <TableCell className="pl-4"><Pill tone="warn">{prettifyEnum(b.kind)}</Pill></TableCell>
                      <TableCell className="text-[13px] text-th-ink">{b.subject}</TableCell>
                      <TableCell className="max-w-md text-[13px] text-th-muted">{b.detail}</TableCell>
                      <TableCell className="pr-4 text-right font-mono tabular-nums text-th-muted">{b.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollBox>
          )}
        </CardContent>
      </Card>

      {/* recent import runs */}
      {data.recent_imports.length > 0 ? (
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              Recent import runs
              <ArrowRight className="h-3.5 w-3.5 text-th-faint" aria-hidden />
              <span className="text-xs font-normal text-th-faint">Full detail lives in Intake &amp; reconciliation</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollBox>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">File</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Read</TableHead>
                    <TableHead className="text-right">Accepted</TableHead>
                    <TableHead className="text-right">Quarantined</TableHead>
                    <TableHead className="pr-4 text-right">Duplicates</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recent_imports.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="pl-4 font-mono text-[12px] text-th-ink">{r.filename}</TableCell>
                      <TableCell>
                        <Pill tone={r.status === "FAILED" ? "danger" : r.status === "ACCEPTED" || r.status === "RECONCILED" ? "ok" : "info"}>
                          {prettifyEnum(r.status)}
                        </Pill>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-th-muted">{r.counters.rows_read}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-th-muted">{r.counters.accepted}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-th-warn">{r.counters.quarantined}</TableCell>
                      <TableCell className="pr-4 text-right font-mono tabular-nums text-th-muted">{r.counters.duplicates}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollBox>
          </CardContent>
        </Card>
      ) : null}

      <p className="px-1 text-xs text-th-faint">
        Registry footprint: {totalRecords} domain records across organizations, series, editions,
        venues and price observations. Snapshot counts, not authorization counts.
      </p>
    </div>
  );
}
