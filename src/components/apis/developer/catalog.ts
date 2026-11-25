/**
 * The TicketHive API catalog (R8-developer, fact E20) — the public developer
 * surface mapped against the 13-API-class benchmark (the live-entertainment
 * developer-ecosystem classes: Discovery · Commerce · Publishing/Open
 * Ticketing · Partner · Top Picks · Inventory Status · Data Feeds ·
 * International · Season Ticketing · Presence · Third-party Integration ·
 * API Status · Widgets).
 *
 * HONESTY CONTRACT: every `LIVE` entry below was verified against the engine
 * route table in mini-services/engine-core/src/index.ts (176 route
 * registrations on :3021) and/or curled live. Classes with no real endpoint
 * are marked UNAVAILABLE with the specific gap — nothing is invented.
 */

export type EndpointAuth =
  | "public"
  | "fan-auth"
  | "partner-key"
  | "promoter"
  | "staff"
  | "admin";

export interface ApiEndpoint {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  auth: EndpointAuth;
  note?: string;
}

export type ClassStatus = "LIVE" | "UNAVAILABLE";

export interface ApiClass {
  /** stable id (deep-link anchor + key) */
  id: string;
  /** the benchmark class name (the 13-API-class corpus) */
  benchmark: string;
  /** our mapping — the TicketHive surface that covers the class */
  ours: string;
  /** scope notes — what the mapping honestly covers */
  scope: string;
  endpoints: ApiEndpoint[];
  status: ClassStatus;
  /** when UNAVAILABLE: the named gap, in plain words */
  unavailable?: string;
  /** rate limit note (partner keys: 60/min default — real, engine-side) */
  rate?: string;
}

/** The real per-key rate limit (partners.ts: default 60/min, clamped 10-600). */
export const PARTNER_RATE_DEFAULT = "60 requests/min per partner key (default; configurable 10–600 at issue)";

