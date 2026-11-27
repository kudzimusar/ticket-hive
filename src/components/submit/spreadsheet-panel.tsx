"use client";

/**
 * SpreadsheetPanel — the public bulk-upload surface (TH-CATALOG-INGEST-UX-01
 * Section 4; LR03 §5 binding contract): pick the filled template
 * (.xlsx/.csv), upload it (base64 via the same-origin engine proxy), then
 * show the machine's row-level verdicts: per-row errors and warnings,
 * in-file duplicate detection, cross-sheet relationship checks
 * (admissions→events, events→venues, contacts→organizations), and what was
 * normalized (dates → YYYY-MM-DD, currency aliases → ISO codes, IANA
 * timezones).
 *
 * Two modes (LR03 §5):
 *  - BOUND (default when a draft exists): the upload is POSTed to
 *    /api/submissions/:ref/spreadsheet with the submitter's manage token —
 *    the engine parses, cross-sheet-validates and DURABLY stores the
 *    accepted structure + source checksum (spreadsheet_json). The reviewer
 *    sees every row; re-upload replaces atomically (no duplicates).
 *  - PREVIEW (no draft yet): the anonymous /api/submissions/upload endpoint
 *    validates rows so the submitter can fix them before creating anything.
 *    Nothing is persisted.
 */

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, ShieldCheck, Upload } from "lucide-react";
import { bindSpreadsheet, uploadSpreadsheet, type BoundSpreadsheet, type UploadResult } from "@/lib/submission-client";

type Shown = (UploadResult & { persisted?: boolean }) | BoundSpreadsheet | null;

const isBound = (s: Shown): s is BoundSpreadsheet =>
  !!s && "source_sha256" in s;

export function SpreadsheetPanel({
  bind,
  current,
}: {
  /** When present (draft exists) uploads bind durably to the submission. */
  bind?: { ref: string; manageToken: string } | null;
  current?: { filename: string; summary: { rows_read: number; rows_valid: number; rows_with_errors: number } } | null;
  onResult?: (result: UploadResult) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Shown>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const doUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      if (bind) {
        const r = await bindSpreadsheet(bind.ref, bind.manageToken, file);
        setResult(r.spreadsheet);
      } else {
        const r = await uploadSpreadsheet(file);
        setResult(r);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const rows = result ? ("rows" in result ? result.rows : []) : [];
  const summary = result ? result.summary : null;
  const relationships = isBound(result) ? result.relationships : null;

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void doUpload(f);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line bg-th-surface px-5 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
          {busy ? "Validating rows…" : bind ? "Upload and attach the workbook" : "Validate the workbook"}
        </button>
        <span className="text-[11px] text-th-faint">.xlsx or .csv · max 4 MiB · up to 500 rows</span>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-sunken px-4 py-3 text-xs text-th-danger">
          {error}
        </div>
      ) : null}

      {result && summary ? (
        <div className="space-y-3">
          <div className={`rounded-xl border px-4 py-3 ${result.ok ? "border-th-ok/40 bg-th-sunken" : "border-th-warn/40 bg-th-sunken"}`}>
            <p className="flex items-center gap-2 text-xs font-semibold text-th-ink">
              {result.ok ? <CheckCircle2 className="h-4 w-4 text-th-ok" aria-hidden /> : <AlertTriangle className="h-4 w-4 text-th-warn" aria-hidden />}
              {isBound(result) ? result.filename : (result as UploadResult).filename} — {summary.rows_valid}/{summary.rows_read} rows clean
              {summary.rows_with_errors > 0 ? ` · ${summary.rows_with_errors} need fixes` : ""}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-th-muted">
              <span>Sheets: {summary.sheets_read.join(", ")}</span>
              {summary.duplicates > 0 && <span className="text-th-warn">{summary.duplicates} duplicate row(s)</span>}
              {summary.currencies.length > 0 && <span>Currencies: {summary.currencies.join(", ")}</span>}
              {summary.timezones.length > 0 && <span>Zones: {summary.timezones.join(", ")}</span>}
              {relationships && relationships.errors.length > 0 && (
                <span className="text-th-danger">{relationships.errors.length} cross-sheet problem(s)</span>
              )}
            </p>
            {isBound(result) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-th-faint">
                <ShieldCheck className="h-3.5 w-3.5 text-th-ok" aria-hidden />
                Attached to this submission · source sha256 <code className="font-mono">{result.source_sha256.slice(0, 12)}…</code>
                {relationships && relationships.checked.length > 0 && <> · references checked: {relationships.checked.join(", ")}</>}
              </p>
            )}
          </div>

          {relationships && (relationships.errors.length > 0 || relationships.warnings.length > 0) && (
            <div className="overflow-x-auto rounded-xl border border-th-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-th-deep">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Sheet</th>
                    <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Row</th>
                    <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Cross-sheet issue</th>
                  </tr>
                </thead>
                <tbody>
                  {relationships.errors.map((e, i) => (
                    <tr key={`re${i}`} className="border-t border-th-line align-top">
                      <td className="px-3 py-2 text-th-muted">{e.sheet}</td>
                      <td className="px-3 py-2 font-mono text-th-ink">{e.row}</td>
                      <td className="px-3 py-2 text-th-danger">
                        <code className="rounded bg-th-sunken px-1 font-mono text-[10px]">{e.field}</code> {e.message}
                      </td>
                    </tr>
                  ))}
                  {relationships.warnings.map((w, i) => (
                    <tr key={`rw${i}`} className="border-t border-th-line align-top">
                      <td className="px-3 py-2 text-th-muted">{w.sheet}</td>
                      <td className="px-3 py-2 font-mono text-th-ink">{w.row}</td>
                      <td className="px-3 py-2 text-th-warn">
                        <code className="rounded bg-th-sunken px-1 font-mono text-[10px]">{w.field}</code> {w.message}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {rows.some((r) => r.errors.length > 0 || r.warnings.length > 0) && (
            <div className="overflow-x-auto rounded-xl border border-th-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-th-deep">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Row</th>
                    <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Sheet</th>
                    <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => r.errors.length > 0 || r.warnings.length > 0)
                    .map((r) => (
                      <tr key={r.row_number} className="border-t border-th-line align-top">
                        <td className="px-3 py-2 font-mono text-th-ink">{r.row_number}</td>
                        <td className="px-3 py-2 text-th-muted">{r.sheet}</td>
                        <td className="px-3 py-2">
                          <ul className="space-y-1">
                            {r.errors.map((e, i) => (
                              <li key={`e${i}`} className="text-th-danger">
                                <code className="rounded bg-th-sunken px-1 font-mono text-[10px]">{e.field}</code> {e.message}
                              </li>
                            ))}
                            {r.warnings.map((w, i) => (
                              <li key={`w${i}`} className="text-th-warn">
                                <code className="rounded bg-th-sunken px-1 font-mono text-[10px]">{w.field}</code> {w.message}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-[11px] text-th-faint">
            {bind
              ? "The attached schedule travels with this submission into review — the reviewer sees every row, error and cross-sheet reference. Fix and re-upload any time before submitting; the last upload replaces the previous one."
              : "Nothing is stored yet — this is a validation preview. Start the submission first to attach the schedule."}
          </p>
        </div>
      ) : current ? (
        <p className="flex items-center gap-2 rounded-xl border border-th-line bg-th-deep px-4 py-3 text-xs text-th-muted">
          <FileSpreadsheet className="h-4 w-4 text-th-gold" aria-hidden />
          {current.filename} attached ({current.summary.rows_valid}/{current.summary.rows_read} rows clean). Re-upload to replace.
        </p>
      ) : null}
    </div>
  );
}
