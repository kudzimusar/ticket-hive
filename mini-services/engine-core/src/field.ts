/**
 * TicketHive field kit — the scanner/POS device side of gate operations
 * (master plan view 13 field procedure + view 9 edge model). Mirrors the
 * Rust authority crates:
 *
 *   platform/pass/src/manifest.rs — signed, time-bounded venue admission
 *     manifests (cash gate: serialized float + CIT handling).
 *   platform/edge/src/snapshot.rs — hash-chained signed snapshots (tamper
 *     evidence for offline records: seq · prev_hash · state_digest · HMAC).
 *   platform/edge/src/sync.rs     — offline-first scan queue with causal
 *     upload classification (accepted · benign duplicate · conflict →
 *     exception manager, 120s conflict window).
 *
 * Device contract (gate-ops runbook, view 13):
 *   1. verify rotating display codes locally (HMAC window ± tolerance)
 *      against cached issuer key sets — no network required;
 *   2. local append-only scan log keeps working offline;
 *   3. revocation snapshots are time-bounded; revoked rights fail CLOSED
 *      even on a stale list, and the fail-open window for non-revoked
 *      rights is bounded by the key-set validity (release-gate metric);
 *   4. causal upload on reconnect: duplicates benign, conflicts routed to
 *      the exception manager with a written adjudication.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { db, now } from "./db";
import { ISSUER_KEY, OFFLINE_VALIDITY_SECS, verifyCode } from "./pass";

export const FIELD_CONFLICT_WINDOW_SECS = 120; // edge/sync.rs CONFLICT_WINDOW_SECS
const MANIFEST_VALIDITY_HOURS = 6; // pass/manifest.rs test posture: event-length window

/* ---------------- signed admission manifest (pass/manifest.rs) ---------------- */

export interface AdmissionManifest {
  venue_id: string;
  event_id: string;
  valid_from: string;
  valid_until: string;
  expected_admissions: number;
  serial_start: number;
  signature: string;
}

/** Canonical JSON with sorted keys — deterministic so the signature verifies
 * across nodes (mirrors the Rust BTreeMap canonicalization). */
function manifestCanonical(m: Omit<AdmissionManifest, "signature">): string {
  const sorted: [string, string][] = [
    ["event_id", m.event_id],
    ["expected_admissions", String(m.expected_admissions)],
    ["serial_start", String(m.serial_start)],
    ["valid_from", m.valid_from],
    ["valid_until", m.valid_until],
    ["venue_id", m.venue_id],
  ];
  return JSON.stringify(sorted);
}

export function signAdmissionManifest(fields: Omit<AdmissionManifest, "signature">, issuerKey: Buffer = ISSUER_KEY): AdmissionManifest {
  const signature = createHmac("sha256", issuerKey).update(manifestCanonical(fields)).digest("hex");
  return { ...fields, signature };
}

export function verifyAdmissionManifest(m: AdmissionManifest, at: Date = new Date(), issuerKey: Buffer = ISSUER_KEY):
  { ok: true } | { ok: false; reason: "signature" | "window" } {
  const fields = { ...m } as Omit<AdmissionManifest, "signature">;
  const expected = createHmac("sha256", issuerKey).update(manifestCanonical(fields)).digest("hex");
  if (expected !== m.signature) return { ok: false, reason: "signature" };
  if (at < new Date(m.valid_from) || at > new Date(m.valid_until)) return { ok: false, reason: "window" };
  return { ok: true };
}

/* ---------------- key-set snapshot (cached issuer key sets) ---------------- */

export interface KeySetSnapshot {
  event_id: string;
  entries: { right_id: string; holder_seed: string; status: string; tier_id: string; holder_label: string }[];
  valid_until: string;
  snapshot_hash: string;
}

/** Signed, time-bounded snapshot of the matchable rights for one event —
 * what a hardened scanner caches to verify codes offline. Revoked/consumed
 * rights stay in the set so the device can CLASSIFY rejections (fail-closed),
 * mirroring pass.ts gateScan. */
