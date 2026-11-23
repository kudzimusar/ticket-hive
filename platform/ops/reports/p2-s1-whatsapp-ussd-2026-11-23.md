# P2-S1 — WHATSAPP + USSD CONVERSATIONAL ORDERING (Rule R7 sprint report)

> **Date:** 2026-11-23 · **Sprint:** P2-S1 (the R4 channel order: web/PWA ✓ →
> box office ✓ → **conversational** → native) · **Blueprint:** view 32 (one
> order state machine across channels) · **Floor row 32:** SMS/USSD claim
> links — **DELIVERED** (the dispositioned row's landing, 11 rows now
> re-landed of the Phase 2 count)
> **Verdict: CLEARED — drill P2W1 PASS 10/10 (run_1ff75db1c3ec) + the full
> battery 10/10 post-change + browser-verified golden conversations.**

## 1. What shipped

**One order state machine, three surfaces.** The web fan-journey steps moved
verbatim out of the HTTP routes into `order-core.ts` (`createOrder` — fraud
v2 screen + waiting room; `holdSeats` — the captcha-gated atomic hold;
`startPayment` — rail-validated intent). The web routes and the new
conversational core call the SAME functions — view 32 is now enforced by
construction, and the drill proves it from the ledger (§3).

**The WhatsApp Cloud API adapter, behind the S4/S5 wall** (public documented
API contract, re-implemented clean-room per R5 — same class as the Stripe
webhook scheme in rails.ts):

- raw-byte `X-Hub-Signature-256` verification — forged → 401, zero side
  effects, wall counter ticks (`rails_state` rail='whatsapp', the same
  counter family the PSP rails use);
- **wamid dedup in `webhook_receipts`** — the same exactly-once table as the
  PSP rails: a replayed message id is refused with zero transcript growth,
  forever;
- the Meta onboarding handshake (GET `hub.challenge` echo, wrong token 403);
- outbound messages recorded as the Graph API calls production would make
  (`meta.graph`: endpoint, method, body — templates with name + parameters:
  `pass_delivery`, `order_expired`), transport flips live when the owner-side
  BSP landing (H10) provides the real number;
- deep links (`buy <slug>`, the wa.me/poster pattern) — production feature
  AND the drill's quarantined-fixture path.

**The USSD gateway adapter** (Econet/NetOne-shaped): `x-gateway-key` auth,
gateway-owned session ids, accumulated-dial semantics (`*848#*2*1`), and the
honest 160-char wall — every outbound menu is asserted at write time (a
longer menu THROWS, it is never truncated); the drill proves every page
fits (max 151 observed). Tree depth ≤8 turns to a paid pass.

**The claim-code bridge** (floor row 32): conversational orders mint an
8-char readable code bound to the ordering phone; web/PWA redeems it
(`/api/channels/claim`), wrong-number claims 403, right-number claims bind
the order to the claiming fan's My passes; `/?claim=<code>` deep links land
on the Channels tab with the code prefilled. USSD sessions end with the
code + an "SMS" transcript copy (SMS may concatenate segments — menus may
not).

**The Channels tab** (browser-verified): WhatsApp phone simulator (through
the REAL signed webhook), USSD feature-phone screen with `chars: N/160`,
ops metrics strip (sessions · orders · conversion · wall counters · USSD
menu budget · claims), live transcripts, the claim widget, and the sessions
list. Screenshots: `assets/p2s1-channels-{desktop,mobile}-2026-11-23.png`.

## 2. Drill P2W1 — PASS 10/10 (registered)

**Registration run: `run_1ff75db1c3ec` (PASS, 10/10 steps).** The battery also
answered 10/10 post-change: D1 `run_56120e6ff14f` · D2 `run_3cdc1ffc9f19` ·
D3 `run_61c75c75933d` · D4 `run_0fab3fb0f1ab` · CD1 `run_5c82be8550e8` · FD1
`run_9c25f0eea357` · S6 `run_dce0cfda8397` · S7 `run_e05a035d9e75` · S8
`run_70f9229566b3` · GA1 `run_039db04a2339` — all verdicts immutable in
`drill_runs`.

The drill's honest ladder (the four FAIL runs before PASS are the immutable
record of defects found and fixed live, the Phase 1 discipline): `run_3fac59c3eda8`
caught the held-quote crash + the gate SQL + a literal-string handshake bug;
`run_0376ebda37b4` caught the USSD gateway echoing the SMS copy instead of
the end menu; `run_19b6a02a0190` caught a drill-harness variable error;
`run_67286f61e423` caught the honest SMS-vs-menu 160 distinction; then
`run_89e0fbccc72d` first PASS, re-proven as `run_1ff75db1c3ec` after the
§4 bounded-history fix.

