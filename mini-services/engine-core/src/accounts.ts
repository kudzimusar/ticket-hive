/**
 * R4 — fan accounts & ticket management (facts E13/E17/E18, mission
 * TH-REA-GAP-CLOSURE-R2-R8-01, 2026-11-25).
 *
 * REAL authenticated fan sessions replace the demo-token posture on the fan
 * surface. Security posture, in house style:
 *
 *  - passwords: Bun.password (argon2id) — never stored, never logged; the
 *    seeded demo cast keeps password_hash NULL and cannot password-login;
 *  - sessions: opaque 32-byte bearer tokens issued at login/register; the DB
 *    stores ONLY sha256(token) with a 30-day expiry and revoked_at; logout
 *    revokes; auth.ts resolves them for EVERY engine endpoint;
 *  - login failures: 401 with ONE generic message (no user enumeration —
 *    unknown email and wrong password are indistinguishable) and an in-memory
 *    5-failures/min limiter per email+IP (429 + retry hint);
 *  - favorites/alerts: account-scoped rows, every read/write re-checks
 *    ownership by user_id — a fan can only ever see and mutate their own;
 *  - transfers (fact E18): a claim code minted by the CURRENT owner of an
 *    ACTIVE admission right, bound to that right, TTL-bounded. While pending
 *    the pass fail-closes (right REVOKED + revocation row TRANSFER_PENDING —
 *    the same pattern resale uses while LISTED: a live code and an open
 *    hand-off of the same right cannot coexist). Claiming reissues the
 *    credential (old right → TRANSFERRED, fresh seed, chain_count + 1, seat
 *    carried) to the claiming fan, reusing the existing pass_claims
 *    machinery — the claim row IS the ownership hand-off (My passes and
 *    resale eligibility follow it, exactly as conversational claims do).
 *    Expiry returns the right to the owner (sweep, per resale's TTL pattern).
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import { resolveClientIp, requestSocket } from "./client-ip";
import { sessionTokenHash, type AuthUser } from "./auth";
import { ownerOfRight } from "./resale";
import { displayFor } from "./pass";

export const SESSION_TTL_DAYS = 30;
export const TRANSFER_TTL_SECS = 86_400; // 24h — a link a friend can actually use
const AUTH_FAILURE_LIMIT = 5;
const AUTH_FAILURE_WINDOW_MS = 60_000;
const CLAIM_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // same readable set as channels.ts (no 0/1/O/I)

export type AccountsResult<T> = { ok: true; value: T } | { ok: false; code: string; message: string; status: number };
const fail = (code: string, message: string, status: number) => ({ ok: false as const, code, message, status });

/* ---------------- login-failure rate limiting (engine-side) ---------------- */

/** In-memory by design (same posture as the fraud velocity counters): a
 * restart clears the window, never the accounts. Key = email + client IP. */
const authFailures = new Map<string, number[]>();

/* LR03 §3 rate-limiting repair: identity ONLY via trusted-proxy config
 * (TH_TRUSTED_PROXY_DEPTH) or the server-observed socket address. The
 * leftmost XFF entry is caller-controlled and is never used. */
function clientIp(req: Request): string {
  return resolveClientIp(req, requestSocket(req));
}

function authFailureKey(email: string, req: Request): string {
  return `${email.trim().toLowerCase()}|${clientIp(req)}`;
}

function recordAuthFailure(email: string, req: Request): void {
  const key = authFailureKey(email, req);
  const windowStart = Date.now() - AUTH_FAILURE_WINDOW_MS;
  const hits = (authFailures.get(key) ?? []).filter((t) => t > windowStart);
  hits.push(Date.now());
  authFailures.set(key, hits);
  if (authFailures.size > 5000) authFailures.clear(); // bounded memory
}

function authRateLimited(email: string, req: Request): number | null {
  const key = authFailureKey(email, req);
  const windowStart = Date.now() - AUTH_FAILURE_WINDOW_MS;
  const hits = (authFailures.get(key) ?? []).filter((t) => t > windowStart);
  authFailures.set(key, hits);
  if (hits.length >= AUTH_FAILURE_LIMIT) {
    return Math.max(1, Math.ceil((hits[0] + AUTH_FAILURE_WINDOW_MS - Date.now()) / 1000));
  }
  return null;
}

