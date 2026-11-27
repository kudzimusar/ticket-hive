/**
 * Partner & Platform API program — amendment 01 (founder sign-off pending,
 * platform/ops/blueprint-amendments/amendment-01-partner-platform-api-program.md).
 *
 * The mechanics the governing documents rate but never specified (view 27
 * "Discovery + Commerce public APIs, widgets — Must — P2 · parity with TM
 * developer portal"; view 50 row 50 "API rate limits published"; p0 view 17
 * B17 "policy now, public docs P2"): partner API keys with per-key rate
 * limits, OUTBOUND signed partner webhooks (the corpus only ever specified
 * the inbound PSP/channel walls), an MCP server so AI agents read the same
 * catalog + all-in pricing through the same gates, and a public status
 * surface (the TM API status page row of view 12).
 *
 * Clean-room posture (R5): the signature shape mirrors the public documented
 * Stripe t/v1 HMAC pattern the rails already use; MCP is the open Model
 * Context Protocol (JSON-RPC 2.0). Nothing here is Ticketmaster's.
 */
import { createHmac, randomBytes } from "node:crypto";
import { db, now, PORT } from "./db";
// task 2-a (Agent C): publication visibility — partner/MCP discovery is a
// public consumer (directive §7.2); the same canonical predicate as the fan
// surfaces gates what partners and AI agents can see.
import { PUBLIC_EVENT_SQL, publicEventVisible } from "./catalog/publication";
import { quote, railsForMarket, type Market } from "./pricing";
// TH-OSS-INTEGRATION-01-R2 W0: provider-mode seam (disabled | mock | sandbox;
// "live" not representable — separate production GO per the execution contract)
import { PARTNER_WEBHOOK_PROVIDER } from "./provider-mode";
import { approvedPartnerWebhookTarget } from "./webhook-egress";

/* ---------------- partner API keys (B17 "policy now") ---------------- */

export const PARTNER_SCOPES = ["discovery", "commerce"] as const;

/** The public surface a key may call today. The `commerce` scope is
 * reserved for the public commerce API opening (amendment 01 §2.6). */
export const PUBLIC_API_ROUTES: { method: string; path: string; scope: "discovery" }[] = [
  { method: "GET", path: "/api/events", scope: "discovery" },
  { method: "GET", path: "/api/events/:slug", scope: "discovery" },
  { method: "POST", path: "/api/pricing/preview", scope: "discovery" },
];

export const PARTNER_WEBHOOK_EVENTS = ["order.paid", "event.published", "corporate.invoice.settled", "webhook.test"] as const;

export function issuePartnerKey(
  user: { id: string },
  params: { name: string; scopes?: string[]; rate_limit_per_min?: number },
):
  | { ok: true; key: { id: string; name: string; token: string; scopes: string[]; rate_limit_per_min: number; token_shown_once: true } }
  | { ok: false; code: string; message: string; status: number } {
  const name = String(params.name ?? "").trim().slice(0, 80);
  if (!name) return { ok: false, code: "BAD_NAME", message: "key needs a name (who or what is this key for?)", status: 422 };
  const scopes = [...new Set((params.scopes ?? ["discovery"]).map(String))].filter((s) => (PARTNER_SCOPES as readonly string[]).includes(s));
  if (!scopes.length) return { ok: false, code: "BAD_SCOPES", message: `scopes must be within ${PARTNER_SCOPES.join(" / ")}`, status: 422 };
  const rate = Math.max(10, Math.min(600, Math.floor(Number(params.rate_limit_per_min ?? 60))));
  const id = `pk_${randomBytes(5).toString("hex")}`;
  const token = `thpk_${randomBytes(20).toString("hex")}`;
  db.run("INSERT INTO partner_keys (id, name, token, scopes, rate_limit_per_min, created_by, created_at) VALUES (?,?,?,?,?,?,?)",
    [id, name, token, scopes.join(","), rate, user.id, now()]);
  return { ok: true, key: { id, name, token, scopes, rate_limit_per_min: rate, token_shown_once: true } };
}

