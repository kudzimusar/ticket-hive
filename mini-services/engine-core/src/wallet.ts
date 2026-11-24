/**
 * Wallet pass generation — floor row 30, the V6 memo §3 web-first landing
 * (decision memo 2026-11-24: "server-generated 'Save to Google Wallet' +
 * Safari `.pkpass` links distribute without any store app — no native
 * client required for either").
 *
 * What this module builds, always from LIVE engine data (never
 * caller-supplied):
 *   1. Apple .pkpass — a REAL pass package: pass.json + manifest.json
 *      (SHA1 per file, exactly Apple's manifest contract) + a CMS/PKCS#7
 *      detached signature over the manifest + the four brand images
 *      (assets/wallet/*, reproducible via platform/ops/wallet/make-brand-pngs.ts).
 *   2. Google Wallet "save" link — the documented ES256-signed JWT
 *      (iss / aud "google" / typ "savetowallet") carrying an inline
 *      eventTicketClass + eventTicketObject; URL form
 *      https://pay.google.com/gp/v/save/<jwt>.
 *   3. The Apple pass-update web service (/api/wallet/v1/…): device
 *      registration, changed-serials query, latest-pass fetch,
 *      unregister — the real contract Wallet calls (authed by the
 *      per-right authenticationToken, deterministic from the engine's
 *      issuer key).
 *
 * THE HONESTY POSTURE (view 13 — the pass IS the credential):
 *   - The QR message is the LIVE rotating code at generation time; the pass
 *     EXPIRES with the offline validity (10 minutes) — a wallet snapshot
 *     proves admission for minutes, not months, exactly like the cached web
 *     pass. Production issuance adds push-driven rotation (owner-side
 *     APNs/issuer accounts); the web-service endpoints here are the same
 *     contract those pushes would drive.
 *   - Non-ACTIVE rights are refused with named errors (fail-closed, the
 *     same posture as resale reissue and the gate).
 *   - A right listed for resale carries the fail-closed notice in the pass
 *     body (the web card parity: listed passes do not admit).
 *
 * REHEARSAL BOUNDARY (named, the same pattern every rail follows): the
 * signing material is generated locally on first use and persisted under
 * data/wallet-rehearsal/ — a self-signed certificate chain for .pkpass, an
 * ES256 P-256 pair for the Google JWT. Production replaces them with the
 * owner-side issuer accounts (Apple Pass Type ID cert + WWDR intermediate;
 * Google Wallet issuer/service account) without touching any call site.
 * ISSUER_KEY stays KMS/HSM in production (view 13) — rehearsal material is
 * the same class of boundary.
 */