function clearAuthFailures(email: string, req: Request): void {
  authFailures.delete(authFailureKey(email, req));
}

/* ---------------- sessions ---------------- */

export interface SessionIssued {
  user: { id: string; email: string; name: string; role: string };
  token: string;
  expires_at: string;
}

function issueSession(userId: string): SessionIssued {
  const token = randomBytes(32).toString("hex");
  const id = `sess_${randomBytes(9).toString("hex")}`;
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000).toISOString();
  db.run(
    "INSERT INTO sessions (id, token_hash, user_id, created_at, expires_at, revoked_at) VALUES (?,?,?,?,?,NULL)",
    [id, sessionTokenHash(token), userId, now(), expiresAt],
  );
  const user = db.query("SELECT id, email, name, role FROM users WHERE id = ?").get(userId) as { id: string; email: string; name: string; role: string };
  return { user, token, expires_at: expiresAt };
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/i;

/* ---------------- register / login / logout ---------------- */

export async function registerFan(req: Request, params: { email?: string; password?: string; name?: string }): Promise<AccountsResult<SessionIssued>> {
  const email = String(params.email ?? "").trim().toLowerCase();
  const password = String(params.password ?? "");
  const name = String(params.name ?? "").trim().slice(0, 80);
  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    return fail("BAD_EMAIL", "enter a valid email address", 422);
  }
  if (password.length < 8) {
    return fail("WEAK_PASSWORD", "password must be at least 8 characters", 422);
  }
  if (password.length > 512) {
    return fail("BAD_PASSWORD", "password too long", 422);
  }
  if (!name) {
    return fail("BAD_NAME", "enter your name", 422);
  }
  const existing = db.query("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
  if (existing) {
    return fail("EMAIL_TAKEN", "an account with this email already exists — sign in instead", 409);
  }
  const id = `u_${randomBytes(9).toString("hex")}`;
  const passwordHash = await Bun.password.hash(password); // argon2id
  const tx = db.transaction(() => {
    // users.token is NOT NULL UNIQUE in the seeded schema; for real fans it is
    // an UNUSABLE random value — session tokens are the only live credential
    // (the static-token path remains the seeded demo cast's, for back-of-house).
    db.run(
      "INSERT INTO users (id, email, name, role, token, password_hash) VALUES (?,?,?,?,?,?)",
      [id, email, name, "fan", `x_${randomBytes(24).toString("hex")}`, passwordHash],
    );
  });
  try {
    tx();
  } catch (e) {
    // UNIQUE race on email between the check and the insert
    if (String(e).includes("UNIQUE")) return fail("EMAIL_TAKEN", "an account with this email already exists — sign in instead", 409);
    return fail("REGISTER_FAILED", e instanceof Error ? e.message : "registration failed", 500);
  }
  return { ok: true, value: issueSession(id) };
}

export async function loginFan(req: Request, params: { email?: string; password?: string }): Promise<AccountsResult<SessionIssued>> {
  const email = String(params.email ?? "").trim().toLowerCase();
  const password = String(params.password ?? "");
  if (!email || !password) {
    return fail("BAD_REQUEST", "email and password are required", 400);
  }
  const limited = authRateLimited(email, req);
  if (limited !== null) {
    return fail("AUTH_RATE_LIMITED", `too many failed sign-in attempts — try again in ${limited}s`, 429);
  }
  const row = db.query("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
    | { id: string; password_hash: string | null }
    | undefined;
  // ONE generic refusal for unknown email, demo account and wrong password —
  // the response must not reveal which (no user enumeration).
  const generic = () => fail("AUTH_INVALID", "invalid email or password", 401);
  if (!row || !row.password_hash) {
    recordAuthFailure(email, req);
    return generic();
  }
  const verified = await Bun.password.verify(password, row.password_hash);
  if (!verified) {
    recordAuthFailure(email, req);
    return generic();
  }
  clearAuthFailures(email, req);
  return { ok: true, value: issueSession(row.id) };
}

/** Revoke the session behind the presented bearer (logout). Idempotent. */
export function logoutFan(req: Request): AccountsResult<{ logged_out: true }> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return fail("UNAUTHORIZED", "authentication required", 401);
  db.run("UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL", [now(), sessionTokenHash(token)]);
  return { ok: true, value: { logged_out: true } };
}

