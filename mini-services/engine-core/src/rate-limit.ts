/**
 * LR05 (S03, 2026-11-26) — shared, DB-backed rate-limit windows + the
 * trusted-proxy client-IP resolver.
 *
 * The pre-LR05 limiters (portal code attempts, fan login failures) were
 * in-memory Maps and failed the independent review on three counts:
 *   1. per-instance state — two engine processes sharing the SQLite file
 *      each kept private buckets (distributed enforcement impossible);
 *   2. restart-cleared windows;
 *   3. the memory bound was a fail-open full-map reset (>5000 keys →
 *      clear() — a flood attack resets every honest bucket).
 *
 * Windows now live in the shared SQLite file: enforcement is consistent
 * across runtime instances, survives restarts, and the memory bound is an
 * oldest-first eviction that never fails open.
 *
 * Trusted-proxy rule (clientIp): X-Forwarded-For / X-Real-IP are honored
 * ONLY when the DIRECT peer (socket address) is on the ENGINE_TRUSTED_PROXIES
 * allowlist (comma-separated IPs, e.g. "127.0.0.1" for a colocated reverse
 * proxy). Default: empty allowlist — a forwarded header from an untrusted
 * peer is never used for identity; the socket IP stands (a forged header
 * cannot mint fresh limiter buckets).
 */
import { db } from "./db";

// module-owned DDL — the established additive pattern since schema v2.4
db.exec(`
CREATE TABLE IF NOT EXISTS rate_limit_hits (
  key TEXT NOT NULL,
  hit_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_hits ON rate_limit_hits (key, hit_ms);
`);

/** Global row bound: evict the OLDEST windows beyond this (never a reset). */
const MAX_ROWS = 50_000;

/** Record one hit for `key` (pruning expired rows + oldest-first eviction). */
export function recordHit(key: string, windowMs: number): void {
  const nowMs = Date.now();
  db.run("INSERT INTO rate_limit_hits (key, hit_ms) VALUES (?, ?)", [key, nowMs]);
  db.run("DELETE FROM rate_limit_hits WHERE hit_ms < ?", [nowMs - windowMs]);
  db.run(
    "DELETE FROM rate_limit_hits WHERE rowid IN (SELECT rowid FROM rate_limit_hits ORDER BY hit_ms DESC, key DESC LIMIT -1 OFFSET ?)",
    [MAX_ROWS],
  );
}

/** The in-window hits for `key`, oldest first (shared across instances). */
export function windowHits(key: string, windowMs: number): number[] {
  const rows = db
    .query("SELECT hit_ms FROM rate_limit_hits WHERE key = ? AND hit_ms > ? ORDER BY hit_ms")
    .all(key, Date.now() - windowMs) as { hit_ms: number }[];
  return rows.map((r) => r.hit_ms);
}

/** Seconds until the oldest in-window hit ages out (>= 1), or null when the
 * hit count is still below `limit` (not limited). */
export function limitedRetryAfter(hits: number[], windowMs: number, limit: number): number | null {
  if (hits.length < limit) return null;
  return Math.max(1, Math.ceil((hits[0] + windowMs - Date.now()) / 1000));
}

/** Clear a key's window (limiter "clears on success"). */
export function clearHits(key: string): void {
  db.run("DELETE FROM rate_limit_hits WHERE key = ?", [key]);
}

const TRUSTED_PROXIES = new Set(
  (process.env.ENGINE_TRUSTED_PROXIES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

/** IPv4-mapped IPv6 loopback forms (::ffff:127.0.0.1) normalize to the IPv4
 * form so an IPv4-only allowlist entry still matches. */
const normalizeIp = (ip: string) => (ip.startsWith("::ffff:") ? ip.slice(7) : ip);

/** Identity for limiter keying. Forwarded headers are honored ONLY from a
 * trusted direct peer; otherwise the socket IP is the identity. */
export function clientIp(req: Request, socketIp: string): string {
  const peer = normalizeIp(socketIp);
  if (TRUSTED_PROXIES.has(peer)) {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0].trim();
    return req.headers.get("x-real-ip") ?? peer;
  }
  return peer;
}
