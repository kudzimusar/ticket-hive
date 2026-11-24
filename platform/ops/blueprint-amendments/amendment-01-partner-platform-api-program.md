# Amendment 01 — Partner & Platform API Program

**Status:** **FOUNDER APPROVED 2026-11-24** (chat GO — the blanket plan approval, recorded in the decision log as D-AM01) — **IN FORCE** · demo live on the sandbox engine
**Filed by:** build side (Track A), under Rule R7 ("the plan is the guide and the floor")
**Scope:** a new named surface the governing documents rate but never specify mechanically.

---

## 1. Why this amendment exists (the gap, in the plan's own words)

The governing documents already commit TicketHive to a public/partner API program:

- Venture Blueprint **view 27** (Catalog I, capability floor): "Discovery + Commerce public APIs, widgets — Must — P2 · parity with TM developer portal."
- Venture Blueprint **view 12** (TM technical estate, the studied R5 floor): Discovery, Commerce, Publish, **Partner**, Inventory Status, Top Picks, Season Ticketing, Presence, Open Ticketing APIs; SDKs; widgets; **Nexus partner program**; affiliate program; **API status page**.
- Venture Blueprint **view 50** row 50: "API rate limits published — Published quotas P2."
- Venture Blueprint **view 39**: "Wholesale API + commission split (retail tills)"; view **31**: "Supermarket till syndication API."
- Phase 0 **view 17** item B17: "Published API quotas — KEEP: policy now, public docs P2."
- Phase 1 **view 10** (floor I): deferred to "Phase 2 backlog."

**What no view anywhere specifies:** the auth model for partners (zero OAuth/OAuth2/SSO mentions in the corpus), API-key issuance/rotation, per-key quotas, **outbound** partner webhooks (all specified webhooks are *inbound* PSP/channel walls), an API status surface, or any **MCP / agentic-commerce** surface ("MCP" appears in the corpus only as the internal REA reverse-engineering toolchain, view 15). This amendment names those mechanics so the P2 row has something concrete to be verified against.

## 2. What this amendment specifies

1. **Partner API keys.** Platform-issued keys (`thpk_…`), named, revocable, scoped (today: `discovery`; `commerce` reserved for the public commerce API opening), each carrying its own per-minute rate limit (B17 "policy now": sandbox default 60/min, configurable per key at issuance). Keys authenticate the public discovery surface via the `x-api-key` header. Bearer RBAC tokens continue to serve the in-app consoles.
2. **Public API surface (discovery scope, live in sandbox).** `GET /api/events`, `GET /api/events/:slug`, `POST /api/pricing/preview` — the TM Discovery-API-class surface — enforced per-key: unknown/revoked key 401, scope miss 403, over-limit 429. Anonymous calls keep working (the in-app journey is unchanged); a presented key takes the gate and the counters.
3. **Outbound partner webhooks.** Subscriptions (name, URL, event types, per-subscription secret) with Stripe-shaped signatures (`x-tickethive-signature: t=<unix>,v1=HMAC-SHA256(secret, t.body)`), delivery log with response codes and failures recorded honestly (unreachable URLs record FAILED — never silently dropped). Event types at filing: `order.paid` (emitted from the one verified-capture core, every channel: web, resale, group, corporate), `event.published` (promoter self-service create), `corporate.invoice.settled` (amendment 02), `webhook.test`. A first-party **sink** endpoint captures deliveries for in-app end-to-end proof, and a **verify** action recomputes the signature over the stored payload.
4. **MCP server (agentic commerce surface).** A Model Context Protocol endpoint (`POST /api/mcp`, JSON-RPC 2.0, streamable-HTTP shaped responses, protocol `2025-06-18`) exposing read-only discovery tools to AI agents: `search_events`, `get_event`, `preview_pricing` — mapped 1:1 to the public API surface, authenticated by partner key (discovery scope) or session bearer. This is the named answer to the agentic-commerce question: agents get the same catalog, the same all-in pricing, the same discipline — no private paths. Posture: **parity-plus leapfrog candidate**, not a TM-floor row (the teardown matrix's enumerated TM estate has APIs/SDKs/widgets; the MCP surface goes beyond it, under R5's "no limitations").
5. **Public API status page.** `GET /api/partners/status` (public, like TM's API status page in view 12): engine liveness, 1s-jobs heartbeat, per-rail webhook wall counters, channel counts, partner-program counts. The in-app console renders it; external monitors can poll it.
6. **Deferred mechanics (named, not built here).** OAuth/SSO partner identity (P2, at public launch), API versioning/deprecation policy (public docs, P2), wholesale/till-syndication commerce scopes (P2, rides the view 39 retail lanes), OpenAPI document publication (P2 docs site). Named now so no future stage treats them as unspecified.

## 3. Clean-room posture (R5)

Every element is a clean-room re-expression of public, documented industry patterns (PSP signature shapes the codebase already mirrors; MCP is an open protocol). No Ticketmaster code, docs, portal assets, or proprietary formats are used; the TM estate in view 12 is the *studied floor*, re-expressed with our own names and shapes.

## 4. Demo scope delivered in this amendment's first cut (2026-11-23)

Sandbox engine-core: keys table + gate + usage log; 4 outbound event types + sink + verify; MCP endpoint with 3 tools; public status endpoint; in-app **APIs console** tab (portal, keys, webhooks, MCP agent transcript, status). Production mechanics (OAuth, quotas enforcement at CDN/gateway scale, delivery retries with backoff) are P2 items, named above.

## 5. Founder sign-off (owner-side decision)

- [x] **Approve / reject this amendment** — **APPROVED 2026-11-24** (the founder chat GO, blanket plan approval; recorded in the decision log as D-AM01).
- [x] MCP surface — **stays P2-leapfrog** (the filed recommendation: beyond the enumerated TM floor, under R5's no-limitations posture).
- [x] Key/quota policy — **ratified**: default 60/min with per-key override at issuance, as the B17 "policy now."

*Amendment 01 — filed under R7, IN FORCE since the founder GO 2026-11-24 (the chat word is the release authority; the decision log row D-AM01 is the machine record). The demo surfaces are evidence-backed.*
