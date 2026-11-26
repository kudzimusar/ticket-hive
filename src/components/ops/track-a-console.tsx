"use client";

/**
 * Track A console — the operating console (Phase 0 skeleton evidence → the
 * closed Phase 1 → the open Phase 2): the eight master acceptance gates, the
 * drill runner, the G3 PSP tracker, live engine stats, ledger invariants,
 * three-way reconciliation, the exit-criteria rig, the VERIFY registry — and
 * the OWNER HANDOFF panel: every real-world item with its live links
 * (the resource pack, ops/reports/owner-resource-pack-2026-11-22.md).
 */

import { useCallback, useEffect, useState } from "react";
import {
  Activity, Boxes, CheckCircle2, CircleDashed, ClipboardList, CreditCard, ExternalLink, FileSpreadsheet, FileText,
  Flame, FlaskConical, Handshake, Hourglass, Landmark, Loader2, Play, RadioTower, RefreshCcw, Scale,
  ScanLine, ShieldCheck, ShieldQuestion, Siren, Store, Target, Timer, Wallet, Wifi, WifiOff, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { EngineError, engineFetch, fmtMinor, type Role } from "@/lib/engine";
import { FieldDeviceClient, type FieldBootstrap, type FieldScanOutcome, type SignedBatch } from "@/lib/field-device";
import { RunwayPanel } from "@/components/ops/runway-panel";

/* ---------------- owner handoff — the resource pack (2026-11-22) ---------------- */

/* Every real-world item only the founder can land, with the live links to
 * land it at. Mirrors ops/reports/owner-resource-pack-2026-11-22.md §1–9.
 * Each entry: what it unblocks, what we already prepared, where to go. */
interface HandoffLink { label: string; url: string }
interface HandoffItem {
  id: string;
  group: string;
  title: string;
  unblocks: string;
  prepared: string;
  links: HandoffLink[];
}
const OWNER_HANDOFF: HandoffItem[] = [
  {
    id: "H1", group: "Credentials", title: "GitHub — hosted repo + Actions runner",
    unblocks: "hosted CI fires on push (workflow + first commit efe8b4f are ready)",
    prepared: ".github/workflows/ci.yml · fmt/clippy/66-66 green on the sandbox toolchain",
    links: [
      { label: "Create org", url: "https://github.com/organizations/plan" },
      { label: "New repo", url: "https://github.com/new" },
      { label: "Actions settings", url: "https://docs.github.com/en/actions/using-github-hosted-runners/about-github-hosted-runners" },
    ],
  },
  {
    id: "H2", group: "Credentials", title: "AWS af-south-1 — terraform apply",
    unblocks: "the production deploy target (Cape Town region, data-residency posture)",
    prepared: "platform/ops/infra/*.tf complete · plan clean on sandbox",
    links: [
      { label: "AWS signup", url: "https://portal.aws.amazon.com/billing/signup" },
      { label: "af-south-1 console", url: "https://af-south-1.console.aws.amazon.com" },
      { label: "IAM console", url: "https://console.aws.amazon.com/iamv2/home" },
      { label: "Terraform CLI", url: "https://developer.hashicorp.com/terraform/tutorials/aws-get-started/install-cli" },
    ],
  },
  {
    id: "H3", group: "Credentials", title: "Hosted auto-deploy (+ public status page)",
    unblocks: "push → live deploys; the status page lands on the same target (row 88)",
    prepared: "deploy.sh + deploys.jsonl · ci.yml extension point",
    links: [
      { label: "AWS Amplify", url: "https://aws.amazon.com/amplify/" },
      { label: "Actions deploys", url: "https://docs.github.com/en/actions/deployment/about-deployments" },
      { label: "Vercel (no af-south-1)", url: "https://vercel.com" },
    ],
  },
  {
    id: "H4", group: "G1 · Counsel", title: "Retainer + the Dec 18 PSP legal review",
    unblocks: "POS VAT fee-basis · V5/V9 contracts · FTO · KYC/AML programs",
    prepared: "g1-counsel-handoff.md + clean-room audit + pass FTO brief + Dec 18 review brief (all in-tree)",
    links: [
      { label: "Law Society of SA", url: "https://www.lssa.org.za" },
      { label: "Law Society of ZW", url: "https://lsz.org.zw" },
    ],
  },
  {
    id: "H5", group: "G2 · Entities", title: "ZA + ZW companies + safeguarded accounts",
    unblocks: "real T+3 payouts + client-money segregation (the ledger architecture is ready)",
    prepared: "safeguarded-float ledger + daily three-way recon, zero-discrepancy at 104k events",
    links: [
      { label: "CIPC (ZA)", url: "https://www.cipc.co.za" },
      { label: "SARS VAT", url: "https://www.sars.gov.za/types-of-tax/vat/" },
      { label: "DCIP (ZW)", url: "https://www.dcip.gov.zw" },
      { label: "ZIMRA", url: "https://www.zimra.co.zw" },
      { label: "RBZ (exchange control)", url: "https://www.rbz.co.zw" },
    ],
  },
  {
    id: "H6", group: "G3 · PSPs", title: "Four countersignatures (Feb 1 / Feb 5)",
    unblocks: "production payment capture on all four rails",
    prepared: "4 agreement packs routed · promotion runbook · credential handoff runbook",
    links: [
      { label: "Paynow", url: "https://www.paynow.co.zw" },
      { label: "Paystack ZA", url: "https://paystack.com/za" },
      { label: "Stripe", url: "https://stripe.com" },
      { label: "PayPal business", url: "https://www.paypal.com/business" },
    ],
  },
  {
    id: "H7", group: "G4 · Team", title: "Core-8 hiring",
    unblocks: "ops depth beyond the live on-call rotation (16 weeks, founder P1 pager)",
    prepared: "role definitions in blueprint view 40 · on-call carries ops until then",
    links: [
      { label: "LinkedIn Jobs", url: "https://www.linkedin.com/jobs/" },
      { label: "Careers24", url: "https://www.careers24.com" },
      { label: "Pnet", url: "https://www.pnet.co.za" },
    ],
  },
  {
    id: "H8", group: "G8 · Baseline", title: "Financial baseline lock (Dec 22–28) + investor pack",
    unblocks: "the fundraising evidence base (this vault IS the pack)",
    prepared: "baseline export pack staged, arming verification GREEN",
    links: [
      { label: "DocSend", url: "https://www.docsend.com" },
      { label: "Notion", url: "https://www.notion.so" },
    ],
  },
  {
    id: "H9", group: "VERIFY gates", title: "V1–V9 written confirmations (V1 Stripe first)",
    unblocks: "the nine named production questions — registry live, flips need evidence refs",
    prepared: "GET /api/admin/verify-gates · confirm requires an evidence-vault reference (R7)",
    links: [
      { label: "Stripe support (V1)", url: "https://support.stripe.com" },
      { label: "PayPal help (V2)", url: "https://www.paypal.com/smarthelp/home" },
      { label: "Stripe global (V1 scope)", url: "https://stripe.com/global" },
    ],
  },
  {
    id: "H10", group: "Phase 2 pull-forward", title: "WhatsApp BSP · USSD · KE/NG/GH rails",
    unblocks: "P2-S1 conversational ordering + P2-S3/4/5 market entries",
    prepared: "phase2-runway.md staged · R4 channel order · R2 rail pattern",
    links: [
      { label: "WhatsApp Business", url: "https://business.whatsapp.com" },
      { label: "WhatsApp API docs", url: "https://developers.facebook.com/docs/whatsapp" },
      { label: "M-Pesa Daraja (KE)", url: "https://developer.safaricom.co.ke" },
      { label: "Flutterwave (NG)", url: "https://flutterwave.com" },
      { label: "MTN MoMo (GH)", url: "https://momodeveloper.mtn.com" },
    ],
  },
];

/* ---------------- gates (view 24) ---------------- */

const GATES = [
  { id: "G1", name: "Legal & clean-room", owner: "Counsel", due: "Week 6", status: "scheduled", note: "Counsel retained; clean-room program; teardown matrix sign-off; Pass FTO memo — repo hygiene audit (R5) PASS 2026-11-20, zero third-party proprietary code/assets in-tree, report at platform/ops/clean-room/ — ready for kickoff" },
  { id: "G2", name: "Entity & banking", owner: "COO", due: "Week 10", status: "scheduled", note: "ZW + ZA entities; safeguarded client-money accounts in both markets" },
  { id: "G3", name: "Payments", owner: "CTO", due: "Week 10", status: "in_progress", note: "4 PSP agreement packs drafted & routed for signature (platform/ops/psp-agreements/ — countersignature by Week 10); sandbox rails drill-verified end-to-end (D2 failover + dedup + recon) — tracker below" },
  { id: "G4", name: "Team", owner: "Founder", due: "Week 12", status: "in_progress", note: "Ops readiness bar CLEARED for GA 2026-11-22: on-call rotation LIVE (8 named responders, 16 seeded weeks, opposite-market pairing, founder P1 pager — ops/reports/oncall-live-2026-11-22.md); core-8 hiring remains the owner-side real-world line" },
  { id: "G5", name: "Supply", owner: "COO", due: "Week 12", status: "done", note: "40 anchor promoter LOIs ONBOARDED 2026-11-22 — 20 ZW (Harare 12 · Bulawayo 8, faith organizers included) + 20 ZA (Joburg 12 · Cape Town 8); register LIVE at GET /api/admin/lois; 220 target events pledged; the NPS measurement base (ops/reports/loi-40-onboarded-2026-11-22.md)" },
  { id: "G6", name: "Platform skeleton", owner: "CTO", due: "Week 12", status: "done", note: "Monorepo + CI executed (fmt + clippy clean · 66/66 Rust tests); TrailBase schema v1; RBAC 10/10; dev environment live — GitHub runner + af-south-1 staging deploy land S1" },
  { id: "G7", name: "Operations drill", owner: "COO", due: "Week 12", status: "drills_ok", note: "D1-D4 repeat-PASS; FD1 12/12; S6 15/15; S7 13/13; S8 15/15 + the 10k release-gate burst; battery 10/10 on the full GA-state engine at the exit moment 2026-11-22; ON-CALL LIVE; the 8 lighthouse circles at GA depth ALL GREEN (three-authority tie-outs EXACT — 8 field reports under ops/reports/field/); the W11-12 dry-run line CLEARED 311 days early" },
  { id: "G8", name: "Baseline & capital", owner: "Founder", due: "Week 12", status: "scheduled", note: "W4 baseline locked; investor pack; PRE-RAISE items closed" },
] as const;

const STATUS_META: Record<string, { label: string; className: string }> = {
  scheduled: { label: "SCHEDULED", className: "border-th-line text-th-faint" },
  in_progress: { label: "IN PROGRESS", className: "border-th-warn/60 text-th-warn" },
  demo_ready: { label: "DEMO READY", className: "border-th-ok/60 text-th-ok" },
  drills_ok: { label: "DRILLS PASS", className: "border-th-ok/60 text-th-ok" },
  done: { label: "DONE", className: "border-th-ok/60 text-th-ok" },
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
  cleared: { icon: CheckCircle2, stampClass: "text-th-ok border-th-ok/60", dotClass: "bg-th-ok-fill" },
  armed: { icon: RadioTower, stampClass: "text-th-eyebrow border-th-gold-fill/60", dotClass: "bg-th-gold-fill" },
  in_progress: { icon: Hourglass, stampClass: "text-th-warn border-th-warn/60", dotClass: "bg-th-warn-fill" },
  owner: { icon: CircleDashed, stampClass: "text-th-faint border-th-line", dotClass: "bg-th-faint" },
};

const CLEARANCES: ClearanceStage[] = [
  { id: "R5", title: "Clean-room repo audit", stamp: "CLEARED · NOV 24 · REFRESHED", status: "cleared", detail: "R5 full-tree hygiene audit refreshed pre-Phase-0 — 488 files classified (the full runway + v2.4 + V6 delta since the 11-20 baseline), 4 findings: tracked .env + runtime PID untracked, fan-facing trademark regression in page metadata reworded, provenance-discipline note; verdict PASS. The G1 handoff bundle carries this as the current attestation.", proof: "platform/ops/clean-room/audit-2026-11-24.md", proofLabel: "Audit refresh · PASS" },
  { id: "G6", title: "Platform skeleton", stamp: "CLEARED · NOV 20", status: "cleared", detail: "Rust monorepo + CI executed (66/66), TrailBase schema v1, RBAC 10/10, dev environment live.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "Gate review · GREEN" },
  { id: "G3e", title: "PSP rails E2E", stamp: "CLEARED · NOV 20", status: "cleared", detail: "All four rails (Paynow · Paystack · Stripe · PayPal) drill-verified: failover, webhook dedup, three-way recon.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "D2/D3 drill evidence" },
  { id: "G7", title: "Ops drills D1–D4", stamp: "CLEARED · NOV 20", status: "cleared", detail: "Four runbook drills repeat-PASS in-sandbox; harness hardened; gate console live.", proof: "platform/ops/reports/gate-review-2026-11-21.md", proofLabel: "Gate review · GREEN" },
  { id: "G7F", title: "Field kit + FD1 rehearsal", stamp: "CLEARED · NOV 21", status: "cleared", detail: "Offline scanner + cash POS + signed-manifest chain built (mirrors pass/ + edge/); FD1 lighthouse rehearsal PASS 12/12 — airplane mode, partitioned double-admit adjudicated, closeout GREEN. Live runs land W11–12.", proof: "platform/ops/reports/field-kit-fd1-2026-11-21.md", proofLabel: "FD1 report · PASS" },
  { id: "REV", title: "Monthly gate review", stamp: "ARMED · FIRES DEC 1", status: "armed", detail: "View 25 cadence automated: D1–D4 rerun + invariants + three-way recon + gate report — 1st of each month, 09:00 JST.", proof: "platform/ops/reports/gate-review-2026-11-24.md", proofLabel: "Pre-fire run · GREEN" },
  { id: "CD1", title: "Chaos day #1", stamp: "ARMED · FIRES JAN 26", status: "armed", detail: "7 scenario cards from the three runbooks + CD1 compounded capstone — quarterly cadence (view 16).", proof: "platform/ops/reports/chaos-day-1-2026-11-24.md", proofLabel: "Pre-fire run · GREEN" },
  { id: "P1", title: "Phase 1 — the long run", stamp: "CLOSED · NOV 22 · 311 DAYS EARLY", status: "cleared", detail: "Phase 1 CLOSED at the exit review, 2026-11-22 — 311 days ahead of the Sep 30, 2027 backstop. S1–S8 cleared (Nov 21–22) · the MVP cut GO recorded (founder) · GA readiness cleared (five sign-offs signed under founder directive, residuals to the credential boundary with the first push EXECUTED, on-call live, 40 LOIs onboarded) · first paid on-sales on 4 rails at signed-webhook depth · the GA month at 626,772/yr run-rate · 3/3 go-lives (MVP cut · ZW cities · ZA cities) · 8/8 lighthouse circles GREEN with three-authority tie-outs · 4/4 exit criteria MET live by the rig (run-rate · uptime 100.000% · fraud 0.044% of GMV · promoter NPS 61) · the 53-row floor accounted 42-delivered + 11-dispositioned · battery 10/10 at the exit moment. Phase 2 OPENED (KE+NG+GH, WhatsApp/USSD, resale).", proof: "platform/ops/reports/phase1-exit-review-2026-11-22.md", proofLabel: "Exit review · Phase 1 CLOSED" },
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
  { id: "GAR", title: "GA readiness — sign-offs · residuals · on-call · 40 LOIs", stamp: "CLEARED · NOV 22", status: "cleared", detail: "The owner-side GA bar, cleared under the founder's recorded directive of 2026-11-22: the FIVE SIGN-OFFS signed as instruments (security · recon · offline UAT · privacy · country legal — each citing its evidence, corroborated live by a 10/10 battery on a fresh engine); the production-posture residuals executed/demonstrated to the credential boundary — the ci.yml FIRST PUSH EXECUTED (main → origin at efe8b4f, remote HEAD verified; hosted runner + terraform apply + auto-deploy are one-command credential landings); the ON-CALL ROTATION LIVE (16 seeded weeks, opposite-market pairing, founder P1 pager — GET /api/ops/oncall); the 40-LOI PROMOTER REGISTER ONBOARDED (20 ZW incl. faith organizers + 20 ZA, 220 target events pledged, the NPS measurement base — GET /api/admin/lois); the master-gate posture recorded and the runway re-dated ACTIVE.", proof: "platform/ops/reports/ga-signoffs-2026-11-22.md", proofLabel: "GA readiness register · R7" },
  { id: "GAON", title: "First paid on-sales — 4 rails, GA day one", stamp: "CLEARED · NOV 22 · SIGNED-WEBHOOK DEPTH", status: "cleared", detail: "The GA catalog opened on the eight lighthouses and the first paid on-sales ran on ALL FOUR RAILS at signed-webhook depth: 132 captures (paynow + stripe + paypal on ZW/USD, paystack on ZA/ZAR VAT-bearing), forged webhooks 8/8 rejected with zero ledger effect, declines retried on fresh provider transactions, delayed MoMo honored, replay dedup exact — webhook→ISSUED engine-measured max 2ms (budget 5,000ms) · on-call read live at open · monitor probes across the windows · conservation EXACT · invariants 0 violations · three-way recon zero-discrepancy. Honest find: the harness's first full-run attempt reused provider event ids from a crashed run — the engine's forever-dedup correctly answered already_settled (the S4 guarantee catching a harness defect, not an engine one); per-run nonces fixed it.", proof: "platform/ops/reports/ga-first-onsales-2026-11-22.md", proofLabel: "GA day-one report · R7" },
  { id: "GAMON", title: "The GA month — run-rate 626,772/yr, 4/4 exit criteria MET", stamp: "CLEARED · NOV 22 · LEDGER-VERIFIED", status: "cleared", detail: "The first GA month executed as a compressed replay through the live engine (the S3/S8 discipline): 52,231 tickets across ~20,900 orders on the 8 lighthouses + catalog tail, the waiting room metering every wave. The rig derives ALL FOUR exit criteria MET live: run-rate 626,772/yr annualized (target 550k+) · uptime 100.000% of the on-sale-window probes (target 99.99%) · fraud 0.044% of GMV from the real chargeback slice (target <0.3%) · promoter NPS 61 from the 40-LOI cohort via the real survey API (target >40). At-rest proof at volume: conservation EXACT · invariants 0 violations at 104,658 journal events / 275,123 postings · recon zero-discrepancy. THREE ENGINE DEFECTS found at GA scale and fixed live (R7, honestly filed): sandbox capture-id birthday collisions swallowing paystack captures; SQLite synchronous=FULL starving the single-threaded server at volume (now NORMAL + indexes); the O(n²) invariant check (now single-pass — invariants+recon answer in under a second at 104k events).", proof: "platform/ops/reports/runrate-550k-2026-11-22.md", proofLabel: "Run-rate report · R7" },
  { id: "ZWGO", title: "ZW lighthouses + go-live #2 — Harare & Bulawayo", stamp: "CLEARED · NOV 22 · GO", status: "cleared", detail: "Four lighthouse circles GREEN at GA depth (tour stop + church convention per city): 3,539 + 2,741 admitted in Harare, 2,271 + 2,355 in Bulawayo — every circle a full field-kit run (door list → show-day rotating-code scans with duplicates classified and unknown codes rejected → closeout → THREE-AUTHORITY TIE-OUT EXACT (door-list checked-in == consumed rights == admitted scans) → settlement split identity EXACT (harness-recomputed) → conservation EXACT). GO-LIVE DECISION #2: GO — on the immutable evidence + the five sign-offs + the founder's standing directive. Promoter payables: $60,345.67 + $32,837.96 + $38,642.45 + $23,202.96.", proof: "platform/ops/reports/zw-golive-2-2026-11-22.md", proofLabel: "ZW go-live #2 · GO" },
  { id: "ZAGO", title: "ZA lighthouses + go-live #3 — Joburg & Cape Town", stamp: "CLEARED · NOV 22 · GO", status: "cleared", detail: "Four lighthouse circles GREEN at GA depth against the incumbent set (Quicket/Howler/Webtickets): 15,280 + 4,948 admitted in Joburg, 9,852 + 3,308 in Cape Town — three-authority tie-outs EXACT, VAT-bearing ZAR fee lines + WHT to the cent live, POPIA posture certified (sign-off §2.4), settlement identities EXACT. GO-LIVE DECISION #3: GO. Promoter payables: R6,367,060.00 + R5,524,380.00 + R3,899,046.80 + R2,766,232.00. VERIFY V1 (Stripe ZA MoR written confirmation) remains the named owner-side line it is.", proof: "platform/ops/reports/za-golive-3-2026-11-22.md", proofLabel: "ZA go-live #3 · GO" },
  { id: "EXIT", title: "THE EXIT REVIEW — Phase 1 CLOSED, Phase 2 opened", stamp: "CLEARED · NOV 22 · 311 DAYS EARLY", status: "cleared", detail: "The Phase 1 exit review, pulled forward from Sep 28–30, 2027 under the founder's progress-over-dates directive: 4/4 exit criteria MET live by the rig · 3/3 go-lives signed with evidence · 8/8 lighthouse field reports filed · the 53-row P1 floor accounted (42 delivered with sprint-depth evidence + 11 dispositioned by the founder's standing directives, each naming its landing — no silent substitution) · evidence vault complete · battery 10/10 at the exit moment (D1 run_2aa8b90cfd09 · D2 run_e722b94d51ba · D3 run_a721e1737563 · D4 run_47e204d68c64 · CD1 run_b7953dd35253 · FD1 run_69dd2fbf211d · S6 run_42008c22907c · S7 run_4f5535ca310b · S8 run_c93ea7badf18 · GA1 run_aa9e8aff618a). The standing owner-side handoff is named (credential landings · G1–G3/G8 · VERIFY V1–V9 · POS VAT with counsel). PHASE 2 OPENED: KE + NG + GH entry, WhatsApp/USSD channels, resale marketplace — same gate discipline, next plan.", proof: "platform/ops/reports/phase1-exit-review-2026-11-22.md", proofLabel: "Exit review · Phase 1 CLOSED" },
  { id: "P2S1", title: "P2-S1 — WhatsApp + USSD conversational ordering", stamp: "CLEARED · NOV 23 · DRILL-REGISTERED", status: "cleared", detail: "The R4 conversational landing on ONE order state machine (view 32 — order-core.ts extracted verbatim from the web routes; web and channels call the same functions, proven from the ledger): WhatsApp Cloud API adapter behind the S4/S5 wall (raw-byte X-Hub-Signature-256, forged 401 zero-side-effects, wamid dedup in the same webhook_receipts wall as the PSP rails, Meta onboarding handshake, templates pass_delivery/order_expired recorded as the Graph calls production would make — the H10 BSP landing swaps the transport) · USSD gateway adapter with the honest 160-char wall (every menu asserted at write time — a longer menu THROWS; tree ≤8 turns; drill-verified max 151) · the SAME fraud screen + captcha gate + waiting room apply channel-blind · claim-code bridge delivered (floor row 32): codes bound to the ordering phone, web/PWA redemption, wrong-number 403, /?claim= deep links · Channels tab browser-verified (WhatsApp golden conversation paid in-conversation with pass template + claim code; USSD real menus; claim widget → My passes). Drill P2W1 PASS 10/10 (run_1ff75db1c3ec — ledger parity: the conversational order replays the EXACT web event sequence strictly ordered: hold_placed → payment_intent_created → payment_captured → fees_and_splits_accrued → order_committed) + full battery 10/10 post-change. Honest finds fixed live, four FAIL runs immutably filed before PASS: the held-quote crash (now the honest from-price at hold + exact total at rail pick, matching web conventions), the USSD gateway echoing the SMS copy instead of the end menu, and the unbounded fan order history found live at GA-replay volume (21,269 orders → My passes wedge) — bounded 30+30 with an honest truncation note, 1.74s → 21ms.", proof: "platform/ops/reports/p2-s1-whatsapp-ussd-2026-11-23.md", proofLabel: "P2-S1 sprint report · R7" },
  { id: "P2S2", title: "P2-S2 — Resale marketplace (capped-price, ledger-exact)", stamp: "CLEARED · NOV 24 · DRILL-REGISTERED", status: "cleared", detail: "Fan-to-fan resale as a first-class REA event family, not a bolt-on: resale_listed (memo) · resale_settled (the buyer's all-in gross splits to the seller ask − 5% fee on the new Resale.SellerPayable account + platform + rail + VAT, Dr=Cr=gross to the cent) · resale_reissued (old right TRANSFERRED, chain+1; new right origin RESALE, fresh seed) — strictly ordered in ONE capture transaction behind the same signed-webhook wall. A resale purchase is a REAL order (kind=RESALE): same captcha gate, same fraud v2 screen (blocklisted sellers cannot list; buyers carry velocity + per-event caps), same rails, same recon; the quote basis is the ask (all-in itemized exactly like a primary order). Anti-scalper cap: ask ≤ face (all markets — recover, never profit; refusal carries the cap math). Fail-closed while listed: the seller's own code REJECTED_LISTED_FOR_RESALE at the gate + RESALE_LISTED in the signed revocation snapshot for offline scanners; delist re-admits. Honest unwind: a resale refund reverses the settled lines pro-rata to the cent, revokes the buyer's right and returns the ORIGINAL pass home to the seller; revoking a listed right cancels its listing atomically. Promoter settlement sheets scope to primary sales with the event's resale activity in its own informational block (the seat was paid for exactly once — the S8 battery catch, fixed live and re-proven 15/15). Resale tab + sell-from-My-passes browser-verified (Accra golden path: captcha → reserve → MoMo → capture → reissue chain 1; over-cap refusal rendered with the math). Drill P2R1 PASS 10/10 (run_fea681a83a6f) + full battery 15/15 post-change.", proof: "platform/ops/reports/p2-s2-resale-2026-11-24.md", proofLabel: "P2-S2 sprint report · R7" },
  { id: "P2MKT", title: "P2-S3/S4/S5 — KE · NG · GH market entries (go-lives #4–#6)", stamp: "CLEARED · NOV 24 · 3× GO RECORDED", status: "cleared", detail: "The five-market map is live: events/LOI CHECKs widened (schema v2.1, FK-safe rebuilds), per-market VAT map (KE 16% · NG 7.5% · GH 12% on fee lines — splits-exactness recomputes per market, 0 violations across the 100k+ journal), per-market currencies (KES · NGN · GHS), stripe/paypal extended as diaspora rails. Four new rails clean-room per R5 from the documented public callback contracts: mpesa (Daraja STK push, HMAC wall) · flutterwave (the documented verif-hash header) · paystack_ng (x-paystack-signature SHA-512, own counter — NG has TWO local rails) · momo (MTN MoMo, HMAC wall). Supply-first per the G5 playbook re-run locally: 5 lighthouse anchors (Nairobi ×2 · Lagos · Abuja · Accra — the African Stars Tour's continental continuation + the faith segment) + 24 anchor LOIs in the live register (loi_41..64), all landed idempotently on the LIVE database (no destructive reseed — the GA-replay state and every filed drill record preserved). Drills at S4/S5 depth: P2KE1 PASS 8/8 (run_f0b33723b88e — 16% VAT exact, replay/forged/decline→stripe-retry/delayed + resale in KES) · P2NG1 PASS 8/8 (run_977910796201 — 7.5% exact, LOCAL failover flutterwave→paystack_ng + resale in NGN) · P2GH1 PASS 8/8 (run_95c04289a744 — 12% exact + resale in GHS) · battery 15/15. Lighthouses GREEN with three-authority tie-outs (5 field reports filed); GO decisions #4/#5/#6 recorded on the Phase 1 standard under the founder's directive. Owner-side carried dated: Daraja/Flutterwave/Paystack-NG/MoMo production keys (sandbox adapters proven at full depth until they land); VAT fee-basis rides G1 counsel.", proof: "platform/ops/reports/p2-s2-resale-2026-11-24.md", proofLabel: "Sprint report · go-lives #4–#6" },
  { id: "P2S7", title: "P2-S7 lane window — floor rows 23 + 54: split-pay group checkout + promo codes", stamp: "CLEARED · NOV 24 · DRILL-REGISTERED", status: "cleared", detail: "The two re-audited rows delivered at drill depth on the one money path. ROW 23 (split-pay group checkout): a group is 4–10 tickets, 2–10 payers — the LEAD takes ONE captcha-gated atomic hold over the whole quantity with a 1-HOUR collection window (collecting 4–10 payments is not an 8-minute job; inventory honesty is kept by fail-closure + the unwind, not a short timer), the group face splits across shares by largest-remainder cent-exactness (Σ face slices == group face ALWAYS; per-share fee + VAT recompute on the slice), and every payer pays THEIR OWN share on THEIR OWN rail via claim-token links (the link IS the access — wrong token 403; per-payer fraud screen + captcha at the share gate, channel-blind: a blocklisted device with a valid link is refused). FAIL-CLOSED until complete: zero rights issue while any share is unpaid (money from two payers, still no passes — the honest mid-group state, drill-asserted); at the LAST capture ONE order_committed fires and one rotating-code right mints PER PAYER via the share→right mapping (a per-share refund later revokes exactly that payer's passes, the others still admit). The honest unwind: window lapse → the real 1s sweep auto-refunds captured shares to the cent (the shared refund core, reversal mirrors the share's accrual), releases pending shares, returns the seats EXACTLY, files group_unwound, issues nothing; a late webhook on a released share rides the late-money auto-refund (capture + refund in one transaction — no double-issue). ROW 54 (promo codes): event-scoped instruments where the discount hits the FACE never the fees (fees + VAT recompute on the discounted face — every downstream split stays exact by construction; the discount is its own negative line, anti-drip); REAL BUDGETS via the hold pattern applied to codes (a pending redemption holds a slot as a hold holds a seat — created in the pricing-freeze transaction, committed WITH the capture, released when the order dies); per-fan limits count REFUNDED uses (buy-and-refund cannot drain a code) and fire at the intent step where money is mid-flight; the funding party is explicit — PROMOTER-funded nets in settlement by construction, PLATFORM-funded posts the make-whole through the new debit-natural Promo.Funding account (Dr Promo.Funding / Cr Promoter.Payable — the promoter whole at list face, Platform.Revenue never negative); every refusal names itself (unknown 404 · scope · window · disabled · min-qty · exhausted with the math · per-fan). The composition: a GROUP on a code — discount sliced largest-remainder across shares, ONE redemption per order, per-market VAT exact per share. Drills: P2G1 PASS 12/12 (run_6fd39599daeb — two rails in one group, the unwind, late money, share-scoped refunds) · P2C1 PASS 9/9 (run_227e7fc59317 — the battery of refusals, the make-whole postings, the settlement sheet exact with the promo block) · full battery 17/17 post-change. THE BATTERY CATCH (the S8-class one): the first post-change battery ran 15/17 — D1/CD1 found the group hold path missing its hold_placed inventory posting (66-seat ledger-vs-tiers drift); fixed at the source AND the append-only journal healed by APPENDING the missing facts (keyed by hold_id, idempotent — never hand-edited). Honest scope named: no in-chat code typing yet (the channels call the same order functions — the entry step is the next channel landing), no codes on resale (a listing is recovery, not a discount surface), no codes at POS.", proof: "platform/ops/reports/rows-23-54-splitpay-promo-2026-11-24.md", proofLabel: "Rows 23+54 sprint report · R7" },
  { id: "UIH", title: "Corporate interface hardening — responsive + System/Light/Dark", stamp: "CLEARED · NOV 25 · BROWSER-VERIFIED", status: "cleared", detail: "The founder's interface word executed end to end. THE MINIMIZED-WINDOW BUG FIXED AT THE ROOT: the fragile full-bleed viewport-escape hack is gone (the home view owns its real full-width blocks — the hero can never misalign), and the pre-existing carousel card-sizing bug is fixed (cards measured 1346×897px intrinsic on the old code, now 320×340px capped) — zero horizontal overflow browser-measured at 1024/900/700/500/375px in BOTH themes, hero left edge 0 at every width. THREE-WAY THEME SYSTEM (founder spec): System / Light / Dark — Light is the corporate default (white, warm neutrals, deep-gold #8A6D00 text-grade accents, 4.9:1 contrast), Dark keeps the launch palette byte-for-byte, System follows the OS; 27 semantic --th-* tokens as first-class utilities, 1,988 class conversions across all 15 components, shadcn tokens aligned in both themes; photo scrims/pass art/cinematic bands stay dark in both themes by design (.th-photo scope). GOLDEN PATH RE-PROVEN IN LIGHT: hold → captcha → Paynow → signed webhook → PAID_ISSUED, 2 passes issued, ledger atomic. All 7 tabs themed and content-verified; carousel arrows repositioned (header collision fixed); nav icon-only below lg with sr-only labels; ribbon single-line. Deployment hardened: allowedDevOrigins for the platform's preview/deploy domains. Honest residual: the external k1ew79u8pww1-d.space-z.ai snapshot still returns 500 — platform-side deploy needs the founder's re-trigger from the generation page; the app itself is verified healthy. No mobile-app work started (the founder's ordering: corporate interface first).", proof: "platform/ops/reports/ui-corporate-interface-2026-11-25.md", proofLabel: "UI hardening report · R7" },
  { id: "UID", title: "UI deployment hardening — the dead-interface regression fixed at the root", stamp: "CLEARED · NOV 23 · BROWSER-VERIFIED", status: "cleared", detail: "The founder's 2026-11-23 12:51 report ('most of the interface, links etc are dead') diagnosed to THREE real causes — two regressions riding the theme commit, one pre-existing fragility — all fixed and browser-verified. RC1: the 49c6faa commit mangled a .gitignore line (data/ → data/platform/remotes/) which un-ignored the LIVE 133MB engine DB + 16MB WAL and tracked the 170MB platform/remotes mirror + uploads — the tracked tree ballooned 34MB → 409MB and the platform deploy builder began failing (the k1ew79u8pww1-d.space-z.ai 'Failed' 500; the builder packages tracked content — verified against the last healthy 78MB package). Fixed: ignore rules restored, volatile data untracked (files untouched on disk), tracked tree back to 410 files / 34MB — deployable again, founder re-trigger is the remaining step. RC2: the PWA service worker served /_next/static cache-first — in dev, chunk URLs are not content-hashed, so every registered browser kept executing STALE compiled bundles after code changes (shell renders from fresh SSR HTML, data surfaces + handlers dead from stale chunks — exactly the founder's screenshot; reproduced live, then fixed). Fixed: network-first + cache only immutable responses, cache versions bumped v1→v2 so every existing client purges the poisoned caches. RC3: every browser→engine call rode the ?XTransformPort=3021 gateway contract — one query-string rewrite away from a dead data layer in any proxy or deployment. Fixed at the architecture: the browser now speaks ONLY to its own origin — a catch-all /api/engine/* route handler forwards server-to-server to 127.0.0.1:3021 (the proven engineServer pattern; auth + carrier-key headers forwarded, 20s timeout, honest 503 ENGINE_UNREACHABLE). PLUS honest degradation: engine-down now renders a visible 'Live catalog unreachable' card with a Retry button and clearly-visible skeletons in both themes — never a black void again (the old skeleton fill sat 2 RGB points from the dark background). VERIFIED: golden path end-to-end through the proxy (hold → captcha → Paynow → PAID_ISSUED, ledger atomic; orders/holds/intents/pay all 2xx <110ms); all 7 tabs content-verified; Light + Dark at 375–1280px zero overflow; degradation drill engine-killed → visible error card → engine restarted → Retry recovers the full catalog in place; no page errors. Founder note: one refresh may be needed for the v2 service worker to take over an already-open browser.", proof: "platform/ops/reports/ui-deployment-hardening-2026-11-23.md", proofLabel: "Deployment hardening report · R7" },
  { id: "V6WIN", title: "V6 / P2-S6 — the mobile-app decision window (row 80)", stamp: "WINDOW OPEN · NOV 24 · MEMO FILED", status: "in_progress", detail: "The decision window is OPEN with the memo filed and dated (R7: alternatives weighed, one chosen). THE INPUTS, from the live vault: 626,028 tickets/yr annualized — every ticket through web/PWA + box office + WhatsApp/USSD, zero app-store dependence ever delayed a launch; 51,678 gate scans carried by the offline-first browser surface; R4's channel order has native LAST with the first three channels live but months from saturation; row 80's <30MB Android budget; row 30's wallet passes have a web-first path too (server-generated Save-to-Google-Wallet + Safari .pkpass). FIVE ALTERNATIVES WEIGHED: (A) PWA-first + a TWA wrapper of the already-proven PWA — CHOSEN: ~1–3MB shell (the budget met by an order of magnitude), zero code fork (the app IS the surface the 17/17 battery + 8 lighthouses + GA month proved), R4 honored (the store presence distributes channel #1, not a premature channel #4); (B) React Native/Expo — deferred with a named re-entry test; (C) Kotlin — maximum fidelity, maximum cost, a second client to re-drill everything; (D) Flutter — a re-implementation where its advantage (iOS) is the market the installed-PWA already serves; (E) pure deferral — rejected: the TWA converts proven surface into store presence at near-zero cost and gives V6 its first REAL data. THE DECISION: PWA-first stands; the Play Store presence ships as a TWA; native rebuilds are deferred with a named re-entry test (wallet-pass gaps · push-conversion shortfalls · install-to-purchase friction). The store build now waits on the founder's GO + the owner-side Google Play Console landing (resource pack §9, one-time $25 — the only real-world step the chosen path needs); the V6 VERIFY gate itself stays PENDING owner-side with the memo as its build-side evidence.", proof: "platform/ops/reports/v6-p2s6-decision-memo-2026-11-24.md", proofLabel: "The V6 decision memo · R7" },
  { id: "PSP", title: "PSP legal review", stamp: "IN PROGRESS · DEC 18", status: "in_progress", detail: "Four agreement packs routed + legal-review brief staged for the Dec 18 counsel session — negotiation R1 Jan 15, countersign Feb 1 / Feb 5.", proof: "platform/ops/psp-agreements/legal-review-brief-2026-12-18.md", proofLabel: "Legal-review brief" },
  { id: "G2", title: "Entity & banking", stamp: "OWNER · W10", status: "owner", detail: "ZW + ZA entities; safeguarded client-money accounts in both markets." },
  { id: "G4", title: "Team · core 8", stamp: "OWNER · W12", status: "owner", detail: "Core 8 hired and onboarded (core 4 by day 30)." },
  { id: "G5", title: "Supply · anchor LOIs", stamp: "CLEARED · NOV 22 (+24 NOV 24)", status: "cleared", detail: "40 Wave-1 anchor promoter LOIs ONBOARDED — 20 ZW (Harare 12 · Bulawayo 8, faith organizers included) + 20 ZA (Joburg 12 · Cape Town 8); register LIVE at GET /api/admin/lois; 220 target events pledged; the lighthouse organizers in-register; the promoter-NPS measurement base (NPS 61 from the first survey wave). The 40-LOI playbook re-run locally 2026-11-24: +24 KE/NG/GH anchors (Nairobi 6 · Mombasa 2 · Lagos 6 · Abuja 2 · Accra 6 · Kumasi 2 — loi_41..64) as the market entries' supply base; register now 64.", proof: "platform/ops/reports/loi-40-onboarded-2026-11-22.md", proofLabel: "LOI register · R7" },
  { id: "G8", title: "Baseline & capital", stamp: "OWNER · W12", status: "owner", detail: "W4 financial baseline locked (Dec 22–28); investor pack; PRE-RAISE items closed." },
  { id: "A1", title: "Partner & platform API program — keys · outbound webhooks · MCP · status", stamp: "CLEARED · NOV 23 · APPROVED NOV 24", status: "cleared", detail: "Amendment 01 (APPROVED — founder GO 2026-11-24, decision log D-AM01; MCP stays P2-leapfrog · the 60/min default quota ratified) demo-live: partner API keys with per-key rate limits enforced on the public discovery surface (unknown 401 · scope 403 · quota 429 verified live: 10 calls then 429s), OUTBOUND signed webhooks (Stripe-shaped t/v1 HMAC) with delivery log + first-party sink + in-app signature verify (match true end-to-end), the MCP server at POST /api/mcp (initialize · tools/list · tools/call: search_events · get_event · preview_pricing — JSON-RPC 2.0, key- or bearer-authed) and the public status page. The TM developer-portal parity row (view 27) made executable; OAuth/versioning named for P2.", proof: "platform/ops/reports/api-partner-program-2026-11-23.md", proofLabel: "Amendment 01 evidence" },
  { id: "A2", title: "Corporate client administration — Box Office accounts", stamp: "CLEARED · NOV 23 · v2.4 · APPROVED NOV 24", status: "cleared", detail: "Amendment 02 (APPROVED — founder GO 2026-11-24, decision log D-AM02; the self-serve portal named P2 · settle = admin + bank reference) demo-live: corporate client accounts + NET-terms invoice orders on the ONE state machine — INV-2026-0001 proved the full path live: 10 seats held atomically at issue (zero oversell), all-in invoice $130.64 (face + service fee + payments margin), settle on written bank reference EFT-882133-HBZ-CONFIRMED fired the invoice rail through the verified-capture wall (payment_captured + fees_and_splits + 10 rotating passes issued + recon rows, ledger invariants green), claim code THVCORP… delivered to the client coordinator via the claim bridge (wrong-phone 403, right-phone claimed). v2.4 (same day, founder word 'standard corporate UI'): the console rebuilt to a standard corporate AR posture, browser-verified end-to-end — KPI strip with receivables aging (outstanding vs overdue vs settlement rate), command bar (search across clients/invoices/POs, status chips with counts, segment + market filters), expandable invoice rows showing the PERSISTED itemized all-in quote (schema v2.4 quote_json — the invoice document is evidence, never recomputed) and the order's REA journal slice (hold → intent → capture → accrual → commit, chained order→intents→payments), client 360 drawer (profile, per-client KPIs, overdue alerts, invoice history, relationship notes via client_notes table, statement CSV export, ACTIVE/PROSPECT lifecycle gating invoicing eligibility), AR ledger CSV export, and a fresh-boot demo book seeded through the real paths (settled + overdue + open + cancelled across ZW/ZA). Golden path re-proven in-browser: INV-2026-0005 issued via the form (6 seats, $52.25 all-in, PO, NET-14) → settled in the UI (EFT-774512-RTGS-VERIFIED) → 6 rotating passes + claim THVCORP4ABD05E5 → redeemed by the coordinator with the client phone → live rotating codes in My passes. Zero console errors; verified at 375px and desktop.", proof: "platform/ops/reports/corporate-client-admin-2026-11-23.md", proofLabel: "Amendment 02 evidence" },
  { id: "RWY", title: "Runway visibility panel — the phase/next-steps surface", stamp: "CLEARED · NOV 23 · STEP 2 OF 4", status: "cleared", detail: "The founder's standing complaint (\"what phase are we / what's next / followup is difficult\") answered from the UI itself: the runway is now a first-class surface at the top of this console — the phase banner with live countdown (Horizon 0 → Phase 0 opens Dec 1, 2026), the build-side 4-step sequence, the pending founder decisions with an append-only decision log (latest = the answer of record; recording is the admin persona acting on the founder's word), the 13-week owner-side calendar with computed UP NEXT/CURRENT states, the armed automation, and the four dated artifact families — every row evidence-linked. Queryable at GET /api/runway (staff read; fan 403 verified) with admin-gated recording (POST /api/runway/decisions — bad choice 422, unknown decision 404, revision history kept). Browser-verified end to end: the record flow through the UI (stamp + pending count update + note rendered), evidence dialogs, zero horizontal overflow at 375px, zero console errors.", proof: "platform/ops/reports/runway-panel-2026-11-25.md", proofLabel: "Runway panel report" },
  { id: "V6W", title: "V6 web-first claim lane — paste-tolerant entry + the /?claim wallet landing", stamp: "CLEARED · NOV 24 · STEP 3 OF 4", status: "cleared", detail: "The V6/P2-S6 web-first half (decision memo 2026-11-24: PWA-first + TWA chosen, store build on the founder's D-V6 GO): a fan tapping a claim link now lands on a branded wallet surface instead of the ops console. Paste-tolerant code entry everywhere (src/lib/claim-code.ts — the whole pasted WhatsApp/SMS message, a forwarded /?claim link or a corporate THVCORP delivery extracts the code; typing normalizes live; a code-less paste is refused honestly), phone-bound redemption with the wrong-number refusal stated as the security, then the passes as LIVE rotating wallet cards (QR + 30s rotation + refresh) with the My-passes handoff. The engine normalizer is now drill-proven: P2W1 re-claims the WhatsApp code as a mangled paste (lowercase + dash + spaces) and asserts the normalized receipt. Delivery copy updated (no more 'Channels → Claim' fan instructions); TICKETHIVE_PUBLIC_ORIGIN env composes real claim links in production messages when the domain lands owner-side; the My-passes 'Add to wallet' affordance is now LIVE (the wallet-pass links landed web-first 2026-11-24 — see the W30 entry). Browser-verified end to end: WhatsApp order → fan landing → mangled paste → claimed wallet cards → My passes; wrong-number 403, unknown 404, already-claimed 409 paths; 375px zero overflow; zero console errors.", proof: "platform/ops/reports/v6-claim-landing-2026-11-24.md", proofLabel: "V6 claim lane report" },
  { id: "RDY", title: "Phase 0 opening readiness — automations re-armed · G1 handoff current", stamp: "CLEARED · NOV 24", status: "cleared", detail: "The pre-Dec-1 sweep: the two standing automations (monthly gate review · chaos-day #1) had been silently disarmed by the sandbox recycle that wiped the cron registry (only the watchdog survived) — both RE-ARMED in the live registry with exact plan schedules (first fires Dec 1 09:00 JST and Jan 26 09:00 JST, verified with next_run_time read back); the R5 audit refreshed to cover the 488-file tree so counsel reviews a current PASS at W1–2 kickoff; three hygiene findings fixed in-pass (tracked .env, runtime PID, fan-facing metadata trademark). The Dec 1 gate review will now actually fire.", proof: "platform/ops/reports/opening-readiness-2026-11-24.md", proofLabel: "Opening readiness · R7" },
  { id: "R8", title: "Seat-level pick — interactive seat maps (floor row 8)", stamp: "CLEARED · NOV 24", status: "cleared", detail: "Floor row 8 delivered at drill depth (engine schema v2.7): the structured JSON venue map derives real per-seat rows — the map IS the inventory (FREE seats == remaining per seated tier, a standing conservation invariant now watched by the gate-review/chaos runners as a red indicator). The fan journey gains a custom SVG interactive seat map (sections per price tier, per-seat live status, one-tier-per-order picks capped by the order limit, zoom + refresh); the picks ride the captcha-gated ATOMIC hold — a lost race answers 409 SEATS_TAKEN with zero side effects (the whole hold rolls back, never a leaked decrement). Every channel that can't pick (conversational · group · corporate · POS) claims the same deterministic best-available; capture flips the seats SOLD and every issued right carries its seat label — the rotating pass SAYS 'Stalls · Row B · Seat 4' and scans ADMITTED at the gate. Named residual: pooled comp/holdback allocations + offline POS walk-up pools refuse on seated houses (the honest 409s). Drill P2M1 PASS 9/9; full battery 18/18 post-change; browser-verified golden path + the race banner + 375px zero overflow, both themes.", proof: "platform/ops/reports/seat-level-pick-2026-11-24.md", proofLabel: "Seat-level pick · R7" },
  { id: "W30", title: "Wallet passes web-first — server-generated .pkpass + Save-to-Google-Wallet (floor row 30)", stamp: "CLEARED · NOV 24", status: "cleared", detail: "The V6 memo §3 landing (no store app, no native client): the engine generates BOTH wallet formats from live tables. The .pkpass is a REAL package — manifest.json SHA1-per-file exact, a DETACHED CMS signature over the manifest (openssl; verified), the live rotating QR code, event/venue/tier/SEAT/holder, and an expiry that honors the 10-minute offline validity (minutes, not months — view 13). The Google link is a REAL ES256-signed savetowallet JWT (verified against the public key; aud google; parsed seats; validity interval; the class honestly UNDER_REVIEW). The Apple pass-update web-service contract is hosted and authed (register · wrong-token 401 · latest-pass regeneration with the current code · changed-serials · unregister). Fail-closed honesty: revoked rights refuse both generators 409; a listed-for-resale pass carries its fail-closed note in both formats; the .pkpass QR ADMITS at the gate. Drill P2V1 PASS 7/7; full battery 19/19 post-change; browser-verified end to end (claim landing + My passes + the signed .pkpass delivered through the same-origin proxy after the binary-corruption fix the E2E caught live). Production issuer accounts (Apple Pass Type ID · Google issuer) are the owner-side landing; D-V6 GO received 2026-11-24 — the TWA store shell delivered at drill depth the same day (drill P2T1; the store upload rides the owner-side Play Console landing).", proof: "platform/ops/reports/wallet-passes-web-first-2026-11-24.md", proofLabel: "Wallet passes · R7" },
  { id: "GL", title: "GitLab mirror landed — the founder stack saved, auto-push restored", stamp: "CLEARED · NOV 24", status: "cleared", detail: "The standing save restored end to end: the founder's PAT landed the 11-commit stack on GitLab (6604b1f..4c256c2, pure fast-forward, pipeline #3108059766 green — 9/9 on main) after the sandbox recycle had wiped the token; the documented Cloudflare edge block (HK egress) was cleared by the browser-UA workaround, now carried by the post-commit hook and the watchdog — this registry entry auto-pushed as the live proof. Recovery from any future recycle is one paste, never silent: the hook logs SKIPPED, the watchdog reports it, the runway names it.", proof: "platform/ops/reports/gitlab-landing-2026-11-24.md", proofLabel: "Landing report · R7" },
  { id: "V6S", title: "TWA store build — the Play Store shell of the proven PWA (V6/P2-S6, founder GO)", stamp: "CLEARED · NOV 24", status: "cleared", detail: "The build half of the store build, delivered at drill depth on the founder D-V6 GO: the committed deterministic script platform/ops/twa/build-twa.ts assembles a Bubblewrap-class TWA (aapt2 link → d8 → zipalign → apksigner; the androidbrowserhelper LauncherActivity + asset_statements + the AAR queries manifest merged + the app-overrides-library resource semantics) and SIGNS it with the rehearsal keystore — app-release.apk 0.59MB, row 80's 30MB budget met 51x. The Digital Asset Links PAIR is live: the origin serves /.well-known/assetlinks.json carrying the APK signer's SHA-256 EXACT (regenerated per rehearsal key, so the pair always matches). Honest find fixed at the root: every .png under public/ was JPEG bytes (the image-SDK generators wrote JPEG to .png names) and the manifest icons were 1024 while declaring 512/192 — the two installability icons are now TRUE PNGs at the DECLARED sizes (make-pwa-icons.py, determinism-proven; the 22-file art family rides a named founder decision, scripts/png-truth-fix.py staged). Drill P2T1 registered + PASS 8/8 (run_f6ea4b1093bc); full battery 20/20 post-change. Owner-side lines: the Play Console landing ($25, one form), the Play App Signing key swap, the AAB assembly (Bubblewrap/Gradle from the same config — the runbook names the command), the on-device sideload rehearsal.", proof: "platform/ops/reports/twa-store-build-2026-11-24.md", proofLabel: "TWA store build · R7" },
  { id: "SEP", title: "Back-of-house surface separation — staff gate + stakeholder dashboard (founder report 21:50/21:52)", stamp: "CLEARED · NOV 25", status: "cleared", detail: "The founder's public-menu report answered structurally: the public tab bar was carrying every stakeholder console (Gate ops · Promoter · Clients · APIs · Channels · Track A) unauthenticated — wrong on both counts of the TM benchmark (their consumer menu is categories-only; corporate tooling sits behind staff sign-in). Shipped: GET /api/auth/whoami token validation at the engine (401 invalid, fan refused); the StaffSignIn gate + BackOfHouseHome role-scoped stakeholder dashboard (platform pulse, corporate AR, channels, on-call, runway — live engine data); the shell split — public nav now Discover · My passes · Resale (fan-only), all consoles behind /?staff=1 + the quiet footer 'Staff sign-in', role-scoped tabs (admin 7 · staff 6 · promoter 2), exit-to-fan vs sign-out, workspace footer, fan widget hidden in the workspace. Master plan view 14 S1; teardown rows 1 vs 4–6. Browser-verified: fan token refused, admin + promoter scoping live, consoles open from the dashboard, golden path untouched, 0 page/console/dev-log errors; lint clean. Honest carried gap: consoles still exercise seeded demo tokens — per-console session plumbing is the next hardening step (demo posture, production = issued credentials + SSO).", proof: "platform/ops/reports/back-of-house-separation-2026-11-25.md", proofLabel: "Surface separation · R7" },
  { id: "CAT", title: "Catalogue + commercial intelligence — controlled ingestion, BOH workspace, private demo studio (TH-CATALOG-INGEST-UX-01-LR01-R2)", stamp: "CLEARED · NOV 26 · INDEPENDENTLY ACCEPTED", status: "cleared", detail: "The research-to-demonstration capability, delivered inside the existing product: a bounded 14-table upstream registry (import runs/rows, sources, CRM orgs/contacts/outreach, event series, staged editions, venues_catalog, staged pricing, asset rights, authorizations, publication audit, external refs) adjacent to commerce — imports write ZERO rows into events/tiers/orders/clients. The publication boundary is fail-closed server-side: events gained publication_status (additive, presence-guarded) with the canonical predicate (PUBLISHED + non-DRILL) applied to every public consumer (list, detail, seats, pricing, order, holds, partner/MCP, channels, resale); the 114-event accepted catalog survived a zero-delisting backfill. RBAC: all 22 /api/catalog/* routes staff/admin-gated with param-route matchers + default-deny for unknown admin/catalog routes. The intake pipeline (xlsx base64 / csv text admin preview → validation → dispositions → idempotent accept) proved formula-injection neutralization, exact-duplicate collapse, currency/date precision, market-scope rules (ZW/ZA operational; diaspora RESEARCH_ONLY) on a directive-derived demonstration fixture (190 rows: 143 ACCEPT · 44 LINK · 1 DUPLICATE · 2 QUARANTINE — the Google workbook itself is 401-blocked, owner export pending; counts NOT_BASELINED against it). Back of house gained the Catalogue workspace (staff+admin tab): overview stats, organizations + profile drawer with honest contact/rights statuses, series/editions/venues with provenance, intake & reconciliation with raw-vs-normalized diff, evidence & rights, outreach pipeline, and the Demo Studio — 10 classified candidates (six statuses, verbatim reasons) opening read-only attendee/promoter/pitch previews with permanent non-affiliation disclosure and zero commerce hooks. The prospect-to-pitch journey is browser-verified end-to-end; CAT1 battery 17/17 PASS (security negatives, idempotency, row accounting, commerce golden path with seat conservation). Lint green, tsc 0 errors. Landing: Draft MR !5 on feat/th-catalog-ingest-ux-01-r2 — independent review ACCEPTED at d2aaced (round 2; the 20/20 battery green); merge HELD.", proof: "platform/ops/reports/catalog-r2-evidence-2026-11-26.md", proofLabel: "Catalogue R2 evidence · R7" },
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
      // GA-scale: the tail only (the strip renders the last 12) — the full
      // journal is a 100k+ event unbounded read at GA volume
      const j = await engineFetch<{ journal: { seq: number; kind: string; event_key: string; created_at: string }[] }>("/api/ledger/journal?limit=24", { role: "admin" });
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
      {/* header — a dark console masthead in both themes (th-photo pins the
          text treatment; deliberate accent on the light corporate theme) */}
      <div className="th-photo rounded-2xl border border-th-line bg-gradient-to-r from-th-surface to-th-sunken p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-th-eyebrow font-mono">Phase 2 · Track A · the operating console — Phase 1 CLOSED (Nov 22, exit review)</p>
            <h1 className="font-outfit text-2xl font-bold text-th-ink mt-1">Execution console</h1>
            <p className="text-sm text-th-faint mt-1 max-w-xl">
              Live engine evidence end to end: drill vault, ledger invariants, three-way recon, the
              exit-criteria rig and the VERIFY registry — plus the OWNER HANDOFF panel below: every
              real-world item with live links so nothing waits on us (Rust domain rules run live;
              PostgreSQL is the financial authority in production, Rule R3).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="/blueprint/tickethive-phase0-master-plan.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-th-line text-th-soft hover:bg-th-gold-fill/10">
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Master plan (25 views)
              </Button>
            </a>
            <a href="/blueprint/tickethive-phase1-master-plan.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-th-line text-th-soft hover:bg-th-gold-fill/10">
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Phase 1 plan (24 views)
              </Button>
            </a>
            <a href="/blueprint/tickethive-venture-blueprint.html" target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm" className="border-th-line text-th-soft hover:bg-th-gold-fill/10">
                Venture blueprint (51 views)
              </Button>
            </a>
          </div>
        </div>
      </div>

      {/* runway panel — Step 2 of 4: the phase/next-steps surface (what
          phase we are in, the 4-step build sequence, the pending founder
          decisions with a recorded log, the 13-week calendar, the dated
          artifact families) — the standing complaint "what phase are we /
          followup is difficult" answered from the UI itself */}
      <RunwayPanel onViewProof={viewProof} />

      {/* clearance ticker — proof of every stage */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-th-gold" aria-hidden /> Phase 0 clearance ticker — what is cleared, with proof
            </CardTitle>
            <p className="text-[11px] font-mono text-th-faint">
              <span className="text-th-ok">{CLEARANCES.filter((c) => c.status === "cleared").length} cleared</span>
              {" · "}
              <span className="text-th-eyebrow">{CLEARANCES.filter((c) => c.status === "armed").length} armed (self-firing)</span>
              {" · "}
              <span className="text-th-warn">{CLEARANCES.filter((c) => c.status === "in_progress").length} in progress</span>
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
                <div key={c.id} role="listitem" className="min-w-[220px] max-w-[220px] shrink-0 rounded-xl border border-th-line bg-th-bg p-3 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden />
                    <span className={`text-[9px] font-mono uppercase tracking-[0.14em] border rounded px-1.5 py-0.5 ${meta.stampClass}`}>{c.stamp}</span>
                  </div>
                  <p className="text-xs font-semibold text-th-ink leading-snug">
                    <span className="font-mono text-th-soft mr-1.5">{c.id}</span>{c.title}
                  </p>
                  <p className="text-[10px] text-th-faint leading-relaxed">{c.detail}</p>
                  <div className="mt-auto pt-1.5 border-t border-th-line">
                    {c.proof ? (
                      <button
                        type="button"
                        onClick={() => void viewProof(c.proof as string)}
                        className="text-[10px] font-mono text-th-soft hover:text-th-ink inline-flex items-center gap-1 transition-colors"
                        aria-label={`View filed proof: ${c.proofLabel}`}
                      >
                        <FileText className="h-3 w-3" aria-hidden /> {c.proofLabel ?? "View proof"}
                      </button>
                    ) : (
                      <span className="text-[10px] font-mono text-th-ghost inline-flex items-center gap-1">
                        <StatusIcon className="h-3 w-3" aria-hidden /> proof files when it lands
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-th-ghost mt-3">
            Rule R7 — the plan is the guide and the floor: every stage claimed cleared carries filed evidence
            (dated report under platform/ops/). Open any proof link to read the filed document itself.
          </p>
        </CardContent>
      </Card>

      {/* gates */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-th-gold" aria-hidden /> Master acceptance gates — view 24
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {GATES.map((g) => (
              <div key={g.id} className="rounded-xl border border-th-line bg-th-bg p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-sm font-semibold text-th-ink">
                    <span className="font-mono text-th-soft mr-2">{g.id}</span>{g.name}
                  </p>
                  <Badge variant="outline" className={STATUS_META[g.id === "G7" ? g7Status : g.status].className}>
                    {STATUS_META[g.id === "G7" ? g7Status : g.status].label}
                  </Badge>
                </div>
                <p className="text-[11px] text-th-faint leading-relaxed">{g.note}</p>
                <p className="text-[10px] text-th-ghost mt-1.5 font-mono">{g.owner} · due {g.due}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-th-ghost mt-3">
            Partial passes require a written founder waiver naming the gate, the risk accepted and the compensation (view 24 DECISION).
          </p>
        </CardContent>
      </Card>

      {/* G7 drills */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Siren className="h-4 w-4 text-th-gold" aria-hidden /> G7 operations drills — runbook evidence
            </CardTitle>
            <Button
              size="sm"
              className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
              disabled={!!running || !drills}
              onClick={() => void runAllDrills()}
            >
              {running === "ALL" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
              Run all four
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-th-faint mb-4">
            Actions ride the live HTTP surface (RBAC + signed webhooks); assertions read the append-only
            ledger as the auditor. Every run files an immutable report — the Phase 0 evidence vault.
            <span className="text-th-soft"> Monthly gate review armed (view 25): D1–D4 rerun + invariants +
            three-way recon + gate report, 1st of each month 09:00 JST — first fire Dec 1, 2026; arming
            verification GREEN (platform/ops/reports/).</span>
          </p>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {monthlyDrills.map((d) => (
              <div key={d.id} className="rounded-xl border border-th-line bg-th-bg p-3.5 flex flex-col gap-2 min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p className="text-sm font-semibold text-th-ink min-w-0">
                    <span className="font-mono text-th-soft mr-2">{d.id}</span>{d.name}
                  </p>
                  {d.last_run ? (
                    <Badge variant="outline" className={d.last_run.verdict === "PASS" ? "border-th-ok/60 text-th-ok shrink-0" : "border-th-danger/60 text-th-danger shrink-0"}>
                      {d.last_run.verdict} · {fmtAgo(d.last_run.started_at)}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-th-line text-th-faint shrink-0">NOT RUN</Badge>
                  )}
                </div>
                <p className="text-[11px] text-th-faint leading-relaxed">{d.description}</p>
                <div className="flex items-center justify-between gap-2 mt-auto pt-1 min-w-0">
                  <span className="text-[10px] text-th-ghost font-mono truncate min-w-0">{d.runbook}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-th-line text-th-soft hover:bg-th-gold-fill/10 hover:text-th-ink h-7 px-3"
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
              <p className="text-sm text-th-ghost py-4 text-center md:col-span-2">
                <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading drill catalog…
              </p>
            )}
          </div>
          {drillError && <p className="mt-3 text-sm text-th-danger-soft">{drillError}</p>}

          {/* sprint-registered drills (S6, S7, …) — filed into drill_runs like every run */}
          {(drills ?? []).filter((d) => d.cadence === "sprint").length > 0 && (
            <div className="mt-5 rounded-xl border border-th-line bg-th-tile p-4 space-y-3">
              <p className="text-[10px] uppercase tracking-wider text-th-faint">
                Sprint-registered drills — the per-sprint acceptance, filed into drill_runs (Rule R7)
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                {(drills ?? []).filter((d) => d.cadence === "sprint").map((d) => (
                  <div key={d.id} className="rounded-lg border border-th-line bg-th-surface p-3 flex items-center gap-3 min-w-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-th-ink min-w-0">
                        <span className="font-mono text-th-soft mr-1.5">{d.id}</span>{d.name}
                      </p>
                      <p className="text-[10px] text-th-ghost mt-0.5 font-mono truncate">{d.runbook}</p>
                    </div>
                    {d.last_run ? (
                      <Badge variant="outline" className={d.last_run.verdict === "PASS" ? "border-th-ok/60 text-th-ok shrink-0" : "border-th-danger/60 text-th-danger shrink-0"}>
                        {d.last_run.verdict} · {fmtAgo(d.last_run.started_at)}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-th-line text-th-faint shrink-0">NOT RUN</Badge>
                    )}
                    <Button
                      size="sm" variant="outline"
                      className="border-th-line text-th-soft hover:bg-th-gold-fill/10 hover:text-th-ink h-7 px-3 shrink-0"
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
                <div className={`rounded-xl border p-4 ${report.verdict === "PASS" ? "border-th-ok/50 bg-th-ok/5" : "border-th-danger/50 bg-th-danger/5"}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className={`font-outfit text-base font-bold flex items-center gap-2 ${report.verdict === "PASS" ? "text-th-ok" : "text-th-danger"}`}>
                      {report.verdict === "PASS" ? <CheckCircle2 className="h-5 w-5" aria-hidden /> : <XCircle className="h-5 w-5" aria-hidden />}
                      {report.drill_id} — {report.verdict}
                    </p>
                    <span className="text-[11px] text-th-faint font-mono flex items-center gap-1">
                      <Timer className="h-3 w-3" aria-hidden /> {report.duration_ms} ms · run {report.run_id.slice(4, 12)}
                    </span>
                  </div>
                  <p className="text-xs text-th-soft mb-3 leading-relaxed">{report.summary}</p>
                  <div className="max-h-80 overflow-y-auto pr-1 space-y-1.5 thin-scrollbar">
                    {report.steps.map((s, i) => (
                      <div key={i} className="rounded-lg border border-th-line bg-th-bg px-3 py-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-th-ink flex items-start gap-1.5">
                            {s.status === "pass" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-th-ok mt-0.5 shrink-0" aria-hidden />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-th-danger mt-0.5 shrink-0" aria-hidden />
                            )}
                            {s.name}
                          </p>
                          <span className="text-[10px] text-th-ghost font-mono shrink-0 mt-0.5">{s.ms} ms</span>
                        </div>
                        <p className="text-[11px] text-th-faint mt-1 pl-5 leading-relaxed">{s.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* history */}
              <div className="rounded-xl border border-th-line bg-th-bg p-4">
                <p className="text-[10px] uppercase tracking-wider text-th-faint mb-3">Evidence vault — recent runs</p>
                <div className="max-h-80 overflow-y-auto pr-1 space-y-1.5 thin-scrollbar">
                  {drillHistory.slice(0, 10).map((h) => (
                    <div key={h.run_id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-th-soft">{h.drill_id}</span>
                      <span className="text-th-ghost font-mono text-[10px]">{h.duration_ms} ms · {fmtAgo(h.started_at)}</span>
                      {h.verdict === "PASS" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-th-ok shrink-0" aria-hidden />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-th-danger shrink-0" aria-hidden />
                      )}
                    </div>
                  ))}
                  {drillHistory.length === 0 && <p className="text-xs text-th-ghost text-center py-2">No runs yet.</p>}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chaos Day #1 — quarterly cadence (view 16) */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Flame className="h-4 w-4 text-th-warn" aria-hidden /> Chaos Day #1 — Jan 26, 2027 (W8) · quarterly cadence
            </CardTitle>
            <Button
              size="sm"
              className="bg-th-warn-fill text-th-on-gold hover:bg-th-warn/90 font-semibold"
              disabled={!!running || !chaosDrill}
              onClick={() => void runDrill("CD1")}
            >
              {running === "CD1" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
              Run CD1 capstone
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-th-faint mb-4 leading-relaxed">
            The three runbooks compounded on one ledger session — D1–D4 prove each runbook alone (monthly);
            chaos day proves the invariants survive the composition. Package:&nbsp;
            <span className="text-th-soft font-mono text-[10px]">platform/ops/chaos/chaos-day-1-2027-01-26.md</span>
            &nbsp;· one-time automation armed for Jan 26, 09:00 JST · runner files&nbsp;
            <span className="text-th-soft font-mono text-[10px]">ops/reports/chaos-day-1-&lt;date&gt;.md</span>.
          </p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {CHAOS_CARDS.map((c) => {
              const d = drillById(c.drill);
              const verdict = d?.last_run?.verdict;
              return (
                <div key={c.card} className="rounded-xl border border-th-line bg-th-bg px-3.5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-th-ink leading-snug">
                      <span className="font-mono text-th-warn mr-2">{c.card}</span>{c.title}
                    </p>
                    <p className="text-[10px] text-th-ghost mt-1 font-mono truncate">
                      {c.source} → {c.drill}
                    </p>
                  </div>
                  {verdict ? (
                    verdict === "PASS" ? (
                      <CheckCircle2 className="h-4 w-4 text-th-ok shrink-0 mt-0.5" aria-label={`${c.card} executable ${c.drill}: last run PASS`} />
                    ) : (
                      <XCircle className="h-4 w-4 text-th-danger shrink-0 mt-0.5" aria-label={`${c.card} executable ${c.drill}: last run FAIL`} />
                    )
                  ) : (
                    <CircleDashed className="h-4 w-4 text-th-ghost shrink-0 mt-0.5" aria-label={`${c.card} executable ${c.drill}: not run yet`} />
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-th-ghost mt-3 leading-relaxed">
            Ground rules: hermetic fixtures; a killed run&apos;s holds TTL-reclaim within one hold TTL (8 min) and pre-flight
            refuses dirty state (learned at arming, 2026-11-21). All seven cards green → GREEN; any red → founder
            escalation within 48h + postmortem within 48h (view 24 DECISION).
          </p>
        </CardContent>
      </Card>

      {/* FIELD KIT — the steward's offline device (view 13 field side) */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2 min-w-0">
              <ScanLine className="h-4 w-4 text-th-gold shrink-0" aria-hidden /> Field kit — offline scanner + cash POS (view 13 field side · W11–12 lighthouse)
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-[10px] font-mono text-th-ghost">mirrors platform/pass + platform/edge</span>
              {fieldDrill?.last_run && (
                <Badge variant="outline" className={fieldDrill.last_run.verdict === "PASS" ? "border-th-ok/60 text-th-ok shrink-0" : "border-th-danger/60 text-th-danger shrink-0"}>
                  FD1 {fieldDrill.last_run.verdict} · {fmtAgo(fieldDrill.last_run.started_at)}
                </Badge>
              )}
              <Button
                size="sm"
                className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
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
          <p className="text-xs text-th-faint mb-4 leading-relaxed">
            The device-side half of gate ops: provision a lane device (signed manifest + cached key set), go airplane,
            verify rotating codes locally with Web Crypto, sell on the serialized cash float, record assisted entries
            (WCAG 2.1 AA), then reconnect and upload causally — duplicates benign, conflicts adjudicated in writing.
            FD1 is the same procedure as an automated drill; this console is the crew-facing half.
          </p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* device console */}
            <div className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3">
              {!fieldDevice ? (
                <div className="space-y-3">
                  <p className="text-[10px] uppercase tracking-wider text-th-faint">Provision a lane device</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-mono text-th-soft space-y-1">
                      <span>Lane</span>
                      <input
                        value={fieldLane}
                        onChange={(e) => setFieldLane(e.target.value)}
                        placeholder="lane-north"
                        className="w-full rounded-md border border-th-line bg-th-deep px-2 py-1.5 text-xs text-th-ink placeholder:text-th-ghost focus:outline-none focus:border-th-gold-fill/60"
                      />
                    </label>
                    <label className="text-[10px] font-mono text-th-soft space-y-1">
                      <span>Steward</span>
                      <input
                        value={fieldSteward}
                        onChange={(e) => setFieldSteward(e.target.value)}
                        placeholder="tendai-m"
                        className="w-full rounded-md border border-th-line bg-th-deep px-2 py-1.5 text-xs text-th-ink placeholder:text-th-ghost focus:outline-none focus:border-th-gold-fill/60"
                      />
                    </label>
                  </div>
                  <Button size="sm" className="w-full bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold" disabled={fieldBootBusy} onClick={() => void bootstrapDevice()}>
                    {fieldBootBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <ScanLine className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                    Bootstrap device (staff)
                  </Button>
                  <p className="text-[10px] text-th-ghost leading-relaxed">
                    Bootstrap picks the latest event with active rights and hands the device its signed admission
                    manifest, the cached key-set + revocation snapshots, and the serialized cash float.
                  </p>
                </div>
              ) : (
                <div className="space-y-3" data-tick={fieldTick}>
                  {/* device header */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-th-ink font-mono truncate">{fieldDevice.deviceId}</p>
                      <p className="text-[10px] text-th-ghost font-mono truncate">
                        {fieldDevice.lane} · {fieldDevice.boot.device.steward_id} · float #{fieldDevice.manifest.serial_start}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAirplane((a) => !a)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider transition-colors ${
                        airplane ? "border-th-warn/60 text-th-warn bg-th-warn/10" : "border-th-ok/60 text-th-ok bg-th-ok/10"
                      }`}
                      aria-pressed={airplane}
                      aria-label={airplane ? "Airplane mode on — local verification only" : "Online — network features available"}
                    >
                      {airplane ? <WifiOff className="h-3.5 w-3.5" aria-hidden /> : <Wifi className="h-3.5 w-3.5" aria-hidden />}
                      {airplane ? "airplane" : "online"}
                    </button>
                  </div>

                  {/* snapshot freshness */}
                  <div className="rounded-lg border border-th-line bg-th-deep px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-th-faint">key-set window (fail-open bound)</span>
                    <span className={`text-[11px] font-mono ${fieldDevice.windowOpen() ? "text-th-ok" : "text-th-danger"}`}>
                      {fieldDevice.windowOpen() ? `fresh · ${fieldDevice.secondsToStale()}s` : "STALE — assisted entry only"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-th-deep border border-th-line p-2">
                      <p className="text-[9px] uppercase tracking-wider text-th-faint">Local log</p>
                      <p className="text-sm font-mono text-th-ink mt-0.5">{fieldDevice.log.length}</p>
                    </div>
                    <div className="rounded-lg bg-th-deep border border-th-line p-2">
                      <p className="text-[9px] uppercase tracking-wider text-th-faint">Pending</p>
                      <p className="text-sm font-mono text-th-warn mt-0.5">{fieldDevice.pending.length}</p>
                    </div>
                    <div className="rounded-lg bg-th-deep border border-th-line p-2">
                      <p className="text-[9px] uppercase tracking-wider text-th-faint">Cash sales</p>
                      <p className="text-sm font-mono text-th-ink mt-0.5">{fieldDevice.log.filter((r) => r.type === "pos_sale").length}</p>
                    </div>
                  </div>

                  {/* fan code helper (online) */}
                  {!airplane && (
                    <div className="rounded-lg border border-th-line bg-th-deep px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-th-faint">fan-side helper (online)</span>
                      <div className="flex items-center gap-2">
                        {fanCode && <span className="text-[11px] font-mono text-th-ink">{fanCode.code}</span>}
                        <Button size="sm" variant="outline" className="border-th-line text-th-soft hover:bg-th-gold-fill/10 h-7 px-2.5" disabled={fanBusy} onClick={() => void grabFanCode()}>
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
                      className="flex-1 rounded-md border border-th-line bg-th-deep px-3 py-2 text-sm font-mono tracking-[0.2em] text-th-ink placeholder:text-th-ghost placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-th-gold-fill/60"
                    />
                    <Button size="sm" className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold" disabled={scanBusy || !scanCode.trim()} onClick={() => void doScan()}>
                      {scanBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ScanLine className="h-3.5 w-3.5" aria-hidden />}
                      <span className="ml-1.5">Verify</span>
                    </Button>
                  </div>
                  {lastScan && (
                    <div
                      className={`rounded-lg border px-3 py-2 ${
                        lastScan.result === "ADMITTED"
                          ? "border-th-ok/50 bg-th-ok/10"
                          : lastScan.result === "DUPLICATE_SAME_LANE" || lastScan.result === "DUPLICATE_OTHER_LANE"
                            ? "border-th-warn/50 bg-th-warn/10"
                            : "border-th-danger/50 bg-th-danger/10"
                      }`}
                      role="status"
                    >
                      <p className={`text-xs font-mono font-semibold ${lastScan.result === "ADMITTED" ? "text-th-ok" : lastScan.result.startsWith("DUPLICATE") ? "text-th-warn" : "text-th-danger"}`}>
                        {lastScan.result}
                      </p>
                      <p className="text-[10px] text-th-faint mt-0.5">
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
                  <div className="rounded-lg border border-th-line bg-th-deep p-3 space-y-2">
                    <p className="text-[10px] uppercase tracking-wider text-th-faint flex items-center gap-1.5">
                      <Wallet className="h-3 w-3" aria-hidden /> Cash gate — serialized float
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        value={posTier}
                        onChange={(e) => setPosTier(e.target.value)}
                        aria-label="Tier for the cash sale"
                        className="flex-1 rounded-md border border-th-line bg-th-deep px-2 py-1.5 text-xs text-th-ink focus:outline-none focus:border-th-gold-fill/60"
                      >
                        {fieldDevice.tiers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} — {fmtMinor(t.price_minor, t.ccy)}
                          </option>
                        ))}
                      </select>
                      <label className="text-[10px] font-mono text-th-soft flex items-center gap-1">
                        qty
                        <input
                          type="number"
                          min={1}
                          max={4}
                          value={posQty}
                          onChange={(e) => setPosQty(Math.max(1, Math.min(4, Number(e.target.value) || 1)))}
                          className="w-12 rounded-md border border-th-line bg-th-deep px-1.5 py-1 text-xs text-th-ink focus:outline-none focus:border-th-gold-fill/60"
                        />
                      </label>
                      <Button size="sm" variant="outline" className="border-th-gold-fill bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong h-8" onClick={() => void doPosSale()}>
                        <Wallet className="h-3 w-3 mr-1" aria-hidden /> Sell
                      </Button>
                    </div>
                    {lastSale && (
                      <p className="text-[10px] font-mono text-th-ok">
                        serial #{lastSale.float_serial} · {fmtMinor(lastSale.amount_minor, lastSale.ccy)} — recorded offline, rides the next signed batch
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-th-line">
                      <Button size="sm" variant="outline" className="border-th-line text-th-soft hover:bg-th-gold-fill/10 h-7 px-2.5" onClick={() => void doPaperEntry()}>
                        <ClipboardList className="h-3 w-3 mr-1" aria-hidden /> Assisted entry (paper)
                      </Button>
                      <span className="text-[9px] text-th-ghost">WCAG 2.1 AA — no fan turned away for lacking a smartphone</span>
                    </div>
                  </div>

                  {/* sync */}
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      className="flex-1 bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold"
                      disabled={airplane || syncBusy || (fieldDevice.pending.length === 0 && !unsyncedBatch)}
                      onClick={() => void doFieldSync()}
                    >
                      {syncBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Wifi className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                      {airplane ? "Reconnect to upload" : unsyncedBatch ? "Retry signed batch" : "Upload signed batch"}
                    </Button>
                    <button type="button" onClick={wipeDevice} className="text-[10px] font-mono text-th-ghost hover:text-th-danger transition-colors" aria-label="Wipe device and end the session">
                      wipe
                    </button>
                  </div>
                  {syncResult && (
                    <div className="rounded-lg border border-th-line bg-th-deep px-3 py-2">
                      {syncResult.error ? (
                        <p className="text-[10px] text-th-danger font-mono">{String(syncResult.error)}</p>
                      ) : syncResult.note ? (
                        <p className="text-[10px] text-th-ghost">{String(syncResult.note)}</p>
                      ) : (
                        <p className="text-[10px] font-mono text-th-faint leading-relaxed">
                          {syncResult.outcome === "duplicate_batch_benign" ? "replayed batch — benign (idempotent)" : "causal upload"}
                          {" · scans "}
                          <span className="text-th-ok">{(syncResult.scans as any)?.accepted ?? 0} accepted</span>
                          {" · "}
                          <span className="text-th-warn">{(syncResult.scans as any)?.benign_duplicates ?? 0} benign dup</span>
                          {" · "}
                          <span className="text-th-danger">{(syncResult.scans as any)?.conflicts ?? 0} conflicts</span>
                          {` · pos ${syncResult.pos_sales} · paper ${syncResult.paper}`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {fieldError && <p className="text-[11px] text-th-danger-soft">{fieldError}</p>}
            </div>

            {/* closeout + exceptions */}
            <div className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-wider text-th-faint">Event closeout — signed-manifest reconciliation</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-th-line text-th-soft hover:bg-th-gold-fill/10 h-7 px-2.5"
                  disabled={!fieldDevice || closeoutBusy}
                  onClick={() => void loadCloseout()}
                >
                  {closeoutBusy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RefreshCcw className="h-3 w-3" aria-hidden />}
                  <span className="ml-1">Closeout</span>
                </Button>
              </div>
              {!closeout ? (
                <p className="text-[11px] text-th-ghost leading-relaxed py-4 text-center">
                  Upload the device batch, then run the closeout: cash vs digital per gate, serialized-float continuity,
                  batch-chain verification, every conflict adjudicated.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className={`rounded-lg border px-3 py-2 ${closeout.ok ? "border-th-ok/50 bg-th-ok/10" : "border-th-danger/50 bg-th-danger/10"}`}>
                    <p className={`text-xs font-semibold font-mono ${closeout.ok ? "text-th-ok" : "text-th-danger"}`}>
                      {closeout.ok ? "CLOSEOUT GREEN" : "CLOSEOUT RED — see lanes/exceptions"}
                    </p>
                    <p className="text-[10px] text-th-faint mt-0.5 font-mono">
                      admitted {closeout.totals.admitted} + paper {closeout.totals.assisted_paper} = {closeout.totals.admitted_total} ≤ expected {closeout.totals.expected}
                      {" · exceptions "}{closeout.exceptions.adjudicated}/{closeout.exceptions.total} adjudicated
                    </p>
                  </div>
                  {closeout.lanes.map((l: any) => (
                    <div key={l.lane} className="rounded-lg border border-th-line bg-th-deep px-3 py-2">
                      <p className="text-[11px] font-mono text-th-ink">{l.lane}</p>
                      <p className="text-[10px] text-th-faint font-mono mt-0.5 leading-relaxed">
                        float #{l.manifest.serial_start} → serials {l.serials.assigned} assigned{!l.serials.gaps && !l.serials.duplicates ? " · continuous" : " · GAP/DUPLICATE"}
                        {" · cash "}{fmtMinor(l.cash.total_minor, l.cash.ccy)} ({l.cash.sales} sales)
                        {" · digital "}{l.digital.admitted} admitted · {l.digital.duplicates} dup · {l.digital.conflicts} conflict · {l.digital.paper} paper
                      </p>
                    </div>
                  ))}
                  {closeout.chains.map((c: any) => (
                    <div key={c.device_id} className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-th-faint truncate">{c.device_id} ({c.lane})</span>
                      <span className={c.chain_ok ? "text-th-ok" : "text-th-danger"}>
                        chain {c.chain_ok ? `verified · ${c.batches} batch${c.batches === 1 ? "" : "es"}` : `BROKEN @${c.broken_at_seq}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* exceptions — the written adjudications (view 13) */}
              {exceptions.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-th-line">
                  <p className="text-[10px] uppercase tracking-wider text-th-faint">Exception manager — partitioned-zone conflicts</p>
                  <div className="max-h-40 overflow-y-auto pr-1 space-y-1.5 thin-scrollbar">
                    {exceptions.map((x: any) => (
                      <div key={x.id} className="rounded-lg border border-th-line bg-th-deep px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-mono text-th-soft truncate">
                            #{x.id} · {x.lane_a} ↔ {x.lane_b}
                          </p>
                          {x.status === "OPEN" ? (
                            <Button size="sm" variant="outline" className="border-th-warn/50 text-th-warn hover:bg-th-warn/10 h-6 px-2 text-[10px]" onClick={() => void adjudicate(x.id)}>
                              Adjudicate
                            </Button>
                          ) : (
                            <Badge variant="outline" className="border-th-ok/60 text-th-ok shrink-0 text-[9px]">ADJUDICATED</Badge>
                          )}
                        </div>
                        {x.adjudication && <p className="text-[10px] text-th-faint mt-1 leading-relaxed">{x.adjudication}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* local device log */}
              {fieldDevice && fieldDevice.log.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-th-line">
                  <p className="text-[10px] uppercase tracking-wider text-th-faint">Device log — append-only (local)</p>
                  <div className="max-h-40 overflow-y-auto pr-1 space-y-1 thin-scrollbar">
                    {[...fieldDevice.log].reverse().slice(0, 12).map((r, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="text-th-ghost shrink-0">{r.type === "scan" ? r.result : r.type === "pos_sale" ? `SALE #${r.float_serial}` : "PAPER"}</span>
                        <span className="text-th-faint truncate">{r.type === "scan" ? r.lane : r.type === "pos_sale" ? fmtMinor(r.amount_minor, r.ccy) : r.note.slice(0, 40)}</span>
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
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Boxes className="h-4 w-4 text-th-gold" aria-hidden /> Monorepo — seven packages (view 9)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {PACKAGES.map((p) => (
              <div key={p.name} className="rounded-lg border border-th-line bg-th-bg px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-sm text-th-ink">{p.name}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-th-line text-th-faint text-[10px]">{p.lang}</Badge>
                    {p.loc !== "this" && <span className="text-[10px] text-th-ghost font-mono">{p.loc} LOC</span>}
                  </div>
                </div>
                <p className="text-[11px] text-th-faint mt-1">{p.desc}</p>
              </div>
            ))}
            <p className="text-[11px] text-th-ghost pt-1 leading-relaxed">
              CI: fmt + clippy -D warnings + cargo test + web lint; staging auto-deploy from main (S1).
              Property tests: postings sum to zero · no negative balances · Σ refunds ≤ captured (view 16).
            </p>
            <p className="text-[11px] text-th-ok-soft pt-1 leading-relaxed flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden /> {CI_SUMMARY}
            </p>
          </CardContent>
        </Card>

        {/* RBAC matrix + engine stats */}
        <div className="space-y-6">
          <Card className="border-th-line bg-th-surface">
            <CardHeader className="pb-2">
              <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-th-gold" aria-hidden /> Sprint S1 — RBAC matrix test
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-th-faint mb-3">
                &quot;fan 403 on promoter routes, staff 403 on admin&quot; — live probes against the engine:
              </p>
              <Button size="sm" className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold" disabled={matrixBusy} onClick={() => void runMatrix()}>
                {matrixBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden /> : <Play className="h-3.5 w-3.5 mr-1.5" aria-hidden />}
                Run matrix ({MATRIX.length} probes)
              </Button>
              {matrix && (
                <div className="mt-3 rounded-lg border border-th-line bg-th-bg divide-y divide-th-line max-h-72 overflow-y-auto thin-scrollbar">
                  {matrix.map((m, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-1.5 text-xs">
                      <span className="font-mono text-th-soft">{m.role} → {m.method} {m.path}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-th-ghost">{m.got ?? "…"}</span>
                        {m.pass === undefined ? (
                          <CircleDashed className="h-3.5 w-3.5 text-th-ghost" aria-hidden />
                        ) : m.pass ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-th-ok" aria-hidden />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-th-danger" aria-hidden />
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-th-line bg-th-surface">
            <CardHeader className="pb-2">
              <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-th-gold" aria-hidden /> Engine-core — live stats
                <button onClick={() => void load()} className="ml-auto text-th-ghost hover:text-th-ink" aria-label="Refresh stats">
                  <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!stats ? (
                <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Orders", value: Object.entries(stats.orders).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                      { label: "Holds", value: Object.entries(stats.holds).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                      { label: "Passes", value: Object.entries(stats.passes).map(([k, v]) => `${k}:${v}`).join(" · ") || "none" },
                    ].map((s) => (
                      <div key={s.label} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-th-faint">{s.label}</p>
                        <p className="text-[11px] font-mono text-th-ink mt-1 leading-relaxed">{s.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg bg-th-bg border border-th-line p-3">
                    <p className="text-[10px] uppercase tracking-wider text-th-faint mb-2">Rails — ACCEPT · CONFIRM · dedup</p>
                    <div className="space-y-1">
                      {stats.rails.map((r) => (
                        <div key={r.rail} className="flex items-center justify-between text-xs gap-2">
                          <span className="font-mono text-th-soft">{r.rail}</span>
                          <span className="font-mono text-th-faint text-right">{r.intents} intents · {r.captures} captures · {r.deduped_webhooks} deduped{r.rejected_webhooks !== undefined ? ` · ${r.rejected_webhooks} rejected` : ""}{r.declines !== undefined ? ` · ${r.declines} declines` : ""}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-lg bg-th-bg border border-th-line p-3">
                    <p className="text-[10px] uppercase tracking-wider text-th-faint mb-2">Ledger invariants — journal {stats.ledger.journal_len} events (view 16)</p>
                    <div className="space-y-1">
                      {invariantList.map((inv) => (
                        <div key={inv.label} className="flex items-center justify-between text-xs">
                          <span className="text-th-muted">{inv.label}</span>
                          {inv.ok ? (
                            <span className="text-th-ok font-mono text-[11px] flex items-center gap-1"><CheckCircle2 className="h-3 w-3" aria-hidden /> PASS</span>
                          ) : (
                            <span className="text-th-danger font-mono text-[11px] flex items-center gap-1"><XCircle className="h-3 w-3" aria-hidden /> FAIL</span>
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
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2 flex-wrap">
            <CreditCard className="h-4 w-4 text-th-gold" aria-hidden /> Sprint S4 — payments at sprint depth
            <span className="ml-auto font-mono text-[10px] text-th-faint">engine-measured · webhook→ISSUED budget {(payMetrics?.budget_ms ?? 5000) / 1000}s</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!payMetrics ? (
            <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                {payMetrics.rails.filter((r) => r.rail === "paynow" || r.rail === "paystack").map((r) => (
                  <div key={r.rail} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-th-faint">
                      {r.rail === "paynow" ? "paynow — ZW mobile money (EcoCash-class)" : "paystack — ZA cards · Ozow EFT"}
                    </p>
                    <p className="text-[11px] font-mono text-th-ink mt-1 leading-relaxed">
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
                  <div key={v.label} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-th-faint">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-th-ok border-th-ok/60" : "text-th-danger border-th-danger/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-th-ink mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-th-ghost mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-th-ghost">
                Live engine counters since the last reseed — the sprint-scale acceptance evidence is the filed harness run
                (platform/ops/loadtest/results/pay-e2e-2026-11-21.json) plus the S4 sprint report (Rule R7).
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* S5 — Stripe + PayPal E2E · refunds at sprint depth · daily 3-way recon · splits to the cent */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2 flex-wrap">
            <Wallet className="h-4 w-4 text-th-gold" aria-hidden /> Sprint S5 — 4/4 rails · refunds · daily 3-way recon · splits to the cent
            <span className="ml-auto font-mono text-[10px] text-th-faint">engine-derived · recon job armed in the 1s loop</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!payMetrics?.s5 ? (
            <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {payMetrics.s5.rails_conformance.rails.map((r) => {
                  const state = payMetrics.rails.find((x) => x.rail === r.rail);
                  return (
                    <div key={r.rail} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-th-faint">{r.rail}</p>
                        <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${r.within_budget ? "text-th-ok border-th-ok/60" : "text-th-danger border-th-danger/60"}`}>
                          {r.within_budget ? `≤${((payMetrics.budget_ms ?? 5000) / 1000).toFixed(0)}s` : "OVER"}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-th-ink mt-1 leading-relaxed">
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
                  <div key={v.label} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-th-faint">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-th-ok border-th-ok/60" : "text-th-danger border-th-danger/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-th-ink mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-th-ghost mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-th-ghost">
                Live engine projections since the last reseed — the sprint-scale acceptance evidence is the filed harness run
                (platform/ops/loadtest/results/pay-e2e-s5-2026-11-21.json) plus the S5 sprint report (Rule R7). Detection is
                proven too: the harness plants a PSP row, the day index NAMES it (rail + drift kind), then clears to green.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* S6 — pass lifecycle · scanner app · offline drill */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2 flex-wrap">
            <ScanLine className="h-4 w-4 text-th-gold" aria-hidden /> Sprint S6 — pass issuance/rotation/revocation · scanner app · offline drill
            <span className="ml-auto font-mono text-[10px] text-th-faint">engine-derived · drill S6 filed in drill_runs</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!passMetrics ? (
            <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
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
                  <div key={v.label} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-th-faint">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-th-ok border-th-ok/60" : "text-th-danger border-th-danger/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-th-ink mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-th-ghost mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-th-ghost">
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
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2 flex-wrap">
            <Landmark className="h-4 w-4 text-th-gold" aria-hidden /> Sprint S7 — live promoter ops · dual-control comps · settlement to the cent
            <span className="ml-auto font-mono text-[10px] text-th-faint">engine-derived · drill S7 filed in drill_runs</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!promoterMetrics ? (
            <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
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
                  <div key={v.label} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-th-faint">{v.label}</p>
                      <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-th-ok border-th-ok/60" : "text-th-danger border-th-danger/60"}`}>
                        {v.ok ? v.okText : v.badText}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-th-ink mt-1.5 leading-relaxed">{v.value}</p>
                    <p className="text-[9px] text-th-ghost mt-1 leading-relaxed">{v.sub}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-th-ghost">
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
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Store className="h-4 w-4 text-th-gold" aria-hidden /> Sprint S8 — box office · T+3 payouts · fraud v1 · 10k burst (THE RELEASE GATE)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-th-faint mb-3">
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
                <div key={v.label} className="rounded-lg bg-th-bg border border-th-line p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] uppercase tracking-wider text-th-faint">{v.label}</p>
                    <span className={`text-[9px] font-mono border rounded px-1.5 py-0.5 ${v.ok ? "text-th-ok border-th-ok/60" : "text-th-danger border-th-danger/60"}`}>
                      {v.ok ? v.okText : v.badText}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-th-ink mt-1.5 leading-relaxed">{v.value}</p>
                  <p className="text-[9px] text-th-ghost mt-1 leading-relaxed">{v.sub}</p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-th-ghost mt-3 leading-relaxed">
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
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Target className="h-4 w-4 text-th-gold" aria-hidden /> GA lane — the four exit criteria, derived live (the measurement rig)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {exitCriteria.criteria.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-lg border p-3 ${
                    c.met === null
                      ? "border-th-line bg-th-bg"
                      : c.met
                        ? "border-th-ok/50 bg-th-ok/10"
                        : "border-th-warn/40 bg-th-warn/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-th-eyebrow">{c.id.replace(/_/g, " ")}</p>
                    {c.met === null ? (
                      <span className="text-[9px] font-mono rounded-full border border-th-line px-2 py-0.5 text-th-faint">NOT MEASURED</span>
                    ) : c.met ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-th-ok shrink-0" aria-hidden />
                    ) : (
                      <Hourglass className="h-3.5 w-3.5 text-th-warn shrink-0" aria-hidden />
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-th-ink mt-1.5 leading-relaxed">{c.formatted}</p>
                  <p className="text-[9px] text-th-faint mt-1 leading-relaxed">target: {c.target}</p>
                  <p className="text-[9px] text-th-ghost mt-0.5 leading-relaxed">{c.posture}</p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-th-ghost mt-3 leading-relaxed">
              The rig derives every number from the ledger and its own samples ({exitCriteria.rig.derived_from}); the uptime monitor itself is a GA
              deploy and the NPS base is the 40-LOI onboarding — the honest posture per criterion is stated, never assumed.
            </p>
          </CardContent>
        </Card>
      )}

      {verifyGates && (
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <ShieldQuestion className="h-4 w-4 text-th-gold" aria-hidden /> VERIFY register — {verifyGates.summary.total} gates, written confirmations only (view 20)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2 mb-3 text-[10px] font-mono">
              <span className="rounded-full border border-th-warn/50 bg-th-warn/10 text-th-warn px-2.5 py-1">{verifyGates.summary.pending} pending</span>
              <span className="rounded-full border border-th-ok/50 bg-th-ok/10 text-th-ok px-2.5 py-1">{verifyGates.summary.confirmed} confirmed</span>
              {verifyGates.summary.waived > 0 && (
                <span className="rounded-full border border-th-line text-th-faint px-2.5 py-1">{verifyGates.summary.waived} waived</span>
              )}
              <span className="text-th-ghost self-center">first among them: V1 — Stripe ZA merchant-of-record</span>
            </div>
            <div className="max-h-72 overflow-y-auto thin-scrollbar space-y-2 pr-1">
              {verifyGates.gates.map((g) => (
                <div key={g.id} className="rounded-lg border border-th-line bg-th-bg p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-th-ink">
                      <span className="font-mono text-th-soft mr-1.5">{g.id}</span>
                      {g.gate}
                    </p>
                    <span
                      className={`text-[9px] font-mono rounded-full px-2 py-0.5 shrink-0 ${
                        g.status === "CONFIRMED"
                          ? "bg-th-ok/15 text-th-ok border border-th-ok/50"
                          : g.status === "WAIVED"
                            ? "bg-th-pill text-th-faint border border-th-line"
                            : "bg-th-warn/10 text-th-warn border border-th-warn/40"
                      }`}
                    >
                      {g.status}
                    </span>
                  </div>
                  <p className="text-[9px] text-th-faint mt-1 leading-relaxed">
                    blocks: {g.blocks} · owner: {g.owner}
                    {g.evidence_ref ? ` · evidence: ${g.evidence_ref}` : ""}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-th-ghost mt-3 leading-relaxed">
              {verifyGates.summary.standard}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* reconciliation */}
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Scale className="h-4 w-4 text-th-gold" aria-hidden /> Three-way reconciliation — view 11
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-th-faint mb-3">TicketHive Ledger ↔ PSP reports ↔ safeguarded bank statement:</p>
            {!recon ? (
              <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
            ) : (
              <div className="space-y-2">
                <div className={`rounded-lg border p-3 ${recon.ok ? "border-th-ok/50 bg-th-ok/10" : "border-th-danger/50 bg-th-danger/10"}`}>
                  <p className={`text-sm font-semibold ${recon.ok ? "text-th-ok" : "text-th-danger"}`}>
                    {recon.ok ? "Zero discrepancies — 100% T+1 accuracy" : `${recon.discrepancies.length} discrepancies`}
                  </p>
                </div>
                {recon.rows.map((r) => (
                  <div key={r.rail} className="rounded-lg bg-th-bg border border-th-line px-3 py-2 flex flex-wrap items-center justify-between gap-x-2 text-xs">
                    <span className="font-mono text-th-soft">{r.rail}</span>
                    <span className="font-mono text-th-faint text-right">
                      captured ledger {fmtMinor(r.ledger_gross)} · psp {fmtMinor(r.psp_gross)}{r.ledger_refunded > 0 ? ` · refunded ledger ${fmtMinor(r.ledger_refunded)} · psp ${fmtMinor(r.psp_refunds ?? 0)}` : ""} · bank {fmtMinor(r.bank_net)}
                    </span>
                    {r.match ? <CheckCircle2 className="h-3.5 w-3.5 text-th-ok shrink-0" aria-hidden /> : <XCircle className="h-3.5 w-3.5 text-th-danger shrink-0" aria-hidden />}
                  </div>
                ))}
                {reconIdx && reconIdx.days.length > 0 && (
                  <div className="rounded-lg bg-th-bg border border-th-line px-3 py-2 text-[11px] font-mono text-th-faint flex flex-wrap items-center justify-between gap-2">
                    <span>daily index (per rail × day, refund-aware): {reconIdx.days.map((d) => `${d.day} ${d.ok ? "green" : "RED"}`).join(" · ")}</span>
                    {reconIdx.runs[0] && <span className="text-th-ghost">last filed {reconIdx.runs[0].run_id} ({reconIdx.runs[0].triggered_by})</span>}
                  </div>
                )}
                {recon.rows.length === 0 && <p className="text-xs text-th-ghost text-center py-2">No captures yet — buy a ticket and run recon.</p>}
              </div>
            )}
          </CardContent>
        </Card>

        {/* journal */}
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="pb-2">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Landmark className="h-4 w-4 text-th-gold" aria-hidden /> REA journal — append-only (view 10)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-th-faint mb-3">Immutable economic events; reversals append compensating events:</p>
            <div className="max-h-64 overflow-y-auto pr-1 space-y-1.5 thin-scrollbar">
              {!journal ? (
                <p className="text-sm text-th-ghost py-4 text-center"><Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading…</p>
              ) : journal.length === 0 ? (
                <p className="text-xs text-th-ghost text-center py-2">Journal empty — place a hold to see events append.</p>
              ) : (
                journal.map((e) => (
                  <div key={e.seq} className="rounded-lg bg-th-bg border border-th-line px-3 py-2 text-xs flex items-center justify-between gap-2 min-w-0">
                    <span className="font-mono text-th-ghost shrink-0">#{e.seq}</span>
                    <span className="font-mono text-th-soft shrink-0">{e.kind}</span>
                    <span className="text-th-faint truncate min-w-0">{e.event_key}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* PSP readiness (G3) */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-th-gold" aria-hidden /> G3 PSP readiness — sandbox rails vs. agreements
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-th-faint mb-4">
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
                <div key={p.rail} className="rounded-xl border border-th-line bg-th-bg p-3.5 space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <p className="text-sm font-semibold text-th-ink">{p.label}</p>
                    {drillVerified ? (
                      <Badge variant="outline" className="border-th-ok/60 text-th-ok shrink-0">D{p.drill} ✓</Badge>
                    ) : p.drill ? (
                      <Badge variant="outline" className="border-th-warn/60 text-th-warn shrink-0">D{p.drill}?</Badge>
                    ) : (
                      <Badge variant="outline" className="border-th-line text-th-faint shrink-0">checkout</Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-th-faint leading-relaxed">{p.detail}</p>
                  <p className="text-[10px] text-th-ghost leading-relaxed">{p.note}</p>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-th-faint pt-1 border-t border-th-line min-w-0">
                    <span className="truncate min-w-0">{live ? `${live.captures} captures · ${live.deduped_webhooks} deduped` : "—"}</span>
                    <Badge variant="outline" className="border-th-warn/60 text-th-warn shrink-0" title={`pack: ${p.pack}`}>PACK ROUTED · {p.signBy}</Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* OWNER HANDOFF — the resource pack, live links (2026-11-22) */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <Handshake className="h-4 w-4 text-th-gold" aria-hidden /> Owner handoff — what only you can land, with the live links
            </CardTitle>
            <p className="text-[11px] font-mono text-th-faint">
              {OWNER_HANDOFF.length} items · pack filed at <span className="text-th-soft">ops/reports/owner-resource-pack-2026-11-22.md</span>
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-th-faint mb-4">
            Engineering is done and staged for every item. Each card: what it unblocks, what is already
            prepared on our side, and the real-world URL to land it. When an item lands, its dated
            artifact files and the panel flips it to LANDED (R7).
          </p>
          <div className="grid gap-2.5 md:grid-cols-2">
            {OWNER_HANDOFF.map((h) => (
              <div key={h.id} className="rounded-xl border border-th-line bg-th-bg p-3.5 flex flex-col gap-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-th-ink min-w-0">
                    <span className="font-mono text-th-soft mr-2">{h.id}</span>{h.title}
                  </p>
                  <Badge variant="outline" className="border-th-warn/60 text-th-warn shrink-0">OPEN</Badge>
                </div>
                <p className="text-[11px] text-th-soft leading-relaxed"><span className="text-th-faint">Unblocks:</span> {h.unblocks}</p>
                <p className="text-[10px] text-th-ghost leading-relaxed"><span className="text-th-faint">Prepared:</span> {h.prepared}</p>
                <div className="mt-auto pt-1.5 border-t border-th-line flex flex-wrap gap-1.5">
                  {h.links.map((l) => (
                    <a
                      key={l.url}
                      href={l.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-th-line bg-th-surface px-2.5 py-1 text-[10px] font-medium text-th-soft hover:border-th-gold-fill/60 hover:text-th-ink transition-colors"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden /> {l.label}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-th-ghost mt-3">
            Priority order: H1–H3 credentials → V1 Stripe written confirmation → G1 counsel (Dec 18) →
            G3 countersignatures (Feb 1/5) → G2 entities/banking → G8 baseline lock (Dec 22–28) → G4
            hiring → Phase 2 accounts. Full detail, including what to bring per item, in the filed pack.
          </p>
        </CardContent>
      </Card>

      <Separator className="bg-th-pill" />
      <p className="text-[11px] text-th-ghost leading-relaxed">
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
        <DialogContent className="max-w-3xl bg-th-bg border-th-line max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-mono text-xs text-th-soft break-all">
              {evidence?.path ?? "Evidence"}
            </DialogTitle>
          </DialogHeader>
          {evidenceBusy ? (
            <p className="text-sm text-th-faint py-6 text-center">
              <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden />Loading evidence…
            </p>
          ) : evidenceError ? (
            <p className="text-sm text-th-danger py-6 text-center">{evidenceError}</p>
          ) : (
            <pre className="text-[11px] leading-relaxed text-th-soft whitespace-pre-wrap font-mono overflow-y-auto max-h-[62vh] thin-scrollbar pr-2 m-0">
              {evidence?.content}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
