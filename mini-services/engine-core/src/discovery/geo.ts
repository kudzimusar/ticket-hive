/**
 * TicketHive engine-core — geographic event-map data contract.
 * TH-DISCOVERY-RELEVANCE-MAP-01-R3 §7 (Issue #7, directive 2026-11-29).
 *
 * Complete map/list accounting with ZERO silent omissions:
 *  - a marker may sit at the VERIFIED venue location (geo_precision VENUE);
 *  - when only the verified city is known, a DISTINCTLY LABELLED approximate
 *    city marker is emitted (geo_precision APPROX_CITY) — never a fabricated
 *    precise pin (issue #7: "do not invent venue coordinates");
 *  - when neither is available the event stays in a counted
 *    "Location not confirmed" list — still discoverable, never dropped;
 *  - multiple events at one location cluster WITHOUT losing individual
 *    event access (expandable cluster members);
 *  - map and list totals RECONCILE EXACTLY across active filters (T10):
 *      listTotal == pinEvents + unlocated
 *      pinEvents == venuePins + approxCityPins (event counts)
 *
 * Modes: UPCOMING (default) · FINISHED (red markers, historical) · ALL
 * (optional, visually distinct layers with separate counts).
 *
 * The provider seam (TH_MAP_PROVIDER, provider-mode.ts) stays untouched:
 * this module produces the DATA contract; the client renders it on the
 * open-source-first stack (MapLibre seam) or the built-in offline fallback
 * — no paid geocoding service is called, and no coordinates are minted
 * here (geocoding is a verified-venue-only, separately authorized act).
 */

import { classifyLifecycle, type LifecycleResult, type PublicLifecycle } from "./lifecycle";

export type GeoPrecision = "VENUE" | "APPROX_CITY" | "UNKNOWN";
export type MapMode = "UPCOMING" | "FINISHED" | "ALL";

export interface GeoEventInput {
  id: string;
  slug: string;
  title: string;
  city: string | null;
  country: string | null;
  venue: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geo_precision?: GeoPrecision | null;
  starts_at: string | null;
  ends_at?: string | null;
  status?: string | null;
  timezone_iana?: string | null;
  category?: string | null;
  organizer?: string | null;
  admission_kind?: string | null;
  fromPriceMinor?: number | null;
  currency?: string | null;
  undated?: boolean;
  completion_verified?: boolean;
}

export interface MapEventCard {
  id: string;
  slug: string;
  title: string;
  venue: string | null;
  city: string | null;
  country: string | null;
  starts_at: string | null;
  lifecycle: PublicLifecycle;
  category: string | null;
  organizer: string | null;
  admission_kind: string | null;
  from_price_minor: number | null;
  currency: string | null;
}

export interface MapMarker {
  /** stable marker key: "ven:<lat>,<lon>" | "city:<country>/<city>" */
  key: string;
  kind: "VENUE" | "APPROX_CITY";
  latitude: number;
  longitude: number;
  label: string;
  city: string | null;
  country: string | null;
  events: MapEventCard[];
}

export interface UnlocatedEntry {
  event: MapEventCard;
  reason: "NO_LOCATION_RECORDED";
}

export interface MapLayerCounts {
  mode: MapMode;
  listTotal: number;
  pinEvents: number;
  venuePinEvents: number;
  approxCityPinEvents: number;
  unlocated: number;
  markers: number;
  clusters: number;
  /** parity invariants (asserted by tests + the API contract) */
  parity: {
    listEqualsPinPlusUnlocated: boolean;
    pinEqualsVenuePlusApprox: boolean;
  };
}

export interface MapPayload {
  mode: MapMode;
  markers: MapMarker[];
  unlocated: UnlocatedEntry[];
  counts: MapLayerCounts;
  /** every event in list form (the synchronized results list source) */
  list: MapEventCard[];
  /** lifecycle breakdown for the ALL mode's distinct layers */
  layers: { upcoming: number; happening_now: number; finished: number; cancelled: number; date_not_announced: number; sold_out: number };
}

