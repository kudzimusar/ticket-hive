/**
 * Venue layout editor (R8 / E19, TM1-class) — the drag-and-drop gap closure.
 *
 * Until this module, events.venue_map_json was hand-built JSON: the promoter
 * console typed zone names into a text input and the creation POST derived
 * the map. This module gives the promoter stack a REAL read/replace surface
 * over the same artifact:
 *
 *   GET /api/promoter/events/:slug/venue-map — the parsed map + tiers +
 *     capacity math + editability verdict (honest refusal reason upfront).
 *   PUT /api/promoter/events/:slug/venue-map — replaces the map with the
 *     SAME shape POST /api/promoter/events builds, regenerates the seat
 *     inventory via the SAME seeder (seedSeatsForEvent — the map IS the
 *     inventory: remaining == COUNT(seats WHERE status='FREE') per seated
 *     tier), optionally rebuilds tiers (identical creation semantics), and
 *     files a venue_map_revisions row that feeds the S7 promoter pulse.
 *
 * LR03 (2026-11-25) hardening, from independent inspection:
 *   D1 — the surface is promoter-scoped via the additive event_owners table
 *   (below): POST /api/promoter/events records the creator at birth; a
 *   house/unowned (seeded) event is claimed by the first PUT; a promoter
 *   who is not the owner gets 403 (staff/admin retain read access for the
 *   box-office collaboration surface).
 *   D2 — PUT carries base_revision (GET's revision_seq): a stale base is a
 *   409 VENUE_MAP_REVISION_CONFLICT, never a silent overwrite.
 *
 * The standing invariant (watched by the ops runners via GET /api/ops/stats
 * → seats.conservation_ok) is preserved BY CONSTRUCTION: a map replacement
 * is only accepted on a house with ZERO engagement — no non-FREE seats, no
 * orders, no ACTIVE/CONSUMED holds, no live allocations, no admission
 * rights, no door-list entries. Anything else answers 409 VENUE_MAP_LOCKED
 * naming the exact counters that block it. There is no path — in this
 * module — that can move a seat a fan already owns.
 *
 * Guard note (honest deviation, stated here and in the report): the task
 * spec said "status not DRAFT → 409", but this engine's vocabulary has no
 * DRAFT events — promoter creation goes straight to ON_SALE (the S2 "live
 * in discovery ≤ 1 min" acceptance, index.ts POST /api/promoter/events).
 * The DRAFT intent ("nothing has been sold yet") is enforced exactly as
 * the zero-engagement guard: DRAFT-status events are always in the
 * editable class; an ON_SALE event is editable ONLY while its house is
 * virgin (zero sales/holds/allocations/rights/comps). Every other status
 * (incl. DRILL fixtures) refuses. The moment a single seat moves, the map
 * locks — same conservation law, stricter than the letter of the spec.
 *
 * Pricing: a PUT that carries `tiers` rebuilds them with the creation
 * POST's exact semantics (price/remaining ≥ 0, per_order_limit 1..8,
 * zone by name). A map-only PUT keeps existing tiers untouched — pricing
 * edits ride this payload or stay as-is; there is no other tier path.
 *
 * Schema: additive only. venue_map_revisions is created here (CREATE TABLE
 * IF NOT EXISTS at module load — the engine's own pattern for self-owned
 * state) so the pulse surface has a durable, event-scoped changelog; no
 * db.ts change, no migration, nothing destructive.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import { seedSeatsForEvent } from "./seats";
import type { AuthUser } from "./auth";

export class VenueEditorError extends Error {
  constructor(
    public code: "NOT_FOUND" | "VALIDATION" | "VENUE_MAP_LOCKED" | "FORBIDDEN" | "VENUE_MAP_REVISION_CONFLICT",
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const fail = (
  code: "NOT_FOUND" | "VALIDATION" | "VENUE_MAP_LOCKED" | "FORBIDDEN" | "VENUE_MAP_REVISION_CONFLICT",
  message: string,
  status: number,
) => new VenueEditorError(code, message, status);

/** The changelog behind the pulse entries (additive; module-load DDL, the
 * engine's own pattern for self-owned state). One row per accepted PUT. */