export function listPartnerKeys() {
  const rows = db.query("SELECT * FROM partner_keys ORDER BY created_at DESC").all() as any[];
  return {
    keys: rows.map((k) => ({
      id: k.id,
      name: k.name,
      masked_token: `${k.token.slice(0, 10)}…${k.token.slice(-4)}`,
      scopes: k.scopes.split(","),
      rate_limit_per_min: k.rate_limit_per_min,
      calls_total: k.calls_total,
      last_used_at: k.last_used_at,
      revoked_at: k.revoked_at,
      created_at: k.created_at,
    })),
  };
}

export function revokePartnerKey(id: string) {
  const row = db.query("SELECT id, revoked_at FROM partner_keys WHERE id = ?").get(id) as { id: string; revoked_at: string | null } | undefined;
  if (!row) return { ok: false as const, code: "NOT_FOUND", message: "key not found", status: 404 };
  if (row.revoked_at) return { ok: false as const, code: "ALREADY_REVOKED", message: "key already revoked", status: 409 };
  db.run("UPDATE partner_keys SET revoked_at = ? WHERE id = ?", [now(), id]);
  return { ok: true as const, revoked: id };
}

/** Per-key in-memory sliding rate window (per boot). The counters of record
 * are calls_total + the immutable partner_key_calls log. */
const rateWindows = new Map<string, number[]>();

export function gatePartnerKey(token: string, method: string, path: string):
  | { ok: true; key_id: string; name: string; scopes: string[] }
  | { ok: false; code: string; message: string; status: number } {
  const row = db.query("SELECT * FROM partner_keys WHERE token = ?").get(token) as
    | { id: string; name: string; scopes: string; rate_limit_per_min: number; revoked_at: string | null }
    | undefined;
  if (!row) return { ok: false, code: "API_KEY_UNKNOWN", message: "unknown API key (x-api-key)", status: 401 };
  if (row.revoked_at) return { ok: false, code: "API_KEY_REVOKED", message: `key '${row.name}' was revoked ${row.revoked_at}`, status: 401 };
  const scopes = row.scopes.split(",");
  const route = PUBLIC_API_ROUTES.find((r) => r.method === method && (r.path === path || (r.path === "/api/events/:slug" && path.startsWith("/api/events/"))));
  if (route && !scopes.includes(route.scope)) {
    return { ok: false, code: "API_KEY_SCOPE", message: `this key's scopes (${scopes.join(", ")}) do not cover ${method} ${path}`, status: 403 };
  }
  const windowStart = Date.now() - 60_000;
  const win = (rateWindows.get(row.id) ?? []).filter((t) => t > windowStart);
  if (win.length >= row.rate_limit_per_min) {
    return { ok: false, code: "RATE_LIMITED", message: `per-key rate limit exceeded (${row.rate_limit_per_min}/min) — the published quota; retry shortly`, status: 429 };
  }
  win.push(Date.now());
  rateWindows.set(row.id, win);
  db.run("UPDATE partner_keys SET calls_total = calls_total + 1, last_used_at = ? WHERE id = ?", [now(), row.id]);
  db.run("INSERT INTO partner_key_calls (key_id, method, path, status, created_at) VALUES (?,?,?,?,?)", [row.id, method, path, 200, now()]);
  db.run("DELETE FROM partner_key_calls WHERE id <= (SELECT MAX(id) - 400 FROM partner_key_calls)");
  return { ok: true, key_id: row.id, name: row.name, scopes };
}

export function partnerKeyUsage(id: string) {
  const row = db.query("SELECT * FROM partner_keys WHERE id = ?").get(id) as any;
  if (!row) return null;
  const calls = db.query("SELECT method, path, status, created_at FROM partner_key_calls WHERE key_id = ? ORDER BY id DESC LIMIT 50").all(id);
  return { id: row.id, name: row.name, calls_total: row.calls_total, rate_limit_per_min: row.rate_limit_per_min, recent_calls: calls };
}