/* ---------------- whoami (fan header state) ---------------- */

export interface FavoriteRow { event_id: string; created_at: string }
export interface AlertRow { id: string; event_id: string; kind: "ALERT" | "REMINDER" | "WATCHLIST"; created_at: string }

export function fanAccountState(userId: string): { favorites: FavoriteRow[]; alerts: AlertRow[] } {
  const favorites = db
    .query("SELECT event_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC LIMIT 200")
    .all(userId) as FavoriteRow[];
  const alerts = db
    .query("SELECT id, event_id, kind, created_at FROM alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT 200")
    .all(userId) as AlertRow[];
  return { favorites, alerts };
}

/* ---------------- favorites (fact E13) ---------------- */

const EVENT_CARD_SQL = `SELECT id, slug, title, category, city, country, market, venue, starts_at,
  organizer, cover, currency, transfer_enabled, status FROM events WHERE id =`;

export function listFavorites(user: AuthUser) {
  const rows = db
    .query(
      `SELECT f.event_id, f.created_at, e.slug, e.title, e.category, e.city, e.venue, e.starts_at,
              e.cover, e.currency, e.market, e.status, e.transfer_enabled
       FROM favorites f JOIN events e ON e.id = f.event_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC LIMIT 200`,
    )
    .all(user.id) as any[];
  return {
    favorites: rows.map((r) => ({
      event_id: r.event_id,
      created_at: r.created_at,
      event: {
        id: r.event_id, slug: r.slug, title: r.title, category: r.category, city: r.city,
        venue: r.venue, starts_at: r.starts_at, cover: r.cover, currency: r.currency,
        market: r.market, status: r.status, transfer_enabled: !!r.transfer_enabled,
      },
    })),
  };
}

export function addFavorite(user: AuthUser, eventId: string): AccountsResult<FavoriteRow> {
  const id = String(eventId ?? "").trim();
  if (!id) return fail("BAD_REQUEST", "event_id is required", 400);
  const event = db.query(`${EVENT_CARD_SQL} ?`).get(id) as { id: string } | undefined;
  if (!event) return fail("NOT_FOUND", "event not found", 404);
  db.run("INSERT OR IGNORE INTO favorites (user_id, event_id, created_at) VALUES (?,?,?)", [user.id, id, now()]);
  return { ok: true, value: { event_id: id, created_at: now() } };
}

export function removeFavorite(user: AuthUser, eventId: string): AccountsResult<{ event_id: string }> {
  const id = String(eventId ?? "").trim();
  const res = db.run("DELETE FROM favorites WHERE user_id = ? AND event_id = ?", [user.id, id]);
  if (res.changes === 0) return fail("NOT_FOUND", "favorite not found", 404);
  return { ok: true, value: { event_id: id } };
}

/* ---------------- alerts: ticket alerts / reminders / watchlist (E17) ---------------- */

const ALERT_KINDS = ["ALERT", "REMINDER", "WATCHLIST"] as const;
type AlertKind = (typeof ALERT_KINDS)[number];

export function listAlerts(user: AuthUser) {
  const rows = db
    .query(
      `SELECT a.id, a.event_id, a.kind, a.created_at, e.slug, e.title, e.city, e.venue, e.starts_at, e.cover, e.currency, e.status
       FROM alerts a JOIN events e ON e.id = a.event_id
       WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 200`,
    )
    .all(user.id) as any[];
  return {
    alerts: rows.map((r) => ({
      id: r.id, event_id: r.event_id, kind: r.kind, created_at: r.created_at,
      event: { slug: r.slug, title: r.title, city: r.city, venue: r.venue, starts_at: r.starts_at, cover: r.cover, currency: r.currency, status: r.status },
    })),
  };
}

