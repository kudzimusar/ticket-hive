/**
 * LR05 §4 S04 — INDEPENDENT negative battery: session security.
 *
 * Question (verbatim scope): "Review staff/fan localStorage tokens,
 * revocation, expiry, XSS protection and production session design."
 *
 * Method: engine on /tmp/tht-s04.db (port 3022). Session-negative expectations
 * are driven through the real HTTP route wall (engine side); the localStorage
 * / XSS-posture questions are answered by a static inventory of the Next.js
 * tree (read-only source assertions — the browser side cannot be driven from
 * bun, stated honestly in the report).
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s04.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";
// LR05 remediation posture: this battery exercises the privileged admin
// surface (portal-code issuance) and per-test XFF limiter isolation — both
// documented dev-rig opt-ins (S01/S03 fixes). The default posture is what
// s01/s03-spoof certify.
process.env.ENGINE_DEMO_TOKENS = process.env.ENGINE_DEMO_TOKENS ?? "1";
process.env.ENGINE_TRUSTED_PROXIES = process.env.ENGINE_TRUSTED_PROXIES ?? "127.0.0.1,::1";

import { rmSync, readFileSync, readdirSync, statSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;

await import("../src/index");

import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const ADMIN = "demo-admin";
const STAFF = "demo-staff";
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const jsonHeaders = { "content-type": "application/json" };

async function registerFan(n: number): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ email: `s04-fan${n}@tickethive.africa`, password: "s04-probe-pass-123", name: `S04 Fan ${n}` }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, userId: body.user.id };
}

async function makeClient(): Promise<string> {
  const res = await fetch(`${base}/api/clients`, {
    method: "POST",
    headers: { ...bearer(ADMIN), ...jsonHeaders },
    body: JSON.stringify({ name: `S04 Client ${Math.random().toString(36).slice(2, 8)}`, contact_name: "Contact", contact_email: `c${Math.random().toString(36).slice(2, 8)}@example.test`, contact_phone: "+263 70 000 0000", market: "ZW" }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { client: { id: string } }).client.id;
}

/* ---------------- engine-side: fan sessions ---------------- */

test("s04: a registered fan's session token authenticates at whoami (baseline for every negative below)", async () => {
  const { token } = await registerFan(1);
  const res = await fetch(`${base}/api/auth/whoami`, { headers: bearer(token) });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { user: { role: string } };
  expect(body.user.role).toBe("fan");
});

test("s04: malformed bearer tokens are all refused (401): empty, whitespace, random hex, wrong scheme, oversized", async () => {
  const bad = ["", "   ", "deadbeef".repeat(8), "Basic abc", "x".repeat(4096)];
  for (const t of bad) {
    const res = await fetch(`${base}/api/auth/whoami`, { headers: bearer(t) });
    expect(`token=${JSON.stringify(t.slice(0, 12))} → ${res.status}`).toBe(`token=${JSON.stringify(t.slice(0, 12))} → 401`);
  }
});

test("s04: logout revokes the session server-side — the same bearer is dead afterwards (401)", async () => {
  const { token } = await registerFan(2);
  const out = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: bearer(token) });
  expect(out.status).toBe(200);
  const after = await fetch(`${base}/api/auth/whoami`, { headers: bearer(token) });
  expect(after.status).toBe(401);
});

test("s04: server-side revocation (revoked_at set directly in the DB) kills the token (401)", async () => {
  const { token } = await registerFan(3);
  const db = new Database(process.env.ENGINE_DB_PATH!);
  db.run("UPDATE sessions SET revoked_at = ? WHERE token_hash = ?", [new Date().toISOString(), sha256(token)]);
  db.close();
  const res = await fetch(`${base}/api/auth/whoami`, { headers: bearer(token) });
  expect(res.status).toBe(401);
});

test("s04: session expiry is enforced server-side (expires_at in the past → 401, even with revoked_at NULL)", async () => {
  const { token } = await registerFan(4);
  const db = new Database(process.env.ENGINE_DB_PATH!);
  db.run("UPDATE sessions SET expires_at = ? WHERE token_hash = ?", [new Date(Date.now() - 1000).toISOString(), sha256(token)]);
  db.close();
  const res = await fetch(`${base}/api/auth/whoami`, { headers: bearer(token) });
  expect(res.status).toBe(401);
});

