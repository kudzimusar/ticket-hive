"use client";

/**
 * SeatMap — v2.8 (R6 depth, E11): the interactive seat-level selection surface
 * of the fan journey. A custom SVG renderer over the engine's structured JSON
 * map data (GET /api/events/:slug/seats): sections (price tier each), rows,
 * per-seat live status. The parent owns the selection state (one price tier
 * per order, per_order_limit cap) — this component renders and toggles.
 *
 * E11 depth on top of the v2.7 pick surface:
 * - zoom controls (+/-) on the rendered rows;
 * - section selection: click a section (header or legend chip) to filter the
 *   map to that section's seats — others dim and stop taking picks until the
 *   filter is cleared;
 * - price-tier legend with per-tier remaining counts and the all-in-from
 *   price (parent-fetched qty-1 quote per tier; honest fallback to the ticket
 *   price line when the preview has not landed yet).
 *
 * Accessibility: every seat is a focusable group with an aria-label; FREE
 * seats toggle on click and Enter/Space; the legend is a shared definition
 * list. Theme-aware through the --th-* tokens (Light/Dark both hold).
 */

import { useState } from "react";
import { Armchair, Loader2, RefreshCcw, X, ZoomIn, ZoomOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fmtMinor, fmtMinorRetail, type SeatMapResponse } from "@/lib/engine";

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
  tierAllIn,
}: {
  map: SeatMapResponse;
  currency: string;
  selectedIds: string[];
  onToggleSeat: (seatId: string) => void;
  onRefresh: () => void;
  refreshBusy?: boolean;
  /** E13 (all-in framing): per-tier qty-1 all-in totals from the pricing
   * preview — the legend and section headers say "all-in from X" when the
   * parent has it; the honest fallback is the ticket-price line. */
  tierAllIn?: Record<string, number | null | undefined>;
}) {
  const [zoom, setZoom] = useState(1);
  // E11 section selection: null = whole house; a tier_id = that section only
  const [activeTier, setActiveTier] = useState<string | null>(null);
  const selected = new Set(selectedIds);
  const toggleSection = (tierId: string) => {
    setActiveTier((cur) => (cur === tierId ? null : tierId));
  };

  return (
    <div className="rounded-xl border border-th-line bg-th-surface p-4">
      {/* header: house summary + zoom + refresh (races happen — the honest re-pick) */}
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

      {/* E11: price-tier legend — every tier as a selectable chip with its
          remaining count; click = filter the map to that section's seats */}
      <div className="mb-3" role="group" aria-label="Price tiers — select a section to focus its seats">
        <div className="flex flex-wrap gap-2">
          {map.sections.map((section) => {
            const active = activeTier === section.tier_id;
            const allIn = tierAllIn?.[section.tier_id];
            return (
              <button
                key={section.tier_id}
                type="button"
                onClick={() => toggleSection(section.tier_id)}
                aria-pressed={active}
                className={`min-h-11 rounded-lg border px-3 py-1.5 text-left transition-colors ${
                  active
                    ? "border-th-gold-fill bg-th-gold-fill/10"
                    : "border-th-line bg-th-bg hover:border-th-gold-fill/50"
                }`}
              >
                <span className="block text-xs font-semibold text-th-ink">{section.name}</span>
                <span className="block text-[11px] text-th-faint mt-0.5">
                  {section.remaining > 0 ? (
                    <>
                      <span className="text-th-muted tabular-nums">{section.remaining} free</span>
                      {allIn != null ? (
                        <> · <span className="text-th-soft">all-in from {fmtMinorRetail(allIn, currency)}</span></>
                      ) : (
                        <> · <span className="text-th-soft">{fmtMinor(section.price_minor, currency)} ticket price</span></>
                      )}
                    </>
                  ) : (
                    <span className="text-th-warn">sold out</span>
                  )}
                </span>
              </button>
            );
          })}
          {activeTier && (
            <button
              type="button"
              onClick={() => setActiveTier(null)}
              className="min-h-11 rounded-lg border border-th-line bg-th-surface px-3 text-xs text-th-soft hover:text-th-ink inline-flex items-center gap-1"
              aria-label="Clear section filter — show all sections"
            >
              <X className="h-3.5 w-3.5" aria-hidden /> Show all sections
            </button>
          )}
        </div>
      </div>

      {/* seat status legend */}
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

      {/* sections — the stage sits behind the priciest block; a section filter
          dims the rest and pauses their picks until cleared (E11) */}
      <div className="space-y-4">
        {map.sections.map((section, sIdx) => {
          const maxSeats = Math.max(...section.rows.map((r) => r.seats.length), 1);
          const width = LABEL_X + maxSeats * PITCH + 10;
          const height = section.rows.length * ROW_H + 18;
          const focused = activeTier === section.tier_id;
          const dimmed = activeTier !== null && !focused;
          const allIn = tierAllIn?.[section.tier_id];
          return (
            <div
              key={section.tier_id}
              className={`rounded-lg border bg-th-bg transition-opacity ${
                focused ? "border-th-gold-fill" : "border-th-line"
              } ${dimmed ? "opacity-40" : "opacity-100"}`}
            >
              {sIdx === 0 && (
                <div className="mx-auto mt-3 w-2/3 rounded-md border border-th-gold-fill/50 bg-th-gold-fill/10 py-1 text-center text-[10px] font-semibold uppercase tracking-[0.3em] text-th-gold" aria-hidden>
                  stage
                </div>
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3.5 pt-3 pb-1">
                <button
                  type="button"
                  onClick={() => toggleSection(section.tier_id)}
                  aria-pressed={focused}
                  aria-label={`${focused ? "Clear" : "Show"} only ${section.name} seats`}
                  className="min-h-11 -my-2 flex items-center text-left"
                >
                  <span>
                    <span className="text-sm font-semibold text-th-ink">
                      {section.name}
                      <span className="ml-2 text-[11px] font-normal text-th-faint">{section.tier_name}</span>
                    </span>
                    <span className="block text-[11px] text-th-faint">
                      {dimmed ? "Filtered out — clear the filter to pick here" : focused ? "Focused — tap to show the whole house" : "Tap to focus this section"}
                    </span>
                  </span>
                </button>
                <div className="text-right">
                  {allIn != null && (
                    <p className="text-xs text-th-muted">
                      <span className="font-semibold text-th-ink tabular-nums">{fmtMinorRetail(allIn, currency)}</span>
                      <span className="text-th-faint"> all-in from</span>
                    </p>
                  )}
                  <p className="text-xs text-th-muted tabular-nums">
                    {section.remaining > 0 ? (
                      <>
                        <span className={allIn == null ? "font-semibold text-th-ink" : ""}>{fmtMinor(section.price_minor, currency)}</span>
                        <span className="text-th-faint">{allIn == null ? "" : " ticket price"} · {section.remaining} free · max {section.per_order_limit}/order</span>
                      </>
                    ) : (
                      <span className="text-th-faint">Sold out</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto px-2 pb-3" role="group" aria-label={`${section.name} seat map`}>
                <div
                  style={{ transform: `scale(${zoom})`, transformOrigin: "top left", width: width * zoom }}
                  className={dimmed ? "pointer-events-none" : undefined}
                  aria-hidden={dimmed || undefined}
                >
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
