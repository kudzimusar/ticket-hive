/**
 * TicketHive Pass — mirrors platform/pass crate (master plan view 13).
 * Rotating display codes from a per-holder seed; offline validity window;
 * revocation; gate scans with duplicate classification.
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";
import { assignSeatsToOrder } from "./seats";

export const ROTATION_WINDOW_SECS = 30;
export const OFFLINE_VALIDITY_SECS = 600;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const ISSUER_KEY = randomBytes(32); // KMS/HSM in production (view 13)

export function windowIndex(at: Date = new Date()): number {
  return Math.floor(at.getTime() / 1000 / ROTATION_WINDOW_SECS);
}

export function displayCode(seedHex: string, at: Date = new Date()): string {
  // window index signed exactly as rotation.rs: i64 big-endian (to_be_bytes).
  // (S6 parity fix: the engine previously signed a 4-byte LE Int32 — self-
  // consistent with the browser mirror but DIVERGENT from the crate authority;
  // codes are derived on demand, never stored, so the alignment is data-safe.)
  const windowBytes = Buffer.alloc(8);
  windowBytes.writeBigInt64BE(BigInt(windowIndex(at)), 0);
  const mac = createHmac("sha256", Buffer.from(seedHex, "hex")).update(windowBytes).digest();
  let code = "";
  let acc = 0n;
  let bits = 0;
  for (const byte of mac.subarray(0, 8)) {
    acc = (acc << 8n) | BigInt(byte);
    bits += 8;
    while (bits >= 5 && code.length < 10) {
      bits -= 5;
      code += CROCKFORD[Number((acc >> BigInt(bits)) & 0x1fn)];
    }
  }
  return code;
}

export function verifyCode(seedHex: string, code: string, at: Date = new Date(), toleranceWindows = 1): boolean {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (let delta = -toleranceWindows; delta <= toleranceWindows; delta++) {
    const shifted = new Date(at.getTime() + delta * ROTATION_WINDOW_SECS * 1000);
    if (displayCode(seedHex, shifted) === normalized) return true;
  }
  return false;
}

/** GA-scale fix (2026-11-22, found live by the lighthouse circles at 52k
 * issued rights): gateScan used to verify every scan against EVERY active
 * right — O(rights) HMAC derivations per scan, seconds of crypto at
 * lighthouse volume, wedging the single-threaded engine. This index builds,
 * once per rotation window (and invalidated the moment new rights are
 * issued), a code→right map so a scan is an O(1) lookup. Semantics are
 * identical: same per-window derivation, same ±1 window tolerance, codes
 * still never stored at rest (the index lives in process memory only). */
const codeIndexCache = new Map<number, Map<string, { id: string; status: string; event_id: string }>>();
function codeIndexFor(windowIdx: number): Map<string, { id: string; status: string; event_id: string }> {
  let idx = codeIndexCache.get(windowIdx);
  if (!idx) {
    idx = new Map();
    const rights = db
      .query("SELECT id, holder_seed, status, event_id FROM admission_rights WHERE status IN ('ACTIVE','CONSUMED','REVOKED','TRANSFERRED')")
      .all() as { id: string; holder_seed: string; status: string; event_id: string }[];
    const at = new Date(windowIdx * ROTATION_WINDOW_SECS * 1000 + 1);
    for (const r of rights) idx.set(displayCode(r.holder_seed, at), r);
    codeIndexCache.set(windowIdx, idx);
    for (const k of codeIndexCache.keys()) if (Math.abs(k - windowIdx) > 1) codeIndexCache.delete(k);
  }
  return idx;
}
function invalidateCodeIndex(): void {
  codeIndexCache.delete(windowIndex());
}

export function offlineExpiresAt(lastRefresh: Date = new Date()): string {
  return new Date(lastRefresh.getTime() + OFFLINE_VALIDITY_SECS * 1000).toISOString();
}

export function nextRotationIn(at: Date = new Date()): number {
  return ROTATION_WINDOW_SECS - (Math.floor(at.getTime() / 1000) % ROTATION_WINDOW_SECS);
}

