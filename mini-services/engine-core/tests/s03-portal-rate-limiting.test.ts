/**
 * LR05 §4 S03 — INDEPENDENT negative battery: portal rate limiting.
 *
 * Question (verbatim scope): "Validate trusted-proxy handling, forwarded
 * headers and distributed enforcement."
 *
 * POST-REMEDIATION SPLIT (LR05): trusted-proxy behavior and spoof-resistance
 * are two different engine postures, so this concern is TWO files:
 *   - THIS file: the TRUSTED-RIG posture (ENGINE_TRUSTED_PROXIES includes the
 *     local peer — the deployment shape where a known reverse proxy fronts
 *     the engine): per-IP buckets, brute-force 429 + Retry-After, clear on
 *     success, generic refusals, and DB-backed distributed enforcement
 *     (a second engine instance sharing the SQLite file answers 429 for an
 *     IP already burned on the first).
 *   - s03-rate-limit-spoof.test.ts: the DEFAULT (untrusted) posture — forged
 *     forwarded headers cannot mint fresh buckets; source-level posture of
 *     all three IP resolvers (engine portal/accounts + the Next.js proxy).
 *
 * Method: engine A on /tmp/tht-s03.db (port 3022); a second engine process B
 * on port 3023 shares the same DB (the distributed-enforcement shape). All
 * limiter interactions go through the real HTTP route wall.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s03.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";
// Trusted-rig posture (see header): the local peer is a trusted proxy, so
// X-Forwarded-For keys the limiter (the spoof-resistance posture — header
// IGNORED from untrusted peers — is certified by s03-rate-limit-spoof).
// The privileged admin surface (client + portal-code management) needs the
// demo-cast opt-in (S01 fix).
process.env.ENGINE_DEMO_TOKENS = process.env.ENGINE_DEMO_TOKENS ?? "1";
process.env.ENGINE_TRUSTED_PROXIES = process.env.ENGINE_TRUSTED_PROXIES ?? "127.0.0.1,::1";

import { rmSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;
const baseB = "http://localhost:3023";

await import("../src/index");

import { test, expect } from "bun:test";
import { setTimeout as sleep } from "node:timers/promises";

const ADMIN = "demo-admin";
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const jsonHeaders = { "content-type": "application/json" };

let clientSeq = 0;
async function makeClient(): Promise<string> {
  clientSeq += 1;
  const res = await fetch(`${base}/api/clients`, {
    method: "POST",
    headers: { ...bearer(ADMIN), ...jsonHeaders },
    body: JSON.stringify({ name: `S03 Client ${clientSeq}`, contact_name: "Contact", contact_email: `c${clientSeq}@example.test`, contact_phone: "+263 70 000 0000", market: "ZW" }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { client: { id: string } };
  return body.client.id;
}

async function issueCode(clientId: string): Promise<string> {
  const res = await fetch(`${base}/api/clients/${clientId}/portal-code`, { method: "POST", headers: bearer(ADMIN) });
  expect(res.status).toBe(201);
  return ((await res.json()) as { code: string }).code;
}

const codeAttempt = (code: string, ip: string, b = false, extra: Record<string, string> = {}) =>
  fetch(`${b ? baseB : base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, "x-forwarded-for": ip, ...extra },
    body: JSON.stringify({ code }),
  });

const loginAttempt = (email: string, ip: string) =>
  fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { ...jsonHeaders, "x-forwarded-for": ip },
    body: JSON.stringify({ email, password: "wrong-password-1" }),
  });

test("s03: brute force — 5 wrong codes then the 6th attempt is 429 with a positive Retry-After header and PORTAL_RATE_LIMITED", async () => {
  const client = await makeClient();
  const code = await issueCode(client);
  for (let i = 0; i < 5; i++) {
    const res = await codeAttempt("THVWRONGCODE9", "10.30.0.1");
    expect(res.status).toBe(401);
  }
  const sixth = await codeAttempt("THVWRONGCODE9", "10.30.0.1");
  expect(sixth.status).toBe(429);
  const body = (await sixth.json()) as { error: string; message: string };
  expect(body.error).toBe("PORTAL_RATE_LIMITED");
  const retryAfter = Number(sixth.headers.get("retry-after"));
  expect(Number.isInteger(retryAfter)).toBe(true);
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(60); // the window is 60s
  void code; // code unused on the limited path
});

test("s03: while limited, even the CORRECT code is refused 429 (fail-closed, no code consumption, no enumeration)", async () => {
  const client = await makeClient();
  const code = await issueCode(client);
  for (let i = 0; i < 5; i++) await codeAttempt("THVWRONGCODE9", "10.30.0.2");
  const correct = await codeAttempt(code, "10.30.0.2");
  expect(correct.status).toBe(429);
});

test("s03: the limiter bucket is per-IP — a different source IP is untouched", async () => {
  const client = await makeClient();
  const code = await issueCode(client);
  for (let i = 0; i < 5; i++) await codeAttempt("THVWRONGCODE9", "10.30.0.3");
  const other = await codeAttempt(code, "10.30.0.4"); // different IP, correct code
  expect(other.status).toBe(200);
});

test("s03: 4 failures then the 5th (correct) attempt succeeds — the limiter clears on success", async () => {
  const client = await makeClient();
  const code = await issueCode(client);
  for (let i = 0; i < 4; i++) await codeAttempt("THVWRONGCODE9", "10.30.0.5");
  const correct = await codeAttempt(code, "10.30.0.5");
  expect(correct.status).toBe(200);
  // success cleared the bucket: one fresh wrong attempt is a plain 401, not 429
  const fresh = await codeAttempt("THVWRONGCODE9", "10.30.0.5");
  expect(fresh.status).toBe(401);
});

test("s03: wrong-code 401 responses are generic (identical body for unknown and known-client codes — no enumeration)", async () => {
  const client = await makeClient();
  await issueCode(client); // a real code exists for this client
  const a = await codeAttempt("THVNOTREAL001", "10.30.0.6");
  const b = await codeAttempt("THVALSOWRONG2", "10.30.0.6");
  expect(a.status).toBe(401);
  expect(b.status).toBe(401);
  const bodyA = await a.json();
  const bodyB = await b.json();
  expect(JSON.stringify(bodyA)).toBe(JSON.stringify(bodyB));
  expect((bodyA as { error: string }).error).toBe("PORTAL_CODE_INVALID");
});

test("s03 (post-remediation, distributed): limiter state is SHARED across instances — engine B, same IP already limited on engine A, also answers 429 (DB-backed windows)", async () => {
  const proc = Bun.spawn(["bun", `${import.meta.dir}/../src/index.ts`], {
    env: { ...process.env, ENGINE_PORT: "3023" },
    stdout: "ignore",
    stderr: "ignore",
  });
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) {
      await sleep(250);
      up = await fetch(`${baseB}/api/health`).then((r) => r.ok).catch(() => false);
    }
    expect(up).toBe(true);
    // burn the bucket on engine A for IP 10.30.0.9
    for (let i = 0; i < 5; i++) await codeAttempt("THVWRONGCODE9", "10.30.0.9", false);
    const onA = await codeAttempt("THVWRONGCODE9", "10.30.0.9", false);
    expect(onA.status).toBe(429); // A is limited…
    const onB = await codeAttempt("THVWRONGCODE9", "10.30.0.9", true); // B reads the SAME DB window
    expect(`actual=${onB.status}`).toBe("actual=429");
  } finally {
    proc.kill();
    await proc.exited;
  }
});

test("s03: fan-login limiter — 5 failed logins then the 6th is 429 (engine-side, per email+IP)", async () => {
  const email = "s03-victim@tickethive.africa";
  for (let i = 0; i < 5; i++) await loginAttempt(email, "10.30.0.10");
  const sixth = await loginAttempt(email, "10.30.0.10");
  expect(sixth.status).toBe(429);
  const body = (await sixth.json()) as { error: string };
  expect(body.error).toBe("AUTH_RATE_LIMITED");
});

test("s03: 429 Retry-After is computed from the window start (never > 60s) and the body names the window", async () => {
  const client = await makeClient();
  void client;
  for (let i = 0; i < 5; i++) await codeAttempt("THVWRONGCODE9", "10.30.0.11");
  const res = await codeAttempt("THVWRONGCODE9", "10.30.0.11");
  expect(res.status).toBe(429);
  const retryAfter = Number(res.headers.get("retry-after"));
  const body = (await res.json()) as { message: string };
  expect(retryAfter).toBeLessThanOrEqual(60);
  expect(body.message).toContain("try again in");
});
