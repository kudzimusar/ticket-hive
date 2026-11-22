"use client";

/**
 * TicketHive field device — the browser mirror of the engine-core
 * FieldDevice (mini-services/engine-core/src/field.ts), which mirrors the
 * Rust authority crates platform/pass (view 13 rotating codes) and
 * platform/edge (view 9/13 offline sync). This is what a steward's phone
 * runs at the gate: everything below works with the network fully off
 * (Web Crypto local verification against the cached key-set snapshot);
 * only bootstrap and sync touch the engine.
 */

export const ROTATION_WINDOW_SECS = 30;
export const OFFLINE_VALIDITY_SECS = 600;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export interface KeySetEntry {
  right_id: string;
  holder_seed: string;
  status: string;
  tier_id: string;
  holder_label: string;
}

export interface KeySetSnapshot {
  event_id: string;
  entries: KeySetEntry[];
  valid_until: string;
  snapshot_hash: string;
}

export interface AdmissionManifest {
  venue_id: string;
  event_id: string;
  valid_from: string;
  valid_until: string;
  expected_admissions: number;
  serial_start: number;
  signature: string;
}

export interface FieldBootstrap {
  device: { device_id: string; lane: string; steward_id: string; event_id: string };
  device_key: string;
  key_set: KeySetSnapshot;
  revocations: { entries: { right_id: string; reason: string; revoked_at: string }[]; valid_until: string; snapshot_hash: string };
  manifest: AdmissionManifest;
  tiers: { id: string; name: string; price_minor: number; ccy: string }[];
  offline_valid_until: string;
  /** S8: reserved walk-up seats for offline POS sales on this lane (0 = scan-only). */
  pos_seats: number;
  pos_tier_id: string | null;
}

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
  | { type: "pos_sale"; lane: string; float_serial: number; tier_id: string; qty: number; amount_minor: number; ccy: string; sold_at: string; receipt_code?: string }
  | { type: "paper"; lane: string; note: string; recorded_at: string };

export interface SignedBatch {
  device_id: string;
  seq: number;
  prev_hash: string;
  state_digest: string;
  signature: string;
  records: FieldRecord[];
}

/* ---------------- Web Crypto primitives (mirror of pass.ts math) ---------------- */

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", keyBytes as unknown as ArrayBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, data as unknown as ArrayBuffer);
  return new Uint8Array(sig);
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return bytesToHex(new Uint8Array(digest));
}

export function windowIndex(at: Date = new Date()): number {
  return Math.floor(at.getTime() / 1000 / ROTATION_WINDOW_SECS);
}

/** Rotating display code: HMAC-SHA256(seed, BE-i64(windowIndex)) → 10 Crockford
 * chars from the first 8 bytes (identical math to pass.ts / rotation.rs —
 * the window index is signed exactly as the crate: i64 big-endian). */
export async function displayCode(seedHex: string, at: Date = new Date()): Promise<string> {
  const w = windowIndex(at);
  const windowBytes = new Uint8Array(8);
  new DataView(windowBytes.buffer).setBigInt64(0, BigInt(w), false); // i64 to_be_bytes (rotation.rs)
  const mac = await hmacSha256(hexToBytes(seedHex), windowBytes);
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

export async function verifyCode(seedHex: string, code: string, at: Date = new Date(), toleranceWindows = 1): Promise<boolean> {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (let delta = -toleranceWindows; delta <= toleranceWindows; delta++) {
    const shifted = new Date(at.getTime() + delta * ROTATION_WINDOW_SECS * 1000);
    if ((await displayCode(seedHex, shifted)) === normalized) return true;
  }
  return false;
}

/** Deterministic canonical serialization — byte-identical to the engine's
 * canonicalRecords (sorted keys, insertion-ordered values). */
function canonicalRecords(records: FieldRecord[]): string {
  const canon = (obj: Record<string, unknown>) => JSON.stringify(Object.keys(obj).sort().map((k) => [k, obj[k]]));
  return JSON.stringify(records.map((r) => canon(r as unknown as Record<string, unknown>)));
}

const CROCKFORD_8 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** The offline POS receipt's anti-forgery code (mirror of field.ts
 * offlineReceiptCode): HMAC-SHA256(device key, event|lane|serial) → 8
 * Crockford chars. The engine verifies it at sync — a forged code 422s. */