export function addAlert(user: AuthUser, params: { event_id?: string; kind?: string }): AccountsResult<AlertRow> {
  const eventId = String(params.event_id ?? "").trim();
  const kind = String(params.kind ?? "").toUpperCase() as AlertKind;
  if (!eventId) return fail("BAD_REQUEST", "event_id is required", 400);
  if (!ALERT_KINDS.includes(kind)) {
    return fail("BAD_KIND", `kind must be one of ${ALERT_KINDS.join(", ")}`, 422);
  }
  const event = db.query(`${EVENT_CARD_SQL} ?`).get(eventId) as { id: string } | undefined;
  if (!event) return fail("NOT_FOUND", "event not found", 404);
  const id = `al_${randomBytes(9).toString("hex")}`;
  try {
    db.run("INSERT INTO alerts (id, user_id, event_id, kind, created_at) VALUES (?,?,?,?,?)", [id, user.id, eventId, kind, now()]);
  } catch {
    return fail("ALERT_EXISTS", "you already have this alert for this event", 409);
  }
  return { ok: true, value: { id, event_id: eventId, kind, created_at: now() } };
}

/** Unknown-or-not-yours are the SAME 404 (an alert id must not leak whose it is). */
export function removeAlert(user: AuthUser, alertId: string): AccountsResult<{ id: string }> {
  const id = String(alertId ?? "").trim();
  const res = db.run("DELETE FROM alerts WHERE id = ? AND user_id = ?", [id, user.id]);
  if (res.changes === 0) return fail("NOT_FOUND", "alert not found", 404);
  return { ok: true, value: { id } };
}

/* ---------------- transfers (fact E18) ---------------- */

interface RightRow {
  id: string; order_id: string | null; event_id: string; tier_id: string;
  status: string; origin: string; holder_label: string; chain_count: number; seat_label: string | null;
}

const rightById = (id: string): RightRow | undefined =>
  db.query("SELECT id, order_id, event_id, tier_id, status, origin, holder_label, chain_count, seat_label FROM admission_rights WHERE id = ?")
    .get(id) as RightRow | undefined;

const eventOf = (eventId: string) =>
  db.query("SELECT id, slug, title, city, transfer_enabled, status, starts_at FROM events WHERE id = ?").get(eventId) as
    | { id: string; slug: string; title: string; city: string; transfer_enabled: number; status: string; starts_at: string }
    | undefined;

/** The eligibility battery for handing a pass to another fan (resale.ts's
 * listingEligibility is the template — every refusal names its rule). */
function transferEligibility(user: AuthUser, rightId: string):
  | { ok: true; right: RightRow; event: { id: string; slug: string; title: string; transfer_enabled: number; status: string; starts_at: string } }
  | { ok: false; code: string; message: string; status: number } {
  const right = rightById(rightId);
  if (!right) return fail("NOT_FOUND", "admission right not found", 404);
  // open hand-off first — while a transfer is pending the right is deliberately
  // fail-closed (REVOKED); the honest refusal here is the pending transfer,
  // not "this pass is REVOKED"
  const pending = db
    .query("SELECT code FROM pass_claims WHERE right_id = ? AND kind = 'TRANSFER' AND state = 'OPEN'")
    .get(rightId) as { code: string } | undefined;
  if (pending) {
    return fail("TRANSFER_PENDING", `this pass already has an open transfer (code ${pending.code})`, 409);
  }
  if (right.status !== "ACTIVE") {
    return fail("TRANSFER_RIGHT_NOT_ACTIVE", `this pass is ${right.status} — only ACTIVE passes may be transferred`, 409);
  }
  if (right.origin !== "ORDER" && right.origin !== "RESALE") {
    return fail("TRANSFER_NOT_TRANSFERABLE", `passes of origin ${right.origin} (comp/guest pools) are not transferable`, 403);
  }
  if (!right.order_id) {
    return fail("TRANSFER_NOT_TRANSFERABLE", "this pass has no purchase behind it and is not transferable", 403);
  }
  // ownership: the SAME resolver resale uses (order fan, overridden by a
  // claimed pass-claim) — only the current holder may hand the pass on.
  const owner = ownerOfRight(rightId);
  if (owner !== user.id) {
    return fail("TRANSFER_NOT_OWNER", "only the current holder of this pass may transfer it", 403);
  }
  const event = eventOf(right.event_id);
  if (!event) return fail("NOT_FOUND", "event not found", 404);
  if (!event.transfer_enabled) {
    return fail("TRANSFER_DISABLED", "this event has transfers disabled by the organizer", 409);
  }
  if (event.status !== "ON_SALE" && event.status !== "DRILL") {
    return fail("TRANSFER_EVENT_CLOSED", `event status is ${event.status}`, 409);
  }
  if (new Date(event.starts_at).getTime() < Date.now()) {
    return fail("TRANSFER_EVENT_PAST", "this event has already started — transfers close at showtime", 409);
  }
  const listed = db
    .query("SELECT id FROM resale_listings WHERE right_id = ? AND state IN ('LISTED','RESERVED')")
    .get(rightId) as { id: string } | undefined;
  if (listed) {
    return fail("TRANSFER_LISTED", "this pass is listed on the resale marketplace — cancel the listing before transferring it", 409);
  }
  return { ok: true as const, right, event };
}

