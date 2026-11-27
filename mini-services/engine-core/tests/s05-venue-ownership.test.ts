/**
 * S05 — venue ownership & map-conservation negative tests.
 * LR05 (2026-11-26) §4, Task 5-b INDEPENDENT review battery.
 *
 * Independently reproduces, against the REAL HTTP route wall:
 *  · cross-promoter isolation (403 FORBIDDEN on GET+PUT of another
 *    promoter's venue-map surface),
 *  · first-write ownership (event_owners claim at first PUT, races 403),
 *  · optimistic concurrency (stale base_revision → 409
 *    VENUE_MAP_REVISION_CONFLICT, never a silent overwrite),
 *  · the engagement guard (409 VENUE_MAP_LOCKED — the conservation
 *    precondition) and inventory conservation across accepted edits.
 *
 * Harness: isolated fixture DB + port (tests/README.md rules 1–4). The
 * engine is imported dynamically AFTER the env overrides; the db handle
 * below is the SAME in-process instance the routes use.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s05.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3024";
// LR05 remediation posture: this battery drives the seeded demo cast
// (demo-promoter, demo-loi-01, demo-staff, demo-admin) — the documented
// dev-rig opt-in (S01 fix). The default posture is what s01/s03-spoof
// certify.
process.env.ENGINE_DEMO_TOKENS = process.env.ENGINE_DEMO_TOKENS ?? "1";

import { rmSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;

await import("../src/index"); // boots schema + seedIfEmpty + Bun.serve
// the db handle MUST be a dynamic import too — a static one would hoist above
// the env overrides and boot the LIVE port/DB (found the hard way: EADDRINUSE)
const { db } = await import("../src/db");
import { test, expect } from "bun:test";

/* ---- the seeded demo cast (seed.ts:638–650 — static demo tokens) ---- */
const PROMOTER_A = "demo-promoter"; // u_promoter — the claimant
const PROMOTER_B = "demo-loi-01"; //  u_loi_01   — a DIFFERENT promoter
const STAFF = "demo-staff"; //      u_staff
const ADMIN = "demo-admin"; //      u_admin
const FAN = "demo-fan"; //          u_fan

const auth = (token?: string): Record<string, string> =>
  token ? { authorization: `Bearer ${token}` } : {};

const putMap = (slug: string, token: string | undefined, body: unknown) =>
  fetch(`${base}/api/promoter/events/${slug}/venue-map`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...auth(token) },
    body: JSON.stringify(body),
  });
const getMap = (slug: string, token?: string) =>
  fetch(`${base}/api/promoter/events/${slug}/venue-map`, { headers: auth(token) });
const body = async (r: Response) => (await r.json()) as Record<string, any>;

/* ---- fixture state helpers (read the engine's own tables directly) ---- */
const mapJson = (slug: string) =>
  (db.query("SELECT venue_map_json FROM events WHERE slug = ?").get(slug) as { venue_map_json: string }).venue_map_json;
const revisionCount = (slug: string) =>
  (db
    .query("SELECT COUNT(*) AS c FROM venue_map_revisions r JOIN events e ON e.id = r.event_id WHERE e.slug = ?")
    .get(slug) as { c: number }).c;
const revisionSeq = (slug: string) =>
  (db
    .query("SELECT COALESCE(MAX(r.id),0) AS s FROM venue_map_revisions r JOIN events e ON e.id = r.event_id WHERE e.slug = ?")
    .get(slug) as { s: number }).s;
const ownerOf = (slug: string) =>
  db
    .query("SELECT owner_id, owner_name FROM event_owners o JOIN events e ON e.id = o.event_id WHERE e.slug = ?")
    .get(slug) as { owner_id: string; owner_name: string } | undefined;
const tierSums = (slug: string) =>
  db
    .query(
      "SELECT COALESCE(SUM(remaining),0) AS remaining, COALESCE(SUM(capacity),0) AS capacity FROM tiers t JOIN events e ON e.id = t.event_id WHERE e.slug = ?",
    )
    .get(slug) as { remaining: number; capacity: number };
