# Amendment 01 — Partner & Platform API program (2026-11-23)

**Stage:** partner API keys + published quotas · outbound signed webhooks · MCP server · public status page
**Status:** demo-live + browser-verified · **founder sign-off on the amendment PENDING**
(`platform/ops/blueprint-amendments/amendment-01-partner-platform-api-program.md`)
**Mapped floor:** Venture Blueprint view 27 ("Discovery + Commerce public APIs, widgets — Must — P2 · parity with TM developer portal") · view 12 (TM estate: Partner API · Nexus program · API status page) · view 50 row 50 (published quotas) · p0 view 17 B17 ("policy now, public docs P2") · view 39 (wholesale API) · view 31 (till syndication API).
**Console:** the **APIs** tab (app-shell, 9 tabs). Screenshots: `assets/api-console-mcp-2026-11-23.png` · `assets/corporate-console-mobile-375-2026-11-23.png` (responsive proof).

## What shipped (engine-core + frontend)

1. **Partner API keys** (`src/partners.ts` + schema v2.3): named keys `thpk_…`, revocable, scoped (`discovery` live; `commerce` reserved for the public P2 opening), **per-key rate limits enforced live** on the public discovery surface via `x-api-key` — unknown 401 · revoked 401 · scope 403 · over-quota 429. Usage log per call (`partner_key_calls`, capped) + per-key counters. The proxy now forwards `x-api-key` (same-origin `/api/engine/*`).
2. **Outbound signed webhooks**: subscriptions (URL, events, per-subscription secret) with **Stripe-shaped signatures** `x-tickethive-signature: t=<unix>,v1=HMAC-SHA256(secret, "t.body")` — the outbound half the corpus never specified. Delivery log records response codes and honest FAILED entries with the error string (unreachable URLs are recorded, never dropped). **Emission point:** the ONE verified-capture core (`rails.ts handleWebhookInternal`) — every order kind (SALE · RESALE · GROUP final share · CORPORATE invoice) emits `order.paid` identically; `event.published` fires on promoter self-service create; `corporate.invoice.settled` on amendment-02 settlement. A first-party **sink** endpoint captures real deliveries in-app; a **verify** action recomputes the signature over the stored payload and shows the match.
3. **MCP server** (the agentic-commerce surface): `POST /api/mcp` — JSON-RPC 2.0 (initialize · notifications/* · ping · tools/list · tools/call), protocol `2025-06-18`, read-only tools `search_events` · `get_event` · `preview_pricing` mapped 1:1 to the public API. Auth: partner key (rate-counted) OR bearer. The **APIs console** runs a live agent transcript against it.
4. **Public status page**: `GET /api/partners/status` (public, anonymous) — engine liveness, the 1s-jobs heartbeat, per-rail webhook-wall counters, channel counts, program counts. The TM API status page row (view 12) re-expressed.
5. **API catalog** in the console: the ~99-endpoint surface grouped with its auth wall per group — the developer-portal face of the program. OAuth/SSO, versioning and the commerce scope are NAMED for P2 (amendment §2.6), not hand-waved.

## Live verification (2026-11-23, curl + browser)

- Key gate: `smoke-test-key` issued → keyed discovery call 200; unknown key → `API_KEY_UNKNOWN` 401; a 10/min key hammered 12× → **10× 200 then 429 429** (published quota enforced).
- Webhook loop: subscription to the first-party sink → `POST /api/partners/webhooks/test` → delivery **DELIVERED · 200** with signature `t=1795434176,v1=1442d37b…` → **verify: match true** (recomputed == delivered).
- MCP: `initialize` → `{protocolVersion: "2025-06-18", serverInfo: {name: "tickethive", version: "1.0.0"}}`; `tools/call search_events {q:"harare"}` → 20 events with live tier inventory; `preview_pricing` → itemized all-in quote. Browser: the agent transcript renders the same exchange from the APIs tab.
- Status page: anonymous 200, `jobs.alive: true`, per-rail wall counters present.
- RBAC matrix holds: fan 403 on `/api/partners/keys`; sink + status + `/api/mcp` public BY DESIGN (auth inside for MCP).
- Post-change battery posture: ledger invariants green after the invoice-rail captures (see the amendment-02 report).

## Honest finds, fixed live

1. The proxy did not forward `x-api-key` — partner-key demos would have failed through the browser origin. Fixed: `x-api-key` added to the proxy allowlist (the amendment's own demo caught it before any user did).
2. The emission hook was initially placed per-channel (web only); re-placed at the ONE capture core so every order kind emits identically — the R4 rule applied to integrations.

## Clean-room (R5)

Signature shape mirrors the public documented Stripe t/v1 HMAC pattern the inbound rails already re-express; MCP is the open Model Context Protocol. Nothing Ticketmaster-proprietary is used; the TM developer-portal estate (view 12) is the studied floor, re-expressed with our names, our quotas, our status page.

## Owner-side (founder) decisions pending

- [ ] Approve/reject Amendment 01 (it extends the view-27 floor row with mechanics no view specified).
- [ ] MCP posture: keep as a P2 leapfrog candidate (recommended) or pull forward as a P1 wedge.
- [ ] Ratify the quota policy (default 60/min; per-key override at issuance) as B17's "policy now."