async function offlineReceiptCode(deviceKeyHex: string, eventId: string, lane: string, serial: number): Promise<string> {
  const mac = await hmacSha256(hexToBytes(deviceKeyHex), new TextEncoder().encode(`${eventId}|${lane}|${serial}`));
  let code = "";
  let acc = 0n;
  let bits = 0;
  for (const byte of mac.subarray(0, 6)) {
    acc = (acc << 8n) | BigInt(byte);
    bits += 8;
    while (bits >= 5 && code.length < 8) {
      bits -= 5;
      code += CROCKFORD_8[Number((acc >> BigInt(bits)) & 0x1fn)];
    }
  }
  return code;
}

/* ---------------- the device ---------------- */

const STORAGE_KEY = "tickethive.field-device.v1";

interface DeviceState {
  bootstrap: FieldBootstrap;
  log: FieldRecord[];
  pending: FieldRecord[];
  admitted: [string, string][];
  localSales: number;
  batchSeq: number;
  lastDigest: string;
}

/** Offline-first field device. Construct from a bootstrap payload (fetched
 * via POST /api/field/bootstrap); persists to localStorage after every
 * action so a refresh mid-event loses nothing. */
export class FieldDeviceClient {
  private state: DeviceState;

  constructor(bootstrap: FieldBootstrap) {
    this.state = {
      bootstrap,
      log: [],
      pending: [],
      admitted: [],
      localSales: 0,
      batchSeq: 0,
      lastDigest: "",
    };
    void this.persist();
  }