export function keySetSnapshot(eventId: string): KeySetSnapshot {
  const entries = db
    .query(
      `SELECT id, holder_seed, status, tier_id, holder_label FROM admission_rights
       WHERE event_id = ? AND status IN ('ACTIVE','CONSUMED','REVOKED','TRANSFERRED') ORDER BY id`,
    )
    .all(eventId) as { id: string; holder_seed: string; status: string; tier_id: string; holder_label: string }[];
  const mapped = entries.map((e) => ({ right_id: e.id, holder_seed: e.holder_seed, status: e.status, tier_id: e.tier_id, holder_label: e.holder_label }));
  const canonical = mapped.map((e) => `${e.right_id}:${e.status}`).join("|");
  return {
    event_id: eventId,
    entries: mapped,
    valid_until: new Date(Date.now() + OFFLINE_VALIDITY_SECS * 1000).toISOString(),
    snapshot_hash: createHmac("sha256", ISSUER_KEY).update(canonical).digest("hex"),
  };
}

/* ---------------- bootstrap ---------------- */

export interface BootstrapResponse {
  device: { device_id: string; lane: string; steward_id: string; event_id: string };
  device_key: string;
  key_set: KeySetSnapshot;
  revocations: { entries: { right_id: string; reason: string; revoked_at: string }[]; valid_until: string; snapshot_hash: string };
  manifest: AdmissionManifest;
  tiers: { id: string; name: string; price_minor: number; ccy: string }[];
  offline_valid_until: string;
}

/** Provision a field device for one event + lane: signed key-set snapshot,
 * revocation snapshot, the signed admission manifest (serialized float) and
 * the POS price list. The device key signs the device's batch chain. */
export function fieldBootstrap(eventId: string, lane: string, stewardId: string): BootstrapResponse {
  const event = db.query("SELECT venue, currency FROM events WHERE id = ?").get(eventId) as { venue: string; currency: string } | undefined;
  if (!event) throw new Error(`unknown event: ${eventId}`);
  const deviceId = `fd_${lane.replace(/[^a-z0-9]/gi, "")}_${randomBytes(4).toString("hex")}`;
  const deviceKey = randomBytes(32).toString("hex");

  // cash-gate float: serialized serial range per (event, lane), idempotent
  let float = db.query("SELECT * FROM cash_floats WHERE event_id = ? AND lane = ?").get(eventId, lane) as
    { serial_start: number; manifest_signature: string } | undefined;
  let manifest: AdmissionManifest;
  if (float) {
    manifest = {
      venue_id: event.venue,
      event_id: eventId,
      valid_from: new Date().toISOString(),
      valid_until: new Date(Date.now() + MANIFEST_VALIDITY_HOURS * 3600_000).toISOString(),
      expected_admissions: expectedAdmissions(eventId),
      serial_start: float.serial_start,
      signature: float.manifest_signature,
    };
  } else {
    // deterministic serialized float per (event, lane) — sequential ranges, never colliding
    const assigned = (db.query("SELECT COUNT(*) AS c FROM cash_floats").get() as { c: number }).c;
    const fields = {
      venue_id: event.venue,
      event_id: eventId,
      valid_from: new Date().toISOString(),
      valid_until: new Date(Date.now() + MANIFEST_VALIDITY_HOURS * 3600_000).toISOString(),
      expected_admissions: expectedAdmissions(eventId),
      serial_start: 10_000 + assigned * 100,
    };
    manifest = signAdmissionManifest(fields);
    float = { serial_start: fields.serial_start, manifest_signature: manifest.signature };
    db.run(
      "INSERT INTO cash_floats (event_id, lane, serial_start, serial_next, manifest_signature, assigned_at) VALUES (?,?,?,?,?,?)",
      [eventId, lane, manifest.serial_start, manifest.serial_start, manifest.signature, now()],
    );
  }

  db.run(
    "INSERT INTO field_devices (id, event_id, lane, steward_id, device_key, bootstrapped_at) VALUES (?,?,?,?,?,?)",
    [deviceId, eventId, lane, stewardId, deviceKey, now()],
  );

  const tiers = db
    .query("SELECT t.id, t.name, t.price_minor FROM tiers t WHERE t.event_id = ? ORDER BY t.price_minor")
    .all(eventId) as { id: string; name: string; price_minor: number }[];
  const rev = revocationsFor(eventId);

  return {
    device: { device_id: deviceId, lane, steward_id: stewardId, event_id: eventId },
    device_key: deviceKey,
    key_set: keySetSnapshot(eventId),
    revocations: rev,
    manifest,
    tiers: tiers.map((t) => ({ ...t, ccy: event.currency })),
    offline_valid_until: new Date(Date.now() + OFFLINE_VALIDITY_SECS * 1000).toISOString(),
  };
}