const freeSeats = (slug: string) =>
  (db
    .query("SELECT COUNT(*) AS c FROM seats s JOIN events e ON e.id = s.event_id WHERE e.slug = ? AND s.status = 'FREE'")
    .get(slug) as { c: number }).c;
const heldSeats = (slug: string) =>
  (db
    .query("SELECT COUNT(*) AS c FROM seats s JOIN events e ON e.id = s.event_id WHERE e.slug = ? AND s.status = 'HELD'")
    .get(slug) as { c: number }).c;

const gaMap = (id: string, name: string) => ({
  version: 1,
  kind: "ga" as const,
  sections: [{ id, name, kind: "ga" as const, zone: name }],
});

/* VIRGIN houses (zero orders/holds/rights on the fresh fixture): */
const VIRGIN_GA = "harare-afrobeat-nights"; // GA, tier-driven
const VIRGIN_GA_2 = "jacaranda-music-festival"; // GA, virgin — the first-write race
const VIRGIN_SEATED = "harare-jazz-lounge"; // seat-level house (256 FREE seats)
/* ENGAGED house (corporate demo book: 3 orders, ACTIVE+CONSUMED+EXPIRED
 * holds, 10 ACTIVE admission rights): */
const ENGAGED = "african-stars-tour-harare";

/* =====================================================================
 * 1. auth wall — 401 / 403 (RBAC) before any ownership logic
 * ===================================================================== */

test("S05.01 unauthenticated PUT on the venue-map surface is 401", async () => {
  const res = await putMap(VIRGIN_GA, undefined, { base_revision: 0, venue_map: gaMap("g0", "Anon") });
  expect(res.status).toBe(401);
  const b = await body(res);
  expect(b.error).toBe("UNAUTHORIZED");
  // zero side effects: nobody claimed, no revision
  expect(ownerOf(VIRGIN_GA)).toBeNull();
  expect(revisionCount(VIRGIN_GA)).toBe(0);
});

test("S05.02 fan-role PUT is 403 at the RBAC wall (no claim, no revision)", async () => {
  const res = await putMap(VIRGIN_GA, FAN, { base_revision: 0, venue_map: gaMap("g0", "Fan Zone") });
  expect(res.status).toBe(403);
  const b = await body(res);
  expect(b.error).toBe("FORBIDDEN");
  expect(b.required_role).toBe("promoter");
  expect(ownerOf(VIRGIN_GA)).toBeNull();
  expect(revisionCount(VIRGIN_GA)).toBe(0);
});

test("S05.03 fan-role GET of the venue-map surface is 403 (map console is promoter-class)", async () => {
  const res = await getMap(VIRGIN_GA, FAN);
  expect(res.status).toBe(403);
});

/* =====================================================================
 * 2. first-write ownership (event_owners claim) + cross-promoter 403
 * ===================================================================== */

test("S05.04 first PUT claims the unowned house: 200 + owner row + revision 1", async () => {
  const before = mapJson(VIRGIN_GA);
  const res = await putMap(VIRGIN_GA, PROMOTER_A, { base_revision: 0, venue_map: gaMap("ga-a", "Main Floor A") });
  expect(res.status).toBe(200);
  const b = await body(res);
  expect(b.owner).toMatchObject({ owner_id: "u_promoter" });
  expect(ownerOf(VIRGIN_GA)?.owner_id).toBe("u_promoter");
  expect(revisionCount(VIRGIN_GA)).toBe(1);
  expect(b.revision_seq).toBe(revisionSeq(VIRGIN_GA));
  // the map actually replaced (editability of the surface under test)
  expect(mapJson(VIRGIN_GA)).not.toBe(before);
  // inventory untouched by a GA map-only PUT (tiers kept)
  expect(tierSums(VIRGIN_GA)).toEqual({ remaining: 450, capacity: 450 });
});

