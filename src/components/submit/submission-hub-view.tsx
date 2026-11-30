"use client";

/**
 * SubmissionHubView — the public submission hub (TH-CATALOG-INGEST-UX-01
 * Sections 2 + 4 + the status tracker). Five honest entry paths, the
 * spreadsheet lane, and "where is my submission" — all on one page, mobile
 * first, no account required (the manage key IS the credential).
 *
 * Design notes: this is a public fan-site surface, so it uses the discovery
 * kit's PageHero + the submit kit atoms. Copy discipline mirrors the rest
 * of the platform: no "we'll have cricket weekly" promises — the hub says
 * what submission DOES (review), never what inventory WILL exist.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, Building2, CalendarPlus, CheckCircle2, FileSpreadsheet,
  Handshake, MapPin, Megaphone, SearchCheck, ShieldCheck, Ticket,
} from "lucide-react";
import type { ViewProps } from "@/lib/views";
import { PageHero } from "@/components/discovery/kit";
import {
  fetchSubmissionsMeta, fetchSubmission, forgetKey, localKeys, templateDownloadUrl,
  PATH_LABELS, type SubmissionPathDef, type SubmitterSubmission,
} from "@/lib/submission-client";
import { HonestyNote, StatusPill, fmtWhen, inputCls } from "./kit";

const PATH_ICONS: Record<string, React.ReactNode> = {
  organizer_event: <CalendarPlus className="h-5 w-5" aria-hidden />,
  promoter_tour: <Megaphone className="h-5 w-5" aria-hidden />,
  venue_season: <MapPin className="h-5 w-5" aria-hidden />,
  partner_program: <Handshake className="h-5 w-5" aria-hidden />,
  public_recommendation: <SearchCheck className="h-5 w-5" aria-hidden />,
};

export function SubmissionHubView({ params, navigate }: ViewProps) {
  const [meta, setMeta] = useState<SubmissionPathDef[] | null>(null);
  const [keys, setKeys] = useState<{ reference: string; manage_token: string; email: string; path: string; created_at: string }[]>([]);

  useEffect(() => {
    let alive = true;
    fetchSubmissionsMeta()
      .then((m) => alive && setMeta(m.paths))
      .catch(() => alive && setMeta([]));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from client-only localStorage (same pattern as app-shell staff session)
    setKeys(localKeys());
    return () => {
      alive = false;
    };
  }, []);

  const preselect = params.path;

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow="For organizers, venues and partners"
        title="Put your event on TicketHive"
        cover="/brand/hero-festival.png"
        meta={
          <span suppressHydrationWarning>
            Submission and review — nothing goes on sale until it is verified and authorized
          </span>
        }
      >
        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-th-soft">
          Tell us what you are organizing. Our catalogue team reviews every submission — facts, rights and
          identity — then works with you to put inventory on sale. No account needed to start; your submission
          key is your credential.
        </p>
      </PageHero>

      {/* the five entry paths (Section 2) */}
      <section aria-label="Ways to submit" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-outfit text-lg font-bold text-th-ink">Start where you sit</h2>
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">5 paths</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(meta ?? []).map((p) => {
            const isPre = preselect === p.id;
            return (
              <button
                key={p.id}
                onClick={() => navigate("submit", { id: p.id })}
                className={`group flex min-h-44 flex-col rounded-2xl border p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill ${
                  isPre
                    ? "border-th-gold-fill bg-th-sunken"
                    : "border-th-line bg-th-surface hover:border-th-faint hover:bg-th-sunken/60"
                }`}
              >
                <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${isPre ? "border-th-gold-fill text-th-gold" : "border-th-line text-th-soft"} `} aria-hidden>
                  {PATH_ICONS[p.id]}
                </span>
                <h3 className="mt-3 font-outfit text-base font-semibold text-th-ink">{p.label}</h3>
                <p className="mt-1 flex-1 text-xs leading-relaxed text-th-muted">{p.blurb}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-th-soft group-hover:text-th-ink">
                  {p.bulk ? "Form or spreadsheet" : "Start the form"}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </button>
            );
          })}
          {!meta && (
            <div className="min-h-44 animate-pulse rounded-2xl border border-th-line bg-th-sunken/50 sm:col-span-2 lg:col-span-3" />
          )}
        </div>
      </section>

      {/* the spreadsheet lane (Section 4) */}
      <section aria-label="Spreadsheet submission" className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-th-line bg-th-surface p-5 sm:p-6">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden /> Many events? The spreadsheet lane
          </p>
          <h3 className="mt-2 font-outfit text-base font-semibold text-th-ink">Download the template, upload the schedule</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-th-muted">
            Tours, residencies and fixture schedules fit one workbook: Events, Admissions, Venues and Contacts
            sheets, machine-validated on upload with row-level errors — dates, timezones and currencies are
            normalized (YYYY-MM-DD · IANA zones · USD/ZAR/ZiG/KES/NGN/GHS).
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={templateDownloadUrl}
              download="tickethive-submission-template.xlsx"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden /> Download the .xlsx template
            </a>
            <button
              onClick={() => navigate("submit", { id: "promoter_tour" })}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
            >
              Upload it in the form <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        </div>

        {/* what we never ask for — stated up front (Section 3/5) */}
        <div className="rounded-2xl border border-th-line bg-th-deep p-5 sm:p-6">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Safe by design
          </p>
          <h3 className="mt-2 font-outfit text-base font-semibold text-th-ink">What we never ask for</h3>
          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-th-muted">
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden /> Bank account numbers, SWIFT codes, card numbers, PINs or passwords — payouts are onboarded separately, after verification.</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden /> ID photos or passport scans — identity is verified in review, not by document upload.</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden /> Your submission key is shown once and stored only in this browser. We keep an audit trail of every status change.</li>
          </ul>
        </div>
      </section>

      {/* the organizer shortcut (TH-EVENT-IMPORT-UX-01): organizers with an
       * account continue in the dedicated Import & Correction Center */}
      <section aria-label="Organizer center" className="rounded-2xl border border-th-gold/40 bg-th-sunken p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-th-eyebrow">
              <Building2 className="h-3.5 w-3.5" aria-hidden /> Already submitted? Manage your events
            </p>
            <h3 className="mt-2 font-outfit text-base font-semibold text-th-ink">Event import &amp; correction center</h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-th-muted">
              Upload a schedule, see every event card, fix missing details, authorize ticket quantities and follow each draft
              through review — all in one place.
            </p>
          </div>
          <button
            onClick={() => navigate("organizer")}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-th-gold-fill px-5 text-xs font-bold text-th-on-gold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            Open the organizer center <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </section>

      {/* the status tracker (Section 5's submitter surface) */}
      <TrackerSection
        keys={keys}
        navigate={navigate}
        onForget={(ref) => {
          forgetKey(ref);
          setKeys(localKeys());
        }}
      />

      <HonestyNote>
        Every submission is reviewed by a human before anything is published. A submission is an application
        for review — not a listing, not inventory, and never a price. Nothing enters public search, ordering
        or payment until an authorized organizer confirms inventory through the onboarding flow.
      </HonestyNote>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TrackerSection({
  keys,
  navigate,
  onForget,
}: {
  keys: { reference: string; manage_token: string; email: string; path: string; created_at: string }[];
  navigate: ViewProps["navigate"];
  onForget: (ref: string) => void;
}) {
  const [manualRef, setManualRef] = useState("");
  const [manualKey, setManualKey] = useState("");
  const [manual, setManual] = useState<SubmitterSubmission | null>(null);
  const [manualErr, setManualErr] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, SubmitterSubmission>>({});

  const refresh = useCallback(async () => {
    for (const k of keys.slice(0, 8)) {
      try {
        const s = await fetchSubmission(k.reference, k.manage_token);
        setLive((prev) => ({ ...prev, [k.reference]: s }));
      } catch {
        /* key may have been superseded — leave it */
      }
    }
  }, [keys]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-then-set (setState resolves after the await, not synchronously)
    void refresh();
  }, [refresh]);

  const shown = useMemo(() => Object.values(live), [live]);

  return (
    <section aria-label="Track a submission" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-outfit text-lg font-bold text-th-ink">Where is my submission?</h2>
        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">DRAFT → REVIEW → APPROVED</span>
      </div>

      {shown.length === 0 && !manual ? (
        <div className="rounded-2xl border border-th-line bg-th-surface p-5">
          <p className="text-xs leading-relaxed text-th-muted">
            No submissions from this browser yet. After you start one, it is tracked here — or open it on any
            device with the reference and its submission key.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {shown.map((s) => (
            <div key={s.reference} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-th-line bg-th-surface px-4 py-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-th-ink">{s.reference}</p>
                <p className="mt-0.5 truncate text-xs text-th-muted">
                  {PATH_LABELS[s.path as keyof typeof PATH_LABELS] ?? s.path} · updated {fmtWhen(s.updated_at)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill status={s.status} />
                {s.status === "NEEDS_CORRECTION" ? (
                  <button
                    onClick={() => {
                      /* the correction loop reopens the editor with this
                       * browser's stored key; the form then restores the
                       * payload from the server copy (any device works via
                       * the reference + key below). */
                      const k = keys.find((x) => x.reference === s.reference);
                      if (!k) return;
                      localStorage.setItem(
                        `th-submit-draft-${k.path}`,
                        JSON.stringify({ identity: { name: "", email: k.email, org: "" }, payload: {}, creds: { reference: k.reference, manage_token: k.manage_token } }),
                      );
                      navigate("submit", { id: k.path });
                    }}
                    className="inline-flex min-h-11 items-center rounded-full border border-th-gold/50 px-4 text-xs font-bold text-th-gold transition-colors hover:border-th-gold hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    Fix and resubmit
                  </button>
                ) : null}
                <button
                  onClick={() => onForget(s.reference)}
                  className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold text-th-faint transition-colors hover:text-th-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                >
                  Remove from this device
                </button>
              </div>
            </div>
          ))}
          {manual && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-th-gold/40 bg-th-sunken px-4 py-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-th-ink">{manual.reference}</p>
                <p className="mt-0.5 text-xs text-th-muted">{PATH_LABELS[manual.path as keyof typeof PATH_LABELS] ?? manual.path}</p>
              </div>
              <StatusPill status={manual.status} />
            </div>
          )}
        </div>
      )}

      <details className="rounded-2xl border border-th-line bg-th-surface px-4 py-3">
        <summary className="cursor-pointer text-xs font-semibold text-th-soft">Open a submission from another device</summary>
        <form
          className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            setManualErr(null);
            setManual(null);
            try {
              setManual(await fetchSubmission(manualRef.trim(), manualKey.trim()));
            } catch (err) {
              setManualErr(err instanceof Error ? err.message : "could not open that submission");
            }
          }}
        >
          <label className="sr-only" htmlFor="track-ref">Reference</label>
          <input id="track-ref" className={inputCls} placeholder="THS-2611-…" value={manualRef} onChange={(e) => setManualRef(e.target.value)} />
          <label className="sr-only" htmlFor="track-key">Submission key</label>
          <input id="track-key" className={inputCls} placeholder="submission key" value={manualKey} onChange={(e) => setManualKey(e.target.value)} />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-th-line px-5 text-xs font-semibold text-th-soft transition-colors hover:border-th-faint hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
          >
            <Ticket className="h-4 w-4" aria-hidden /> Open
          </button>
        </form>
        {manualErr ? <p className="mt-2 text-xs text-th-danger">{manualErr}</p> : null}
      </details>
    </section>
  );
}