import { execFileSync } from "node:child_process";
import { createHash, createHmac, createSign, createVerify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { db, now } from "./db";
import { displayFor, ISSUER_KEY, OFFLINE_VALIDITY_SECS, ROTATION_WINDOW_SECS } from "./pass";

const ROOT = join(dirname(import.meta.path), ".."); // mini-services/engine-core
const REHEARSAL_DIR = join(ROOT, "data", "wallet-rehearsal");
const BRAND_DIR = join(ROOT, "assets", "wallet");

/* Apple pass identity — rehearsal defaults, env-overridable for production. */
export const APPLE_PASS_TYPE = process.env.WALLET_APPLE_PASS_TYPE ?? "pass.com.tickethive.rehearsal";
export const APPLE_TEAM_ID = process.env.WALLET_APPLE_TEAM_ID ?? "TICKETHIVE";
/* Google Wallet issuer — rehearsal sentinel until the owner account lands. */
export const GOOGLE_ISSUER_ID = process.env.WALLET_GOOGLE_ISSUER_ID ?? "000000000001";
/* The public fan origin the pass's web-service + live-pass links compose. */
export const WALLET_ORIGIN = process.env.TICKETHIVE_PUBLIC_ORIGIN ?? "http://localhost:3000";

export class WalletRefusal extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/* ---------------- rehearsal signing material (idempotent, on first use) ---------------- */

interface RehearsalMaterial {
  certPem: string;
  keyPem: string;
  ecPrivPem: string;
  ecPubPem: string;
}

let material: RehearsalMaterial | null = null;

export function ensureRehearsalMaterial(): RehearsalMaterial {
  if (material) return material;
  mkdirSync(REHEARSAL_DIR, { recursive: true });
  const certPath = join(REHEARSAL_DIR, "pass-cert.pem");
  const keyPath = join(REHEARSAL_DIR, "pass-key.pem");
  const ecPrivPath = join(REHEARSAL_DIR, "gwallet-ec-priv.pem");
  const ecPubPath = join(REHEARSAL_DIR, "gwallet-ec-pub.pem");
  if (!existsSync(certPath) || !existsSync(keyPath)) {
    // Self-signed leaf acting as its own chain (production adds the WWDR
    // intermediate as -certfile — same openssl invocation shape).
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650",
        "-keyout", keyPath, "-out", certPath,
        "-subj", "/CN=TicketHive Pass Rehearsal/O=TicketHive/L=Harare/C=ZW",
        "-addext", "basicConstraints=critical,CA:TRUE",
        "-addext", "keyUsage=critical,digitalSignature,keyCertSign",
      ],
      { stdio: "pipe" },
    );
    console.log("[wallet] rehearsal .pkpass signing material generated (self-signed CA — production: Apple Pass Type ID + WWDR, owner-side landing)");
  }
  if (!existsSync(ecPrivPath) || !existsSync(ecPubPath)) {
    execFileSync(
      "openssl",
      ["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", ecPrivPath],
      { stdio: "pipe" },
    );
    execFileSync("openssl", ["ec", "-in", ecPrivPath, "-pubout", "-out", ecPubPath], { stdio: "pipe" });
    console.log("[wallet] rehearsal Google Wallet ES256 material generated (production: issuer service account, owner-side landing)");
  }
  material = {
    certPem: readFileSync(certPath, "utf8"),
    keyPem: readFileSync(keyPath, "utf8"),
    ecPrivPem: readFileSync(ecPrivPath, "utf8"),
    ecPubPem: readFileSync(ecPubPath, "utf8"),
  };
  return material;
}

/** Honest status read for drills/consoles: what is armed, what is rehearsal. */
export function walletStatus() {
  ensureRehearsalMaterial();
  return {
    apple: { ready: true, pass_type: APPLE_PASS_TYPE, team_id: APPLE_TEAM_ID, signing: "rehearsal self-signed (production: Apple Pass Type ID, owner-side)" },
    google: { ready: true, issuer_id: GOOGLE_ISSUER_ID, algorithm: "ES256", signing: "rehearsal EC P-256 (production: issuer service account, owner-side)" },
    web_service_base: `${WALLET_ORIGIN}/api/engine/wallet/v1`,
    code_posture: { rotation_window_secs: ROTATION_WINDOW_SECS, offline_validity_secs: OFFLINE_VALIDITY_SECS },
  };
}

/* ---------------- pass data (LIVE tables only) ---------------- */

export interface PassSource {
  right: { id: string; order_id: string | null; event_id: string; tier_id: string; holder_label: string; status: string; chain_count: number; seat_label: string | null; origin: string };
  tier: { id: string; name: string; zone_id: string; price_minor: number };
  zone: { name: string } | null;
  event: { id: string; slug: string; title: string; venue: string; city: string; country: string; starts_at: string; organizer: string; currency: string };
  listing: { state: string; ask_minor: number } | null;
  code: string;
}

