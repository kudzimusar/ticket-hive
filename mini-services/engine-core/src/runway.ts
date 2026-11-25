/**
 * The runway registry + decision log — Step 2 of 4 (2026-11-23).
 *
 * The founder's standing complaint, fixed structurally: "reports are not
 * clear what is coming next and what phase we are; followup is difficult."
 * This module makes the runway itself a first-class, queryable surface:
 * the phase banner, the 13-week owner-side calendar, the four dated
 * artifact families, the armed automation, the build-side 4-step sequence —
 * and the pending founder decisions with a RECORDED decision log (the
 * decision stays founder-side; the console presents it and records it).
 *
 * Source of truth: platform/ops/phase0-runway.md (the live checklist) — this
 * registry mirrors it for the engine surface and is updated in the same
 * commit when the runway moves (the same discipline the clearance ticker
 * follows, Rule R7). GET /api/runway serves it; the Track A console renders
 * it at the top of the console.
 *
 * Step 4 of 4 (2026-11-24): the artifact run history is merged in — every
 * one-click generation (artifacts.ts) shows its latest verdict + count here.
 */
import { db, now } from "./db";
import type { AuthUser } from "./auth";

/* ---------------- the registry (mirrors phase0-runway.md) ---------------- */

export const RUNWAY = {
  phase: {
    horizon: "Horizon 0 — staging freeze",
    phase0_opens: "2026-12-01",
    s1_opens: "2027-03-01",
    entry_rule:
      "Sprint S1 (production staging wiring) opens only when all eight gates pass or carry written founder waivers (view 24 DECISION)",
    cadence:
      "weekly scorecard · monthly gate review with drill rerun (1st of month, automated) · any red indicator escalates to founder within 48h · partial passes require a written waiver naming gate, risk and compensation",
    build_lane:
      "Phase 1 CLOSED (exit review 2026-11-22) · Phase 2 OPEN — the approved long-run campaign ran the engineering ~11 weeks ahead of the owner-side calendar",
    source: "platform/ops/phase0-runway.md",
  },
  /** The build-side 4-step sequence (filed 2026-11-23; S2 is this surface). */
  steps: [
    {
      id: "S1", title: "Unblock round — re-verification + re-deploy evidence", status: "done",
      note: "deploy-ready evidence at HEAD; the GitLab PAT push LANDED 2026-11-24 (the 11-commit stack on the mirror, CI green); the re-deploy (generation page) remains the owner-side one-command",
      evidence: "platform/ops/reports/verify-tree-2026-11-25.md",
    },
    {
      id: "S2", title: "Runway visibility panel (this surface)", status: "done",
      note: "phase banner + steps + decisions + W-calendar + artifacts, queryable at GET /api/runway",
      evidence: "platform/ops/reports/runway-panel-2026-11-25.md",
    },
    {
      id: "S3", title: "V6 lane — conversational code-entry polish + wallet-pass web-first landing", status: "done",
      note: "paste-tolerant claim entry (the whole pasted WhatsApp/SMS message or a forwarded link extracts the code; the P2W1 drill now re-claims a mangled paste) + the branded /?claim=<code> fan wallet landing with live rotating cards — floor rows 30+32 served web-first, no store in the path; D-V6 GO received 2026-11-24 (decision log) — the TWA store build's build half DELIVERED at drill depth (P2T1 PASS 8/8: the 0.59MB signed APK + the asset-links pair; the store upload rides the owner-side Play Console landing)",
      evidence: "platform/ops/reports/v6-claim-landing-2026-11-24.md",
    },
    {
      id: "S4", title: "W4 artifact machinery — one-click generation wired to this panel", status: "done",
      note: "the four dated families are one-click, evidence-filing actions (POST /api/runway/artifacts/:id/run — live engine data, dated files, honest GREEN/RED verdicts, schema v2.6 run log); first real W4 run at the Dec 22–28 lock",
      evidence: "platform/ops/reports/w4-artifact-machinery-2026-11-24.md",
    },
  ],
  /** The eight master acceptance gates (view 24) — status per the runway. */
  gates: [
    { id: "G1", name: "Legal & clean-room", status: "scheduled", window: "Week 6", owner: "Counsel", note: "repo hygiene audit PASS in hand (ops/clean-room/) — handoff bundle staged" },
    { id: "G2", name: "Entity & banking", status: "scheduled", window: "Week 10", owner: "COO", note: "safeguarded accounts, both markets" },
    { id: "G3", name: "Payments", status: "partially staged", window: "Week 10", owner: "CTO + vendors", note: "engineering drill-verified; 4 agreement packs routed — countersignatures Feb 1 / Feb 5" },
    { id: "G4", name: "Team", status: "scheduled", window: "Week 12", owner: "Founder", note: "Core 8 hires" },
    { id: "G5", name: "Supply (40 LOIs)", status: "scheduled", window: "Week 12", owner: "COO", note: "20 ZW (incl. faith) + 20 ZA" },
    { id: "G6", name: "Platform skeleton", status: "done", window: "—", owner: "Build side", note: "monorepo + CI live, schema, RBAC 10/10" },
    { id: "G7", name: "Operations drill", status: "done for Phase 0", window: "—", owner: "Build side", note: "D1–D4 green; field kit FD1 PASS 12/12 — live lighthouse dry runs W11–12" },
    { id: "G8", name: "Baseline & capital", status: "scheduled", window: "Week 12", owner: "Founder", note: "the W4 baseline lock (Dec 22–28) feeds it" },
  ],
  /** Horizon 1 — the 13-week owner-side calendar (owner actions carry the
   * dates; engineering prepares every artifact and verifies every result). */
  weeks: [
    { week: "W1–2", dates: "Dec 1–14", start: "2026-12-01", end: "2026-12-14", closes: "Counsel retained; clean-room program approved", owner: "Counsel (G1)", support: "G1 handoff bundle staged 2026-11-21" },
    { week: "W3–4", dates: "Dec 15–28", start: "2026-12-15", end: "2026-12-28", closes: "PSP packs legal review (Dec 18); W4 financial baseline locked (Dec 22–28)", owner: "Counsel / Founder (G8)", support: "legal-review brief staged · baseline export pack armed GREEN" },
    { week: "W5–6", dates: "Jan 4–17", start: "2027-01-04", end: "2027-01-17", closes: "G1 closes Week 6 — FTO memo for Pass design; teardown matrix sign-off", owner: "Counsel", support: "Pass FTO tech brief staged" },
    { week: "W7–8", dates: "Jan 18–31", start: "2027-01-18", end: "2027-01-31", closes: "G2 banking live both markets; G3 round 1 (Jan 15) → Paynow countersignatures (Feb 1)", owner: "COO / CTO", support: "promotion checklists staged per rail" },
    { week: "W9–10", dates: "Feb 1–7", start: "2027-02-01", end: "2027-02-07", closes: "G3 closes Week 10 (Stripe + PayPal by Feb 5); G2 closes Week 10", owner: "CTO / COO", support: "credential handoff + three-way recon dry runs staged" },
    { week: "W11–12", dates: "Feb 8–21", start: "2027-02-08", end: "2027-02-21", closes: "G4 Core 8 onboarded; G5 40 LOIs signed; G7 first field dry-run", owner: "Founder / COO", support: "field kit built + FD1 rehearsal PASS" },
    { week: "W13", dates: "Feb 22–28", start: "2027-02-22", end: "2027-02-28", closes: "Gate review — all eight gates pass or written founder waiver", owner: "Founder", support: "evidence vault bundle · drill reruns · status pack" },
  ],
  /** The four owner-side artifact families (Campaign Blocks A–C + W13) —
   * one-click, evidence-filing generation since Step 4 (2026-11-24). */
  artifacts: [
    {
      id: "A-W4", family: "W4 baseline export", window: "Dec 22–28 (lock)",
      status: "one-click live — this panel",
      generates: "ledger balances + invariants · three-way recon · rail counters · order/pass/gate state · engine posture · drill history · gate registry",
      next: "the lock run (Dec 22–28) generates with trigger 'W4 baseline lock' — the snapshot G8 cites",
      evidence: "platform/ops/baseline/baseline-export-pack.md",
    },
    {
      id: "A-W78", family: "W7–8 promotion checklists", window: "Jan 18–31",
      status: "one-click live — executes at countersignature",
      generates: "per-rail 7-step promotion checklists with sign-off lines · hard-stop preconditions · the live sandbox posture table each promotion starts from · rollback",
      next: "per-rail checklists at countersignature time (executes Feb 1–7)",
      evidence: "platform/ops/psp-agreements/promotion-runbook.md",
    },
    {
      id: "A-W910", family: "W9–10 credential handoff + recon dry runs", window: "Feb 1–7",
      status: "one-click live — executes at handoff",
      generates: "the two-channel secrets protocol (6 signed steps) · the 4-fixture-day recon dry-run plan · the live reference posture (dedup + forged-rejection counters)",
      next: "production credential intake + planted-discrepancy recon days (recon-dry-run-2027-02.md)",
      evidence: "platform/ops/psp-agreements/credential-handoff-runbook.md",
    },
    {
      id: "A-W13", family: "W13 master gate pack", window: "Feb 22–28",
      status: "one-click live — assembles on demand",
      generates: "the eight-gate roll-up · engine evidence posture · drill trail · founder decision log · artifact run history",
      next: "the eight-gate evidence roll-up for the gate review (fires green-only or names the red)",
      evidence: "platform/ops/phase0-runway.md",
    },
  ],
  /** Armed automation — fires itself; evidence links prove the arming run. */
  automation: [
    { name: "Gate review (monthly, 1st of month)", first_fire: "2026-12-01 09:00 JST", status: "armed", evidence: "platform/ops/reports/gate-review-2026-11-21.md" },
    { name: "Chaos day #1 (quarterly)", first_fire: "2027-01-26 09:00 JST", status: "armed", evidence: "platform/ops/reports/chaos-day-1-2026-11-21.md" },
  ],
  /** Pending founder decisions — each testable in the preview before
   * deciding. Recording a choice writes the decision log (append-only). */
  decisions: [
    {
      id: "D-AM01",
      title: "Amendment 01 — Partner & Platform API program",
      question: "Approve the amendment (partner keys with enforced quotas, outbound signed webhooks, the MCP surface, the public status page)?",
      detail: "Also decides: MCP stays P2-leapfrog or is pulled forward as a P1 wedge; ratify the 60/min default quota (per-key override at issuance).",
      test: "APIs tab — issue a key, send the documented curl, watch the call counted; subscribe a webhook to the sink and verify the signature.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: [
        "platform/ops/blueprint-amendments/amendment-01-partner-platform-api-program.md",
        "platform/ops/reports/api-partner-program-2026-11-23.md",
      ],
    },
    {
      id: "D-AM02",
      title: "Amendment 02 — Corporate client administration",
      question: "Approve the amendment (NET-terms invoice orders on the one state machine, settle = written bank reference through the verified-capture wall, claim-code delivery)?",
      detail: "Also decides: the client-facing self-serve portal is named P2 or deferred; settle authority stays admin + bank reference or becomes true dual-control (two personas).",
      test: "Clients tab — the AR KPI strip, invoice builder, settle with a bank reference, the client 360 drawer, the audit-visible order journal slice.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: [
        "platform/ops/blueprint-amendments/amendment-02-corporate-client-administration.md",
        "platform/ops/reports/corporate-client-admin-2026-11-23.md",
      ],
    },
    {
      id: "D-V6",
      title: "V6 / P2-S6 — PWA-first + TWA (the store build)",
      question: "GO on the store build? (PWA-first + TWA was chosen in the 2026-11-24 memo; the Play Console landing is the owner-side dependency.)",
      detail: "The WEB-FIRST half of V6 landed (Step 3, 2026-11-24): paste-tolerant claim entry + the /?claim=<code> wallet landing — the row-30 credential without a store. The TWA store build + Play Console landing start on GO.",
      test: "Read the decision memo, then walk the web-first half live: Channels tab → run a WhatsApp order → 'Open the fan claim landing' → paste-tolerant claim at /?claim=<code> → the rotating wallet cards → My passes. That surface is what the TWA would wrap.",
      choices: ["APPROVED", "DEFERRED"],
      evidence: [
        "platform/ops/reports/v6-p2s6-decision-memo-2026-11-24.md",
        "platform/ops/reports/v6-claim-landing-2026-11-24.md",
      ],
    },
    {
      id: "D-RGO",
      title: "TH-REA-GAP-CLOSURE-R2-R8-01 — bounded R2–R8 gap-closure GO",
      question: "Authorize the bounded R2–R8 implementation run (close the REA-teardown gaps in the EXISTING app; no deploy, no real payments, no store publish, no destructive migrations, no unauthorized merge)?",
      detail: "Moderator dispatch 2026-11-25, received through the founder channel. The 2026-11-25 research-only hold is preserved as historical evidence; this decision supersedes it for engineering build authority only. Existing architecture, ledger, engine and evidence preserved (extension, not rebuild).",
      test: "The gap-closure matrix (platform/ops/research/rea-gap-closure-matrix-2026-11-25.md) + the consolidated R7 report (platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md).",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: [
        "platform/ops/research/rea-replan-2026-11-25.md",
        "platform/ops/research/rea-tm-teardown-2026-11-25.md",
      ],
    },
    {
      id: "D-R1",
      title: "R2 — ZW/ZA genre taxonomy (configurable default)",
      question: "Adopt the proposed local genre set (Sungura, Zimdancehall, Amapiano, Gospel, Kwaito, House, Hip-Hop, R&B, Afrobeats, Jazz, …) as the CONCERTS taxonomy, pending founder edit?",
      detail: "Posture per dispatch §7: prepare the configurable ZW/ZA taxonomy from the proposed local genre set; the default is a content default, NOT a final approved selection — the founder may edit the list.",
      test: "Concerts mega-menu: POPULAR shortlist + DISCOVER MORE alphabetical + All Concerts catch-all, each genre a real filter over live inventory with honest empty states.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["src/lib/taxonomy.ts"],
    },
    {
      id: "D-R2",
      title: "R2 — market/city directory scope",
      question: "ZW + ZA city directories now (Harare, Bulawayo, Johannesburg, Cape Town, Durban, …), Wave-2 cities on licensing gates?",
      detail: "Posture per dispatch §7: prioritize REAL Zimbabwe and South Africa city directories; Wave 2 remains licensing-gated.",
      test: "Cities mega-menu + /?view=city&id=<slug> pages: popular + A–Z over real event inventory.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["src/lib/taxonomy.ts"],
    },
    {
      id: "D-R3",
      title: "R2 — public/back-of-house separation (security)",
      question: "Confirm the staff-entry fix: remove ALL back-of-house navigation from public chrome; keep the unadvertised route with server-side authorization, rate limiting and production-compatible SSO controls?",
      detail: "Posture per dispatch §7: correct the exposure as a security requirement without weakening existing authentication. The 2026-11-25 fix removed the mobile-drawer and footer entries; the /?staff=1 route stays unadvertised and engine RBAC unchanged.",
      test: "Public site shows zero staff/admin links at desktop + 375px; anonymous and fan-role access to back-of-house APIs is refused by the engine.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md"],
    },
    {
      id: "D-R4",
      title: "R5 — commerce priority order",
      question: "Gift Cards → VIP → Deals Hub → Insurance → Travel as the commercial ordering, with external transactions gated?",
      detail: "Posture per dispatch §7: the ordering is the PROPOSED sequence; partner purchasing, insurance, travel bookings and live gift-card issuance remain disabled until contract, product-policy and legal gates are satisfied.",
      test: "Commerce surfaces render in order; gated surfaces show honest unavailable states, never fake transactions.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md"],
    },
    {
      id: "D-R5",
      title: "R4 — fan-account scope",
      question: "Architect the complete fan-account scope (favorites, alerts, watchlist, reminders, transfer, demand registration) with only secure-session workflows activated?",
      detail: "Posture per dispatch §7: architect complete, activate only what has secure session + state support. Real authenticated sessions replace the demo-token posture.",
      test: "Register → sign in → session persists → favorites/alerts scoped to the account → My Tickets + transfer under ownership checks.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md"],
    },
    {
      id: "D-R6",
      title: "R3 — parking/add-on listings",
      question: "Support parking/add-on listings using actual venue/event inventory and approved sales policy?",
      detail: "Posture per dispatch §7: supported ONLY on real inventory and approved policy — no fictional parking listings. Currently no parking inventory is seeded; surfaces show honest empty/gated states until it exists.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["platform/ops/research/rea-gap-closure-matrix-2026-11-25.md"],
    },
    {
      id: "D-R7",
      title: "R2 — app-store presence timing",
      question: "Preserve the existing TWA build; refresh/publish only after R6 acceptance and separate store authority?",
      detail: "Posture per dispatch §7: the TWA build infrastructure is preserved untouched; publication remains gated on R6 acceptance + the Play Console owner-side dependency.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["platform/ops/twa/"],
    },
    {
      id: "D-R8",
      title: "Partner badges / endorsements policy",
      question: "No unverified partner endorsements or logos displayed anywhere?",
      detail: "Posture per dispatch §7: commercial; founder + counsel own any badge display. Zero partner logos ship until verified authorization exists.",
      test: "Footer/partner areas carry only TicketHive-owned destinations; no PayPal/Allianz/AWS-class third-party marks.",
      choices: ["APPROVED", "REJECTED", "DEFERRED"],
      evidence: ["platform/ops/reports/rea-gap-closure-r2-r8-2026-11-25.md"],
    },
  ],
} as const;

