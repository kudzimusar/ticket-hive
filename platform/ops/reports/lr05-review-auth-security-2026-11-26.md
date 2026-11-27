# LR05 independent review — auth & session security (Task 5-a)

**Reviewer:** fresh subagent, no prior-implementation exposure · 2026-11-26
**Target:** a0105a7 (sole disclosed delta: db.ts env overrides)

---

## 1. Scope & method

**Target verification (independent).** `git diff a0105a7 -- mini-services/ src/ platform/` reports exactly one changed product file — `mini-services/engine-core/src/db.ts` (+11/−3: `ENGINE_DB_PATH` / `ENGINE_PORT` overrides, defaults byte-identical to the old `data/engine.db` / `3021`). All other product files in the tree equal `a0105a7`. The governance branch, `main`, and the review target all point at `a0105a7d9cb`; the working tree adds only untracked test files. Independence rules were honored: no prior-agent evidence files (`.lr03-*`, the independent-battery report, the LR03 post-review addendum) were read.

**Read (fresh, full-file where relevant):** engine `src/auth.ts`, `src/seed.ts` (seed cast + `seedIfEmpty`), `src/portal.ts`, `src/accounts.ts`, `src/clients.ts` (portal-code admin routes), `src/index.ts` (route wall, `normalizePath`, portal/clients/auth route skins, boot sequence), `src/db.ts` (schema: `users`, `sessions`, `portal_sessions`, pragmas); Next.js `src/lib/fan-auth.ts`, `src/lib/engine.ts`, `src/components/staff/staff-gate.tsx`, `src/components/clients/portal-view.tsx`, `src/components/app-shell.tsx`, `src/app/api/engine/[...path]/route.ts`, `src/components/ui/chart.tsx` + a full-tree walk for XSS sinks. A repo-wide grep mapped the demo-token footprint.

**Tested (my own batteries, my own runs):** four new files in `mini-services/engine-core/tests/` (`s01-`…`s04-`), driven through the real HTTP route wall on isolated fixtures (`/tmp/tht-s01..04.db`, port 3022; a second engine process on port 3023 sharing the same SQLite file for the multi-instance questions; live rig on 3021 / `data/` untouched). Each file run individually with `bun test tests/<file>.test.ts`; results below are the actual, captured outputs. Tests labeled `PROBE` / `FINDING` assert the **secure** expectation — their failure, with the actual status in the assertion message, is the defect evidence. Unmarked tests assert invariants that genuinely hold.

**Totals: 63 tests — 47 pass, 16 fail. Every failure is a documented defect or gap, not a flaky harness.** (The one timing-dependent probe — the cross-process race — reproduced across runs as characterized in S02.)

---

## 2. Findings by concern

### S01 — Static demo credentials

**Verdict: `DEFECT-FIX-REQUIRED`**

**The directive's direct question — is there ANY environment guard that disables the static demo tokens?**

**No. There is no guard of any kind — not `NODE_ENV`, not a production flag, not a feature flag. The static tokens authenticate in every environment, including a publicly exposed one.** The proof is `auth.ts:33-36`, which runs before the session lookup and unconditionally:

```ts
const row = db
  .query("SELECT id, email, name, role FROM users WHERE token = ?")
  .get(token) as (AuthUser & { role: Role }) | null;
if (row) return row;
```

The only `process.env` reads anywhere in the engine are `ENGINE_DB_PATH`/`ENGINE_PORT` (db.ts:16-17), `TICKETHIVE_PUBLIC_ORIGIN` (channels.ts:72), and wallet issuer vars (wallet.ts:57-62) — none gate authentication. The tokens are seeded unconditionally at boot (`seedIfEmpty()` at index.ts:2894 → `seed()`; the cast at seed.ts:637-654 includes `demo-fan`, `demo-promoter`, `demo-staff`, `demo-admin`, a second admin `demo-drill`, and 64 `demo-loi-NN` promoters, all stored **plaintext** in `users.token` — db.ts:50 `token TEXT UNIQUE NOT NULL`). My static test asserts `NODE_ENV=absent` across auth.ts / seed.ts / index.ts / accounts.ts / portal.ts, and my HTTP probes confirm the tokens resolve privileged identities in the running engine (all returned 200).