function mintTransferCode(): string {
  for (let attempt = 0; attempt < 6; attempt++) {
    let code = "T"; // transfer codes carry a leading T — visually distinct in a message
    const bytes = randomBytes(8);
    for (let i = 0; i < 8; i++) code += CLAIM_ALPHABET[bytes[i] % CLAIM_ALPHABET.length];
    const probe = db.query("SELECT 1 FROM pass_claims WHERE code = ?").get(code);
    if (!probe) return code;
  }
  throw new Error("transfer code space exhausted");
}

export interface TransferIssued {
  claim_code: string;
  claim_url: string;
  expires_at: string;
  right_id: string;
}

export function createTransfer(user: AuthUser, params: { right_id?: string; to_phone?: string }): AccountsResult<TransferIssued> {
  const rightId = String(params.right_id ?? "").trim();
  if (!rightId) return fail("BAD_REQUEST", "right_id is required", 400);
  const eligible = transferEligibility(user, rightId);
  if (!eligible.ok) return eligible;
  // optional phone binding (same last-9-digits matching as the conversational
  // claim bridge): when set, ONLY the number that ordered-…-for-the-recipient
  // can redeem through the phone flow; the session-authenticated claim path
  // below enforces it too.
  const phone = String(params.to_phone ?? "").replace(/\D/g, "");
  if (params.to_phone && phone.length < 9) {
    return fail("BAD_PHONE", "recipient phone must have at least 9 digits", 422);
  }
  const code = mintTransferCode();
  const expiresAt = new Date(Date.now() + TRANSFER_TTL_SECS * 1000).toISOString();
  const ts = now();
  const tx = db.transaction(() => {
    db.run(
      `INSERT INTO pass_claims (code, order_id, channel, phone, state, created_at, kind, right_id, from_user_id, expires_at)
       VALUES (?,?,?,?, 'OPEN', ?, 'TRANSFER', ?, ?, ?)`,
      [code, eligible.right.order_id, "transfer", phone, ts, rightId, user.id, expiresAt],
    );
    // fail-closed while the hand-off is open — the resale LISTED pattern:
    // the holder's own code must stop admitting at the gate AND on the signed
    // offline revocation snapshot (a live rotating code and an open hand-off
    // of the same right cannot coexist). Expiry/claim resolves it below.
    db.run("UPDATE admission_rights SET status = 'REVOKED' WHERE id = ? AND status = 'ACTIVE'", [rightId]);
    db.run("INSERT OR REPLACE INTO revocations (right_id, reason, revoked_at) VALUES (?,?,?)", [rightId, "TRANSFER_PENDING", ts]);
  });
  try {
    tx();
  } catch (e) {
    return fail("TRANSFER_FAILED", e instanceof Error ? e.message : "transfer failed", 500);
  }
  return { ok: true, value: { claim_code: code, claim_url: `/?claim=${code}`, expires_at: expiresAt, right_id: rightId } };
}

const lastDigits = (phone: string) => phone.replace(/\D/g, "").slice(-9);

interface ClaimRow {
  code: string; order_id: string; phone: string; state: string; claimed_by: string | null;
  kind: string; right_id: string | null; from_user_id: string | null; expires_at: string | null;
}