export const API_CLASSES: ApiClass[] = [
  {
    id: "discovery",
    benchmark: "Discovery",
    ours: "Public event discovery",
    scope:
      "One catalog endpoint serves the whole public surface: list with city/category/q filters, detail with zones + venue map + market rails, and per-seat maps for seat-level events. A presented x-api-key rides the partner gate (discovery scope); anonymous calls are untouched.",
    endpoints: [
      { method: "GET", path: "/api/events", auth: "public", note: "filters: city · category · q — the full live catalog across 5 markets (count rendered live in the hero above)" },
      { method: "GET", path: "/api/events/:slug", auth: "public", note: "tiers, zones, venue_map, market rails, seat_level flag" },
      { method: "GET", path: "/api/events/:slug/seats", auth: "public", note: "per-seat FREE/HELD/SOLD + summary — 404 when the event is not seat-level" },
    ],
    status: "LIVE",
    rate: `Partner key: ${PARTNER_RATE_DEFAULT} · anonymous: no engine-side gate today`,
  },
  {
    id: "commerce",
    benchmark: "Commerce",
    ours: "The one order state machine + all-in pricing",
    scope:
      "The full checkout path as API: all-in pricing preview (face, capped fan fee, rail cost, VAT per market), order create with captcha-gated holds and seat picks, per-rail payment intents, the sandbox PSP, and capped resale. Orders are the same state machine the web app, WhatsApp and USSD ride.",
    endpoints: [
      { method: "POST", path: "/api/pricing/preview", auth: "public", note: "all-in quote; optional promo_code battery before a cent is shown" },
      { method: "POST", path: "/api/orders", auth: "fan-auth", note: "creates the order → captcha-gated hold; seat_ids supported" },
      { method: "GET", path: "/api/orders/:id", auth: "public", note: "order view by id (state machine, hold TTL, intent, passes)" },
      { method: "POST", path: "/api/payments/intents", auth: "fan-auth", note: "per-rail intent: redirect_poll (paynow/mpesa/momo) or hosted_checkout" },
      { method: "POST", path: "/api/sandbox/pay", auth: "fan-auth", note: "sandbox PSP: approve · decline · delayed · duplicate" },
      { method: "POST", path: "/api/resale/quote", auth: "public", note: "capped resale quote (ask never above face)" },
    ],
    status: "LIVE",
    rate: `Pricing preview honors a partner key: ${PARTNER_RATE_DEFAULT}`,
  },
  {
    id: "publishing",
    benchmark: "Publishing / Open Ticketing",
    ours: "Promoter publishing + open transfer rights",
    scope:
      "Publishing = promoters create events with tiers on the live catalog, allocate holds/comp blocks and event-scoped promo instruments. Open ticketing = a paid right is a transferable object — fans transfer it to another fan or list it on the capped resale marketplace (reissue included).",
    endpoints: [
      { method: "POST", path: "/api/promoter/events", auth: "promoter", note: "publish an event with tiers (goes on the public catalog)" },
      { method: "GET", path: "/api/promoter/events", auth: "promoter", note: "the promoter's own event book" },
      { method: "POST", path: "/api/promoter/allocations", auth: "promoter", note: "COMP/ARTIST/PROMO/HOLDBACK blocks on a tier" },
      { method: "POST", path: "/api/promos", auth: "promoter", note: "event-scoped codes with real budgets + per-fan limits" },
      { method: "POST", path: "/api/transfers", auth: "fan-auth", note: "transfer a right to another fan (open ticketing)" },
      { method: "POST", path: "/api/resale/list", auth: "fan-auth", note: "list a right on the capped marketplace" },
    ],
    status: "LIVE",
  },
  {
    id: "partner",
    benchmark: "Partner",
    ours: "Partner API program (amendment 01)",
    scope:
      "Partner API keys with per-key rate limits and scopes, plus OUTBOUND signed webhooks: subscribe a receiver, emit a test delivery, verify the HMAC, replay the delivery log. Key issue/management is a staff console action; the token is shown exactly once.",
    endpoints: [
      { method: "POST", path: "/api/partners/keys", auth: "staff", note: "issue a key: scopes discovery|commerce, rate_limit_per_min, token shown once" },
      { method: "GET", path: "/api/partners/keys", auth: "staff", note: "list keys (masked tokens, scopes, limits)" },
      { method: "POST", path: "/api/partners/keys/:id/revoke", auth: "staff", note: "revoke — unknown/revoked keys 401 at the gate" },
      { method: "GET", path: "/api/partners/keys/:id/usage", auth: "staff", note: "calls_total + the recent per-minute window" },
      { method: "POST", path: "/api/partners/webhooks/subscriptions", auth: "staff", note: "outbound events: order.paid · event.published · corporate.invoice.settled · webhook.test" },
      { method: "POST", path: "/api/partners/webhooks/test", auth: "staff", note: "emit a signed test delivery to a subscription" },
      { method: "POST", path: "/api/partners/webhooks/sink", auth: "public", note: "a partner receiver sink — records deliveries (the demo receiver)" },
    ],
    status: "LIVE",
    rate: PARTNER_RATE_DEFAULT,
  },
  {
    id: "top-picks",
    benchmark: "Top Picks / Recommendations",
    ours: "Curated deals feed",
    scope:
      "GET /api/deals is the curated picks surface: events carrying validated promo codes, with the saving computed by the same quote engine you pay with. Honest limits: picks are curated by real promo validity, not a personalization or ranking engine — no per-fan recommendation endpoint exists (in-app favorites/alerts drive the personal surface).",
    endpoints: [
      { method: "GET", path: "/api/deals", auth: "public", note: "{deals, seasonal} — promo-validated picks with real redemption budgets" },
    ],
    status: "LIVE",
    rate: "Public; no engine-side gate today",
  },
  {
    id: "inventory",
    benchmark: "Inventory Status",
    ours: "Live availability — tier + seat + queue",
    scope:
      "Three honest levels: per-tier remaining on every event detail, per-seat FREE/HELD/SOLD on seat-level events, and the waiting-room inventory verdict (tickets_available / all_tickets_held / tier_exhausted) on a queue ticket. Tier remaining moves with holds, sales, TTL reclaims and promo budgets — the same counters the engine enforces.",
    endpoints: [
      { method: "GET", path: "/api/events/:slug", auth: "public", note: "tiers[].remaining — live per-tier availability" },
      { method: "GET", path: "/api/events/:slug/seats", auth: "public", note: "per-seat statuses + summary {free, held, sold}" },
      { method: "GET", path: "/api/queue/:id", auth: "public", note: "inventory_status enum + live lottery position" },
    ],
    status: "LIVE",
  },
  {
    id: "data-feeds",
    benchmark: "Data Feeds",
    ours: "No bulk feed surface",
    scope: "The benchmark class is a bulk/nightly catalog feed (full export files with change tokens).",
    endpoints: [],
    status: "UNAVAILABLE",
    unavailable:
      "engine-core ships no bulk export or delta feed: no dated feed files, no change-token/pagination contract, no async delivery. Closest live surface: GET /api/events (the full live-event listing, server-side filtered) — fine for polling, not a feed. This is a real gap, named.",
    rate: "n/a — nothing to rate-limit",
  },
  {
    id: "international",
    benchmark: "International / Market",
    ours: "Five-market catalog with market-derived rails",
    scope:
      "One catalog spans ZW · ZA · KE · NG · GH: every event carries country/market/currency, payment rails derive from the event's market (railsForMarket), and all-in pricing (incl. VAT) is quoted per market currency (USD/ZAR/KES/NGN/GHS). Honest limit: no country/market query parameter — market filtering rides the city filter today.",
    endpoints: [
      { method: "GET", path: "/api/events", auth: "public", note: "?city= filters across the 5-market catalog (per-event country + market + currency)" },
      { method: "GET", path: "/api/events/:slug", auth: "public", note: "rails[] — the market's real payment rails" },
      { method: "POST", path: "/api/pricing/preview", auth: "public", note: "the same all-in quote in the market's currency" },
    ],
    status: "LIVE",
    rate: `Partner key honored: ${PARTNER_RATE_DEFAULT}`,
  },
  {
    id: "season",
    benchmark: "Season Ticketing (Archtics-class)",
    ours: "Corporate client administration (amendment 02)",
    scope:
      "The Archtics-class surface: client accounts (segments, account managers, lifecycle status, relationship notes) and NET-terms invoice orders — a corporate client books against an event on the one order state machine and settles with a written bank-reference attestation.",
    endpoints: [
      { method: "GET", path: "/api/clients", auth: "staff", note: "client book (+ ?id= for the 360 detail with orders/notes)" },
      { method: "POST", path: "/api/clients", auth: "admin", note: "create a client account" },
      { method: "GET", path: "/api/clients/orders", auth: "staff", note: "NET-terms invoice orders (?client_id= filter)" },
      { method: "POST", path: "/api/clients/orders", auth: "admin", note: "invoice order on the same state machine as card rails" },
      { method: "POST", path: "/api/clients/orders/:id/settle", auth: "admin", note: "settle with the bank-reference attestation" },
      { method: "GET", path: "/api/clients/metrics", auth: "staff", note: "AR book + invoice aging" },
    ],
    status: "LIVE",
  },
  {
    id: "presence",
    benchmark: "Presence / Admission",
    ours: "Gate scans, rotating passes, offline field sync",
    scope:
      "Admission as API: gate scans against offline-verifiable pass chains, the rotating display code with its offline window (the web-first stand-in for a Presence SDK), revocation + gate snapshots, offline field-device sync with exception adjudication, and real .pkpass / Google Wallet save-link generation per right.",
    endpoints: [
      { method: "POST", path: "/api/gate/scan", auth: "staff", note: "gate admission scan — offline-verifiable chain" },
      { method: "GET", path: "/api/gate/scans", auth: "staff", note: "the scan log (?slug=)" },
      { method: "GET", path: "/api/passes/:id/display", auth: "public", note: "rotating display code + offline window remaining" },
      { method: "POST", path: "/api/passes/:id/revoke", auth: "admin", note: "revoke a right (reason recorded)" },
      { method: "POST", path: "/api/field/sync", auth: "staff", note: "offline field-device sync (device chain verified)" },
      { method: "GET", path: "/api/passes/:id/wallet/apple", auth: "public", note: "server-generated .pkpass (fail-closed on non-ACTIVE rights)" },
    ],
    status: "LIVE",
  },
  {
    id: "integration",
    benchmark: "Third-party Integration",
    ours: "Signed webhook walls + conversational channels + MCP",
    scope:
      "Third parties integrate on the same walls the platform trusts: signed PSP webhooks (raw-byte HMAC, dedup, engine-measured latency) across nine rail ids, the WhatsApp Cloud API webhook and USSD gateway turns on the one order path, the Apple pass-update web-service contract, and the MCP endpoint for AI agents.",
    endpoints: [
      { method: "POST", path: "/api/webhooks/:rail", auth: "public", note: "signature IS the auth — 9 rails, dedup + late-money policy" },
      { method: "POST", path: "/api/channels/whatsapp/webhook", auth: "public", note: "WhatsApp Cloud API: challenge + raw-byte signature" },
      { method: "POST", path: "/api/channels/ussd", auth: "public", note: "USSD turn — the gateway key header is the auth" },
      { method: "POST", path: "/api/mcp", auth: "partner-key", note: "Model Context Protocol, JSON-RPC 2.0 (see the MCP surface below)" },
      { method: "GET", path: "/api/wallet/v1/devices/:device_id/registrations/:pass_type", auth: "public", note: "Apple pass-update web service: registrations query; POST/DELETE on …/:serial register/unregister, GET /wallet/v1/passes/:type/:serial refreshes (ApplePass token auth)" },
    ],
    status: "LIVE",
  },
  {
    id: "status",
    benchmark: "API Status",
    ours: "Public health + status page endpoints",
    scope:
      "Two public, unauthenticated endpoints: the liveness probe and the status-page feed — background-jobs heartbeat (the 1s sweep loop), the webhook wall counters per rail, channel session counts and partner-program stats. The same feed drives the status strip on this page; poll it from your monitor.",
    endpoints: [
      { method: "GET", path: "/api/health", auth: "public", note: "{ok, service, port, time} — liveness" },
      { method: "GET", path: "/api/partners/status", auth: "public", note: "jobs heartbeat · webhook wall · channels · partner program" },
    ],
    status: "LIVE",
    rate: "Public; built to be polled",
  },
  {
    id: "widgets",
    benchmark: "Widgets",
    ours: "Three embeddable widgets, rendered live below",
    scope:
      "Countdown, calendar and discovery widgets — client-rendered from the same public GET /api/events data, embeddable via an iframe pointed at this app's ?view=developer deep links (the widget-only render mode this page ships). No separate widget.js bundle exists yet — the iframe deep link is the honest, working embed.",
    endpoints: [
      { method: "GET", path: "/api/events", auth: "public", note: "the single data source behind all three widgets" },
    ],
    status: "LIVE",
    rate: "Same as Discovery",
  },
];

