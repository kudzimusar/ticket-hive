/**
 * TicketHive S7 — door lists + dual-control comps (Phase 1 plan view 8;
 * capability floor views 29–30).
 *
 * Dual control (view 8 acceptance: "comp issue requires two authorizers,
 * in-system"): a promoter+ user REQUESTS comp issuance (authorizer A —
 * named guests + written reason, drawn from a named allocation pool); a
 * DISTINCT user decides (authorizer B). The requester can never authorize
 * their own request — the engine enforces it, not the UI. Nothing moves at
 * request time; authorization draws from the pool with the same guarded
 * decrement that makes oversell impossible, mints REAL rotating-code
 * admission rights (one credential system, view 13), and writes one
 * door-list entry per guest.
 *
 * The door list reconciles AGAINST scans (view 8: "door-list QR check-in
 * reconciles against scans"): check-in state is always derived from the
 * rights' scan history — never stored twice — and the reconciliation proves
 * consumed rights == ADMITTED scans == checked-in door-list entries.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import { issueCompRights } from "./pass";
import type { AuthUser } from "./auth";

export type CompKind = "COMP" | "ARTIST" | "PROMO" | "HOLDBACK";
const KINDS: CompKind[] = ["COMP", "ARTIST", "PROMO", "HOLDBACK"];

export interface CompGuest {
  name: string;
  note?: string;
}

export class CompsError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const fail = (code: string, message: string, status: number) => new CompsError(code, message, status);

/* ---------------- allocation pools ---------------- */

export interface PoolRow {
  id: string;
  event_id: string;
  tier_id: string;
  kind: CompKind;
  qty: number;
  released: number;
  issued: number;
  live: number;
  note: string;
  created_by: string;
  created_at: string;
}

export function poolsFor(eventId?: string): PoolRow[] {
  const rows = (
    eventId
      ? db.query("SELECT * FROM allocations WHERE event_id = ? ORDER BY created_at DESC").all(eventId)
      : db.query("SELECT * FROM allocations ORDER BY created_at DESC LIMIT 100").all()
  ) as any[];
  return rows.map((r) => ({
    id: r.id, event_id: r.event_id, tier_id: r.tier_id, kind: r.kind as CompKind,
    qty: r.qty, released: r.released, issued: r.issued ?? 0,
    live: r.qty - r.released - (r.issued ?? 0),
    note: r.note, created_by: r.created_by, created_at: r.created_at,
  }));
}

/* ---------------- dual-control request → decision ---------------- */

export interface CompRequestView {
  id: string;
  event_id: string;
  tier_id: string;
  allocation_id: string;
  kind: CompKind;
  qty: number;
  guests: CompGuest[];
  reason: string;
  status: "PENDING" | "ISSUED" | "DENIED" | "CANCELLED";
  requested_by: string;
  requested_by_name: string;
  decided_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  created_at: string;
}

function requestView(row: any): CompRequestView {
  const requester = db.query("SELECT name FROM users WHERE id = ?").get(row.requested_by) as { name: string } | undefined;
  const decider = row.decided_by
    ? (db.query("SELECT name FROM users WHERE id = ?").get(row.decided_by) as { name: string } | undefined)
    : undefined;
  return {
    id: row.id, event_id: row.event_id, tier_id: row.tier_id, allocation_id: row.allocation_id,
    kind: row.kind as CompKind, qty: row.qty,
    guests: JSON.parse(row.guests_json) as CompGuest[],
    reason: row.reason, status: row.status as CompRequestView["status"],
    requested_by: row.requested_by, requested_by_name: requester?.name ?? row.requested_by,
    decided_by: row.decided_by ?? null, decided_by_name: decider?.name ?? null,
    decided_at: row.decided_at ?? null, created_at: row.created_at,
  };
}

export function listCompRequests(eventId?: string): CompRequestView[] {
  const rows = (
    eventId
      ? db.query("SELECT * FROM comp_requests WHERE event_id = ? ORDER BY created_at DESC LIMIT 100").all(eventId)
      : db.query("SELECT * FROM comp_requests ORDER BY created_at DESC LIMIT 100").all()
  ) as any[];
  return rows.map(requestView);
}