function expectedAdmissions(eventId: string): number {
  // expected = unsold inventory + issued rights; subqueries (NOT a join — a
  // tier⨉right join would multiply `remaining` by the right count)
  const row = db
    .query(
      `SELECT (SELECT COALESCE(SUM(remaining), 0) FROM tiers WHERE event_id = ?1) +
              (SELECT COUNT(*) FROM admission_rights WHERE event_id = ?1) AS n`,
    )
    .get(eventId) as { n: number };
  return Math.max(0, row.n);
}

function revocationsFor(eventId: string) {
  const entries = db
    .query(
      `SELECT v.right_id, v.reason, v.revoked_at FROM revocations v JOIN admission_rights r ON r.id = v.right_id WHERE r.event_id = ? ORDER BY v.right_id`,
    )
    .all(eventId) as { right_id: string; reason: string; revoked_at: string }[];
  const canonical = entries.map((e) => `${e.right_id}:${e.revoked_at}`).join("|");
  return {
    entries,
    valid_until: new Date(Date.now() + 5 * 60_000).toISOString(),
    snapshot_hash: createHmac("sha256", ISSUER_KEY).update(canonical).digest("hex"),
  };
}

/* ---------------- device side (mirrored in the browser client) ---------------- */

export type FieldScanResult =
  | "ADMITTED"
  | "DUPLICATE_SAME_LANE"
  | "DUPLICATE_OTHER_LANE"
  | "REJECTED_REVOKED"
  | "REJECTED_NOT_ACTIVE"
  | "REJECTED_UNKNOWN_CODE"
  | "REJECTED_DEVICE_WINDOW_EXPIRED";

export interface FieldScanOutcome {
  result: FieldScanResult;
  right_id?: string;
  classification: "first_scan" | "duplicate" | "conflict" | "rejected" | "paper_fallback";
  lane: string;
  steward_id: string;
  offline_verified: boolean;
  scanned_at: string;
}

export type FieldRecord =
  | { type: "scan"; right_id: string; lane: string; steward_id: string; result: FieldScanResult; classification: string; scanned_at: string }
  | { type: "pos_sale"; lane: string; float_serial: number; tier_id: string; qty: number; amount_minor: number; ccy: string; sold_at: string }
  | { type: "paper"; lane: string; note: string; recorded_at: string };

/** Deterministic canonical serialization for the batch state digest —
 * identical on device and server (and in the browser mirror). */
export function canonicalRecords(records: FieldRecord[]): string {
  const canon = (obj: Record<string, unknown>) => JSON.stringify(Object.keys(obj).sort().map((k) => [k, obj[k]]));
  return JSON.stringify(records.map((r) => canon(r as unknown as Record<string, unknown>)));
}

export interface SignedBatch {
  device_id: string;
  seq: number;
  prev_hash: string;
  state_digest: string;
  signature: string;
  records: FieldRecord[];
}

/**
 * The field device: offline-first scanner + cash POS. Carries the bootstrap
 * snapshots; verifies rotating codes locally against the cached key set;
 * keeps an append-only local log and a pending queue with right+lane dedup
 * (edge/sync.rs SyncQueue semantics); signs drained batches into a hash
 * chain (edge/snapshot.rs semantics). The web client mirrors this class
 * with Web Crypto (src/lib/field-device.ts).
 */
export class FieldDevice {
  readonly deviceId: string;
  readonly lane: string;
  readonly stewardId: string;
  readonly deviceKey: string;
  readonly keySet: KeySetSnapshot;
  readonly revocations: { entries: { right_id: string; reason: string; revoked_at: string }[]; valid_until: string; snapshot_hash: string };
  readonly manifest: AdmissionManifest;
  readonly tiers: { id: string; name: string; price_minor: number; ccy: string }[];

  /** append-only local log — every local action, never rewritten */
  readonly log: FieldRecord[] = [];
  /** pending queue (dedup key right|lane for scans) — drained into a batch */
  private pending: FieldRecord[] = [];
  /** right_id → lane of first local admission */
  private admitted = new Map<string, string>();
  private localSales = 0;
  private batchSeq = 0;
  private lastDigest = createHash("sha256").update(`${""}|genesis`).digest("hex");

