# THE V6 / P2-S6 DECISION MEMO — the mobile-app framework window (Rule R7: alternatives weighed, one chosen, dated)

> **Date:** 2026-11-24 · **Window opened by:** the founder's lane word
> (*"rows 23 + 54, then the V6/P2-S6 decision window. The pull-forward
> rule stays in force."*) · **Governing sources:** Venture Blueprint view
> 24 (DECISION posture) · R4 (channel order) · floor rows 80 (Android
> <30MB) + 30 (wallet passes) · resource pack §7/§9 (V6, store accounts)
> · the Phase 2 runway (P2-S6 entry criteria).
> **Rule R7:** every input below carries its artifact; the alternative
> NOT chosen is argued, not dismissed.

## 1. The decision inputs (derived from the live vault, not opinions)

| Input | Fact | Source |
|---|---|---|
| Where the volume actually is | **626,028 tickets/yr annualized (52,169 sold in the trailing 30d)** — every ticket through web/PWA + box office + WhatsApp/USSD; **zero app-store dependence ever delayed a launch** | `runrate-550k-2026-11-22.md` + `results/ga-month-replay-2026-11-22.json` |
| Gate reality | **51,678 scans** — the offline-first browser surface (PWA scanner + rotating codes, 10-min offline validity) carried every admission at 8 lighthouses + the GA month | the rig (scans) + 8 field reports |
| Channel saturation (R4 order: web → box office → conversational → native) | Web/PWA ✓ (GA month) · box office ✓ (POS + offline sync, S8/FD1) · conversational ✓ (WhatsApp/USSD, P2W1) · **native = LAST, and the first three are all live but months from saturation** — the five-market map went live 2026-11-24 | P2-S1/P2-S3/4/5 reports |
| The size budget (row 80) | **Android <30MB.** TWA shell of the existing PWA: ~1–3MB (an order of magnitude under budget). React Native/Expo: 25–60MB typical. Flutter: 15–25MB. Kotlin: budget-safe but a full second codebase | row 80 disposition + public packaging facts |
| Wallet-pass demand (row 30) | The PWA rotating-code pass IS the live credential (52k+ rights, chain-counted, resale-transferrable). Native wallet passes have a **web-first path too**: server-generated "Save to Google Wallet" links + `.pkpass` via Safari distribute without any store app | row 30 disposition + view 13 |
| The Africa-first fact | WhatsApp/USSD penetration >> Play Store engagement in the operating markets — the conversational channels reach fans the store never would; an app adds a install step the market skips | the P2-S1 landing + the channel metrics |
| Owner-side dependency | **Google Play Console** (one-time $25) is the only account the chosen path needs; Apple Developer ($99/yr) is NOT needed for the chosen path (iOS keeps the installed-PWA posture) | resource pack §9 (V6 row) |

## 2. The alternatives, weighed

### A. PWA-first confirmed + TWA (Trusted Web Activity) wrapper — **CHOSEN**
Package the *already drill-proven PWA* as the Play Store app
(Bubblewrap-class tooling: a signed APK/AAB wrapping the live origin).
- **Size:** ~1–3MB shell — row 80 met by an order of magnitude.
- **Zero code fork:** the app IS the surface the 17/17 battery + 8
  lighthouses + GA month already proved — no second implementation of the
  order machine, the rotating-code pass, the offline-tolerant gate or the
  rails to maintain, re-drill and re-audit.
- **R4 honored:** the store presence is a *distribution* of channel #1,
  not a premature channel #4 — the one order state machine stays the truth.
- **Risks (named):** a TWA requires Digital Asset Links (site-side
  verification) and gives web-view fidelity (no native widgets);
  mitigations — the asset-links file is one deploy artifact; the PWA's
  offline posture (S6/S7, service-worker + 10-min validity) already
  exceeds what a cache-first native shell would add.
- **Owner-side:** the Play Console landing (one form, $25) is the only
  real-world step; the sandbox can rehearse the packaging end-to-end
  without it.

### B. React Native / Expo native rebuild — not chosen
A second codebase (25–60MB class) reimplementing the pass crypto,
offline gate, order flows and rails adapters — weeks of work, a second
drill surface, and a standing second-opinion risk against Rule R3's
one-ledger discipline. R4 says native LAST; nothing in the metrics
demands it. **Deferred until the TWA's store metrics show unambiguous
native-only demand** (e.g., wallet-pass redemption gaps, push-conversion
shortfalls the PWA cannot close).

### C. Kotlin/Jetpack Compose native — not chosen
Maximum platform fidelity at maximum cost: a full second client against
the same engine APIs. Row 80's budget is met, but every drill in the
battery would need a native twin before a single seat could be trusted to
it. The market fact (store engagement vs WhatsApp) argues the opposite
direction of spend.

### D. Flutter — not chosen
One codebase for two stores, 15–25MB — but it is still a full
re-implementation with a Dart runtime bridging to the same HTTP engine;
the iOS side (where Flutter's advantage lies) is precisely the market
where the installed-PWA posture already serves, and the Apple Developer
account remains unlanded owner-side regardless.

### E. Defer entirely (stay web/PWA-only) — not chosen as the final word
Honest reading of today's metrics would justify pure deferral — but the
TWA wrapper converts *already-proven* surface into store presence at
near-zero engineering cost, removes "installability" from the marketing
friction list in the new markets, and gives V6 its first REAL data
(store impressions/installs) instead of projections. Deferral keeps that
data permanently unborn.

## 3. THE DECISION

**V6 is decided: PWA-first stands; the Play Store presence ships as a TWA
wrapper of the proven PWA. Native rebuilds (B/C/D) are DEFERRED with a
named re-entry test: revisit at any monthly gate review where (a) wallet-
pass redemption shows a native-only gap, (b) push/notification conversion
measurably underperforms the market, or (c) the TWA's own store metrics
show install-to-purchase friction the web cannot close.**

**The build half of P2-S6 (the app-store build) now waits on:** (1) the
founder's GO on this memo's choice, and (2) the owner-side Google Play
Console landing (resource pack §9) — the sandbox can package and verify
the wrapper before both, but nothing ships to a store without them. The
V6 VERIFY gate itself stays **PENDING owner-side** with this memo filed
as its build-side evidence (the store account is the owner's written
confirmation; the choice is now recorded here).

**Row 30's wallet-pass landing** rides the same window: server-generated
"Save to Google Wallet" + Safari `.pkpass` links are the next named
landing once the TWA ships — no native client required for either.

*Weighed, chosen, dated. The pull-forward rule stays in force: the
packaging rehearsal can run in the sandbox the moment the founder says
the word — the store accounts are the only real-world gate.*
