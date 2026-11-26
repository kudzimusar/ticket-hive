"use client";

/**
 * Catalogue section 9 — Demo Studio (placeholder shell, Agent E).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ⚠ AGENT G INTEGRATION SLOT (Demo Studio & Pitch Experience) — READ ME ⚠
 *
 * This component is a deliberate SHELL. Agent G mounts the real private-demo
 * experience HERE. Contract for the integration:
 *
 *   1. Data:      use `catalogClient.demoCandidates()` / `catalogClient.demoCandidate(id)`
 *                 from `@/lib/catalog-client` (GET /api/catalog/demo/candidates
 *                 and /:id → DemoCandidate / DemoCandidateDetail). The detail
 *                 payload carries event, edition, organization, venue,
 *                 pricing[] and mock_tiers_allowed.
 *   2. Trigger:   the workspace context exposes `onOpenDemoCandidate` (from
 *                 `useCatalogue()` in `@/components/catalogue/kit`), also wired
 *                 into `CatalogueWorkspaceProps`. The integration lead passes
 *                 it from the host tab; G's component consumes it (or replaces
 *                 the "Open private preview" button row below) to open the
 *                 richer experience. The Organizations section already emits
 *                 this callback from its private-demo shortcut.
 *   3. Hard rules: NEVER route candidates through the real EventScreen or any
 *                 pricing/checkout API — private previews are read-only
 *                 renderers with clearly fictional mock tiers only where
 *                 `mock_tiers_allowed` is true. Keep the disclosure banner
 *                 visible at all times.
 *   4. Replace:   swap the candidate table below with G's gallery; keep the
 *                 banner, the status vocabulary and the honest status_reason
 *                 rendering (they are contract-mandated).
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * The shell itself renders the candidate list with eligibility status badges
 * and a disabled "Open private preview" button that only activates when the
 * host wires the callback AND the candidate is READY. Every status reason
 * renders verbatim — the workbook's classification is the truth shown.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, Info, Loader2, MonitorPlay, RefreshCw, Search, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EmptyState, ErrorState, LoadingRows, Pill, ScrollBox, SectionHeader,
  asText, fmtDatePrecision, prettifyEnum, useCatalogue,
} from "@/components/catalogue/kit";
import { catalogClient, type DemoCandidate, type DemoStatus } from "@/lib/catalog-client";

const DEMO_STATUS_OPTIONS: DemoStatus[] = [
  "READY", "INCOMPLETE", "RIGHTS_RESTRICTED", "HISTORICAL_ONLY", "UNSUPPORTED_MARKET", "DEFERRED",
];

function demoTone(status: DemoStatus): "ok" | "info" | "danger" | "neutral" | "warn" | "gold" {
  switch (status) {
    case "READY": return "ok";
    case "INCOMPLETE": return "info";
    case "RIGHTS_RESTRICTED": return "danger";
    case "HISTORICAL_ONLY": return "neutral";
    case "UNSUPPORTED_MARKET": return "warn";
    default: return "gold"; // DEFERRED
  }
}

/** Verbatim, honest status labels — never softened into "coming soon". */
const STATUS_HINTS: Record<DemoStatus, string> = {
  READY: "Eligible for private research-based preview",
  INCOMPLETE: "Needs data before any preview",
  RIGHTS_RESTRICTED: "Restricted by rights — no preview",
  HISTORICAL_ONLY: "Historical reference only",
  UNSUPPORTED_MARKET: "Market outside approved operating scope — research/demo only",
  DEFERRED: "Deferred for another explicit reason",
};

/* ---------------- mobile stacked card ---------------- */