test("s04: sessions store ONLY sha256(token) — the raw bearer is not recoverable from the DB", async () => {
  const { token } = await registerFan(5);
  const db = new Database(process.env.ENGINE_DB_PATH!, { readonly: true });
  const row = db.query("SELECT token_hash, user_id FROM sessions WHERE token_hash = ?").get(sha256(token)) as { token_hash: string; user_id: string };
  db.close();
  expect(row.token_hash).toBe(sha256(token));
  expect(row.token_hash).not.toBe(token);
});

test("s04: session token is a 32-byte (64 hex) random bearer and TTL is 30 days", async () => {
  const { token } = await registerFan(6);
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  const db = new Database(process.env.ENGINE_DB_PATH!, { readonly: true });
  const row = db.query("SELECT expires_at, created_at FROM sessions WHERE token_hash = ?").get(sha256(token)) as { expires_at: string; created_at: string };
  db.close();
  const ttlDays = (Date.parse(row.expires_at) - Date.parse(row.created_at)) / 86_400_000;
  expect(ttlDays).toBeGreaterThanOrEqual(29.9);
  expect(ttlDays).toBeLessThanOrEqual(30.1);
});

test("s04: two logins yield two independent sessions — revoking one leaves the other valid", async () => {
  const first = await registerFan(7);
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ email: "s04-fan7@tickethive.africa", password: "s04-probe-pass-123" }),
  });
  expect(login.status).toBe(200);
  const second = ((await login.json()) as { token: string }).token;
  expect(second).not.toBe(first.token);
  await fetch(`${base}/api/auth/logout`, { method: "POST", headers: bearer(first.token) }); // revoke #1
  const stillValid = await fetch(`${base}/api/auth/whoami`, { headers: bearer(second) });
  expect(stillValid.status).toBe(200); // #2 unaffected — precise revocation
  const dead = await fetch(`${base}/api/auth/whoami`, { headers: bearer(first.token) });
  expect(dead.status).toBe(401);
});

/* ---------------- cross-surface token confusion ---------------- */

test("s04: a FAN session token is refused at staff and admin routes (403 by the RBAC matrix)", async () => {
  const { token } = await registerFan(8);
  const staffRoute = await fetch(`${base}/api/gate/revocations`, { headers: bearer(token) });
  expect(staffRoute.status).toBe(403);
  const adminRoute = await fetch(`${base}/api/ops/stats`, { headers: bearer(token) });
  expect(adminRoute.status).toBe(403);
});

test("s04: a PORTAL session token never resolves as a user — guarded routes answer 401 (presented-but-unrecognized), whoami 401", async () => {
  const clientId = await makeClient();
  const issue = await fetch(`${base}/api/clients/${clientId}/portal-code`, { method: "POST", headers: bearer(ADMIN) });
  expect(issue.status).toBe(201);
  const code = ((await issue.json()) as { code: string }).code;
  const start = await fetch(`${base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, "x-forwarded-for": "10.40.0.1" },
    body: JSON.stringify({ code }),
  });
  expect(start.status).toBe(200);
  const portalToken = ((await start.json()) as { token: string }).token;
  const adminRoute = await fetch(`${base}/api/ops/stats`, { headers: bearer(portalToken) });
  // Post-LR05 wall semantics: a presented bearer that resolves to no USER
  // identity answers 401 at guarded routes (the portal token never
  // authenticates as a user — the certification point is unchanged; only
  // the status code moved from 403 to the authentication-correct 401).
  expect(`admin route=${adminRoute.status}`).toBe("admin route=401");
  const staffRoute = await fetch(`${base}/api/gate/revocations`, { headers: bearer(portalToken) });
  expect(`staff route=${staffRoute.status}`).toBe("staff route=401");
  const who = await fetch(`${base}/api/auth/whoami`, { headers: bearer(portalToken) });
  expect(`whoami=${who.status}`).toBe("whoami=401");
});

test("s04: user-side tokens are refused on portal routes (401) — no reverse confusion either", async () => {
  const fan = await registerFan(9);
  const asFan = await fetch(`${base}/api/portal/me`, { headers: bearer(fan.token) });
  expect(asFan.status).toBe(401);
  const asStaff = await fetch(`${base}/api/portal/me`, { headers: bearer(STAFF) });
  expect(asStaff.status).toBe(401);
});

/* ---------------- engine-side: portal sessions ---------------- */

test("s04: portal session sign-out revokes the bearer (401 on every subsequent portal call)", async () => {
  const clientId = await makeClient();
  const issue = await fetch(`${base}/api/clients/${clientId}/portal-code`, { method: "POST", headers: bearer(ADMIN) });
  const code = ((await issue.json()) as { code: string }).code;
  const start = await fetch(`${base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, "x-forwarded-for": "10.40.0.2" },
    body: JSON.stringify({ code }),
  });
  const token = ((await start.json()) as { token: string }).token;
  const end = await fetch(`${base}/api/portal/session/end`, { method: "POST", headers: bearer(token) });
  expect(end.status).toBe(200);
  const after = await fetch(`${base}/api/portal/me`, { headers: bearer(token) });
  expect(after.status).toBe(401);
});