/** Issue one admission right per ticket at PAID/ISSUED (view 13).
 * v2.7 (floor row 8): on a seated tier each issued right CLAIMS ITS SEAT —
 * the order's held (or free — the POS shape) seats flip SOLD, one per right,
 * and the right carries its seat_label. Runs inside the caller-owned
 * capture transaction (web wall · POS · group per-holder — every issuer). */
export function issueRights(orderId: string, eventId: string, tierId: string, qty: number, holderLabel: string): string[] {
  const rights: string[] = [];
  for (let i = 0; i < qty; i++) {
    const id = `aright_${randomBytes(9).toString("hex")}`;
    db.run(
      "INSERT INTO admission_rights (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin) VALUES (?,?,?,?,?,?,?,?,?,'ORDER')",
      [id, orderId, eventId, tierId, randomBytes(32).toString("hex"), "ACTIVE", holderLabel, 0, now()],
    );
    invalidateCodeIndex(); // a new code exists this window — the index rebuilds on the next scan
    rights.push(id);
  }
  assignSeatsToOrder(orderId, rights); // v2.7: the pass carries its seat
  return rights;
}

/** P2-S7 (floor row 23): group-checkout issuance — one right per named
 * holder (each share's payer gets THEIR OWN rotating-code pass), returned
 * per holder so the group module can map share → rights for share-scoped
 * refunds. Same INSERT as issueRights (origin ORDER, chain 0). MUST run
 * inside the caller-owned capture transaction. */
export function issueRightsPerHolder(orderId: string, eventId: string, tierId: string, holders: { label: string; count: number }[]): string[][] {
  const out: string[][] = [];
  for (const h of holders) {
    out.push(issueRights(orderId, eventId, tierId, h.count, h.label));
  }
  return out;
}

/** S7 — issue comp rights from an allocation pool: the SAME credential
 * system as paid tickets (one rotating-code right per guest, scannable at
 * every lane, reconcilable against scans), with no sale behind them —
 * order_id stays NULL and `origin` names the pool kind (view 13: one
 * credential system; floor views 29–30: door lists + comps console). */
export function issueCompRights(
  eventId: string,
  tierId: string,
  guests: { name: string }[],
  origin: "COMP" | "ARTIST" | "PROMO" | "HOLDBACK",
): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (const g of guests) {
    const id = `aright_${randomBytes(9).toString("hex")}`;
    db.run(
      "INSERT INTO admission_rights (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin) VALUES (?,NULL,?,?,?,?,?,?,?,?)",
      [id, eventId, tierId, randomBytes(32).toString("hex"), "ACTIVE", g.name, 0, now(), origin],
    );
    invalidateCodeIndex(); // a new code exists this window — the index rebuilds on the next scan
    out.push({ id, label: g.name });
  }
  return out;
}

export interface DisplayPass {
  right_id: string;
  event_id: string;
  tier_id: string;
  holder_label: string;
  seat_label: string | null; // v2.7 (row 8): the pass carries its seat
  code: string;
  window_remaining: number;
  offline_expires_at: string;
  status: string;
  chain_count: number;
}

export function displayFor(rightId: string): DisplayPass | null {
  const right = db
    .query("SELECT * FROM admission_rights WHERE id = ?")
    .get(rightId) as { id: string; event_id: string; tier_id: string; holder_seed: string; status: string; holder_label: string; chain_count: number; seat_label: string | null } | undefined;
  if (!right) return null;
  return {
    right_id: right.id,
    event_id: right.event_id,
    tier_id: right.tier_id,
    holder_label: right.holder_label,
    seat_label: right.seat_label ?? null, // v2.7 (row 8): the pass carries its seat
    code: displayCode(right.holder_seed),
    window_remaining: nextRotationIn(),
    offline_expires_at: offlineExpiresAt(),
    status: right.status,
    chain_count: right.chain_count,
  };
}