| # | Severity | Finding | Evidence |
|---|----------|---------|----------|
| S01-1 | **CRITICAL** | Privileged static credentials (`demo-admin`, `demo-staff`, `demo-promoter`, `demo-drill`, 64× `demo-loi-*`) authenticate with no environment guard; they are also **irrevocable** (no session row to revoke — logout 200 then still 200) and rotate only via full reseed. Production exploitability: total — the tokens ship in the **deployed Next.js client bundle** (`src/lib/engine.ts:26-31` `ROLE_TOKENS`), on a one-click public sign-in card (`src/components/staff/staff-gate.tsx:111-115` `DEMO_ACCOUNTS`), in the public API catalog (`src/components/apis/developer/catalog.ts`), and across 15+ ops/runbook/loadtest files. Any visitor to a publicly deployed site can extract full admin from the served JS. | Probes 1-6, 11 (all `actual=200`); static bundle test |
| S01-2 | **HIGH** | The publicly-known static string reaches the **destructive** admin op: `POST /api/admin/reseed` with `demo-admin` is admitted by the RBAC wall and enters `seed()`'s wipe transaction (it 500s only on an unrelated FK defect — see S01-4 — proving the request executed inside the destructive handler). | Probe "reseed" (`actual=500`, error thrown at seed.ts:634, i.e. inside the handler) |
| S01-3 | **MEDIUM** (independent finding, beyond the directive) | `GET /api/gate/scans` is **unauthenticated**: `normalizePath` (index.ts:2830-2831) prefix-shadows `"/api/gate/scans".startsWith("/api/gate/scan")` → guardKey `GET /api/gate/scan`, which has **no** `REQUIRED_ROLE` entry (auth.ts has `GET /api/gate/scans: staff` — a key normalizePath never produces), so `checkRole` returns ok for anonymous, and the handler (index.ts:930-933) has no in-handler check. Anonymous callers receive the last 50 gate scans (right_id, lane, steward_id, result, classification, event_id). Order-sensitivity audit of the remaining `REQUIRED_ROLE` keys found no other shadow (e.g. `/api/promoter/allocations` is matched before `/api/promoter`). | FINDING test `actual=200` + code reading |
| S01-4 | **LOW** | Availability defect found incidentally: `POST /api/admin/reseed` 500s (`SQLITE_CONSTRAINT_FOREIGNKEY`, seed.ts:634) on any DB that has exercised corporate pass claims — the reset list (seed.ts:593-633) omits `pass_claims`, which references `admission_rights`. Admin reseed is broken after normal corporate usage. | Probe run output (uncaught error trace) |
| S01-5 | **INFO** | Mitigating control that does hold: the demo cast has `password_hash` NULL and cannot password-login (401, generic message, no enumeration) — accounts.ts:165-168. RBAC rank floor also holds (fan 403 on genuinely guarded staff/admin routes; registered fans 403 on `/api/promoter/events`). | Passing tests 3, 9, 16 |

**Recommendation (S01):** gate the static-token path and the seeded cast behind an explicit, default-off flag (e.g. `ENGINE_DEMO_TOKENS=1` required, or `NODE_ENV !== "production"` + opt-in), refuse static tokens when the flag is unset, seed the cast only when enabled, and strip `ROLE_TOKENS` / `DEMO_ACCOUNTS` from the production client bundle. Patch in §4.

---

### S02 — Portal code concurrency

**Verdict: `DEFECT-FIX-REQUIRED`** (scope-qualified: single-process atomic and proven; **cross-instance consumption is NOT atomic** — reproduced empirically)

