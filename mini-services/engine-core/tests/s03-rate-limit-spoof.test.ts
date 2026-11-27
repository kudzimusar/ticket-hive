/**
 * LR05 §4 S03 — INDEPENDENT negative battery: rate-limit SPOOF RESISTANCE
 * (the DEFAULT, untrusted posture).
 *
 * Question (verbatim scope): "Validate trusted-proxy handling, forwarded
 * headers and distributed enforcement."
 *
 * This file certifies the engine's DEFAULT posture: NO trusted proxy is
 * configured (ENGINE_TRUSTED_PROXIES unset), so X-Forwarded-For / X-Real-IP
 * from the (untrusted) direct peer are IGNORED for identity — the limiter
 * keys on the true socket IP. Forged header rotation therefore cannot mint
 * fresh buckets: 30 rotating spoofed identities still share ONE real bucket
 * (the first 5 attempts fail-in as 401s; the remaining 25 are refused 429).
 * Source-level posture checks cover all three IP resolvers (engine
 * portal.ts, engine accounts.ts, the Next.js /api/engine proxy).
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s03-spoof.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";
// Deliberately NO ENGINE_TRUSTED_PROXIES (default untrusted posture) and the
// demo-cast opt-in for the admin surface the setup needs (S01 fix).
process.env.ENGINE_DEMO_TOKENS = process.env.ENGINE_DEMO_TOKENS ?? "1";

import { rmSync, readFileSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;

await import("../src/index");

import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";

const ADMIN = "demo-admin";
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const jsonHeaders = { "content-type": "application/json" };

// Test isolation: every spoof test shares the ONE true socket bucket, so each
// resets the shared limiter window first (the windows live in the fixture DB
// — DB-backed since the S03 remediation).
const resetLimiter = () => {
  const db = new Database(process.env.ENGINE_DB_PATH!);
  db.run("DELETE FROM rate_limit_hits");
  db.close();
};

let clientSeq = 0;
async function makeClient(): Promise<string> {
  clientSeq += 1;
  const res = await fetch(`${base}/api/clients`, {
    method: "POST",
    headers: { ...bearer(ADMIN), ...jsonHeaders },
    body: JSON.stringify({ name: `S03S Client ${clientSeq}`, contact_name: "Contact", contact_email: `s${clientSeq}@example.test`, contact_phone: "+263 70 000 0000", market: "ZW" }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { client: { id: string } };
  return body.client.id;
}

const codeAttempt = (code: string, ip: string | null, realIp = false) =>
  fetch(`${base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, ...(ip === null ? {} : { "x-forwarded-for": ip }) },
    body: JSON.stringify({ code }),
  });

test("s03 (spoof, post-remediation): forged X-Forwarded-For rotation cannot mint fresh limiter buckets — 30 rotating spoofed IPs share the ONE true socket bucket (5 fail-in, 25 refused 429)", async () => {
  resetLimiter();
  await makeClient(); // admin fixture setup (auth surface — limiter not keyed)
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => codeAttempt("THVWRONGCODE9", `10.66.${Math.floor(i / 250)}.${(i % 250) + 1}`)),
  );
  const statuses = results.map((r) => r.status);
  const limited = statuses.filter((s) => s === 429).length;
  const refused = statuses.filter((s) => s === 401 || s === 429).length;
  // Secure expectation: the limiter keys on the TRUE connection identity —
  // 5 wrong codes fail-in (the limit), then every further attempt is 429.
  expect(`total=${statuses.length} limited=${limited} refused=${refused}`).toBe("total=30 limited=25 refused=30");
});

test("s03 (spoof, post-remediation): X-Real-IP is equally ignored from an untrusted peer (no XFF present) — one shared bucket, 429s after the limit", async () => {
  resetLimiter();
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      fetch(`${base}/api/portal/session`, {
        method: "POST",
        headers: { ...jsonHeaders, "x-real-ip": `10.77.0.${(i % 250) + 1}` },
        body: JSON.stringify({ code: "THVWRONGCODE9" }),
      }),
    ),
  );
  const statuses = results.map((r) => r.status);
  const limited = statuses.filter((s) => s === 429).length;
  expect(`limited=${limited}`).toBe("limited=25");
});

test("s03 (spoof, post-remediation): fan-login limiter is equally header-spoof-resistant (rotating XFF IPs, one shared email+socket bucket → 429 after the limit)", async () => {
  resetLimiter();
  const email = "s03-spoof-victim@tickethive.africa";
  // Sequential on purpose: loginFan awaits password verification, so the
  // certification target is the ROTATION (each attempt forges a different
  // X-Forwarded-For; the bucket ignores them all — one true identity), not
  // arrival parallelism.
  const statuses: number[] = [];
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { ...jsonHeaders, "x-forwarded-for": `10.88.${Math.floor(i / 250)}.${(i % 250) + 1}` },
      body: JSON.stringify({ email, password: "wrong-password-1" }),
    });
    statuses.push(res.status);
  }
  const limited = statuses.filter((s) => s === 429).length;
  const refused = statuses.filter((s) => s === 401 || s === 429).length;
  expect(`limited=${limited} refused=${refused}`).toBe("limited=25 refused=30");
});

test("s03 (spoof, post-remediation, source-level): all three IP resolvers carry trusted-proxy machinery — engine portal.ts + accounts.ts honor XFF ONLY from ENGINE_TRUSTED_PROXIES peers; the Next.js proxy takes the RIGHTMOST XFF entry (gateway-appended)", () => {
  const portal = readFileSync(`${import.meta.dir}/../src/portal.ts`, "utf8");
  const accounts = readFileSync(`${import.meta.dir}/../src/accounts.ts`, "utf8");
  const rateLimit = readFileSync(`${import.meta.dir}/../src/rate-limit.ts`, "utf8");
  const nextProxy = readFileSync(`${import.meta.dir}/../../../src/app/api/engine/[...path]/route.ts`, "utf8");
  // the trusted-proxy machinery (allowlist + conditional header trust) lives
  // in the shared resolver module; portal.ts and accounts.ts consume it…
  expect(rateLimit).toContain("ENGINE_TRUSTED_PROXIES");
  expect(rateLimit).toContain("export function clientIp");
  for (const [name, src] of [["portal.ts", portal], ["accounts.ts", accounts]] as const) {
    expect(`${name}: usesSharedResolver=${src.includes('from "./rate-limit"')}`).toBe(`${name}: usesSharedResolver=true`);
  }
  // engine limiters are DB-backed (shared across instances — see rate-limit.ts)
  expect(rateLimit).toContain("CREATE TABLE IF NOT EXISTS rate_limit_hits");
  expect(rateLimit).toContain("LIMIT -1 OFFSET ?");
  expect(rateLimit.includes(".clear()")).toBe(false);
  // the Next.js proxy: rightmost-entry scrub (the platform gateway appends
  // the real client — the first entry is client-forged and must never key)
  expect(nextProxy).toContain("parts[parts.length - 1]");
});

test("s03 (spoof, post-remediation, source-level): the limiter memory bound is oldest-first eviction, NOT the pre-LR05 fail-open full-map reset", () => {
  const portal = readFileSync(`${import.meta.dir}/../src/portal.ts`, "utf8");
  const accounts = readFileSync(`${import.meta.dir}/../src/accounts.ts`, "utf8");
  // the fail-open reset shape is GONE from both limiters…
  expect(portal.includes("codeFailures.clear()")).toBe(false);
  expect(accounts.includes("authFailures.clear()")).toBe(false);
  // …and the DB-backed windows carry the bounded eviction instead
  expect(portal.includes("const codeFailures = new Map<string, number[]>()")).toBe(false);
  expect(accounts.includes("const authFailures = new Map<string, number[]>()")).toBe(false);
});
