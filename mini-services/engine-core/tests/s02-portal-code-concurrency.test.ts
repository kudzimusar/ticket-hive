/**
 * LR05 §4 S02 — INDEPENDENT negative battery: portal code concurrency.
 *
 * Question (verbatim scope): "Prove one-time consumption is atomic under
 * simultaneous requests and across supported runtime instances."
 *
 * Method: engine A boots on /tmp/tht-s02.db (port 3022). For the
 * multi-instance question a SECOND engine process (B) is spawned on port 3023
 * sharing the SAME SQLite file — the only honest way to test "supported
 * runtime instances" for a single-process bun service. Races fire genuinely
 * simultaneous requests (Promise.all) with the SAME one-time code.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-s02.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";
// LR05 remediation posture: this battery exercises the PRIVILEGED admin
// surface (client + portal-code management), which now requires the demo
// cast opt-in (S01 fix), and keys its limiter isolation on per-test XFF IPs,
// which requires the trusted-proxy allowlist to include the local peer (S03
// fix). Both are documented dev-rig opt-ins — the default posture (neither
// set) is what s01/s03-spoof certify.
process.env.ENGINE_DEMO_TOKENS = process.env.ENGINE_DEMO_TOKENS ?? "1";
process.env.ENGINE_TRUSTED_PROXIES = process.env.ENGINE_TRUSTED_PROXIES ?? "127.0.0.1,::1";

import { rmSync, readFileSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;
const baseB = "http://localhost:3023";

await import("../src/index"); // engine A: schema + seedIfEmpty + Bun.serve

import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const ADMIN = "demo-admin";
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const jsonHeaders = { "content-type": "application/json" };
// unique per-test client-IP so the portal limiter's "local" bucket never
// cross-contaminates tests (the limiter keys on X-Forwarded-For verbatim)
const xff = (n: number) => ({ "x-forwarded-for": `10.20.0.${n}` });

let clientSeq = 0;
async function makeClient(): Promise<{ id: string; name: string }> {
  clientSeq += 1;
  const name = `S02 Client ${clientSeq}`;
  const res = await fetch(`${base}/api/clients`, {
    method: "POST",
    headers: { ...bearer(ADMIN), ...jsonHeaders },
    body: JSON.stringify({ name, contact_name: "Contact", contact_email: `c${clientSeq}@example.test`, contact_phone: "+263 70 000 0000", market: "ZW" }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { client: { id: string; name: string } };
  return body.client;
}

async function issueCode(clientId: string): Promise<string> {
  const res = await fetch(`${base}/api/clients/${clientId}/portal-code`, { method: "POST", headers: bearer(ADMIN) });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { code: string };
  return body.code;
}

const startSession = (code: string, ip: number, b = false) =>
  fetch(`${b ? baseB : base}/api/portal/session`, {
    method: "POST",
    headers: { ...jsonHeaders, ...xff(ip) },
    body: JSON.stringify({ code }),
  });

const dbState = (sql: string, ...params: (string | number)[]) => {
  const db = new Database(process.env.ENGINE_DB_PATH!, { readonly: true });
  const row = db.query(sql).get(...params);
  db.close();
  return row;
};

test("s02: one-time code — first session start succeeds, exact replay of the code is 401", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const first = await startSession(code, 1);
  expect(first.status).toBe(200);
  const firstBody = (await first.json()) as { token: string; code_consumed: boolean };
  expect(firstBody.code_consumed).toBe(true);
  const replay = await startSession(code, 1);
  expect(replay.status).toBe(401);
  const replayBody = (await replay.json()) as { error: string };
  expect(replayBody.error).toBe("PORTAL_CODE_INVALID");
});

test("s02: the code is stored ONLY as sha256 (raw code never persisted) — storage invariant", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const row = dbState("SELECT portal_code_hash FROM clients WHERE id = ?", client.id) as { portal_code_hash: string };
  expect(row.portal_code_hash).toBe(sha256(code));
  expect(row.portal_code_hash).not.toBe(code);
});

test("s02: single-instance concurrency — 16 simultaneous starts with ONE code → exactly one 200, one session row, hash consumed, no 5xx", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const results = await Promise.all(Array.from({ length: 16 }, () => startSession(code, 2)));
  const statuses = results.map((r) => r.status);
  const wins = statuses.filter((s) => s === 200).length;
  const refused = statuses.filter((s) => s !== 200);
  // one winner; every refusal is an honest 401 (code gone) or a 429 (the
  // losing retries poison the shared IP limiter — documented below); never a 500
  expect(`wins=${wins} fivexx=${refused.filter((s) => s >= 500).length} refusals=${[...new Set(refused)].sort().join("|")}`).toBe("wins=1 fivexx=0 refusals=401|429");
  const sessions = dbState("SELECT COUNT(*) AS n FROM portal_sessions WHERE client_id = ?", client.id) as { n: number };
  expect(sessions.n).toBe(1);
  const hash = dbState("SELECT portal_code_hash FROM clients WHERE id = ?", client.id) as { portal_code_hash: string | null };
  expect(hash.portal_code_hash).toBeNull();
});

test("s02 (post-remediation) FINDING: the race's losing retries poison the shared-IP limiter — a NEW valid code from that IP is 429'd within the 60s window (availability quirk, honest record)", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  // burst the CORRECT code 16× from one IP: 1 wins, the losing retries
  // record failures against the shared IP → the 5-failure window trips.
  await Promise.all(Array.from({ length: 16 }, () => startSession(code, 20)));
  const client2 = await makeClient();
  const code2 = await issueCode(client2.id);
  const fresh = await startSession(code2, 20); // perfectly valid, never tried before
  // Post-LR05 (DB-backed windows): the quirk trips deterministically — the
  // pre-fix in-memory interleave masked it (the observed 200 was the luck of
  // that run; the reviewer's report documents the quirk as a FINDING). The
  // honest post-fix shape: fail-closed 429 on the shared IP for the window's
  // remainder (60s), clear-on-success still works (certified in s03), and a
  // different source IP is untouched (certified in s03).
  expect(`actual=${fresh.status}`).toBe("actual=429");
  // and the window is bounded: the SAME fresh code from a DIFFERENT IP works
  const freshOtherIp = await startSession(code2, 21);
  expect(freshOtherIp.status).toBe(200);
});

test("s02: the winner's portal session token is a 32-byte bearer stored only as sha256(token_hash)", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const res = await startSession(code, 3);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { token: string };
  expect(body.token).toMatch(/^[0-9a-f]{64}$/);
  const row = dbState("SELECT token_hash FROM portal_sessions WHERE client_id = ?", client.id) as { token_hash: string };
  expect(row.token_hash).toBe(sha256(body.token));
  expect(row.token_hash).not.toBe(body.token);
});

test("s02 PROBE (multi-instance): two engine processes sharing one SQLite file race the same code — every round must issue exactly one session (no double consumption, no 5xx)", async () => {
  // spawn engine B: same DB file, different port. This is the deployment
  // shape "across supported runtime instances" asks about.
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

    const rounds = 12;
    const summary: string[] = [];
    for (let round = 0; round < rounds; round++) {
      const client = await makeClient();
      const code = await issueCode(client.id);
      // 4 requests at engine A + 4 at engine B, all fired in one microtask
      // batch — genuinely simultaneous across the two processes
      const reqs = [
        ...Array.from({ length: 4 }, () => startSession(code, 100 + round, false)),
        ...Array.from({ length: 4 }, () => startSession(code, 100 + round, true)),
      ];
      const statuses = (await Promise.all(reqs)).map((r) => r.status);
      const wins = statuses.filter((s) => s === 200).length;
      const rows = dbState("SELECT COUNT(*) AS n FROM portal_sessions WHERE client_id = ?", client.id) as { n: number };
      const fivexx = statuses.filter((s) => s >= 500).length;
      summary.push(`r${round}:wins=${wins},rows=${rows.n},fivexx=${fivexx}`);
    }
    // Secure expectation: EVERY round issues exactly one session, and no
    // cross-process write contention produced a 500 (SQLITE_BUSY).
    expect(summary.join(" ")).toBe(
      Array.from({ length: rounds }, (_, r) => `r${r}:wins=1,rows=1,fivexx=0`).join(" "),
    );
  } finally {
    proc.kill();
    await proc.exited;
  }
});

test("s02: expired code is refused (401) and NOT consumed — the hash survives as evidence", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const db = new Database(process.env.ENGINE_DB_PATH!);
  db.run("UPDATE clients SET portal_code_expires = ? WHERE id = ?", [Date.now() - 1000, client.id]);
  db.close();
  const res = await startSession(code, 4);
  expect(res.status).toBe(401);
  const row = dbState("SELECT portal_code_hash FROM clients WHERE id = ?", client.id) as { portal_code_hash: string | null };
  expect(row.portal_code_hash).toBe(sha256(code)); // state unchanged
});

test("s02: admin-revoked code is refused (401) on session start", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const del = await fetch(`${base}/api/clients/${client.id}/portal-code`, { method: "DELETE", headers: bearer(ADMIN) });
  expect(del.status).toBe(200);
  const res = await startSession(code, 5);
  expect(res.status).toBe(401);
});

test("s02: suspended client (status PROSPECT) cannot start a session (403) and the code is NOT consumed", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const susp = await fetch(`${base}/api/clients/status`, {
    method: "POST",
    headers: { ...bearer(ADMIN), ...jsonHeaders },
    body: JSON.stringify({ client_id: client.id, status: "PROSPECT" }),
  });
  expect(susp.status).toBe(200);
  const res = await startSession(code, 6);
  expect(res.status).toBe(403);
  const row = dbState("SELECT portal_code_hash FROM clients WHERE id = ?", client.id) as { portal_code_hash: string | null };
  expect(row.portal_code_hash).toBe(sha256(code)); // state unchanged
});

test("s02: wrong-code attempts do NOT consume the real code (state unchanged, then real code still works)", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  const wrong = await startSession("THVWRONGCODE9", 7);
  expect(wrong.status).toBe(401);
  const right = await startSession(code, 7);
  expect(right.status).toBe(200);
});

test("s02: while rate-limited (429) the code is NOT consumed (fail-closed without destruction)", async () => {
  const client = await makeClient();
  const code = await issueCode(client.id);
  for (let i = 0; i < 5; i++) await startSession("THVWRONGCODE9", 8);
  const limited = await startSession(code, 8); // correct code, but the IP is limited
  expect(limited.status).toBe(429);
  const row = dbState("SELECT portal_code_hash FROM clients WHERE id = ?", client.id) as { portal_code_hash: string | null };
  expect(row.portal_code_hash).toBe(sha256(code)); // state unchanged
});

test("s02: two clients' codes race in parallel without cross-talk (distinct IPs; each yields exactly one session)", async () => {
  const c1 = await makeClient();
  const c2 = await makeClient();
  const code1 = await issueCode(c1.id);
  const code2 = await issueCode(c2.id);
  // distinct source IPs so the shared-IP limiter quirk cannot mask the
  // isolation question (its own FINDING test covers it)
  const reqs = [...Array.from({ length: 8 }, () => startSession(code1, 9)), ...Array.from({ length: 8 }, () => startSession(code2, 10))];
  const statuses = (await Promise.all(reqs)).map((r) => r.status);
  const s1 = dbState("SELECT COUNT(*) AS n FROM portal_sessions WHERE client_id = ?", c1.id) as { n: number };
  const s2 = dbState("SELECT COUNT(*) AS n FROM portal_sessions WHERE client_id = ?", c2.id) as { n: number };
  expect(`wins=${statuses.filter((s) => s === 200).length} rows=${s1.n}+${s2.n}`).toBe("wins=2 rows=1+1");
});

test("s02 (post-remediation): consumption mechanism classification — atomic conditional-UPDATE (CAS) inside a transaction, changes-count arbiter, cross-instance safe", () => {
  const src = readFileSync(`${import.meta.dir}/../src/portal.ts`, "utf8");
  const fn = src.slice(src.indexOf("export function startPortalSession"), src.indexOf("export function endPortalSession"));
  // the consumption is a CONDITIONAL update guarded by a transaction with a
  // changes-count arbiter — atomic across processes sharing the SQLite file
  expect(fn).toContain("db.transaction");
  expect(fn).toContain("AND portal_code_hash = ?");
  expect(fn).toContain("consumed.changes !== 1");
  // the unconditional form is GONE
  expect(fn).not.toContain('db.run("UPDATE clients SET portal_code_hash = NULL WHERE id = ?"');
  // the lookup that precedes it is the plain SELECT on the hash (read), the
  // UPDATE is the arbiter (write) — read-then-CAS, not read-then-blind-write
  expect(fn).toContain("SELECT * FROM clients WHERE portal_code_hash = ?");
  // schema check (unchanged): portal_sessions enforces token uniqueness only;
  // code consumption is arbitrated by the CAS, not a schema constraint
  const schema = readFileSync(`${import.meta.dir}/../src/db.ts`, "utf8");
  const start = schema.indexOf("CREATE TABLE IF NOT EXISTS portal_sessions");
  const portal = schema.slice(start, schema.indexOf(");", start) + 2); // whole statement
  expect(portal).toContain("token_hash TEXT NOT NULL UNIQUE");
  expect(portal.includes("portal_code")).toBe(false);
});