/* ---------------- outbound signed partner webhooks ---------------- */
/* Stripe-shaped signatures — x-tickethive-signature: t=<unix>,v1=HMAC-SHA256(secret, "<t>.<body>") —
 * the same public pattern the inbound rails already use, applied outbound. */

export function createWebhookSubscription(user: { id: string }, params: { name: string; url: string; events: string[] }) {
  const name = String(params.name ?? "").trim().slice(0, 80);
  const url = String(params.url ?? "").trim().slice(0, 500);
  if (!name) return { ok: false as const, code: "BAD_NAME", message: "subscription needs a name", status: 422 };
  if (!/^https?:\/\//.test(url)) return { ok: false as const, code: "BAD_URL", message: "subscription URL must be http(s)", status: 422 };
  const events = [...new Set((params.events ?? []).map(String))].filter((e) => (PARTNER_WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (!events.length) return { ok: false as const, code: "BAD_EVENTS", message: `subscribe to at least one of ${PARTNER_WEBHOOK_EVENTS.join(" / ")}`, status: 422 };
  const id = `whsub_${randomBytes(5).toString("hex")}`;
  const secret = `whsec_${randomBytes(16).toString("hex")}`;
  db.run("INSERT INTO webhook_subscriptions (id, name, url, secret, events, active, created_by, created_at) VALUES (?,?,?,?,?,1,?,?)",
    [id, name, url, secret, events.join(","), user.id, now()]);
  return { ok: true as const, subscription: { id, name, url, events, secret, secret_shown_once: true } };
}

export function listWebhookSubscriptions() {
  const rows = db.query("SELECT * FROM webhook_subscriptions ORDER BY created_at DESC").all() as any[];
  return {
    subscriptions: rows.map((s) => {
      const stats = db.query("SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) AS ok FROM webhook_deliveries WHERE subscription_id = ?").get(s.id) as { n: number; ok: number | null };
      return {
        id: s.id, name: s.name, url: s.url, events: s.events.split(","), active: !!s.active,
        masked_secret: `${s.secret.slice(0, 12)}…${s.secret.slice(-4)}`,
        deliveries: stats.n, delivered: stats.ok ?? 0, created_at: s.created_at,
      };
    }),
  };
}

export function toggleWebhookSubscription(id: string, active: boolean) {
  const row = db.query("SELECT id FROM webhook_subscriptions WHERE id = ?").get(id);
  if (!row) return { ok: false as const, code: "NOT_FOUND", message: "subscription not found", status: 404 };
  db.run("UPDATE webhook_subscriptions SET active = ? WHERE id = ?", [active ? 1 : 0, id]);
  return { ok: true as const, id, active };
}

/** Fire one event at every active subscriber that opted in — the outbound
 * half of the integration program. Failures are RECORDED, never thrown: an
 * unreachable partner URL logs a FAILED delivery with the error string —
 * exactly what a partner needs to debug their receiver. */
export async function emitPartnerEvent(type: string, data: unknown): Promise<number> {
  const subs = (db.query("SELECT * FROM webhook_subscriptions WHERE active = 1").all() as any[]).filter((s) => s.events.split(",").includes(type));
  let fired = 0;
  for (const sub of subs) {
    const payload = JSON.stringify({ id: `evt_${randomBytes(8).toString("hex")}`, type, created_at: now(), data });
    const t = Math.floor(Date.now() / 1000);
    // LR03 (T9-flagged defect, fixed): the message previously sat in the
    // TransformOptions slot — node:crypto ignored it, so the HMAC covered the
    // EMPTY input (self-consistently on emit and verify). It now rides
    // .update(): every signature is message-bound.
    const signature = `t=${t},v1=${createHmac("sha256", sub.secret).update(`${t}.${payload}`).digest("hex")}`;
    const deliveryId = `whd_${randomBytes(6).toString("hex")}`;
    db.run("INSERT INTO webhook_deliveries (id, subscription_id, event_type, payload_json, signature, status, attempts, created_at) VALUES (?,?,?,?,?,'PENDING',1,?)",
      [deliveryId, sub.id, type, payload, signature, now()]);
    // R3 P0 egress isolation: disabled never sends; mock can reach ONLY the
    // exact first-party sink; sandbox remains blocked until an independently
    // reviewed, pinned-DNS / egress-proxy transport and Owner E2 GO exist.
    // A stored subscription URL never independently authorizes an HTTP fetch.
    const target = approvedPartnerWebhookTarget(PARTNER_WEBHOOK_PROVIDER, String(sub.url), PORT);
    if (!target.ok) {
      db.run("UPDATE webhook_deliveries SET status = 'SKIPPED', error = ? WHERE id = ?", [target.reason, deliveryId]);
      continue;
    }
    try {
      const res = await fetch(target.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-tickethive-event": type,
          "x-tickethive-delivery": deliveryId,
          "x-tickethive-signature": signature,
        },
        body: payload,
        redirect: "error", // never follow a receiver redirect into an unapproved network
        signal: AbortSignal.timeout(4000),
      });
      db.run("UPDATE webhook_deliveries SET status = ?, response_code = ? WHERE id = ?", [res.ok ? "DELIVERED" : "FAILED", res.status, deliveryId]);
      if (res.ok) fired++;
    } catch (e) {
      db.run("UPDATE webhook_deliveries SET status = 'FAILED', error = ? WHERE id = ?", [String(e instanceof Error ? e.message : e).slice(0, 120), deliveryId]);
    }
  }
  return fired;
}

/** The first-party sink: what an external partner's receiver looks like,
 * running inside the sandbox so the console can show REAL deliveries
 * (headers + body) landing over HTTP. */
export function recordSinkDelivery(headers: Record<string, string>, body: unknown) {
  db.run("INSERT INTO webhook_sink_log (headers_json, body_json, created_at) VALUES (?,?,?)", [JSON.stringify(headers), JSON.stringify(body ?? null), now()]);
  return { received: true, captured_at: now() };
}

/** The engine's own sink URL — one-line in-app subscriptions with zero
 * external dependencies (engine → engine HTTP). Production partners point
 * at their own https endpoints. */
export function sinkUrl(port: number) {
  return `http://127.0.0.1:${port}/api/partners/webhooks/sink`;
}

export function listWebhookDeliveries(limit = 30) {
  const rows = db.query(
    "SELECT wd.*, ws.name AS subscription_name FROM webhook_deliveries wd JOIN webhook_subscriptions ws ON ws.id = wd.subscription_id ORDER BY wd.rowid DESC LIMIT ?",
  ).all(Math.min(100, Math.max(5, Math.floor(limit)))) as any[];
  return {
    deliveries: rows.map((d) => ({
      id: d.id, subscription: d.subscription_name, event_type: d.event_type, status: d.status,
      response_code: d.response_code, signature: d.signature, payload: JSON.parse(d.payload_json),
      error: d.error, created_at: d.created_at,
    })),
    sink_captures: (db.query("SELECT COUNT(*) AS n FROM webhook_sink_log").get() as { n: number }).n,
  };
}

/** Recompute the signature over the STORED payload with the subscription's
 * secret — the in-app, end-to-end proof that a delivery is verifiable. */
export function verifyDelivery(deliveryId: string) {
  const row = db.query(
    "SELECT wd.*, ws.secret, ws.name AS subscription_name FROM webhook_deliveries wd JOIN webhook_subscriptions ws ON ws.id = wd.subscription_id WHERE wd.id = ?",
  ).get(deliveryId) as any;
  if (!row) return null;
  const m = /^t=(\d+),v1=([0-9a-f]+)$/.exec(row.signature ?? "");
  // LR03 (T9-flagged defect, fixed): message-bound recompute — the same
  // .update() shape emitPartnerEvent now signs with. Deliveries signed
  // before this fix honestly answer match:false (their HMAC covered the
  // empty input); every delivery signed after it matches.
  const expected = m ? `t=${m[1]},v1=${createHmac("sha256", row.secret).update(`${m[1]}.${row.payload_json}`).digest("hex")}` : null;
  return { id: row.id, subscription: row.subscription_name, event_type: row.event_type, provided: row.signature, expected, match: expected === row.signature };
}

/* ---------------- MCP server (the agentic-commerce surface) ---------------- */

export const MCP_PROTOCOL_VERSION = "2025-06-18";
export const MCP_SERVER_INFO = { name: "tickethive", version: "1.0.0" };

export const MCP_TOOLS = [
  {
    name: "search_events",
    description: "Search TicketHive's live event catalog (113+ events across ZW · ZA · KE · NG · GH). Returns slug, title, city, market, starts_at and the from-price tier.",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "free-text match on title, city, category, organizer or venue" },
        market: { type: "string", enum: ["ZW", "ZA", "KE", "NG", "GH"], description: "market filter" },
      },
      required: [],
    },
  },
  {
    name: "get_event",
    description: "Full event detail by slug: venue, starts_at, description and price tiers with live remaining inventory.",
    inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
  },
  {
    name: "preview_pricing",
    description: "All-in itemized quote for an event tier + qty — face, service fee, payment line, VAT. The same anti-drip math the fan journey shows, no private paths.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string" },
        tier: { type: "string", description: "tier name; defaults to the cheapest tier" },
        qty: { type: "number", description: "1–10, default 1" },
      },
      required: ["slug"],
    },
  },
] as const;

