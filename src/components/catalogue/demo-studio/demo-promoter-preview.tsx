"use client";

/**
 * Demo promoter preview — an EXAMPLE promoter-dashboard presentation for
 * the same private demo candidate (Agent G, Task 3-a).
 *
 * Everything on this surface is static, deterministic, clearly-fictional
 * illustration: no sales exist for a research record, so no metric here is
 * derived from any engine or source. Every panel carries the
 * "Illustrative" badge and the chart band carries a watermark. Values
 * derive from a stable hash of the candidate id so the demo is repeatable
 * without ever looking like real telemetry.
 *
 * Safety: read-only props (`DemoCandidateDetail`), no fetches, no engine
 * orders/holds/payments endpoints, no writes. Plain-text rendering only.
 */

import { Card, CardContent } from "@/components/ui/card";

import { Pill, fmtMinorUnits, prettifyEnum } from "@/components/catalogue/kit";
import type { DemoCandidateDetail } from "@/lib/catalog-client";

import {
  IllustrativeBadge, demoPlaceLine, mockMarketCurrency, sectorLabel, stableHash,
} from "@/components/catalogue/demo-studio/demo-kit";

/* ------------------------------------------------------------------ */
/* deterministic illustrative metrics                                  */
/* ------------------------------------------------------------------ */

interface IllustrativeMetrics {
  hash: number;
  currency: string;
  exponent: number;
  ticketsSold: number;
  avgTicketMinor: number;
  grossMinor: number;
  refundRate: string;
  funnel: { label: string; pct: number }[];
  allocation: { label: string; pct: number; note: string }[];
  feePct: number;
}

function illustrativeMetrics(detail: DemoCandidateDetail): IllustrativeMetrics {
  const country = detail.edition?.country ?? detail.event?.country ?? detail.organization?.country ?? null;
  const { code, exponent } = mockMarketCurrency(country);
  const hash = stableHash(`promoter:${detail.external_id}`);

  const ticketsSold = 240 + (hash % 520);
  const avgTicket = 18 + ((hash >> 4) % 30); // fictional average
  const grossMinor = ticketsSold * avgTicket * 10 ** exponent;
  const refundRate = (0.4 + (hash % 15) / 10).toFixed(1);

  const held = 9 + (hash % 5);
  const paid = Math.max(4, held - 1 - (hash % 2));
  const pageVisits = 38 + (hash % 12);
  const views = 100;

  const direct = 62 + (hash % 18);
  const reseller = 100 - direct;

  return {
    hash,
    currency: code,
    exponent,
    ticketsSold,
    avgTicketMinor: avgTicket * 10 ** exponent,
    grossMinor,
    refundRate,
    funnel: [
      { label: "Discovery views", pct: views },
      { label: "Event page visits", pct: pageVisits },
      { label: "Holds started", pct: held },
      { label: "Paid orders", pct: paid },
    ],
    allocation: [
      { label: "Direct (TicketHive)", pct: direct, note: "Primary on-sale channel" },
      { label: "Reseller allocation", pct: reseller, note: "Capped inventory with per-allocation limits" },
    ],
    feePct: 5 + (hash % 3),
  };
}

/* ------------------------------------------------------------------ */
/* chart atoms                                                         */
/* ------------------------------------------------------------------ */

/** Watermark band for chart panels — unmissable, decorative. */
function Watermark() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <span className="rotate-[-18deg] font-outfit text-3xl font-bold uppercase tracking-[0.3em] text-th-gold/15">
        Illustrative
      </span>
    </span>
  );
}

