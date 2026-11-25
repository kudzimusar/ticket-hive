/**
 * Venue layout editor — shared types (R8 / E19, TM1-class).
 *
 * The editor speaks the venue_map JSON contract the engine already owns:
 * {version:1, kind:"seated"|"ga", seat_level?, sections:[{id,name,kind,
 * rows?,seats_per_row?,zone}]} + the tier pricing that rides the same
 * artifact (creation-path semantics). These types are the UI-side draft
 * state — thin, deliberate, no client-side re-derivation of engine math
 * beyond the section capacity arithmetic.
 */

/** One draggable section card. In the canonical model one section maps to
 * one zone and one price tier (the creation path's zone→tier chain; the
 * seat model maps section → zone → tier exactly this way). */
export interface VenueSectionDraft {
  /** map section id — unique, stable (dnd key + artifact identity) */
  id: string;
  /** display name of the section (also the default zone name) */
  name: string;
  /** zone reference (creation: zone NAME; edit: normalized to the tier's
   * zone name when a tier is attached — seed maps carry zone ids) */
  zone: string;
  /** edit mode: the SAVED tier id this section prices through ("" = new tier) */
  tierId: string;
  /** price tier label (defaults to the section name) */
  tierName: string;
  /** face price in MAJOR units as typed ("20.50") — engine gets minor ints */
  price: string;
  /** GA: saleable capacity (tier remaining); seated: unused (rows × spr) */
  qty: string;
  /** seated: rows (1–20, the engine bound) */
  rows: string;
  /** seated: seats per row (1–30, the engine bound) */
  seatsPerRow: string;
}

/** The editor's whole draft — what the create flow turns into
 * venue_map_kind + zones + tiers, and what the edit flow PUTs as
 * {venue_map, tiers}. */
export interface VenueDraft {
  kind: "ga" | "seated";
  /** true → the engine derives real seat rows (the map IS the inventory) */
  seatLevel: boolean;
  sections: VenueSectionDraft[];
}

/** A price tier not attached to any section (kept, not silently dropped —
 * the editor lists it and rides it along on save). */
export interface VenueExtraTier {
  id: string;
  name: string;
  zone: string;
  price: string;
  qty: string;
}

/** GET /api/promoter/events/:slug/venue-map response (the subset the UI
 * reads; the engine is the authority on the rest). */
export interface VenueMapResponse {
  event_id: string;
  slug: string;
  title: string;
  status: string;
  editable: boolean;
  edit_blocked_reason: string | null;
  engagement: {
    nonfree_seats: number;
    orders: number;
    engaged_holds: number;
    live_allocations: number;
    rights: number;
    door_entries: number;
  };
  venue_map: {
    version: number;
    kind: "ga" | "seated";
    seat_level?: boolean;
    sections: { id: string; name: string; kind: string; rows?: number; seats_per_row?: number; zone: string }[];
  } | null;
  tiers: {
    id: string;
    name: string;
    zone_id: string;
    zone_name: string;
    price_minor: number;
    remaining: number;
    per_order_limit: number;
  }[];
  capacity: {
    sections: {
      id: string;
      name: string;
      kind: string;
      zone: string;
      rows: number | null;
      seats_per_row: number | null;
      seats_seeded: number;
      nominal_capacity: number | null;
      sellable: number;
    }[];
    total: number;
    tiers_total: number;
  };
  revisions: {
    id: number;
    at: string;
    actor_id: string;
    actor_name: string;
    sections: number;
    capacity_total: number;
    note: string;
  }[];
  /** LR03 D2: current revision seq (the base for the next PUT's base_revision) */
  revision_seq: number;
  /** LR03 D1: owning principal (null = house/unowned event) */
  owner: { owner_id: string; owner_name: string } | null;
}

/** PUT /api/promoter/events/:slug/venue-map response (success shape). */
export interface VenueMapSaveResponse {
  event_id: string;
  slug: string;
  venue_map: VenueMapResponse["venue_map"];
  tiers: VenueMapResponse["tiers"];
  capacity: VenueMapResponse["capacity"];
  seats_seeded: number;
  tiers_rebuilt: number | null;
  revision_seq: number;
  owner: { owner_id: string; owner_name: string } | null;
  revision: { at: string; actor_id: string; actor: string; note: string; sections: number; capacity_total: number };
  conservation: { seated_tiers: number; note: string };
}
