# V6 web-first claim lane — paste-tolerant entry + the /?claim wallet landing (Step 3 of 4)

**PHASE** | Horizon 0 — staging freeze · Phase 0 opens Tue 1 Dec 2026 (8 days out on the engine clock at filing) | **STEP 3 of 4 — CLEARED** | **NEXT:** Step 4 — the W4 artifact machinery (one-click baseline generation wired to the Runway panel), then the lane is clear into Phase 0

**Stage:** Step 3 of the 4-step runway (filed 2026-11-24 JST / 2026-11-23 UTC engine clock)
**Status:** CLEARED — browser-verified end to end + full drill battery 17/17 rerun green post-change
**Governing:** the V6/P2-S6 decision memo (PWA-first + TWA chosen, 2026-11-24) · floor row 30
(wallet passes — the WEB-FIRST credential) · floor row 32 (claim codes — the low-data bridge) ·
view 13 (rotating pass codes) · view 32 (conversational channels). The TWA store build remains
the founder's **D-V6 GO** + the owner-side Play Console landing — this step is the web-first
half: everything a fan needs with zero store in the path.

---

## 1. What was built

**The shared paste-tolerance core (`src/lib/claim-code.ts` + `ClaimCodeField`):**
- `normalizeClaimCode` (uppercase, A-Z0-9 only, ≤20) and `normalizeClaimPhone` (leading +,
  digits) — typing normalizes live in both the fan landing and the Channels claim widget.
- `extractClaimCode` — four ordered rules for what fans actually paste: a forwarded claim
  link (`?claim=…`), the labeled delivery phrase ("Claim code: XXX" across WhatsApp's
  colon/newline), the corporate `THVCORP…` shape, or the direct short paste ("53f7-9hkq").
  A paste with no code-shaped token is refused honestly ("paste just the code") instead of
  filling the field with message garbage.
- The shared field shows an aria-live hint of what happened to the paste. The old console
  input was also silently capped at 12 chars — too short for the 15-char corporate codes;
  fixed by the shared field.

**The fan wallet landing (`src/components/fan/claim-landing.tsx`, at `/?claim=<code>`):**
- `/?claim=<code>` now opens a branded, mobile-first wallet surface (the Golden Comb brand
  band, "WALLET PASS · WEB-FIRST" chip) instead of dropping a fan onto the ops console.
- Enter → redeem → wallet: code field (prefilled from the link), the ordering phone, the
  wrong-number refusal stated as the security, then the passes as LIVE rotating wallet
  cards (QR + 30s rotation countdown + refresh), the event block (venue · city · date),
  and the honest channel line ("ordered on WhatsApp · $26.78 all-in · ord_…").
- Error paths with recovery copy per engine refusal: WRONG_NUMBER 403, ALREADY_CLAIMED 409
  (with an in-banner "View in My passes"), NOT_FOUND 404 (names both code shapes),
  NOT_CLAIMABLE 409. CTAs are 48px; a "Where's my code?" disclosure explains all three
  delivery shapes.

**The Channels console (ops side, same bridge):**
- The claim widget uses the same paste-tolerant field + phone normalization, and gains
  **"Open the fan claim landing — /?claim=code"** — the founder's demo bridge from a minted
  code straight to what a fan sees.
