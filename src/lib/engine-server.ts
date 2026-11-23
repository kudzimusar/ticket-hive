/**
 * Server-side engine client — RSC/SSR data fetching (S2: SSR discovery +
 * event pages). Server-to-server on the same host: the engine never crosses
 * the gateway for these calls (browser calls now ride the same-origin
 * /api/engine/* proxy route — UID 2026-11-23; previously XTransformPort).
 */

import { ROLE_TOKENS, type Role } from "./engine";

const ENGINE_ORIGIN = process.env.ENGINE_ORIGIN ?? "http://127.0.0.1:3021";

export async function engineServer<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; role?: Role } = {},
): Promise<T> {
  const role = options.role ?? "fan";
  const res = await fetch(`${ENGINE_ORIGIN}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ROLE_TOKENS[role]}`,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    // discovery must never serve stale on-sale state
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`engine ${res.status} on ${path}`);
  }
  return (await res.json()) as T;
}
