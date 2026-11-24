# Wallet passes web-first — server-generated .pkpass + Save-to-Google-Wallet links (floor row 30)

**PHASE** | Phase 2 — P2-S6 window open (V6 decision memo filed 2026-11-24) | **CLEARED** | **NEXT:** the wallet landings ride the window: the TWA store shell + production issuer accounts wait on the founder's D-V6 GO (owner-side); build-side remaining in the lane: none unblocked (amendments 01/02 + V6 store build are founder-pending) — the monthly gate review (armed, fires Dec 1 09:00 JST) carries the standing verification

**Stage:** the row 30 landing named by the V6 memo §3 (2026-11-24, filed same day) — *"server-generated 'Save to Google Wallet' + Safari `.pkpass` links distribute without any store app — no native client required for either."* Delivered at drill depth per the standing directive (the plan is the minimum, the Ticketmaster benchmark is the bar).
**Status:** CLEARED — drill `P2V1` PASS 7/7 (battery 19/19 post-change) · browser-verified end to end (claim landing + My passes + the signed .pkpass delivered through the same-origin proxy) · lint clean.
**Governing:** Venture Blueprint view 13 (rotating pass codes — the pass IS the credential) · capability catalog floor row 30 (wallet passes) · V6/P2-S6 decision memo §3 · Rules R5 (provenance on the brand binaries) + R7 (proof) · the plan-floor skill (§2 pre-flight: view named, floor checked, no generalization).

---

## 1. What was built (from live engine data, never caller-supplied)

### 1a. The engine surface — `mini-services/engine-core/src/wallet.ts` (schema v2.8)

- **`GET /api/passes/:id/wallet/apple`** — a REAL `.pkpass`: `pass.json` + `manifest.json` (SHA1 per file, Apple's exact contract) + a **detached PKCS#7/CMS signature over the manifest** (openssl `smime -binary -sign … -outform DER` — Apple's invocation shape; the openssl detached semantics were proven live before coding: verify requires `-content manifest.json`, tamper rejected) + the four brand images. Served `application/vnd.apple.pkpass` with an attachment filename.
- **`GET /api/passes/:id/wallet/google`** — the documented **ES256-signed `savetowallet` JWT** (iss / aud "google" / iat / inline `eventTicketClasses[0]` + `eventTicketObjects[0]`), URL form `https://pay.google.com/gp/v/save/<jwt>`; the object carries the event/organizer/dateTime, venue+address, seats {section,row,seat} parsed from the seat label, the live QR, a `validityTimeIntervals` end matching the pkpass expiry, text modules and the live-pass link. **Class reviewStatus `UNDER_REVIEW`** — the honest un-reviewed-issuer posture.
- **The Apple pass-update web service** (`/api/wallet/v1/…` — the real contract): device registration (row in `wallet_registrations`, schema v2.8) · changed-serials query · latest-pass regeneration · unregister — authed per-right by the `ApplePass <token>` header (deterministic HMAC of the engine issuer key, stable across regenerations).
- **The honesty posture (view 13):** the QR is the LIVE rotating code at generation; the pass **expires with the 10-minute offline validity** (minutes, not months — the same fail-closed posture as the cached web pass); non-ACTIVE rights are refused with named 409s; a listed-for-resale right generates a pass that CARRIES the fail-closed marketplace note.
- **Rehearsal boundary (named, the every-rail pattern):** self-signed CA + EC P-256 pair generated on first use under `data/wallet-rehearsal/`; production swaps in the Apple Pass Type ID cert + WWDR intermediate and the Google issuer service account with no call-site changes. Push-driven rotation needs those owner accounts; until they land, passes honestly EXPIRE rather than pretend to rotate.

### 1b. The brand images (R5 provenance, reproducible)

