"use client";

/**
 * SpreadsheetPanel — the public bulk-upload surface (TH-CATALOG-INGEST-UX-01
 * Section 4): pick the filled template (.xlsx/.csv), upload it (base64 via
 * the same-origin engine proxy — the transport the catalog intake already
 * uses), then show the machine's row-level verdicts: per-row errors and
 * warnings, in-file duplicate detection, and what was normalized
 * (dates → YYYY-MM-DD, currency aliases → ISO codes, IANA timezones).
 */

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { uploadSpreadsheet, type UploadResult } from "@/lib/submission-client";

export function SpreadsheetPanel({
  onResult,
  current,
}: {
  onResult: (result: UploadResult) => void;
  current: { filename: string; summary: { rows_read: number; rows_valid: number; rows_with_errors: number } } | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const doUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await uploadSpreadsheet(file);
      setResult(r);
      onResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const shown = result ?? (current ? null : null);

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
          {busy ? "Validating rows…" : "Upload the filled workbook"}
        </button>
        <span className="text-[11px] text-th-faint">.xlsx or .csv · max 4 MiB · up to 500 rows</span>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-sunken px-4 py-3 text-xs text-th-danger">
          {error}
        </div>
      ) : null}

      {shown ? (
        <div className="space-y-3">
          <div className={`rounded-xl border px-4 py-3 ${shown.ok ? "border-th-ok/40 bg-th-sunken" : "border-th-warn/40 bg-th-sunken"}`}>
            <p className="flex items-center gap-2 text-xs font-semibold text-th-ink">
              {shown.ok ? <CheckCircle2 className="h-4 w-4 text-th-ok" aria-hidden /> : <AlertTriangle className="h-4 w-4 text-th-warn" aria-hidden />}
              {shown.filename} — {shown.summary.rows_valid}/{shown.summary.rows_read} rows clean
              {shown.summary.rows_with_errors > 0 ? ` · ${shown.summary.rows_with_errors} need fixes` : ""}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-th-muted">
              <span>Sheets: {shown.summary.sheets_read.join(", ")}</span>
              {shown.summary.duplicates > 0 && <span className="text-th-warn">{shown.summary.duplicates} duplicate row(s)</span>}
              {shown.summary.currencies.length > 0 && <span>Currencies: {shown.summary.currencies.join(", ")}</span>}
              {shown.summary.timezones.length > 0 && <span>Zones: {shown.summary.timezones.join(", ")}</span>}
            </p>
          </div>

          {shown.rows.some((r) => r.errors.length > 0 || r.warnings.length > 0) && (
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
                  {shown.rows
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

          {shown.ok && (
            <p className="text-[11px] text-th-faint">
              The parsed schedule is attached to this submission and travels with it into review. Fix and re-upload
              any time before submitting — the last upload wins.
            </p>
          )}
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