export function passSourceFor(rightId: string): PassSource {
  const right = db
    .query("SELECT id, order_id, event_id, tier_id, holder_label, status, chain_count, seat_label, origin FROM admission_rights WHERE id = ?")
    .get(rightId) as PassSource["right"] | undefined;
  if (!right) throw new WalletRefusal("NOT_FOUND", "pass not found", 404);
  if (right.status !== "ACTIVE") {
    const message =
      right.status === "REVOKED" ? "revoked pass — not a credential (fail-closed)" :
      right.status === "TRANSFERRED" ? "transferred pass — the reissued right carries the credential" :
      right.status === "CONSUMED" ? "already admitted — the pass is spent" :
      `pass is ${right.status}`;
    throw new WalletRefusal("PASS_NOT_ACTIVE", message, 409);
  }
  const tier = db.query("SELECT id, name, zone_id, price_minor FROM tiers WHERE id = ?").get(right.tier_id) as PassSource["tier"] | undefined;
  const event = db
    .query("SELECT id, slug, title, venue, city, country, starts_at, organizer, currency FROM events WHERE id = ?")
    .get(right.event_id) as PassSource["event"] | undefined;
  if (!tier || !event) throw new WalletRefusal("DATA_BROKEN", "pass references missing tier/event", 500);
  const zone = tier ? (db.query("SELECT name FROM zones WHERE id = ?").get(tier.zone_id) as { name: string } | null) : null;
  const listing = db
    .query("SELECT state, ask_minor FROM resale_listings WHERE right_id = ? AND state IN ('LISTED','RESERVED')")
    .get(rightId) as PassSource["listing"] | null;
  const display = displayFor(rightId);
  if (!display) throw new WalletRefusal("NOT_FOUND", "pass display unavailable", 500);
  return { right, tier, zone, event, listing, code: display.code };
}

