/**
 * Fan session client (R4 — real authenticated fan sessions, facts E13/E17/E18).
 *
 * The fan surface speaks to the engine with a REAL session token when the fan
 * is signed in (localStorage "th_fan_session" — {token, user, expires_at}),
 * and falls back to the documented demo-fan bearer when not (the anonymous
 * browse posture that keeps discovery/checkout working before sign-in).
 *
 * The raw token NEVER goes anywhere but: localStorage (this tab) + the
 * Authorization header (same-origin /api/engine proxy → engine). Expiry is
 * checked client-side too so a stale session degrades to demo-fan instead of
 * 401-ing every fan surface.
 */
import { engineFetch, ROLE_TOKENS, type Role } from "@/lib/engine";

export interface FanUser {
  id: string;
  email: string;
  name: string;
  role: Role | string;
}

export interface FanSession {
  token: string;
  user: FanUser;
  expires_at: string;
}

const STORAGE_KEY = "th_fan_session";

/** localStorage is browser-only — SSR renders signed-out (the views that need
 * a session re-check on mount and redirect honestly). */
export function getFanSession(): FanSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as FanSession;
    if (!session?.token || !session?.user?.id) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null; // expired — degrade to the demo-fan browse posture
    }
    return session;
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function setFanSession(session: FanSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearFanSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

export function isSignedIn(): boolean {
  return getFanSession() !== null;
}

/** engineFetch with the session token when signed in, else the default
 * demo-fan bearer (the options.token pattern from src/lib/engine.ts). */
export function fanFetch<T = any>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const session = getFanSession();
  return engineFetch<T>(path, {
    method: options.method,
    body: options.body,
    role: "fan",
    token: session?.token ?? ROLE_TOKENS.fan,
  });
}