function CandidateCard({
  c,
  canOpen,
  onOpen,
}: {
  c: DemoCandidate;
  canOpen: boolean;
  onOpen: (c: DemoCandidate) => void;
}) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-th-ink">{c.candidate_title}</p>
            <p className="font-mono text-[10px] text-th-faint">{c.external_id} · {c.event_id}</p>
          </div>
          <Pill tone={demoTone(c.demo_status)} title={`${c.demo_status}: ${STATUS_HINTS[c.demo_status]}`}>
            {prettifyEnum(c.demo_status)}
          </Pill>
        </div>
        <p className="mt-2 text-xs text-th-muted">{c.status_reason}</p>
        <p className="mt-1.5 font-mono text-[10px] text-th-faint">
          prepared {fmtDatePrecision(c.prepared_at, "DAY")} · {c.source_id}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-2.5 w-full"
          disabled={!canOpen}
          onClick={() => onOpen(c)}
        >
          <MonitorPlay className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Open private preview
        </Button>
        {!canOpen ? (
          <p className="mt-1 text-center text-[10px] text-th-faint">
            Awaiting Demo Studio integration
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function DemoStudioSection() {
  const { role, token, onOpenDemoCandidate, onToast } = useCatalogue();

  const [candidates, setCandidates] = useState<DemoCandidate[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // filters
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>("ALL");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.demoCandidates({ role, token });
      setCandidates(d.candidates);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    if (!candidates) return null;
    const q = query.trim().toLowerCase();
    return candidates.filter((c) => {
      if (status !== "ALL" && c.demo_status !== status) return false;
      if (q === "") return true;
      return `${c.candidate_title} ${c.external_id} ${c.event_id} ${c.demo_status} ${c.status_reason}`
        .toLowerCase()
        .includes(q);
    });
  }, [candidates, query, status]);

  const counts = useMemo(() => {
    if (!candidates) return null;
    return {
      total: candidates.length,
      ready: candidates.filter((c) => c.demo_status === "READY").length,
      excluded: candidates.filter((c) => c.demo_status !== "READY").length,
    };
  }, [candidates]);

  /** G's integration arrives via the host-wired callback; READY-only. */
  const integrationWired = typeof onOpenDemoCandidate === "function";

  const openCandidate = useCallback(
    (c: DemoCandidate) => {
      if (!integrationWired) {
        onToast?.("Demo Studio integration pending — Agent G mounts the private preview experience here.");
        return;
      }
      onOpenDemoCandidate?.({ external_id: c.external_id, candidate_title: c.candidate_title });
    },
    [integrationWired, onOpenDemoCandidate, onToast],
  );

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Private pitch"
        title="Demo Studio"
        description="Private demonstration candidates classified by the research workbook. This is the integration slot where Agent G's pitch experience mounts; until then this shell lists candidates with their honest eligibility statuses."
        actions={
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            {counts ? `${counts.total} candidates · ${counts.ready} ready · ${counts.excluded} excluded` : ""}
          </span>
        }
      />

      {/* honest disclosure banner — contract-mandated, stays visible */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-th-gold/40 bg-th-gold/10 p-3.5"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-th-gold" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-th-gold">
            Private demonstration only — no official partnership or ticket sale is represented.
          </p>
          <p className="mt-0.5 text-xs text-th-muted">
            Candidates are research records scoped PRIVATE_PREVIEW_ONLY: never publicly listed, never
            sold, and never routed through live pricing or checkout.
          </p>
        </div>
      </div>

      {/* integration status */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="flex flex-wrap items-center justify-between gap-2 p-3.5">
          <p className="flex items-center gap-2 text-xs text-th-muted">
            <Info className="h-3.5 w-3.5 text-th-faint" aria-hidden />
            {integrationWired ? (
              <>Demo Studio integration callback detected — READY candidates open through the host wiring.</>
            ) : (
              <>Demo Studio module pending (Agent G). The preview button stays disabled until the integration lands — this shell is the agreed mounting point.</>
            )}
          </p>
          <Pill tone={integrationWired ? "ok" : "gold"} title="Agent G integration slot">
            {integrationWired ? "Integration wired" : "Awaiting Agent G"}
          </Pill>
        </CardContent>
      </Card>

      {/* filters */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2">
          <div className="relative">
            <Label htmlFor="demo-query" className="sr-only">Search demo candidates</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="demo-query"
              className="pl-9"
              placeholder="Search candidate title, event ref, reason…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="demo-status" className="sr-only">Eligibility status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="demo-status" className="w-full">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {DEMO_STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingRows rows={6} label="Loading demo candidates" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !visible || visible.length === 0 ? (
        <EmptyState
          title="No demo candidates match"
          message="Classified candidates appear here once a workbook import is accepted — every candidate must receive a documented status."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">
              Exclusions are reported transparently — status reasons render verbatim from the workbook
            </p>
            <CountBadge n={visible.length} />
          </div>

          {/* desktop table */}
          <Card className="hidden border-th-line bg-th-surface md:block">
            <CardContent className="p-0">
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Candidate</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reason (verbatim)</TableHead>
                      <TableHead>Prepared</TableHead>
                      <TableHead className="pr-4">Preview</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((c) => {
                      const canOpen = integrationWired && c.demo_status === "READY";
                      return (
                        <TableRow key={c.external_id}>
                          <TableCell className="pl-4">
                            <p className="font-medium text-th-ink">{c.candidate_title}</p>
                            <p className="font-mono text-[10px] text-th-faint">
                              {c.external_id} · {c.event_id} · {c.source_id}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Pill tone={demoTone(c.demo_status)} title={`${c.demo_status}: ${STATUS_HINTS[c.demo_status]}`}>
                              {prettifyEnum(c.demo_status)}
                            </Pill>
                          </TableCell>
                          <TableCell className="max-w-md text-[13px] text-th-muted">
                            <span className="break-words">{c.status_reason}</span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-th-muted">
                            {fmtDatePrecision(c.prepared_at, "DAY")}
                          </TableCell>
                          <TableCell className="pr-4">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!canOpen}
                              onClick={() => openCandidate(c)}
                              title={canOpen ? "Open the private preview (read-only)" : "Awaiting the Demo Studio module integration (Agent G)"}
                              aria-label={`Open private preview for ${c.candidate_title}${canOpen ? "" : " — awaiting Demo Studio integration"}`}
                            >
                              <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                              Open private preview
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {visible.map((c) => (
              <CandidateCard
                key={c.external_id}
                c={c}
                canOpen={integrationWired && c.demo_status === "READY"}
                onOpen={openCandidate}
              />
            ))}
          </div>
        </>
      )}

      <div className="flex items-center justify-between">
        <p className="px-1 text-xs text-th-faint">
          Mock tiers are only allowed where the record says so — pricing shown in previews is clearly
          fictional or source-observed, never an offer.
        </p>
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh candidates
        </Button>
      </div>
    </div>
  );
}
