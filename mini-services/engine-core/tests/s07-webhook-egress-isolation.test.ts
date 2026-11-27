/**
 * R3 P0: executable egress isolation proof. One file = one isolated engine
 * DB and port; no real customer data, no external network fetches.
 */
process.env.ENGINE_DB_PATH = process.env.ENGINE_DB_PATH ?? "/tmp/tht-r3-egress.db";
process.env.ENGINE_PORT = process.env.ENGINE_PORT ?? "3039";
process.env.TH_PARTNER_WEBHOOK_PROVIDER = "mock";
process.env.ENGINE_DEMO_TOKENS = "0";
import { rmSync } from "node:fs";
import { test, expect } from "bun:test";
rmSync(process.env.ENGINE_DB_PATH, { force: true });
const { approvedPartnerWebhookTarget } = await import("../src/webhook-egress");
await import("../src/index");
const { db, PORT } = await import("../src/db");
const { createWebhookSubscription, emitPartnerEvent, sinkUrl, verifyDelivery } = await import("../src/partners");

test("R3: disabled and sandbox modes categorically prohibit outbound calls", () => {
  for (const mode of ["disabled", "sandbox"] as const) {
    expect(approvedPartnerWebhookTarget(mode, "https://example.invalid/hook", PORT).ok).toBe(false);
  }
});
test("R3: mock forbids all unapproved destinations including cloud metadata, aliases and redirects", () => {
  const hostile = [
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost:3039/api/partners/webhooks/sink",
    "http://127.0.0.1:3021/api/partners/webhooks/sink",
    "http://[::1]:3039/api/partners/webhooks/sink",
    "https://example.invalid/hook",
    "http://127.0.0.1:3039/api/partners/webhooks/sink?redirect=https://example.invalid",
    "http://user:pass@127.0.0.1:3039/api/partners/webhooks/sink",
  ];
  for (const url of hostile) expect(approvedPartnerWebhookTarget("mock", url, PORT).ok).toBe(false);
});
test("R3: signed partner event to an external URL is SKIPPED with zero sink captures", async () => {
  const created = createWebhookSubscription({ id: "synthetic-r3" }, {
    name: "blocked endpoint", url: "http://169.254.169.254/latest/meta-data/", events: ["webhook.test"],
  });
  expect(created.ok).toBe(true);
  const delivered = await emitPartnerEvent("webhook.test", { fixture: true });
  expect(delivered).toBe(0);
  const row = db.query("SELECT status, error FROM webhook_deliveries ORDER BY rowid DESC LIMIT 1").get() as { status: string; error: string };
  expect(row.status).toBe("SKIPPED");
  expect(row.error).toBe("MOCK_WEBHOOK_REQUIRES_EXACT_LOCAL_SINK");
  const count = db.query("SELECT COUNT(*) AS n FROM webhook_sink_log").get() as { n: number };
  expect(count.n).toBe(0);
});
test("R3: explicitly approved first-party mock sink still receives signed message", async () => {
  const created = createWebhookSubscription({ id: "synthetic-r3" }, {
    name: "first-party fixture", url: sinkUrl(PORT), events: ["webhook.test"],
  });
  expect(created.ok).toBe(true);
  const delivered = await emitPartnerEvent("webhook.test", { fixture: "signed" });
  expect(delivered).toBe(1);
  const row = db.query("SELECT id, status FROM webhook_deliveries WHERE status = 'DELIVERED' ORDER BY rowid DESC LIMIT 1").get() as { id: string; status: string };
  expect(row.status).toBe("DELIVERED");
  expect(verifyDelivery(row.id)?.match).toBe(true);
});
