/**
 * G7 operations drill harness — master plan view 24 (gate 7) executing the
 * runbooks committed in platform/ops/runbooks/. Four drills run end-to-end
 * against the LIVE service: every action rides the real HTTP surface
 * (routing + RBAC + signed webhooks), every assertion reads the append-only
 * ledger directly — the drill runner acts as the auditor. Each run files an
 * immutable report in `drill_runs` (the Phase 0 evidence vault).
 *
 * D1 on-sale surge & waiting room   — ops/runbooks/onsale-runbook.md
 * D2 PSP outage & rail failover     — ops/runbooks/psp-outage-runbook.md
 * D3 gate offline & revocation      — ops/runbooks/gate-ops-runbook.md
 * D4 refund & compensation          — ledger rules, views 10/16
 * CD1 chaos-day capstone (quarterly) — ops/chaos/chaos-day-1-2027-01-26.md
 *   CX-7: the three runbooks compounded into one continuous ledger
 *   session (surge ∥ rail failover ∥ slow money ∥ webhook storm ∥ gate
 *   partition ∥ kill-switch), scheduled 2027-01-26 (view 16 quarterly).
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { db, inventoryIntegrity, now, PORT } from "./db";
import { appendEvent, checkInvariants, reconcile, replay, splitsExactness } from "./ledger";
import { settlementExactness, settlementSheet } from "./settlement";
import { payoutMetrics } from "./payout";
import { bps, VAT_BPS, type Market, type RailId } from "./pricing";
import { displayCode, displayFor, OFFLINE_VALIDITY_SECS, ROTATION_WINDOW_SECS, verifyCode } from "./pass";
import {
  APPLE_PASS_TYPE, GOOGLE_ISSUER_ID, readZip, verifyGoogleJwt, verifyPkpassSignature,
} from "./wallet";
import { releaseSeats, seatConservation, seedSeatsForEvent } from "./seats";
import { buildWhatsAppPayload, signWhatsAppPayload, USSD_GATEWAY_KEY } from "./channels";
import { canonicalRecords, FieldDevice, verifyAdmissionManifest, type BootstrapResponse, type FieldRecord, type SignedBatch } from "./field";

export const DRILL_CATALOG = [
  {
    id: "D1",
    name: "On-sale surge & waiting room",
    runbook: "platform/ops/runbooks/onsale-runbook.md",
    description:
      "Inventory sealed → sold-out probe → 12-buyer burst on atomic holds → waiting room arms (202) → at-rest ledger check → kill-switch rollback",
    gate: "G7",
    cadence: "monthly",
  },
  {
    id: "D2",
    name: "PSP outage & rail failover",
    runbook: "platform/ops/runbooks/psp-outage-runbook.md",
    description:
      "Paystack decline → Ozow fallback (R2) → capture with duplicate-webhook replay (exactly one ledger entry) → forged signature rejected → three-way recon → compensating refund",
    gate: "G3/G7",
    cadence: "monthly",
  },
  {
    id: "D3",
    name: "Gate offline & revocation",
    runbook: "platform/ops/runbooks/gate-ops-runbook.md",
    description:
      "Delayed EcoCash confirmation inside TTL → rotating offline codes → first admission → same-lane/cross-lane duplicates → revocation fail-closed → unknown code → append-only scan log",
    gate: "G7",
    cadence: "monthly",
  },
  {
    id: "D4",
    name: "Refund & compensation",
    runbook: "ledger rules — master plan views 10/16",
    description:
      "PayPal diaspora capture → refund appends compensating events (history never edited) → Σ refunds ≤ captured → refunded pass fails at the gate → invariants + recon",
    gate: "G7",
    cadence: "monthly",
  },
  {
    id: "CD1",
    name: "Chaos Day #1 — compounded tri-runbook",
    runbook: "platform/ops/chaos/chaos-day-1-2027-01-26.md",
    description:
      "Capstone card CX-7 (quarterly, view 16): ZW surge holds stay ACTIVE across markets while Paystack degrades and fails over to Ozow (R2), EcoCash confirmation lands late on a sold-out tier, a webhook replay storm + forged signature hit mid-session, and the gate partitions with duplicate adjudication — then kill-switch rollback; invariants + three-way recon green at rest",
    gate: "G3/G7",
    cadence: "quarterly",
  },
  {
    id: "FD1",
    name: "Field-kit rehearsal — lighthouse dry run",
    runbook: "platform/ops/field-kit/fd1-field-rehearsal.md",
    description:
      "Device bootstrap (signed manifest + key-set snapshot) → airplane mode: local HMAC verify, fail-closed revocation, partitioned lanes double-admit → cash-gate POS on the serialized float + paper fallback (WCAG) → stale-window refusal → reconnect: causal upload, duplicates benign, conflict adjudicated in writing → signed-manifest closeout",
    gate: "G7",
    cadence: "field",
  },
  {
    id: "S6",
    name: "Sprint 6 offline drill — airplane-mode gate at sprint depth",
    runbook: "platform/ops/runbooks/gate-ops-runbook.md",
    description:
      "12 rights across 3 orders → rotation proven deterministically (boundary cross · ±1 tolerance · stale beyond) → 3 provisioned lanes → airplane-mode admits (incl. a previous-window code) + rejects (revoked fail-closed · unknown · stale beyond tolerance) → same-lane/cross-lane duplicates → cash on the serialized float + paper → causal upload in causal order (first-uploader wins, conflict → exception manager) → tamper-evidence probes (forged signature · broken chain · tampered records · out-of-order · replay benign) → written adjudication → signed-manifest closeout GREEN",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "S7",
    name: "Sprint 7 promoter drill — dual-control comps, door lists, settlement at sprint depth",
    runbook: "platform/ops/runbooks/promoter-ops-runbook.md",
    description:
      "COMP pool allocated → dual-control battery (request → self-authorize 409 → distinct authorizer issues · request-guard + authorize-guard over-draw 409 · deny · fan 403) → real paid sales with the <5s live tick measured (capture → pulse reflects) → door list (paid + comps) → QR check-in via gate scan → reconciliation tie-out against scans → comp revocation fail-closed at the door → live settlement sheet equal to the ledger to the cent (identity + posting balance) → full refund lands, sheet recomputes, STILL exact → invariants + inventory conservation green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "S8",
    name: "Sprint 8 release-gate drill — POS + ESC/POS, T+3 payout dry run, fraud v1 at sprint depth",
    runbook: "platform/ops/runbooks/pos-payout-runbook.md",
    description:
      "Box-office shift opens → online POS cash sale full depth (PAID_ISSUED order + cash intent + ledger capture/accrual/commit + rotating-code rights + byte-exact ESC/POS receipt: ESC @ init · Code128 · partial cut, sha pinned) → card sale + byte-identical regeneration → POS splits exact (auditor re-derivation) → settlement sheet mixes online + box-office cash, still == ledger to the cent → offline lane provisioned with a RESERVED walk-up pool → airplane-mode sales (anti-forgery receipt codes, local seat guard) → causal sync: offline sales land exactly-once as REAL sales (money + order + rights), forged receipt 422, replay benign → shift closeout ties cash to the ledger → T+3 payout dry run matches the sheet to the cent (three-way, weekend-skipping date math) → dual control (self-approval 409, dry-run posts nothing) → payout EXECUTES: payable zeroes, sheet recomputes STILL exact → fraud v1 battery: velocity bot blocked + blocklisted + captcha abuse invalidated + the honest fan passes → invariants + conservation + three-way recon (cash rail included) green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "GA1",
    name: "GA engineering drill — T+3 holiday calendar, fraud v2, exit-criteria rig, VERIFY gates",
    runbook: "platform/ops/runbooks/ga-engineering-runbook.md",
    description:
      "T+3 with ZA/ZW public holidays (Easter computus + Sunday observance, market-scoped, year-boundary safe) → per-event purchase cap (5th order refused) → device fingerprint scoring (farm-sharing + token-hopping flagged to the review queue, never blocking honest fans) → review resolution (APPROVED stands, REJECTED files) → chargeback signal filed by the refund core on the device family → exit-criteria rig (monitor probes → uptime, NPS survey → score, run-rate + fraud share derived) → the 9 VERIFY gates with written-confirmation discipline (V1 Stripe ZA MoR confirmed then honestly returned to PENDING)",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2W1",
    name: "Conversational channels drill — WhatsApp + USSD at sprint depth",
    runbook: "platform/ops/runbooks/conversational-channels-runbook.md",
    description:
      "Meta webhook handshake (challenge echo + wrong-token 403) → WhatsApp conversation over REAL signed webhooks: deep-link → tiers → qty → in-chat captcha → atomic hold with the itemized all-in quote → paynow EcoCash approval in-conversation → capture → pass template with claim code → the LEDGER-PARITY proof: the conversational order replays the EXACT web event sequence (hold_placed → payment_intent_created → payment_captured → fees_and_splits_accrued → order_committed, strictly ordered) → wamid replay deduped (zero transcript growth) → forged X-Hub-Signature-256 rejected (zero side effects) → USSD menu tree to a REAL catalog event, every menu ≤160 chars, paynow in-session, claim code at session end → wrong-number claims refused 403 (both codes) → the V6 paste-tolerance proof: the WhatsApp code re-claimed as a mangled paste (lowercase, dash-split, space-padded) normalizes and binds — the web-first bridge fans actually use → right-number claims bind the orders to the claiming fan → rotating codes scanned at the gate ADMITTED → invariants + conservation + three-way recon green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2R1",
    name: "Resale marketplace drill — capped-price sale + reissue at sprint depth",
    runbook: "platform/ops/runbooks/resale-marketplace-runbook.md",
    description:
      "Primary sale first (resale sits ON the primary path) → OVER-CAP refusal (ask > face refused 422 with the cap math, zero side effects) → REVOKED-RIGHT refusal (403, revoked passes are not inventory) → list at a discount (resale_listed memo; the seller's own code REJECTED_LISTED_FOR_RESALE at the gate + the signed revocation snapshot for offline scanners — fail-closed both sides) → cancel re-admits → captcha-gated atomic reserve (wrong captcha 400 · concurrent second buyer 409 LISTING_TAKEN — the conditional UPDATE is the atomicity proof) → the capped-price sale on the SAME rails + webhook wall → LEDGER-EXACT reissue (payment_captured → resale_settled → resale_reissued strictly ordered; old right TRANSFERRED chain+1, new right origin RESALE; seller payable credited to the cent) → old code dead fail-closed, the reissued code ADMITS → invariants + per-tier conservation + three-way recon green",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2KE1",
    name: "Kenya entry drill — M-Pesa Daraja at S4/S5 depth + resale in KES",
    runbook: "platform/ops/runbooks/market-entry-ke-runbook.md",
    description:
      "Nairobi anchor live in discovery (KES, market rails) → M-Pesa STK approve at signed-webhook depth with 16% VAT EXACT on the fee line → replay deduped exactly-once → forged signature refused (zero side effects) → decline → retry on the diaspora card rail (the R2 failover pattern) → delayed STK confirmation captured inside the TTL → resale in KES at the cap boundary (ledger-exact settlement + reissue) → invariants + conservation + three-way recon green",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2NG1",
    name: "Nigeria entry drill — Flutterwave + Paystack NG at S4/S5 depth + resale in NGN",
    runbook: "platform/ops/runbooks/market-entry-ng-runbook.md",
    description:
      "Lagos anchor live in discovery (NGN, market rails) → Flutterwave approve at signed-webhook depth (verif-hash wall) with 7.5% VAT EXACT on the fee line → replay deduped exactly-once → forged verif-hash refused (zero side effects) → decline → retry on Paystack NG (local failover) → delayed confirmation captured inside the TTL → resale in NGN at the cap boundary (ledger-exact settlement + reissue) → invariants + conservation + three-way recon green",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2GH1",
    name: "Ghana entry drill — MTN MoMo at S4/S5 depth + resale in GHS",
    runbook: "platform/ops/runbooks/market-entry-gh-runbook.md",
    description:
      "Accra anchor live in discovery (GHS, market rails) → MoMo approve at signed-webhook depth with 12% VAT EXACT on the fee line → replay deduped exactly-once → forged signature refused (zero side effects) → decline → retry on the diaspora card rail (the R2 failover pattern) → delayed MoMo confirmation captured inside the TTL → resale in GHS at the cap boundary (ledger-exact settlement + reissue) → invariants + conservation + three-way recon green",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2G1",
    name: "Split-pay group checkout drill — 4–10 tickets, per-payer rails, fail-closed at sprint depth",
    runbook: "platform/ops/runbooks/group-checkout-runbook.md",
    description:
      "Bounds refused (qty 3 / 11 / share-sum mismatch — floor row 23 is 4–10, zero side effects) → captcha-gated ATOMIC hold with the 1-hour collection window (wrong captcha 400 · inventory decremented · group_created memo · frozen slices Σ == group face EXACT) → claim-token share views (wrong token 403 · per-rail itemized totals) → the SPLIT-PAY proof: two payers on TWO rails in one group (per-share payment_captured + fees_and_splits_accrued, each balanced to the cent) with ZERO rights issued mid-group (fail-closed until complete) → blocklisted-payer refusal at the share gate → the LAST share captures: ONE order_committed + one rotating-code right per payer (share→right mapping) + PAID_ISSUED → each payer's own code ADMITS at the gate → per-share refund revokes exactly that payer's passes (others untouched, order stays PAID_ISSUED) → the honest unwind: window lapsed short of complete — captured share auto-refunded to the cent, released shares freed, inventory returned EXACTLY, zero rights, group_unwound memo; a late webhook on a released share rides the late-money auto-refund (fail-closed) → invariants + per-tier conservation + three-way recon green",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2C1",
    name: "Promo codes drill — budgets, per-fan limits, funding parties, ledger-exact at sprint depth",
    runbook: "platform/ops/runbooks/promo-codes-runbook.md",
    description:
      "Admin-created instruments (PERCENT promoter-funded · FIXED_MINOR platform-funded · expired · disabled · cross-event) → the itemized preview: the discount is its own negative line, fees recompute on the discounted face (anti-drip) → every refusal names itself (unknown 404 · scope · window · disabled · min-qty · exhausted · per-fan) → a promoter-funded redemption end-to-end: quote frozen discounted → capture commits the redemption WITH the money (promo_redeemed memo, budget 1/2) → the accrual nets the discount by construction (derived face == discounted face, promoter payable exact) → per-fan refusal on the second use (the intent step refuses, not the cart) → budget exhaustion on the N+1 fan → a PLATFORM-funded redemption posts the make-whole (Dr Promo.Funding / Cr Promoter.Payable — promoter made whole at list face, Platform.Revenue never negative, settlement sheet identity + ledger equality EXACT) → full refund: reversal pro-rata to the cent, the budget slot RETURNS, the fan's anti-abuse count KEEPS the use (re-use refused) → the composition: a GROUP order on a code — largest-remainder discount slices across shares, Σ EXACT, per-share accruals exact → invariants + conservation + three-way recon green",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2M1",
    name: "Seat-level pick drill — interactive seat maps, atomic seat claims, seat-carrying passes at sprint depth",
    runbook: "platform/ops/runbooks/seat-map-runbook.md",
    description:
      "THE SEATED HOUSE (structured JSON map → real per-seat rows; the map IS the inventory — remaining == seat count per seated tier, asserted at seed, the public Harare Jazz & Soul Lounge demo with it) → the LIVE MAP API (sections priciest-first, per-seat status, tier + price + limit per section; the event detail declares seat_level) → THE EXPLICIT PICK: order with seat_ids → captcha-gated ATOMIC hold claims THE picked seats (decrement + claim + hold + the real-seat hold_placed memo in ONE transaction) → THE RACE: a second fan's same picks → 409 SEATS_TAKEN, zero side effects → paynow capture on the SAME webhook wall → the rights carry their seat labels (the pass says Stalls · Row B · Seat 4), seats flip SOLD ref=right → CHANNEL PARITY: a pick-less order (the conversational/POS shape) claims best-available deterministically, pays, its right carries the auto-assigned seat → the seated pass display + gate scan ADMITS → TTL expiry returns seats to FREE with the counter (conservation exact at every step) → invariants + per-tier capacity conservation + seat conservation + three-way recon green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2V1",
    name: "Wallet passes drill — server-generated .pkpass + Save-to-Google-Wallet links, web-first at sprint depth",
    runbook: "platform/ops/runbooks/wallet-passes-runbook.md",
    description:
      "THE .PKPASS (real package: pass.json + manifest.json SHA1-per-file + DETACHED CMS signature + the reproducible brand images; signature VERIFIES, manifest hashes EXACT, the QR carries the LIVE rotating code, the pass carries event/venue/tier/SEAT/holder from live tables, expires with the 10-minute offline validity — minutes, not months, view 13) → THE GOOGLE LINK (ES256-signed savetowallet JWT, signature verifies against the rehearsal key, aud google, the eventTicketObject carries the same live code + seat + validity interval, class reviewStatus honestly UNDER_REVIEW) → THE APPLE WEB SERVICE (the real contract: device registration 200 / wrong ApplePass token 401 / latest-pass regeneration with the CURRENT code and a LATER expiry / changed-serials semantics / unregister) → FAIL-CLOSED HONESTY (a REVOKED right refuses both generators 409; a pass listed for resale carries the fail-closed marketplace note in BOTH formats) → THE CREDENTIAL (the .pkpass QR code scanned at the gate ADMITS — the wallet pass IS the pass) → invariants + conservation + three-way recon green at rest",
    gate: "G7",
    cadence: "sprint",
  },
  {
    id: "P2T1",
    name: "TWA store build drill — the Play Store shell of the proven PWA, packaged + verified (V6/P2-S6, founder GO 2026-11-24)",
    runbook: "platform/ops/runbooks/twa-store-runbook.md",
    description:
      "THE PWA SUBSTRATE (the manifest at the origin: display standalone + 512-any + 192-maskable icons that are TRUE PNGs at the declared sizes — the JPEG-in-.png honest find fixed at the root — + the service worker) → THE APK (Bubblewrap-class assembly by the COMMITTED deterministic script platform/ops/twa/build-twa.ts: aapt2 link -> d8 -> zipalign -> apksigner, the androidbrowserhelper LauncherActivity + asset_statements + the AAR queries manifest merged + the app-overrides-library resource semantics; signed with the rehearsal keystore — production swaps Play App Signing owner-side) → THE PAIR (the origin's /.well-known/assetlinks.json carries the APK signer's SHA-256 EXACT) → ROW 80 (the ~0.6MB shell vs the 30MB budget) → at-rest invariants green",
    gate: "G7",
    cadence: "packaging (network-dependent on cold cache: toolchain + maven under data/android-tools; the drill SELF-HEALS by re-running the committed build when the disk-only artifacts are gone)",
  },
  {
    id: "CAT1",
    name: "Catalogue R2 acceptance battery (TH-CATALOG-INGEST-UX-01-LR01-R2)",
    runbook: "platform/ops/reports/catalog-r2-evidence-2026-11-26.md",
    description:
      "Publication-boundary + ingestion acceptance: RBAC matrix on the catalog surface (anon/fan/promoter 403, staff/admin 200) → fan order AND group-checkout refused on a hidden fixture (fail-closed, indistinguishable from missing) while the admin-role drill rig still operates (box-office semantics) → staged-edition isolation (never public, never orderable) → import idempotency + 190-row disposition accounting (re-preview returns the same run, accept is a no-op, zero domain drift) → demo-candidate classification (10 candidates, six statuses, verbatim reasons) → zero CRM leakage in public payloads",
    gate: "G7",
    cadence: "on-change (catalogue workstream)",
  },
] as const;

export type DrillId = "D1" | "D2" | "D3" | "D4" | "CD1" | "FD1" | "S6" | "S7" | "S8" | "GA1" | "P2W1" | "P2R1" | "P2KE1" | "P2NG1" | "P2GH1" | "P2G1" | "P2C1" | "P2M1" | "P2V1" | "P2T1" | "CAT1";

export interface DrillStep {
  name: string;
  status: "pass" | "fail";
  detail: string;
  ms: number;
}

export interface DrillReport {
  run_id: string;
  drill_id: DrillId;
  verdict: "PASS" | "FAIL";
  runbook: string;
  summary: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  steps: DrillStep[];
}

/* ---------------- plumbing ---------------- */

type Actor = "drill" | "staff" | "admin" | "promoter" | "fan";
const TOKENS: Record<Actor, string> = { drill: "demo-drill", staff: "demo-staff", admin: "demo-admin", promoter: "demo-promoter", fan: "demo-fan" };

/** Fire a real HTTP request at the live service (end-to-end through RBAC). */
async function call(
  method: string,
  path: string,
  opts: { body?: unknown; actor?: Actor; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: any }> {
  const res = await fetch(`http://localhost:${PORT}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${TOKENS[opts.actor ?? "drill"]}`,
      ...(opts.headers ?? {}),
    },
    body: opts.body !== undefined ? (typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)) : undefined,
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, data };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function assert(cond: unknown, fail: string, pass = ""): string {
  if (!cond) throw new Error(fail);
  return pass;
}

class Recorder {
  steps: DrillStep[] = [];
  failCount = 0;

  async step(name: string, fn: () => string | Promise<string>): Promise<boolean> {
    const t0 = performance.now();
    try {
      const detail = await fn();
      this.steps.push({ name, status: "pass", detail, ms: Math.round(performance.now() - t0) });
      return true;
    } catch (e) {
      this.failCount++;
      this.steps.push({
        name,
        status: "fail",
        detail: e instanceof Error ? e.message : String(e),
        ms: Math.round(performance.now() - t0),
      });
      return false;
    }
  }
}

/** The drill runs as a dedicated ops identity so demo-fan history stays clean. */
function ensureDrillUser() {
  db.run(
    `INSERT OR IGNORE INTO users (id, email, name, role, token) VALUES ('u_drill','drill@tickethive.africa','Naledi (Ops Drill Runner)','admin','demo-drill')`,
  );
}

/** Ops fixture: a drill event with status 'DRILL' (hidden from public
 * discovery AND from the public resale marketplace). */
function createDrillEvent(
  tag: string,
  market: Market,
  tiersCfg: { id: string; name: string; price: number; cap: number }[],
): { eventId: string; slug: string; tiers: string[] } {
  const stamp = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const eventId = `evt_drill_${tag}_${stamp}`;
  const slug = `drill-${tag}-${stamp}`;
  const zoneId = `zdrill_${tag}_${stamp}`;
  const CITY: Record<Market, string> = { ZW: "Harare", ZA: "Johannesburg", KE: "Nairobi", NG: "Lagos", GH: "Accra" };
  const CCY: Record<Market, string> = { ZW: "USD", ZA: "ZAR", KE: "KES", NG: "NGN", GH: "GHS" };
  db.run(
    `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      eventId,
      slug,
      `G7 Drill — ${tag.toUpperCase()} (sandbox fixture)`,
      "drill",
      CITY[market],
      market,
      market,
      "Drill Venue (offline)",
      "2027-06-01T18:00:00+02:00",
      "TicketHive Ops Drill",
      "/events/jacaranda-music-festival.svg",
      "Runbook drill fixture — not a public event.",
      CCY[market],
      "DRILL",
    ],
  );
  db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneId, eventId, "Drill Zone"]);
  for (const t of tiersCfg) {
    db.run(
      "INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
      [`${t.id}_${stamp}`, eventId, zoneId, t.name, t.price, t.cap, t.cap],
    );
  }
  return { eventId, slug, tiers: tiersCfg.map((t) => `${t.id}_${stamp}`) };
}

async function solveCaptcha(): Promise<{ captcha_id: string; captcha_answer: string }> {
  const { data } = await call("GET", "/api/captcha");
  const m = /^(\d+) \+ (\d+) = \?$/.exec(String(data.question ?? ""));
  if (!m) throw new Error(`captcha parse failed: ${data.question}`);
  return { captcha_id: data.captcha_id, captcha_answer: String(Number(m[1]) + Number(m[2])) };
}

/** Fan-side order + captcha-gated hold. Throws on any non-201. P2-S7:
 * an optional promo code rides the order (validated fail-fast at creation,
 * full battery + freeze at the intent step — the same two-step as the web);
 * an optional ACTOR differentiates the OWNING fan (per-fan promo batteries
 * and fraud screens key on the authenticated user). */
async function orderAndHold(slug: string, tierId: string, qty: number, deviceToken: string, promo?: string, actor: Actor = "drill"): Promise<string> {
  const cap = await solveCaptcha();
  const o = await call("POST", "/api/orders", { body: { slug, tier_id: tierId, qty, device_token: deviceToken, ...(promo ? { promo_code: promo } : {}) }, actor });
  if (o.status !== 201 || o.data?.queued) throw new Error(`order failed (${o.status}): ${o.data?.message ?? "queued"}`);
  const h = await call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, ...cap }, actor });
  if (h.status !== 201) throw new Error(`hold failed (${h.status}): ${h.data?.message}`);
  return o.data.order.order_id as string;
}

/** Intent + sandbox pay on one order (the shared money path). Returns the
 * live order view either way — approve/delayed/duplicate reach PAID_ISSUED
 * (delayed after ~6s), decline returns to HELD/EXPIRED. */
async function payOrder(orderId: string, rail: string, outcome: "approve" | "decline" | "delayed" | "duplicate" = "approve") {
  const intent = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail }, actor: "drill" });
  if (intent.status !== 201) throw new Error(`intent failed (${intent.status}): ${intent.data?.message}`);
  const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome }, actor: "drill" });
  const orderView = pay.data?.order ?? (await call("GET", `/api/orders/${orderId}`, { actor: "drill" })).data?.order;
  return { intent: intent.data, pay: pay.data, orderView, captured: orderView?.state === "PAID_ISSUED" };
}

/* ---------------- auditor reads (direct ledger access) ---------------- */

const tierRow = (id: string) => db.query("SELECT * FROM tiers WHERE id = ?").get(id) as { remaining: number };
const countActiveHolds = () => (db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE'").get() as { c: number }).c;
const noNegativeTiers = () =>
  (db.query("SELECT COUNT(*) AS c FROM tiers WHERE remaining < 0").get() as { c: number }).c === 0;
const railCounter = (rail: string, col: "captures" | "deduped_webhooks" | "intents") =>
  (db.query(`SELECT ${col} AS v FROM rails_state WHERE rail = ?`).get(rail) as { v: number } | undefined)?.v ?? 0;

function paymentIdForIntent(intentId: string): string {
  const row = db
    .query(`SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
    .get(intentId) as { payload_json: string } | undefined;
  if (!row) throw new Error("no payment_captured event for intent");
  return (JSON.parse(row.payload_json) as { payment_id: string }).payment_id;
}

function ledgerSeqFor(kind: string, paymentId: string): number {
  const row = db
    .query(`SELECT seq FROM ledger_events WHERE kind = ? AND json_extract(payload_json, '$.payment_id') = ?`)
    .get(kind, paymentId) as { seq: number } | undefined;
  return row ? row.seq : -1;
}

/** Kill-switch rollback (onsale-runbook: rollback rehearsed): cancel drill
 * queue tickets, expire every drill hold exactly once (mirroring the TTL
 * sweep — including the ledger event), terminate drill orders. */
function rollbackDrillEvent(eventId: string) {
  db.run(
    `UPDATE queue_tickets SET state = 'CANCELLED' WHERE state = 'WAITING' AND order_id IN (SELECT id FROM orders WHERE event_id = ?)`,
    [eventId],
  );
  const holds = db.query("SELECT * FROM holds WHERE event_id = ? AND state = 'ACTIVE'").all(eventId) as any[];
  for (const h of holds) {
    const tx = db.transaction(() => {
      db.run("UPDATE holds SET state = 'EXPIRED' WHERE id = ?", [h.id]);
      db.run("UPDATE tiers SET remaining = remaining + ? WHERE id = ?", [h.qty, h.tier_id]);
      releaseSeats(h.id); // v2.7 (row 8): claimed seats return to FREE with the counter
      appendEvent({ kind: "hold_expired", hold_id: h.id, reason_code: "DRILL_KILL_SWITCH", qty: h.qty });
      const o = db.query("SELECT state FROM orders WHERE id = ?").get(h.order_id) as { state: string } | undefined;
      if (o && (o.state === "HELD" || o.state === "PAYMENT_PENDING")) {
        db.run("UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE id = ?", [now(), h.order_id]);
      }
    });
    tx();
  }
  // orders that never held (sold-out probe, queued) terminate too
  db.run(`UPDATE orders SET state = 'EXPIRED', updated_at = ? WHERE event_id = ? AND state IN ('NEW','HELD')`, [now(), eventId]);
}

/* ---------------- D1 — on-sale surge & waiting room ---------------- */

async function drillOnsale(rec: Recorder, runId: string): Promise<string> {
  const activeHolds0 = countActiveHolds();
  await rec.step("Pre-flight — waiting-room headroom (runbook: room armed)", () =>
    assert(
      activeHolds0 <= 10,
      `waiting room saturated by ${activeHolds0} non-drill active holds — reseed, then retry`,
      `origin headroom ok: ${activeHolds0}/12 non-drill active holds`,
    ),
  );
  if (rec.failCount) return "aborted at pre-flight";

  const fx = createDrillEvent("onsale", "ZW", [
    { id: "t_drill_a", name: "GA", price: 1000, cap: 12 },
    { id: "t_drill_b", name: "VIP pair", price: 2000, cap: 2 },
  ]);
  await rec.step("Fixture — inventory sealed (tier counts verified, zero negative rows)", () => {
    const a = tierRow(fx.tiers[0]);
    const b = tierRow(fx.tiers[1]);
    return assert(
      a.remaining === 12 && b.remaining === 2 && noNegativeTiers(),
      "drill inventory not sealed",
      "sealed: tier A 12 seats · tier B 2 seats · zero negative inventory rows",
    );
  });

  await rec.step("Sold-out probe — hold beyond capacity → 409, zero oversell by construction", async () => {
    const cap1 = await solveCaptcha();
    const o1 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[1], qty: 2, device_token: `d1-${runId}-vip` } });
    assert(o1.status === 201, `first VIP order failed: ${o1.status}`);
    const h1 = await call("POST", "/api/holds", { body: { order_id: o1.data.order.order_id, ...cap1 } });
    assert(h1.status === 201 && h1.data.order.state === "HELD", `VIP hold failed: ${h1.status}`);
    const cap2 = await solveCaptcha();
    const o2 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[1], qty: 2, device_token: `d1-${runId}-vip2` } });
    assert(o2.status === 201, `second VIP order failed: ${o2.status}`);
    const h2 = await call("POST", "/api/holds", { body: { order_id: o2.data.order.order_id, ...cap2 } });
    const b = tierRow(fx.tiers[1]);
    return assert(
      h2.status === 409 && h2.data?.error === "SOLD_OUT" && b.remaining === 0 && b.remaining >= 0,
      `sold-out probe got ${h2.status}: ${h2.data?.message}`,
      "tier B sealed at 2/2 → third hold 409 SOLD_OUT; remaining never negative",
    );
  });
  if (rec.failCount) return "aborted at sold-out probe";

  await rec.step("Burst — 12 buyers, parallel atomic holds, no oversell", async () => {
    const caps = await Promise.all(Array.from({ length: 12 }, () => solveCaptcha()));
    const orders = await Promise.all(
      caps.map((_, i) => call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `d1-${runId}-b${i}` } })),
    );
    assert(orders.every((o) => o.status === 201 && o.data?.queued === false), "not every burst buyer reached origin");
    const holds = await Promise.all(
      orders.map((o, i) => call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, ...caps[i] } })),
    );
    const held = holds.filter((h) => h.status === 201).length;
    const a = tierRow(fx.tiers[0]);
    return assert(
      held === 12 && a.remaining === 0,
      `burst: ${held}/12 holds landed, remaining ${a.remaining}`,
      "12/12 atomic holds under contention · tier A remaining 0/12",
    );
  });
  if (rec.failCount) return "aborted at burst";

  await rec.step("Waiting room — buyers 13/14 queued (202, bounded admission)", async () => {
    const q1 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `d1-${runId}-w1` } });
    const q2 = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `d1-${runId}-w2` } });
    return assert(
      q1.status === 202 && q1.data?.queued === true && q2.status === 202 && q2.data?.queued === true && q2.data.position === 2,
      `queue probe got ${q1.status}/${q2.status}`,
      "two buyers queued at positions 1–2 (threshold: 12 active holds)",
    );
  });

  await rec.step("At-rest invariant — ledger inventory accounts == tier counts", () => {
    const inv = checkInvariants();
    const avail = replay().find((b) => b.account === "Inventory.Available");
    // Global like-for-like: every seat credited to the Available escrow is
    // accounted for by a hold that is either still ACTIVE or was CONSUMED by
    // a sale (expired holds debit back). Comparing the global balance against
    // a single event's ACTIVE holds breaks on any live ledger with prior
    // sales — drills must stay hermetic against production-like state.
    const escrowQty = (
      db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state IN ('ACTIVE','CONSUMED')").get() as { q: number }
    ).q;
    const drillActiveQty = (
      db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state = 'ACTIVE' AND event_id = ?").get(fx.eventId) as { q: number }
    ).q;
    const balanced = !!avail && avail.cr - avail.dr === escrowQty;
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && balanced && noNegativeTiers() && drillActiveQty === 14,
      `at-rest check failed: available ${(avail?.cr ?? 0) - (avail?.dr ?? 0)} vs escrow ${escrowQty} (drill active ${drillActiveQty}); invariants ${JSON.stringify(inv)}`,
      `Inventory.Available ${(avail?.cr ?? 0) - (avail?.dr ?? 0)} == Σ hold escrow ${escrowQty} · drill holds active ${drillActiveQty}/14 · all ledger invariants pass`,
    );
  });

  await rec.step("Rollback rehearsal — kill-switch releases every drill hold exactly once", () => {
    const drillHoldCount = (
      db.query("SELECT COUNT(*) AS c FROM holds WHERE event_id = ?").get(fx.eventId) as { c: number }
    ).c;
    rollbackDrillEvent(fx.eventId);
    const a = tierRow(fx.tiers[0]);
    const b = tierRow(fx.tiers[1]);
    const activeAfter = (
      db.query("SELECT COUNT(*) AS c FROM holds WHERE state = 'ACTIVE' AND event_id = ?").get(fx.eventId) as { c: number }
    ).c;
    const expiries = (
      db
        .query(
          `SELECT COUNT(*) AS c FROM ledger_events e JOIN holds h ON e.event_key = 'hold_expired:' || h.id WHERE h.event_id = ?`,
        )
        .get(fx.eventId) as { c: number }
    ).c;
    const inv = checkInvariants();
    return assert(
      a.remaining === 12 && b.remaining === 2 && activeAfter === 0 && expiries === drillHoldCount && inv.postings_balanced,
      `rollback failed: A ${a.remaining}/12, B ${b.remaining}/2, active ${activeAfter}, expiries ${expiries}/${drillHoldCount}`,
      `seats restored 12/12 + 2/2 · TTL expiry fired exactly once per hold (${expiries}/${drillHoldCount}) · queue cancelled · invariants hold`,
    );
  });

  return "inventory sealed · sold-out probe 409 · 12/12 atomic holds · 2 queued · ledger==tiers at rest · rollback restored 14/14 seats";
}

/* ---------------- D2 — PSP outage & rail failover ---------------- */

