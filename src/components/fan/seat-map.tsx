"use client";

/**
 * SeatMap — v2.7 (floor row 8, schema v2.7): the interactive seat-level
 * selection surface of the fan journey. A custom SVG renderer over the
 * engine's structured JSON map data (GET /api/events/:slug/seats): sections
 * (price tier each), rows, per-seat live status. The parent owns the
 * selection state (one price tier per order, per_order_limit cap) — this
 * component renders and toggles.
 *
 * Accessibility: every seat is a focusable group with an aria-label; FREE
 * seats toggle on click and Enter/Space; the legend is a shared definition
 * list. Theme-aware through the --th-* tokens (Light/Dark both hold).
 */

import { useState } from "react";
import { Armchair, Loader2, RefreshCcw, ZoomIn, ZoomOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fmtMinor, type SeatMapResponse } from "@/lib/engine";

const PITCH = 30; // px between seat centers
const R = 11; // seat circle radius
const ROW_H = 34;
const LABEL_X = 34; // row label column width

function SeatDot({
  id,
  num,
  status,
  selected,
  rowLabel,
  sectionName,
  onToggle,
}: {
  id: string;
  num: number;
  status: "FREE" | "HELD" | "SOLD";
  selected: boolean;
  rowLabel: string;
  sectionName: string;
  onToggle: (id: string) => void;
}) {
  const clickable = status === "FREE";
  const fill =
    selected
      ? "var(--th-gold-fill)"
      : status === "FREE"
        ? "transparent"
        : status === "HELD"
          ? "var(--th-warn-fill)"
          : "var(--th-line)";
  const stroke =
    selected
      ? "var(--th-gold-fill)"
      : status === "FREE"
        ? "var(--th-line)"
        : status === "HELD"
          ? "var(--th-warn)"
          : "var(--th-faint)";
  return (
    <g
      role={clickable ? "button" : "img"}
      tabIndex={clickable ? 0 : -1}
      aria-label={`${sectionName} — Row ${rowLabel} Seat ${num} — ${selected ? "selected" : status === "FREE" ? "available" : status === "HELD" ? "held by another fan" : "sold"}`}
      aria-pressed={clickable ? selected : undefined}
      onClick={clickable ? () => onToggle(id) : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onToggle(id);
              }
            }
          : undefined
      }
      style={{ cursor: clickable ? "pointer" : "not-allowed" }}
    >
      {/* generous invisible hit circle — finger-friendly on the pitch grid */}
      <circle r={Math.max(R + 3, 14)} fill="transparent" />
      <circle
        r={R}
        fill={fill}
        stroke={stroke}
        strokeWidth={selected ? 2.5 : 1.5}
        opacity={status === "SOLD" ? 0.55 : 1}
      />
      {status === "SOLD" && (
        <line x1={-R + 3} y1={-R + 3} x2={R - 3} y2={R - 3} stroke="var(--th-faint)" strokeWidth={1.5} />
      )}
    </g>
  );
}

export function SeatMap({
  map,
  currency,
  selectedIds,
  onToggleSeat,
  onRefresh,
  refreshBusy,
}: {
  map: SeatMapResponse;
  currency: string;
  selectedIds: string[];
  onToggleSeat: (seatId: string) => void;
  onRefresh: () => void;
  refreshBusy?: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  const selected = new Set(selectedIds);

  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-4">
      {/* header: house summary + refresh (races happen — the honest re-pick) */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <p className="font-outfit text-base font-semibold text-th-ink flex items-center gap-2">
            <Armchair className="h-4 w-4 text-th-gold" aria-hidden /> Pick your seats
          </p>
          <p className="text-xs text-th-faint mt-0.5">
            {map.summary.free} available · {map.summary.held} held by other fans · {map.summary.sold} sold — live
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 border-th-line text-th-soft hover:text-th-ink"
            aria-label="Zoom out"
            onClick={() => setZoom(Math.max(0.7, Math.round((zoom - 0.15) * 100) / 100))}
          >
            <ZoomOut className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 border-th-line text-th-soft hover:text-th-ink"
            aria-label="Zoom in"
            onClick={() => setZoom(Math.min(1.4, Math.round((zoom + 0.15) * 100) / 100))}
          >
            <ZoomIn className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            variant="outline"
            className="h-8 border-th-line text-th-soft hover:text-th-ink px-3 text-xs"
            onClick={onRefresh}
            disabled={refreshBusy}
          >
            {refreshBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCcw className="h-3.5 w-3.5 mr-1" aria-hidden />}
            Refresh
          </Button>
        </div>
      </div>

      {/* legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mb-4 text-[11px] text-th-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-full border-[1.5px] border-th-line" aria-hidden /> Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-full border-[1.5px] border-th-warn bg-th-warn-fill" aria-hidden /> Held (other fans)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-full bg-th-line" aria-hidden /> Sold
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-full bg-th-gold-fill" aria-hidden /> Your pick
        </span>
      </div>

      {/* sections — the stage sits behind the priciest block */}
      <div className="space-y-4">
        {map.sections.map((section, sIdx) => {
          const maxSeats = Math.max(...section.rows.map((r) => r.seats.length), 1);
          const width = LABEL_X + maxSeats * PITCH + 10;
          const height = section.rows.length * ROW_H + 18;
          return (
            <div key={section.tier_id} className="rounded-lg border border-th-line bg-th-bg">
              {sIdx === 0 && (
                <div className="mx-auto mt-3 w-2/3 rounded-md border border-th-gold-fill/50 bg-th-gold-fill/10 py-1 text-center text-[10px] font-semibold uppercase tracking-[0.3em] text-th-gold" aria-hidden>
                  stage
                </div>
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3.5 pt-3 pb-1">
                <p className="text-sm font-semibold text-th-ink">
                  {section.name}
                  <span className="ml-2 text-[11px] font-normal text-th-faint">{section.tier_name}</span>
                </p>
                <p className="text-xs text-th-muted tabular-nums">
                  {section.remaining > 0 ? (
                    <>
                      <span className="font-semibold text-th-ink">{fmtMinor(section.price_minor, currency)}</span>
                      <span className="text-th-faint"> · {section.remaining} free · max {section.per_order_limit}/order</span>
                    </>
                  ) : (
                    <span className="text-th-faint">Sold out</span>
                  )}
                </p>
              </div>
              <div className="overflow-x-auto px-2 pb-3" role="group" aria-label={`${section.name} seat map`}>
                <div style={{ transform: `scale(${zoom})`, transformOrigin: "top left", width: width * zoom }}>
                  <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="presentation">
                    {section.rows.map((row, rIdx) => (
                      <g key={row.label} transform={`translate(0, ${12 + rIdx * ROW_H})`}>
                        <text x={10} y={R + 4} fontSize={11} fill="var(--th-faint)" textAnchor="middle" aria-hidden>
                          {row.label}
                        </text>
                        {row.seats.map((seat, sIdx2) => (
                          <g key={seat.id} transform={`translate(${LABEL_X + (sIdx2 + 0.5) * PITCH}, ${R + 1})`}>
                            <SeatDot
                              id={seat.id}
                              num={seat.num}
                              status={seat.status}
                              selected={selected.has(seat.id)}
                              rowLabel={row.label}
                              sectionName={section.name}
                              onToggle={onToggleSeat}
                            />
                          </g>
                        ))}
                      </g>
                    ))}
                  </svg>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-th-faint flex items-start gap-1.5">
        <Armchair className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
        Seats are claimed at the server-authoritative hold — if another fan takes your pick first, you&apos;ll get an honest
        re-pick, never a double-sold seat. One price tier per order.
      </p>
    </div>
  );
}
