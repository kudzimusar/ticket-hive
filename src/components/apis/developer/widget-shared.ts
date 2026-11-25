/**
 * Shared types/helpers for the developer-view widgets (R8). All three
 * widgets render from ONE fetch of GET /api/events (public) — the same data
 * any embedder's iframe pulls through the app origin.
 */
import type { NavigateFn } from "@/lib/views";
import type { EventSummary } from "@/lib/engine";

export interface WidgetProps {
  events: EventSummary[];
  loading: boolean;
  /** widget-only render mode (the ?view=developer&widget=… embed target) */
  standalone: boolean;
  /** absent in standalone mode — links open a new tab instead */
  navigate?: NavigateFn;
}

/** Events sorted by start time, upcoming first (real starts_at values). */
export function upcomingEvents(events: EventSummary[], from = Date.now()): EventSummary[] {
  const future = events.filter((e) => new Date(e.starts_at).getTime() > from);
  const pool = future.length > 0 ? future : events;
  return [...pool].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export function dayKey(iso: string): string {
  return iso.slice(0, 10); // yyyy-mm-dd (starts_at is ISO with offset)
}

export function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function fmtClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** Open an event: in-app navigation, or a new tab when embedded. */
export function openEvent(standalone: boolean, navigate: NavigateFn | undefined, slug: string) {
  if (!standalone && navigate) navigate("event", { id: slug });
  else if (typeof window !== "undefined") window.open(`/?event=${encodeURIComponent(slug)}`, "_blank", "noopener");
}
