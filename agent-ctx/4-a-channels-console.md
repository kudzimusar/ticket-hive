# Task 4-a — channels-console.tsx (P2-S1 conversational channels UI)

## Scope delivered
Created exactly ONE file: `src/components/channels/channels-console.tsx` — a `"use client"` component
exporting `ChannelsConsole({ initialClaimCode?, onViewPasses? })`. No other file touched
(app-shell wiring, engine, page.tsx belong to the parent session).

## What the component renders (top to bottom)
A. Header — "Conversational channels — WhatsApp + USSD (P2-S1)" + honest subtitle (blueprint view 32,
   one order state machine) + "Refresh metrics" button (GET /api/channels/metrics + /api/channels/sessions?limit=40, role staff).
B. Metrics strip — 6 StatCards (2 cols mobile / 3 md / 6 xl): sessions (total + WA/USSD + by_state),
   orders via channels (created / paid / conversion %), webhook wall (ShieldCheck; replays deduped green,
   forged rejected orange), USSD menus (max X/160 + "within limit" green / "OVER" red badge), claims
   (minted/claimed/open), messages (in/out/templates/service code).
C. Two panels (grid md:grid-cols-2):
   - WhatsApp: phone input (default +263771000001), "New chat" sends "hi" through the signed webhook
     (POST /api/channels/whatsapp/simulate role fan); transcript reloaded after each send from
     /api/channels/session/{id} (role staff) so template/system messages render with badges
     (template · pass_delivery / SMS / system / menu); gold fan bubbles right, dark bot bubbles left;
     session line (id/state/order/claim code + "fill the claim widget" shortcut); composer with Enter
     submit + spinner; quick chips hi · 1 · 2 · PAY · STATUS; wamid + replay-dedup note.
   - USSD: phone input (default +263771000002), green "Dial *848#" starts a session via a custom
     inline fetch (XTransformPort=3021 query param, Bearer demo-fan, x-gateway-key: ussd-sandbox-gateway-key
     — engineFetch can't add custom headers); first request sends "*848#", replies append "*<reply>"
     to the accumulated dial string; green-on-black monospace screen (bg-black/80 border-[#2E9C83]/40)
     with chars N/160 + resp_type footer; "Session ended — dial again" state (fresh session id on next
     dial); scrollable session log of previous screens, newest last.
D. Claim widget — code + phone inputs (prefilled/focused when initialClaimCode is non-empty),
   POST /api/channels/claim role fan; success: green banner with the message + per-pass rotating code
   (code, holder, status, window_remaining snapshot) + "View in My passes" (calls onViewPasses when provided);
   errors rendered honestly (403 WRONG_NUMBER / 404 NOT_FOUND / 409 ALREADY_CLAIMED via EngineError code+message).
E. Ops sessions list — last 40 sessions (max-h-96 overflow-y-auto, custom scrollbar): channel badge,
   phone, state, order id, claim code, message count, updated time; WhatsApp rows have "Open transcript"
   which loads the session into the WhatsApp panel.

## API shapes verified live against the engine (port 3021, curl)
- simulate: `{ received, deduped, wamid, session_id, replies }` — replies CAN be empty on the PAY-capture
  turn (the pass_delivery template is recorded server-side only) → transcript reload after every send is REQUIRED.
- session transcript: messages have kind text|template|menu|system, meta.sms true on system SMS rows,
  meta.graph on recorded transport.
- ussd: needs a caller-supplied session_id on the first dial (empty string 400s — BAD_REQUEST); response
  `{ session_id, resp, resp_type, service_code, chars }`.
- claim success: `{ claimed: "<code string>", order_id, channel, order, passes[{right_id,status,holder_label,
  display:{code,window_remaining,status}}], message }`; errors `{ error, message }`.
- metrics: as documented in the task; sessions list rows include event_id + messages count.

## Engine quirks observed (NOT mine to fix — backend is frozen)
- The WhatsApp captcha-success turn and the USSD HELD-screen render can 500 (null quote.lines /
  order.quote.total inside the engine) while the session state still advances; retrying the same turn
  recovers (session shows the next screen / the claim-code end screen). My UI handles this honestly:
  EngineError banner with a retry hint, never a crash.

## Conventions followed
Dark ops-console identity (bg #221A12 / card #2A2117 / border #3A2E1E / gold #F6C453 / green #2E9C83 /
orange #E8821E / red #E8505A), shadcn Card/CardContent/Button/Input/Badge, lucide icons only, no
blue/indigo, engineFetch everywhere except the one USSD gateway call (same URL + error contract),
inline red error banners (role=alert), green success banners (role=status aria-live), 44px touch
targets, aria-labels, auto-scroll on transcript/screen/log updates, no emojis of my own (bot text
rendered verbatim may include the bee).