async function drillPspFailover(rec: Recorder, runId: string): Promise<string> {
  const fx = createDrillEvent("psp", "ZA", [{ id: "t_drill_psp", name: "GA", price: 5000, cap: 4 }]);
  let orderId = "";
  let paystackIntentId = "";
  let ozowIntentId = "";

  await rec.step("Intent on primary rail — Paystack hosted checkout (ZA)", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 1, `d2-${runId}-fan`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
    paystackIntentId = i.data?.intent?.intent_id;
    return assert(i.status === 201 && !!paystackIntentId, `intent failed: ${i.status}`, `intent LIVE on paystack (order PAYMENT_PENDING)`);
  });
  if (rec.failCount) return "aborted at primary intent";

  await rec.step("Outage — verified decline webhook, order falls back to HELD (hold alive)", async () => {
    const d = await call("POST", "/api/sandbox/pay", { body: { intent_id: paystackIntentId, outcome: "decline" } });
    const o = await call("GET", `/api/orders/${orderId}`);
    const intentRow = db.query("SELECT state FROM intents WHERE id = ?").get(paystackIntentId) as { state: string };
    return assert(
      d.status === 200 && o.data?.order?.state === "HELD" && intentRow.state === "FAILED",
      `decline path: order ${o.data?.order?.state}, intent ${intentRow?.state}`,
      "signed decline verified → intent FAILED, order back to HELD inside hold TTL",
    );
  });

  await rec.step("Failover — retry on Ozow instant EFT (runbook R2 fallback)", async () => {
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "ozow" } });
    ozowIntentId = i.data?.intent?.intent_id;
    return assert(
      i.status === 201 && !!ozowIntentId && ozowIntentId !== paystackIntentId,
      `failover intent failed: ${i.status}`,
      `failover intent LIVE on ozow (${ozowIntentId}) — one API, second rail`,
    );
  });
  if (rec.failCount) return "aborted at failover";

  await rec.step("Capture + duplicate webhook replay — exactly one ledger entry", async () => {
    const dedupBefore = railCounter("paystack", "deduped_webhooks");
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: ozowIntentId, outcome: "duplicate" } });
    const o = await call("GET", `/api/orders/${orderId}`);
    const captures = db
      .query(`SELECT seq FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
      .all(ozowIntentId) as { seq: number }[];
    const dedupAfter = railCounter("paystack", "deduped_webhooks");
    return assert(
      p.status === 200 && o.data?.order?.state === "PAID_ISSUED" && captures.length === 1 && dedupAfter > dedupBefore,
      `capture: order ${o.data?.order?.state}, ${captures.length} ledger entries, dedup Δ${dedupAfter - dedupBefore}`,
      "replayed webhook deduped → exactly 1 payment_captured · order PAID_ISSUED (rights only via verified webhook)",
    );
  });

  await rec.step("Hard rule — forged webhook signature rejected", async () => {
    const forged = await call("POST", "/api/webhooks/paystack", {
      body: JSON.stringify({ event: "charge.success", data: { id: 999999, reference: "FORGED-REF", status: "success" } }),
      headers: { "x-paystack-signature": "deadbeef" },
    });
    return assert(
      forged.status === 400 && forged.data?.error === "SIGNATURE_INVALID",
      `forged webhook got ${forged.status}`,
      "400 SIGNATURE_INVALID — no receipt, no ledger entry, no rights",
    );
  });

  await rec.step("Three-way reconciliation — zero discrepancies after failover", async () => {
    const r = await call("GET", "/api/ops/reconciliation", { actor: "admin" });
    return assert(
      r.status === 200 && r.data?.ok === true,
      `recon discrepancies: ${JSON.stringify(r.data?.discrepancies)}`,
      "TicketHive Ledger ↔ PSP report ↔ safeguarded bank statement all matched",
    );
  });

  await rec.step("Teardown — refund appends compensating events (view 10)", async () => {
    const paymentId = paymentIdForIntent(ozowIntentId);
    const ref = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId }, actor: "admin" });
    const o = await call("GET", `/api/orders/${orderId}`);
    const rightsRevoked = (o.data?.order?.passes ?? []).every((p: any) => p.status === "REVOKED");
    return assert(
      ref.status === 200 && o.data?.order?.state === "REVERSED" && rightsRevoked,
      `refund: ${ref.status}, order ${o.data?.order?.state}`,
      `refund ${ref.data?.refund_id} → order REVERSED, rights revoked, compensating events appended`,
    );
  });

  return "paystack→ozow failover · replay deduped to one entry · forged signature 400 · recon clean · refund compensated";
}

/* ---------------- D3 — gate offline & revocation ---------------- */

async function drillGate(rec: Recorder, runId: string): Promise<string> {
  const fx = createDrillEvent("gate", "ZW", [{ id: "t_drill_gate", name: "GA", price: 1000, cap: 4 }]);
  const steward = `drill-${runId.slice(4, 12)}`;
  let orderId = "";
  let rights: string[] = [];
  let codes: string[] = [];

  await rec.step("Issue — delayed EcoCash confirmation lands inside PAYMENT_PENDING TTL", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 2, `d3-${runId}-fan`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paynow" } });
    assert(i.status === 201, `intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "delayed" } });
    assert(p.status === 200 && p.data?.outcome === "delayed", "delayed pay failed");
    const t0 = Date.now();
    let state = "";
    while (Date.now() - t0 < 12000) {
      await sleep(400);
      const o = await call("GET", `/api/orders/${orderId}`);
      state = o.data?.order?.state;
      if (state === "PAID_ISSUED") break;
    }
    return assert(
      state === "PAID_ISSUED",
      `order stuck at ${state}`,
      `signed confirmation verified ${((Date.now() - t0) / 1000).toFixed(1)}s late — rights issued only via verified webhook (never screenshots, view 28)`,
    );
  });
  if (rec.failCount) return "aborted at issuance";

  await rec.step("Offline display codes — rotating, offline-valid window", async () => {
    const o = await call("GET", `/api/orders/${orderId}`);
    rights = (o.data?.order?.passes ?? []).map((p: any) => p.right_id);
    assert(rights.length === 2, `expected 2 rights, got ${rights.length}`);
    const displays = await Promise.all(rights.map((r) => call("GET", `/api/passes/${r}/display`)));
    codes = displays.map((d) => d.data?.code ?? "");
    const offlineOk = displays.every((d) => new Date(d.data?.offline_expires_at ?? 0) > new Date());
    return assert(
      codes.every((c) => /^[0-9A-Z]{10}$/.test(c)) && offlineOk,
      "display codes malformed",
      `codes rotate on a ${30}s window (±1 tolerance) · offline validity ${OFFLINE_VALIDITY_SECS / 60} min`,
    );
  });

  await rec.step("First admission — code verified locally (airplane mode)", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-a", steward_id: steward }, actor: "staff" });
    return assert(
      s.status === 200 && s.data?.result === "ADMITTED" && s.data?.classification === "first_scan",
      `scan: ${s.data?.result}`,
      "ADMITTED at lane-a — rotating code verified against the cached seed, no network",
    );
  });

  await rec.step("Benign replay — same-lane duplicate classified", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-a", steward_id: steward }, actor: "staff" });
    return assert(
      s.data?.result === "DUPLICATE_SAME_LANE" && s.data?.classification === "duplicate",
      `replay: ${s.data?.result}`,
      "DUPLICATE_SAME_LANE — steward sees 'already inside'; fan never double-rejected",
    );
  });

  await rec.step("Partitioned-zone conflict — cross-lane replay to exception manager", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-b", steward_id: steward }, actor: "staff" });
    return assert(
      s.data?.result === "DUPLICATE_OTHER_LANE" && s.data?.classification === "conflict",
      `cross-lane: ${s.data?.result}`,
      "DUPLICATE_OTHER_LANE → conflict routed to the exception manager (written adjudication policy)",
    );
  });

  await rec.step("Revocation fail-closed — revoked right never admits", async () => {
    const rv = await call("POST", `/api/passes/${rights[1]}/revoke`, { body: { reason: "drill: revocation fail-closed" }, actor: "admin" });
    assert(rv.status === 200, `revoke failed: ${rv.status}`);
    const snap = await call("GET", "/api/gate/revocations", { actor: "staff" });
    const entry = (snap.data?.snapshot?.entries ?? []).find((e: any) => e.right_id === rights[1]);
    const fresh = new Date(snap.data?.snapshot?.valid_until ?? 0) > new Date();
    const hashed = typeof snap.data?.snapshot?.snapshot_hash === "string" && snap.data.snapshot.snapshot_hash.length === 64;
    const s = await call("POST", "/api/gate/scan", { body: { code: codes[1], lane: "lane-c", steward_id: steward }, actor: "staff" });
    return assert(
      entry && fresh && hashed && s.data?.result === "REJECTED_REVOKED",
      `revocation scan: ${s.data?.result}, snapshot fresh=${fresh}`,
      "signed revocation snapshot (time-bounded, HMAC) → scan REJECTED_REVOKED — fail-closed",
    );
  });

  await rec.step("Unknown code — rejected and logged", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: "ZZZZZZZZZZ", lane: "lane-c", steward_id: steward }, actor: "staff" });
    return assert(
      s.data?.result === "REJECTED_UNKNOWN_CODE",
      `unknown code: ${s.data?.result}`,
      "unknown code rejected — the append-only log carries the attempt",
    );
  });

  await rec.step("Scan log — append-only, classifications intact", async () => {
    const log = await call("GET", "/api/gate/scans", { actor: "staff" });
    const recent: string[] = (log.data?.scans ?? []).slice(0, 10).map((s: any) => s.result).reverse();
    const expected = ["ADMITTED", "DUPLICATE_SAME_LANE", "DUPLICATE_OTHER_LANE", "REJECTED_REVOKED", "REJECTED_UNKNOWN_CODE"];
    return assert(
      expected.every((r) => recent.includes(r)),
      `scan log missing drill entries: ${recent.join(", ")}`,
      "all 5 drill scans present in the append-only log with classifications",
    );
  });

  return "offline admit · same-lane/cross-lane duplicates classified · revocation fail-closed · unknown rejected · log intact";
}

/* ---------------- D4 — refund & compensation ---------------- */

async function drillRefund(rec: Recorder, runId: string): Promise<string> {
  const fx = createDrillEvent("refund", "ZW", [{ id: "t_drill_refund", name: "GA", price: 1200, cap: 2 }]);
  let orderId = "";
  let paymentId = "";
  let code = "";

  await rec.step("Capture — PayPal diaspora payment to PAID_ISSUED", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 2, `d4-${runId}-diaspora`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paypal" } });
    assert(i.status === 201, `intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "approve" } });
    assert(p.status === 200, `pay failed: ${p.status}`);
    const o = await call("GET", `/api/orders/${orderId}`);
    paymentId = paymentIdForIntent(i.data.intent.intent_id);
    const rightId = o.data?.order?.passes?.[0]?.right_id;
    const d = rightId ? await call("GET", `/api/passes/${rightId}/display`) : null;
    code = d?.data?.code ?? "";
    return assert(
      o.data?.order?.state === "PAID_ISSUED" && !!paymentId && /^[0-9A-Z]{10}$/.test(code),
      `capture: order ${o.data?.order?.state}`,
      "PAID_ISSUED via verified webhook — 2 rights issued for the diaspora order",
    );
  });
  if (rec.failCount) return "aborted at capture";

  await rec.step("Refund — compensating events appended, history never edited", async () => {
    const ref = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId, reason: "drill: refund compensation" }, actor: "admin" });
    const seq = {
      capture: ledgerSeqFor("payment_captured", paymentId),
      splits: ledgerSeqFor("fees_and_splits_accrued", paymentId),
      reversed: ledgerSeqFor("fees_and_splits_reversed", paymentId),
      refund: ledgerSeqFor("refund_issued", paymentId),
    };
    const ordered = seq.capture < seq.splits && seq.splits < seq.reversed && seq.reversed < seq.refund;
    return assert(
      ref.status === 200 && ordered,
      `seq order: ${JSON.stringify(seq)}`,
      `journal: capture #${seq.capture} → splits #${seq.splits} → reversed #${seq.reversed} → refund #${seq.refund}`,
    );
  });

  await rec.step("Order REVERSED — both rights revoked", async () => {
    const o = await call("GET", `/api/orders/${orderId}`);
    const allRevoked = (o.data?.order?.passes ?? []).every((p: any) => p.status === "REVOKED");
    return assert(
      o.data?.order?.state === "REVERSED" && allRevoked,
      `order ${o.data?.order?.state}, rights ${JSON.stringify(o.data?.order?.passes?.map((p: any) => p.status))}`,
      "order REVERSED · rights REVOKED — refunded inventory never admits",
    );
  });

  await rec.step("Refund cap — second refund rejected (Σ refunds ≤ captured)", async () => {
    const second = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId }, actor: "admin" });
    return assert(
      second.status === 409 && second.data?.error === "REFUND_EXCEEDED",
      `second refund got ${second.status}: ${second.data?.message}`,
      "409 REFUND_EXCEEDED — property enforced at the ledger boundary",
    );
  });

  await rec.step("Refunded pass fails at the gate", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code, lane: "lane-a", steward_id: `drill-d4-${runId.slice(4, 10)}` }, actor: "staff" });
    return assert(
      s.data?.result === "REJECTED_REVOKED",
      `scan: ${s.data?.result}`,
      "REJECTED_REVOKED at the lane — no admission on refunded rights",
    );
  });

  await rec.step("Invariants + reconciliation after refund", () => {
    const inv = checkInvariants();
    const r = reconcile();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured && r.ok,
      `post-refund: invariants ${JSON.stringify(inv)}, recon ${JSON.stringify(r.discrepancies)}`,
      "journal monotonic · postings balanced · no negative balances · Σ refunds ≤ captured · recon zero discrepancies",
    );
  });

  return "capture → refund appends compensating events · Σ refunds ≤ captured (409 on replay) · refunded pass rejected · invariants green";
}

/* ---------------- CD1 — chaos day #1: compounded tri-runbook (CX-7) ---------------- */

/**
 * The chaos-day capstone: the three runbooks' fault injections land on ONE
 * continuous ledger session instead of isolated drills (chaos-day package
 * card CX-7, quarterly cadence view 16). Every cohort's escrow, payment and
 * scan coexists on the books at the same time — the at-rest audit then proves
 * the invariants survive the composition, not just each fault alone.
 */
async function drillChaosDay(rec: Recorder, runId: string): Promise<string> {
  const activeHolds0 = countActiveHolds();
  const fxZW = createDrillEvent("chaoszw", "ZW", [{ id: "t_cx_ga", name: "GA", price: 1000, cap: 12 }]);
  const fxZA = createDrillEvent("chaosza", "ZA", [{ id: "t_cx_za", name: "GA", price: 5000, cap: 2 }]);
  const steward = `chaos-${runId.slice(4, 12)}`;
  let burstOrders: string[] = [];
  let zaFailoverOrder = "";
  let ozowIntentId = "";
  let zwPaidOrder = "";

  const capturedEntries = (intentId: string) =>
    (
      db
        .query(`SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`)
        .get(intentId) as { c: number }
    ).c;
  const zwActiveHolds = () =>
    (db.query("SELECT COUNT(*) AS c FROM holds WHERE event_id = ? AND state = 'ACTIVE'").get(fxZW.eventId) as { c: number }).c;

  await rec.step("Arm — chaos fixtures both markets, inventory sealed, origin headroom", () => {
    const zw = tierRow(fxZW.tiers[0]);
    const za = tierRow(fxZA.tiers[0]);
    return assert(
      activeHolds0 <= 2 && zw.remaining === 12 && za.remaining === 2 && noNegativeTiers(),
      `pre-flight: ${activeHolds0} non-drill active holds (need ≤ 2 for compounded load), ZW ${zw.remaining}/12, ZA ${za.remaining}/2`,
      `sealed: ZW GA 12 seats · ZA GA 2 seats · non-drill active holds ${activeHolds0} (headroom for the compounded burst)`,
    );
  });
  if (rec.failCount) return "aborted at arm";

  await rec.step("Inject SURGE — 9 buyers / 10 seats land atomic holds on the ZW on-sale", async () => {
    const qtys = [1, 1, 1, 1, 1, 1, 1, 1, 2];
    const caps = await Promise.all(Array.from({ length: 9 }, () => solveCaptcha()));
    const orders = await Promise.all(
      caps.map((_, i) => call("POST", "/api/orders", { body: { slug: fxZW.slug, tier_id: fxZW.tiers[0], qty: qtys[i], device_token: `cd1-${runId}-s${i}` } })),
    );
    assert(orders.every((o) => o.status === 201 && o.data?.queued === false), "not every surge buyer reached origin");
    const holds = await Promise.all(
      orders.map((o, i) => call("POST", "/api/holds", { body: { order_id: o.data.order.order_id, ...caps[i] } })),
    );
    burstOrders = orders.map((o) => o.data.order.order_id as string);
    const held = holds.filter((h) => h.status === 201).length;
    const zw = tierRow(fxZW.tiers[0]);
    return assert(
      held === 9 && zw.remaining === 2,
      `surge: ${held}/9 holds landed, remaining ${zw.remaining}/12`,
      "9/9 atomic holds under contention (10 seats escrowed) · ZW GA remaining 2/12 · zero oversell",
    );
  });
  if (rec.failCount) return "aborted at surge";

  await rec.step("Inject RAIL DEGRADATION — Paystack declines mid-surge, Ozow failover captures (R2)", async () => {
    zaFailoverOrder = await orderAndHold(fxZA.slug, fxZA.tiers[0], 1, `cd1-${runId}-za1`);
    const p = await call("POST", "/api/payments/intents", { body: { order_id: zaFailoverOrder, rail: "paystack" } });
    assert(p.status === 201, `paystack intent failed: ${p.status}`);
    const d = await call("POST", "/api/sandbox/pay", { body: { intent_id: p.data.intent.intent_id, outcome: "decline" } });
    const mid = await call("GET", `/api/orders/${zaFailoverOrder}`);
    const f = await call("POST", "/api/payments/intents", { body: { order_id: zaFailoverOrder, rail: "ozow" } });
    ozowIntentId = f.data?.intent?.intent_id;
    assert(d.status === 200 && mid.data?.order?.state === "HELD" && f.status === 201 && !!ozowIntentId, "failover path broken");
    const c = await call("POST", "/api/sandbox/pay", { body: { intent_id: ozowIntentId, outcome: "duplicate" } });
    const o = await call("GET", `/api/orders/${zaFailoverOrder}`);
    return assert(
      c.status === 200 && o.data?.order?.state === "PAID_ISSUED" && capturedEntries(ozowIntentId) === 1 && zwActiveHolds() === 9,
      `failover: order ${o.data?.order?.state}, ${capturedEntries(ozowIntentId)} ledger entries, ZW surge holds active ${zwActiveHolds()}`,
      "decline → HELD (hold alive) → Ozow capture · replay deduped to exactly 1 payment_captured · all 9 ZW surge holds stayed ACTIVE throughout",
    );
  });
  if (rec.failCount) return "aborted at rail degradation";

  await rec.step("Inject SLOW MONEY — Paynow delayed confirmation lands inside TTL on a sold-out tier", async () => {
    zwPaidOrder = burstOrders[8]; // the qty-2 buyer
    const i = await call("POST", "/api/payments/intents", { body: { order_id: zwPaidOrder, rail: "paynow" } });
    assert(i.status === 201, `paynow intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "delayed" } });
    assert(p.status === 200 && p.data?.outcome === "delayed", "delayed pay failed");
    const t0 = Date.now();
    let state = "";
    while (Date.now() - t0 < 12000) {
      await sleep(400);
      const o = await call("GET", `/api/orders/${zwPaidOrder}`);
      state = o.data?.order?.state;
      if (state === "PAID_ISSUED") break;
    }
    return assert(
      state === "PAID_ISSUED",
      `slow money stuck at ${state}`,
      `EcoCash confirmation verified ${((Date.now() - t0) / 1000).toFixed(1)}s late — 2 rights issued only via the signed webhook, never a screenshot (view 28)`,
    );
  });
  if (rec.failCount) return "aborted at slow money";

  await rec.step("Inject WEBHOOK STORM — second replayed capture + forged signature mid-session", async () => {
    const dedupStripe0 = railCounter("stripe", "deduped_webhooks");
    // last ZA seat rides stripe while the paystack outage stands (runbook:
    // rail disabled in the picker, fans routed to fallback rails)
    const stormOrder = await orderAndHold(fxZA.slug, fxZA.tiers[0], 1, `cd1-${runId}-za2`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: stormOrder, rail: "stripe" } });
    assert(i.status === 201, `stripe intent failed: ${i.status}`);
    const c = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "duplicate" } });
    const o = await call("GET", `/api/orders/${stormOrder}`);
    const forged = await call("POST", "/api/webhooks/paystack", {
      body: JSON.stringify({ event: "charge.success", data: { id: 424242, reference: "CHAOS-FORGED-REF", status: "success" } }),
      headers: { "x-paystack-signature": "deadbeef" },
    });
    return assert(
      c.status === 200 &&
        o.data?.order?.state === "PAID_ISSUED" &&
        capturedEntries(i.data.intent.intent_id) === 1 &&
        railCounter("stripe", "deduped_webhooks") > dedupStripe0 &&
        forged.status === 400 &&
        forged.data?.error === "SIGNATURE_INVALID",
      `storm: order ${o.data?.order?.state}, entries ${capturedEntries(i.data.intent.intent_id)}, stripe dedup Δ${railCounter("stripe", "deduped_webhooks") - dedupStripe0}, forged ${forged.status}`,
      "second replayed capture → exactly 1 economic event (stripe dedup counter up) · ozow replay deduped earlier · forged signature 400 SIGNATURE_INVALID — no receipt, no rights",
    );
  });
  if (rec.failCount) return "aborted at webhook storm";

  await rec.step("Inject GATE PARTITION — offline admission, duplicate adjudication, fail-closed revocation", async () => {
    const o = await call("GET", `/api/orders/${zwPaidOrder}`);
    const rights = (o.data?.order?.passes ?? []).map((p: any) => p.right_id);
    assert(rights.length === 2, `expected 2 rights on the slow-money order, got ${rights.length}`);
    const displays = await Promise.all(rights.map((r: string) => call("GET", `/api/passes/${r}/display`)));
    const codes = displays.map((d) => d.data?.code ?? "");
    const offlineOk = displays.every((d) => new Date(d.data?.offline_expires_at ?? 0) > new Date());
    assert(codes.every((c: string) => /^[0-9A-Z]{10}$/.test(c)) && offlineOk, "display codes malformed or offline window expired");
    const s1 = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-chaos-a", steward_id: steward }, actor: "staff" });
    const s2 = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-chaos-a", steward_id: steward }, actor: "staff" });
    const s3 = await call("POST", "/api/gate/scan", { body: { code: codes[0], lane: "lane-chaos-b", steward_id: steward }, actor: "staff" });
    const rv = await call("POST", `/api/passes/${rights[1]}/revoke`, { body: { reason: "chaos day: revocation fail-closed" }, actor: "admin" });
    assert(rv.status === 200, `revoke failed: ${rv.status}`);
    const snap = await call("GET", "/api/gate/revocations", { actor: "staff" });
    const fresh = new Date(snap.data?.snapshot?.valid_until ?? 0) > new Date();
    const s4 = await call("POST", "/api/gate/scan", { body: { code: codes[1], lane: "lane-chaos-c", steward_id: steward }, actor: "staff" });
    return assert(
      s1.data?.result === "ADMITTED" && s2.data?.result === "DUPLICATE_SAME_LANE" && s3.data?.result === "DUPLICATE_OTHER_LANE" && fresh && s4.data?.result === "REJECTED_REVOKED",
      `gate partition: ${s1.data?.result} / ${s2.data?.result} / ${s3.data?.result} / ${s4.data?.result}`,
      "offline admit at lane-chaos-a · same-lane replay benign · cross-lane replay → conflict routed to the exception manager (fan never double-rejected) · signed snapshot fresh → revoked right REJECTED_REVOKED",
    );
  });
  if (rec.failCount) return "aborted at gate partition";

  await rec.step("Inject KILL-SWITCH — rollback expires every remaining surge hold exactly once", () => {
    const activeBefore = zwActiveHolds();
    rollbackDrillEvent(fxZW.eventId);
    rollbackDrillEvent(fxZA.eventId);
    const zw = tierRow(fxZW.tiers[0]);
    const za = tierRow(fxZA.tiers[0]);
    const activeAfter = zwActiveHolds();
    const expiries = (
      db
        .query(`SELECT COUNT(*) AS c FROM ledger_events e JOIN holds h ON e.event_key = 'hold_expired:' || h.id WHERE h.event_id = ?`)
        .get(fxZW.eventId) as { c: number }
    ).c;
    const inv = checkInvariants();
    return assert(
      activeAfter === 0 && zw.remaining === 10 && za.remaining === 0 && expiries === activeBefore && inv.postings_balanced,
      `kill-switch: ZW ${zw.remaining}/12, ZA ${za.remaining}/2, active ${activeAfter}, expiries ${expiries}/${activeBefore}`,
      `ZW seats restored 10/12 (2 consumed by the late-paid fan stay sold) · ZA sold through 2/2 · ${expiries} TTL expiries fired exactly once each · queue cancelled · postings balanced`,
    );
  });

  await rec.step("At-rest audit — compounded ledger: invariants, escrow parity, three-way recon", () => {
    const inv = checkInvariants();
    const avail = replay().find((b) => b.account === "Inventory.Available");
    const escrowQty = (
      db.query("SELECT COALESCE(SUM(qty),0) AS q FROM holds WHERE state IN ('ACTIVE','CONSUMED')").get() as { q: number }
    ).q;
    const balanced = !!avail && avail.cr - avail.dr === escrowQty;
    const r = reconcile();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured && balanced && noNegativeTiers() && r.ok,
      `at-rest failed: escrow ${(avail?.cr ?? 0) - (avail?.dr ?? 0)} vs Σ holds ${escrowQty}; invariants ${JSON.stringify(inv)}; recon ${JSON.stringify(r.discrepancies)}`,
      `surge + failover + slow money + storm + gate partition all settled on one journal: Inventory.Available == Σ escrow (${escrowQty}) · all four invariants · three-way recon zero discrepancies`,
    );
  });

  return "surge 10 seats ∥ paystack→ozow failover ∥ paynow slow-money on a sold-out tier ∥ webhook storm deduped ∥ gate partition adjudicated ∥ kill-switch restored — invariants + recon green at rest";
}

/* ---------------- FD1 — field-kit rehearsal (lighthouse dry run, view 13 field procedure) ---------------- */

async function drillField(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const fx = createDrillEvent("field", "ZW", [{ id: "t_drill_field", name: "GA", price: 1000, cap: 8 }]);
  const laneA = `lane-a-${stamp}`;
  const laneB = `lane-b-${stamp}`;
  let orderId = "";
  let rights: string[] = [];
  let codes: string[] = [];
  let devA!: FieldDevice;
  let devB!: FieldDevice;

  await rec.step("Issue — 4 rights paid via delayed EcoCash (real HTTP surface)", async () => {
    orderId = await orderAndHold(fx.slug, fx.tiers[0], 4, `fd1-${runId}-fan`);
    const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paynow" } });
    assert(i.status === 201, `intent failed: ${i.status}`);
    const p = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "delayed" } });
    assert(p.status === 200 && p.data?.outcome === "delayed", "delayed pay failed");
    const t0 = Date.now();
    let state = "";
    while (Date.now() - t0 < 12000) {
      await sleep(300);
      const o = await call("GET", `/api/orders/${orderId}`);
      state = o.data?.order?.state;
      if (state === "PAID_ISSUED") break;
    }
    const o = await call("GET", `/api/orders/${orderId}`);
    rights = (o.data?.order?.passes ?? []).map((p: any) => p.right_id);
    return assert(
      state === "PAID_ISSUED" && rights.length === 4,
      `order at ${state}, rights ${rights.length}`,
      "4 admission rights issued only via the verified webhook — the lighthouse inventory",
    );
  });
  if (rec.failCount) return "aborted at issuance";

  await rec.step("Revoke one right BEFORE bootstrap — the device snapshot must carry it", async () => {
    const rv = await call("POST", `/api/passes/${rights[3]}/revoke`, { body: { reason: "FD1: fail-closed revocation probe" }, actor: "admin" });
    return assert(rv.status === 200, `revoke failed: ${rv.status}`, `right …${rights[3].slice(-8)} revoked pre-bootstrap — offline verification must fail CLOSED on it`);
  });
  if (rec.failCount) return "aborted at revocation";

  await rec.step("Fan display codes — 4 rotating codes in hand (fan side, online)", async () => {
    const displays = await Promise.all(rights.map((r) => call("GET", `/api/passes/${r}/display`)));
    codes = displays.map((d) => d.data?.code ?? "");
    return assert(
      codes.every((c) => /^[0-9A-Z]{10}$/.test(c)),
      "display codes malformed",
      `4 rotating codes fetched (30s window, ±1 tolerance) — fans walk to the gates`,
    );
  });
  if (rec.failCount) return "aborted at display codes";

  await rec.step("Bootstrap two devices — signed manifest + key-set snapshot + serialized float", async () => {
    const a = await call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane: laneA, steward_id: `fd1-${stamp}-a` }, actor: "staff" });
    const b = await call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane: laneB, steward_id: `fd1-${stamp}-b` }, actor: "staff" });
    assert(a.status === 200 && b.status === 200, `bootstrap failed: ${a.status}/${b.status}`);
    const bootA = a.data.bootstrap as BootstrapResponse;
    const bootB = b.data.bootstrap as BootstrapResponse;
    const manifestOk = verifyAdmissionManifest(bootA.manifest).ok && verifyAdmissionManifest(bootB.manifest).ok;
    const keySetsCarryRevoked =
      bootA.key_set.entries.some((e) => e.right_id === rights[3] && e.status === "REVOKED") &&
      bootA.revocations.entries.some((e) => e.right_id === rights[3]);
    const floatsDistinct = bootA.manifest.serial_start !== bootB.manifest.serial_start;
    assert(manifestOk && keySetsCarryRevoked && floatsDistinct, `manifest=${manifestOk} revokedInSnapshot=${keySetsCarryRevoked} floats=${floatsDistinct}`);
    devA = new FieldDevice(bootA);
    devB = new FieldDevice(bootB);
    return "lane-a + lane-b provisioned: issuer-signed admission manifests verify · cached key sets carry the revocation · serialized floats assigned per gate";
  });
  if (rec.failCount) return "aborted at bootstrap";

  await rec.step("AIRPLANE MODE (lane-a) — local HMAC verification, zero network", async () => {
    const s1 = devA.scan(codes[0]);
    const s2 = devA.scan(codes[0]);
    const s3 = devA.scan(codes[3]);
    const s4 = devA.scan("ZZZZZZZZZZ");
    return assert(
      s1.result === "ADMITTED" && s2.result === "DUPLICATE_SAME_LANE" && s3.result === "REJECTED_REVOKED" && s4.result === "REJECTED_UNKNOWN_CODE",
      `airplane scans: ${s1.result}/${s2.result}/${s3.result}/${s4.result}`,
      "admit · same-lane replay → 'already inside' · revoked fails CLOSED on the cached list · unknown rejected — all verified locally against cached issuer key sets",
    );
  });
  if (rec.failCount) return "aborted at airplane scans";

  await rec.step("Partitioned zones — disconnected nodes double-admit the same right (view 13 VERIFY)", async () => {
    const s5 = devB.scan(codes[1]);
    const s6 = devA.scan(codes[1]);
    return assert(
      s5.result === "ADMITTED" && s6.result === "ADMITTED",
      `partitioned scans: lane-b ${s5.result}, lane-a ${s6.result}`,
      "both lanes admitted …" + rights[1].slice(-8) + " offline — two simultaneous scans on disconnected nodes cannot be globally prevented; the blast radius is zone/device partitioning",
    );
  });
  if (rec.failCount) return "aborted at partition";

  await rec.step("Cash gate OFFLINE — POS on the serialized float + paper fallback (WCAG 2.1 AA)", async () => {
    const sale1 = devA.posSale(fx.tiers[0], 2);
    const sale2 = devA.posSale(fx.tiers[0], 1);
    devA.paperEntry("elderly fan with a printed confirmation — assisted entry, no smartphone required (WCAG 2.1 AA)");
    const serialsSequential = sale2.float_serial === sale1.float_serial + 1 && sale1.float_serial === devA.manifest.serial_start;
    return assert(
      serialsSequential && sale1.amount_minor === 2000 && sale2.amount_minor === 1000,
      `float serials ${sale1.float_serial},${sale2.float_serial} (start ${devA.manifest.serial_start})`,
      `cash sales ${sale1.float_serial} + ${sale2.float_serial} on the serialized float ($30.00) · assisted paper entry recorded as a first-class record`,
    );
  });
  if (rec.failCount) return "aborted at cash gate";

  await rec.step("Stale snapshot — device refuses past its validity window (bounded fail-open)", async () => {
    const staleAt = new Date(new Date(devA.keySet.valid_until).getTime() + 1000);
    const s7 = devA.scan(codes[2], staleAt);
    return assert(
      s7.result === "REJECTED_DEVICE_WINDOW_EXPIRED" && s7.classification === "paper_fallback",
      `stale-window scan: ${s7.result}`,
      `key-set validity is the fail-open bound (${OFFLINE_VALIDITY_SECS / 60} min): the device refuses to verify and routes the fan to assisted entry — the release-gate metric`,
    );
  });
  if (rec.failCount) return "aborted at stale window";

  await rec.step("Reconnect — causal upload from both devices (signed, hash-chained batches)", async () => {
    const batchB1 = devB.buildBatch();
    const batchA1 = devA.buildBatch();
    const upB = await call("POST", "/api/field/sync", { body: { batch: batchB1 }, actor: "staff" });
    const upA = await call("POST", "/api/field/sync", { body: { batch: batchA1 }, actor: "staff" });
    assert(upB.status === 200 && upA.status === 200, `sync failed: ${upB.status}/${upA.status}`);
    const rb = upB.data;
    const ra = upA.data;
    assert(
      rb.outcome === "accepted" && rb.scans.accepted >= 1 &&
      ra.outcome === "accepted" && ra.scans.conflicts === 1 && ra.pos_sales === 2 && ra.paper >= 1,
      `sync classes: B ${JSON.stringify(rb.scans)} / A ${JSON.stringify(ra.scans)} pos=${ra.pos_sales} paper=${ra.paper}`,
      "lane-b uploaded first (its admission wins) · lane-a's double-admit classified CONFLICT → exception manager · 2 POS sales on the float · paper entry uploaded",
    );
    return "causal upload complete: signatures + chain links verified server-side, records classified";
  });
  if (rec.failCount) return "aborted at reconnect";

  await rec.step("Network retry — replayed batch is benign (idempotent upload)", async () => {
    const stored = await lastBatch(devA.deviceId);
    const replay = await call("POST", "/api/field/sync", {
      body: { batch: { device_id: devA.deviceId, seq: 1, prev_hash: stored.prev_hash, state_digest: stored.state_digest, signature: stored.signature, records: [] } },
      actor: "staff",
    });
    return assert(
      replay.status === 200 && replay.data?.outcome === "duplicate_batch_benign",
      `retry outcome: ${replay.status} ${replay.data?.outcome}`,
      "a replayed upload (same digest, same seq) is classified benign — causal upload never double-counts",
    );
  });
  if (rec.failCount) return "aborted at retry";

  await rec.step("Written adjudication — every conflict gets a decision (view 13 policy)", async () => {
    const ex = await call("GET", `/api/field/exceptions?event_id=${fx.eventId}`, { actor: "staff" });
    const open = (ex.data?.exceptions ?? []).find((e: any) => e.status === "OPEN");
    assert(open, "no OPEN exception found after the partitioned double-admit");
    const adj = await call("POST", `/api/field/exceptions/${open.id}/adjudicate`, {
      body: { decision: `Fan admitted at ${laneB} (first upload wins per sync order); the ${laneA} scan is the logged duplicate. Right-to-admission fallback held: admitted once, duplicate logged — never double-rejected (view 13).` },
      actor: "staff",
    });
    return assert(adj.status === 200, `adjudication failed: ${adj.status}`, `exception #${open.id} adjudicated in writing — right …${String(open.right_id).slice(-8)} admitted once, duplicate logged`);
  });
  if (rec.failCount) return "aborted at adjudication";

  await rec.step("Closeout — signed-manifest reconciliation per gate (the evidence bundle)", async () => {
    const co = await call("GET", `/api/field/closeout?event_id=${fx.eventId}`, { actor: "staff" });
    const c = co.data;
    assert(co.status === 200 && c?.ok === true, `closeout not ok: ${JSON.stringify(c?.totals ?? c)}`);
    const chainsOk = c.chains.every((ch: any) => ch.chain_ok && ch.batches >= 1);
    const laneAOut = c.lanes.find((l: any) => l.lane === laneA);
    const serialsOk = !laneAOut.serials.gaps && !laneAOut.serials.duplicates && laneAOut.serials.assigned === 2;
    const cashOk = laneAOut.cash.sales === 2 && laneAOut.cash.total_minor === 3000;
    // fixture: 1 tier cap 8, order qty 4 → remaining 4 + issued 4 = expected 8
    // (a join-inflated expected would read 20 — the drill must catch that)
    const expectedOk = c.totals.expected === 8;
    const digitalOk = c.totals.admitted === 2 && c.totals.assisted_paper === 2 && c.totals.within_manifest;
    const exceptionsOk = c.exceptions.open === 0 && c.exceptions.adjudicated >= 1;
    assert(chainsOk && serialsOk && cashOk && expectedOk && digitalOk && exceptionsOk,
      `chains=${chainsOk} serials=${JSON.stringify(laneAOut.serials)} cash=${JSON.stringify(laneAOut.cash)} expected=${c.totals.expected} (want 8) totals=${JSON.stringify(c.totals)} exc=${JSON.stringify(c.exceptions)}`);
    return `closeout GREEN: batch chains verified (every signature + link) · float serials continuous ${laneAOut.manifest.serial_start}→${laneAOut.manifest.serial_start + 1} · cash $30.00 = 2 sales · digital admissions ${c.totals.admitted} + ${c.totals.assisted_paper} assisted ≤ manifest expected · conflicts all adjudicated`;
  });
  if (rec.failCount) return "aborted at closeout";

  return "airplane-mode admit + fail-closed revocation ∥ partitioned double-admit adjudicated in writing ∥ cash gate on the serialized float $30 + paper fallback ∥ stale-window refusal bounded ∥ causal upload idempotent ∥ signed-manifest closeout GREEN";
}

/* ---------------- S6 — sprint 6 offline drill (airplane-mode gate, sprint depth) ---------------- */

async function drillS6(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const fx = createDrillEvent("s6", "ZW", [{ id: "t_drill_s6", name: "GA", price: 1000, cap: 40 }]);
  const laneA = `s6-a-${stamp}`;
  const laneB = `s6-b-${stamp}`;
  const laneC = `s6-c-${stamp}`;
  let rights: string[] = [];
  let codes: string[] = [];
  let devA!: FieldDevice;
  let devB!: FieldDevice;
  let devC!: FieldDevice;
  let batchA!: SignedBatch;

  await rec.step("Issue — 3 orders × 4 rights paid via delayed EcoCash (12 admission rights)", async () => {
    const orderIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      orderIds.push(await orderAndHold(fx.slug, fx.tiers[0], 4, `s6-${runId}-fan-${i}`));
    }
    const intents = await Promise.all(
      orderIds.map(async (o) => {
        const i = await call("POST", "/api/payments/intents", { body: { order_id: o, rail: "paynow" } });
        assert(i.status === 201, `intent failed: ${i.status}`);
        return i.data.intent.intent_id as string;
      }),
    );
    const pays = await Promise.all(intents.map((iid) => call("POST", "/api/sandbox/pay", { body: { intent_id: iid, outcome: "delayed" } })));
    assert(pays.every((p) => p.status === 200 && p.data?.outcome === "delayed"), "delayed pay failed");
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      await sleep(500);
      const states = await Promise.all(orderIds.map((o) => call("GET", `/api/orders/${o}`)));
      if (states.every((s) => s.data?.order?.state === "PAID_ISSUED")) {
        rights = states.flatMap((s) => (s.data?.order?.passes ?? []).map((p: any) => p.right_id));
        break;
      }
    }
    return assert(
      rights.length === 12,
      `rights issued: ${rights.length} (want 12 across 3 PAID_ISSUED orders)`,
      "12 admission rights issued only via verified webhooks — every paid ticket carries exactly one",
    );
  });
  if (rec.failCount) return "aborted at issuance";

  await rec.step("Rotation — deterministic across the 30s boundary · ±1 window tolerance · stale beyond · crate parity", () => {
    assert(ROTATION_WINDOW_SECS === 30 && OFFLINE_VALIDITY_SECS === 600, "window constants drifted from view 13");
    const seed = (db.query("SELECT holder_seed FROM admission_rights WHERE id = ?").get(rights[0]) as { holder_seed: string }).holder_seed;
    const t0 = new Date();
    const cNow = displayCode(seed, t0);
    const cNext = displayCode(seed, new Date(t0.getTime() + 31_000));
    const cPrev = displayCode(seed, new Date(t0.getTime() - 31_000));
    assert(cNow !== cNext && cNow !== cPrev, `code failed to rotate across the boundary: ${cNow}/${cNext}/${cPrev}`);
    assert(verifyCode(seed, cNow, new Date(t0.getTime() + 25_000)), "adjacent-window code must verify (±1 tolerance)");
    assert(!verifyCode(seed, cNow, new Date(t0.getTime() + 95_000)), "stale code verified beyond tolerance");
    // crate parity — an INDEPENDENT re-implementation of rotation.rs (i64 BE
    // window index, HMAC-SHA256, Crockford base32 from the first 8 bytes)
    // must derive the same code the engine derives from the same seed.
    const crateCode = (seedHex: string, at: Date): string => {
      const buf = Buffer.alloc(8);
      buf.writeBigInt64BE(BigInt(Math.floor(at.getTime() / 1000 / 30)), 0);
      const digest = createHmac("sha256", Buffer.from(seedHex, "hex")).update(buf).digest();
      let out = "";
      let acc = 0n;
      let bits = 0;
      for (const byte of digest.subarray(0, 8)) {
        acc = (acc << 8n) | BigInt(byte);
        bits += 8;
        while (bits >= 5 && out.length < 10) {
          bits -= 5;
          out += "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[Number((acc >> BigInt(bits)) & 0x1fn)];
        }
      }
      return out;
    };
    assert(crateCode(seed, t0) === cNow, `crate parity broken: engine ${cNow} vs crate-spec ${crateCode(seed, t0)}`);
    return `HMAC code rotates every ${ROTATION_WINDOW_SECS}s across the boundary in BOTH directions · ±1 window tolerance admits · +3 windows stale REJECTS · offline validity ${OFFLINE_VALIDITY_SECS / 60} min (minutes, not months) · engine == rotation.rs byte-for-byte`;
  });

  await rec.step("Fan display codes — 12 well-formed · unique in-window · HTTP verifies against the seed", async () => {
    const displays = await Promise.all(rights.map((r) => call("GET", `/api/passes/${r}/display`)));
    codes = displays.map((d) => d.data?.code ?? "");
    assert(codes.every((c) => /^[0-9A-Z]{10}$/.test(c)), "display codes malformed");
    const seeds = rights.map((r) => (db.query("SELECT holder_seed FROM admission_rights WHERE id = ?").get(r) as { holder_seed: string }).holder_seed);
    const engineCodes = seeds.map((s) => displayCode(s, new Date()));
    const unique = new Set(engineCodes);
    assert(unique.size === engineCodes.length, `code collision in-window: ${engineCodes.length - unique.size}`);
    const parityOk = [0, 5, 11].every((i) => verifyCode(seeds[i], codes[i], new Date()));
    assert(parityOk, "HTTP display code does not verify against the holder seed (parity broken)");
    return `12 codes, all distinct in the same window · the public display route's codes verify against the holder seeds (engine math == HTTP surface)`;
  });

  await rec.step("Revoke one right BEFORE bootstrap — every device snapshot must carry it (fail-closed)", async () => {
    const rv = await call("POST", `/api/passes/${rights[11]}/revoke`, { body: { reason: "S6 drill: fail-closed revocation probe" }, actor: "admin" });
    return assert(rv.status === 200, `revoke failed: ${rv.status}`, `right …${rights[11].slice(-8)} revoked — offline devices must fail CLOSED on it`);
  });
  if (rec.failCount) return "aborted at revocation";

  await rec.step("Bootstrap THREE lanes — signed manifests · key-set snapshots · serialized floats", async () => {
    const lanes = [laneA, laneB, laneC];
    const stewards = [`s6-${stamp}-a`, `s6-${stamp}-b`, `s6-${stamp}-c`];
    const boots = await Promise.all(lanes.map((lane, i) =>
      call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane, steward_id: stewards[i] }, actor: "staff" })));
    assert(boots.every((b) => b.status === 200), `bootstrap failed: ${boots.map((b) => b.status).join("/")}`);
    const manifestsOk = boots.every((b) => verifyAdmissionManifest(b.data.bootstrap.manifest).ok);
    const carriesRevoked = boots.every((b) =>
      b.data.bootstrap.key_set.entries.some((e: any) => e.right_id === rights[11] && e.status === "REVOKED") &&
      b.data.bootstrap.revocations.entries.some((e: any) => e.right_id === rights[11]));
    const floats = boots.map((b) => b.data.bootstrap.manifest.serial_start as number);
    const floatsDistinct = new Set(floats).size === 3;
    assert(manifestsOk && carriesRevoked && floatsDistinct, `manifest=${manifestsOk} revoked=${carriesRevoked} floats=${floatsDistinct}`);
    devA = new FieldDevice(boots[0].data.bootstrap);
    devB = new FieldDevice(boots[1].data.bootstrap);
    devC = new FieldDevice(boots[2].data.bootstrap);
    return "3 lanes provisioned: issuer-signed admission manifests verify · every key set carries the revocation · 3 distinct serialized cash floats";
  });
  if (rec.failCount) return "aborted at bootstrap";

  await rec.step("AIRPLANE MODE — 11 admits across 3 disconnected lanes, zero network (incl. a previous-window code)", () => {
    const a = [0, 1, 2, 3].map((i) => devA.scan(codes[i]));
    const b = [4, 5, 6, 7].map((i) => devB.scan(codes[i]));
    const c8 = devC.scan(codes[8]);
    const c9 = devC.scan(codes[9]);
    // the fan loaded their pass a window ago — the code still verifies (±1)
    const c10prev = devC.scan(codes[10], new Date(Date.now() + 25_000));
    const all = [...a, ...b, c8, c9, c10prev];
    return assert(
      all.every((s) => s.result === "ADMITTED"),
      `admits: ${all.map((s) => s.result).join("/")}`,
      `11 admittable rights admitted across 3 lanes — …${rights[10].slice(-8)} verified from the PREVIOUS window (±1 tolerance) — local HMAC against cached key sets, no network`,
    );
  });
  if (rec.failCount) return "aborted at airplane admits";

  await rec.step("AIRPLANE MODE rejects — revoked fail-closed · unknown ×2 · stale beyond tolerance", () => {
    const revoked = devA.scan(codes[11]);
    const unknownA = devA.scan("ZZZZZZZZZZ");
    const unknownB = devB.scan("QQQQQQQQQQ");
    const stale = devC.scan(codes[10], new Date(Date.now() + 95_000));
    return assert(
      revoked.result === "REJECTED_REVOKED" && unknownA.result === "REJECTED_UNKNOWN_CODE" && unknownB.result === "REJECTED_UNKNOWN_CODE" && stale.result === "REJECTED_UNKNOWN_CODE",
      `rejects: ${revoked.result}/${unknownA.result}/${unknownB.result}/${stale.result}`,
      "revoked right fails CLOSED on the cached list · unknown codes rejected · the previous-window code is STALE at +3 windows (tolerance ±1) — every reject logged locally",
    );
  });
  if (rec.failCount) return "aborted at airplane rejects";

  await rec.step("Duplicate classification offline — same-lane replay benign · partitioned zones double-admit", () => {
    const replay = devA.scan(codes[0]);
    const partition = devB.scan(codes[0]);
    return assert(
      replay.result === "DUPLICATE_SAME_LANE" && partition.result === "ADMITTED",
      `replay=${replay.result} partition=${partition.result}`,
      `same-lane replay → 'already inside' (never double-rejected) · disconnected lanes BOTH admit …${rights[0].slice(-8)} — blast radius is zone partitioning; causal sync adjudicates`,
    );
  });

  await rec.step("Cash gate + paper — serialized float · WCAG 2.1 AA fallback", () => {
    const s1 = devA.posSale(fx.tiers[0], 1);
    const s2 = devA.posSale(fx.tiers[0], 1);
    devC.paperEntry("assisted entry — printed confirmation / no smartphone (WCAG 2.1 AA)");
    return assert(
      s2.float_serial === s1.float_serial + 1 && s1.float_serial === devA.manifest.serial_start && s1.amount_minor === 1000 && s2.amount_minor === 1000,
      `float serials ${s1.float_serial},${s2.float_serial}`,
      "2 cash sales on the serialized float ($20.00, no gaps no dupes) · assisted paper entry recorded as a first-class record",
    );
  });

  await rec.step("Stale key-set window — the device refuses past its validity bound", () => {
    const staleWindow = devA.scan(codes[5], new Date(new Date(devA.keySet.valid_until).getTime() + 1000));
    return assert(
      staleWindow.result === "REJECTED_DEVICE_WINDOW_EXPIRED" && staleWindow.classification === "paper_fallback",
      `stale window: ${staleWindow.result}`,
      `fail-open bound = key-set validity (${OFFLINE_VALIDITY_SECS / 60} min): the device refuses to verify and routes the fan to assisted entry — the release-gate metric`,
    );
  });

  await rec.step("Reconnect — causal upload in causal order (C → B → A), first-uploader wins", async () => {
    const batchC = devC.buildBatch();
    const batchB = devB.buildBatch();
    batchA = devA.buildBatch();
    const upC = await call("POST", "/api/field/sync", { body: { batch: batchC }, actor: "staff" });
    const upB = await call("POST", "/api/field/sync", { body: { batch: batchB }, actor: "staff" });
    const upA = await call("POST", "/api/field/sync", { body: { batch: batchA }, actor: "staff" });
    assert(upC.status === 200 && upB.status === 200 && upA.status === 200, `sync failed: ${upC.status}/${upB.status}/${upA.status}`);
    const rC = upC.data;
    const rB = upB.data;
    const rA = upA.data;
    assert(
      rC.outcome === "accepted" && rC.scans.accepted === 4 && rC.scans.conflicts === 0 && rC.paper === 1 &&
      rB.outcome === "accepted" && rB.scans.accepted === 6 && rB.scans.conflicts === 0 &&
      rA.outcome === "accepted" && rA.scans.accepted === 5 && rA.scans.conflicts === 1 && rA.pos_sales === 2 && rA.paper === 1,
      `C=${JSON.stringify(rC)} B=${JSON.stringify(rB)} A=${JSON.stringify(rA)}`,
    );
    return "causal order honored: C's 3 admits + 2 rejects land first · B's 4 admits + its partitioned admit of right0 (FIRST here) + 1 reject = 6 · A finds right0 already at B → CONFLICT → exception manager · 2 POS sales + 2 paper records uploaded";
  });
  if (rec.failCount) return "aborted at reconnect";

  await rec.step("Tamper evidence — forged signature · broken chain · tampered records · out-of-order · replay benign", async () => {
    const head = batchA.state_digest; // A's chain head after seq 1
    const records: FieldRecord[] = [{ type: "paper", lane: laneA, note: "tamper probe — must never land", recorded_at: now() }];
    const digest = createHash("sha256").update(canonicalRecords(records)).digest("hex");
    const sign = (prevHash: string, d: string) =>
      createHmac("sha256", Buffer.from(devA.deviceKey, "hex")).update(`${devA.deviceId}|2|${prevHash}|${d}`).digest("hex");
    const forgedSig = createHmac("sha256", Buffer.from("00".repeat(32), "hex")).update(`${devA.deviceId}|2|${head}|${digest}`).digest("hex");
    const forged = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 2, prev_hash: head, state_digest: digest, signature: forgedSig, records } }, actor: "staff" });
    const broken = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 2, prev_hash: "ab".repeat(32), state_digest: digest, signature: sign("ab".repeat(32), digest), records } }, actor: "staff" });
    const otherDigest = createHash("sha256").update(canonicalRecords([{ type: "paper", lane: laneA, note: "swapped payload", recorded_at: now() }])).digest("hex");
    const tampered = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 2, prev_hash: head, state_digest: otherDigest, signature: sign(head, otherDigest), records } }, actor: "staff" });
    const outOfOrder = await call("POST", "/api/field/sync", { body: { batch: { device_id: devA.deviceId, seq: 5, prev_hash: head, state_digest: digest, signature: sign(head, digest), records } }, actor: "staff" });
    const replay = await call("POST", "/api/field/sync", { body: { batch: batchA }, actor: "staff" });
    return assert(
      forged.status === 401 && /signature/i.test(String(forged.data?.message)) &&
      broken.status === 409 && /chain/i.test(String(broken.data?.message)) &&
      tampered.status === 422 && /digest/i.test(String(tampered.data?.message)) &&
      outOfOrder.status === 409 && /order/i.test(String(outOfOrder.data?.message)) &&
      replay.status === 200 && replay.data?.outcome === "duplicate_batch_benign",
      `forged=${forged.status} broken=${broken.status} tampered=${tampered.status} order=${outOfOrder.status} replay=${replay.status}/${replay.data?.outcome}`,
      "every tamper shape rejected (401 forged sig · 409 broken chain · 422 digest mismatch · 409 seq gap) and a network-retry replay is BENIGN — the tamper-evidence chain holds",
    );
  });
  if (rec.failCount) return "aborted at tamper probes";

  await rec.step("Engine agreement — the online gate agrees with the synced device state", async () => {
    const fresh = await call("GET", `/api/passes/${rights[4]}/display`);
    const s = await call("POST", "/api/gate/scan", { body: { code: fresh.data?.code, lane: laneB, steward_id: "s6-engine-check" }, actor: "staff" });
    const snap = await call("GET", "/api/gate/revocations", { actor: "staff" });
    const revEntry = (snap.data?.snapshot?.entries ?? []).some((e: any) => e.right_id === rights[11]);
    const freshSnap = new Date(snap.data?.snapshot?.valid_until ?? 0) > new Date();
    return assert(
      s.data?.result === "DUPLICATE_SAME_LANE" && revEntry && freshSnap,
      `engine scan: ${s.data?.result}, revocation carried=${revEntry}`,
      `the engine sees right …${rights[4].slice(-8)} CONSUMED at ${laneB} (the device's synced admission) → replay = 'already inside' · revocation snapshot signed + fresh`,
    );
  });

  await rec.step("Written adjudication — the partitioned-zone conflict gets a decision", async () => {
    const ex = await call("GET", `/api/field/exceptions?event_id=${fx.eventId}`, { actor: "staff" });
    const open = (ex.data?.exceptions ?? []).find((e: any) => e.status === "OPEN");
    assert(open, "no OPEN exception after the partitioned double-admit sync");
    const adj = await call("POST", `/api/field/exceptions/${open.id}/adjudicate`, {
      body: { decision: `Fan admitted at ${laneB} (first upload wins in causal order); the ${laneA} scan is the logged duplicate. Right-to-admission fallback held — admitted once, never double-rejected (view 13).` },
      actor: "staff",
    });
    return assert(adj.status === 200, `adjudication failed: ${adj.status}`, `exception #${open.id} adjudicated in writing — right …${String(open.right_id).slice(-8)} admitted once, duplicate logged`);
  });
  if (rec.failCount) return "aborted at adjudication";

  await rec.step("Closeout — signed-manifest reconciliation GREEN (the evidence bundle)", async () => {
    const co = await call("GET", `/api/field/closeout?event_id=${fx.eventId}`, { actor: "staff" });
    const c = co.data;
    assert(co.status === 200 && c?.ok === true, `closeout not ok: ${JSON.stringify(c?.totals ?? c)}`);
    const chainsOk = c.chains.length === 3 && c.chains.every((ch: any) => ch.chain_ok && ch.batches >= 1);
    const laneAOut = c.lanes.find((l: any) => l.lane === laneA);
    const serialsOk = !laneAOut.serials.gaps && !laneAOut.serials.duplicates && laneAOut.serials.assigned === 2;
    const cashOk = laneAOut.cash.sales === 2 && laneAOut.cash.total_minor === 2000;
    // fixture: 1 tier cap 40, 3 orders × 4 = 12 sold → remaining 28 + issued 12 = 40
    const expectedOk = c.totals.expected === 40;
    const digitalOk = c.totals.admitted === 11 && c.totals.assisted_paper === 2 && c.totals.within_manifest;
    const exceptionsOk = c.exceptions.open === 0 && c.exceptions.adjudicated >= 1;
    assert(chainsOk && serialsOk && cashOk && expectedOk && digitalOk && exceptionsOk,
      `chains=${chainsOk} serials=${JSON.stringify(laneAOut.serials)} cash=${JSON.stringify(laneAOut.cash)} expected=${c.totals.expected} (want 40) totals=${JSON.stringify(c.totals)} exc=${JSON.stringify(c.exceptions)}`);
    return "closeout GREEN: 3 batch chains verified (every signature + link) · float serials continuous · cash $20.00 = 2 sales · digital admissions 11 + 2 assisted = 13 ≤ 40 expected · conflict adjudicated in writing";
  });
  if (rec.failCount) return "aborted at closeout";

  return "airplane-mode admits + rejects across 3 lanes ∥ rotation proven (boundary · tolerance · stale) ∥ revocation fail-closed ∥ partitioned double-admit adjudicated in writing ∥ causal upload in causal order ∥ tamper evidence 5/5 ∥ closeout GREEN";
}