test("S05.05 cross-promoter PUT on an owned house is 403 with ZERO state delta", async () => {
  const mapBefore = mapJson(VIRGIN_GA);
  const revBefore = revisionCount(VIRGIN_GA);
  const seqBefore = revisionSeq(VIRGIN_GA);
  const tiersBefore = tierSums(VIRGIN_GA);
  const res = await putMap(VIRGIN_GA, PROMOTER_B, { base_revision: seqBefore, venue_map: gaMap("ga-b", "Hostile Floor") });
  expect(res.status).toBe(403);
  const b = await body(res);
  expect(b.error).toBe("FORBIDDEN");
  // byte-identical survivor: B's map did NOT land
  expect(mapJson(VIRGIN_GA)).toBe(mapBefore);
  expect(revisionCount(VIRGIN_GA)).toBe(revBefore);
  expect(ownerOf(VIRGIN_GA)?.owner_id).toBe("u_promoter");
  expect(tierSums(VIRGIN_GA)).toEqual(tiersBefore);
});

test("S05.06 cross-promoter GET is 403; staff and admin retain the collaboration READ", async () => {
  const bGet = await getMap(VIRGIN_GA, PROMOTER_B);
  expect(bGet.status).toBe(403);
  expect((await body(bGet)).error).toBe("FORBIDDEN");

  const staffGet = await getMap(VIRGIN_GA, STAFF);
  expect(staffGet.status).toBe(200);
  const adminGet = await getMap(VIRGIN_GA, ADMIN);
  expect(adminGet.status).toBe(200);
  const ownerGet = await getMap(VIRGIN_GA, PROMOTER_A);
  expect(ownerGet.status).toBe(200);
});

test("S05.07 staff canNOT write an owned map (write scope is owner|admin)", async () => {
  const mapBefore = mapJson(VIRGIN_GA);
  const res = await putMap(VIRGIN_GA, STAFF, { base_revision: revisionSeq(VIRGIN_GA), venue_map: gaMap("ga-s", "Staff Floor") });
  expect(res.status).toBe(403);
  expect((await body(res)).error).toBe("FORBIDDEN");
  expect(mapJson(VIRGIN_GA)).toBe(mapBefore);
  expect(ownerOf(VIRGIN_GA)?.owner_id).toBe("u_promoter");
});

/* =====================================================================
 * 3. optimistic concurrency (base_revision) — 409, never silent overwrite
 * ===================================================================== */

test("S05.08 stale base_revision PUT is 409 VENUE_MAP_REVISION_CONFLICT, zero delta", async () => {
  const seq = revisionSeq(VIRGIN_GA); // current (after the claim PUT)
  // a successful edit advances the revision first
  const ok = await putMap(VIRGIN_GA, PROMOTER_A, { base_revision: seq, venue_map: gaMap("ga-a2", "Main Floor A2") });
  expect(ok.status).toBe(200);
  const mapAfterEdit = mapJson(VIRGIN_GA);
  const revAfterEdit = revisionCount(VIRGIN_GA);
  const tiersAfterEdit = tierSums(VIRGIN_GA);

  // now the STALE retry (the classic lost-update attempt)
  const res = await putMap(VIRGIN_GA, PROMOTER_A, { base_revision: seq, venue_map: gaMap("ga-stale", "Stale Floor") });
  expect(res.status).toBe(409);
  const b = await body(res);
  expect(b.error).toBe("VENUE_MAP_REVISION_CONFLICT");
  expect(String(b.message)).toContain("base revision");
  expect(mapJson(VIRGIN_GA)).toBe(mapAfterEdit); // winner byte-identical survivor
  expect(revisionCount(VIRGIN_GA)).toBe(revAfterEdit);
  expect(tierSums(VIRGIN_GA)).toEqual(tiersAfterEdit);
});

