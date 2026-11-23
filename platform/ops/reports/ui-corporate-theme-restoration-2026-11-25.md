# UI restoration + corporate theme system — founder report 2026-11-25

## Founder trigger

> "The UI is still dead including all the links. This is obviously a regression
> caused by the theme update. I think you need multiple agents to do this so you
> can have a clear issue with the real background and color combinations. The
> current light theme is not and it appears noone has put thought into it"

## Part 1 — why the interface was dead (three stacked root causes, all fixed)

**RC1 — engine bootstrap order (fatal on any fresh DB).** `db.ts` created the
volume indexes on `holds` BEFORE the CREATE TABLE statements. The live engine.db
had been lost (found empty, 4KB, at triage), so every boot died at
`no such table: main.holds` → engine :3021 down → `/api/engine/events` 503 →
every data-driven surface empty, every "link" dead. The page shell rendered; the
platform did not. **Fix:** index block moved after the full base schema
(`db.ts:907-922`), bootstrap-order comment pinned at the top of the file.

**RC2 — fresh-boot seed defeat (the "dead checkout" layer).** `db.ts` module
load idempotently lands the KE/NG/GH market anchors (5 events) BEFORE
`seedIfEmpty()` runs — so on a fresh DB the emptiness check (`events > 0`) saw
the anchors and SKIPPED the full seed: no `u_fan`/`u_admin`/`u_staff` RBAC cast,
no curated catalog → every authenticated fan call 401'd ("authentication
required"). Latent since the market-entries landing; only bites on a fresh DB —
exactly what the DB loss produced. **Fix:** `seedIfEmpty` now keys on `u_fan`,
a marker only `seed()` creates (`seed.ts:629-650`).

**RC3 — seed reset list missing the schema-v2.2 children.** With RC2 fixed,
`seed()` still failed: `DELETE FROM events` hit `SQLITE_CONSTRAINT_FOREIGNKEY`
because `promo_codes` (v2.2, holds a P2-S7 demo row) references events and was
never in the reset list — the whole boot seed rolled back. **Fix:** the v2.2
children (`group_share_rights, group_shares, promo_redemptions, promo_codes`)
now lead the reset, children-first (`seed.ts:550-557`).

**Result:** full catalog restored — **113 events**, RBAC cast live, verified:
golden path browser-verified end-to-end (event → tier → captcha gate →
server-authoritative hold → sandbox PSP approve → signed webhook → atomic
ledger commit → 2 passes issued → itemized receipt; screenshots
`golden-path-paid-2026-11-25.png`, `final-light-event-2026-11-25.png`).

**Drill battery re-filed (R7):** the DB loss emptied the drill vault; all 17
drills re-run through the live API — **17/17 PASS** (D1-D4, CD1, FD1, S6, S7,
S8, GA1, P2W1, P2R1, P2KE1, P2NG1, P2GH1, P2G1, P2C1), vault rows confirmed in
`drill_runs` 2026-11-25.

## Part 2 — the corporate theme, redesigned with real design work (multi-agent)

Three agents in parallel, per the founder's direction (Task IDs 2-a/2-b/2-c):

**2-a — token system (`globals.css`, light `:root` only; dark preserved
byte-for-byte).** The old light palette was warm-beige ("stale, not luxe" —
VLM audit) with gold-as-text failing contrast. New system, cool-slate axis,
every value contrast-checked (WCAG 2.1 relative-luminance script):
- Canvas pure white; surfaces white on cool gray bands (`#f6f7f9`-class);
  hairline `#cbd5e1` actually separates cards (old beige was 1.29:1).
- Ink ramp cool (17.9:1 → ghost 3.2:1 decorative-only), every text step AA.
- Gold discipline: gold-as-text is deep bronze `#8a6110` (5.5:1 AA); bright
  `#f6c453` reserved for CTA fills with near-black on-gold (11:1); eyebrow
  bronze 6.2:1; focus ring `#b8860b` clears WCAG 2.4.11.