  constructor(boot: BootstrapResponse) {
    this.deviceId = boot.device.device_id;
    this.lane = boot.device.lane;
    this.stewardId = boot.device.steward_id;
    this.deviceKey = boot.device_key;
    this.keySet = boot.key_set;
    this.revocations = boot.revocations;
    this.manifest = boot.manifest;
    this.tiers = boot.tiers;
    this.lastDigest = createHash("sha256").update(`${this.deviceId}|genesis`).digest("hex");
  }

  /** Fail-open bound: the device may verify non-revoked rights only while
   * the key-set snapshot is inside its validity window (view 13 release-gate
   * metric). Revoked rights fail CLOSED regardless of staleness. */
  windowOpen(at: Date = new Date()): boolean {
    return at < new Date(this.keySet.valid_until);
  }

  /** Verify + classify one code OFFLINE (airplane mode — no network). */
  scan(code: string, at: Date = new Date()): FieldScanOutcome {
    const base = { lane: this.lane, steward_id: this.stewardId, offline_verified: true, scanned_at: at.toISOString() };
    if (!this.windowOpen(at)) {
      // offline validity expired → refuse to verify; paper/assisted fallback
      this.push({ type: "paper", lane: this.lane, note: `device window expired — assisted entry for code ${code}`, recorded_at: at.toISOString() });
      return { result: "REJECTED_DEVICE_WINDOW_EXPIRED", classification: "paper_fallback", ...base };
    }
    let matched: { right_id: string; status: string } | undefined;
    for (const e of this.keySet.entries) {
      if (verifyCode(e.holder_seed, code, at)) {
        matched = { right_id: e.right_id, status: e.status };
        break;
      }
    }
    if (!matched) {
      this.push({ type: "scan", right_id: "", lane: this.lane, steward_id: this.stewardId, result: "REJECTED_UNKNOWN_CODE", classification: "rejected", scanned_at: at.toISOString() });
      return { result: "REJECTED_UNKNOWN_CODE", classification: "rejected", ...base };
    }
    if (this.revocations.entries.some((r) => r.right_id === matched!.right_id)) {
      // fail-closed: revoked never admits, even on a stale revocation list
      this.push({ type: "scan", right_id: matched.right_id, lane: this.lane, steward_id: this.stewardId, result: "REJECTED_REVOKED", classification: "rejected", scanned_at: at.toISOString() });
      return { result: "REJECTED_REVOKED", right_id: matched.right_id, classification: "rejected", ...base };
    }
    if (matched.status === "CONSUMED" || matched.status === "TRANSFERRED") {
      this.push({ type: "scan", right_id: matched.right_id, lane: this.lane, steward_id: this.stewardId, result: "REJECTED_NOT_ACTIVE", classification: "rejected", scanned_at: at.toISOString() });
      return { result: "REJECTED_NOT_ACTIVE", right_id: matched.right_id, classification: "rejected", ...base };
    }
    const firstLane = this.admitted.get(matched.right_id);
    if (firstLane === this.lane) {
      this.push({ type: "scan", right_id: matched.right_id, lane: this.lane, steward_id: this.stewardId, result: "DUPLICATE_SAME_LANE", classification: "duplicate", scanned_at: at.toISOString() });
      return { result: "DUPLICATE_SAME_LANE", right_id: matched.right_id, classification: "duplicate", ...base };
    }
    if (firstLane !== undefined) {
      this.push({ type: "scan", right_id: matched.right_id, lane: this.lane, steward_id: this.stewardId, result: "DUPLICATE_OTHER_LANE", classification: "conflict", scanned_at: at.toISOString() });
      return { result: "DUPLICATE_OTHER_LANE", right_id: matched.right_id, classification: "conflict", ...base };
    }
    this.admitted.set(matched.right_id, this.lane);
    this.push({ type: "scan", right_id: matched.right_id, lane: this.lane, steward_id: this.stewardId, result: "ADMITTED", classification: "first_scan", scanned_at: at.toISOString() });
    return { result: "ADMITTED", right_id: matched.right_id, classification: "first_scan", ...base };
  }

  /** Cash-gate sale OFFLINE: consumes the next serialized float serial. */
  posSale(tierId: string, qty: number): { float_serial: number; amount_minor: number; ccy: string } {
    const tier = this.tiers.find((t) => t.id === tierId);
    if (!tier) throw new Error(`unknown tier: ${tierId}`);
    const serial = this.manifest.serial_start + this.localSales;
    this.localSales++;
    const amount = tier.price_minor * qty;
    this.push({ type: "pos_sale", lane: this.lane, float_serial: serial, tier_id: tierId, qty, amount_minor: amount, ccy: tier.ccy, sold_at: now() });
    return { float_serial: serial, amount_minor: amount, ccy: tier.ccy };
  }

