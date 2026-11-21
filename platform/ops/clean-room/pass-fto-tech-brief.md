# Pass design — FTO technical brief (rotating admission codes)

**Status:** STAGED FOR FTO ANALYSIS · prepared 2026-11-21 · Build side → Counsel
**Feeds:** G1 deliverable 3 — **Pass FTO memo** (closes W5–6, Jan 4–17, 2027)
**Design views:** blueprint view 13 (rotating pass codes) · view 29 (credentials
to gate — the "patent FTO" row) · views 26/34 (release gates)
**Purpose:** everything counsel needs for the FTO memo without reading Rust.
Every claim below is traceable to source in `platform/pass/src/`.

---

## 1. What we built (the construction, exactly)

Each paid ticket allocates one **admission right** with a per-holder 32-byte
random seed (`issuance.rs` — `holder_seed`, generated at issuance, stored only
issuer-side and on the holder's client). The fan's pass displays a
**10-character Crockford-base32 code** derived as:

```
code = first10( base32( first8bytes(
    HMAC-SHA256( holder_seed, big_endian( unix_seconds / 30 ) ) ) ) )
```

(`rotation.rs` — `display_code()`; window index = time / 30s.)

- **Rotation:** a new code every **30 seconds** (view 13 spec: 30–60s).
- **Scanner verification:** recomputes the code for the current window with
  **±N window tolerance** (default ±1 = ±30s) — `verify_code()`. No network
  call needed to verify.
- **Offline validity:** a cached pass proves admission for **10 minutes**
  (`OFFLINE_VALIDITY_SECS = 600`), then requires refresh — minutes, not
  months.
- **Fan display:** the current code is rendered as a QR image **plus** the
  alphanumeric code as text (web/PWA pass view, `passes-view.tsx`) — the QR
  is an encoding of the 10-char code, nothing more.
- **Revocation:** fail-closed — time-bounded signed revocation snapshots
  (HMAC-SHA256 over the canonical, sorted list of revoked right-ids,
  `revocation.rs`), cached in hardened scanners; a stale snapshot is
  fail-closed, not fail-open. Revocation latency is a measured release-gate
  metric.
- **Manifests:** signed admission manifests (`manifest.rs`) bind
  right-ids ↔ event ↔ issuer; issuer keys live in KMS/HSM, never in the repo.

**Test coverage** (in-file, executed in CI): determinism within a window,
rotation across the 30s boundary, tolerance acceptance, staleness rejection
beyond tolerance, offline validity measured in minutes.

## 2. Why this area needs the FTO memo

Short-lived rotating entry credentials for event admission are a known
patent-thicket area among incumbent ticketing companies (rotating-barcode
mobile tickets). Our design is an **original clean-room design-around**
(the `pass/` crate header records this posture): written from view 13's own
algorithm description, standard cryptographic primitives only, no reference
to any proprietary implementation, and third-party product marks are never
referenced in product surfaces.

## 3. FTO distinctions to chart against incumbent claims

Counsel to map our construction against the relevant claim sets. The factual
differences our design presents:

| Dimension | Our construction | Notes for claim-charting |
|---|---|---|
| Credential math | HMAC-SHA256 over a time-window counter | Standard primitive composition, analogous lineage to HOTP (RFC 4226) / TOTP (RFC 6238) — decades of prior art in authentication generally |
| What rotates | A 10-char Crockford-base32 string; rendered as a static-per-window QR **encoding the code** | Not an animated/refreshing barcode sequence; the QR is a container, the secret is the HMAC-derived code |
| Seed scope | Per-holder (per admission right), issuer-generated | vs. per-ticket visual assets |
| Offline window | 10 minutes, explicit, enforced | "minutes, not months" is a design invariant (view 13) |
| Revocation | Signed hash-chained snapshots, fail-closed | Revocation architecture is our own (view 29) |
| Verification | Local recomputation, ±1 window tolerance, no network | Scanner-side statelessness |
| Fallback | WCAG 2.1 AA paper/assisted admission path (view 29) | Contingency if claim space requires avoidance — the fallback is already a designed, drilled surface (gate-ops runbook) |

## 4. Contingency (if FTO comes back RED)

The WCAG 2.1 AA paper/assisted fallback (view 29; gate-ops runbook
"paper/assisted fallback for fans without smartphones") is the designed
avoidance path: admission can operate without rotating codes at the cost of
the anti-screenshot property. Decision on any redesign is founder + counsel;
build side holds S1 Pass hardening until the memo lands (views 26/34 release
gates).

## 5. Source map (for the memo's technical appendix)

| File | What it contains |
|---|---|
| `platform/pass/src/rotation.rs` | The construction: window index, display_code, verify_code, offline validity; unit tests |
| `platform/pass/src/issuance.rs` | Admission rights, per-holder seed generation, right statuses |
| `platform/pass/src/revocation.rs` | Signed revocation snapshots, fail-closed verify |
| `platform/pass/src/manifest.rs` | Signed admission manifests |
| `src/components/fan/passes-view.tsx` | Fan-facing pass: QR encoding of the current code + text, rotation countdown, offline expiry notice |
| `platform/ops/runbooks/gate-ops-runbook.md` | Scanner airplane-mode drill, duplicate adjudication, paper fallback |

**Deliverable:** counsel's written memo filed as
`platform/ops/clean-room/fto-memo-<date>.md` — it gates S1 Pass hardening
and appears on the clearance ticker (G1) when filed.
