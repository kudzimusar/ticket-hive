"use client";

/**
 * Runway panel — Steps 2 + 4 of 4 (2026-11-23/24): the phase/next-steps
 * surface, now with the one-click artifact machinery wired in.
 *
 * The founder's standing complaint, answered structurally: "reports are not
 * clear what is coming next and what phase we are; followup is difficult."
 * This panel sits at the TOP of the Track A console and answers, from live
 * engine data (GET /api/runway — the registry mirrors platform/ops/
 * phase0-runway.md):
 *
 *   1. The phase banner — Horizon 0 → Phase 0 (Dec 1, 2026) → S1 (Mar 1,
 *      2027), the build-lane state, and the standing report format itself.
 *   2. The 4-step build sequence — where the build side is, what is next.
 *   3. The pending founder decisions — each testable in the preview, each
 *      recordable into the append-only decision log (POST /api/runway/
 *      decisions; the decision stays founder-side, the console records it).
 *   4. The 13-week owner-side calendar + the armed automation.
 *   5. The four dated artifact families (W4 · W7–8 · W9–10 · W13) — each a
 *      ONE-CLICK Run/Download card (Step 4): "Run pack now" gathers LIVE
 *      engine data, files a dated markdown pack under platform/ops/reports/
 *      and appends the honest GREEN/RED run row (POST /api/runway/artifacts/
 *      :id/run); "Download latest" pulls the newest filed pack as .md
 *      (GET /api/runway/artifacts/:id/latest). A RED pack is surfaced RED —
 *      the staged-CLI discipline, never passing silently.
 *
 * The gates table is deliberately NOT repeated here — the console's own
 * "Master acceptance gates" card (view 24) owns that surface.
 */

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays, Download, FileText, ListChecks, Play, RadioTower, ShieldQuestion, Stamp, Timer,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { engineFetch, fmtDate } from "@/lib/engine";

/* ---------------- types (mirror GET /api/runway) ---------------- */

interface RunwayStep {
  id: string;
  title: string;
  status: string;
  note: string;
  evidence: string;
}

interface RunwayWeek {
  week: string;
  dates: string;
  start: string;
  end: string;
  closes: string;
  owner: string;
  support: string;
  state: "done" | "current" | "upcoming" | "up_next";
}

interface ArtifactLastRun {
  run_id: string;
  verdict: "GREEN" | "RED";
  summary: string;
  trigger: string;
  file: string;
  created_at: string;
  generated_by_name: string;
}

interface RunwayArtifact {
  id: string;
  family: string;
  window: string;
  status: string;
  generates: string;
  next: string;
  evidence: string;
  runs_total: number;
  last_run: ArtifactLastRun | null;
}

interface RunwayAutomation {
  name: string;
  first_fire: string;
  status: string;
  evidence: string;
}

interface RunwayDecision {
  id: string;
  title: string;
  question: string;
  detail: string;
  test: string;
  choices: string[];
  evidence: string[];
  recorded: {
    choice: string;
    note: string | null;
    decided_by: string;
    decided_by_name: string;
    decided_at: string;
    history: number;
  } | null;
}

interface RunwayState {
  now: string;
  phase: {
    horizon: string;
    phase0_opens: string;
    phase0_opens_in_days: number;
    phase0_status: string;
    s1_opens: string;
    entry_rule: string;
    cadence: string;
    build_lane: string;
    source: string;
  };
  steps: RunwayStep[];
  weeks: RunwayWeek[];
  artifacts: RunwayArtifact[];
  automation: RunwayAutomation[];
  decisions: RunwayDecision[];
}

/* ---------------- presentation meta ---------------- */

const STEP_META: Record<string, { stamp: string; stampClass: string }> = {
  done: { stamp: "DONE", stampClass: "text-th-ok border-th-ok/60" },
  next: { stamp: "NEXT", stampClass: "text-th-eyebrow border-th-gold-fill/60" },
  planned: { stamp: "PLANNED", stampClass: "text-th-faint border-th-line" },
};

const WEEK_STATE_META: Record<RunwayWeek["state"], { chip: string; chipClass: string; rowClass: string }> = {
  up_next: { chip: "UP NEXT", chipClass: "text-th-eyebrow border-th-gold-fill/60", rowClass: "border-th-gold-fill/50 bg-th-gold-fill/5" },
  current: { chip: "CURRENT", chipClass: "text-th-warn border-th-warn/60", rowClass: "border-th-warn/40" },
  upcoming: { chip: "", chipClass: "", rowClass: "border-th-line" },
  done: { chip: "DONE", chipClass: "text-th-faint border-th-line", rowClass: "border-th-line opacity-70" },
};

