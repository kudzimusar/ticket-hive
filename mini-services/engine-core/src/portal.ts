/**
 * Branded client portals (R8 / E19, TM1-class — "Account Manager" class) —
 * TH-REA-GAP-CLOSURE-R2-R8-01, schema v2.11.
 *
 * The per-client portal: one branded URL per corporate client
 * (`/?view=portal&id=<client id>`, distributed out-of-band by the account
 * manager — clients have no slug column, so the engine client id IS the
 * deep-link key), a one-time access code issued by the admin console, and a
 * client-scoped session that carries exactly the Account-Manager surface
 * teardown E19 named: "purchase, upgrade, manage tickets; view and pay
 * invoices" — on the EXISTING machinery. No parallel application, no second
 * customer database, no new ledger: every read and write rides clients +
 * corporate_orders + client_notes through the SAME creation core
 * (createCorporateOrder) the admin console uses.
 *
 * Security posture (the engine's established patterns, restated honestly):
 *
 *  - access code: 9 chars from the readable alphabet (no 0/1/O/I), stored
 *    ONLY as sha256(normalized code) with an epoch expiry; shown ONCE to the
 *    issuing admin, delivered to the client out-of-band, and CONSUMED by the
 *    first successful session start (LR03 §5 — one code buys exactly one
 *    sign-in; the 30-day session carries the client, and a new sign-in needs
 *    a freshly issued code). Revoking clears the
 *    hash (live sessions survive a code revoke — suspending the CLIENT
 *    (status PROSPECT) is what closes the door; stated in the response);
 *  - code attempts: in-memory 5-failures/min limiter per client IP (the
 *    accounts.ts login-failure pattern — 429 with a retry hint);
 *  - portal session: opaque 32-byte bearer, stored ONLY as sha256(token)
 *    in portal_sessions, 30-day expiry, revoke-own on sign-out. A portal
 *    session is NOT a user: auth.ts never resolves it, so the existing RBAC
 *    matrix answers 403 wherever a staff/admin route sees one, unchanged;
 *  - isolation: every portal read/write is scoped WHERE client_id =
 *    session.client_id; a cross-client id answers 404 (never 403 — the
 *    response must not confirm the id exists); a revoked/suspended client
 *    answers 403 on every portal route (checked in-handler, per request);
 *  - settle authority stays admin + written bank reference (amendment 02):
 *    the portal VIEWS invoices and REQUESTS settlement through a client
 *    note (the account team's working surface). POST /api/clients/orders/
 *    :id/settle with a portal token resolves to no user → 403 by the
 *    existing matrix. There is no portal path that moves money.
 */
import { randomBytes } from "node:crypto";
import { db, now } from "./db";
import { resolveClientIp, requestSocket, TRUSTED_PROXY_DEPTH } from "./client-ip";
import { sessionTokenHash, type AuthUser } from "./auth";
import { clientIp, clearHits, limitedRetryAfter, recordHit, windowHits } from "./rate-limit";
import { corporateOrderView, createCorporateOrder, listCorporateOrders } from "./clients";
import { isSeatedTier } from "./seats";

export const PORTAL_SESSION_TTL_DAYS = 30;
export const PORTAL_CODE_TTL_DAYS = 90;
const CODE_FAILURE_LIMIT = 5;
const CODE_FAILURE_WINDOW_MS = 60_000;
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // the readable set (no 0/1/O/I)
const CODE_BODY_LEN = 9;

export type PortalResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; message: string; status: number; retry_after?: number };
const fail = (code: string, message: string, status: number) => ({ ok: false as const, code, message, status });

/* ---------------- code-attempt rate limiting (LR05: shared SQLite windows) ---------------- */

/** LR05 (S03, 2026-11-26): the code-attempt limiter is DB-backed (shared
 * across runtime instances + restart-durable — see src/rate-limit.ts) and
 * keys on the trusted-proxy client IP. A wrong code must not reveal WHICH
 * client it nearly matched, so the limiter cannot key on it. */
const codeKey = (req: Request, ip: string) => `portal_code|${limiterIdentity(req, ip)}`;

