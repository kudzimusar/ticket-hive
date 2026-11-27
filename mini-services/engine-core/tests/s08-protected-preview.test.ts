import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { requirePreviewFixture } from "../src/preview-config";
import { managePreviewSession } from "../src/preview-session";

const directory = mkdtempSync(join(tmpdir(), "tht-preview-"));
const database = join(directory, "engine.sqlite");
const head = "1111111111111111111111111111111111111111";
writeFileSync(join(directory, ".tickethive-synthetic-preview"), "");
delete process.env.ENGINE_DB_PATH;
delete process.env.ENGINE_PORT;
Object.assign(process.env, {
  TH_PREVIEW_MODE: "1", TH_ENV: "public", NODE_ENV: "production", ENGINE_DEMO_TOKENS: "0",
  TH_ENGINE_HOST: "127.0.0.1", TH_PORT: "3041", TH_PREVIEW_DATA_DIR: directory,
  TH_DB_PATH: database, TH_MAIL_OUTBOX_DIR: join(directory, "mail-outbox"),
  TH_SUBMISSION_MAIL_MODE: "local-dev", BUILD_SHA: head,
  TH_PARTNER_WEBHOOK_PROVIDER: "disabled", TH_SEARCH_PROVIDER: "disabled",
  TH_MAIL_TRANSPORT: "disabled", TH_AI_PROVIDER: "disabled", TH_MAP_PROVIDER: "disabled",
});

await import("../src/index");
const { db } = await import("../src/db");
afterAll(() => { db.close(); rmSync(directory, { force: true, recursive: true }); });
const origin = "http://127.0.0.1:3041";
const read = (path: string, token?: string) => fetch(origin + path, token ? { headers: { authorization: "Bearer " + token } } : {});

test("protected preview validates fixture location and disables demo credentials", async () => {
  expect(requirePreviewFixture()).toBe(database);
  process.env.TH_DB_PATH = join(directory, "another.sqlite");
  try {
    expect(requirePreviewFixture).toThrow(/DB and outbox/);
  } finally {
    process.env.TH_DB_PATH = database;
  }
  const health = await (await read("/api/health")).json();
  expect(health.build.sha).toBe(head);
  expect(health.runtime).toEqual({ env: "public", node_env: "production", demo_tokens: false, preview: true });
  expect((await read("/api/events")).status).toBe(200);
  expect((await read("/api/catalog/overview")).status).toBe(403);
  expect((await read("/api/catalog/overview", "demo-admin")).status).toBe(401);
});

test("real engine accepts synthetic staff roles and revokes issued tokens", async () => {
  const staff = await managePreviewSession("staff", "issue");
  const admin = await managePreviewSession("admin", "issue");
  expect(staff).not.toBeNull();
  expect(admin).not.toBeNull();
  const me = await (await read("/api/auth/whoami", staff!.token)).json();
  expect(me.user.role).toBe("staff");
  expect((await read("/api/catalog/demo/candidates", staff!.token)).status).toBe(200);
  expect((await read("/api/catalog/submissions", staff!.token)).status).toBe(200);
  expect((await read("/api/ledger/replay", staff!.token)).status).toBe(403);
  const replay = await (await read("/api/ledger/replay", admin!.token)).json();
  expect(replay.invariants.journal_monotonic).toBe(true);
  const next = await managePreviewSession("staff", "issue");
  expect((await read("/api/auth/whoami", staff!.token)).status).toBe(401);
  expect((await read("/api/auth/whoami", next!.token)).status).toBe(200);
  await managePreviewSession("staff", "revoke");
  await managePreviewSession("admin", "revoke");
  expect((await read("/api/auth/whoami", next!.token)).status).toBe(401);
});
