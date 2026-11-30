"use client";

/**
 * ImportCenterView — the ORGANIZER Event Import & Correction Center
 * (TH-EVENT-IMPORT-UX-01, delivered with TH-WORKSHEET-EVENTS-01-R4-LR02).
 *
 * A dedicated organizer-facing experience — NOT the internal staff
 * Catalogue workspace. Eight steps on one honest rails:
 *   1 Choose how to add events · 2 Get the template · 3 Upload & inspect
 *   4 Review event cards · 5 Correct issues · 6 Save drafts
 *   7 Submit for review (checklist) · 8 Track progress.
 * Plus Import History with a human-readable revision comparison (C2).
 *
 * DESIGN RULES (assignment §5 + §6):
 *  - plain English, no developer terminology — users never see parser
 *    objects, raw JSON, identifiers, checksums or stack traces;
 *  - every issue links to the field that needs attention (Step 5);
 *  - statuses are presentation labels mapped to verified backend states;
 *  - responsive at 1440×900 / 768×1024 / 390×844, with lightweight
 *    loading, bounded lists and recoverable upload failures (C3);
 *  - accessibility: labeled controls, 44px targets, focus rings, keyboard
 *    navigable steps (existing design system).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowRight, CheckCircle2, ChevronRight, Clock, FileSpreadsheet,
  FileUp, History, ListChecks, Loader2, MapPin, PencilLine, RefreshCw, Send,
  Ticket, UploadCloud, XCircle,
} from "lucide-react";
import type { ViewProps } from "@/lib/views";
import { PageHero } from "@/components/discovery/kit";
import { HonestyNote, inputCls, FieldLabel } from "@/components/submit/kit";
import {
  fetchOrganizerDrafts, fetchOrganizerDraft, correctOrganizerDraft,
  submitOrganizerDraftForReview, fetchImportHistory, compareImports,
  STATUS_LABEL, STATUS_TONE, fmtMoney, fmtWhen,
  type OrganizerDraft, type OrganizerDraftSummary, type ImportHistoryEntry,
  type RevisionComparison, type CorrectionRequest,
} from "@/lib/organizer-client";
import {
  uploadSpreadsheet, createDraft, bindSpreadsheet, submitDraft,
  verifyEmail, resendVerification, rememberKey, saveDraft,
  templateDownloadUrl, STATUS_META,
  type UploadResult, type SubmissionStatus,
} from "@/lib/submission-client";
import { getFanSession } from "@/lib/fan-auth";

type Tab = "add" | "drafts" | "history";

export function ImportCenterView({ navigate }: ViewProps) {
  const [tab, setTab] = useState<Tab>("add");
  const session = getFanSession();
  const draftsCount = useDraftsAttentionCount();

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow="For organizers"
        title="Add and manage your events"
        cover="/brand/hero-festival.png"
        meta="Upload a schedule, fix what is missing, submit for review — nothing is published until it is approved"
      >
        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-th-soft">
          {session
            ? `Signed in as ${session.user.name || session.user.email}. Every draft you see here belongs to your organization.`
            : "Sign in to see your own drafts and import history. You can still upload a schedule without an account — we track it with a submission key."}
        </p>
      </PageHero>

      {/* the three areas (Steps 1–3 live under Add; 4–8 under Drafts; C2 under History) */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Organizer areas">
        {([
          { id: "add", label: "Add events", icon: <UploadCloud className="h-4 w-4" aria-hidden /> },
          { id: "drafts", label: `Event drafts${draftsCount ? ` · ${draftsCount} need you` : ""}`, icon: <Ticket className="h-4 w-4" aria-hidden /> },
          { id: "history", label: "Import history", icon: <History className="h-4 w-4" aria-hidden /> },
        ] as { id: Tab; label: string; icon: React.ReactNode }[]).map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
              tab === t.id ? "border-th-gold-fill bg-th-sunken text-th-ink" : "border-th-line bg-th-surface text-th-soft hover:border-th-faint hover:text-th-ink"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === "add" ? <AddEventsPanel navigate={navigate} onDone={() => setTab("drafts")} /> : null}
      {tab === "drafts" ? <DraftsPanel /> : null}
      {tab === "history" ? <HistoryPanel /> : null}

      <HonestyNote>
        Every upload is reviewed by our team before anything reaches the public site. Ticket quantities are only set from an
        authorization you provide — never guessed from a venue size or past sales. Nothing here can publish without that approval.
      </HonestyNote>
    </div>
  );
}

/** Number of drafts with open issues, for the tab badge (Step 8 cue).
 * Anonymous visitors own no drafts — skip the call entirely so the
 * anonymous page produces no failed-authorization console noise. */
function useDraftsAttentionCount(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!getFanSession()) return; // signed-in organizers only
    fetchOrganizerDrafts()
      .then((res) => alive && setN(res.counts?.needs_attention ?? 0))
      .catch(() => alive && setN(0));
    return () => { alive = false; };
  }, []);
  return n;
}

/* ================================================================== */
/* Steps 1–3: choose method, template, upload & inspect                 */
/* ================================================================== */

type Method = "manual" | "excel" | "csv" | "continue" | "attention";