/** The credential hand-off every transfer claim ends in — the SAME commit
 * shape reissueRightForSale uses (old right → TRANSFERRED, fresh-seed right
 * for the claimer with the seat carried, chain + 1, listing cancelled).
 * Shared by the direct claim path (one transaction with the claim itself) and
 * the sweep's finisher for claims redeemed through the EXISTING
 * /api/channels/claim bridge (that path writes the claim row; this completes
 * the credential side within a second). MUST run inside a transaction. */
function finalizeTransferHandoff(oldRight: RightRow, claimerId: string, ts: string): string {
  const claimer = db.query("SELECT name, email FROM users WHERE id = ?").get(claimerId) as
    | { name: string; email: string }
    | undefined;
  const holderLabel = claimer?.name ?? (claimer?.email || "Ticket holder");
  const newRightId = `aright_${randomBytes(9).toString("hex")}`;
  const chain = oldRight.chain_count + 1;
  // 1. the credential-chain transfer (origin PRESERVED — a transfer changes
  //    the holder, not the money provenance): old right dies (TRANSFERRED —
  //    its seed stays index-matched so the scanner classifies the dead code
  //    REJECTED_NOT_ACTIVE, fail-closed), new right carries the seat, fresh
  //    seed, chain + 1
  db.run("UPDATE admission_rights SET status = 'TRANSFERRED', chain_count = ? WHERE id = ?", [chain, oldRight.id]);
  db.run(
    `INSERT INTO admission_rights (id, order_id, event_id, tier_id, holder_seed, status, holder_label, chain_count, issued_at, origin, seat_label)
     VALUES (?,?,?,?,?,'ACTIVE',?,?,?, ?, ?)`,
    [newRightId, oldRight.order_id, oldRight.event_id, oldRight.tier_id, randomBytes(32).toString("hex"), holderLabel, chain, ts, oldRight.origin, oldRight.seat_label ?? null],
  );
  // 2. v2.7 (row 8): the seat follows the right (ref re-point keeps seat
  //    conservation honest for the recipient's pass)
  db.run("UPDATE seats SET ref = ? WHERE ref = ?", [newRightId, oldRight.id]);
  // 3. the revocation row the mint wrote hardens for offline scanners as
  //    TRANSFER_SOLD (engine-side the old status TRANSFERRED already refuses)
  db.run("UPDATE revocations SET reason = 'TRANSFER_SOLD' WHERE right_id = ? AND reason = 'TRANSFER_PENDING'", [oldRight.id]);
  // 4. the claim override IS the ownership hand-off — and the claim row is
  //    re-pointed to the NEW right so ownership resolves PER-RIGHT (2026-11-25
  //    fix: order-level resolution made a transferred pass flip its SIBLING
  //    passes to the claimer; the resolver in resale.ts now scopes transfer
  //    claims by right_id, so the row must track the live credential).
  db.run(
    "UPDATE resale_listings SET state = 'CANCELLED', cancel_reason = 'TRANSFER_CLAIMED', updated_at = ? WHERE right_id = ? AND state IN ('LISTED','RESERVED')",
    [ts, oldRight.id],
  );
  return newRightId;
}

/** Re-point the transfer claim row to the live right (call inside the claim
 * transaction, after finalizeTransferHandoff returns the new right id). */
function pointClaimAtNewRight(code: string, newRightId: string): void {
  db.run("UPDATE pass_claims SET right_id = ? WHERE code = ? AND kind = 'TRANSFER'", [newRightId, code]);
}