export function revokeRight(rightId: string, reason: string): boolean {
  const right = db.query("SELECT id, status FROM admission_rights WHERE id = ?").get(rightId) as { id: string; status: string } | undefined;
  // S7: CONSUMED rights are revocable too — a refunded ticket whose holder
  // already passed the door dies as a credential (the admission stands in the
  // append-only scan log; the door list shows the revocation honestly).
  // Found by the S7 drill: scanned-then-refunded left a live-looking CONSUMED
  // right on a REVERSED order, breaking "full refund → all rights revoked".
  if (!right || (right.status !== "ACTIVE" && right.status !== "CONSUMED")) return false;
  db.run("UPDATE admission_rights SET status = 'REVOKED' WHERE id = ?", [rightId]);
  db.run("INSERT OR REPLACE INTO revocations (right_id, reason, revoked_at) VALUES (?,?,?)", [rightId, reason, now()]);
  // P2-S2: a revoked right can never be SOLD out from under the revocation —
  // any open listing dies atomically with the credential (a refunded or
  // revoked pass is not marketplace inventory, ever).
  db.run(
    "UPDATE resale_listings SET state = 'CANCELLED', cancel_reason = ?, updated_at = ? WHERE right_id = ? AND state IN ('LISTED','RESERVED')",
    [`RIGHT_REVOKED: ${reason}`, now(), rightId],
  );
  return true;
}

/** P2-S2 — the resale reissue: the credential-chain transfer. The ORIGINAL
 * right moves to TRANSFERRED (its seed stays index-matched so the scanner
 * CLASSIFIES the dead code honestly — REJECTED_NOT_ACTIVE, fail-closed),
 * and a NEW right is minted for the buyer: fresh seed (fresh rotating
 * codes), chain_count = old + 1, origin 'RESALE' — provenance named, chain
 * auditable (floor row 33's transfer-chain family, now earning its keep). */
export function reissueRightForSale(oldRightId: string, newOrderId: string, holderLabel: string): { right_id_new: string; chain_count: number } {
  const old = db
    .query("SELECT id, event_id, tier_id, chain_count, status FROM admission_rights WHERE id = ?")
    .get(oldRightId) as { id: string; event_id: string; tier_id: string; chain_count: number; status: string } | undefined;
  if (!old) throw new Error(`reissue: right ${oldRightId} not found`);
  if (old.status !== "ACTIVE") throw new Error(`reissue: right ${oldRightId} is ${old.status} — only ACTIVE rights reissue`);
  const newId = `aright_${randomBytes(9).toString("hex")}`;
  const chain = old.chain_count + 1;
  db.run("UPDATE admission_rights SET status = 'TRANSFERRED', chain_count = ? WHERE id = ?", [chain, oldRightId]);
  db.run(
    "INSERT INTO admission_rights (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin) VALUES (?,?,?,?,?,'ACTIVE',?,?,?,'RESALE')",
    [newId, newOrderId, old.event_id, old.tier_id, randomBytes(32).toString("hex"), holderLabel, chain, now()],
  );
  // the old code is dead twice over: status TRANSFERRED engine-side, and the
  // revocation snapshot entry (RESALE_LISTED while it was on the market)
  // becomes RESALE_SOLD for the hardened offline scanners
  db.run("UPDATE revocations SET reason = 'RESALE_SOLD' WHERE right_id = ? AND reason = 'RESALE_LISTED'", [oldRightId]);
  invalidateCodeIndex(); // both codes changed class this window — rebuild
  return { right_id_new: newId, chain_count: chain };
}

export interface RevocationSnapshot {
  entries: { right_id: string; reason: string; revoked_at: string }[];
  valid_until: string;
  snapshot_hash: string;
}

/** Signed, time-bounded revocation snapshot for hardened scanners. */
export function revocationSnapshot(): RevocationSnapshot {
  const entries = db
    .query("SELECT right_id, reason, revoked_at FROM revocations ORDER BY right_id")
    .all() as { right_id: string; reason: string; revoked_at: string }[];
  const canonical = entries.map((e) => `${e.right_id}:${e.revoked_at}`).join("|");
  const snapshotHash = createHmac("sha256", ISSUER_KEY).update(canonical).digest("hex");
  return {
    entries,
    valid_until: new Date(Date.now() + 5 * 60_000).toISOString(),
    snapshot_hash: snapshotHash,
  };
}

export type ScanResult =
  | "ADMITTED"
  | "DUPLICATE_SAME_LANE"
  | "DUPLICATE_OTHER_LANE"
  | "REJECTED_EXPIRED_WINDOW"
  | "REJECTED_REVOKED"
  | "REJECTED_UNKNOWN_CODE"
  | "REJECTED_NOT_ACTIVE"
  | "REJECTED_LISTED_FOR_RESALE";