/* ---------------- the decision log (append-only, latest wins) ---------------- */

export type DecisionChoice = "APPROVED" | "REJECTED" | "DEFERRED";
const CHOICES: DecisionChoice[] = ["APPROVED", "REJECTED", "DEFERRED"];

interface DecisionRow {
  id: number;
  decision_id: string;
  choice: DecisionChoice;
  note: string | null;
  decided_by: string;
  decided_by_name: string;
  created_at: string;
}

interface ArtifactRunRow {
  id: number;
  run_id: string;
  artifact_id: string;
  verdict: "GREEN" | "RED";
  summary: string;
  trigger_label: string;
  file: string;
  bytes: number;
  generated_by: string;
  generated_by_name: string;
  created_at: string;
}

function latestDecisions(): Map<string, { row: DecisionRow; history: number }> {
  const rows = db.query("SELECT * FROM runway_decisions ORDER BY id").all() as DecisionRow[];
  const map = new Map<string, { row: DecisionRow; history: number }>();
  for (const r of rows) {
    const prev = map.get(r.decision_id);
    map.set(r.decision_id, { row: r, history: (prev?.history ?? 0) + 1 });
  }
  return map;
}

/** The full runway state — registry merged with the recorded decisions and
 * the artifact run history, plus the live countdown to the Phase 0 opening. */