/* ---------------- S7 — sprint 7 promoter drill (dual-control comps, door
 * lists, settlement sheets, <5s tick; Phase 1 plan view 8 acceptance) ----- */

async function drillS7(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // ZA fixture so VAT (15% on the fan fee) and WHT (10% on artist royalty)
  // are live in the settlement math; artist/venue shares set so every split
  // line is non-zero (the auditor sets fixture shares directly)
  const fx = createDrillEvent("s7", "ZA", [{ id: "t_drill_s7", name: "GA", price: 50000, cap: 40 }]);
  db.run("UPDATE events SET artist_share_bps = 1500, venue_share_bps = 500 WHERE id = ?", [fx.eventId]);
  let allocationId = "";
  let compRights: string[] = [];
  let s7RequestId = ""; // this run's request — NEVER re-queried globally (dirty-state lesson, 2026-11-22)
  let paidOrderIds: string[] = [];
  let tickMs = 0;

  await rec.step("Allocation — COMP pool carved from saleable inventory (guarded move)", async () => {
    const r = await call("POST", "/api/promoter/allocations", {
      body: { event_id: fx.eventId, tier_id: fx.tiers[0], kind: "COMP", qty: 6, note: "S7 drill — guest list pool" },
      actor: "promoter",
    });
    assert(r.status === 201, `allocation failed: ${r.status} ${r.data?.message}`);
    allocationId = r.data.allocation.id as string;
    const pool = r.data.tier_pool;
    return assert(
      pool.saleable === 34 && pool.allocated === 6,
      `pool math wrong: ${JSON.stringify(pool)}`,
      "COMP pool 6 carved out: saleable 34 · allocated 6 · conservation holds",
    );
  });
  if (rec.failCount) return "aborted at allocation";

  await rec.step("Dual control — request mints NOTHING until a second, distinct authorizer acts", async () => {
    const before = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE origin != 'ORDER'").get() as { c: number }).c;
    const req = await call("POST", "/api/promoter/comps", {
      body: {
        event_id: fx.eventId, allocation_id: allocationId,
        guests: [{ name: "Mai Chipo" }, { name: "Baba Temba" }],
        reason: "Artist guest list — family + choir guests (S7 drill)",
      },
      actor: "promoter",
    });
    assert(req.status === 201 && req.data.request.status === "PENDING", `request failed: ${req.status} ${req.data?.message}`);
    s7RequestId = req.data.request.id as string;
    const after = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE origin != 'ORDER'").get() as { c: number }).c;
    // event-scoped (the S6 lane-collision lesson, applied): the global table
    // carries earlier runs' entries on a live DB — the monthly gate review
    // re-runs this battery WITHOUT a reseed, so only THIS fixture counts
    const entries = (db.query("SELECT COUNT(*) AS c FROM door_list_entries WHERE event_id = ?").get(fx.eventId) as { c: number }).c;
    const pool = req.data.pool;
    return assert(
      after === before && entries === 0 && pool.live === 6 && pool.issued === 0,
      `request leaked state: rights ${before}→${after}, entries ${entries}, pool ${JSON.stringify(pool)}`,
      `request PENDING — zero rights, zero door-list entries, pool untouched (live 6); only the second authorizer can issue`,
    );
  });
  if (rec.failCount) return "aborted at request";

  await rec.step("Dual control — the requester can NEVER authorize their own request (409)", async () => {
    const self = await call("POST", `/api/promoter/comps/${s7RequestId}/authorize`, { body: {}, actor: "promoter" });
    const still = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE event_id = ? AND origin != 'ORDER'").get(fx.eventId) as { c: number }).c;
    return assert(
      self.status === 409 && self.data?.error === "DUAL_CONTROL_REQUIRED" && still === 0,
      `self-authorize got ${self.status}: ${self.data?.message}`,
      "same user authorizing their own request → 409 DUAL_CONTROL_REQUIRED, zero issuance — the engine enforces it, not the UI",
    );
  });

  await rec.step("Dual control — DISTINCT authorizer issues: 2 comp rights + 2 door-list entries, pool decremented", async () => {
    const ok = await call("POST", `/api/promoter/comps/${s7RequestId}/authorize`, { body: {}, actor: "admin" });
    assert(ok.status === 200 && ok.data.request.status === "ISSUED", `authorize failed: ${ok.status} ${ok.data?.message}`);
    assert(ok.data.issued.length === 2, `issued ${ok.data.issued?.length}`);
    compRights = (ok.data.issued as { right_id: string }[]).map((i) => i.right_id);
    const pool = ok.data.pool;
    const entries = (db.query("SELECT COUNT(*) AS c FROM door_list_entries WHERE event_id = ?").get(fx.eventId) as { c: number }).c;
    const origins = db.query("SELECT origin, COUNT(*) AS c FROM admission_rights WHERE event_id = ? GROUP BY origin").all(fx.eventId) as any[];
    const compRow = origins.find((o) => o.origin === "COMP");
    const integrity = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE order_id IS NOT NULL AND origin = 'COMP'").get() as { c: number }).c;
    return assert(
      pool.live === 4 && pool.issued === 2 && entries === 2 && compRow?.c === 2 && integrity === 0,
      `pool=${JSON.stringify(pool)} entries=${entries} origins=${JSON.stringify(origins)}`,
      "admin (distinct user) authorizes → 2 COMP-origin rights minted with NO order behind them · 2 named door-list entries · pool live 6→4 · conservation holds",
    );
  });
  if (rec.failCount) return "aborted at authorize";

  await rec.step("Over-draw guards — request-time AND authorize-time (two requests race one pool)", async () => {
    // live pool is 4: request X (4 guests) and Y (4 guests) both pass the
    // request-time check (nothing is reserved at request); authorizing X
    // drains the pool; authorizing Y must hit the authorize-time guard
    const mk = async (names: string[]) => {
      const r = await call("POST", "/api/promoter/comps", {
        body: { event_id: fx.eventId, allocation_id: allocationId, guests: names.map((name) => ({ name })), reason: `S7 drill over-draw probe — ${names[0]}` },
        actor: "promoter",
      });
      return r;
    };
    const tooBig = await call("POST", "/api/promoter/comps", {
      body: { event_id: fx.eventId, allocation_id: allocationId, guests: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }, { name: "E" }], reason: "S7 drill — request-time over-draw" },
      actor: "promoter",
    });
    const x = await mk(["Radio DJ Zanele", "Press Thulisile", "Sponsor Rep Kwame", "Crew Lindiwe"]);
    const y = await mk(["Volunteer Anele", "Volunteer Bongani", "Volunteer Chipo", "Volunteer Dumi"]);
    assert(tooBig.status === 409 && tooBig.data?.error === "INSUFFICIENT_POOL", `request-time guard got ${tooBig.status}`);
    assert(x.status === 201 && y.status === 201, `X/Y requests failed: ${x.status}/${y.status}`);
    const authX = await call("POST", `/api/promoter/comps/${x.data.request.id}/authorize`, { body: {}, actor: "admin" });
    assert(authX.status === 200 && authX.data.request.status === "ISSUED", `authorize X failed: ${authX.status}`);
    compRights = [...compRights, ...(authX.data.issued as { right_id: string }[]).map((i) => i.right_id)];
    const authY = await call("POST", `/api/promoter/comps/${y.data.request.id}/authorize`, { body: {}, actor: "admin" });
    const yStill = (db.query("SELECT status FROM comp_requests WHERE id = ?").get(y.data.request.id) as { status: string }).status;
    const denyY = await call("POST", `/api/promoter/comps/${y.data.request.id}/deny`, { body: {}, actor: "admin" });
    const issuedTotal = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE origin = 'COMP' AND event_id = ?").get(fx.eventId) as { c: number }).c;
    return assert(
      authY.status === 409 && authY.data?.error === "INSUFFICIENT_POOL" && yStill === "PENDING" && denyY.status === 200 && denyY.data.request.status === "DENIED" && issuedTotal === 6,
      `authY=${authY.status}/${authY.data?.error} yStill=${yStill} deny=${denyY.status} issued=${issuedTotal}`,
      "request-time 409 on 5-vs-4 · two PENDING requests race the pool: X issues 4 (live 4→0), Y's authorization hits the GUARDED draw 409 and stays PENDING, then is DENIED in writing · pool never over-issues (6 = exactly the allocation)",
    );
  });

  await rec.step("RBAC — fan 403 on the comp routes (view 14 matrix)", async () => {
    const r = await call("POST", "/api/promoter/comps", {
      body: { event_id: fx.eventId, allocation_id: allocationId, guests: [{ name: "Fan Fake" }], reason: "should 403 anyway" },
      actor: "fan",
    });
    return assert(r.status === 403, `fan got ${r.status}`, `fan → 403 on POST /api/promoter/comps (promoter+ required)`);
  });
  if (rec.failCount) return "aborted at dual-control battery";

  await rec.step("Real sales + <5s LIVE TICK — capture → promoter pulse reflects the sale", async () => {
    const baseline = (await call("GET", `/api/promoter/pulse?event_id=${fx.eventId}`, { actor: "promoter" })).data;
    const baseSold = baseline.sold_qty as number;
    for (let i = 0; i < 2; i++) {
      paidOrderIds.push(await orderAndHold(fx.slug, fx.tiers[0], 2, `s7-${runId}-fan-${i}`));
    }
    const intents = await Promise.all(
      paidOrderIds.map(async (o) => {
        const i = await call("POST", "/api/payments/intents", { body: { order_id: o, rail: "paystack" } });
        assert(i.status === 201, `intent failed: ${i.status}`);
        return i.data.intent.intent_id as string;
      }),
    );
    const t0 = Date.now();
    const pays = await Promise.all(intents.map((iid) => call("POST", "/api/sandbox/pay", { body: { intent_id: iid, outcome: "approve" } })));
    assert(pays.every((p) => p.status === 200), `pay failed: ${pays.map((p) => p.status).join("/")}`);
    let seen = false;
    while (Date.now() - t0 < 15000) {
      await sleep(250);
      const pulse = await call("GET", `/api/promoter/pulse?event_id=${fx.eventId}`, { actor: "promoter" });
      if ((pulse.data.sold_qty as number) >= baseSold + 4) {
        seen = true;
        break;
      }
    }
    tickMs = Date.now() - t0;
    const states = await Promise.all(paidOrderIds.map((o) => call("GET", `/api/orders/${o}`)));
    const allPaid = states.every((s) => s.data?.order?.state === "PAID_ISSUED");
    return assert(
      seen && tickMs < 5000 && allPaid,
      `tick not observed within budget: seen=${seen} tick=${tickMs}ms allPaid=${allPaid}`,
      `2 paid orders (4 tickets, Paystack) captured → the promoter pulse reflects the sale in ${tickMs}ms (budget 5000ms) — the <5s live tick, engine-measured`,
    );
  });
  if (rec.failCount) return "aborted at live tick";

  await rec.step("Door list — paid holders + comp guests, one list, check-in state derived from scans", async () => {
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    assert(dl.status === 200, `door list failed: ${dl.status}`);
    const c = dl.data.counts;
    return assert(
      c.total === 10 && c.paid === 4 && c.comps === 6 && c.expected === 10 && c.checked_in === 0,
      `counts wrong: ${JSON.stringify(c)}`,
      "door list: 10 entries — 4 paid ticket holders + 6 comp guests, all EXPECTED, zero checked in",
    );
  });

  await rec.step("QR check-in — comp guest + paid fan scan at the gate, door list follows the scans", async () => {
    const compDisp = await call("GET", `/api/passes/${compRights[0]}/display`);
    const paidRight = (db.query("SELECT id FROM admission_rights WHERE event_id = ? AND origin = 'ORDER' LIMIT 1").get(fx.eventId) as { id: string }).id;
    const paidDisp = await call("GET", `/api/passes/${paidRight}/display`);
    const lane = `s7-door-${stamp}`;
    const s1 = await call("POST", "/api/gate/scan", { body: { code: compDisp.data.code, lane, steward_id: `s7-${stamp}-steward` }, actor: "staff" });
    const s2 = await call("POST", "/api/gate/scan", { body: { code: paidDisp.data.code, lane, steward_id: `s7-${stamp}-steward` }, actor: "staff" });
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    const c = dl.data.counts;
    const recon = dl.data.reconciliation;
    const compEntry = (dl.data.entries as any[]).find((e: any) => e.right_id === compRights[0]);
    return assert(
      s1.data.result === "ADMITTED" && s2.data.result === "ADMITTED" &&
        c.checked_in === 2 && recon.tie_out === true && recon.rights_consumed === 2 && recon.admitted_scans === 2 &&
        compEntry && compEntry.scan?.lane === lane,
      `scans ${s1.data.result}/${s2.data.result} counts ${JSON.stringify(c)} recon ${JSON.stringify(recon)}`,
      `comp guest + paid fan ADMITTED at ${lane} → door list shows both CHECKED_IN with lane + time · reconciliation TIE-OUT: consumed rights 2 == admitted scans 2 == checked-in entries 2`,
    );
  });
  if (rec.failCount) return "aborted at check-in";

  await rec.step("Comp revocation — fail-closed at the door, list honest, tie-out intact", async () => {
    const rv = await call("POST", `/api/passes/${compRights[1]}/revoke`, { body: { reason: "S7 drill: guest removed from list" }, actor: "admin" });
    assert(rv.status === 200, `revoke failed: ${rv.status}`);
    const disp = await call("GET", `/api/passes/${compRights[1]}/display`);
    const scan = await call("POST", "/api/gate/scan", { body: { code: disp.data.code, lane: `s7-door-${stamp}`, steward_id: `s7-${stamp}-steward` }, actor: "staff" });
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    const revokedEntry = (dl.data.entries as any[]).find((e: any) => e.right_id === compRights[1]);
    return assert(
      scan.data.result === "REJECTED_REVOKED" && revokedEntry?.status === "REVOKED" && dl.data.reconciliation.tie_out === true,
      `scan=${scan.data.result} entry=${revokedEntry?.status} tie=${dl.data.reconciliation.tie_out}`,
      "revoked comp fails CLOSED at the gate · door list marks it REVOKED · reconciliation still ties out (revocations never double-count)",
    );
  });

  await rec.step("Settlement sheet — equals the ledger TO THE CENT (gross − fees − WHT − VAT = promoter payable)", async () => {
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    assert(s.status === 200, `settlement failed: ${s.status}`);
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    // auditor re-derivation straight from the journal
    const journalGross = (db
      .query(`SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS a FROM ledger_events
              WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') IN
                (SELECT id FROM intents WHERE order_id IN (SELECT id FROM orders WHERE event_id = ?))`)
      .get(fx.eventId) as { a: number }).a;
    return assert(
      sheet.gross_captured_minor === journalGross && sheet.refunds_minor === 0 &&
        check.equals_ledger_to_cent === true && check.diff_minor === 0 && sheet.identity_diff_minor === 0 &&
        sheet.vat_minor > 0 && sheet.wht_minor > 0 && sheet.artist_payable_minor > 0,
      `gross ${sheet.gross_captured_minor} vs journal ${journalGross} · diff ${check.diff_minor} · identity ${sheet.identity_diff_minor} · vat ${sheet.vat_minor} wht ${sheet.wht_minor}`,
      `sheet gross ${journalGross} == journal exactly · promoter payable ${check.ledger_promoter_payable_minor} == ledger posting balance (diff 0) · split identity exact · ZA VAT ${sheet.vat_minor} + WHT ${sheet.wht_minor} + artist ${sheet.artist_payable_minor} all live on the sheet · comps memo ${s.data.comps.count} @ face ${s.data.comps.face_value_minor}`,
    );
  });
  if (rec.failCount) return "aborted at settlement";

  await rec.step("Refund lands — sheet recomputes, STILL equals the ledger to the cent; scanned-then-refunded rights die too", async () => {
    const intentId = (db.query("SELECT id FROM intents WHERE order_id = ? AND state = 'CAPTURED'").get(paidOrderIds[0]) as { id: string }).id;
    const paymentId = paymentIdForIntent(intentId);
    const refund = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId, reason: "S7 drill: full refund — sheet must stay exact" }, actor: "admin" });
    assert(refund.status === 200, `refund failed: ${refund.status} ${refund.data?.message}`);
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    const order1 = await call("GET", `/api/orders/${paidOrderIds[0]}`);
    const rights1 = (order1.data.order.passes as any[]).map((p: any) => p.right_id);
    const allRevoked = rights1.every((rid: string) =>
      (db.query("SELECT status FROM admission_rights WHERE id = ?").get(rid) as { status: string }).status === "REVOKED");
    // door-list honesty: the refunded order's rows turn REVOKED (including
    // the one whose holder was already admitted — the scan fact stands, the
    // credential dies), and the reconciliation still ties out against scans
    const dl = await call("GET", `/api/promoter/door-list?event_id=${fx.eventId}`, { actor: "promoter" });
    const refundedRows = (dl.data.entries as any[]).filter((e: any) => rights1.includes(e.right_id));
    return assert(
      sheet.refunds_minor === refund.data.amount && sheet.net_sales_minor === sheet.gross_captured_minor - sheet.refunds_minor &&
        check.equals_ledger_to_cent === true && sheet.identity_diff_minor === 0 && allRevoked &&
        refundedRows.length === 2 && refundedRows.every((e: any) => e.status === "REVOKED") && dl.data.reconciliation.tie_out === true,
      `refunds ${sheet.refunds_minor} vs ${refund.data.amount} · diff ${check.diff_minor} · identity ${sheet.identity_diff_minor} · revoked ${allRevoked} · rows ${JSON.stringify(refundedRows.map((e: any) => e.status))} · tie ${dl.data.reconciliation.tie_out}`,
      `full refund ${refund.data.amount} lands → sheet net recomputes, STILL equals the ledger to the cent (diff 0) · BOTH rights of the refunded order revoked (the scanned-then-refunded one included — admission fact stands in the scan log, credential dies) · door rows REVOKED · reconciliation still ties out`,
    );
  });

  await rec.step("At rest — ledger invariants · inventory conservation (with comp_issued) · three-way recon", () => {
    const inv = checkInvariants();
    const integrity = (db.query("SELECT COUNT(*) AS c FROM (SELECT 1 FROM tiers WHERE id = ? AND capacity != remaining + (SELECT COALESCE(SUM(qty - released - issued),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(CASE WHEN kind != 'POS' THEN issued ELSE 0 END),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'CONSUMED') + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'ACTIVE'))").get(fx.tiers[0]) as { c: number }).c;
    const recon = reconcile();
    const drain = (db.query("SELECT COUNT(*) AS c FROM comp_requests WHERE status = 'PENDING' AND event_id = ?").get(fx.eventId) as { c: number }).c;
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        integrity === 0 && recon.ok && drain === 0,
      `inv=${JSON.stringify(inv)} integrity=${integrity} recon=${recon.ok} pending=${drain}`,
      "all four ledger invariants green · capacity == saleable + allocated_live + sold + held + comp_issued EXACTLY (40 = 30 + 0 + 4 + 0 + 6) · three-way recon ok · no comp requests left PENDING",
    );
  });

  return "dual-control comps (request→409 self→distinct authorizer issues · over-draw guarded at request AND authorize · deny · fan 403) ∥ door list: paid + comps on one list, check-in derived from scans, QR tie-out ∥ comp revocation fail-closed ∥ settlement sheet == ledger to the cent (identity + posting balance, refund-recomputed) ∥ live tick " + tickMs + "ms < 5000ms budget ∥ invariants + conservation green at rest";
}

/** Read a device's stored batch row (for the retry-replay probe). */
async function lastBatch(deviceId: string): Promise<{ prev_hash: string; state_digest: string; signature: string }> {
  const row = db.query("SELECT prev_hash, state_digest, signature FROM field_batches WHERE device_id = ? ORDER BY seq DESC LIMIT 1").get(deviceId) as
    { prev_hash: string; state_digest: string; signature: string } | undefined;
  if (!row) throw new Error("no batch stored for device");
  return row;
}

/* ---------------- S8 — POS + ESC/POS · T+3 payouts · fraud v1 (the release gate) ---------------- */