/* TH-SOURCE-CONVERGENCE-01 (2026-11-27): unified client identity for the
 * portal code-attempt limiter — MR !5's LR03 §3 depth model when
 * TH_TRUSTED_PROXY_DEPTH > 0, else MR !3's LR05 ENGINE_TRUSTED_PROXIES
 * allowlist model, else the socket address. Never weaker than either
 * accepted contract (both fail-closed by default). */
function limiterIdentity(req: Request, ip: string): string {
  if (TRUSTED_PROXY_DEPTH > 0) return resolveClientIp(req, requestSocket(req));
  return clientIp(req, ip);
}

function recordCodeFailure(req: Request, ip: string): void {
  recordHit(codeKey(req, ip), CODE_FAILURE_WINDOW_MS);
}

function codeRateLimited(req: Request, ip: string): number | null {
  const hits = windowHits(codeKey(req, ip), CODE_FAILURE_WINDOW_MS);
  return limitedRetryAfter(hits, CODE_FAILURE_WINDOW_MS, CODE_FAILURE_LIMIT);
}

function clearCodeFailures(req: Request, ip: string): void {
  clearHits(codeKey(req, ip));
}

/* ---------------- session resolution (in-handler, per request) ---------------- */

export interface PortalSession {
  session_id: string;
  client_id: string;
  token: string;
  expires_at: string;
}

interface ClientRow {
  id: string;
  name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  market: string;
  segment: string;
  account_manager: string;
  status: string;
  created_at: string;
  brand_accent: string | null;
  /** R8 portal codes — schema v2.11 columns (nullable: one-time consumption nulls the hash) */
  portal_code_hash: string | null;
  portal_code_expires: number | null;
}

function clientById(clientId: string): ClientRow | null {
  return (db.query("SELECT * FROM clients WHERE id = ?").get(String(clientId ?? "")) as ClientRow | null) ?? null;
}

/** The profile the client sees about themselves (their own record — contact
 * details included because the portal IS the client; the portal code hash is
 * deliberately NOT returned). */
export function portalProfile(client: ClientRow) {
  const stats = db.query(
    `SELECT
       COUNT(*) AS invoices,
       COALESCE(SUM(CASE WHEN status IN ('INVOICED','SETTLED') THEN amount_minor ELSE 0 END), 0) AS invoiced_minor,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN amount_minor ELSE 0 END), 0) AS settled_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' THEN amount_minor ELSE 0 END), 0) AS outstanding_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' AND due_date < ? THEN amount_minor ELSE 0 END), 0) AS overdue_minor,
       COALESCE(SUM(CASE WHEN status = 'INVOICED' AND due_date < ? THEN 1 ELSE 0 END), 0) AS overdue_count,
       COALESCE(SUM(CASE WHEN status = 'SETTLED' THEN qty ELSE 0 END), 0) AS seats_settled
     FROM corporate_orders WHERE client_id = ?`,
  ).get(now(), now(), client.id) as Record<string, number>;
  return {
    id: client.id,
    name: client.name,
    contact_name: client.contact_name,
    contact_email: client.contact_email,
    contact_phone: client.contact_phone,
    market: client.market,
    segment: client.segment,
    account_manager: client.account_manager,
    status: client.status,
    created_at: client.created_at,
    brand_accent: client.brand_accent,
    stats,
    active_sessions: activeSessionCount(client.id),
  };
}

/** Branding only — the pre-sign-in landing card (public surface, exactly the
 * per-client branded site E19 describes; no contact details, no code state). */
export function portalBrandCard(clientId: string): PortalResult<{
  id: string;
  name: string;
  monogram: string;
  brand_accent: string | null;
  status: string;
  market: string;
  segment: string;
}> {
  const client = clientById(clientId);
  if (!client) return fail("PORTAL_NOT_FOUND", "no portal at this link — use the exact URL your account manager sent", 404);
  return {
    ok: true,
    value: {
      id: client.id,
      name: client.name,
      monogram: monogramOf(client.name),
      brand_accent: client.brand_accent,
      status: client.status,
      market: client.market,
      segment: client.segment,
    },
  };
}

function monogramOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  const first = words[0]?.[0] ?? "#";
  const second = words[1]?.[0] ?? words[0]?.[1] ?? "";
  return `${first}${second}`.toUpperCase();
}

function activeSessionCount(clientId: string): number {
  return (db
    .query("SELECT COUNT(*) AS n FROM portal_sessions WHERE client_id = ? AND revoked_at IS NULL AND expires_at > ?")
    .get(clientId, now()) as { n: number }).n;
}

/** Resolve the portal bearer. Throws nothing — returns a Fail so the route
 * skin can answer with the honest code (401 wrong/expired, 403 suspended). */
export function portalSession(req: Request): PortalResult<PortalSession> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return fail("PORTAL_UNAUTHORIZED", "portal session required — sign in with your client portal code", 401);
  const row = db
    .query("SELECT id, client_id, token_hash, expires_at, revoked_at FROM portal_sessions WHERE token_hash = ?")
    .get(sessionTokenHash(token)) as
    | { id: string; client_id: string; token_hash: string; expires_at: string; revoked_at: string | null }
    | undefined;
  // ONE generic refusal for unknown, signed-out and expired sessions — the
  // response must not distinguish them (no session enumeration).
  if (!row || row.revoked_at || row.expires_at <= now()) {
    return fail("PORTAL_SESSION_INVALID", "portal session expired or signed out — sign in again with your client portal code", 401);
  }
  const client = clientById(row.client_id);
  if (!client) return fail("PORTAL_SESSION_INVALID", "portal session expired or signed out — sign in again with your client portal code", 401);
  if (client.status !== "ACTIVE") {
    return fail("PORTAL_CLIENT_SUSPENDED", `portal access for '${client.name}' is suspended (${client.status}) — contact your account manager`, 403);
  }
  return { ok: true, value: { session_id: row.id, client_id: row.client_id, token, expires_at: row.expires_at } };
}

/* ---------------- sessions: start + end ---------------- */

function normalizeCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export interface PortalBrandCard {
  id: string;
  name: string;
  monogram: string;
  brand_accent: string | null;
  status: string;
  market: string;
  segment: string;
}

/** code → { token, expires, client } (the demo-fan loginFan shape). */
export function startPortalSession(req: Request, ip: string, params: { code?: string }): PortalResult<{ token: string; expires_at: string; code_consumed: boolean; client: PortalBrandCard }> {
  const limited = codeRateLimited(req, ip);
  if (limited !== null) {
    // LR03: the machine-readable retry window rides the 429 (the route sets
    // the Retry-After header from retry_after) alongside the message
    return { ok: false as const, code: "PORTAL_RATE_LIMITED", message: `too many failed portal code attempts — try again in ${limited}s`, status: 429, retry_after: limited };
  }
  const code = normalizeCode(params.code);
  if (!code) {
    return fail("BAD_CODE", "enter the portal access code your account manager issued", 422);
  }
  const client = (db.query("SELECT * FROM clients WHERE portal_code_hash = ?").get(sessionTokenHash(code)) as ClientRow | null) ?? null;
  // ONE generic refusal for wrong, revoked and expired codes (no client
  // enumeration — the failure is recorded against the caller's IP only).
  const generic = () => fail("PORTAL_CODE_INVALID", "that portal code is not valid — check the code your account manager issued (codes expire; a new one can be issued any time)", 401);
  if (!client || !client.portal_code_hash) {
    recordCodeFailure(req, ip);
    return generic();
  }
  if (typeof client.portal_code_expires !== "number" || client.portal_code_expires <= Date.now()) {
    recordCodeFailure(req, ip);
    return generic();
  }
  if (client.status !== "ACTIVE") {
    return fail("PORTAL_CLIENT_SUSPENDED", `portal access for '${client.name}' is suspended (${client.status}) — contact your account manager`, 403);
  }
  clearCodeFailures(req, ip);
  // LR03 §5 (A8 item 2) — ONE-TIME consumption: a portal code buys exactly
  // ONE session start. The live 30-day session carries the client from here;
  // replaying the code answers the generic PORTAL_CODE_INVALID (the hash is
  // gone), and a new sign-in needs a freshly issued code.
  //
  // LR05 (S02, 2026-11-26): the consumption is now a single CONDITIONAL
  // UPDATE (compare-and-swap on the live hash) inside a transaction with the
  // session INSERT — atomic under simultaneous requests AND across runtime
  // instances sharing this SQLite file. The row-count is the arbiter: exactly
  // one request's UPDATE can match the still-live hash; every other
  // simultaneous request (this process or another instance) loses and gets
  // the generic refusal.
  const token = randomBytes(32).toString("hex");
  const id = `psess_${randomBytes(9).toString("hex")}`;
  const expiresAt = new Date(Date.now() + PORTAL_SESSION_TTL_DAYS * 86_400_000).toISOString();
  let issued = false;
  db.transaction(() => {
    const consumed = db.run(
      "UPDATE clients SET portal_code_hash = NULL WHERE id = ? AND portal_code_hash = ?",
      [client.id, sessionTokenHash(code)],
    );
    if (consumed.changes !== 1) return; // a simultaneous start consumed it first
    db.run(
      "INSERT INTO portal_sessions (id, client_id, token_hash, created_at, expires_at, revoked_at) VALUES (?,?,?,?,?,NULL)",
      [id, client.id, sessionTokenHash(token), now(), expiresAt],
    );
    issued = true;
  })();
  if (!issued) {
    // Lost the race (this process or another instance): generic refusal —
    // no failure recorded (the code WAS valid; the caller simply lost).
    return generic();
  }
  console.log(`[portal] session opened for ${client.name} (${client.id}) — 30-day expiry, sha256-stored; access code consumed (one-time, atomic CAS)`);
  return {
    ok: true,
    value: {
      token,
      expires_at: expiresAt,
      code_consumed: true,
      client: {
        id: client.id,
        name: client.name,
        monogram: monogramOf(client.name),
        brand_accent: client.brand_accent,
        status: client.status,
        market: client.market,
        segment: client.segment,
      },
    },
  };
}

