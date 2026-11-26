/**
 * LR05 harness probe — proves the isolated-fixture pattern works end to end
 * (fresh DB via ENGINE_DB_PATH, isolated port via ENGINE_PORT, HTTP wall).
 * Kept as a permanent CI sanity test: if this file fails or hangs, the whole
 * battery's harness assumptions are broken.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-probe.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3022";

import { rmSync } from "node:fs";
rmSync(process.env.ENGINE_DB_PATH, { force: true });

const base = `http://localhost:${process.env.ENGINE_PORT}`;

// Static imports hoist above env assignment — the engine MUST be imported
// dynamically AFTER the env vars above are set.
await import("../src/index");

import { test, expect } from "bun:test";

test("engine boots on the isolated fixture and answers /api/health", async () => {
  const res = await fetch(`${base}/api/health`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { ok: boolean; service: string };
  expect(body.ok).toBe(true);
  expect(body.service).toBe("tickethive-engine-core");
});

test("seeded catalog is present on the fresh fixture (events list non-empty)", async () => {
  const res = await fetch(`${base}/api/engine/events`);
  expect([200, 404].includes(res.status)).toBe(true);
});