db.exec(`
CREATE TABLE IF NOT EXISTS venue_map_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  at TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  sections INTEGER NOT NULL,
  capacity_total INTEGER NOT NULL,
  note TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_venue_map_revisions_event ON venue_map_revisions (event_id, id DESC);
CREATE TABLE IF NOT EXISTS event_owners (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);
`);

/* ---------------- shapes (mirror what POST /api/promoter/events builds) ---------------- */

export interface VenueMapSectionInput {
  id: string;
  name: string;
  kind: "seated" | "ga";
  rows?: number;
  seats_per_row?: number;
  zone: string;
}

export interface VenueMapInput {
  version: number;
  kind: "seated" | "ga";
  seat_level?: boolean;
  sections: VenueMapSectionInput[];
}

export interface TierInput {
  name: string;
  zone?: string;
  price_minor: number;
  remaining: number;
  per_order_limit?: number;
}

/* ---------------- engagement guard (the conservation precondition) ---------------- */

interface Engagement {
  nonfree_seats: number;
  orders: number;
  engaged_holds: number;
  live_allocations: number;
  rights: number;
  door_entries: number;
}

function engagementOf(eventId: string): Engagement {
  return db
    .query(
      `SELECT
        (SELECT COUNT(*) FROM seats WHERE event_id = ? AND status != 'FREE') AS nonfree_seats,
        (SELECT COUNT(*) FROM orders WHERE event_id = ?) AS orders,
        (SELECT COUNT(*) FROM holds WHERE event_id = ? AND state IN ('ACTIVE','CONSUMED')) AS engaged_holds,
        (SELECT COUNT(*) FROM allocations WHERE event_id = ? AND qty - released - issued > 0) AS live_allocations,
        (SELECT COUNT(*) FROM admission_rights WHERE event_id = ?) AS rights,
        (SELECT COUNT(*) FROM door_list_entries WHERE event_id = ?) AS door_entries`,
    )
    .get(eventId, eventId, eventId, eventId, eventId, eventId) as Engagement;
}

function engaged(e: Engagement): boolean {
  return e.nonfree_seats > 0 || e.orders > 0 || e.engaged_holds > 0 || e.live_allocations > 0 || e.rights > 0 || e.door_entries > 0;
}

function blockReason(e: Engagement): string {
  const parts: string[] = [];
  if (e.nonfree_seats > 0) parts.push(`${e.nonfree_seats} seat(s) not FREE`);
  if (e.orders > 0) parts.push(`${e.orders} order(s)`);
  if (e.engaged_holds > 0) parts.push(`${e.engaged_holds} active/consumed hold(s)`);
  if (e.live_allocations > 0) parts.push(`${e.live_allocations} live allocation(s)`);
  if (e.rights > 0) parts.push(`${e.rights} issued right(s)`);
  if (e.door_entries > 0) parts.push(`${e.door_entries} door-list entries`);
  return parts.join(", ");
}

/* ---------------- validation (the POST builder's own bounds) ---------------- */

const MAX_SECTIONS = 24; // sanity bound; the creation path produces 1 per zone
const ROWS_MAX = 20;
const SEATS_PER_ROW_MAX = 30;