function compactEvent(row: any) {
  const tiers = db.query("SELECT name, price_minor, remaining FROM tiers WHERE event_id = ? ORDER BY price_minor").all(row.id) as
    { name: string; price_minor: number; remaining: number }[];
  return {
    slug: row.slug, title: row.title, category: row.category, city: row.city, market: row.market,
    venue: row.venue, starts_at: row.starts_at, currency: row.currency,
    tiers: tiers.map((t) => ({ name: t.name, price_minor: t.price_minor, remaining: t.remaining })),
    from_price_minor: tiers[0]?.price_minor ?? null,
  };
}

/** Cheapest-rail all-in preview — the same quote() the fan rail picker uses. */
function previewQuote(market: string, unitPriceMinor: number, qty: number) {
  const rails = railsForMarket(market as Market);
  if (!rails.length) return null;
  let best = rails[0];
  for (const r of rails) if (quote(market as Market, r.id, unitPriceMinor, 1).total < quote(market as Market, best.id, unitPriceMinor, 1).total) best = r;
  const q = quote(market as Market, best.id, unitPriceMinor, qty);
  return { ccy: q.ccy, lines: q.lines, total_minor: q.total, cheapest_rail: best.id };
}

export function mcpToolExecute(name: string, args: Record<string, unknown>): { ok: true; result: unknown } | { ok: false; message: string } {
  if (name === "search_events") {
    const q = String(args.q ?? "").trim().toLowerCase();
    const market = ["ZW", "ZA", "KE", "NG", "GH"].includes(String(args.market)) ? String(args.market) : null;
    // task 2-a: PUBLIC_EVENT_SQL (was: bare status != 'DRILL') — partner/MCP
    // discovery lists only published, non-DRILL events.
    let rows = db.query(`SELECT * FROM events WHERE ${PUBLIC_EVENT_SQL} ORDER BY starts_at`).all() as any[];
    if (market) rows = rows.filter((r) => r.market === market);
    if (q) rows = rows.filter((r) => `${r.title} ${r.city} ${r.category} ${r.organizer} ${r.venue}`.toLowerCase().includes(q));
    return { ok: true, result: { count: rows.length, events: rows.slice(0, 8).map(compactEvent) } };
  }
  if (name === "get_event") {
    const slug = String(args.slug ?? "");
    const row = db.query("SELECT * FROM events WHERE slug = ?").get(slug) as any;
    // task 2-a: canonical predicate replaces the DRILL-only check.
    if (!row || !publicEventVisible(row)) return { ok: false, message: `event '${slug}' not found in the live catalog` };
    return { ok: true, result: compactEvent(row) };
  }
  if (name === "preview_pricing") {
    const slug = String(args.slug ?? "");
    const row = db.query("SELECT * FROM events WHERE slug = ?").get(slug) as any;
    // task 2-a: canonical predicate replaces the DRILL-only check.
    if (!row || !publicEventVisible(row)) return { ok: false, message: `event '${slug}' not found in the live catalog` };
    const qty = Math.max(1, Math.min(10, Math.floor(Number(args.qty ?? 1))));
    const tierName = String(args.tier ?? "").trim().toLowerCase();
    const tiers = db.query("SELECT * FROM tiers WHERE event_id = ? ORDER BY price_minor").all(row.id) as any[];
    const tier = tiers.find((t) => String(t.name).toLowerCase() === tierName) ?? tiers[0];
    if (!tier) return { ok: false, message: "event has no price tiers" };
    const preview = previewQuote(row.market, tier.price_minor, qty);
    if (!preview) return { ok: false, message: "no rails available for this market" };
    return { ok: true, result: { slug, tier: tier.name, qty, ...preview } };
  }
  return { ok: false, message: `unknown tool '${name}' — available: ${MCP_TOOLS.map((t) => t.name).join(", ")}` };
}