/** Redeem a transfer claim code: moves the pass to the claiming fan. */
export function claimTransfer(user: AuthUser, params: { code?: string; phone?: string }): AccountsResult<{
  claimed: string;
  right_id_old: string;
  right_id_new: string;
  event: { slug: string; title: string };
  pass: ReturnType<typeof displayFor>;
}> {
  const code = String(params.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) return fail("BAD_REQUEST", "claim code required", 400);
  const row = db.query("SELECT * FROM pass_claims WHERE code = ?").get(code) as ClaimRow | undefined;
  if (!row || row.kind !== "TRANSFER" || !row.right_id) {
    return fail("NOT_FOUND", "unknown claim code", 404);
  }
  if (row.state === "CLAIMED") return fail("ALREADY_CLAIMED", "this code was already claimed", 409);
  if (row.state === "EXPIRED") return fail("TRANSFER_EXPIRED", "this transfer link expired — the pass returned to its owner", 409);
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    sweepTransfers(); // honest expiry right now, then the same refusal
    return fail("TRANSFER_EXPIRED", "this transfer link expired — the pass returned to its owner", 409);
  }
  if (row.phone && row.phone.replace(/\D/g, "").length >= 9) {
    if (lastDigits(row.phone) !== lastDigits(String(params.phone ?? ""))) {
      return fail("WRONG_NUMBER", "this transfer is bound to the recipient's phone number — enter that number", 403);
    }
  }
  if (row.from_user_id === user.id) {
    return fail("TRANSFER_SELF", "you already hold this pass", 409);
  }
  const oldRight = rightById(row.right_id);
  const revocation = db.query("SELECT reason FROM revocations WHERE right_id = ?").get(row.right_id) as { reason: string } | undefined;
  if (!oldRight || oldRight.status !== "REVOKED" || revocation?.reason !== "TRANSFER_PENDING") {
    // ops/refund took the pass over mid-flight (or state drifted) — fail-closed
    return fail("TRANSFER_UNAVAILABLE", "the pass behind this transfer is no longer available", 409);
  }
  const event = eventOf(oldRight.event_id);
  if (!event) return fail("NOT_FOUND", "event not found", 404);

  const ts = now();
  let newRightId = "";
  const tx = db.transaction(() => {
    // the claim redeems exactly once (conditional UPDATE = the atomicity
    // proof, the same pattern as the resale reserve), and the credential
    // hand-off commits with it — one transaction, no half-transfers
    const res = db.run(
      "UPDATE pass_claims SET state = 'CLAIMED', claimed_by = ?, claimed_at = ? WHERE code = ? AND state = 'OPEN'",
      [user.id, ts, code],
    );
    if (res.changes === 0) throw new Error("CLAIM_RACE");
    newRightId = finalizeTransferHandoff(oldRight, user.id, ts);
    // point the claim at the LIVE right so ownerOfRight resolves per-right
    // (sibling passes on the same order stay with their true holder)
    pointClaimAtNewRight(code, newRightId);
  });
  try {
    tx();
  } catch (e) {
    if (e instanceof Error && e.message === "CLAIM_RACE") {
      return fail("ALREADY_CLAIMED", "this code was already claimed", 409);
    }
    console.error("[transfer-claim] failed:", e);
    return fail("TRANSFER_CLAIM_FAILED", e instanceof Error ? e.message : "claim failed", 500);
  }
  const pass = displayFor(newRightId);
  return { ok: true, value: { claimed: code, right_id_old: oldRight.id, right_id_new: newRightId, event: { slug: event.slug, title: event.title }, pass: pass! } };
}

/* ---------------- transfer reads + the TTL sweep ---------------- */

function transferView(r: any, viewer: AuthUser) {
  const event = eventOf(r.event_id);
  return {
    claim_code: r.code,
    right_id: r.right_id,
    state: r.state,
    event: event ? { slug: event.slug, title: event.title, city: event.city ?? null, starts_at: event.starts_at } : null,
    to_phone_bound: !!(r.phone && String(r.phone).replace(/\D/g, "").length >= 9),
    expires_at: r.expires_at,
    created_at: r.created_at,
    claimed_at: r.claimed_at,
    claimed_by: r.claimed_by === viewer.id ? viewer.id : r.claimed_by ? "another fan" : null,
    mine: r.from_user_id === viewer.id,
  };
}

export function listTransfers(user: AuthUser) {
  const outgoing = db
    .query(
      `SELECT pc.*, ar.event_id FROM pass_claims pc JOIN admission_rights ar ON ar.id = pc.right_id
       WHERE pc.kind = 'TRANSFER' AND pc.from_user_id = ? ORDER BY pc.created_at DESC LIMIT 50`,
    )
    .all(user.id) as any[];
  const incoming = db
    .query(
      `SELECT pc.*, ar.event_id FROM pass_claims pc JOIN admission_rights ar ON ar.id = pc.right_id
       WHERE pc.kind = 'TRANSFER' AND pc.claimed_by = ? ORDER BY pc.claimed_at DESC LIMIT 50`,
    )
    .all(user.id) as any[];
  return { outgoing: outgoing.map((r) => transferView(r, user)), incoming: incoming.map((r) => transferView(r, user)) };
}