test("S05.09 missing / non-integer base_revision is 400 VALIDATION before any write", async () => {
  for (const bad of [undefined, "x", -1, 1.5]) {
    const payload: Record<string, unknown> = { venue_map: gaMap("ga-nov", "No Base") };
    if (bad !== undefined) payload.base_revision = bad;
    const res = await putMap(VIRGIN_GA, PROMOTER_A, payload);
    expect(res.status).toBe(400);
    expect((await body(res)).error).toBe("VALIDATION");
  }
  expect(revisionCount(VIRGIN_GA)).toBe(2); // unchanged by the 400s
});

test("S05.10 concurrent competing PUTs (same owner, same base): exactly one 200 + one 409", async () => {
  const seq = revisionSeq(VIRGIN_GA);
  const mapX = gaMap("race-x", "Race X");
  const mapY = gaMap("race-y", "Race Y");
  const [rx, ry] = await Promise.all([
    putMap(VIRGIN_GA, PROMOTER_A, { base_revision: seq, venue_map: mapX }),
    putMap(VIRGIN_GA, PROMOTER_A, { base_revision: seq, venue_map: mapY }),
  ]);
  const statuses = [rx.status, ry.status].sort();
  expect(statuses).toEqual([200, 409]);
  const loserBody = await body(rx.status === 409 ? rx : ry);
  expect(loserBody.error).toBe("VENUE_MAP_REVISION_CONFLICT");
  // exactly ONE revision row landed for this race
  expect(revisionCount(VIRGIN_GA)).toBe(seq + 1);
  // the map that survives is the WINNER's, byte-identical — the loser did not overwrite it
  const winnerMap = rx.status === 200 ? mapX : mapY;
  const stored = JSON.parse(mapJson(VIRGIN_GA));
  expect(stored.sections).toEqual(winnerMap.sections);
  expect(stored.kind).toBe("ga");
});

/* =====================================================================
 * 4. first-write race between TWO DIFFERENT promoters (unowned house)
 * ===================================================================== */

test("S05.11 concurrent first-write claims: exactly one 200, the other 403 — single owner, single revision", async () => {
  expect(ownerOf(VIRGIN_GA_2)).toBeNull(); // virgin, unowned
  const [ra, rb] = await Promise.all([
    putMap(VIRGIN_GA_2, PROMOTER_A, { base_revision: 0, venue_map: gaMap("own-a", "Claim A") }),
    putMap(VIRGIN_GA_2, PROMOTER_B, { base_revision: 0, venue_map: gaMap("own-b", "Claim B") }),
  ]);
  const statuses = [ra.status, rb.status].sort();
  expect(statuses).toEqual([200, 403]);
  const loserBody = await body(ra.status === 403 ? ra : rb);
  expect(loserBody.error).toBe("FORBIDDEN");
  // first-write ownership: exactly ONE owner row, the 200's principal
  const owner = ownerOf(VIRGIN_GA_2);
  expect(owner).toBeDefined();
  const winnerToken = ra.status === 200 ? PROMOTER_A : PROMOTER_B;
  const winnerId = winnerToken === PROMOTER_A ? "u_promoter" : "u_loi_01";
  expect(owner!.owner_id).toBe(winnerId);
  // exactly one revision row; the surviving map is the winner's payload
  expect(revisionCount(VIRGIN_GA_2)).toBe(1);
  const winnerMap = ra.status === 200 ? gaMap("own-a", "Claim A") : gaMap("own-b", "Claim B");
  expect(JSON.parse(mapJson(VIRGIN_GA_2)).sections).toEqual(winnerMap.sections);
  // the loser cannot read it either (it is now the winner's console)
  const loserGet = await getMap(VIRGIN_GA_2, winnerToken === PROMOTER_A ? PROMOTER_B : PROMOTER_A);
  expect(loserGet.status).toBe(403);
});

/* =====================================================================
 * 5. the engagement guard (VENUE_MAP_LOCKED) — the conservation precondition
 * ===================================================================== */