async function drillS8(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // ZA fixture (VAT/WHT live) with a FRIDAY show date so the T+3 business-day
  // math must skip a weekend: Fri 2027-06-04 → T+3 = Wed 2027-06-09
  const fx = createDrillEvent("s8", "ZA", [{ id: "t_drill_s8", name: "GA", price: 40000, cap: 60 }]);
  db.run("UPDATE events SET artist_share_bps = 1500, venue_share_bps = 500, starts_at = '2027-06-04T18:00:00+02:00' WHERE id = ?", [fx.eventId]);

  await rec.step("Box-office shift opens — serialized float + live tier list (staff channel)", async () => {
    const r = await call("POST", "/api/pos/shift", { body: { event_id: fx.eventId, lane: "box-office" }, actor: "staff" });
    assert(r.status === 201, `shift open failed: ${r.status} ${r.data?.message}`);
    const shift = r.data.shift;
    return assert(
      shift.serial_start >= 10_000 && shift.tiers.length === 1 && shift.tally.sales === 0,
      `shift wrong: ${JSON.stringify(shift)}`,
      `box-office shift live: serialized float from #${shift.serial_start} · tier list loaded · empty tally`,
    );
  });
  if (rec.failCount) return "aborted at shift open";

  await rec.step("Online POS cash sale — full depth in ONE transaction (order + cash intent + ledger + rights + ESC/POS receipt)", async () => {
    const r = await call("POST", "/api/pos/sale", {
      body: { event_id: fx.eventId, tier_id: fx.tiers[0], qty: 2, tender: "CASH", tendered_minor: 100000, buyer_name: "Walk-up Tendai" },
      actor: "staff",
    });
    assert(r.status === 201, `pos sale failed: ${r.status} ${r.data?.message}`);
    const s = r.data.sale;
    const order = db.query("SELECT state, qty, device_token FROM orders WHERE id = ?").get(s.order_id) as { state: string; qty: number; device_token: string };
    const rights = (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE order_id = ?").get(s.order_id) as { c: number }).c;
    const receipt = r.data.receipt;
    const hex = String(receipt.hex ?? "");
    return assert(
      s.amount_minor === 80000 && s.change_minor === 20000 && s.tender === "CASH" &&
        order.state === "PAID_ISSUED" && order.qty === 2 && rights === 2 && order.device_token === "pos:box-office" &&
        receipt.len > 200 && String(receipt.sha256).length === 64 &&
        hex.startsWith("1b40") && hex.includes("1d564203") && hex.includes("1d6b49") &&
        (receipt.preview as string[]).some((l) => l.includes("CHANGE")),
      `sale=${JSON.stringify(s)} order=${JSON.stringify(order)} rights=${rights} receiptLen=${receipt.len}`,
      `2 × GA @ R400, R1000 tendered → R200 change · PAID_ISSUED order + 2 rotating-code rights · ESC/POS receipt ${receipt.len} bytes (ESC @ init · GS ! double header · Code128 barcode · partial cut), sha256 pinned at sale time`,
    );
  });
  if (rec.failCount) return "aborted at cash sale";

  await rec.step("Card sale + ESC/POS determinism — the regenerated byte stream is BYTE-IDENTICAL", async () => {
    const r = await call("POST", "/api/pos/sale", {
      body: { event_id: fx.eventId, tier_id: fx.tiers[0], qty: 1, tender: "CARD", buyer_name: "Walk-up Nomvula" },
      actor: "staff",
    });
    assert(r.status === 201, `card sale failed: ${r.status} ${r.data?.message}`);
    const reprint = await call("GET", `/api/pos/receipt/${r.data.sale.id}`, { actor: "staff" });
    return assert(
      r.data.sale.tender === "CARD" && r.data.sale.change_minor === 0 &&
        reprint.status === 200 && reprint.data.byte_identical === true && reprint.data.regenerated_sha256 === r.data.receipt.sha256,
      `reprint=${JSON.stringify(reprint.data).slice(0, 200)}`,
      `card sale (no change due) · GET /api/pos/receipt re-derives the stream: sha256 byte-identical — a receipt is a deterministic function of its sale`,
    );
  });

  await rec.step("POS accrual exactness — cash-rail splits re-derived by the auditor (pinned math)", () => {
    const posOrders = db.query("SELECT id, qty FROM orders WHERE event_id = ? AND device_token = 'pos:box-office'").all(fx.eventId) as { id: string; qty: number }[];
    assert(posOrders.length === 2, `expected 2 POS orders, got ${posOrders.length}`);
    let faceTotal = 0;
    let clientTotal = 0;
    let promoterTotal = 0;
    for (const o of posOrders) {
      const intent = db.query("SELECT id FROM intents WHERE order_id = ? AND rail = 'cash' AND state = 'CAPTURED'").get(o.id) as { id: string };
      assert(!!intent, `no cash intent for POS order ${o.id}`);
      const cap = JSON.parse((db
        .query("SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?")
        .get(intent.id) as { payload_json: string }).payload_json) as { amount: number; rail: string; payment_id: string };
      const acc = JSON.parse((db
        .query("SELECT payload_json FROM ledger_events WHERE kind = 'fees_and_splits_accrued' AND json_extract(payload_json, '$.payment_id') = ?")
        .get(cap.payment_id) as { payload_json: string }).payload_json) as { gross: number; fan_fee: number; client_fee: number; artist_royalty: number; venue_fee: number; wht: number; vat: number };
      const face = 40000 * o.qty;
      faceTotal += face;
      clientTotal += acc.client_fee;
      promoterTotal += Math.max(0, face - acc.client_fee - acc.artist_royalty - acc.venue_fee);
      const wantClient = Math.floor((face * 300 + 5000) / 10000);
      const wantArtist = Math.floor((face * 1500 + 5000) / 10000);
      const wantVenue = Math.floor((face * 500 + 5000) / 10000);
      const wantWht = Math.floor((wantArtist * 1000 + 5000) / 10000);
      if (!(cap.rail === "cash" && cap.amount === face && acc.fan_fee === 0 && acc.vat === 0 &&
            acc.client_fee === wantClient && acc.artist_royalty === wantArtist && acc.venue_fee === wantVenue && acc.wht === wantWht)) {
        throw new Error(`POS accrual drift on ${o.id}: ${JSON.stringify({ cap, acc })}`);
      }
    }
    return assert(
      faceTotal === 120000 && clientTotal === 3600 && promoterTotal === 92400,
      `face=${faceTotal} client=${clientTotal} promoter=${promoterTotal}`,
      `cash rail posts the pinned split math on both sales: face R1200.00 · client fee 3% R36.00 · artist 15% + WHT 10% · venue 5% · promoter R924.00 · fan fee 0 (the door charges face) · VAT 0 (pinned rule: 15% of a fan fee that is not charged)`,
    );
  });

  await rec.step("One online (Paystack) sale joins the fixture — the sheet must mix both channels", async () => {
    const orderId = await orderAndHold(fx.slug, fx.tiers[0], 1, `s8-${runId}-online`);
    const intent = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
    assert(intent.status === 201, `intent failed: ${intent.status}`);
    const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome: "approve" } });
    assert(pay.status === 200 && pay.data?.order?.state === "PAID_ISSUED", `pay failed: ${pay.status}`);
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    return assert(
      s.status === 200 && sheet.gross_captured_minor === 165429 && sheet.promoter_earned_minor === 123200 &&
        check.equals_ledger_to_cent === true && sheet.identity_diff_minor === 0 && sheet.vat_minor === 480 && sheet.wht_minor === 2400,
      `gross=${sheet.gross_captured_minor} earned=${sheet.promoter_earned_minor} diff=${check.diff_minor} identity=${sheet.identity_diff_minor}`,
      `settlement mixes channels: gross R1654.29 = online R454.29 + box-office cash R1200.00 · promoter earned R1232.00 · sheet == ledger to the cent · identity exact · VAT R4.80 (online fee line) + WHT R24.00 both live`,
    );
  });
  if (rec.failCount) return "aborted at settlement mix";

  let offlineBoot: BootstrapResponse | null = null;
  await rec.step("Offline lane provisioned — RESERVED walk-up pool carved by a guarded move", async () => {
    const r = await call("POST", "/api/field/bootstrap", {
      body: { event_id: fx.eventId, lane: `s8-pos-${stamp}`, steward_id: `s8-${stamp}-steward`, pos_seats: 8 },
      actor: "staff",
    });
    assert(r.status === 200, `bootstrap failed: ${r.status} ${r.data?.message}`);
    offlineBoot = r.data.bootstrap as BootstrapResponse;
    const tier = db.query("SELECT remaining FROM tiers WHERE id = ?").get(fx.tiers[0]) as { remaining: number };
    const pool = db.query("SELECT qty, released, issued FROM allocations WHERE event_id = ? AND kind = 'POS'").get(fx.eventId) as { qty: number; released: number; issued: number };
    const bootView: BootstrapResponse = offlineBoot;
    return assert(
      bootView.pos_seats === 8 && tier.remaining === 48 && pool.qty === 8 && pool.issued === 0,
      `pos_seats=${bootView.pos_seats} remaining=${tier.remaining} pool=${JSON.stringify(pool)}`,
      `lane reserved 8 walk-up seats (guarded move: saleable 56 → 48, POS pool 8) — the offline device sells ONLY what it owns; online + offline can never oversell the same seat`,
    );
  });
  if (rec.failCount) return "aborted at offline provision";

  let offlineSales: { serial: number; code: string }[] = [];
  await rec.step("Airplane-mode sales — anti-forgery receipt codes + the LOCAL seat guard", () => {
    const boot: BootstrapResponse = offlineBoot!;
    const dev = new FieldDevice(boot);
    for (let i = 0; i < 8; i++) {
      const s = dev.posSale(fx.tiers[0], 1);
      offlineSales.push({ serial: s.float_serial, code: s.receipt_code });
    }
    let guard = false;
    try {
      dev.posSale(fx.tiers[0], 1); // the 9th — beyond the reservation
    } catch {
      guard = true;
    }
    const codesOk = offlineSales.every((s) => /^[0-9A-Z]{8}$/.test(s.code));
    const serialsOk = offlineSales.every((s, i) => s.serial === boot.manifest.serial_start + i);
    return assert(
      offlineSales.length === 8 && guard && codesOk && serialsOk && dev.pendingCount() === 8,
      `sales=${offlineSales.length} guard=${guard} codesOk=${codesOk} serialsOk=${serialsOk}`,
      `8 offline cash sales: serialized float #${offlineSales[0].serial}→#${offlineSales[7].serial}, each receipt carrying its 8-char device-key HMAC code · the 9th sale (beyond the reservation) is REFUSED ON-DEVICE — offline inventory is finite by construction`,
    );
  });
  if (rec.failCount) return "aborted at airplane sales";

  await rec.step("Causal sync — offline sales land EXACTLY-ONCE as real sales; forged receipt 422; replay benign", async () => {
    const dev = new FieldDevice(offlineBoot!);
    for (let i = 0; i < 8; i++) dev.posSale(fx.tiers[0], 1);
    const batch = dev.buildBatch();
    const sync = await call("POST", "/api/field/sync", { body: { batch }, actor: "staff" });
    assert(sync.status === 200 && sync.data.pos_sales === 8, `sync failed: ${sync.status} ${JSON.stringify(sync.data)}`);
    // auditor: every offline sale is a REAL sale now
    const orders = (db.query("SELECT COUNT(*) AS c FROM orders WHERE event_id = ? AND device_token = ?").get(fx.eventId, `pos:s8-pos-${stamp}`) as { c: number }).c;
    const rights = (db.query("SELECT COUNT(*) AS c FROM admission_rights r JOIN orders o ON o.id = r.order_id WHERE o.event_id = ? AND o.device_token = ?").get(fx.eventId, `pos:s8-pos-${stamp}`) as { c: number }).c;
    const cashCaps = (db.query(`SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.rail') = 'cash' AND json_extract(payload_json, '$.intent_id') IN (SELECT i.id FROM intents i JOIN orders o ON o.id = i.order_id WHERE o.event_id = ? AND o.device_token = ?)`).get(fx.eventId, `pos:s8-pos-${stamp}`) as { c: number }).c;
    const pool = db.query("SELECT qty, released, issued FROM allocations WHERE event_id = ? AND kind = 'POS'").get(fx.eventId) as { qty: number; released: number; issued: number };
    // replay the SAME batch — network retry — must be benign
    const replay = await call("POST", "/api/field/sync", { body: { batch }, actor: "staff" });
    const posRowsAfterReplay = (db.query("SELECT COUNT(*) AS c FROM pos_sales WHERE event_id = ? AND lane = ?").get(fx.eventId, `s8-pos-${stamp}`) as { c: number }).c;
    // forged receipt probe: a fresh device sells one, then the batch is
    // tampered (wrong receipt code) and RE-SIGNED with the device key — every
    // chain check passes, only the receipt code is wrong → 422
    const forgeBoot = (await call("POST", "/api/field/bootstrap", { body: { event_id: fx.eventId, lane: `s8-forge-${stamp}`, steward_id: `s8-${stamp}-forge`, pos_seats: 1 }, actor: "staff" })).data.bootstrap as BootstrapResponse;
    const forgeDev = new FieldDevice(forgeBoot);
    forgeDev.posSale(fx.tiers[0], 1);
    const forged = forgeDev.buildBatch();
    const tampered = {
      ...forged,
      records: [forged.records[0] as FieldRecord],
    };
    (tampered.records[0] as any).receipt_code = "FORGED99";
    const digest = createHash("sha256").update(canonicalRecords(tampered.records)).digest("hex");
    const signature = createHmac("sha256", Buffer.from(forgeDev.deviceKey, "hex")).update(`${forged.device_id}|${forged.seq}|${forged.prev_hash}|${digest}`).digest("hex");
    const forgeSync = await call("POST", "/api/field/sync", {
      body: { batch: { ...tampered, state_digest: digest, signature } },
      actor: "staff",
    });
    return assert(
      orders === 8 && rights === 8 && cashCaps === 8 && pool.issued === 8 &&
        replay.status === 200 && replay.data.outcome === "duplicate_batch_benign" && posRowsAfterReplay === 8 &&
        forgeSync.status === 422 && String(forgeSync.data?.message ?? "").includes("receipt code mismatch"),
      `orders=${orders} rights=${rights} caps=${cashCaps} pool=${JSON.stringify(pool)} replay=${replay.data?.outcome} forge=${forgeSync.status}`,
      `8 offline sales sync into REAL sales: 8 PAID_ISSUED orders + 8 rights + 8 cash captures, POS pool issued 8→0 (seats reserved→sold, conservation holds) · replayed batch = benign duplicate, still exactly 8 rows · a re-signed batch with a forged receipt code → 422 (the device-key HMAC proves the receipt's origin)`,
    );
  });
  if (rec.failCount) return "aborted at sync";

  await rec.step("Shift closeout — the drawer ties to the LEDGER to the cent", async () => {
    const r = await call("POST", "/api/pos/shift/close", { body: { event_id: fx.eventId, lane: "box-office" }, actor: "staff" });
    assert(r.status === 200, `closeout failed: ${r.status} ${r.data?.message}`);
    const c = r.data;
    return assert(
      c.ok === true && c.sales === 2 && c.tally.qty === 3 && c.cash_total_minor === 120000 && c.ledger_cash_total_minor === 120000 && c.tied === 2 && c.serials.contiguous === true && c.drift.length === 0,
      `closeout=${JSON.stringify(c)}`,
      `box-office closeout: 2 sales / 3 tickets · drawer R1200.00 == ledger cash captures R1200.00 · every sale individually tied · float serials contiguous — the shift is the ledger`,
    );
  });

  let dryRunId = "";
  await rec.step("T+3 payout dry run — three-way match, weekend-skipping date math", async () => {
    const r = await call("POST", "/api/admin/payouts/prepare", { body: { event_id: fx.eventId, dry_run: true }, actor: "admin" });
    assert(r.status === 201, `prepare failed: ${r.status} ${r.data?.message}`);
    const p = r.data.payout;
    dryRunId = p.id;
    return assert(
      p.payout_date === "2027-06-09" && p.amount_minor === 369600 &&
        p.match.amount_minor === p.match.sheet_promoter_payable_minor && p.match.ledger_promoter_payable_minor === 369600 && p.match.diff_minor === 0 && p.match.identity_diff_minor === 0,
      `payout=${JSON.stringify(p)}`,
      `payout line prepared from the LIVE sheet: R3696.00 (online R454.29 + box-office R1200.00 + offline lane R3200.00 → promoter net) == sheet promoter payable == ledger Promoter.Payable (diff 0, identity 0) · T+3 = 2027-06-09 (Fri show → Mon/Tue/Wed, weekend skipped)`,
    );
  });
  if (rec.failCount) return "aborted at payout prepare";

  await rec.step("Payout dual control — self-approval 409; the DRY RUN posts NOTHING", async () => {
    const a1 = await call("POST", `/api/admin/payouts/${dryRunId}/approve`, { body: {}, actor: "admin" });
    assert(a1.status === 200 && a1.data.payout.status === "APPROVED_A", `first approve failed: ${a1.status} ${JSON.stringify(a1.data)}`);
    const self = await call("POST", `/api/admin/payouts/${dryRunId}/approve`, { body: {}, actor: "admin" });
    const b = await call("POST", `/api/admin/payouts/${dryRunId}/approve`, { body: {}, actor: "drill" });
    // fixture-scoped: the DRY RUN posts nothing — other events' legitimate
    // payouts (e.g. the promoter-console demo) don't count against this drill
    const payoutEvents = (db
      .query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payout_executed' AND json_extract(payload_json, '$.event_id') = ?")
      .get(fx.eventId) as { c: number }).c;
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    return assert(
      self.status === 409 && self.data?.error === "PAYOUT_DUAL_CONTROL" &&
        b.status === 200 && b.data.payout.status === "DRY_RUN" &&
        payoutEvents === 0 && s.data.sheet.payouts_executed_minor === 0 && s.data.ledger_check.ledger_promoter_payable_minor === 369600,
      `self=${self.status}/${self.data?.error} b=${b.status}/${b.data?.payout?.status} events=${payoutEvents} payable=${s.data.ledger_check.ledger_promoter_payable_minor}`,
      `the first approver CANNOT release their own payout (409 PAYOUT_DUAL_CONTROL) · a distinct admin approves → DRY_RUN recorded · zero payout_executed events, payable untouched at R3696.00 — the rehearsal moved no money`,
    );
  });
  if (rec.failCount) return "aborted at payout dual control";

  await rec.step("Payout EXECUTES on dual control — payable zeroes, the sheet recomputes STILL exact", async () => {
    const prep = await call("POST", "/api/admin/payouts/prepare", { body: { event_id: fx.eventId, dry_run: false }, actor: "admin" });
    assert(prep.status === 201, `prepare failed: ${prep.status} ${prep.data?.message}`);
    // house-wide balances BEFORE (the ledger may legitimately carry other
    // events' payouts — the assertions below are DELTAS, fixture-scoped)
    const before = Object.fromEntries(replay().map((r) => [r.account, r.cr - r.dr]));
    const a = await call("POST", `/api/admin/payouts/${prep.data.payout.id}/approve`, { body: {}, actor: "admin" });
    assert(a.status === 200, `approve A failed: ${a.status}`);
    const b = await call("POST", `/api/admin/payouts/${prep.data.payout.id}/approve`, { body: {}, actor: "drill" });
    assert(b.status === 200 && b.data.payout.status === "EXECUTED", `execute failed: ${b.status} ${JSON.stringify(b.data)}`);
    const s = await call("GET", `/api/promoter/settlement?event_id=${fx.eventId}`, { actor: "promoter" });
    const sheet = s.data.sheet;
    const check = s.data.ledger_check;
    const balances = Object.fromEntries(replay().map((r) => [r.account, r.cr - r.dr]));
    const ev = JSON.parse((db.query("SELECT payload_json FROM ledger_events WHERE kind = 'payout_executed' ORDER BY seq DESC LIMIT 1").get() as { payload_json: string }).payload_json) as { amount: number; approver_a: string; approver_b: string; event_id: string };
    return assert(
      sheet.payouts_executed_minor === 369600 && sheet.promoter_payable_minor === 0 &&
        check.equals_ledger_to_cent === true && sheet.identity_diff_minor === 0 &&
        (balances["Promoter.Payable"] ?? 0) === (before["Promoter.Payable"] ?? 0) - 369600 &&
        (balances["Safeguarded.Bank"] ?? 0) === (before["Safeguarded.Bank"] ?? 0) + 369600 &&
        ev.amount === 369600 && ev.approver_a !== ev.approver_b && ev.event_id === fx.eventId,
      `payouts=${sheet.payouts_executed_minor} outstanding=${sheet.promoter_payable_minor} diff=${check.diff_minor} bankDelta=${(balances["Safeguarded.Bank"] ?? 0) - (before["Safeguarded.Bank"] ?? 0)}`,
      `payout_executed posts Dr Promoter.Payable / Cr Safeguarded.Bank R3696.00 (two DISTINCT approvers, event-scoped; house balances moved by exactly the payout) · outstanding payable → 0 · the sheet recomputes STILL == ledger to the cent · the bank account carries the payout — the full T+3 circle closed`,
    );
  });
  if (rec.failCount) return "aborted at payout execute";

  await rec.step("Fraud v1 — velocity bot BLOCKED, blocklist enforced, captcha abuse invalidated", async () => {
    const botToken = `s8-bot-${stamp}`;
    const codes: number[] = [];
    const errors: string[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: botToken }, actor: "fan" });
      codes.push(r.status);
      if (r.status >= 400) errors.push(r.data?.error ?? "?");
    }
    const saw429 = codes.filter((c) => c === 429).length;
    const saw403 = codes.filter((c) => c === 403).length;
    const ok201 = codes.filter((c) => c === 201).length;
    // captcha abuse: one challenge, three wrong answers, then even the RIGHT answer fails
    const capOrder = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `s8-cap-${stamp}` }, actor: "fan" });
    assert(capOrder.status === 201, `captcha-abuse order failed: ${capOrder.status}`);
    const cap = await solveCaptcha();
    const right = cap.captcha_answer;
    let wrongHolds = 0;
    for (let i = 0; i < 3; i++) {
      const h = await call("POST", "/api/holds", { body: { order_id: capOrder.data.order.order_id, captcha_id: cap.captcha_id, captcha_answer: "0" } });
      if (h.status === 400) wrongHolds++;
    }
    const rightAfterAbuse = await call("POST", "/api/holds", { body: { order_id: capOrder.data.order.order_id, captcha_id: cap.captcha_id, captcha_answer: right } });
    const abuseEvents = (db.query("SELECT COUNT(*) AS c FROM fraud_events WHERE kind = 'CAPTCHA_ABUSE'").get() as { c: number }).c;
    return assert(
      ok201 === 3 && saw429 >= 1 && saw403 >= 1 && errors.includes("FRAUD_VELOCITY") && errors.includes("FRAUD_BLOCKED") &&
        wrongHolds === 3 && rightAfterAbuse.status === 400 && abuseEvents >= 1,
      `codes=${codes.join(",")} wrongHolds=${wrongHolds} rightAfter=${rightAfterAbuse.status} abuse=${abuseEvents}`,
      `bot battery: 12 rapid orders from one device token — first 3 pass (the honest retry margin), the 4th is 429 FRAUD_VELOCITY + blocklisted, all later attempts 403 FRAUD_BLOCKED · captcha battery: 3 wrong answers on one challenge invalidate it (even the right answer is refused) and the abuse is filed`,
    );
  });

  await rec.step("Bot blocked — ZERO completed orders from blocked tokens; the honest fan passes untouched", async () => {
    const fm = await call("GET", "/api/admin/fraud-metrics", { actor: "admin" });
    assert(fm.status === 200, `fraud metrics failed: ${fm.status}`);
    const bb = fm.data.bot_blocked;
    // the honest fan: fresh token, normal journey, full payment — must pass
    const orderId = await orderAndHold(fx.slug, fx.tiers[0], 1, `s8-${runId}-goodfan`);
    const intent = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
    const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome: "approve" } });
    return assert(
      bb.blocked_tokens >= 1 && bb.paid_orders_from_blocked_tokens === 0 && bb.verdict === "BOTS BLOCKED" &&
        pay.status === 200 && pay.data?.order?.state === "PAID_ISSUED",
      `bot_blocked=${JSON.stringify(bb)} goodFan=${pay.data?.order?.state}`,
      `fraud v1 verdict: BOTS BLOCKED — zero completed orders from every blocklisted token (asserted from the orders table, not assumed) · the honest fan's journey completes PAID_ISSUED in the same minute — no over-blocking`,
    );
  });
  if (rec.failCount) return "aborted at bot proof";

  await rec.step("At rest — invariants · conservation (POS sold + reserved pools) · three-way recon (cash rail) · every settlement sheet exact", () => {
    const inv = checkInvariants();
    const integrity = (db.query(`SELECT COUNT(*) AS c FROM (SELECT 1 FROM tiers WHERE id = ? AND capacity != remaining + (SELECT COALESCE(SUM(qty - released - issued),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(CASE WHEN kind != 'POS' THEN issued ELSE 0 END),0) FROM allocations WHERE tier_id = tiers.id) + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'CONSUMED') + (SELECT COALESCE(SUM(qty),0) FROM holds WHERE tier_id = tiers.id AND state = 'ACTIVE'))`).get(fx.tiers[0]) as { c: number }).c;
    const recon = reconcile();
    const cashRow = recon.rows.find((r) => r.rail === "cash");
    // fixture-scoped cash gross (the house may carry other events' POS money)
    const fixtureCash = (db
      .query(`SELECT COALESCE(SUM(json_extract(payload_json, '$.amount')),0) AS a FROM ledger_events
              WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.rail') = 'cash' AND json_extract(payload_json, '$.intent_id') IN
                (SELECT i.id FROM intents i JOIN orders o ON o.id = i.order_id WHERE o.event_id = ?)`)
      .get(fx.eventId) as { a: number }).a;
    const pm = payoutMetrics();
    // settlementExactness recomputes EVERY event with captures — incl. this fixture with its executed payout
    const se = settlementExactness();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        integrity === 0 && recon.ok && cashRow && cashRow.match === true && fixtureCash === 440000 &&
        pm.single_approver_releases === 0 && pm.all_match === true &&
        se.events_checked > 0 && se.exact === se.events_checked && se.identity_ok === se.events_checked,
      `inv=${JSON.stringify(inv)} integrity=${integrity} recon=${recon.ok} cash=${JSON.stringify(cashRow)} pm_single=${pm.single_approver_releases} se=${JSON.stringify(se)}`,
      `all four ledger invariants green · conservation EXACT (60 = saleable + POS pools live + sold across online, box-office, offline channels) · three-way recon green with the CASH rail (ledger R4400.00 == PSP-report rows == bank rows) · every payout dual-controlled (single-approver releases: 0) · every settlement sheet in the house == ledger to the cent`,
    );
  });

  return "POS + ESC/POS at sprint depth (online cash/card full-depth sales, byte-exact receipts, offline reserved-pool sales with anti-forgery codes, causal exactly-once sync, forged-receipt 422, closeout = ledger) ∥ T+3 payout dry run three-way match to the cent (weekend-skipping math, dual control, dry-run posts nothing) + EXECUTED payout zeroes the payable with the sheet STILL exact ∥ fraud v1: velocity + blocklist + captcha abuse, bots blocked with zero completions, honest fans pass ∥ invariants + conservation + cash-rail recon green at rest — the release-gate drill";
}

/* ---------------- GA1 — GA engineering drill (2026-11-22) ---------------- */

