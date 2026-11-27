"use client";

/**
 * Catalogue section 7 — Evidence & rights.
 * Four registries in tabs: asset rights (UNPROVEN / PERMITTED / RESTRICTED —
 * never a silent image fallback), the sources registry (kind, reliability,
 * URL as text), the OCR extraction QUEUE (not processed posters — extraction
 * is untrusted until staff review) and the research queue (data quality
 * tasks with honest BLOCKED reasons). Together these are the evidence chain
 * behind every catalogue record and the authorization blockers before
 * anything may be published.
 */

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Search, ScrollText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  CountBadge, EmptyState, ErrorState, LoadingRows, Pill, ScrollBox, SectionHeader,
  asText, fmtDatePrecision, fmtStamp, prettifyEnum, useCatalogue,
} from "@/components/catalogue/kit";
import {
  catalogClient, type AssetRight, type OcrItem, type ResearchItem, type SourceRecord,
} from "@/lib/catalog-client";

type EvidenceTab = "rights" | "sources" | "ocr" | "research";

function rightsTone(status: string): "ok" | "warn" | "danger" {
  if (status === "PERMITTED") return "ok";
  if (status === "RESTRICTED") return "danger";
  return "warn";
}

function reliabilityTone(r: string): "ok" | "info" | "warn" {
  if (r === "HIGH") return "ok";
  if (r === "MEDIUM") return "info";
  return "warn";
}

function researchTone(status: string): "ok" | "info" | "warn" | "gold" {
  if (status === "DONE") return "ok";
  if (status === "IN_PROGRESS") return "info";
  if (status === "BLOCKED") return "warn";
  return "gold";
}

/* ---------------- the section ---------------- */