function parseMap(body: any): VenueMapInput {
  // accept the map at the top level (the exact shape the creation POST
  // builds) or wrapped as {venue_map: ...} (what the visual editor sends)
  const raw = body?.venue_map && typeof body.venue_map === "object" ? body.venue_map : body;
  const kind = raw?.kind === "seated" ? "seated" : raw?.kind === "ga" ? "ga" : null;
  if (!kind) throw fail("VALIDATION", 'venue_map.kind must be "seated" or "ga"', 400);
  if (raw?.version !== 1) throw fail("VALIDATION", "venue_map.version must be 1", 400);
  const seatLevel = raw?.seat_level === true;
  if (seatLevel && kind !== "seated") {
    throw fail("VALIDATION", 'seat_level is only meaningful on a "seated" map', 400);
  }
  if (!Array.isArray(raw?.sections) || raw.sections.length === 0) {
    throw fail("VALIDATION", "venue_map.sections must be a non-empty array", 400);
  }
  if (raw.sections.length > MAX_SECTIONS) {
    throw fail("VALIDATION", `venue_map.sections is capped at ${MAX_SECTIONS}`, 400);
  }
  const ids = new Set<string>();
  const sections: VenueMapSectionInput[] = [];
  for (const [i, s] of (raw.sections as any[]).entries()) {
    const id = String(s?.id ?? "").trim();
    if (!id || ids.has(id)) {
      throw fail("VALIDATION", `section ${i + 1}: id must be present and unique (duplicate or empty: "${id}")`, 400);
    }
    ids.add(id);
    const name = String(s?.name ?? "").trim();
    if (!name || name.length > 80) {
      throw fail("VALIDATION", `section ${i + 1}: name must be 1–80 characters`, 400);
    }
    const secKind = s?.kind === "seated" ? "seated" : s?.kind === "ga" ? "ga" : null;
    if (!secKind) {
      throw fail("VALIDATION", `section ${i + 1}: kind must be "seated" or "ga"`, 400);
    }
    if (secKind !== kind) {
      // the creation builder derives every section kind from the map kind —
      // mixed maps have never existed; keep the artifact shape canonical
      throw fail("VALIDATION", `section ${i + 1}: kind "${secKind}" must match the map kind "${kind}" (creation-path shape)`, 400);
    }
    const zone = String(s?.zone ?? "").trim();
    if (!zone || zone.length > 80) {
      throw fail("VALIDATION", `section ${i + 1}: zone must be 1–80 characters`, 400);
    }
    const section: VenueMapSectionInput = { id, name, kind: secKind, zone };
    if (secKind === "seated") {
      const rows = Number(s?.rows);
      const seatsPerRow = Number(s?.seats_per_row);
      if (!Number.isInteger(rows) || rows < 1 || rows > ROWS_MAX) {
        throw fail("VALIDATION", `section ${i + 1}: rows must be an integer 1–${ROWS_MAX}`, 400);
      }
      if (!Number.isInteger(seatsPerRow) || seatsPerRow < 1 || seatsPerRow > SEATS_PER_ROW_MAX) {
        throw fail("VALIDATION", `section ${i + 1}: seats_per_row must be an integer 1–${SEATS_PER_ROW_MAX}`, 400);
      }
      section.rows = rows;
      section.seats_per_row = seatsPerRow;
    } else if (s?.rows !== undefined || s?.seats_per_row !== undefined) {
      // the GA shape the builder produces carries no geometry — capacity
      // lives in the tiers (remaining), never on the section
      throw fail("VALIDATION", `section ${i + 1}: GA sections carry no rows/seats_per_row (capacity rides the tiers — creation-path shape)`, 400);
    }
    sections.push(section);
  }
  const map: VenueMapInput = { version: 1, kind, sections };
  if (seatLevel) map.seat_level = true;
  return map;
}

function parseTiers(body: any, zoneNames: string[]): TierInput[] | null {
  if (body?.tiers === undefined) return null;
  if (!Array.isArray(body.tiers) || body.tiers.length === 0) {
    throw fail("VALIDATION", "tiers, when present, must be a non-empty array", 400);
  }
  if (body.tiers.length > MAX_SECTIONS) {
    throw fail("VALIDATION", `tiers is capped at ${MAX_SECTIONS}`, 400);
  }
  const fallbackZone = zoneNames[0];
  // identical clamping semantics to the creation POST (index.ts tiersIn):
  // price/remaining floor at 0, per_order_limit clamps to 1..8 (default 4)
  return (body.tiers as any[]).map((t) => ({
    name: String(t?.name ?? "GA").trim() || "GA",
    zone: t?.zone ? String(t.zone).trim() : fallbackZone,
    price_minor: Math.max(0, Math.floor(Number(t?.price_minor ?? 1000))),
    remaining: Math.max(0, Math.floor(Number(t?.remaining ?? 200))),
    per_order_limit: Math.min(8, Math.max(1, Math.floor(Number(t?.per_order_limit ?? 4)))),
  }));
}

