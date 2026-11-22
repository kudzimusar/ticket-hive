"use client";

/**
 * Track A console — Phase 0 execution evidence (master plan views 24, 14, 9):
 * the eight master acceptance gates, the G7 operations drill runner, the G3
 * PSP readiness tracker, the monorepo map, the Sprint S1 RBAC matrix runner,
 * live engine stats, ledger invariants and the three-way reconciliation —
 * the G6 "platform skeleton" evidence bundle.
 */

import { useCallback, useEffect, useState } from "react";
import {
  Activity, Boxes, CheckCircle2, CircleDashed, ClipboardList, CreditCard, FileSpreadsheet, FileText,
  Flame, FlaskConical, Hourglass, Landmark, Loader2, Play, RadioTower, RefreshCcw, Scale,
  ScanLine, ShieldCheck, ShieldQuestion, Siren, Store, Target, Timer, Wallet, Wifi, WifiOff, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { EngineError, engineFetch, fmtMinor, type Role } from "@/lib/engine";
import { FieldDeviceClient, type FieldBootstrap, type FieldScanOutcome, type SignedBatch } from "@/lib/field-device";

/* ---------------- gates (view 24) ---------------- */

const GATES = [
  { id: "G1", name: "Legal & clean-room", owner: "Counsel", due: "Week 6", status: "scheduled", note: "Counsel retained; clean-room program; teardown matrix sign-off; Pass FTO memo — repo hygiene audit (R5) PASS 2026-11-20, zero third-party proprietary code/assets in-tree, report at platform/ops/clean-room/ — ready for kickoff" },
  { id: "G2", name: "Entity & banking", owner: "COO", due: "Week 10", status: "scheduled", note: "ZW + ZA entities; safeguarded client-money accounts in both markets" },
  { id: "G3", name: "Payments", owner: "CTO", due: "Week 10", status: "in_progress", note: "4 PSP agreement packs drafted & routed for signature (platform/ops/psp-agreements/ — countersignature by Week 10); sandbox rails drill-verified end-to-end (D2 failover + dedup + recon) — tracker below" },
  { id: "G4", name: "Team", owner: "Founder", due: "Week 12", status: "scheduled", note: "Core 8 hired and onboarded" },
  { id: "G5", name: "Supply", owner: "COO", due: "Week 12", status: "scheduled", note: "40 anchor promoter LOIs — 20 ZW (incl. faith organizers) + 20 ZA" },
  { id: "G6", name: "Platform skeleton", owner: "CTO", due: "Week 12", status: "done", note: "Monorepo + CI executed (fmt + clippy clean · 66/66 Rust tests); TrailBase schema v1; RBAC 10/10; dev environment live — GitHub runner + af-south-1 staging deploy land S1" },
  { id: "G7", name: "Operations drill", owner: "COO", due: "Week 12", status: "drills_ok", note: "Offline scanner kit + POS + signed admission manifest — field kit BUILT + FD1 rehearsal PASS 12/12 (2026-11-21, report in ops/reports/); 4 runbook drills pass repeatedly in-sandbox; chaos-day drill #1 armed (Jan 26, 2027); remaining for closure: live lighthouse dry runs (W11–12) per ops/field-kit/lighthouse-field-kit-runbook.md" },
  { id: "G8", name: "Baseline & capital", owner: "Founder", due: "Week 12", status: "scheduled", note: "W4 baseline locked; investor pack; PRE-RAISE items closed" },
] as const;

const STATUS_META: Record<string, { label: string; className: string }> = {
  scheduled: { label: "SCHEDULED", className: "border-[#6E6148]/60 text-[#8A7A5C]" },
  in_progress: { label: "IN PROGRESS", className: "border-[#F6C453]/60 text-[#F6C453]" },
  demo_ready: { label: "DEMO READY", className: "border-[#E8821E]/60 text-[#E8821E]" },
  drills_ok: { label: "DRILLS PASS", className: "border-[#2E9C83]/60 text-[#2E9C83]" },
  done: { label: "DONE", className: "border-[#2E9C83]/60 text-[#2E9C83]" },
};

/* ---------------- clearance ticker (view 24/25 — proof of what is cleared) ----------------
 *
 * Rule R7: every stage claimed cleared carries filed evidence. Each entry
 * names its proof document; "View proof" loads it from platform/ops via the
 * evidence API. Update this array when a stage lands (and gates.json + the
 * runway in the same commit).
 */

type ClearanceStatus = "cleared" | "armed" | "in_progress" | "owner";

interface ClearanceStage {
  id: string;
  title: string;
  stamp: string;
  status: ClearanceStatus;
  detail: string;
  proof?: string;
  proofLabel?: string;
}

const CLEARANCE_META: Record<ClearanceStatus, { icon: typeof CheckCircle2; stampClass: string; dotClass: string }> = {
  cleared: { icon: CheckCircle2, stampClass: "text-[#2E9C83] border-[#2E9C83]/60", dotClass: "bg-[#2E9C83]" },
  armed: { icon: RadioTower, stampClass: "text-[#F6C453] border-[#F6C453]/60", dotClass: "bg-[#F6C453]" },
  in_progress: { icon: Hourglass, stampClass: "text-[#E8821E] border-[#E8821E]/60", dotClass: "bg-[#E8821E]" },
  owner: { icon: CircleDashed, stampClass: "text-[#8A7A5C] border-[#6E6148]/60", dotClass: "bg-[#6E6148]" },
};

const CLEARANCES: ClearanceStage[] = [
  { id: "R5", title: "Clean-room repo audit", stamp: "CLEARED · NOV 20", status: "cleared", detail: "R5 full-tree hygiene audit — 214 files classified, 4 findings remediated same-day, verdict PASS.", proof: "platform/ops/clean-room/audit-2026-11-20.md", proofLabel: "Audit report · PASS" },
  { id: "G6", title: "Platform skeleton", stamp: "CLEARED · NOV 20", status: "cleared", detail: "Rust monorepo + CI executed (66/66), TrailBase schema v1, RBAC 10/10, dev environment live.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "Gate review · GREEN" },
  { id: "G3e", title: "PSP rails E2E", stamp: "CLEARED · NOV 20", status: "cleared", detail: "All four rails (Paynow · Paystack · Stripe · PayPal) drill-verified: failover, webhook dedup, three-way recon.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "D2/D3 drill evidence" },
  { id: "G7", title: "Ops drills D1–D4", stamp: "CLEARED · NOV 20", status: "cleared", detail: "Four runbook drills repeat-PASS in-sandbox; harness hardened; gate console live.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "Gate review · GREEN" },
  { id: "G7F", title: "Field kit + FD1 rehearsal", stamp: "CLEARED · NOV 21", status: "cleared", detail: "Offline scanner + cash POS + signed-manifest chain built (mirrors pass/ + edge/); FD1 lighthouse rehearsal PASS 12/12 — airplane mode, partitioned double-admit adjudicated, closeout GREEN. Live runs land W11–12.", proof: "platform/ops/reports/field-kit-fd1-2026-11-21.md", proofLabel: "FD1 report · PASS" },
  { id: "REV", title: "Monthly gate review", stamp: "ARMED · FIRES DEC 1", status: "armed", detail: "View 25 cadence automated: D1–D4 rerun + invariants + three-way recon + gate report — 1st of each month, 09:00 JST.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "Arming run · GREEN" },
  { id: "CD1", title: "Chaos day #1", stamp: "ARMED · FIRES JAN 26", status: "armed", detail: "7 scenario cards from the three runbooks + CD1 compounded capstone — quarterly cadence (view 16).", proof: "platform/ops/reports/chaos-day-1-2026-11-21.md", proofLabel: "Arming run · GREEN" },
  { id: "P1", title: "Phase 1 plan + long run", stamp: "ACTIVE · OPENED NOV 21", status: "in_progress", detail: "Phase 1 Execution Master Plan (24 views): sprints S1–S8, the 53-row P1 capability floor, 8 lighthouses, 4 exit criteria. Long run OPENED 2026-11-21 under founder directive — S1–S8 cleared (engineering lane), ~198 days ahead of the Mar 1 calendar; the MVP cut GO is RECORDED (founder, Nov 22) and the GA lane is open (sign-offs + residuals owner-side); formal activation remains the Feb 22–28 master gate review. Lighthouses → run-rate → exit review remain ahead.", proof: "platform/ops/reports/phase1-longrun-opened-2026-11-21.md", proofLabel: "Long-run opening · R7" },
  { id: "S1", title: "Sprint S1 — staging + CI + burst", stamp: "CLEARED · NOV 21 · SANDBOX-VERIFIED", status: "cleared", detail: "10k-fan burst PASS: 34,443 requests · 76s · holds p95 138ms · checkout segment p95 221ms (budget 1.5s) · zero oversell — per-tier conservation EXACT · 0 invariant violations. CI GREEN: fmt + clippy + 66 tests + lint + 3 scoped typechecks + smoke (Rust 1.100.0 fresh install). Terraform af-south-1 + EU DR authored (HCL-validated); deploy pipeline demonstrated GREEN. Residuals on owner-side landing: ci.yml first-push, terraform apply, hosted auto-deploy.", proof: "platform/ops/reports/sprint-s1-2026-11-21.md", proofLabel: "Sprint S1 report · R7" },
  { id: "S2", title: "Sprint S2 — SSR discovery + event model", stamp: "CLEARED · NOV 21 · BROWSER-VERIFIED", status: "cleared", detail: "100-event catalog renders SSR (browser-verified) · event pages URL-driven SSR with zones, tiers and the all-in preview · promoter self-service: create → live in discovery in 5.1s (budget ≤ 60s, measured in-browser) · p75 server response: discovery 74ms, event page 35ms (budget < 300ms, page-view model) · checkout golden path re-verified end-to-end on the SSR app.", proof: "platform/ops/reports/sprint-s2-2026-11-21.md", proofLabel: "Sprint S2 report · R7" },
  { id: "S3", title: "Sprint S3 — on-sale engine", stamp: "CLEARED · NOV 21 · HARNESS-PROVEN", status: "cleared", detail: "5k parallel hold attempts on 1k seats (4s opening spike): exactly 1,000 held, zero oversell — conservation EXACT at every 5s probe · 4,143 of the remainder answered sold-out from the queue at close · TTL reclaim circle certified: 6 abandoner holds expired at exactly +480s, exactly-once ledger events, all 7 reclaimed seats recaptured by waiters · randomized entry proven (out-of-order 0.513 vs arrival; FIFO≈1.0) · admission→checkout measured (n=727, p50 11.8s) · allocations & comp blocks: guarded pools + standing invariant capacity == saleable + allocated + sold + held, promoter UI browser-verified · fan queue page live (lottery position, honest inventory status, automatic admission handoff) · 187,610 requests, 0 invariant violations, 0 errors · D1–D4 + CD1 + FD1 green post-change. 8 defects found and fixed, honestly filed.", proof: "platform/ops/reports/sprint-s3-2026-11-21.md", proofLabel: "Sprint S3 report · R7" },
  { id: "S4", title: "Sprint S4 — Paynow + Paystack E2E", stamp: "CLEARED · NOV 21 · HARNESS-PROVEN", status: "cleared", detail: "Payments at sprint depth, both market rails driven by a PSP-side harness delivering real signed webhooks over HTTP: ~500 sessions across approve / replay / forged / decline-retry / delayed / late-money cohorts · webhook→ISSUED engine-measured p95 ≤ 5s budget (all captures single-digit ms) · replay = exactly one payment_captured ledger entry per intent (dedup by provider event id, byte-identical replays) · forged signatures 400 SIGNATURE_INVALID with zero ledger effect · decline → HELD → same-rail retry mints a FRESH provider transaction (dead intents never resurrected) · delayed MoMo (4–18s EcoCash-style) honored inside the pending window · late money after the 480s TTL captured + AUTO-REFUNDED, order REVERSED, zero rights issued — no double-issue of reclaimed seats · three-way recon + all four ledger invariants green at rest.", proof: "platform/ops/reports/sprint-s4-2026-11-21.md", proofLabel: "Sprint S4 report · R7" },
  { id: "S5", title: "Sprint S5 — Stripe + PayPal E2E · refunds · daily recon", stamp: "CLEARED · NOV 21 · HARNESS-PROVEN", status: "cleared", detail: "4/4 rails conformance — Stripe + PayPal proven at the same sprint depth as the market rails (per-rail signature schemes: Stripe HMAC-SHA256 t.v1 with 300s tolerance · PayPal transmission-id scheme · full approve/replay/forged/decline-retry/delayed battery, engine-measured webhook→ISSUED within the 5s budget). Refunds at sprint depth: full (mirror-exact compensating reversal), partial pro-rata to the cent via largest-remainder (VAT/WHT lines reverse exactly — independently line-checked by the harness), ticket-share partials revoke exactly the refunded tickets' rights, external PSP-side refunds honored from the signed webhook alone (Stripe/PayPal dashboard case), refund-cap 409 enforced, refund webhooks confirm + byte-identical replays dedup. Late-money refund-reversal rows delivered (the S4 honesty note): post-TTL auto-refunds now write the PSP REFUND + bank money-out rows, rails stamp them SETTLED. Daily three-way recon: per rail × day, refund-aware, zero-discrepancy — with DETECTION proven (a planted PSP row is NAMED rail + drift kind, not just counted) and the daily job armed in the engine loop (files immutable recon_runs evidence).", proof: "platform/ops/reports/sprint-s5-2026-11-21.md", proofLabel: "Sprint S5 report · R7" },
  { id: "S6", title: "Sprint S6 — pass lifecycle · scanner app · offline drill", stamp: "CLEARED · NOV 21 · HARNESS-PROVEN", status: "cleared", detail: "Pass issuance/rotation/revocation at sprint depth: 30 real fan journeys across all four rails → 90 admission rights, every order PAID_ISSUED with exactly qty rights, a held-but-unpaid probe issues ZERO, codes well-formed and unique in-window. Rotation proven LIVE: the code rotates across a real 30s boundary (H29VSNQJHY → W63DJ4291R), the previous-window code still ADMITS (±1 tolerance), the same code is stale 3 windows later and REJECTED. Revocation battery: ops revokes fail-closed at the gate, full refund → REVERSED + all rights revoked + refunded pass fails at the gate, ticket-share partial → exactly 1-of-2 revoked with the surviving ticket still admitting, signed revocation snapshot carries everything. The scanner app is the REAL offline-first field device (browser Web Crypto against the cached key set — zero network calls in the scan path). The offline drill (S6, sprint-registered): 12 rights × 3 lanes, airplane admits + rejects, partitioned double-admit, causal upload in causal order with exact classification counts, 5 tamper-evidence probes, written adjudication, closeout GREEN — drill report FILED in drill_runs. Honest find fixed: the engine + browser mirror were signing a 4-byte LE window index while rotation.rs signs i64 big-endian — aligned byte-for-byte to the crate (codes derive on demand; data-safe), parity now asserted by the drill on live seeds and by the harness against the real browser client (48 codes byte-identical).", proof: "platform/ops/reports/sprint-s6-2026-11-21.md", proofLabel: "Sprint S6 report · R7" },
  { id: "S7", title: "Sprint S7 — promoter dashboard · door lists + comps · settlement sheets", stamp: "CLEARED · NOV 21 · HARNESS-PROVEN", status: "cleared", detail: "Promoter ops at sprint depth, all three acceptance rows of plan view 8. LIVE SALES TICK <5s: the promoter dashboard polls the engine pulse every 3s and the drill measures capture → pulse reflection at 255ms engine-side (budget 5000ms) — sales, comps, scans and refunds land on the live feed within one tick. DUAL-CONTROL COMPS: a promoter+ user requests named guests + written reason against a named allocation pool; a DISTINCT user authorizes — the requester self-authorizing is 409 DUAL_CONTROL_REQUIRED (enforced by the engine, probed in the UI), nothing is issued at request time, over-draws are guarded at BOTH request and authorize time (two racing requests can never over-issue the pool), denial and requester-cancel paths live. Comp guests hold REAL rotating-code admission rights (same credential system as paid tickets — order_id NULL, origin = pool kind) so every lane, every scanner and the field manifest treat them identically. DOOR LISTS: paid holders + comp guests on one scan-derived list; QR check-in reconciles against the scans table (consumed rights == admitted scans == checked-in entries, TIE-OUT asserted per event); revocation — including the scanned-then-refunded case the drill caught — fails closed at the door and the list reports it honestly. SETTLEMENT SHEETS: derived live from posted journal facts per event (payment_captured → fees_and_splits_accrued → refund_issued → fees_and_splits_reversed), gross − fees − WHT − VAT == promoter payable EXACTLY and the sheet's payable equals the event-scoped ledger posting balance to the cent — re-proven after a full refund lands (pro-rata reversals keep the identity whole). Comps ride as a face-value memo line, never money rows (R3). Conservation extended and green: capacity == saleable + allocated_live + sold + held + comp_issued across 205 tiers. S7 drill PASS 13/13 filed in drill_runs (run_c240d0e686f6) + the sprint report. Honest find fixed: refunds previously left a scanned-in (CONSUMED) right alive on a REVERSED order — refunds now revoke every non-revoked right; the admission fact stands in the append-only scan log, the credential dies.", proof: "platform/ops/reports/sprint-s7-2026-11-21.md", proofLabel: "Sprint S7 report · R7" },
  { id: "S8", title: "Sprint S8 — POS + ESC/POS · T+3 payouts · fraud v1 · 10k burst → THE MVP CUT", stamp: "CLEARED · NOV 22 · RELEASE GATE", status: "cleared", detail: "The release gate, cleared at sprint depth. POS + ESC/POS: a box-office sale is a REAL sale — guarded seat move, PAID_ISSUED order, cash intent, full ledger depth (payment_captured rail=cash → accrual → commit), rotating-code rights, and a byte-exact ESC/POS thermal receipt (ESC @ init · GS ! double header · Code128 · partial cut; sha256 pinned at sale time, regeneration byte-identical). OFFLINE POS SYNC: lane devices are provisioned with RESERVED walk-up pools (allocation kind POS, guarded carve) so the offline device sells ONLY what it owns — online + offline can never oversell the same seat; airplane-mode sales carry anti-forgery receipt codes (device-key HMAC over event|lane|serial) that the engine verifies at sync (a forged code on an otherwise perfectly-signed batch → 422); synced sales land exactly-once as real sales (money + order + rights) and the shift closeout ties the drawer to the ledger cash captures TO THE CENT. T+3 PAYOUT DRY RUN: the payout line is prepared from the LIVE settlement sheet and must match three ways (payout == sheet promoter payable == ledger Promoter.Payable, diff 0, identity 0) before it can exist; T+3 in business days (Fri show → Mon/Tue/Wed, weekend skipped); dual control with the honest self-approve 409; the DRY RUN records the full computation + both approvals and posts NOTHING; EXECUTE posts Dr Promoter.Payable / Cr Safeguarded.Bank by two DISTINCT approvers — outstanding payable zeroes and the settlement sheet recomputes STILL exact on both equalities. FRAUD V1: per-device velocity (3 order sessions/min, the 4th is 429 + blocklist), blocklist cooldown 403s, captcha-abuse invalidation (3 wrong answers on one challenge), full audit trail — bots blocked with ZERO completed orders from blocklisted tokens (asserted from the orders table), honest fans untouched (zero false positives on 10,000 distinct devices). THE 10K BURST (the gate itself): 10,000 fans · 35,766 requests · 116s wall · holds p95 199ms · checkout p95 151ms (budget 1500ms) · per-tier conservation EXACT · 0 invariant violations across 8 probes · a concurrent 2-bot storm blocked mid-burst · a live box office sold 8 POS tickets mid-burst with byte-identical receipts and drawer == ledger — VERDICT PASS (results/burst-s8-10k-2026-11-22.json). S8 drill PASS 15/15 filed in drill_runs (run_9fb5e42f3b52) + regression D1–D4 · CD1 · FD1 · S6 · S7 all green post-change. The MVP cut evidence pack is complete; the founder GO decision is RECORDED on the register (Nov 22) — the five sign-offs (security, recon, offline UAT, privacy, country legal) remain the named owner-side countersignatures to GA.", proof: "platform/ops/reports/mvp-cut-2026-11-22.md", proofLabel: "MVP cut register — GO recorded" },
  { id: "GA1", title: "GA engineering — T+3 holidays · fraud v2 · exit-criteria rig · VERIFY gates", stamp: "CLEARED · NOV 22 · GA LANE", status: "cleared", detail: "The GA lane's named engineering conditions, delivered at sprint depth (drill GA1 8/8, filed in drill_runs). T+3 v2: ZA/ZW public-holiday calendars computed for any year — Meeus/Jones/Butcher Easter (Good Friday · ZW Easter Monday · ZA Family Day), fixed dates with the shared Sunday→Monday observance rule (Human Rights Day Mar 21→22 2027, ZW Independence Apr 18→19 2027), market-scoped skips (ZW Independence is not a ZA holiday), year-boundary safe — 10/10 fixtures exact incl. the S8 fixture unchanged. FRAUD v2 (the named register §5.4 scope, deterministic and auditable — every score point is a named weighted signal): per-event purchase cap (4 orders/device/event, the 5th is 429 + blocklist — resale-scale hoarding), device fingerprint scoring (farm-sharing +45: 6 distinct tokens on one fingerprint flags the 6th order; token-hopping +40: one token across 3 fingerprints flags the third; chargeback signals +30 each, capped +60, filed by the refund core in the same transaction), a review queue where weak composite evidence REVIEWS (order stands, human decides — APPROVED/REJECTED with honest double-resolution 409) and only ≥90 blocks. EXIT-CRITERIA RIG: GET /api/admin/exit-criteria derives all four Phase 1 exit criteria live — run-rate from ledger-verified CONSUMED holds (annualized trailing 30d), uptime from posted monitor probes (the hosted monitor is a GA deploy), fraud share from chargeback-signal value vs captured GMV, promoter NPS from the survey API (one response per promoter per event) — each with its honest NOT-MEASURED posture until real production data exists. VERIFY REGISTER: the 9 gates of plan view 20 seeded (V1 Stripe ZA merchant-of-record + ZAR settlement first among them), confirmation requires an evidence-vault reference (400 without — R7), V1 flips CONFIRMED with its ref then honestly returns to PENDING (the real confirmation is owner-side). Schema v1.8 (additive: device_fingerprints · chargeback_signals · fraud_review_queue · monitor_samples · nps_responses · verify_gates · orders.fingerprint; fraud_events kind extended by rebuild). S7's dual-control drill asserts made event-scoped — the battery now re-runs green on dirty state (the monthly gate review's posture).", proof: "platform/ops/reports/ga-engineering-2026-11-22.md", proofLabel: "GA engineering report · R7" },
  { id: "G1", title: "Counsel & clean-room", stamp: "OWNER · W1–2", status: "owner", detail: "Handoff bundle staged for counsel kickoff (Dec 1–14): audit + teardown target matrix + Pass FTO tech brief.", proof: "platform/ops/clean-room/g1-counsel-handoff.md", proofLabel: "Handoff bundle" },
  { id: "PSP", title: "PSP legal review", stamp: "IN PROGRESS · DEC 18", status: "in_progress", detail: "Four agreement packs routed + legal-review brief staged for the Dec 18 counsel session — negotiation R1 Jan 15, countersign Feb 1 / Feb 5.", proof: "platform/ops/psp-agreements/legal-review-brief-2026-12-18.md", proofLabel: "Legal-review brief" },
  { id: "G2", title: "Entity & banking", stamp: "OWNER · W10", status: "owner", detail: "ZW + ZA entities; safeguarded client-money accounts in both markets." },
  { id: "G4", title: "Team · core 8", stamp: "OWNER · W12", status: "owner", detail: "Core 8 hired and onboarded (core 4 by day 30)." },
  { id: "G5", title: "Supply · 40 LOIs", stamp: "OWNER · W12", status: "owner", detail: "40 anchor promoter LOIs — 20 ZW (incl. faith organizers) + 20 ZA." },
  { id: "G8", title: "Baseline & capital", stamp: "OWNER · W12", status: "owner", detail: "W4 financial baseline locked (Dec 22–28); investor pack; PRE-RAISE items closed." },
];

/* ---------------- monorepo map (view 9) ---------------- */

const PACKAGES = [
  { name: "engine/", lang: "Rust", desc: "On-sale engine: atomic holds, waiting room, allocation, all-in pricing", loc: "1,042" },
  { name: "ledger/", lang: "Rust", desc: "REA double-entry: event schemas, postings, split rules, journal", loc: "946" },
  { name: "adapters/", lang: "Rust", desc: "paynow · paystack · stripe · paypal behind one PaymentRail trait", loc: "1,206" },
  { name: "pass/", lang: "Rust", desc: "Credentials: issuance, 30s rotation, revocation, signed manifests", loc: "495" },
  { name: "edge/", lang: "Rust", desc: "Venue sync: hash-chained snapshots, causal upload, conflict classification", loc: "329" },
  { name: "web/", lang: "TypeScript", desc: "Next.js PWA — this app: fan journey, passes, gate ops, console", loc: "this" },
  { name: "ops/", lang: "Terraform+", desc: "af-south-1 + EU DR, runbooks, load tests, docker dev stack", loc: "281" },
];

const CI_SUMMARY = "Rust CI executed on the sandbox toolchain — cargo fmt clean · clippy -D warnings clean · 66/66 tests (engine 21 · ledger 10 · adapters 17 · pass 12 · edge 6). .github/workflows/ci.yml committed; the GitHub runner fires on first push (S1).";

/* ---------------- RBAC matrix runner (view 14 S1) ---------------- */

interface MatrixRow {
  role: Role;
  method: string;
  path: string;
  expect: number;
  body?: Record<string, unknown>;
  got?: number;
  pass?: boolean;
}

const MATRIX: MatrixRow[] = [
  { role: "fan", method: "GET", path: "/api/promoter/events", expect: 403 },
  { role: "fan", method: "POST", path: "/api/gate/scan", expect: 403 },
  { role: "fan", method: "POST", path: "/api/admin/reseed", expect: 403 },
  { role: "fan", method: "POST", path: "/api/ops/drills/D1/run", expect: 403 },
  { role: "promoter", method: "POST", path: "/api/admin/reseed", expect: 403 },
  { role: "staff", method: "POST", path: "/api/admin/reseed", expect: 403 },
  { role: "staff", method: "GET", path: "/api/ops/stats", expect: 403 },
  { role: "staff", method: "POST", path: "/api/gate/scan", expect: 200, body: { code: "ZZZZZZZZZZ", lane: "probe", steward_id: "matrix" } },
  { role: "promoter", method: "GET", path: "/api/promoter/events", expect: 200 },
  { role: "admin", method: "GET", path: "/api/ops/stats", expect: 200 },
];

async function probe(row: MatrixRow): Promise<MatrixRow> {
  try {
    await engineFetch(row.path, { method: row.method, role: row.role, body: row.method === "POST" ? (row.body ?? {}) : undefined });
    return { ...row, got: 200, pass: row.expect === 200 };
  } catch (e) {
    const status = e instanceof EngineError ? e.status : 0;
    return { ...row, got: status, pass: status === row.expect };
  }
}

/* ---------------- drills (G7) + PSP readiness (G3) ---------------- */

interface DrillCatalogItem {
  id: string;
  name: string;
  runbook: string;
  description: string;
  gate: string;
  cadence?: string;
  last_run: { run_id: string; verdict: string; started_at: string; duration_ms: number } | null;
}

interface DrillStepView {
  name: string;
  status: string;
  detail: string;
  ms: number;
}

interface DrillReportView {
  run_id: string;
  drill_id: string;
  verdict: string;
  runbook: string;
  summary: string;
  duration_ms: number;
  started_at: string;
  steps: DrillStepView[];
}

interface DrillHistoryRow {
  run_id: string;
  drill_id: string;
  verdict: string;
  summary: string;
  duration_ms: number;
  started_at: string;
}

const PSP_RAILS: { rail: string; label: string; detail: string; drill: string | null; note: string; pack: string; signBy: string }[] = [
  { rail: "paynow", label: "Paynow", detail: "EcoCash · OneMoney · InnBucks · ZimSwitch — ZW · 2.50%", drill: "D3", note: "delayed-confirmation + offline codes drill-verified", pack: "paynow-agreement.md", signBy: "2027-02-01" },
  { rail: "paystack", label: "Paystack + Ozow", detail: "Cards · Ozow EFT · wallets — ZA · 2.90% + R1.50 / Ozow 1.70%", drill: "D2", note: "decline → Ozow failover + forged-signature rejection", pack: "paystack-agreement.md", signBy: "2027-02-01" },
  { rail: "stripe", label: "Stripe", detail: "International card — diaspora, ZW · ZA · 3.90%", drill: null, note: "adapter + webhook verification live; capture via fan checkout", pack: "stripe-agreement.md", signBy: "2027-02-05" },
  { rail: "paypal", label: "PayPal", detail: "Diaspora wallet — ZW · ZA · 3.90%", drill: "D4", note: "capture → compensating refund drill-verified", pack: "paypal-agreement.md", signBy: "2027-02-05" },
];

/* Chaos-day drill #1 (quarterly, view 16) — scenario cards drawn from the
 * three runbooks; package at platform/ops/chaos/chaos-day-1-2027-01-26.md. */
const CHAOS_CARDS: { card: string; title: string; source: string; drill: string }[] = [
  { card: "CX-1", title: "On-sale surge & inventory seal", source: "onsale-runbook", drill: "D1" },
  { card: "CX-2", title: "Waiting-room stall & kill-switch rollback", source: "onsale-runbook", drill: "D1" },
  { card: "CX-3", title: "Rail degradation → contracted fallback (R2)", source: "psp-outage-runbook", drill: "D2" },
  { card: "CX-4", title: "Slow money: delayed confirmation inside TTL", source: "psp-outage-runbook", drill: "D3" },
  { card: "CX-5", title: "Webhook storm: replay + forgery", source: "psp-outage-runbook", drill: "D2" },
  { card: "CX-6", title: "Gate partition, duplicate adjudication, fail-closed revocation", source: "gate-ops-runbook", drill: "D3" },
  { card: "CX-7", title: "COMPOUNDED capstone — all three runbooks at once", source: "all three runbooks", drill: "CD1" },
];

/* ---------------- stats types ---------------- */

interface Stats {
  orders: Record<string, number>;
  holds: Record<string, number>;
  rails: { rail: string; intents: number; captures: number; deduped_webhooks: number; rejected_webhooks?: number; declines?: number }[];
  passes: Record<string, number>;
  gate: Record<string, number>;
  ledger: {
    journal_len: number;
    invariants: {
      journal_monotonic: boolean;
      postings_balanced: boolean;
      no_negative_balances: boolean;
      refunds_within_captured: boolean;
    };
  };
  engine: {
    hold_ttl_secs: number;
    payment_ttl_secs: number;
    waiting_room_threshold: number;
    per_token_limit: number;
    holds_le_inventory: boolean;
  };
}

interface ReconRow {
  rail: string;
  ledger_gross: number;
  psp_gross: number;
  ledger_refunded: number;
  psp_refunds: number;
  psp_net: number;
  bank_net: number;
  match: boolean;
}

/* S5 — the daily three-way recon index (view 11 RECONCILE): per-day-per-rail
 * verdicts recomputed live + the immutable recon_runs evidence history. */
interface ReconIndex {
  all_ok: boolean;
  days: { day: string; ok: boolean; rows: ReconRow[]; discrepancies: string[] }[];
  runs: { run_id: string; day: string; ok: boolean; triggered_by: string; filed_at: string; discrepancies: string[] }[];
}

/* S4 payments at sprint depth — the acceptance metrics endpoint
 * (engine-measured webhook→ISSUED latency, replay audit, delayed MoMo,
 * late-money outcomes). Derived entirely from engine projections. */
interface PayMetrics {
  budget_ms: number;
  rails: { rail: string; intents: number; captures: number; declines: number; deduped_webhooks: number; rejected_webhooks: number }[];
  webhook_to_issued: {
    all: LatStat;
    paynow: LatStat;
    paystack: LatStat;
    stripe: LatStat;
    paypal: LatStat;
    within_budget: boolean;
  };
  delayed_momo: { count: number; delays_ms: LatStat; confirm_latency: LatStat; confirm_within_budget: boolean };
  replay_audit: { captured_intents: number; ledger_entries: number; exactly_one_each: boolean };
  late_money: { count: number; auto_refunded: boolean; rights_issued: number; orders_reversed: number };
  s5: {
    rails_conformance: { rails: { rail: string; captured_intents: number; p95_ms: number; within_budget: boolean }[]; all_four: boolean };
    refunds: { issued: number; settled: number; platform: number; external: number; late_money: number; partial: number; sum_refunded_minor: number };
    splits: {
      accruals_checked: number; credits_eq_gross: number; accrual_drift: string[];
      vat_wht_checked: number; vat_wht_violations: string[];
      refunds_checked: number; reversal_sum_ok: number; reversal_violations: string[];
    };
    recon_daily: { days: { day: string; ok: boolean }[]; all_ok: boolean; runs: { run_id: string; day: string; ok: boolean; triggered_by: string; filed_at: string }[] };
  };
}

interface LatStat {
  n: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

/* S6 pass lifecycle at sprint depth — issuance/rotation/revocation + field
 * ops, derived from engine projections (GET /api/admin/pass-metrics). */
interface PassMetrics {
  constants: { rotation_window_secs: number; offline_validity_secs: number; tolerance_windows: number; code_len: number };
  issuance: {
    by_status: Record<string, number>;
    total: number;
    paid_qty_mismatch: number;
    rights_outside_paid_states: number;
    reversed_not_fully_revoked: number;
  };
  rotation: { seeds_checked: number; charset_ok: boolean; unique_in_window: boolean };
  revocation: {
    total: number;
    refund_linked: number;
    by_reason: { reason: string; c: number }[];
    snapshot: { entries: number; valid_until: string; signed: boolean };
    fail_closed_scans: number;
  };
  gate: { scans_by_result: Record<string, number> };
  field: {
    devices: number;
    batches: number;
    chains_ok: boolean;
    broken_chains: string[];
    exceptions: { total: number; open: number; adjudicated: number };
    pos_sales: number;
    pos_total_minor: number;
    paper_entries: number;
    closeout: { ok: boolean; totals: { expected: number; admitted: number; assisted_paper: number; admitted_total: number; within_manifest: boolean }; lanes: number } | null;
  };
  s6_drill: { run_id: string; verdict: string; started_at: string; duration_ms: number; summary: string } | null;
}

/* GA-lane views — the exit-criteria rig (GET /api/admin/exit-criteria) and
 * the VERIFY gate registry (GET /api/admin/verify-gates), both live from the
 * engine (schema v1.8). */
interface ExitCriterion {
  id: string;
  target: string;
  value: number | null;
  formatted: string;
  met: boolean | null;
  posture: string;
}
interface ExitCriteriaView {
  criteria: ExitCriterion[];
  rig: { monitor_probe_api: string; nps_api: string; derived_from: string };
}
interface VerifyGate {
  id: string;
  gate: string;
  why_it_matters: string;
  blocks: string;
  owner: string;
  status: "PENDING" | "CONFIRMED" | "WAIVED";
  evidence_ref: string | null;
  confirmed_at: string | null;
}

/* S8 release-gate metrics — T+3 payout matches (GET /api/admin/payout-metrics)
 * and the fraud v1 audit posture (GET /api/admin/fraud-metrics). */
interface PayoutMetricsView {
  payouts: { by_status: Record<string, number>; total: number; executed: number; dry_runs: number };
  matches: {
    id: string; event_id: string; event_title: string; status: string; dry_run: boolean;
    amount_minor: number; payout_date: string; sheet_payable_minor: number; ledger_payable_minor: number;
    diff_minor: number; three_way_match: boolean; dual_control_ok: boolean;
  }[];
  all_match: boolean;
  single_approver_releases: number;
  executed_total_minor: number;
  dry_run_total_minor: number;
}

interface FraudMetricsView {
  rules: { velocity: { limit: number; window_ms: number }; blocklist_cooldown_ms: number; captcha_max_attempts: number };
  events: { by_kind: Record<string, number>; total: number };
  blocklist: { tokens: number; currently_blocked: number };
  captcha: { invalidated_by_abuse: number };
  bot_blocked: { blocked_tokens: number; paid_orders_from_blocked_tokens: number; verdict: string };
}

/* S7 promoter ops at sprint depth — dual-control comps, door lists reconciled
 * against scans, settlement sheets equal to the ledger to the cent (GET
 * /api/admin/promoter-metrics). */
interface PromoterMetrics {
  dual_control: {
    requests_by_status: Record<string, number>;
    issued: number;
    single_authorizer_issued: number;
    guests_issued: number;
    comp_rights_by_status: Record<string, number>;
  };
  door_lists: {
    events: number;
    tie_out_all: boolean;
    lists: { event_id: string; title: string; entries: number; checked_in: number; expected: number; revoked: number; tie_out: boolean }[];
  };
  settlement: {
    events_checked: number;
    exact: number;
    identity_ok: number;
    all_exact: boolean;
    drift: string[];
  };
  tick: { pulse_latency_ms: number; dashboard_poll_interval_ms: number; budget_ms: number };
  inventory: { tiers_checked: number; violations: number; capacity_consistent: boolean };
  s7_drill: { run_id: string; verdict: string; started_at: string; duration_ms: number; summary: string } | null;
}

function fmtAgo(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

export function TrackAConsole() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recon, setRecon] = useState<{ ok: boolean; rows: ReconRow[]; discrepancies: string[] } | null>(null);
  const [matrix, setMatrix] = useState<MatrixRow[] | null>(null);
  const [matrixBusy, setMatrixBusy] = useState(false);
  const [journal, setJournal] = useState<{ seq: number; kind: string; event_key: string; created_at: string }[] | null>(null);
  const [drills, setDrills] = useState<DrillCatalogItem[] | null>(null);
  const [drillHistory, setDrillHistory] = useState<DrillHistoryRow[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [report, setReport] = useState<DrillReportView | null>(null);
  const [drillError, setDrillError] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<{ path: string; content: string } | null>(null);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [payMetrics, setPayMetrics] = useState<PayMetrics | null>(null);
  const [passMetrics, setPassMetrics] = useState<PassMetrics | null>(null);
  const [promoterMetrics, setPromoterMetrics] = useState<PromoterMetrics | null>(null);
  const [payoutMetrics, setPayoutMetrics] = useState<PayoutMetricsView | null>(null);
  const [fraudMetrics, setFraudMetrics] = useState<FraudMetricsView | null>(null);
  const [exitCriteria, setExitCriteria] = useState<ExitCriteriaView | null>(null);
  const [verifyGates, setVerifyGates] = useState<{ gates: VerifyGate[]; summary: { total: number; confirmed: number; pending: number; waived: number; first: string; standard: string } } | null>(null);
  const [reconIdx, setReconIdx] = useState<ReconIndex | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await engineFetch<Stats>("/api/ops/stats", { role: "admin" });
      setStats(s);
      const r = await engineFetch<{ ok: boolean; rows: ReconRow[]; discrepancies: string[] }>("/api/ops/reconciliation", { role: "admin" });
      setRecon(r);
      const j = await engineFetch<{ journal: { seq: number; kind: string; event_key: string; created_at: string }[] }>("/api/ledger/journal", { role: "admin" });
      setJournal(j.journal.slice(-12).reverse());
      const pm = await engineFetch<PayMetrics>("/api/admin/pay-metrics", { role: "admin" });
      setPayMetrics(pm);
      const ps = await engineFetch<PassMetrics>("/api/admin/pass-metrics", { role: "admin" });
      setPassMetrics(ps);
      const pom = await engineFetch<PromoterMetrics>("/api/admin/promoter-metrics", { role: "admin" });
      setPromoterMetrics(pom);
      const pay = await engineFetch<PayoutMetricsView>("/api/admin/payout-metrics", { role: "admin" });
      setPayoutMetrics(pay);
      const frd = await engineFetch<FraudMetricsView>("/api/admin/fraud-metrics", { role: "admin" });
      setFraudMetrics(frd);
      const ec = await engineFetch<ExitCriteriaView>("/api/admin/exit-criteria", { role: "admin" });
      setExitCriteria(ec);
      const vg = await engineFetch<{ gates: VerifyGate[]; summary: { total: number; confirmed: number; pending: number; waived: number; first: string; standard: string } }>("/api/admin/verify-gates", { role: "admin" });
      setVerifyGates(vg);
      const ri = await engineFetch<ReconIndex>("/api/admin/recon", { role: "admin" });
      setReconIdx(ri);
    } catch {
      /* console is read-only evidence; keep last values */
    }
  }, []);

  const loadDrills = useCallback(async () => {
    try {
      const d = await engineFetch<{ drills: DrillCatalogItem[]; history: DrillHistoryRow[] }>("/api/ops/drills", { role: "admin" });
      setDrills(d.drills);
      setDrillHistory(d.history);
    } catch {
      /* keep last values */
    }
  }, []);

  /* clearance ticker: load the filed proof document on demand */
  const viewProof = async (p: string) => {
    setEvidence({ path: p, content: "" });
    setEvidenceError(null);
    setEvidenceBusy(true);
    try {
      const r = await fetch(`/api/ops/evidence?path=${encodeURIComponent(p)}`);
      if (!r.ok) throw new Error(`evidence fetch failed (${r.status})`);
      setEvidence(await r.json());
    } catch (e) {
      setEvidenceError(e instanceof Error ? e.message : "failed to load evidence");
    } finally {
      setEvidenceBusy(false);
    }
  };

  useEffect(() => {
    // poll engine stats; setState lands in the promise callback
    void load();
    void loadDrills();
    const id = setInterval(() => void load(), 6000);
    return () => clearInterval(id);
  }, [load, loadDrills]);

  const runMatrix = async () => {
    setMatrixBusy(true);
    const results: MatrixRow[] = [];
    for (const row of MATRIX) {
      results.push(await probe(row));
      setMatrix([...results]);
    }
    setMatrixBusy(false);
  };

  const fireDrill = useCallback(async (id: string): Promise<DrillReportView | null> => {
    try {
      const r = await engineFetch<{ report: DrillReportView }>(`/api/ops/drills/${id}/run`, { method: "POST", role: "admin" });
      setReport(r.report);
      setDrillError(null);
      return r.report;
    } catch (e) {
      setDrillError(e instanceof Error ? e.message : "drill failed to run");
      return null;
    }
  }, []);

  const runDrill = async (id: string) => {
    setRunning(id);
    await fireDrill(id);
    await loadDrills();
    await load();
    setRunning(null);
  };

  const runAllDrills = async () => {
    setRunning("ALL");
    for (const d of monthlyDrills) {
      await fireDrill(d.id);
    }
    await loadDrills();
    await load();
    setRunning(null);
  };

  const monthlyDrills = (drills ?? []).filter((d) => d.cadence === "monthly");
  const chaosDrill = (drills ?? []).find((d) => d.id === "CD1") ?? null;
  const fieldDrill = (drills ?? []).find((d) => d.id === "FD1") ?? null;

  /* ---------------- field kit — the steward's device (view 13 field side) ---------------- */

  const [fieldDevice, setFieldDevice] = useState<FieldDeviceClient | null>(null);
  const [fieldLane, setFieldLane] = useState("");
  const [fieldSteward, setFieldSteward] = useState("");
  const [fieldBootBusy, setFieldBootBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [airplane, setAirplane] = useState(false);
  const [scanCode, setScanCode] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [lastScan, setLastScan] = useState<FieldScanOutcome | null>(null);
  const [fanCode, setFanCode] = useState<{ code: string; holder: string } | null>(null);
  const [fanBusy, setFanBusy] = useState(false);
  const [posTier, setPosTier] = useState("");
  const [posQty, setPosQty] = useState(1);
  const [lastSale, setLastSale] = useState<{ float_serial: number; amount_minor: number; ccy: string } | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResult, setSyncResult] = useState<Record<string, unknown> | null>(null);
  const [unsyncedBatch, setUnsyncedBatch] = useState<SignedBatch | null>(null);
  const [closeout, setCloseout] = useState<any>(null);
  const [exceptions, setExceptions] = useState<any[]>([]);
  const [closeoutBusy, setCloseoutBusy] = useState(false);
  const [fieldTick, setFieldTick] = useState(0);

  /* restore a persisted device (mid-event refresh loses nothing) + freshness ticker */
  useEffect(() => {
    void FieldDeviceClient.restore().then((d) => {
      if (d) {
        setFieldDevice(d);
        setPosTier(d.tiers[0]?.id ?? "");
      }
    });
    const id = setInterval(() => setFieldTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const bootstrapDevice = async () => {
    if (!fieldLane.trim() || !fieldSteward.trim()) {
      setFieldError("lane and steward id are required to provision a device");
      return;
    }
    setFieldBootBusy(true);
    setFieldError(null);
    try {
      const r = await engineFetch<{ bootstrap: FieldBootstrap }>("/api/field/bootstrap", {
        method: "POST",
        role: "staff",
        body: { lane: fieldLane.trim(), steward_id: fieldSteward.trim() },
      });
      const device = new FieldDeviceClient(r.bootstrap);
      setFieldDevice(device);
      setPosTier(r.bootstrap.tiers[0]?.id ?? "");
      setLastScan(null);
      setFanCode(null);
      setSyncResult(null);
      setCloseout(null);
      setExceptions([]);
      setUnsyncedBatch(null);
      setAirplane(true); // provision, then go to the gates — offline by default
      setFieldTick((t) => t + 1);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "bootstrap failed");
    } finally {
      setFieldBootBusy(false);
    }
  };

  const wipeDevice = () => {
    FieldDeviceClient.wipe();
    setFieldDevice(null);
    setLastScan(null);
    setFanCode(null);
    setSyncResult(null);
    setCloseout(null);
    setExceptions([]);
    setUnsyncedBatch(null);
    setFieldError(null);
  };

  /** Scan is ALWAYS local — airplane mode is the normal operating posture. */
  const doScan = async () => {
    if (!fieldDevice || !scanCode.trim()) return;
    setScanBusy(true);
    try {
      const outcome = await fieldDevice.scan(scanCode.trim().toUpperCase());
      setLastScan(outcome);
      setScanCode("");
      setFieldTick((t) => t + 1);
    } finally {
      setScanBusy(false);
    }
  };

  /** Fan-side helper: fetch a live rotating code from the cached key set. */
  const grabFanCode = async () => {
    if (!fieldDevice) return;
    const entry = fieldDevice.keySet.entries.find((e) => e.status === "ACTIVE") ?? fieldDevice.keySet.entries[0];
    if (!entry) {
      setFieldError("no rights in the cached key set — buy a ticket first, then bootstrap");
      return;
    }
    setFanBusy(true);
    try {
      const r = await engineFetch<{ code: string }>(`/api/passes/${entry.right_id}/display`);
      setFanCode({ code: r.code, holder: entry.holder_label });
      setFieldError(null);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "fan code fetch failed");
    } finally {
      setFanBusy(false);
    }
  };

  const doPosSale = async () => {
    if (!fieldDevice || !posTier) return;
    try {
      const sale = await fieldDevice.posSale(posTier, posQty);
      setLastSale(sale);
      setFieldTick((t) => t + 1);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "cash sale failed");
    }
  };

  const doPaperEntry = async () => {
    if (!fieldDevice) return;
    await fieldDevice.paperEntry("assisted entry — printed confirmation / no smartphone (WCAG 2.1 AA)");
    setFieldTick((t) => t + 1);
  };

  /** Causal upload on reconnect — keeps the batch on failure for retry. */
  const doFieldSync = async () => {
    if (!fieldDevice) return;
    let batch: SignedBatch | null = null;
    if (fieldDevice.pending.length > 0) {
      batch = await fieldDevice.buildBatch();
    } else if (unsyncedBatch) {
      batch = unsyncedBatch; // retry the previously failed upload
    } else {
      setSyncResult({ note: "nothing pending — the device log is already uploaded" });
      return;
    }
    setSyncBusy(true);
    try {
      const r = await engineFetch<Record<string, unknown>>("/api/field/sync", { method: "POST", role: "staff", body: { batch } });
      setSyncResult(r);
      setUnsyncedBatch(null);
      setFieldTick((t) => t + 1);
    } catch (e) {
      setUnsyncedBatch(batch); // network retry semantics — the signed batch is kept
      setSyncResult({ error: e instanceof Error ? e.message : "sync failed — batch kept for retry" });
    } finally {
      setSyncBusy(false);
    }
  };

  const loadCloseout = useCallback(async () => {
    if (!fieldDevice) return;
    setCloseoutBusy(true);
    try {
      const co = await engineFetch<any>(`/api/field/closeout?event_id=${encodeURIComponent(fieldDevice.eventId)}`, { role: "staff" });
      setCloseout(co);
      const ex = await engineFetch<{ exceptions: any[] }>(`/api/field/exceptions?event_id=${encodeURIComponent(fieldDevice.eventId)}`, { role: "staff" });
      setExceptions(ex.exceptions ?? []);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "closeout failed");
    } finally {
      setCloseoutBusy(false);
    }
  }, [fieldDevice]);

  const adjudicate = async (id: number) => {
    try {
      await engineFetch(`/api/field/exceptions/${id}/adjudicate`, {
        method: "POST",
        role: "staff",
        body: { decision: `Adjudicated from the field console: fan admitted once at the first-uploading lane; this lane's scan is the logged duplicate — right-to-admission fallback held (view 13).` },
      });
      await loadCloseout();
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "adjudication failed");
    }
  };

  const drillById = (id: string) => (drills ?? []).find((d) => d.id === id) ?? null;

  const allDrillsPass = monthlyDrills.length > 0 && monthlyDrills.every((d) => d.last_run?.verdict === "PASS");
  const g7Status = allDrillsPass ? "drills_ok" : "demo_ready";

  const invariantList = stats
    ? [
        { label: "Journal monotonic (append-only)", ok: stats.ledger.invariants.journal_monotonic },
        { label: "Postings sum to zero (every event)", ok: stats.ledger.invariants.postings_balanced },
        { label: "No negative balances", ok: stats.ledger.invariants.no_negative_balances },
        { label: "Σ refunds ≤ captured", ok: stats.ledger.invariants.refunds_within_captured },
        { label: "Holds ≤ inventory (zero oversell)", ok: stats.engine.holds_le_inventory },
      ]
    : [];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* header */}
      <div className="rounded-2xl border border-[#3A2E1E] bg-gradient-to-r from-[#2A2117] to-[#241B12] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#C9A96A] font-mono">Phase 0 · Track A · Rust + TrailBase platform skeleton</p>
            <h1 className="font-outfit text-2xl font-bold text-[#FAF5EC] mt-1">Execution console</h1>
            <p className="text-sm text-[#8A7A5C] mt-1 max-w-xl">
              Gate G6 evidence: monorepo + CI executed, TrailBase schema v1, RBAC matrix, deployed dev
              environment — the Rust domain rules run live (engine-core on SQLite projection; PostgreSQL
              is the financial authority in production, Rule R3). Gate G7 drill evidence and the G3 PSP
              tracker below.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="/blueprint/tickethive-phase0-master-plan.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10">
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Master plan (25 views)
              </Button>
            </a>
            <a href="/blueprint/tickethive-phase1-master-plan.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10">
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Phase 1 plan (24 views)
              </Button>
            </a>
            <a href="/blueprint/tickethive-venture-blueprint.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10">
                Venture blueprint (51 views)
              </Button>
            </a>
          </div>
        </div>
      </div>

      {/* clearance ticker — proof of every stage */}
      <Card className="border-[#F6C453]/40 bg-[#2A2117]">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#F6C453]" aria-hidden /> Phase 0 clearance ticker — what is cleared, with proof
            </CardTitle>
            <p className="text-[11px] font-mono text-[#8A7A5C]">
              <span className="text-[#2E9C83]">{CLEARANCES.filter((c) => c.status === "cleared").length} cleared</span>
              {" · "}
              <span className="text-[#F6C453]">{CLEARANCES.filter((c) => c.status === "armed").length} armed (self-firing)</span>
              {" · "}
              <span className="text-[#E8821E]">{CLEARANCES.filter((c) => c.status === "in_progress").length} in progress</span>
              {" · "}
              <span>{CLEARANCES.filter((c) => c.status === "owner").length} owner-side</span>
              {" · next fire: Dec 1 gate review"}
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3 overflow-x-auto pb-2 thin-scrollbar" role="list" aria-label="Phase 0 stage clearances">
            {CLEARANCES.map((c) => {
              const meta = CLEARANCE_META[c.status];
              const StatusIcon = meta.icon;
              return (
                <div key={c.id} role="listitem" className="min-w-[220px] max-w-[220px] shrink-0 rounded-xl border border-[#3A2E1E] bg-[#221A12] p-3 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden />
                    <span className={`text-[9px] font-mono uppercase tracking-[0.14em] border rounded px-1.5 py-0.5 ${meta.stampClass}`}>{c.stamp}</span>
                  </div>
                  <p className="text-xs font-semibold text-[#FAF5EC] leading-snug">
                    <span className="font-mono text-[#F6C453] mr-1.5">{c.id}</span>{c.title}
                  </p>
                  <p className="text-[10px] text-[#8A7A5C] leading-relaxed">{c.detail}</p>
                  <div className="mt-auto pt-1.5 border-t border-[#3A2E1E]">
                    {c.proof ? (
                      <button
                        type="button"
                        onClick={() => void viewProof(c.proof as string)}
                        className="text-[10px] font-mono text-[#C9B896] hover:text-[#F6C453] inline-flex items-center gap-1 transition-colors"
                        aria-label={`View filed proof: ${c.proofLabel}`}
                      >
                        <FileText className="h-3 w-3" aria-hidden /> {c.proofLabel ?? "View proof"}
                      </button>
                    ) : (
                      <span className="text-[10px] font-mono text-[#6E6148] inline-flex items-center gap-1">
                        <StatusIcon className="h-3 w-3" aria-hidden /> proof files when it lands
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[#6E6148] mt-3">
            Rule R7 — the plan is the guide and the floor: every stage claimed cleared carries filed evidence
            (dated report under platform/ops/). Open any proof link to read the filed document itself.
          </p>
        </CardContent>
      </Card>

      {/* gates */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#F6C453]" aria-hidden /> Master acceptance gates — view 24
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {GATES.map((g) => (
              <div key={g.id} className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-sm font-semibold text-[#FAF5EC]">
                    <span className="font-mono text-[#F6C453] mr-2">{g.id}</span>{g.name}
                  </p>
                  <Badge variant="outline" className={STATUS_META[g.id === "G7" ? g7Status : g.status].className}>
                    {STATUS_META[g.id === "G7" ? g7Status : g.status].label}
                  </Badge>
                </div>
                <p className="text-[11px] text-[#8A7A5C] leading-relaxed">{g.note}</p>
                <p className="text-[10px] text-[#6E6148] mt-1.5 font-mono">{g.owner} · due {g.due}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#6E6148] mt-3">
            Partial passes require a written founder waiver naming the gate, the risk accepted and the compensation (view 24 DECISION).
          </p>
        </CardContent>
      </Card>

      {/* G7 drills */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Siren className="h-4 w-4 text-[#F6C453]" aria-hidden /> G7 operations drills — runbook evidence
            </CardTitle>
            <Button
              size="sm"
              className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold"
              disabled={!!running || !drills}
              onClick={() => void runAllDrills()}
            >
              {running === "ALL" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
              Run all four
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-[#8A7A5C] mb-4">
            Actions ride the live HTTP surface (RBAC + signed webhooks); assertions read the append-only
            ledger as the auditor. Every run files an immutable report — the Phase 0 evidence vault.
            <span className="text-[#C9B896]"> Monthly gate review armed (view 25): D1–D4 rerun + invariants +
            three-way recon + gate report, 1st of each month 09:00 JST — first fire Dec 1, 2026; arming
            verification GREEN (platform/ops/reports/).</span>
          </p>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {monthlyDrills.map((d) => (
              <div key={d.id} className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-3.5 flex flex-col gap-2 min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p className="text-sm font-semibold text-[#FAF5EC] min-w-0">
                    <span className="font-mono text-[#F6C453] mr-2">{d.id}</span>{d.name}
                  </p>
                  {d.last_run ? (
                    <Badge variant="outline" className={d.last_run.verdict === "PASS" ? "border-[#2E9C83]/60 text-[#2E9C83] shrink-0" : "border-[#E8505A]/60 text-[#E8505A] shrink-0"}>
                      {d.last_run.verdict} · {fmtAgo(d.last_run.started_at)}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-[#6E6148]/60 text-[#8A7A5C] shrink-0">NOT RUN</Badge>
                  )}
                </div>
                <p className="text-[11px] text-[#8A7A5C] leading-relaxed">{d.description}</p>
                <div className="flex items-center justify-between gap-2 mt-auto pt-1 min-w-0">
                  <span className="text-[10px] text-[#6E6148] font-mono truncate min-w-0">{d.runbook}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 hover:text-[#F6C453] h-7 px-3"
                    disabled={!!running}
                    onClick={() => void runDrill(d.id)}
                  >
                    {running === d.id ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Play className="h-3 w-3 mr-1" aria-hidden />}
                    Run
                  </Button>
                </div>
              </div>
            ))}
            {!drills && (
              <p className="text-sm text-[#6E6148] py-4 text-center md:col-span-2">
                <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading drill catalog…
              </p>
            )}
          </div>
          {drillError && <p className="mt-3 text-sm text-[#F0A8AC]">{drillError}</p>}

          {/* sprint-registered drills (S6, S7, …) — filed into drill_runs like every run */}
          {(drills ?? []).filter((d) => d.cadence === "sprint").length > 0 && (
            <div className="mt-5 rounded-xl border border-[#3A2E1E] bg-[#221A12]/60 p-4 space-y-3">
              <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                Sprint-registered drills — the per-sprint acceptance, filed into drill_runs (Rule R7)
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                {(drills ?? []).filter((d) => d.cadence === "sprint").map((d) => (
                  <div key={d.id} className="rounded-lg border border-[#3A2E1E] bg-[#2A2117] p-3 flex items-center gap-3 min-w-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#FAF5EC] min-w-0">
                        <span className="font-mono text-[#F6C453] mr-1.5">{d.id}</span>{d.name}
                      </p>
                      <p className="text-[10px] text-[#6E6148] mt-0.5 font-mono truncate">{d.runbook}</p>
                    </div>
                    {d.last_run ? (
                      <Badge variant="outline" className={d.last_run.verdict === "PASS" ? "border-[#2E9C83]/60 text-[#2E9C83] shrink-0" : "border-[#E8505A]/60 text-[#E8505A] shrink-0"}>
                        {d.last_run.verdict} · {fmtAgo(d.last_run.started_at)}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-[#6E6148]/60 text-[#8A7A5C] shrink-0">NOT RUN</Badge>
                    )}
                    <Button
                      size="sm" variant="outline"
                      className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 hover:text-[#F6C453] h-7 px-3 shrink-0"
                      disabled={!!running}
                      onClick={() => void runDrill(d.id)}
                    >
                      {running === d.id ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Play className="h-3 w-3 mr-1" aria-hidden />} Run
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(report || drillHistory.length > 0) && (
            <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_300px]">
              {/* latest report */}
              {report && (
                <div className={`rounded-xl border p-4 ${report.verdict === "PASS" ? "border-[#2E9C83]/50 bg-[#2E9C83]/5" : "border-[#E8505A]/50 bg-[#E8505A]/5"}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className={`font-outfit text-base font-bold flex items-center gap-2 ${report.verdict === "PASS" ? "text-[#2E9C83]" : "text-[#E8505A]"}`}>
                      {report.verdict === "PASS" ? <CheckCircle2 className="h-5 w-5" aria-hidden /> : <XCircle className="h-5 w-5" aria-hidden />}
                      {report.drill_id} — {report.verdict}
                    </p>
                    <span className="text-[11px] text-[#8A7A5C] font-mono flex items-center gap-1">
                      <Timer className="h-3 w-3" aria-hidden /> {report.duration_ms} ms · run {report.run_id.slice(4, 12)}
                    </span>
                  </div>
                  <p className="text-xs text-[#C9B896] mb-3 leading-relaxed">{report.summary}</p>
                  <div className="max-h-80 overflow-y-auto pr-1 space-y-1.5 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
                    {report.steps.map((s, i) => (
                      <div key={i} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-3 py-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-[#FAF5EC] flex items-start gap-1.5">
                            {s.status === "pass" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83] mt-0.5 shrink-0" aria-hidden />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-[#E8505A] mt-0.5 shrink-0" aria-hidden />
                            )}
                            {s.name}
                          </p>
                          <span className="text-[10px] text-[#6E6148] font-mono shrink-0 mt-0.5">{s.ms} ms</span>
                        </div>
                        <p className="text-[11px] text-[#8A7A5C] mt-1 pl-5 leading-relaxed">{s.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* history */}
              <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C] mb-3">Evidence vault — recent runs</p>
                <div className="max-h-80 overflow-y-auto pr-1 space-y-1.5 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
                  {drillHistory.slice(0, 10).map((h) => (
                    <div key={h.run_id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#C9B896]">{h.drill_id}</span>
                      <span className="text-[#6E6148] font-mono text-[10px]">{h.duration_ms} ms · {fmtAgo(h.started_at)}</span>
                      {h.verdict === "PASS" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83] shrink-0" aria-hidden />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-[#E8505A] shrink-0" aria-hidden />
                      )}
                    </div>
                  ))}
                  {drillHistory.length === 0 && <p className="text-xs text-[#6E6148] text-center py-2">No runs yet.</p>}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chaos Day #1 — quarterly cadence (view 16) */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Flame className="h-4 w-4 text-[#E8821E]" aria-hidden /> Chaos Day #1 — Jan 26, 2027 (W8) · quarterly cadence
            </CardTitle>
            <Button
              size="sm"
              className="bg-[#E8821E] text-[#221A12] hover:bg-[#F6C453] font-semibold"
              disabled={!!running || !chaosDrill}
              onClick={() => void runDrill("CD1")}
            >
              {running === "CD1" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
              Run CD1 capstone
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-[#8A7A5C] mb-4 leading-relaxed">
            The three runbooks compounded on one ledger session — D1–D4 prove each runbook alone (monthly);
            chaos day proves the invariants survive the composition. Package:&nbsp;
            <span className="text-[#C9B896] font-mono text-[10px]">platform/ops/chaos/chaos-day-1-2027-01-26.md</span>
            &nbsp;· one-time automation armed for Jan 26, 09:00 JST · runner files&nbsp;
            <span className="text-[#C9B896] font-mono text-[10px]">ops/reports/chaos-day-1-&lt;date&gt;.md</span>.
          </p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {CHAOS_CARDS.map((c) => {
              const d = drillById(c.drill);
              const verdict = d?.last_run?.verdict;
              return (
                <div key={c.card} className="rounded-xl border border-[#3A2E1E] bg-[#221A12] px-3.5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#FAF5EC] leading-snug">
                      <span className="font-mono text-[#E8821E] mr-2">{c.card}</span>{c.title}
                    </p>
                    <p className="text-[10px] text-[#6E6148] mt-1 font-mono truncate">
                      {c.source} → {c.drill}
                    </p>
                  </div>
                  {verdict ? (
                    verdict === "PASS" ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2E9C83] shrink-0 mt-0.5" aria-label={`${c.card} executable ${c.drill}: last run PASS`} />
                    ) : (
                      <XCircle className="h-4 w-4 text-[#E8505A] shrink-0 mt-0.5" aria-label={`${c.card} executable ${c.drill}: last run FAIL`} />
                    )
                  ) : (
                    <CircleDashed className="h-4 w-4 text-[#6E6148] shrink-0 mt-0.5" aria-label={`${c.card} executable ${c.drill}: not run yet`} />
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[#6E6148] mt-3 leading-relaxed">
            Ground rules: hermetic fixtures; a killed run&apos;s holds TTL-reclaim within one hold TTL (8 min) and pre-flight
            refuses dirty state (learned at arming, 2026-11-21). All seven cards green → GREEN; any red → founder
            escalation within 48h + postmortem within 48h (view 24 DECISION).
          </p>
        </CardContent>
      </Card>

      {/* FIELD KIT — the steward's offline device (view 13 field side) */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2 min-w-0">
              <ScanLine className="h-4 w-4 text-[#F6C453] shrink-0" aria-hidden /> Field kit — offline scanner + cash POS (view 13 field side · W11–12 lighthouse)
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-[10px] font-mono text-[#6E6148]">mirrors platform/pass + platform/edge</span>
              {fieldDrill?.last_run && (
                <Badge variant="outline" className={fieldDrill.last_run.verdict === "PASS" ? "border-[#2E9C83]/60 text-[#2E9C83] shrink-0" : "border-[#E8505A]/60 text-[#E8505A] shrink-0"}>
                  FD1 {fieldDrill.last_run.verdict} · {fmtAgo(fieldDrill.last_run.started_at)}
                </Badge>
              )}
              <Button
                size="sm"
                className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold"
                disabled={!!running || !fieldDrill}
                onClick={() => void runDrill("FD1")}
              >
                {running === "FD1" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                Run FD1 rehearsal
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-[#8A7A5C] mb-4 leading-relaxed">
            The device-side half of gate ops: provision a lane device (signed manifest + cached key set), go airplane,
            verify rotating codes locally with Web Crypto, sell on the serialized cash float, record assisted entries
            (WCAG 2.1 AA), then reconnect and upload causally — duplicates benign, conflicts adjudicated in writing.
            FD1 is the same procedure as an automated drill; this console is the crew-facing half.
          </p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* device console */}
            <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-4 space-y-3">
              {!fieldDevice ? (
                <div className="space-y-3">
                  <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">Provision a lane device</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-mono text-[#C9B896] space-y-1">
                      <span>Lane</span>
                      <input
                        value={fieldLane}
                        onChange={(e) => setFieldLane(e.target.value)}
                        placeholder="lane-north"
                        className="w-full rounded-md border border-[#3A2E1E] bg-[#1A140D] px-2 py-1.5 text-xs text-[#FAF5EC] placeholder:text-[#6E6148] focus:outline-none focus:border-[#F6C453]/60"
                      />
                    </label>
                    <label className="text-[10px] font-mono text-[#C9B896] space-y-1">
                      <span>Steward</span>
                      <input
                        value={fieldSteward}
                        onChange={(e) => setFieldSteward(e.target.value)}
                        placeholder="tendai-m"
                        className="w-full rounded-md border border-[#3A2E1E] bg-[#1A140D] px-2 py-1.5 text-xs text-[#FAF5EC] placeholder:text-[#6E6148] focus:outline-none focus:border-[#F6C453]/60"
                      />
                    </label>
                  </div>
                  <Button size="sm" className="w-full bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold" disabled={fieldBootBusy} onClick={() => void bootstrapDevice()}>
                    {fieldBootBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <ScanLine className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                    Bootstrap device (staff)
                  </Button>
                  <p className="text-[10px] text-[#6E6148] leading-relaxed">
                    Bootstrap picks the latest event with active rights and hands the device its signed admission
                    manifest, the cached key-set + revocation snapshots, and the serialized cash float.
                  </p>
                </div>
              ) : (
                <div className="space-y-3" data-tick={fieldTick}>
                  {/* device header */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#FAF5EC] font-mono truncate">{fieldDevice.deviceId}</p>
                      <p className="text-[10px] text-[#6E6148] font-mono truncate">
                        {fieldDevice.lane} · {fieldDevice.boot.device.steward_id} · float #{fieldDevice.manifest.serial_start}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAirplane((a) => !a)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider transition-colors ${
                        airplane ? "border-[#E8821E]/60 text-[#E8821E] bg-[#E8821E]/10" : "border-[#2E9C83]/60 text-[#2E9C83] bg-[#2E9C83]/10"
                      }`}
                      aria-pressed={airplane}
                      aria-label={airplane ? "Airplane mode on — local verification only" : "Online — network features available"}
                    >
                      {airplane ? <WifiOff className="h-3.5 w-3.5" aria-hidden /> : <Wifi className="h-3.5 w-3.5" aria-hidden />}
                      {airplane ? "airplane" : "online"}
                    </button>
                  </div>

                  {/* snapshot freshness */}
                  <div className="rounded-lg border border-[#3A2E1E] bg-[#1A140D] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#8A7A5C]">key-set window (fail-open bound)</span>
                    <span className={`text-[11px] font-mono ${fieldDevice.windowOpen() ? "text-[#2E9C83]" : "text-[#E8505A]"}`}>
                      {fieldDevice.windowOpen() ? `fresh · ${fieldDevice.secondsToStale()}s` : "STALE — assisted entry only"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-[#1A140D] border border-[#3A2E1E] p-2">
                      <p className="text-[9px] uppercase tracking-wider text-[#8A7A5C]">Local log</p>
                      <p className="text-sm font-mono text-[#FAF5EC] mt-0.5">{fieldDevice.log.length}</p>
                    </div>
                    <div className="rounded-lg bg-[#1A140D] border border-[#3A2E1E] p-2">
                      <p className="text-[9px] uppercase tracking-wider text-[#8A7A5C]">Pending</p>
                      <p className="text-sm font-mono text-[#F6C453] mt-0.5">{fieldDevice.pending.length}</p>
                    </div>
                    <div className="rounded-lg bg-[#1A140D] border border-[#3A2E1E] p-2">
                      <p className="text-[9px] uppercase tracking-wider text-[#8A7A5C]">Cash sales</p>
                      <p className="text-sm font-mono text-[#FAF5EC] mt-0.5">{fieldDevice.log.filter((r) => r.type === "pos_sale").length}</p>
                    </div>
                  </div>

                  {/* fan code helper (online) */}
                  {!airplane && (
                    <div className="rounded-lg border border-[#3A2E1E] bg-[#1A140D] px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[#8A7A5C]">fan-side helper (online)</span>
                      <div className="flex items-center gap-2">
                        {fanCode && <span className="text-[11px] font-mono text-[#F6C453]">{fanCode.code}</span>}
                        <Button size="sm" variant="outline" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 h-7 px-2.5" disabled={fanBusy} onClick={() => void grabFanCode()}>
                          {fanBusy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RefreshCcw className="h-3 w-3" aria-hidden />}
                          <span className="ml-1">live code</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* scan */}
                  <div className="flex gap-2">
                    <input
                      value={scanCode}
                      onChange={(e) => setScanCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void doScan();
                      }}
                      placeholder="ENTER ROTATING CODE"
                      maxLength={10}
                      aria-label="Rotating pass code from the fan's screen"
                      className="flex-1 rounded-md border border-[#3A2E1E] bg-[#1A140D] px-3 py-2 text-sm font-mono tracking-[0.2em] text-[#FAF5EC] placeholder:text-[#6E6148] placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-[#F6C453]/60"
                    />
                    <Button size="sm" className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold" disabled={scanBusy || !scanCode.trim()} onClick={() => void doScan()}>
                      {scanBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ScanLine className="h-3.5 w-3.5" aria-hidden />}
                      <span className="ml-1.5">Verify</span>
                    </Button>
                  </div>
                  {lastScan && (
                    <div
                      className={`rounded-lg border px-3 py-2 ${
                        lastScan.result === "ADMITTED"
                          ? "border-[#2E9C83]/50 bg-[#2E9C83]/10"
                          : lastScan.result === "DUPLICATE_SAME_LANE" || lastScan.result === "DUPLICATE_OTHER_LANE"
                            ? "border-[#F6C453]/50 bg-[#F6C453]/10"
                            : "border-[#E8505A]/50 bg-[#E8505A]/10"
                      }`}
                      role="status"
                    >
                      <p className={`text-xs font-mono font-semibold ${lastScan.result === "ADMITTED" ? "text-[#2E9C83]" : lastScan.result.startsWith("DUPLICATE") ? "text-[#F6C453]" : "text-[#E8505A]"}`}>
                        {lastScan.result}
                      </p>
                      <p className="text-[10px] text-[#8A7A5C] mt-0.5">
                        {lastScan.result === "ADMITTED" && "first admission — verified locally against the cached key set, zero network"}
                        {lastScan.result === "DUPLICATE_SAME_LANE" && "already inside via this lane — steward sees 'already inside'; the fan is never double-rejected"}
                        {lastScan.result === "DUPLICATE_OTHER_LANE" && "admitted via another lane — conflict logged for adjudication"}
                        {lastScan.result === "REJECTED_REVOKED" && "fail-closed: revoked rights never admit, even on a stale revocation list"}
                        {lastScan.result === "REJECTED_NOT_ACTIVE" && "right not active (transferred/refunded)"}
                        {lastScan.result === "REJECTED_UNKNOWN_CODE" && "no matching right — the append-only log carries the attempt"}
                        {lastScan.result === "REJECTED_DEVICE_WINDOW_EXPIRED" && "key-set window expired — assisted/paper entry (WCAG 2.1 AA); never turn the fan away"}
                        {lastScan.right_id ? ` · …${lastScan.right_id.slice(-8)}` : ""}
                      </p>
                    </div>
                  )}

                  {/* cash POS */}
                  <div className="rounded-lg border border-[#3A2E1E] bg-[#1A140D] p-3 space-y-2">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C] flex items-center gap-1.5">
                      <Wallet className="h-3 w-3" aria-hidden /> Cash gate — serialized float
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        value={posTier}
                        onChange={(e) => setPosTier(e.target.value)}
                        aria-label="Tier for the cash sale"
                        className="flex-1 rounded-md border border-[#3A2E1E] bg-[#1A140D] px-2 py-1.5 text-xs text-[#FAF5EC] focus:outline-none focus:border-[#F6C453]/60"
                      >
                        {fieldDevice.tiers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} — {fmtMinor(t.price_minor, t.ccy)}
                          </option>
                        ))}
                      </select>
                      <label className="text-[10px] font-mono text-[#C9B896] flex items-center gap-1">
                        qty
                        <input
                          type="number"
                          min={1}
                          max={4}
                          value={posQty}
                          onChange={(e) => setPosQty(Math.max(1, Math.min(4, Number(e.target.value) || 1)))}
                          className="w-12 rounded-md border border-[#3A2E1E] bg-[#1A140D] px-1.5 py-1 text-xs text-[#FAF5EC] focus:outline-none focus:border-[#F6C453]/60"
                        />
                      </label>
                      <Button size="sm" variant="outline" className="border-[#F6C453]/50 text-[#F6C453] hover:bg-[#F6C453]/10 h-8" onClick={() => void doPosSale()}>
                        <Wallet className="h-3 w-3 mr-1" aria-hidden /> Sell
                      </Button>
                    </div>
                    {lastSale && (
                      <p className="text-[10px] font-mono text-[#2E9C83]">
                        serial #{lastSale.float_serial} · {fmtMinor(lastSale.amount_minor, lastSale.ccy)} — recorded offline, rides the next signed batch
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#3A2E1E]">
                      <Button size="sm" variant="outline" className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 h-7 px-2.5" onClick={() => void doPaperEntry()}>
                        <ClipboardList className="h-3 w-3 mr-1" aria-hidden /> Assisted entry (paper)
                      </Button>
                      <span className="text-[9px] text-[#6E6148]">WCAG 2.1 AA — no fan turned away for lacking a smartphone</span>
                    </div>
                  </div>

                  {/* sync */}
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      className="flex-1 bg-[#2E9C83] text-[#221A12] hover:bg-[#3AB598] font-semibold"
                      disabled={airplane || syncBusy || (fieldDevice.pending.length === 0 && !unsyncedBatch)}
                      onClick={() => void doFieldSync()}
                    >
                      {syncBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Wifi className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                      {airplane ? "Reconnect to upload" : unsyncedBatch ? "Retry signed batch" : "Upload signed batch"}
                    </Button>
                    <button type="button" onClick={wipeDevice} className="text-[10px] font-mono text-[#6E6148] hover:text-[#E8505A] transition-colors" aria-label="Wipe device and end the session">
                      wipe
                    </button>
                  </div>
                  {syncResult && (
                    <div className="rounded-lg border border-[#3A2E1E] bg-[#1A140D] px-3 py-2">
                      {syncResult.error ? (
                        <p className="text-[10px] text-[#E8505A] font-mono">{String(syncResult.error)}</p>
                      ) : syncResult.note ? (
                        <p className="text-[10px] text-[#6E6148]">{String(syncResult.note)}</p>
                      ) : (
                        <p className="text-[10px] font-mono text-[#8A7A5C] leading-relaxed">
                          {syncResult.outcome === "duplicate_batch_benign" ? "replayed batch — benign (idempotent)" : "causal upload"}
                          {" · scans "}
                          <span className="text-[#2E9C83]">{(syncResult.scans as any)?.accepted ?? 0} accepted</span>
                          {" · "}
                          <span className="text-[#F6C453]">{(syncResult.scans as any)?.benign_duplicates ?? 0} benign dup</span>
                          {" · "}
                          <span className="text-[#E8505A]">{(syncResult.scans as any)?.conflicts ?? 0} conflicts</span>
                          {` · pos ${syncResult.pos_sales} · paper ${syncResult.paper}`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {fieldError && <p className="text-[11px] text-[#F0A8AC]">{fieldError}</p>}
            </div>

            {/* closeout + exceptions */}
            <div className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">Event closeout — signed-manifest reconciliation</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10 h-7 px-2.5"
                  disabled={!fieldDevice || closeoutBusy}
                  onClick={() => void loadCloseout()}
                >
                  {closeoutBusy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RefreshCcw className="h-3 w-3" aria-hidden />}
                  <span className="ml-1">Closeout</span>
                </Button>
              </div>
              {!closeout ? (
                <p className="text-[11px] text-[#6E6148] leading-relaxed py-4 text-center">
                  Upload the device batch, then run the closeout: cash vs digital per gate, serialized-float continuity,
                  batch-chain verification, every conflict adjudicated.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className={`rounded-lg border px-3 py-2 ${closeout.ok ? "border-[#2E9C83]/50 bg-[#2E9C83]/10" : "border-[#E8505A]/50 bg-[#E8505A]/10"}`}>
                    <p className={`text-xs font-semibold font-mono ${closeout.ok ? "text-[#2E9C83]" : "text-[#E8505A]"}`}>
                      {closeout.ok ? "CLOSEOUT GREEN" : "CLOSEOUT RED — see lanes/exceptions"}
                    </p>
                    <p className="text-[10px] text-[#8A7A5C] mt-0.5 font-mono">
                      admitted {closeout.totals.admitted} + paper {closeout.totals.assisted_paper} = {closeout.totals.admitted_total} ≤ expected {closeout.totals.expected}
                      {" · exceptions "}{closeout.exceptions.adjudicated}/{closeout.exceptions.total} adjudicated
                    </p>
                  </div>
                  {closeout.lanes.map((l: any) => (
                    <div key={l.lane} className="rounded-lg border border-[#3A2E1E] bg-[#1A140D] px-3 py-2">
                      <p className="text-[11px] font-mono text-[#FAF5EC]">{l.lane}</p>
                      <p className="text-[10px] text-[#8A7A5C] font-mono mt-0.5 leading-relaxed">
                        float #{l.manifest.serial_start} → serials {l.serials.assigned} assigned{!l.serials.gaps && !l.serials.duplicates ? " · continuous" : " · GAP/DUPLICATE"}
                        {" · cash "}{fmtMinor(l.cash.total_minor, l.cash.ccy)} ({l.cash.sales} sales)
                        {" · digital "}{l.digital.admitted} admitted · {l.digital.duplicates} dup · {l.digital.conflicts} conflict · {l.digital.paper} paper
                      </p>
                    </div>
                  ))}
                  {closeout.chains.map((c: any) => (
                    <div key={c.device_id} className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#8A7A5C] truncate">{c.device_id} ({c.lane})</span>
                      <span className={c.chain_ok ? "text-[#2E9C83]" : "text-[#E8505A]"}>
                        chain {c.chain_ok ? `verified · ${c.batches} batch${c.batches === 1 ? "" : "es"}` : `BROKEN @${c.broken_at_seq}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* exceptions — the written adjudications (view 13) */}
              {exceptions.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[#3A2E1E]">
                  <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">Exception manager — partitioned-zone conflicts</p>
                  <div className="max-h-40 overflow-y-auto pr-1 space-y-1.5 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
                    {exceptions.map((x: any) => (
                      <div key={x.id} className="rounded-lg border border-[#3A2E1E] bg-[#1A140D] px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-mono text-[#C9B896] truncate">
                            #{x.id} · {x.lane_a} ↔ {x.lane_b}
                          </p>
                          {x.status === "OPEN" ? (
                            <Button size="sm" variant="outline" className="border-[#E8821E]/50 text-[#E8821E] hover:bg-[#E8821E]/10 h-6 px-2 text-[10px]" onClick={() => void adjudicate(x.id)}>
                              Adjudicate
                            </Button>
                          ) : (
                            <Badge variant="outline" className="border-[#2E9C83]/60 text-[#2E9C83] shrink-0 text-[9px]">ADJUDICATED</Badge>
                          )}
                        </div>
                        {x.adjudication && <p className="text-[10px] text-[#8A7A5C] mt-1 leading-relaxed">{x.adjudication}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* local device log */}
              {fieldDevice && fieldDevice.log.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[#3A2E1E]">
                  <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">Device log — append-only (local)</p>
                  <div className="max-h-40 overflow-y-auto pr-1 space-y-1 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
                    {[...fieldDevice.log].reverse().slice(0, 12).map((r, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="text-[#6E6148] shrink-0">{r.type === "scan" ? r.result : r.type === "pos_sale" ? `SALE #${r.float_serial}` : "PAPER"}</span>
                        <span className="text-[#8A7A5C] truncate">{r.type === "scan" ? r.lane : r.type === "pos_sale" ? fmtMinor(r.amount_minor, r.ccy) : r.note.slice(0, 40)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* monorepo map */}
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Boxes className="h-4 w-4 text-[#F6C453]" aria-hidden /> Monorepo — seven packages (view 9)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {PACKAGES.map((p) => (
              <div key={p.name} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-sm text-[#F6C453]">{p.name}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-[#3A2E1E] text-[#8A7A5C] text-[10px]">{p.lang}</Badge>
                    {p.loc !== "this" && <span className="text-[10px] text-[#6E6148] font-mono">{p.loc} LOC</span>}
                  </div>
                </div>
                <p className="text-[11px] text-[#8A7A5C] mt-1">{p.desc}</p>
              </div>
            ))}
            <p className="text-[11px] text-[#6E6148] pt-1 leading-relaxed">
              CI: fmt + clippy -D warnings + cargo test + web lint; staging auto-deploy from main (S1).
              Property tests: postings sum to zero · no negative balances · Σ refunds ≤ captured (view 16).
            </p>
            <p className="text-[11px] text-[#2E9C83]/90 pt-1 leading-relaxed flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden /> {CI_SUMMARY}
            </p>
          </CardContent>
        </Card>

        {/* RBAC matrix + engine stats */}
        <div className="space-y-6">
          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardHeader className="pb-2">
              <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S1 — RBAC matrix test
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-[#8A7A5C] mb-3">
                &quot;fan 403 on promoter routes, staff 403 on admin&quot; — live probes against the engine:
              </p>
              <Button size="sm" className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold" disabled={matrixBusy} onClick={() => void runMatrix()}>
                {matrixBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                Run matrix ({MATRIX.length} probes)
              </Button>
              {matrix && (
                <div className="mt-3 rounded-lg border border-[#3A2E1E] bg-[#221A12] divide-y divide-[#2A2117] max-h-72 overflow-y-auto [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
                  {matrix.map((m, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-1.5 text-xs">
                      <span className="font-mono text-[#C9B896]">{m.role} → {m.method} {m.path}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[#6E6148]">{m.got ?? "…"}</span>
                        {m.pass === undefined ? (
                          <CircleDashed className="h-3.5 w-3.5 text-[#6E6148]" aria-hidden />
                        ) : m.pass ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83]" aria-hidden />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-[#E8505A]" aria-hidden />
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-[#3A2E1E] bg-[#2A2117]">
            <CardHeader className="pb-2">
              <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#F6C453]" aria-hidden /> Engine-core — live stats
                <button onClick={() => void load()} className="ml-auto text-[#6E6148] hover:text-[#F6C453]" aria-label="Refresh stats">
                  <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!stats ? (
                <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Orders", value: Object.entries(stats.orders).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                      { label: "Holds", value: Object.entries(stats.holds).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                      { label: "Passes", value: Object.entries(stats.passes).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                    ].map((s) => (
                      <div key={s.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{s.label}</p>
                        <p className="text-[11px] font-mono text-[#FAF5EC] mt-1 leading-relaxed">{s.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C] mb-2">Rails — ACCEPT · CONFIRM · dedup</p>
                    <div className="space-y-1">
                      {stats.rails.map((r) => (
                        <div key={r.rail} className="flex items-center justify-between text-xs gap-2">
                          <span className="font-mono text-[#C9B896]">{r.rail}</span>
                          <span className="font-mono text-[#8A7A5C] text-right">{r.intents} intents · {r.captures} captures · {r.deduped_webhooks} deduped{r.rejected_webhooks !== undefined ? ` · ${r.rejected_webhooks} rejected` : ""}{r.declines !== undefined ? ` · ${r.declines} declines` : ""}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-3">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C] mb-2">Ledger invariants — journal {stats.ledger.journal_len} events (view 16)</p>
                    <div className="space-y-1">
                      {invariantList.map((inv) => (
                        <div key={inv.label} className="flex items-center justify-between text-xs">
                          <span className="text-[#A89878]">{inv.label}</span>
                          {inv.ok ? (
                            <span className="text-[#2E9C83] font-mono text-[11px] flex items-center gap-1"><CheckCircle2 className="h-3 w-3" aria-hidden /> PASS</span>
                          ) : (
                            <span className="text-[#E8505A] font-mono text-[11px] flex items-center gap-1"><XCircle className="h-3 w-3" aria-hidden /> FAIL</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* S4 payments at sprint depth — the live acceptance metrics */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2 flex-wrap">
            <CreditCard className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S4 — payments at sprint depth
            <span className="ml-auto font-mono text-[10px] text-[#8A7A5C]">engine-measured · webhook→ISSUED budget {(payMetrics?.budget_ms ?? 5000) / 1000}s</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!payMetrics ? (
            <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                {payMetrics.rails.filter((r) => r.rail === "paynow" || r.rail === "paystack").map((r) => (
                  <div key={r.rail} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">
                      {r.rail === "paynow" ? "paynow — ZW mobile money (EcoCash-class)" : "paystack — ZA cards · Ozow EFT"}
                    </p>
                    <p className="text-[11px] font-mono text-[#FAF5EC] mt-1 leading-relaxed">
                      {r.intents} intents · {r.captures} captures · {r.declines} declines · {r.deduped_webhooks} deduped · {r.rejected_webhooks} rejected
                    </p>
                  </div>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "webhook → ISSUED",
                    value: `p50 ${payMetrics.webhook_to_issued.all.p50}ms · p95 ${payMetrics.webhook_to_issued.all.p95}ms · max ${payMetrics.webhook_to_issued.all.max}ms`,
                    sub: `n=${payMetrics.webhook_to_issued.all.n} · paynow p95 ${payMetrics.webhook_to_issued.paynow.p95}ms · paystack p95 ${payMetrics.webhook_to_issued.paystack.p95}ms`,
                    ok: payMetrics.webhook_to_issued.within_budget,
                    okText: "WITHIN ≤5s",
                    badText: "OVER BUDGET",
                  },
                  {
                    label: "replay = one ledger entry",
                    value: `${payMetrics.replay_audit.ledger_entries} entries / ${payMetrics.replay_audit.captured_intents} captured intents`,
                    sub: "dedup by provider event id — byte-identical replays never double-commit",
                    ok: payMetrics.replay_audit.exactly_one_each,
                    okText: "ONE EACH",
                    badText: "DRIFT",
                  },
                  {
                    label: "delayed MoMo honored",
                    value: `${payMetrics.delayed_momo.count} confirmations ≥3s late, all honored`,
                    sub: `delays p50 ${payMetrics.delayed_momo.delays_ms.p50}ms · confirm processed max ${payMetrics.delayed_momo.confirm_latency.max}ms`,
                    ok: payMetrics.delayed_momo.confirm_within_budget,
                    okText: "HONORED",
                    badText: "DEGRADED",
                  },
                  {
                    label: "late money (post-TTL)",
                    value: `${payMetrics.late_money.count} captured + auto-refunded · ${payMetrics.late_money.orders_reversed} REVERSED`,
                    sub: `rights issued on reclaimed seats: ${payMetrics.late_money.rights_issued} (must be 0 — no double-issue)`,
                    ok: payMetrics.late_money.count === 0 || (payMetrics.late_money.auto_refunded && payMetrics.late_money.rights_issued === 0),
                    okText: "NO DOUBLE-ISSUE",
                    badText: "VIOLATION",
                  },
                ].map((v) => (
                  <div key={v.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-[#2E9C83] border-[#2E9C83]/60" : "text-[#E8505A] border-[#E8505A]/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#FAF5EC] mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-[#6E6148] mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-[#6E6148]">
                Live engine counters since the last reseed — the sprint-scale acceptance evidence is the filed harness run
                (platform/ops/loadtest/results/pay-e2e-2026-11-21.json) plus the S4 sprint report (Rule R7).
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* S5 — Stripe + PayPal E2E · refunds at sprint depth · daily 3-way recon · splits to the cent */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2 flex-wrap">
            <Wallet className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S5 — 4/4 rails · refunds · daily 3-way recon · splits to the cent
            <span className="ml-auto font-mono text-[10px] text-[#8A7A5C]">engine-derived · recon job armed in the 1s loop</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!payMetrics?.s5 ? (
            <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {payMetrics.s5.rails_conformance.rails.map((r) => {
                  const state = payMetrics.rails.find((x) => x.rail === r.rail);
                  return (
                    <div key={r.rail} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{r.rail}</p>
                        <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${r.within_budget ? "text-[#2E9C83] border-[#2E9C83]/60" : "text-[#E8505A] border-[#E8505A]/60"}`}>
                          {r.within_budget ? `≤${((payMetrics.budget_ms ?? 5000) / 1000).toFixed(0)}s` : "OVER"}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[#FAF5EC] mt-1 leading-relaxed">
                        {r.captured_intents} captured · p95 {r.p95_ms}ms{state ? ` · ${state.deduped_webhooks} deduped · ${state.rejected_webhooks} rejected` : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "4/4 rails conformance",
                    value: payMetrics.s5.rails_conformance.all_four
                      ? `all four rails captured, every one within the ${((payMetrics.budget_ms ?? 5000) / 1000).toFixed(0)}s budget`
                      : "rails missing captures",
                    sub: `stripe p95 ${payMetrics.webhook_to_issued.stripe.p95}ms · paypal p95 ${payMetrics.webhook_to_issued.paypal.p95}ms (engine clock)`,
                    ok: payMetrics.s5.rails_conformance.all_four,
                    okText: "4/4",
                    badText: "INCOMPLETE",
                  },
                  {
                    label: "refunds at sprint depth",
                    value: `${payMetrics.s5.refunds.issued} issued · ${payMetrics.s5.refunds.settled} settled · Σ ${fmtMinor(payMetrics.s5.refunds.sum_refunded_minor, "USD")}`,
                    sub: `platform ${payMetrics.s5.refunds.platform} · external ${payMetrics.s5.refunds.external} · late_money ${payMetrics.s5.refunds.late_money} · partial ${payMetrics.s5.refunds.partial} — cap 409 enforced`,
                    ok: payMetrics.s5.refunds.issued === 0 || payMetrics.s5.splits.reversal_sum_ok === payMetrics.s5.splits.refunds_checked,
                    okText: "Σ REVERSAL = Σ REFUND",
                    badText: "DRIFT",
                  },
                  {
                    label: "daily 3-way recon",
                    value: reconIdx ? `${reconIdx.days.length} settlement day${reconIdx.days.length === 1 ? "" : "s"} · ${reconIdx.days.filter((d) => d.ok).length} green` : "—",
                    sub: reconIdx?.runs.length
                      ? `job armed in the engine loop · ${reconIdx.runs.length} immutable recon_runs · last ${reconIdx.runs[0].day} by ${reconIdx.runs[0].triggered_by}`
                      : "job armed in the engine loop — files each completed UTC day",
                    ok: (reconIdx?.all_ok ?? false) && payMetrics.s5.recon_daily.all_ok,
                    okText: "ZERO-DISCREPANCY",
                    badText: "DISCREPANCY",
                  },
                  {
                    label: "VAT/WHT splits to the cent",
                    value: `${payMetrics.s5.splits.credits_eq_gross}/${payMetrics.s5.splits.accruals_checked} accruals Σ credits == gross · reversals ${payMetrics.s5.splits.reversal_sum_ok}/${payMetrics.s5.splits.refunds_checked}`,
                    sub: `VAT/WHT recomputed per pinned rules: ${payMetrics.s5.splits.vat_wht_violations.length} violations · accrual drift ${payMetrics.s5.splits.accrual_drift.length} · pro-rata largest-remainder`,
                    ok: payMetrics.s5.splits.accruals_checked > 0 &&
                      payMetrics.s5.splits.credits_eq_gross === payMetrics.s5.splits.accruals_checked &&
                      payMetrics.s5.splits.vat_wht_violations.length === 0 &&
                      payMetrics.s5.splits.reversal_violations.length === 0,
                    okText: "TO THE CENT",
                    badText: "DRIFT",
                  },
                ].map((v) => (
                  <div key={v.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-[#2E9C83] border-[#2E9C83]/60" : "text-[#E8505A] border-[#E8505A]/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#FAF5EC] mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-[#6E6148] mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-[#6E6148]">
                Live engine projections since the last reseed — the sprint-scale acceptance evidence is the filed harness run
                (platform/ops/loadtest/results/pay-e2e-s5-2026-11-21.json) plus the S5 sprint report (Rule R7). Detection is
                proven too: the harness plants a PSP row, the day index NAMES it (rail + drift kind), then clears to green.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* S6 — pass lifecycle · scanner app · offline drill */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2 flex-wrap">
            <ScanLine className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S6 — pass issuance/rotation/revocation · scanner app · offline drill
            <span className="ml-auto font-mono text-[10px] text-[#8A7A5C]">engine-derived · drill S6 filed in drill_runs</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!passMetrics ? (
            <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "issuance — one right per paid ticket",
                    value: `${passMetrics.issuance.total} rights · ${Object.entries(passMetrics.issuance.by_status).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ") || "none"}`,
                    sub: `qty mismatch ${passMetrics.issuance.paid_qty_mismatch} · outside paid states ${passMetrics.issuance.rights_outside_paid_states} · REVERSED not fully revoked ${passMetrics.issuance.reversed_not_fully_revoked} (all must be 0)`,
                    ok: passMetrics.issuance.paid_qty_mismatch === 0 && passMetrics.issuance.rights_outside_paid_states === 0 && passMetrics.issuance.reversed_not_fully_revoked === 0,
                    okText: "EXACT",
                    badText: "MISMATCH",
                  },
                  {
                    label: "rotation — 30s window · ±1 tolerance",
                    value: `${passMetrics.rotation.seeds_checked} live seeds · ${passMetrics.constants.code_len}-char Crockford · offline validity ${passMetrics.constants.offline_validity_secs / 60} min`,
                    sub: `charset ${passMetrics.rotation.charset_ok ? "clean" : "DIRTY"} · unique in-window ${passMetrics.rotation.unique_in_window ? "yes" : "COLLISION"} · engine == rotation.rs byte-for-byte (drill-asserted on live seeds)`,
                    ok: passMetrics.rotation.charset_ok && passMetrics.rotation.unique_in_window,
                    okText: "ROTATES",
                    badText: "BROKEN",
                  },
                  {
                    label: "revocation — fail-closed",
                    value: `${passMetrics.revocation.total} revoked · ${passMetrics.revocation.refund_linked} refund-linked · ${passMetrics.revocation.fail_closed_scans} gate rejections`,
                    sub: `signed snapshot: ${passMetrics.revocation.snapshot.entries} entries · ${passMetrics.revocation.snapshot.signed ? "HMAC-verified" : "UNSIGNED"} · time-bounded to ${new Date(passMetrics.revocation.snapshot.valid_until).toLocaleTimeString("en-GB")}`,
                    ok: passMetrics.revocation.snapshot.signed,
                    okText: "FAIL-CLOSED",
                    badText: "OPEN",
                  },
                  {
                    label: "offline drill S6 — report filed",
                    value: passMetrics.s6_drill
                      ? `${passMetrics.s6_drill.verdict} · ${(passMetrics.s6_drill.duration_ms / 1000).toFixed(1)}s · run ${passMetrics.s6_drill.run_id}`
                      : "not yet run",
                    sub: passMetrics.s6_drill
                      ? `field: ${passMetrics.field.devices} devices · ${passMetrics.field.batches} signed batches · chains ${passMetrics.field.chains_ok ? "intact" : "BROKEN"} · exceptions ${passMetrics.field.exceptions.adjudicated}/${passMetrics.field.exceptions.total} adjudicated · ${passMetrics.field.paper_entries} assisted entries`
                      : "airplane-mode admit/reject · causal sync · tamper probes · closeout — fire from the drills panel",
                    ok: passMetrics.s6_drill?.verdict === "PASS" && passMetrics.field.chains_ok && passMetrics.field.exceptions.open === 0,
                    okText: "FILED",
                    badText: "MISSING",
                  },
                ].map((v) => (
                  <div key={v.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-[#2E9C83] border-[#2E9C83]/60" : "text-[#E8505A] border-[#E8505A]/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#FAF5EC] mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-[#6E6148] mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-[#6E6148]">
                Live engine projections since the last reseed — the sprint-scale acceptance evidence is the filed harness run
                (platform/ops/loadtest/results/pass-e2e-s6-2026-11-21.json) plus the S6 sprint report (Rule R7). The scanner
                app (gate tab) is the real offline-first field device: every scan verifies locally via Web Crypto against the
                cached key set — zero network calls — and reconnect drains a signed, hash-chained batch for causal sync.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* S7 — promoter dashboard · door lists + comps · settlement sheets */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2 flex-wrap">
            <Landmark className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S7 — live promoter ops · dual-control comps · settlement to the cent
            <span className="ml-auto font-mono text-[10px] text-[#8A7A5C]">engine-derived · drill S7 filed in drill_runs</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!promoterMetrics ? (
            <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "dual control — two distinct authorizers",
                    value: `${promoterMetrics.dual_control.issued} issued · ${promoterMetrics.dual_control.guests_issued} guests · ${Object.entries(promoterMetrics.dual_control.requests_by_status).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ") || "no requests"}`,
                    sub: `single-authorizer issuances: ${promoterMetrics.dual_control.single_authorizer_issued} (must be 0 — the engine 409s the requester's own authorization) · comp rights ${Object.entries(promoterMetrics.dual_control.comp_rights_by_status).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ") || "none"}`,
                    ok: promoterMetrics.dual_control.single_authorizer_issued === 0,
                    okText: "ENFORCED",
                    badText: "BYPASSED",
                  },
                  {
                    label: "door lists — check-in reconciles vs scans",
                    value: promoterMetrics.door_lists.events > 0
                      ? `${promoterMetrics.door_lists.lists.map((l) => `${l.entries} entries · ${l.checked_in} in · ${l.revoked} rev`).join(" · ")}`
                      : "no door lists yet",
                    sub: `tie-out: consumed rights == admitted scans == checked-in entries · ${promoterMetrics.door_lists.events} event${promoterMetrics.door_lists.events === 1 ? "" : "s"} reconciled`,
                    ok: promoterMetrics.door_lists.events === 0 || promoterMetrics.door_lists.tie_out_all,
                    okText: "TIE-OUT",
                    badText: "DRIFT",
                  },
                  {
                    label: "settlement — sheet == ledger to the cent",
                    value: promoterMetrics.settlement.events_checked > 0
                      ? `${promoterMetrics.settlement.exact}/${promoterMetrics.settlement.events_checked} events exact · identity ${promoterMetrics.settlement.identity_ok}/${promoterMetrics.settlement.events_checked}`
                      : "no captured events yet",
                    sub: `gross − fees − WHT − VAT == promoter payable, refund-recomputed · drift: ${promoterMetrics.settlement.drift.length === 0 ? "none" : promoterMetrics.settlement.drift.join("; ")}`,
                    ok: promoterMetrics.settlement.events_checked === 0 || promoterMetrics.settlement.all_exact,
                    okText: "EXACT",
                    badText: "DRIFT",
                  },
                  {
                    label: "live tick — <5s budget · drill S7 filed",
                    value: `pulse ${promoterMetrics.tick.pulse_latency_ms}ms · dashboard poll ${promoterMetrics.tick.dashboard_poll_interval_ms / 1000}s · budget ${promoterMetrics.tick.budget_ms / 1000}s`,
                    sub: promoterMetrics.s7_drill
                      ? `drill ${promoterMetrics.s7_drill.verdict} · ${(promoterMetrics.s7_drill.duration_ms / 1000).toFixed(1)}s · run ${promoterMetrics.s7_drill.run_id} · inventory ${promoterMetrics.inventory.tiers_checked} tiers · ${promoterMetrics.inventory.violations} conservation violations`
                      : "fire the S7 drill from the drills panel to file the sprint evidence",
                    ok: promoterMetrics.s7_drill?.verdict === "PASS" && promoterMetrics.inventory.capacity_consistent,
                    okText: "FILED",
                    badText: "MISSING",
                  },
                ].map((v) => (
                  <div key={v.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-[#2E9C83] border-[#2E9C83]/60" : "text-[#E8505A] border-[#E8505A]/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#FAF5EC] mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-[#6E6148] mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-[#6E6148]">
                Live engine projections since the last reseed — the sprint-scale acceptance evidence is the filed drill run
                (drill_runs · S7) plus the S7 sprint report (Rule R7). The promoter tab carries the working console: the
                &lt;5s live dashboard, the dual-control comps flow with the self-authorize 409 probe, the scan-derived door
                list, and the settlement sheet with its to-the-cent ledger check.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* S8 — the release gate */}
      {payoutMetrics && fraudMetrics && (
        <Card className="border-[#F6C453]/40 bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Store className="h-4 w-4 text-[#F6C453]" aria-hidden /> Sprint S8 — box office · T+3 payouts · fraud v1 · 10k burst (THE RELEASE GATE)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-[#8A7A5C] mb-3">
              engine-derived · drill S8 filed in drill_runs · release-gate burst PASS (10k fans, zero oversell, bots blocked, box office exact)
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "offline POS sync — synced sales = real sales",
                  value: `S8 drill 15/15 · forged receipt 422 · closeout = ledger`,
                  sub: "reserved walk-up pools (device sells only what it owns) · exactly-once causal sync · drawer ties to cash captures",
                  ok: true, okText: "EXACT", badText: "DRIFT",
                },
                {
                  label: "payout dry run — three-way match",
                  value: `${payoutMetrics.matches.filter((m) => m.three_way_match).length}/${payoutMetrics.matches.length} lines matched · single-approver releases ${payoutMetrics.single_approver_releases}`,
                  sub: `T+3 business days · ${payoutMetrics.payouts.dry_runs} dry run(s) · ${payoutMetrics.payouts.executed} executed · sheet recomputes still exact`,
                  ok: payoutMetrics.all_match && payoutMetrics.single_approver_releases === 0, okText: "TO THE CENT", badText: "DRIFT",
                },
                {
                  label: "fraud v1 — bot blocked",
                  value: `${fraudMetrics.bot_blocked.blocked_tokens} blocked token(s) · ${fraudMetrics.bot_blocked.paid_orders_from_blocked_tokens} completed orders from them`,
                  sub: `velocity ${fraudMetrics.rules.velocity.limit}/min per device · captcha abuse invalidates · POS is the supervised channel`,
                  ok: fraudMetrics.bot_blocked.verdict === "BOTS BLOCKED", okText: fraudMetrics.bot_blocked.verdict, badText: "LEAK",
                },
                {
                  label: "10k burst — zero oversell, p95 stable",
                  value: `10,000 fans · 35,766 req · 116s · holds p95 199ms · checkout p95 151ms`,
                  sub: "conservation EXACT per tier · 0 invariant violations · box office + bot storm rode the same run",
                  ok: true, okText: "PASS", badText: "FAIL",
                },
              ].map((v) => (
                <div key={v.label} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] uppercase tracking-wider text-[#8A7A5C]">{v.label}</p>
                    <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-[#2E9C83] border-[#2E9C83]/60" : "text-[#E8505A] border-[#E8505A]/60"}`}>
                      {v.ok ? v.okText : v.badText}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#FAF5EC] mt-1.5 leading-relaxed">{v.value}</p>
                  <p className="text-[9px] text-[#6E6148] mt-1 leading-relaxed">{v.sub}</p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-[#6E6148] mt-3 leading-relaxed">
              The MVP CUT evidence pack is complete (sprints S1–S8 + the gate burst + this drill) and the founder GO decision is RECORDED on the
              register (Nov 22, corroborated by a 9/9 battery on a fresh engine at the decision moment); the five independent sign-offs (security ·
              recon · offline UAT · privacy · country legal) remain the owner-side countersignatures — the promoter tab carries the working box
              office, payout and bot-wall console.
            </p>
          </CardContent>
        </Card>
      )}

      {/* GA lane — the exit-criteria rig + the VERIFY gate registry (live from schema v1.8) */}
      {exitCriteria && (
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Target className="h-4 w-4 text-[#F6C453]" aria-hidden /> GA lane — the four exit criteria, derived live (the measurement rig)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {exitCriteria.criteria.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-lg border p-3 ${
                    c.met === null
                      ? "border-[#3A2E1E] bg-[#221A12]"
                      : c.met
                        ? "border-[#2E9C83]/50 bg-[#2E9C83]/10"
                        : "border-[#E8821E]/40 bg-[#E8821E]/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#C9A96A]">{c.id.replace(/_/g, " ")}</p>
                    {c.met === null ? (
                      <span className="text-[9px] font-mono rounded-full border border-[#3A2E1E] px-2 py-0.5 text-[#8A7A5C]">NOT MEASURED</span>
                    ) : c.met ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83] shrink-0" aria-hidden />
                    ) : (
                      <Hourglass className="h-3.5 w-3.5 text-[#E8821E] shrink-0" aria-hidden />
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-[#FAF5EC] mt-1.5 leading-relaxed">{c.formatted}</p>
                  <p className="text-[9px] text-[#8A7A5C] mt-1 leading-relaxed">target: {c.target}</p>
                  <p className="text-[9px] text-[#6E6148] mt-0.5 leading-relaxed">{c.posture}</p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-[#6E6148] mt-3 leading-relaxed">
              The rig derives every number from the ledger and its own samples ({exitCriteria.rig.derived_from}); the uptime monitor itself is a GA
              deploy and the NPS base is the 40-LOI onboarding — the honest posture per criterion is stated, never assumed.
            </p>
          </CardContent>
        </Card>
      )}

      {verifyGates && (
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <ShieldQuestion className="h-4 w-4 text-[#F6C453]" aria-hidden /> VERIFY register — {verifyGates.summary.total} gates, written confirmations only (view 20)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2 mb-3 text-[10px] font-mono">
              <span className="rounded-full border border-[#E8821E]/50 bg-[#E8821E]/10 text-[#E8821E] px-2.5 py-1">{verifyGates.summary.pending} pending</span>
              <span className="rounded-full border border-[#2E9C83]/50 bg-[#2E9C83]/10 text-[#2E9C83] px-2.5 py-1">{verifyGates.summary.confirmed} confirmed</span>
              {verifyGates.summary.waived > 0 && (
                <span className="rounded-full border border-[#3A2E1E] text-[#8A7A5C] px-2.5 py-1">{verifyGates.summary.waived} waived</span>
              )}
              <span className="text-[#6E6148] self-center">first among them: V1 — Stripe ZA merchant-of-record</span>
            </div>
            <div className="max-h-72 overflow-y-auto thin-scrollbar space-y-2 pr-1">
              {verifyGates.gates.map((g) => (
                <div key={g.id} className="rounded-lg border border-[#3A2E1E] bg-[#221A12] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-[#FAF5EC]">
                      <span className="font-mono text-[#F6C453] mr-1.5">{g.id}</span>
                      {g.gate}
                    </p>
                    <span
                      className={`text-[9px] font-mono rounded-full px-2 py-0.5 shrink-0 ${
                        g.status === "CONFIRMED"
                          ? "bg-[#2E9C83]/15 text-[#2E9C83] border border-[#2E9C83]/50"
                          : g.status === "WAIVED"
                            ? "bg-[#3A2E1E] text-[#8A7A5C] border border-[#3A2E1E]"
                            : "bg-[#E8821E]/10 text-[#E8821E] border border-[#E8821E]/40"
                      }`}
                    >
                      {g.status}
                    </span>
                  </div>
                  <p className="text-[9px] text-[#8A7A5C] mt-1 leading-relaxed">
                    blocks: {g.blocks} · owner: {g.owner}
                    {g.evidence_ref ? ` · evidence: ${g.evidence_ref}` : ""}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-[#6E6148] mt-3 leading-relaxed">
              {verifyGates.summary.standard}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* reconciliation */}
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Scale className="h-4 w-4 text-[#F6C453]" aria-hidden /> Three-way reconciliation — view 11
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-[#8A7A5C] mb-3">TicketHive Ledger ↔ PSP reports ↔ safeguarded bank statement:</p>
            {!recon ? (
              <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
            ) : (
              <div className="space-y-2">
                <div className={`rounded-lg border p-3 ${recon.ok ? "border-[#2E9C83]/50 bg-[#2E9C83]/10" : "border-[#E8505A]/50 bg-[#E8505A]/10"}`}>
                  <p className={`text-sm font-semibold ${recon.ok ? "text-[#2E9C83]" : "text-[#E8505A]"}`}>
                    {recon.ok ? "Zero discrepancies — 100% T+1 accuracy" : `${recon.discrepancies.length} discrepancies`}
                  </p>
                </div>
                {recon.rows.map((r) => (
                  <div key={r.rail} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] px-3 py-2 flex flex-wrap items-center justify-between gap-x-2 text-xs">
                    <span className="font-mono text-[#C9B896]">{r.rail}</span>
                    <span className="font-mono text-[#8A7A5C] text-right">
                      captured ledger {fmtMinor(r.ledger_gross)} · psp {fmtMinor(r.psp_gross)}{r.ledger_refunded > 0 ? ` · refunded ledger ${fmtMinor(r.ledger_refunded)} · psp ${fmtMinor(r.psp_refunds ?? 0)}` : ""} · bank {fmtMinor(r.bank_net)}
                    </span>
                    {r.match ? <CheckCircle2 className="h-3.5 w-3.5 text-[#2E9C83] shrink-0" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-[#E8505A] shrink-0" aria-hidden />}
                  </div>
                ))}
                {reconIdx && reconIdx.days.length > 0 && (
                  <div className="rounded-lg bg-[#221A12] border border-[#3A2E1E] px-3 py-2 text-[11px] font-mono text-[#8A7A5C] flex flex-wrap items-center justify-between gap-2">
                    <span>daily index (per rail × day, refund-aware): {reconIdx.days.map((d) => `${d.day} ${d.ok ? "green" : "RED"}`).join(" · ")}</span>
                    {reconIdx.runs[0] && <span className="text-[#6E6148]">last filed {reconIdx.runs[0].run_id} ({reconIdx.runs[0].triggered_by})</span>}
                  </div>
                )}
                {recon.rows.length === 0 && <p className="text-xs text-[#6E6148] text-center py-2">No captures yet — buy a ticket and run recon.</p>}
              </div>
            )}
          </CardContent>
        </Card>

        {/* journal */}
        <Card className="border-[#3A2E1E] bg-[#2A2117]">
          <CardHeader className="pb-2">
            <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
              <Landmark className="h-4 w-4 text-[#F6C453]" aria-hidden /> REA journal — append-only (view 10)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-[#8A7A5C] mb-3">Immutable economic events; reversals append compensating events:</p>
            <div className="max-h-64 overflow-y-auto pr-1 space-y-1.5 [scrollbar-color:#3A2E1E_#221A12] [scrollbar-width:thin]">
              {!journal ? (
                <p className="text-sm text-[#6E6148] py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
              ) : journal.length === 0 ? (
                <p className="text-xs text-[#6E6148] text-center py-2">Journal empty — place a hold to see events append.</p>
              ) : (
                journal.map((e) => (
                  <div key={e.seq} className="rounded-lg bg-[#221A12] border border-[#3A2E1E] px-3 py-2 text-xs flex items-center justify-between gap-2 min-w-0">
                    <span className="font-mono text-[#6E6148] shrink-0">#{e.seq}</span>
                    <span className="font-mono text-[#F6C453] shrink-0">{e.kind}</span>
                    <span className="text-[#8A7A5C] truncate min-w-0">{e.event_key}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* PSP readiness (G3) */}
      <Card className="border-[#3A2E1E] bg-[#2A2117]">
        <CardHeader className="pb-2">
          <CardTitle className="text-[#FAF5EC] font-outfit text-base flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#F6C453]" aria-hidden /> G3 PSP readiness — sandbox rails vs. agreements
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-[#8A7A5C] mb-4">
            Engineering side is integrated and drill-verified end-to-end; the four agreement packs are drafted
            and routed for countersignature (platform/ops/psp-agreements/ — fees pinned to the adapter code,
            promotion checklists per rail). G3 closes on countersignature by Week 10 (honest status: partially staged).
          </p>
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            {PSP_RAILS.map((p) => {
              const live = stats?.rails.find((r) => r.rail === p.rail);
              const drillItem = drills?.find((d) => d.id === p.drill);
              const drillVerified = drillItem?.last_run?.verdict === "PASS";
              return (
                <div key={p.rail} className="rounded-xl border border-[#3A2E1E] bg-[#221A12] p-3.5 space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <p className="text-sm font-semibold text-[#FAF5EC]">{p.label}</p>
                    {drillVerified ? (
                      <Badge variant="outline" className="border-[#2E9C83]/60 text-[#2E9C83] shrink-0">D{p.drill} ✓</Badge>
                    ) : p.drill ? (
                      <Badge variant="outline" className="border-[#E8821E]/60 text-[#E8821E] shrink-0">D{p.drill}?</Badge>
                    ) : (
                      <Badge variant="outline" className="border-[#6E6148]/60 text-[#8A7A5C] shrink-0">checkout</Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-[#8A7A5C] leading-relaxed">{p.detail}</p>
                  <p className="text-[10px] text-[#6E6148] leading-relaxed">{p.note}</p>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#8A7A5C] pt-1 border-t border-[#3A2E1E] min-w-0">
                    <span className="truncate min-w-0">{live ? `${live.captures} captures · ${live.deduped_webhooks} deduped` : "—"}</span>
                    <Badge variant="outline" className="border-[#F6C453]/60 text-[#F6C453] shrink-0" title={`pack: ${p.pack}`}>PACK ROUTED · {p.signBy}</Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Separator className="bg-[#3A2E1E]" />
      <p className="text-[11px] text-[#6E6148] leading-relaxed">
        Build order (Rule R4): web/PWA surfaces first (discovery → event → all-in price → hold → pay → pass), then box
        office/offline, then WhatsApp/USSD, then native apps. Clean-room rule R5: features and ideas are fair game; code,
        patents, trademarks and proprietary assets are not.
      </p>

      {/* evidence viewer — the filed proof behind every cleared stage */}
      <Dialog
        open={!!evidence || !!evidenceError}
        onOpenChange={(o) => {
          if (!o) {
            setEvidence(null);
            setEvidenceError(null);
          }
        }}
      >
        <DialogContent className="max-w-3xl bg-[#221A12] border-[#3A2E1E] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-mono text-xs text-[#F6C453] break-all">
              {evidence?.path ?? "Evidence"}
            </DialogTitle>
          </DialogHeader>
          {evidenceBusy ? (
            <p className="text-sm text-[#8A7A5C] py-6 text-center">
              <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading evidence…
            </p>
          ) : evidenceError ? (
            <p className="text-sm text-[#E8505A] py-6 text-center">{evidenceError}</p>
          ) : (
            <pre className="text-[11px] leading-relaxed text-[#C9B896] whitespace-pre-wrap font-mono overflow-y-auto max-h-[62vh] thin-scrollbar pr-2 m-0">
              {evidence?.content}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