const CHOICE_META: Record<string, { label: string; goLabel?: string; btnClass: string; stampClass: string }> = {
  APPROVED: { label: "Approve", goLabel: "GO", btnClass: "border-th-ok/60 text-th-ok hover:bg-th-ok/10", stampClass: "text-th-ok border-th-ok/60" },
  REJECTED: { label: "Reject", btnClass: "border-destructive/60 text-destructive hover:bg-destructive/10", stampClass: "text-destructive border-destructive/60" },
  DEFERRED: { label: "Defer", btnClass: "border-th-warn/60 text-th-warn hover:bg-th-warn/10", stampClass: "text-th-warn border-th-warn/60" },
};

function evidenceLabel(path: string): string {
  const tail = path.split("/").pop() ?? path;
  return tail.replace(/\.md$/, "");
}

/* ---------------- the panel ---------------- */

export function RunwayPanel({ onViewProof }: { onViewProof: (path: string) => void }) {
  const [state, setState] = useState<RunwayState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [artifactBusy, setArtifactBusy] = useState<string | null>(null);
  const [artifactError, setArtifactError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await engineFetch<RunwayState>("/api/runway", { role: "admin" }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "runway unavailable");
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 15000);
    return () => clearInterval(id);
  }, [load]);

  const record = async (decisionId: string, choice: string) => {
    setBusy(decisionId);
    try {
      await engineFetch("/api/runway/decisions", {
        method: "POST",
        role: "admin",
        body: { decision_id: decisionId, choice, note: notes[decisionId] ?? "" },
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to record the decision");
    } finally {
      setBusy(null);
    }
  };

  /* Step 4: one-click generation — gathers LIVE engine data, files the dated
   * pack under platform/ops/reports/, appends the honest run row; the reload
   * brings the new latest-verdict + count back into the card. */
  const runPack = async (artifactId: string) => {
    setArtifactBusy(artifactId);
    setArtifactError(null);
    try {
      await engineFetch(`/api/runway/artifacts/${artifactId}/run`, {
        method: "POST",
        role: "admin",
        body: { trigger: "runway panel one-click" },
      });
      await load();
    } catch (e) {
      setArtifactError(e instanceof Error ? e.message : "failed to run the pack");
    } finally {
      setArtifactBusy(null);
    }
  };

  /* Step 4: download the newest filed pack as .md (staff read; the run row is
   * the record — if the engine rebooted and the ephemeral DB wiped, the pack
   * is regenerated in one click before it can be downloaded). */
  const downloadLatest = async (artifactId: string) => {
    setArtifactBusy(artifactId);
    setArtifactError(null);
    try {
      const r = await engineFetch<{ run: { file: string }; markdown: string | null }>(
        `/api/runway/artifacts/${artifactId}/latest`,
        { role: "admin" },
      );
      if (!r.markdown) throw new Error("the filed pack is no longer on disk — regenerate it (the run row remains the record)");
      const blob = new Blob([r.markdown], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = r.run.file.split("/").pop() ?? `${artifactId}.md`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setArtifactError(e instanceof Error ? e.message : "failed to download the pack");
    } finally {
      setArtifactBusy(null);
    }
  };

  if (!state) {
    return (
      <Card className="border-th-line bg-th-surface" aria-busy="true">
        <CardContent className="p-6 text-sm text-th-faint font-mono">
          {error ?? "loading the runway — phase, calendar, decisions…"}
        </CardContent>
      </Card>
    );
  }

  const { phase, steps, weeks, artifacts, automation, decisions } = state;
  const currentStep = [...steps].reverse().find((s) => s.status === "done") ?? steps[0];
  const nextStep = steps.find((s) => s.status === "next");
  const pending = decisions.filter((d) => !d.recorded);
  const days = phase.phase0_opens_in_days;

  return (
    <>
      {/* ---------- the phase banner ---------- */}
      <Card className="border-th-line bg-th-surface overflow-hidden">
        <div className="flex">
          <div className="w-1.5 shrink-0 bg-th-gold-fill" aria-hidden />
          <CardContent className="p-5 md:p-6 flex-1 min-w-0">
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.2em] text-th-eyebrow font-mono">
                  The runway — what phase we are in, what is next (the standing report format)
                </p>
                <h2 className="font-outfit text-2xl font-bold text-th-ink mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {phase.horizon}
                  <span className="text-sm font-mono font-normal text-th-soft">
                    Phase 0 opens {fmtDate(`${phase.phase0_opens}T00:00:00Z`)}
                    {days > 0 ? ` — ${days} day${days === 1 ? "" : "s"} out` : " — OPEN"}
                  </span>
                </h2>
                <p className="text-sm text-th-soft mt-2 max-w-2xl">{phase.build_lane}.</p>
                <p className="text-xs text-th-faint mt-1.5 max-w-2xl">{phase.entry_rule}.</p>
                <p className="text-[11px] text-th-ghost mt-1.5 font-mono">
                  Cadence: {phase.cadence} · source: {phase.source}
                </p>
              </div>

              {/* the standing format box — every report opens with exactly this */}
              <div className="rounded-xl border border-th-line bg-th-bg p-4 font-mono text-[11px] leading-relaxed self-start">
                <p className="text-th-eyebrow uppercase tracking-[0.18em] mb-2">The standing report format</p>
                <p><span className="text-th-faint">PHASE:</span> <span className="text-th-ink">{phase.horizon}</span></p>
                <p>
                  <span className="text-th-faint">STEP:</span>{" "}
                  <span className="text-th-ink">{currentStep.id.replace("S", "")} of 4 — {currentStep.title.split("—")[0].trim()} · DONE</span>
                </p>
                <p>
                  <span className="text-th-faint">NEXT:</span>{" "}
                  <span className="text-th-ink">{nextStep ? `${nextStep.id.replace("S", "")} of 4 — ${nextStep.title}` : "—"}</span>
                </p>
                <p>
                  <span className="text-th-faint">ON YOU:</span>{" "}
                  <span className="text-th-ink">
                    re-deploy + PAT push{pending.length ? ` · ${pending.length} decision${pending.length === 1 ? "" : "s"} below` : " · none — all decisions recorded"}
                  </span>
                </p>
              </div>
            </div>

            {/* the 4-step build sequence */}
            <div className="mt-5 grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" role="list" aria-label="Build-side 4-step sequence">
              {steps.map((s) => {
                const meta = STEP_META[s.status] ?? STEP_META.planned;
                return (
                  <div
                    key={s.id}
                    role="listitem"
                    className={`rounded-xl border p-3 flex flex-col gap-1.5 ${s.status === "next" ? "border-th-gold-fill/50 bg-th-gold-fill/5" : "border-th-line bg-th-bg"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-th-soft">{s.id}</span>
                      <span className={`text-[9px] font-mono uppercase tracking-[0.14em] border rounded px-1.5 py-0.5 ${meta.stampClass}`}>{meta.stamp}</span>
                    </div>
                    <p className="text-xs font-semibold text-th-ink leading-snug">{s.title}</p>
                    <p className="text-[10px] text-th-faint leading-relaxed">{s.note}</p>
                    <button
                      type="button"
                      onClick={() => onViewProof(s.evidence)}
                      className="mt-auto pt-1.5 border-t border-th-line text-left text-[10px] font-mono text-th-soft hover:text-th-ink inline-flex items-center gap-1 transition-colors w-fit"
                      aria-label={`View evidence: ${evidenceLabel(s.evidence)}`}
                    >
                      <FileText className="h-3 w-3" aria-hidden /> {evidenceLabel(s.evidence)}
                    </button>
                  </div>
                );
              })}
            </div>
            {error && <p className="text-[11px] text-th-warn mt-3 font-mono">runway refresh: {error}</p>}
          </CardContent>
        </div>
      </Card>

      {/* ---------- pending founder decisions ---------- */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <ShieldQuestion className="h-4 w-4 text-th-gold" aria-hidden /> Pending founder decisions — test first, then record
            </CardTitle>
            <p className="text-[11px] font-mono text-th-faint">
              {pending.length} of {decisions.length} pending · the log is append-only (latest = answer of record)
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {decisions.map((d) => (
            <div key={d.id} className="rounded-xl border border-th-line bg-th-bg p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-semibold text-th-ink">
                  <span className="font-mono text-th-soft mr-2">{d.id}</span>
                  {d.title}
                </p>
                {d.recorded && (
                  <span className={`text-[9px] font-mono uppercase tracking-[0.14em] border rounded px-1.5 py-0.5 ${CHOICE_META[d.recorded.choice]?.stampClass ?? ""}`}>
                    {d.recorded.choice}
                  </span>
                )}
              </div>
              <p className="text-sm text-th-soft mt-1.5">{d.question}</p>
              <p className="text-xs text-th-faint mt-1">{d.detail}</p>
              <p className="text-[11px] font-mono text-th-eyebrow mt-2">Test first: {d.test}</p>

              <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5">
                {d.evidence.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onViewProof(p)}
                    className="text-[10px] font-mono text-th-soft hover:text-th-ink inline-flex items-center gap-1 transition-colors"
                    aria-label={`View evidence: ${evidenceLabel(p)}`}
                  >
                    <FileText className="h-3 w-3" aria-hidden /> {evidenceLabel(p)}
                  </button>
                ))}
              </div>

              {d.recorded && (
                <div className="rounded-lg border border-th-ok/40 bg-th-ok/10 px-3 py-2 mt-3 text-xs">
                  <p>
                    <span className="font-mono font-semibold text-th-ok">
                      <Stamp className="h-3 w-3 inline mr-1 -mt-0.5" aria-hidden />
                      RECORDED — {d.recorded.choice}
                    </span>
                    <span className="text-th-faint">
                      {" "}by {d.recorded.decided_by_name || d.recorded.decided_by} · {fmtDate(d.recorded.decided_at)} · revision #{d.recorded.history}
                    </span>
                  </p>
                  {d.recorded.note && <p className="text-th-soft mt-1 italic">“{d.recorded.note}”</p>}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-3">
                <Input
                  value={notes[d.id] ?? ""}
                  onChange={(e) => setNotes((m) => ({ ...m, [d.id]: e.target.value }))}
                  placeholder="Note (optional — recorded with the decision)"
                  className="h-8 text-xs bg-th-surface border-th-line sm:max-w-xs"
                  aria-label={`Note for ${d.id}`}
                />
                <div className="flex gap-2">
                  {d.choices.map((c) => {
                    const meta = CHOICE_META[c];
                    const label = d.id === "D-V6" && meta.goLabel ? meta.goLabel : meta.label;
                    return (
                      <Button
                        key={c}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy === d.id}
                        onClick={() => void record(d.id, c)}
                        className={`h-8 text-xs font-semibold ${meta.btnClass}`}
                        aria-label={`Record ${label} for ${d.id}`}
                      >
                        {busy === d.id ? "…" : label}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
          <p className="text-[11px] text-th-ghost">
            The decisions are yours — the console only presents the evidence and records your word (admin persona, append-only log).
          </p>
        </CardContent>
      </Card>

      {/* ---------- the 13-week owner-side calendar + armed automation ---------- */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-th-gold" aria-hidden /> Phase 0 calendar — 13 weeks, owner-side dates
            </CardTitle>
            <p className="text-[11px] font-mono text-th-faint">
              Dec 1, 2026 → Feb 28, 2027 · owner actions carry the dates; engineering prepares every artifact
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-th-line">
            {weeks.map((w) => {
              const meta = WEEK_STATE_META[w.state];
              return (
                <div key={w.week} className={`py-2.5 px-3 -mx-3 rounded-lg border ${meta.rowClass} flex flex-col md:flex-row md:items-center gap-1.5 md:gap-4 ${w.state === "upcoming" ? "border-transparent" : ""}`}>
                  <div className="md:w-44 shrink-0 flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-th-ink">{w.week}</span>
                    <span className="font-mono text-[11px] text-th-faint">{w.dates}</span>
                    {meta.chip && (
                      <span className={`text-[9px] font-mono uppercase tracking-[0.14em] border rounded px-1.5 py-0.5 ${meta.chipClass}`}>{meta.chip}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-th-soft leading-snug">{w.closes}</p>
                    <p className="text-[10px] text-th-faint mt-0.5">support: {w.support}</p>
                  </div>
                  <div className="md:w-40 shrink-0 text-[11px] font-mono text-th-faint md:text-right">{w.owner}</div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-th-line space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-th-eyebrow">Armed automation — fires itself</p>
            {automation.map((a) => (
              <div key={a.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <RadioTower className="h-3.5 w-3.5 text-th-eyebrow shrink-0" aria-hidden />
                <span className="text-th-soft font-medium">{a.name}</span>
                <span className="font-mono text-[11px] text-th-faint">first fire: {a.first_fire}</span>
                <span className="text-[9px] font-mono uppercase tracking-[0.14em] border border-th-gold-fill/60 text-th-eyebrow rounded px-1.5 py-0.5">{a.status}</span>
                <button
                  type="button"
                  onClick={() => onViewProof(a.evidence)}
                  className="text-[10px] font-mono text-th-soft hover:text-th-ink inline-flex items-center gap-1 transition-colors"
                  aria-label={`View arming evidence: ${evidenceLabel(a.evidence)}`}
                >
                  <FileText className="h-3 w-3" aria-hidden /> {evidenceLabel(a.evidence)}
                </button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* ---------- the four dated artifact families — Run/Download cards ---------- */}
      <Card className="border-th-line bg-th-surface">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-th-ink font-outfit text-base flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-th-gold" aria-hidden /> Owner-side artifacts — the four dated families
            </CardTitle>
            <p className="text-[11px] font-mono text-th-faint">
              one-click: live engine data → dated pack under ops/reports/ → honest GREEN/RED verdict
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2.5 grid-cols-1 md:grid-cols-2">
            {artifacts.map((a) => {
              const running = artifactBusy === a.id;
              const last = a.last_run;
              return (
                <div key={a.id} className="rounded-xl border border-th-line bg-th-bg p-3.5 flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-th-ink leading-snug">
                      <span className="font-mono text-th-soft mr-1.5">{a.id}</span>
                      {a.family}
                    </p>
                    <Badge variant="outline" className="text-[9px] font-mono uppercase tracking-[0.12em] border-th-line text-th-soft shrink-0">
                      {a.window}
                    </Badge>
                  </div>
                  <p className="text-[11px] font-mono text-th-eyebrow">{a.status}</p>
                  <p className="text-[11px] text-th-faint leading-relaxed">{a.generates}</p>
                  <p className="text-[10px] text-th-ghost leading-relaxed">{a.next}</p>

                  {/* the latest run — GREEN/RED surfaced honestly */}
                  {last ? (
                    <div className={`mt-1 rounded-lg border px-2.5 py-2 ${last.verdict === "GREEN" ? "border-th-ok/40 bg-th-ok/5" : "border-destructive/40 bg-destructive/5"}`}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-mono">
                        <span
                          className={`font-semibold uppercase tracking-[0.14em] border rounded px-1.5 py-0.5 ${last.verdict === "GREEN" ? "text-th-ok border-th-ok/60" : "text-destructive border-destructive/60"}`}
                          aria-label={`latest verdict ${last.verdict}`}
                        >
                          {last.verdict}
                        </span>
                        <span className="text-th-faint">{last.run_id}</span>
                        <span className="text-th-faint">{fmtDate(last.created_at)}</span>
                        <span className="text-th-faint">{a.runs_total} run{a.runs_total === 1 ? "" : "s"} on record</span>
                      </div>
                      <p className={`text-[11px] leading-relaxed mt-1 ${last.verdict === "GREEN" ? "text-th-soft" : "text-destructive"}`}>{last.summary}</p>
                      <p className="text-[10px] text-th-ghost mt-0.5 font-mono">trigger: {last.trigger} · by {last.generated_by_name || "admin"}</p>
                    </div>
                  ) : (
                    <p className="text-[10px] text-th-faint font-mono mt-1">
                      no run recorded yet — run the pack to file the first dated evidence
                    </p>
                  )}

                  {/* the one-click actions */}
                  <div className="mt-auto pt-2 border-t border-th-line flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={running}
                      onClick={() => void runPack(a.id)}
                      className="h-7 px-2.5 text-[11px] font-semibold border-th-gold-fill/60 text-th-eyebrow hover:bg-th-gold-fill/10"
                      aria-label={`Run the ${a.id} pack now (gathers live engine data, files a dated pack)`}
                    >
                      <Play className="h-3 w-3" aria-hidden /> {running ? "Running…" : "Run pack now"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={running || !last}
                      onClick={() => void downloadLatest(a.id)}
                      className="h-7 px-2.5 text-[11px] border-th-line text-th-soft hover:bg-th-surface"
                      aria-label={`Download the latest filed ${a.id} pack as markdown`}
                    >
                      <Download className="h-3 w-3" aria-hidden /> Download latest
                    </Button>
                    {last && (
                      <button
                        type="button"
                        onClick={() => onViewProof(last.file)}
                        className="text-[10px] font-mono text-th-soft hover:text-th-ink inline-flex items-center gap-1 transition-colors"
                        aria-label={`View the filed pack: ${evidenceLabel(last.file)}`}
                      >
                        <FileText className="h-3 w-3" aria-hidden /> view the filed pack
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onViewProof(a.evidence)}
                      className="text-[10px] font-mono text-th-faint hover:text-th-ink inline-flex items-center gap-1 transition-colors ml-auto"
                      aria-label={`View the staged source: ${evidenceLabel(a.evidence)}`}
                    >
                      source: {evidenceLabel(a.evidence)}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {artifactError && (
            <p className="text-[11px] text-th-warn mt-3 font-mono" role="alert">
              artifact run: {artifactError}
            </p>
          )}
          <p className="text-[11px] text-th-ghost mt-3 flex items-center gap-1.5">
            <Timer className="h-3 w-3" aria-hidden />
            Every dated deliverable is a one-click, evidence-filing action on this panel — followup on any of them is now “open the runway, download the pack.” A RED posture files RED and is surfaced RED: it cannot pass silently.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