/** Approximate city reference points — deliberately coarse (city centroid
 * class), used ONLY when the venue point is unverified. Sourced from public
 * map reference data; a paid geocoder is never called. Extended additively;
 * unknown cities fall through to the unlocated list (honest, counted). */
export const APPROX_CITY_POINTS: Record<string, { lat: number; lon: number }> = {
  "harare": { lat: -17.8252, lon: 31.0335 },
  "bulawayo": { lat: -20.15, lon: 28.5833 },
  "masvingo": { lat: -20.0744, lon: 30.8328 },
  "mutare": { lat: -18.9707, lon: 32.6709 },
  "gweru": { lat: -19.45, lon: 29.8167 },
  "kwekwe": { lat: -18.9281, lon: 29.8149 },
  "kadoma": { lat: -18.3277, lon: 29.9164 },
  "victoria falls": { lat: -17.9316, lon: 25.8258 },
  "kariba": { lat: -16.5167, lon: 28.8 },
  "chinhoyi": { lat: -17.3667, lon: 30.2 },
  "marondera": { lat: -18.1853, lon: 31.5519 },
  "chipinge": { lat: -20.1883, lon: 32.6236 },
  "johannesburg": { lat: -26.2041, lon: 28.0473 },
  "cape town": { lat: -33.9249, lon: 18.4241 },
  "durban": { lat: -29.8587, lon: 31.0218 },
  "pretoria": { lat: -25.7479, lon: 28.2293 },
  "london": { lat: 51.5074, lon: -0.1278 },
  "birmingham": { lat: 52.4862, lon: -1.8904 },
  "manchester": { lat: 53.4808, lon: -2.2426 },
  "perth": { lat: -31.9505, lon: 115.8605 },
  "sydney": { lat: -33.8688, lon: 151.2093 },
  "melbourne": { lat: -37.8136, lon: 144.9631 },
  "dubai": { lat: 25.2048, lon: 55.2708 },
  "new york": { lat: 40.7128, lon: -74.006 },
  "toronto": { lat: 43.6532, lon: -79.3832 },
  "dallas": { lat: 32.7767, lon: -96.797 },
  "berlin": { lat: 52.52, lon: 13.405 },
};

export function approxCityPoint(city: string | null): { lat: number; lon: number } | null {
  if (!city) return null;
  const key = city.trim().toLowerCase().split("/")[0].trim(); // "Harare / Bulawayo" → primary city
  if (APPROX_CITY_POINTS[key]) return APPROX_CITY_POINTS[key];
  // composite cities ("Harare / Chitungwiza"): try each segment
  for (const seg of city.split(/[\/,]/)) {
    const k = seg.trim().toLowerCase();
    if (APPROX_CITY_POINTS[k]) return APPROX_CITY_POINTS[k];
  }
  return null;
}

function toCard(ev: GeoEventInput, lc: PublicLifecycle): MapEventCard {
  return {
    id: ev.id,
    slug: ev.slug,
    title: ev.title,
    venue: ev.venue ?? null,
    city: ev.city ?? null,
    country: ev.country ?? null,
    starts_at: ev.starts_at ?? null,
    lifecycle: lc,
    category: ev.category ?? null,
    organizer: ev.organizer ?? null,
    admission_kind: ev.admission_kind ?? null,
    from_price_minor: ev.fromPriceMinor ?? null,
    currency: ev.currency ?? null,
  };
}

/**
 * The ONE map/list assembly. PURE: (events, mode, now) → payload with exact
 * parity counts. Filters are applied by the caller BEFORE this call; the
 * returned counts always describe the passed-in (filtered) set, so map and
 * list reconcile under every active filter combination (T10).
 */