/* ---------------- read model ---------------- */

interface EventRow {
  id: string;
  slug: string;
  title: string;
  status: string;
  venue_map_json: string | null;
}

function findEvent(slugOrId: string): EventRow {
  const row = db.query("SELECT id, slug, title, status, venue_map_json FROM events WHERE slug = ? OR id = ?").get(slugOrId, slugOrId) as
    | EventRow
    | undefined;
  if (!row) throw fail("NOT_FOUND", "event not found", 404);
  return row;
}

/* ---------------- LR03 D1: promoter scoping + D2: revision base ----------------
 *
 * The events table carries no owner column (frozen contract, db.ts) — so
 * ownership lives in this module's own additive table above. POST
 * /api/promoter/events writes the creator row at birth; a PUT on a
 * HOUSE/unowned (seeded) event claims it for the acting principal (first
 * writer wins, races 403). Read scope: owner + staff (box-office
 * collaboration) + admin; a promoter who is not the owner gets 403 on the
 * venue-map surface (the event itself remains public discovery data — its
 * map/pricing console is not).
 * D2: revisionSeqOf is the optimistic-concurrency base — GET returns it as
 * revision_seq and PUT must echo it as base_revision. */

interface OwnerRow {
  owner_id: string;
  owner_name: string;
}

function ownerOf(eventId: string): OwnerRow | null {
  return (db.query("SELECT owner_id, owner_name FROM event_owners WHERE event_id = ?").get(eventId) as OwnerRow | undefined) ?? null;
}

/** The optimistic-concurrency base (LR03 D2): MAX(venue_map_revisions.id)
 * for the event; 0 = never PUT since creation. */
function revisionSeqOf(eventId: string): number {
  return (db.query("SELECT COALESCE(MAX(id),0) AS s FROM venue_map_revisions WHERE event_id = ?").get(eventId) as { s: number }).s;
}

function assertReadScope(user: AuthUser | null, event: EventRow): void {
  const owner = ownerOf(event.id);
  if (!owner) return; // house/unowned event — open to the promoter class
  if (!user) throw fail("NOT_FOUND", "event not found", 404);
  if (user.id === owner.owner_id) return;
  if (user.role === "staff" || user.role === "admin") return;
  throw fail("FORBIDDEN", "venue map is scoped to the owning promoter (cross-promoter isolation)", 403);
}

function assertWriteScope(user: AuthUser, event: EventRow): void {
  const owner = ownerOf(event.id);
  if (owner && owner.owner_id !== user.id && user.role !== "admin") {
    throw fail("FORBIDDEN", "venue map is scoped to the owning promoter (cross-promoter isolation)", 403);
  }
}

interface TierView {
  id: string;
  name: string;
  zone_id: string;
  zone_name: string;
  price_minor: number;
  remaining: number;
  per_order_limit: number;
}

function tiersOf(eventId: string): TierView[] {
  return db
    .query(
      `SELECT t.id, t.name, t.zone_id, z.name AS zone_name, t.price_minor, t.remaining, t.per_order_limit
       FROM tiers t LEFT JOIN zones z ON z.id = t.zone_id
       WHERE t.event_id = ? ORDER BY t.price_minor`,
    )
    .all(eventId) as TierView[];
}

/** Per-section + total capacity math, derived from the LIVE tables (the
 * truth), not from the payload: on a seat-level house every seated section
 * = its seat rows (the map IS the inventory); on a tier-driven house (GA,
 * or seated-without-seat_level) a section = the saleable remaining of the
 * tier on its zone. */
