/**
 * TicketHive Pass — mirrors platform/pass crate (master plan view 13).
 * Rotating display codes from a per-holder seed; offline validity window;
 * revocation; gate scans with duplicate classification.
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";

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

export function offlineExpiresAt(lastRefresh: Date = new Date()): string {
  return new Date(lastRefresh.getTime() + OFFLINE_VALIDITY_SECS * 1000).toISOString();
}

export function nextRotationIn(at: Date = new Date()): number {
  return ROTATION_WINDOW_SECS - (Math.floor(at.getTime() / 1000) % ROTATION_WINDOW_SECS);
}

/** Issue one admission right per ticket at PAID/ISSUED (view 13). */
export function issueRights(orderId: string, eventId: string, tierId: string, qty: number, holderLabel: string): string[] {
  const rights: string[] = [];
  for (let i = 0; i < qty; i++) {
    const id = `aright_${randomBytes(9).toString("hex")}`;
    db.run(
      "INSERT INTO admission_rights (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin) VALUES (?,?,?,?,?,?,?,?,?,'ORDER')",
      [id, orderId, eventId, tierId, randomBytes(32).toString("hex"), "ACTIVE", holderLabel, 0, now()],
    );
    rights.push(id);
  }
  return rights;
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
    out.push({ id, label: g.name });
  }
  return out;
}

export interface DisplayPass {
  right_id: string;
  event_id: string;
  tier_id: string;
  holder_label: string;
  code: string;
  window_remaining: number;
  offline_expires_at: string;
  status: string;
  chain_count: number;
}

export function displayFor(rightId: string): DisplayPass | null {
  const right = db
    .query("SELECT * FROM admission_rights WHERE id = ?")
    .get(rightId) as { id: string; event_id: string; tier_id: string; holder_seed: string; status: string; holder_label: string; chain_count: number } | undefined;
  if (!right) return null;
  return {
    right_id: right.id,
    event_id: right.event_id,
    tier_id: right.tier_id,
    holder_label: right.holder_label,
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
  return true;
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
  | "REJECTED_NOT_ACTIVE";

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
  const active = db
    .query("SELECT id, holder_seed, status, event_id FROM admission_rights WHERE status IN ('ACTIVE','CONSUMED','REVOKED','TRANSFERRED')")
    .all() as { id: string; holder_seed: string; status: string; event_id: string }[];
  let matched: { id: string; holder_seed: string; event_id: string } | undefined;
  for (const right of active) {
    if (verifyCode(right.holder_seed, code)) {
      matched = right;
      break;
    }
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