test("S05.12 PUT on an ENGAGED house is 409 VENUE_MAP_LOCKED, zero state delta", async () => {
  // fixture proof of engagement (corporate demo book on the fresh seed)
  const engagement = db
    .query(
      `SELECT
        (SELECT COUNT(*) FROM orders o WHERE o.event_id = e.id) AS orders,
        (SELECT COUNT(*) FROM holds h WHERE h.event_id = e.id) AS holds,
        (SELECT COUNT(*) FROM admission_rights r WHERE r.event_id = e.id) AS rights
       FROM events e WHERE e.slug = ?`,
    )
    .get(ENGAGED) as { orders: number; holds: number; rights: number };
  expect(engagement.orders).toBeGreaterThan(0);
  expect(engagement.rights).toBeGreaterThan(0);

  const mapBefore = mapJson(ENGAGED);
  const tiersBefore = tierSums(ENGAGED);
  const res = await putMap(ENGAGED, PROMOTER_B, { base_revision: 0, venue_map: gaMap("eng-x", "Hostile Replace") });
  expect(res.status).toBe(409);
  const b = await body(res);
  expect(b.error).toBe("VENUE_MAP_LOCKED");
  expect(String(b.message)).toContain("engagement");
  // zero delta: map, tiers, and the rights that block the edit all survive
  expect(mapJson(ENGAGED)).toBe(mapBefore);
  expect(tierSums(ENGAGED)).toEqual(tiersBefore);
});

/* =====================================================================
 * 6. inventory conservation through an ACCEPTED seat-level map edit
 * ===================================================================== */

test("S05.13 seat-level map replacement regenerates inventory conservation (remaining == FREE seats)", async () => {
  // the owner claims the jazz house first
  const claim = await putMap(VIRGIN_SEATED, PROMOTER_A, {
    base_revision: 0,
    venue_map: {
      version: 1,
      kind: "seated",
      seat_level: true,
      sections: [
        { id: "gc", name: "Golden Circle", kind: "seated", rows: 4, seats_per_row: 10, zone: "Golden Circle" },
        { id: "st", name: "Stalls", kind: "seated", rows: 5, seats_per_row: 10, zone: "Stalls" },
        { id: "bl", name: "Balcony", kind: "seated", rows: 3, seats_per_row: 10, zone: "Balcony" },
      ],
    },
  });
  expect(claim.status).toBe(200);
  const claimBody = await body(claim);
  expect(claimBody.seats_seeded).toBe(40 + 50 + 30);

  // the map IS the inventory: per-tier remaining == its FREE seat count
  const perTier = db
    .query(
      `SELECT t.id, t.remaining,
        (SELECT COUNT(*) FROM seats s WHERE s.tier_id = t.id AND s.status = 'FREE') AS free
       FROM tiers t JOIN events e ON e.id = t.event_id WHERE e.slug = ?`,
    )
    .all(VIRGIN_SEATED) as { id: string; remaining: number; free: number }[];
  expect(perTier).toHaveLength(3);
  for (const t of perTier) expect(t.remaining).toBe(t.free);
  expect(freeSeats(VIRGIN_SEATED)).toBe(120);
  expect(tierSums(VIRGIN_SEATED).remaining).toBe(120);

  // the engine's OWN conservation surfaces (as admin — the ops posture)
  const stats = await (await fetch(`${base}/api/ops/stats`, { headers: auth(ADMIN) })).json();
  expect(stats.engine.seat_conservation_ok).toBe(true);
  expect(stats.engine.inventory_integrity.capacity_consistent).toBe(true);
  expect(stats.engine.negative_inventory_rows).toBe(0);
});

