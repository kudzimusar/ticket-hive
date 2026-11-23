"use client"

import { useId } from "react"
import { cn } from "@/lib/utils"

/**
 * TicketHive logo system — production SVG marks.
 *
 * The Golden Comb: a pointy-top hexagon shaped as an admission ticket
 * (perforated notches left & right), with three honeycomb cells cut out.
 * Fill-rule evenodd keeps the cells transparent on any background.
 */

const GOLD_START = "#F6C453"
const GOLD_END = "#E8821E"
const HIVE_BLACK = "#221A12"
const IVORY = "#FAF5EC"

const COMB_PATH =
  "M32 4 L56.25 18 L56.25 26.5 A5.5 5.5 0 0 0 56.25 37.5 L56.25 46 L32 60 " +
  "L7.75 46 L7.75 37.5 A5.5 5.5 0 0 0 7.75 26.5 L7.75 18 Z " +
  // three honeycomb cells (cut out via evenodd)
  "M25.5 20 L31.13 23.25 L31.13 29.75 L25.5 33 L19.87 29.75 L19.87 23.25 Z " +
  "M38.5 20 L44.13 23.25 L44.13 29.75 L38.5 33 L32.87 29.75 L32.87 23.25 Z " +
  "M32 31 L37.63 34.25 L37.63 40.75 L32 44 L26.37 40.75 L26.37 34.25 Z"

export function HiveMark({
  className,
  tone = "gold",
}: {
  className?: string
  /** gold = gradient mark · black = solid Hive Black · ivory = solid ivory (for dark bg mono) */
  tone?: "gold" | "black" | "ivory"
}) {
  const id = useId()
  const solid = tone === "black" ? HIVE_BLACK : tone === "ivory" ? IVORY : undefined
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label="TicketHive mark — the Golden Comb"
      className={className}
    >
      {tone === "gold" ? (
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={GOLD_START} />
            <stop offset="1" stopColor={GOLD_END} />
          </linearGradient>
        </defs>
      ) : null}
      <path
        d={COMB_PATH}
        fill={tone === "gold" ? `url(#${id}-g)` : solid}
        fillRule="evenodd"
        stroke={tone === "gold" ? `url(#${id}-g)` : solid}
        strokeWidth={3.5}
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function TicketHiveLogo({
  className,
  variant = "auto",
  stacked = false,
}: {
  className?: string
  /** auto = theme-aware wordmark (th-ink) · dark = ivory wordmark · light = Hive Black wordmark */
  variant?: "auto" | "dark" | "light"
  stacked?: boolean
}) {
  const wordColor =
    variant === "dark" ? "text-[#FAF5EC]" : variant === "light" ? "text-[#221A12]" : "text-th-ink"
  if (stacked) {
    return (
      <span className={cn("inline-flex flex-col items-center gap-2", className)}>
        <HiveMark className="size-12" />
        <Wordmark className={cn("text-2xl leading-none", wordColor)} />
      </span>
    )
  }
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <HiveMark className="size-9" />
      <Wordmark className={cn("text-xl leading-none", wordColor)} />
    </span>
  )
}

function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn("font-display tracking-tight whitespace-nowrap", className)}
      aria-label="TicketHive"
    >
      <span className="font-medium">Ticket</span>
      <span className="font-extrabold">Hive</span>
    </span>
  )
}