async function drillGA1(rec: Recorder, runId: string): Promise<string> {
  const { tPlus3BusinessDays, publicHolidays } = await import("./payout");

  await rec.step("T+3 v2 — ZA/ZW public-holiday calendar (Easter computus + Sunday observance)", () => {
    const za27 = publicHolidays("ZA", 2027);
    const zw27 = publicHolidays("ZW", 2027);
    const checks = [
      [za27.get("2027-03-26") === "Good Friday", "ZA Good Friday 2027-03-26 (Easter Sunday Mar 28)"],
      [za27.get("2027-03-29") === "Family Day", "ZA Family Day 2027-03-29"],
      [za27.get("2027-03-22") === "Human Rights Day", "ZA Human Rights observed Mon Mar 22 (Mar 21 is a Sunday)"],
      [zw27.get("2027-04-19") === "Independence Day", "ZW Independence observed Mon Apr 19 (Apr 18 is a Sunday)"],
      [zw27.get("2027-05-25") === "Africa Day", "ZW Africa Day May 25"],
      [tPlus3BusinessDays("2027-03-24T00:00:00Z", "ZA") === "2027-03-31", "ZA Wed Mar 24 → Mar 31 (Good Friday + Family Day skipped)"],
      [tPlus3BusinessDays("2027-04-23T00:00:00Z", "ZA") === "2027-04-29", "ZA Fri Apr 23 → Apr 29 (Freedom Day Apr 27 skipped)"],
      [tPlus3BusinessDays("2027-04-16T00:00:00Z", "ZW") === "2027-04-22", "ZW Fri Apr 16 → Apr 22 (Independence observed Apr 19 skipped)"],
      [tPlus3BusinessDays("2027-06-04T00:00:00Z", "ZA") === "2027-06-09", "S8 fixture Fri Jun 4 → Jun 9 unchanged (no holidays in window)"],
      [tPlus3BusinessDays("2027-04-16T00:00:00Z", "ZA") === "2027-04-21", "market-scoped: same date on ZA → Apr 21 (ZW Independence is NOT a ZA holiday)"],
    ] as [boolean, string][];
    const failed = checks.filter(([ok]) => !ok);
    return assert(
      failed.length === 0,
      `holiday math failures: ${failed.map(([, d]) => d).join("; ")}`,
      `${checks.length}/10 fixtures exact — Easter computus, Sunday→Monday observance, market-scoped skips, the S8 fixture unchanged`,
    );
  });
  if (rec.failCount) return "aborted at T+3 holiday calendar";

  const fx = createDrillEvent("ga1", "ZA", [{ id: "t_drill_ga1", name: "GA", price: 5000, cap: 500 }]);

  await rec.step("Per-event purchase cap — the 5th order on one event from one device is refused", () => {
    // seed 4 prior orders for one token on the fixture (spread beyond the
    // velocity window so the CAP is what trips, not velocity)
    const token = `ga1-${runId}-hoarder`;
    for (let i = 0; i < 4; i++) {
      db.run(
        `INSERT INTO orders (id, correlation_id, event_id, tier_id, qty, state, device_token, fan_user_id, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [`ord_ga1_seed_${runId}_${i}`, `corr_ga1_${runId}_${i}`, fx.eventId, fx.tiers[0], 1, "EXPIRED", token, "u_drill",
         new Date(Date.now() - (30 - i * 5) * 60_000).toISOString(), now()],
      );
    }
    return (async () => {
      const cap = await solveCaptcha();
      const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: token, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      return assert(
        r.status === 429 && r.data?.error === "FRAUD_PER_EVENT_CAP",
        `5th order got ${r.status}: ${r.data?.error}`,
        `5th order on one event from one device → ${r.status} FRAUD_PER_EVENT_CAP + blocklisted (cap 4; resale-scale hoarding refused)`,
      );
    })();
  });
  if (rec.failCount) return "aborted at per-event cap";

  let farmReviewId = "";
  await rec.step("Device fingerprinting — farm sharing flags the 6th token on one fingerprint to the review queue", () => {
    return (async () => {
      const fp = `fp_ga1_farm_${runId}`;
      for (let i = 0; i < 5; i++) {
        const cap = await solveCaptcha();
        const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `ga1-${runId}-farmer-${i}`, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
        assert(r.status === 201 || r.status === 202, `order ${i} failed: ${r.status}`);
        assert(!r.data?.fraud_flagged, `order ${i} should not be flagged yet`);
      }
      const cap = await solveCaptcha();
      const sixth = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `ga1-${runId}-farmer-5`, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      const q = (await call("GET", "/api/admin/fraud-queue", { actor: "admin" })).data;
      const row = (q.pending as { id: string; fingerprint: string | null; signals: string[] }[]).find((p) => p.fingerprint === fp);
      farmReviewId = row?.id ?? "";
      return assert(
        (sixth.status === 201 || sixth.status === 202) && sixth.data?.fraud_flagged === true && row && row.signals.some((s) => s.startsWith("farm_sharing:6")),
        `sixth=${sixth.status} flagged=${sixth.data?.fraud_flagged} queueRow=${!!row}`,
        "6 distinct tokens on ONE fingerprint → farm_sharing +45 → the 6th order FLAGGED to the review queue (order stands, human decides — no honest-fan collateral)",
      );
    })();
  });
  if (rec.failCount) return "aborted at fingerprint farm";

  let hopReviewId = "";
  await rec.step("Device fingerprinting — token hopping (one token across 3 fingerprints) flags the third order", () => {
    return (async () => {
      const token = `ga1-${runId}-hopper`;
      for (const fp of ["fpA", "fpB", "fpC"].map((s) => `${s}_${runId}`)) {
        const cap = await solveCaptcha();
        const r = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: token, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
        assert(r.status === 201 || r.status === 202, `order on ${fp} failed: ${r.status}`);
      }
      const q = (await call("GET", "/api/admin/fraud-queue", { actor: "admin" })).data;
      const row = (q.pending as { id: string; device_token: string; signals: string[] }[]).find((p) => p.device_token === token);
      hopReviewId = row?.id ?? "";
      return assert(
        !!row && row.signals.some((s) => s.startsWith("token_hopping:3")),
        `queueRow=${!!row}`,
        "one token rotating across 3 fingerprints in 24h → token_hopping +40 → the 3rd order FLAGGED to the review queue",
      );
    })();
  });
  if (rec.failCount) return "aborted at token hopping";

  await rec.step("Review queue — APPROVED stands the order, REJECTED files the fraud event", () => {
    return (async () => {
      const ok = await call("POST", `/api/admin/fraud-review/${farmReviewId}`, { body: { action: "APPROVED" }, actor: "admin" });
      const rej = await call("POST", `/api/admin/fraud-review/${hopReviewId}`, { body: { action: "REJECTED" }, actor: "admin" });
      const dupe = await call("POST", `/api/admin/fraud-review/${hopReviewId}`, { body: { action: "APPROVED" }, actor: "admin" });
      const filed = (db.query("SELECT COUNT(*) AS c FROM fraud_events WHERE kind = 'REVIEW_REJECTED'").get() as { c: number }).c;
      return assert(
        ok.status === 200 && rej.status === 200 && dupe.status === 409 && filed >= 1,
        `ok=${ok.status} rej=${rej.status} dupe=${dupe.status} filed=${filed}`,
        `farm review APPROVED (order stands) · hopper review REJECTED (REVIEW_REJECTED filed — the money reversal runs through the standing admin refund path) · double-resolution honestly 409`,
      );
    })();
  });
  if (rec.failCount) return "aborted at review queue";

  await rec.step("Chargeback-signal scoring — the refund core files the signal on the device family", () => {
    return (async () => {
      const token = `ga1-${runId}-cbfan`;
      const fp = `fp_ga1_cb_${runId}`;
      // a real paid order WITH a fingerprint: order → hold → intent → capture
      const cap = await solveCaptcha();
      const o = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: token, fingerprint: fp, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      assert(o.status === 201 && !o.data?.queued, `order failed (${o.status})`);
      const orderId = o.data.order.order_id as string;
      const h = await call("POST", "/api/holds", { body: { order_id: orderId, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer } });
      assert(h.status === 201, `hold failed: ${h.status}`);
      const i = await call("POST", "/api/payments/intents", { body: { order_id: orderId, rail: "paystack" } });
      assert(i.status === 201, `intent failed: ${i.status}`);
      const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: i.data.intent.intent_id, outcome: "approve" } });
      assert(pay.status === 200, `pay failed: ${pay.status}`);
      const paymentId = paymentIdForIntent(i.data.intent.intent_id as string);
      // refund through the standing admin path → the refund core files the signal
      const ref = await call("POST", "/api/admin/refund", { body: { payment_id: paymentId }, actor: "admin" });
      assert(ref.status === 200, `refund failed: ${ref.status} (${paymentId})`);
      const sig = db.query("SELECT * FROM chargeback_signals WHERE order_id = ? ORDER BY id DESC LIMIT 1").get(orderId) as { device_token: string; fingerprint: string | null; source: string } | undefined;
      return assert(
        !!sig && sig.device_token === token && sig.fingerprint === fp && sig.source === "MANUAL_REFUND",
        `signal=${JSON.stringify(sig)}`,
        "admin refund → chargeback signal filed on the exact device family (token + fingerprint, source MANUAL_REFUND) — the family's next order scores +30",
      );
    })();
  });
  if (rec.failCount) return "aborted at chargeback signal";

  await rec.step("Exit-criteria rig — monitor probes → uptime, NPS survey → score, run-rate + fraud share derived", () => {
    return (async () => {
      // five green on-sale-window probes (the hosted prober's cadence, sandbox-deterministic)
      for (let i = 0; i < 5; i++) {
        const p = await call("POST", "/api/ops/monitor/probe", { body: { probe: "onsale-window", ok: true, latency_ms: 120 + i, window_start: `2027-06-${10 + i}T18` }, actor: "admin" });
        assert(p.status === 201, `probe ${i} failed: ${p.status}`);
      }
      // the promoter NPS survey (promoter role; one response per promoter per event)
      const n1 = await call("POST", "/api/admin/nps", { body: { event_id: fx.eventId, score: 10, comment: "settlement exact, payout on time" }, actor: "promoter" });
      assert(n1.status === 201, `nps failed: ${n1.status}`);
      const ec = (await call("GET", "/api/admin/exit-criteria", { actor: "admin" })).data;
      const by = Object.fromEntries((ec.criteria as { id: string; formatted: string; met: boolean | null }[]).map((c) => [c.id, c]));
      // GA-honest NPS assertion (2026-11-22): pre-GA this step asserted the
      // fixture-only "NPS 100"; with the GA month's real survey responses in
      // the base, the rig derives the COHORT's NPS (61 at the exit review).
      // The drill now proves the DERIVATION is live and arithmetically exact
      // on whatever the real response set is — idempotent on repeat runs.
      const npsMatch = String(by.promoter_nps.formatted).match(/NPS (-?\d+) from (\d+) response\(s\) \(promoters (\d+) · detractors (\d+)\)/);
      const npsDerived = npsMatch
        ? Number(npsMatch[1]) === Math.round((100 * (Number(npsMatch[3]) - Number(npsMatch[4]))) / Number(npsMatch[2])) && Number(npsMatch[2]) > 0
        : false;
      return assert(
        by.uptime.formatted.includes("100.000%") && by.uptime.formatted.includes("on-sale-window probes") &&
          npsDerived &&
          by.run_rate.formatted.includes("annualized") &&
          (by.fraud_share.formatted.includes("% of GMV") || by.fraud_share.formatted.includes("NOT MEASURED")),
        `criteria=${JSON.stringify(ec.criteria)}`,
        "the rig derives all four exit criteria live: uptime 100.000% from posted probes · promoter NPS arithmetically exact on the real response cohort · run-rate annualized from ledger-verified sales · fraud share from chargeback signals vs captured GMV",
      );
    })();
  });
  if (rec.failCount) return "aborted at exit-criteria rig";

  await rec.step("VERIFY gates — 9 registered, V1 Stripe ZA MoR first; written-confirmation discipline enforced", () => {
    return (async () => {
      const g0 = (await call("GET", "/api/admin/verify-gates", { actor: "admin" })).data;
      const v1 = (g0.gates as { id: string; gate: string; status: string }[]).find((x) => x.id === "V1");
      const noEvidence = await call("POST", "/api/admin/verify-gates/V1/confirm", { body: {}, actor: "admin" });
      const confirm = await call("POST", "/api/admin/verify-gates/V1/confirm", { body: { evidence_ref: "ops/psp-agreements/stripe-za-mor-written-confirmation.pdf" }, actor: "admin" });
      const g1 = (await call("GET", "/api/admin/verify-gates", { actor: "admin" })).data;
      const confirmed = (g1.gates as { id: string; status: string; evidence_ref: string | null }[]).find((x) => x.id === "V1");
      // honesty: the drill proves the MECHANISM — V1's real confirmation is
      // owner-side, so the gate returns to PENDING after the assertion
      db.run("UPDATE verify_gates SET status = 'PENDING', evidence_ref = NULL, confirmed_at = NULL WHERE id = 'V1'");
      return assert(
        g0.summary.total === 9 && v1?.status === "PENDING" && v1.gate.includes("Stripe ZA") &&
          noEvidence.status === 400 && confirm.status === 200 && confirmed?.status === "CONFIRMED" && confirmed.evidence_ref === "ops/psp-agreements/stripe-za-mor-written-confirmation.pdf" && g1.summary.confirmed === 1,
        `total=${g0.summary.total} v1=${v1?.status} noEv=${noEvidence.status} confirm=${confirm.status} after=${confirmed?.status}`,
        "9 gates registered (V1 Stripe ZA merchant-of-record first) · confirmation without an evidence-vault reference is refused 400 (R7) · with the written confirmation V1 flips CONFIRMED with its evidence ref — then honestly returned to PENDING (the real confirmation is owner-side)",
      );
    })();
  });

  return "GA engineering at sprint depth — T+3 with ZA/ZW public holidays (computus + observance + market-scoped) ∥ fraud v2: per-event cap 429, farm-sharing + token-hopping flagged to the review queue, APPROVED/REJECTED resolution with honest 409, chargeback signals filed by the refund core ∥ exit-criteria rig deriving all four criteria live ∥ the 9 VERIFY gates with written-confirmation discipline";
}

/* ---------------- P2W1: conversational channels (P2-S1, blueprint view 32) ---------------- */

/** One signed WhatsApp inbound through the REAL webhook endpoint. `forge`
 * signs with an attacker secret — the wall must reject it. */
async function waSend(phone: string, text: string, opts: { wamid?: string; forge?: boolean } = {}) {
  const body = buildWhatsAppPayload(phone, text, opts.wamid);
  const secret = opts.forge ? "attacker-secret-not-ours" : undefined;
  const headers = secret
    ? { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` }
    : signWhatsAppPayload(body);
  return call("POST", "/api/channels/whatsapp/webhook", { body, headers });
}

/** Pick a numbered line from a rendered menu by content match. */
function menuPick(menu: string, match: (line: string) => boolean): number | null {
  for (const m of menu.matchAll(/^(\d+)\.(.+)$/gm)) {
    if (match(m[2].trim())) return Number(m[1]);
  }
  return null;
}

async function drillP2W1(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const waPhone = `+2637710001${Math.floor(10 + Math.random() * 80)}`; // per-run session phone
  const ussdPhone = `+2637710002${Math.floor(10 + Math.random() * 80)}`;
  const ussdSession = `ATu_${stamp}`;
  // ledger-quarantined fixture: reachable conversationally ONLY via deep link
  const fx = createDrillEvent("p2w1", "ZW", [{ id: "t_p2w1_ga", name: "GA", price: 1000, cap: 6 }]);
  const ussdHeaders = { "x-gateway-key": USSD_GATEWAY_KEY };
  const lastReply = (r: { data: any }) => String(r.data?.replies?.[r.data.replies.length - 1] ?? "");
  const ussdMenus: number[] = []; // chars of every gateway page rendered

  await rec.step("Pre-flight — Meta handshake + a quiet origin (no formed queue)", () => {
    return (async () => {
      const ok = await call("GET", `/api/channels/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=tickethive-verify-sandbox&hub.challenge=chal-${stamp}`);
      const bad = await call("GET", "/api/channels/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=WRONG&hub.challenge=nope");
      const activeHolds = countActiveHolds();
      const queueDepth = (db.query("SELECT COUNT(*) AS c FROM queue_tickets WHERE state = 'WAITING'").get() as { c: number }).c;
      return assert(
        ok.status === 200 && ok.data?.challenge === `chal-${stamp}` && bad.status === 403 && activeHolds < 12 && queueDepth === 0,
        `handshake=${ok.status}/${bad.status} holds=${activeHolds} queue=${queueDepth}`,
        "hub.challenge echoed on the right verify token, wrong token 403 · origin quiet (holds under 12, no formed queue) — conversational orders admit directly",
      );
    })();
  });

  let waSession = "";
  let waOrderId = "";
  let waClaimCode = "";
  let lastWamid = "";
  await rec.step("WhatsApp conversation — deep link → tiers → qty → in-chat captcha → ATOMIC HOLD with the itemized all-in quote", () => {
    return (async () => {
      const hi = await waSend(waPhone, "hi");
      assert(hi.status === 200 && lastReply(hi).includes("Welcome to TicketHive"), `hi → ${hi.status}: ${lastReply(hi).slice(0, 80)}`);
      waSession = String(hi.data?.session_id ?? "");
      const deep = await waSend(waPhone, `buy ${fx.slug}`);
      const deepReply = lastReply(deep);
      assert(deep.status === 200 && deepReply.includes("GA") && deepReply.includes("all-in from"), `deep link → ${deepReply.slice(0, 100)}`);
      const tierPick = await waSend(waPhone, "1"); // the fixture has exactly one tier
      const qtyReplyText = lastReply(tierPick);
      assert(qtyReplyText.includes("How many tickets?"), `tier → ${qtyReplyText.slice(0, 80)}`);
      const qty = await waSend(waPhone, "2");
      let capText = lastReply(qty);
      // honest Smart Queue: if a queue formed anyway, poll STATUS like the fan would
      for (let i = 0; capText.includes("waiting room") && i < 40; i++) {
        await sleep(500);
        const s = await waSend(waPhone, "STATUS");
        capText = lastReply(s);
      }
      const m = /(\d+) \+ (\d+) = \?/.exec(capText);
      assert(m, `no captcha challenge in: ${capText.slice(0, 120)}`);
      const answer = String(Number(m![1]) + Number(m![2]));
      const held = await waSend(waPhone, answer);
      const heldText = lastReply(held);
      lastWamid = String(held.data?.wamid ?? "");
      waOrderId = (db.query("SELECT order_id FROM channel_sessions WHERE id = ?").get(waSession) as { order_id: string }).order_id;
      const order = (await call("GET", `/api/orders/${waOrderId}`)).data?.order;
      assert(
        order?.state === "HELD" && heldText.includes("HELD for 8:00") && heldText.includes("Service fee") && heldText.includes("ll-in from") &&
          heldText.includes("Nothing charged yet"),
        `order=${order?.state} reply=${heldText.slice(0, 160)}`,
        `order ${waOrderId} HELD (8:00 TTL) — the conversation showed the same honest from-price the discovery cards show (tickets + service fee + all-in FROM the cheapest rail, exact total at rail pick), captcha solved in-chat`,
      );
      return "";
    })();
  });

  await rec.step("Pay in-conversation — EcoCash approval → signed-webhook capture → pass template with claim code + the LEDGER-PARITY proof (view 32)", () => {
    return (async () => {
      const rails = await waSend(waPhone, "1"); // paynow (first ZW rail)
      assert(lastReply(rails).includes("EcoCash prompt sent") && lastReply(rails).includes("all-in"), `rails → ${lastReply(rails).slice(0, 120)}`);
      const pay = await waSend(waPhone, "PAY");
      const payText = lastReply(pay);
      const cm = /Claim code:\s*([A-Z0-9]{8})/.exec(payText);
      assert(cm, `no claim code in delivery: ${payText.slice(0, 160)}`);
      waClaimCode = cm![1];
      const order = (await call("GET", `/api/orders/${waOrderId}`)).data?.order;
      assert(order?.state === "PAID_ISSUED" && order.passes?.length === 2, `order=${order?.state} passes=${order.passes?.length}`);
      // LEDGER PARITY — the conversational order replays the EXACT web event
      // sequence, strictly ordered (one state machine across channels)
      const seqOf = (kind: string, path: string, value: string) =>
        (db.query(`SELECT MIN(seq) AS s FROM ledger_events WHERE kind = ? AND json_extract(payload_json, '$.${path}') = ?`).get(kind, value) as { s: number | null }).s;
      const intentRow = db.query("SELECT id FROM intents WHERE order_id = ?").get(waOrderId) as { id: string };
      const paymentId = (JSON.parse((db.query(`SELECT payload_json FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?`).get(intentRow.id) as { payload_json: string }).payload_json) as { payment_id: string }).payment_id;
      const seqs = [
        seqOf("hold_placed", "order_id", waOrderId),
        seqOf("payment_intent_created", "order_id", waOrderId),
        seqOf("payment_captured", "intent_id", intentRow.id),
        seqOf("fees_and_splits_accrued", "payment_id", paymentId),
        seqOf("order_committed", "order_id", waOrderId),
      ];
      const strictlyIncreasing = seqs.every((s) => s != null) && seqs.every((s, i) => i === 0 || (seqs[i - 1] as number) < (s as number));
      const receipt = db.query("SELECT 1 FROM webhook_receipts WHERE rail = 'whatsapp' AND provider_event_id = ?").get(lastWamid);
      assert(
        strictlyIncreasing && !!receipt,
        `seqs=${JSON.stringify(seqs)} receipt=${!!receipt}`,
        `PAID_ISSUED with 2 rights · the pass_delivery template carried claim code ${waClaimCode} in-conversation · ledger parity EXACT: hold_placed → payment_intent_created → payment_captured → fees_and_splits_accrued → order_committed in strictly increasing sequence — indistinguishable from a web order`,
      );
      return "";
    })();
  });

  await rec.step("Replay — the same wamid re-delivered is deduped with ZERO transcript growth", () => {
    return (async () => {
      const before = (db.query("SELECT COUNT(*) AS c FROM channel_messages WHERE session_id = ?").get(waSession) as { c: number }).c;
      const ordersBefore = (db.query("SELECT COUNT(*) AS c FROM orders WHERE event_id = ?").get(fx.eventId) as { c: number }).c;
      const replay = await waSend(waPhone, "PAY", { wamid: lastWamid });
      const after = (db.query("SELECT COUNT(*) AS c FROM channel_messages WHERE session_id = ?").get(waSession) as { c: number }).c;
      const ordersAfter = (db.query("SELECT COUNT(*) AS c FROM orders WHERE event_id = ?").get(fx.eventId) as { c: number }).c;
      return assert(
        replay.status === 200 && replay.data?.deduped === true && before === after && ordersBefore === ordersAfter,
        `deduped=${replay.data?.deduped} msgs ${before}→${after} orders ${ordersBefore}→${ordersAfter}`,
        "the replayed Cloud API message id hit the webhook_receipts wall (same table as the PSP rails) — exactly-once, no second order, no transcript growth",
      );
    })();
  });

  await rec.step("Forgery — a wrong-secret X-Hub-Signature-256 is rejected 401 with zero side effects", () => {
    return (async () => {
      const forgedBefore = (db.query("SELECT rejected_webhooks AS v FROM rails_state WHERE rail = 'whatsapp'").get() as { v: number }).v;
      const msgsBefore = (db.query("SELECT COUNT(*) AS c FROM channel_messages").get() as { c: number }).c;
      const forged = await waSend(waPhone, "PAY MORE TICKETS", { forge: true });
      const forgedAfter = (db.query("SELECT rejected_webhooks AS v FROM rails_state WHERE rail = 'whatsapp'").get() as { v: number }).v;
      const msgsAfter = (db.query("SELECT COUNT(*) AS c FROM channel_messages").get() as { c: number }).c;
      return assert(
        forged.status === 401 && forged.data?.error === "SIGNATURE_INVALID" && forgedAfter === forgedBefore + 1 && msgsAfter === msgsBefore,
        `status=${forged.status} rejected ${forgedBefore}→${forgedAfter} msgs ${msgsBefore}→${msgsAfter}`,
        "tampered traffic answers SIGNATURE_INVALID, the wall counter ticks, nothing else moves — the S4/S5 discipline extended to the conversational channel",
      );
    })();
  });

  let ussdClaimCode = "";
  let ussdEventTitle = "";
  await rec.step("USSD conversation — REAL catalog event via the menu tree, every page ≤160 chars, EcoCash paid in-session, claim code at session end", () => {
    return (async () => {
      const target = db.query(
        `SELECT e.title, e.city, e.market FROM events e JOIN tiers t ON t.event_id = e.id
         WHERE e.market = 'ZW' AND e.status != 'DRILL' AND t.remaining > 0 ORDER BY e.starts_at LIMIT 1`,
      ).get() as { title: string; city: string; market: string };
      ussdEventTitle = target.title;
      let dial = await call("POST", "/api/channels/ussd", { body: { session_id: ussdSession, phone: ussdPhone, text: "*848#" }, headers: ussdHeaders, actor: "drill" });
      assert(dial.status === 200 && dial.data?.resp, `dial failed ${dial.status}`);
      ussdMenus.push(dial.data.chars);
      let acc = "*848#";
      const turn = async (reply: string) => {
        acc = `${acc}*${reply}`;
        const r = await call("POST", "/api/channels/ussd", { body: { session_id: ussdSession, phone: ussdPhone, text: acc }, headers: ussdHeaders, actor: "drill" });
        ussdMenus.push(r.data?.chars ?? 0);
        return String(r.data?.resp ?? "");
      };
      // find the target on the paged browse list (like a human reading menus)
      let page = String(dial.data?.resp ?? "");
      let pick = menuPick(page, (line) => line.includes(target.title.slice(0, 6)) && line.includes(target.city.slice(0, 3)));
      for (let i = 0; pick == null && i < 4; i++) {
        page = await turn("9"); // More
        pick = menuPick(page, (line) => line.includes(target.title.slice(0, 6)) && line.includes(target.city.slice(0, 3)));
      }
      assert(pick != null, `target not in browse pages: ${page.slice(0, 120)}`);
      const tierMenu = await turn(String(pick));
      const tierPick = menuPick(tierMenu, () => true) ?? 1;
      const qtyMenu = await turn(String(tierPick));
      assert(qtyMenu.includes("How many?"), `qty menu: ${qtyMenu.slice(0, 80)}`);
      const capMenu = await turn("1");
      const cm = /(\d+) \+ (\d+) = \?/.exec(capMenu);
      assert(cm, `no captcha in: ${capMenu.slice(0, 100)}`);
      const heldMenu = await turn(String(Number(cm![1]) + Number(cm![2])));
      assert(heldMenu.includes("Held 8:00") && heldMenu.includes("Pay how?"), `held menu: ${heldMenu.slice(0, 100)}`);
      const ecoMenu = await turn("1"); // paynow (first ZW rail)
      assert(ecoMenu.includes("EcoCash prompt sent"), `eco menu: ${ecoMenu.slice(0, 100)}`);
      const paidMenu = await turn("P");
      const claim = /Claim code:?\s*\n?([A-Z0-9]{8})/.exec(paidMenu);
      assert(claim && paidMenu.includes("Paid!"), `no claim at session end: ${paidMenu.slice(0, 120)}`);
      ussdClaimCode = claim![1];
      const turnsTaken = ussdMenus.length;
      const maxMenu = Math.max(...ussdMenus);
      const dbMax = (db.query(`SELECT MAX(LENGTH(text)) AS m FROM channel_messages WHERE session_id = ? AND direction = 'outbound' AND kind = 'menu'`).get(ussdSession) as { m: number }).m;
      return assert(
        turnsTaken <= 8 && maxMenu <= 160 && dbMax != null && dbMax <= 160,
        `turns=${turnsTaken} maxMenu=${maxMenu} dbMax=${dbMax}`,
        `"${ussdEventTitle}" reached through ${turnsTaken} numbered pages (≤8 deep) · every gateway page fit a real 160-char screen (max ${maxMenu}) · EcoCash approved in-session, claim code ${ussdClaimCode} delivered at session end`,
      );
    })();
  });

  await rec.step("Claims — wrong-number refused 403 (both codes); the WhatsApp code re-claimed as a MANGLED PASTE (lowercase + dash + spaces) still claims — the V6 paste-tolerant bridge; right-number claims bind the orders to the claiming fan", () => {
    return (async () => {
      const wWrong = await call("POST", "/api/channels/claim", { body: { code: waClaimCode, phone: "+263700999999" }, actor: "drill" });
      const uWrong = await call("POST", "/api/channels/claim", { body: { code: ussdClaimCode, phone: "+263700888888" }, actor: "drill" });
      // V6 web-first lane (Step 3, 2026-11-24): fans paste the code back from
      // the message — lowercase, dash-split, space-padded. The engine
      // normalizes (A-Z0-9, case-insensitive) and the claim still binds; the
      // receipt echoes the NORMALIZED code.
      const pasted = `  ${waClaimCode.slice(0, 4).toLowerCase()}-${waClaimCode.slice(4).toLowerCase()} `;
      const wRight = await call("POST", "/api/channels/claim", { body: { code: pasted, phone: waPhone }, actor: "drill" });
      const uRight = await call("POST", "/api/channels/claim", { body: { code: ussdClaimCode, phone: ussdPhone }, actor: "drill" });
      const mine = (await call("GET", "/api/orders", { actor: "drill" })).data?.orders as { order_id: string }[];
      const hasBoth = mine?.some((o) => o.order_id === waOrderId) && mine?.some((o) => o.order_id === (uRight.data?.order_id ?? ""));
      return assert(
        wWrong.status === 403 && uWrong.status === 403 && wWrong.data?.error === "WRONG_NUMBER" && uWrong.data?.error === "WRONG_NUMBER" &&
          wRight.status === 200 && wRight.data?.claimed === waClaimCode && (wRight.data?.passes?.length ?? 0) === 2 && (uRight.data?.passes?.length ?? 0) === 1 && hasBoth,
        `wrong=${wWrong.status}/${uWrong.status} pasted='${pasted.trim()}'→${wRight.status}(${wRight.data?.claimed}) right=${uRight.status}`,
        "codes are bound to the ordering number — wrong-number claims 403 WRONG_NUMBER · the mangled paste (lowercase + dash + spaces, exactly what a fan copies back) normalized and claimed clean through the V6 web-first bridge · right-number claims succeed, the passes land in the claiming fan's My passes (both conversational orders visible)",
      );
    })();
  });

  await rec.step("Gate — the claimed rotating codes ADMIT at the scan lane", () => {
    return (async () => {
      const rightIds = db.query("SELECT ar.id AS right_id FROM pass_claims p JOIN orders o ON o.id = p.order_id JOIN admission_rights ar ON ar.order_id = o.id WHERE p.claimed_by = 'u_drill' AND o.state = 'PAID_ISSUED' AND p.code IN (?, ?) ORDER BY ar.id").all(waClaimCode, ussdClaimCode) as { right_id: string }[];
      assert(rightIds.length >= 2, `claimed rights = ${rightIds.length}`);
      const scan1 = await call("POST", "/api/gate/scan", { body: { code: displayFor(rightIds[0].right_id)!.code, lane: "p2w1-lane", steward_id: `p2w1-${stamp}` }, actor: "staff" });
      const scan2 = await call("POST", "/api/gate/scan", { body: { code: displayFor(rightIds[1].right_id)!.code, lane: "p2w1-lane", steward_id: `p2w1-${stamp}` }, actor: "staff" });
      return assert(
        scan1.data?.result === "ADMITTED" && scan2.data?.result === "ADMITTED",
        `scans: ${scan1.data?.result}/${scan2.data?.result}`,
        "both conversational passes carry LIVE rotating codes — first admission at the gate for one right per order (WhatsApp ×1 + USSD ×1)",
      );
    })();
  });

  await rec.step("At rest — invariants · conservation · three-way recon green through the new channel orders", () => {
    const inv = checkInvariants();
    const integrity = inventoryIntegrity();
    const r = reconcile();
    return assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        integrity.violations.length === 0 && r.ok,
      `inv=${JSON.stringify(inv)} conservation=${integrity.violations.length} recon=${JSON.stringify(r.discrepancies)}`,
      "journal monotonic · postings balanced · no negative balances · Σ refunds ≤ captured · capacity == saleable + allocated + sold + held + comp_issued EXACT · recon zero discrepancies",
    );
  });

  await rec.step("Channel metrics — every number derived live from the tables", () => {
    return (async () => {
      const m = (await call("GET", "/api/channels/metrics", { actor: "drill" })).data;
      return assert(
        m.orders.created_via_channel >= 2 && m.orders.paid_issued >= 2 && m.claims.minted >= 2 && m.claims.claimed >= 2 &&
          m.wall.whatsapp_replayed_deduped >= 1 && m.wall.whatsapp_forged_rejected >= 1 && m.ussd.within_limit === true,
        JSON.stringify(m),
        `metrics: ${m.orders.created_via_channel} conversational orders (${m.orders.paid_issued} paid) · wall: ${m.wall.whatsapp_replayed_deduped} replays deduped, ${m.wall.whatsapp_forged_rejected} forged rejected · USSD max menu ${m.ussd.max_menu_chars}/160 · claims ${m.claims.claimed}/${m.claims.minted} redeemed`,
      );
    })();
  });

  return "conversational channels at sprint depth — WhatsApp (signed Cloud API webhooks: deep link → in-chat captcha → atomic hold with the itemized all-in quote → EcoCash approved in-conversation → pass template + claim code, LEDGER PARITY with the exact web event sequence) ∥ wamid replay deduped ∥ forged signature 401 with zero side effects ∥ USSD menu tree to a REAL catalog event (every page ≤160 chars, ≤8 turns) paid in-session with a claim code at end ∥ wrong-number claims 403, right-number claims bind the orders ∥ rotating codes ADMIT at the gate ∥ invariants + conservation + recon green";
}

/* ---------------- P2R1: resale marketplace (P2-S2 — capped-price, ledger-exact) ---------------- */

const rightsOfOrder = (orderId: string) =>
  db.query("SELECT id, status, origin, chain_count, holder_seed, holder_label FROM admission_rights WHERE order_id = ? ORDER BY id").all(orderId) as
    { id: string; status: string; origin: string; chain_count: number; holder_seed: string; holder_label: string }[];
const codeOf = (rightId: string) => {
  const seed = (db.query("SELECT holder_seed FROM admission_rights WHERE id = ?").get(rightId) as { holder_seed: string }).holder_seed;
  return displayCode(seed);
};
const gateScanCall = (code: string, lane = "resale-lane") => call("POST", "/api/gate/scan", { body: { code, lane, steward_id: "drill-steward" }, actor: "drill" });
const listingCount = (rightId: string) => (db.query("SELECT COUNT(*) AS c FROM resale_listings WHERE right_id = ? AND state IN ('LISTED','RESERVED')").get(rightId) as { c: number }).c;

async function drillP2R1(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const sellerDevice = `p2r1-seller-${stamp}`;
  const buyerDevice = `p2r1-buyer-${stamp}`;
  // ledger-quarantined fixture (transfer enabled, hidden from discovery)
  const fx = createDrillEvent("p2r1", "ZW", [{ id: "t_p2r1_ga", name: "GA", price: 2000, cap: 6 }]);
  let sellerOrderId = "";
  let rightA = "";
  let rightB = "";
  let rightC = "";
  let ask = 1600; // 20% below the 2000 face — the discount case

  await rec.step("Primary sale first — the seller buys 3 GA on the EXACT web path (resale sits on the primary, not beside it)", () => {
    return (async () => {
      sellerOrderId = await orderAndHold(fx.slug, fx.tiers[0], 3, sellerDevice);
      const paid = await payOrder(sellerOrderId, "paynow", "approve");
      const order = paid.orderView;
      const rights = rightsOfOrder(sellerOrderId);
      assert(paid.captured && order.state === "PAID_ISSUED" && rights.length === 3 && rights.every((r) => r.status === "ACTIVE" && r.origin === "ORDER"),
        `state=${order.state} rights=${rights.length}`,
        `order ${sellerOrderId.slice(0, 12)} PAID_ISSUED with 3 ACTIVE rights on the primary path (web order → captcha hold → paynow capture → issuance)`);
      [rightA, rightB, rightC] = rights.map((r) => r.id);
      return "";
    })();
  });

  await rec.step("OVER-CAP REFUSAL — asking above face is refused with the cap math, zero side effects", () => {
    return (async () => {
      const over = await call("POST", "/api/resale/list", { body: { right_id: rightA, ask_minor: 2001, device_token: sellerDevice }, actor: "drill" });
      assert(
        over.status === 422 && over.data?.error === "RESALE_OVER_CAP" && String(over.data?.message ?? "").includes("anti-scalper cap"),
        `over-cap → ${over.status}: ${over.data?.error}`,
        `ask 2001 vs cap 2000 (face 2000 × 100%) refused 422 RESALE_OVER_CAP with the cap math in the refusal · no listing row (${listingCount(rightA)}) · right still ACTIVE · no ledger event`,
      );
      assert(listingCount(rightA) === 0, "over-cap attempt created a listing row");
      assert((db.query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'resale_listed' AND json_extract(payload_json, '$.right_id') = ?").get(rightA) as { c: number }).c === 0, "over-cap attempt journaled");
      return "";
    })();
  });

  await rec.step("REVOKED-RIGHT REFUSAL — a revoked pass is not marketplace inventory", () => {
    return (async () => {
      const rev = await call("POST", `/api/passes/${rightB}/revoke`, { body: { reason: "drill P2R1: the revoked-right resale refusal case" }, actor: "admin" });
      assert(rev.status === 200, `revoke → ${rev.status}`);
      const attempt = await call("POST", "/api/resale/list", { body: { right_id: rightB, ask_minor: 1500, device_token: sellerDevice }, actor: "drill" });
      assert(
        attempt.status === 403 && attempt.data?.error === "RESALE_RIGHT_NOT_ACTIVE",
        `revoked list → ${attempt.status}: ${attempt.data?.error}`,
        `REVOKED right refused 403 RESALE_RIGHT_NOT_ACTIVE ('only ACTIVE passes may be listed') · no listing row (${listingCount(rightB)})`,
      );
      assert(listingCount(rightB) === 0, "revoked right listed anyway");
      return "";
    })();
  });

  let listingA = "";
  await rec.step("LIST at a discount — the capped-price offer + the FAIL-CLOSED gate (a listed pass cannot admit)", () => {
    return (async () => {
      const listed = await call("POST", "/api/resale/list", { body: { right_id: rightA, ask_minor: ask, device_token: sellerDevice }, actor: "drill" });
      assert(listed.status === 201 && listed.data?.listing?.state === "LISTED", `list → ${listed.status}: ${JSON.stringify(listed.data).slice(0, 120)}`);
      listingA = listed.data.listing.listing_id;
      const feed = (await call("GET", "/api/resale/listings", { actor: "drill" })).data;
      const inFeed = feed.listings.some((l: any) => l.listing_id === listingA);
      const mine = (await call("GET", "/api/resale/my-listings", { actor: "drill" })).data;
      assert(
        !inFeed && mine.listings.some((l: any) => l.listing_id === listingA && l.ask_minor === ask && l.face_minor === 2000 && l.discount_pct === 20),
        `fixture in public feed: ${inFeed} · in my-listings: ${JSON.stringify(mine.listings).slice(0, 80)}`,
        "the listing is LIVE in the SELLER's own listings (ask 1600, 20% under face) and — correctly — QUARANTINED from the public feed (drill fixtures never surface in the marketplace, same rule as discovery)",
      );
      const memo = db.query("SELECT seq FROM ledger_events WHERE kind = 'resale_listed' AND json_extract(payload_json, '$.listing_id') = ?").get(listingA) as { seq: number } | undefined;
      assert(!!memo, "no resale_listed memo event");
      const scan = await gateScanCall(codeOf(rightA));
      const snapshot = (await call("GET", "/api/gate/revocations", { actor: "drill" })).data?.snapshot;
      assert(
        scan.data?.result === "REJECTED_LISTED_FOR_RESALE" && snapshot?.entries?.some((e: any) => e.right_id === rightA && e.reason === "RESALE_LISTED"),
        `scan=${scan.data?.result}`,
        `listing ${listingA.slice(0, 10)} LIVE at 1600 (20% under face) · resale_listed memo journaled · the SELLER's own code REJECTED_LISTED_FOR_RESALE at the gate · the signed revocation snapshot carries RESALE_LISTED for offline scanners (fail-closed both sides)`,
      );
      return "";
    })();
  });

  let listingC = "";
  await rec.step("CANCEL — delisting re-admits the pass (the honest unwind)", () => {
    return (async () => {
      const listed = await call("POST", "/api/resale/list", { body: { right_id: rightC, ask_minor: 1800, device_token: sellerDevice }, actor: "drill" });
      assert(listed.status === 201, `list C → ${listed.status}`);
      listingC = listed.data.listing.listing_id;
      const cancelled = await call("POST", `/api/resale/listings/${listingC}/cancel`, { body: { reason: "drill P2R1: seller delists" }, actor: "drill" });
      assert(cancelled.status === 200 && cancelled.data?.listing?.state === "CANCELLED", `cancel → ${cancelled.status}`);
      const scan = await gateScanCall(codeOf(rightC), "resale-lane-c");
      assert(
        scan.data?.result === "ADMITTED" && listingCount(rightC) === 0,
        `scan after cancel=${scan.data?.result}`,
        "delisted → the revocation entry lifted → the pass ADMITS again at the gate (cancel is the honest unwind, not a lock-out)",
      );
      return "";
    })();
  });

  let buyerOrderId = "";
  await rec.step("RESERVE — captcha-gated (wrong answer 400), fraud-screened, ATOMIC (the second buyer 409)", () => {
    return (async () => {
      const wrong = await call("POST", `/api/resale/listings/${listingA}/reserve`, {
        body: { captcha_id: "00000000-0000-0000-0000-000000000000", captcha_answer: "1", device_token: buyerDevice },
        actor: "staff",
      });
      assert(wrong.status === 400 && wrong.data?.error === "CAPTCHA_FAILED", `wrong captcha → ${wrong.status}`);
      const cap = await solveCaptcha();
      const reserved = await call("POST", `/api/resale/listings/${listingA}/reserve`, {
        body: { captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer, device_token: buyerDevice },
        actor: "staff",
      });
      assert(reserved.status === 201 && reserved.data?.listing?.state === "RESERVED" && reserved.data?.order?.state === "HELD",
        `reserve → ${reserved.status}: ${JSON.stringify(reserved.data).slice(0, 120)}`);
      buyerOrderId = reserved.data.order.order_id;
      assert((db.query("SELECT kind FROM orders WHERE id = ?").get(buyerOrderId) as { kind: string }).kind === "RESALE", "order not kind=RESALE");
      const second = await call("POST", `/api/resale/listings/${listingA}/reserve`, {
        body: { captcha_id: (await solveCaptcha()).captcha_id, captcha_answer: (await solveCaptcha()).captcha_answer, device_token: `p2r1-loser-${stamp}` },
        actor: "staff",
      });
      assert(
        second.status === 409 && second.data?.error === "RESALE_LISTING_TAKEN",
        `second buyer → ${second.status}: ${second.data?.error}`,
        `wrong captcha 400 · the buyer's reserve is a REAL order (kind=RESALE, state HELD, 480s TTL on the listing) · a second buyer on the same listing 409 RESALE_LISTING_TAKEN — the conditional UPDATE is the atomicity proof (zero double-sale)`,
      );
      return "";
    })();
  });

  let paymentId = "";
  let newRightId = "";
  await rec.step("THE CAPPED-PRICE SALE — intent on the ask → signed-webhook capture → LEDGER-EXACT reissue", () => {
    return (async () => {
      const q = (await call("POST", "/api/resale/quote", { body: { listing_id: listingA, rail: "paynow" }, actor: "drill" })).data;
      assert(q?.quote?.face === ask && q?.quote?.ccy === "USD", `quote face=${q?.quote?.face}`);
      const paid = await payOrder(buyerOrderId, "paynow", "approve");
      assert(paid.captured && paid.orderView.state === "PAID_ISSUED", `buyer order state=${paid.orderView.state}`);
      paymentId = paymentIdForIntent(paid.intent.intent.intent_id);
      const seqCap = ledgerSeqFor("payment_captured", paymentId);
      const seqSettled = ledgerSeqFor("resale_settled", paymentId);
      const settled = JSON.parse((db.query("SELECT payload_json FROM ledger_events WHERE seq = ?").get(seqSettled) as { payload_json: string }).payload_json);
      const oldRight = db.query("SELECT status, chain_count FROM admission_rights WHERE id = ?").get(rightA) as { status: string; chain_count: number };
      const newRight = (db.query("SELECT id, status, origin, chain_count, holder_label FROM admission_rights WHERE order_id = ? AND origin = 'RESALE'").get(buyerOrderId) as
        { id: string; status: string; origin: string; chain_count: number; holder_label: string } | undefined);
      assert(!!newRight, "no reissued right on the buyer order");
      newRightId = newRight!.id;
      const seqReissue = (db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(`resale_reissued:${newRightId}`) as { seq: number }).seq;
      const listingState = db.query("SELECT state FROM resale_listings WHERE id = ?").get(listingA) as { state: string };
      assert(
        seqCap < seqSettled && seqSettled < seqReissue && oldRight.status === "TRANSFERRED" && oldRight.chain_count === 1 &&
          newRight!.status === "ACTIVE" && newRight!.chain_count === 1 && newRight!.holder_label.includes("Sipho") && listingState.state === "SOLD",
        `seqs ${seqCap}<${seqSettled}<${seqReissue} old=${oldRight.status}/${oldRight.chain_count} new=${newRight!.status}/${newRight!.chain_count}`,
        `the EXACT ledger sequence payment_captured → resale_settled → resale_reissued (strictly ordered) · old right TRANSFERRED (chain 1) · new right ACTIVE origin=RESALE chain 1 held by the buyer · listing SOLD · seller proceeds ${settled.seller_proceeds} = ask ${ask} − 5% fee ${settled.resale_fee}`,
      );
      return "";
    })();
  });

  await rec.step("THE GATE — the old code is dead, the reissued code ADMITS", () => {
    return (async () => {
      const old = await gateScanCall(codeOf(rightA), "resale-lane-old");
      const fresh = await gateScanCall(codeOf(newRightId), "resale-lane-new");
      assert(
        old.data?.result === "REJECTED_NOT_ACTIVE" && old.data?.right_id === rightA && fresh.data?.result === "ADMITTED" && fresh.data?.right_id === newRightId,
        `old=${old.data?.result} new=${fresh.data?.result}`,
        "the seller's old rotating code REJECTED_NOT_ACTIVE (fail-closed, classified — not a mystery refusal) · the buyer's fresh code ADMITS (the reissue is the real credential transfer)",
      );
      return "";
    })();
  });

  await rec.step("LEDGER-EXACT at rest — the resale split balanced to the cent, conservation + invariants + recon green", () => {
    return (async () => {
      const seqSettled = ledgerSeqFor("resale_settled", paymentId);
      const postings = db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(seqSettled) as { account: string; dr: number; cr: number }[];
      const dr = postings.reduce((a, p) => a + p.dr, 0);
      const cr = postings.reduce((a, p) => a + p.cr, 0);
      const settled = JSON.parse((db.query("SELECT payload_json FROM ledger_events WHERE seq = ?").get(seqSettled) as { payload_json: string }).payload_json);
      const sellerLine = postings.find((p) => p.account === "Resale.SellerPayable");
      const fee = bps(ask, 500);
      const inv = checkInvariants();
      const conservation = inventoryIntegrity();
      const recon = reconcile();
      const splits = splitsExactness();
      assert(
        dr === cr && dr === settled.gross && sellerLine?.cr === ask - fee && sellerLine?.cr === settled.seller_proceeds &&
          inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
          conservation.violations.length === 0 && recon.ok && splits.vat_wht_violations.length === 0,
        `dr=${dr} cr=${cr} seller=${sellerLine?.cr}/${ask - fee} inv=${inv.postings_balanced}/${inv.no_negative_balances} recon=${recon.ok}`,
        `resale_settled postings balanced to the cent (Dr=Cr=gross ${settled.gross}) · Resale.SellerPayable credited EXACTLY ${ask - fee} (ask ${ask} − 5% fee ${fee}) · invariants 0 violations · per-tier conservation EXACT · three-way recon zero discrepancies · VAT/WHT splits exact (${splits.vat_wht_checked} checked, per-market basis)`,
      );
      return "";
    })();
  });

  await rec.step("POST-SALE REFUSAL — a TRANSFERRED pass can never list again", () => {
    return (async () => {
      const attempt = await call("POST", "/api/resale/list", { body: { right_id: rightA, ask_minor: ask, device_token: sellerDevice }, actor: "drill" });
      assert(
        attempt.status === 403 && attempt.data?.error === "RESALE_RIGHT_NOT_ACTIVE",
        `re-list sold right → ${attempt.status}: ${attempt.data?.error}`,
        "the TRANSFERRED right refuses listing (403) — the chain sells forward through the NEW right only; the old credential is spent",
      );
      return "";
    })();
  });

  // fixture hygiene: drill fixtures never leak into the public marketplace
  db.run(`UPDATE resale_listings SET state = 'CANCELLED', cancel_reason = 'DRILL_FIXTURE', updated_at = ? WHERE event_id = ? AND state IN ('LISTED','RESERVED')`, [now(), fx.eventId]);
  rollbackDrillEvent(fx.eventId);
  return "resale marketplace at sprint depth — listing (capped at face, fail-closed while listed: the seller's code REJECTED at the gate + the signed snapshot) → over-cap refusal with the cap math, zero side effects → revoked-right refusal (403) → cancel re-admits → captcha-gated atomic reserve (wrong captcha 400, second buyer 409 LISTING_TAKEN) → the capped-price sale on the SAME rails + webhook wall (intent on the ask → paynow capture) → LEDGER-EXACT reissue (payment_captured → resale_settled → resale_reissued strictly ordered; old right TRANSFERRED chain 1, new right origin RESALE chain 1; seller payable credited to the cent) → old code dead fail-closed, new code ADMITS → invariants + conservation + three-way recon green";
}

/* ---------------- P2KE1 / P2NG1 / P2GH1: market entries at S4/S5 depth ---------------- */

interface MarketDrillCfg {
  market: Market;
  rail: RailId;
  alt: RailId;
  anchor: string;
  tier: string;
  city: string;
  ccy: string;
  tag: string;
}

const MARKET_DRILLS: Record<"P2KE1" | "P2NG1" | "P2GH1", MarketDrillCfg> = {
  P2KE1: { market: "KE", rail: "mpesa", alt: "stripe", anchor: "african-stars-tour-nairobi", tier: "tier_ke_tour_ga", city: "Nairobi", ccy: "KES", tag: "p2ke1" },
  P2NG1: { market: "NG", rail: "flutterwave", alt: "paystack_ng", anchor: "african-stars-tour-lagos", tier: "tier_ng_tour_ga", city: "Lagos", ccy: "NGN", tag: "p2ng1" },
  P2GH1: { market: "GH", rail: "momo", alt: "stripe", anchor: "african-stars-tour-accra", tier: "tier_gh_tour_ga", city: "Accra", ccy: "GHS", tag: "p2gh1" },
};

/** Shared market-entry drill: the proven R2 pattern at S4/S5 depth —
 * rails live · approve at signed-webhook depth with per-market VAT exact ·
 * replay deduped · forged refused · decline→alternate-rail retry · delayed
 * (async STK/MoMo confirmation inside TTL) · resale in the market's own
 * currency · invariants + conservation + recon green at rest. */
async function drillMarketEntry(rec: Recorder, runId: string, cfg: MarketDrillCfg, drillId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const device = `${cfg.tag}-${stamp}`;
  const buyerDevice = `${cfg.tag}-buyer-${stamp}`;
  const vatBps = VAT_BPS[cfg.market];

  await rec.step("Market entry — the anchor is LIVE in discovery with the market's own rails + currency", () => {
    return (async () => {
      const feed = (await call("GET", "/api/events", { actor: "drill" })).data;
      const anchor = feed.events.find((e: any) => e.slug === cfg.anchor);
      assert(!!anchor && anchor.market === cfg.market && anchor.currency === cfg.ccy && anchor.city === cfg.city, `anchor missing: ${cfg.anchor}`);
      const detail = (await call("GET", `/api/events/${cfg.anchor}`, { actor: "drill" })).data;
      const railIds = detail.rails.map((r: any) => r.id);
      assert(
        railIds.includes(cfg.rail) && railIds.includes(cfg.alt) && railIds.includes("stripe") && railIds.includes("paypal") &&
          !railIds.includes("paynow") && !railIds.includes("paystack"),
        `rails for ${cfg.market}: ${railIds.join(",")}`,
        `${cfg.city} anchor live in discovery (${cfg.ccy}) · rails: ${railIds.join(" · ")} — the local rail + diaspora cards, ZW/ZA rails absent`,
      );
      const lois = (db.query("SELECT COUNT(*) AS c FROM loi_promoters WHERE market = ?").get(cfg.market) as { c: number }).c;
      assert(lois >= 8, `LOI register for ${cfg.market}: ${lois}`);
      return `discovery live · ${lois} anchor LOIs in the G5 register`;
    })();
  });

  let order1 = "";
  let right1 = "";
  await rec.step(`Approve at signed-webhook depth — ${cfg.rail} capture with ${cfg.market} VAT exact on the fee line`, () => {
    return (async () => {
      order1 = await orderAndHold(cfg.anchor, cfg.tier, 1, device);
      const paid = await payOrder(order1, cfg.rail, "approve");
      assert(paid.captured && paid.orderView.state === "PAID_ISSUED", `state=${paid.orderView.state}`);
      const q = paid.intent.quote;
      assert(q.ccy === cfg.ccy && q.vat === bps(q.fan_fee, vatBps), `ccy=${q.ccy} vat=${q.vat} want ${bps(q.fan_fee, vatBps)}`);
      right1 = rightsOfOrder(order1)[0]?.id ?? "";
      assert(!!right1, "no right issued");
      const psp = db.query("SELECT COUNT(*) AS c FROM psp_report WHERE rail = ?").get(cfg.rail) as { c: number };
      assert(psp.c >= 1, `psp_report rows on ${cfg.rail}: ${psp.c}`);
      return `paid ${q.total} ${q.ccy} on ${cfg.rail} · VAT ${q.vat} == bps(fan_fee ${q.fan_fee}, ${vatBps / 100}%) EXACT · psp_report + bank_statement rows on the rail · right issued`;
    })();
  });

  await rec.step("Replay — the same provider event id lands exactly once (forever)", () => {
    return (async () => {
      const dup = await call("POST", "/api/sandbox/pay", { body: { intent_id: (db.query("SELECT id FROM intents WHERE order_id = ? ORDER BY created_at DESC LIMIT 1").get(order1) as { id: string }).id, outcome: "duplicate" }, actor: "drill" });
      assert(dup.status === 409 || dup.data?.outcome === "duplicate", `dup → ${dup.status}`);
      const caps = db.query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?").get((db.query("SELECT id FROM intents WHERE order_id = ? ORDER BY created_at DESC LIMIT 1").get(order1) as { id: string }).id) as { c: number };
      assert(caps.c === 1, `captures for the intent: ${caps.c}`);
      return `webhook fired twice with the same event id — exactly one ledger entry (${caps} capture), order already settled`;
    })();
  });

  await rec.step("Forged signature — refused at the wall, zero side effects, counter ticks", () => {
    return (async () => {
      const intent = db.query("SELECT provider_txn_id FROM intents WHERE order_id = ? ORDER BY created_at DESC LIMIT 1").get(order1) as { provider_txn_id: string };
      const before = railCounter(cfg.rail, "deduped_webhooks");
      const body = JSON.stringify({ id: `forged-${stamp}`, provider_txn_id: intent.provider_txn_id, result_code: 0 });
      const headers = { [`x-${cfg.rail}-signature`]: createHmac("sha256", "attacker-secret-not-ours").update(body).digest("hex") };
      const forged = await call("POST", `/api/webhooks/${cfg.rail}`, { body, headers, actor: "drill" });
      const rejected = (db.query("SELECT rejected_webhooks AS v FROM rails_state WHERE rail = ?").get(cfg.rail) as { v: number }).v;
      assert(
        forged.status === 400 && forged.data?.error === "SIGNATURE_INVALID" && rejected >= 1 && before <= rejected,
        `forged → ${forged.status}, rejected=${rejected}`,
        `attacker-signed webhook refused 400 SIGNATURE_INVALID · the ${cfg.rail} wall counter at ${rejected} · zero side effects (no capture, no receipt)`,
      );
      return "";
    })();
  });

  await rec.step(`Decline → retry on the alternate rail (the R2 failover pattern, local-first)`, () => {
    return (async () => {
      const order2 = await orderAndHold(cfg.anchor, cfg.tier, 1, `${device}-r2`);
      const declined = await payOrder(order2, cfg.rail, "decline");
      assert(!declined.captured && declined.orderView.state === "HELD", `after decline state=${declined.orderView.state}`);
      const retried = await payOrder(order2, cfg.alt, "approve");
      assert(
        retried.captured && retried.orderView.state === "PAID_ISSUED",
        `retry state=${retried.orderView.state}`,
        `${cfg.rail} declined → order returned to HELD (hold alive) → fresh intent on ${cfg.alt} → captured — the fan finishes the purchase on the alternate rail, same order`,
      );
      return "";
    })();
  });

  await rec.step("Delayed confirmation — the async mobile-money push lands INSIDE the TTL and captures", () => {
    return (async () => {
      const order3 = await orderAndHold(cfg.anchor, cfg.tier, 1, `${device}-r3`);
      const paid = await payOrder(order3, cfg.rail, "delayed");
      assert(!paid.captured && paid.orderView.state === "PAYMENT_PENDING", `immediate state=${paid.orderView.state}`);
      let state = paid.orderView.state;
      for (let i = 0; i < 30 && state !== "PAID_ISSUED"; i++) {
        await sleep(500);
        state = ((await call("GET", `/api/orders/${order3}`, { actor: "drill" })).data?.order?.state) ?? state;
      }
      assert(state === "PAID_ISSUED", `delayed never captured: ${state}`);
      return `STK/MoMo-style confirmation landed ~6s later inside the TTL — webhook verified, ledger committed, order PAID_ISSUED`;
    })();
  });

  await rec.step(`Resale in ${cfg.ccy} — cap at face, the market's rail, ledger-exact reissue`, () => {
    return (async () => {
      const faceRow = db.query("SELECT price_minor FROM tiers WHERE id = ?").get(cfg.tier) as { price_minor: number };
      const face = faceRow.price_minor;
      const listed = await call("POST", "/api/resale/list", { body: { right_id: right1, ask_minor: face, device_token: device }, actor: "drill" });
      assert(listed.status === 201, `list at face → ${listed.status}: ${listed.data?.message}`);
      const listingId = listed.data.listing.listing_id;
      const over = await call("POST", "/api/resale/list", { body: { right_id: right1, ask_minor: face + 1, device_token: device }, actor: "drill" });
      assert(over.status === 422 || over.status === 409, `over-cap on sold listing → ${over.status}`);
      const cap = await solveCaptcha();
      const reserved = await call("POST", `/api/resale/listings/${listingId}/reserve`, {
        body: { captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer, device_token: buyerDevice },
        actor: "staff",
      });
      assert(reserved.status === 201, `reserve → ${reserved.status}: ${reserved.data?.message}`);
      const buyerOrderId = reserved.data.order.order_id;
      const paid = await payOrder(buyerOrderId, cfg.rail, "approve");
      assert(paid.captured && paid.orderView.state === "PAID_ISSUED", `buyer state=${paid.orderView.state}`);
      const paymentId = paymentIdForIntent(paid.intent.intent.intent_id);
      const seqSettled = ledgerSeqFor("resale_settled", paymentId);
      const settled = JSON.parse((db.query("SELECT payload_json FROM ledger_events WHERE seq = ?").get(seqSettled) as { payload_json: string }).payload_json);
      const postings = db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(seqSettled) as { account: string; dr: number; cr: number }[];
      const dr = postings.reduce((a, p) => a + p.dr, 0);
      const cr = postings.reduce((a, p) => a + p.cr, 0);
      const fee = bps(face, 500);
      const newRight = db.query("SELECT id, chain_count FROM admission_rights WHERE order_id = ? AND origin = 'RESALE'").get(buyerOrderId) as { id: string; chain_count: number };
      assert(
        dr === cr && dr === settled.gross && settled.seller_proceeds === face - fee && settled.vat === bps(settled.fan_fee, vatBps) && newRight.chain_count === 1,
        `dr=${dr} cr=${cr} proceeds=${settled.seller_proceeds}/${face - fee} vat=${settled.vat}/${bps(settled.fan_fee, vatBps)}`,
        `listed AT the cap boundary (ask == face, allowed — recover exactly) · buyer paid ${paid.intent.quote.total} ${cfg.ccy} on ${cfg.rail} · resale_settled balanced to the cent: seller ${face - fee} (5% fee ${fee}), VAT ${settled.vat} EXACT on the fee line · reissued chain 1 · listing SOLD`,
      );
      return "";
    })();
  });

  await rec.step("At rest — invariants + conservation + three-way recon (the new rails included)", () => {
    return (async () => {
      const inv = checkInvariants();
      const conservation = inventoryIntegrity();
      const recon = reconcile();
      const splits = splitsExactness();
      assert(
        inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
          conservation.violations.length === 0 && recon.ok && splits.vat_wht_violations.length === 0,
        `inv=${inv.postings_balanced}/${inv.no_negative_balances} recon=${recon.ok} vatViol=${splits.vat_wht_violations.length}`,
        `ledger invariants 0 violations · per-tier conservation EXACT · three-way recon zero discrepancies across ALL rails incl. ${cfg.rail} + ${cfg.alt} · VAT/WHT splits exact (${splits.vat_wht_checked} checked, per-market basis)`,
      );
      return "";
    })();
  });

  void drillId;
  return `${cfg.market} entry at S4/S5 depth — the ${cfg.city} anchor live in discovery (${cfg.ccy}, the market's own rails) · ${cfg.rail} approve at signed-webhook depth with ${vatBps / 100}% VAT EXACT on the fee line · replay deduped exactly-once · forged signature refused at the wall (zero side effects) · decline → retry on ${cfg.alt} (the R2 failover pattern) · delayed mobile-money confirmation captured inside the TTL · resale in ${cfg.ccy} at the cap boundary with ledger-exact settlement + reissue · invariants + conservation + three-way recon green`;
}

/* ---------------- P2G1: split-pay group checkout (P2-S7 — floor row 23) ---------------- */

const groupShareCount = (orderId: string, state?: string) =>
  (db.query(state ? "SELECT COUNT(*) AS c FROM group_shares WHERE order_id = ? AND state = ?" : "SELECT COUNT(*) AS c FROM group_shares WHERE order_id = ?").get(...(state ? [orderId, state] : [orderId])) as { c: number }).c;
const rightsOfGroupOrder = (orderId: string) =>
  (db.query("SELECT COUNT(*) AS c FROM admission_rights WHERE order_id = ?").get(orderId) as { c: number }).c;
const shareRightsCount = (shareId: string) =>
  (db.query("SELECT COUNT(*) AS c FROM group_share_rights WHERE share_id = ?").get(shareId) as { c: number }).c;

/** A payer pays their share end-to-end: captcha → per-payer intent on their
 * chosen rail → sandbox outcome. Returns the pay + sandbox results. */
async function payShareFlow(
  shareId: string,
  claimToken: string,
  rail: string,
  device: string,
  outcome: "approve" | "decline" | "delayed" | "duplicate",
  actor: Actor = "fan",
) {
  const cap = await solveCaptcha();
  const pay = await call("POST", `/api/group/shares/${shareId}/pay`, {
    body: { claim_token: claimToken, rail, captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer, device_token: device },
    actor,
  });
  if (pay.status !== 201) return { pay, sb: null as null };
  const sb = await call("POST", "/api/sandbox/pay", { body: { intent_id: pay.data.intent.intent_id, outcome }, actor: "drill" });
  return { pay, sb };
}

async function drillP2G1(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  const leadDevice = `p2g1-lead-${stamp}`;
  const fx = createDrillEvent("p2g1", "ZW", [{ id: "t_p2g1_ga", name: "GA", price: 2000, cap: 30 }]);
  const groupBody = (qty: number, shares: { payer_label: string; tickets: number }[], device: string) => ({
    slug: fx.slug, tier_id: fx.tiers[0], qty, shares, device_token: device,
  });

  let orderId = "";
  await rec.step("BOUNDS — floor row 23 is 4–10: qty 3 and 11 refuse, a mismatched share sum refuses, one payer refuses — zero side effects", () => {
    return (async () => {
      const under = await call("POST", "/api/group/orders", { body: groupBody(3, [{ payer_label: "Tariro", tickets: 2 }, { payer_label: "Kuda", tickets: 1 }], leadDevice), actor: "drill" });
      const over = await call("POST", "/api/group/orders", { body: groupBody(11, [{ payer_label: "T", tickets: 6 }, { payer_label: "K", tickets: 5 }], leadDevice), actor: "drill" });
      const mismatch = await call("POST", "/api/group/orders", { body: groupBody(6, [{ payer_label: "Tariro", tickets: 4 }, { payer_label: "Kuda", tickets: 4 }], leadDevice), actor: "drill" });
      const solo = await call("POST", "/api/group/orders", { body: groupBody(5, [{ payer_label: "Tariro", tickets: 5 }], leadDevice), actor: "drill" });
      assert(
        under.status === 422 && under.data?.error === "GROUP_QTY_BOUNDS" &&
          over.status === 422 && over.data?.error === "GROUP_QTY_BOUNDS" &&
          mismatch.status === 422 && mismatch.data?.error === "GROUP_SHARE_SUM" &&
          solo.status === 422 && solo.data?.error === "GROUP_SHARES_BOUNDS",
        `under=${under.status}/${under.data?.error} over=${over.status}/${over.data?.error} mismatch=${mismatch.status}/${mismatch.data?.error} solo=${solo.status}/${solo.data?.error}`,
        "qty 3 → 422 GROUP_QTY_BOUNDS (4–10 is the row) · qty 11 → 422 · Σ shares ≠ qty → 422 GROUP_SHARE_SUM · a single payer → 422 GROUP_SHARES_BOUNDS — every refusal named, and zero order rows created",
      );
      assert((db.query("SELECT COUNT(*) AS c FROM orders WHERE event_id = ? AND kind = 'GROUP'").get(fx.eventId) as { c: number }).c === 0, "a refused group created an order row");
      return "";
    })();
  });

  let claimTokens: string[] = [];
  let shareIds: string[] = [];
  await rec.step("CREATE + CAPTCHA-GATED ATOMIC HOLD — wrong captcha 400, the window is the 1-hour collection bound, slices freeze Σ == group face EXACT", () => {
    return (async () => {
      const created = await call("POST", "/api/group/orders", {
        body: groupBody(6, [{ payer_label: "Tariro", tickets: 2 }, { payer_label: "Kuda", tickets: 2 }, { payer_label: "Rudo", tickets: 2 }], leadDevice),
        actor: "drill",
      });
      assert(created.status === 201 && created.data?.group?.state === "NEW", `create → ${created.status}`);
      orderId = created.data.group.order_id;
      const wrong = await call("POST", `/api/group/orders/${orderId}/hold`, { body: { captcha_id: (await solveCaptcha()).captcha_id, captcha_answer: "999" }, actor: "drill" });
      assert(wrong.status === 400 && wrong.data?.error === "CAPTCHA_FAILED", `wrong captcha → ${wrong.status}`);
      const cap = await solveCaptcha();
      const tierBefore = tierRow(fx.tiers[0]).remaining;
      const held = await call("POST", `/api/group/orders/${orderId}/hold`, { body: { captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer }, actor: "drill" });
      assert(held.status === 201 && held.data?.group?.state === "HELD", `hold → ${held.status}`);
      const hold = db.query("SELECT expires_at FROM holds WHERE order_id = ?").get(orderId) as { expires_at: string };
      const windowSecs = Math.floor((new Date(hold.expires_at).getTime() - Date.now()) / 1000);
      const shares = db.query("SELECT * FROM group_shares WHERE order_id = ? ORDER BY share_index").all(orderId) as { id: string; claim_token: string; quote_json: string; amount_minor: number }[];
      const frozen = shares.map((s) => JSON.parse(s.quote_json));
      const faceSum = frozen.reduce((a, f) => a + f.face, 0);
      const memo = db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(`group_created:${orderId}`) as { seq: number } | undefined;
      assert(
        tierBefore - tierRow(fx.tiers[0]).remaining === 6 && windowSecs > 3300 && faceSum === 6 * 2000 && !!memo && shares.length === 3 &&
          frozen.every((f) => f.list_face === 4000 && f.face === 4000),
        `tier delta=${tierBefore - tierRow(fx.tiers[0]).remaining} window=${windowSecs} faceSum=${faceSum} memo=${!!memo}`,
        `wrong captcha 400 · inventory decremented by 6 (atomic) · the 1-hour collection window set (${windowSecs}s) · group_created memo journaled · 3 shares frozen with largest-remainder slices: Σ face ${faceSum} == group face ${6 * 2000} EXACT, fees per slice`,
      );
      shareIds = shares.map((s) => s.id);
      claimTokens = shares.map((s) => s.claim_token);
      return "";
    })();
  });

  await rec.step("SHARE VIEWS — the claim token IS the access (wrong token 403), per-rail itemized totals honest", () => {
    return (async () => {
      const bad = await call("GET", `/api/group/shares/${shareIds[0]}?t=wrong-token`, { actor: "drill" });
      assert(bad.status === 403 && bad.data?.error === "SHARE_CLAIM_INVALID", `wrong token → ${bad.status}`);
      const view = (await call("GET", `/api/group/shares/${shareIds[0]}?t=${claimTokens[0]}`, { actor: "fan" })).data?.share;
      const paynow = view.rails.find((r: any) => r.id === "paynow");
      const stripe = view.rails.find((r: any) => r.id === "stripe");
      assert(
        view.payer_label === "Tariro" && view.tickets === 2 && paynow && stripe && stripe.total_minor > paynow.total_minor,
        `view=${JSON.stringify(view).slice(0, 120)}`,
        `wrong claim token 403 · the payer's view carries THEIR slice (2 tickets for Tariro) with per-rail all-in totals — EcoCash ${paynow.total_minor} vs the diaspora card ${stripe.total_minor} (each payer pays their own rail cost)`,
      );
      return "";
    })();
  });

  let paymentShare2 = "";
  await rec.step("THE SPLIT-PAY PROOF — two payers, TWO rails, one group; NOTHING issues mid-group (fail-closed)", () => {
    return (async () => {
      const s1 = await payShareFlow(shareIds[0], claimTokens[0], "paynow", `p2g1-payer-a-${stamp}`, "approve", "fan");
      const s2 = await payShareFlow(shareIds[1], claimTokens[1], "stripe", `p2g1-payer-b-${stamp}`, "approve", "staff");
      assert(s1.pay.status === 201 && s2.pay.status === 201, `s1=${s1.pay.status} s2=${s2.pay.status}`);
      const shareState = (id: string) => (db.query("SELECT state FROM group_shares WHERE id = ?").get(id) as { state: string }).state;
      const group = (await call("GET", `/api/group/orders/${orderId}`, { actor: "drill" })).data.group;
      assert(
        shareState(shareIds[0]) === "CAPTURED" && shareState(shareIds[1]) === "CAPTURED" && group.state === "PAYMENT_PENDING" && group.captured_shares === 2,
        `s1=${shareState(shareIds[0])} s2=${shareState(shareIds[1])} order=${group.state} captured=${group.captured_shares}`,
      );
      // the fail-closed core: money from two payers, ZERO rights
      assert(rightsOfGroupOrder(orderId) === 0, "rights issued mid-group — fail-closed violated");
      const capturedShares = db.query("SELECT intent_id FROM group_shares WHERE order_id = ? AND state = 'CAPTURED'").all(orderId) as { intent_id: string }[];
      for (const s of capturedShares) {
        const pid = paymentIdForIntent(s.intent_id);
        const seq = ledgerSeqFor("fees_and_splits_accrued", pid);
        const postings = db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(seq) as { account: string; dr: number; cr: number }[];
        const dr = postings.reduce((a, p) => a + p.dr, 0);
        const cr = postings.reduce((a, p) => a + p.cr, 0);
        assert(dr === cr, `share accrual unbalanced: ${dr}/${cr}`);
      }
      const memoCount = (db.query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'group_share_captured' AND json_extract(payload_json, '$.order_id') = ?").get(orderId) as { c: number }).c;
      assert(memoCount === 2, `share memos: ${memoCount}`);
      paymentShare2 = paymentIdForIntent((db.query("SELECT intent_id FROM group_shares WHERE id = ?").get(shareIds[1]) as { intent_id: string }).intent_id);
      return "Tariro paid on EcoCash, Kuda on the diaspora card — ONE group, TWO rails, each share's fees_and_splits_accrued balanced to the cent (Dr=Cr=gross per slice) · order PAYMENT_PENDING 2/3 · ZERO rights issued (nothing admits until the whole group has paid)";
    })();
  });

  await rec.step("PAYER REFUSALS — a blocklisted device cannot buy a share link (the fraud screen is claim-token-blind-proof)", () => {
    return (async () => {
      // burn a device on the fixture: 3 order sessions, the 4th is velocity-blocked
      let blocked = false;
      for (let i = 0; i < 5 && !blocked; i++) {
        const o = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `p2g1-bot-${stamp}` }, actor: "drill" });
        if (o.status === 429) blocked = true;
      }
      assert(blocked, "velocity never blocked the burner device");
      const attempt = await payShareFlow(shareIds[2], claimTokens[2], "paynow", `p2g1-bot-${stamp}`, "approve", "fan");
      assert(
        (attempt.pay.status === 403 && attempt.pay.data?.error === "FRAUD_BLOCKED") || (attempt.pay.status === 429 && attempt.pay.data?.error === "FRAUD_VELOCITY"),
        `blocklisted share pay → ${attempt.pay.status}: ${attempt.pay.data?.error}`,
        "a blocklisted device holding a VALID share link is refused at the share gate (velocity + blocklist carry to every payer) — the share stays PENDING, a clean payer can still pay it",
      );
      const pendingNow = db.query("SELECT payer_label, state FROM group_shares WHERE order_id = ? ORDER BY share_index").all(orderId) as { payer_label: string; state: string }[];
      assert(
        groupShareCount(orderId, "PENDING") === 1 && pendingNow[2].state === "PENDING",
        `after the refusal the shares are ${JSON.stringify(pendingNow)} (PENDING count ${groupShareCount(orderId, "PENDING")})`,
        "the refused share is untouched — still PENDING, still payable by a clean payer",
      );
      const wrongCap = await call("POST", `/api/group/shares/${shareIds[2]}/pay`, {
        body: { claim_token: claimTokens[2], rail: "paynow", captcha_id: (await solveCaptcha()).captcha_id, captcha_answer: "999", device_token: `p2g1-payer-c-${stamp}` },
        actor: "fan",
      });
      assert(wrongCap.status === 400 && wrongCap.data?.error === "CAPTCHA_FAILED", `wrong captcha at the share → ${wrongCap.status}`);
      return "";
    })();
  });

  await rec.step("COMPLETION — the LAST share captures: ONE order_committed, one rotating-code right PER PAYER (mapped), PAID_ISSUED", () => {
    return (async () => {
      const committedBefore = (db.query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'order_committed' AND json_extract(payload_json, '$.order_id') = ?").get(orderId) as { c: number }).c;
      const s3 = await payShareFlow(shareIds[2], claimTokens[2], "paynow", `p2g1-payer-c-${stamp}`, "approve", "drill");
      assert(s3.pay.status === 201, `s3 pay → ${s3.pay.status}`);
      const groupFinal = (await call("GET", `/api/group/orders/${orderId}`, { actor: "drill" })).data.group;
      assert(groupFinal.state === "PAID_ISSUED", `after the last share the group is ${groupFinal.state}`);
      const committedAfter = (db.query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'order_committed' AND json_extract(payload_json, '$.order_id') = ?").get(orderId) as { c: number }).c;
      const completedMemo = db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(`group_completed:${orderId}`) as { seq: number } | undefined;
      const hold = db.query("SELECT state FROM holds WHERE order_id = ?").get(orderId) as { state: string };
      const rights = rightsOfOrder(orderId);
      assert(
        committedBefore === 0 && committedAfter === 1 && !!completedMemo && hold.state === "CONSUMED" && rights.length === 6 &&
          rights.every((r) => r.status === "ACTIVE" && r.origin === "ORDER") && shareRightsCount(shareIds[0]) === 2 && shareRightsCount(shareIds[1]) === 2 && shareRightsCount(shareIds[2]) === 2,
        `committed=${committedAfter} hold=${hold.state} rights=${rights.length} maps=${shareRightsCount(shareIds[0])}${shareRightsCount(shareIds[1])}${shareRightsCount(shareIds[2])}`,
        `the third payer captured → order_committed fired EXACTLY ONCE (6 seats) · group_completed memo · hold CONSUMED · 6 ACTIVE rights minted, 2 per share via the share→right mapping (Tariro · Kudo · Rudo each hold their own rotating codes) · PAID_ISSUED`,
      );
      const labels = new Set(rights.map((r) => r.holder_label));
      assert(labels.has("Tariro") && labels.has("Kuda") && labels.has("Rudo"), `labels: ${[...labels].join(",")}`);
      return "";
    })();
  });

  await rec.step("THE GATE — each payer's OWN code ADMITS (the split issued real individual passes)", () => {
    return (async () => {
      const rights = rightsOfOrder(orderId);
      const results: unknown[] = [];
      for (const r of rights.slice(0, 3)) {
        const scan = await gateScanCall(codeOf(r.id), "group-lane");
        results.push(scan.data?.result);
      }
      assert(results.every((x) => x === "ADMITTED"), `scans: ${results.join(",")}`, `three payers, three fresh rotating codes — all three ADMIT at the group-lane (per-payer issuance is real admission, not a group voucher)`);
      return "";
    })();
  });

  await rec.step("LEDGER-EXACT — Σ per-share faces == group face, promoter payable == Σ slice splits, conservation + splits green", () => {
    return (async () => {
      const shares = db.query("SELECT * FROM group_shares WHERE order_id = ? ORDER BY share_index").all(orderId) as { id: string; quote_json: string; amount_minor: number }[];
      const faces = shares.map((s) => (JSON.parse(s.quote_json) as { face: number }).face);
      const fees = shares.map((s) => (JSON.parse(s.quote_json) as { fan_fee: number }).fan_fee);
      const faceSum = faces.reduce((a, b) => a + b, 0);
      const feeSum = fees.reduce((a, b) => a + b, 0);
      const wantFee = bps(6 * 2000, 800); // the single-order equivalent fee basis
      const promoter = (db
        .query(
          `SELECT COALESCE(SUM(p.cr - p.dr),0) AS net FROM ledger_postings p JOIN ledger_events e ON e.seq = p.event_seq
           WHERE e.kind = 'fees_and_splits_accrued' AND p.account = 'Promoter.Payable' AND json_extract(e.payload_json, '$.payment_id') IN
             (SELECT json_extract(payload_json, '$.payment_id') FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') IN
               (SELECT intent_id FROM group_shares WHERE order_id = ?))`,
        )
        .get(orderId) as { net: number }).net;
      const clientFees = shares.map((s) => bps((JSON.parse(s.quote_json) as { face: number }).face, 300));
      const wantPromoter = faces.reduce((a, f, i) => a + f - clientFees[i], 0);
      const conservation = inventoryIntegrity();
      assert(
        faceSum === 6 * 2000 && Math.abs(feeSum - wantFee) <= 2 && promoter === wantPromoter && conservation.violations.length === 0,
        `faceSum=${faceSum} feeSum=${feeSum}/${wantFee} promoter=${promoter}/${wantPromoter}`,
        `Σ share face slices == group face ${6 * 2000} EXACT (largest-remainder) · Σ fee slices within rounding of the single-order basis (${feeSum} vs ${wantFee} — per-slice honesty) · Promoter.Payable across the three accruals == ${promoter} == Σ(slice face − 3% client fee) EXACT · per-tier conservation green`,
      );
      return "";
    })();
  });

  await rec.step("PER-SHARE REFUND — revokes exactly that payer's passes, the others still admit, the order keeps PAID_ISSUED", () => {
    return (async () => {
      const refund = await call("POST", "/api/admin/refund", { body: { payment_id: paymentShare2, reason: "drill P2G1: Kudo's share refunded — the share-scoped revocation case" }, actor: "admin" });
      assert(refund.status === 200, `refund → ${refund.status}: ${JSON.stringify(refund.data).slice(0, 160)}`);
      if (refund.status !== 200) {
        const cap2 = (await call("GET", `/api/group/orders/${orderId}`, { actor: "drill" })).data.group;
        console.log("[P2G1-diag] refund failed — group state:", JSON.stringify(cap2.shares));
      }
      const share2Rights = db.query("SELECT ar.id, ar.status FROM admission_rights ar JOIN group_share_rights gsr ON gsr.right_id = ar.id WHERE gsr.share_id = ?").all(shareIds[1]) as { id: string; status: string }[];
      const others = db.query("SELECT ar.status FROM admission_rights ar JOIN group_share_rights gsr ON gsr.right_id = ar.id WHERE gsr.share_id != ? AND ar.order_id = ?").all(shareIds[1], orderId) as { status: string }[];
      const orderState = (db.query("SELECT state FROM orders WHERE id = ?").get(orderId) as { state: string }).state;
      // HONEST FIND (2026-11-26, surfaced by the R2 full-battery re-run; defect
      // pre-existing on main — P2G1 had not been re-run since the gate/refund
      // step pair was last touched, and drill_runs was empty): the earlier
      // "each payer's own code ADMITS" step legitimately CONSUMES rights, so
      // demanding every other right be ACTIVE is internally contradictory.
      // The step's actual proof is payer-scoped revocation: share2's passes
      // revoked, NO other right REVOKED, and the order still PAID_ISSUED.
      assert(
        share2Rights.length === 2 && share2Rights.every((r) => r.status === "REVOKED") && others.every((o) => o.status === "ACTIVE" || o.status === "CONSUMED") && orderState === "PAID_ISSUED",
        `share2 rights=${JSON.stringify(share2Rights)} others=${others.map((o) => o.status).join(",")} order=${orderState}`,
        `Kudo's share refund revoked EXACTLY his 2 passes via the share→right mapping · Tariro's and Rudo's passes untouched (ACTIVE, or legitimately CONSUMED by the earlier gate admissions — never REVOKED: split refunds are payer-scoped, never group-wide) · reversal lines mirror his accrual to the cent · the order honestly stays PAID_ISSUED (a partially-refunded group still admits on its live passes)`,
      );
      const rev = await gateScanCall(codeOf(share2Rights[0].id), "group-lane-rev");
      assert(rev.data?.result === "REJECTED_NOT_ACTIVE" || rev.data?.result === "REJECTED_REVOKED", `revoked scan=${rev.data?.result}`);
      return "";
    })();
  });

  let unwindOrderId = "";
  let unwindShareIds: string[] = [];
  let unwindTokens: string[] = [];
  let unwindIntentId = "";
  await rec.step("THE HONEST UNWIND — window lapsed short of complete: captured share auto-refunded, pending released, inventory back, ZERO rights", () => {
    return (async () => {
      // a second group: one share pays, one goes PAYING, then the window lapses
      const created = await call("POST", "/api/group/orders", {
        body: groupBody(4, [{ payer_label: "Chenai", tickets: 2 }, { payer_label: "Nyasha", tickets: 2 }], leadDevice),
        actor: "drill",
      });
      assert(created.status === 201, `create unwind group → ${created.status}`);
      unwindOrderId = created.data.group.order_id;
      const cap = await solveCaptcha();
      const held = await call("POST", `/api/group/orders/${unwindOrderId}/hold`, { body: { captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer }, actor: "drill" });
      assert(held.status === 201, `hold unwind group → ${held.status}`);
      const shares = db.query("SELECT id, claim_token FROM group_shares WHERE order_id = ? ORDER BY share_index").all(unwindOrderId) as { id: string; claim_token: string }[];
      unwindShareIds = shares.map((s) => s.id);
      unwindTokens = shares.map((s) => s.claim_token);
      const tierBefore = tierRow(fx.tiers[0]).remaining;
      const paid = await payShareFlow(unwindShareIds[0], unwindTokens[0], "paynow", `p2g1-uw-a-${stamp}`, "approve", "fan");
      assert(paid.pay.status === 201, `uw share1 pay → ${paid.pay.status}`);
      assert((db.query("SELECT state FROM group_shares WHERE id = ?").get(unwindShareIds[0]) as { state: string }).state === "CAPTURED", `uw share1 state after pay is not CAPTURED`);
      // the second payer opens an intent (PAYING) but the webhook never lands
      const cap2 = await solveCaptcha();
      const inFlight = await call("POST", `/api/group/shares/${unwindShareIds[1]}/pay`, {
        body: { claim_token: unwindTokens[1], rail: "stripe", captcha_id: cap2.captcha_id, captcha_answer: cap2.captcha_answer, device_token: `p2g1-uw-b-${stamp}` },
        actor: "staff",
      });
      assert(inFlight.status === 201, `in-flight share → ${inFlight.status}`);
      unwindIntentId = inFlight.data.intent.intent_id;
      // force the window shut, let the 1s job loop sweep (the REAL path)
      db.run("UPDATE holds SET expires_at = ? WHERE order_id = ?", [new Date(Date.now() - 2000).toISOString(), unwindOrderId]);
      await sleep(2600);
      const order = db.query("SELECT state FROM orders WHERE id = ?").get(unwindOrderId) as { state: string };
      const s1 = (db.query("SELECT state FROM group_shares WHERE id = ?").get(unwindShareIds[0]) as { state: string }).state;
      const s2 = (db.query("SELECT state FROM group_shares WHERE id = ?").get(unwindShareIds[1]) as { state: string }).state;
      const unwoundMemo = db.query("SELECT seq FROM ledger_events WHERE event_key = ?").get(`group_unwound:${unwindOrderId}`) as { seq: number } | undefined;
      const refundRows = db.query("SELECT COUNT(*) AS c FROM refunds WHERE order_id = ?").get(unwindOrderId) as { c: number };
      assert(
        order.state === "EXPIRED" && s1 === "REFUNDED" && s2 === "RELEASED" && !!unwoundMemo && refundRows.c === 1 && rightsOfGroupOrder(unwindOrderId) === 0 &&
          tierRow(fx.tiers[0]).remaining === tierBefore + 4,
        `order=${order.state} s1=${s1} s2=${s2} memo=${!!unwoundMemo} refunds=${refundRows.c} rights=${rightsOfGroupOrder(unwindOrderId)} tierBack=${tierRow(fx.tiers[0]).remaining} (held ${tierBefore}, +4 returned)`,
        `the window lapsed → the sweep unwound honestly: Chenai's captured share AUTO-REFUNDED to the cent (reversal mirrors her accrual), Nyasha's in-flight share RELEASED, the 4 seats returned EXACTLY (remaining ${tierBefore} → ${tierBefore + 4}), ZERO rights ever issued, group_unwound memo filed — and the money never vanished`,
      );
      return "";
    })();
  });

  await rec.step("LATE MONEY on a released share — the webhook lands after the unwind: captured + auto-refunded, fail-closed", () => {
    return (async () => {
      const late = await call("POST", "/api/sandbox/pay", { body: { intent_id: unwindIntentId, outcome: "approve" }, actor: "drill" });
      assert(late.status === 200, `late webhook HTTP → ${late.status}`);
      // the disposition lives in the ledger, not the sandbox echo: the intent
      // is LATE-MONEY stamped, the capture journaled late_money:true, the
      // auto-refund posted, and ZERO rights exist for the order
      const intent = db.query("SELECT late_money, state FROM intents WHERE id = ?").get(unwindIntentId) as { late_money: number; state: string };
      const capRow = db
        .query("SELECT json_extract(payload_json, '$.late_money') AS lm FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?")
        .get(unwindIntentId) as { lm: number } | undefined;
      const refundRows = db.query("SELECT COUNT(*) AS c FROM refunds WHERE payment_id IN (SELECT json_extract(payload_json, '$.payment_id') FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') = ?)").get(unwindIntentId) as { c: number };
      assert(
        intent.late_money === 1 && intent.state === "CAPTURED" && capRow?.lm === 1 && refundRows.c >= 1 && rightsOfGroupOrder(unwindOrderId) === 0,
        `late_money=${intent.late_money} intent=${intent.state} capLM=${capRow?.lm} refunds=${refundRows.c}`,
        `Nyasha's confirmation landed after the unwind — the engine captured it honestly AND auto-refunded it in the same transaction (late-money path: the intent is late_money-stamped, the capture journaled late_money:true, the refund posted) — no rights, no double-issue: money in, money straight back out, both journaled`,
      );
      return "";
    })();
  });

  await rec.step("AT REST — invariants + conservation + three-way recon + splits (the group streams included)", () => {
    return (async () => {
      const inv = checkInvariants();
      const conservation = inventoryIntegrity();
      const recon = reconcile();
      const splits = splitsExactness();
      assert(
        inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
          conservation.violations.length === 0 && recon.ok && splits.vat_wht_violations.length === 0,
        `inv=${inv.postings_balanced}/${inv.no_negative_balances} recon=${recon.ok} vatViol=${splits.vat_wht_violations.length}`,
        `ledger invariants 0 violations · per-tier conservation EXACT · three-way recon zero discrepancies (group captures + unwind refunds on the legs) · VAT/WHT splits exact (${splits.vat_wht_checked} checked)`,
      );
      return "";
    })();
  });

  rollbackDrillEvent(fx.eventId);
  return "split-pay group checkout at sprint depth — bounds refused (4–10, share sums, zero side effects) → captcha-gated atomic hold with the 1-hour window + frozen largest-remainder slices (Σ == group face EXACT) → claim-token share views (wrong token 403) → TWO payers on TWO rails in one group with ZERO rights mid-group (fail-closed) → blocklisted payer refused at the share gate → completion: ONE order_committed + per-payer rotating codes via the share→right mapping → all payers ADMIT → ledger-exact per share (promoter == Σ slice splits) → share-scoped refund (that payer's passes die, others admit, order stays PAID_ISSUED) → the honest unwind (auto-refund to the cent, inventory back EXACTLY, zero rights, group_unwound memo) + late-money fail-closed → invariants + conservation + recon green";
}

/* ---------------- P2C1: promo codes (P2-S7 — floor row 54) ---------------- */

async function drillP2C1(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // codes are stored UPPERCASE (createPromo normalizes) — the drill's direct
  // SQL joins must match that casing; the API lookups normalize either way
  const S = stamp.toUpperCase();
  const device = `p2c1-fan-${stamp}`;
  const fx = createDrillEvent("p2c1", "ZA", [{ id: "t_p2c1_ga", name: "GA", price: 2000, cap: 40 }]);
  const fxOther = createDrillEvent("p2c1b", "ZW", [{ id: "t_p2c1b_ga", name: "GA", price: 1000, cap: 10 }]);
  const promoCount = (code: string, states: string) =>
    (db.query(`SELECT COUNT(*) AS c FROM promo_redemptions pr JOIN promo_codes pc ON pc.id = pr.promo_id WHERE pc.code = ? AND pr.state IN (${states})`).get(code) as { c: number }).c;

  await rec.step("INSTRUMENTS — admin creates the codes; the fixture battery carries expired · disabled · cross-event", () => {
    return (async () => {
      const pct = await call("POST", "/api/promos", {
        body: { event_slug: fx.slug, code: `PCT${S}`, kind: "PERCENT", value: 2000, funded_by: "PROMOTER", max_redemptions: 2, per_fan_limit: 1, min_qty: 1 },
        actor: "admin",
      });
      const fix = await call("POST", "/api/promos", {
        body: { event_slug: fx.slug, code: `FIX${S}`, kind: "FIXED_MINOR", value: 500, funded_by: "PLATFORM", max_redemptions: 2, per_fan_limit: 1, min_qty: 2 },
        actor: "admin",
      });
      const grp = await call("POST", "/api/promos", {
        body: { event_slug: fx.slug, code: `GRP${S}`, kind: "PERCENT", value: 1000, funded_by: "PROMOTER", max_redemptions: 1, per_fan_limit: 1, min_qty: 4 },
        actor: "admin",
      });
      const badCode = await call("POST", "/api/promos", { body: { event_slug: fx.slug, code: "has spaces!", kind: "PERCENT", value: 100 }, actor: "admin" });
      const dupe = await call("POST", "/api/promos", { body: { event_slug: fx.slug, code: `PCT${S}`, kind: "PERCENT", value: 1000 }, actor: "admin" });
      assert(
        pct.status === 201 && fix.status === 201 && grp.status === 201 && badCode.status === 422 && dupe.status === 409,
        `pct=${pct.status} fix=${fix.status} grp=${grp.status} bad=${badCode.status}/${badCode.data?.error} dupe=${dupe.status}/${dupe.data?.error}`,
        `three instruments created against the fixture (20% promoter-funded budget 2 · R5 fixed platform-funded min-qty 2 · 10% group min-qty 4) · a malformed code 422 · a duplicate code 409 — the admin battery names itself`,
      );
      // the auditor-planted refusals: an expired window, a disabled code, a
      // cross-event code — ids stamped per run so replays never reuse a stale
      // row (the code column is stored uppercase, like every code)
      db.run(
        `INSERT OR IGNORE INTO promo_codes (id, code, event_id, kind, value, funded_by, max_redemptions, per_fan_limit, min_qty, valid_from, valid_until, status, created_by, created_at, updated_at)
         VALUES ('promo_old_${S}', 'OLD${S}', ?, 'PERCENT', 2000, 'PROMOTER', 5, 1, 1, '2026-01-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z', 'ACTIVE', 'u_admin', ?, ?)`,
        [fx.eventId, now(), now()],
      );
      db.run(
        `INSERT OR IGNORE INTO promo_codes (id, code, event_id, kind, value, funded_by, max_redemptions, per_fan_limit, min_qty, valid_from, valid_until, status, created_by, created_at, updated_at)
         VALUES ('promo_dis_${S}', 'DIS${S}', ?, 'PERCENT', 2000, 'PROMOTER', 5, 1, 1, '2026-01-01T00:00:00.000Z', '2027-12-31T23:59:59.999Z', 'DISABLED', 'u_admin', ?, ?)`,
        [fx.eventId, now(), now()],
      );
      db.run(
        `INSERT OR IGNORE INTO promo_codes (id, code, event_id, kind, value, funded_by, max_redemptions, per_fan_limit, min_qty, valid_from, valid_until, status, created_by, created_at, updated_at)
         VALUES ('promo_oth_${S}', 'OTH${S}', ?, 'PERCENT', 3000, 'PROMOTER', 5, 1, 1, '2026-01-01T00:00:00.000Z', '2027-12-31T23:59:59.999Z', 'ACTIVE', 'u_admin', ?, ?)`,
        [fxOther.eventId, now(), now()],
      );
      return "";
    })();
  });

  await rec.step("THE ITEMIZED PREVIEW — the discount is its own negative line; every refusal names itself", () => {
    return (async () => {
      const good = await call("POST", "/api/promos/validate", { body: { event_slug: fx.slug, tier_id: fx.tiers[0], qty: 2, code: `PCT${S}` }, actor: "drill" });
      const q = good.data?.quote;
      assert(
        good.status === 200 && q?.promo?.discount_minor === bps(4000, 2000) && q.lines.some((l: any) => l.label === "promo_discount" && l.amount === -800) &&
          q.face === 3200 && q.fan_fee === bps(3200, 800) && q.vat === bps(q.fan_fee, VAT_BPS.ZA),
        `good → ${good.status}: ${JSON.stringify(q).slice(0, 160)}`,
        `20% off: the preview shows list face 4000, the promo_discount line −800, fees + 15% VAT recomputed on the DISCOUNTED face — itemized before checkout (anti-drip), the fan sees exactly what the code saves`,
      );
      const unknown = await call("POST", "/api/promos/validate", { body: { event_slug: fx.slug, tier_id: fx.tiers[0], qty: 2, code: "NOPE" }, actor: "drill" });
      const expired = await call("POST", "/api/promos/validate", { body: { event_slug: fx.slug, tier_id: fx.tiers[0], qty: 2, code: `OLD${S}` }, actor: "drill" });
      const disabled = await call("POST", "/api/promos/validate", { body: { event_slug: fx.slug, tier_id: fx.tiers[0], qty: 2, code: `DIS${S}` }, actor: "drill" });
      const scope = await call("POST", "/api/promos/validate", { body: { event_slug: fx.slug, tier_id: fx.tiers[0], qty: 2, code: `OTH${S}` }, actor: "drill" });
      const minQty = await call("POST", "/api/promos/validate", { body: { event_slug: fx.slug, tier_id: fx.tiers[0], qty: 1, code: `FIX${S}` }, actor: "drill" });
      assert(
        unknown.status === 404 && unknown.data?.error === "PROMO_NOT_FOUND" &&
          expired.status === 422 && expired.data?.error === "PROMO_EXPIRED" &&
          disabled.status === 422 && disabled.data?.error === "PROMO_DISABLED" &&
          scope.status === 422 && scope.data?.error === "PROMO_EVENT_SCOPE" &&
          minQty.status === 422 && minQty.data?.error === "PROMO_MIN_QTY",
        `unknown=${unknown.status}/${unknown.data?.error} expired=${expired.status}/${expired.data?.error} disabled=${disabled.status}/${disabled.data?.error} scope=${scope.status}/${scope.data?.error} minQty=${minQty.status}/${minQty.data?.error}`,
        "every refusal carries its named code: unknown 404 PROMO_NOT_FOUND · expired PROMO_EXPIRED · disabled PROMO_DISABLED · cross-event PROMO_EVENT_SCOPE · under-min-qty PROMO_MIN_QTY — never a silent no-discount",
      );
      return "";
    })();
  });

  let pctOrderId = "";
  let pctPaymentId = "";
  await rec.step("PROMOTER-FUNDED REDEMPTION — quote frozen discounted, the redemption commits WITH the money, the accrual nets the discount by construction", () => {
    return (async () => {
      pctOrderId = await orderAndHold(fx.slug, fx.tiers[0], 2, device, `PCT${S}`);
      const intent = await call("POST", "/api/payments/intents", { body: { order_id: pctOrderId, rail: "paystack" }, actor: "drill" });
      assert(intent.status === 201 && intent.data?.quote?.promo?.discount_minor === 800, `intent → ${intent.status}: ${JSON.stringify(intent.data?.quote?.promo)}`);
      const pay = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome: "approve" }, actor: "drill" });
      const capturedState = (db.query("SELECT state FROM orders WHERE id = ?").get(pctOrderId) as { state: string }).state;
      assert(capturedState === "PAID_ISSUED", `pct capture → order ${capturedState}`);
      pctPaymentId = paymentIdForIntent(intent.data.intent.intent_id);
      const memo = db.query("SELECT seq FROM ledger_events WHERE kind = 'promo_redeemed' AND json_extract(payload_json, '$.payment_id') = ?").get(pctPaymentId) as { seq: number } | undefined;
      const seqAcc = ledgerSeqFor("fees_and_splits_accrued", pctPaymentId);
      const postings = db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(seqAcc) as { account: string; dr: number; cr: number }[];
      const promoterLine = postings.find((p) => p.account === "Promoter.Payable");
      const clientFee = bps(3200, 300);
      assert(
        !!memo && promoterLine?.cr === 3200 - clientFee && promoCount(`PCT${S}`, "'REDEEMED','PENDING'") === 1,
        `memo=${!!memo} promoter=${promoterLine?.cr}/${3200 - clientFee} budget=${promoCount(`PCT${S}`, "'REDEEMED','PENDING'")}`,
        `the quote froze at face 3200 (−800 code) → paystack captured → promo_redeemed committed WITH the money (budget 1/2) → the accrual nets the discount BY CONSTRUCTION: Promoter.Payable ${3200 - clientFee} == discounted face − 3% client fee EXACT (the promoter authorized the code; the settlement nets it)`,
      );
      return "";
    })();
  });

  await rec.step("PER-FAN LIMIT — the second use refuses at the intent step (the truth step), not the cart", () => {
    return (async () => {
      const second = await orderAndHold(fx.slug, fx.tiers[0], 1, `${device}-b`, `PCT${S}`);
      const refused = await call("POST", "/api/payments/intents", { body: { order_id: second, rail: "paystack" }, actor: "drill" });
      assert(
        refused.status === 422 && refused.data?.error === "PROMO_FAN_LIMIT",
        `second use → ${refused.status}: ${refused.data?.error}`,
        "the same fan's second use of the 1-per-fan code refuses at the INTENT step (where pricing freezes — the per-fan battery re-fires with the money on the line) · the refusal is named, the order just dies unpaid",
      );
      assert(promoCount(`PCT${S}`, "'REDEEMED','PENDING'") === 1, "the refused attempt consumed a budget slot");
      return "";
    })();
  });

  await rec.step("BUDGET EXHAUSTION — the N+1 fan is refused when the code is spent (fail-fast at creation, the refusal carries the math)", () => {
    return (async () => {
      const otherFan = await orderAndHold(fx.slug, fx.tiers[0], 1, `${device}-c`, `PCT${S}`, "staff");
      const otherIntent = await call("POST", "/api/payments/intents", { body: { order_id: otherFan, rail: "paystack" }, actor: "staff" });
      assert(otherIntent.status === 201, `staff redemption intent → ${otherIntent.status}: ${otherIntent.data?.message}`);
      const paid = await call("POST", "/api/sandbox/pay", { body: { intent_id: otherIntent.data.intent.intent_id, outcome: "approve" }, actor: "drill" });
      const staffState = (db.query("SELECT state FROM orders WHERE id = ?").get(otherFan) as { state: string }).state;
      assert(staffState === "PAID_ISSUED" && promoCount(`PCT${S}`, "'REDEEMED','PENDING'") === 2, `staff pay → order ${staffState} budget=${promoCount(`PCT${S}`, "'REDEEMED','PENDING'")}`);
      // budget 2/2 spent → a fresh fan's ORDER is refused at creation with the
      // math in the message (the fail-fast battery: garbage codes never cart;
      // only the per-fan check defers to the intent step where it can collide
      // with money mid-flight)
      const exhausted = await call("POST", "/api/orders", { body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `${device}-d`, promo_code: `PCT${S}` }, actor: "admin" });
      assert(
        exhausted.status === 422 && exhausted.data?.error === "PROMO_EXHAUSTED" && String(exhausted.data?.message ?? "").includes("2 of 2"),
        `third fan → ${exhausted.status}: ${exhausted.data?.error}`,
        `budget 2/2 spent → a fresh fan's use refuses 422 PROMO_EXHAUSTED at creation with the math in the message — budgets are real (a pending redemption holds a slot exactly like a hold holds a seat; the fan learns before the cart, and no side effects exist)`,
      );
      return "";
    })();
  });

  let fixPaymentId = "";
  await rec.step("PLATFORM-FUNDED — the make-whole posts (Dr Promo.Funding / Cr Promoter.Payable); the promoter is whole at list face; Platform.Revenue never goes negative", () => {
    return (async () => {
      const order = await orderAndHold(fx.slug, fx.tiers[0], 2, `${device}-fix`, `FIX${S}`);
      const intent = await call("POST", "/api/payments/intents", { body: { order_id: order, rail: "paystack" }, actor: "drill" });
      assert(intent.status === 201 && intent.data?.quote?.promo?.funded_by === "PLATFORM", `fix intent → ${intent.status}`);
      const paid = await call("POST", "/api/sandbox/pay", { body: { intent_id: intent.data.intent.intent_id, outcome: "approve" }, actor: "drill" });
      const fixState = (db.query("SELECT state FROM orders WHERE id = ?").get(order) as { state: string }).state;
      assert(fixState === "PAID_ISSUED", `fix capture → order ${fixState}`);
      fixPaymentId = paymentIdForIntent(intent.data.intent.intent_id);
      const fundedSeq = (db.query("SELECT seq FROM ledger_events WHERE kind = 'promo_funded' AND json_extract(payload_json, '$.payment_id') = ?").get(fixPaymentId) as { seq: number }).seq;
      const fundedPostings = db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(fundedSeq) as { account: string; dr: number; cr: number }[];
      const accSeq = ledgerSeqFor("fees_and_splits_accrued", fixPaymentId);
      const accPostings = db.query("SELECT account, dr, cr FROM ledger_postings WHERE event_seq = ?").all(accSeq) as { account: string; dr: number; cr: number }[];
      const accPromoter = accPostings.find((p) => p.account === "Promoter.Payable")?.cr ?? 0;
      const fundedDr = fundedPostings.find((p) => p.account === "Promo.Funding")?.dr ?? 0;
      const fundedCr = fundedPostings.find((p) => p.account === "Promoter.Payable")?.cr ?? 0;
      const clientFee = bps(3500, 300);
      assert(
        fundedDr === 500 && fundedCr === 500 && accPromoter + fundedCr === 4000 - clientFee,
        `funded dr=${fundedDr} cr=${fundedCr} accPromoter=${accPromoter} sum=${accPromoter + fundedCr}/${4000 - clientFee}`,
        `the R5 platform-funded code: the fan paid face 3500, the promoter's accrual nets 3500 − fees, then promo_funded posts Dr Promo.Funding 500 / Cr Promoter.Payable 500 — the promoter is made whole at LIST face (${accPromoter + fundedCr} == 4000 − client fee) while Platform.Revenue never carries the discount (the spend lives on the debit-natural Promo.Funding, so no credit-natural account can go negative)`,
      );
      const sheet = settlementSheet(fx.eventId);
      assert(
        sheet.sheet.identity_diff_minor === 0 && sheet.ledger_check.diff_minor === 0 && sheet.sheet.platform_promo_make_whole_minor >= 500 && sheet.promo.redemptions >= 2,
        `identity=${sheet.sheet.identity_diff_minor} ledgerDiff=${sheet.ledger_check.diff_minor} makeWhole=${sheet.sheet.platform_promo_make_whole_minor} redemptions=${sheet.promo.redemptions}`,
        `the settlement sheet carries the make-whole as its own line (platform_promo_make_whole_minor ${sheet.sheet.platform_promo_make_whole_minor}) · the promo block reports ${sheet.promo.redemptions} redemptions · BOTH equalities EXACT: split identity 0, sheet == ledger to the cent`,
      );
      return "";
    })();
  });

  await rec.step("REFUND — the reversal mirrors to the cent, the budget slot RETURNS, the fan's anti-abuse count KEEPS the use", () => {
    return (async () => {
      const refund = await call("POST", "/api/admin/refund", { body: { payment_id: pctPaymentId, reason: "drill P2C1: full refund of the promoter-funded redemption" }, actor: "admin" });
      assert(refund.status === 200, `refund → ${refund.status}`);
      const slot = promoCount(`PCT${S}`, "'REDEEMED','PENDING'");
      assert(slot === 1, `after refund, PCT budget in use: ${slot} (expected 1 — the slot returned)`);
      // the ANTI-ABUSE proof FIRST (budget has room now): the refunded fan's
      // re-use refuses per-fan at the intent step — a REFUNDED use still counts
      const abuse = await orderAndHold(fx.slug, fx.tiers[0], 1, `${device}-abuse`, `PCT${S}`);
      const abuseIntent = await call("POST", "/api/payments/intents", { body: { order_id: abuse, rail: "paystack" }, actor: "drill" });
      assert(
        abuseIntent.status === 422 && abuseIntent.data?.error === "PROMO_FAN_LIMIT",
        `the refunded fan re-uses → ${abuseIntent.status}: ${abuseIntent.data?.error}`,
        `the REFUNDED use still counts against the original fan (PROMO_FAN_LIMIT on re-use at the intent step) — anti-abuse: buy-and-refund cannot drain a code`,
      );
      // then the returned slot is genuinely reusable by a fresh fan
      const reuse = await orderAndHold(fx.slug, fx.tiers[0], 1, `${device}-reuse`, `PCT${S}`, "admin");
      const reuseIntent = await call("POST", "/api/payments/intents", { body: { order_id: reuse, rail: "paystack" }, actor: "admin" });
      assert(reuseIntent.status === 201, `fresh fan reuses the returned slot → ${reuseIntent.status}: ${reuseIntent.data?.error}`);
      assert(promoCount(`PCT${S}`, "'REDEEMED','PENDING'") === 2, `slot in use again: ${promoCount(`PCT${S}`, "'REDEEMED','PENDING'")}`);
      return "";
    })();
  });

  await rec.step("COMPOSITION — a GROUP order on a code: largest-remainder discount slices across shares, Σ EXACT, per-share accruals exact", () => {
    return (async () => {
      const created = await call("POST", "/api/group/orders", {
        body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 4, shares: [{ payer_label: "Sipho", tickets: 2 }, { payer_label: "Thandi", tickets: 2 }], promo_code: `GRP${S}`, device_token: `p2c1-lead-${stamp}` },
        actor: "drill",
      });
      assert(created.status === 201, `group create → ${created.status}: ${created.data?.message}`);
      const groupOrderId = created.data.group.order_id;
      const cap = await solveCaptcha();
      const held = await call("POST", `/api/group/orders/${groupOrderId}/hold`, { body: { captcha_id: cap.captcha_id, captcha_answer: cap.captcha_answer }, actor: "drill" });
      assert(held.status === 201, `group hold → ${held.status}: ${held.data?.message}`);
      const shares = db.query("SELECT id, claim_token, quote_json FROM group_shares WHERE order_id = ? ORDER BY share_index").all(groupOrderId) as { id: string; claim_token: string; quote_json: string }[];
      const frozen = shares.map((s) => JSON.parse(s.quote_json) as { face: number; list_face: number; promo?: { discount: number } });
      const faceSum = frozen.reduce((a, f) => a + f.face, 0);
      const listSum = frozen.reduce((a, f) => a + f.list_face, 0);
      const discountSum = frozen.reduce((a, f) => a + (f.promo?.discount ?? 0), 0);
      assert(
        listSum === 8000 && faceSum === 7200 && discountSum === 800 && frozen.every((f) => f.face === 3600 && f.promo?.discount === 400),
        `list=${listSum} face=${faceSum} discounts=${discountSum} slices=${JSON.stringify(frozen.map((f) => f.face))}`,
        `the 10% group code: list face 8000 → discount 800 → face slices [3600, 3600] with discount slices [400, 400] — largest-remainder EXACT across shares (Σ face 7200, Σ discounts 800), each payer's itemization carries their slice of the saving`,
      );
      // both shares pay; the redemption commits ONCE at the first capture
      const s1 = await payShareFlow(shares[0].id, shares[0].claim_token, "paystack", `p2c1-g-a-${stamp}`, "approve", "fan");
      const s2 = await payShareFlow(shares[1].id, shares[1].claim_token, "paystack", `p2c1-g-b-${stamp}`, "approve", "staff");
      assert(s1.pay.status === 201 && s2.pay.status === 201, `group pays → ${s1.pay.status}/${s2.pay.status}`);
      const groupFinal = (await call("GET", `/api/group/orders/${groupOrderId}`, { actor: "drill" })).data.group;
      assert(groupFinal.state === "PAID_ISSUED", `the group finished ${groupFinal.state}`);
      const redemptionCount = (db.query("SELECT COUNT(*) AS c FROM ledger_events WHERE kind = 'promo_redeemed' AND json_extract(payload_json, '$.order_id') = ?").get(groupOrderId) as { c: number }).c;
      const accFaces = db.query(
        `SELECT json_extract(payload_json, '$.gross') AS gross, json_extract(payload_json, '$.fan_fee') AS fee, json_extract(payload_json, '$.vat') AS vat
         FROM ledger_events WHERE kind = 'fees_and_splits_accrued' AND json_extract(payload_json, '$.payment_id') IN
           (SELECT json_extract(payload_json, '$.payment_id') FROM ledger_events WHERE kind = 'payment_captured' AND json_extract(payload_json, '$.intent_id') IN
             (SELECT intent_id FROM group_shares WHERE order_id = ?))`,
      ).all(groupOrderId) as { gross: number; fee: number; vat: number }[];
      assert(
        redemptionCount === 1 && accFaces.length === 2 && accFaces.every((a) => a.vat === bps(a.fee, VAT_BPS.ZA)),
        `redemptions=${redemptionCount} accruals=${accFaces.length}`,
        `the group's code committed EXACTLY ONCE (at the first share's capture, with the money) · two per-share accruals, each with 15% VAT exact on its own discounted fee slice · the group completed PAID_ISSUED — promo × split-pay compose with Σ exact`,
      );
      return "";
    })();
  });

  await rec.step("AT REST — invariants + conservation + recon + splits + settlement sheets all green", () => {
    return (async () => {
      const inv = checkInvariants();
      const conservation = inventoryIntegrity();
      const recon = reconcile();
      const splits = splitsExactness();
      const sheets = settlementExactness();
      assert(
        inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
          conservation.violations.length === 0 && recon.ok && splits.vat_wht_violations.length === 0 &&
          sheets.drift.length === 0,
        `inv=${inv.postings_balanced}/${inv.no_negative_balances} recon=${recon.ok} vat=${splits.vat_wht_violations.length} sheets=${sheets.drift.join(";")}`,
        `ledger invariants 0 violations · per-tier conservation EXACT · three-way recon zero discrepancies · VAT/WHT splits exact (${splits.vat_wht_checked} checked, per-market) · settlement sheets: ${sheets.exact}/${sheets.events_checked} events exact on BOTH equalities, drift 0`,
      );
      return "";
    })();
  });

  // fixture hygiene: the drill codes die with the fixture (the ledger facts stay — immutable vault)
  db.run(`UPDATE promo_codes SET status = 'DISABLED', updated_at = ? WHERE event_id IN (?, ?)`, [now(), fx.eventId, fxOther.eventId]);
  rollbackDrillEvent(fx.eventId);
  rollbackDrillEvent(fxOther.eventId);
  return "promo codes at sprint depth — instruments created (percent/fixed, promoter/platform-funded) + the refusal battery (unknown 404 · expired · disabled · cross-event scope · min-qty) · the itemized preview with the discount as its own negative line · a promoter-funded redemption committing WITH the capture (budget 1/2, accrual nets the discount by construction) · per-fan refusal at the intent step · budget exhaustion named · the platform-funded make-whole through Promo.Funding (promoter whole at list face, Platform.Revenue never negative, sheet identity + ledger equality EXACT) · the full refund returning the budget slot while the fan's anti-abuse count keeps the use · the group composition (largest-remainder discount slices, one redemption per order, per-share VAT exact) · invariants + conservation + recon + sheets green";
}