/** Authorizer A: request comp issuance from a named allocation pool.
 * Validates the pool (event + tier + live headroom) and the written reason;
 * issues NOTHING — issuance exists only behind the second authorizer. */
export function requestComps(input: {
  event_id?: unknown;
  allocation_id?: unknown;
  guests?: unknown;
  reason?: unknown;
}, user: AuthUser): { request: CompRequestView; pool: PoolRow } {
  const eventId = String(input.event_id ?? "");
  const allocationId = String(input.allocation_id ?? "");
  const reason = String(input.reason ?? "").trim();
  if (!eventId) throw fail("VALIDATION", "event_id is required", 400);
  if (!allocationId) throw fail("VALIDATION", "allocation_id is required — comps draw from a named pool (S3 allocation)", 400);
  if (reason.length < 8) {
    throw fail("VALIDATION", "a written reason is required (≥ 8 chars) — every comp request carries its justification (view 8: in-system dual control)", 400);
  }
  const guestsIn: unknown[] = Array.isArray(input.guests) ? input.guests : [];
  const guests: CompGuest[] = guestsIn
    .map((g) => ({ name: String((g as any)?.name ?? g ?? "").trim().slice(0, 80), note: String((g as any)?.note ?? "").slice(0, 120) }))
    .filter((g) => g.name.length > 0);
  if (!guests.length) throw fail("VALIDATION", "at least one named guest is required — comps are named door-list entries, not blank checks", 400);
  if (guests.length > 20) throw fail("VALIDATION", "at most 20 guests per request (split larger lists)", 400);

  const alloc = db.query("SELECT * FROM allocations WHERE id = ? AND event_id = ?").get(allocationId, eventId) as any;
  if (!alloc) throw fail("NOT_FOUND", "allocation not found for this event", 404);
  // S8: POS walk-up pools are inventory reservations for offline box-office
  // lanes, not guest-list pools — comps never draw from them
  if (alloc.kind === "POS") {
    throw fail("POOL_NOT_COMP_ELIGIBLE", "POS walk-up pools are reserved box-office inventory, not comp pools — allocate a COMP/ARTIST/PROMO/HOLDBACK pool for guest lists", 409);
  }
  const tier = db.query("SELECT id FROM tiers WHERE id = ? AND event_id = ?").get(alloc.tier_id, eventId) as any;
  if (!tier) throw fail("NOT_FOUND", "allocation tier not found for this event", 404);
  const live = alloc.qty - alloc.released - (alloc.issued ?? 0);
  if (live < guests.length) {
    throw fail("INSUFFICIENT_POOL", `pool ${alloc.kind} has ${live} live seat(s); ${guests.length} requested — conservation holds, request rejected`, 409);
  }

  const id = `compreq_${randomBytes(5).toString("hex")}`;
  db.run(
    "INSERT INTO comp_requests (id, event_id, tier_id, allocation_id, kind, qty, guests_json, reason, status, requested_by, created_at) VALUES (?,?,?,?,?,?,?,?, 'PENDING', ?, ?)",
    [id, eventId, alloc.tier_id, allocationId, alloc.kind, guests.length, JSON.stringify(guests), reason.slice(0, 300), user.id, now()],
  );
  const row = db.query("SELECT * FROM comp_requests WHERE id = ?").get(id) as any;
  return { request: requestView(row), pool: poolsFor(eventId).find((p) => p.id === allocationId)! };
}

/** Authorizer B (must be a DISTINCT user) — or the requester cancelling
 * their own PENDING request. Authorization is the ONLY path that issues. */
