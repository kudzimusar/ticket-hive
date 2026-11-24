# Back-of-house surface separation — staff gate + stakeholder dashboard

**Status:** CLEARED · 2026-11-25 · browser-verified
**Trigger:** founder report 2026-11-24 21:50/21:52 (screenshots in `upload/`) — "Are all the
features I am seeing in the menu for the general public? … Where is the dashboard to
manage the rest of the stakeholders?"
**Mapping (R7):** master plan **view 14 S1** (auth + RBAC roles fan/promoter/staff/admin,
matrix test) · venture blueprint **views 27–31** capability catalogs (Catalog IV view 30 =
enterprise/B2B surfaces) · **amendments 01+02** (partner API program, corporate client
administration) · teardown matrix rows 1 vs 4–6 (fan journey vs enterprise surfaces).

---

## 1. The defect, stated honestly

Before this change, the app exposed **every stakeholder console in the public tab bar**:
Discover · My passes · Channels · Resale · Gate ops · Promoter · Clients · APIs ·
Track A console — nine destinations, one public menu, no authentication anywhere in the
UI path. The engine's RBAC matrix existed and was enforced server-side (view 14 S1,
route guards in `engine-core/src/auth.ts`), but the browser carried seeded demo bearer
tokens in the client bundle (`ROLE_TOKENS` in `src/lib/engine.ts`), so any visitor opened
the admin Track A console with full metrics rendered.

Against the founder's own benchmark (screenshot 21:52 — Ticketmaster's public menu:
CONCERTS · SPORTS · ARTS, THEATER & COMEDY · FAMILY · CITIES · Hotels · Sell · Gift
Cards), that is wrong twice over:

1. **Fan menu pollution** — TM's consumer menu carries categories and fan actions only;
   no back-of-house tool ever appears in it.
2. **Unauthenticated stakeholder surfaces** — TM's corporate tooling (TM1, Host,
   Archtics-class consoles) lives behind staff sign-in. Ours was welded into the public
   nav.

## 2. The correction (what shipped)

**Pre-flight:** named views above; no scope change, no new capability invented —
this is a re-organization of existing blueprint-specified surfaces, so no founder
sign-off was required for scope (the surfaces themselves were already approved /
amendment-tracked; their placement was the defect).

| Change | File | What it does |
|---|---|---|
| `GET /api/auth/whoami` | `mini-services/engine-core/src/index.ts` | Token validation endpoint: 401 on missing/invalid, returns `{id,email,name,role}` otherwise. Reveals only the caller's own identity — no platform data. Public by design (same class as TM's session-check). |
| Staff gate + stakeholder dashboard | `src/components/staff/staff-gate.tsx` (new) | `StaffSignIn` (engine-validated, fan tokens refused with an explicit message) + `BackOfHouseHome` (role-scoped live-metrics dashboard: platform pulse, corporate AR, channels, gate ops/on-call, API program, runway; promoter sees their own events). Session persisted in `localStorage`, entry always explicit. |
| Surface separation in the shell | `src/components/app-shell.tsx` | Public nav = **Discover · My passes · Resale** (fan-only, TM benchmark). All stakeholder consoles moved behind the gate. `/?staff=1` deep link + quiet footer "Staff sign-in" (the real-company pattern). Workspace chrome: role badge, exit-to-fan, sign-out, role-scoped tabs. Fan feedback widget hidden in the workspace. Public footer no longer links stakeholder consoles. |
| Root param pass-through | `src/app/page.tsx` | `?staff=1` SSR → AppShell handoff (gate cleans the URL; refresh lands on the fan site). |

**Role scoping (mirrors engine `REQUIRED_ROLE`):**
- `admin` → Overview · Gate ops · Promoter · Clients · APIs · Channels · Track A console
- `staff` → Overview · Gate ops · Promoter · Clients · APIs · Channels
- `promoter` → Overview · Promoter
- `fan` → refused at the gate ("fans use the public site")

**Workspace interactions:** deep links (`?event=`, `?claim=`, `?group=`) outrank the
staff entry; opening an event from the promoter console exits to the public event page
(stakeholder tools link out to the fan surface, the TM Host pattern).

## 3. Verification (browser, agent-browser, 2026-11-25)

| Check | Result |
|---|---|
| Public desktop nav = 3 fan tabs, zero console destinations | PASS |
| Public mobile sheet (375px) = Discover · My passes · Resale + quiet "Staff sign-in" | PASS (screenshot `assets/public-mobile-nav-375-2026-11-25.png`) |
| Footer: fan links + Staff sign-in; no console links in public footer | PASS |
| Fan token `demo-fan` at the gate | REFUSED with explicit message (PASS) |
| Invalid/missing token | 401 surfaced as "Invalid access token" (PASS) |
| Admin sign-in → workspace | PASS — 7 role-scoped tabs |
| Admin overview dashboard live data | PASS — 49 orders paid & issued · 2 active holds · AR: 4 accounts, $22,468.92 invoiced, $21,761.30 outstanding, 1 overdue · channels 1/1 WA/USSD · on-call T. Ndlovu · runway Horizon 0 / 4-4 steps (screenshots `assets/boh-admin-overview-2026-11-25.png`, `assets/boh-staff-signin-2026-11-25.png`) |
| Promoter sign-in → nav scope | PASS — Overview + Promoter only (screenshot `assets/boh-promoter-workspace-2026-11-25.png`) |
| Clients console opens from dashboard | PASS (`assets/boh-clients-console-2026-11-25.png`) |
| Promoter console opens from dashboard | PASS |
| Sign out → returns to public fan site | PASS |
| Fan golden path unaffected (SSR event page `/?event=african-stars-tour-harare`) | PASS (`assets/public-event-page-2026-11-25.png`) |
| Page errors / console errors / dev.log | 0 / 0 / 0 |
| Lint | clean |

## 4. Known gaps carried forward (honest ledger)

1. **Demo tokens still in the client bundle** — the consoles' internal `engineFetch`
   calls keep their seeded role tokens; the gate now controls the *surface*, but
   per-console session-token plumbing (every console reading the signed-in session) is
   the next hardening step. Until then this is a demo-build posture, not production
   auth. Production replaces tokens with issued credentials + SSO (the sign-in card
   says so on its face).
2. **Public nav parity vs TM** — TM's menu carries category browsing (Concerts/Sports/
   Arts/Family/Cities), Hotels and Gift Cards as top-level destinations. Our Discover
   surface owns categories/filters; adding menu-level category destinations and
   gift-card support is a Catalog I/II row question for the founder, not silently
   invented here (R7 no-generalization).
3. **Native mobile** — no work started, per R4 (web/PWA → offline box office →
   conversational → native). The prior conversation's drift toward "native next" was
   wrong and is retracted in the founder reply.

## 5. Registries updated in the same change

- `src/components/ops/track-a-console.tsx` — CLEARANCES entry `SEP` (this report).
- `platform/ops/gate-review/gates.json` — `updated` note appended.
- `platform/ops/phase0-runway.md` — engineering-lane line added.

**Verdict: CLEARED** — surface separation delivered, browser-verified, evidence filed.