test("S05.14 the moment a seat moves the map LOCKS: PUT after a hold is 409 with the hold intact", async () => {
  // engagement: fan A picks 2 explicit Stalls seats and holds them
  const stallsTier = (db.query("SELECT t.id FROM tiers t JOIN events e ON e.id = t.event_id WHERE e.slug = ? AND t.name = 'Stalls'").get(VIRGIN_SEATED) as { id: string }).id;
  const picks = (db
    .query("SELECT id FROM seats WHERE tier_id = ? AND status = 'FREE' ORDER BY section, row_label, seat_num LIMIT 2")
    .all(stallsTier) as { id: string }[]).map((r) => r.id);
  const orderRes = await fetch(`${base}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", ...auth(FAN) },
    body: JSON.stringify({ slug: VIRGIN_SEATED, tier_id: stallsTier, seat_ids: picks, device_token: "s05-engage-dev" }),
  });
  expect(orderRes.status).toBe(201);
  const order = (await orderRes.json()) as { order: { order_id: string } };
  const captcha = await (await fetch(`${base}/api/captcha`)).json();
  const answer = Number((captcha.question as string).split("+")[0]) + Number((captcha.question as string).split("+")[1].split("=")[0]);
  const holdRes = await fetch(`${base}/api/holds`, {
    method: "POST",
    headers: { "content-type": "application/json", ...auth(FAN) },
    body: JSON.stringify({ order_id: order.order.order_id, captcha_id: captcha.captcha_id, captcha_answer: answer }),
  });
  expect(holdRes.status).toBe(201);
  expect(heldSeats(VIRGIN_SEATED)).toBe(2);

  // the owner re-PUTs with a CORRECT fresh base revision — still 409 LOCKED
  const seq = revisionSeq(VIRGIN_SEATED);
  const mapBefore = mapJson(VIRGIN_SEATED);
  const tiersBefore = tierSums(VIRGIN_SEATED);
  const res = await putMap(VIRGIN_SEATED, PROMOTER_A, {
    base_revision: seq,
    venue_map: {
      version: 1,
      kind: "seated",
      seat_level: true,
      sections: [{ id: "gc", name: "Golden Circle", kind: "seated", rows: 6, seats_per_row: 12, zone: "Golden Circle" }],
    },
  });
  expect(res.status).toBe(409);
  const b = await body(res);
  expect(b.error).toBe("VENUE_MAP_LOCKED");
  // the fan's seats are NOT touched: still HELD, map/tiers byte-identical
  expect(heldSeats(VIRGIN_SEATED)).toBe(2);
  const stallsFree = (
    db
      .query("SELECT COUNT(*) AS c FROM seats s JOIN events e ON e.id = s.event_id WHERE e.slug = ? AND s.tier_id = ? AND s.status = 'FREE'")
      .get(VIRGIN_SEATED, stallsTier) as { c: number }
  ).c;
  expect(stallsFree).toBe(48); // 50 Stalls seats − the 2 held
  expect(freeSeats(VIRGIN_SEATED)).toBe(118); // event-wide: 120 − 2
  expect(mapJson(VIRGIN_SEATED)).toBe(mapBefore);
  expect(tierSums(VIRGIN_SEATED)).toEqual(tiersBefore);
  // conservation still green with live engagement
  const stats = await (await fetch(`${base}/api/ops/stats`, { headers: auth(ADMIN) })).json();
  expect(stats.engine.seat_conservation_ok).toBe(true);
  expect(stats.engine.inventory_integrity.capacity_consistent).toBe(true);
});

/* =====================================================================
 * 7. admin authority on an owned map (documented posture: owner|admin)
 * ===================================================================== */

test("S05.15 admin may write an owned map (owner|admin scope) — and only with a fresh base", async () => {
  const seq = revisionSeq(VIRGIN_GA);
  // admin with a STALE base still loses (the concurrency guard is role-blind)
  const stale = await putMap(VIRGIN_GA, ADMIN, { base_revision: seq - 1, venue_map: gaMap("adm-stale", "Admin Stale") });
  expect(stale.status).toBe(409);
  // with the fresh base the admin write lands and advances the revision
  const res = await putMap(VIRGIN_GA, ADMIN, { base_revision: seq, venue_map: gaMap("adm-ok", "Admin Floor") });
  expect(res.status).toBe(200);
  expect(revisionSeq(VIRGIN_GA)).toBeGreaterThan(seq);
  // the promoter owner is NOT displaced (ownership row untouched)
  expect(ownerOf(VIRGIN_GA)?.owner_id).toBe("u_promoter");
});