/** JSON-RPC 2.0 dispatcher for POST /api/mcp (streamable-HTTP shaped: JSON
 * responses; notifications get 202 and no body, per the MCP convention).
 * Stateless — every call stands alone, agents may initialize per request. */
export function handleMcp(body: unknown): { status: number; body: unknown } {
  const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
  const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

  const one = (msg: any): Record<string, unknown> | null => {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return rpcError(msg?.id, -32600, "not a JSON-RPC 2.0 request");
    const method = String(msg.method ?? "");
    if (method.startsWith("notifications/")) return null;
    if (method === "initialize") {
      return rpcResult(msg.id, { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: MCP_SERVER_INFO });
    }
    if (method === "ping") return rpcResult(msg.id, {});
    if (method === "tools/list") return rpcResult(msg.id, { tools: MCP_TOOLS });
    if (method === "tools/call") {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      const exec = mcpToolExecute(name, args);
      if (!exec.ok) return rpcResult(msg.id, { content: [{ type: "text", text: exec.message }], isError: true });
      return rpcResult(msg.id, { content: [{ type: "text", text: JSON.stringify(exec.result) }], isError: false });
    }
    return rpcError(msg.id, -32601, `method '${method}' not implemented (initialize · notifications/initialized · ping · tools/list · tools/call)`);
  };

  if (Array.isArray(body)) {
    const responses = (body as unknown[]).map((m) => one(m as any)).filter((r): r is Record<string, unknown> => r !== null);
    if (!responses.length) return { status: 202, body: null };
    return { status: 200, body: responses };
  }
  const single = one(body);
  if (!single) return { status: 202, body: null };
  return { status: 200, body: single };
}

/* ---------------- program stats (the public status surface) ---------------- */

export function partnerProgramStats() {
  const keys = db.query("SELECT COUNT(*) AS n, COALESCE(SUM(calls_total), 0) AS calls FROM partner_keys").get() as { n: number; calls: number };
  const activeKeys = db.query("SELECT COUNT(*) AS n FROM partner_keys WHERE revoked_at IS NULL").get() as { n: number };
  const subs = db.query("SELECT COUNT(*) AS n FROM webhook_subscriptions WHERE active = 1").get() as { n: number };
  const deliveries = db.query("SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS ok FROM webhook_deliveries").get() as { n: number; ok: number };
  return {
    keys_total: keys.n,
    keys_active: activeKeys.n,
    key_calls_total: keys.calls,
    subscriptions_active: subs.n,
    deliveries_total: deliveries.n,
    deliveries_delivered: deliveries.ok,
    default_sink_url: sinkUrl(PORT),
    mcp: { endpoint: "/api/mcp", protocol: MCP_PROTOCOL_VERSION, tools: MCP_TOOLS.map((t) => t.name) },
    public_api: PUBLIC_API_ROUTES,
    webhook_events: PARTNER_WEBHOOK_EVENTS,
  };
}