/* ---------------- the MCP surface (amendment 01 §2.4) ---------------- */

export interface McpTool {
  name: string;
  description: string;
  args: string;
}

/** The real tool set (partners.ts MCP_TOOLS). */
export const MCP_TOOLS: McpTool[] = [
  {
    name: "search_events",
    description: "Search the live event catalog (title/city/category/organizer/venue + market filter).",
    args: "q?, market?",
  },
  {
    name: "get_event",
    description: "One event by slug — tiers, market, rails, from-price.",
    args: "slug",
  },
  {
    name: "preview_pricing",
    description: "All-in quote for a tier + qty on the market's rail (promo optional).",
    args: "slug, tier_id, qty, rail?, promo_code?",
  },
];

export const MCP_METHODS = ["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"];

/* ---------------- quickstart snippets (all really runnable) ---------------- */

/** Quickstart curl examples — verified against the live engine on :3021. */
export const QUICKSTART_SNIPPETS: { title: string; hint: string; code: string }[] = [
  {
    title: "1. List events (public — no auth)",
    hint: "The discovery endpoint. Try city, category and q filters; the response carries per-tier inventory and the all-in from-price.",
    code: `curl "http://localhost:3021/api/events?city=Harare"`,
  },
  {
    title: "2. All-in pricing preview (public)",
    hint: "Same quote engine checkout uses: face, capped fan fee, rail cost, VAT — per market. tier ids come from the event detail's tiers[].",
    code: `curl -X POST http://localhost:3021/api/pricing/preview \\
  -H "content-type: application/json" \\
  -d '{"slug":"african-stars-tour-harare","tier_id":"tier_lh_hre_east","qty":2}'`,
  },
  {
    title: "3. Call the MCP tool surface (partner key or session)",
    hint: "JSON-RPC 2.0 over POST /api/mcp — a fan session token (demo cast) works here; partner keys get the per-key rate limit.",
    code: `curl -X POST http://localhost:3021/api/mcp \\
  -H "content-type: application/json" \\
  -H "Authorization: Bearer demo-fan" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_events","arguments":{"q":"jazz"}}}'`,
  },
];