/** Revoke the session behind the presented portal bearer (sign-out). Idempotent. */
export function endPortalSession(req: Request): PortalResult<{ signed_out: true }> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return fail("PORTAL_UNAUTHORIZED", "portal session required", 401);
  db.run("UPDATE portal_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL", [now(), sessionTokenHash(token)]);
  return { ok: true, value: { signed_out: true } };
}

/* ---------------- scoped reads ---------------- */

/** The client's own invoices (listCorporateOrders already scopes by client). */
export function portalOrders(session: PortalSession) {
  return { orders: (listCorporateOrders(200, session.client_id) as { orders: unknown[] }).orders };
}

/** Scoped detail: the corporateOrderView projection + the rights/seats the
 * "manage tickets" surface shows (held seats while INVOICED, issued rotating
 * passes once SETTLED, the coordinator claim link). */
export function portalOrderDetail(session: PortalSession, orderId: string): PortalResult<Record<string, unknown>> {
  const view = corporateOrderView(String(orderId ?? ""));
  // cross-client id → 404 (never 403: the answer must not confirm existence)
  if (!view || (view as { client?: { id?: string } }).client?.id !== session.client_id) {
    return fail("PORTAL_NOT_FOUND", "no such invoice on this account", 404);
  }
  const rights = db
    .query("SELECT id, status, holder_label, seat_label, chain_count, issued_at FROM admission_rights WHERE order_id = ? ORDER BY issued_at, id")
    .all((view as { order_id: string }).order_id) as { id: string; status: string; holder_label: string; seat_label: string | null; chain_count: number; issued_at: string }[];
  const hold = db
    .query("SELECT id FROM holds WHERE order_id = ? AND state = 'ACTIVE' ORDER BY created_at DESC LIMIT 1")
    .get((view as { order_id: string }).order_id) as { id: string } | undefined;
  const heldSeats = hold
    ? (db
        .query("SELECT section, row_label, seat_num FROM seats WHERE status = 'HELD' AND ref = ? ORDER BY section, row_label, seat_num")
        .all(hold.id) as { section: string; row_label: string; seat_num: number }[])
        .map((s) => `${s.section} · Row ${s.row_label} · Seat ${s.seat_num}`)
    : [];
  return {
    ok: true,
    value: {
      ...view,
      rights,
      held_seats: heldSeats,
      seated: isSeatedTier((view as { tier: { id: string } }).tier.id),
      upgradeable: (view as { status: string }).status === "INVOICED" || (view as { status: string }).status === "SETTLED",
    },
  };
}