  /** Assisted/paper entry (WCAG 2.1 AA — no fan turned away for lacking a
   * smartphone; the fallback is a first-class record, not an afterthought). */
  paperEntry(note: string): void {
    this.push({ type: "paper", lane: this.lane, note, recorded_at: now() });
  }

  private push(record: FieldRecord) {
    this.log.push(record);
    if (record.type === "scan") {
      // device-local dedup (edge/sync.rs enqueue semantics)
      const dup = this.pending.some((p) => p.type === "scan" && p.right_id === record.right_id && p.lane === record.lane);
      if (!dup) this.pending.push(record);
    } else {
      this.pending.push(record);
    }
  }

  pendingCount(): number {
    return this.pending.length;
  }

  /** Drain the pending queue into a signed, hash-chained batch
   * (edge/snapshot.rs build_snapshot semantics). */
  buildBatch(): SignedBatch {
    const records = this.pending;
    const stateDigest = createHash("sha256").update(canonicalRecords(records)).digest("hex");
    const seq = this.batchSeq + 1;
    const prevHash = this.lastDigest;
    const signature = createHmac("sha256", Buffer.from(this.deviceKey, "hex"))
      .update(`${this.deviceId}|${seq}|${prevHash}|${stateDigest}`)
      .digest("hex");
    this.batchSeq = seq;
    this.lastDigest = stateDigest;
    this.pending = [];
    return { device_id: this.deviceId, seq, prev_hash: prevHash, state_digest: stateDigest, signature, records };
  }
}

/* ---------------- server side: causal upload + adjudication ---------------- */

export interface SyncResult {
  outcome: "accepted" | "duplicate_batch_benign";
  scans: { accepted: number; benign_duplicates: number; conflicts: number };
  pos_sales: number;
  paper: number;
  batch_id?: number;
}

export class FieldSyncError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Causal upload on reconnect: verify the batch chain (tamper evidence),
 * then classify every record — duplicates benign, cross-lane conflicts
 * routed to the exception manager (view 13 partitioned-zone adjudication). */