Steps (all PASS): pre-flight handshake + quiet origin · WA deep link →
tiers → qty → in-chat captcha → atomic hold with the honest from-price ·
EcoCash approved in-conversation → capture → pass template with claim code
+ **ledger parity: the exact web event sequence, strictly ordered** · wamid
replay deduped with zero transcript growth · forged signature 401 with zero
side effects · USSD menu tree to a REAL catalog event (7 turns, every page
≤160, max 151) paid in-session with the claim code at session end ·
wrong-number claims 403 (both codes) + right-number claims binding both
orders to the claiming fan · the claimed rotating codes ADMIT at the gate ·
invariants + conservation + three-way recon green · metrics derived live.

## 3. The view-32 proof, in numbers

The conversational WhatsApp order replays the web order's exact ledger
sequence with strictly increasing seqs: `hold_placed` →
`payment_intent_created` → `payment_captured` → `fees_and_splits_accrued` →
`order_committed` — same tables, same hold TTL (480s), same rights, same
all-in quote basis, same webhook-receipt wall, zero oversell. The fraud
screen is channel-blind: conversational device tokens carry the phone
number, so velocity, per-event caps and fingerprint scoring apply to
WhatsApp bots exactly as to web.

## 4. Honest finds, fixed live (the R7 record)

1. **The held-quote crash** (found by P2W1's first run): the conversational
   HELD message rendered `order.quote` — data the WEB checkout doesn't have
   at hold time either (quote_json is set at intent time). Fixed by matching
   the web conventions: the honest from-price at hold (face + service fee +
   all-in from the cheapest rail), the EXACT total at rail pick — and the
   drill now asserts that honesty.
2. **USSD gateway response** carried the claim-code SMS copy instead of the
   session's end menu (the newest outbound row, not the newest MENU row).
   Fixed: the gateway page is the last menu-kind row; system/SMS rows ride
   the transcript but are not the phone screen.
3. **Unbounded fan order history** (found live in browser verification): at
   GA-replay volume the demo fan owns 21,269 orders — My passes received a
   ~2MB response (1.74s engine-side) and mounted tens of thousands of
   rotating-pass timers, wedging the browser tab. Fixed: the history read
   is BOUNDED (30 most recent own + 30 most recent claimed, honest truncation
   note "Showing your 30 most recent orders (21,269 in full history)") —
   **1.74s → 21ms**, and My passes renders 19 rotating passes with the
   claimed conversational order visible. This defect predates P2-S1 (it is
   GA-replay volume meeting an unbounded read); the lane surfaced it, the
   lane fixed it.
4. **The honest SMS distinction**: the drill's first at-rest probe counted
   the claim-code SMS (182 chars) against the 160 menu budget — SMS
   concatenation is legitimate; the USSD budget applies to gateway pages,
   and both the drill and the metrics now scope it to menu rows.

## 5. Owner-side dependencies (never blocking, carried dated)

Resource pack **H10**: WhatsApp Business Platform account + BSP choice
(Meta direct · 360dialog · Twilio) + display name/number verification — the
sandbox runs on recorded Graph calls until then; **USSD short codes**
(Econet, NetOne) — the sandbox runs `*848#` behind a sandbox gateway key.
In-world URLs live in `owner-resource-pack-2026-11-22.md` §9; the Track A
console panel renders each OPEN → LANDED as evidence files.

## 6. What is NOT claimed

- The BSP transport is RECORDED, not live — no real Meta number is attached
  (that is the H10 owner landing, above). Everything the transport would
  carry is proven: signed inbound, templates, dedup, transcripts.
- 'Delayed' EcoCash confirmations are proven by the rails drills (S4/D3);
  P2W1 proves the synchronous in-session path end-to-end — the proactive
  delivery poller is in-memory by design (a restart mid-delay loses only the
  push; the capture is durable, the next inbound re-arms).
- Native apps remain P2-S6 (the V6 decision), untouched.

## 7. Clearance

- Runway checklist: P2-S1 → **[x] cleared**, evidence this report + drill
  run ids.
- Floor row 32 (SMS/USSD claim links): **DELIVERED** — claim codes minted
  bound to the ordering phone, redeemed on web/PWA, wrong-number refused.
- Clearance ticker: `P2S1` CLEARED · NOV 23 (Track A console), proof → this
  report. gates.json G7 note extended with P2W1.
- Next in the lane (the founder's standing order): **P2-S2 resale
  marketplace** (drill P2R1 defined in the runway), then P2-S3/S4/S5 market
  entries on the R2 pattern.

*Rule R7 held: every claim above names its run id, its table, or its file.*