/* ---------------- scoped writes: purchase + upgrade (the SAME creation core) ---------------- */

/** The portal actor — recorded honestly on every row it creates (orders.
 * fan_user_id / corporate_orders.created_by / client_notes.author_id). It is
 * deliberately NOT a users row: the portal is a client, not a user. */
function portalActor(client: ClientRow): AuthUser {
  return { id: `portal:${client.id}`, email: "", name: `Client portal — ${client.name}`, role: "fan" };
}

/** Account-scoped purchase: the admin console's createCorporateOrder with
 * client_id pinned to the session — identical validation (live event, tier on
 * the event, qty 4–50, terms 7/14/30, zero oversell) and identical ledger
 * postings. No new money path exists here. */
export function portalPurchase(session: PortalSession, params: { slug?: string; tier_id?: string; qty?: number; po_number?: string; terms_days?: number }) {
  const client = clientById(session.client_id)!;
  return createCorporateOrder(portalActor(client), {
    client_id: session.client_id,
    slug: params.slug ?? "",
    tier_id: params.tier_id ?? "",
    qty: params.qty ?? 0,
    po_number: params.po_number,
    terms_days: params.terms_days,
  });
}

/** Account-scoped upgrade. There is no separate upgrade machinery in the
 * corporate core (verified: clients.ts creates invoices, settles, cancels —
 * nothing upgrades), so an upgrade is implemented HONESTLY as a new corporate
 * order for the better tier on the SAME event, through the SAME creation
 * core, referencing the original in its PO field ("UPGRADE from <invoice>")
 * plus a client note linking the pair. No new ledger, no seat swaps: the
 * original invoice stands exactly as-is (the account team settles or cancels
 * it per amendment 02 — that authority is not the portal's). */
export function portalUpgrade(
  session: PortalSession,
  orderId: string,
  params: { tier_id?: string; qty?: number; po_number?: string; terms_days?: number },
) {
  const original = corporateOrderView(String(orderId ?? ""));
  if (!original || (original as { client?: { id?: string } }).client?.id !== session.client_id) {
    return fail("PORTAL_NOT_FOUND", "no such invoice on this account", 404);
  }
  if (original.status !== "INVOICED" && original.status !== "SETTLED") {
    return fail("UPGRADE_CLOSED", `invoice ${original.invoice_number} is ${original.status} — upgrades need an open or settled booking`, 409);
  }
  const event = db.query("SELECT id FROM events WHERE id = ?").get(original.event.id) as { id: string } | undefined;
  if (!event) return fail("EVENT_NOT_FOUND", "the original event no longer exists", 404);
  const target = db.query("SELECT * FROM tiers WHERE id = ? AND event_id = ?").get(String(params.tier_id ?? ""), event.id) as
    | { id: string; name: string; price_minor: number; remaining: number }
    | undefined;
  if (!target) return fail("TIER_NOT_FOUND", "target tier not found on this event", 404);
  const currentTier = db.query("SELECT name, price_minor FROM tiers WHERE id = ?").get(original.tier.id) as { name: string; price_minor: number } | undefined;
  if (currentTier && target.price_minor <= currentTier.price_minor) {
    return fail("NOT_AN_UPGRADE", `an upgrade must target a higher tier — ${target.name} is not above ${currentTier.name}`, 422);
  }
  const qty = Math.floor(Number(params.qty ?? original.qty));
  const client = clientById(session.client_id)!;
  const po = String(params.po_number ?? "").trim() || `UPGRADE from ${original.invoice_number}`;
  const res = createCorporateOrder(portalActor(client), {
    client_id: session.client_id,
    slug: original.event.slug,
    tier_id: target.id,
    qty,
    po_number: po.slice(0, 60),
    terms_days: params.terms_days,
  });
  if (!res.ok) return res;
  const order = res.order as { invoice_number: string; qty: number; amount_minor: number; ccy: string; terms_days: number; tier: { name: string } };
  addPortalNote(
    client.id,
    `PORTAL UPGRADE — new invoice ${order.invoice_number} (${order.qty} × ${order.tier.name}, ${(order.amount_minor / 100).toFixed(2)} ${order.ccy}, NET-${order.terms_days}) placed from the portal as an upgrade of ${original.invoice_number} (${original.qty} × ${original.tier.name}). The original invoice stands as-is — settle or cancel it per the account decision (admin authority).`,
  );
  console.log(`[portal] upgrade for ${client.name}: ${original.invoice_number} → ${order.invoice_number} (${order.tier.name})`);
  return res;
}

