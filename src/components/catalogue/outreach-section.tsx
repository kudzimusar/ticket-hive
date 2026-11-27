"use client";

/**
 * Catalogue section 8 — Outreach pipeline (staff-only surface).
 * Honest business-development records: an organization stays UNCONTACTED
 * until an outreach row evidences contact — the UI never implies contact
 * occurred, and "next action" is always labeled planned, not performed.
 * "Log activity" posts a new record through the client's outreach endpoint
 * (staff-writable; the engine enforces the role floor).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Loader2, MessageSquarePlus, RefreshCw, Search,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

import {
  CountBadge, EmptyState, ErrorState, FieldRow, LoadingRows, Pill, ScrollBox,
  SectionHeader, asText, fmtStamp, prettifyEnum, useCatalogue, LEAD_STAGE_OPTIONS,
} from "@/components/catalogue/kit";
import {
  catalogClient, type LeadStage, type OrganizationSummary, type OutreachRecord, type OutreachStatus,
} from "@/lib/catalog-client";

const OUTREACH_STATUS_OPTIONS: OutreachStatus[] = ["UNCONTACTED", "CONTACTED", "RESPONDED", "BOUNCED"];

function stageTone(stage: string): "ok" | "gold" | "neutral" {
  if (stage === "QUALIFIED") return "ok";
  if (stage === "CONTACTED") return "gold";
  return "neutral";
}

function statusTone(status: string): "neutral" | "gold" | "ok" | "danger" {
  if (status === "UNCONTACTED") return "neutral";
  if (status === "RESPONDED") return "ok";
  if (status === "BOUNCED") return "danger";
  return "gold";
}

/* ---------------- log activity dialog ---------------- */

interface DialogState {
  open: boolean;
  orgId: string;
  orgName: string;
  stage: LeadStage;
  status: OutreachStatus;
  summary: string;
  nextAction: string;
}

const DIALOG_EMPTY: DialogState = {
  open: false,
  orgId: "",
  orgName: "",
  stage: "UNCONTACTED",
  status: "UNCONTACTED",
  summary: "",
  nextAction: "",
};