export function buildMapPayload(events: GeoEventInput[], mode: MapMode, nowMs: number): MapPayload {
  const venueMarkers = new Map<string, MapMarker>();
  const cityMarkers = new Map<string, MapMarker>();
  const unlocated: UnlocatedEntry[] = [];
  const list: MapEventCard[] = [];
  const layers = { upcoming: 0, happening_now: 0, finished: 0, cancelled: 0, date_not_announced: 0, sold_out: 0 };

  for (const ev of events) {
    const lc: LifecycleResult = classifyLifecycle(ev, nowMs);
    // mode membership
    if (mode === "UPCOMING" && !lc.inUpcomingFeed) continue;
    if (mode === "FINISHED" && !lc.inFinishedArchive) continue;
    // ALL mode: every classified event, cancelled included (distinct layer)

    const card = toCard(ev, lc.lifecycle);
    list.push(card);
    switch (lc.lifecycle) {
      case "UPCOMING": layers.upcoming++; break;
      case "HAPPENING_NOW": layers.happening_now++; break;
      case "FINISHED": layers.finished++; break;
      case "CANCELLED": layers.cancelled++; break;
      case "DATE_NOT_ANNOUNCED": layers.date_not_announced++; break;
      case "SOLD_OUT": layers.sold_out++; break;
    }

    const hasVenuePoint =
      ev.geo_precision === "VENUE" &&
      typeof ev.latitude === "number" && typeof ev.longitude === "number" &&
      Number.isFinite(ev.latitude) && Number.isFinite(ev.longitude);
    const cityPoint = approxCityPoint(ev.city);

    if (hasVenuePoint) {
      const key = `ven:${ev.latitude!.toFixed(5)},${ev.longitude!.toFixed(5)}`;
      const mk = venueMarkers.get(key) ?? {
        key, kind: "VENUE" as const, latitude: ev.latitude!, longitude: ev.longitude!,
        label: ev.venue ?? ev.title, city: ev.city ?? null, country: ev.country ?? null, events: [],
      };
      mk.events.push(card);
      venueMarkers.set(key, mk);
    } else if (ev.geo_precision !== "UNKNOWN" && cityPoint) {
      // APPROX_CITY (or NULL precision with a resolvable city): a distinctly
      // labelled approximate marker — never a fabricated precise pin.
      const key = `city:${(ev.country ?? "??")}/${(ev.city ?? "?").toLowerCase()}`;
      const mk = cityMarkers.get(key) ?? {
        key, kind: "APPROX_CITY" as const, latitude: cityPoint.lat, longitude: cityPoint.lon,
        label: `${ev.city} (approximate area)`, city: ev.city ?? null, country: ev.country ?? null, events: [],
      };
      mk.events.push(card);
      cityMarkers.set(key, mk);
    } else {
      unlocated.push({ event: card, reason: "NO_LOCATION_RECORDED" });
    }
  }

  const markers = [...venueMarkers.values(), ...cityMarkers.values()];
  const venuePinEvents = markers.filter((m) => m.kind === "VENUE").reduce((n, m) => n + m.events.length, 0);
  const approxCityPinEvents = markers.filter((m) => m.kind === "APPROX_CITY").reduce((n, m) => n + m.events.length, 0);
  const pinEvents = venuePinEvents + approxCityPinEvents;
  // markers holding >1 event are clusters (expandable, nothing lost)
  const clusters = markers.filter((m) => m.events.length > 1).length;

  return {
    mode,
    markers,
    unlocated,
    list,
    layers,
    counts: {
      mode,
      listTotal: list.length,
      pinEvents,
      venuePinEvents,
      approxCityPinEvents,
      unlocated: unlocated.length,
      markers: markers.length,
      clusters,
      parity: {
        listEqualsPinPlusUnlocated: list.length === pinEvents + unlocated.length,
        pinEqualsVenuePlusApprox: pinEvents === venuePinEvents + approxCityPinEvents,
      },
    },
  };
}