export function fieldSync(batch: SignedBatch): SyncResult {
  const device = db.query("SELECT * FROM field_devices WHERE id = ?").get(batch.device_id) as
    { id: string; event_id: string; lane: string; steward_id: string; seq: number; state_digest: string; device_key: string } | undefined;
  if (!device) throw new FieldSyncError(`unknown device: ${batch.device_id}`, 404);

  // retry/replay of an already-uploaded batch → benign (network retry)
  if (batch.seq <= device.seq) {
    const existing = db.query("SELECT state_digest FROM field_batches WHERE device_id = ? AND seq = ?").get(batch.device_id, batch.seq) as
      { state_digest: string } | undefined;
    if (!existing || existing.state_digest !== batch.state_digest) {
      throw new FieldSyncError(`batch seq ${batch.seq} replayed with different contents — chain tampering suspected`, 409);
    }
    return { outcome: "duplicate_batch_benign", scans: { accepted: 0, benign_duplicates: 0, conflicts: 0 }, pos_sales: 0, paper: 0 };
  }
  if (batch.seq !== device.seq + 1) throw new FieldSyncError(`batch out of order: expected seq ${device.seq + 1}, got ${batch.seq}`, 409);

  // tamper evidence: recompute the digest, verify the chain link + signature
  const digest = createHash("sha256").update(canonicalRecords(batch.records)).digest("hex");
  if (digest !== batch.state_digest) throw new FieldSyncError("state digest does not match records — tampered batch", 422);
  const genesis = createHash("sha256").update(`${device.id}|genesis`).digest("hex");
  const expectedPrev = device.seq === 0 ? genesis : device.state_digest;
  if (batch.prev_hash !== expectedPrev) throw new FieldSyncError("chain link broken — prev_hash mismatch", 409);
  const expectedSig = createHmac("sha256", Buffer.from(device.device_key, "hex"))
    .update(`${device.id}|${batch.seq}|${batch.prev_hash}|${batch.state_digest}`)
    .digest("hex");
  if (expectedSig !== batch.signature) throw new FieldSyncError("batch signature invalid — forged or wrong device key", 401);

  const insertBatch = db.transaction((): { id: number } => {
    db.run(
      "INSERT INTO field_batches (device_id, seq, prev_hash, state_digest, signature, records, uploaded_at) VALUES (?,?,?,?,?,?,?)",
      [batch.device_id, batch.seq, batch.prev_hash, batch.state_digest, batch.signature, batch.records.length, now()],
    );
    const row = db.query("SELECT id FROM field_batches WHERE device_id = ? AND seq = ?").get(batch.device_id, batch.seq) as { id: number };
    db.run("UPDATE field_devices SET seq = ?, state_digest = ?, last_sync_at = ? WHERE id = ?", [batch.seq, batch.state_digest, now(), batch.device_id]);
    return row;
  });
  const batchId = insertBatch().id;

  const result: SyncResult = { outcome: "accepted", scans: { accepted: 0, benign_duplicates: 0, conflicts: 0 }, pos_sales: 0, paper: 0, batch_id: batchId };
  for (const record of batch.records) {
    if (record.type === "scan") {
      const seen = db
        .query("SELECT id, lane, scanned_at FROM scans WHERE right_id = ? AND lane = ? AND result != 'REJECTED_UNKNOWN_CODE' ORDER BY id")
        .all(record.right_id, record.lane) as { id: number }[];
      if (record.right_id && seen.length > 0) {
        result.scans.benign_duplicates++;
        continue; // causal upload: duplicates classified benign
      }
      if (record.right_id && record.result === "ADMITTED") {
        // partitioned-zone conflict probe: same right, different lane, inside the window
        const other = db
          .query(
            `SELECT lane, scanned_at FROM scans WHERE right_id = ? AND lane != ? AND classification IN ('first_scan','conflict')`,
          )
          .all(record.right_id, record.lane) as { lane: string; scanned_at: string }[];
        const conflict = other.find((o) => Math.abs(new Date(o.scanned_at).getTime() - new Date(record.scanned_at).getTime()) <= FIELD_CONFLICT_WINDOW_SECS * 1000);
        if (conflict) {
          // right-to-admission fallback: the fan was admitted once (the other
          // lane); this attempt is logged as the duplicate — never double-reject
          db.run("INSERT INTO scans (right_id, lane, steward_id, result, classification, scanned_at, event_id) VALUES (?,?,?,?,?,?,?)",
            [record.right_id, record.lane, record.steward_id, "DUPLICATE_OTHER_LANE", "conflict", record.scanned_at, device.event_id]);
          const open = db
            .query("SELECT id FROM field_exceptions WHERE right_id = ? AND status = 'OPEN'")
            .get(record.right_id) as { id: number } | undefined;
          if (!open) {
            db.run("INSERT INTO field_exceptions (event_id, right_id, lane_a, lane_b, reason, created_at) VALUES (?,?,?,?,?,?)", [
              device.event_id,
              record.right_id,
              conflict.lane,
              record.lane,
              `right ${record.right_id} scanned on lanes ${conflict.lane} and ${record.lane} within ${FIELD_CONFLICT_WINDOW_SECS}s — partitioned-zone adjudication (view 13)`,
              now(),
            ]);
          }
          result.scans.conflicts++;
          continue;
        }
        // first admission server-side adjudication (consume + dedup key)
        const status = db.query("SELECT status FROM admission_rights WHERE id = ?").get(record.right_id) as { status: string } | undefined;
        if (status && status.status === "ACTIVE") {
          db.run("UPDATE admission_rights SET status = 'CONSUMED' WHERE id = ?", [record.right_id]);
          db.run("INSERT INTO scan_keys (right_id, first_lane, first_scanned_at) VALUES (?,?,?)", [record.right_id, record.lane, record.scanned_at]);
        }
        db.run("INSERT INTO scans (right_id, lane, steward_id, result, classification, scanned_at, event_id) VALUES (?,?,?,?,?,?,?)",
          [record.right_id, record.lane, record.steward_id, "ADMITTED", "first_scan", record.scanned_at, device.event_id]);
        result.scans.accepted++;
        continue;
      }
      // rejected / duplicate device classifications: append to the log as-is
      db.run("INSERT INTO scans (right_id, lane, steward_id, result, classification, scanned_at, event_id) VALUES (?,?,?,?,?,?,?)",
        [record.right_id, record.lane, record.steward_id, record.result, record.classification, record.scanned_at, device.event_id]);
      result.scans.accepted++;
      continue;
    }
    if (record.type === "pos_sale") {
      const float = db.query("SELECT * FROM cash_floats WHERE event_id = ? AND lane = ?").get(device.event_id, record.lane) as
        { serial_start: number; serial_next: number } | undefined;
      if (!float) throw new FieldSyncError(`no cash float assigned for lane ${record.lane}`, 422);
      if (record.float_serial !== float.serial_next) {
        throw new FieldSyncError(`float serial violation on lane ${record.lane}: expected ${float.serial_next}, got ${record.float_serial} (serialized float — no gaps, no dupes)`, 422);
      }
      db.run(
        "INSERT INTO pos_sales (event_id, lane, float_serial, tier_id, qty, amount_minor, ccy, device_id, sold_at, batch_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
        [device.event_id, record.lane, record.float_serial, record.tier_id, record.qty, record.amount_minor, record.ccy, batch.device_id, record.sold_at, batchId],
      );
      db.run("UPDATE cash_floats SET serial_next = ? WHERE event_id = ? AND lane = ?", [record.float_serial + 1, device.event_id, record.lane]);
      result.pos_sales++;
      continue;
    }
    if (record.type === "paper") {
      db.run("INSERT INTO scans (right_id, lane, steward_id, result, classification, scanned_at, event_id) VALUES (?,?,?,?,?,?,?)",
        ["", record.lane, device.steward_id, "ASSISTED_ENTRY", "paper", record.recorded_at, device.event_id]);
      result.paper++;
      continue;
    }
  }
  return result;
}