export function runwayState() {
  const opensAt = Date.parse(`${RUNWAY.phase.phase0_opens}T00:00:00Z`);
  const days = Math.ceil((opensAt - Date.now()) / 86_400_000);
  const today = now().slice(0, 10);
  const recorded = latestDecisions();
  // Step 4: the artifact run history (append-only) — latest run + count per family
  const runAgg = new Map<string, { last: ArtifactRunRow; total: number }>();
  for (const r of db.query("SELECT * FROM artifact_runs ORDER BY id").all() as ArtifactRunRow[]) {
    const prev = runAgg.get(r.artifact_id);
    runAgg.set(r.artifact_id, { last: r, total: (prev?.total ?? 0) + 1 });
  }
  let upNextAssigned = false;
  const weeks = RUNWAY.weeks.map((w) => {
    let state: "done" | "current" | "upcoming" | "up_next";
    if (today > w.end) state = "done";
    else if (today >= w.start) state = "current";
    else {
      state = "upcoming";
      if (!upNextAssigned) {
        state = "up_next";
        upNextAssigned = true;
      }
    }
    return { ...w, state };
  });
  return {
    now: now(),
    phase: {
      ...RUNWAY.phase,
      phase0_opens_in_days: days,
      phase0_status: days > 0 ? `opens in ${days} days` : "OPEN",
    },
    steps: RUNWAY.steps,
    gates: RUNWAY.gates,
    weeks,
    artifacts: RUNWAY.artifacts.map((a) => {
      const agg = runAgg.get(a.id);
      return {
        ...a,
        runs_total: agg?.total ?? 0,
        last_run: agg
          ? {
              run_id: agg.last.run_id,
              verdict: agg.last.verdict,
              summary: agg.last.summary,
              trigger: agg.last.trigger_label,
              file: agg.last.file,
              created_at: agg.last.created_at,
              generated_by_name: agg.last.generated_by_name,
            }
          : null,
      };
    }),
    automation: RUNWAY.automation,
    decisions: RUNWAY.decisions.map((d) => {
      const rec = recorded.get(d.id);
      return {
        ...d,
        recorded: rec
          ? {
              choice: rec.row.choice,
              note: rec.row.note,
              decided_by: rec.row.decided_by,
              decided_by_name: rec.row.decided_by_name,
              decided_at: rec.row.created_at,
              history: rec.history,
            }
          : null,
      };
    }),
  };
}

