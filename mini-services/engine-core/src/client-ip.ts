/**
 * TicketHive engine-core — trusted-proxy client identity resolution.
 * TH-CATALOG-INGEST-UX-01-LR03 §3 (mandatory P0 security repairs).
 *
 * THE BUG THIS REPLACES: every limiter keyed on the LEFTMOST
 * `x-forwarded-for` entry — a header ANY caller can set to any value, so
 * rate windows were per-spoofed-identity (infinite fresh buckets) and
 * abuse forensics keyed on attacker-chosen strings.
 *
 * THE CONTRACT (LR03 §3 "Rate limiting"):
 *  - Client identity is resolved ONLY through explicitly trusted proxy
 *    configuration: `TH_TRUSTED_PROXY_DEPTH` (default 0 = trust nothing).
 *  - depth N means "exactly N trusted proxies append addresses to
 *    X-Forwarded-For in front of me". The client identity is the hop at
 *    position `hops.length - N` — the address the OUTERMOST trusted proxy
 *    observed. Anything further left is caller-supplied noise and is
 *    ignored. A header shorter than the trust chain, or a missing header,
 *    resolves to the fail-closed bucket `proxy-unspecified` — never to an
 *    arbitrary leftmost value.
 *  - depth 0 (the default, and the sandbox posture): headers are NEVER
 *    consulted; identity is the socket address the engine itself observed
 *    (`server.requestIP`), falling back to the shared `direct` bucket.
 *    All unproxied traffic sharing one bucket is fail-closed: the limits
 *    aggregate, they cannot be bypassed by header invention.
 *
 * Consumers: submissions (durable windows), accounts (login-failure
 * limiter), portal (code-attempt limiter). The Next same-origin proxy uses
 * the same rule and forwards a SINGLE clean entry to the engine.
 */

/** Parsed once at module load — a misconfiguration should crash loudly. */
export const TRUSTED_PROXY_DEPTH = (() => {
  const raw = process.env.TH_TRUSTED_PROXY_DEPTH ?? "0";
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 8) {
    throw new Error(`TH_TRUSTED_PROXY_DEPTH must be an integer 0..8 (got "${raw}")`);
  }
  return n;
})();

const XFF_MAX_HOPS = 16; // bounded parse: a longer header is abuse, not identity

/**
 * Resolve the client identity for a request.
 * @param req           the incoming request (headers only — never trusted at depth 0)
 * @param remoteAddr    the socket address the SERVER observed (Bun `server.requestIP`),
 *                      or null when unavailable — never a header-derived value.
 */
export function resolveClientIp(req: Request, remoteAddr: string | null): string {
  if (TRUSTED_PROXY_DEPTH > 0) {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) {
      const hops = fwd
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s !== "")
        .slice(0, XFF_MAX_HOPS);
      const idx = hops.length - TRUSTED_PROXY_DEPTH;
      if (idx >= 0 && idx < hops.length) return hops[idx];
      return "proxy-unspecified"; // shorter than the declared trust chain → fail closed
    }
    return "proxy-unspecified"; // trusted-proxy mode without the proxy header → fail closed
  }
  return remoteAddr ?? "direct";
}

/** Sandbox/dev convenience: the identity the engine itself observed. */
export function socketIdentity(ip: { address: string } | null | undefined): string | null {
  return ip?.address ?? null;
}

/* Per-request socket registry: index.ts records the address Bun observed
 * for each request (server.requestIP); limiter helpers look it up from the
 * bare Request objects the route handlers receive. A WeakMap keeps this
 * garbage-collected with the request and adds no global mutable state
 * beyond the observation itself. */
const requestSockets = new WeakMap<Request, string>();

/** Record the server-observed socket address for a request (index.ts only). */
export function noteRequestSocket(req: Request, addr: string | null): void {
  if (addr) requestSockets.set(req, addr);
}

/** The socket address observed for THIS request, or null when unknown. */
export function requestSocket(req: Request): string | null {
  return requestSockets.get(req) ?? null;
}