| # | Severity | Finding | Evidence |
|---|----------|---------|----------|
| S02-1 | **HIGH** (for any multi-instance deployment; not reachable in the current single-process deployment) | One-time code consumption is a **read-then-unconditional-UPDATE**: `SELECT * FROM clients WHERE portal_code_hash = ?` (portal.ts:251) … then `db.run("UPDATE clients SET portal_code_hash = NULL WHERE id = ?", [client.id])` (portal.ts:271) — **no transaction, no conditional match on the hash, no changes-count check, and no DB constraint** (portal_sessions' UNIQUE is on `token_hash` only). Within one Bun process this is safe **only by accident of the runtime**: the handler is fully synchronous (no await between SELECT and UPDATE on the single JS thread), so concurrent requests serialize — my 16-way single-instance race yields exactly one 200/one row every time. Across two processes sharing the SQLite file the window is real: spawning a second engine (port 3023, same DB) and racing 4+4 simultaneous starts per round, **the same one-time code issued TWO sessions (`wins=2, rows=2`) in 3 of 9 executions** (e.g. `r6:wins=2,rows=2`), and **2 of 9 executions produced 500-class cross-process write errors** (no `busy_timeout` pragma is set — db.ts:27-37 — so a contended UPDATE surfaces as SQLITE_BUSY rather than retrying). 5 of 9 executions stayed clean: intermittent, but a genuine double-issue of one-time credentials, plus write-contention failures, under the "multiple instances share the SQLite file" deployment shape. | Multi-instance PROBE (received round-summaries quoted above); mechanism-classification test (source assertions all hold) |
| S02-2 | **MEDIUM** | Limiter poisoning: every losing retry of an already-consumed code records an IP failure (portal.ts:255-257 — the generic invalid path calls `recordCodeFailure`), so a 16-request burst of the **correct** code trips the shared-IP limiter and a *new, never-before-tried* valid code from that IP is then 429'd. A corporate NAT / shared egress IP can be locked out of portal sign-in by one burst. | FINDING test (`actual=429` for a fresh valid code) |
| S02-3 | **INFO** | Invariants that hold and are proven: exact replay 401 after consumption; 16-way single-instance race → exactly one session, hash nulled, no 5xx; codes stored only as sha256; winner's session is a 32-byte bearer stored only as sha256; expired code refused **without** consuming the hash (evidence preserved); admin-revoked code refused; suspended client 403 without consumption; wrong codes never consume the real one; the 429 path never consumes; two clients' codes race without cross-talk. | 11 passing tests |

**Recommendation (S02):** make consumption a single **conditional** UPDATE and branch on the change count (this is also what makes multi-instance safe), e.g. `UPDATE clients SET portal_code_hash = NULL WHERE id = ? AND portal_code_hash = ?` + `changes !== 1 → generic 401`; add `PRAGMA busy_timeout` if multi-instance SQLite is a supported shape, or declare single-instance-only in the ops runbook. Consider not counting "code already consumed" responses toward the IP failure limiter (or counting them separately). Patch in §4.

---

### S03 — Portal rate limiting

**Verdict: `DEFECT-FIX-REQUIRED`**

| # | Severity | Finding | Evidence |
|---|----------|---------|----------|
| S03-1 | **HIGH** | **Spoof bypass — the limiter keys on client-supplied headers with zero trusted-proxy machinery.** `clientIp()` (portal.ts:67-71) returns `X-Forwarded-For`'s first value verbatim, else `X-Real-IP`, else `"local"` — no allowlist, no connection-IP fallback. An attacker rotating a forged `X-Forwarded-For` (or `X-Real-IP`) mints a fresh bucket per request: 30 rotating wrong-code attempts → **zero 429s, all 401** — unlimited brute-force surface on the 9-char portal code (and the same shape undermines the fan-login limiter: 30 rotating IPs → 0 429s). The identical blind-trust resolver exists in engine accounts.ts:50-54 and in the Next.js `/api/engine` proxy (`route.ts:52-56`), which also rate-gates `/api/engine/auth/*` per spoofable IP. Trusted-proxy posture, honestly classified: **header trust, no proxy trust model at all** — the limiter is decorative against any attacker who sets one header. | Spoof PROBEs (`limited=0` both), login spoof PROBE (`limited=0`), static posture test (blind-trust shape + no trusted-proxy machinery in all three files) |
| S03-2 | **MEDIUM** | **No distributed enforcement and no persistence:** the limiter is an in-memory `Map` per process (portal.ts:65 `codeFailures`, accounts.ts:48 `authFailures`, route.ts:36 `authHits`). Empirically: IP limited to 429 on engine A (same DB) → engine B answers 401 from its own empty bucket; a restart clears all windows. Multi-instance or restart-recycling deployments get per-bucket, per-process limits only. | Distributed PROBE (`actual=401` on B while A returns 429) |
| S03-3 | **LOW** | Fail-open flood reset: `if (codeFailures.size > 5000) codeFailures.clear()` (portal.ts:79, same shape accounts.ts:66, route.ts:44) — an attacker spraying >5000 distinct (spoofed) IPs clears the **whole** map, resetting everyone's windows. Not executed (would need 5001 requests) — verified by source assertion. | Static test (string asserted present) |
| S03-4 | **INFO** | What genuinely works (proven): 5 wrong codes → 6th is 429 with integer `Retry-After` (1..60s) and `PORTAL_RATE_LIMITED`; while limited even the **correct** code is refused 429 (fail-closed, hash unconsumed); buckets are per-IP (a different IP unaffected); 4 failures + success clears the bucket; wrong-code 401s are byte-identical (no client/code enumeration); the fan-login limiter trips at 5/min per email+IP. Brute-force math note: the code space is 31^9 ≈ 2.6×10¹³ with 90-day expiry, so the spoof does not by itself break the code — it removes the rate ceiling that makes online guessing uneconomical, and it fully unbounds login-password guessing (argon2id verify per attempt remains the cost floor). | 9 passing tests |

**Recommendation (S03):** define a trusted-proxy allowlist (or use the socket peer IP when no trusted proxy is configured — Bun exposes `server.requestIP(req)`), validate `X-Forwarded-For` chains only from allowlisted proxies, and persist/share limiter state (SQLite table or Redis) if more than one instance or restart durability is in scope. Replace the full-map clear with an evict-oldest sweep. Patch in §4.

---

### S04 — Session security

**Verdict: `RISK-ACCEPTED-DOCUMENTED`** (engine-side session machinery is sound and fully proven; the accepted risks are the localStorage bearer posture and the BOH staff-session gaps — one of which, the no-expiry staff session, deserves a fix)

| # | Severity | Finding | Evidence |
|---|----------|---------|----------|
| S04-1 | **INFO** (positive) | Engine-side session security holds across every negative test: malformed/oversized bearers → 401; logout revokes server-side; direct DB revocation (`revoked_at`) kills the token; expiry (`expires_at` past, `revoked_at` NULL) enforced server-side at the wall (auth.ts:41 `s.expires_at > now()` AND `revoked_at IS NULL`); `sessions`/`portal_sessions` store **only sha256(token)** (raw bearer unrecoverable from a DB leak); tokens are 32-byte random bearers with 30-day TTL (accounts.ts:92-102, portal.ts:272-278); two logins give independent sessions with precise per-session revocation; portal sign-out and portal expiry are enforced; a suspended client's portal session 403s on every route (in-handler per request, portal.ts:217-219). Cross-surface token confusion is blocked **both directions**: portal token → staff/admin routes 403 / whoami 401 (portal tokens never resolve as a user — index.ts:2419-2422); fan session and staff static token on portal routes → 401; fan session on staff/admin routes → 403. | 14 passing engine-side tests |
| S04-2 | **MEDIUM** | **BOH staff session (`th_boh_session`, localStorage) has no expiry field and is never revalidated on load** — `loadStaffSession` (staff-gate.tsx:62-78) only shape-checks the JSON; no `expires_at`, no server check on restore (unlike the fan session, fan-auth.ts:43-46, and the portal session, portal-view.tsx:204, which both decay client-side). A staff/BOH credential persisted in localStorage is accepted by the shell until the user manually signs out. Engine-side per-call validation bounds the damage for *session* tokens, but the only staff-class tokens that exist today are the irrevocable static demo tokens (S01), so today's BOH credential is effectively forever-valid. Production impact on the current build: tied to S01; for the documented "issued credentials + SSO" production design (staff-gate.tsx:242-243) this must carry expiry + revalidation. | BOH static PROBE (`expiryCheck=false revalidation=false`) |
| S04-3 | **MEDIUM** (documented design, accepted) | All three session surfaces (fan `th_fan_session`, BOH `th_boh_session`, per-client `th_client_portal_<id>`) store raw bearers in **localStorage** with no HttpOnly-cookie machinery anywhere in the tree — any XSS exfiltrates a 30-day (or, for BOH/static, indefinite) credential. This is explicitly documented in the source (fan-auth.ts:4-12 "The raw token NEVER goes anywhere but: localStorage + the Authorization header"; staff-gate.tsx:29-31 states the demo-token caveat "stated honestly, not hidden"). CSRF is structurally N/A (pure bearer headers, no ambient cookie auth — verified: the only `document.cookie` usage in the tree is the shadcn sidebar UI-state cookie, sidebar.tsx:86). | Storage-posture static test; production-design PROBE (`httpOnlyCookieMachinery=false csrfMachinery=false`) |
| S04-4 | **LOW** (documented design, accepted) | XSS surface is currently minimal but the blast radius would be high: exactly **one** `dangerouslySetInnerHTML` in the entire Next.js tree — the shadcn chart `<style>` block (chart.tsx:82-99), whose `__html` interpolates `--color-<key>: <color>` from developer-supplied `ChartConfig` constants, not user input. No `javascript:` URLs, no `eval`/`new Function`, no token-in-URL patterns anywhere; everything else renders through React escaping. Residual risk: a future chart config fed from user data would inject CSS. | XSS inventory static test (file walk, all assertions) |
| S04-5 | **INFO** | The `/api/engine` same-origin proxy forwards `Authorization` verbatim (route.ts:62 `FORWARD_HEADERS`), so bearer transport survives the proxy hop; tokens never ride query strings. | Proxy static test |

**Recommendation (S04):** add `expires_at` to `StaffSession`, expire it in `loadStaffSession`, and revalidate via `whoami` on workspace mount; for the production design, move BOH credentials to short-lived tokens (or HttpOnly cookies) with server-side revocation — the engine already supports everything needed (hashed storage, revocation, expiry). Keep localStorage fan/portal bearers only as an accepted, documented Phase-0 posture.

---

## 3. Negative-test inventory

All runs: `cd mini-services/engine-core && bun test tests/<file>.test.ts` (isolated fixture per file, port 3022; live rig untouched). "FAIL (defect)" = the test asserts the secure expectation and the actual behavior violated it — the failure **is** the finding's evidence; the actual status is embedded in each test's assertion message.

### `tests/s01-demo-credentials.test.ts` — 18 tests (9 pass / 9 fail)

| Test | Result |
|---|---|
| s01: an unknown bearer token is rejected at whoami (401) | PASS |
| s01: no bearer at an admin route is refused by the RBAC wall (403) | PASS |
| s01: fan-class static token is refused at a genuinely guarded staff route (403 at /api/gate/revocations) | PASS |
| s01 PROBE: privileged seeded static token demo-admin must NOT authenticate at an admin route (expect 401) — S01 core | **FAIL (defect — actual 200)** |
| s01 PROBE: demo-admin must NOT resolve an identity at whoami (expect 401) | **FAIL (defect — actual 200)** |
| s01 PROBE: demo-staff must NOT authenticate at a staff route (expect 401) | **FAIL (defect — actual 200)** |
| s01 PROBE: demo-promoter must NOT authenticate at a promoter route (expect 401) | **FAIL (defect — actual 200)** |
| s01 PROBE: the second seeded admin (demo-drill) must NOT authenticate at an admin route (expect 401) | **FAIL (defect — actual 200)** |
| s01 PROBE: the 64-token LOI promoter cohort must NOT authenticate at a promoter route (expect 401) | **FAIL (defect — actual 200)** |
| s01: seeded demo cast cannot password-login (password_hash NULL → generic 401, no enumeration) | PASS |
| s01: seeded tokens are stored PLAINTEXT in users.token (asymmetric with hashed sessions) — inventory fact | PASS |
| s01: NO environment guard exists on the static-token path (source-level proof: no NODE_ENV gate in engine) | PASS |
| s01: the privileged static tokens also ship in the Next.js client bundle (ROLE_TOKENS + one-click DEMO_ACCOUNTS) — inventory fact | PASS |
| s01: a static demo token cannot be revoked — logout reports success but revokes nothing (irrevocable credential) | **FAIL (defect — still 200 after logout)** |
| s01 FINDING (independent): GET /api/gate/scans is unauthenticated (normalizePath prefix shadow; expect 401/403) | **FAIL (defect — actual 200, rows returned)** |
| s01: a registered FAN session is refused at the promoter write route (403 — the wall holds for /api/promoter/events) | PASS |
| s01 PROBE: a publicly-known static string must NOT trigger the destructive admin reseed (expect 401) — fixture only | **FAIL (defect — actual 500 thrown from INSIDE the destructive handler: the wall admitted it)** |
| s01: sha256 of a static token is NOT its stored form (confirms static ≠ session storage paths) | PASS |

### `tests/s02-portal-code-concurrency.test.ts` — 13 tests (12 pass / 1 fail)

| Test | Result |
|---|---|
| s02: one-time code — first session start succeeds, exact replay of the code is 401 | PASS |
| s02: the code is stored ONLY as sha256 (raw code never persisted) — storage invariant | PASS |
| s02: single-instance concurrency — 16 simultaneous starts with ONE code → exactly one 200, one session row, hash consumed, no 5xx | PASS |
| s02 FINDING: the race's losing retries poison the shared-IP limiter — a NEW valid code from that IP is 429'd (availability quirk) | **FAIL (defect — actual 429)** |
| s02: the winner's portal session token is a 32-byte bearer stored only as sha256(token_hash) | PASS |
| s02 PROBE (multi-instance): two engine processes sharing one SQLite file race the same code — every round must issue exactly one session | PASS in the final consolidated run; **reproduced the defect in 3 of 9 executions** (`wins=2, rows=2` — one code, two sessions, two distinct tokens) and cross-process 500s in 2 of 9 (intermittent window; see S02-1) |
| s02: expired code is refused (401) and NOT consumed — the hash survives as evidence | PASS |
| s02: admin-revoked code is refused (401) on session start | PASS |
| s02: suspended client (status PROSPECT) cannot start a session (403) and the code is NOT consumed | PASS |
| s02: wrong-code attempts do NOT consume the real code (state unchanged, then real code still works) | PASS |
| s02: while rate-limited (429) the code is NOT consumed (fail-closed without destruction) | PASS |
| s02: two clients' codes race in parallel without cross-talk (distinct IPs; each yields exactly one session) | PASS |
| s02: consumption mechanism classification (source-level) — read-then-unconditional-UPDATE, no transaction, no conditional guard, no DB constraint | PASS (mechanism confirmed as stated) |

### `tests/s03-portal-rate-limiting.test.ts` — 13 tests (9 pass / 4 fail)

| Test | Result |
|---|---|
| s03: brute force — 5 wrong codes then the 6th attempt is 429 with a positive Retry-After and PORTAL_RATE_LIMITED | PASS |
| s03: while limited, even the CORRECT code is refused 429 (fail-closed, no code consumption, no enumeration) | PASS |
| s03: the limiter bucket is per-IP — a different source IP is untouched | PASS |
| s03: 4 failures then the 5th (correct) attempt succeeds — the limiter clears on success | PASS |
| s03: wrong-code 401 responses are generic (identical body for unknown and known-client codes — no enumeration) | PASS |
| s03 PROBE (spoof): a forged X-Forwarded-For must NOT mint a fresh limiter bucket (30 rotating IPs, expect ≥1 429) | **FAIL (defect — limited=0, all 401: bypass proven)** |
| s03 PROBE (spoof): X-Real-IP is equally spoofable when X-Forwarded-For is absent | **FAIL (defect — limited=0)** |
| s03 PROBE (distributed): limiter state must be shared across instances sharing the DB (B must 429 an IP limited on A) | **FAIL (defect — B answers 401: per-process in-memory state)** |
| s03: fan-login limiter — 5 failed logins then the 6th is 429 (engine-side, per email+IP) | PASS |
| s03 PROBE: fan-login limiter is equally X-Forwarded-For-spoofable (30 rotating IPs) | **FAIL (defect — limited=0)** |
| s03: trusted-proxy posture (source-level) — blind header trust in engine portal.ts, accounts.ts AND the Next.js proxy; all limiters in-memory Maps | PASS (posture confirmed as stated) |
| s03: limiter memory-bounding quirk (source-level) — >5000 distinct IPs clears the WHOLE map (fail-open flood reset) | PASS (quirk confirmed as stated) |
| s03: 429 Retry-After is computed from the window start (never > 60s) and the body names the window | PASS |

### `tests/s04-session-security.test.ts` — 19 tests (17 pass / 2 fail)

| Test | Result |
|---|---|
| s04: a registered fan's session token authenticates at whoami (baseline) | PASS |
| s04: malformed bearer tokens are all refused (401): empty, whitespace, random hex, wrong scheme, oversized | PASS |
| s04: logout revokes the session server-side — the same bearer is dead afterwards | PASS |
| s04: server-side revocation (revoked_at set directly in the DB) kills the token | PASS |
| s04: session expiry is enforced server-side (expires_at in the past → 401, revoked_at NULL) | PASS |
| s04: sessions store ONLY sha256(token) — the raw bearer is not recoverable from the DB | PASS |
| s04: session token is a 32-byte (64 hex) random bearer and TTL is 30 days | PASS |
| s04: two logins yield two independent sessions — revoking one leaves the other valid | PASS |
| s04: a FAN session token is refused at staff and admin routes (403 by the RBAC matrix) | PASS |
| s04: a PORTAL session token never resolves as a user — staff/admin routes 403, whoami 401 | PASS |
| s04: user-side tokens are refused on portal routes (401) — no reverse confusion either | PASS |
| s04: portal session sign-out revokes the bearer (401 on every subsequent portal call) | PASS |
| s04: portal session expiry is enforced (expires_at in the past → 401) | PASS |
| s04: a suspended client's portal session is refused on EVERY portal route (403, in-handler per request) | PASS |
| s04 (static): XSS surface inventory — exactly ONE dangerouslySetInnerHTML (shadcn chart `<style>`, config colors only); no JS-URLs/eval; only benign sidebar UI cookie | PASS |
| s04 (static): token storage posture — fan/BOH/portal bearers all live in localStorage; fan+portal check expiry client-side | PASS |
| s04 PROBE (static): the BOH staff session in localStorage has NO expiry field and is never revalidated on load | **FAIL (gap — expiryCheck=false revalidation=false)** |
| s04 (static): the engine proxy forwards Authorization verbatim; no token-in-URL patterns anywhere | PASS |
| s04 PROBE (static): production session design — HttpOnly cookie machinery and CSRF machinery expected (actual: neither; bearer-header design) | **FAIL (documented posture — CSRF N/A, HttpOnly absent)** |

(`harness-probe.test.ts`: 2/2 PASS — harness assumptions verified by me, not assumed.)

---

## 4. Proposed patches (NOT applied — review only)

**P1 — S01: environment-gate the static-token path (auth.ts) + gate the seed cast (seed.ts) + strip the client bundle (engine.ts / staff-gate.tsx).**

```ts
// auth.ts — refuse static demo tokens unless explicitly enabled
const DEMO_TOKENS_ENABLED =
  process.env.ENGINE_DEMO_TOKENS === "1" && process.env.NODE_ENV !== "production";

export function authenticate(req: Request): AuthUser | null {
  // ... token extraction unchanged ...
  if (DEMO_TOKENS_ENABLED) {
    const row = db
      .query("SELECT id, email, name, role FROM users WHERE token = ?")
      .get(token) as (AuthUser & { role: Role }) | null;
    if (row) return row;
  }
  // session lookup unchanged
}
```

```ts
// seed.ts — seedIfEmpty(): skip the demo cast when demo tokens are disabled
export function seedIfEmpty() {
  if (process.env.NODE_ENV === "production" && process.env.ENGINE_DEMO_TOKENS !== "1") {
    console.log("[seed] production boot — static demo cast NOT seeded");
    return;
  }
  // ...existing emptiness check + seed()...
}
```

```ts
// src/lib/engine.ts (Next.js client) — demo fallbacks only in development
export const ROLE_TOKENS: Record<Role, string> =
  process.env.NODE_ENV === "production"
    ? { fan: "", promoter: "", staff: "", admin: "" }   // never shipped
    : { fan: "demo-fan", promoter: "demo-promoter", staff: "demo-staff", admin: "demo-admin" };
```
(`staff-gate.tsx`'s `DEMO_ACCOUNTS` card: render only when `process.env.NODE_ENV !== "production"`.)

**P2 — S01-3: fix the normalizePath shadow (index.ts) — order the specific key before its prefix.**

```ts
// index.ts normalizePath — /api/gate/scans MUST be matched before /api/gate/scan
if (path === "/api/gate/scans" || path.startsWith("/api/gate/scans")) return "/api/gate/scans";
if (path.startsWith("/api/gate/scan")) return "/api/gate/scan";
```
(Equivalently: make the prefix rule exact — `path === "/api/gate/scan"` — since that route has no subpaths.)

**P3 — S02: make one-time consumption a single conditional UPDATE (portal.ts) + tolerate cross-process contention (db.ts).**

```ts
// portal.ts startPortalSession — atomic consumption, multi-instance safe
const hash = sessionTokenHash(code);
const client = (db.query("SELECT * FROM clients WHERE portal_code_hash = ?").get(hash) as ClientRow | null) ?? null;
// ...expiry + status checks unchanged...
clearCodeFailures(req);
// consume ONLY if the code is still the one we validated; the row count is
// the arbiter under concurrency (single statement = atomic in SQLite)
const consumed = db.run(
  "UPDATE clients SET portal_code_hash = NULL WHERE id = ? AND portal_code_hash = ?",
  [client.id, hash],
);
if (consumed.changes !== 1) {
  // another request (this process or another) consumed it first
  return generic();
}
// ...token issue + INSERT unchanged...
```

```ts
// db.ts — cross-process write contention retries instead of erroring
db.exec("PRAGMA busy_timeout = 5000;");
```

**P4 — S03: trusted-proxy allowlist + connection-IP fallback (portal.ts, accounts.ts, route.ts).**

```ts
// shared shape (repeat in accounts.ts / Next.js route.ts)
const TRUSTED_PROXIES = (process.env.ENGINE_TRUSTED_PROXIES ?? "")
  .split(",").map((s) => s.trim()).filter(Boolean);

function clientIp(req: Request, socketIp: string): string {
  if (TRUSTED_PROXIES.includes(socketIp)) {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0].trim();
  }
  return socketIp; // never trust the header from an untrusted peer
}
```
(Bun.serve exposes the peer address via `server.requestIP(req)` in the `fetch(req, server)` signature; the Next.js side reads `req.ip` behind its platform proxy.) For multi-instance/restart-durable enforcement, persist failure windows in a SQLite table (the same DB the instances already share) instead of the in-memory `Map`, and replace the `> 5000 → clear()` full reset with an oldest-window eviction.

**P5 — S04: give the BOH staff session expiry + revalidation (staff-gate.tsx / app-shell.tsx).**

```ts
// staff-gate.tsx
export interface StaffSession {
  id: string; email: string; name: string; role: StaffRole; token: string;
  expires_at: string;                       // NEW
}

export function loadStaffSession(): StaffSession | null {
  // ...existing JSON parse...
  if (new Date(s.expires_at).getTime() <= Date.now()) {
    window.localStorage.removeItem(SESSION_KEY);
    return null;                            // stale staff credential decays
  }
  return s as StaffSession;
}
```
```tsx
// app-shell.tsx — revalidate the restored BOH session against the engine once
useEffect(() => {
  const stored = loadStaffSession();
  if (stored) {
    void engineFetch("/api/auth/whoami", { token: stored.token })
      .then(() => setStaffSession(stored))
      .catch(() => clearStaffSession());   // revoked/expired server-side → sign out
  }
  // ...
}, []);
```

---

## 5. What could not be tested

1. **Browser-level behavior (localStorage / DOM XSS).** The batteries run in bun, not a browser: the fan/BOH/portal localStorage posture, the client-side expiry decay, and the chart.tsx `<style>` injection were verified by static source inventory (file walk + assertion), not by DOM execution. No browser automation was in scope for this task.
2. **The Next.js `/api/engine` proxy's own auth gate (10 req/min)** was reviewed statically only — driving it would require the live dev server (port 3000) or a build, both out of bounds for this review (the live rig must not be disturbed; `bun run build` is prohibited).
3. **Cross-process race determinism.** The S02 multi-instance defect is real but intermittent (double-consumption in 3 of 9 executions of a 12-round probe; cross-process 500s in 2 of 9). The SELECT→UPDATE window is ~sub-millisecond; a deterministic reproduction would require instrumenting the handler, which would mean touching product source. The mechanism-level classification (no transaction / no conditional UPDATE / no constraint / no busy_timeout) is proven by source assertions and stands on its own.
4. **The >5000-IP full-map clear (S03-3)** was not executed — it would need 5001 requests with distinct spoofed IPs; verified by source assertion only.
5. **Full RBAC route-matrix sweep.** The `normalizePath` shadow audit covered every `REQUIRED_ROLE` key by order-sensitive reading; only `GET /api/gate/scans` was confirmed shadow-broken (empirically). A future exhaustive matrix test would be worthwhile but belongs to the engine's own battery, not this review.
6. **Multi-instance SQLite under real load** (beyond 4+4 concurrent racing requests per round) — no load harness was spun up; SQLITE_BUSY frequency was characterized only opportunistically (2 of 9 probe runs).
7. **Production-only paths** (`NODE_ENV=production` behavior, deployed bundle contents, SSO issuance) — no production build exists to test; conclusions there rest on source reading of the unguarded code paths.
8. The **live rig** (port 3021, `data/engine.db`) was deliberately never touched by any test or command; all evidence comes from isolated `/tmp` fixtures on ports 3022/3023 (and a one-off 3024 probe for the reseed status).
