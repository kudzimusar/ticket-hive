"use client";

/**
 * Demo QR illustration — a decorative, MOCK admission-pass pattern
 * (Agent G, Task 3-a). The pattern is a static SVG derived from a stable
 * hash of the candidate id: it is NOT a scannable code, it encodes
 * nothing, and no pass/admission API is ever involved. Pure illustration
 * of what a TicketHive pass surface would look like in a real sale.
 */

import { useMemo } from "react";
import { QrCode } from "lucide-react";

import { stableHash } from "@/components/catalogue/demo-studio/demo-kit";

const GRID = 25; // module count per side
const FINDER = 7; // finder-pattern size (modules)

function isFinderZone(x: number, y: number): boolean {
  const inBox = (x0: number, y0: number) =>
    x >= x0 && x < x0 + FINDER && y >= y0 && y < y0 + FINDER;
  return inBox(0, 0) || inBox(GRID - FINDER, 0) || inBox(0, GRID - FINDER);
}

/** Deterministic module map — same candidate id, same pattern, SSR-safe. */
function buildModules(seed: string): boolean[][] {
  let state = stableHash(`qr:${seed}`) || 1;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state & 1) === 1;
  };
  const modules: boolean[][] = [];
  for (let y = 0; y < GRID; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < GRID; x++) {
      row.push(isFinderZone(x, y) ? false : next());
    }
    modules.push(row);
  }
  return modules;
}

/** The three finder patterns (corner registers) as SVG rects. */
function finderRects(): { x: number; y: number; w: number; h: number; ring: boolean }[] {
  const rects: { x: number; y: number; w: number; h: number; ring: boolean }[] = [];
  const corners: [number, number][] = [
    [0, 0],
    [GRID - FINDER, 0],
    [0, GRID - FINDER],
  ];
  for (const [cx, cy] of corners) {
    // outer ring (dark border, 1 module thick)
    rects.push({ x: cx, y: cy, w: FINDER, h: 1, ring: true });
    rects.push({ x: cx, y: cy + FINDER - 1, w: FINDER, h: 1, ring: true });
    rects.push({ x: cx, y: cy + 1, w: 1, h: FINDER - 2, ring: true });
    rects.push({ x: cx + FINDER - 1, y: cy + 1, w: 1, h: FINDER - 2, ring: true });
    // center 3x3 block
    rects.push({ x: cx + 2, y: cy + 2, w: 3, h: 3, ring: true });
  }
  return rects;
}

export interface DemoQrIllustrationProps {
  /** Candidate external id — seeds the deterministic decorative pattern. */
  seed: string;
  /** Optional pass label line (defaults to the demo pass caption). */
  caption?: string;
}

export function DemoQrIllustration({ seed, caption }: DemoQrIllustrationProps) {
  const modules = useMemo(() => buildModules(seed), [seed]);
  const finders = useMemo(() => finderRects(), []);

  return (
    <figure className="rounded-xl border border-dashed border-th-line bg-th-bg p-3.5">
      <div className="flex items-start gap-3.5">
        <div
          aria-hidden="true"
          className="shrink-0 rounded-lg border border-th-line bg-white p-1.5"
        >
          <svg
            viewBox={`-1 -1 ${GRID + 2} ${GRID + 2}`}
            width="92"
            height="92"
            role="presentation"
            focusable="false"
          >
            {modules.map((row, y) =>
              row.map((on, x) =>
                on ? (
                  <rect
                    key={`${x}-${y}`}
                    x={x}
                    y={y}
                    width={1}
                    height={1}
                    className="fill-th-ink"
                  />
                ) : null,
              ),
            )}
            {finders.map((r, i) => (
              <rect
                key={`f-${i}`}
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                className="fill-th-ink"
              />
            ))}
          </svg>
        </div>
        <figcaption className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-th-ink">
            <QrCode className="h-3.5 w-3.5 text-th-gold" aria-hidden />
            Admission illustration (mock)
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-th-faint">
            {caption ??
              "A real TicketHive pass would carry a server-issued, single-use code. This decorative pattern encodes nothing — no pass, order or admission API is involved."}
          </p>
        </figcaption>
      </div>
    </figure>
  );
}