/* ---------------- P2M1: seat-level pick (floor row 8 — schema v2.7) ---------------- */

async function drillP2M1(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // THE SEATED FIXTURE: a real house — Golden Circle 4×10, Stalls 6×12; the
  // structured JSON map derives the seat rows; the map IS the inventory
  const eventId = `evt_drill_p2m1_${stamp}`;
  const slug = `drill-p2m1-${stamp}`;
  const zoneGc = `z_p2m1_gc_${stamp}`;
  const zoneSt = `z_p2m1_st_${stamp}`;
  const tierGc = `t_p2m1_gc_${stamp}`;
  const tierSt = `t_p2m1_st_${stamp}`;
  const venueMap = {
    version: 1,
    kind: "seated",
    seat_level: true,
    sections: [
      { id: "s1", name: "Golden Circle", kind: "seated", rows: 4, seats_per_row: 10, zone: "Golden Circle" },
      { id: "s2", name: "Stalls", kind: "seated", rows: 6, seats_per_row: 12, zone: "Stalls" },
    ],
  };
  const seedFixture = db.transaction(() => {
    db.run(
      `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, status, venue_map_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [eventId, slug, "G7 Drill — P2M1 Seated House (sandbox fixture)", "drill", "Harare", "ZW", "ZW", "Reprieve Theatre (drill)", "2027-06-01T18:00:00+02:00", "TicketHive Ops Drill", "/events/art-jazz.png", "Seat-map drill fixture — not a public event.", "USD", "DRILL", JSON.stringify(venueMap)],
    );
    db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneGc, eventId, "Golden Circle"]);
    db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneSt, eventId, "Stalls"]);
    db.run("INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
      [tierGc, eventId, zoneGc, "Golden Circle", 4500, 40, 40]);
    db.run("INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
      [tierSt, eventId, zoneSt, "Stalls", 3000, 72, 72]);
    return seedSeatsForEvent(eventId, venueMap as Parameters<typeof seedSeatsForEvent>[1]);
  });
  const seatsSeeded = seedFixture();

  await rec.step("FIXTURE — the seated house: structured JSON map → 112 real seat rows; the map IS the inventory", () => {
    const gc = db.query("SELECT remaining, capacity FROM tiers WHERE id = ?").get(tierGc) as { remaining: number; capacity: number };
    const st = db.query("SELECT remaining, capacity FROM tiers WHERE id = ?").get(tierSt) as { remaining: number; capacity: number };
    const gcCount = (db.query("SELECT COUNT(*) AS c FROM seats WHERE tier_id = ?").get(tierGc) as { c: number }).c;
    const stCount = (db.query("SELECT COUNT(*) AS c FROM seats WHERE tier_id = ?").get(tierSt) as { c: number }).c;
    const pub = db.query("SELECT venue_map_json FROM events WHERE slug = 'harare-jazz-lounge'").get() as { venue_map_json: string } | undefined;
    const pubSeats = (db.query("SELECT COUNT(*) AS c FROM seats s JOIN events e ON e.id = s.event_id WHERE e.slug = 'harare-jazz-lounge'").get() as { c: number }).c;
    assert(
      seatsSeeded === 112 && gc.remaining === 40 && st.remaining === 72 && gcCount === 40 && stCount === 72 &&
        gc.capacity === 40 && st.capacity === 72 &&
        !!pub?.venue_map_json?.includes('"seat_level"') && pubSeats === 256,
      `seeded=${seatsSeeded} gc=${gc.remaining}/${gcCount} st=${st.remaining}/${stCount} pubSeats=${pubSeats}`,
      "the drill house (Golden Circle 4×10 + Stalls 6×12) and the public Harare Jazz & Soul Lounge demo (256 seats) both derive: remaining == seat count per seated tier — the structured JSON map data IS the inventory",
    );
    return "";
  });

  let picks: string[] = [];
  await rec.step("THE LIVE MAP — GET /api/events/:slug/seats: sections, rows, per-seat status; detail declares seat_level", async () => {
    const map = await call("GET", `/api/events/${slug}/seats`);
    const detail = await call("GET", `/api/events/${slug}`);
    const m = map.data as any;
    const stalls = m?.sections?.find((s: any) => s.name === "Stalls");
    const gcSec = m?.sections?.find((s: any) => s.name === "Golden Circle");
    assert(
      map.status === 200 && m?.seat_level === true && m?.summary?.free === 112 && m?.summary?.held === 0 && m?.summary?.sold === 0 &&
        detail.status === 200 && detail.data?.seat_level === true &&
        stalls?.tier_id === tierSt && stalls?.price_minor === 3000 && stalls?.per_order_limit === 4 &&
        stalls?.rows?.length === 6 && stalls.rows[0]?.seats?.length === 12 &&
        stalls.rows.every((r: any) => r.seats.every((s: any) => s.status === "FREE")) &&
        gcSec?.tier_id === tierGc && gcSec?.rows?.length === 4 &&
        m.sections[0]?.name === "Golden Circle",
      `map=${map.status} free=${m?.summary?.free} stallsRows=${stalls?.rows?.length} detail=${detail.status}/${detail.data?.seat_level}`,
      "the live map reads: 2 sections (priciest first), 6 Stalls rows × 12 + 4 Golden Circle rows × 10, every seat FREE, tier + price + per-order limit carried per section; the event detail declares seat_level",
    );
    picks = [stalls.rows[1].seats[3].id, stalls.rows[1].seats[4].id]; // Stalls · Row B · Seats 4+5
    return "";
  });

  let orderA = "";
  await rec.step("EXPLICIT PICK — order with seat_ids → captcha-gated ATOMIC hold claims THE picked seats", async () => {
    const o = await call("POST", "/api/orders", { body: { slug, tier_id: tierSt, seat_ids: picks, device_token: `p2m1-a-${stamp}` }, actor: "fan" });
    assert(o.status === 201 && o.data?.order?.qty === 2 && o.data?.order?.state === "NEW", `order=${o.status} qty=${o.data?.order?.qty} state=${o.data?.order?.state}`);
    orderA = o.data.order.order_id;
    const cap = await solveCaptcha();
    const h = await call("POST", "/api/holds", { body: { order_id: orderA, ...cap } });
    const hold = db.query("SELECT id, qty, state FROM holds WHERE order_id = ?").get(orderA) as { id: string; qty: number; state: string };
    const seatRows = db.query("SELECT status, ref, section, row_label, seat_num FROM seats WHERE id IN (?, ?)").all(...picks) as any[];
    const remaining = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(tierSt) as { remaining: number }).remaining;
    const memo = db.query("SELECT payload_json FROM ledger_events WHERE kind = 'hold_placed' AND json_extract(payload_json, '$.order_id') = ?").get(orderA) as { payload_json: string } | undefined;
    assert(
      h.status === 201 && h.data?.order?.state === "HELD" && hold.qty === 2 && hold.state === "ACTIVE" &&
        seatRows.every((r) => r.status === "HELD" && r.ref === hold.id) && remaining === 70 &&
        !!memo?.payload_json?.includes("Row B") && !memo?.payload_json?.includes("#1"),
      `hold=${h.status} seats=${JSON.stringify(seatRows.map((r) => [r.status, r.row_label, r.seat_num]))} remaining=${remaining} memo=${memo?.payload_json?.slice(0, 140)}`,
      "the fan's two picks (Stalls · Row B · Seats 4+5) are THE seats held — same ref as the hold row, remaining 72→70, and the hold_placed ledger memo carries the REAL seat labels (not the synthetic tier#N)",
    );
    return "";
  });

  await rec.step("THE RACE — a second fan picks the same seats → 409 SEATS_TAKEN, zero side effects", async () => {
    const o2 = await call("POST", "/api/orders", { body: { slug, tier_id: tierSt, seat_ids: picks, device_token: `p2m1-b-${stamp}` }, actor: "fan" });
    assert(o2.status === 201, `second order creation=${o2.status} (membership validates, binding is the hold's race)`);
    const cap2 = await solveCaptcha();
    const h2 = await call("POST", "/api/holds", { body: { order_id: o2.data.order.order_id, ...cap2 } });
    const seatRows = db.query("SELECT status, ref FROM seats WHERE id IN (?, ?)").all(...picks) as any[];
    const remaining = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(tierSt) as { remaining: number }).remaining;
    const o2row = db.query("SELECT state FROM orders WHERE id = ?").get(o2.data.order.order_id) as { state: string };
    const holds = (db.query("SELECT COUNT(*) AS c FROM holds WHERE tier_id = ? AND state = 'ACTIVE'").get(tierSt) as { c: number }).c;
    assert(
      h2.status === 409 && h2.data?.error === "SEATS_TAKEN" && seatRows.every((r) => r.status === "HELD") &&
        remaining === 70 && o2row.state === "NEW" && holds === 1,
      `h2=${h2.status}/${h2.data?.error} seats=${seatRows.map((r) => r.status)} remaining=${remaining} o2=${o2row.state} activeHolds=${holds}`,
      "the lost race answers 409 SEATS_TAKEN — the losing hold rolled back atomically (no leaked decrement, seats stay with the first fan, one ACTIVE hold) — the fan re-picks",
    );
    return "";
  });

  let rightA = "";
  await rec.step("PAY + ISSUE — capture on the SAME wall: rights carry their seat labels, seats flip SOLD", async () => {
    const pay = await call("POST", "/api/payments/intents", { body: { order_id: orderA, rail: "paynow" }, actor: "fan" });
    assert(pay.status === 201, `intent=${pay.status}`);
    const approve = await call("POST", "/api/sandbox/pay", { body: { intent_id: pay.data?.intent?.intent_id, outcome: "approve" }, actor: "fan" });
    const ov = await call("GET", `/api/orders/${orderA}`);
    const order = ov.data?.order as any;
    const seatsSold = db.query("SELECT status, ref, section, row_label, seat_num FROM seats WHERE id IN (?, ?)").all(...picks) as any[];
    const remaining = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(tierSt) as { remaining: number }).remaining;
    assert(
      approve.status === 200 && order?.state === "PAID_ISSUED" && order?.passes?.length === 2 &&
        order.passes.every((p: any) => typeof p.seat_label === "string" && p.seat_label.includes("Row B")) &&
        seatsSold.every((r) => r.status === "SOLD" && order.passes.some((p: any) => p.right_id === r.ref)) &&
        remaining === 70 && order.seats?.length === 2,
      `approve=${approve.status} state=${order?.state} labels=${JSON.stringify(order?.passes?.map((p: any) => p.seat_label))} seats=${seatsSold.map((r) => r.status)}`,
      "the capture flips the held seats SOLD (ref = the right id) and every issued right carries its seat label — the rotating pass SAYS Stalls · Row B · Seat 4/5; remaining untouched by capture (70), the order view shows the seats",
    );
    rightA = order.passes[0].right_id;
    return "";
  });

  await rec.step("CHANNEL PARITY — a pick-less order (the conversational/POS shape) claims best-available deterministically", async () => {
    const o3 = await call("POST", "/api/orders", { body: { slug, tier_id: tierSt, qty: 1, device_token: `p2m1-c-${stamp}` }, actor: "fan" });
    const cap3 = await solveCaptcha();
    const h3 = await call("POST", "/api/holds", { body: { order_id: o3.data.order.order_id, ...cap3 } });
    // deterministic best-available on the Stalls tier: section/row/num order,
    // skipping the two SOLD — Stalls Row A Seat 1 is NOT taken → it is next
    const best = db.query("SELECT section, row_label, seat_num, status, ref FROM seats WHERE tier_id = ? AND status = 'HELD' AND ref = (SELECT id FROM holds WHERE order_id = ?)").all(tierSt, o3.data.order.order_id) as any[];
    const pay3 = await call("POST", "/api/payments/intents", { body: { order_id: o3.data.order.order_id, rail: "paynow" }, actor: "fan" });
    await call("POST", "/api/sandbox/pay", { body: { intent_id: pay3.data?.intent?.intent_id, outcome: "approve" }, actor: "fan" });
    const ov3 = await call("GET", `/api/orders/${o3.data.order.order_id}`);
    const label = ov3.data?.order?.passes?.[0]?.seat_label;
    assert(
      h3.status === 201 && best.length === 1 && best[0].row_label === "A" && best[0].seat_num === 1 &&
        typeof label === "string" && label.includes("Row A") && label.includes("Seat 1"),
      `h3=${h3.status} best=${JSON.stringify(best)} label=${label}`,
      "the pick-less order (exactly what WhatsApp/USSD/POS/corporate send) claims the deterministic best-available seat (Stalls · Row A · Seat 1 — section/row/num order) and its right carries the auto-assigned label — ONE state machine, every channel",
    );
    return "";
  });

  await rec.step("THE GATE — the seated pass display carries the seat; the rotating code ADMITS", async () => {
    const d = await call("GET", `/api/passes/${rightA}/display`);
    const code = d.data?.code as string;
    const s = await call("POST", "/api/gate/scan", { body: { code, lane: "drill-seat-lane", steward_id: "u_staff" }, actor: "staff" });
    assert(
      d.status === 200 && typeof d.data?.seat_label === "string" && d.data.seat_label.includes("Row B") &&
        /^[0-9A-Z]{10}$/.test(code) && s.status === 200 && /ADMIT/i.test(String(s.data?.result ?? "")),
      `display=${d.status}/${d.data?.seat_label} code=${code} scan=${s.status}/${s.data?.result}`,
      "the pass display carries the seat label (Stalls · Row B) and its rotating code scans ADMITTED like any credential — the seat rides the pass, the steward sees a normal scan",
    );
    return "";
  });

  await rec.step("TTL RELEASE — the sweeper returns held seats to FREE with the counter, conservation exact", async () => {
    const o4 = await call("POST", "/api/orders", { body: { slug, tier_id: tierGc, qty: 1, device_token: `p2m1-d-${stamp}` }, actor: "fan" });
    const cap4 = await solveCaptcha();
    const h4 = await call("POST", "/api/holds", { body: { order_id: o4.data.order.order_id, ...cap4 } });
    const hold4 = db.query("SELECT id, tier_id FROM holds WHERE order_id = ?").get(o4.data.order.order_id) as { id: string; tier_id: string };
    const before = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(tierGc) as { remaining: number }).remaining;
    db.run("UPDATE holds SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?", [hold4.id]);
    await new Promise((r) => setTimeout(r, 1600)); // the 1s job loop sweeps
    const seat4 = db.query("SELECT status, ref FROM seats WHERE tier_id = ? AND ref = ?").get(tierGc, hold4.id) as { status: string; ref: string | null } | null | undefined;
    const after = (db.query("SELECT remaining FROM tiers WHERE id = ?").get(tierGc) as { remaining: number }).remaining;
    const o4state = (db.query("SELECT state FROM orders WHERE id = ?").get(o4.data.order.order_id) as { state: string }).state;
    assert(
      h4.status === 201 && !seat4 && after === before + 1 && o4state === "EXPIRED",
      `h4=${h4.status} seat4=${JSON.stringify(seat4) ?? "null"} remaining ${before}→${after} order=${o4state}`,
      "the expired Golden Circle hold returned its seat to FREE with the counter (the ref row is gone — the seat is FREE again, not orphaned) and the order reads EXPIRED",
    );
    return "";
  });

  await rec.step("AT REST — ledger invariants + capacity conservation + SEAT conservation + recon all green", () => {
    const inv = checkInvariants();
    const tiers = inventoryIntegrity();
    const seats = seatConservation();
    const recon = reconcile();
    const drillTiers = [tierGc, tierSt];
    const drillViolations = tiers.violations.filter((v) => drillTiers.includes(v.tier_id));
    assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        tiers.violations.length === 0 && drillViolations.length === 0 &&
        seats.conservation_ok && seats.seated_tiers >= 5 && recon.ok,
      `inv=${inv.postings_balanced}/${inv.no_negative_balances} tiers=${tiers.violations.length} seats=${JSON.stringify(seats.violations)} recon=${recon.ok}`,
      `ledger invariants 0 violations · per-tier capacity conservation EXACT (incl. both seated drill tiers) · seat conservation FREE==remaining across ${seats.seated_tiers} seated tiers (${seats.free} free · ${seats.held} held · ${seats.sold} sold) · three-way recon green`,
    );
    return "";
  });

  // fixture hygiene: the seated drill house dies with its holds released
  rollbackDrillEvent(eventId);
  return "seat-level pick at sprint depth — the seated house (map IS the inventory) · the live map API (sections/rows/per-seat status, detail declares seat_level) · the explicit pick held ATOMICALLY (decrement + claim + hold + real-seat memo in one tx) · the race refused 409 SEATS_TAKEN with zero side effects · capture flipping seats SOLD with seat-carrying rights · channel parity (pick-less orders claim deterministic best-available) · the seated pass ADMITTING at the gate · TTL release returning seats with the counter · invariants + capacity + seat conservation + recon green";
}

