/**
 * TicketHive — same-origin engine proxy (UID stage, 2026-11-23).
 *
 * WHY THIS EXISTS: until now every browser->engine call rode the gateway
 * with `?XTransformPort=3021` — a contract that only holds when this exact
 * Caddy gateway sits in front of the app. The founder's dead-interface
 * report (2026-11-23 12:51 screenshot: shell renders, all engine-backed
 * surfaces empty) proved that contract is fragile: any proxy that rewrites
 * or strips query strings — or any deployment where the gateway is not in
 * front — kills the entire client data layer while the shell keeps
 * rendering. The SSR layer never had this problem: `engineServer` talks to
 * the engine server-to-server on 127.0.0.1:3021.
 *
 * So the browser now speaks ONLY to its own origin: `/api/engine/*` is
 * forwarded by this route handler to the engine the same way `engineServer`
 * does. Works identically in the sandbox, behind any platform preview
 * proxy, and inside the platform deployment package (which colocates the
 * bundled engine with the standalone Next server). No query-param routing,
 * no cross-port origin tricks, nothing for a proxy in the middle to break.
 */

import { NextRequest, NextResponse } from "next/server";

import { previewEngineRouteAllowed } from "@/lib/preview-proxy-policy";

export const dynamic = "force-dynamic";

const PREVIEW_MODE = process.env.TH_PREVIEW_MODE === "1";
const ENGINE_ORIGIN = PREVIEW_MODE ? "http://127.0.0.1:3021" : process.env.ENGINE_ORIGIN ?? "http://127.0.0.1:3021";

/* R4 (fan accounts): an in-memory rate gate for proxied /auth/ paths ONLY —
 * 10 req/min per client IP, 429 with a retry hint. Brute-force posture for
 * the register/login surface; every other proxied path is untouched (the
 * engine-side limiter handles login failures per email+IP — this proxy gate
 * bounds total auth traffic per IP, incl. register spam). Map form (not
 * LRU) is deliberate: sandbox single-process, bounded by a size sweep. */
const AUTH_RATE_LIMIT = 10;
const AUTH_RATE_WINDOW_MS = 60_000;
const authHits = new Map<string, number[]>();

function authRateGate(ip: string): { limited: false } | { limited: true; retry_after_sec: number } {
  const nowMs = Date.now();
  const windowStart = nowMs - AUTH_RATE_WINDOW_MS;
  const hits = (authHits.get(ip) ?? []).filter((t) => t > windowStart);
  hits.push(nowMs);
  authHits.set(ip, hits);
  if (authHits.size > 10_000) authHits.clear(); // bounded memory
  if (hits.length > AUTH_RATE_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((hits[0] + AUTH_RATE_WINDOW_MS - nowMs) / 1000));
    return { limited: true, retry_after_sec: retryAfter };
  }
  return { limited: false };
}

/* LR03 §3 rate-limiting repair: the proxy resolves client identity ONLY
 * through trusted-proxy configuration (TH_TRUSTED_PROXY_DEPTH, default 0 =
 * never trust headers), then forwards exactly ONE clean entry to the
 * engine. The engine (also depth-configured) trusts that single hop; an
 * arbitrary browser-supplied XFF can never manufacture fresh buckets on
 * either side of the proxy. */
const TRUSTED_PROXY_DEPTH = (() => {
  const n = Number(process.env.TH_TRUSTED_PROXY_DEPTH ?? "0");
  if (!Number.isInteger(n) || n < 0 || n > 8) return 0; // misconfigured → fail closed
  return n;
})();

function clientIp(req: NextRequest): string {
  // TH-SOURCE-CONVERGENCE-01 (2026-11-27): unified identity — MR !5's LR03
  // §3 depth model when TH_TRUSTED_PROXY_DEPTH > 0 (declared trust chain:
  // the identity is the hop the OUTERMOST trusted proxy observed; anything
  // further left is caller-supplied noise; a short/missing chain resolves
  // fail-closed to "proxy-unspecified"). At depth 0 MR !3's LR05 gateway
  // model applies: this proxy sits behind the platform gateway, which
  // APPENDS the real client address — the RIGHTMOST entry is the
  // gateway-observed IP, earlier entries may be client-forged. No forwarded
  // header at all (direct/dev access) falls back to X-Real-IP, then
  // "local". The engine consumes the forwarded identity ONLY through its
  // own trust config (depth ≥ 1 or the ENGINE_TRUSTED_PROXIES allowlist) —
  // never by default.
  if (TRUSTED_PROXY_DEPTH > 0) {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) {
      const hops = fwd.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 16);
      const idx = hops.length - TRUSTED_PROXY_DEPTH;
      if (idx >= 0 && idx < hops.length) return hops[idx];
      return "proxy-unspecified"; // shorter than the declared trust chain
    }
    return "proxy-unspecified";
  }
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.headers.get("x-real-ip") ?? "local";
}

