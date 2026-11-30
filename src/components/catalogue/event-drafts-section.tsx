"use client";

/**
 * EventDraftsSection — the event-draft review workspace
 * (TH-WORKSHEET-EVENTS-01-R4), hosted as a Catalogue workspace section.
 *
 * The missing bridge, made visible: AUTHORIZED organizer worksheet rows
 * become UNPUBLISHED, organizer-owned event drafts inside the existing
 * commerce model. This surface walks the full gate chain:
 *
 *   convert  — pick an APPROVED_FOR_PUBLICATION submission (or accepted
 *              registry editions) and convert its rows; every row's
 *              disposition is reported (created / duplicate / conflict /
 *              invalid / rights / market / authorization / date)
 *   review   — row-level decisions (approve · request changes · reject)
 *              with server-side reviewer attribution
 *   publish  — the admin-only release gate (staff see it disabled)
 *
 * Honesty rules carried through the UI:
 *  - drafts are UNPUBLISHED until an admin publishes an APPROVED draft —
 *    the pill always shows the publication axis next to the draft state;
 *  - observed pricing renders as an observation, never an offer;
 *  - provenance (source submission/edition, worksheet row, checksum) is
 *    first-class on every draft;
 *  - research-only and unsupported-market rows are refused with reasons.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, BadgeCheck, CheckCircle2, ClipboardList, FileSpreadsheet,
  Loader2, Lock, RefreshCw, Rocket, Send, ShieldCheck, Ticket, XCircle,
} from "lucide-react";

import { SectionHeader, useCatalogue, asText, fmtMinorUnits, fmtStamp, prettifyEnum } from "@/components/catalogue/kit";
import {
  catalogClient,
  type EventDraftConversion, type EventDraftDetail, type EventDraftSummary,
} from "@/lib/catalog-client";
import { reviewList } from "@/lib/submission-client";

/** Human labels for the unresolved-field axis (R4-LR01 correction 1):
 * missing worksheet values stay VISIBLE and block publication — they are
 * never silently substituted. */
const UNRESOLVED_LABEL: Record<string, string> = {
  START_TIME: "start time",
  TIMEZONE: "timezone",
  CITY: "city",
  VENUE: "venue",
  CATEGORY: "category",
  ADMISSION_KIND: "admission kind",
  ADMISSION_TIERS: "admission tiers",
  ADMISSION_CURRENCY: "admission currency",
  CURRENCY_CONFLICT: "conflicting tier currencies",
  AUTHORIZED_CAPACITY: "authorized capacity",
  INVALID_QUANTITY: "invalid tier quantity",
  QUANTITY_OVERFLOW: "tier quantity above the maximum",
  INVALID_PRICE: "invalid tier price",
};

const unresolvedLabel = (u: string) => UNRESOLVED_LABEL[u] ?? u.toLowerCase().replace(/_/g, " ");

type Panel = "convert" | "drafts" | "approved" | "published" | "closed";

const PANELS: { id: Panel; label: string; icon: React.ReactNode }[] = [
  { id: "convert", label: "Convert", icon: <Send className="h-4 w-4" aria-hidden /> },
  { id: "drafts", label: "Drafts", icon: <ClipboardList className="h-4 w-4" aria-hidden /> },
  { id: "approved", label: "Approved", icon: <BadgeCheck className="h-4 w-4" aria-hidden /> },
  { id: "published", label: "Published", icon: <Rocket className="h-4 w-4" aria-hidden /> },
  { id: "closed", label: "Closed", icon: <XCircle className="h-4 w-4" aria-hidden /> },
];

const PANEL_STATES: Record<Exclude<Panel, "convert">, string[]> = {
  drafts: ["DRAFT_CREATED", "UNDER_REVIEW", "CHANGES_REQUESTED"],
  approved: ["APPROVED"],
  published: ["PUBLISHED"],
  closed: ["REJECTED"],
};

const DISPOSITION_TONE: Record<string, string> = {
  DRAFT_CREATED: "text-th-ok",
  ALREADY_CONVERTED: "text-th-muted",
  DUPLICATE_SLUG: "text-th-warn",
  CONFLICT_CONTENT: "text-th-danger",
  ROW_INVALID: "text-th-danger",
  RIGHTS_NOT_CONFIRMED: "text-th-danger",
  MARKET_UNSUPPORTED: "text-th-warn",
  RESEARCH_ONLY_BLOCKED: "text-th-warn",
  AUTHORIZATION_REQUIRED: "text-th-warn",
  ORGANIZER_NOT_LINKED: "text-th-warn",
  NO_CONFIRMED_DATE: "text-th-warn",
};

