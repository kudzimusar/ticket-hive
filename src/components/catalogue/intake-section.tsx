"use client";

/**
 * Catalogue section 6 — Intake & reconciliation.
 * Workbook import runs (.xlsx from the owner's export, or CSV): preview
 * summary counters, per-row validation table with an expandable
 * verbatim-raw vs normalized diff, warning codes, and the single reviewer
 * pass — a clearly-labelled "Accept into internal staging" action plus
 * "Re-run reconciliation pass". Both actions are admin-gated: staff sees
 * them disabled with an honest explanation. Hiding UI is not authorization;
 * the engine enforces the real policy regardless of what renders here.
 *
 * Honesty rules (data contract §5, directive §7.3): previews write nothing;
 * raw cells render verbatim as plain text (formula-injection defense is
 * upstream, the UI adds nothing that could re-interpret a cell); a repeated
 * unchanged import is a no-op and shows up as duplicates; acceptance goes
 * to internal staging only — never ticket inventory, payments or
 * partner-publication events.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as React from "react";
import {
  ArrowRightLeft, ChevronDown, ChevronRight, Database, FileSpreadsheet,
  Loader2, Lock, RefreshCw, Upload,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import {
  CountBadge, EmptyState, ErrorState, FieldRow, LoadingRows, Pill, ScrollBox,
  SectionHeader, StatCard, asText, fmtStamp, prettifyEnum, useCatalogue,
} from "@/components/catalogue/kit";
import {
  catalogClient,
  type ImportFormat, type ImportRun, type ImportRunDetail, type ImportRow,
  type ImportRowDisposition, type ImportRowValidation,
} from "@/lib/catalog-client";

const DISPOSITION_OPTIONS: ImportRowDisposition[] = ["PENDING", "ACCEPT", "LINK", "DUPLICATE_ROW", "QUARANTINE", "CONFLICT"];
const VALIDATION_OPTIONS: ImportRowValidation[] = ["VALID", "WARN", "INVALID"];

function dispositionTone(d: ImportRowDisposition): "ok" | "warn" | "danger" | "gold" | "info" | "neutral" {
  switch (d) {
    case "ACCEPT": return "ok";
    case "LINK": return "info";
    case "DUPLICATE_ROW": return "neutral";
    case "QUARANTINE": return "danger";
    case "CONFLICT": return "warn";
    default: return "gold";
  }
}

function validationTone(v: ImportRowValidation): "ok" | "warn" | "danger" {
  if (v === "VALID") return "ok";
  if (v === "WARN") return "warn";
  return "danger";
}

/* ---------------- verbatim raw vs normalized diff ---------------- */

function renderValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

