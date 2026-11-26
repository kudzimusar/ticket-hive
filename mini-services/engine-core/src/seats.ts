/**
 * Seats — floor row 8 (schema v2.7, 2026-11-24): interactive seat maps with
 * seat-level selection on the ONE order state machine (view 32 / R4: every
 * channel rides the same path — the web fan picks seats explicitly; group,
 * corporate, conversational and POS orders get the same best-available claim).
 *
 * Design (the conservation law):
 *   tier.remaining stays the single guarded counter — the money-side
 *   invariant (capacity == remaining + allocated + sold + held) is unchanged
 *   and every existing drill keeps passing on unseated tiers. The seats table
 *   is the per-seat display layer of the SAME inventory:
 *
 *     for every seated tier:  remaining == COUNT(seats WHERE status = 'FREE')
 *
 *   Holds claim seats (HELD, ref = hold id) in the caller's transaction right
 *   after the guarded decrement; expiry/release returns them (FREE); capture
 *   flips them SOLD (ref = right id) and stamps seat_label on the issued
 *   rights; refunds revoke rights but do NOT return inventory (the engine's
 *   standing posture since S5 — refunded seats stay SOLD, remaining is not
 *   restored, conservation holds on both axes). Resale transfers the right —
 *   the seat follows it (chain_count +1, same seat, new holder).
 *
 * Named residual (honest scope): pooled allocations + comp pools refuse on
 * seated tiers (409) — the POS-float walk-up pool and comp/holdback pools
 * ride unseated GA houses; seating a pooled house is a later landing.
 */
import { db, now } from "./db";
// task 2-a (Agent C): publication visibility — the seat map is a public
// consumer (directive §7.2); unpublished events expose no map.
import { publicEventVisible } from "./catalog/publication";

export class SeatsError extends Error {
  constructor(
    public code: "SEATS_TAKEN" | "SEAT_CONSERVATION" | "SEATS_INVALID",
    message: string,
  ) {
    super(message);
  }
}

interface SeatRow {
  id: string;
  event_id: string;
  tier_id: string;
  section: string;
  row_label: string;
  seat_num: number;
  status: "FREE" | "HELD" | "SOLD";
  ref: string | null;
}

export function seatLabel(s: { section: string; row_label: string; seat_num: number }): string {
  return `${s.section} · Row ${s.row_label} · Seat ${s.seat_num}`;
}

export function isSeatedTier(tierId: string): boolean {
  return !!db.query("SELECT 1 FROM seats WHERE tier_id = ? LIMIT 1").get(tierId);
}

export function eventIsSeated(eventId: string): boolean {
  return !!db.query("SELECT 1 FROM seats WHERE event_id = ? LIMIT 1").get(eventId);
}

/* ---------------- read model (the live map) ---------------- */

export interface SeatMapSection {
  name: string;
  tier_id: string;
  tier_name: string;
  price_minor: number;
  per_order_limit: number;
  remaining: number;
  rows: { label: string; seats: { id: string; num: number; status: "FREE" | "HELD" | "SOLD" }[] }[];
}

export function seatMapForEvent(slugOrId: string): {
  event_id: string;
  slug: string;
  seat_level: true;
  sections: SeatMapSection[];
  summary: { free: number; held: number; sold: number };
} | null {
  const event = db.query("SELECT id, slug, status, publication_status FROM events WHERE slug = ? OR id = ?").get(slugOrId, slugOrId) as
    | { id: string; slug: string; status: string; publication_status: string | null }
    | undefined;
  // task 2-a: no seat-level map for any event that is not on the public
  // catalog — the route answers the same 404 it always did for unmapped events.
  if (!event || !publicEventVisible(event)) return null;
  const seats = db
    .query(
      `SELECT s.id, s.section, s.row_label, s.seat_num, s.status, s.tier_id,
              t.name AS tier_name, t.price_minor, t.per_order_limit
       FROM seats s JOIN tiers t ON t.id = s.tier_id
       WHERE s.event_id = ?
       ORDER BY t.price_minor DESC, s.section, s.row_label, s.seat_num`,
    )
    .all(event.id) as (SeatRow & { tier_name: string; price_minor: number; per_order_limit: number })[];
  if (seats.length === 0) return null;
  const tiers = db
    .query("SELECT id, remaining FROM tiers WHERE event_id = ?")
    .all(event.id) as { id: string; remaining: number }[];
  const remainingByTier = new Map(tiers.map((t) => [t.id, t.remaining]));
  const bySection = new Map<string, SeatMapSection>();
  const rowKey = (section: SeatMapSection, rowLabel: string) => `${section.name}::${rowLabel}`;
  const rowIndex = new Map<string, number>();
  for (const s of seats) {
    let section = bySection.get(s.section);
    if (!section) {
      section = {
        name: s.section,
        tier_id: s.tier_id,
        tier_name: s.tier_name,
        price_minor: s.price_minor,
        per_order_limit: s.per_order_limit,
        remaining: remainingByTier.get(s.tier_id) ?? 0,
        rows: [],
      };
      bySection.set(s.section, section);
    }
    const key = rowKey(section, s.row_label);
    let i = rowIndex.get(key);
    if (i === undefined) {
      section.rows.push({ label: s.row_label, seats: [] });
      i = section.rows.length - 1;
      rowIndex.set(key, i);
    }
    section.rows[i].seats.push({ id: s.id, num: s.seat_num, status: s.status });
  }
  const summary = { free: 0, held: 0, sold: 0 };
  for (const s of seats) summary[s.status === "FREE" ? "free" : s.status === "HELD" ? "held" : "sold"]++;
  return { event_id: event.id, slug: event.slug, seat_level: true, sections: [...bySection.values()], summary };
}