export interface ScanOutcome {
  result: ScanResult;
  right_id?: string;
  classification: "first_scan" | "duplicate" | "conflict" | "rejected";
  lane: string;
  steward_id: string;
  offline_verified: true;
  scanned_at: string;
}

/** Offline-style gate scan: verify the rotating code against cached seeds,
 * apply revocation + first-admission rules, classify duplicates (view 13:
 * partitioned-zone duplicate adjudication). Revoked/transferred rights stay
 * matched by seed so the scanner can CLASSIFY the rejection (fail-closed;
 * runbook: a stale revocation list never admits). */
export function gateScan(code: string, lane: string, stewardId: string): ScanOutcome {
  // GA-scale: O(1) code lookup via the per-window index (same derivation,
  // same ±1 tolerance as the original verifyCode loop — see codeIndexFor).
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const w = windowIndex();
  let matched: { id: string; status: string; event_id: string } | undefined;
  for (const delta of [0, -1, 1]) {
    matched = codeIndexFor(w + delta).get(normalized);
    if (matched) break;
  }
  const base = { lane, steward_id: stewardId, offline_verified: true as const, scanned_at: now() };
  const insert = (rightId: string, result: ScanResult, classification: ScanOutcome["classification"], eventId: string | null) =>
    db.run("INSERT INTO scans (right_id, lane, steward_id, result, classification, scanned_at, event_id) VALUES (?,?,?,?,?,?,?)",
      [rightId, lane, stewardId, result, classification, now(), eventId]);
  if (!matched) {
    insert("", "REJECTED_UNKNOWN_CODE", "rejected", null);
    return { result: "REJECTED_UNKNOWN_CODE", classification: "rejected", ...base };
  }
  const status = db.query("SELECT status FROM admission_rights WHERE id = ?").get(matched.id) as { status: string };
  if (status.status === "CONSUMED") {
    const key = db.query("SELECT first_lane FROM scan_keys WHERE right_id = ?").get(matched.id) as { first_lane: string } | undefined;
    const result: ScanResult = key && key.first_lane === lane ? "DUPLICATE_SAME_LANE" : "DUPLICATE_OTHER_LANE";
    insert(matched.id, result, "duplicate", matched.event_id);
    return { result, right_id: matched.id, classification: result === "DUPLICATE_OTHER_LANE" ? "conflict" : "duplicate", ...base };
  }
  if (status.status === "REVOKED") {
    insert(matched.id, "REJECTED_REVOKED", "rejected", matched.event_id);
    return { result: "REJECTED_REVOKED", right_id: matched.id, classification: "rejected", ...base };
  }
  // P2-S2: an open resale listing fail-closes the seller's own admission —
  // a live rotating code and an open sale of the same right cannot coexist
  // (the listing also rides the signed revocation snapshot for offline
  // scanners; delisting re-admits the pass).
  const listedForResale = db
    .query("SELECT id FROM resale_listings WHERE right_id = ? AND state IN ('LISTED','RESERVED')")
    .get(matched.id) as { id: string } | undefined;
  if (listedForResale) {
    insert(matched.id, "REJECTED_LISTED_FOR_RESALE", "rejected", matched.event_id);
    return { result: "REJECTED_LISTED_FOR_RESALE", right_id: matched.id, classification: "rejected", ...base };
  }
  if (status.status !== "ACTIVE") {
    insert(matched.id, "REJECTED_NOT_ACTIVE", "rejected", matched.event_id);
    return { result: "REJECTED_NOT_ACTIVE", right_id: matched.id, classification: "rejected", ...base };
  }
  // first admission — consume the right and record the dedup key
  db.run("UPDATE admission_rights SET status = 'CONSUMED' WHERE id = ?", [matched.id]);
  db.run("INSERT INTO scan_keys (right_id, first_lane, first_scanned_at) VALUES (?,?,?)", [matched.id, lane, now()]);
  insert(matched.id, "ADMITTED", "first_scan", matched.event_id);
  return { result: "ADMITTED", right_id: matched.id, classification: "first_scan", ...base };
}