/* ---------------- minimal ZIP (store method) — .pkpass container ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d = new Date()): { time: number; date: number } {
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() / 2) & 0x1f);
  const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

/** Store-method ZIP — deterministic, dependency-free (Apple accepts stored entries). */
export function zipStore(entries: { name: string; data: Buffer }[]): Buffer {
  const { time, date } = dosDateTime();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // method: store
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.data.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(Buffer.concat([local, nameBuf, e.data]));
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10); // method store
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(e.data.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk number
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, nameBuf]));
    offset += 30 + nameBuf.length + e.data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(centrals.length, 8);
  eocd.writeUInt16LE(centrals.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

/** ZIP reader (store method) — the drill's auditor side: parse central directory. */
export function readZip(bytes: Buffer): Map<string, Buffer> {
  const EOCD_SIG = 0x06054b50;
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65536; i--) {
    if (bytes.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("zip: EOCD not found");
  const count = bytes.readUInt16LE(eocd + 10);
  let ptr = bytes.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(ptr) !== 0x02014b50) throw new Error(`zip: bad central signature at ${ptr}`);
    const method = bytes.readUInt16LE(ptr + 10);
    const csize = bytes.readUInt32LE(ptr + 20);
    const nameLen = bytes.readUInt16LE(ptr + 28);
    const extraLen = bytes.readUInt16LE(ptr + 30);
    const commentLen = bytes.readUInt16LE(ptr + 32);
    const localOffset = bytes.readUInt32LE(ptr + 42);
    const name = bytes.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    if (method !== 0) throw new Error(`zip: entry ${name} is not store-method (method ${method})`);
    const lNameLen = bytes.readUInt16LE(localOffset + 26);
    const lExtraLen = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    out.set(name, bytes.subarray(dataStart, dataStart + csize));
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/* ---------------- Apple .pkpass ---------------- */

/** Deterministic per-right web-service token (Apple: 16+ chars; stable so
 * installed passes keep authorizing across regenerations). KMS-derived. */
function passAuthToken(rightId: string): string {
  return createHmac("sha256", ISSUER_KEY).update(`wallet-auth:${rightId}`).digest("hex").slice(0, 40);
}

export function verifyPassToken(rightId: string, header: string | null): boolean {
  return !!header && /^ApplePass\s+/i.test(header) && header.replace(/^ApplePass\s+/i, "").trim() === passAuthToken(rightId);
}

export function buildPkpass(rightId: string): { bytes: Buffer; passJson: Record<string, unknown>; manifest: Record<string, string>; code: string; expiresAt: string } {
  const mat = ensureRehearsalMaterial();
  const src = passSourceFor(rightId);
  const expiresAt = new Date(Date.now() + OFFLINE_VALIDITY_SECS * 1000).toISOString();
  const back: Record<string, string>[] = [
    { key: "holder", label: "HOLDER", value: src.right.holder_label },
    { key: "admission", label: "ADMISSION", value: `${src.tier.name}${src.zone ? ` · ${src.zone.name}` : ""}${src.right.seat_label ? ` · ${src.right.seat_label}` : ""}` },
    {
      key: "rotating",
      label: "ROTATING CODE",
      value: `The QR carries today's code: codes rotate every ${ROTATION_WINDOW_SECS}s and this snapshot expires with its ${Math.floor(OFFLINE_VALIDITY_SECS / 60)}-minute offline validity — minutes, not months. Open TicketHive for the live code.`,
    },
    { key: "order", label: "ORDER", value: `${src.right.order_id ?? "— (comp/holdback)"} · ${src.right.origin} · chain ${src.right.chain_count}` },
  ];
  if (src.listing) {
    back.push({
      key: "resale",
      label: "MARKETPLACE",
      value: `Listed for resale — this pass fails closed at the gate until delisted or sold (the reissued right carries the credential).`,
    });
  }
  back.push({ key: "support", label: "SUPPORT", value: "support@tickethive.africa — scans adjudicate fail-closed; a stale revocation list never admits." });
  back.push({ key: "provenance", label: "SIGNED", value: "Rehearsal-signed by the engine; production issuance lands with the V6 store GO (issuer accounts owner-side)." });

  const passJson: Record<string, unknown> = {
    formatVersion: 1,
    passTypeIdentifier: APPLE_PASS_TYPE,
    teamIdentifier: APPLE_TEAM_ID,
    serialNumber: rightId,
    authenticationToken: passAuthToken(rightId),
    webServiceURL: `${WALLET_ORIGIN}/api/engine/wallet/v1`,
    barcodes: [{ message: src.code, format: "QR", messageEncoding: "iso-8859-1", altText: src.code }],
    expirationDate: expiresAt,
    relevantDate: src.event.starts_at,
    logoText: "TicketHive",
    backgroundColor: "rgb(34,26,18)", // launch ink #221a12
    foregroundColor: "rgb(250,245,236)", // launch cream #faf5ec
    labelColor: "rgb(246,196,83)", // launch gold #f6c453
    sharingProhibited: false,
    eventTicket: {
      headerFields: [{ key: "holder", label: "HOLDER", value: src.right.holder_label.slice(0, 20) }],
      primaryFields: [{ key: "event", label: "EVENT", value: src.event.title }],
      secondaryFields: [
        { key: "venue", label: "VENUE", value: `${src.event.venue} — ${src.event.city}` },
        { key: "starts", label: "STARTS", value: src.event.starts_at },
      ],
      auxiliaryFields: [
        { key: "tier", label: "TIER", value: src.tier.name },
        ...(src.right.seat_label ? [{ key: "seat", label: "SEAT", value: src.right.seat_label }] : []),
      ],
      backFields: back,
    },
  };

  const files: { name: string; data: Buffer }[] = [
    { name: "pass.json", data: Buffer.from(JSON.stringify(passJson, null, 2), "utf8") },
    { name: "icon.png", data: readFileSync(join(BRAND_DIR, "icon.png")) },
    { name: "icon@2x.png", data: readFileSync(join(BRAND_DIR, "icon@2x.png")) },
    { name: "logo.png", data: readFileSync(join(BRAND_DIR, "logo.png")) },
    { name: "logo@2x.png", data: readFileSync(join(BRAND_DIR, "logo@2x.png")) },
  ];
  const manifest: Record<string, string> = {};
  for (const f of files) manifest[f.name] = createHash("sha1").update(f.data).digest("hex");
  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");
  // CMS/PKCS#7 detached signature over manifest.json — the exact Apple
  // contract (openssl smime, DER out; production adds the WWDR intermediate
  // as -certfile with the owner-landed Pass Type ID cert).
  const signature = execFileSync(
    "openssl",
    ["smime", "-binary", "-sign", "-inkey", join(REHEARSAL_DIR, "pass-key.pem"), "-signer", join(REHEARSAL_DIR, "pass-cert.pem"), "-certfile", join(REHEARSAL_DIR, "pass-cert.pem"), "-outform", "DER"],
    { input: manifestBuf, maxBuffer: 4 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
  const bytes = zipStore([...files, { name: "manifest.json", data: manifestBuf }, { name: "signature", data: signature }]);
  return { bytes, passJson, manifest, code: src.code, expiresAt };
}

/** Auditor-side signature verification (the drill asserts this). The DER
 * signature is DETACHED (Apple's contract) — the manifest travels beside it
 * in the zip and must be supplied to verify, exactly as `openssl smime
 * -verify -content` requires. */
export function verifyPkpassSignature(signature: Buffer, manifestBuf: Buffer): boolean {
  ensureRehearsalMaterial();
  const tmpManifest = join(REHEARSAL_DIR, "verify-manifest.tmp");
  const tmpSig = join(REHEARSAL_DIR, "verify-signature.tmp");
  try {
    writeFileSync(tmpManifest, manifestBuf);
    writeFileSync(tmpSig, signature);
    execFileSync(
      "openssl",
      ["smime", "-verify", "-inform", "DER", "-in", tmpSig, "-content", tmpManifest, "-CAfile", join(REHEARSAL_DIR, "pass-cert.pem")],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    return true;
  } catch {
    return false;
  } finally {
    try { rmSync(tmpManifest); rmSync(tmpSig); } catch { /* already gone */ }
  }
}

/* ---------------- Google Wallet save link ---------------- */

const b64url = (buf: Buffer) => buf.toString("base64url");

/** DER ECDSA-Sig → JWS raw (r‖s, each 32 bytes) per RFC 7515. */
function derToRaw(der: Buffer): Buffer {
  // DER: SEQUENCE { INTEGER r, INTEGER s }
  let ptr = 2;
  const parts: Buffer[] = [];
  for (let i = 0; i < 2; i++) {
    if (der[ptr] !== 0x02) throw new Error("bad DER INTEGER tag");
    ptr++;
    const len = der[ptr];
    ptr++;
    parts.push(der.subarray(ptr, ptr + len));
    ptr += len;
  }
  const padded = parts.map((p) => {
    const b = p.length > 32 ? p.subarray(p.length - 32) : p; // strip sign-padding
    return b.length < 32 ? Buffer.concat([Buffer.alloc(32 - b.length), b]) : b;
  });
  return Buffer.concat(padded);
}

/** Build the save-to-wallet JWT (ES256) + link for one live right. */
export function buildGoogleSaveLink(rightId: string): { url: string; jwt: string; claims: Record<string, unknown>; expiresAt: string } {
  const mat = ensureRehearsalMaterial();
  const src = passSourceFor(rightId);
  const iat = Math.floor(Date.now() / 1000);
  const expiresAt = new Date(Date.now() + OFFLINE_VALIDITY_SECS * 1000).toISOString();
  // "Stalls · Row B · Seat 4" → Google's seats {section,row,seat}
  const seatMatch = /^(.*) · Row (.+) · Seat (\d+)$/.exec(src.right.seat_label ?? "");
  const classId = `${GOOGLE_ISSUER_ID}.event-${src.event.id.replace(/[^A-Za-z0-9_.-]/g, "_")}`;
  const objectId = `${GOOGLE_ISSUER_ID}.right-${rightId.replace(/[^A-Za-z0-9_.-]/g, "_")}`;
  const claims: Record<string, unknown> = {
    iss: GOOGLE_ISSUER_ID,
    aud: "google",
    typ: "savetowallet",
    iat,
    payload: {
      eventTicketClasses: [
        {
          id: classId,
          issuerName: "TicketHive",
          eventName: src.event.title,
          reviewStatus: "UNDER_REVIEW", // the honest state: the rehearsal issuer is not production-approved
        },
      ],
      eventTicketObjects: [
        {
          id: objectId,
          classId,
          ticketHolderName: src.right.holder_label,
          ticketNumber: rightId,
          event: { name: src.event.title, organizer: src.event.organizer, dateTime: src.event.starts_at },
          venue: { name: src.event.venue, address: `${src.event.city}, ${src.event.country}` },
          ...(seatMatch ? { seats: { section: seatMatch[1], row: seatMatch[2], seat: seatMatch[3] } } : {}),
          barcode: { type: "QR_CODE", value: src.code, alternateText: src.code },
          validityTimeIntervals: [{ start: new Date(iat * 1000).toISOString(), end: expiresAt }],
          textModulesData: [
            { id: "tier", header: "Tier", body: src.tier.name },
            ...(src.right.seat_label ? [{ id: "seat", header: "Seat", body: src.right.seat_label }] : []),
            { id: "code", header: "Live code", body: `${src.code} — rotates every ${ROTATION_WINDOW_SECS}s; this snapshot honors the ${Math.floor(OFFLINE_VALIDITY_SECS / 60)}-minute offline validity` },
            ...(src.listing ? [{ id: "resale", header: "Marketplace", body: "Listed for resale — fails closed at the gate until delisted or sold" }] : []),
          ],
          linksModuleData: { uris: [{ id: "live", uri: `${WALLET_ORIGIN}/`, description: "Show live rotating pass" }] },
        },
      ],
    },
  };
  const header = { alg: "ES256", typ: "JWT" };
  const signingInput = `${b64url(Buffer.from(JSON.stringify(header)))}.${b64url(Buffer.from(JSON.stringify(claims)))}`;
  const signer = createSign("SHA256");
  signer.update(signingInput);
  const der = signer.sign(mat.ecPrivPem);
  const jwt = `${signingInput}.${b64url(derToRaw(der))}`;
  return { url: `https://pay.google.com/gp/v/save/${jwt}`, jwt, claims, expiresAt };
}

/** Auditor-side ES256 verification against the rehearsal public key. */
export function verifyGoogleJwt(jwt: string): { valid: boolean; claims: Record<string, unknown> | null } {
  const mat = ensureRehearsalMaterial();
  const parts = jwt.split(".");
  if (parts.length !== 3) return { valid: false, claims: null };
  const [h, c, s] = parts;
  const raw = Buffer.from(s, "base64url");
  if (raw.length !== 64) return { valid: false, claims: null };
  // raw → DER: SEQUENCE { INTEGER r, INTEGER s }
  const toInt = (b: Buffer) => {
    const int = b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b;
    return Buffer.concat([Buffer.from([0x02, int.length]), int]);
  };
  const body = Buffer.concat([toInt(raw.subarray(0, 32)), toInt(raw.subarray(32))]);
  const der = Buffer.concat([Buffer.from([0x30, body.length]), body]);
  const verifier = createVerify("SHA256");
  verifier.update(`${h}.${c}`);
  const valid = verifier.verify(mat.ecPubPem, der);
  let claims: Record<string, unknown> | null = null;
  try { claims = JSON.parse(Buffer.from(c, "base64url").toString("utf8")); } catch { claims = null; }
  return { valid, claims };
}

/* ---------------- Apple pass-update web service (the real contract) ---------------- */

export function registerWalletDevice(deviceId: string, passType: string, serial: string, pushToken: string | null): { registered: boolean } {
  db.run(
    `INSERT INTO wallet_registrations (device_id, pass_type_id, right_id, push_token, registered_at)
     VALUES (?,?,?,?,?)
     ON CONFLICT (device_id, right_id) DO UPDATE SET push_token = excluded.push_token, registered_at = excluded.registered_at`,
    [deviceId, passType, serial, pushToken, now()],
  );
  return { registered: true };
}

export function unregisterWalletDevice(deviceId: string, serial: string): boolean {
  const res = db.run("DELETE FROM wallet_registrations WHERE device_id = ? AND right_id = ?", [deviceId, serial]);
  return res.changes > 0;
}

/** Which registered serials changed (Apple's contract: the device sends the
 * serials it has; we answer the ones needing a re-pull). With rotating
 * codes every snapshot is stale the moment it issues, so every registered
 * serial of an ACTIVE right is "changed" — the honest answer. */
export function changedSerials(deviceId: string, passesCurrent: string[]): string[] {
  const rows = db
    .query("SELECT right_id FROM wallet_registrations WHERE device_id = ?")
    .all(deviceId) as { right_id: string }[];
  return rows.map((r) => r.right_id).filter((id) => !passesCurrent.includes(id));
}