/* ---------------- settle-request (the boundary, stated) ---------------- */

/** The portal NEVER settles (amendment 02: admin + written bank reference).
 * A settle request is a client note on the account team's working surface —
 * the same client_notes every staff console reads. Refuses non-INVOICED
 * (409) and duplicate open requests (409, 24h window — note spam guard). */
export function portalSettleRequest(session: PortalSession, orderId: string) {
  const view = corporateOrderView(String(orderId ?? ""));
  if (!view || (view as { client?: { id?: string } }).client?.id !== session.client_id) {
    return fail("PORTAL_NOT_FOUND", "no such invoice on this account", 404);
  }
  if (view.status !== "INVOICED") {
    return fail("SETTLE_REQUEST_CLOSED", `invoice ${view.invoice_number} is ${view.status} — only an open (INVOICED) invoice can request settlement`, 409);
  }
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const dup = db
    .query("SELECT created_at FROM client_notes WHERE client_id = ? AND body LIKE ? AND body LIKE ? AND created_at > ? ORDER BY created_at DESC LIMIT 1")
    .get(session.client_id, "SETTLEMENT REQUESTED%", `%${view.invoice_number}%`, since) as { created_at: string } | undefined;
  if (dup) {
    return fail("SETTLE_REQUEST_DUP", `a settlement request for ${view.invoice_number} is already with your account team (recorded ${new Date(dup.created_at).toLocaleString("en-GB")})`, 409);
  }
  const note = addPortalNote(
    session.client_id,
    `SETTLEMENT REQUESTED via portal — invoice ${view.invoice_number} (${(view.amount_minor / 100).toFixed(2)} ${view.ccy}, ${view.qty} seats, due ${new Date(view.due_date).toDateString()}). The client asked the account team to process settlement: confirm the EFT bank reference, then settle (admin authority, amendment 02).`,
  );
  console.log(`[portal] settlement request for ${view.invoice_number} (${view.client.name}) — recorded as a client note; settle stays admin`);
  return { ok: true as const, value: { invoice: view.invoice_number, status: view.status, note } };
}

/** Client-notes row in the portal's own voice (author_id = portal:<client id>
 * — a real row in the SAME client_notes table, never a user). */
function addPortalNote(clientId: string, body: string) {
  const id = `cn_${randomBytes(5).toString("hex")}`;
  const at = now();
  db.run("INSERT INTO client_notes (id, client_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?,?)", [
    id, clientId, `portal:${clientId}`, "Client portal", body.slice(0, 2000), at,
  ]);
  return { id, author_name: "Client portal", body: body.slice(0, 2000), created_at: at };
}

/* ---------------- admin side: code issue/revoke + brand accent + overview ---------------- */