  static async restore(): Promise<FieldDeviceClient | null> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const state = JSON.parse(raw) as DeviceState;
      const device = new FieldDeviceClient(state.bootstrap);
      device.state = state;
      return device;
    } catch {
      return null;
    }
  }

  private async persist(): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage full / private mode — the session keeps working in memory */
    }
  }

  get boot(): FieldBootstrap {
    return this.state.bootstrap;
  }
  get deviceId(): string {
    return this.state.bootstrap.device.device_id;
  }
  get lane(): string {
    return this.state.bootstrap.device.lane;
  }
  get eventId(): string {
    return this.state.bootstrap.device.event_id;
  }
  get log(): FieldRecord[] {
    return this.state.log;
  }
  get pending(): FieldRecord[] {
    return this.state.pending;
  }
  get manifest(): AdmissionManifest {
    return this.state.bootstrap.manifest;
  }
  get tiers() {
    return this.state.bootstrap.tiers;
  }
  get keySet(): KeySetSnapshot {
    return this.state.bootstrap.key_set;
  }
  get revocations() {
    return this.state.bootstrap.revocations;
  }

  /** Fail-open bound: local verification only while the cached key-set
   * snapshot is inside its validity window (view 13 release-gate metric). */
  windowOpen(at: Date = new Date()): boolean {
    return at < new Date(this.state.bootstrap.key_set.valid_until);
  }

  secondsToStale(at: Date = new Date()): number {
    return Math.max(0, Math.floor((new Date(this.state.bootstrap.key_set.valid_until).getTime() - at.getTime()) / 1000));
  }

  /** Verify + classify one code OFFLINE — no network, Web Crypto only. */
  async scan(code: string, at: Date = new Date()): Promise<FieldScanOutcome> {
    const lane = this.lane;
    const steward = this.state.bootstrap.device.steward_id;
    const base = { lane, steward_id: steward, offline_verified: true, scanned_at: at.toISOString() };
    if (!this.windowOpen(at)) {
      await this.push({ type: "paper", lane, note: `device window expired — assisted entry for code ${code}`, recorded_at: at.toISOString() });
      return { result: "REJECTED_DEVICE_WINDOW_EXPIRED", classification: "paper_fallback", ...base };
    }
    let matched: KeySetEntry | undefined;
    for (const entry of this.state.bootstrap.key_set.entries) {
      if (await verifyCode(entry.holder_seed, code, at)) {
        matched = entry;
        break;
      }
    }
    if (!matched) {
      await this.push({ type: "scan", right_id: "", lane, steward_id: steward, result: "REJECTED_UNKNOWN_CODE", classification: "rejected", scanned_at: at.toISOString() });
      return { result: "REJECTED_UNKNOWN_CODE", classification: "rejected", ...base };
    }
    if (this.state.bootstrap.revocations.entries.some((r) => r.right_id === matched!.right_id)) {
      await this.push({ type: "scan", right_id: matched.right_id, lane, steward_id: steward, result: "REJECTED_REVOKED", classification: "rejected", scanned_at: at.toISOString() });
      return { result: "REJECTED_REVOKED", right_id: matched.right_id, classification: "rejected", ...base };
    }
    if (matched.status === "CONSUMED" || matched.status === "TRANSFERRED") {
      await this.push({ type: "scan", right_id: matched.right_id, lane, steward_id: steward, result: "REJECTED_NOT_ACTIVE", classification: "rejected", scanned_at: at.toISOString() });
      return { result: "REJECTED_NOT_ACTIVE", right_id: matched.right_id, classification: "rejected", ...base };
    }
    const firstLane = this.state.admitted.find(([r]) => r === matched!.right_id)?.[1];
    if (firstLane === lane) {
      await this.push({ type: "scan", right_id: matched.right_id, lane, steward_id: steward, result: "DUPLICATE_SAME_LANE", classification: "duplicate", scanned_at: at.toISOString() });
      return { result: "DUPLICATE_SAME_LANE", right_id: matched.right_id, classification: "duplicate", ...base };
    }
    if (firstLane !== undefined) {
      await this.push({ type: "scan", right_id: matched.right_id, lane, steward_id: steward, result: "DUPLICATE_OTHER_LANE", classification: "conflict", scanned_at: at.toISOString() });
      return { result: "DUPLICATE_OTHER_LANE", right_id: matched.right_id, classification: "conflict", ...base };
    }
    this.state.admitted.push([matched.right_id, lane]);
    await this.push({ type: "scan", right_id: matched.right_id, lane, steward_id: steward, result: "ADMITTED", classification: "first_scan", scanned_at: at.toISOString() });
    return { result: "ADMITTED", right_id: matched.right_id, classification: "first_scan", ...base };
  }

  /** Cash-gate sale OFFLINE (S8 sprint depth) — serialized float serial +
   * anti-forgery receipt code + the reserved-walk-up seat guard (reserved
   * lanes sell only what they own; scan-only lanes keep the S6 float). */
  async posSale(tierId: string, qty: number): Promise<{ float_serial: number; amount_minor: number; ccy: string; receipt_code: string; seats_left: number }> {
    const tier = this.state.bootstrap.tiers.find((t) => t.id === tierId);
    if (!tier) throw new Error(`unknown tier: ${tierId}`);
    const posSeats = this.state.bootstrap.pos_seats ?? 0;
    if (posSeats > 0 && this.state.localSales >= posSeats) {
      throw new Error(`offline seat reservation exhausted (${posSeats} seats) — switch to assisted/paper entry or re-bootstrap with a larger pool`);
    }
    const serial = this.state.bootstrap.manifest.serial_start + this.state.localSales;
    this.state.localSales++;
    const amount = tier.price_minor * qty;
    const receiptCode = await offlineReceiptCode(this.state.bootstrap.device_key, this.state.bootstrap.device.event_id, this.lane, serial);
    await this.push({ type: "pos_sale", lane: this.lane, float_serial: serial, tier_id: tierId, qty, amount_minor: amount, ccy: tier.ccy, sold_at: new Date().toISOString(), receipt_code: receiptCode });
    return { float_serial: serial, amount_minor: amount, ccy: tier.ccy, receipt_code: receiptCode, seats_left: posSeats > 0 ? posSeats - this.state.localSales : -1 };
  }

  /** Assisted/paper entry (WCAG 2.1 AA — no fan turned away). */
  async paperEntry(note: string): Promise<void> {
    await this.push({ type: "paper", lane: this.lane, note, recorded_at: new Date().toISOString() });
  }

  private async push(record: FieldRecord): Promise<void> {
    this.state.log.push(record);
    if (record.type === "scan") {
      const dup = this.state.pending.some((p) => p.type === "scan" && p.right_id === record.right_id && p.lane === record.lane);
      if (!dup) this.state.pending.push(record);
    } else {
      this.state.pending.push(record);
    }
    await this.persist();
  }

  /** Drain the pending queue into a signed, hash-chained batch
   * (edge/snapshot.rs semantics — identical to the engine's FieldDevice). */
  async buildBatch(): Promise<SignedBatch> {
    const records = this.state.pending;
    const stateDigest = await sha256Hex(canonicalRecords(records));
    const seq = this.state.batchSeq + 1;
    const prevHash = this.state.lastDigest || (await sha256Hex(`${this.deviceId}|genesis`));
    const signature = bytesToHex(await hmacSha256(hexToBytes(this.state.bootstrap.device_key), new TextEncoder().encode(`${this.deviceId}|${seq}|${prevHash}|${stateDigest}`)));
    this.state.batchSeq = seq;
    this.state.lastDigest = stateDigest;
    this.state.pending = [];
    await this.persist();
    return { device_id: this.deviceId, seq, prev_hash: prevHash, state_digest: stateDigest, signature, records };
  }

  /** Forget the device (end of event / re-provision). */
  static wipe(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* nothing stored */
    }
  }
}
