# Runbook — wallet passes, web-first (floor row 30, engine schema v2.8)

> **Scope:** server-generated Apple Wallet `.pkpass` packages + Google Wallet
> "Save to Wallet" links — the V6 decision memo §3 web-first landing
> (2026-11-24: *"server-generated 'Save to Google Wallet' + Safari `.pkpass`
> links distribute without any store app — no native client required for
> either"*). The TWA store shell remains the founder's D-V6 GO; this landing
> needs no store and no native client.
> **Drill:** `P2V1` (drill catalog; POST /api/ops/drills/P2V1/run).
> **Design doc:** `platform/ops/reports/wallet-passes-web-first-2026-11-24.md`.

## 1. The model (one paragraph)

Both generators are pure transforms of LIVE engine tables: right → tier →
zone → event (+ the current resale listing state). The QR message is the
LIVE rotating code at generation time (view 13 — the pass IS the credential),
and the pass **expires with the 10-minute offline validity**: a wallet
snapshot proves admission for minutes, not months, exactly like the cached
web pass. Production adds push-driven rotation (owner-side APNs/issuer
accounts); the Apple web-service endpoints here are the same contract those
pushes drive. Fail-closed everywhere: non-ACTIVE rights refuse with named
409s; a listed-for-resale pass carries the fail-closed note in its body.

## 2. The Apple `.pkpass` — GET `/api/passes/:id/wallet/apple`

- **Package (real):** `pass.json` + `manifest.json` (SHA1 per file, Apple's
  contract) + `signature` (detached PKCS#7/CMS over the manifest, openssl
  `smime -binary -sign … -outform DER`) + `icon.png`/`icon@2x.png`/
  `logo.png`/`logo@2x.png` (the reproducible brand marks —
  `platform/ops/wallet/make-brand-pngs.ts`, regenerate-and-compare).
- **pass.json carries:** serialNumber = right id · the live code as the QR
  (`barcodes[0].message` + altText) · event/venue/city/starts/tier/SEAT
  (row 8 parity)/holder from live tables · `expirationDate` = generation +
  600s · `webServiceURL` + a deterministic per-right `authenticationToken`
  (HMAC of the engine issuer key) · launch palette colors.
- **Response:** `application/vnd.apple.pkpass`, attachment
  `tickethive-<short>.pkpass`.

## 3. The Google link — GET `/api/passes/:id/wallet/google`

- ES256-signed JWT (`iss` = issuer id · `aud: "google"` · `typ:
  "savetowallet"`) carrying an INLINE `eventTicketClasses[0]` +
  `eventTicketObjects[0]`: event/organizer/dateTime, venue+address,
  seats {section,row,seat} parsed from the seat label, the live QR code,
  a `validityTimeIntervals` end matching the pkpass expiry, text modules
  (tier/seat/live-code/resale note), a live-pass link.
- Returns `{ url: "https://pay.google.com/gp/v/save/<jwt>", expires_at,
  rehearsal: true }`.
- **Class reviewStatus is `UNDER_REVIEW`** — the honest un-reviewed-issuer
  posture; production approval is the owner-side issuer account.

## 4. The Apple pass-update web service (`/api/wallet/v1/…`)

The real Wallet contract, authed by the `ApplePass <token>` header:

- `POST /devices/:dev/registrations/:passType/:serial` — register (row in
  `wallet_registrations`, schema v2.8); wrong token 401.
- `GET /devices/:dev/registrations/:passType?passesCurrent=<serials>` —
  which registered serials need a re-pull (with rotating codes, every
  registered serial of an ACTIVE right is honestly "changed").
- `GET /passes/:passType/:serial` — the LATEST .pkpass, regenerated with
  the current code (the pull path a push would drive).
- `DELETE /devices/:dev/registrations/:passType/:serial` — unregister.

## 5. Rehearsal boundary (named)

Signing material is generated locally on first use and persisted under
`data/wallet-rehearsal/`: a self-signed CA (for the pkpass CMS signature)
and an EC P-256 pair (for the Google JWT) — the same pattern every rail
follows (Paynow/M-Pesa/Flutterwave sandbox-first; production keys are
owner landings). Production swaps in: the Apple Pass Type ID certificate +
WWDR intermediate, and the Google Wallet issuer service account — no call
site changes. `ISSUER_KEY` stays KMS/HSM in production (view 13). Pushes
(APNs / Google object updates) need those owner accounts; until they land,
the passes honestly EXPIRE rather than pretend to rotate.

## 6. The honesty checks (what the drill asserts)

1. Manifest SHA1 EXACT per file; detached signature VERIFIES (openssl).
2. QR message == the live derivation at generation; seat label exact.
3. `expirationDate` within the offline validity window — never months.
4. Google JWT signature verifies; `aud/typ/iss` correct; class UNDER_REVIEW.
5. REVOKED right → both generators 409 `PASS_NOT_ACTIVE`.
6. Listed-for-resale right → pass carries the fail-closed note (both
   formats) — the web-card parity.
7. The `.pkpass` QR scans **ADMITTED** at a real gate lane.
8. Invariants + capacity + seat conservation + three-way recon green.