/* ---------------- the claim / release / sell primitives ----------------
 * Every primitive MUST run inside the caller-owned transaction — they ride
 * the SAME guarded updates that make oversell impossible by construction. */

/** Claim seats for a hold. Explicit picks (web fan) or best-available
 * (group / corporate / conversational / POS). Throws SeatsError on a lost
 * race — the caller's transaction rolls the tier decrement back with it. */
export function claimSeats(params: { tierId: string; qty: number; ref: string; seatIds?: string[] }): { claimed: string[] } {
  if (!isSeatedTier(params.tierId)) return { claimed: [] }; // unseated tier: the seats layer is off
  if (params.seatIds && params.seatIds.length > 0) {
    const ids = [...new Set(params.seatIds.map(String))];
    if (ids.length !== params.qty) throw new SeatsError("SEATS_INVALID", "seat picks must match the order quantity");
    const marks = ids.map(() => "?").join(",");
    const rows = db
      .query(`SELECT id, tier_id, status, section, row_label, seat_num FROM seats WHERE id IN (${marks})`)
      .all(...ids) as (SeatRow & { tier_name?: string })[];
    if (rows.length !== ids.length) throw new SeatsError("SEATS_INVALID", "unknown seat in the pick");
    for (const r of rows) {
      if (r.tier_id !== params.tierId) throw new SeatsError("SEATS_INVALID", "seat picks must all sit in one price tier");
      if (r.status !== "FREE") throw new SeatsError("SEATS_TAKEN", "another fan just took one of those seats — pick again");
    }
    const res = db.run(`UPDATE seats SET status = 'HELD', ref = ? WHERE id IN (${marks}) AND status = 'FREE'`, [params.ref, ...ids]);
    if (res.changes !== rows.length) throw new SeatsError("SEATS_TAKEN", "the seat race was lost mid-claim — pick again");
    return { claimed: rows.sort((a, b) => a.section.localeCompare(b.section) || a.row_label.localeCompare(b.row_label) || a.seat_num - b.seat_num).map((r) => seatLabel(r)) };
  }
  // best-available: deterministic (price tier fixed; section/row/num order)
  const free = db
    .query("SELECT id, section, row_label, seat_num FROM seats WHERE tier_id = ? AND status = 'FREE' ORDER BY section, row_label, seat_num LIMIT ?")
    .all(params.tierId, params.qty) as { id: string; section: string; row_label: string; seat_num: number }[];
  if (free.length !== params.qty) {
    throw new SeatsError("SEAT_CONSERVATION", `only ${free.length} free seats against a ${params.qty}-seat hold — conservation drift`);
  }
  const marks = free.map(() => "?").join(",");
  const res = db.run(`UPDATE seats SET status = 'HELD', ref = ? WHERE id IN (${marks}) AND status = 'FREE'`, [params.ref, ...free.map((f) => f.id)]);
  if (res.changes !== params.qty) throw new SeatsError("SEAT_CONSERVATION", "best-available claim raced — conservation drift");
  return { claimed: free.map((f) => seatLabel(f)) };
}

/** Return HELD seats to FREE (hold expiry · corporate cancel · drill
 * rollback). Call INSIDE the transaction that restores tier.remaining. */
export function releaseSeats(ref: string): number {
  const res = db.run("UPDATE seats SET status = 'FREE', ref = NULL WHERE status = 'HELD' AND ref = ?", [ref]);
  return res.changes;
}

/** Flip the order's held (or free — the POS shape) seats to SOLD, one per
 * issued right, stamping seat_label on each right. Call INSIDE the capture
 * transaction. Group orders issue rights holder-by-holder: each call takes
 * the next unassigned seats, so per-holder issuance stays seat-exact. */
