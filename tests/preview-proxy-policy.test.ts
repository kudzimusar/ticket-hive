import { strict as assert } from "node:assert";
import { previewEngineRouteAllowed } from "../src/lib/preview-proxy-policy.ts";

const allowed = [
  ["GET", "health"], ["GET", "events"], ["GET", "events/sample"], ["GET", "events/sample/seats"],
  ["POST", "pricing/preview"], ["GET", "auth/whoami"], ["POST", "auth/logout"],
  ["GET", "submissions/meta"], ["POST", "submissions"], ["POST", "submissions/ref/save"],
  ["GET", "catalog/demo/candidates"], ["GET", "catalog/submissions/ref"],
  ["POST", "catalog/submissions/ref/transition"],
];
const denied = [
  ["POST", "webhooks/paynow"], ["POST", "channels/whatsapp/webhook"],
  ["POST", "partners/webhooks/sink"], ["POST", "admin/reseed"], ["GET", "ledger/replay"],
  ["POST", "payments/intents"], ["GET", "ops/monitor/probe"], ["POST", "mcp"],
  ["GET", "events/../ops"], ["GET", "catalog/%2e%2e"], ["PUT", "catalog/submissions/ref"],
  ["POST", "events/sample"], ["GET", "catalogue"], ["GET", "health/extra"],
];
for (const [method, path] of allowed) assert.equal(previewEngineRouteAllowed(method, path.split("/")), true, method + " " + path);
for (const [method, path] of denied) assert.equal(previewEngineRouteAllowed(method, path.split("/")), false, method + " " + path);
console.log("PASS: preview proxy allows required app journeys and denies internal and financial routes");