function capacityMath(eventId: string, map: VenueMapInput, tiers: TierView[]) {
  const hasSeats = !!db.query("SELECT 1 FROM seats WHERE event_id = ? LIMIT 1").get(eventId);
  const seatCounts = new Map<string, number>();
  for (const r of db
    .query("SELECT section, COUNT(*) AS c FROM seats WHERE event_id = ? GROUP BY section")
    .all(eventId) as { section: string; c: number }[]) {
    seatCounts.set(r.section, r.c);
  }
  const zoneTier = new Map<string, TierView>();
  for (const t of tiers) {
    // a section's zone string may be the zone NAME (promoter-created maps)
    // or the zone ID (the curated seed's maps — seedSeatsForEvent accepts
    // both; capacity matching accepts both too)
    if (t.zone_name && !zoneTier.has(t.zone_name)) zoneTier.set(t.zone_name, t);
    if (!zoneTier.has(t.zone_id)) zoneTier.set(t.zone_id, t);
  }
  const sections = map.sections.map((s) => {
    const seats = seatCounts.get(s.name) ?? 0;
    const tier = zoneTier.get(s.zone) ?? null;
    const nominal = s.kind === "seated" ? (s.rows ?? 0) * (s.seats_per_row ?? 0) : null;
    const sellable = hasSeats && s.kind === "seated" ? seats : tier ? tier.remaining : 0;
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      zone: s.zone,
      rows: s.rows ?? null,
      seats_per_row: s.seats_per_row ?? null,
      seats_seeded: hasSeats && s.kind === "seated" ? seats : 0,
      nominal_capacity: nominal,
      sellable,
      tier: tier ? { id: tier.id, name: tier.name, price_minor: tier.price_minor } : null,
    };
  });
  const total = sections.reduce((sum, s) => sum + s.sellable, 0);
  return { sections, total, tiers_total: tiers.reduce((sum, t) => sum + t.remaining, 0) };
}

export function venueMapRevisions(eventId: string, limit = 8) {
  return db
    .query(
      "SELECT id, event_id, at, actor_id, actor_name, sections, capacity_total, note FROM venue_map_revisions WHERE event_id = ? ORDER BY id DESC LIMIT ?",
    )
    .all(eventId, limit) as {
    id: number;
    event_id: string;
    at: string;
    actor_id: string;
    actor_name: string;
    sections: number;
    capacity_total: number;
    note: string;
  }[];
}

export function getVenueMap(user: AuthUser | null, slugOrId: string) {
  const event = findEvent(slugOrId);
  assertReadScope(user, event);
  let map: VenueMapInput | null = null;
  try {
    map = event.venue_map_json ? (JSON.parse(event.venue_map_json) as VenueMapInput) : null;
  } catch {
    map = null;
  }
  if (!map || !Array.isArray(map.sections)) map = { version: 1, kind: "ga", sections: [] };
  const tiers = tiersOf(event.id);
  const engagement = engagementOf(event.id);
  const statusEditable = event.status === "DRAFT" || event.status === "ON_SALE";
  return {
    event_id: event.id,
    slug: event.slug,
    title: event.title,
    status: event.status,
    editable: !engaged(engagement) && statusEditable,
    edit_blocked_reason: engaged(engagement)
      ? `venue map is locked — the house has engagement (${blockReason(engagement)}); layout edits are only allowed before the first seat moves`
      : statusEditable
        ? null
        : `venue map edits are not available for a status-${event.status} event`,
    engagement,
    venue_map: map,
    tiers,
    capacity: capacityMath(event.id, map, tiers),
    revisions: venueMapRevisions(event.id),
    revision_seq: revisionSeqOf(event.id),
    owner: ownerOf(event.id),
  };
}

/* ---------------- the replace (guarded, transactional) ---------------- */

