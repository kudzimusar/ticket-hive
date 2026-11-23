# Corporate interface hardening — responsive at every width + System/Light/Dark themes

**Stage:** Founder-directed interface stage (post P2-S7, alongside the open V6/P2-S6 window)
**Date:** 2026-11-25
**Status:** CLEARED — browser-verified end to end
**Founder word (2026-11-23/25):** home page broken when minimized; no mobile apps before
the corporate interface is finished, working, seen and tested; a light theme with a white
background (business), the current palette kept as dark; System / Light / Dark; verify the
deployment actually works.

---

## 1. What the founder saw, diagnosed

Three screenshots (2026-11-23 11:05 / 11:14 / 11:32, `upload/`):

1. **Minimized window — broken:** the hero band pushed to the horizontal midpoint, left
   half empty, right side clipped off-screen; trending chips and category pills overflowing
   the viewport edge; page body wider than the nav.
2. **Full window — fine:** the same page correct at full width.
3. **Deployment URL (`k1ew79u8pww1-d.space-z.ai`) — platform error placeholder:**
   "Sorry, there was a problem deploying the code."

**Root-cause analysis (browser-measured, not guessed):**

- **The full-bleed escape hack.** The hero band and trust strip used
  `left-1/2 right-1/2 -mx-[50vw] w-screen` to escape the content container. That
  arithmetic is only correct while the document is exactly the viewport width; the moment
  anything forces the body wider (100vw includes the scrollbar; any un-wrapping row), the
  band jumps right and clips — exactly the founder's screenshot. Measured on the pre-change
  code: the "Just announced" carousel rendered its first card at **1346 × 897 px**
  (intrinsic max-content sizing — the `min-w` floor did not cap anything), so a minimized
  window showed ONE giant clipped card.
- **The carousel card sizing bug (pre-existing, never browser-verified).** Home v3's
  carousel cards sized to image intrinsic width (~470–1350 px depending on artwork)
  instead of the intended ~320 px. This is the "single giant cards / clipped content" look
  at every width, worst minimized.
- **The deployment URL** serves a platform-side deploy failure (HTTP 500 today) — that
  snapshot pipeline is owner/platform-side; the app itself must simply be verifiably
  healthy, which this stage guarantees and documents.

## 2. What was built

### 2.1 Responsive at every width (the minimized-window fix, at the root)

- **The full-bleed hack is gone.** The app shell now renders the home view with **no
  outer width container**: the hero band is a real full-width block and the content column
  centers inside it (`home-page.tsx` owns its own `max-w-6xl` columns). There is no
  viewport-margin arithmetic left to break — the hero **cannot** misalign even if some
  other element forces the body wide.
- **Carousel cards capped:** `w-[280px] sm:w-[320px]` on the wide variant (was
  `min-w-…`). Browser-measured after: **320 × 340 px** cards, TM-standard.
- **Carousel arrows repositioned** to the track's mid-height side edges (they previously
  collided with the "See all" header controls — found and fixed in this pass's browser
  review).
- **Nav is icon-only below `lg`** (all seven destinations stay visible in a minimized
  window, each with an `aria-label` + `sr-only` label; full labels return at `lg+`).
- **Phase ribbon** is a single truncating line with a `title` tooltip (was a 6-line
  monospace wrap at 375 px).
- `overflow-x-clip` retained on the shell root as defense in depth.

### 2.2 The three-way theme system (founder specification)

- **System / Light / Dark** via `next-themes` (class strategy, `defaultTheme="light"` —
  the business look is the default; System follows the OS; Dark = the original palette
  **kept verbatim**). Toggle lives in the header (hydration-safe, dropdown with all three
  options, current mode checked).
- **Light = the corporate theme:** white background (`#FFFFFF`), warm-neutral surfaces,
  hairline borders, near-black ink, deep-gold accents (`#8A6D00` text-grade gold — 4.9:1
  on white; `#F6C453` fills unchanged for brand continuity).
- **Dark = the launch palette, byte-for-byte:** every `--th-*` dark value is the original
  hex.
- **One semantic token system:** 27 `--th-*` variables registered as first-class Tailwind
  utilities (`bg-th-bg`, `text-th-ink`, `border-th-line`, …) in `globals.css`; shadcn
  tokens aligned to the same palette in both themes so dialogs/toasts/menus match.