/** Written adjudication decision for a partitioned-zone conflict (view 13:
 * every conflict gets a written decision; right-to-admission fallback means
 * the fan was admitted once and the duplicate is logged — never double-reject). */
export function adjudicateException(exceptionId: number, decision: string): { ok: boolean } {
  const res = db.run("UPDATE field_exceptions SET status = 'ADJUDICATED', adjudication = ?, adjudicated_at = ? WHERE id = ? AND status = 'OPEN'", [
    decision,
    now(),
    exceptionId,
  ]);
  return { ok: res.changes > 0 };
}

/* ---------------- chain verification + closeout ---------------- */

export interface ChainVerify {
  device_id: string;
  lane: string;
  batches: number;
  chain_ok: boolean;
  broken_at_seq?: number;
}

/** Walk a device's batch chain: seq continuity, hash links, every signature
 * (edge/snapshot.rs verify_chain semantics). */
export function verifyDeviceChain(deviceId: string): ChainVerify {
  const device = db.query("SELECT * FROM field_devices WHERE id = ?").get(deviceId) as
    { id: string; lane: string; device_key: string; state_digest: string; seq: number } | undefined;
  if (!device) return { device_id: deviceId, lane: "?", batches: 0, chain_ok: false };
  const batches = db.query("SELECT * FROM field_batches WHERE device_id = ? ORDER BY seq").all(deviceId) as
    { seq: number; prev_hash: string; state_digest: string; signature: string }[];
  if (batches.length === 0) return { device_id: deviceId, lane: device.lane, batches: 0, chain_ok: true };
  let prev = createHash("sha256").update(`${deviceId}|genesis`).digest("hex");
  let expectedSeq = 1;
  for (const b of batches) {
    if (b.seq !== expectedSeq || b.prev_hash !== prev) {
      return { device_id: deviceId, lane: device.lane, batches: batches.length, chain_ok: false, broken_at_seq: b.seq };
    }
    const sig = createHmac("sha256", Buffer.from(device.device_key, "hex"))
      .update(`${deviceId}|${b.seq}|${b.prev_hash}|${b.state_digest}`)
      .digest("hex");
    if (sig !== b.signature) {
      return { device_id: deviceId, lane: device.lane, batches: batches.length, chain_ok: false, broken_at_seq: b.seq };
    }
    prev = b.state_digest;
    expectedSeq++;
  }
  return { device_id: deviceId, lane: device.lane, batches: batches.length, chain_ok: prev === device.state_digest };
}

export interface CloseoutLane {
  lane: string;
  manifest: { expected_admissions: number; serial_start: number; signature: string };
  serials: { assigned: number; next: number; gaps: boolean; duplicates: boolean };
  cash: { sales: number; total_minor: number; ccy: string };
  digital: { admitted: number; duplicates: number; conflicts: number; paper: number };
}

