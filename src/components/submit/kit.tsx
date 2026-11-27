"use client";

/**
 * Submit kit — shared atoms for the public submission surfaces
 * (TH-CATALOG-INGEST-UX-01, Sections 2-5). Same design vocabulary as the
 * discovery kit (th-* tokens, 44px tap targets, honest copy): the
 * submission experience is a first-class public surface, not a bolted-on
 * form.
 */

import type { SubmissionStatus } from "@/lib/submission-client";
import { STATUS_META } from "@/lib/submission-client";

export function StatusPill({ status, className = "" }: { status: SubmissionStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${meta.tone} ${className}`}
    >
      {meta.label}
    </span>
  );
}

export function FieldLabel({ htmlFor, children, required }: { htmlFor: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold text-th-ink">
      {children}
      {required ? <span className="ml-1 text-th-warn" aria-hidden>*</span> : null}
      <span className="sr-only">{required ? " (required)" : ""}</span>
    </label>
  );
}

export const inputCls =
  "w-full min-h-11 rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink placeholder:text-th-ghost focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill";

export const textareaCls =
  "w-full min-h-24 rounded-lg border border-th-line bg-th-surface px-3 py-2 text-sm text-th-ink placeholder:text-th-ghost focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill";

export function FieldError({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return <p className="mt-1 text-xs text-th-danger">{children}</p>;
}

export function BlockShell({
  step,
  title,
  blurb,
  children,
  aside,
}: {
  step: number;
  title: string;
  blurb?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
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
          {blurb ? <p className="mt-1 max-w-xl text-xs leading-relaxed text-th-muted">{blurb}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function HonestyNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-th-line bg-th-deep px-4 py-3">
      <p className="text-[11px] leading-relaxed text-th-muted">{children}</p>
    </div>
  );
}

export const fmtBytes = (n: number): string =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MiB` : `${Math.max(1, Math.round(n / 1024))} KiB`;

export const fmtWhen = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return iso;
  }
};