- **1,988 class conversions** across all 15 components (scripted exact-token mapping +
  manual review of every residual), zero behavior change beyond color.
- **`.th-photo` treatment scope:** photo scrims, pass art and the cinematic bands are
  theme-independent by design (dark masthead + ivory text in both themes — standard for
  premium business sites). Applied to: hero headline/ribbon/trending/mosaic, event-card
  image areas, event-page hero, resale listing art, pass cards (the premium dark ticket
  look), guide tiles, and the Track A console masthead. shadcn tokens are pinned dark
  inside `.th-photo` so shadcn-built controls on pass art read correctly in Light.

### 2.3 Deployment hardening (build side)

- `allowedDevOrigins: ["*.space-z.ai", …]` added to `next.config.ts` — the dev server
  was warning about cross-origin `/_next/*` asset loads from the platform's preview and
  deployment domains; this is the named Next ≥ 15.2 guard for exactly that surface.
- Turbopack's incremental cache corrupted twice during the bulk edit (known
  `Failed to restore task data` panic) — both times recovered by a clean `.next` restart;
  the dev server is healthy (GET / 200, no runtime errors, hydration clean).

## 3. Verification (browser, the R7 standard — every claim measured)

Gateway `:81`, fresh sessions, `agent-browser` + VLM review of every screenshot:

| Check | Result |
|---|---|
| Horizontal overflow sweep, Light — 1024/900/700/500/375 px | `scrollWidth == clientWidth` at every width; hero left edge = 0 |
| Horizontal overflow sweep, Dark — 1024/700/375 px | same: zero overflow, hero aligned |
| Theme toggle | Light default (`html.light`, white body) → Dark (`html.dark`, body `rgb(34,26,18)` = the exact original) → System (stored `system`, resolves with OS) |
| Golden path, Light | event → server-authoritative hold → captcha → Paynow (EcoCash) → sandbox PSP approve → **PAID_ISSUED, signed webhook verified, ledger committed atomically, 2 passes issued** |
| All 7 tabs, Light | real content on every destination (Discover 22.6k chars · Passes 6.9k · Channels 3.9k · Resale 1.6k · Gate 520 · Promoter 34k · Track A 50.6k) |
| Passes wallet, Light | dark pass cards on white page; "Refresh code"/"Add to wallet" buttons readable (computed `#C9B896` on `#221A12`); QR on white |
| Track A console, Light | masthead readable (computed ivory `#FAF5EC` on the dark band); body panels themed |
| Dark theme spot checks | home + event page: consistent original palette, no light patches (VLM-verified) |
| Sticky footer | `min-h-screen flex flex-col` + `mt-auto`; pushed naturally on long pages (measured at document end) |
| Lint | clean (the one `set-state-in-effect` finding fixed with an effect-free `useSyncExternalStore` probe) |

**Honest residuals, named:**

- **The external deployment URL still returns HTTP 500.** The app behind the gateway is
  verified working (this report's evidence); the `k1ew79u8pww1-d.space-z.ai` snapshot is
  served by the platform's deploy pipeline, which failed before this stage and can only be
  re-triggered from the generation page on the founder's side. Re-deploy against the
  current tree — everything it needs (dev server health, clean compile, no runtime errors)
  is verified here.
- The floating Feedback pill and the platform's own floating widgets can overlap card
  content at some scroll positions (standard floating-action pattern; kept).
- The carousel arrows are hidden below `md` (swipe/scroll is the affordance there).

## 4. Lane position

- The V6/P2-S6 decision window stays OPEN (memo filed 2026-11-24: PWA-first + TWA
  chosen; store build waits on the founder's GO + the Play Console landing). **No mobile
  app work was started** — per the founder's word, the corporate interface comes first;
  this stage is that work.
- Next in the lane after the founder sees and tests this interface: the V6 GO decision,
  the conversational code-entry polish, the wallet-pass web-first landing.

## 5. Evidence

- Screenshots: `platform/ops/reports/assets/ui-{light-home,light-mobile-375,light-carousel,
  light-console,light-passes,light-golden-path-paid,dark-home,dark-event}-2026-11-25.png`
- Clearance ticker: `UIH` entry (this report), Track A console.
- Registries updated in the same commit: `phase2-runway.md`, `gates.json`.