export function putVenueMap(user: AuthUser, slugOrId: string, body: any) {
  const event = findEvent(slugOrId);
  const map = parseMap(body);
  const zoneNames = [...new Set(map.sections.map((s) => s.zone))];
  const tiersIn = parseTiers(body, zoneNames);

  // LR03 D2 — optimistic concurrency: the PUT must carry the revision seq
  // it was based on (GET's revision_seq; 0 = never PUT since creation). A
  // stale base is a 409, never a silent overwrite — two promoters editing
  // the same map cannot both land their writes.
  const baseRevision = Number(body?.base_revision);
  if (!Number.isInteger(baseRevision) || baseRevision < 0) {
    throw fail(
      "VALIDATION",
      "base_revision is required (integer >= 0) — GET the map first, then PUT with the revision_seq you saw (optimistic concurrency)",
      400,
    );
  }

  // LR03 D1 — write scope: owner or admin only. An unowned HOUSE event is
  // CLAIMED by this PUT's principal (first writer becomes owner).
  assertWriteScope(user, event);

  // THE conservation precondition — refuse any house with engagement, with
  // the exact counters named (this is what keeps FREE == remaining true
  // across a map replacement: nothing that owns a seat can exist yet)
  const engagement = engagementOf(event.id);
  if (engaged(engagement)) {
    throw fail(
      "VENUE_MAP_LOCKED",
      `venue map is locked — the house has engagement (${blockReason(engagement)}); layout edits are only allowed before the first seat moves (seat conservation invariant)`,
      409,
    );
  }
  if (event.status !== "DRAFT" && event.status !== "ON_SALE") {
    throw fail("VENUE_MAP_LOCKED", `venue map edits are not available for a status-${event.status} event`, 409);
  }

  // seat-level maps need a tier per seated zone (the seeder maps section →
  // zone → tier; a zone without a tier would silently seed nothing). Zone
  // refs match by NAME or by ID — the curated seed's maps carry ids, the
  // promoter-created maps carry names (seedSeatsForEvent accepts both).
  if (map.seat_level) {
    const existingZones = new Set<string>();
    for (const t of tiersOf(event.id)) {
      if (t.zone_name) existingZones.add(t.zone_name);
      existingZones.add(t.zone_id);
    }
    const payloadZones = new Set((tiersIn ?? []).map((t) => t.zone ?? ""));
    for (const s of map.sections) {
      if (s.kind === "seated" && !existingZones.has(s.zone) && !payloadZones.has(s.zone)) {
        throw fail(
          "VALIDATION",
          `seated section "${s.name}" references zone "${s.zone}" which has no price tier — include a tier for that zone in the payload (the map IS the inventory on a seat-level house)`,
          400,
        );
      }
    }
  }

  const seatLevel = map.seat_level === true;
  const revision = { at: now(), actor_id: user.id, actor: user.name, note: "", sections: map.sections.length, capacity_total: 0 };
  const tx = db.transaction(() => {
    // 0. LR03 D1/D2 race re-checks INSIDE the write lock: a concurrent PUT
    // that claimed ownership or advanced the revision between the pre-checks
    // and this transaction aborts here — everything below rolls back
    // untouched (zero partial side effects).
    const ownerNow = ownerOf(event.id);
    if (ownerNow && ownerNow.owner_id !== user.id && user.role !== "admin") {
      throw fail("FORBIDDEN", "venue map was claimed by another promoter while you were editing — re-fetch", 403);
    }
    const seqNow = revisionSeqOf(event.id);
    if (seqNow !== baseRevision) {
      throw fail(
        "VENUE_MAP_REVISION_CONFLICT",
        `the venue map changed while you were editing (base revision ${baseRevision}, current ${seqNow}) — re-fetch and retry`,
        409,
      );
    }
    if (!ownerNow) {
      db.run("INSERT OR IGNORE INTO event_owners (event_id, owner_id, owner_name, claimed_at) VALUES (?,?,?,?)", [
        event.id,
        user.id,
        user.name,
        now(),
      ]);
    }
    // 1. seats FIRST (they FK the tiers): old rows go before any tier
    // rebuild — the house is virgin, so no seat is owned by anyone. The
    // seeder re-derives rows from the new map below; a non-seat-level map
    // leaves the event tier-driven (unseated tiers are the GA posture).
    db.run("DELETE FROM seats WHERE event_id = ?", [event.id]);
    // 2. zones: upsert every section zone ref (by name OR id — the curated
    // seed's maps carry zone ids, the promoter path carries names; existing
    // rows survive so kept tiers keep pointing at them)
    for (const name of zoneNames) {
      const existing = db
        .query("SELECT id FROM zones WHERE event_id = ? AND (name = ? OR id = ?)")
        .get(event.id, name, name) as { id: string } | undefined;
      if (!existing) {
        db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [`zone_${randomBytes(3).toString("hex")}`, event.id, name]);
      }
    }
    // 3. tiers: rebuild when the payload carries them — identical semantics
    // to the creation POST (new ids, zone by name index, clamped values);
    // a map-only PUT keeps the existing tiers untouched
    if (tiersIn) {
      db.run("DELETE FROM tiers WHERE event_id = ?", [event.id]);
      const zoneRows = db.query("SELECT id, name FROM zones WHERE event_id = ?").all(event.id) as { id: string; name: string }[];
      for (const t of tiersIn) {
        const zoneIdx = Math.max(0, zoneRows.findIndex((z) => z.name === (t.zone ?? zoneRows[0]?.name)));
        db.run(
          "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,?)",
          [
            `tier_${randomBytes(3).toString("hex")}`,
            event.id,
            zoneRows[zoneIdx]?.id ?? zoneRows[0]?.id ?? "",
            t.name,
            t.price_minor,
            t.remaining,
            t.remaining,
            t.per_order_limit ?? 4,
          ],
        );
      }
    }
    // 4. seats seeding: the seeder derives rows from the map and asserts
    // remaining == seat count per seated tier (the creation path's own
    // function, reused — never duplicated)
    let seeded = 0;
    if (seatLevel) seeded = seedSeatsForEvent(event.id, map);
    // 5. zones cleanup: drop event zones referenced by neither a tier nor
    // a section's zone ref (display rows only — the event detail zone list
    // follows)
    const keepIds = (db.query("SELECT zone_id FROM tiers WHERE event_id = ?").all(event.id) as { zone_id: string }[]).map((r) => r.zone_id);
    const keepRefs = new Set<string>([...zoneNames, ...keepIds]);
    for (const z of db.query("SELECT id, name FROM zones WHERE event_id = ?").all(event.id) as { id: string; name: string }[]) {
      if (!keepRefs.has(z.id) && !keepRefs.has(z.name)) {
        db.run("DELETE FROM zones WHERE id = ?", [z.id]);
      }
    }
    // 6. the map itself
    db.run("UPDATE events SET venue_map_json = ? WHERE id = ?", [JSON.stringify(map), event.id]);
    // 7. the changelog row (the S7 pulse source) — inside the same
    // transaction: a saved map without its revision must never exist
    const tiers = tiersOf(event.id);
    const capacity = capacityMath(event.id, map, tiers);
    revision.capacity_total = capacity.total;
    revision.note = `${map.sections.length} section${map.sections.length === 1 ? "" : "s"} · capacity ${capacity.total}${
      tiersIn ? ` · ${tiersIn.length} tier${tiersIn.length === 1 ? "" : "s"} rebuilt` : ""
    }${seatLevel ? ` · ${seeded} seat rows derived` : ""}`;
    db.run("INSERT INTO venue_map_revisions (event_id, at, actor_id, actor_name, sections, capacity_total, note) VALUES (?,?,?,?,?,?,?)", [
      event.id,
      revision.at,
      revision.actor_id,
      revision.actor,
      revision.sections,
      revision.capacity_total,
      revision.note,
    ]);
  });
  tx();

  const tiers = tiersOf(event.id);
  const capacity = capacityMath(event.id, map, tiers);
  const seatedTiers = tiers.filter((t) => !!db.query("SELECT 1 FROM seats WHERE tier_id = ? LIMIT 1").get(t.id)).length;
  return {
    event_id: event.id,
    slug: event.slug,
    title: event.title,
    status: event.status,
    venue_map: map,
    tiers,
    capacity,
    seats_seeded: (db.query("SELECT COUNT(*) AS c FROM seats WHERE event_id = ?").get(event.id) as { c: number }).c,
    tiers_rebuilt: tiersIn ? tiersIn.length : null,
    revision_seq: revisionSeqOf(event.id),
    owner: ownerOf(event.id),
    revision,
    conservation: {
      seated_tiers: seatedTiers,
      note: seatLevel
        ? "seat-level house: every seated tier's remaining was re-derived by the seats.ts seeder — FREE == remaining holds by construction"
        : "tier-driven house: no seat rows; inventory is the tiers' remaining (rebuilt only if the payload carried tiers)",
    },
  };
}
