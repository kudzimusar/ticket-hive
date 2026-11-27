"use client";

/**
 * Catalogue kit — the shared BOH primitives for the Commercial Intelligence
 * workspace (Agent E, TH-CATALOG-INGEST-UX-01-LR01-R2).
 *
 * Design language mirrors the established consoles (clients-console,
 * promoter-console, track-a-console): th-* semantic tokens only, shadcn/ui
 * primitives, honest status pills, skeleton loading, real empty states and
 * error states on every section. All record values render as plain text —
 * never raw-HTML injection (React escape-by-default; the literal API name is
 * deliberately not written here so grep-based XSS inventories count only
 * real usages), never link-interpreted (formula-injection
 * defense §3.5 of the data contract is upstream; the UI adds nothing that
 * could re-interpret a cell).
 */

import { createContext, useContext } from "react";
import { AlertCircle, Inbox, Loader2, Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EngineError } from "@/lib/engine";
import type { CatalogRole } from "@/lib/catalog-client";

/* ---------------- workspace context ---------------- */

export interface CatalogueContextValue {
  role: CatalogRole;
  /** Live session token when the host supplies one; else role demo token. */
  token?: string;
  /** Toast hook the integration lead may wire to the app's notice surface. */
  onToast?: (msg: string) => void;
  /** Private-demo shortcut — the integration lead / Agent G wire this to open the demo studio. */
  onOpenDemoCandidate?: (candidate: { external_id: string; candidate_title: string }) => void;
}

const CatalogueContext = createContext<CatalogueContextValue>({ role: "staff" });

export const CatalogueProvider = CatalogueContext.Provider;

export function useCatalogue(): CatalogueContextValue {
  return useContext(CatalogueContext);
}

/* ---------------- formatting helpers ---------------- */

/** Render a value as plain text, null-safe, never HTML. */
export function asText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  return String(v);
}