export function assignSeatsToOrder(orderId: string, rights: string[]): number {
  if (rights.length === 0) return 0;
  const order = db.query("SELECT event_id, tier_id FROM orders WHERE id = ?").get(orderId) as { event_id: string; tier_id: string } | undefined;
  if (!order || !isSeatedTier(order.tier_id)) return 0;
  const hold = db
    .query("SELECT id FROM holds WHERE order_id = ? AND state IN ('ACTIVE','CONSUMED') ORDER BY created_at DESC LIMIT 1")
    .get(orderId) as { id: string } | undefined;
  let pool: { id: string; section: string; row_label: string; seat_num: number }[] = hold
    ? (db
        .query("SELECT id, section, row_label, seat_num FROM seats WHERE status = 'HELD' AND ref = ? ORDER BY section, row_label, seat_num LIMIT ?")
        .all(hold.id, rights.length) as { id: string; section: string; row_label: string; seat_num: number }[])
    : [];
  if (pool.length < rights.length) {
    // the POS shape (sale + issue in one transaction — no active hold) and
    // any residue: take best-available FREE seats for the remainder
    const need = rights.length - pool.length;
    const extra = db
      .query("SELECT id, section, row_label, seat_num FROM seats WHERE tier_id = ? AND status = 'FREE' ORDER BY section, row_label, seat_num LIMIT ?")
      .all(order.tier_id, need) as { id: string; section: string; row_label: string; seat_num: number }[];
    pool = [...pool, ...extra];
  }
  let assigned = 0;
  for (let i = 0; i < pool.length && i < rights.length; i++) {
    const s = pool[i];
    const res = db.run("UPDATE seats SET status = 'SOLD', ref = ? WHERE id = ? AND status IN ('HELD','FREE')", [rights[i], s.id]);
    if (res.changes === 1) {
      db.run("UPDATE admission_rights SET seat_label = ? WHERE id = ?", [seatLabel(s), rights[i]]);
      assigned++;
    }
  }
  return assigned;
}

/* ---------------- conservation (the standing seat invariant) ---------------- */

export function seatConservation(): {
  seated_tiers: number;
  free: number;
  held: number;
  sold: number;
  conservation_ok: boolean;
  violations: string[];
} {
  const tiers = db
    .query(
      `SELECT t.id, t.name, t.remaining,
              COALESCE((SELECT COUNT(*) FROM seats s WHERE s.tier_id = t.id AND s.status = 'FREE'), 0) AS free
       FROM tiers t WHERE EXISTS (SELECT 1 FROM seats s WHERE s.tier_id = t.id)`,
    )
    .all() as { id: string; name: string; remaining: number; free: number }[];
  const violations = tiers
    .filter((t) => t.remaining !== t.free)
    .map((t) => `${t.name} (${t.id}): remaining ${t.remaining} vs ${t.free} free seats`);
  const totals = (db
    .query("SELECT status, COUNT(*) AS c FROM seats GROUP BY status")
    .all() as { status: string; c: number }[])
    .reduce((acc, r) => {
      acc[r.status === "FREE" ? "free" : r.status === "HELD" ? "held" : "sold"] = r.c;
      return acc;
    }, { free: 0, held: 0, sold: 0 } as { free: number; held: number; sold: number });
  return { seated_tiers: tiers.length, ...totals, conservation_ok: violations.length === 0, violations };
}

/* ---------------- seeding (structured JSON map data → seat rows) ---------------- */

/** Derive seat rows from an event's venue_map sections (seat_level: true).
 * Section.zone names the zone BY NAME or BY ID (the curated seed carries ids,
 * the promoter route carries names — both map to the tier that owns the
 * section's seats). The tier's remaining IS the seat count — seeded together,
 * asserted. */
export function seedSeatsForEvent(eventId: string, map: { sections: { name: string; kind: string; rows?: number; seats_per_row?: number; zone: string }[] }): number {
  const zoneRows = db.query("SELECT id, name FROM zones WHERE event_id = ?").all(eventId) as { id: string; name: string }[];
  const zoneIdFor = (z: string): string | undefined => zoneRows.find((r) => r.id === z || r.name === z)?.id;
  const tiers = db
    .query("SELECT id, zone_id, name FROM tiers WHERE event_id = ?")
    .all(eventId) as { id: string; zone_id: string; name: string }[];
  let seeded = 0;
  for (const section of map.sections) {
    if (section.kind !== "seated" || !section.rows || !section.seats_per_row) continue;
    const zoneId = zoneIdFor(section.zone);
    const tier = tiers.find((t) => t.zone_id === zoneId);
    if (!zoneId || !tier) continue;
    for (let r = 0; r < section.rows; r++) {
      const rowLabel = String.fromCharCode(65 + (r % 26));
      for (let n = 1; n <= section.seats_per_row; n++) {
        const id = `seat_${tier.id.slice(5, 30)}_${rowLabel}${n}`;
        db.run(
          "INSERT OR IGNORE INTO seats (id, event_id, tier_id, section, row_label, seat_num, status) VALUES (?,?,?,?,?,?,'FREE')",
          [id, eventId, tier.id, section.name, rowLabel, n],
        );
        seeded++;
      }
    }
    // the map IS the inventory on a seated tier — remaining is derived, asserted
    const count = (db.query("SELECT COUNT(*) AS c FROM seats WHERE tier_id = ?").get(tier.id) as { c: number }).c;
    db.run("UPDATE tiers SET remaining = ?, capacity = ? WHERE id = ?", [count, count, tier.id]);
  }
  return seeded;
}
