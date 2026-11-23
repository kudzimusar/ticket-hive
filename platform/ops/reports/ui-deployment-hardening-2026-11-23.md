# UI Deployment Hardening — UID stage (2026-11-23)

**Trigger:** founder report, 2026-11-23 12:51 (screenshot
`upload/Screenshot 2026-11-23 at 12.51.59.png`): *"most of the interface,
links etc are dead after you started working on the theme. Its dead.
Nothing is working, you may have missed and regressed due to the changes i
requested."*

**Verdict:** the founder was right — two real regressions from the theme
commit (49c6faa) plus one pre-existing architectural fragility, all three
found, fixed and browser-verified this session. Nothing was wrong with the
theme system itself; both regressions were **side effects riding in the same
commit**.

---

## 1. Root-cause chain (what actually killed the interface)

### RC1 — the .gitignore line was mangled; the repo ballooned 34MB → 409MB and the deploy builder choked

Commit 49c6faa changed the ignore line
`mini-services/engine-core/data/` into
`mini-services/engine-core/data/platform/remotes/` (a typo'd path that
matches nothing). Effect: the **live volatile engine DB (133MB + 16MB WAL)**
— which the previous rule explicitly excluded — became git-tracked, along
with the **origin git mirror `platform/remotes/` (170MB, 98 files)** and
55 upload artifacts. Tracked tree: 571 files / 409MB (pre-theme commit
9526b0f: 363 files / ~34MB of source+evidence).

The platform deploy builder packages **git-tracked** content (verified: the
last healthy package `build_fullstack_1795400915.tar.gz`, built 02:28 from
the pre-theme tree, is 78MB and contains `platform/ops` only — no remotes,
no engine DB; the engine ships as a self-seeding 495KB bun bundle). After
49c6faa, every deploy attempt would have to package 400MB+ of volatile
data → **the `k1ew79u8pww1-d.space-z.ai` deployment began returning the
platform "Failed" 500 page** (confirmed by curl this session: HTTP 500,
platform-branded error page, served within 45ms by the edge — never
reaching the app).

### RC2 — the PWA service worker served STALE compiled chunks (why "nothing worked" even where the page loaded)

`public/sw.js` intercepted `/_next/static/**` **cache-first**. In dev mode
chunk URLs are not content-hashed, so after any code change every browser
with a registered SW keeps executing the OLD bundle while the SSR HTML
renders fresh — the exact split in the founder's screenshot: **styled
shell (server HTML) + dead data surfaces + dead handlers (stale client
chunks)**. Reproduced live this session: after the code fixes, a reload
still issued `GET /api/events?XTransformPort=3021` from the stale bundle.
The near-invisible skeleton state (`--th-sunken` fill sits 2 RGB points
from `--th-bg` in Dark) made the failure read as a **pure black void**.

### RC3 — the browser→engine contract depended on `?XTransformPort=3021` gateway routing (pre-existing fragility, exposed)

Every client engine call rode the sandbox gateway's query-param routing.
Any proxy that rewrites/strips query strings — or any deployment without
this exact Caddy gateway in front — silently kills the whole client data
layer while the shell keeps rendering. The deployment package *does*
colocate the engine and replicate the Caddyfile, but the contract is still
one rewrite away from dead. This is the architectural reason a
"shell-renders-but-dead" state can exist at all.

---

## 2. Fixes (all landed this session)

