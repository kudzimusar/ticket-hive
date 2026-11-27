"use client";

/**
 * SubmissionsSection — the BOH review workspace for public stakeholder
 * submissions (TH-CATALOG-INGEST-UX-01 Section 6), hosted as the tenth
 * section of the Catalogue workspace. Seven panels, one discipline:
 *
 *   1. Queue        — SUBMITTED / VALIDATING (the intake funnel)
 *   2. In review    — UNDER_REVIEW (the reviewer's working set)
 *   3. Corrections  — NEEDS_CORRECTION (waiting on the submitter)
 *   4. Verified     — VERIFIED + the APPROVE action (admin-gated server-side)
 *   5. Approved     — APPROVED_FOR_PUBLICATION + identity linkage
 *   6. Closed       — REJECTED / WITHDRAWN (the honest record)
 *   7. Audit        — the full submission_events feed
 *
 * Anti-impersonation is a first-class reviewer affordance: every detail
 * shows provenance (verified email, IP hash, user agent, similar-org
 * hints), and linkage to an existing catalog identity is an explicit,
 * recorded reviewer decision — never automatic.
 *
 * Scope note (ticket §6): approved submissions LINK to existing
 * organization/series identities; they never write commerce. The Clients
 * console stays separate (it is its own workspace tab) — nothing here
 * touches client accounts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, BadgeCheck, CheckCircle2, ClipboardList, ExternalLink, Eye,
  FileDown, Inbox, Link2, Loader2, Lock, RefreshCw, ShieldCheck, XCircle,
} from "lucide-react";
import { SectionHeader, useCatalogue, asText } from "@/components/catalogue/kit";
import {
  auditFeed, linkIdentities, reviewDetail, reviewList, reviewTransition,
  PATH_LABELS, STATUS_META,
  type AuditEvent, type ReviewDetail, type ReviewListRow, type SubmissionStatus,
} from "@/lib/submission-client";

type Panel =
  | "queue" | "inreview" | "corrections" | "verified" | "approved" | "closed" | "audit";

const PANELS: { id: Panel; label: string; icon: React.ReactNode }[] = [
  { id: "queue", label: "Queue", icon: <Inbox className="h-4 w-4" aria-hidden /> },
  { id: "inreview", label: "In review", icon: <ClipboardList className="h-4 w-4" aria-hidden /> },
  { id: "corrections", label: "Corrections", icon: <AlertTriangle className="h-4 w-4" aria-hidden /> },
  { id: "verified", label: "Verified", icon: <BadgeCheck className="h-4 w-4" aria-hidden /> },
  { id: "approved", label: "Approved", icon: <CheckCircle2 className="h-4 w-4" aria-hidden /> },
  { id: "closed", label: "Closed", icon: <XCircle className="h-4 w-4" aria-hidden /> },
  { id: "audit", label: "Audit", icon: <ShieldCheck className="h-4 w-4" aria-hidden /> },
];

const PANEL_STATUSES: Record<Exclude<Panel, "audit">, SubmissionStatus[]> = {
  queue: ["SUBMITTED", "VALIDATING"],
  inreview: ["UNDER_REVIEW"],
  corrections: ["NEEDS_CORRECTION"],
  verified: ["VERIFIED"],
  approved: ["APPROVED_FOR_PUBLICATION"],
  closed: ["REJECTED", "WITHDRAWN"],
};

export function SubmissionsSection() {
  const { role, token } = useCatalogue();
  const bearer = token ?? (role === "admin" ? "demo-admin" : "demo-staff");
  const [panel, setPanel] = useState<Panel>("queue");
  const [rows, setRows] = useState<ReviewListRow[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [audit, setAudit] = useState<AuditEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await reviewList(bearer);
      setRows(res.submissions);
      setCounts(res.counts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not load submissions");
    }
  }, [bearer]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = useCallback(async (idOrRef: string) => {
    setSelected(idOrRef);
    setDetail(null);
    setNote("");
    try {
      setDetail(await reviewDetail(bearer, idOrRef));
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not load the submission");
    }
  }, [bearer]);

  useEffect(() => {
    if (panel === "audit" && audit === null) {
      auditFeed(bearer)
        .then((r) => setAudit(r.events))
        .catch(() => setAudit([]));
    }
  }, [panel, audit, bearer]);

  const transition = async (to: SubmissionStatus) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const d = await reviewTransition(bearer, selected, to, note.trim() || undefined);
      setDetail(d);
      setNote("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : `could not move to ${to}`);
    } finally {
      setBusy(false);
    }
  };

  const link = async (linkBody: { org_id?: string; series_id?: string }) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      setDetail(await linkIdentities(bearer, selected, linkBody));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "linkage failed");
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    if (!rows) return null;
    if (panel === "audit") return rows;
    return rows.filter((r) => PANEL_STATUSES[panel].includes(r.status));
  }, [rows, panel]);

  const panelCount = (p: Panel): number =>
    p === "audit" ? (audit?.length ?? 0) : (counts ? PANEL_STATUSES[p].reduce((n, s) => n + (counts[s] ?? 0), 0) : 0);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Back of house — catalogue"
        title="Public submissions"
        description="The stakeholder submission queue: organizers, promoters, venues, partner programs and public recommendations. Review, verify, approve for publication — and link approved submissions to existing catalog identities. Nothing here writes commerce; approval authorizes, onboarding publishes."
        actions={
          <button
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
          </button>
        }
      />

      {/* the seven panels */}
      <div className="flex gap-1.5 overflow-x-auto thin-scrollbar pb-1" role="tablist" aria-label="Submission review panels">
        {PANELS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={panel === p.id}
            onClick={() => {
              setPanel(p.id);
              setSelected(null);
              setDetail(null);
            }}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              panel === p.id
                ? "bg-th-pill text-th-ink"
                : "text-th-muted hover:bg-th-surface hover:text-th-ink"
            }`}
          >
            <span className={panel === p.id ? "text-th-gold" : "text-th-faint"} aria-hidden>{p.icon}</span>
            {p.label}
            <span className="rounded-full bg-th-sunken px-1.5 text-[10px] text-th-muted">{panelCount(p.id)}</span>
          </button>
        ))}
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-sunken px-4 py-3 text-xs text-th-danger">
          {error}
        </div>
      ) : null}

      {panel === "audit" ? (
        <AuditPanel events={audit} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,380px)_1fr]">
          {/* the list */}
          <div className="space-y-2">
            {filtered === null ? (
              <div className="flex h-24 items-center justify-center rounded-xl border border-th-line bg-th-surface">
                <Loader2 className="h-5 w-5 animate-spin text-th-faint" aria-label="Loading submissions" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-th-line bg-th-surface px-4 py-6 text-center">
                <p className="text-xs text-th-muted">Nothing in {PANELS.find((p) => p.id === panel)?.label.toLowerCase()} right now.</p>
              </div>
            ) : (
              filtered.map((r) => (
                <button
                  key={r.id}
                  onClick={() => void openDetail(r.reference)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    selected === r.reference
                      ? "border-th-gold-fill bg-th-sunken"
                      : "border-th-line bg-th-surface hover:border-th-faint"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-th-ink">{r.reference}</span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] ${STATUS_META[r.status].tone}`}>
                      {STATUS_META[r.status].label}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-th-muted">
                    {PATH_LABELS[r.path as keyof typeof PATH_LABELS] ?? r.path}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-th-faint">
                    {r.submitter_org || r.submitter_name} · {r.submitter_email}
                    {r.email_verified_at ? " · verified" : " · UNVERIFIED"}
                  </p>
                </button>
              ))
            )}
          </div>

          {/* the detail */}
          <div className="min-w-0">
            {detail ? (
              <DetailPanel
                detail={detail}
                role={role}
                bearer={bearer}
                note={note}
                setNote={setNote}
                busy={busy}
                onTransition={transition}
                onLink={link}
              />
            ) : (
              <div className="flex h-full min-h-40 items-center justify-center rounded-xl border border-dashed border-th-line bg-th-surface/50 px-6 text-center">
                <p className="text-xs text-th-faint">
                  {selected ? "Loading…" : "Select a submission to review it — provenance, validation, payload and the decision controls."}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function DetailPanel({
  detail, role, bearer, note, setNote, busy, onTransition, onLink,
}: {
  detail: ReviewDetail;
  role: string;
  bearer: string;
  note: string;
  setNote: (v: string) => void;
  busy: boolean;
  onTransition: (to: SubmissionStatus) => void;
  onLink: (body: { org_id?: string; series_id?: string }) => void;
}) {
  const s = detail.submission;
  const errors = s.validation?.reasons.filter((r) => r.severity === "error") ?? [];
  const isAdmin = role === "admin";

  return (
    <div className="space-y-4">
      {/* headline + provenance (anti-impersonation surface) */}
      <div className="rounded-xl border border-th-line bg-th-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-mono text-sm font-bold text-th-ink">{s.reference}</p>
            <p className="mt-0.5 text-xs text-th-muted">
              {PATH_LABELS[s.path as keyof typeof PATH_LABELS] ?? s.path} · submitted {s.submitted_at ? new Date(s.submitted_at).toLocaleDateString("en-GB") : "—"}
            </p>
          </div>
          <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${STATUS_META[s.status].tone}`}>
            {STATUS_META[s.status].label}
          </span>
        </div>

        <div className="mt-3 grid gap-2 rounded-lg bg-th-deep p-3 text-[11px] text-th-muted sm:grid-cols-2">
          <p><span className="text-th-faint">Submitter:</span> {asText(s.submitter_name)} · <span className="font-mono">{asText(s.submitter_email)}</span></p>
          <p>
            <span className="text-th-faint">Email:</span>{" "}
            {s.email_verified_at ? (
              <span className="font-semibold text-th-ok">verified {new Date(s.email_verified_at).toLocaleDateString("en-GB")}</span>
            ) : (
              <span className="font-semibold text-th-warn">NOT verified</span>
            )}
          </p>
          <p className="truncate"><span className="text-th-faint">Org:</span> {asText(s.submitter_org)}</p>
          <p className="truncate"><span className="text-th-faint">IP (hashed):</span> <span className="font-mono">{s.submitter_ip_hash ? s.submitter_ip_hash.slice(0, 16) : "—"}</span></p>
          <p className="sm:col-span-2 truncate"><span className="text-th-faint">Agent:</span> <span className="font-mono">{asText(s.user_agent)}</span></p>
          <p className="sm:col-span-2 truncate"><span className="text-th-faint">Content hash:</span> <span className="font-mono">{s.content_hash ? s.content_hash.slice(0, 24) : "—"}</span></p>
        </div>

        {detail.similar_orgs.length > 0 && (
          <div className="mt-2 rounded-lg border border-th-warn/40 bg-th-sunken p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-th-warn">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Possible existing identity — review before approving
            </p>
            <ul className="mt-1.5 space-y-1">
              {detail.similar_orgs.map((o) => (
                <li key={o.id} className="text-[11px] text-th-muted">
                  {o.name} · {asText(o.market)} · {asText(o.city)} {o.verified ? "· verified" : ""}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[10px] text-th-faint">
              Impersonation check: does the verified email domain belong to this organization? Linkage below records your decision.
            </p>
          </div>
        )}
      </div>

      {/* validation */}
      {s.validation && (errors.length > 0 || (s.validation.reasons.filter((r) => r.severity === "warning").length > 0)) && (
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-th-faint">Machine validation</h4>
          <ul className="mt-2 space-y-1">
            {s.validation.reasons.map((r, i) => (
              <li key={i} className={`text-[11px] ${r.severity === "error" ? "text-th-danger" : "text-th-warn"}`}>
                <code className="rounded bg-th-sunken px-1 font-mono text-[10px]">{r.field}</code> {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* payload summary */}
      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-th-faint">Submission payload</h4>
        <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-[11px] sm:grid-cols-2">
          <Row k="Event" v={s.payload?.event?.name} />
          <Row k="Category / genre" v={[s.payload?.event?.category, s.payload?.event?.genre].filter(Boolean).join(" · ")} />
          <Row k="When" v={[s.payload?.event?.start_date, s.payload?.event?.start_time, s.payload?.event?.timezone].filter(Boolean).join(" · ")} />
          <Row k="Venue" v={s.payload?.event?.venue_name} />
          <Row k="City / country" v={[s.payload?.event?.city, s.payload?.event?.country].filter(Boolean).join(", ")} />
          <Row k="Organization" v={s.payload?.organization?.name} />
          <Row k="Admission" v={s.payload?.event?.admission_kind} />
          <Row
            k="Tiers"
            v={s.payload?.admissions?.tiers?.map((t) => `${t.name} ${t.price} ${s.payload?.admissions?.currency} ×${t.quantity}`).join(" · ")}
          />
          <Row k="Capacity" v={s.payload?.event?.expected_capacity ? String(s.payload.event.expected_capacity) : undefined} />
          <Row k="Rights confirmed" v={s.payload?.mediaLegal?.rights_confirmation ? "yes" : "no"} />
        </dl>
        {s.spreadsheet && (
          <div className="mt-3 rounded-lg bg-th-deep p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-th-ink">
              <FileDown className="h-3.5 w-3.5 text-th-gold" aria-hidden /> {s.spreadsheet.filename}
            </p>
            <p className="mt-1 text-[11px] text-th-muted">
              {s.spreadsheet.summary.rows_valid}/{s.spreadsheet.summary.rows_read} rows clean
              {s.spreadsheet.summary.rows_with_errors > 0 ? ` · ${s.spreadsheet.summary.rows_with_errors} with errors` : ""}
              {s.spreadsheet.summary.duplicates > 0 ? ` · ${s.spreadsheet.summary.duplicates} duplicate(s)` : ""}
              {s.spreadsheet.summary.currencies.length ? ` · ${s.spreadsheet.summary.currencies.join(", ")}` : ""}
            </p>
            {/* LR03 §5: durable provenance + cross-sheet evidence the reviewer
             * must see for every uploaded row, error and relationship. */}
            {"source_sha256" in s.spreadsheet && s.spreadsheet.source_sha256 ? (
              <p className="mt-1 font-mono text-[10px] text-th-faint">
                source sha256 {String(s.spreadsheet.source_sha256).slice(0, 16)}… · uploaded {String(s.spreadsheet.uploaded_at ?? "")}
                {s.spreadsheet.ok === false ? " · NOT CLEAN — submitter must correct and re-upload before approval" : " · clean"}
              </p>
            ) : null}
            {s.spreadsheet.relationships && s.spreadsheet.relationships.checked.length > 0 ? (
              <p className="mt-1 text-[10px] text-th-faint">references checked: {s.spreadsheet.relationships.checked.join(" · ")}</p>
            ) : null}
            {s.spreadsheet.relationships && (s.spreadsheet.relationships.errors.length > 0 || s.spreadsheet.relationships.warnings.length > 0) ? (
              <ul className="mt-1.5 space-y-1">
                {s.spreadsheet.relationships.errors.map((e, i) => (
                  <li key={`rse${i}`} className="text-[10px] text-th-danger">
                    [{e.sheet} r{e.row} <code className="font-mono">{e.field}</code>] {e.message}
                  </li>
                ))}
                {s.spreadsheet.relationships.warnings.map((w, i) => (
                  <li key={`rsw${i}`} className="text-[10px] text-th-warn">
                    [{w.sheet} r{w.row} <code className="font-mono">{w.field}</code>] {w.message}
                  </li>
                ))}
              </ul>
            ) : null}
            {s.spreadsheet.rows && s.spreadsheet.rows.length > 0 ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-th-gold">
                  every uploaded row ({s.spreadsheet.rows.length})
                </summary>
                <div className="mt-1.5 max-h-64 overflow-auto rounded border border-th-line">
                  <table className="w-full text-left text-[10px]">
                    <thead className="bg-th-sunken sticky top-0">
                      <tr>
                        <th className="px-2 py-1 font-semibold text-th-faint">Row</th>
                        <th className="px-2 py-1 font-semibold text-th-faint">Sheet</th>
                        <th className="px-2 py-1 font-semibold text-th-faint">Key fields</th>
                        <th className="px-2 py-1 font-semibold text-th-faint">Issues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.spreadsheet.rows.map((r) => {
                        const d = (r.data ?? {}) as Record<string, unknown>;
                        const keys = ["event_name", "tier_name", "venue_name", "organizer_name", "start_date", "price", "quantity", "rights_confirmation"]
                          .filter((k) => d[k] !== undefined && d[k] !== null && String(d[k]).trim() !== "");
                        return (
                          <tr key={r.row_number} className="border-t border-th-line align-top">
                            <td className="px-2 py-1 font-mono text-th-ink">{r.row_number}</td>
                            <td className="px-2 py-1 text-th-muted">{r.sheet}</td>
                            <td className="px-2 py-1 text-th-muted">
                              {keys.map((k) => (
                                <span key={k} className="mr-2">
                                  <code className="font-mono text-[9px] text-th-faint">{k}</code> {String(d[k])}
                                </span>
                              ))}
                            </td>
                            <td className="px-2 py-1">
                              {[...(r.errors ?? []), ...(r.warnings ?? [])].map((e, i) => (
                                <span key={i} className="mr-2 text-th-danger">
                                  <code className="font-mono text-[9px]">{e.field}</code> {e.message}
                                </span>
                              ))}
                              {r.duplicate_of ? <span className="text-th-warn">duplicate of row {r.duplicate_of}</span> : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : null}
          </div>
        )}
        {detail.attachments.length > 0 && (
          <ul className="mt-3 space-y-1">
            {detail.attachments.map((a) => (
              <li key={a.id}>
                <a
                  href={`/api/engine/catalog/submissions/${encodeURIComponent(s.id)}/attachments/${encodeURIComponent(a.id)}`}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-th-gold underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden /> {a.filename} ({a.kind}, {Math.round(a.size_bytes / 1024)} KiB)
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* linkage */}
      {(s.status === "VERIFIED" || s.status === "APPROVED_FOR_PUBLICATION") && (
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-th-faint">
            <Link2 className="h-3.5 w-3.5" aria-hidden /> Identity linkage
          </h4>
          {detail.linked_org ? (
            <p className="mt-2 text-[11px] text-th-ok">
              Linked to <strong>{detail.linked_org.name}</strong> ({asText(detail.linked_org.market)} · {asText(detail.linked_org.city)})
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {detail.similar_orgs.length > 0 ? (
                detail.similar_orgs.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => onLink({ org_id: o.id })}
                    disabled={busy || !isAdmin}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-[11px] font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink disabled:opacity-40"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden /> Link to “{o.name}” {o.verified ? "(verified)" : ""}
                  </button>
                ))
              ) : (
                <p className="text-[11px] text-th-muted">No similar catalog organization found — approve as a new identity, or create the organization in the Organizations section first and link it here.</p>
              )}
              {!isAdmin && (
                <p className="flex items-center gap-1.5 text-[10px] text-th-faint">
                  <Lock className="h-3 w-3" aria-hidden /> Linkage is an admin decision.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* timeline */}
      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-th-faint">Audit trail</h4>
        <ol className="mt-2 space-y-2 border-l border-th-line pl-3.5">
          {detail.events.map((e, i) => (
            <li key={i} className="relative text-[11px]">
              <span className="absolute -left-[19px] top-1 h-1.5 w-1.5 rounded-full bg-th-gold-fill" aria-hidden />
              <p className="font-semibold text-th-ink">{e.to_status}</p>
              <p className="text-th-muted">{e.note} · <span className="font-mono">{e.actor}</span></p>
              <p className="text-th-faint">{new Date(e.created_at).toLocaleString("en-GB")}</p>
            </li>
          ))}
        </ol>
      </div>

      {/* decisions */}
      {["UNDER_REVIEW", "VERIFIED", "NEEDS_CORRECTION"].includes(s.status) && (
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-th-faint">Decision</h4>
          <label htmlFor="decision-note" className="sr-only">Decision note (recorded in the audit trail)</label>
          <textarea
            id="decision-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Decision note — recorded verbatim in the audit trail (e.g. 'contact verified against the org's public bookings line')"
            className="mt-2 w-full min-h-16 rounded-lg border border-th-line bg-th-deep px-3 py-2 text-xs text-th-ink placeholder:text-th-ghost focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            maxLength={2000}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {s.status === "UNDER_REVIEW" && (
              <>
                <ActionBtn onClick={() => onTransition("NEEDS_CORRECTION")} disabled={busy} tone="warn" label="Send back for correction" icon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden />} />
                <ActionBtn onClick={() => onTransition("REJECTED")} disabled={busy} tone="danger" label="Reject" icon={<XCircle className="h-3.5 w-3.5" aria-hidden />} />
                <ActionBtn
                  onClick={() => onTransition("VERIFIED")}
                  disabled={busy || !isAdmin}
                  tone="ok"
                  label={isAdmin ? "Mark verified" : "Mark verified (admin)"}
                  icon={<BadgeCheck className="h-3.5 w-3.5" aria-hidden />}
                />
              </>
            )}
            {s.status === "VERIFIED" && (
              <>
                <ActionBtn
                  onClick={() => onTransition("APPROVED_FOR_PUBLICATION")}
                  disabled={busy || !isAdmin}
                  tone="gold"
                  label={isAdmin ? "Approve for publication" : "Approve for publication (admin)"}
                  icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                />
                <ActionBtn onClick={() => onTransition("REJECTED")} disabled={busy} tone="danger" label="Reject" icon={<XCircle className="h-3.5 w-3.5" aria-hidden />} />
              </>
            )}
            {s.status === "NEEDS_CORRECTION" && (
              <ActionBtn onClick={() => onTransition("UNDER_REVIEW")} disabled={busy} tone="plain" label="Move back to review" icon={<ClipboardList className="h-3.5 w-3.5" aria-hidden />} />
            )}
          </div>
          {!isAdmin && s.status !== "NEEDS_CORRECTION" && (
            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-th-faint">
              <Lock className="h-3 w-3" aria-hidden /> VERIFIED and APPROVED_FOR_PUBLICATION are admin decisions (release control); the engine enforces this regardless of the UI.
            </p>
          )}
        </div>
      )}

      {s.decision_notes && (
        <p className="rounded-xl border border-th-line bg-th-deep px-4 py-3 text-[11px] text-th-muted">
          <span className="font-semibold text-th-ink">Last decision note:</span> {s.decision_notes}
          {s.reviewed_by ? <span className="text-th-faint"> · {s.reviewed_by}</span> : null}
        </p>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v?: string }) {
  return (
    <div className="flex min-w-0 gap-2">
      <dt className="shrink-0 text-th-faint">{k}</dt>
      <dd className="min-w-0 truncate text-th-ink">{v || "—"}</dd>
    </div>
  );
}

function ActionBtn({
  onClick, disabled, tone, label, icon,
}: {
  onClick: () => void;
  disabled?: boolean;
  tone: "gold" | "ok" | "warn" | "danger" | "plain";
  label: string;
  icon: React.ReactNode;
}) {
  const tones: Record<string, string> = {
    gold: "bg-th-gold-fill text-th-on-gold hover:opacity-90",
    ok: "border border-th-ok/50 text-th-ok hover:bg-th-sunken",
    warn: "border border-th-warn/50 text-th-warn hover:bg-th-sunken",
    danger: "border border-th-danger/50 text-th-danger hover:bg-th-sunken",
    plain: "border border-th-line text-th-soft hover:border-th-faint hover:text-th-ink",
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold transition-colors disabled:opacity-40 ${tones[tone]}`}
    >
      {icon} {label}
    </button>
  );
}

function AuditPanel({ events }: { events: AuditEvent[] | null }) {
  if (events === null) {
    return (
      <div className="flex h-24 items-center justify-center rounded-xl border border-th-line bg-th-surface">
        <Loader2 className="h-5 w-5 animate-spin text-th-faint" aria-label="Loading audit feed" />
      </div>
    );
  }
  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-th-line bg-th-surface px-4 py-6 text-center">
        <p className="text-xs text-th-muted">No submission events yet.</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-th-line bg-th-surface">
      <table className="w-full text-left text-[11px]">
        <thead className="bg-th-deep">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold text-th-faint">When</th>
            <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Submission</th>
            <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Transition</th>
            <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Actor</th>
            <th scope="col" className="px-3 py-2 font-semibold text-th-faint">Note</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e, i) => (
            <tr key={i} className="border-t border-th-line align-top">
              <td className="whitespace-nowrap px-3 py-2 text-th-faint">{new Date(e.created_at).toLocaleString("en-GB")}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-th-ink">{e.reference}</td>
              <td className="whitespace-nowrap px-3 py-2 text-th-muted">{e.from_status ?? "∅"} → <span className="font-semibold text-th-ink">{e.to_status}</span></td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-th-muted">{e.actor}</td>
              <td className="px-3 py-2 text-th-muted">{e.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