function RowDiff({ row }: { row: ImportRow }) {
  const raw = row.raw_json ?? {};
  const normalized = row.normalized_json ?? {};
  const keys = useMemo(() => {
    const set = new Set<string>([...Object.keys(raw), ...Object.keys(normalized)]);
    return Array.from(set).sort();
  }, [raw, normalized]);

  if (keys.length === 0) {
    return (
      <p className="px-4 py-2 text-xs text-th-faint">
        No raw or normalized payload recorded for this row.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Column</TableHead>
          <TableHead>Raw (verbatim)</TableHead>
          <TableHead className="pr-4">Normalized</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((k) => {
          const rv = renderValue(raw[k]);
          const nv = renderValue(normalized[k]);
          const changed = rv !== nv;
          return (
            <TableRow key={k}>
              <TableCell className="pl-6 font-mono text-[11px] text-th-faint">{k}</TableCell>
              <TableCell className="break-all font-mono text-[11px] text-th-muted">
                {rv}
                {raw[k] === undefined ? <span className="ml-1 text-th-faint">(absent)</span> : null}
              </TableCell>
              <TableCell className={`break-all pr-4 font-mono text-[11px] ${changed ? "text-th-gold" : "text-th-muted"}`}>
                {nv}
                {changed ? <span className="ml-1 text-[9px] uppercase tracking-wide">(transformed)</span> : null}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/* ---------------- run card (mobile) ---------------- */

function RunCard({ run, onOpen }: { run: ImportRun; onOpen: (id: string) => void }) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-3.5">
        <button
          type="button"
          onClick={() => onOpen(run.id)}
          className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          aria-label={`Open import run ${run.filename}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-th-ink">{run.filename}</p>
              <p className="font-mono text-[10px] text-th-faint">
                {run.format.toUpperCase()} · {run.source_system} · {fmtStamp(run.started_at)}
              </p>
            </div>
            <Pill tone={run.status === "FAILED" ? "danger" : run.status === "ACCEPTED" || run.status === "RECONCILED" ? "ok" : "info"}>
              {prettifyEnum(run.status)}
            </Pill>
          </div>
          <p className="mt-2 font-mono text-[11px] text-th-muted">
            {run.counters.rows_read} read · {run.counters.accepted} accepted · {run.counters.quarantined} quarantined · {run.counters.duplicates} duplicates
          </p>
        </button>
      </CardContent>
    </Card>
  );
}

/* ---------------- the section ---------------- */

export function IntakeSection() {
  const { role, token, onToast } = useCatalogue();

  const [runs, setRuns] = useState<ImportRun[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  // upload control
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<unknown>(null);

  // run detail drawer
  const [openRunId, setOpenRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ImportRunDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [rowsBusy, setRowsBusy] = useState(false);
  const [disposition, setDisposition] = useState<ImportRowDisposition | "ALL">("ALL");
  const [validation, setValidation] = useState<ImportRowValidation | "ALL">("ALL");
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // reviewer pass
  const [reviewer, setReviewer] = useState("");
  const [actionBusy, setActionBusy] = useState<"accept" | "reconcile" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await catalogClient.imports({ role, token });
      setRuns(d.runs);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [role, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadRows = useCallback(async (
    runId: string,
    d: ImportRowDisposition | "ALL",
    v: ImportRowValidation | "ALL",
  ) => {
    setRowsBusy(true);
    try {
      const r = await catalogClient.importRows(runId, { disposition: d, status: v }, { role, token });
      setRows(r.rows);
    } catch {
      setRows(null);
      onToast?.("Import rows could not be loaded.");
    } finally {
      setRowsBusy(false);
    }
  }, [role, token, onToast]);

  const openRun = useCallback(async (id: string) => {
    setOpenRunId(id);
    setDetail(null);
    setRows(null);
    setExpandedRowId(null);
    setDisposition("ALL");
    setValidation("ALL");
    setDetailBusy(true);
    try {
      const d = await catalogClient.importRun(id, { role, token });
      setDetail(d);
    } catch {
      setDetail(null);
      onToast?.("Import run detail could not be loaded.");
    } finally {
      setDetailBusy(false);
    }
    void loadRows(id, "ALL", "ALL");
  }, [role, token, onToast, loadRows]);

  /* ---- file upload → preview (writes nothing) ---- */

  const onFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setUploadNote(null);
    const name = file.name.toLowerCase();
    const isXlsx = name.endsWith(".xlsx");
    const isCsv = name.endsWith(".csv");
    if (!isXlsx && !isCsv) {
      setUploadError(new Error("Unsupported file — only .xlsx and .csv are accepted."));
      return;
    }
    setUploading(true);
    try {
      let input: { format: ImportFormat; filename: string; contentBase64?: string; contentText?: string };
      if (isXlsx) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        input = { format: "xlsx", filename: file.name, contentBase64: btoa(binary) };
      } else {
        input = { format: "csv", filename: file.name, contentText: await file.text() };
      }
      const run = await catalogClient.previewImport(input, { role, token });
      setUploadNote(
        `Preview completed — ${run.counters.rows_read} rows read, nothing written. Review the run in the drawer before any acceptance.`,
      );
      onToast?.(`Preview ready: ${run.filename} (${run.counters.rows_read} rows, no data written).`);
      await load();
      void openRun(run.id);
    } catch (e) {
      setUploadError(e);
      onToast?.("Import preview failed — the file was not ingested.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }, [role, token, onToast, load, openRun]);

  /* ---- reviewer actions (admin-gated; engine enforces regardless) ---- */

  const canAct = role === "admin";

  const onAccept = useCallback(async () => {
    if (!openRunId || !canAct) return;
    const reviewerName = reviewer.trim();
    if (!reviewerName) {
      onToast?.("Enter a reviewer name before accepting into staging.");
      return;
    }
    setActionBusy("accept");
    try {
      await catalogClient.acceptImport(openRunId, reviewerName, { role, token });
      onToast?.(`Run accepted into internal staging by ${reviewerName}. Nothing was published.`);
      await load();
      void openRun(openRunId);
    } catch (e) {
      onToast?.(e instanceof Error ? `Acceptance failed — ${e.message}` : "Acceptance failed.");
    } finally {
      setActionBusy(null);
    }
  }, [openRunId, canAct, reviewer, role, token, onToast, load, openRun]);

  const onReconcile = useCallback(async () => {
    if (!openRunId || !canAct) return;
    setActionBusy("reconcile");
    try {
      await catalogClient.reconcileImport(openRunId, { role, token });
      onToast?.("Reconciliation pass re-run — dispositions refreshed for reviewer decisions.");
      await load();
      void openRun(openRunId);
    } catch (e) {
      onToast?.(e instanceof Error ? `Reconciliation failed — ${e.message}` : "Reconciliation failed.");
    } finally {
      setActionBusy(null);
    }
  }, [openRunId, canAct, role, token, onToast, load, openRun]);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Ingestion"
        title="Intake & reconciliation"
        description="Preview workbook imports, review row-level validation with verbatim-vs-normalized diffs, resolve duplicates and conflicts, then accept into internal staging. Previews write nothing; acceptance never creates ticket inventory, payments or partner-publication events."
        actions={
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">
            preview → review → accept
          </span>
        }
      />

      {/* upload / preview control */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-th-ink">New workbook preview</p>
            <Pill tone="info" title="Previews write nothing — only the accept action stages data">Preview only — no data written</Pill>
          </div>
          <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto]">
            <div>
              <Label htmlFor="intake-file" className="mb-1.5 block text-xs text-th-muted">
                Owner workbook export (.xlsx) or CSV (.csv) — max one file per preview run
              </Label>
              <Input
                id="intake-file"
                ref={fileRef}
                type="file"
                accept=".xlsx,.csv"
                disabled={uploading}
                onChange={(e) => void onFile(e.target.files?.[0])}
                className="border-th-line bg-th-sunken text-sm file:mr-3 file:rounded-md file:border-0 file:bg-th-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-th-ink"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Upload className="mr-2 h-3.5 w-3.5" aria-hidden />}
              {uploading ? "Reading file…" : "Choose file to preview"}
            </Button>
          </div>
          {uploadNote ? (
            <p className="rounded-lg border border-th-ok/30 bg-th-ok/10 p-2.5 text-xs text-th-ok">{uploadNote}</p>
          ) : null}
          {uploadError ? (
            <div role="alert" className="rounded-lg border border-th-danger/30 bg-th-danger/10 p-2.5 text-xs text-th-danger">
              {uploadError instanceof Error ? uploadError.message : "The preview request failed."}
            </div>
          ) : null}
          <p className="text-[10px] text-th-faint">
            Cell values are read verbatim and rendered as plain text downstream — formula-injection is neutralized upstream and never re-interpreted here.
          </p>
        </CardContent>
      </Card>

      {/* runs list */}
      {loading ? (
        <LoadingRows rows={5} label="Loading import runs" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : !runs || runs.length === 0 ? (
        <EmptyState
          title="No import runs yet"
          message="Preview the owner's workbook export above — the first run will appear here with its row-level validation table."
        />
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-th-faint">Import runs are audit records — every acceptance is reviewer-attributed</p>
            <CountBadge n={runs.length} />
          </div>

          {/* desktop table */}
          <Card className="hidden border-th-line bg-th-surface md:block">
            <CardContent className="p-0">
              <ScrollBox>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">File</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Read</TableHead>
                      <TableHead className="text-right">Accepted</TableHead>
                      <TableHead className="text-right">Quarantined</TableHead>
                      <TableHead className="text-right">Duplicates</TableHead>
                      <TableHead className="pr-4">Started</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {runs.map((r) => (
                      <TableRow
                        key={r.id}
                        className="cursor-pointer"
                        onClick={() => void openRun(r.id)}
                      >
                        <TableCell className="pl-4">
                          <button
                            type="button"
                            className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                            onClick={(e) => { e.stopPropagation(); void openRun(r.id); }}
                            aria-label={`Open import run ${r.filename}`}
                          >
                            <p className="max-w-56 truncate font-medium text-th-ink">{r.filename}</p>
                            <p className="font-mono text-[10px] text-th-faint">
                              <FileSpreadsheet className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden />
                              {r.format.toUpperCase()} · {r.id.slice(0, 8)}
                            </p>
                          </button>
                        </TableCell>
                        <TableCell className="text-[13px] text-th-muted">{r.source_system}</TableCell>
                        <TableCell>
                          <Pill tone={r.status === "FAILED" ? "danger" : r.status === "ACCEPTED" || r.status === "RECONCILED" ? "ok" : "info"}>
                            {prettifyEnum(r.status)}
                          </Pill>
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-muted">{r.counters.rows_read}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-muted">{r.counters.accepted}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-warn">{r.counters.quarantined}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-th-muted">{r.counters.duplicates}</TableCell>
                        <TableCell className="pr-4 whitespace-nowrap text-[11px] text-th-faint">{fmtStamp(r.started_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollBox>
            </CardContent>
          </Card>

          {/* mobile stacked cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {runs.map((r) => (
              <RunCard key={r.id} run={r} onOpen={(id) => void openRun(id)} />
            ))}
          </div>
        </>
      )}

      {/* run detail drawer */}
      <Sheet open={openRunId !== null} onOpenChange={(open) => { if (!open) setOpenRunId(null); }}>
        <SheetContent
          side="right"
          className="w-full border-th-line bg-th-bg p-0 overflow-y-auto thin-scrollbar sm:max-w-2xl"
        >
          <SheetHeader className="space-y-1 border-b border-th-line p-4">
            <SheetTitle className="flex items-center gap-2 text-lg text-th-ink">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-th-faint" aria-hidden />
              <span className="truncate">{detail?.run.filename ?? openRunId ?? "Import run"}</span>
            </SheetTitle>
            <SheetDescription className="text-xs text-th-faint">
              One reviewer reconciliation pass — verbatim truth on the left of every diff, normalized payload on the right. Acceptance stages internally only.
            </SheetDescription>
          </SheetHeader>

          {detailBusy ? (
            <div className="p-4"><LoadingRows rows={6} label="Loading import run" /></div>
          ) : detail ? (
            <div className="space-y-4 p-4">
              {/* run summary */}
              <section aria-labelledby="run-summary">
                <h3 id="run-summary" className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Preview summary</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <StatCard label="Rows read" value={detail.run.counters.rows_read} />
                  <StatCard label="Accepted" value={detail.run.counters.accepted} tone="ok" />
                  <StatCard label="Linked" value={detail.run.counters.linked} />
                  <StatCard label="Quarantined" value={detail.run.counters.quarantined} tone="warn" />
                  <StatCard label="Duplicates" value={detail.run.counters.duplicates} />
                  <StatCard label="Conflicts" value={detail.run.counters.conflicts} tone="danger" />
                </div>
                <div className="mt-2">
                  <FieldRow label="Run ID"><span className="break-all">{detail.run.id}</span></FieldRow>
                  <FieldRow label="Format / source">{detail.run.format.toUpperCase()} · {detail.run.source_system}</FieldRow>
                  <FieldRow label="Status"><Pill tone={detail.run.status === "FAILED" ? "danger" : detail.run.status === "ACCEPTED" || detail.run.status === "RECONCILED" ? "ok" : "info"}>{prettifyEnum(detail.run.status)}</Pill></FieldRow>
                  <FieldRow label="Started">{fmtStamp(detail.run.started_at)}{detail.run.started_by ? ` by ${detail.run.started_by}` : ""}</FieldRow>
                  <FieldRow label="Completed">{fmtStamp(detail.run.completed_at)}</FieldRow>
                  <FieldRow label="File SHA-256"><span className="break-all">{detail.run.file_sha256}</span></FieldRow>
                </div>
                {detail.run.tab_manifest.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {detail.run.tab_manifest.map((t) => (
                      <Pill key={t.tab} tone="neutral" title={`${t.tab}: ${t.rows} rows`}>
                        {t.tab} · {t.rows}
                      </Pill>
                    ))}
                  </div>
                ) : null}
              </section>

              <Separator className="bg-th-line" />

              {/* warnings */}
              {(detail.run.warnings.length > 0 || detail.warning_summary.length > 0) ? (
                <section aria-labelledby="run-warnings">
                  <h3 id="run-warnings" className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                    Warnings ({detail.warning_summary.reduce((a, w) => a + w.count, 0)})
                  </h3>
                  <div className="rounded-lg border border-th-warn/30 bg-th-warn/10 p-2.5">
                    <ul className="list-inside list-disc space-y-0.5 text-xs text-th-warn">
                      {detail.warning_summary.map((w) => (
                        <li key={w.code} className="font-mono">
                          {w.code} × {w.count}{w.example ? ` — e.g. ${w.example}` : ""}
                        </li>
                      ))}
                      {detail.run.warnings.map((w, i) => (
                        <li key={`run-w-${i}`} className="font-mono">{w}</li>
                      ))}
                    </ul>
                  </div>
                  {detail.run.error ? (
                    <p role="alert" className="mt-2 rounded-lg border border-th-danger/30 bg-th-danger/10 p-2.5 text-xs text-th-danger">
                      Run error: {detail.run.error}
                    </p>
                  ) : null}
                </section>
              ) : detail.run.error ? (
                <p role="alert" className="rounded-lg border border-th-danger/30 bg-th-danger/10 p-2.5 text-xs text-th-danger">
                  Run error: {detail.run.error}
                </p>
              ) : null}

              <Separator className="bg-th-line" />

              {/* validation rows */}
              <section aria-labelledby="run-rows">
                <h3 id="run-rows" className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                  Validation rows {rows ? `(${rows.length})` : ""}
                </h3>
                <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="row-disposition" className="sr-only">Disposition filter</Label>
                    <Select
                      value={disposition}
                      onValueChange={(v) => {
                        const next = v as ImportRowDisposition | "ALL";
                        setDisposition(next);
                        if (openRunId) void loadRows(openRunId, next, validation);
                      }}
                    >
                      <SelectTrigger id="row-disposition" className="w-full">
                        <SelectValue placeholder="Disposition" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All dispositions</SelectItem>
                        {DISPOSITION_OPTIONS.map((d) => (
                          <SelectItem key={d} value={d}>{prettifyEnum(d)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="row-validation" className="sr-only">Validation filter</Label>
                    <Select
                      value={validation}
                      onValueChange={(v) => {
                        const next = v as ImportRowValidation | "ALL";
                        setValidation(next);
                        if (openRunId) void loadRows(openRunId, disposition, next);
                      }}
                    >
                      <SelectTrigger id="row-validation" className="w-full">
                        <SelectValue placeholder="Validation" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All validation states</SelectItem>
                        {VALIDATION_OPTIONS.map((v) => (
                          <SelectItem key={v} value={v}>{prettifyEnum(v)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {rowsBusy ? (
                  <LoadingRows rows={4} label="Loading import rows" />
                ) : !rows || rows.length === 0 ? (
                  <EmptyState
                    title="No rows match"
                    message="Adjust the disposition or validation filters — every workbook row stays accounted for in the run counters."
                  />
                ) : (
                  <ScrollBox className="max-h-[520px]">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-4">Row</TableHead>
                          <TableHead>Entity</TableHead>
                          <TableHead>Disposition</TableHead>
                          <TableHead>Validation</TableHead>
                          <TableHead className="pr-4">Reasons</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((row) => {
                          const expanded = expandedRowId === row.id;
                          const toggle = () => setExpandedRowId(expanded ? null : row.id);
                          return (
                            <React.Fragment key={row.id}>
                              <TableRow className="cursor-pointer" onClick={toggle}>
                                <TableCell className="pl-4">
                                  <button
                                    type="button"
                                    className="flex items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                                    onClick={(e) => { e.stopPropagation(); toggle(); }}
                                    aria-expanded={expanded}
                                    aria-label={`Toggle raw vs normalized diff for ${row.tab} row ${row.row_index}`}
                                  >
                                    {expanded ? (
                                      <ChevronDown className="h-3.5 w-3.5 text-th-faint" aria-hidden />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5 text-th-faint" aria-hidden />
                                    )}
                                    <span>
                                      <span className="text-[13px] text-th-ink">
                                        {row.tab} #{row.row_index}
                                      </span>
                                      <span className="block font-mono text-[10px] text-th-faint">
                                        {asText(row.external_id)}
                                      </span>
                                    </span>
                                  </button>
                                </TableCell>
                                <TableCell className="font-mono text-[11px] text-th-muted">{row.entity_type}</TableCell>
                                <TableCell>
                                  <Pill tone={dispositionTone(row.disposition)} title={row.disposition}>
                                    {prettifyEnum(row.disposition)}
                                  </Pill>
                                </TableCell>
                                <TableCell>
                                  <Pill tone={validationTone(row.validation_status)} title={row.validation_status}>
                                    {row.validation_status}
                                  </Pill>
                                </TableCell>
                                <TableCell className="pr-4">
                                  {row.validation_reasons.length === 0 ? (
                                    <span className="text-[11px] text-th-faint">—</span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1">
                                      {row.validation_reasons.map((r) => (
                                        <span key={r} className="font-mono text-[10px] text-th-warn">{r}</span>
                                      ))}
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                              {expanded ? (
                                <TableRow>
                                  <TableCell colSpan={5} className="p-0">
                                    <div className="border-y border-th-line bg-th-sunken/40">
                                      <RowDiff row={row} />
                                      {row.linked_entity_id ? (
                                        <p className="px-6 py-1.5 font-mono text-[10px] text-th-faint">
                                          Linked staging entity: <span className="break-all">{row.linked_entity_id}</span>
                                          {row.reviewer ? ` · reviewed by ${row.reviewer} ${fmtStamp(row.reviewed_at)}` : ""}
                                        </p>
                                      ) : null}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              ) : null}
                            </React.Fragment>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </ScrollBox>
                )}
              </section>

              <Separator className="bg-th-line" />

              {/* reviewer actions — admin-gated, visible-but-disabled for staff */}
              <section aria-labelledby="run-actions">
                <h3 id="run-actions" className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Reviewer pass</h3>
                <div className="space-y-2.5 rounded-xl border border-th-line bg-th-surface p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => void onReconcile()}
                      disabled={!canAct || actionBusy !== null || detail.run.status === "ACCEPTED" || detail.run.status === "ROLLED_BACK"}
                    >
                      {actionBusy === "reconcile" ? (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : (
                        <ArrowRightLeft className="mr-2 h-3.5 w-3.5" aria-hidden />
                      )}
                      Re-run reconciliation pass
                    </Button>
                    <div className="flex min-w-56 items-center gap-2">
                      <Label htmlFor="intake-reviewer" className="sr-only">Reviewer name</Label>
                      <Input
                        id="intake-reviewer"
                        placeholder="Reviewer name"
                        value={reviewer}
                        onChange={(e) => setReviewer(e.target.value)}
                        disabled={!canAct || actionBusy !== null}
                        className="h-8 border-th-line bg-th-sunken text-sm"
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void onAccept()}
                      disabled={!canAct || actionBusy !== null || detail.run.status === "ACCEPTED" || detail.run.status === "ROLLED_BACK" || detail.run.status === "FAILED"}
                    >
                      {actionBusy === "accept" ? (
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : (
                        <Database className="mr-2 h-3.5 w-3.5" aria-hidden />
                      )}
                      Accept into internal staging
                    </Button>
                  </div>
                  {!canAct ? (
                    <p className="flex items-start gap-1.5 text-xs text-th-gold">
                      <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                      Admin role required for reconciliation and acceptance. The button stays visible and disabled —
                      hiding UI is not authorization, and the engine enforces this policy regardless of what this
                      workspace shows.
                    </p>
                  ) : (
                    <p className="text-xs text-th-muted">
                      Acceptance writes this run&apos;s classified rows into internal catalog staging with full lineage —
                      never into events, tiers, inventory or anything public.
                    </p>
                  )}
                  {detail.run.status === "ACCEPTED" ? (
                    <p className="text-xs text-th-ok">
                      This run was accepted{detail.run.started_by ? ` (started by ${detail.run.started_by})` : ""} — a repeated unchanged import is a no-op by contract.
                    </p>
                  ) : null}
                </div>
              </section>
            </div>
          ) : (
            <div className="p-4">
              <EmptyState title="Run unavailable" message="The import run detail could not be loaded. Close and retry." />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          {loading ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />}
          Refresh import runs
        </Button>
      </div>
    </div>
  );
}