- Status set AA on white: ok 5.5 · warn 5.8 · danger 6.6; fills tuned for ink.

**2-b — home + shell responsive repair and corporate discipline**
(`home-page.tsx`, `app-shell.tsx`). The founder's minimized-viewport bug, fixed
structurally: hero card text layering → flex flow (title/meta can never
overlap); edge-clipped chips/pills/carousels → overflow-x-auto + snap + fades;
footer stacks at 375px; new mobile hamburger nav (shadcn Sheet, 44px targets);
theme toggle 44px. Light discipline: prices ink + tabular-nums (never gold),
gold rationed to CTA/brand, status pills semantic (ok/warn/danger), marquee
corporate-quiet. Retail price formatter added (`fmtMinorRetail`,
`engine.ts:580-596`): "KSh 2,804" on cards, never "KSh 2803.55"; ceil so a card
never advertises below the true all-in; ledger-exact totals unchanged.

**2-c — component sweep** (all other components). ~99 gold-text-on-white
usages eliminated; ~378 hardcoded hex/rgba values retokenized; a real light-mode
bug fixed (promoter success card `#1E2A22` dark-on-dark → `th-ok/10`);
WhatsApp transcript + USSD screen dark-pinned via `.th-photo` for light-mode
legibility; dark scrollbar hacks → `.thin-scrollbar`.

**Coordinator residuals (this session):** overflow-aware carousel affordances
(arrows + fade only when the rail actually overflows — no fake controls on
short rails); hero event deduped from the weekend rail; single-card "Popular in"
sections hidden (>= 2 events); zero-count category chips and guide tiles hidden;
hero subcopy contrast bump; ribbon hard truncation → soft fade (VLM: "reads as
a rendering bug" → fixed); chip-row fade strengthened; feedback pill
translucent + compact.

## Verification (browser, R7 standard)

- `:81` gateway: home 200, zero page errors, zero console errors; no
  horizontal overflow at 375px (`scrollWidth == clientWidth`) or 1280px.
- Theme toggle: System/Light/Dark all functional; `.dark` class verified live;
  dark theme screenshots unchanged from the launch palette.
- Golden path paid (above); resale/channels/gate/promoter/console tabs render.
- `tsc --noEmit` clean; `bun run lint` clean.
- VLM design audit arc: pre-redesign 4-6/10 ("budget casino") → post-redesign
  7.5/10 → final **9/10 SHIP** (status strip fade confirmed clean; chip-row
  cue contrast logged as post-launch polish).

## Deployment status (honest)

`https://k1ew79u8pww1-d.space-z.ai/` still serves the platform's "Failed" 500
page as of this report. The repo-side deployability is verified: tracked tree
417 files / 38MB, .gitignore correct (engine data / remotes / upload ignored),
no untracked source. **Post-commit re-test (commit `d5d0bb4` + 90s settle):
still 500 "Failed" on every path.** The failure is in the platform deploy
layer (outside the sandbox) — the builder must be re-triggered or investigated
at the platform level. **Owner action required:** re-run the space-z deploy
for this sandbox against `d5d0bb4`. The in-sandbox preview path (Preview Panel
→ gateway :81 → app :3000 + engine :3021) is fully verified working; every
verification in this report ran through it.

## Standing directives honored

- Mobile apps: NOT started (founder directive — functionality + corporate
  interface first; this session was repair + theme, no app framework work).
- V6/P2-S6 decision window: still next in the lane, untouched by this session.
- Pull-forward rule in force throughout.
- Marquee updated in `app-shell.tsx` (this report is its evidence anchor).

## Evidence index (platform/ops/reports/assets/)

`ui-repair-home-2026-11-25.png` · `baseline-light-{home,mobile-375}-2026-11-25.png`
· `new-light-{home,mobile-375}-2026-11-25.png` ·
`final-light-{home,event,mobile-375,viewport}-2026-11-25.png` ·
`final-dark-home-2026-11-25.png` · `golden-path-paid-2026-11-25.png` ·
`ship-viewport-2026-11-25.png`