- **Engine delivery copy updated** (no more "Channels → Claim" fan instructions — fans
  don't know our tabs): WhatsApp/USSD/SMS now say "open the TicketHive app or website →
  Claim"; `TICKETHIVE_PUBLIC_ORIGIN` (env, unset in the sandbox) composes a real tappable
  `/?claim=` link into the pass_delivery template the moment the public domain lands
  owner-side. No invented domains (R7).

**Drill-proven at the engine layer (P2W1 extended):** the drill now re-claims the WhatsApp
code as a **mangled paste** (lowercase, dash-split, space-padded — exactly what a fan copies
back) and asserts the receipt echoes the normalized code. Catalog description updated.

**Honest adjacent updates:** the My-passes "Add to wallet" affordance now states the real V6
posture (Google Wallet / .pkpass links ship with the TWA build — GO pending) instead of the
pre-memo "ships with native apps" note; the Runway panel flips S3 → done / S4 → next, and
the D-V6 decision card's "test first" hint now walks the founder through this live surface.

## 2. What this changes

- **UI:** a fan tapping a claim link from WhatsApp / the USSD SMS / a corporate delivery
  gets a branded wallet experience; the ops console keeps the driver view plus the new
  bridge into the fan view. No other tab changed.
- **Functionality:** paste tolerance is real on both surfaces and drill-proven at the
  engine; corporate THVCORP codes redeem on the same landing (the old input could not even
  hold them); production claim links compose from one env var.
- **Usability:** the #1 real-world failure mode of code entry (paste the whole message)
  becomes the happy path; every refusal tells the fan how to recover; the demo path from
  the console is one click.

## 3. Verification (browser + drill battery, R7)

| Check | Result |
|---|---|
| Lint | clean (one dev-server catch in-pass: `Browse` icon not in this lucide build → 500 → fixed to `Search`, re-verified) |
| Engine | cold restart via `ensure-engine.sh restart` (required pre-drill); health OK; no schema change |
| **P2W1 drill** | **PASS 10/10 · run_66fdf54a3907** — incl. the new step: wrong-number 403 ×2, mangled paste `'53f7…'`-style normalized + claimed (receipt echoes normalized code), right-number binds, gate ADMITS, invariants + recon green |
| **Full battery** | **17/17 PASS post-change** — D1 run_dc2139526fa5 · D2 run_4990d86a4f96 · D3 run_56365bffef5a · D4 run_2b9785424238 · CD1 run_7f71e6b64ef9 · FD1 run_dd52357b58c6 · S6 run_586fe0b09b96 · S7 run_85fbf72339c2 · S8 run_dba0fd1840f5 · GA1 run_ea98e0510d19 · P2W1 run_66fdf54a3907 · P2R1 run_ff3602a39b92 · P2KE1 run_27503aa1e752 · P2NG1 run_e60dd44bde12 · P2GH1 run_d90cc9134113 · P2G1 run_394ff2f77d48 · P2C1 run_dddf81655ebc |
| WhatsApp order (real UI) | hi → event 1 → tier 1 → qty 2 → captcha 8 → paynow → PAY → **PAID, delivery carries the new copy** ("Open the TicketHive app or website → Claim…") + claim code 53F79HKQ |
| Console paste (whole message) | field snaps to `53F79HKQ` + hint "Code found in the pasted message" |
| Console paste (corporate SMS shape) | extracts `53F79HKQ` from the "Claim code 53F79HKQ — open the…" SMS copy |
| Fan landing (via new bridge button) | opens `/?claim=53F79HKQ` in a new tab; branded landing, code prefilled, URL cleaned to `/` |
| Landing mangled paste | `"  53f7-9hkq "` → `53F79HKQ`; whole-message paste → extraction hint |
| Wrong number | `+263 700 999 999` → 403 banner "That number didn't order these tickets" (phone spacing normalized) |
| Right number | success — 2 rotating wallet cards (QR `MCAYSQMHW9`/`QV3JT9G1ZM`, countdown ticking), event block, "ordered on WhatsApp · $26.78 all-in · ord_358819d297922dda" |
| My-passes handoff | "View in My passes" → both passes ACTIVE with the same live codes |
| Re-claim consumed code | 409 "This code was already claimed" + in-banner My-passes button |
| Unknown code | 404 "We don't know that code" with both code shapes named |
| 375px | scrollWidth == clientWidth == 375 (zero overflow); screenshot filed |
| Track A | runway S3 **DONE** (evidence-linked) · V6W clearance entry renders with proof button · D-V6 test hint walks the live surface |
| Defect found & fixed in-pass | a header-nav click under the landing changed the tab invisibly (nav looked dead) → nav now closes the landing (`goTab`/`selectTab`); re-verified |
| Console/page errors | zero across every phase |

## 4. Honest residuals

- **No public domain yet (owner-side):** `TICKETHIVE_PUBLIC_ORIGIN` is unset, so sandbox
  messages carry the code-only copy (complete without it) and the corporate `claim_url`
  stays relative. When the domain decision lands, one env var turns on tappable links in
  the delivery templates.
- **The TWA store build** (the other half of V6) still waits on the founder's D-V6 GO +
  the owner-side Play Console landing ($25, resource pack §9) — unchanged by design.
- **"Add to wallet" stays disabled** with the honest posture tooltip — Google Wallet /
  .pkpass links ship WITH the TWA build; nothing fake is shipped ahead of it.
- The landing's rotating cards are the live credential, but the full offline-validity
  card, resale and history live in My passes — stated on the landing, not duplicated.
- The E2E order (ord_358819d297922dda, 2 East Stand) stays in the sandbox ledger — it is a
  real conversational order through the real machine (the demo book grows through real
  paths by convention; unlike the founder-owned decision log, orders are platform data).

## 5. Evidence

- Screenshots: `assets/v6-claim-landing-enter-2026-11-24.png` (desktop, prefilled),
  `assets/v6-claim-landing-success-2026-11-24.png` (the claimed wallet cards),
  `assets/v6-claim-landing-mobile-375-2026-11-24.png` (375px),
  `assets/v6-channels-widget-paste-2026-11-24.png` (console paste extraction + bridge),
  `assets/v6-claim-tracka-runway-2026-11-24.png` (Track A: S3 done + V6W clearance).
- Registries updated in the same commit: `phase0-runway.md` (Horizon 0 checkbox),
  `gates.json` (updated line), engine `runway.ts` (S3 done · S4 next · D-V6 test/detail),
  clearance ticker (`V6W`), drill catalog (P2W1 description). No engine schema change.

*Step 3 of 4 — filed under R7. Next: Step 4, the W4 artifact machinery — one-click
baseline generation wired to the Runway panel (first real run: the Dec 22–28 lock).*