/** "RESEARCH_ONLY" → "Research only" (display only; the API keeps the enum). */
export function prettifyEnum(v: string): string {
  return v
    .toLowerCase()
    .split(/[_\s]+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** ISO date with honest precision: DAY "29 Dec 2026" · MONTH "Dec 2026" · YEAR "2026". */
export function fmtDatePrecision(
  dateLocal: string | null | undefined,
  precision: string | null | undefined,
): string {
  if (!dateLocal) return "—";
  const iso = dateLocal.slice(0, 10);
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateLocal;
  if (precision === "YEAR") return String(d.getUTCFullYear());
  if (precision === "MONTH") return d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** ISO date-time (import runs, audit stamps) → compact "26 Nov 2026, 14:05". */
export function fmtStamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Integer minor units + ISO currency + exponent → "US$25.00"-style honest amount.
 * Exponent comes from the record (0 for JPY, 3 for KWD) — never assumed. */
export function fmtMinorUnits(amount: number | null | undefined, ccy?: string | null, exponent?: number | null): string {
  if (amount === null || amount === undefined) return "—";
  const exp = exponent ?? 2;
  const value = amount / 10 ** exp;
  const cur = (ccy ?? "").toUpperCase();
  const symbol =
    cur === "ZAR" ? "R" :
    cur === "ZWG" || cur === "ZWL" ? "Z$" :
    cur === "GBP" ? "£" :
    cur === "AUD" ? "A$" :
    cur === "AED" ? "AED " :
    cur === "KES" ? "KSh " :
    cur === "NGN" ? "₦" :
    cur === "GHS" ? "GH₵" :
    cur === "JPY" ? "¥" :
    cur === "USD" || cur === "" ? "$" : `${cur} `;
  return `${symbol}${value.toLocaleString("en-US", {
    minimumFractionDigits: exp === 0 ? 0 : 2,
    maximumFractionDigits: exp,
  })}`;
}

/** Observed price range as an honest observation label. */
export function fmtPriceRange(p: { amount_min: number; amount_max: number | null; currency: string; minor_unit_exponent: number }): string {
  const lo = fmtMinorUnits(p.amount_min, p.currency, p.minor_unit_exponent);
  if (p.amount_max === null || p.amount_max === p.amount_min) return lo;
  return `${lo} – ${fmtMinorUnits(p.amount_max, p.currency, p.minor_unit_exponent)}`;
}

/* ---------------- status pills ---------------- */

export type PillTone = "neutral" | "ok" | "warn" | "danger" | "gold" | "info";

const PILL_TONES: Record<PillTone, string> = {
  neutral: "bg-th-sunken text-th-faint",
  ok: "bg-th-ok/15 text-th-ok",
  warn: "bg-th-warn/15 text-th-warn",
  danger: "bg-th-danger/15 text-th-danger",
  gold: "bg-th-gold/15 text-th-gold",
  info: "bg-th-pill text-th-muted",
};

/** The console badge style — small, uppercase, token-toned (mirrors clients-console). */
export function Pill({ tone = "neutral", children, title }: { tone?: PillTone; children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PILL_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** Honest evidence-class pill (never implies confirmation an observation lacks). */
export function EvidencePill({ value }: { value: string }) {
  const tone: PillTone =
    value === "VERIFIED_FACT" ? "ok" : value === "LEGACY_OBSERVATION" ? "neutral" : "info";
  return <Pill tone={tone} title={value}>{prettifyEnum(value)}</Pill>;
}

/** Market-scope pill — RESEARCH_ONLY rows are research/demo only, never live-market sales. */
export function MarketPill({ value }: { value: string }) {
  return <Pill tone={value === "RESEARCH_ONLY" ? "gold" : "ok"} title={value}>{prettifyEnum(value)}</Pill>;
}

/** Edition readiness — historical/provisional language, never "On sale"/"Sold out". */
export function EditionStatusPill({ value }: { value: string }) {
  const tone: PillTone =
    value === "HISTORICAL" ? "neutral" :
    value === "CONFIRMED" ? "ok" :
    value === "PROVISIONAL" ? "gold" : "info";
  return <Pill tone={tone} title={value}>{prettifyEnum(value)}</Pill>;
}

/* ---------------- layout primitives ---------------- */

export function SectionHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">{eyebrow}</p>
        <h2 className="mt-1 text-lg font-semibold text-th-ink sm:text-xl">{title}</h2>
        <p className="mt-1 max-w-2xl text-sm text-th-muted">{description}</p>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "ok" | "warn" | "danger";
}) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">{label}</p>
        <p
          className={`mt-1.5 font-mono text-xl tabular-nums ${
            tone === "ok" ? "text-th-ok" : tone === "warn" ? "text-th-warn" : tone === "danger" ? "text-th-danger" : "text-th-ink"
          }`}
        >
          {value}
        </p>
        {hint ? <p className="mt-1 text-xs text-th-faint">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Key/value rows for detail drawers — dense, mono values, plain text. */
export function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0 shrink-0 text-th-muted">{label}</span>
      <span className="min-w-0 text-right font-mono text-[13px] text-th-ink">{children}</span>
    </div>
  );
}

/* ---------------- loading / empty / error states ---------------- */

export function LoadingRows({ rows = 5, label = "Loading catalogue data" }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-2" role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-9 w-full bg-th-sunken" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-th-line bg-th-sunken/50 px-6 py-10 text-center">
      <Inbox className="h-5 w-5 text-th-faint" aria-hidden />
      <p className="text-sm font-semibold text-th-ink">{title}</p>
      <p className="max-w-md text-xs text-th-muted">{message}</p>
    </div>
  );
}

/**
 * Section error state. A 403 surfaces the honest authorization hint —
 * hiding UI is not authorization; the engine enforces the real policy.
 */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const engine = error instanceof EngineError;
  const status = engine ? error.status : 0;
  const forbidden = status === 403 || (engine && error.code === "FORBIDDEN");
  const message =
    engine
      ? `${error.code}: ${error.message}`
      : error instanceof Error
        ? error.message
        : "The catalogue service is unreachable right now.";
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-th-line bg-th-sunken p-4"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-th-warn" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-th-ink">Catalogue data unavailable</p>
          <p className="break-words font-mono text-xs text-th-muted">{message}</p>
          {forbidden ? (
            <p className="flex items-center gap-1.5 text-xs text-th-gold">
              <Lock className="h-3 w-3" aria-hidden />
              Admin role required for this action — request an admin session or have an
              administrator perform it. The backend enforces this policy.
            </p>
          ) : null}
          {status === 404 ? (
            <p className="text-xs text-th-faint">
              The catalogue API routes are not registered yet — this workspace is
              contract-first and waits on the ingestion service.
            </p>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <Loader2 className="mr-2 h-3.5 w-3.5" aria-hidden />
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/** Wrap long tabular bodies in the repo's thin-scrollbar overflow treatment. */
export function ScrollBox({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`max-h-[420px] overflow-y-auto thin-scrollbar ${className}`}>{children}</div>
  );
}

/** Neutral count badge used beside section titles and list headers. */
export function CountBadge({ n }: { n: number | undefined }) {
  if (n === undefined) return null;
  return <Badge variant="outline" className="border-th-line bg-th-sunken font-mono tabular-nums text-th-muted">{n}</Badge>;
}

/* ---------------- shared enum vocabularies (filter options) ---------------- */

export const SECTOR_OPTIONS = ["music", "festival", "sports", "exhibition", "awards", "gala"] as const;
export const LEAD_STAGE_OPTIONS = ["NEW", "RESEARCHING", "UNCONTACTED", "CONTACTED", "QUALIFIED"] as const;
export const EDITION_STATUS_OPTIONS = ["HISTORICAL", "CONFIRMED", "PROVISIONAL", "UNCONFIRMED"] as const;
export const COUNTRY_OPTIONS = ["ZW", "ZA", "GB", "AU", "AE", "US"] as const;