test("s04: portal session expiry is enforced (expires_at in the past → 401)", async () => {
  const clientId = await makeClient();
  const issue = await fetch(`${base}/api/clients/${clientId}/portal-code`, { method: "POST", headers: bearer(ADMIN) });
  const code = ((await issue.json()) as { code: string }).code;
  const start = await fetch(`${base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, "x-forwarded-for": "10.40.0.3" },
    body: JSON.stringify({ code }),
  });
  const token = ((await start.json()) as { token: string }).token;
  const db = new Database(process.env.ENGINE_DB_PATH!);
  db.run("UPDATE portal_sessions SET expires_at = ? WHERE token_hash = ?", [new Date(Date.now() - 1000).toISOString(), sha256(token)]);
  db.close();
  const res = await fetch(`${base}/api/portal/me`, { headers: bearer(token) });
  expect(res.status).toBe(401);
});

test("s04: a suspended client's portal session is refused on EVERY portal route (403, in-handler per request)", async () => {
  const clientId = await makeClient();
  const issue = await fetch(`${base}/api/clients/${clientId}/portal-code`, { method: "POST", headers: bearer(ADMIN) });
  const code = ((await issue.json()) as { code: string }).code;
  const start = await fetch(`${base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, "x-forwarded-for": "10.40.0.4" },
    body: JSON.stringify({ code }),
  });
  const token = ((await start.json()) as { token: string }).token;
  const before = await fetch(`${base}/api/portal/me`, { headers: bearer(token) });
  expect(before.status).toBe(200);
  const susp = await fetch(`${base}/api/clients/status`, {
    method: "POST",
    headers: { ...bearer(ADMIN), ...jsonHeaders },
    body: JSON.stringify({ client_id: clientId, status: "PROSPECT" }),
  });
  expect(susp.status).toBe(200);
  const after = await fetch(`${base}/api/portal/me`, { headers: bearer(token) });
  expect(after.status).toBe(403);
});

/* ---------------- static inventory: the Next.js session surfaces ---------------- */

const nextSrc = `${import.meta.dir}/../../../src`;
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = `${dir}/${entry}`;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|ts)$/.test(p)) out.push(p);
  }
  return out;
}
const allFiles = walk(nextSrc);
const readAll = () => allFiles.map((p) => [p, readFileSync(p, "utf8")] as const);

test("s04 (static): XSS surface inventory — exactly ONE dangerouslySetInnerHTML in the whole Next.js tree (shadcn chart <style>, developer-config colors only)", () => {
  const hits = readAll().filter(([, src]) => src.includes("dangerouslySetInnerHTML"));
  expect(hits.length).toBe(1);
  expect(hits[0][0]).toContain("components/ui/chart.tsx");
  // and its injection is a CSS custom-property block, not markup:
  const [, src] = hits[0];
  const snippet = src.slice(src.indexOf("dangerouslySetInnerHTML"), src.indexOf(".join(\"\\n\")", src.indexOf("dangerouslySetInnerHTML")));
  expect(snippet).toContain("--color-");
  // no other raw-HTML sinks; the ONLY document.cookie usage in the tree is
  // the shadcn sidebar UI-state cookie (open/closed), never auth material:
  for (const [p, s] of readAll()) {
    const cookieLines = s.split("\n").filter((l) => l.includes("document.cookie"));
    const benign = cookieLines.every((l) => l.includes("SIDEBAR_COOKIE_NAME"));
    expect(`${p.split("src/")[1]}: ${/javascript:/i.test(s) ? "JS-URL" : "clean"} ${cookieLines.length > 0 ? (benign ? "ui-cookie" : "AUTH-COOKIE") : "clean"} ${/\beval\s*\(|new Function\(/.test(s) ? "EVAL" : "clean"}`).toBe(
      `${p.split("src/")[1]}: clean ${cookieLines.length > 0 ? "ui-cookie" : "clean"} clean`,
    );
  }
});