function AddEventsPanel({ navigate, onDone }: { navigate: ViewProps["navigate"]; onDone: () => void }) {
  const [method, setMethod] = useState<Method | null>(null);

  return (
    <div className="space-y-4">
      {/* Step 1 — choose how to add events */}
      <StepBlock step={1} title="Choose how to add events">
        <div className="grid gap-3 sm:grid-cols-2">
          {([
            { id: "manual", label: "Create one event manually", blurb: "A short form — best for a single event.", icon: <PencilLine className="h-5 w-5" aria-hidden /> },
            { id: "excel", label: "Upload an Excel worksheet", blurb: "For tours, fixture lists and multi-day schedules.", icon: <FileSpreadsheet className="h-5 w-5" aria-hidden /> },
            { id: "csv", label: "Upload a CSV file", blurb: "Same template, plain text format.", icon: <FileUp className="h-5 w-5" aria-hidden /> },
            { id: "continue", label: "Continue a previous import", blurb: "Pick up where you left off.", icon: <History className="h-5 w-5" aria-hidden /> },
          ] as { id: Method; label: string; blurb: string; icon: React.ReactNode }[]).map((m) => (
            <button
              key={m.id}
              onClick={() => setMethod(m.id)}
              aria-pressed={method === m.id}
              className={`group flex min-h-28 flex-col rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                method === m.id ? "border-th-gold-fill bg-th-sunken" : "border-th-line bg-th-surface hover:border-th-faint hover:bg-th-sunken/60"
              }`}
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-th-line text-th-soft" aria-hidden>{m.icon}</span>
              <span className="mt-2 text-sm font-semibold text-th-ink">{m.label}</span>
              <span className="mt-0.5 text-xs text-th-muted">{m.blurb}</span>
            </button>
          ))}
          <button
            onClick={() => { setMethod("attention"); onDone(); }}
            className="group flex min-h-28 flex-col rounded-2xl border border-th-warn/40 bg-th-warn/5 p-4 text-left transition-colors hover:border-th-warn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-th-warn/40 text-th-warn" aria-hidden><AlertTriangle className="h-5 w-5" aria-hidden /></span>
            <span className="mt-2 text-sm font-semibold text-th-ink">Review drafts needing attention</span>
            <span className="mt-0.5 text-xs text-th-muted">Fix missing details on drafts you already started.</span>
          </button>
        </div>
      </StepBlock>

      {/* Step 2 — the template */}
      <StepBlock step={2} title="Get the template" aside={
        <a
          href={templateDownloadUrl}
          download="tickethive-event-template.xlsx"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
        >
          <FileSpreadsheet className="h-4 w-4" aria-hidden /> Download the template
        </a>
      }>
        <div className="grid gap-3 text-xs leading-relaxed text-th-muted sm:grid-cols-2">
          <ul className="space-y-1.5">
            <li><strong className="text-th-ink">Events sheet — one row per event.</strong> Required: event name, start date (YYYY-MM-DD), city, country, venue and time zone (e.g. Africa/Harare). Start time (HH:MM) is needed before tickets go on sale.</li>
            <li><strong className="text-th-ink">Admissions sheet — one row per ticket type.</strong> Ticket name, currency (USD, ZAR, ZiG, KES, NGN or GHS), price like 25.00, and the quantity you are authorized to sell.</li>
            <li><strong className="text-th-ink">Venues and Contacts sheets.</strong> Venue details and who we should talk to.</li>
          </ul>
          <ul className="space-y-1.5">
            <li><strong className="text-th-ink">Dates:</strong> day-month-year in YYYY-MM-DD. Include a start time when you know it.</li>
            <li><strong className="text-th-ink">Currencies:</strong> one currency per event — all ticket types must match.</li>
            <li><strong className="text-th-ink">Quantities:</strong> only numbers you are authorized to sell. Leave blank or zero and we will ask you to confirm with an approval reference.</li>
            <li className="text-th-faint">A filled-in fictional example is included in the template&apos;s first rows.</li>
          </ul>
        </div>
      </StepBlock>

      {/* Step 3 — upload & inspect */}
      {(method === "excel" || method === "csv") ? (
        <UploadPanel accept={method === "csv" ? ".csv" : ".xlsx"} onSent={onDone} />
      ) : method === "manual" ? (
        <StepBlock step={3} title="Create one event manually">
          <p className="text-xs text-th-muted">
            The single-event form collects the same details as the worksheet, with the same checks. You will get a submission
            key to track it.
          </p>
          <button
            onClick={() => navigate("submit", { id: "organizer_event" })}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            Open the event form <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </StepBlock>
      ) : method === "continue" ? (
        <StepBlock step={3} title="Continue a previous import">
          <p className="text-xs text-th-muted">Your previous uploads and their event drafts are in Import history — open that tab to continue or compare versions.</p>
        </StepBlock>
      ) : null}
    </div>
  );
}