/** Record a founder decision — append-only; the latest entry per decision is
 * the answer of record. Notes are capped; the decision must exist and the
 * choice must be one the decision offers. */
export function recordDecision(
  user: AuthUser,
  params: { decision_id?: unknown; choice?: unknown; note?: unknown },
):
  | { ok: true; decision: ReturnType<typeof runwayState>["decisions"][number] }
  | { ok: false; code: string; message: string; status: number } {
  const id = String(params.decision_id ?? "").trim();
  const def = RUNWAY.decisions.find((d) => d.id === id);
  if (!def) return { ok: false, code: "UNKNOWN_DECISION", message: `no pending decision '${id}'`, status: 404 };
  const choice = String(params.choice ?? "").trim().toUpperCase() as DecisionChoice;
  if (!CHOICES.includes(choice)) return { ok: false, code: "BAD_CHOICE", message: `choice must be one of ${CHOICES.join(" / ")}`, status: 422 };
  if (!(def.choices as readonly string[]).includes(choice)) {
    return { ok: false, code: "CHOICE_NOT_OFFERED", message: `'${choice}' is not offered for ${def.id} (${def.choices.join(" / ")})`, status: 422 };
  }
  const note = String(params.note ?? "").trim().slice(0, 400) || null;
  db.run(
    "INSERT INTO runway_decisions (decision_id, choice, note, decided_by, decided_by_name, created_at) VALUES (?,?,?,?,?,?)",
    [id, choice, note, user.id, user.name, now()],
  );
  const state = runwayState();
  return { ok: true, decision: state.decisions.find((d) => d.id === id)! };
}