/** Expired transfer links return the pass to its owner: the claim row goes
 * EXPIRED and the fail-closed revocation lifts (the resale TTL sweep's exact
 * posture — "delist and the pass re-admits"). If ops/refund took the pass
 * over mid-flight (the revocation reason was replaced), the revocation STAYS
 * and only the claim dies — an ops-revoked pass never resurrects.
 *
 * The sweep is ALSO the finisher for transfers redeemed through the EXISTING
 * /api/channels/claim bridge (channels.ts, unmodified): that path flips the
 * claim row to CLAIMED + claimed_by; within a tick this sweep completes the
 * credential hand-off (reissue to the claimer). The right's status is the
 * marker — REVOKED + TRANSFER_PENDING means "claimed but not finalized". */
export function sweepTransfers(): number {
  const stale = db
    .query("SELECT code, right_id FROM pass_claims WHERE kind = 'TRANSFER' AND state = 'OPEN' AND expires_at IS NOT NULL AND expires_at <= ?")
    .all(now()) as { code: string; right_id: string }[];
  for (const row of stale) {
    const tx = db.transaction(() => {
      db.run("UPDATE pass_claims SET state = 'EXPIRED' WHERE code = ? AND state = 'OPEN'", [row.code]);
      const revocation = db.query("SELECT reason FROM revocations WHERE right_id = ?").get(row.right_id) as { reason: string } | undefined;
      if (revocation?.reason === "TRANSFER_PENDING") {
        db.run("DELETE FROM revocations WHERE right_id = ? AND reason = 'TRANSFER_PENDING'", [row.right_id]);
        db.run("UPDATE admission_rights SET status = 'ACTIVE' WHERE id = ? AND status = 'REVOKED'", [row.right_id]);
      }
    });
    try {
      tx();
    } catch (e) {
      console.error("[transfer-sweep] error", e);
    }
  }
  // finisher: claims redeemed through the legacy bridge, hand-off not yet done
  // 2026-11-25 fix: a right REVOKED with an OPEN transfer claim is PENDING,
  // not redeemed-unfinalized — the finisher must skip it (a collision here
  // consumed a pending transfer's right through an older claimed claim).
  const claimed = db
    .query(
      `SELECT pc.code, pc.claimed_by, pc.right_id FROM pass_claims pc
       JOIN admission_rights ar ON ar.id = pc.right_id
       WHERE pc.kind = 'TRANSFER' AND pc.state = 'CLAIMED' AND pc.claimed_by IS NOT NULL
         AND ar.status = 'REVOKED'
         AND NOT EXISTS (SELECT 1 FROM pass_claims o WHERE o.right_id = ar.id AND o.kind = 'TRANSFER' AND o.state = 'OPEN')`,
    )
    .all() as { code: string; claimed_by: string; right_id: string }[];
  for (const row of claimed) {
    const revocation = db.query("SELECT reason FROM revocations WHERE right_id = ?").get(row.right_id) as { reason: string } | undefined;
    if (revocation?.reason !== "TRANSFER_PENDING") continue; // ops took over — fail-closed, no hand-off
    const right = rightById(row.right_id);
    if (!right) continue;
    const newId = db.transaction(() => {
      const id = finalizeTransferHandoff(right, row.claimed_by, now());
      pointClaimAtNewRight(row.code, id);
      return id;
    });
    console.log(`[transfer-sweep] finalized legacy-bridge claim ${row.code} — pass reissued to ${row.claimed_by} (right ${newId})`);
  }
  return stale.length;
}

// the standing TTL sweep (self-owned loop — index.ts's 1s jobs block stays
// untouched; same cadence, same try/catch posture)
setInterval(() => {
  try {
    sweepTransfers();
  } catch (e) {
    console.error("[transfer-sweep]", e);
  }
}, 1000);
