# TWA store build runbook (V6/P2-S6 — the founder GO 2026-11-24)

> The build half is delivered and drill-verified (P2T1, see
> `ops/reports/twa-store-build-2026-11-24.md`). This runbook is how anyone
> rebuilds, verifies, and takes it to production. Everything below runs on
> the committed artifacts — nothing depends on session state except the
> disk-only caches and keys, which regenerate deterministically.

## 1. Rebuild + re-verify (sandbox, any session)

```bash
# the PWA icons are committed artifacts; regenerate ONLY if corrupted
# (deterministic: two runs produce identical bytes)
python3 platform/ops/twa/make-pwa-icons.py --check   # determinism proof vs git HEAD
python3 platform/ops/twa/make-pwa-icons.py           # fix in place (true PNGs, 512/192)

# the full packaging: toolchain (cached under engine data/) + deps (maven
# walk) + aapt2 link -> d8 -> zipalign -> apksigner -> assetlinks + facts
bun platform/ops/twa/build-twa.ts [--force]          # --force regenerates the rehearsal keystore

# the verification drill (self-heals: re-runs the build if artifacts are gone)
curl -s -X POST http://127.0.0.1:3021/api/ops/drills/P2T1/run \
  -H 'authorization: Bearer demo-admin'
```

Facts land in `mini-services/engine-core/data/twa-build/build-facts.json`
(fingerprint, apk sha256/bytes, deps, skipped artifacts — every number the
drill asserts). The APK is `data/twa-build/app-release.apk` (~0.6 MB).
Outputs are disk-only by design (gitignored: `public/.well-known/assetlinks.json`
regenerates per rehearsal key; the keystore + APK live under `data/`).

## 2. The production swaps (owner-side, zero call-site changes)

| What | Rehearsal (today) | Production (owner-side) |
|---|---|---|
| Origin | `http://localhost:3000` | `https://<the domain>` — one line in `TWA_CONFIG.origin`/`host` in `platform/ops/twa/build-twa.ts` (or the Bubblewrap twa-manifest equivalent) |
| Signing | rehearsal PKCS12 keystore (disk-only) | **Play App Signing** — the upload key registers with Play; the site-side assetlinks.json then carries the Play certificate fingerprint |
| Asset links | generated per rehearsal key | a TRACKED `public/.well-known/assetlinks.json` with the Play cert fingerprint |
| Artifact | APK (sideload/verify) | **AAB** via Bubblewrap/Gradle (below) |

## 3. The AAB assembly (owner-side machine, for the Play upload)

On any machine with JDK 17+ and network:

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://<the-domain>/manifest.webmanifest
# answer the prompts with the SAME config the committed script carries:
#   packageId com.tickethive.app · name TicketHive · launcher TicketHive
#   minSdk 19 · the true-PNG icons
bubblewrap keygen        # the UPLOAD key (this is the owner's real key — never in-tree)
bubblewrap build --target bundle   # -> app-release-bundle.aab
```

Upload the AAB in Play Console (internal testing track first). Play App
Signing then holds the app certificate — put ITS SHA-256 into the tracked
`public/.well-known/assetlinks.json` and deploy. (The sandbox APK remains the
verification artifact; the AAB is only assembled for the store.)

## 4. The on-device sideload rehearsal (owner-side, ~10 minutes)

1. Pull the APK from the sandbox (it is disk-only; re-run the build first to
   be current): `data/twa-build/app-release.apk`.
2. Install on any Android 5+ device with Chrome: `adb install -r app-release.apk`
   (or sideload the file directly).
3. Open **TicketHive** from the launcher → it should open the PWA in a Custom
   Tab. Fullscreen (no URL bar) requires Chrome to verify the asset-links
   pair against the origin — which the rehearsal origin (`localhost:3000`)
   only satisfies when the device can reach the sandbox; the honest rehearsal
   on-device is: the app opens, the origin loads, the icon/label render.
   Fullscreen-verified behavior lands with the production domain + Play key.
4. Expected posture: offline shell still works (the PWA service worker),
   back-navigation closes the app (TWA semantics).

## 5. Verification checklist (what must be true at any later point)

- `GET <origin>/.well-known/assetlinks.json` → 200, fingerprint == the APK
  signer SHA-256 (the drill asserts this pair EXACT).
- `GET <origin>/manifest.webmanifest` → 200, declared icon sizes == actual
  PNG dims (the JPEG-in-.png find must never regress — the drill asserts).
- Drill P2T1 green in the battery (`GET /api/ops/drills` shows the last run).
- APK < 30 MB (row 80) — currently 0.59 MB, met 51×.

## 6. Known boundaries (named, never silent)

- The 22 art-family `.png` files that are still JPEG bytes: the founder
  decision staged in `scripts/png-truth-fix.py` (see the lane report §2).
- `com.google.guava:listenablefuture:1.0` skipped in the dep walk (the empty
  placeholder; named in build-facts).
- No store upload without the Play Console landing — the memo's standing rule.