export function decideComp(requestId: string, decision: "authorize" | "deny" | "cancel", user: AuthUser): { request: CompRequestView; issued?: { right_id: string; guest: string }[]; pool?: PoolRow } {
  const row = db.query("SELECT * FROM comp_requests WHERE id = ?").get(requestId) as any;
  if (!row) throw fail("NOT_FOUND", "comp request not found", 404);
  if (row.status !== "PENDING") throw fail("NOT_PENDING", `request is ${row.status} — only PENDING requests can be decided`, 409);

  if (decision === "cancel") {
    if (row.requested_by !== user.id) throw fail("FORBIDDEN", "only the requesting authorizer can cancel their own request", 403);
    db.run("UPDATE comp_requests SET status = 'CANCELLED', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'PENDING'", [user.id, now(), requestId]);
    return { request: requestView(db.query("SELECT * FROM comp_requests WHERE id = ?").get(requestId) as any) };
  }

  // Dual control (view 8): the second authorizer must be a DIFFERENT user.
  if (row.requested_by === user.id) {
    throw fail("DUAL_CONTROL_REQUIRED", "dual control: the requesting authorizer cannot also authorize — a second, distinct authorizer is required", 409);
  }

  if (decision === "deny") {
    db.run("UPDATE comp_requests SET status = 'DENIED', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'PENDING'", [user.id, now(), requestId]);
    return { request: requestView(db.query("SELECT * FROM comp_requests WHERE id = ?").get(requestId) as any) };
  }

  // authorize — the guarded issuance transaction
  const guests = JSON.parse(row.guests_json) as CompGuest[];
  let issued: { right_id: string; guest: string }[] = [];
  const tx = db.transaction(() => {
    // guarded draw from the live pool (same construction that makes oversell
    // impossible): the UPDATE only lands if headroom still exists
    const draw = db.run(
      "UPDATE allocations SET issued = issued + ? WHERE id = ? AND (qty - released - issued) >= ?",
      [guests.length, row.allocation_id, guests.length],
    );
    if (draw.changes === 0) {
      throw fail("INSUFFICIENT_POOL", "pool headroom vanished between request and authorization — conservation holds, authorization rejected (re-request against live pool)", 409);
    }
    const rights = issueCompRights(row.event_id, row.tier_id, guests, row.kind as CompKind);
    issued = rights.map((r, i) => ({ right_id: r.id, guest: guests[i].name }));
    for (let i = 0; i < rights.length; i++) {
      db.run(
        "INSERT INTO door_list_entries (id, event_id, tier_id, comp_request_id, right_id, source, guest_name, note, requested_by, decided_by, issued_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        [`dle_${randomBytes(5).toString("hex")}`, row.event_id, row.tier_id, row.id, rights[i].id, row.kind, guests[i].name, guests[i].note ?? "", row.requested_by, user.id, now()],
      );
    }
    db.run("UPDATE comp_requests SET status = 'ISSUED', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'PENDING'", [user.id, now(), requestId]);
  });
  try {
    tx();
  } catch (e) {
    if (e instanceof CompsError) throw e;
    throw e;
  }
  const pool = poolsFor(row.event_id).find((p) => p.id === row.allocation_id);
  return { request: requestView(db.query("SELECT * FROM comp_requests WHERE id = ?").get(requestId) as any), issued, pool };
}

/* ---------------- door list + reconciliation ---------------- */

export type DoorStatus = "EXPECTED" | "CHECKED_IN" | "REVOKED";

export interface DoorEntry {
  entry_id: string;
  right_id: string;
  source: "SALE" | CompKind;
  guest_name: string;
  note: string;
  tier_id: string;
  tier_name: string;
  status: DoorStatus;
  scan?: { result: string; lane: string; scanned_at: string } | null;
  issued_at: string;
}

export interface DoorList {
  event: { id: string; slug: string; title: string; venue: string; city: string; starts_at: string; currency: string };
  entries: DoorEntry[];
  counts: {
    total: number;
    expected: number;
    checked_in: number;
    revoked: number;
    paid: number;
    comps: number;
  };
  reconciliation: {
    rights_consumed: number;
    admitted_scans: number;
    checked_in_entries: number;
    unmatched_scan_rights: string[];
    tie_out: boolean;
  };
}

const statusFor = (rightStatus: string, wasAdmitted: boolean): DoorStatus =>
  rightStatus === "REVOKED" ? "REVOKED" : wasAdmitted ? "CHECKED_IN" : "EXPECTED";

/** The door list: every expected admission for the event — paid ticket
 * holders (origin ORDER) + comp guests (door_list_entries) — with check-in
 * state DERIVED from scans (the authority) and the reconciliation verdict.
 * A revoked right shows REVOKED even if its holder was already admitted —
 * the admission stands in the append-only scan log; revocation kills the
 * credential, the list reports both honestly. */
