/**
 * Provider-mode seam — TH-OSS-INTEGRATION-01-R2 W0 (E0 default: disabled).
 *
 * Typed gate for outbound provider integration (execution-contract deliverable
 * #4: `mock | sandbox | disabled` first; `live` prohibited without a separate
 * production GO). Modes:
 *
 *   disabled — NO outbound network from the engine (E0 default; fail-closed:
 *              unknown or absent values degrade to this mode, never wider).
 *   mock     — current sandbox behaviour: deterministic in-process providers
 *              (sandboxPay rails, recorded-not-sent channel messages, the
 *              in-engine first-party webhook sink at 127.0.0.1:3021).
 *   sandbox  — external sandbox receivers, one provider at a time, only after
 *              the corresponding Owner sandbox GO (E2). SSRF/allowlist rules
 *              land with that package per the execution contract (webhooks
 *              cannot target metadata/internal ranges; local sink exception
 *              explicit).
 *
 * "live" is intentionally NOT representable in this type: production traffic
 * requires a separate Owner production GO and its own review.
 */
export type ProviderMode = "disabled" | "mock" | "sandbox";

const MODES: readonly ProviderMode[] = ["disabled", "mock", "sandbox"];

function parseMode(raw: string | undefined): ProviderMode {
  const v = (raw ?? "").trim().toLowerCase();
  return (MODES as readonly string[]).includes(v) ? (v as ProviderMode) : "disabled";
}

/**
 * The only outbound HTTP call in engine-core today is the signed partner
 * webhook fetch in partners.ts (emitPartnerEvent). `disabled` = deliveries are
 * RECORDED as SKIPPED and never thrown — the partner console shows exactly
 * what would have fired (fail-closed, debuggable). `mock` restores the
 * in-engine sink delivery used by the developer console demo.
 */
export const PARTNER_WEBHOOK_PROVIDER: ProviderMode = parseMode(process.env.TH_PARTNER_WEBHOOK_PROVIDER);

/**
 * Reserved seams for the W1+ packages — keys are already typed in
 * platform/ops/environments/.env.oss.example, with no engine consumers yet:
 *   TH_SEARCH_PROVIDER (W1: Meilisearch read-only index, only after the
 *                       built-in search is benchmarked)
 *   TH_MAIL_TRANSPORT  (W2: receipts via Mailpit; outbound delivery stays
 *                       disabled until the E2 email request is approved)
 *   TH_AI_PROVIDER     (W5: local Ollama only; no consumer route until the
 *                       safety/privacy/model review)
 *   TH_MAP_PROVIDER    (W1: MapLibre is client-side; server config only)
 */
export const SEARCH_PROVIDER: ProviderMode = parseMode(process.env.TH_SEARCH_PROVIDER);
export const MAIL_TRANSPORT: ProviderMode = parseMode(process.env.TH_MAIL_TRANSPORT);
export const AI_PROVIDER: ProviderMode = parseMode(process.env.TH_AI_PROVIDER);
export const MAP_PROVIDER: ProviderMode = parseMode(process.env.TH_MAP_PROVIDER);