function LogActivityDialog({
  state,
  orgs,
  busy,
  onChange,
  onCancel,
  onSubmit,
}: {
  state: DialogState;
  orgs: OrganizationSummary[];
  busy: boolean;
  onChange: (patch: Partial<DialogState>) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const orgPickable = state.orgId === "";
  const submitValid = (orgPickable ? false : state.orgId !== "") && state.summary.trim() !== "";

  return (
    <Dialog open={state.open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent className="max-w-md border-th-line bg-th-bg">
        <DialogHeader>
          <DialogTitle className="text-lg text-th-ink">Log outreach activity</DialogTitle>
          <DialogDescription className="text-xs text-th-muted">
            Records an honest activity row. Logging CONTACTED without a real attempt violates the data
            contract — write what actually happened.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label htmlFor="log-org" className="mb-1.5 block text-xs text-th-muted">
              Organization {orgPickable ? "" : "(set from the row)"}
            </Label>
            <Select
              value={state.orgId || undefined}
              onValueChange={(v) => {
                const org = orgs.find((o) => o.external_id === v);
                onChange({ orgId: v, orgName: org?.name ?? "", stage: org?.lead_stage ?? state.stage });
              }}
              disabled={!orgPickable || busy}
            >
              <SelectTrigger id="log-org" className="w-full border-th-line bg-th-sunken">
                <SelectValue placeholder="Choose organization" />
              </SelectTrigger>
              <SelectContent>
                {orgs.map((o) => (
                  <SelectItem key={o.external_id} value={o.external_id}>
                    {o.name} ({o.external_id})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="log-stage" className="mb-1.5 block text-xs text-th-muted">Stage after this activity</Label>
              <Select
                value={state.stage}
                onValueChange={(v) => onChange({ stage: v as LeadStage })}
                disabled={busy}
              >
                <SelectTrigger id="log-stage" className="w-full border-th-line bg-th-sunken">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_STAGE_OPTIONS.map((s) => (
                    <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="log-status" className="mb-1.5 block text-xs text-th-muted">Status</Label>
              <Select
                value={state.status}
                onValueChange={(v) => onChange({ status: v as OutreachStatus })}
                disabled={busy}
              >
                <SelectTrigger id="log-status" className="w-full border-th-line bg-th-sunken">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OUTREACH_STATUS_OPTIONS.map((s) => (
                    <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="log-summary" className="mb-1.5 block text-xs text-th-muted">
              What happened (required — plain facts only)
            </Label>
            <Textarea
              id="log-summary"
              value={state.summary}
              onChange={(e) => onChange({ summary: e.target.value })}
              disabled={busy}
              rows={3}
              className="border-th-line bg-th-sunken text-sm"
              placeholder="e.g. Sent introduction email to published address; no reply yet."
            />
          </div>

          <div>
            <Label htmlFor="log-next" className="mb-1.5 block text-xs text-th-muted">
              Next action (planned — does not imply it occurred)
            </Label>
            <Input
              id="log-next"
              value={state.nextAction}
              onChange={(e) => onChange({ nextAction: e.target.value })}
              disabled={busy}
              className="border-th-line bg-th-sunken text-sm"
              placeholder="e.g. Follow up by phone after 7 days"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button size="sm" onClick={onSubmit} disabled={busy || !submitValid}>
            {busy ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            Log activity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- mobile stacked card ---------------- */

function OutreachCard({
  r,
  onOpen,
  onLog,
}: {
  r: OutreachRecord;
  onOpen: (r: OutreachRecord) => void;
  onLog: (r: OutreachRecord) => void;
}) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpen(r)}
            className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            aria-label={`Open outreach record for ${asText(r.org_name)}`}
          >
            <p className="truncate text-sm font-semibold text-th-ink">{asText(r.org_name)}</p>
            <p className="font-mono text-[10px] text-th-faint">{r.external_id}</p>
          </button>
          <div className="flex flex-col items-end gap-1.5">
            <Pill tone={stageTone(r.stage)} title={`Stage: ${r.stage}`}>{prettifyEnum(r.stage)}</Pill>
            <Pill tone={statusTone(r.status)} title={`Status: ${r.status}`}>{prettifyEnum(r.status)}</Pill>
          </div>
        </div>
        {r.summary ? (
          <p className="mt-2 line-clamp-2 text-xs text-th-muted">{r.summary}</p>
        ) : null}
        <p className="mt-1.5 font-mono text-[10px] text-th-faint">
          {r.last_activity_at ? `last activity ${fmtStamp(r.last_activity_at)}` : "no activity recorded yet"}
        </p>
        {r.next_action ? (
          <p className="mt-1 text-xs text-th-gold">Next (planned): {r.next_action}</p>
        ) : null}
        <Button variant="outline" size="sm" className="mt-2.5 w-full" onClick={() => onLog(r)}>
          <MessageSquarePlus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Log activity
        </Button>
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function OutreachSection() {
  const { role, token, onToast } = useCatalogue();

  const [records, setRecords] = useState<OutreachRecord[] | null>(null);
  const [orgs, setOrgs] = useState<OrganizationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // filters
  const [query, setQuery] = useState("");
  const [orgId, setOrgId] = useState<string>("ALL");
  const [stage, setStage] = useState<string>("ALL");

  // record drawer
  const [openRow, setOpenRow] = useState<OutreachRecord | null>(null);

  // log activity dialog
  const [dialog, setDialog] = useState<DialogState>(DIALOG_EMPTY);
  const [dialogBusy, setDialogBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.outreach(orgId === "ALL" ? undefined : orgId, { role, token });
      setRecords(d.records);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [orgId, role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // org options for the filter and the dialog (best effort, once)
  useEffect(() => {
    let cancelled = false;
    void catalogClient
      .organizations({}, { role, token })
      .then((d) => {
        if (!cancelled) setOrgs(d.organizations);
      })
      .catch(() => {
        if (!cancelled) setOrgs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [role, token]);

  /** Client-side refinement for query + stage (server filters orgId). */
  const visible = useMemo(() => {
    if (!records) return null;
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (stage !== "ALL" && r.stage !== stage) return false;
      if (q === "") return true;
      return `${r.org_name ?? ""} ${r.org_id ?? ""} ${r.summary ?? ""} ${r.next_action ?? ""} ${r.owner ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [records, query, stage]);

  const stats = useMemo(() => {
    if (!visible) return null;
    return {
      rows: visible.length,
      uncontacted: visible.filter((r) => r.status === "UNCONTACTED").length,
      contacted: visible.filter((r) => r.status === "CONTACTED" || r.status === "RESPONDED").length,
      withNext: visible.filter((r) => r.next_action !== null && r.next_action !== "").length,
    };
  }, [visible]);

  const openLogDialog = useCallback((r: OutreachRecord | null) => {
    setDialog(
      r
        ? {
            ...DIALOG_EMPTY,
            open: true,
            orgId: r.org_id ?? "",
            orgName: r.org_name ?? "",
            stage: r.stage,
            status: r.status,
          }
        : { ...DIALOG_EMPTY, open: true },
    );
  }, []);

  const submitLog = useCallback(async () => {
    if (!dialog.orgId || dialog.summary.trim() === "") return;
    setDialogBusy(true);
    try {
      await catalogClient.logOutreach(
        {
          orgId: dialog.orgId,
          stage: dialog.stage,
          status: dialog.status,
          summary: dialog.summary.trim(),
          nextAction: dialog.nextAction.trim() || null,
        },
        { role, token },
      );
      onToast?.("Outreach activity logged — the record now evidences what actually happened.");
      setDialog(DIALOG_EMPTY);
      await load();
    } catch (e) {
      onToast?.(e instanceof Error ? `Log failed — ${e.message}` : "Log failed.");
    } finally {
      setDialogBusy(false);
    }
  }, [dialog, role, token, onToast, load]);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Business development"
        title="Outreach pipeline"
        description="Staff-only outreach records with honest lead stages and statuses. UNCONTACTED means no contact is evidenced yet — nothing here implies a relationship the data does not support."
        actions={
          <>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint sm:inline">
              {stats ? `${stats.rows} rows · ${stats.uncontacted} uncontacted · ${stats.contacted} contacted/responded` : ""}
            </span>
            <Button size="sm" onClick={() => openLogDialog(null)}>
              <MessageSquarePlus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Log activity
            </Button>
          </>
        }
      />

      {/* filter bar */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2 xl:grid-cols-3">
          <div className="relative">
            <Label htmlFor="outreach-query" className="sr-only">Search outreach records</Label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-th-faint" aria-hidden />
            <Input
              id="outreach-query"
              className="pl-9"
              placeholder="Search org, summary, owner…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="outreach-org" className="sr-only">Organization</Label>
            <Select value={orgId} onValueChange={setOrgId}>
              <SelectTrigger id="outreach-org" className="w-full">
                <SelectValue placeholder="Organization" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All organizations</SelectItem>
                {orgs.map((o) => (
                  <SelectItem key={o.external_id} value={o.external_id}>{o.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="outreach-stage" className="sr-only">Lead stage</Label>
            <Select value={stage} onValueChange={setStage}>
              <SelectTrigger id="outreach-stage" className="w-full">
                <SelectValue placeholder="Lead stage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All stages</SelectItem>
                {LEAD_STAGE_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{prettifyEnum(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingRows rows={6} label="Loading outreach records" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !visible || visible.length === 0 ? (
        <EmptyState
          title="No outreach records match"
          message="Records appear as the research workbook is imported and activity is logged. Uncontacted organizations stay honestly uncontacted."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">
              {stats?.uncontacted ?? 0} of {stats?.rows ?? 0} rows evidence no contact yet — statuses are facts, not aspirations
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
                      <TableHead className="pl-4">Organization</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Channel</TableHead>
                      <TableHead>Last activity</TableHead>
                      <TableHead>Next action (planned)</TableHead>
                      <TableHead className="pr-4">Log</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((r) => (
                      <TableRow
                        key={r.external_id}
                        className="cursor-pointer"
                        onClick={() => setOpenRow(r)}
                      >
                        <TableCell className="pl-4">
                          <button
                            type="button"
                            className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                            onClick={(e) => { e.stopPropagation(); setOpenRow(r); }}
                            aria-label={`Open outreach record for ${asText(r.org_name)}`}
                          >
                            <p className="font-medium text-th-ink">{asText(r.org_name)}</p>
                            <p className="font-mono text-[10px] text-th-faint">
                              {r.org_id ?? "org not set"} · {r.external_id}
                            </p>
                          </button>
                        </TableCell>
                        <TableCell><Pill tone={stageTone(r.stage)} title={`Stage: ${r.stage}`}>{prettifyEnum(r.stage)}</Pill></TableCell>
                        <TableCell><Pill tone={statusTone(r.status)} title={`Status: ${r.status}`}>{prettifyEnum(r.status)}</Pill></TableCell>
                        <TableCell className="text-[13px] text-th-muted">{asText(r.channel ? prettifyEnum(r.channel) : null)}</TableCell>
                        <TableCell className="whitespace-nowrap text-[12px] text-th-muted">{fmtStamp(r.last_activity_at)}</TableCell>
                        <TableCell className="max-w-56 truncate text-[13px] text-th-gold">{asText(r.next_action)}</TableCell>
                        <TableCell className="pr-4">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => { e.stopPropagation(); openLogDialog(r); }}
                            aria-label={`Log outreach activity for ${asText(r.org_name)}`}
                          >
                            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
                            <span className="sr-only">Log activity</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {visible.map((r) => (
              <OutreachCard key={r.external_id} r={r} onOpen={setOpenRow} onLog={openLogDialog} />
            ))}
          </div>
        </>
      )}

      {/* record drawer */}
      <Sheet open={openRow !== null} onOpenChange={(open) => { if (!open) setOpenRow(null); }}>
        <SheetContent
          side="right"
          className="w-full border-th-line bg-th-bg p-0 overflow-y-auto thin-scrollbar sm:max-w-lg"
        >
          <SheetHeader className="space-y-1 border-b border-th-line p-4">
            <SheetTitle className="text-lg text-th-ink">
              {openRow ? `${asText(openRow.org_name)} — outreach record` : "Outreach record"}
            </SheetTitle>
            <SheetDescription className="text-xs text-th-faint">
              One activity row with full provenance — it claims exactly what it evidences, nothing more.
            </SheetDescription>
          </SheetHeader>

          {openRow ? (
            <div className="space-y-4 p-4">
              <section aria-labelledby="outreach-identity">
                <h3 id="outreach-identity" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Record</h3>
                <FieldRow label="External ID">{openRow.external_id}</FieldRow>
                <FieldRow label="Organization">{asText(openRow.org_name)}{openRow.org_id ? ` (${openRow.org_id})` : ""}</FieldRow>
                <FieldRow label="Event ref"><span className="break-all">{asText(openRow.event_id)}</span></FieldRow>
                <FieldRow label="Stage"><Pill tone={stageTone(openRow.stage)}>{prettifyEnum(openRow.stage)}</Pill></FieldRow>
                <FieldRow label="Status"><Pill tone={statusTone(openRow.status)}>{prettifyEnum(openRow.status)}</Pill></FieldRow>
                <FieldRow label="Channel">{asText(openRow.channel ? prettifyEnum(openRow.channel) : null)}</FieldRow>
                <FieldRow label="Last activity">{fmtStamp(openRow.last_activity_at)}</FieldRow>
                <FieldRow label="Owner">{asText(openRow.owner)}</FieldRow>
              </section>

              <Separator className="bg-th-line" />

              <section aria-labelledby="outreach-detail">
                <h3 id="outreach-detail" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Activity detail</h3>
                {openRow.summary ? (
                  <p className="whitespace-pre-wrap break-words rounded-lg border border-th-line bg-th-surface p-2.5 text-xs text-th-muted">
                    {openRow.summary}
                  </p>
                ) : (
                  <p className="text-xs text-th-muted">No summary recorded — this row does not describe any contact attempt.</p>
                )}
                {openRow.next_action ? (
                  <div className="mt-2 rounded-lg border border-th-line bg-th-sunken p-2.5 text-xs text-th-muted">
                    <span className="font-semibold text-th-ink">Next action (planned, not performed): </span>
                    {openRow.next_action}
                  </div>
                ) : null}
                {openRow.notes ? (
                  <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-th-line bg-th-surface p-2.5 text-xs text-th-muted">
                    {openRow.notes}
                  </p>
                ) : null}
                {openRow.status === "UNCONTACTED" ? (
                  <p className="mt-2 text-xs text-th-faint">
                    UNCONTACTED is the honest floor — no contact with this organization is evidenced yet.
                  </p>
                ) : null}
              </section>

              <div className="flex justify-end">
                <Button size="sm" onClick={() => openLogDialog(openRow)}>
                  <MessageSquarePlus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Log activity for this org
                </Button>
              </div>

              <p className="pb-2 text-[10px] text-th-faint">
                Record {openRow.external_id} · source {openRow.source_id} · {openRow.source_system}
              </p>
            </div>
          ) : (
            <div className="p-4">
              <EmptyState title="Record unavailable" message="The outreach record could not be shown. Close and retry." />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <LogActivityDialog
        state={dialog}
        orgs={orgs}
        busy={dialogBusy}
        onChange={(patch) => setDialog((d) => ({ ...d, ...patch }))}
        onCancel={() => setDialog(DIALOG_EMPTY)}
        onSubmit={() => void submitLog()}
      />

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh pipeline
        </Button>
      </div>
    </div>
  );
}