| # | Fix | Files |
|---|-----|-------|
| F1 | **Same-origin engine proxy**: browser speaks only to its own origin — `/api/engine/*` is forwarded server-to-server to 127.0.0.1:3021 by a catch-all route handler (same pattern as `engineServer`); forwards method/body/auth/carrier-key headers, 20s timeout, honest 503 `ENGINE_UNREACHABLE` when the engine is down. `engineFetch` rewrites `/api/x` → `/api/engine/x`; the USSD gateway call converted too. No query-param routing left in the client. | `src/app/api/engine/[...path]/route.ts` (new), `src/lib/engine.ts`, `src/components/channels/channels-console.tsx`, `src/lib/engine-server.ts` (comment) |
| F2 | **Service worker stale-chunk bomb defused**: `/_next/static` and covers now **network-first**, cached only when the response is `immutable` (true for hashed prod assets, never for dev chunks). Cache versions bumped v1→v2 so every registered browser (including the founder's) drops poisoned caches on next visit. Engine-API matcher extended to the new `/api/engine` paths (offline passes keep working). | `public/sw.js` |
| F3 | **Honest degradation UI**: engine unreachable now renders a visible error card — "Live catalog unreachable" + the actual error + a **Retry live connection** button; skeletons refilled with `--th-pill` (clearly visible in Dark). Retry restores the live catalog in place without a reload. | `src/components/fan/home-page.tsx` |
| F4 | **Deploy hygiene restored**: ignore rules fixed (`mini-services/engine-core/data/`, `platform/remotes/`, `/upload/`); engine DB + WAL + mirror + uploads untracked (**files untouched on disk** — the running engine and the R5 corpus are unaffected). Tracked tree: 410 files / **34MB**. | `.gitignore`, index |

---

## 3. Verification (browser, R7 standard)

Environment: engine-core :3021 (restart-verified healthy), Next dev :3000,
gateway :81. All checks through the gateway at `http://localhost:81/`.

1. **Proxy path live**: `GET /api/engine/events` → 200 (58ms warm); captcha
   GET 200; `POST /api/engine/channels/ussd` with `x-gateway-key`
   forwarded → 200 real USSD menu; admin stats 200.
2. **Client bundle on the new contract**: after SW v2 takeover, the page
   issues `GET /api/engine/events` (server-side dev.log evidence) — zero
   `XTransformPort` calls from the app.
3. **Golden path end-to-end through the proxy**: event page → hold 2 ×
   East Stand → captcha → Paynow → sandbox PSP approve → **PAID_ISSUED**,
   signed-webhook note, itemized receipt; ledger atomic. Server log:
   `pricing/preview → orders 201 → holds 201 → payments/intents 201 →
   sandbox/pay 200`, all <110ms. (A Paystack card order correctly parked
   at PAYMENT_PENDING awaiting its webhook — honest, by design.)
4. **All 7 tabs content-verified** through the proxy: Discover (hero,
   100-event catalog), My passes, Channels (WhatsApp + USSD), Resale
   marketplace, Gate ops, Promoter (catalog · 113), Track A console.
5. **Themes**: Light (corporate white, `rgb(255,255,255)` body) and Dark
   both render the full home surface; System/Light/Dark toggle verified.
6. **Responsive**: zero horizontal overflow browser-measured at
   375/500/700/950/1280px in Light and at 375/700/950/1280px in Dark;
   main content height 28,187px at 950px width.
7. **Degradation drill (the founder's exact scenario, now honest)**:
   engine killed → reload → SSR fails → **visible error card + Retry
   (screenshot `uid-degradation-error-card-2026-11-23.png`)** — no black
   void; engine restarted (`ensure-engine.sh restart`, healthy attempt 1)
   → **Retry clicked → full catalog recovery in place** (28,187px,
   `uid-degradation-recovered-2026-11-23.png`).
8. **No page errors** (agent-browser `errors` empty across the whole
   pass); dev.log clean (renders 95–414ms).

Evidence assets: `platform/ops/reports/assets/uid-*-2026-11-23.png` (5
screenshots).

## 4. Deployment status — honest residual

`https://k1ew79u8pww1-d.space-z.ai/` **still returns the platform "Failed"
500 page** — that URL serves a platform-built deployment package, and only
the platform/founder can trigger a rebuild (no deploy API exists inside
the sandbox; /tmp build artifacts confirm the builder never ran after
49c6faa). The repo is now back to a packageable 34MB tracked tree, and the
deployed package architecture (Caddy + bundled engine + standalone Next)
is fully compatible with the new same-origin proxy — the engine
colocation is already in `start.sh`. **Founder action: re-trigger the
deploy from the generation page.** Expect the package to build at the
pre-regression ~80MB scale and the deployed app to be fully live (catalog,
checkout, all tabs — no gateway dependency left).

One behavioral note for the founder's own browser: the old service worker
may serve one stale page load after this update; a single refresh gets
the fresh bundle (the v2 SW then takes over and purges the old caches).

## 5. Clearance

UID **cleared** build-side: regression root causes fixed, golden path +
degradation drill browser-verified, repo deployable again. The external
deployment URL itself remains platform-side pending the founder's
re-trigger — tracked as the honest residual above, not a waiver.

— build side, 2026-11-23 (in-world), filed under Rule R7.