/* ---------------- authentication reference ---------------- */

export interface AuthScheme {
  header: string;
  who: string;
  detail: string;
}

export const AUTH_SCHEMES: AuthScheme[] = [
  {
    header: "x-api-key: <partner token>",
    who: "Partner API keys",
    detail:
      "Issued by staff via POST /api/partners/keys (scopes: discovery · commerce). The token is shown exactly once. Honored on GET /api/events, GET /api/events/:slug, POST /api/pricing/preview and POST /api/mcp: unknown or revoked → 401, wrong scope → 403, over quota → 429 RATE_LIMITED.",
  },
  {
    header: "Authorization: Bearer <session token>",
    who: "Fan accounts",
    detail:
      "POST /api/auth/register | login issues a session token (the engine stores only its sha256). Works on every authenticated endpoint — orders, holds, payments, favorites, alerts, transfers. The demo cast tokens (demo-fan · demo-promoter · demo-staff · demo-admin) resolve as the seeded users.",
  },
  {
    header: "RBAC: fan < promoter < staff < admin",
    who: "Role ladder (view 14 S1)",
    detail:
      "Back-of-house routes name their required role; a lesser role gets 403 FORBIDDEN with required_role in the body. Key gates: promoter → publishing; staff → gate ops, partner program, client reads; admin → client writes, refunds, recon.",
  },
  {
    header: "Signatures instead of tokens",
    who: "Webhook walls",
    detail:
      "POST /api/webhooks/:rail and the WhatsApp webhook authenticate by raw-byte HMAC signature (no bearer by design); USSD turns use the gateway key header; the Apple pass-update service uses the per-right ApplePass token.",
  },
];

export const RATE_LIMITS: { surface: string; limit: string; source: string }[] = [
  {
    surface: "Partner API keys (x-api-key)",
    limit: "60 requests/min per key (default — configurable 10–600 at issue)",
    source: "engine-core partners.ts: per-key sliding 60s window, 429 RATE_LIMITED",
  },
  {
    surface: "Fan auth surface (proxied /api/engine/auth/*)",
    limit: "10 requests/min per client IP",
    source: "the same-origin proxy route: brute-force gate on register/login/whoami (429 + retry-after)",
  },
  {
    surface: "Anonymous public discovery",
    limit: "No engine-side gate today (honest)",
    source: "public GET /api/events, /api/deals, /api/health, /api/partners/status are unthrottled for anonymous callers",
  },
];