export function EvidenceSection() {
  const { role, token } = useCatalogue();

  const [tab, setTab] = useState<EvidenceTab>("rights");
  const [rights, setRights] = useState<AssetRight[] | null>(null);
  const [sources, setSources] = useState<SourceRecord[] | null>(null);
  const [ocr, setOcr] = useState<OcrItem[] | null>(null);
  const [research, setResearch] = useState<ResearchItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [query, setQuery] = useState("");

  const active = useCallback(async (t: EvidenceTab) => {
    setLoading(true);
    setError(null);
    try {
      if (t === "rights") {
        const d = await catalogClient.rights({ role, token });
        setRights(d.rights);
      } else if (t === "sources") {
        const d = await catalogClient.sources({ role, token });
        setSources(d.sources);
      } else if (t === "ocr") {
        const d = await catalogClient.ocr({ role, token });
        setOcr(d.items);
      } else {
        const d = await catalogClient.researchQueue({ role, token });
        setResearch(d.items);
      }
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [role, token]);

  useEffect(() => {
    void active(tab);
  }, [tab, active]);

  /** Client-side text filter across whichever registry is active. */
  const matches = useCallback(
    (haystack: string) => query.trim() === "" || haystack.toLowerCase().includes(query.trim().toLowerCase()),
    [query],
  );

  const visibleRights = rights?.filter((r) =>
    matches(`${r.subject_label} ${r.subject_type} ${r.subject_id} ${r.asset_kind} ${r.rights_status} ${asText(r.evidence)} ${asText(r.source_id)}`));
  const visibleSources = sources?.filter((s) =>
    matches(`${s.source_name} ${s.external_id} ${s.source_type} ${s.url} ${asText(s.publisher)} ${s.reliability}`));
  const visibleOcr = ocr?.filter((o) =>
    matches(`${o.external_id} ${o.artifact_filename} ${o.artifact_type} ${asText(o.event_ref)} ${o.queue_status} ${asText(o.extraction_error)}`));
  const visibleResearch = research?.filter((r) =>
    matches(`${r.external_id} ${r.topic} ${asText(r.target_ref)} ${r.priority} ${r.status} ${asText(r.blocked_reason)} ${asText(r.owner)}`));

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Evidence chain"
        title="Evidence & rights"
        description="The rights ledger, source registry, OCR extraction queue and research tasks behind every catalogue record. Rights stay UNPROVEN until evidenced — no artwork, logo or media is reused by default."
        actions={
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            authorization gates, not claims
          </span>
        }
      />

      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-3.5">
          <div className="relative">
            <Label htmlFor="evidence-query" className="sr-only">Search evidence registries</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="evidence-query"
              className="pl-9"
              placeholder="Search the active registry (subject, source, artifact, topic…)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={(v) => { setError(null); setTab(v as EvidenceTab); }}>
        <TabsList className="grid w-full grid-cols-4 border-th-line bg-th-sunken">
          <TabsTrigger value="rights" className="text-xs sm:text-sm">Asset rights</TabsTrigger>
          <TabsTrigger value="sources" className="text-xs sm:text-sm">Sources</TabsTrigger>
          <TabsTrigger value="ocr" className="text-xs sm:text-sm">OCR queue</TabsTrigger>
          <TabsTrigger value="research" className="text-xs sm:text-sm">Research queue</TabsTrigger>
        </TabsList>

        {/* ---- asset rights ---- */}
        <TabsContent value="rights" className="mt-3 space-y-3">
          {(loading || (error === null && rights === null)) ? (
            <LoadingRows rows={5} label="Loading asset rights" />
          ) : error !== null && rights === null ? (
            <ErrorState error={error} onRetry={() => void active("rights")} />
          ) : !visibleRights || visibleRights.length === 0 ? (
            <EmptyState
              title="No rights rows match"
              message="No recorded rights is a displayed limitation — media reuse stays blocked by default until a rights row evidences permission."
            />
          ) : (
            <Card className="border-th-line bg-th-surface">
              <CardContent className="p-0">
                <div className="flex items-center justify-between px-4 py-2">
                  <p className="text-xs text-th-faint">Rows are rights gates — UNPROVEN means reuse is blocked, not pending</p>
                  <CountBadge n={visibleRights.length} />
                </div>
                <ScrollBox>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-4">Subject</TableHead>
                        <TableHead>Asset</TableHead>
                        <TableHead>Rights</TableHead>
                        <TableHead>Basis</TableHead>
                        <TableHead>Expires</TableHead>
                        <TableHead className="pr-4">Source</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleRights.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="pl-4">
                            <p className="text-[13px] font-medium text-th-ink">{r.subject_label}</p>
                            <p className="font-mono text-[10px] text-th-faint">
                              {prettifyEnum(r.subject_type)} · {r.subject_id}
                            </p>
                          </TableCell>
                          <TableCell className="text-[13px] text-th-muted">{r.asset_kind}</TableCell>
                          <TableCell>
                            <Pill tone={rightsTone(r.rights_status)} title={r.rights_status}>
                              {prettifyEnum(r.rights_status)}
                            </Pill>
                          </TableCell>
                          <TableCell className="max-w-56 text-[13px] text-th-muted"><span className="break-words">{asText(r.evidence)}</span></TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-th-muted">{asText(r.expires_at)}</TableCell>
                          <TableCell className="pr-4 font-mono text-[11px] text-th-faint">{asText(r.source_id)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollBox>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ---- sources registry ---- */}
        <TabsContent value="sources" className="mt-3 space-y-3">
          {(loading || (error === null && sources === null)) ? (
            <LoadingRows rows={5} label="Loading sources" />
          ) : error !== null && sources === null ? (
            <ErrorState error={error} onRetry={() => void active("sources")} />
          ) : !visibleSources || visibleSources.length === 0 ? (
            <EmptyState
              title="No sources match"
              message="The sources registry appears once a workbook import is accepted."
            />
          ) : (
            <Card className="border-th-line bg-th-surface">
              <CardContent className="p-0">
                <div className="flex items-center justify-between px-4 py-2">
                  <p className="text-xs text-th-faint">URLs render as text only — no link interpretation (formula-injection defense)</p>
                  <CountBadge n={visibleSources.length} />
                </div>
                <ScrollBox>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-4">Source</TableHead>
                        <TableHead>Kind</TableHead>
                        <TableHead>Reliability</TableHead>
                        <TableHead>URL (text)</TableHead>
                        <TableHead>Accessed</TableHead>
                        <TableHead className="pr-4">Rights note</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleSources.map((s) => (
                        <TableRow key={s.external_id}>
                          <TableCell className="pl-4">
                            <p className="text-[13px] font-medium text-th-ink">{s.source_name}</p>
                            <p className="font-mono text-[10px] text-th-faint">
                              {s.external_id}{s.publisher ? ` · ${s.publisher}` : ""}
                            </p>
                          </TableCell>
                          <TableCell className="text-[13px] text-th-muted">{prettifyEnum(s.source_type)}</TableCell>
                          <TableCell>
                            <Pill tone={reliabilityTone(s.reliability)} title={`Reliability: ${s.reliability}`}>
                              {s.reliability}
                            </Pill>
                          </TableCell>
                          <TableCell className="max-w-72 text-[11px] text-th-muted"><span className="break-all font-mono">{s.url}</span></TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-th-muted">{fmtDatePrecision(s.accessed_at, "DAY")}</TableCell>
                          <TableCell className="pr-4 max-w-56">
                            {s.rights_note ? (
                              <span className="break-words text-[12px] text-th-muted">{s.rights_note}</span>
                            ) : (
                              <Pill tone="warn" title="Empty rights note means no rights recorded — a displayed limitation">
                                No rights recorded
                              </Pill>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollBox>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ---- OCR queue (queue semantics, not processed posters) ---- */}
        <TabsContent value="ocr" className="mt-3 space-y-3">
          {(loading || (error === null && ocr === null)) ? (
            <LoadingRows rows={5} label="Loading OCR queue" />
          ) : error !== null && ocr === null ? (
            <ErrorState error={error} onRetry={() => void active("ocr")} />
          ) : !visibleOcr || visibleOcr.length === 0 ? (
            <EmptyState
              title="No OCR items match"
              message="Queued artifacts appear here after an import. Queue items are not processed posters."
            />
          ) : (
            <Card className="border-th-line bg-th-surface">
              <CardContent className="p-0">
                <div className="flex items-center justify-between px-4 py-2">
                  <p className="text-xs text-th-faint">
                    Extraction queue — items are untrusted until staff review and never auto-publish
                  </p>
                  <CountBadge n={visibleOcr.length} />
                </div>
                <ScrollBox>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-4">Artifact</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Event ref</TableHead>
                        <TableHead>Queue status</TableHead>
                        <TableHead>Queued</TableHead>
                        <TableHead className="pr-4">Confidence / error</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleOcr.map((o) => (
                        <TableRow key={o.external_id}>
                          <TableCell className="pl-4">
                            <p className="text-[13px] font-medium text-th-ink">{o.artifact_filename}</p>
                            <p className="font-mono text-[10px] text-th-faint">{o.external_id}</p>
                          </TableCell>
                          <TableCell className="text-[13px] text-th-muted">{prettifyEnum(o.artifact_type)}</TableCell>
                          <TableCell className="font-mono text-[11px] text-th-muted">{asText(o.event_ref)}</TableCell>
                          <TableCell>
                            <Pill
                              tone={o.queue_status === "FAILED" ? "danger" : o.queue_status === "EXTRACTED_PENDING_REVIEW" ? "gold" : "info"}
                              title={o.queue_status}
                            >
                              {prettifyEnum(o.queue_status)}
                            </Pill>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-th-muted">{fmtDatePrecision(o.queued_at, "DAY")}</TableCell>
                          <TableCell className="pr-4 max-w-56">
                            {o.extraction_error ? (
                              <span className="break-words text-[12px] text-th-danger">{o.extraction_error}</span>
                            ) : o.confidence ? (
                              <span className="break-words text-[12px] text-th-muted">
                                {o.confidence} <span className="text-[10px] text-th-faint">(untrusted label)</span>
                              </span>
                            ) : (
                              <span className="text-[11px] text-th-faint">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollBox>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ---- research / data-quality queue ---- */}
        <TabsContent value="research" className="mt-3 space-y-3">
          {(loading || (error === null && research === null)) ? (
            <LoadingRows rows={5} label="Loading research queue" />
          ) : error !== null && research === null ? (
            <ErrorState error={error} onRetry={() => void active("research")} />
          ) : !visibleResearch || visibleResearch.length === 0 ? (
            <EmptyState
              title="No research tasks match"
              message="Data-quality tasks (missing dates, venue gaps, blocked lookups) appear here as the registry grows."
            />
          ) : (
            <Card className="border-th-line bg-th-surface">
              <CardContent className="p-0">
                <div className="flex items-center justify-between px-4 py-2">
                  <p className="text-xs text-th-faint">BLOCKED tasks must carry a reason — surfaced, never hidden</p>
                  <CountBadge n={visibleResearch.length} />
                </div>
                <ScrollBox>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-4">Task</TableHead>
                        <TableHead>Target</TableHead>
                        <TableHead>Priority</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Blocked reason</TableHead>
                        <TableHead className="pr-4">Owner / opened</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleResearch.map((r) => (
                        <TableRow key={r.external_id}>
                          <TableCell className="pl-4">
                            <p className="text-[13px] font-medium text-th-ink">{r.topic}</p>
                            <p className="font-mono text-[10px] text-th-faint">{r.external_id}</p>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-th-muted">{asText(r.target_ref)}</TableCell>
                          <TableCell>
                            <Pill tone={r.priority === "HIGH" ? "warn" : "neutral"} title={`Priority: ${r.priority}`}>
                              {r.priority}
                            </Pill>
                          </TableCell>
                          <TableCell>
                            <Pill tone={researchTone(r.status)} title={r.status}>
                              {prettifyEnum(r.status)}
                            </Pill>
                          </TableCell>
                          <TableCell className="max-w-56 text-[12px] text-th-warn"><span className="break-words">{asText(r.blocked_reason)}</span></TableCell>
                          <TableCell className="pr-4 whitespace-nowrap text-[11px] text-th-faint">
                            {asText(r.owner)} · {fmtStamp(r.opened_at)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollBox>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 px-1 text-xs text-th-faint">
          <ScrollText className="h-3 w-3" aria-hidden />
          Every catalogue record cites a SRC- reference — evidence gaps are surfaced, never inferred away.
        </p>
        <Button variant="ghost" size="sm" onClick={() => void active(tab)}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh registry
        </Button>
      </div>
    </div>
  );
}
