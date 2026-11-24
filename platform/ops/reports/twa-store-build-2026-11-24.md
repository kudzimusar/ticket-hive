# TWA STORE BUILD — THE BUILD HALF DELIVERED (2026-11-24, the D-V6 GO executed same-session)

> **The GO:** the founder word (chat, 2026-11-24 — *"I approve proceeding with the
> plan. as usual. … Implement now."*) recorded in the decision log as **D-V6
> APPROVED** (see `ops/reports/founder-go-2026-11-24.md` for the same-session
> recording of D-V6 + D-AM01 + D-AM02). Per the 2026-11-24 decision memo
> (`ops/reports/v6-p2s6-decision-memo-2026-11-24.md`): PWA-first + a **TWA
> wrapper of the proven PWA** is the chosen store presence; the sandbox
> packages and verifies the wrapper, nothing ships to a store without the
> owner-side Play Console landing. This report is the build half's evidence.

## 1. What was built (Bubblewrap-class output, deterministic committed tooling)

**`platform/ops/twa/build-twa.ts`** — a committed, non-interactive, re-runnable
script that packages the LIVE PWA origin (`http://localhost:3000` in rehearsal)
as a real signed TWA APK:

- **Assembly chain:** `aapt2 compile/link → d8 → zip → zipalign → apksigner`
  (Android build-tools 34 + platform android-34, downloaded once from
  dl.google.com into `mini-services/engine-core/data/android-tools/` — disk-only,
  re-fetched on recycle).
- **The app:** package `com.tickethive.app` v1.0.0 (versionCode 1), the
  **`com.google.androidbrowserhelper.trusted.LauncherActivity`** (the exact
  class Bubblewrap's generated projects use), the **`asset_statements`**
  meta-data (app→web statement), the deep-link intent filter, minSdk 19 /
  targetSdk 34, launcher label **TicketHive**.
- **Dependency resolution:** the maven POM graph walked from
  `com.google.androidbrowserhelper:androidbrowserhelper:2.5.0` (androidx.browser
  1.4.0, androidx.core 1.1.0, lifecycle, versionedparcelable, interpolator,
  collection, annotation, concurrent-futures, arch-core) — **one version per
  group:artifact, highest wins** (Maven semantics; the raw walk surfaced core
  1.0.2 AND 1.1.0 — duplicates would have broken d8). One POM-declared artifact
  (`com.google.guava:listenablefuture:1.0`) is unresolvable from this sandbox
  (google-maven miss, Maven Central rate-limits the egress IP) — the classic
  empty guava placeholder; **SKIPPED, never silent**, named in
  `build-facts.json` (`deps_skipped_unresolved`).
- **Manual-merge semantics reproduced from Gradle:** the AAR's `<queries>`
  manifest block (Custom Tabs package visibility, Android 11+) is merged into
  the app manifest; colliding library strings are pruned app-wins
  (`string/app_name` — the androidbrowserhelper library default) — exactly what
  the Gradle manifest/resource mergers would do.
- **Signing:** the **rehearsal keystore** (PKCS12, RSA-2048, 25-year validity,
  generated once under `data/twa-build/`) — production swaps **Play App
  Signing** owner-side with zero call-site changes (the every-rail pattern).

**The artifact:** `data/twa-build/app-release.apk` — **0.59 MB** (593,887 bytes;
sha256 `c4e0ad56…e2a7c`), against floor **row 80's 30 MB budget: met 51×**
(the memo's 1–3 MB class). Signer SHA-256:
`1C:9F:1A:BD:2B:23:E6:88:45:9B:0F:FD:45:FA:BB:79:B0:AF:A0:36:97:DF:CE:EB:27:46:92:E7:94:82:F0:7D`.

**The Digital Asset Links PAIR (both sides, live):**
- Website side: `GET /.well-known/assetlinks.json` → **200** (served by the app)
  declaring `android_app com.tickethive.app` with the APK signer's SHA-256
  **EXACT**. The file is GENERATED per rehearsal key (gitignored) so the pair
  always matches — production lands a tracked file with the Play certificate.
- App side: the `asset_statements` string resource in the APK — verified
  present AND value-exact via `aapt2 dump strings` (String #39 carries the
  full statement JSON targeting `web http://localhost:3000`).

## 2. The honest find (surfaced by this lane's PWA qualification, fixed at the root)

**Every `.png` under `public/` was actually JPEG bytes** — the image-SDK
generators (`scripts/generate-brand-assets.ts` and the art generators) wrote
JPEG output directly to `.png` paths, and the two manifest-declared icons were
1024×1024 while `manifest.webmanifest` declares **512×512 (any)** and
**192×192 (maskable)**. Chrome's installability check — the substrate a TWA
wraps — matches declared sizes against decoded sizes, so the PWA posture was
broken at the root.

**Fixed for the two installability icons** by
`platform/ops/twa/make-pwa-icons.py` (deterministic: LANCZOS + PNG optimize;
**two-run determinism proven against the git-tracked source** — identical
bytes, sha256 `c50b4e2c…` for the 512 and `77c30843…` for the 192). The
manifest icons are now TRUE PNGs at the DECLARED sizes; the APK's launcher
icon is the true 512 PNG.

**The 22 remaining mislabeled art files** (brand suite + events art): named,
never silent — the format-only repo-wide transcode is STAGED as
`scripts/png-truth-fix.py` and rides a founder-visible decision (photographic
art re-encoded as PNG grows the tracked tree ~15–25 MB; alternatives: true
`.jpg` names + reference updates, or keep as-is — browsers decode by content).
The two manifest icons were non-negotiable because installability reads them.

## 3. Verification (drill P2T1 — registered, PASS 8/8)

`POST /api/ops/drills/P2T1/run` → **run_f6ea4b1093bc · PASS 8/8** (312 ms):

| # | Step | Result |
|---|---|---|
| 1 | Packaging present — SELF-HEAL (the committed script re-runs when disk-only artifacts are gone) | build present · 11 deps · 1 named-skip |
| 2 | PWA manifest at the origin (display standalone, 512-any, 192-maskable, theme colors) | PASS |
| 3 | Manifest icons are TRUE PNGs at DECLARED sizes (the honest find, fixed) + sw.js 200 | PASS |
| 4 | Asset links pair: served 200, relation/namespace/package/fingerprint == APK signer | PASS |
| 5 | APK: apksigner verify exit 0 (v1+v2) · file sha256+bytes == build facts | PASS |
| 6 | Badging: com.tickethive.app · TicketHive · LauncherActivity · minSdk 19 / targetSdk 34 · the in-APK asset_statements value carries the origin | PASS |
| 7 | Row 80: 0.59 MB < 30 MB (met 51×) | PASS |
| 8 | At rest: ledger invariants + three-way recon green (the build lane generated evidence, never drift) | PASS |

**Full battery post-change: 20/20 PASS** (D1 D2 D3 D4 CD1 FD1 S6 S7 S8 GA1
P2W1 P2R1 P2KE1 P2NG1 P2GH1 P2G1 P2C1 P2M1 P2V1 **P2T1** — every run id in the
drill vault; zero regression from the change).

**Browser-verified (agent-browser, in-session):** home renders with the
true-PNG icons; the Track A console shows **0 of 3 pending** decisions with
all three APPROVED + the founder note rendered (revision #1, append-only);
the S3 step line carries the delivered note live from `GET /api/runway`;
ticker entries A1/A2/V6S render; zero page errors, zero console errors;
375 px zero horizontal overflow (screenshots: `assets/twa-home-icons-2026-11-24.png`
· `assets/twa-console-runway-decisions-2026-11-24.png` ·
`assets/twa-ticker-v6s-2026-11-24.png` · `assets/twa-mobile-375-2026-11-24.png` —
agent-browser captures of this app, in-session, R5 provenance).

## 4. Boundaries, honestly named (the every-rail pattern)

- **Origin:** rehearsal wraps `http://localhost:3000`; production swaps the
  domain (owner-side, with `TICKETHIVE_PUBLIC_ORIGIN`) — one config line.
- **Signing:** rehearsal keystore on disk (untracked, like the wallet
  rehearsal keys); production signs with Play App Signing.
- **Artifact:** the APK is the rehearsal/verification depth (sideload). The
  **AAB** for the Play upload assembles from the same config via
  Bubblewrap/Gradle on the owner-side machine — the runbook
  (`ops/runbooks/twa-store-runbook.md`) names the exact command.
- **Nothing ships to a store without the owner-side Google Play Console
  landing** ($25, one form) — the memo's standing rule, unchanged.
- **On-device behavior** (the Custom Tab opening fullscreen, Chrome verifying
  the asset-links pair on a real device) is the owner-side sideload rehearsal
  named in the runbook — the sandbox cannot prove device behavior and does
  not claim it.

## 5. Registries updated in the same commit

- Ticker **V6S** (cleared, proof-linked) + W30 tail + A1/A2 approved stamps.
- `gates.json`: **V6S** gate entry (cleared) + the updated/_comment lines.
- `phase0-runway.md` (the build-half line) · `phase2-runway.md` (P2-S6 +
  row 80 + the sprint record) · `runway.ts` S3 note (live via GET /api/runway).
- Drill catalog: **P2T1** (cadence: packaging; self-healing) + the
  `/api/ops/drills/:id/run` 404 message fixed to point at the live catalog.
- `.gitignore`: the generated assetlinks.json rule (with rationale).

*Filed under R7: the plan is the floor, the proof is the record. The store
upload itself remains owner-side by design — the founder's Play Console
landing is the one real-world step left in the V6 lane.*