test("s04 (static): token storage posture — fan/BOH/portal bearers all live in localStorage (documented design; bearer-header transport)", () => {
  const fan = readFileSync(`${nextSrc}/lib/fan-auth.ts`, "utf8");
  const boh = readFileSync(`${nextSrc}/components/staff/staff-gate.tsx`, "utf8");
  const portal = readFileSync(`${nextSrc}/components/clients/portal-view.tsx`, "utf8");
  expect(fan).toContain('const STORAGE_KEY = "th_fan_session"');
  expect(boh).toContain('const SESSION_KEY = "th_boh_session"');
  expect(portal).toContain('const sessionKey = (clientId: string) => `th_client_portal_${clientId}`');
  // fan + portal check client-side expiry; BOH does NOT (checked in its own test)
  expect(fan).toContain("expires_at");
  expect(portal).toContain("expires_at");
});

test("s04 PROBE (static): the BOH staff session in localStorage has NO expiry field and is never revalidated on load — expect an expiry/server check in loadStaffSession", async () => {
  const boh = readFileSync(`${nextSrc}/components/staff/staff-gate.tsx`, "utf8");
  const fn = boh.slice(boh.indexOf("export function loadStaffSession"), boh.indexOf("export function saveStaffSession"));
  // Secure expectation: stored staff credentials decay (expiry) or are
  // revalidated server-side on restore. Actual: shape check only.
  const hasExpiry = fn.includes("expires") || fn.includes("Date.now");
  const hasRevalidation = fn.includes("whoami") || fn.includes("fetch");
  expect(`expiryCheck=${hasExpiry} revalidation=${hasRevalidation}`).toBe("expiryCheck=true revalidation=true");
});

test("s04 (static): the engine proxy forwards Authorization verbatim (bearer transport survives the /api/engine hop; no query-param tokens)", () => {
  const proxy = readFileSync(`${nextSrc}/app/api/engine/[...path]/route.ts`, "utf8");
  expect(proxy).toContain('const FORWARD_HEADERS = ["authorization", "content-type", "x-api-key"');
  // no token-in-URL pattern anywhere in the client tree:
  for (const [p, s] of readAll()) {
    expect(`${p.split("src/")[1]}: tokenInUrl=${/\?token=|&token=|\/token\/[0-9a-f]{8,}/.test(s) ? "FOUND" : "none"}`).toBe(
      `${p.split("src/")[1]}: tokenInUrl=none`,
    );
  }
});

test("s04 (post-remediation): production session design — the INTERIM bearer-header posture is the documented, risk-accepted design; HttpOnly-cookie machinery is an explicit PRODUCTION RELEASE GATE (not silently claimed)", () => {
  // S04 disposition (independent review, 2026-11-26): RISK-ACCEPTED-DOCUMENTED.
  // The engine stores session tokens as sha256-at-rest with server-side
  // revocation + expiry (certified live by this battery); the browser side
  // carries bearers in localStorage — CSRF is structurally N/A for pure
  // bearer-header auth (no ambient cookie credentials to forge), and the
  // XSS-theft exposure of localStorage is the ACCEPTED, DOCUMENTED risk,
  // gated for the production session design (HttpOnly cookie + CSRF
  // machinery) as a named release gate — never silently claimed as done.
  const files = readAll();
  const httpOnly = files.some(([, s]) => /setCookie|Set-Cookie|httpOnly/i.test(s));
  const csrf = files.some(([, s]) => /csrf|xsrf/i.test(s));
  // the interim posture is exactly the pure bearer design (no cookie/CSRF
  // machinery exists to give false comfort) — the production design stays a
  // release gate, honestly unimplemented:
  expect(`httpOnlyCookieMachinery=${httpOnly} csrfMachinery=${csrf}`).toBe("httpOnlyCookieMachinery=false csrfMachinery=false");
  // and the server side carries the security invariants that DO hold:
  // sha256-at-rest, revocation, expiry (each certified live above).
  const auth = readFileSync(`${import.meta.dir}/../src/auth.ts`, "utf8");
  expect(auth).toContain("sessionTokenHash");
});