export function EventDraftsSection() {
  const { role, token } = useCatalogue();
  const [panel, setPanel] = useState<Panel>("convert");
  const [drafts, setDrafts] = useState<EventDraftSummary[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<EventDraftDetail | null>(null);
  const [approvedSubs, setApprovedSubs] = useState<{ reference: string; submitter_org: string | null; submitted_at: string | null }[]>([]);
  const [convertRef, setConvertRef] = useState("");
  const [conversion, setConversion] = useState<EventDraftConversion | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await catalogClient.eventDrafts({}, { role, token });
      setDrafts(res.drafts);
      setCounts(res.counts);
      const subs = await reviewList(token ?? (role === "admin" ? "demo-admin" : "demo-staff"), { status: "APPROVED_FOR_PUBLICATION" });
      setApprovedSubs(subs.submissions.map((s) => ({ reference: s.reference, submitter_org: s.submitter_org, submitted_at: s.submitted_at })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load event drafts");
    }
  }, [role, token]);

  useEffect(() => { void load(); }, [load]);

  const openDetail = useCallback(async (id: string) => {
    setSelected(id);
    setDetail(null);
    setNote("");
    try {
      setDetail(await catalogClient.eventDraft(id, { role, token }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load draft");
    }
  }, [role, token]);

  const convert = useCallback(async () => {
    if (!convertRef.trim()) return;
    setBusy(true); setError(null); setConversion(null);
    try {
      const res = await catalogClient.eventDraftsFromSubmission(convertRef.trim(), { role, token });
      setConversion(res);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "conversion failed");
    } finally { setBusy(false); }
  }, [convertRef, role, token, load]);

  const decide = useCallback(async (decision: "approve" | "request_changes" | "reject") => {
    if (!selected) return;
    setBusy(true); setError(null);
    try {
      await catalogClient.eventDraftDecision(selected, decision, note.trim() || undefined, { role, token });
      await openDetail(selected);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "decision failed");
    } finally { setBusy(false); }
  }, [selected, note, role, token, openDetail, load]);

  const publish = useCallback(async () => {
    if (!selected) return;
    setBusy(true); setError(null);
    try {
      await catalogClient.eventDraftPublish(selected, { role, token });
      await openDetail(selected);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "publish failed");
    } finally { setBusy(false); }
  }, [selected, role, token, openDetail, load]);

  const recordAuth = useCallback(async (input: {
    subject_type: string; subject_id: string; decision: string; basis: string; rights_scope?: string | null;
  }) => {
    setBusy(true); setError(null);
    try {
      await catalogClient.recordEventAuthorization(input, { role, token });
      await openDetail(selected!);
    } catch (e) {
      setError(e instanceof Error ? e.message : "recording the authorization failed");
    } finally { setBusy(false); }
  }, [selected, role, token, openDetail]);

  /* R4-LR02 A1/A2 — the controlled correction pathway (staff surface) */
  const correct = useCallback(async (corrections: { field: string; value: unknown; reason: string; tier_id?: string; basis?: string }[]) => {
    if (!selected || !detail) return;
    setBusy(true); setError(null);
    try {
      await catalogClient.eventDraftCorrections(selected, { expected_revision: detail.draft.revision ?? 0, corrections }, { role, token });
      await openDetail(selected);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "the correction could not be saved");
    } finally { setBusy(false); }
  }, [selected, detail, role, token, openDetail, load]);

  const submitForReview = useCallback(async () => {
    if (!selected) return;
    setBusy(true); setError(null);
    try {
      await catalogClient.eventDraftSubmitForReview(selected, { role, token });
      await openDetail(selected);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "submit for review failed");
    } finally { setBusy(false); }
  }, [selected, role, token, openDetail, load]);

  const filtered = useMemo(() => {
    if (!drafts) return null;
    if (panel === "convert") return drafts;
    return drafts.filter((d) => PANEL_STATES[panel].includes(d.draft_state));
  }, [drafts, panel]);

  const panelCount = (p: Panel) =>
    p === "convert" ? (approvedSubs.length) : (counts ? PANEL_STATES[p].reduce((n, s) => n + (counts[s] ?? 0), 0) : 0);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Back of house — catalogue"
        title="Event drafts"
        description="The authorized bridge from organizer worksheets to commerce: approved submissions and authorized registry editions become unpublished, organizer-owned event drafts with their admission tiers. Row-level review, accurate attribution, and an admin-only publish gate — a draft never reaches the public site by itself."
        actions={
          <button
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
          </button>
        }
      />

      <div className="flex gap-1.5 overflow-x-auto thin-scrollbar pb-1" role="tablist" aria-label="Event draft panels">
        {PANELS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={panel === p.id}
            onClick={() => { setPanel(p.id); setSelected(null); setDetail(null); setConversion(null); }}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              panel === p.id ? "bg-th-pill text-th-ink" : "text-th-muted hover:bg-th-surface hover:text-th-ink"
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

      {panel === "convert" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-th-line bg-th-surface p-4">
            <h3 className="text-sm font-semibold text-th-ink">Convert an approved submission</h3>
            <p className="mt-1 text-xs text-th-muted">
              Only <span className="font-mono">APPROVED_FOR_PUBLICATION</span> submissions with a machine-validated spreadsheet convert.
              Each valid Events row becomes one unpublished draft; every row reports its own disposition.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="draft-convert-ref">Submission reference</label>
              <input
                id="draft-convert-ref"
                value={convertRef}
                onChange={(e) => setConvertRef(e.target.value)}
                placeholder="THS-2611-…"
                className="h-11 flex-1 rounded-lg border border-th-line bg-th-sunken px-3 font-mono text-xs text-th-ink placeholder:text-th-faint"
              />
              <button
                onClick={() => void convert()}
                disabled={busy || !convertRef.trim()}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-th-gold-fill px-4 text-xs font-semibold text-th-ink disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="h-4 w-4" aria-hidden />}
                Create drafts
              </button>
            </div>
            {approvedSubs.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {approvedSubs.slice(0, 8).map((s) => (
                  <button
                    key={s.reference}
                    onClick={() => setConvertRef(s.reference)}
                    className="rounded-full border border-th-line bg-th-sunken px-2.5 py-1 font-mono text-[10px] text-th-muted hover:text-th-ink"
                    title={`approved ${s.submitted_at ?? ""}`}
                  >
                    {s.reference}{s.submitter_org ? ` · ${s.submitter_org}` : ""}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-th-faint">No approved submissions waiting for conversion.</p>
            )}
          </div>

          {conversion ? (
            <div className="rounded-xl border border-th-line bg-th-surface p-4">
              <h3 className="text-sm font-semibold text-th-ink">
                Conversion result — {conversion.source?.kind === "SUBMISSION" ? `submission ${conversion.source.ref}` : "registry editions"}
              </h3>
              <p className="mt-1 text-xs text-th-muted">
                {conversion.created} created · {conversion.skipped} skipped · {conversion.flagged} flagged · {conversion.invalid} invalid
              </p>
              <ul className="mt-3 space-y-1.5">
                {conversion.outcomes.map((o, i) => (
                  <li key={i} className="rounded-lg border border-th-line bg-th-sunken px-3 py-2 text-xs">
                    <span className={`font-mono font-semibold ${DISPOSITION_TONE[o.disposition] ?? "text-th-ink"}`}>{o.disposition}</span>
                    <span className="ml-2 text-th-ink">{asText(o.title)}</span>
                    <span className="ml-2 text-th-faint">{o.source_row}</span>
                    {o.reasons.length > 0 ? <span className="block text-th-muted">{o.reasons.join(" · ")}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,380px)_1fr]">
          <div className="space-y-2">
            {filtered === null ? (
              <div className="flex h-24 items-center justify-center rounded-xl border border-th-line bg-th-surface">
                <Loader2 className="h-5 w-5 animate-spin text-th-faint" aria-label="Loading drafts" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-th-line bg-th-surface px-4 py-6 text-center">
                <p className="text-xs text-th-muted">No drafts in this panel yet.</p>
              </div>
            ) : (
              filtered.map((d) => (
                <button
                  key={d.event_id}
                  onClick={() => void openDetail(d.event_id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    selected === d.event_id ? "border-th-gold-fill bg-th-sunken" : "border-th-line bg-th-surface hover:border-th-faint"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-th-ink">{d.title}</span>
                    <span className="shrink-0 rounded-full bg-th-sunken px-2 py-0.5 text-[10px] font-semibold text-th-muted">{prettifyEnum(d.draft_state)}</span>
                  </div>
                  <p className="mt-1 truncate text-xs text-th-muted">
                    {d.city ? `${d.city} · ` : ""}{d.venue ? `${d.venue} · ` : ""}{d.starts_at.slice(0, 10)}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-th-faint">
                    <span className="font-mono">{d.source_kind === "SUBMISSION" ? d.source_ref : "registry"}</span>
                    <span aria-hidden>·</span>
                    <span>{d.tier_count} tier{d.tier_count === 1 ? "" : "s"}</span>
                    <span aria-hidden>·</span>
                    <span>{d.publication_status === "PUBLISHED" ? "published" : "unpublished"}</span>
                    {d.unresolved.length > 0 ? (
                      <span className="rounded-full bg-th-warn/15 px-1.5 py-0.5 font-semibold text-th-warn">{d.unresolved.length} unresolved</span>
                    ) : null}
                    {!d.market_approved && d.publication_status !== "PUBLISHED" ? (
                      <span className="rounded-full bg-th-warn/15 px-1.5 py-0.5 font-semibold text-th-warn">market not approved</span>
                    ) : null}
                  </p>
                </button>
              ))
            )}
          </div>

          <div>
            {selected && detail ? (
              <DraftDetailCard
                detail={detail}
                role={role}
                busy={busy}
                note={note}
                setNote={setNote}
                onDecide={(d) => void decide(d)}
                onPublish={() => void publish()}
                onRecordAuth={(input) => void recordAuth(input)}
                onCorrect={(c) => void correct(c)}
                onSubmitForReview={() => void submitForReview()}
              />
            ) : selected ? (
              <div className="flex h-40 items-center justify-center rounded-xl border border-th-line bg-th-surface">
                <Loader2 className="h-5 w-5 animate-spin text-th-faint" aria-label="Loading draft" />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-th-line bg-th-surface px-4 py-10 text-center">
                <p className="text-xs text-th-muted">Select a draft to review its provenance, tiers and audit trail.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DraftDetailCard({
  detail, role, busy, note, setNote, onDecide, onPublish, onRecordAuth, onCorrect, onSubmitForReview,
}: {
  detail: EventDraftDetail;
  role: "staff" | "admin";
  busy: boolean;
  note: string;
  setNote: (v: string) => void;
  onDecide: (d: "approve" | "request_changes" | "reject") => void;
  onPublish: () => void;
  onRecordAuth: (input: { subject_type: string; subject_id: string; decision: string; basis: string; rights_scope?: string | null }) => void;
  onCorrect: (corrections: { field: string; value: unknown; reason: string; tier_id?: string; basis?: string }[]) => void;
  onSubmitForReview: () => void;
}) {
  const { event, draft, tiers, owner, publication_audit, submission, publication_gate } = detail;
  const decidable = ["DRAFT_CREATED", "UNDER_REVIEW", "CHANGES_REQUESTED"].includes(draft.state);
  const [authBasis, setAuthBasis] = useState("");
  const [authScope, setAuthScope] = useState("");
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-th-ink">{event.title}</h3>
            <p className="mt-0.5 text-xs text-th-muted">
              {asText(event.city)}, {asText(event.country)} · {asText(event.venue)} · {event.starts_at.replace("T", " ").slice(0, 16)} {event.timezone_iana ? `(${event.timezone_iana})` : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${event.publication_status === "PUBLISHED" ? "bg-th-ok/15 text-th-ok" : "bg-th-sunken text-th-muted"}`}>
              {event.publication_status === "PUBLISHED" ? "PUBLISHED — live" : "UNPUBLISHED — invisible to fans"}
            </span>
            <span className="rounded-full bg-th-sunken px-2.5 py-1 text-[10px] font-semibold text-th-muted">{prettifyEnum(draft.state)}</span>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
          <div><dt className="text-th-faint">Source</dt><dd className="font-mono text-th-ink">{draft.source_kind === "SUBMISSION" ? `submission ${draft.source_ref}` : `edition ${draft.source_ref}`}</dd></div>
          <div><dt className="text-th-faint">Organizer</dt><dd className="text-th-ink">{asText(draft.organizer_name)}</dd></div>
          <div><dt className="text-th-faint">Owner</dt><dd className="text-th-ink">{owner ? asText(owner.owner_name) : "—"}</dd></div>
          <div><dt className="text-th-faint">Category</dt><dd className="text-th-ink">{event.category ? asText(event.category) : <span className="text-th-warn">unresolved</span>}</dd></div>
          <div><dt className="text-th-faint">Admission</dt><dd className="text-th-ink">{event.admission_kind && event.admission_kind !== "UNKNOWN" ? prettifyEnum(event.admission_kind) : <span className="text-th-warn">unresolved</span>}</dd></div>
          <div><dt className="text-th-faint">Market</dt><dd className="text-th-ink">{asText(event.market)}{publication_gate && !publication_gate.market_approved ? <span className="ml-1 text-th-warn">(not yet approved for publication)</span> : null}</dd></div>
          <div><dt className="text-th-faint">Date precision</dt><dd className="text-th-ink">{event.date_precision === "FULL" ? "FULL — time + zone verified" : <span className="text-th-warn">{asText(event.date_precision) || "DAY — time/zone unresolved"}</span>}</dd></div>
          {submission ? (
            <div className="col-span-2 sm:col-span-3"><dt className="text-th-faint">Submission</dt><dd className="font-mono text-th-ink">{submission.reference} · {submission.status} · {asText(submission.submitter_email)}</dd></div>
          ) : null}
          {draft.source_row && typeof draft.source_row === "object" && "origin" in (draft.source_row as Record<string, unknown>) ? (
            <div className="col-span-2 sm:col-span-3"><dt className="text-th-faint">Worksheet row</dt><dd className="font-mono text-th-ink">{String((draft.source_row as Record<string, unknown>).origin)}</dd></div>
          ) : null}
        </dl>

        {draft.unresolved.length > 0 ? (
          <div role="alert" className="mt-3 rounded-lg border border-th-warn/50 bg-th-warn/5 px-3 py-2 text-xs text-th-warn">
            <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />
            <span className="font-semibold">Unresolved — blocks publication:</span>{" "}
            {draft.unresolved.map(unresolvedLabel).join(" · ")}
            <span className="mt-1 block text-th-muted">
              Missing information is never substituted with defaults. Ask the organizer for the real values; publication stays closed until every field resolves.
            </span>
          </div>
        ) : null}
      </div>

      {/* R4-LR02 A1/A2 — the controlled correction workspace (staff) */}
      {event.publication_status !== "PUBLISHED" && draft.state !== "PUBLISHED" ? (
        <CorrectionPanel detail={detail} busy={busy} onCorrect={onCorrect} onSubmitForReview={onSubmitForReview} />
      ) : null}

      {/* the correction history (provenance: previous → corrected, actor, reason) */}
      {draft.corrections && draft.corrections.length > 0 ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <h4 className="text-sm font-semibold text-th-ink">Correction history</h4>
          <ul className="mt-2 space-y-1.5 text-xs">
            {[...draft.corrections].reverse().slice(0, 12).map((c) => (
              <li key={c.seq} className="rounded-lg border border-th-line/60 bg-th-sunken px-2.5 py-1.5">
                <span className="font-mono text-[10px] text-th-faint">#{c.seq} · {fmtStamp(c.at)}</span>{" "}
                <span className="font-semibold text-th-ink">{c.field}{c.tier_id ? ` (${c.tier_id})` : ""}</span>:{" "}
                <span className="text-th-muted">{JSON.stringify(c.previous)} → {JSON.stringify(c.corrected)}</span>
                {c.basis ? <span className="text-th-gold"> · evidence: {c.basis}</span> : null}
                <span className="block text-th-faint">by {c.actor} — {c.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <h4 className="text-sm font-semibold text-th-ink">Admission tiers</h4>
        {tiers.length === 0 ? (
          <p className="mt-2 text-xs text-th-warn">
            <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />
            No tiers yet — a paid draft cannot be approved or published without an authorized offer.
          </p>
        ) : (
          <table className="mt-2 w-full text-xs">
            <thead>
              <tr className="text-left text-th-faint">
                <th className="py-1 pr-3 font-medium">Tier</th>
                <th className="py-1 pr-3 font-medium">Price</th>
                <th className="py-1 pr-3 font-medium">Qty</th>
                <th className="py-1 font-medium">Per order</th>
              </tr>
            </thead>
            <tbody>
              {tiers.map((t) => (
                <tr key={t.id} className="border-t border-th-line/60">
                  <td className="py-1.5 pr-3 text-th-ink">{t.name}</td>
                  <td className="py-1.5 pr-3 text-th-ink">{fmtMinorUnits(t.price_minor, event.currency)}</td>
                  <td className="py-1.5 pr-3 text-th-ink">{t.remaining}</td>
                  <td className="py-1.5 text-th-ink">{t.per_order_limit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {Array.isArray(draft.observed_pricing) && (draft.observed_pricing as unknown[]).length > 0 ? (
          <p className="mt-2 text-[10px] text-th-faint">
            Observed pricing (SOURCE_OBSERVED — context, never an offer):{" "}
            {(draft.observed_pricing as { currency: string; from_minor: number; to_minor: number }[]).map((p) => fmtMinorUnits(p.from_minor, p.currency)).join(", ")}
          </p>
        ) : null}
      </div>

      {decidable ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <h4 className="text-sm font-semibold text-th-ink">Review decision</h4>
          <p className="mt-1 text-xs text-th-muted">
            Decisions are attributed to your authenticated account ({draft.decided_by ? `last: ${draft.decided_by}` : "no decision yet"}).
          </p>
          <label className="sr-only" htmlFor="draft-note">Decision note</label>
          <input
            id="draft-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note recorded with the decision"
            className="mt-2 h-11 w-full rounded-lg border border-th-line bg-th-sunken px-3 text-xs text-th-ink placeholder:text-th-faint"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => onDecide("approve")} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-th-ok/90 px-4 text-xs font-semibold text-white disabled:opacity-50">
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Approve
            </button>
            <button onClick={() => onDecide("request_changes")} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-th-line px-4 text-xs font-semibold text-th-ink disabled:opacity-50">
              <AlertTriangle className="h-4 w-4" aria-hidden /> Request changes
            </button>
            <button onClick={() => onDecide("reject")} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-th-danger/50 px-4 text-xs font-semibold text-th-danger disabled:opacity-50">
              <XCircle className="h-4 w-4" aria-hidden /> Reject
            </button>
          </div>
        </div>
      ) : null}

      {(decidable || draft.state === "APPROVED") && publication_gate ? (
        <div className="rounded-xl border border-th-line bg-th-surface p-4">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-th-ink">
            <ShieldCheck className="h-4 w-4 text-th-faint" aria-hidden /> Publication gate — recorded authorization evidence
          </h4>
          <p className="mt-1 text-xs text-th-muted">
            Approval and release <span className="font-semibold">verify</span> an independently recorded organizer ticket-selling authorization — they never create one. A worksheet “yes” is an attestation, not proof.
          </p>
          {publication_gate.ok ? (
            <p className="mt-2 rounded-lg border border-th-ok/40 bg-th-ok/5 px-3 py-2 text-xs text-th-ok">
              <BadgeCheck className="mr-1 inline h-3.5 w-3.5" aria-hidden />
              Verified: {publication_gate.authorization?.subject_type} · {publication_gate.authorization?.subject_id} — basis “{publication_gate.authorization?.basis}”, decided {fmtStamp(publication_gate.authorization?.decided_at ?? "")} by {publication_gate.authorization?.decided_by}
              {publication_gate.authorization?.rights_scope ? ` · scope ${publication_gate.authorization.rights_scope}` : ""}
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              <p className="rounded-lg border border-th-warn/50 bg-th-warn/5 px-3 py-2 text-xs text-th-warn">
                <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                {publication_gate.code === "MARKET_NOT_APPROVED"
                  ? `Market ${event.market} is outside the authorized Wave 1 publication markets — a separate market approval must be recorded before release.`
                  : "No valid recorded authorization yet — approval and publication are both refused until the organizer's ticket-selling right is recorded with its evidence basis."}
              </p>
              <ul className="space-y-0.5">
                {publication_gate.checked.map((c, i) => (
                  <li key={i} className="text-[11px] text-th-faint">
                    <span className="font-mono">{c.subject_type}:{c.subject_id}</span> → {c.outcome}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {role === "admin" && !publication_gate.ok && publication_gate.code !== "MARKET_NOT_APPROVED" && draft.organizer_org_id ? (
            <div className="mt-3 rounded-lg border border-th-line bg-th-sunken p-3">
              <p className="text-[11px] font-semibold text-th-ink">Record the organizer authorization (admin, separately attributed)</p>
              <label className="sr-only" htmlFor="auth-basis">Evidence basis</label>
              <input
                id="auth-basis"
                value={authBasis}
                onChange={(e) => setAuthBasis(e.target.value)}
                placeholder="Evidence basis (required) — e.g. signed LOI / agreement reference"
                className="mt-2 h-10 w-full rounded-lg border border-th-line bg-th-surface px-3 text-xs text-th-ink placeholder:text-th-faint"
              />
              <label className="sr-only" htmlFor="auth-scope">Rights scope</label>
              <input
                id="auth-scope"
                value={authScope}
                onChange={(e) => setAuthScope(e.target.value)}
                placeholder="Rights scope (optional) — market list e.g. ZW,ZA or ALL"
                className="mt-2 h-10 w-full rounded-lg border border-th-line bg-th-surface px-3 text-xs text-th-ink placeholder:text-th-faint"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  onClick={() => onRecordAuth({ subject_type: "organization", subject_id: draft.organizer_org_id!, decision: "GRANTED", basis: authBasis.trim(), rights_scope: authScope.trim() || null })}
                  disabled={busy || !authBasis.trim()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-th-ok/90 px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Record GRANTED
                </button>
                <button
                  onClick={() => onRecordAuth({ subject_type: "organization", subject_id: draft.organizer_org_id!, decision: "REVOKED", basis: authBasis.trim() || "rights withdrawal" })}
                  disabled={busy}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-th-danger/50 px-3 text-xs font-semibold text-th-danger disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden /> Record REVOKED
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {draft.state === "APPROVED" ? (
        <div className="rounded-xl border border-th-gold-fill/60 bg-th-surface p-4">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-th-ink">
            <Rocket className="h-4 w-4 text-th-gold" aria-hidden /> Publish gate
          </h4>
          <p className="mt-1 text-xs text-th-muted">
            Publishing flips the publication axis to PUBLISHED — the event appears on the public site immediately. The engine re-verifies the recorded authorization, the unresolved fields and the authorized capacity at this moment; publishing writes no authorization of its own.
          </p>
          {role === "admin" ? (
            <button onClick={onPublish} disabled={busy} className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-th-gold-fill px-4 text-xs font-semibold text-th-ink disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Rocket className="h-4 w-4" aria-hidden />} Publish this event
            </button>
          ) : (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-th-line bg-th-sunken px-3 py-2 text-xs text-th-muted">
              <Lock className="h-3.5 w-3.5" aria-hidden /> Admin role required to publish (the engine enforces this regardless of what the UI shows).
            </p>
          )}
        </div>
      ) : null}

      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-th-ink">
          <ShieldCheck className="h-4 w-4 text-th-faint" aria-hidden /> Audit trail
        </h4>
        <ul className="mt-2 space-y-1">
          {publication_audit.map((a, i) => (
            <li key={i} className="rounded-lg border border-th-line/60 bg-th-sunken px-3 py-1.5 text-[11px]">
              <span className="font-mono text-th-soft">{a.action}</span>
              <span className="text-th-faint"> {a.from_state} → {a.to_state} </span>
              <span className="text-th-muted">by {a.actor} · {fmtStamp(a.at)}</span>
              {a.reason ? <span className="block text-th-faint">{a.reason}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* R4-LR02 A1/A2 — the staff-side correction workspace                  */
/* ------------------------------------------------------------------ */

const CORRECTABLE_FIELDS: { field: string; label: string; placeholder: string }[] = [
  { field: "starts_at_date", label: "Start date", placeholder: "2027-05-14" },
  { field: "start_time", label: "Start time", placeholder: "19:30" },
  { field: "timezone", label: "Time zone (IANA)", placeholder: "Africa/Harare" },
  { field: "city", label: "City", placeholder: "Harare" },
  { field: "venue", label: "Venue", placeholder: "Verified venue name" },
  { field: "category", label: "Category", placeholder: "music" },
  { field: "admission_kind", label: "Admission kind", placeholder: "paid | free_registration" },
  { field: "currency", label: "Currency (all tiers)", placeholder: "USD" },
  { field: "description", label: "Description", placeholder: "…" },
  { field: "tier.add", label: "Add a tier", placeholder: "name / price / currency / per_order_limit (JSON)" },
];

function CorrectionPanel({
  detail, busy, onCorrect, onSubmitForReview,
}: {
  detail: EventDraftDetail;
  busy: boolean;
  onCorrect: (corrections: { field: string; value: unknown; reason: string; tier_id?: string; basis?: string }[]) => void;
  onSubmitForReview: () => void;
}) {
  const { draft, tiers, event } = detail;
  const editable = draft.state !== "PUBLISHED" && event.publication_status !== "PUBLISHED";
  const [field, setField] = useState("venue");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [tierId, setTierId] = useState(tiers[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const [basis, setBasis] = useState("");
  const [open, setOpen] = useState(false);

  if (!editable) return null;

  const applyField = () => {
    if (!value.trim() || reason.trim().length < 3) return;
    let parsed: unknown = value.trim();
    if (field === "tier.add") {
      try { parsed = JSON.parse(String(value)); } catch { return; }
    }
    onCorrect([{ field, value: parsed, reason: reason.trim() }]);
    setValue(""); setReason("");
  };

  const applyCapacity = () => {
    if (!tierId || !qty || Number(qty) < 1 || basis.trim().length < 3) return;
    onCorrect([{ field: "capacity", tier_id: tierId, value: Number(qty), basis: basis.trim(), reason: reason.trim() || `authorized capacity ${qty} recorded` }]);
    setQty(""); setBasis(""); setReason("");
  };

  const submittable = ["DRAFT_CREATED", "CHANGES_REQUESTED", "REJECTED"].includes(draft.state);

  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-th-ink">
          <ClipboardList className="h-4 w-4 text-th-faint" aria-hidden /> Correction workspace
        </h4>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-th-line px-3.5 text-[11px] font-semibold text-th-soft hover:border-th-faint hover:text-th-ink"
        >
          {open ? "Close" : "Correct a field"}
        </button>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-th-muted">
        Every correction preserves the original worksheet value, records previous → corrected with the actor, time and reason,
        revalidates the unresolved list, and resets an APPROVED draft to review when the change is material.
        {draft.revision !== undefined ? <span className="ml-1 font-mono text-th-faint">(revision {draft.revision} — conflict-safe)</span> : null}
      </p>

      {open ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <div>
            <label htmlFor="corr-field" className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-th-faint">Field</label>
            <select
              id="corr-field"
              className="min-h-9 w-full rounded-lg border border-th-line bg-th-surface px-2 text-xs text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              value={field}
              onChange={(e) => setField(e.target.value)}
            >
              {CORRECTABLE_FIELDS.map((f) => <option key={f.field} value={f.field}>{f.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="corr-value" className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-th-faint">Corrected value</label>
            <input
              id="corr-value"
              className="min-h-9 w-full rounded-lg border border-th-line bg-th-surface px-2 text-xs text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              value={value}
              placeholder={CORRECTABLE_FIELDS.find((f) => f.field === field)?.placeholder}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="corr-reason" className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-th-faint">Reason (required)</label>
            <input
              id="corr-reason"
              className="min-h-9 w-full rounded-lg border border-th-line bg-th-surface px-2 text-xs text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              value={reason}
              placeholder="e.g. venue confirmed by organizer email"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <button
            onClick={applyField}
            disabled={busy || !value.trim() || reason.trim().length < 3}
            className="inline-flex min-h-9 items-center gap-1.5 self-end rounded-full bg-th-gold-fill px-4 text-[11px] font-bold text-th-on-gold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />} Apply
          </button>
        </div>
      ) : null}

      {/* A2 — the authorized-capacity form */}
      {tiers.length > 0 ? (
        <div className="mt-3 rounded-lg border border-th-line/70 bg-th-sunken p-3">
          <p className="text-[11px] font-semibold text-th-ink">Authorized capacity (A2)</p>
          <p className="mt-0.5 text-[11px] text-th-muted">
            A zero-inventory tier stays at zero until an independently authorized quantity is recorded here — with its evidence.
            Quantities are never inferred from venue size or research.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
            <div>
              <label htmlFor="cap-tier" className="sr-only">Tier</label>
              <select
                id="cap-tier"
                className="min-h-9 w-full rounded-lg border border-th-line bg-th-surface px-2 text-xs text-th-ink"
                value={tierId}
                onChange={(e) => setTierId(e.target.value)}
              >
                {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} (qty {t.remaining})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="cap-qty" className="sr-only">Authorized quantity</label>
              <input
                id="cap-qty"
                type="number"
                min={1}
                className="min-h-9 w-full rounded-lg border border-th-line bg-th-surface px-2 text-xs text-th-ink"
                value={qty}
                placeholder="quantity"
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="cap-basis" className="sr-only">Capacity evidence</label>
              <input
                id="cap-basis"
                className="min-h-9 w-full rounded-lg border border-th-line bg-th-surface px-2 text-xs text-th-ink"
                value={basis}
                placeholder="capacity evidence / approval reference (required)"
                onChange={(e) => setBasis(e.target.value)}
              />
            </div>
            <button
              onClick={applyCapacity}
              disabled={busy || !tierId || !qty || Number(qty) < 1 || basis.trim().length < 3}
              className="inline-flex min-h-9 items-center gap-1.5 self-end rounded-full border border-th-gold-fill px-4 text-[11px] font-bold text-th-gold hover:text-th-ink disabled:opacity-50"
            >
              <Ticket className="h-3.5 w-3.5" aria-hidden /> Record
            </button>
          </div>
        </div>
      ) : null}

      {submittable ? (
        <button
          onClick={onSubmitForReview}
          disabled={busy}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-th-line px-4 text-[11px] font-semibold text-th-soft hover:border-th-faint hover:text-th-ink disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden /> Submit for review (UNDER_REVIEW)
        </button>
      ) : null}
    </div>
  );
}