export interface CloseoutReport {
  ok: boolean;
  event_id: string;
  lanes: CloseoutLane[];
  chains: ChainVerify[];
  exceptions: { total: number; open: number; adjudicated: number };
  totals: { expected: number; admitted: number; assisted_paper: number; admitted_total: number; within_manifest: boolean };
}

/** Event closeout (gate-ops runbook): cash vs digital reconciliation per
 * gate, serialized-float continuity, signed-manifest chain verification,
 * every conflict carrying a written adjudication — the evidence bundle. */
export function fieldCloseout(eventId: string): CloseoutReport {
  const floats = db.query("SELECT * FROM cash_floats WHERE event_id = ? ORDER BY lane").all(eventId) as
    { lane: string; serial_start: number; serial_next: number; manifest_signature: string }[];
  const devices = db.query("SELECT id FROM field_devices WHERE event_id = ?").all(eventId) as { id: string }[];
  const exceptions = db.query("SELECT status, COUNT(*) AS c FROM field_exceptions WHERE event_id = ? GROUP BY status").all(eventId) as
    { status: string; c: number }[];
  const totalExc = exceptions.reduce((a, e) => a + e.c, 0);
  const openExc = exceptions.find((e) => e.status === "OPEN")?.c ?? 0;

  const lanes: CloseoutLane[] = floats.map((f) => {
    const sales = db.query("SELECT * FROM pos_sales WHERE event_id = ? AND lane = ? ORDER BY float_serial").all(eventId, f.lane) as
      { float_serial: number; amount_minor: number; ccy: string; qty: number }[];
    let gaps = false;
    let dupes = false;
    let expectedSerial = f.serial_start;
    for (const s of sales) {
      if (s.float_serial !== expectedSerial) {
        if (s.float_serial > expectedSerial) gaps = true;
        else dupes = true;
        expectedSerial = s.float_serial;
      }
      expectedSerial++;
    }
    const scanCounts = db
      .query(
        `SELECT
           SUM(CASE WHEN result = 'ADMITTED' THEN 1 ELSE 0 END) AS admitted,
           SUM(CASE WHEN classification = 'duplicate' THEN 1 ELSE 0 END) AS duplicates,
           SUM(CASE WHEN classification = 'conflict' THEN 1 ELSE 0 END) AS conflicts,
           SUM(CASE WHEN classification = 'paper' THEN 1 ELSE 0 END) AS paper
         FROM scans WHERE lane = ? AND event_id = ?`,
      )
      .get(f.lane, eventId) as { admitted: number; duplicates: number; conflicts: number; paper: number };
    const manifestRow = db.query("SELECT manifest_signature FROM cash_floats WHERE event_id = ? AND lane = ?").get(eventId, f.lane) as
      { manifest_signature: string };
    const expected = expectedAdmissions(eventId);
    return {
      lane: f.lane,
      manifest: { expected_admissions: expected, serial_start: f.serial_start, signature: manifestRow.manifest_signature.slice(0, 16) + "…" },
      serials: { assigned: sales.length, next: f.serial_next, gaps, duplicates: dupes },
      cash: { sales: sales.length, total_minor: sales.reduce((a, s) => a + s.amount_minor, 0), ccy: sales[0]?.ccy ?? "USD" },
      digital: {
        admitted: scanCounts.admitted ?? 0,
        duplicates: scanCounts.duplicates ?? 0,
        conflicts: scanCounts.conflicts ?? 0,
        paper: scanCounts.paper ?? 0,
      },
    };
  });

  const chains = devices.map((d) => verifyDeviceChain(d.id));
  const totals = lanes.reduce(
    (a, l) => ({
      expected: Math.max(a.expected, l.manifest.expected_admissions),
      admitted: a.admitted + l.digital.admitted,
      assisted_paper: a.assisted_paper + l.digital.paper,
      admitted_total: 0,
      within_manifest: true,
    }),
    { expected: 0, admitted: 0, assisted_paper: 0, admitted_total: 0, within_manifest: true },
  );
  totals.admitted_total = totals.admitted + totals.assisted_paper;
  totals.within_manifest = totals.admitted_total <= totals.expected;

  const ok =
    chains.every((c) => c.chain_ok) &&
    lanes.every((l) => !l.serials.gaps && !l.serials.duplicates) &&
    openExc === 0 &&
    totals.within_manifest;

  return { ok, event_id: eventId, lanes, chains, exceptions: { total: totalExc, open: openExc, adjudicated: totalExc - openExc }, totals };
}