function issueCode(): string {
  let code = "";
  const bytes = randomBytes(CODE_BODY_LEN);
  for (let i = 0; i < CODE_BODY_LEN; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `THV${code}`;
}

/** Issue (or regenerate) a client's portal access code: hash + expiry stored,
 * RAW CODE RETURNED ONCE for out-of-band delivery. Regenerating replaces the
 * previous code (the old hash is overwritten); live sessions are untouched —
 * suspending the client (status) is the door-closer, stated in the response. */
export function issuePortalCode(user: AuthUser, clientId: string): PortalResult<{
  client_id: string;
  client_name: string;
  portal_url: string;
  code: string;
  code_expires_at: string;
  active_sessions: number;
  note: string;
}> {
  const client = clientById(clientId);
  if (!client) return fail("CLIENT_NOT_FOUND", "client not found", 404);
  const code = issueCode();
  const expires = Date.now() + PORTAL_CODE_TTL_DAYS * 86_400_000;
  db.run("UPDATE clients SET portal_code_hash = ?, portal_code_expires = ? WHERE id = ?", [sessionTokenHash(normalizeCode(code)), expires, client.id]);
  console.log(`[portal] access code issued for ${client.name} (${client.id}) by ${user.email} — hash + ${PORTAL_CODE_TTL_DAYS}d expiry stored, raw code shown once`);
  return {
    ok: true,
    value: {
      client_id: client.id,
      client_name: client.name,
      portal_url: `/?view=portal&id=${client.id}`,
      code,
      code_expires_at: new Date(expires).toISOString(),
      active_sessions: activeSessionCount(client.id),
      note: `Shown once — deliver to the client out-of-band. Regenerating replaces the previous code; live sessions survive a code change (suspend the client to close portal access). Codes expire after ${PORTAL_CODE_TTL_DAYS} days.`,
    },
  };
}

/** Revoke the access code: hash + expiry cleared. Live sessions survive —
 * suspending the client (status PROSPECT) is what blocks portal routes. */
export function revokePortalCode(user: AuthUser, clientId: string): PortalResult<{ client_id: string; revoked: true; active_sessions: number; note: string }> {
  const client = clientById(clientId);
  if (!client) return fail("CLIENT_NOT_FOUND", "client not found", 404);
  db.run("UPDATE clients SET portal_code_hash = NULL, portal_code_expires = NULL WHERE id = ?", [client.id]);
  console.log(`[portal] access code revoked for ${client.name} (${client.id}) by ${user.email}`);
  return {
    ok: true,
    value: {
      client_id: client.id,
      revoked: true as const,
      active_sessions: activeSessionCount(client.id),
      note: "Code cleared — new sign-ins are refused. Live sessions survive a code revoke; suspend the client (status) to close portal access entirely.",
    },
  };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Set (or clear, on empty) the client's brand accent — presentation only. */
export function setClientBrandAccent(user: AuthUser, clientId: string, params: { accent?: string }): PortalResult<{ client_id: string; brand_accent: string | null }> {
  const client = clientById(clientId);
  if (!client) return fail("CLIENT_NOT_FOUND", "client not found", 404);
  const raw = String(params.accent ?? "").trim();
  if (!raw) {
    db.run("UPDATE clients SET brand_accent = NULL WHERE id = ?", [client.id]);
    console.log(`[portal] brand accent cleared for ${client.name} (by ${user.email}) — portal falls back to the platform gold`);
    return { ok: true, value: { client_id: client.id, brand_accent: null } };
  }
  if (!HEX_COLOR_RE.test(raw)) {
    return fail("BAD_ACCENT", "brand accent must be a 6-digit hex color like #C2410C (or empty to clear)", 422);
  }
  db.run("UPDATE clients SET brand_accent = ? WHERE id = ?", [raw.toLowerCase(), client.id]);
  console.log(`[portal] brand accent for ${client.name} set to ${raw.toLowerCase()} (by ${user.email})`);
  return { ok: true, value: { client_id: client.id, brand_accent: raw.toLowerCase() } };
}

/** The clients-console portal panel's one read: per-client portal state
 * (code presence + expiry, brand accent, live sessions) for every client. */
export function portalOverview() {
  const rows = db
    .query("SELECT id, name, status, brand_accent, portal_code_expires FROM clients ORDER BY created_at DESC")
    .all() as { id: string; name: string; status: string; brand_accent: string | null; portal_code_expires: number | null }[];
  return {
    rows: rows.map((r) => ({
      client_id: r.id,
      name: r.name,
      status: r.status,
      brand_accent: r.brand_accent,
      has_code: r.portal_code_expires !== null && r.portal_code_expires > Date.now(),
      code_expires_at: r.portal_code_expires ? new Date(r.portal_code_expires).toISOString() : null,
      active_sessions: activeSessionCount(r.id),
      portal_url: `/?view=portal&id=${r.id}`,
    })),
  };
}