`platform/ops/wallet/make-brand-pngs.ts` — a committed, dependency-free generator (hand-rolled PNG encoder: IHDR/IDAT/IEND + CRC32, zlib level 9) drawing the launch-palette marks (ink #221a12, gold #f6c453): the "T" monogram icon (29/58px, cut corners) + the T-and-five-bars logo (160/50, 320/100, transparent). **Determinism proven: two runs, identical SHA1s** (icon `0f5a6c95…`, logo `26853e31…`); the audit regenerate-and-compare is the check.

### 1c. The fan surface (web-first, no store in the path)

- **My passes** (Step 3's disabled placeholder → live): an ACTIVE pass card's "Add to wallet" opens a themed dialog — "Add to Apple Wallet" (the .pkpass download through the same-origin engine proxy) + "Save to Google Wallet" (the ES256 link, fetched fresh per open, time-scoped to the offline validity), platform-detected ordering, the rotating-code expiry stated in the copy, and the honest sandbox-rehearsal note (rehearsal keys; live saves activate with the founder's V6 GO + issuer accounts).
- **The `/?claim=` landing wallet cards** — the same affordance per card (row 30 rides the row-32 bridge: claim on web/PWA → Add to wallet).
- **In-pass hardening (the honest find, §3b):** the same-origin engine proxy **corrupted binary responses** — `res.text()` UTF-8-decoded the .pkpass into replacement bytes (a broken zip delivered to fans). Fixed at the root: binary content types ride an untouched `ArrayBuffer`, and `content-disposition` forwards (the attachment filename). The drill had proven engine-side; the browser E2E caught the delivery path — exactly the layer separation R7 exists for.

## 2. Verification (R7)

| Check | Result |
|---|---|
| Drill **P2V1** (wallet passes at sprint depth) | **PASS 7/7** — final `run_091ed678816e` (56ms); battery-final rerun `run_091ed678816e` |
| Drill steps proven | the .pkpass: 7 entries · manifest SHA1 EXACT per file · **detached CMS signature VERIFIES (openssl)** · QR == live derivation · seat label exact · expiry ≤ 10 min — the Google link: ES256 verifies against the public key · aud/typ/iss · parsed seats · validity interval · class UNDER_REVIEW — the web service: register 200 · wrong token 401 · latest-pass regenerates with the CURRENT code + later expiry · changed-serials · unregister (next device call 401s) — honesty: revoked → both generators 409 `PASS_NOT_ACTIVE`; listed-for-resale note in BOTH formats — **the .pkpass QR scans ADMITTED at a real gate lane** — at-rest: invariants + capacity + seat conservation + recon green |
| **Full battery post-change** | **19/19 PASS** (D1 D2 D3 D4 CD1 FD1 S6 S7 S8 GA1 P2W1 P2R1 P2KE1 P2NG1 P2GH1 P2G1 P2C1 P2M1 P2V1 — run ids in the vault; clean engine restart + reseed first) |
| Browser E2E — claim landing | WhatsApp conversation over the SIGNED webhook (deep link → tiers → qty → in-chat captcha → EcoCash PAY) → claim code `EGTHDA5R` → `/?claim=` → phone-bound claim (wrong-number refusal is the security) → claimed wallet cards → **Add to wallet → dialog: Apple anchor + Google button ENABLED (the ES256 link fetched through the proxy)** — screenshot `assets/wallet-dialog-claim-2026-11-24.png` |
| Browser E2E — My passes | every ACTIVE pass card carries the affordance; dialog opens; Apple href `/api/engine/passes/<id>/wallet/apple` — screenshots `assets/wallet-dialog-mypasses-2026-11-24.png` · `assets/wallet-dialog-mobile-375-2026-11-24.png` |
| Clearance ticker (browser) | the new **W30** entry renders with the live posture (`"Wallet passes web-first" · "battery 19/19"` read back from the served page) — screenshot `assets/wallet-ticker-2026-11-24.png` |
| **The .pkpass through the Next proxy** (post-fix) | 200 · `application/vnd.apple.pkpass` · `content-disposition` forwarded · 7-entry zip · **signature VERIFIES · manifest SHA1 all EXACT** (verified on the proxied bytes) |
| 375px | `scrollWidth == clientWidth == 375`, zero overflow (dialog + page) |
| Console / page errors | zero across the visit (dev-tools info only) |
| Lint | clean (`bun run lint`, zero findings) |
| Registry sync | drill catalog + `DrillId` + runner dispatch + runbook committed in-tree |

## 3. Honest finds (the record)

- **First drill fire was FAIL** (`run_6857889d60e1`, 2 steps): mechanics all green — the two fails were **assertion calibration**: (1) after unregister, the device-level GET correctly 401s (the device no longer holds any pass — correct Apple semantics, the drill had expected `[]`); (2) `seated_tiers >= 5` was P2M1's during-its-own-fixture count — a fresh reset carries 3. Both fixed to assert the CORRECT contract; the FAIL run stays in the vault (the P2M1 pattern).
- **The proxy binary corruption** (§1c) — found live by the browser E2E, fixed at the root with a regression-proof verification path (the proxied bytes now verify end to end). This was the class of defect the 2026-11-23 ui-deployment-hardening pass existed for — caught before any fan ever downloaded a pass.
- **A 40-second TDZ regression** in the proxy fix itself (`headers` shadowing) — caught by the very next curl, fixed immediately; noted because honest history includes the embarrassing minute.

## 4. Residuals (named)

- **Production issuance is the owner-side landing:** the Apple Pass Type ID certificate + WWDR intermediate, the Google Wallet issuer/service account, and APNs/object-update pushes. The rehearsal material and the honest `UNDER_REVIEW` class state exactly that boundary; no call site changes when they land.
- **The TWA store shell remains the founder's D-V6 GO** (memo §3) + the Play Console landing — this landing needed neither, per the memo's own words.
- **The web-service GET registrations auth is per-device-any-pass** (the token must match a registered right of that device) — the practical rehearsal reading of Apple's per-pass-token contract on a device-level call; noted for counsel-scale review, not a security regression (the token is KMS-derived and per-right).
- Pushes do not fire in the sandbox (no APNs) — the pull path (latest-pass) is drill-proven; the pushes ride the owner accounts.

## 5. Registries updated in the same commit

`platform/ops/phase2-runway.md` (row 30 → DELIVERED with drill + report links; checklist row; sprint record note) · clearance ticker (`src/components/ops/track-a-console.tsx`: new **W30** entry with proof link; the V6W entry's stale "affordance states the pending posture" sentence updated to the live posture) · drill catalog/`DrillId`/dispatch (P2V1) · `mini-services/engine-core/src/wallet.ts` + routes + `db.ts` (schema v2.8 `wallet_registrations`) · `src/components/fan/wallet-dialog.tsx` + `passes-view.tsx` + `claim-landing.tsx` · the same-origin proxy binary pass-through fix · `platform/ops/runbooks/wallet-passes-runbook.md` · `platform/ops/wallet/make-brand-pngs.ts` + the four committed brand PNGs (provenance: programmatic, reproducible). `gates.json` unchanged — no gate status moved (P2 lane; G7 evidence deepens, the gate stands).

*Filed under R7. Floor row 30 is delivered: the wallet pass is a real, signed, live-data credential — not a stub, and not a store-dependent promise.*
