"use client";

/**
 * Catalogue section 9 — Demo Studio (Agent G, TH-CATALOG-INGEST-UX-01-LR01-R2,
 * Task 3-a). This file replaces Agent E's placeholder shell with the real
 * private pitch experience.
 *
 * WHAT THIS HOST OWNS
 *  - The candidate gallery: every classified demo candidate renders
 *    (directive §6: "Render every eligible private candidate and report
 *    exclusions transparently") with its six-value DemoStatus badge and the
 *    VERBATIM status_reason. Non-READY candidates stay visible with the
 *    documented reason they are excluded — never silently hidden.
 *  - The list/detail data path: the ONLY network calls this section makes
 *    are the two read-only catalogue endpoints,
 *    catalogClient.demoCandidates() and catalogClient.demoCandidate(id)
 *    (GET /api/catalog/demo/candidates[/:id]). No pricing, order, hold,
 *    payment or pass endpoint is ever reachable from here; no catalogue
 *    write endpoints are invoked.
 *  - The preview overlay: a full-viewport Dialog (Radix focus trap + Esc
 *    close per shadcn defaults) hosting three read-only views — attendee
 *    event preview, example promoter dashboard, rights-safe pitch summary.
 *    A sticky "Return to Demo Studio" control lives in the non-scrolling
 *    overlay header, which also carries the org context and a link back to
 *    the prospect record.
 *  - The host deep-link hook: `onOpenDemoCandidate` from useCatalogue() is
 *    CONSUMED — every preview opened from this section also notifies the
 *    host callback (external_id + candidate_title), so hosts can deep-link
 *    or log demo usage without the section routing anywhere itself.
 *
 * HARD RULES (inherited from E's slot contract, kept verbatim):
 *  - never route candidates through the real EventScreen or any
 *    pricing/checkout API — nothing is imported from
 *    src/components/fan/fan-journey.tsx / seat-map / group-checkout;
 *  - mock tiers only where DemoCandidateDetail.mock_tiers_allowed is true;
 *  - the disclosure banner stays visible at all times;
 *  - the six DemoStatus values and verbatim status_reason rendering are
 *    contract-mandated.
 *
 * Degradation: when demoCandidates() fails (routes not registered yet —
 * Agent D implements them), the section shows the shared ErrorState with a
 * retry; cards whose detail enrichment fails still render from the summary
 * payload alone.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3, Building2, Eye, FileText, Loader2, RefreshCw, Search, ShieldAlert, Undo2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  CountBadge, EmptyState, ErrorState, LoadingRows, Pill, SectionHeader, useCatalogue,
} from "@/components/catalogue/kit";
import {
  catalogClient, type DemoCandidate, type DemoCandidateDetail, type DemoStatus,
} from "@/lib/catalog-client";

import {
  DEMO_STATUS_ORDER, STATUS_HINTS, DemoDisclosure, demoPlaceLine, demoTone, demoWhenLine,
  sectorArtwork, sectorLabel,
} from "@/components/catalogue/demo-studio/demo-kit";
import { DemoEventPreview } from "@/components/catalogue/demo-studio/demo-event-preview";
import { DemoPromoterPreview } from "@/components/catalogue/demo-studio/demo-promoter-preview";
import { DemoPitchSummary } from "@/components/catalogue/demo-studio/demo-pitch-summary";

/* ------------------------------------------------------------------ */
/* gallery card                                                        */
/* ------------------------------------------------------------------ */