function UploadPanel({ accept, onSent }: { accept: string; onSent: () => void }) {
  /* R4-LR03 (independent-review defect 1): the COMPLETE pathway —
   * upload → GENUINE email verification → submission → review queue.
   * The old code created a draft, bound the file and stopped: the upload
   * never entered the existing review workflow, and for anonymous users it
   * substituted `organizer+<timestamp>@staging.invalid` — an unreachable
   * address that made the engine's mandatory email verification
   * meaningless (the code could never be received, so the submission could
   * never be submitted). Now the organizer supplies a real, reachable
   * address; the engine delivers the verification code server-side (the
   * local test rig's outbox IS the mailbox in UAT); the code is entered
   * HERE before anything can be submitted; and only then is the workbook
   * durably attached and the submission sent into the staff review queue. */
  type Phase =
    | "idle"        // no file yet
    | "uploading"   // the file is being parsed
    | "preview"     // Steps 3–4: inspection + event cards
    | "identity"    // collect the organizer's genuine name + email
    | "creating"    // creating the submission (code delivered server-side)
    | "verify"      // enter the code from the email
    | "submitting"  // verified: attach the workbook + submit to review
    | "sent";       // in the review workflow — the real status is shown
  const [phase, setPhase] = useState<Phase>("idle");
  const [upload, setUpload] = useState<UploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileBytes, setFileBytes] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  /* the genuine submitter identity: prefilled from the signed-in session
   * for convenience, ALWAYS editable, and NEVER fabricated — the address
   * must be one the organizer can actually read, because the verification
   * code is delivered there before anything is submitted. */
  const [who, setWho] = useState(() => {
    const session = getFanSession();
    return {
      name: session?.user?.name ?? "",
      email: session?.user?.email ?? "",
      org: "",
    };
  });

  /* the created submission + its manage key (remembered in this browser's
   * local key store so the organizer can always track the import). */
  const [creds, setCreds] = useState<{ reference: string; manage_token: string } | null>(null);
  const [delivery, setDelivery] = useState<{ delivery: string; expires_at: string } | null>(null);
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<{ reference: string; status: SubmissionStatus } | null>(null);

  /* the legal attestations the review workflow requires — collected as
   * EXPLICIT confirmations, never asserted on the organizer's behalf. */
  const [attest, setAttest] = useState({ accuracy: false, terms: false, rights: false });
  const allAttested = attest.accuracy && attest.terms && attest.rights;

  const events = useMemo(() => (upload?.rows ?? []).filter((r) => r.sheet === "Events"), [upload]);
  const admissions = useMemo(() => (upload?.rows ?? []).filter((r) => r.sheet === "Admissions"), [upload]);

  const doUpload = useCallback(async (file: File) => {
    setPhase("uploading");
    setError(null);
    setNotice(null);
    setFileName(file.name);
    setFileBytes(file);
    setUpload(null);
    try {
      const result = await uploadSpreadsheet(file);
      setUpload(result);
      setPhase("preview");
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "Your file could not be processed. Check the template and try again.");
      setPhase("idle");
    }
  }, []);

  /* Step A — start the submission with a GENUINE email. The engine
   * delivers the verification code server-side; the response never
   * carries it. */
  const createAndSendCode = useCallback(async () => {
    const name = who.name.trim();
    const email = who.email.trim().toLowerCase();
    if (!name) {
      setError("Tell us your name so we know who is submitting.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setError("Enter a valid email address — we send a verification code to it before anything is submitted.");
      return;
    }
    if (/\.invalid$/i.test(email)) {
      setError("Enter a real, reachable email address — the verification code must reach you there.");
      return;
    }
    setPhase("creating");
    setError(null);
    setNotice(null);
    try {
      const created = await createDraft({
        path: "promoter_tour",
        submitter_name: name,
        submitter_email: email,
        submitter_org: who.org.trim() || undefined,
      });
      setCreds({ reference: created.reference, manage_token: created.manage_token });
      setDelivery({ delivery: created.verification.delivery, expires_at: created.verification.expires_at });
      rememberKey({ reference: created.reference, manage_token: created.manage_token, email, path: "promoter_tour" });
      setCode("");
      setVerified(false);
      setPhase("verify");
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "We could not start the import. Please try again.");
      setPhase("identity");
    }
  }, [who]);

  const resendCode = useCallback(async () => {
    if (!creds) return;
    try {
      const r = await resendVerification(creds.reference, creds.manage_token);
      setDelivery({ delivery: r.delivery, expires_at: r.expires_at });
      setNotice("A new code is on its way.");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "We could not resend the code. Please try again.");
    }
  }, [creds]);

  /* Step C — attach the workbook durably, save the submission details the
   * review workflow requires (assembled ONLY from the organizer's own
   * inputs: the identity fields and the workbook's own rows), and SUBMIT
   * into the existing review workflow. This is the step the old code never
   * performed: it is what moves the submission out of DRAFT and puts it in
   * the staff review queue (SUBMITTED → VALIDATING → UNDER_REVIEW /
   * NEEDS_CORRECTION). */
  const attachAndSubmit = useCallback(async () => {
    if (!creds || !fileBytes || !upload) return;
    setPhase("submitting");
    setError(null);
    setNotice(null);
    /* Derive the organization block from the organizer's own data — the
     * optional organization field, else the workbook's organizer column;
     * the base city/country from the first event row of their schedule.
     * Nothing is invented; the reviewer verifies all of it. */
    const firstEvent = events[0]?.data ?? {};
    const orgName =
      who.org.trim() ||
      String(firstEvent.organizer_name ?? "").trim() ||
      who.name.trim();
    const seriesName =
      events.map((r) => String(r.data.series_name ?? "").trim()).find(Boolean) ||
      (fileName ?? "Imported schedule").replace(/\.(xlsx|csv)$/i, "");
    try {
      await bindSpreadsheet(creds.reference, creds.manage_token, fileBytes);
      /* The bulk-path contract: the schedule travels in the attached
       * workbook; the engine's bulk validation reads only series_name from
       * the event block (validatePayload, LR03 §5) — hence the narrowed
       * cast instead of a fabricated full event block. */
      await saveDraft(creds.reference, creds.manage_token, {
        contact: { name: who.name.trim(), email: who.email.trim().toLowerCase() },
        organization: {
          name: orgName,
          kind: "promoter",
          city: String(firstEvent.city ?? ""),
          country: String(firstEvent.country ?? ""),
        },
        event: { series_name: seriesName },
        mediaLegal: { rights_confirmation: true },
        review: { confirm_accuracy: true, confirm_terms: true },
      } as unknown as Parameters<typeof saveDraft>[2]);
      const submitted = await submitDraft(creds.reference, creds.manage_token);
      setResult({ reference: submitted.reference, status: submitted.status });
      setPhase("sent");
    } catch (e) {
      const err = e as { code?: string };
      if (err?.code === "EMAIL_NOT_VERIFIED") {
        setVerified(false);
        setError("Your email still needs to be confirmed — enter the code we sent, or ask for a new one.");
        setPhase("verify");
        return;
      }
      setError(e instanceof Error ? userFriendly(e.message) : "We could not submit your import. Please try again.");
      setPhase("verify");
    }
  }, [creds, fileBytes, upload, events, who, fileName]);

  /* Step B — confirm the code from the email. Verification stops here;
   * the attestations and the send are a separate, explicit act. */
  const confirmCode = useCallback(async () => {
    if (!creds) return;
    setError(null);
    setNotice(null);
    try {
      await verifyEmail(creds.reference, code.trim());
      setVerified(true);
      setNotice("Email confirmed. Review the confirmations below, then send for review.");
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "That code did not match. Check the latest email and try again.");
    }
  }, [creds, code]);

  const ready = events.filter((e) => e.errors.length === 0).length;
  const needsFix = events.filter((e) => e.errors.length > 0).length;
  const duplicates = upload?.summary?.duplicates ?? 0;

  return (
    <StepBlock step={3} title="Upload and inspect your file">
      {/* the drag-and-drop area with a standard picker fallback */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload your worksheet"
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void doUpload(f);
        }}
        className={`flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
          dragOver ? "border-th-gold-fill bg-th-sunken" : "border-th-line bg-th-surface hover:border-th-faint"
        }`}
      >
        {phase === "uploading" ? (
          <Loader2 className="h-6 w-6 animate-spin text-th-gold" aria-hidden />
        ) : (
          <UploadCloud className="h-6 w-6 text-th-soft" aria-hidden />
        )}
        <p className="text-sm font-semibold text-th-ink">
          {phase === "uploading" ? `Reading ${fileName ?? "your file"}…` : "Drag your file here, or click to choose"}
        </p>
        <p className="text-xs text-th-muted">{accept === ".csv" ? "CSV file" : "Excel workbook (.xlsx)"} · we check every row before anything is saved</p>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doUpload(f);
            e.target.value = "";
          }}
        />
      </div>

      {error ? (
        <div className="mt-3 rounded-xl border border-th-danger/40 bg-th-danger/5 px-4 py-3" role="alert">
          <p className="text-xs font-semibold text-th-danger">{error}</p>
          <button
            onClick={() => inputRef.current?.click()}
            className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Try again
          </button>
        </div>
      ) : null}

      {/* the inspection summary — stays visible through the send stages */}
      {upload && phase !== "idle" && phase !== "uploading" && phase !== "sent" ? (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="File" value={upload.filename} mono />
            <Stat label="Events detected" value={String(events.length)} />
            <Stat label="Ready for review" value={String(ready)} tone="ok" />
            <Stat label="Need corrections" value={String(needsFix + duplicates)} tone={needsFix + duplicates > 0 ? "warn" : undefined} />
          </div>
          {/* Step 4 — the event preview cards (from the parsed rows) */}
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">Preview</p>
            {events.slice(0, 12).map((ev) => {
              const name = String(ev.data.event_name ?? "(untitled)");
              const tiers = admissions.filter((a) => String(a.data.event_name ?? "").toLowerCase() === name.toLowerCase() && a.errors.length === 0);
              return (
                <div key={ev.row_number} className="rounded-2xl border border-th-line bg-th-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-th-ink">{name}</p>
                      <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-th-muted">
                        <span><Clock className="mr-1 inline h-3 w-3" aria-hidden />{String(ev.data.start_date ?? "date missing")}{ev.data.start_time ? ` · ${String(ev.data.start_time)}` : " · time TBC"}</span>
                        <span><MapPin className="mr-1 inline h-3 w-3" aria-hidden />{[ev.data.venue_name, ev.data.city, ev.data.country].filter(Boolean).map(String).join(", ") || "location missing"}</span>
                      </p>
                    </div>
                    {ev.errors.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-th-warn/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-th-warn">
                        <AlertTriangle className="h-3 w-3" aria-hidden /> Needs corrections
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-th-ok/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-th-ok">
                        <CheckCircle2 className="h-3 w-3" aria-hidden /> Ready for review
                      </span>
                    )}
                  </div>
                  {tiers.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {tiers.map((t) => (
                        <span key={t.row_number} className="rounded-full border border-th-line px-2.5 py-1 text-[11px] text-th-soft">
                          {String(t.data.tier_name ?? "Ticket")} · {String(t.data.currency ?? "")} {String(t.data.price ?? "—")} · qty {String(t.data.quantity ?? "TBC")}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {ev.errors.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-th-warn">
                      {ev.errors.slice(0, 4).map((er, i) => (
                        <li key={i} className="flex gap-1.5"><XCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{fieldLabel(er.field)}: {er.message}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
            {events.length > 12 ? <p className="text-xs text-th-faint">+ {events.length - 12} more events in this upload.</p> : null}
          </div>

          {/* Step 5 hint — issues are fixed in the file or later on the drafts */}
          {needsFix > 0 ? (
            <p className="rounded-xl border border-th-line bg-th-sunken px-4 py-3 text-xs text-th-muted">
              {needsFix} event{needsFix > 1 ? "s" : ""} still need details. You can fix them in the file and re-upload, or continue —
              the same fixes can be made on the event drafts after import.
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {phase === "preview" ? (
              <button
                onClick={() => { setError(null); setNotice(null); setPhase("identity"); }}
                disabled={events.length === 0}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
              >
                <Send className="h-4 w-4" aria-hidden /> Continue — send for processing
              </button>
            ) : null}
            <button
              onClick={() => inputRef.current?.click()}
              disabled={phase === "creating" || phase === "submitting"}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill disabled:opacity-50"
            >
              Choose a different file
            </button>
          </div>

          {/* Step A — the genuine submitter identity (never fabricated) */}
          {phase === "identity" || phase === "creating" ? (
            <div className="rounded-2xl border border-th-line bg-th-sunken p-4" aria-label="Who is submitting">
              <p className="text-sm font-semibold text-th-ink">Who is submitting this schedule?</p>
              <p className="mt-0.5 text-xs text-th-muted">
                We send a verification code to this email before anything is submitted — use an address you can read.
                {getFanSession() ? " It is prefilled from your account; the drafts appear in this center when the email matches." : ""}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <FieldLabel htmlFor="who-name" required>Your name</FieldLabel>
                  <input
                    id="who-name"
                    className={inputCls}
                    value={who.name}
                    onChange={(e) => setWho((w) => ({ ...w, name: e.target.value }))}
                    autoComplete="name"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="who-email" required>Email address</FieldLabel>
                  <input
                    id="who-email"
                    className={inputCls}
                    type="email"
                    inputMode="email"
                    value={who.email}
                    onChange={(e) => setWho((w) => ({ ...w, email: e.target.value }))}
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="who-org">Organization or artist (optional)</FieldLabel>
                  <input
                    id="who-org"
                    className={inputCls}
                    value={who.org}
                    onChange={(e) => setWho((w) => ({ ...w, org: e.target.value }))}
                    autoComplete="organization"
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => void createAndSendCode()}
                  disabled={phase === "creating"}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                >
                  {phase === "creating" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                  {phase === "creating" ? "Sending the code…" : "Email me a verification code"}
                </button>
                <button
                  onClick={() => { setError(null); setPhase("preview"); }}
                  disabled={phase === "creating"}
                  className="inline-flex min-h-11 items-center rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill disabled:opacity-50"
                >
                  Back
                </button>
              </div>
              <p className="mt-2 text-xs text-th-faint">
                Nothing is submitted yet. The code confirms this address is yours — it is the only way the schedule can enter review.
              </p>
            </div>
          ) : null}

          {/* Step B — confirm the code from the email (genuine verification) */}
          {phase === "verify" || phase === "submitting" ? (
            <div className="rounded-2xl border border-th-line bg-th-sunken p-4" aria-label="Confirm your email">
              <p className="flex items-center gap-2 text-sm font-semibold text-th-ink">
                {verified ? <CheckCircle2 className="h-4 w-4 text-th-ok" aria-hidden /> : <Clock className="h-4 w-4 text-th-gold" aria-hidden />}
                {verified ? "Email confirmed" : "Confirm your email"}
              </p>
              <p className="mt-0.5 text-xs text-th-muted">
                {verified
                  ? "Your address is verified. Confirm the three statements below, then send the schedule into review."
                  : delivery
                    ? `We sent a code to ${who.email.trim().toLowerCase()} (${delivery.delivery}). It expires ${new Date(delivery.expires_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. Check your inbox and enter it below.`
                    : `We sent a code to ${who.email.trim().toLowerCase()}. Enter it below to continue.`}
              </p>
              {!verified ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
                  <div>
                    <FieldLabel htmlFor="verify-code" required>Enter the code from your email</FieldLabel>
                    <input
                      id="verify-code"
                      className={`${inputCls} font-mono`}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="paste the code you received"
                      autoComplete="one-time-code"
                    />
                  </div>
                  <button
                    onClick={() => void confirmCode()}
                    disabled={phase === "submitting" || code.trim().length < 4}
                    className="inline-flex min-h-11 items-center gap-2 self-end rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    {phase === "submitting" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                    Verify and continue
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  <ul className="space-y-2">
                    {([
                      { key: "accuracy" as const, label: "The details in this schedule are accurate to the best of my knowledge." },
                      { key: "terms" as const, label: "I accept the submission terms — TicketHive reviews every upload, and nothing is published without approval." },
                      { key: "rights" as const, label: "I hold, or am authorized to use, the rights for these events and their details." },
                    ]).map((c) => (
                      <li key={c.key}>
                        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-th-line bg-th-surface px-3 py-2.5 text-xs text-th-ink focus-within:ring-2 focus-within:ring-th-gold-fill">
                          <input
                            type="checkbox"
                            checked={attest[c.key]}
                            onChange={(e) => setAttest((a) => ({ ...a, [c.key]: e.target.checked }))}
                            className="mt-0.5 h-4 w-4 accent-th-gold-fill"
                          />
                          <span>{c.label}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-th-faint">
                    Recorded with this submission: organization “{who.org.trim() || String(events[0]?.data.organizer_name ?? "").trim() || who.name.trim()}”,
                    based in {String(events[0]?.data.city ?? "")}, {String(events[0]?.data.country ?? "")} — taken from your details and the first
                    event in your schedule. Our team confirms everything during review.
                  </p>
                  <button
                    onClick={() => void attachAndSubmit()}
                    disabled={phase === "submitting" || !allAttested}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    {phase === "submitting" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                    {phase === "submitting" ? "Sending…" : "Send for review"}
                  </button>
                </div>
              )}
              {!verified ? (
                <button
                  onClick={() => void resendCode()}
                  className="mt-2 inline-flex min-h-11 items-center rounded-full px-2 text-xs font-semibold text-th-soft hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                >
                  Send a new code
                </button>
              ) : null}
              {notice ? <p className="mt-1 text-xs text-th-ok" role="status">{notice}</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {phase === "sent" && result ? (
        <div className="mt-4 rounded-2xl border border-th-ok/40 bg-th-ok/5 p-4" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold text-th-ok">
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            {result.status === "NEEDS_CORRECTION" ? "Upload received — fixes needed" : "Upload received — in the review queue"}
          </p>
          <p className="mt-1 text-xs text-th-muted">
            Your schedule is submission <span className="font-mono">{result.reference}</span> and is now
            {" "}{STATUS_META[result.status]?.label.toLowerCase() ?? result.status.toLowerCase()}
            {result.status === "NEEDS_CORRECTION"
              ? " — our automatic checks found items to fix. Open Import history to see them; you can upload a corrected file any time."
              : " — a catalogue reviewer has taken over from here. Track its progress in Import history."}
          </p>
          <p className="mt-1 text-xs text-th-faint">
            Your email was verified before this was sent, and the reference with its tracking key is saved in this browser.
          </p>
          <button
            onClick={onSent}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            Go to your event drafts <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
    </StepBlock>
  );
}

/* ================================================================== */
/* Steps 4–8: the drafts list, correction workspace, review checklist   */
/* ================================================================== */

function DraftsPanel() {
  const [drafts, setDrafts] = useState<OrganizerDraftSummary[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "needs_attention">("all");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchOrganizerDrafts();
      setDrafts(res.drafts);
      setCounts(res.counts ?? {});
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "We could not load your drafts. Please try again.");
      setDrafts([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (selected) {
    return <DraftDetail handle={selected} onBack={() => { setSelected(null); void load(); }} />;
  }

  const shown = (drafts ?? []).filter((d) => (filter === "all" ? true : d.status === "needs_attention"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-outfit text-lg font-bold text-th-ink">Your event drafts</h2>
        <div className="flex flex-wrap gap-2">
          {(["all", "needs_attention"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                filter === f ? "border-th-gold-fill bg-th-sunken text-th-ink" : "border-th-line text-th-soft hover:text-th-ink"
              }`}
            >
              {f === "all" ? `All (${drafts?.length ?? 0})` : `Needs your attention (${counts.needs_attention ?? 0})`}
            </button>
          ))}
          <button
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
          </button>
        </div>
      </div>

      {error ? <p className="rounded-xl border border-th-danger/40 bg-th-danger/5 px-4 py-3 text-xs text-th-danger" role="alert">{error}</p> : null}

      {drafts === null ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl border border-th-line bg-th-sunken/50" />)}</div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-6 text-center">
          <p className="text-sm font-semibold text-th-ink">No drafts here yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-th-muted">
            Upload a schedule from the Add events tab. After our team processes it, your events appear here — unpublished and
            waiting for your details and review.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {shown.map((d) => (
            <button
              key={d.handle}
              onClick={() => setSelected(d.handle)}
              className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-th-line bg-th-surface px-4 py-3 text-left transition-colors hover:border-th-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-th-ink">{d.title}</p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-th-muted">
                  <span>{fmtWhen(d.when)}</span>
                  <span>{[d.location.venue, d.location.city].filter(Boolean).join(", ") || "location TBC"}</span>
                  {d.tier_count > 0 ? <span>{d.tier_count} ticket type{d.tier_count > 1 ? "s" : ""}</span> : null}
                </p>
                {d.issue_count > 0 ? (
                  <p className="mt-1 text-xs text-th-warn">{d.issues.slice(0, 3).join(" · ")}{d.issue_count > 3 ? ` +${d.issue_count - 3} more` : ""}</p>
                ) : null}
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${STATUS_TONE[d.status]}`}>
                {STATUS_LABEL[d.status]}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Steps 4–7 for ONE draft: card, correction workspace, checklist, submit. */
function DraftDetail({ handle, onBack }: { handle: string; onBack: () => void }) {
  const [draft, setDraft] = useState<OrganizerDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(null);
    fetchOrganizerDraft(handle)
      .then((d) => alive && setDraft(d))
      .catch((e) => alive && setError(e instanceof Error ? userFriendly(e.message) : "We could not load this draft."));
    return () => { alive = false; };
  }, [handle]);

  const apply = useCallback(async (corrections: CorrectionRequest[]) => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await correctOrganizerDraft(draft.handle, draft.revision, corrections);
      setDraft(res.draft);
      setNotice(res.applied_count > 0 ? "Saved. The change is recorded with your reason." : "Saved.");
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "The change could not be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [draft]);

  const submitReview = useCallback(async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const res = await submitOrganizerDraftForReview(draft.handle);
      setDraft(res.draft);
      setNotice("Submitted for review. Our team will take it from here.");
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "The draft could not be submitted. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [draft]);

  if (draft === null) {
    return (
      <div className="space-y-3">
        <button onClick={onBack} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-th-soft hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill">
          ← Back to drafts
        </button>
        {error ? <p className="rounded-xl border border-th-danger/40 bg-th-danger/5 px-4 py-3 text-xs text-th-danger" role="alert">{error}</p> : null}
        <div className="h-48 animate-pulse rounded-2xl border border-th-line bg-th-sunken/50" />
      </div>
    );
  }

  const submittable = ["draft", "needs_attention", "rejected"].includes(draft.status);

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-th-soft hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill">
        ← Back to drafts
      </button>

      {error ? <p className="rounded-xl border border-th-danger/40 bg-th-danger/5 px-4 py-3 text-xs text-th-danger" role="alert">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-th-ok/40 bg-th-ok/5 px-4 py-3 text-xs font-semibold text-th-ok" role="status">{notice}</p> : null}

      {/* the event card (Step 4) */}
      <div className="rounded-2xl border border-th-line bg-th-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-outfit text-lg font-bold text-th-ink">{draft.title}</h2>
            <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-th-muted">
              <span><Clock className="mr-1 inline h-3.5 w-3.5" aria-hidden />{fmtWhen(draft.when)}</span>
              <span><MapPin className="mr-1 inline h-3.5 w-3.5" aria-hidden />{[draft.location.venue, draft.location.city, draft.location.country].filter(Boolean).join(", ") || "location to be confirmed"}</span>
              <span>Organizer: {draft.organizer_name ?? "—"}</span>
            </p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_TONE[draft.status]}`}>
            {STATUS_LABEL[draft.status]}
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">Tickets</p>
            {draft.admission.tiers.length === 0 ? (
              <p className="mt-1 text-xs text-th-muted">No ticket types yet — add one below.</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {draft.admission.tiers.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 rounded-lg border border-th-line px-3 py-2 text-xs">
                    <span className="font-semibold text-th-ink">{t.name}</span>
                    <span className="text-th-muted">{fmtMoney(t.price, draft.admission.currency)} · {t.quantity > 0 ? `${t.quantity} tickets` : "quantity to be authorized"}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">Artwork</p>
            <p className="mt-1 text-xs text-th-muted">{draft.artwork.note}</p>
            <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">Recent changes</p>
            {draft.corrections.length === 0 ? (
              <p className="mt-1 text-xs text-th-muted">No changes yet.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-xs text-th-muted">
                {draft.corrections.slice(-3).reverse().map((c, i) => (
                  <li key={i}><span className="text-th-soft">{c.what}</span>: {c.from} → {c.to} — {c.why}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Step 5 — the correction workspace */}
      <StepBlock step={5} title="Fix what is missing">
        {draft.issues.length === 0 ? (
          <p className="flex items-center gap-2 text-xs text-th-ok"><CheckCircle2 className="h-4 w-4" aria-hidden /> Everything we need is filled in.</p>
        ) : (
          <div className="space-y-3">
            {draft.issues.map((issue) => (
              <CorrectionForm key={issue.field} issue={issue} busy={busy} onApply={apply} />
            ))}
          </div>
        )}
        {draft.admission.tiers.length > 0 ? (
          <CapacityForm draft={draft} busy={busy} onApply={apply} />
        ) : null}
      </StepBlock>

      {/* Steps 6–7 — checklist + submit for review */}
      <StepBlock step={7} title="Review checklist before submitting">
        <ul className="space-y-2">
          {draft.checklist.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-xs">
              {c.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-th-ok" aria-hidden /> : <span className="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-th-line" aria-hidden />}
              <span className={c.done ? "text-th-ink" : "text-th-muted"}>
                {c.label}
                {c.note ? <span className="block text-th-faint">{c.note}</span> : null}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => void submitReview()}
            disabled={busy || !submittable}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ListChecks className="h-4 w-4" aria-hidden />}
            {draft.status === "rejected" ? "Resubmit for review" : "Submit for review"}
          </button>
          <span className="self-center text-xs text-th-faint">
            {submittable ? "Our team reviews accuracy, authority, prices and venue before anything goes live." : draft.status === "published" ? "This event is live." : "This draft is already with the review team."}
          </span>
        </div>
      </StepBlock>
    </div>
  );
}

/** One issue → one focused correction form (each issue links to its field). */
function CorrectionForm({ issue, busy, onApply }: {
  issue: { label: string; hint: string; field: string };
  busy: boolean;
  onApply: (corrections: CorrectionRequest[]) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);

  const isSelect = issue.field === "category" || issue.field === "admission_kind" || issue.field === "currency";
  const isDate = issue.field === "starts_at_date";

  const submit = async () => {
    await onApply([{ field: issue.field, value, reason: reason.trim() }]);
    setValue("");
    setReason("");
    setOpen(false);
  };

  return (
    <div className="rounded-2xl border border-th-warn/40 bg-th-warn/5 p-4" id={`issue-${issue.field}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-th-ink">{issue.label}</p>
          <p className="mt-0.5 text-xs text-th-muted">{issue.hint}</p>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-warn/50 px-4 text-xs font-bold text-th-warn hover:border-th-warn hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
        >
          {open ? "Close" : "Fix this"} <PencilLine className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      {open ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor={`fix-${issue.field}`} required>Corrected value</FieldLabel>
            {isSelect ? (
              <select
                id={`fix-${issue.field}`}
                className={inputCls}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              >
                <option value="">Choose…</option>
                {issue.field === "category" ? ["music", "festivals", "comedy", "sports", "faith", "arts"].map((c) => <option key={c} value={c}>{c}</option>) : null}
                {issue.field === "admission_kind" ? <option value="paid">Paid tickets</option> : null}
                {issue.field === "admission_kind" ? <option value="free_registration">Free with registration</option> : null}
                {issue.field === "currency" ? ["USD", "ZAR", "ZIG", "KES", "NGN", "GHS"].map((c) => <option key={c} value={c}>{c}</option>) : null}
              </select>
            ) : (
              <input
                id={`fix-${issue.field}`}
                className={inputCls}
                type={isDate ? "date" : issue.field === "start_time" ? "time" : "text"}
                value={value}
                placeholder={issue.field === "timezone" ? "Africa/Harare" : issue.field === "venue" ? "Verified venue name" : undefined}
                onChange={(e) => setValue(e.target.value)}
              />
            )}
          </div>
          <div>
            <FieldLabel htmlFor={`why-${issue.field}`} required>Why are you changing this?</FieldLabel>
            <input
              id={`why-${issue.field}`}
              className={inputCls}
              value={reason}
              placeholder="e.g. confirmed with the venue today"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <button
              onClick={() => void submit()}
              disabled={busy || !String(value).trim() || reason.trim().length < 3}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Save this correction
            </button>
            <p className="mt-1.5 text-xs text-th-faint">Saved with your name, the time, and the reason. Nothing is published by saving.</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A2 — the authorized-capacity form: quantity + approval reference. */
function CapacityForm({ draft, busy, onApply }: { draft: OrganizerDraft; busy: boolean; onApply: (c: CorrectionRequest[]) => Promise<void> }) {
  const [tierId, setTierId] = useState<string>(draft.admission.tiers[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const [basis, setBasis] = useState("");
  const [reason, setReason] = useState("");

  if (draft.admission.tiers.length === 0) return null;

  const submit = async () => {
    await onApply([{ field: "capacity", tier_id: tierId, value: Number(qty), basis: basis.trim(), reason: reason.trim() || "authorized allocation recorded" }]);
    setQty(""); setBasis(""); setReason("");
  };

  return (
    <div className="mt-4 rounded-2xl border border-th-line bg-th-sunken p-4">
      <p className="text-sm font-semibold text-th-ink">Authorize a ticket quantity</p>
      <p className="mt-0.5 text-xs text-th-muted">
        Ticket quantities are only ever set from an authorization you provide — never from a venue size or past sales. Enter
        the number you are authorized to sell and where it comes from.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <FieldLabel htmlFor="cap-tier" required>Ticket type</FieldLabel>
          <select id="cap-tier" className={inputCls} value={tierId} onChange={(e) => setTierId(e.target.value)}>
            {draft.admission.tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="cap-qty" required>Authorized quantity</FieldLabel>
          <input id="cap-qty" className={inputCls} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="e.g. 500" />
        </div>
        <div>
          <FieldLabel htmlFor="cap-basis" required>Approval reference</FieldLabel>
          <input id="cap-basis" className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value)} placeholder="e.g. signed allocation letter 2027-01-15" />
        </div>
        <div>
          <FieldLabel htmlFor="cap-why">Note (optional)</FieldLabel>
          <input id="cap-why" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="anything our team should know" />
        </div>
      </div>
      <button
        onClick={() => void submit()}
        disabled={busy || !tierId || !qty || Number(qty) < 1 || basis.trim().length < 3}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-th-gold-fill px-5 text-xs font-bold text-th-gold hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Ticket className="h-4 w-4" aria-hidden />} Record the authorized quantity
      </button>
    </div>
  );
}

/* ================================================================== */
/* C2 — Import history + revision comparison                            */
/* ================================================================== */

function HistoryPanel() {
  const [imports, setImports] = useState<ImportHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<RevisionComparison | null>(null);
  const [comparing, setComparing] = useState(false);
  const [baseRef, setBaseRef] = useState<string>("");
  const [headRef, setHeadRef] = useState<string>("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchImportHistory();
      setImports(res.imports);
      const worksheets = res.imports.filter((i) => i.kind === "worksheet");
      if (worksheets.length >= 2) {
        setHeadRef(worksheets[0].reference);
        setBaseRef(worksheets[1].reference);
      }
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "We could not load your import history.");
      setImports([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const runComparison = useCallback(async () => {
    if (!baseRef || !headRef) return;
    setComparing(true);
    setError(null);
    try {
      const res = await compareImports(baseRef, headRef);
      setComparison(res.comparison);
    } catch (e) {
      setError(e instanceof Error ? userFriendly(e.message) : "We could not compare those uploads.");
    } finally {
      setComparing(false);
    }
  }, [baseRef, headRef]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-outfit text-lg font-bold text-th-ink">Import history</h2>
        <button
          onClick={() => void load()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
        </button>
      </div>

      {error ? <p className="rounded-xl border border-th-danger/40 bg-th-danger/5 px-4 py-3 text-xs text-th-danger" role="alert">{error}</p> : null}

      {imports === null ? (
        <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl border border-th-line bg-th-sunken/50" />)}</div>
      ) : imports.length === 0 ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-6 text-center">
          <p className="text-sm font-semibold text-th-ink">No imports yet</p>
          <p className="mt-1 text-xs text-th-muted">Upload your first schedule from the Add events tab.</p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {imports.map((im) => (
              <div key={im.reference} className="rounded-2xl border border-th-line bg-th-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-th-ink">{im.filename ?? `${im.kind === "worksheet" ? "Worksheet" : "Form"} import`}</p>
                    <p className="mt-0.5 text-xs text-th-muted">
                      {im.uploaded_at ? new Date(im.uploaded_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                      {" · "}{im.event_rows} event{im.event_rows === 1 ? "" : "s"}
                      {im.needing_corrections > 0 ? ` · ${im.needing_corrections} needed fixes` : ""}
                      {" · "}{im.drafts.length} draft{im.drafts.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <span className="rounded-full border border-th-line px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-th-soft">
                    {im.status.replaceAll("_", " ").toLowerCase()}
                  </span>
                </div>
                {im.drafts.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {im.drafts.map((d) => (
                      <span key={d.handle} className={`rounded-full border px-2.5 py-1 text-[11px] ${STATUS_TONE[d.status]}`}>
                        {d.title} · {STATUS_LABEL[d.status]}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          {/* the revision comparison (C2) */}
          {imports.filter((i) => i.kind === "worksheet").length >= 2 ? (
            <div className="rounded-2xl border border-th-line bg-th-surface p-4">
              <p className="text-sm font-semibold text-th-ink">Compare two uploads</p>
              <p className="mt-0.5 text-xs text-th-muted">See what changed between versions of your worksheet before anything is applied. Published events are never overwritten automatically.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <div>
                  <FieldLabel htmlFor="cmp-base">Earlier upload</FieldLabel>
                  <select id="cmp-base" className={inputCls} value={baseRef} onChange={(e) => setBaseRef(e.target.value)}>
                    {imports.filter((i) => i.kind === "worksheet").map((i) => <option key={i.reference} value={i.reference}>{i.filename ?? i.reference}</option>)}
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="cmp-head">Later upload</FieldLabel>
                  <select id="cmp-head" className={inputCls} value={headRef} onChange={(e) => setHeadRef(e.target.value)}>
                    {imports.filter((i) => i.kind === "worksheet").map((i) => <option key={i.reference} value={i.reference}>{i.filename ?? i.reference}</option>)}
                  </select>
                </div>
                <button
                  onClick={() => void runComparison()}
                  disabled={comparing || !baseRef || !headRef || baseRef === headRef}
                  className="inline-flex min-h-11 items-center gap-2 self-end rounded-full border border-th-gold-fill px-5 text-xs font-bold text-th-gold hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill disabled:opacity-50"
                >
                  {comparing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <History className="h-4 w-4" aria-hidden />} Compare
                </button>
              </div>

              {comparison ? (
                <div className="mt-4 space-y-3" role="status">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <Stat label="Unchanged" value={String(comparison.summary.unchanged)} tone="ok" />
                    <Stat label="Updated" value={String(comparison.summary.updated)} tone={comparison.summary.updated > 0 ? "warn" : undefined} />
                    <Stat label="New" value={String(comparison.summary.new)} />
                    <Stat label="Needs review" value={String(comparison.summary.needs_review)} tone={comparison.summary.needs_review > 0 ? "warn" : undefined} />
                    <Stat label="Removed" value={String(comparison.summary.removed)} />
                  </div>
                  {comparison.updated.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">What changed</p>
                      {comparison.updated.map((u) => (
                        <div key={u.name} className="rounded-xl border border-th-line bg-th-sunken px-3 py-2">
                          <p className="text-xs font-semibold text-th-ink">{u.name}</p>
                          <ul className="mt-1 space-y-0.5 text-xs text-th-muted">
                            {u.changes.map((ch, i) => <li key={i}>{ch}</li>)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {comparison.needs_review_names.length > 0 ? (
                    <p className="text-xs text-th-warn">Needs review: {comparison.needs_review_names.join(", ")}</p>
                  ) : null}
                  <p className="text-xs text-th-faint">Nothing is applied by viewing this comparison — the later upload becomes its own submission, and any published event is never overwritten.</p>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ================================================================== */
/* Small shared atoms                                                   */
/* ================================================================== */

function StepBlock({ step, title, aside, children }: { step: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-th-line bg-th-surface p-5 sm:p-6" aria-label={title}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-th-gold/50 text-[10px] text-th-gold" aria-hidden>
              {step}
            </span>
            {title}
          </p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, tone, mono }: { label: string; value: string; tone?: "ok" | "warn"; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-th-line bg-th-sunken px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-th-faint">{label}</p>
      <p className={`mt-0.5 truncate text-sm font-bold ${tone === "ok" ? "text-th-ok" : tone === "warn" ? "text-th-warn" : "text-th-ink"} ${mono ? "font-mono text-xs" : ""}`} title={value}>
        {value}
      </p>
    </div>
  );
}

/** Worksheet field names → plain labels for row-level errors (D1). */
function fieldLabel(field: string): string {
  const labels: Record<string, string> = {
    event_name: "Event name", start_date: "Start date", end_date: "End date", start_time: "Start time",
    timezone: "Time zone", city: "City", country: "Country", venue_name: "Venue", category: "Category",
    admission_kind: "Admission type", expected_capacity: "Expected capacity", event_name_match: "Event name",
    tier_name: "Ticket name", currency: "Currency", price: "Price", quantity: "Quantity",
  };
  return labels[field] ?? field.replaceAll("_", " ");
}

/** Map engine/validation wording to safe user copy (D1) — strip anything
 * that smells internal rather than showing it. */
function userFriendly(message: string): string {
  if (/SQLite|constraint|SELECT|INSERT|table .* failed|stack/i.test(message)) {
    return "Your file could not be processed. Check the template and try again.";
  }
  return message;
}