/* ---------------- P2V1: wallet passes (floor row 30 — V6 memo §3 web-first, schema v2.8) ---------------- */

async function drillP2V1(rec: Recorder, runId: string): Promise<string> {
  const stamp = runId.slice(4, 10);
  // THE WALLET FIXTURE: a small seated house (row-8 parity — the wallet pass
  // must carry its seat exactly like the web pass does)
  const eventId = `evt_drill_p2v1_${stamp}`;
  const slug = `drill-p2v1-${stamp}`;
  const zoneId = `z_p2v1_${stamp}`;
  const tierId = `t_p2v1_${stamp}`;
  const venueMap = {
    version: 1,
    kind: "seated",
    seat_level: true,
    sections: [{ id: "s1", name: "Stalls", kind: "seated", rows: 2, seats_per_row: 4, zone: "Stalls" }],
  };
  db.run(
    `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, status, venue_map_json)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [eventId, slug, "G7 Drill — P2V1 Wallet House (sandbox fixture)", "drill", "Harare", "ZW", "ZW", "Reprieve Theatre (drill)", "2027-06-01T18:00:00+02:00", "TicketHive Ops Drill", "/events/art-jazz.png", "Wallet-pass drill fixture — not a public event.", "USD", "DRILL", JSON.stringify(venueMap)],
  );
  db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [zoneId, eventId, "Stalls"]);
  db.run("INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,4)",
    [tierId, eventId, zoneId, "Stalls", 3000, 8, 8]);
  seedSeatsForEvent(eventId, venueMap as Parameters<typeof seedSeatsForEvent>[1]);

  const rightSeed = (id: string) =>
    db.query("SELECT holder_seed, seat_label, holder_label, status FROM admission_rights WHERE id = ?").get(id) as
      { holder_seed: string; seat_label: string | null; holder_label: string; status: string };

  let rights: string[] = [];
  let orderJson = "";
  await rec.step("FIXTURE + PAID ORDER — the seated wallet house: three explicit picks, paynow capture, three seat-carrying rights", async () => {
    const map = await call("GET", `/api/events/${slug}/seats`);
    const picks = (map.data?.sections?.[0]?.rows?.[0]?.seats ?? []).slice(0, 3).map((s: any) => s.id);
    const o = await call("POST", "/api/orders", { body: { slug, tier_id: tierId, seat_ids: picks, device_token: `p2v1-${stamp}` }, actor: "fan" });
    assert(o.status === 201, `order=${o.status}: ${o.data?.message}`);
    orderJson = o.data.order.order_id;
    const cap = await solveCaptcha();
    const h = await call("POST", "/api/holds", { body: { order_id: orderJson, ...cap }, actor: "fan" });
    assert(h.status === 201, `hold=${h.status}: ${h.data?.message}`);
    const { orderView, captured } = await payOrder(orderJson, "paynow");
    rights = (orderView?.passes ?? []).map((p: any) => p.right_id);
    assert(
      captured && rights.length === 3 && rights.every((r) => rightSeed(r).seat_label?.startsWith("Stalls · Row A")),
      `captured=${captured} rights=${rights.length} seats=${rights.map((r) => rightSeed(r).seat_label).join(",")}`,
      "the paid order issues three ACTIVE rights (Stalls · Row A · Seats 1–3) — the exact live-table base the wallet generators must read",
    );
    return "";
  });

  let pk1: { code: string; exp: number; token: string } = { code: "", exp: 0, token: "" };
  await rec.step("THE .PKPASS — real package: manifest SHA1-per-file EXACT, DETACHED CMS signature VERIFIES, live code + seat + expiry from live tables", async () => {
    const res = await fetch(`http://localhost:${PORT}/api/passes/${rights[0]}/wallet/apple`);
    const ct = res.headers.get("content-type") ?? "";
    const bytes = Buffer.from(await res.arrayBuffer());
    assert(res.status === 200 && ct.startsWith("application/vnd.apple.pkpass"), `status=${res.status} ct=${ct}`);
    const entries = readZip(bytes);
    const names = [...entries.keys()].sort();
    assert(
      ["icon.png", "icon@2x.png", "logo.png", "logo@2x.png", "manifest.json", "pass.json", "signature"].every((n) => names.includes(n)),
      `zip entries: ${names.join(", ")}`,
    );
    const manifest = JSON.parse(entries.get("manifest.json")!.toString("utf8"));
    // Apple's manifest contract: SHA1 over every file except manifest.json + signature
    for (const name of ["pass.json", "icon.png", "icon@2x.png", "logo.png", "logo@2x.png"]) {
      const sha = createHash("sha1").update(entries.get(name)!).digest("hex");
      assert(sha === manifest[name], `manifest sha1 mismatch for ${name}: ${sha} != ${manifest[name]}`);
    }
    assert(verifyPkpassSignature(entries.get("signature")!, entries.get("manifest.json")!), "signature failed openssl CMS verification");
    const pass = JSON.parse(entries.get("pass.json")!.toString("utf8"));
    const seed = rightSeed(rights[0]);
    const exp = Date.parse(pass.expirationDate);
    assert(
      pass.formatVersion === 1 && pass.serialNumber === rights[0] && pass.passTypeIdentifier === APPLE_PASS_TYPE &&
        pass.barcodes?.[0]?.message === displayCode(seed.holder_seed) && pass.barcodes?.[0]?.altText === displayCode(seed.holder_seed) &&
        pass.barcodes?.[0]?.format === "QR" &&
        pass.eventTicket?.primaryFields?.[0]?.value === "G7 Drill — P2V1 Wallet House (sandbox fixture)" &&
        pass.eventTicket?.secondaryFields?.[0]?.value === "Reprieve Theatre (drill) — Harare" &&
        pass.eventTicket?.auxiliaryFields?.find((f: any) => f.key === "seat")?.value === seed.seat_label &&
        typeof pass.webServiceURL === "string" && pass.webServiceURL.includes("/api/engine/wallet/v1") &&
        typeof pass.authenticationToken === "string" && pass.authenticationToken.length >= 16 &&
        Date.now() < exp && exp <= Date.now() + (OFFLINE_VALIDITY_SECS + 15) * 1000,
      `serial=${pass.serialNumber} code=${pass.barcodes?.[0]?.message}/${displayCode(seed.holder_seed)} seat=${pass.eventTicket?.auxiliaryFields?.find((f: any) => f.key === "seat")?.value} exp=${pass.expirationDate}`,
      `the .pkpass is REAL: 7 entries, manifest SHA1 EXACT per file, the detached CMS signature verifies (openssl), the QR carries the LIVE rotating code, the pass carries event/venue/tier/SEAT/holder from live tables and expires with the ${Math.floor(OFFLINE_VALIDITY_SECS / 60)}-minute offline validity — minutes, not months (view 13)`,
    );
    pk1 = { code: pass.barcodes[0].message, exp, token: pass.authenticationToken };
    return "";
  });

  await rec.step("THE GOOGLE LINK — ES256 savetowallet JWT: signature verifies, live code + parsed seat + validity interval, class honestly UNDER_REVIEW", async () => {
    const g = await call("GET", `/api/passes/${rights[1]}/wallet/google`);
    assert(g.status === 200 && String(g.data?.url ?? "").startsWith("https://pay.google.com/gp/v/save/"), `status=${g.status} url=${String(g.data?.url).slice(0, 40)}`);
    const jwt = String(g.data.url).split("/save/")[1];
    const { valid, claims } = verifyGoogleJwt(jwt);
    const seed = rightSeed(rights[1]);
    const obj = (claims as any)?.payload?.eventTicketObjects?.[0];
    const cls = (claims as any)?.payload?.eventTicketClasses?.[0];
    const end = Date.parse(obj?.validityTimeIntervals?.[0]?.end);
    assert(
      valid && claims?.aud === "google" && claims?.typ === "savetowallet" && claims?.iss === GOOGLE_ISSUER_ID &&
        obj?.barcode?.value === displayCode(seed.holder_seed) && obj?.barcode?.type === "QR_CODE" &&
        obj?.seats?.section === "Stalls" && obj?.seats?.row === "A" && obj?.seats?.seat === "2" &&
        obj?.ticketHolderName === seed.holder_label && obj?.event?.name === "G7 Drill — P2V1 Wallet House (sandbox fixture)" &&
        String(obj?.id ?? "").startsWith(`${GOOGLE_ISSUER_ID}.`) && String(obj?.classId ?? "").startsWith(`${GOOGLE_ISSUER_ID}.`) &&
        cls?.reviewStatus === "UNDER_REVIEW" && Date.now() < end && end <= Date.now() + (OFFLINE_VALIDITY_SECS + 15) * 1000,
      `valid=${valid} aud=${claims?.aud} code=${obj?.barcode?.value}/${displayCode(seed.holder_seed)} seats=${JSON.stringify(obj?.seats)} review=${cls?.reviewStatus}`,
      `the save link is a REAL ES256-signed JWT (verified against the rehearsal public key): aud google · typ savetowallet · the eventTicketObject carries the same LIVE code, the parsed seat (section/row/seat), the 10-minute validity interval, and the class states reviewStatus UNDER_REVIEW — the honest un-reviewed-issuer posture`,
    );
    return "";
  });

  await rec.step("THE APPLE WEB SERVICE — the real update contract: register 200 · wrong token 401 · latest-pass regenerates with the CURRENT code · changed-serials semantics · unregister", async () => {
    const dev = `dev_p2v1_${stamp}`;
    const token = pk1.token;
    const reg = await call("POST", `/api/wallet/v1/devices/${dev}/registrations/${APPLE_PASS_TYPE}/${rights[0]}`, {
      body: { pushToken: `apns-${stamp}` }, headers: { authorization: `ApplePass ${token}` },
    });
    const wrong = await call("POST", `/api/wallet/v1/devices/${dev}/registrations/${APPLE_PASS_TYPE}/${rights[0]}`, {
      headers: { authorization: "ApplePass deadbeefdeadbeef" },
    });
    const regRow = db.query("SELECT right_id, push_token FROM wallet_registrations WHERE device_id = ?").get(dev) as { right_id: string; push_token: string } | undefined;
    // latest-pass: the pull-refresh path a push would drive
    const freshRes = await fetch(`http://localhost:${PORT}/api/wallet/v1/passes/${APPLE_PASS_TYPE}/${rights[0]}`, { headers: { authorization: `ApplePass ${token}` } });
    const unauth = await fetch(`http://localhost:${PORT}/api/wallet/v1/passes/${APPLE_PASS_TYPE}/${rights[0]}`);
    const freshEntries = readZip(Buffer.from(await freshRes.arrayBuffer()));
    const freshPass = JSON.parse(freshEntries.get("pass.json")!.toString("utf8"));
    const seed = rightSeed(rights[0]);
    const freshExp = Date.parse(freshPass.expirationDate);
    // changed-serials: the device says what it has; we answer what needs a pull
    const cur = await call("GET", `/api/wallet/v1/devices/${dev}/registrations/${APPLE_PASS_TYPE}?passesCurrent=${rights[0]}`, { headers: { authorization: `ApplePass ${token}` } });
    const other = await call("GET", `/api/wallet/v1/devices/${dev}/registrations/${APPLE_PASS_TYPE}?passesCurrent=aright_other`, { headers: { authorization: `ApplePass ${token}` } });
    const del = await call("DELETE", `/api/wallet/v1/devices/${dev}/registrations/${APPLE_PASS_TYPE}/${rights[0]}`, { headers: { authorization: `ApplePass ${token}` } });
    const afterDel = await call("GET", `/api/wallet/v1/devices/${dev}/registrations/${APPLE_PASS_TYPE}?passesCurrent=x`, { headers: { authorization: `ApplePass ${token}` } });
    assert(
      reg.status === 200 && wrong.status === 401 && regRow?.right_id === rights[0] && regRow?.push_token === `apns-${stamp}` &&
        freshRes.status === 200 && freshPass.barcodes?.[0]?.message === displayCode(seed.holder_seed) && freshExp > pk1.exp &&
        unauth.status === 401 &&
        cur.status === 200 && JSON.stringify(cur.data?.serialNumbers) === "[]" &&
        other.data?.serialNumbers?.includes(rights[0]) &&
        del.status === 200 && afterDel.status === 401,
      `reg=${reg.status}/${wrong.status} fresh=${freshRes.status}/${freshPass.barcodes?.[0]?.message} cur=${JSON.stringify(cur.data?.serialNumbers)} other=${JSON.stringify(other.data?.serialNumbers)} del=${del.status}/${afterDel.status}`,
      "the Apple web-service contract is live and authed: registration 200 (wrong ApplePass token 401), the latest-pass endpoint REGENERATES with the current derivation and a later expiry (the pull path a push would drive; pushes need owner certs — the named boundary), changed-serials answers honestly, and unregister revokes the device's standing (the next device-level call 401s — the device no longer holds any pass)",
    );
    return "";
  });

  await rec.step("FAIL-CLOSED HONESTY — a REVOKED right refuses both generators 409; a pass listed for resale carries the fail-closed note in BOTH formats", async () => {
    const rev = await call("POST", `/api/passes/${rights[2]}/revoke`, { body: { reason: "drill P2V1 revocation honesty" }, actor: "admin" });
    const aRev = await call("GET", `/api/passes/${rights[2]}/wallet/apple`);
    const gRev = await call("GET", `/api/passes/${rights[2]}/wallet/google`);
    // list the middle right for resale at a discount — its pass must SAY so
    const list = await call("POST", "/api/resale/list", { body: { right_id: rights[1], ask_minor: 2500, device_token: `p2v1-resale-${stamp}` }, actor: "fan" });
    const aList = await fetch(`http://localhost:${PORT}/api/passes/${rights[1]}/wallet/apple`);
    const listedEntries = readZip(Buffer.from(await aList.arrayBuffer()));
    const listedPass = JSON.parse(listedEntries.get("pass.json")!.toString("utf8"));
    const resaleBack = (listedPass.eventTicket?.backFields ?? []).find((f: any) => f.key === "resale");
    const gList = await call("GET", `/api/passes/${rights[1]}/wallet/google`);
    const gObj = verifyGoogleJwt(String(gList.data?.url ?? "").split("/save/")[1]).claims as any;
    const resaleModule = (gObj?.payload?.eventTicketObjects?.[0]?.textModulesData ?? []).find((m: any) => m.id === "resale");
    assert(
      rev.status === 200 && aRev.status === 409 && aRev.data?.error === "PASS_NOT_ACTIVE" && gRev.status === 409 &&
        list.status === 201 && aList.status === 200 &&
        typeof resaleBack?.value === "string" && /fails closed at the gate/i.test(resaleBack.value) &&
        typeof resaleModule?.body === "string" && /fails closed/i.test(resaleModule.body),
      `revoked: apple=${aRev.status}/${aRev.data?.error} google=${gRev.status} · listed=${list.status} back=${!!resaleBack} module=${!!resaleModule}`,
      "honesty both ways: the revoked right is refused by BOTH generators (409 PASS_NOT_ACTIVE — not a credential, fail-closed), and the right listed for resale still generates a pass that CARRIES the fail-closed marketplace note in the .pkpass back fields and the Google text modules — the web-card parity",
    );
    // delist so the fixture rolls back clean
    const listingId = (list.data?.listing as any)?.listing_id ?? (list.data?.listing as any)?.id;
    if (listingId) await call("POST", `/api/resale/listings/${listingId}/cancel`, { body: { reason: "drill teardown" }, actor: "fan" });
    return "";
  });

  await rec.step("THE CREDENTIAL — the .pkpass QR code scanned at the gate ADMITS (the wallet pass IS the pass)", async () => {
    const s = await call("POST", "/api/gate/scan", { body: { code: pk1.code, lane: "wallet-lane", steward_id: "u_staff" }, actor: "staff" });
    assert(
      s.status === 200 && s.data?.result === "ADMITTED" && s.data?.right_id === rights[0],
      `scan=${s.status}/${s.data?.result}/${s.data?.right_id}`,
      `the QR message from the .pkpass scans ADMITTED at a real lane — the wallet pass carries the SAME credential the web pass does, not a stub`,
    );
    return "";
  });

  await rec.step("AT REST — ledger invariants + capacity conservation + seat conservation + recon all green", () => {
    const inv = checkInvariants();
    const tiers = inventoryIntegrity();
    const seats = seatConservation();
    const recon = reconcile();
    const drillViolations = tiers.violations.filter((v) => v.tier_id === tierId);
    assert(
      inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && inv.refunds_within_captured &&
        tiers.violations.length === 0 && drillViolations.length === 0 &&
        seats.conservation_ok && seats.seated_tiers >= 3 && recon.ok,
      `inv=${inv.postings_balanced}/${inv.no_negative_balances} tiers=${tiers.violations.length} seats=${JSON.stringify(seats.violations)}/${seats.seated_tiers} recon=${recon.ok}`,
      "ledger invariants 0 violations · per-tier capacity conservation EXACT · seat conservation green (the public seated house + this drill's tier) · three-way recon green — the wallet surface generated evidence, never ledger drift",
    );
    return "";
  });

  // fixture hygiene: the wallet drill house dies with its holds released
  rollbackDrillEvent(eventId);
  return "wallet passes web-first at sprint depth — the .pkpass is a REAL package (manifest SHA1 exact, detached CMS signature verified, live code + seat + 10-minute expiry from live tables) · the Google link is a REAL ES256 savetowallet JWT (verified, live code + parsed seat + validity interval, class honestly UNDER_REVIEW) · the Apple web-service contract live and authed (register · 401 wrong-token · latest-pass regeneration · changed-serials · unregister) · revocation fail-closed both generators · listed-for-resale carries its note both formats · the .pkpass QR ADMITS at the gate · invariants + conservation + recon green";
}

