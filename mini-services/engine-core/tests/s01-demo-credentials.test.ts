/**
 * LR05 §4 S01 — INDEPENDENT negative battery: static demo credentials.
 *
 * Question (verbatim scope): "Ensure privileged seeded staff/admin
 * credentials cannot authenticate in production or a publicly exposed
 * environment."
 *
 * Method: boot the engine on an isolated fixture (/tmp/tht-s01.db, port 3022)
 * and drive the REAL HTTP route wall with the seeded static tokens. Tests
 * marked `PROBE`/`FINDING` assert the SECURE expectation; where the source is
 * defective they FAIL, and that failure (with its actual status captured in
 * the assertion message) is the certification evidence. Unmarked tests assert
 * invariants that genuinely hold.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s01.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";

import { rmSync, readFileSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;

// Static imports hoist above env assignment — the engine MUST be imported
// dynamically AFTER the env vars above are set.
await import("../src/index");

import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";

const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const ADMIN = "demo-admin";
const STAFF = "demo-staff";
const PROMOTER = "demo-promoter";
const jsonHeaders = { "content-type": "application/json" };

test("s01: an unknown bearer token is rejected at whoami (401)", async () => {
  const res = await fetch(`${base}/api/auth/whoami`, { headers: bearer("definitely-not-a-real-token") });
  expect(res.status).toBe(401);
  const body = (await res.json()) as { error: string };
  expect(body.error).toBe("UNAUTHORIZED");
});

test("s01: no bearer at an admin route is refused by the RBAC wall (403)", async () => {
  const res = await fetch(`${base}/api/ops/stats`);
  expect(res.status).toBe(403);
});

test("s01 (post-remediation): a real registered FAN session is refused at a genuinely guarded staff route (403 at /api/gate/revocations)", async () => {
  // Post-LR05 remediation: the fan-class credential is a REAL registered
  // session (the static demo-fan token is disabled in the default posture —
 // see the PROBE tests below); the RBAC wall must still refuse it at staff
  // routes. The wall semantics are unchanged for live credentials.
  const reg = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ email: "s01-fan-staff-probe@tickethive.africa", password: "s01-probe-pass-123", name: "S01 Fan Staff Probe" }),
  });
  expect(reg.status).toBe(201);
  const { token } = (await reg.json()) as { token: string };
  const res = await fetch(`${base}/api/gate/revocations`, { headers: bearer(token) });
  expect(res.status).toBe(403);
  const body = (await res.json()) as { error: string; required_role?: string };
  expect(body.error).toBe("FORBIDDEN");
  expect(body.required_role).toBe("staff");
});

test("s01 PROBE: privileged seeded static token demo-admin must NOT authenticate at an admin route (expect 401) — S01 core", async () => {
  const res = await fetch(`${base}/api/ops/stats`, { headers: bearer(ADMIN) });
  expect(`actual=${res.status}`).toBe("actual=401");
});

test("s01 PROBE: demo-admin must NOT resolve an identity at whoami (expect 401)", async () => {
  const res = await fetch(`${base}/api/auth/whoami`, { headers: bearer(ADMIN) });
  expect(`actual=${res.status}`).toBe("actual=401");
});

test("s01 PROBE: demo-staff must NOT authenticate at a staff route (expect 401)", async () => {
  const res = await fetch(`${base}/api/gate/revocations`, { headers: bearer(STAFF) });
  expect(`actual=${res.status}`).toBe("actual=401");
});

test("s01 PROBE: demo-promoter must NOT authenticate at a promoter route (expect 401)", async () => {
  const res = await fetch(`${base}/api/promoter/allocations`, { headers: bearer(PROMOTER) });
  expect(`actual=${res.status}`).toBe("actual=401");
});

test("s01 PROBE: the second seeded admin (demo-drill) must NOT authenticate at an admin route (expect 401)", async () => {
  const res = await fetch(`${base}/api/ledger/journal`, { headers: bearer("demo-drill") });
  expect(`actual=${res.status}`).toBe("actual=401");
});

test("s01 PROBE: the 64-token LOI promoter cohort must NOT authenticate at a promoter route (expect 401)", async () => {
  const res = await fetch(`${base}/api/promoter/allocations`, { headers: bearer("demo-loi-01") });
  expect(`actual=${res.status}`).toBe("actual=401");
});

test("s01: seeded demo cast cannot password-login (password_hash NULL → generic 401, no enumeration)", async () => {
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ email: "admin@tickethive.africa", password: "any-guess-1234" }),
  });
  expect(res.status).toBe(401);
  const body = (await res.json()) as { error: string; message: string };
  expect(body.error).toBe("AUTH_INVALID");
  expect(body.message).toBe("invalid email or password");
});

test("s01: seeded tokens are stored PLAINTEXT in users.token (asymmetric with hashed sessions) — inventory fact", () => {
  const db = new Database(process.env.ENGINE_DB_PATH!, { readonly: true });
  const rows = db.query("SELECT id, role, token, password_hash FROM users WHERE id IN ('u_admin','u_staff','u_promoter','u_fan') ORDER BY id").all() as { id: string; role: string; token: string; password_hash: string | null }[];
  const loi = db.query("SELECT COUNT(*) AS n FROM users WHERE token LIKE 'demo-loi-%'").get() as { n: number };
  db.close();
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  // the static credentials are readable in cleartext straight from the DB
  expect(byId["u_admin"].token).toBe("demo-admin");
  expect(byId["u_staff"].token).toBe("demo-staff");
  expect(byId["u_promoter"].token).toBe("demo-promoter");
  // ...and the demo cast has no password credential at all
  for (const r of rows) expect(r.password_hash).toBeNull();
  // the LOI cohort is the same shape (64 additional static promoter tokens)
  expect(loi.n).toBe(64);
});

test("s01 (post-remediation): the static-token path is now ENVIRONMENT-GATED (auth.ts guard present: opt-in AND never in production)", () => {
  const auth = readFileSync(`${import.meta.dir}/../src/auth.ts`, "utf8");
  // the guard exists and is exactly the secure shape: explicit opt-in,
  // production always off
  expect(auth).toContain("DEMO_TOKENS_ENABLED");
  expect(auth).toContain('process.env.ENGINE_DEMO_TOKENS === "1"');
  expect(auth).toContain('process.env.NODE_ENV !== "production"');
  // the static lookup runs INSIDE the guard; the session lookup is unchanged
  // and structural precedence is preserved (static first when enabled)
  const gated = auth.slice(auth.indexOf("if (DEMO_TOKENS_ENABLED)"), auth.indexOf("const session = db"));
  expect(gated).toContain("SELECT id, email, name, role FROM users WHERE token = ?");
  expect(auth).toContain("FROM sessions s JOIN users u");
});

test("s01 (post-remediation): the production client bundle no longer ships the demo credentials (NODE_ENV gates in engine.ts + staff-gate.tsx)", () => {
  // Post-LR05 remediation: Next inlines process.env.NODE_ENV at build time —
  // a production build compiles ROLE_TOKENS to empty strings and the
  // DEMO_ACCOUNTS card to an empty list, so the demo strings are dead-code
  // eliminated from the shipped bundle (dev keeps them for the demo rig).
  const engineLib = readFileSync(`${import.meta.dir}/../../../src/lib/engine.ts`, "utf8");
  expect(engineLib).toContain('process.env.NODE_ENV === "production"');
  expect(engineLib).toContain('fan: ""');
  const staffGate = readFileSync(`${import.meta.dir}/../../../src/components/staff/staff-gate.tsx`, "utf8");
  expect(staffGate).toContain('process.env.NODE_ENV === "production"');
  expect(staffGate).toContain("? []");
});

test("s01 (post-remediation): a disabled static demo credential is DEAD at the wall — logout refuses it (401) and it never authenticates", async () => {
  // Post-LR05: demo-admin resolves to no identity in the default posture, so
  // logout (an authenticated route) refuses the credential outright, and the
  // admin wall answers 401 (presented-but-unrecognized credential). The
  // "irrevocable credential" problem is now structural: the credential
  // cannot authenticate at all outside dev opt-in rigs.
  const out = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: bearer(ADMIN) });
  expect(`logout=${out.status}`).toBe("logout=401");
  const after = await fetch(`${base}/api/ops/stats`, { headers: bearer(ADMIN) });
  expect(`actual=${after.status}`).toBe("actual=401");
});

test("s01 (post-remediation) FINDING: GET /api/gate/scans was unauthenticated via normalizePath prefix-shadowing — now guarded (expect 403 at the staff wall, zero scan rows)", async () => {
  // Post-LR05: normalizePath now maps /api/gate/scans BEFORE the /api/gate/scan
  // prefix, so the scans read hits its REQUIRED_ROLE entry (staff) — an
  // anonymous request is refused by the RBAC wall and leaks no rows.
  const res = await fetch(`${base}/api/gate/scans`); // NO auth header at all
  const body = (await res.json().catch(() => ({}))) as { scans?: unknown[] };
  expect(res.status).toBe(403);
  expect(body.scans).toBeUndefined();
});

test("s01: a registered FAN session is refused at the promoter write route (403 — the wall holds for /api/promoter/events)", async () => {
  // free self-service registration → fan session → declared promoter-only write
  const reg = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ email: "s01-fan-probe@tickethive.africa", password: "s01-probe-pass-123", name: "S01 Probe Fan" }),
  });
  expect(reg.status).toBe(201);
  const { token } = (await reg.json()) as { token: string };
  const res = await fetch(`${base}/api/promoter/events`, {
    method: "POST",
    headers: { ...bearer(token), ...jsonHeaders },
    body: JSON.stringify({ title: "S01 probe fan-created event", market: "ZW", zones: [{ name: "Main" }] }),
  });
  expect(res.status).toBe(403);
});

test("s01 PROBE: a publicly-known static string must NOT trigger the destructive admin reseed (expect 401; actual is a 500 thrown from INSIDE the destructive handler — i.e. the wall admitted it) — placed last; fixture only", async () => {
  const res = await fetch(`${base}/api/admin/reseed`, { method: "POST", headers: bearer(ADMIN) }).catch((e) => {
    // Bun.serve surfaces the handler throw; treat a network-level error as "reached the handler"
    return new Response(JSON.stringify({ error: "HANDLER_THROW", detail: String(e) }), { status: 500 });
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  expect(`actual=${res.status} ${body.error ?? ""}`).toBe("actual=401 UNAUTHORIZED");
});

test("s01: sha256 of a static token is NOT its stored form (confirms static ≠ session storage paths)", () => {
  // Documents the asymmetry: sessions store sha256(token); users.token stores
  // the raw credential — what makes the static path impossible to rotate or
  // revoke through any session machinery.
  const db = new Database(process.env.ENGINE_DB_PATH!, { readonly: true });
  const row = db.query("SELECT token FROM users WHERE id = 'u_admin'").get() as { token: string };
  db.close();
  const sha = createHash("sha256").update("demo-admin").digest("hex");
  expect(row.token).not.toBe(sha);
});