/** Headers we forward verbatim to the engine (auth + carrier keys). Amendment
 * 01 (2026-11-23): x-api-key joins the allowlist — the public API surface
 * (discovery + pricing preview) is key-gated at the engine, and the same-key
 * demos in the APIs console must survive the proxy hop. */
const FORWARD_HEADERS = ["authorization", "content-type", "x-api-key", "x-gateway-key", "x-carrier-key", "idempotency-key"];

async function proxy(req: NextRequest, path: string[]): Promise<Response> {
  if (PREVIEW_MODE && !previewEngineRouteAllowed(req.method, path)) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  // /api/engine/<rest...> -> engine /api/<rest...>
  // params arrive URL-decoded; re-encode each segment for a faithful round trip
  const enginePath = `/api/${path.map(encodeURIComponent).join("/")}`;
  // LR05 (S03): the scrubbed client identity (rightmost gateway-appended XFF
  // entry — never the client-forged prefix) keys the auth gate AND is
  // forwarded to the engine so its trusted-proxy limiter keys per real
  // client end-to-end. The raw incoming chain never passes through.
  const ip = clientIp(req);
  // R4: the auth-path rate gate (register/login/whoami surface) — everything
  // else proxies identically to before
  if (path[0]?.toLowerCase() === "auth") {
    const gate = authRateGate(ip);
    if (gate.limited) {
      return new NextResponse(
        JSON.stringify({
          error: "RATE_LIMITED",
          message: `too many auth requests — try again in ${gate.retry_after_sec}s`,
          retry_after_sec: gate.retry_after_sec,
        }),
        { status: 429, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": String(gate.retry_after_sec) } },
      );
    }
  }
  const search = new URL(req.url).searchParams;
  const qs = search.toString();
  const target = `${ENGINE_ORIGIN}${enginePath}${qs ? `?${qs}` : ""}`;

  const headers: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    if (FORWARD_HEADERS.includes(key.toLowerCase())) headers[key.toLowerCase()] = value;
  });
  // TH-SOURCE-CONVERGENCE-01: forward the SCRUBBED identity (exactly ONE
  // clean entry — the unified clientIp resolution above). The engine
  // consumes it ONLY through its own trust config (LR03 §3 depth ≥ 1, or
  // LR05's ENGINE_TRUSTED_PROXIES allowlisting this proxy's socket) — the
  // raw caller-supplied chain never passes through, and the engine then
  // limits per REAL client, not per proxy.
  headers["x-forwarded-for"] = ip;
  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = await req.text();
  }

  try {
    const res = await fetch(target, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
      redirect: PREVIEW_MODE ? "error" : "follow",
      signal: AbortSignal.timeout(20_000),
    });
    const contentType = res.headers.get("content-type") ?? "application/json";
    // Binary pass-through (floor row 30, found live in the wallet E2E
    // 2026-11-24): `res.text()` UTF-8-decodes the body — fine for JSON, but
    // it CORRUPTS binary responses (the .pkpass zip arrived through this
    // proxy with replacement bytes and a broken central directory). Binary
    // content types ride an ArrayBuffer untouched; text keeps the string
    // path. The attachment filename rides along (content-disposition).
    const isTextual = /^(text\/|application\/(json|xml|javascript|x-yaml|toml))/i.test(contentType);
    const responseHeaders: Record<string, string> = { "content-type": contentType, "cache-control": "no-store" };
    const disposition = res.headers.get("content-disposition");
    if (disposition) responseHeaders["content-disposition"] = disposition;
    if (isTextual) {
      const payload = await res.text();
      return new NextResponse(payload, { status: res.status, headers: responseHeaders });
    }
    const payload = await res.arrayBuffer();
    return new NextResponse(payload, { status: res.status, headers: responseHeaders });
  } catch (e) {
    const message =
      e instanceof Error && e.name === "TimeoutError"
        ? "engine timed out after 20s"
        : e instanceof Error
          ? e.message
          : "unknown proxy error";
    return new NextResponse(
      JSON.stringify({ error: "ENGINE_UNREACHABLE", message: PREVIEW_MODE ? "The preview engine is unavailable." : `Live engine unreachable: ${message}` }),
      { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } },
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxy(req, path);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxy(req, path);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxy(req, path);
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxy(req, path);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxy(req, path);
}