function CandidateCard({
  c,
  detail,
  contextKnown,
  onOpen,
}: {
  c: DemoCandidate;
  detail?: DemoCandidateDetail;
  /** False while the enrichment pass is still in flight. */
  contextKnown: boolean;
  onOpen: (c: DemoCandidate) => void;
}) {
  const ready = c.demo_status === "READY";
  const enriched = detail !== undefined;
  const event = detail?.event;
  const edition = detail?.edition;
  const org = detail?.organization;
  const venue = detail?.venue;
  const sector = event?.sector ?? org?.sector ?? null;
  const city = edition?.city ?? event?.city ?? venue?.city ?? null;
  const country = edition?.country ?? event?.country ?? org?.country ?? null;

  return (
    <Card className="flex flex-col overflow-hidden border-th-line bg-th-surface">
      {/* category art from the TicketHive brand library — rights-safe */}
      <div className="th-photo relative aspect-[16/9] bg-th-deep">
        <img
          src={sectorArtwork(sector)}
          alt={`${sectorLabel(sector)} category artwork — TicketHive brand library`}
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-th-bg/90 via-transparent to-transparent" />
        <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between gap-2">
          <span className="rounded-full border border-th-line bg-th-deep/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-th-soft backdrop-blur">
            {sectorLabel(sector)}
          </span>
          <Pill tone={demoTone(c.demo_status)} title={`${c.demo_status}: ${STATUS_HINTS[c.demo_status]}`}>
            {c.demo_status}
          </Pill>
        </div>
      </div>

      <CardContent className="flex flex-1 flex-col p-3.5">
        <p className="text-sm font-semibold leading-snug text-th-ink">{c.candidate_title}</p>
        <p className="mt-1 text-xs text-th-muted">
          {enriched
            ? org?.name ?? "No organization linked"
            : contextKnown
              ? "Candidate context unavailable — summary only"
              : "Candidate context loading…"}
        </p>

        <div className="mt-2 space-y-1 text-xs text-th-muted">
          {enriched ? (
            <>
              <p className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-th-faint" aria-hidden />
                {demoPlaceLine(city, country)}
              </p>
              <p>{demoWhenLine(edition)}</p>
            </>
          ) : contextKnown ? (
            <>
              <p className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-th-faint" aria-hidden />
                Place unknown from summary
              </p>
              <p>Date unknown from summary</p>
            </>
          ) : (
            <>
              <Skeleton className="h-3.5 w-3/4 bg-th-sunken" />
              <Skeleton className="h-3.5 w-2/3 bg-th-sunken" />
            </>
          )}
        </div>

        {/* verbatim reason — the workbook classification is the truth shown */}
        <blockquote
          className={`mt-2.5 border-l-2 pl-2.5 text-xs italic leading-relaxed ${
            ready ? "border-th-ok/50 text-th-muted" : "border-th-gold/60 text-th-muted"
          }`}
        >
          {c.status_reason}
        </blockquote>

        <p className="mt-2 font-mono text-[10px] text-th-faint">
          {c.external_id} · {c.event_id} · prepared {c.prepared_at.slice(0, 10)}
        </p>

        <div className="mt-auto pt-3">
          <Button
            variant={ready ? "outline" : "ghost"}
            size="sm"
            className={ready ? "w-full border-th-line hover:border-th-gold-fill/50" : "w-full"}
            disabled={!ready}
            onClick={() => onOpen(c)}
            title={ready ? "Open the private preview (read-only)" : `${STATUS_HINTS[c.demo_status]} — ${c.status_reason}`}
            aria-label={
              ready
                ? `Open private preview for ${c.candidate_title}`
                : `${c.candidate_title} is excluded from preview: ${c.status_reason}`
            }
          >
            {ready ? (
              <>
                <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Open private preview
              </>
            ) : (
              "Preview unavailable — see reason"
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* the preview overlay (full-viewport Dialog at max width)             */
/* ------------------------------------------------------------------ */

function DemoOverlay({
  detail,
  onOpenProspect,
}: {
  detail: DemoCandidateDetail;
  onOpenProspect: (orgExternalId: string, orgName: string) => void;
}) {
  const org = detail.organization;
  return (
    <DialogContent
      showCloseButton={false}
      className="flex h-[94dvh] w-[96vw] max-w-[1200px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1200px]"
    >
      <DialogTitle className="sr-only">
        Private demo preview: {detail.candidate_title}
      </DialogTitle>
      <DialogDescription className="sr-only">
        Read-only TicketHive demonstration preview — no partnership, listing or sale is
        represented, and no commerce API is reachable.
      </DialogDescription>

      {/* sticky overlay header — org context + return control */}
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-th-line bg-th-surface px-4 py-3">
        <div className="min-w-0">
          <DemoDisclosure compact />
          <p className="mt-1 truncate text-sm font-semibold text-th-ink">
            {detail.candidate_title}
          </p>
          <p className="mt-0.5 truncate font-mono text-[10px] text-th-faint">
            {detail.external_id} · {detail.event_id}
            {org ? ` · ${org.name} (${org.external_id})` : " · no linked organization"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {org ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-th-muted hover:text-th-ink"
              onClick={() => onOpenProspect(org.external_id, org.name)}
              title="Opens the prospect in the Organizations section (host wiring)"
            >
              <Building2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">Prospect record</span>
            </Button>
          ) : null}
          <DialogClose asChild>
            <Button variant="outline" size="sm" className="border-th-line">
              <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Return to Demo Studio
            </Button>
          </DialogClose>
        </div>
      </div>

      {/* the three read-only views */}
      <Tabs defaultValue="attendee" className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-th-line bg-th-surface px-4 pt-2">
          <TabsList className="bg-th-sunken">
            <TabsTrigger value="attendee" className="gap-1.5">
              <Eye className="h-3.5 w-3.5" aria-hidden />
              Attendee preview
            </TabsTrigger>
            <TabsTrigger value="promoter" className="gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden />
              Promoter example
            </TabsTrigger>
            <TabsTrigger value="pitch" className="gap-1.5">
              <FileText className="h-3.5 w-3.5" aria-hidden />
              Pitch summary
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="attendee"
          className="min-h-0 flex-1 overflow-y-auto thin-scrollbar p-4"
        >
          <DemoEventPreview detail={detail} onOpenProspect={onOpenProspect} />
        </TabsContent>
        <TabsContent
          value="promoter"
          className="min-h-0 flex-1 overflow-y-auto thin-scrollbar p-4"
        >
          <DemoPromoterPreview detail={detail} />
        </TabsContent>
        <TabsContent
          value="pitch"
          className="min-h-0 flex-1 overflow-y-auto thin-scrollbar p-4"
        >
          <DemoPitchSummary detail={detail} />
        </TabsContent>
      </Tabs>
    </DialogContent>
  );
}

/* ------------------------------------------------------------------ */
/* the section                                                         */
/* ------------------------------------------------------------------ */

export interface DemoStudioSectionProps {
  /** Host deep-link: open this candidate (READY only) once loaded. */
  focusExternalId?: string | null;
  /** Called after the focus request is consumed (opens or is skipped). */
  onFocusConsumed?: () => void;
}

export function DemoStudioSection({
  focusExternalId,
  onFocusConsumed,
}: DemoStudioSectionProps = {}) {
  const { role, token, onToast, onOpenDemoCandidate } = useCatalogue();

  const [candidates, setCandidates] = useState<DemoCandidate[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // detail hydration — enriches gallery cards (org/place/date) and caches
  // the full preview payload. Partial failures degrade to summary-only.
  const [enriched, setEnriched] = useState<Record<string, DemoCandidateDetail>>({});
  const [contextKnown, setContextKnown] = useState(false);
  const hydratingRef = useRef(false);

  // filters
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DemoStatus | "ALL">("ALL");

  // overlay state
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DemoCandidateDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<unknown>(null);

  const hydrate = useCallback(
    async (list: DemoCandidate[]) => {
      if (hydratingRef.current) return;
      hydratingRef.current = true;
      setContextKnown(false);
      try {
        const results = await Promise.allSettled(
          list.map((c) => catalogClient.demoCandidate(c.external_id, { role, token })),
        );
        const map: Record<string, DemoCandidateDetail> = {};
        for (const r of results) {
          if (r.status === "fulfilled" && r.value?.external_id) {
            map[r.value.external_id] = r.value;
          }
        }
        setEnriched((prev) => ({ ...prev, ...map }));
      } finally {
        // settles even when every detail call failed — cards then say
        // "summary only" instead of a perpetual loading shimmer.
        setContextKnown(true);
        hydratingRef.current = false;
      }
    },
    [role, token],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.demoCandidates({ role, token });
      setCandidates(d.candidates);
      void hydrate(d.candidates);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [role, token, hydrate]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    if (!candidates) return null;
    const q = query.trim().toLowerCase();
    return candidates.filter((c) => {
      if (status !== "ALL" && c.demo_status !== status) return false;
      if (q === "") return true;
      const org = enriched[c.external_id]?.organization?.name ?? "";
      return `${c.candidate_title} ${c.external_id} ${c.event_id} ${c.demo_status} ${c.status_reason} ${org}`
        .toLowerCase()
        .includes(q);
    });
  }, [candidates, enriched, query, status]);

  const counts = useMemo(() => {
    if (!candidates) return null;
    const byStatus = Object.fromEntries(
      DEMO_STATUS_ORDER.map((s) => [s, candidates.filter((c) => c.demo_status === s).length]),
    ) as Record<DemoStatus, number>;
    return {
      total: candidates.length,
      ready: byStatus.READY,
      excluded: candidates.length - byStatus.READY,
      byStatus,
    };
  }, [candidates]);

  /** Open a READY candidate: cached detail or fresh fetch, then overlay. */
  const openCandidate = useCallback(
    (c: DemoCandidate) => {
      if (c.demo_status !== "READY") return;
      // consume the host deep-link hook — the host may route or log this.
      onOpenDemoCandidate?.({ external_id: c.external_id, candidate_title: c.candidate_title });

      const cached = enriched[c.external_id];
      setOpenId(c.external_id);
      setDetailError(null);
      if (cached) {
        setDetail(cached);
        return;
      }
      setDetail(null);
      setDetailLoading(true);
      catalogClient
        .demoCandidate(c.external_id, { role, token })
        .then((d) => {
          setDetail(d);
          setEnriched((prev) => ({ ...prev, [c.external_id]: d }));
        })
        .catch((e) => setDetailError(e))
        .finally(() => setDetailLoading(false));
    },
    [enriched, onOpenDemoCandidate, role, token],
  );

  /* host deep-link (task 3-c): when the workspace routes a focus request
   * here, open the candidate (READY only) once the gallery has loaded;
   * consume the request either way so it cannot re-trigger. */
  useEffect(() => {
    if (!focusExternalId) return;
    const c = candidates?.find((x) => x.external_id === focusExternalId);
    if (!c) return; // gallery still loading — effect re-runs when it arrives
    if (c.demo_status === "READY" && openId !== c.external_id) {
      openCandidate(c);
    }
    onFocusConsumed?.();
  }, [focusExternalId, candidates, openId, openCandidate, onFocusConsumed]);

  const closeOverlay = useCallback(() => {
    setOpenId(null);
    setDetail(null);
    setDetailError(null);
  }, []);

  /** Prospect link-back — the host wires navigation; the section stays honest. */
  const openProspect = useCallback(
    (orgExternalId: string, orgName: string) => {
      closeOverlay();
      onToast?.(
        `Prospect ${orgName} (${orgExternalId}) — continue in the Organizations section (host navigation wiring).`,
      );
    },
    [closeOverlay, onToast],
  );

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Private pitch"
        title="Demo Studio"
        description="Private demonstration candidates classified by the research workbook. Every candidate renders with its documented status; READY candidates open a read-only preview that mirrors the TicketHive event page without touching live commerce."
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

      {/* classification coverage — honest framing, no invented workbook counts */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-th-line bg-th-surface px-3.5 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
          Fixture candidates: {counts ? counts.total : 0} classified
          {counts ? ` — ${counts.ready} eligible · ${counts.excluded} excluded with documented reasons` : ""}
        </p>
        <p className="text-[11px] text-th-faint">
          Counts mirror the classified payload the catalogue service returns — every status reason
          renders verbatim, nothing is invented.
        </p>
      </div>

      {/* filters: search + status pills with counts */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="space-y-3 p-3.5">
          <div className="relative">
            <Label htmlFor="demo-query" className="sr-only">
              Search demo candidates
            </Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="demo-query"
              className="pl-9"
              placeholder="Search candidate, organization, reason…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by eligibility status">
            <button
              type="button"
              aria-pressed={status === "ALL"}
              onClick={() => setStatus("ALL")}
              className={`rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                status === "ALL"
                  ? "border-th-gold-fill bg-th-gold-fill/10 font-semibold text-th-ink"
                  : "border-th-line text-th-muted hover:text-th-ink"
              }`}
            >
              All {counts ? `(${counts.total})` : ""}
            </button>
            {DEMO_STATUS_ORDER.map((s) => {
              const n = counts?.byStatus[s] ?? 0;
              const active = status === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatus(active ? "ALL" : s)}
                  title={`${s}: ${STATUS_HINTS[s]}`}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                    active
                      ? "border-th-gold-fill bg-th-gold-fill/10 font-semibold text-th-ink"
                      : "border-th-line text-th-muted hover:text-th-ink"
                  }`}
                >
                  {s} ({n})
                </button>
              );
            })}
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
          message="Classified candidates appear here once a workbook import is accepted — every candidate must receive a documented status, and excluded candidates render with their reasons."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">
              Exclusions are reported transparently — status reasons render verbatim from the workbook
            </p>
            <CountBadge n={visible.length} />
          </div>

          {/* the gallery — every classified candidate, ready or excluded */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map((c) => {
              const d = enriched[c.external_id];
              return (
                <CandidateCard
                  key={c.external_id}
                  c={c}
                  detail={d}
                  contextKnown={contextKnown}
                  onOpen={openCandidate}
                />
              );
            })}
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl px-1 text-xs text-th-faint">
          Mock tiers are only allowed where the record says so — pricing inside previews is clearly
          fictional or source-observed, never an offer. Previews notify the host deep-link hook when
          one is wired.
        </p>
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? (
            <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />
          )}
          Refresh candidates
        </Button>
      </div>

      {/* ---------------- the preview overlay ---------------- */}
      <Dialog
        open={openId !== null}
        onOpenChange={(o) => {
          if (!o) closeOverlay();
        }}
      >
        {openId !== null ? (
          detailError ? (
            <DialogContent className="sm:max-w-md">
              <DialogTitle className="text-lg font-semibold text-th-ink">
                Preview unavailable
              </DialogTitle>
              <DialogDescription className="sr-only">
                The demo candidate detail endpoint failed to load.
              </DialogDescription>
              <ErrorState
                error={detailError}
                onRetry={() => {
                  const c = candidates?.find((x) => x.external_id === openId);
                  if (c) {
                    setDetailError(null);
                    void openCandidate(c);
                  }
                }}
              />
              <div className="flex justify-end">
                <DialogClose asChild>
                  <Button variant="outline" size="sm" className="border-th-line">
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    Return to Demo Studio
                  </Button>
                </DialogClose>
              </div>
            </DialogContent>
          ) : detailLoading || !detail ? (
            <DialogContent
              showCloseButton={false}
              className="flex h-[94dvh] w-[96vw] max-w-[1200px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1200px]"
            >
              <DialogTitle className="sr-only">Loading private demo preview</DialogTitle>
              <DialogDescription className="sr-only">
                Fetching the read-only demo candidate detail.
              </DialogDescription>
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-th-line bg-th-surface px-4 py-3">
                <DemoDisclosure compact />
                <DialogClose asChild>
                  <Button variant="outline" size="sm" className="border-th-line">
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    Return to Demo Studio
                  </Button>
                </DialogClose>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto thin-scrollbar p-4" role="status" aria-busy="true">
                <span className="sr-only">Loading the private demo preview</span>
                <Skeleton className="h-40 w-full rounded-2xl bg-th-sunken" />
                <Skeleton className="h-4 w-1/2 bg-th-sunken" />
                <Skeleton className="h-28 w-full bg-th-sunken" />
                <div className="flex items-center gap-2 text-sm text-th-muted">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Loading candidate detail (read-only)…
                </div>
              </div>
            </DialogContent>
          ) : (
            <DemoOverlay detail={detail} onOpenProspect={openProspect} />
          )
        ) : null}
      </Dialog>
    </div>
  );
}
