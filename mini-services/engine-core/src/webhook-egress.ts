/**
 * TH-OSS-INTEGRATION-01-R3 P0: fail-closed outbound partner webhook policy.
 * A stored URL is untrusted data. Do NOT add generic fetch/allowlist logic
 * here: DNS rebinding, private address resolution and redirects require a
 * separately reviewed, network-enforced E2 egress gateway.
 */
import type { ProviderMode } from "./provider-mode";

export type TargetDecision =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export function approvedPartnerWebhookTarget(
  mode: ProviderMode,
  configuredUrl: string,
  enginePort: number,
): TargetDecision {
  if (mode === "disabled") {
    return { ok: false, reason: "TH_PARTNER_WEBHOOK_PROVIDER=disabled" };
  }
  if (mode === "sandbox") {
    return { ok: false, reason: "SANDBOX_EGRESS_HELD_PENDING_OWNER_E2_AND_SSRF_GATE" };
  }
  // There is exactly one legitimate destination in mock mode. Reject all
  // localhost aliases, credentials, queries, fragments, other ports and
  // nonloopback addresses by byte-exact comparison before fetch.
  if (mode !== "mock" || !Number.isInteger(enginePort) || enginePort < 1 || enginePort > 65535) {
    return { ok: false, reason: "WEBHOOK_DESTINATION_NOT_AUTHORIZED" };
  }
  const localSink = `http://127.0.0.1:${enginePort}/api/partners/webhooks/sink`;
  if (configuredUrl !== localSink) {
    return { ok: false, reason: "MOCK_WEBHOOK_REQUIRES_EXACT_LOCAL_SINK" };
  }
  return { ok: true, url: localSink };
}