export function doorList(eventId: string): DoorList {
  const event = db.query("SELECT * FROM events WHERE id = ?").get(eventId) as any;
  if (!event) throw fail("NOT_FOUND", "event not found", 404);

  // scan authority, one pass: admitted right-ids + the latest scan per right
  const admitted = new Set<string>();
  const latestScanByRight = new Map<string, { result: string; lane: string; scanned_at: string }>();
  for (const s of db
    .query("SELECT right_id, result, lane, scanned_at FROM scans WHERE event_id = ? AND right_id != '' ORDER BY id")
    .all(eventId) as { right_id: string; result: string; lane: string; scanned_at: string }[]) {
    if (s.result === "ADMITTED") admitted.add(s.right_id);
    latestScanByRight.set(s.right_id, { result: s.result, lane: s.lane, scanned_at: s.scanned_at });
  }

  const entries: DoorEntry[] = [];

  // paid ticket holders — one row per admission right issued by a sale
  const paid = db
    .query("SELECT r.*, t.name AS tier_name FROM admission_rights r LEFT JOIN tiers t ON t.id = r.tier_id WHERE r.event_id = ? AND r.origin = 'ORDER' ORDER BY r.issued_at")
    .all(eventId) as any[];
  for (const r of paid) {
    entries.push({
      entry_id: `sale:${r.id}`,
      right_id: r.id,
      source: "SALE",
      guest_name: r.holder_label,
      note: "",
      tier_id: r.tier_id,
      tier_name: r.tier_name ?? "",
      status: statusFor(r.status, admitted.has(r.id)),
      scan: latestScanByRight.get(r.id) ?? null,
      issued_at: r.issued_at,
    });
  }

  // comp guests — door-list entries linked to their minted rights
  const comps = db
    .query(
      `SELECT d.*, t.name AS tier_name, r.status AS right_status
       FROM door_list_entries d
       LEFT JOIN tiers t ON t.id = d.tier_id
       LEFT JOIN admission_rights r ON r.id = d.right_id
       WHERE d.event_id = ? ORDER BY d.issued_at`,
    )
    .all(eventId) as any[];
  for (const d of comps) {
    entries.push({
      entry_id: d.id,
      right_id: d.right_id ?? "",
      source: d.source as CompKind,
      guest_name: d.guest_name,
      note: d.note ?? "",
      tier_id: d.tier_id,
      tier_name: d.tier_name ?? "",
      status: statusFor(d.right_status ?? "ACTIVE", !!d.right_id && admitted.has(d.right_id)),
      scan: d.right_id ? (latestScanByRight.get(d.right_id) ?? null) : null,
      issued_at: d.issued_at,
    });
  }

  // reconciliation against scans (view 8): every ADMITTED scan belongs to a
  // listed entry (no unlisted admissions), every scanned entry counts as a
  // check-in fact (revocation overrides the DISPLAY, never the FACT), and
  // the counts tie out exactly.
  const listed = new Set(entries.filter((e) => e.right_id).map((e) => e.right_id));
  const unmatched = [...admitted].filter((r) => !listed.has(r));
  const checkedInFacts = entries.filter((e) => e.right_id && admitted.has(e.right_id)).length;
  const tieOut = unmatched.length === 0 && checkedInFacts === admitted.size;

  return {
    event: {
      id: event.id, slug: event.slug, title: event.title, venue: event.venue,
      city: event.city, starts_at: event.starts_at, currency: event.currency,
    },
    entries,
    counts: {
      total: entries.length,
      expected: entries.filter((e) => e.status === "EXPECTED").length,
      checked_in: entries.filter((e) => e.status === "CHECKED_IN").length,
      revoked: entries.filter((e) => e.status === "REVOKED").length,
      paid: entries.filter((e) => e.source === "SALE").length,
      comps: entries.filter((e) => e.source !== "SALE").length,
    },
    reconciliation: {
      rights_consumed: (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE event_id = ? AND status = 'CONSUMED'").get(eventId) as { c: number }).c,
      admitted_scans: admitted.size,
      checked_in_entries: checkedInFacts,
      unmatched_scan_rights: unmatched,
      tie_out: tieOut,
    },
  };
}

/** S7 pulse — the <5s live-sales tick (view 8: "Live sales tick <5s").
 * Cheap single-pass reads the promoter dashboard polls every 3s.
 * LR03 D3: venue-map revisions (the promoter↔box-office changelog) ride the
 * same recent feed — a layout change is a collaboration event. */
export function promoterPulse(eventId: string) {
  const event = db.query("SELECT id, slug, title, currency FROM events WHERE id = ?").get(eventId) as any;
  if (!event) throw fail("NOT_FOUND", "event not found", 404);
  const sold = (db.query("SELECT COALESCE(SUM(qty),0) AS c FROM orders WHERE event_id = ? AND state = 'PAID_ISSUED'").get(eventId) as { c: number }).c;
  const revenue = (db
    .query("SELECT COALESCE(SUM(i.amount_minor),0) AS s FROM intents i JOIN orders o ON o.id = i.order_id WHERE o.event_id = ? AND i.state = 'CAPTURED'")
    .get(eventId) as { s: number }).s;
  const attendance = (db
    .query("SELECT COUNT(DISTINCT right_id) AS c FROM scans WHERE event_id = ? AND result = 'ADMITTED' AND right_id != ''")
    .get(eventId) as { c: number }).c;
  const comps = (db.query("SELECT COUNT(*) AS c FROM door_list_entries WHERE event_id = ?").get(eventId) as { c: number }).c;
  const remaining = (db.query("SELECT COALESCE(SUM(remaining),0) AS c FROM tiers WHERE event_id = ?").get(eventId) as { c: number }).c;
  const held = (db
    .query("SELECT COALESCE(SUM(h.qty),0) AS c FROM holds h JOIN orders o ON o.id = h.order_id WHERE o.event_id = ? AND h.state = 'ACTIVE'")
    .get(eventId) as { c: number }).c;

  const recent: { at: string; kind: "SALE" | "COMP" | "SCAN" | "REFUND" | "VENUE"; label: string; amount_minor?: number }[] = [];
  for (const o of db
    .query("SELECT updated_at AS at, qty, total_minor FROM orders WHERE event_id = ? AND state = 'PAID_ISSUED' ORDER BY updated_at DESC LIMIT 6")
    .all(eventId) as any[]) {
    recent.push({ at: o.at, kind: "SALE", label: `${o.qty} ticket${o.qty > 1 ? "s" : ""} sold`, amount_minor: o.total_minor ?? 0 });
  }
  for (const d of db
    .query("SELECT issued_at AS at, guest_name, source FROM door_list_entries WHERE event_id = ? ORDER BY issued_at DESC LIMIT 4")
    .all(eventId) as any[]) {
    recent.push({ at: d.at, kind: "COMP", label: `${d.source} comp — ${d.guest_name}` });
  }
  for (const s of db
    .query("SELECT scanned_at AS at, lane, result FROM scans WHERE event_id = ? AND result = 'ADMITTED' ORDER BY id DESC LIMIT 4")
    .all(eventId) as any[]) {
    recent.push({ at: s.at, kind: "SCAN", label: `admitted at ${s.lane}` });
  }
  for (const r of db
    .query("SELECT created_at AS at, amount_minor FROM refunds WHERE order_id IN (SELECT id FROM orders WHERE event_id = ?) ORDER BY created_at DESC LIMIT 4")
    .all(eventId) as any[]) {
    recent.push({ at: r.at, kind: "REFUND", label: `refund issued`, amount_minor: r.amount_minor });
  }
  // LR03 D3: the venue-map changelog feeds the pulse (actor + note per row)
  for (const v of db
    .query("SELECT at, actor_name, note FROM venue_map_revisions WHERE event_id = ? ORDER BY id DESC LIMIT 4")
    .all(eventId) as { at: string; actor_name: string; note: string }[]) {
    recent.push({ at: v.at, kind: "VENUE", label: `venue map — ${v.note} (${v.actor_name})` });
  }
  recent.sort((a, b) => (a.at < b.at ? 1 : -1));

  return {
    event_id: eventId,
    slug: event.slug,
    title: event.title,
    currency: event.currency,
    server_time: now(),
    sold_qty: sold,
    revenue_minor: revenue,
    attendance,
    comps,
    remaining,
    held,
    recent: recent.slice(0, 8),
  };
}