/** Deterministic attendance curve as a hand-built static SVG area chart. */
function AttendanceCurve({ m }: { m: IllustrativeMetrics }) {
  const N = 14;
  const W = 240;
  const H = 84;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const wave = 0.5 - 0.5 * Math.cos(Math.PI * t); // smooth ramp
    const noise = (((m.hash >> i) % 7) - 3) / 55; // ±3 units of jitter
    const v = Math.max(0.02, Math.min(1, wave * 0.92 + noise + 0.06));
    pts.push({ x: 4 + t * (W - 8), y: H - 6 - v * (H - 16) });
  }
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${(W - 4).toFixed(1)} ${(H - 6).toFixed(1)} L4 ${(H - 6).toFixed(1)} Z`;

  return (
    <div className="relative">
      <Watermark />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label="Illustrative attendance curve — fictional cumulative ticket sales over the on-sale window; not real data."
      >
        <defs>
          <linearGradient id="demo-att-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className="[stop-color:var(--th-gold)]" stopOpacity="0.35" />
            <stop offset="100%" className="[stop-color:var(--th-gold)]" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        {/* baseline + target gridlines */}
        <line x1="4" y1={H - 6} x2={W - 4} y2={H - 6} className="stroke-th-line" strokeWidth="1" />
        <line x1="4" y1={H - 6 - (H - 16) * 0.5} x2={W - 4} y2={H - 6 - (H - 16) * 0.5} className="stroke-th-line" strokeWidth="0.5" strokeDasharray="3 4" />
        <path d={area} fill="url(#demo-att-fill)" />
        <path d={line} fill="none" className="stroke-th-gold" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="3" className="fill-th-gold" />
      </svg>
      <div className="mt-1 flex justify-between font-mono text-[9px] uppercase tracking-[0.12em] text-th-faint">
        <span>On-sale day 1</span>
        <span>On-sale day {N}</span>
      </div>
    </div>
  );
}

function FunnelBar({ label, pct }: { label: string; pct: number }) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-th-muted">{label}</span>
        <span className="font-mono tabular-nums text-th-ink">{pct}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-th-sunken" role="presentation">
        <div className="h-full rounded-full bg-th-gold/70" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* the promoter example                                                */
/* ------------------------------------------------------------------ */

export function DemoPromoterPreview({ detail }: { detail: DemoCandidateDetail }) {
  const m = illustrativeMetrics(detail);
  const event = detail.event;
  const edition = detail.edition;
  const org = detail.organization;
  const venue = detail.venue;
  const city = edition?.city ?? event?.city ?? venue?.city ?? null;
  const country = edition?.country ?? event?.country ?? org?.country ?? null;

  const feeMinor = Math.round((m.grossMinor * m.feePct) / 100);
  const payoutMinor = m.grossMinor - feeMinor;

  return (
    <div className="space-y-4">
      {/* framing banner — the whole surface is an example */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-th-gold/40 bg-th-gold/10 p-3.5"
      >
        <p className="min-w-0 text-sm text-th-ink">
          <span className="font-semibold text-th-gold">Example promoter view.</span>{" "}
          This dashboard is an illustrative presentation of the reporting TicketHive would
          power after authorization — every figure below is fictional, deterministic demo
          data. No sales, inventory or settlement exists for this research record.
        </p>
      </div>

      {/* stat row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Gross sales", value: fmtMinorUnits(m.grossMinor, m.currency, m.exponent), hint: "Fictional total" },
          { label: "Tickets sold", value: m.ticketsSold.toLocaleString("en-US"), hint: "Fictional count" },
          { label: "Avg ticket", value: fmtMinorUnits(m.avgTicketMinor, m.currency, m.exponent), hint: "Fictional average" },
          { label: "Refund rate", value: `${m.refundRate}%`, hint: "Fictional rate" },
        ].map((s) => (
          <Card key={s.label} className="border-th-line bg-th-surface">
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-th-faint">{s.label}</p>
                <IllustrativeBadge />
              </div>
              <p className="mt-1.5 font-mono text-xl tabular-nums text-th-ink">{s.value}</p>
              <p className="mt-0.5 text-[11px] text-th-faint">{s.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* attendance curve */}
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-outfit text-base font-semibold text-th-ink">Attendance</h3>
                <p className="text-xs text-th-faint">Cumulative sales over the on-sale window</p>
              </div>
              <IllustrativeBadge label="Mock chart" />
            </div>
            <AttendanceCurve m={m} />
            <p className="mt-2 text-[11px] leading-relaxed text-th-faint">
              {fmtMinorUnits(m.grossMinor, m.currency, m.exponent)} gross from {m.ticketsSold.toLocaleString("en-US")} fictional
              admissions — repeatable illustration, not telemetry.
            </p>
          </CardContent>
        </Card>

        {/* sales funnel */}
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-outfit text-base font-semibold text-th-ink">Sales funnel</h3>
                <p className="text-xs text-th-faint">Conversion by stage, as a share of views</p>
              </div>
              <IllustrativeBadge label="Mock funnel" />
            </div>
            <div className="relative space-y-3">
              <Watermark />
              {m.funnel.map((f) => (
                <FunnelBar key={f.label} label={f.label} pct={f.pct} />
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-th-faint">
              On a real event these stages are engine-computed (views, page opens, holds,
              paid orders). Here they are deterministic fiction.
            </p>
          </CardContent>
        </Card>

        {/* inventory allocation illustration */}
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-outfit text-base font-semibold text-th-ink">Inventory allocation</h3>
                <p className="text-xs text-th-faint">Direct vs reseller split illustration</p>
              </div>
              <IllustrativeBadge label="Mock split" />
            </div>
            <div className="flex h-6 overflow-hidden rounded-lg border border-th-line" role="presentation">
              {m.allocation.map((a, i) => (
                <div
                  key={a.label}
                  className={i === 0 ? "bg-th-gold/70" : "bg-th-ok/50"}
                  style={{ width: `${a.pct}%` }}
                  title={`${a.label}: ${a.pct}%`}
                />
              ))}
            </div>
            <ul className="mt-2.5 space-y-1.5">
              {m.allocation.map((a, i) => (
                <li key={a.label} className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="flex items-center gap-2 text-th-muted">
                    <span
                      aria-hidden
                      className={`inline-block h-2.5 w-2.5 rounded-sm ${i === 0 ? "bg-th-gold/70" : "bg-th-ok/50"}`}
                    />
                    {a.label}
                    <span className="hidden text-[10px] text-th-faint sm:inline">{a.note}</span>
                  </span>
                  <span className="font-mono tabular-nums text-th-ink">{a.pct}%</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] leading-relaxed text-th-faint">
              TicketHive enforces per-allocation caps and conserves inventory server-side;
              this split is an illustration of that capability, not a real allocation.
            </p>
          </CardContent>
        </Card>

        {/* settlement illustration */}
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-outfit text-base font-semibold text-th-ink">Settlement</h3>
                <p className="text-xs text-th-faint">Post-event payout illustration</p>
              </div>
              <IllustrativeBadge label="Mock figures" />
            </div>
            <div className="relative divide-y divide-th-line rounded-xl border border-dashed border-th-line">
              <Watermark />
              {[
                { label: "Gross (illustrative)", value: fmtMinorUnits(m.grossMinor, m.currency, m.exponent) },
                { label: `TicketHive fee — ${m.feePct}% (illustrative rate)`, value: `− ${fmtMinorUnits(feeMinor, m.currency, m.exponent)}` },
                { label: "Promoter payout (illustrative)", value: fmtMinorUnits(payoutMinor, m.currency, m.exponent), strong: true },
              ].map((row) => (
                <div
                  key={row.label}
                  className={`flex items-baseline justify-between gap-3 bg-th-surface/60 px-3.5 py-2.5 text-sm ${
                    row.strong ? "font-semibold text-th-ink" : "text-th-muted"
                  }`}
                >
                  <span className="min-w-0">{row.label}</span>
                  <span className={`shrink-0 tabular-nums ${row.strong ? "font-outfit text-lg" : "font-mono text-[13px]"}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-th-faint">
              Real settlement follows the commercial terms of an authorized agreement — none
              exist for this record, so every figure above is labelled fiction.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* context footer */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-th-line bg-th-sunken/50 p-3.5 text-xs text-th-muted">
        <Pill tone="gold">Illustrative</Pill>
        <span>
          Example console for {detail.candidate_title}
          {venue?.name ? ` · ${venue.name}` : ""}
          {city || country ? ` · ${demoPlaceLine(city, country)}` : ""} · {sectorLabel(event?.sector)} —
          {org ? ` ${org.name} (${prettifyEnum(org.org_type)})` : " no linked organizer"}.
        </span>
      </div>
    </div>
  );
}
