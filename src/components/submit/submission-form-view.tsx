"use client";

/**
 * SubmissionFormView — the full submission form (TH-CATALOG-INGEST-UX-01
 * Section 3: Organization / Event / Venue / Admissions / Media and legal /
 * Review) with email verification, draft save (this browser + the engine),
 * machine validation with NEEDS_CORRECTION feedback, resubmit and withdraw.
 *
 * Security UX (Section 5): the submitter never creates an account; the
 * reference + submission key (shown ONCE, stored only in this browser's
 * localStorage) are the credential. Email must be verified before submit.
 * The form never asks for bank credentials or ID photos — and the server
 * rejects them if they appear in free text.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, CheckCircle2, FileSpreadsheet,
  KeyRound, Loader2, MailCheck, Save, Send, ShieldCheck, Undo2,
} from "lucide-react";
import type { ViewProps } from "@/lib/views";
import { PageHero } from "@/components/discovery/kit";
import {
  addAttachment, createDraft, fetchSubmission, rememberKey, resendVerification,
  saveDraft, submitDraft, uploadSpreadsheet, verifyEmail, withdrawSubmission,
  PATH_LABELS, STATUS_META, templateDownloadUrl,
  type SubmissionPathDef, type SubmissionPayload, type SubmitterSubmission, type UploadResult,
} from "@/lib/submission-client";
import { BlockShell, FieldError, FieldLabel, HonestyNote, StatusPill, fmtBytes, fmtWhen, inputCls, textareaCls } from "./kit";
import { SpreadsheetPanel } from "./spreadsheet-panel";

const COUNTRIES = [
  ["ZW", "Zimbabwe"], ["ZA", "South Africa"], ["KE", "Kenya"], ["NG", "Nigeria"], ["GH", "Ghana"],
  ["TZ", "Tanzania"], ["UG", "Uganda"], ["ZM", "Zambia"], ["MW", "Malawi"], ["BW", "Botswana"],
  ["NA", "Namibia"], ["MZ", "Mozambique"], ["RW", "Rwanda"], ["US", "United States"], ["GB", "United Kingdom"],
  ["AU", "Australia"], ["CA", "Canada"], ["AE", "UAE"], ["SG", "Singapore"], ["JP", "Japan"], ["DE", "Germany"], ["FR", "France"], ["IE", "Ireland"],
] as const;

const CATEGORIES = [
  ["music", "Music"], ["festivals", "Festivals"], ["comedy", "Comedy"],
  ["sports", "Sports"], ["faith", "Faith"], ["arts", "Arts & Theatre"],
] as const;

const ORG_KINDS = [
  ["company", "Company"], ["individual", "Individual organizer"], ["venue", "Venue operator"],
  ["league", "League / competition"], ["sports_body", "Sports body / club"], ["church", "Church / ministry"],
  ["promoter", "Promoter"], ["agency", "Agency"], ["other", "Other"],
] as const;

const ADMISSION_KINDS = [
  ["paid", "Paid admission"],
  ["free_registration", "Free with registration"],
  ["informational", "Informational only (no ticket CTA)"],
] as const;

const FAMILY_TO_CATEGORY: Record<string, string> = {
  concerts: "music", sports: "sports", arts: "comedy", family: "arts",
};

type Stage = "identity" | "verify" | "form" | "status";

const emptyPayload = (): Partial<SubmissionPayload> => ({
  contact: { name: "", email: "" },
  organization: { name: "", kind: "company", city: "", country: "ZW" },
  event: { name: "", category: "music", admission_kind: "paid", start_date: "", timezone: "Africa/Harare", city: "", country: "ZW", venue_name: "" },
  venue: { name: "", city: "", country: "ZW" },
  admissions: { currency: "USD", tiers: [{ name: "", price: "", quantity: "" }] },
  mediaLegal: { rights_confirmation: false },
  review: { confirm_accuracy: false, confirm_terms: false },
});

export function SubmissionFormView({ params, navigate }: ViewProps) {
  const pathId = (params.id ?? "organizer_event") as SubmissionPathDef["id"];
  const pathLabel = PATH_LABELS[pathId] ?? "Submit an event";
  const isRec = pathId === "public_recommendation";
  const isVenue = pathId === "venue_season";

  const [stage, setStage] = useState<Stage>("identity");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* draft identity + credentials */
  const [identity, setIdentity] = useState({ name: "", email: "", org: "" });
  const [creds, setCreds] = useState<{ reference: string; manage_token: string } | null>(null);
  /* LR03 §3: the verification code is delivered SERVER-SIDE (local-dev
   * outbox / approved provider) — the response never carries it, so the UI
   * only knows the delivery descriptor. */
  const [delivery, setDelivery] = useState<string | null>(null);
  const [verifyInput, setVerifyInput] = useState("");
  const [verified, setVerified] = useState(false);

  /* the payload + meta */
  const [payload, setPayload] = useState<Partial<SubmissionPayload>>(() => {
    const base = emptyPayload();
    /* contextual prefill from the category page CTA (Section 7): the Cricket
     * empty state sends family=sports&genre=cricket, so the form opens
     * pre-oriented without promising anything about inventory. */
    if (params.family && FAMILY_TO_CATEGORY[params.family]) {
      base.event!.category = FAMILY_TO_CATEGORY[params.family];
    }
    if (params.genre) base.event!.genre = params.genre;
    return base;
  });
  const [timezones, setTimezones] = useState<string[]>(["Africa/Harare", "Africa/Johannesburg"]);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  /* status stage */
  const [submission, setSubmission] = useState<SubmitterSubmission | null>(null);

  useEffect(() => {
    fetch("/api/engine/submissions/meta")
      .then((r) => r.json())
      .then((m) => setTimezones(m.timezones ?? timezones))
      .catch(() => undefined);
  }, []);

  const patch = useCallback((fn: (draft: Partial<SubmissionPayload>) => void) => {
    setPayload((prev) => {
      const next = JSON.parse(JSON.stringify(prev)) as Partial<SubmissionPayload>;
      fn(next);
      return next;
    });
  }, []);

  /* restore an in-progress draft for this path from this browser */
  useEffect(() => {
    const raw = localStorage.getItem(`th-submit-draft-${pathId}`);
    if (raw) {
      try {
        const d = JSON.parse(raw) as { identity: typeof identity; payload: Partial<SubmissionPayload>; creds: typeof creds };
        if (d.identity?.email) setIdentity(d.identity);
        if (d.payload?.contact) setPayload(d.payload);
        if (d.creds?.reference) {
          setCreds(d.creds);
          setStage("form");
          /* LR03 UAT fix: the SERVER copy is the truth for a restored
           * draft (the reviewer may have sent it back after the local
           * payload was cleared) — seed the form + status from it. */
          void fetchSubmission(d.creds.reference, d.creds.manage_token)
            .then((s) => {
              setSubmission(s);
              setVerified(!!s.email_verified);
              if (s.payload && typeof s.payload === "object" && Object.keys(s.payload as object).length > 0) {
                setPayload(s.payload as Partial<SubmissionPayload>);
              }
            })
            .catch(() => {/* key superseded — the stored copy stands */});
        }
      } catch {
        /* corrupt draft — start fresh */
      }
    }
  }, [pathId]);

  const persistLocal = useCallback((next?: { identity: typeof identity; payload: Partial<SubmissionPayload>; creds: typeof creds }) => {
    const snapshot = next ?? { identity, payload, creds };
    localStorage.setItem(`th-submit-draft-${pathId}`, JSON.stringify(snapshot));
  }, [identity, payload, creds, pathId]);

  /* ---------------- actions ---------------- */

  const startDraft = async () => {
    setError(null);
    if (!identity.name.trim() || !identity.email.includes("@")) {
      setError("Enter your name and a valid email — verification rides on it.");
      return;
    }
    setBusy(true);
    try {
      const res = await createDraft({
        path: pathId,
        submitter_name: identity.name.trim(),
        submitter_email: identity.email.trim().toLowerCase(),
        submitter_org: identity.org.trim() || undefined,
        payload: { ...payload, contact: { name: identity.name.trim(), email: identity.email.trim().toLowerCase() } },
      });
      setCreds({ reference: res.reference, manage_token: res.manage_token });
      setDelivery(`${res.verification.delivery}`);
      rememberKey({ reference: res.reference, manage_token: res.manage_token, email: identity.email.trim().toLowerCase(), path: pathId });
      persistLocal({ identity, payload, creds: { reference: res.reference, manage_token: res.manage_token } });
      setStage("verify");
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not start the submission");
    } finally {
      setBusy(false);
    }
  };

  const doVerify = async () => {
    setError(null);
    if (!creds) return;
    setBusy(true);
    try {
      await verifyEmail(creds.reference, verifyInput.trim());
      setVerified(true);
      setStage("form");
    } catch (e) {
      setError(e instanceof Error ? e.message : "verification failed");
    } finally {
      setBusy(false);
    }
  };

  const doResend = async () => {
    if (!creds) return;
    try {
      const r = await resendVerification(creds.reference, creds.manage_token);
      setDelivery(r.delivery);
      setVerifyInput("");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not resend");
    }
  };

  const doSave = async (silent = false) => {
    if (!creds) return;
    if (!silent) setBusy(true);
    try {
      const res = await saveDraft(creds.reference, creds.manage_token, payload);
      setSavedAt(res.saved_at);
      persistLocal();
      if (!silent) setError(null);
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : "could not save");
    } finally {
      if (!silent) setBusy(false);
    }
  };

  const doSubmit = async () => {
    if (!creds) return;
    setError(null);
    setBusy(true);
    try {
      /* submit implies save: push the CURRENT payload to the engine first,
       * so unsaved edits are never silently dropped at submit time (found
       * live in the browser UAT 2026-11-27 — the date fix survived locally
       * but the engine still had the pre-fix draft). */
      await saveDraft(creds.reference, creds.manage_token, payload);
      persistLocal();
      const s = await submitDraft(creds.reference, creds.manage_token);
      setSubmission(s);
      setStage("status");
      /* keep the local draft while corrections are open, so a reload
       * restores the pre-filled form for the fix-and-resubmit loop; clear
       * it once the submission is past the gate (found in browser UAT
       * 2026-11-27). */
      if (s.status !== "NEEDS_CORRECTION") {
        localStorage.removeItem(`th-submit-draft-${pathId}`);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not submit");
    } finally {
      setBusy(false);
    }
  };

  const doWithdraw = async () => {
    if (!creds) return;
    setBusy(true);
    try {
      setSubmission(await withdrawSubmission(creds.reference, creds.manage_token));
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not withdraw");
    } finally {
      setBusy(false);
    }
  };

  const refreshStatus = async () => {
    if (!creds) return;
    try {
      setSubmission(await fetchSubmission(creds.reference, creds.manage_token));
    } catch {
      /* ignore */
    }
  };

  const blockCount = useMemo(
    () => ["contact", ...(isRec ? [] : ["organization"]), ...(isVenue ? ["venue"] : []), "event", ...(isRec ? [] : ["admissions", "mediaLegal"]), "review"],
    [isRec, isVenue],
  );

  /* ---------------- render ---------------- */

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate("submit")}
        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-th-soft transition-colors hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill rounded"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> All submission paths
      </button>

      <PageHero
        eyebrow={PATH_LABELS[pathId] ?? "Submission"}
        title={isRec ? "Recommend an event" : `Submit: ${pathLabel.toLowerCase()}`}
        cover="/brand/cat-sports.png"
        meta={<span suppressHydrationWarning>{creds ? `Reference ${creds.reference}` : "Draft — nothing is sent until you submit"}</span>}
      >
        <p className="mt-2 text-xs leading-relaxed text-th-soft">
          {isRec
            ? "Tell our research team what should be on TicketHive. We will reach out to the organizer — this is a research lead, not a listing request."
            : "Fill the blocks below; save a draft any time. On submit, our machine checks run first, then a catalogue reviewer takes over."}
        </p>
      </PageHero>

      {error ? (
        <div role="alert" className="rounded-xl border border-th-danger/40 bg-th-sunken px-4 py-3 text-xs text-th-danger">
          {error}
        </div>
      ) : null}

      {stage === "identity" && (
        <BlockShell step={1} title="Who is submitting?" blurb="Your email must be verified before the submission can be sent — it is how we reach you and how we stop impersonation.">
          <div className="grid gap-4 sm:max-w-lg">
            <div>
              <FieldLabel htmlFor="id-name" required>Your name</FieldLabel>
              <input id="id-name" className={`${inputCls} mt-1.5`} value={identity.name} onChange={(e) => setIdentity({ ...identity, name: e.target.value })} placeholder="e.g. Tariro Moyo" autoComplete="name" />
            </div>
            <div>
              <FieldLabel htmlFor="id-email" required>Email</FieldLabel>
              <input id="id-email" type="email" className={`${inputCls} mt-1.5`} value={identity.email} onChange={(e) => setIdentity({ ...identity, email: e.target.value })} placeholder="you@example.com" autoComplete="email" />
              <p className="mt-1 text-[11px] text-th-faint">Verification is sent here. We never share it, and we never ask for bank details or ID photos.</p>
            </div>
            {!isRec && (
              <div>
                <FieldLabel htmlFor="id-org">Organization / team (if any)</FieldLabel>
                <input id="id-org" className={`${inputCls} mt-1.5`} value={identity.org} onChange={(e) => setIdentity({ ...identity, org: e.target.value })} placeholder="e.g. Moyo Promotions" />
              </div>
            )}
            <button
              onClick={startDraft}
              disabled={busy}
              className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-full bg-th-gold-fill px-6 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
              Start the submission
            </button>
          </div>
        </BlockShell>
      )}

      {stage === "verify" && creds && (
        <BlockShell step={2} title="Verify your email" blurb={`A one-time code was sent to ${identity.email}. It expires in 48 hours.`}>
          <div className="grid gap-4 sm:max-w-lg">
            <HonestyNote>
              <strong className="text-th-ink">Delivery: {delivery ?? "server-side email"}.</strong>{" "}
              The code is sent to the address above — it is never shown on this page. In this local development
              environment the test mailbox is the engine&rsquo;s mail outbox; on the hosted service it arrives by email
              from the approved provider. Entering the code is what proves you control the address.
            </HonestyNote>
            <div>
              <FieldLabel htmlFor="verify-code" required>Enter the code from your email</FieldLabel>
              <input id="verify-code" className={`${inputCls} mt-1.5 font-mono`} value={verifyInput} onChange={(e) => setVerifyInput(e.target.value)} placeholder="paste the code you received" />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={doVerify}
                disabled={busy}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-6 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MailCheck className="h-4 w-4" aria-hidden />} Verify and continue
              </button>
              <button
                onClick={doResend}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink"
              >
                <Send className="h-3.5 w-3.5" aria-hidden /> Send a new code
              </button>
            </div>
          </div>
        </BlockShell>
      )}

      {stage === "form" && creds && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-th-ok/30 bg-th-sunken px-4 py-3">
            <p className="flex items-center gap-2 text-xs text-th-muted">
              <CheckCircle2 className="h-4 w-4 text-th-ok" aria-hidden />
              Email verified · reference <span className="font-mono font-semibold text-th-ink">{creds.reference}</span>
              {savedAt ? <span className="text-th-faint">· saved {fmtWhen(savedAt)}</span> : null}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => doSave()}
                disabled={busy}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden /> Save draft
              </button>
            </div>
          </div>

          {/* Block 1 — contact */}
          <BlockShell step={1} title="Contact" blurb="Who we talk to about this submission.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="c-name" required>Contact name</FieldLabel>
                <input id="c-name" className={`${inputCls} mt-1.5`} value={payload.contact?.name ?? ""} onChange={(e) => patch((d) => { d.contact!.name = e.target.value; })} />
              </div>
              <div>
                <FieldLabel htmlFor="c-email" required>Contact email</FieldLabel>
                <input id="c-email" type="email" className={`${inputCls} mt-1.5`} value={payload.contact?.email ?? ""} onChange={(e) => patch((d) => { d.contact!.email = e.target.value; })} />
              </div>
              <div>
                <FieldLabel htmlFor="c-phone">Phone (optional)</FieldLabel>
                <input id="c-phone" className={`${inputCls} mt-1.5`} value={payload.contact?.phone ?? ""} onChange={(e) => patch((d) => { d.contact!.phone = e.target.value; })} placeholder="+263 …" />
              </div>
              <div>
                <FieldLabel htmlFor="c-role">Role (optional)</FieldLabel>
                <input id="c-role" className={`${inputCls} mt-1.5`} value={payload.contact?.role ?? ""} onChange={(e) => patch((d) => { d.contact!.role = e.target.value; })} placeholder="bookings, secretary, owner…" />
              </div>
            </div>
          </BlockShell>

          {/* Block 2 — organization */}
          {!isRec && (
            <BlockShell step={2} title="Organization" blurb="The company, team, ministry or person behind the events.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="o-name" required>Organization name</FieldLabel>
                  <input id="o-name" className={`${inputCls} mt-1.5`} value={payload.organization?.name ?? ""} onChange={(e) => patch((d) => { d.organization!.name = e.target.value; })} />
                </div>
                <div>
                  <FieldLabel htmlFor="o-kind" required>Kind</FieldLabel>
                  <select id="o-kind" className={`${inputCls} mt-1.5`} value={payload.organization?.kind ?? "company"} onChange={(e) => patch((d) => { d.organization!.kind = e.target.value; })}>
                    {ORG_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="o-country" required>Country</FieldLabel>
                  <select id="o-country" className={`${inputCls} mt-1.5`} value={payload.organization?.country ?? "ZW"} onChange={(e) => patch((d) => { d.organization!.country = e.target.value; })}>
                    {COUNTRIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="o-city" required>City</FieldLabel>
                  <input id="o-city" className={`${inputCls} mt-1.5`} value={payload.organization?.city ?? ""} onChange={(e) => patch((d) => { d.organization!.city = e.target.value; })} />
                </div>
                <div>
                  <FieldLabel htmlFor="o-web">Website / socials (optional)</FieldLabel>
                  <input id="o-web" className={`${inputCls} mt-1.5`} value={payload.organization?.website ?? ""} onChange={(e) => patch((d) => { d.organization!.website = e.target.value; })} placeholder="https://…" />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="o-desc">About the organization (optional)</FieldLabel>
                  <textarea id="o-desc" className={`${textareaCls} mt-1.5`} value={payload.organization?.description ?? ""} onChange={(e) => patch((d) => { d.organization!.description = e.target.value; })} maxLength={2000} />
                </div>
              </div>
            </BlockShell>
          )}

          {/* Block 2b — venue (venue_season only) */}
          {isVenue && (
            <BlockShell step={3} title="Venue" blurb="The venue this schedule belongs to.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="v-name" required>Venue name</FieldLabel>
                  <input id="v-name" className={`${inputCls} mt-1.5`} value={payload.venue?.name ?? ""} onChange={(e) => patch((d) => { d.venue!.name = e.target.value; })} />
                </div>
                <div>
                  <FieldLabel htmlFor="v-cap">Capacity (optional)</FieldLabel>
                  <input id="v-cap" inputMode="numeric" className={`${inputCls} mt-1.5`} value={payload.venue?.capacity ?? ""} onChange={(e) => patch((d) => { d.venue!.capacity = e.target.value; })} />
                </div>
                <div>
                  <FieldLabel htmlFor="v-city" required>City</FieldLabel>
                  <input id="v-city" className={`${inputCls} mt-1.5`} value={payload.venue?.city ?? ""} onChange={(e) => patch((d) => { d.venue!.city = e.target.value; })} />
                </div>
                <div>
                  <FieldLabel htmlFor="v-country" required>Country</FieldLabel>
                  <select id="v-country" className={`${inputCls} mt-1.5`} value={payload.venue?.country ?? "ZW"} onChange={(e) => patch((d) => { d.venue!.country = e.target.value; })}>
                    {COUNTRIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="v-addr">Street address (optional)</FieldLabel>
                  <input id="v-addr" className={`${inputCls} mt-1.5`} value={payload.venue?.address ?? ""} onChange={(e) => patch((d) => { d.venue!.address = e.target.value; })} />
                </div>
              </div>
            </BlockShell>
          )}

          {/* Block 3 — event */}
          <BlockShell
            step={isVenue ? 4 : 3}
            title={isRec ? "The event you are recommending" : "Event"}
            blurb={isRec ? "What, where, roughly when — the research team takes it from there." : "The headline facts. Dates and times are local to the venue's timezone."}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="e-name" required>Event name</FieldLabel>
                <input id="e-name" className={`${inputCls} mt-1.5`} value={payload.event?.name ?? ""} onChange={(e) => patch((d) => { d.event!.name = e.target.value; })} />
              </div>
              {!isRec && (
                <>
                  <div>
                    <FieldLabel htmlFor="e-cat" required>Category</FieldLabel>
                    <select id="e-cat" className={`${inputCls} mt-1.5`} value={payload.event?.category ?? "music"} onChange={(e) => patch((d) => { d.event!.category = e.target.value; })}>
                      {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-kind" required>Admission</FieldLabel>
                    <select id="e-kind" className={`${inputCls} mt-1.5`} value={payload.event?.admission_kind ?? "paid"} onChange={(e) => patch((d) => { d.event!.admission_kind = e.target.value; })}>
                      {ADMISSION_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-date" required>Start date</FieldLabel>
                    <input id="e-date" type="date" className={`${inputCls} mt-1.5`} value={payload.event?.start_date ?? ""} onChange={(e) => patch((d) => { d.event!.start_date = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-time">Start time (local)</FieldLabel>
                    <input id="e-time" type="time" className={`${inputCls} mt-1.5`} value={payload.event?.start_time ?? ""} onChange={(e) => patch((d) => { d.event!.start_time = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-tz" required>Timezone</FieldLabel>
                    <select id="e-tz" className={`${inputCls} mt-1.5`} value={payload.event?.timezone ?? "Africa/Harare"} onChange={(e) => patch((d) => { d.event!.timezone = e.target.value; })}>
                      {timezones.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-series">Series / tour name (optional)</FieldLabel>
                    <input id="e-series" className={`${inputCls} mt-1.5`} value={payload.event?.series_name ?? ""} onChange={(e) => patch((d) => { d.event!.series_name = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-city" required>City</FieldLabel>
                    <input id="e-city" className={`${inputCls} mt-1.5`} value={payload.event?.city ?? ""} onChange={(e) => patch((d) => { d.event!.city = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-country" required>Country</FieldLabel>
                    <select id="e-country" className={`${inputCls} mt-1.5`} value={payload.event?.country ?? "ZW"} onChange={(e) => patch((d) => { d.event!.country = e.target.value; })}>
                      {COUNTRIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel htmlFor="e-venue" required>Venue name</FieldLabel>
                    <input id="e-venue" className={`${inputCls} mt-1.5`} value={payload.event?.venue_name ?? ""} onChange={(e) => patch((d) => { d.event!.venue_name = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-cap">Expected capacity (optional)</FieldLabel>
                    <input id="e-cap" inputMode="numeric" className={`${inputCls} mt-1.5`} value={payload.event?.expected_capacity ?? ""} onChange={(e) => patch((d) => { d.event!.expected_capacity = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-url">Public link (optional)</FieldLabel>
                    <input id="e-url" className={`${inputCls} mt-1.5`} value={payload.event?.public_url ?? ""} onChange={(e) => patch((d) => { d.event!.public_url = e.target.value; })} placeholder="https://…" />
                  </div>
                </>
              )}
              {isRec && (
                <>
                  <div>
                    <FieldLabel htmlFor="e-city" required>City</FieldLabel>
                    <input id="e-city" className={`${inputCls} mt-1.5`} value={payload.event?.city ?? ""} onChange={(e) => patch((d) => { d.event!.city = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-country" required>Country</FieldLabel>
                    <select id="e-country" className={`${inputCls} mt-1.5`} value={payload.event?.country ?? "ZW"} onChange={(e) => patch((d) => { d.event!.country = e.target.value; })}>
                      {COUNTRIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-date">Date (if you know it)</FieldLabel>
                    <input id="e-date" type="date" className={`${inputCls} mt-1.5`} value={payload.event?.start_date ?? ""} onChange={(e) => patch((d) => { d.event!.start_date = e.target.value; })} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="e-url">Link (optional)</FieldLabel>
                    <input id="e-url" className={`${inputCls} mt-1.5`} value={payload.event?.public_url ?? ""} onChange={(e) => patch((d) => { d.event!.public_url = e.target.value; })} placeholder="https://…" />
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="e-notes">{isRec ? "Why it belongs on TicketHive" : "Notes for the review team (optional)"}</FieldLabel>
                <textarea id="e-notes" className={`${textareaCls} mt-1.5`} value={payload.event?.notes ?? ""} onChange={(e) => patch((d) => { d.event!.notes = e.target.value; })} maxLength={2000} />
              </div>
            </div>
          </BlockShell>

          {/* Block 3b — spreadsheet (bulk paths) */}
          {["promoter_tour", "venue_season"].includes(pathId) && (
            <BlockShell
              step={isVenue ? 5 : 4}
              title="Schedule spreadsheet"
              blurb="Optional here, required before approval for multi-event submissions: upload the filled template and fix any row errors."
              aside={
                <a href={templateDownloadUrl} download="tickethive-submission-template.xlsx" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink">
                  <FileSpreadsheet className="h-4 w-4" aria-hidden /> Template
                </a>
              }
            >
              <SpreadsheetPanel
                bind={creds ? { ref: creds.reference, manageToken: creds.manage_token } : null}
                /* LR03 §5: the upload is bound server-side — the durable
                 * spreadsheet_json is the single source of truth for both
                 * submitter and reviewer; nothing is embedded in the form
                 * payload anymore. */
              />
            </BlockShell>
          )}

          {/* Block 4 — admissions */}
          {!isRec && (
            <BlockShell step={isVenue ? 6 : 5} title="Admissions" blurb="Ticket tiers in major units — the review team confirms final pricing with you before anything is on sale.">
              <div className="grid gap-4">
                <div className="sm:w-1/2">
                  <FieldLabel htmlFor="a-cur" required>Currency</FieldLabel>
                  <select id="a-cur" className={`${inputCls} mt-1.5`} value={payload.admissions?.currency ?? "USD"} onChange={(e) => patch((d) => { d.admissions!.currency = e.target.value; })}>
                    {["USD", "ZAR", "ZiG", "KES", "NGN", "GHS"].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="space-y-3">
                  {(payload.admissions?.tiers ?? []).map((t, i) => (
                    <div key={i} className="grid gap-2 rounded-xl border border-th-line bg-th-deep p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                      <div>
                        <FieldLabel htmlFor={`t-name-${i}`} required>Tier name</FieldLabel>
                        <input id={`t-name-${i}`} className={`${inputCls} mt-1`} value={t.name} onChange={(e) => patch((d) => { d.admissions!.tiers[i].name = e.target.value; })} placeholder="General" />
                      </div>
                      <div>
                        <FieldLabel htmlFor={`t-price-${i}`} required>Price (major units)</FieldLabel>
                        <input id={`t-price-${i}`} inputMode="decimal" className={`${inputCls} mt-1`} value={String(t.price)} onChange={(e) => patch((d) => { d.admissions!.tiers[i].price = e.target.value; })} placeholder="25.00" />
                      </div>
                      <div>
                        <FieldLabel htmlFor={`t-qty-${i}`} required>Quantity</FieldLabel>
                        <input id={`t-qty-${i}`} inputMode="numeric" className={`${inputCls} mt-1`} value={String(t.quantity)} onChange={(e) => patch((d) => { d.admissions!.tiers[i].quantity = e.target.value; })} placeholder="500" />
                      </div>
                      <button
                        onClick={() => patch((d) => { d.admissions!.tiers = d.admissions!.tiers.filter((_, j) => j !== i); })}
                        disabled={(payload.admissions?.tiers.length ?? 0) <= 1}
                        className="mt-6 inline-flex h-11 w-11 items-center justify-center rounded-full text-th-faint transition-colors hover:text-th-danger disabled:opacity-30"
                        aria-label={`Remove tier ${i + 1}`}
                      >
                        <Undo2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => patch((d) => { d.admissions!.tiers.push({ name: "", price: "", quantity: "" }); })}
                    disabled={(payload.admissions?.tiers.length ?? 0) >= 12}
                    className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink disabled:opacity-40"
                  >
                    + Add a tier
                  </button>
                </div>
              </div>
            </BlockShell>
          )}

          {/* Block 5 — media & legal */}
          {!isRec && (
            <BlockShell step={isVenue ? 7 : 6} title="Media and legal" blurb="Links only in this wave — logos and posters as public URLs, plus the rights confirmation.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="m-logo">Logo URL (optional)</FieldLabel>
                  <input id="m-logo" className={`${inputCls} mt-1.5`} value={payload.mediaLegal?.logo_url ?? ""} onChange={(e) => patch((d) => { d.mediaLegal!.logo_url = e.target.value; })} placeholder="https://…" />
                </div>
                <div>
                  <FieldLabel htmlFor="m-poster">Poster URL (optional)</FieldLabel>
                  <input id="m-poster" className={`${inputCls} mt-1.5`} value={payload.mediaLegal?.poster_url ?? ""} onChange={(e) => patch((d) => { d.mediaLegal!.poster_url = e.target.value; })} placeholder="https://…" />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-th-line bg-th-deep p-3.5 text-xs leading-relaxed text-th-muted transition-colors hover:border-th-faint">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[var(--th-gold-fill)]"
                      checked={payload.mediaLegal?.rights_confirmation ?? false}
                      onChange={(e) => patch((d) => { d.mediaLegal!.rights_confirmation = e.target.checked; })}
                    />
                    <span>
                      <strong className="text-th-ink">Rights confirmation (required).</strong> I confirm that I am
                      authorized to submit this event, and that any media, names and trademarks included are used
                      on a basis the rights holder permits.
                    </span>
                  </label>
                </div>
                {creds && (
                  <div className="sm:col-span-2">
                    <AttachmentRow creds={creds} onUploaded={() => undefined} />
                  </div>
                )}
              </div>
            </BlockShell>
          )}

          {/* Block 6 — review */}
          <BlockShell step={blockCount.length + 1} title="Review and submit" blurb="The honesty declarations — the same ones our review enforces.">
            <div className="space-y-3">
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-th-line bg-th-deep p-3.5 text-xs leading-relaxed text-th-muted transition-colors hover:border-th-faint">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[var(--th-gold-fill)]"
                  checked={payload.review?.confirm_accuracy ?? false}
                  onChange={(e) => patch((d) => { d.review!.confirm_accuracy = e.target.checked; })}
                />
                <span><strong className="text-th-ink">Accurate to the best of my knowledge.</strong> Dates, capacities and contacts are true at the time of submission.</span>
              </label>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-th-line bg-th-deep p-3.5 text-xs leading-relaxed text-th-muted transition-colors hover:border-th-faint">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[var(--th-gold-fill)]"
                  checked={payload.review?.confirm_terms ?? false}
                  onChange={(e) => patch((d) => { d.review!.confirm_terms = e.target.checked; })}
                />
                <span><strong className="text-th-ink">Submission terms.</strong> I understand this is an application for review — not a listing, inventory or a price — and that TicketHive reviews every submission before anything is published.</span>
              </label>
              <button
                onClick={doSubmit}
                disabled={busy}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-th-gold-fill px-8 text-sm font-bold text-th-on-gold transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                Submit for review
              </button>
              <p className="text-[11px] text-th-faint">
                On submit: machine validation runs instantly (required fields, formats, timezones, currencies),
                then the submission enters the review queue. You keep control — withdraw any time before approval.
              </p>
            </div>
          </BlockShell>
        </div>
      )}

      {stage === "status" && submission && (
        <SubmissionStatusView
          submission={submission}
          onRefresh={refreshStatus}
          onWithdraw={doWithdraw}
          onResubmit={async () => {
            if (!creds) return;
            setBusy(true);
            try {
              setSubmission(await submitDraft(creds.reference, creds.manage_token));
            } catch (e) {
              setError(e instanceof Error ? e.message : "could not resubmit");
            } finally {
              setBusy(false);
            }
          }}
          onBackToForm={() => setStage("form")}
          busy={busy}
          navigate={navigate}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function AttachmentRow({ creds, onUploaded }: { creds: { reference: string; manage_token: string }; onUploaded: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="rounded-xl border border-th-line bg-th-deep p-3.5">
      <p className="text-xs font-semibold text-th-ink">Supporting document (optional — PNG, JPEG, WebP or PDF, max 2 MiB)</p>
      <p className="mt-0.5 text-[11px] text-th-faint">e.g. a press release or a rights letter. Never bank details, never ID photos — uploads with credential-like content are rejected.</p>
      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.pdf"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          setErr(null);
          setMsg(null);
          try {
            const r = await addAttachment(creds.reference, creds.manage_token, "supporting_document", f);
            setMsg(`${r.filename} attached (${fmtBytes(f.size)}) — content-checked and stored under a random name.`);
            onUploaded();
          } catch (ex) {
            setErr(ex instanceof Error ? ex.message : "upload failed");
          } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.value = "";
          }
        }}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden />}
        Choose a file
      </button>
      {msg ? <p className="mt-2 text-[11px] text-th-ok">{msg}</p> : null}
      {err ? <FieldError>{err}</FieldError> : null}
    </div>
  );
}

function SubmissionStatusView({
  submission, onRefresh, onWithdraw, onResubmit, onBackToForm, busy, navigate,
}: {
  submission: SubmitterSubmission;
  onRefresh: () => void;
  onWithdraw: () => void;
  onResubmit: () => void;
  onBackToForm: () => void;
  busy: boolean;
  navigate: ViewProps["navigate"];
}) {
  const meta = STATUS_META[submission.status];
  const errors = submission.validation?.reasons.filter((r) => r.severity === "error") ?? [];
  const warnings = submission.validation?.reasons.filter((r) => r.severity === "warning") ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-th-line bg-th-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">Submission {submission.reference}</p>
            <h2 className="mt-1 font-outfit text-xl font-bold text-th-ink">{meta.label}</h2>
            <p className="mt-1 text-xs text-th-muted">{meta.hint}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusPill status={submission.status} />
            <button onClick={onRefresh} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-th-line px-4 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink disabled:opacity-50">
              <ArrowRight className="h-3.5 w-3.5" aria-hidden /> Refresh
            </button>
          </div>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="rounded-2xl border border-th-warn/40 bg-th-surface p-5">
          <h3 className="text-sm font-semibold text-th-warn">Corrections needed before review</h3>
          <ul className="mt-2 space-y-1.5">
            {errors.map((r, i) => (
              <li key={i} className="text-xs leading-relaxed text-th-muted">
                <code className="rounded bg-th-sunken px-1.5 py-0.5 font-mono text-[10px] text-th-ink">{r.field}</code>{" "}
                {r.message}
              </li>
            ))}
          </ul>
          {submission.status === "NEEDS_CORRECTION" && (
            <button
              onClick={onBackToForm}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold hover:opacity-90"
            >
              Fix and resubmit <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="rounded-2xl border border-th-line bg-th-surface p-5">
          <h3 className="text-sm font-semibold text-th-ink">Warnings (review will look at these)</h3>
          <ul className="mt-2 space-y-1.5">
            {warnings.map((r, i) => (
              <li key={i} className="text-xs leading-relaxed text-th-muted">
                <code className="rounded bg-th-sunken px-1.5 py-0.5 font-mono text-[10px] text-th-ink">{r.field}</code>{" "}
                {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-th-line bg-th-surface p-5">
        <h3 className="text-sm font-semibold text-th-ink">Timeline</h3>
        <ol className="mt-3 space-y-3 border-l border-th-line pl-4">
          {submission.events.map((e, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-th-gold-fill" aria-hidden />
              <p className="text-xs font-semibold text-th-ink">{e.to_status === "DRAFT" ? "Draft created" : e.to_status}</p>
              <p className="text-[11px] text-th-muted">{e.note} · {fmtWhen(e.created_at)}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex flex-wrap gap-2">
        {["DRAFT", "NEEDS_CORRECTION"].includes(submission.status) && (
          <button onClick={onResubmit} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold hover:opacity-90 disabled:opacity-50">
            <Send className="h-3.5 w-3.5" aria-hidden /> Resubmit
          </button>
        )}
        {!["WITHDRAWN", "REJECTED", "APPROVED_FOR_PUBLICATION"].includes(submission.status) && (
          <button
            onClick={onWithdraw}
            disabled={busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft hover:border-th-danger hover:text-th-danger disabled:opacity-50"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden /> Withdraw
          </button>
        )}
        <button
          onClick={() => navigate("submit")}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft hover:border-th-faint hover:text-th-ink"
        >
          Back to the hub
        </button>
      </div>
    </div>
  );
}