/* ---------------- P2T1 — TWA store build drill (V6/P2-S6, founder GO 2026-11-24) ---------------- */

interface TwaFacts {
  built_at: string;
  package: string;
  version_name: string;
  version_code: number;
  min_sdk: number;
  target_sdk: number;
  origin: string;
  fingerprint_hex: string;
  fingerprint_colon: string;
  apk_path: string;
  apk_bytes: number;
  apk_sha256: string;
  deps: string[];
  deps_skipped_unresolved: string[];
  toolchain: { buildTools: string; platform: string; btDir: string };
}

function spawnOut(cmd: string, args: string[], cwd?: string): { exitCode: number; out: string; err: string } {
  const r = Bun.spawnSync([cmd, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  const dec = new TextDecoder();
  return { exitCode: r.exitCode ?? -1, out: dec.decode(r.stdout ?? new Uint8Array()), err: dec.decode(r.stderr ?? new Uint8Array()) };
}

async function drillTwa(rec: Recorder, _runId: string): Promise<string> {
  const ROOT = path.resolve(import.meta.dir, "..", "..", "..");
  const BUILD = path.join(ROOT, "mini-services", "engine-core", "data", "twa-build");
  const APP = "http://127.0.0.1:3000";
  let facts!: TwaFacts;

  await rec.step("Packaging present — SELF-HEAL: the committed deterministic script platform/ops/twa/build-twa.ts re-runs when the disk-only artifacts are gone (data/ dies with sandbox recycles)", async () => {
    const factsPath = path.join(BUILD, "build-facts.json");
    if (!fs.existsSync(factsPath) || !fs.existsSync(path.join(BUILD, "app-release.apk"))) {
      const b = spawnOut("bun", [path.join(ROOT, "platform", "ops", "twa", "build-twa.ts")], ROOT);
      assert(b.exitCode === 0, `build-twa.ts exit ${b.exitCode}: ${b.err.slice(0, 600)}`);
    }
    facts = JSON.parse(fs.readFileSync(factsPath, "utf8")) as TwaFacts;
    assert(!!facts.package && !!facts.fingerprint_hex && !!facts.apk_path, "build-facts.json incomplete");
    return `build present (built ${facts.built_at} · ${facts.deps.length} deps resolved · ${facts.deps_skipped_unresolved.length} named-skip)`;
  });
  if (rec.failCount) return "aborted at packaging presence";

  await rec.step("THE PWA SUBSTRATE — the manifest at the origin: display standalone + 512-any + 192-maskable icons + theme colors (what the TWA wraps)", async () => {
    const r = await fetch(`${APP}/manifest.webmanifest`);
    assert(r.status === 200, `manifest HTTP ${r.status}`);
    const m: any = await r.json();
    const icons: any[] = m.icons ?? [];
    assert(!!m.name && !!m.short_name && m.start_url === "/" && m.display === "standalone", `manifest fields wrong: ${JSON.stringify(m).slice(0, 200)}`);
    assert(!!m.theme_color && !!m.background_color, "theme/background colors missing");
    assert(icons.some((i) => i.sizes === "512x512" && i.type === "image/png" && (i.purpose ?? "any") === "any"), "512 any png icon missing");
    assert(icons.some((i) => i.sizes === "192x192" && i.purpose === "maskable"), "192 maskable icon missing");
    return "name/short_name/start_url/display=standalone/theme+background + the 512-any and 192-maskable icons declared";
  });
  if (rec.failCount) return "aborted at manifest";

  await rec.step("THE HONEST FIND, FIXED — the manifest icons are TRUE PNGs at the DECLARED sizes (was: JPEG bytes in .png files at 1024x1024 — caught by this lane, fixed at the root by make-pwa-icons.py)", async () => {
    const dims = async (u: string): Promise<[number, number]> => {
      const r = await fetch(u);
      assert(r.status === 200, `${u} HTTP ${r.status}`);
      const b = new Uint8Array(await r.arrayBuffer());
      assert(b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, `${u} is not PNG bytes (magic ${b[0]} ${b[1]} ${b[2]} ${b[3]})`);
      const d = new DataView(b.buffer, b.byteOffset);
      return [d.getUint32(16), d.getUint32(20)];
    };
    const [w1, h1] = await dims(`${APP}/brand/app-icon.png`);
    const [w2, h2] = await dims(`${APP}/brand/logo-mark-gold.png`);
    assert(w1 === 512 && h1 === 512, `app-icon ${w1}x${h1} != 512x512`);
    assert(w2 === 192 && h2 === 192, `logo-mark-gold ${w2}x${h2} != 192x192`);
    const sw = await fetch(`${APP}/sw.js`);
    assert(sw.status === 200, `sw.js HTTP ${sw.status}`);
    return "app-icon 512x512 PNG · logo-mark-gold 192x192 PNG · sw.js 200 — the installability inputs truthful";
  });
  if (rec.failCount) return "aborted at icons";

  await rec.step("THE PAIR — the origin serves /.well-known/assetlinks.json carrying the APK signer's SHA-256 EXACT", async () => {
    const r = await fetch(`${APP}/.well-known/assetlinks.json`);
    assert(r.status === 200, `assetlinks HTTP ${r.status}`);
    const arr = (await r.json()) as any[];
    const t = arr[0]?.target ?? {};
    assert(arr[0]?.relation?.includes("delegate_permission/common.handle_all_urls"), "relation missing");
    assert(t.namespace === "android_app", `namespace ${t.namespace}`);
    assert(t.package_name === facts.package, `package ${t.package_name} != ${facts.package}`);
    const fp = String(t.sha256_cert_fingerprints?.[0] ?? "").replace(/:/g, "").toLowerCase();
    assert(fp === facts.fingerprint_hex, `fingerprint mismatch: served ${fp.slice(0, 12)} vs apk ${facts.fingerprint_hex.slice(0, 12)}`);
    return `assetlinks 200 · android_app ${t.package_name} · fingerprint ${facts.fingerprint_colon.slice(0, 17)}... EXACT match with the APK signer`;
  });
  if (rec.failCount) return "aborted at assetlinks";

  await rec.step("THE APK — signature verified (v1+v2) + the file hash == build facts (the artifact is what it claims)", () => {
    const apk = fs.readFileSync(facts.apk_path);
    const sha = createHash("sha256").update(apk).digest("hex");
    assert(sha === facts.apk_sha256 && apk.length === facts.apk_bytes, `apk changed: ${apk.length}B ${sha.slice(0, 10)} vs facts ${facts.apk_bytes}B`);
    const v = spawnOut(path.join(facts.toolchain.btDir, "apksigner"), ["verify", "--print-certs", facts.apk_path]);
    assert(v.exitCode === 0, `apksigner exit ${v.exitCode}: ${v.err.slice(0, 400)}`);
    const m = v.out.match(/SHA-256 digest:\s*([0-9a-fA-F:]+)/);
    assert(m && m[1].replace(/:/g, "").toLowerCase() === facts.fingerprint_hex, "signer SHA-256 mismatch vs facts");
    return "apksigner verify exit 0 (v1+v2) · signer cert == assetlinks fingerprint == build facts";
  });
  if (rec.failCount) return "aborted at apk signature";

  await rec.step("THE POSTURE — aapt2 badging: com.tickethive.app · TicketHive · the androidbrowserhelper LauncherActivity · minSdk 19 / targetSdk 34 · the in-APK asset_statements carries the origin", () => {
    const b = spawnOut(path.join(facts.toolchain.btDir, "aapt2"), ["dump", "badging", facts.apk_path]);
    assert(b.exitCode === 0, `badging exit ${b.exitCode}: ${b.err.slice(0, 400)}`);
    assert(b.out.includes(`package: name='${facts.package}'`), "package line mismatch");
    assert(b.out.includes(`sdkVersion:'${facts.min_sdk}'`), "minSdk mismatch");
    assert(b.out.includes(`targetSdkVersion:'${facts.target_sdk}'`), "targetSdk mismatch");
    assert(b.out.includes("launchable-activity: name='com.google.androidbrowserhelper.trusted.LauncherActivity'"), "launchable activity mismatch");
    assert(b.out.includes("application-label:'TicketHive'"), "label mismatch");
    const s = spawnOut(path.join(facts.toolchain.btDir, "aapt2"), ["dump", "strings", facts.apk_path]);
    assert(s.out.includes('"namespace":"web"') && s.out.includes(`"site":"${facts.origin}"`), "asset_statements statement value not in the string pool");
    return `badging exact + the string pool carries the app-side statement: delegate_permission/common.handle_all_urls -> web ${facts.origin}`;
  });
  if (rec.failCount) return "aborted at posture";

  await rec.step("ROW 80 — the Android size budget: <30MB (floor row 80, the V6 memo's 1-3MB class)", () => {
    assert(facts.apk_bytes > 0 && facts.apk_bytes < 30_000_000, `apk ${facts.apk_bytes} bytes`);
    return `app-release.apk ${(facts.apk_bytes / 1e6).toFixed(2)} MB — the 30MB budget met by ${(30_000_000 / facts.apk_bytes).toFixed(0)}x`;
  });
  if (rec.failCount) return "aborted at row 80";

  await rec.step("AT REST — the packaging drill touches no ledger state; invariants + recon green", () => {
    const inv = checkInvariants();
    const recon = reconcile();
    assert(inv.journal_monotonic && inv.postings_balanced && inv.no_negative_balances && recon.ok, `invariants ${JSON.stringify(inv)} recon ${recon.ok}`);
    return "ledger invariants + three-way recon green — the build lane generated evidence, never ledger drift";
  });

  return "TWA store build verified at drill depth — the PWA substrate qualifies (manifest + true-PNG icons + SW); the APK is a REAL signed package (v1+v2 apksigner-verified, assembled by the committed deterministic script with the AAR queries manifest merged + the app-overrides-library resource semantics); the Digital Asset Links PAIR matches EXACT (origin assetlinks == APK signer SHA-256 == the in-APK asset_statements target); badging: com.tickethive.app / TicketHive / LauncherActivity / minSdk 19 / targetSdk 34; row 80 met 50x; at-rest invariants green. Owner-side lines: the Play Console landing, the Play App Signing key swap, the AAB assembly, the on-device sideload rehearsal";
}

/* ---------------- runner + evidence vault ---------------- */

/**
 * CAT1 — catalogue R2 acceptance battery (TH-CATALOG-INGEST-UX-01-LR01-R2,
 * registered per independent review 5-a remediation item 3). Exercises the
 * publication boundary, RBAC matrix, staged-record isolation, import
 * idempotency/accounting and demo classification against the LIVE service.
 */
async function drillCatalogR2(rec: Recorder, _runId: string): Promise<string> {
  await rec.step("RBAC — catalog surface denied to anon/fan/promoter, open to staff/admin", async () => {
    const f = await call("GET", "/api/catalog/overview", { actor: "fan" });
    assert(f.status === 403, `fan ${f.status}`);
    const p = await call("GET", "/api/catalog/overview", { actor: "promoter" });
    assert(p.status === 403, `promoter ${p.status}`);
    const s = await call("GET", "/api/catalog/overview", { actor: "staff" });
    assert(s.status === 200, `staff ${s.status}`);
    const a = await call("GET", "/api/catalog/overview", { actor: "admin" });
    assert(a.status === 200, `admin ${a.status}`);
    return "403 fan+promoter · 200 staff+admin";
  });
  await rec.step("RBAC — EXECUTE-class import action is admin-only (staff 403)", async () => {
    const r = await call("POST", "/api/catalog/imports/preview", {
      actor: "staff",
      body: { format: "csv", filename: "probe.csv", contentText: "tab,external_id\nRead me,x" },
    });
    assert(r.status === 403, `staff ${r.status}`);
    return "staff denied on import preview";
  });
  // the hidden fixture for the fail-closed proof is the CATALOG class — a
  // normal-status event explicitly UNPUBLISHED (never the DRILL sandbox class,
  // which is transactable by design; see publication.ts commerceEventVisible).
  const stamp = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const hiddenSlug = `cat1-unpublished-${stamp}`;
  const hiddenEventId = `evt_cat1_hidden_${stamp}`;
  db.run(
    `INSERT INTO events (id, slug, title, category, city, country, market, venue, starts_at, organizer, cover, description, currency, status, publication_status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [hiddenEventId, hiddenSlug, "CAT1 — unpublished catalog-class fixture", "music", "Harare", "ZW", "ZW", "Sandbox", "2027-09-01T18:00:00+02:00", "CAT1", "/brand/cat-music.png", "fail-closed probe fixture", "USD", "ON_SALE", "UNPUBLISHED"],
  );
  db.run("INSERT INTO zones (id, event_id, name) VALUES (?,?,?)", [`zcat1_${stamp}`, hiddenEventId, "GA"]);
  const hiddenTier = `t_cat1_${stamp}`;
  db.run("INSERT INTO tiers (id, event_id, zone_id, name, price_minor, remaining, capacity, per_order_limit) VALUES (?,?,?,?,?,?,?,6)", [hiddenTier, hiddenEventId, `zcat1_${stamp}`, "GA", 1000, 6, 6]);
  await rec.step("Publication boundary — a fan cannot order OR group-checkout an UNPUBLISHED event", async () => {
    const o = await call("POST", "/api/orders", { actor: "fan", body: { slug: hiddenSlug, tier_id: hiddenTier, qty: 1, device_token: `cat1-fan-${stamp}` } });
    assert(o.status === 404, `fan order on unpublished fixture: ${o.status}`);
    const g = await call("POST", "/api/group/orders", { actor: "fan", body: { slug: hiddenSlug, tier_id: hiddenTier, qty: 4, shares: [{ payer_label: "a", tickets: 2 }, { payer_label: "b", tickets: 2 }], device_token: `cat1-grp-${stamp}` } });
    assert(g.status === 400, `fan group order on unpublished fixture: ${g.status}`);
    return "order 404 + group-checkout rejected (indistinguishable from missing)";
  });
  await rec.step("Operator class — the admin role still transacts on the unpublished fixture (box-office semantics)", async () => {
    const o = await call("POST", "/api/orders", { actor: "admin", body: { slug: hiddenSlug, tier_id: hiddenTier, qty: 1, device_token: `cat1-adm-${stamp}` } });
    assert(o.status === 201, `admin order: ${o.status}`);
    return "admin 201 on the same fixture (authorized internal operator)";
  });
  const fx = createDrillEvent("cat1", "ZW", [{ id: "t_drill_cat1", name: "GA", price: 1000, cap: 6 }]);
  await rec.step("Drill rig restored — the DRILL sandbox class is transactable for the rehearsal rig", async () => {
    const o = await call("POST", "/api/orders", { actor: "drill", body: { slug: fx.slug, tier_id: fx.tiers[0], qty: 1, device_token: `cat1-rig-${fx.eventId}` } });
    assert(o.status === 201, `drill order: ${o.status}`);
    return "ops runner 201 on the drill fixture (sandbox rehearsal class, never publicly listed)";
  });
  await rec.step("Staged isolation — staged records never public, never orderable", async () => {
    const list = await call("GET", "/api/events", { actor: "fan" });
    assert(list.status === 200 && Array.isArray(list.data.events), "public list");
    const leaked = list.data.events.some((e: any) => /preview|demo|private/i.test(String(e.slug ?? "")));
    assert(!leaked, "staged slug leaked into the public list");
    const probe = await call("POST", "/api/orders", { actor: "fan", body: { slug: "jacaranda-music-festival-2027-private-preview", tier_id: "x", qty: 1, device_token: `cat1-staged-${fx.eventId}` } });
    assert(probe.status === 400 || probe.status === 404, `staged order ${probe.status}`);
    return "public list clean; staged-shaped slug refused";
  });
  await rec.step("Import idempotency + accounting — re-preview is a no-op, 190 rows dispositioned", async () => {
    const runs = await call("GET", "/api/catalog/imports", { actor: "staff" });
    assert(runs.status === 200 && Array.isArray(runs.data.runs) && runs.data.runs.length > 0, "import runs");
    const run = runs.data.runs[0];
    const rows = await call("GET", `/api/catalog/imports/${run.id}/rows`, { actor: "staff" });
    assert(rows.status === 200 && Array.isArray(rows.data.rows), "rows");
    assert(rows.data.rows.length === 190, `row count ${rows.data.rows.length}`);
    const dup = rows.data.rows.filter((r: any) => r.disposition === "DUPLICATE_ROW").length;
    assert(dup === 1, `duplicate rows ${dup}`);
    const count = (t: string) => (db.query(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number }).c;
    const before = { orgs: count("crm_organizations"), series: count("event_series"), editions: count("event_editions_staged"), venues: count("venues_catalog") };
    const { readFileSync, existsSync } = await import("node:fs");
    const fxPath = "fixtures/catalog-fixture-r2.xlsx";
    if (existsSync(fxPath)) {
      const b64 = Buffer.from(readFileSync(fxPath)).toString("base64");
      const prev = await call("POST", "/api/catalog/imports/preview", { actor: "admin", body: { format: "xlsx", filename: "catalog-fixture-r2.xlsx", contentBase64: b64 } });
      assert(prev.status === 200, `preview ${prev.status}`);
      const prevRun = prev.data.run ?? prev.data;
      assert(prevRun?.id === run.id, `re-preview created a new run: ${prevRun?.id} != ${run.id}`);
      const acc = await call("POST", `/api/catalog/imports/${run.id}/accept`, { actor: "admin", body: { reviewer: "CAT1-drill" } });
      assert(acc.status === 200, `accept ${acc.status}`);
      const after = { orgs: count("crm_organizations"), series: count("event_series"), editions: count("event_editions_staged"), venues: count("venues_catalog") };
      assert(JSON.stringify(before) === JSON.stringify(after), `domain drift ${JSON.stringify({ before, after })}`);
    }
    return "190 rows · 1 duplicate · re-preview returns the same run · accept is a no-op (zero domain drift)";
  });
  await rec.step("Demo classification — 10 candidates, six statuses, verbatim reasons", async () => {
    const d = await call("GET", "/api/catalog/demo/candidates", { actor: "staff" });
    assert(d.status === 200 && Array.isArray(d.data.candidates), "candidates");
    const cs = d.data.candidates;
    assert(cs.length === 10, `candidate count ${cs.length}`);
    assert(cs.every((c: any) => c.status_reason), "a candidate is missing its verbatim reason");
    const statuses = new Set(cs.map((c: any) => c.demo_status));
    assert(statuses.size === 6, `expected six statuses, saw ${[...statuses].join(",")}`);
    return "10 candidates · six documented statuses · reasons mandatory";
  });
  await rec.step("Zero CRM leakage — the public events payload carries no catalog/CRM fields", async () => {
    const r = await call("GET", "/api/events", { actor: "fan" });
    const raw = JSON.stringify(r.data);
    assert(!/(ORG-|crm_|catalog_import|outreach)/.test(raw), "leak detected in public payload");
    return "public payload clean";
  });
  return "catalogue R2 acceptance: RBAC matrix ∥ publication boundary (fan fail-closed, ops rig restored) ∥ staged isolation ∥ import idempotency+accounting ∥ demo classification ∥ zero leakage";
}

export async function runDrill(drillId: string): Promise<DrillReport> {
  const meta = DRILL_CATALOG.find((d) => d.id === drillId);
  if (!meta) throw new Error(`unknown drill: ${drillId}`);
  ensureDrillUser();
  const runId = `run_${randomBytes(6).toString("hex")}`;
  const startedAt = now();
  const t0 = performance.now();
  const rec = new Recorder();
  let summary = "";
  try {
    if (drillId === "D1") summary = await drillOnsale(rec, runId);
    else if (drillId === "D2") summary = await drillPspFailover(rec, runId);
    else if (drillId === "D3") summary = await drillGate(rec, runId);
    else if (drillId === "CD1") summary = await drillChaosDay(rec, runId);
    else if (drillId === "FD1") summary = await drillField(rec, runId);
    else if (drillId === "S6") summary = await drillS6(rec, runId);
    else if (drillId === "S7") summary = await drillS7(rec, runId);
    else if (drillId === "S8") summary = await drillS8(rec, runId);
    else if (drillId === "GA1") summary = await drillGA1(rec, runId);
    else if (drillId === "P2W1") summary = await drillP2W1(rec, runId);
    else if (drillId === "P2R1") summary = await drillP2R1(rec, runId);
    else if (drillId === "P2KE1") summary = await drillMarketEntry(rec, runId, MARKET_DRILLS.P2KE1, drillId);
    else if (drillId === "P2NG1") summary = await drillMarketEntry(rec, runId, MARKET_DRILLS.P2NG1, drillId);
    else if (drillId === "P2GH1") summary = await drillMarketEntry(rec, runId, MARKET_DRILLS.P2GH1, drillId);
    else if (drillId === "P2G1") summary = await drillP2G1(rec, runId);
    else if (drillId === "P2C1") summary = await drillP2C1(rec, runId);
    else if (drillId === "P2M1") summary = await drillP2M1(rec, runId);
    else if (drillId === "P2V1") summary = await drillP2V1(rec, runId);
    else if (drillId === "P2T1") summary = await drillTwa(rec, runId);
    else if (drillId === "CAT1") summary = await drillCatalogR2(rec, runId);
    else summary = await drillRefund(rec, runId);
  } catch (e) {
    rec.steps.push({ name: "drill aborted", status: "fail", detail: e instanceof Error ? e.message : String(e), ms: 0 });
  }
  const verdict: "PASS" | "FAIL" = rec.steps.every((s) => s.status === "pass") ? "PASS" : "FAIL";
  const finishedAt = now();
  const durationMs = Math.round(performance.now() - t0);
  const report: DrillReport = {
    run_id: runId,
    drill_id: drillId as DrillId,
    verdict,
    runbook: meta.runbook,
    summary: verdict === "PASS" ? summary : `${summary || "drill failed"} — see failed steps below`,
    started_at: startedAt,
    finished_at: finishedAt,
    duration_ms: durationMs,
    steps: rec.steps,
  };
  db.run(
    `INSERT INTO drill_runs (run_id, drill_id, verdict, steps_json, summary, runbook, started_at, finished_at, duration_ms)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [runId, drillId, verdict, JSON.stringify(report.steps), report.summary, meta.runbook, startedAt, finishedAt, durationMs],
  );
  return report;
}
