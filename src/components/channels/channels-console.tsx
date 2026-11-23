"use client";

/**
 * Channels console (P2-S1, blueprint view 32) — the conversational-channels
 * driver: the founder plays the fan's phone on WhatsApp (the simulate button
 * signs a Cloud-API-shaped payload server-side and runs it through the REAL
 * signed webhook) and the feature phone on USSD (*848#, 160-char screens,
 * accumulated dial strings), then hands the minted claim code to the FAN
 * landing (V6 Step 3: /?claim=<code>) or claims it right here — the widget
 * is paste-tolerant since 2026-11-24 (paste the whole message; the code is
 * extracted).
 * One order state machine as web checkout: same holds, same pricing, same
 * passes. Every call rides engineFetch through the same-origin /api/engine/*
 * proxy (except the USSD gateway turn, which needs the x-gateway-key header
 * and is built inline).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ExternalLink, History, Loader2, MessageCircle, RefreshCw, Send, ShieldCheck, Smartphone, TicketCheck,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EngineError, ROLE_TOKENS, engineFetch, fmtTime, type OrderView } from "@/lib/engine";
import { normalizeClaimCode, normalizeClaimPhone } from "@/lib/claim-code";
import { ClaimCodeField } from "@/components/fan/claim-code-field";

/* ---------------- types (mirrors engine-core channel responses) ---------------- */

interface ChannelMetrics {
  sessions: { total: number; whatsapp: number; ussd: number; by_state: { state: string; c: number }[] };
  messages: { total: number; inbound: number; outbound: number; templates: number };
  orders: { created_via_channel: number; paid_issued: number; conversion_pct: number };
  wall: { whatsapp_replayed_deduped: number; whatsapp_forged_rejected: number };
  ussd: { menus_sent: number; max_menu_chars: number; menu_limit: number; within_limit: boolean };
  claims: { minted: number; claimed: number; open: number };
  service_code: string;
}

interface ChannelMessage {
  id: number;
  direction: "inbound" | "outbound";
  kind: "text" | "template" | "menu" | "system";
  template: string | null;
  text: string;
  meta: { sms?: boolean; [key: string]: unknown } | null;
  created_at: string;
}

interface ChannelSession {
  id: string;
  channel: "whatsapp" | "ussd";
  phone: string;
  state: string;
  order_id: string | null;
  claim_code: string | null;
  created_at: string;
  updated_at: string;
}

interface SessionTranscript {
  session: ChannelSession;
  messages: ChannelMessage[];
  order: OrderView | null;
}

interface SimulateResponse {
  received: boolean;
  deduped: boolean;
  wamid: string;
  session_id: string;
  replies: string[];
}

interface UssdTurn {
  session_id: string;
  resp: string;
  resp_type: "continue" | "end";
  service_code: string;
  chars: number;
}

interface UssdLogEntry {
  dial: string;
  resp: string;
  chars: number;
  resp_type: "continue" | "end";
}

interface SessionRow {
  id: string;
  channel: "whatsapp" | "ussd";
  phone: string;
  state: string;
  event_id: string | null;
  order_id: string | null;
  claim_code: string | null;
  messages: number;
  created_at: string;
  updated_at: string;
}

interface ClaimPass {
  right_id: string;
  status: string;
  holder_label: string;
  display: { code: string; window_remaining: number; status: string };
}

interface ClaimSuccess {
  claimed: string;
  order_id: string;
  channel: string;
  order: OrderView | null;
  passes: ClaimPass[];
  message: string;
}

/* ---------------- constants + tiny helpers ---------------- */

const WA_CHIPS = ["hi", "1", "2", "PAY", "STATUS"];
const USSD_GATEWAY_KEY = "ussd-sandbox-gateway-key";
const DEFAULT_SERVICE_CODE = "*848#";

const DARK_SCROLLBAR =
  "thin-scrollbar";
const GREEN_SCROLLBAR =
  "[scrollbar-width:thin] [scrollbar-color:var(--th-ok)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-th-ok/60";

/** The ONE call engineFetch cannot make: the USSD gateway needs the sandbox
 * carrier key header. Same-origin proxy path as engineFetch (the route
 * handler forwards x-gateway-key), same Bearer demo-fan token, same
 * EngineError surfacing. */
async function ussdGateway(body: { session_id: string; phone: string; text: string }): Promise<UssdTurn> {
  const res = await fetch("/api/engine/channels/ussd", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${ROLE_TOKENS.fan}`,
      "x-gateway-key": USSD_GATEWAY_KEY,
    },
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || !data) {
    const code = typeof data?.error === "string" ? (data.error as string) : "UNKNOWN";
    const message =
      typeof data?.message === "string"
        ? (data.message as string)
        : `gateway error — HTTP ${res.status}. Retry the same turn: the session may have advanced while the screen render failed.`;
    throw new EngineError(code, message, res.status);
  }
  return data as unknown as UssdTurn;
}

function orderStateTone(state: string): string {
  if (state === "PAID_ISSUED") return "text-th-ok";
  if (state === "EXPIRED" || state === "REVERSED") return "text-th-danger";
  if (state === "HELD" || state === "PAYMENT_PENDING" || state === "NEW") return "text-th-warn";
  return "text-th-soft";
}

function ChannelBadge({ channel }: { channel: "whatsapp" | "ussd" }) {
  return channel === "whatsapp" ? (
    <Badge variant="outline" className="bg-th-ok/10 text-th-ok border-th-ok/50">WhatsApp</Badge>
  ) : (
    <Badge variant="outline" className="bg-th-warn/10 text-th-warn border-th-warn/50">USSD</Badge>
  );
}

function OutboundKindBadge({ kind, template, sms }: { kind: string; template: string | null; sms: boolean }) {
  if (kind === "template") {
    return (
      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-th-gold-fill/10 text-th-eyebrow border-th-gold-fill/40 mb-1">
        template{template ? ` · ${template}` : ""}
      </Badge>
    );
  }
  if (kind === "system") {
    return sms ? (
      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-th-warn/10 text-th-warn border-th-warn/40 mb-1">SMS</Badge>
    ) : (
      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-th-sunken text-th-soft border-th-line mb-1">system</Badge>
    );
  }
  if (kind === "menu") {
    return (
      <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-th-ok/10 text-th-ok border-th-ok/40 mb-1">menu</Badge>
    );
  }
  return null;
}

function StatCard({ label, value, sub, icon, children }: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-th-line bg-th-bg p-3 min-w-0">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-th-eyebrow flex items-center gap-1.5">
        {icon}{label}
      </p>
      <p className="font-outfit text-xl font-bold text-th-ink mt-1.5 leading-none truncate">{value}</p>
      {sub && <div className="text-[11px] text-th-faint mt-1.5 leading-snug space-y-0.5">{sub}</div>}
      {children}
    </div>
  );
}

function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-th-danger/50 bg-th-danger/10 px-3 py-2" role="alert">
      <p className="text-xs text-th-danger-soft leading-relaxed">{children}</p>
    </div>
  );
}

/* ---------------- the console ---------------- */

export function ChannelsConsole({ onViewPasses }: {
  onViewPasses?: () => void;
}) {
  /* ops metrics + sessions list */
  const [metrics, setMetrics] = useState<ChannelMetrics | null>(null);
  const [opsBusy, setOpsBusy] = useState(false);
  const [opsError, setOpsError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);

  /* WhatsApp — the fan's phone */
  const [waPhone, setWaPhone] = useState("+263771000001");
  const [waInput, setWaInput] = useState("");
  const [waBusy, setWaBusy] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [waSession, setWaSession] = useState<ChannelSession | null>(null);
  const [waTranscript, setWaTranscript] = useState<ChannelMessage[]>([]);
  const [waOrder, setWaOrder] = useState<OrderView | null>(null);
  const [waLast, setWaLast] = useState<{ wamid: string; deduped: boolean } | null>(null);

  /* USSD — the feature phone */
  const [ussdPhone, setUssdPhone] = useState("+263771000002");
  const [ussdSessionId, setUssdSessionId] = useState<string | null>(null);
  const [ussdDial, setUssdDial] = useState("");
  const [ussdScreen, setUssdScreen] = useState<string | null>(null);
  const [ussdChars, setUssdChars] = useState<number | null>(null);
  const [ussdRespType, setUssdRespType] = useState<"continue" | "end" | null>(null);
  const [ussdLog, setUssdLog] = useState<UssdLogEntry[]>([]);
  const [ussdInput, setUssdInput] = useState("");
  const [ussdBusy, setUssdBusy] = useState(false);
  const [ussdError, setUssdError] = useState<string | null>(null);

  /* claim widget — paste-tolerant since the V6 lane (Step 3); the fan-side
   * twin is the /?claim=<code> landing */
  const [claimCode, setClaimCode] = useState("");
  const [claimPhone, setClaimPhone] = useState("+263771000001");
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<{ code: string; message: string } | null>(null);
  const [claimResult, setClaimResult] = useState<ClaimSuccess | null>(null);

  const waScrollRef = useRef<HTMLDivElement>(null);
  const ussdScreenRef = useRef<HTMLDivElement>(null);
  const ussdLogRef = useRef<HTMLDivElement>(null);
  const claimCodeRef = useRef<HTMLInputElement>(null);
  const claimCardRef = useRef<HTMLDivElement>(null);

  /* ---------------- data loading ---------------- */

  const loadOps = useCallback(async () => {
    setOpsBusy(true);
    setOpsError(null);
    try {
      const m = await engineFetch<ChannelMetrics>("/api/channels/metrics", { role: "staff" });
      setMetrics(m);
      const s = await engineFetch<{ sessions: SessionRow[] }>("/api/channels/sessions?limit=40", { role: "staff" });
      setSessions(s.sessions ?? []);
    } catch (e) {
      setOpsError(e instanceof Error ? e.message : "ops load failed");
    } finally {
      setOpsBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadOps();
  }, [loadOps]);

  /* keep the newest content in view */
  useEffect(() => {
    const el = waScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [waTranscript]);
  useEffect(() => {
    const el = ussdScreenRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ussdScreen]);
  useEffect(() => {
    const el = ussdLogRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ussdLog]);

  const loadWaTranscript = useCallback(async (sessionId: string) => {
    const t = await engineFetch<SessionTranscript>(
      `/api/channels/session/${encodeURIComponent(sessionId)}`,
      { role: "staff" },
    );
    setWaSession(t.session);
    setWaTranscript(t.messages ?? []);
    setWaOrder(t.order ?? null);
  }, []);

  /* ---------------- WhatsApp ---------------- */

  const sendWa = useCallback(async (raw?: string) => {
    const text = (raw ?? waInput).trim();
    if (!text || waBusy) return;
    setWaBusy(true);
    setWaError(null);
    try {
      const r = await engineFetch<SimulateResponse>("/api/channels/whatsapp/simulate", {
        method: "POST",
        role: "fan",
        body: { phone: waPhone.trim(), text },
      });
      setWaLast({ wamid: r.wamid, deduped: !!r.deduped });
      if (!raw) setWaInput("");
      /* optimistic echo so the chat never blanks; the transcript reload below
       * replaces it with server truth (skipped on dedup — the wall dropped it) */
      if (!r.deduped) {
        const stamp = new Date().toISOString();
        setWaTranscript((prev) => [
          ...prev,
          { id: -Date.now(), direction: "inbound", kind: "text", template: null, text, meta: null, created_at: stamp },
          ...(r.replies ?? []).map((rep, i) => ({
            id: -Date.now() - i - 1,
            direction: "outbound" as const,
            kind: "text" as const,
            template: null,
            text: rep,
            meta: null,
            created_at: stamp,
          })),
        ]);
      }
      try {
        await loadWaTranscript(r.session_id);
      } catch {
        /* ops view hiccup — the local echo keeps the chat continuous */
      }
      void loadOps();
    } catch (e) {
      setWaError(e instanceof Error ? e.message : "whatsapp simulate failed");
    } finally {
      setWaBusy(false);
    }
  }, [waInput, waBusy, waPhone, loadWaTranscript, loadOps]);

  const newWaChat = useCallback(async () => {
    setWaTranscript([]);
    setWaSession(null);
    setWaOrder(null);
    setWaLast(null);
    setWaError(null);
    await sendWa("hi");
  }, [sendWa]);

  const openWaSession = useCallback(async (row: SessionRow) => {
    if (waBusy) return;
    setWaPhone(row.phone);
    setWaError(null);
    try {
      await loadWaTranscript(row.id);
    } catch (e) {
      setWaError(e instanceof Error ? e.message : "transcript load failed");
    }
  }, [waBusy, loadWaTranscript]);

  /* ---------------- USSD ---------------- */

  const dialUssd = useCallback(async (reply?: string) => {
    if (ussdBusy) return;
    const phone = ussdPhone.trim();
    if (!phone) {
      setUssdError("a phone number is required — the gateway keys sessions to it");
      return;
    }
    const svc = metrics?.service_code ?? DEFAULT_SERVICE_CODE;
    let sid: string;
    let dial: string;
    if (reply === undefined) {
      /* fresh dial: new call, new session id, accumulated string reset */
      sid = `ussd_${Math.random().toString(36).slice(2, 10)}`;
      dial = svc;
      setUssdLog([]);
    } else {
      const trimmed = reply.trim();
      if (!trimmed) return;
      if (!ussdSessionId || !ussdDial) {
        setUssdError(`dial ${svc} first — replies append to the dial string`);
        return;
      }
      if (ussdRespType === "end") {
        setUssdError("session ended — dial again to start a fresh call");
        return;
      }
      sid = ussdSessionId;
      dial = `${ussdDial}*${trimmed}`;
    }
    setUssdBusy(true);
    setUssdError(null);
    try {
      const turn = await ussdGateway({ session_id: sid, phone, text: dial });
      setUssdSessionId(turn.session_id);
      setUssdDial(dial);
      setUssdScreen(turn.resp);
      setUssdChars(turn.chars);
      setUssdRespType(turn.resp_type);
      setUssdLog((prev) => [...prev, { dial, resp: turn.resp, chars: turn.chars, resp_type: turn.resp_type }]);
      if (reply !== undefined) setUssdInput("");
      void loadOps();
    } catch (e) {
      setUssdError(e instanceof Error ? e.message : "ussd gateway call failed");
    } finally {
      setUssdBusy(false);
    }
  }, [ussdBusy, ussdPhone, metrics, ussdSessionId, ussdDial, ussdRespType, loadOps]);

  /* ---------------- claim ---------------- */

  const claimFromSession = useCallback((code: string, phone: string) => {
    setClaimCode(normalizeClaimCode(code));
    setClaimPhone(normalizeClaimPhone(phone));
    setClaimError(null);
    setClaimResult(null);
    claimCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    claimCodeRef.current?.focus();
  }, []);

  const doClaim = useCallback(async () => {
    const code = normalizeClaimCode(claimCode);
    const phone = normalizeClaimPhone(claimPhone);
    if (!code || !phone || claimBusy) return;
    setClaimBusy(true);
    setClaimError(null);
    setClaimResult(null);
    try {
      const r = await engineFetch<ClaimSuccess>("/api/channels/claim", {
        method: "POST",
        role: "fan",
        body: { code, phone },
      });
      setClaimResult(r);
      void loadOps();
    } catch (e) {
      if (e instanceof EngineError) setClaimError({ code: e.code, message: e.message });
      else setClaimError({ code: "UNKNOWN", message: e instanceof Error ? e.message : "claim failed" });
    } finally {
      setClaimBusy(false);
    }
  }, [claimCode, claimPhone, claimBusy, loadOps]);

  const serviceCode = metrics?.service_code ?? DEFAULT_SERVICE_CODE;
  const ussdEnded = ussdRespType === "end";

  return (
    <div className="space-y-6 pb-2">
      {/* A. header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-th-eyebrow">P2-S1 · conversational channels · same-origin engine proxy</p>
          <h2 className="font-outfit text-xl sm:text-2xl font-bold text-th-ink mt-1 flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-th-ok shrink-0" aria-hidden />
            Conversational channels — WhatsApp + USSD (P2-S1)
          </h2>
          <p className="text-xs text-th-faint mt-1.5 leading-relaxed max-w-3xl">
            One order state machine across channels (blueprint view 32) — same holds, same pricing, same passes as web checkout.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void loadOps()}
          disabled={opsBusy}
          className="border-th-line text-th-soft hover:bg-th-gold-fill/10 hover:text-th-ink h-11 shrink-0 self-start"
          aria-label="Refresh channel metrics"
        >
          {opsBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
          Refresh metrics
        </Button>
      </header>

      {/* B. metrics strip */}
      <section aria-label="Channel ops metrics" className="space-y-2">
        {opsError && <ErrorBanner>ops load failed — {opsError}</ErrorBanner>}
        {!metrics && !opsError && (
          <p className="text-xs text-th-faint py-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin inline mr-1.5" aria-hidden />
            loading channel metrics from the engine…
          </p>
        )}
        {metrics && (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <StatCard
              label="Sessions"
              value={metrics.sessions.total}
              sub={
                <>
                  <p>WhatsApp {metrics.sessions.whatsapp} · USSD {metrics.sessions.ussd}</p>
                  {metrics.sessions.by_state.length > 0 && (
                    <p className="font-mono text-[10px] text-th-ghost">
                      {metrics.sessions.by_state.map((s) => `${s.state} ${s.c}`).join(" · ")}
                    </p>
                  )}
                </>
              }
            />
            <StatCard
              label="Orders via channels"
              value={metrics.orders.created_via_channel}
              sub={
                <>
                  <p>paid/issued {metrics.orders.paid_issued}</p>
                  <p className="text-th-soft">conversion {metrics.orders.conversion_pct}%</p>
                </>
              }
            />
            <StatCard
              label="Webhook wall"
              icon={<ShieldCheck className="h-3.5 w-3.5 text-th-ok" aria-hidden />}
              value={metrics.wall.whatsapp_replayed_deduped}
              sub={
                <>
                  <p className="text-th-ok">replays deduped</p>
                  <p className="text-th-warn">forged rejected: {metrics.wall.whatsapp_forged_rejected}</p>
                </>
              }
            />
            <StatCard
              label="USSD menus"
              value={metrics.ussd.menus_sent}
              sub={<p>max menu screen {metrics.ussd.max_menu_chars}/{metrics.ussd.menu_limit}</p>}
            >
              {metrics.ussd.within_limit ? (
                <Badge variant="outline" className="mt-2 bg-th-ok/10 text-th-ok border-th-ok/50">
                  within limit
                </Badge>
              ) : (
                <Badge variant="outline" className="mt-2 bg-th-danger/10 text-th-danger border-th-danger/60">
                  OVER {metrics.ussd.menu_limit}
                </Badge>
              )}
            </StatCard>
            <StatCard
              label="Claims"
              value={metrics.claims.claimed}
              sub={
                <>
                  <p>of {metrics.claims.minted} minted</p>
                  <p className="text-th-soft">open {metrics.claims.open}</p>
                </>
              }
            />
            <StatCard
              label="Messages"
              value={metrics.messages.total}
              sub={
                <>
                  <p>in {metrics.messages.inbound} · out {metrics.messages.outbound}</p>
                  <p className="font-mono text-[10px] text-th-ghost">templates {metrics.messages.templates} · svc {metrics.service_code}</p>
                </>
              }
            />
          </div>
        )}
      </section>

      {/* C. the two phones */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* WhatsApp panel */}
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-th-ink flex items-center gap-1.5">
                <MessageCircle className="h-4 w-4 text-th-ok" aria-hidden /> WhatsApp — the fan&rsquo;s phone
              </p>
              <Badge variant="outline" className="font-mono text-[9px] bg-th-gold-fill/10 text-th-eyebrow border-th-gold-fill/40">
                signed webhook
              </Badge>
            </div>
            <p className="text-[11px] text-th-faint leading-relaxed">
              This panel plays the fan&rsquo;s phone: your text is signed into a Cloud-API-shaped payload server-side and run
              through the real signed webhook — the replies below are the bot&rsquo;s actual answers.
            </p>
            <div className="flex gap-2">
              <Input
                aria-label="WhatsApp phone number"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                disabled={waBusy}
                className="bg-th-bg border-th-line text-th-ink font-mono h-11 flex-1 min-w-0"
              />
              <Button
                onClick={() => void newWaChat()}
                disabled={waBusy}
                className="bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold h-11 px-4 shrink-0"
                aria-label="Start a new WhatsApp chat (sends hi)"
              >
                {waBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MessageCircle className="h-4 w-4" aria-hidden />}
                New chat
              </Button>
            </div>

            {/* session line */}
            {(waSession || waLast) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-th-faint">
                {waSession && <span className="text-th-soft">{waSession.id.slice(0, 16)}…</span>}
                {waSession && (
                  <span>state <span className="text-th-ink">{waSession.state}</span></span>
                )}
                {waOrder && (
                  <span>
                    order <span className="text-th-soft">{waOrder.order_id.slice(0, 14)}…</span>
                    {" · "}<span className={orderStateTone(waOrder.state)}>{waOrder.state}</span>
                  </span>
                )}
                {waLast && (
                  <span title={waLast.wamid}>
                    wamid {waLast.wamid.slice(0, 14)}…
                    {waLast.deduped ? " · " : ""}
                    {waLast.deduped && <span className="text-th-warn">replayed — deduped by the wall</span>}
                  </span>
                )}
                {waSession?.claim_code && (
                  <button
                    onClick={() => claimFromSession(waSession.claim_code as string, waSession.phone)}
                    className="text-th-soft hover:text-th-ink underline underline-offset-2 transition-colors"
                    aria-label="Copy this claim code and phone into the claim widget"
                  >
                    claim {waSession.claim_code} — fill the claim widget
                  </button>
                )}
              </div>
            )}

            {/* transcript */}
            <div
              ref={waScrollRef}
              role="log"
              aria-label="WhatsApp transcript"
              className={`th-photo max-h-[380px] sm:max-h-[430px] overflow-y-auto ${DARK_SCROLLBAR} space-y-2.5 pr-1 rounded-lg border border-th-line bg-th-deep/60 p-3`}
            >
              {waTranscript.length === 0 ? (
                <p className="text-[11px] text-th-ghost font-mono text-center py-8 leading-relaxed">
                  no chat yet — press New chat; it sends &ldquo;hi&rdquo; as the fan&rsquo;s phone
                </p>
              ) : (
                waTranscript.map((m) => (
                  <div key={`${m.id}-${m.created_at}`} className={`flex ${m.direction === "inbound" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[88%] rounded-xl border px-3 py-2 ${
                        m.direction === "inbound"
                          ? "bg-th-gold-fill/15 border-th-gold-fill/30 rounded-br-sm"
                          : "bg-th-bg border-th-line rounded-bl-sm"
                      }`}
                    >
                      <span className="sr-only">{m.direction === "inbound" ? "fan" : "bot"}:</span>
                      {m.direction === "outbound" && (
                        <OutboundKindBadge kind={m.kind} template={m.template} sms={!!m.meta?.sms} />
                      )}
                      <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-th-ink">{m.text}</p>
                      <p className="text-[9px] font-mono text-th-ghost mt-1 text-right">{fmtTime(m.created_at)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendWa();
              }}
              className="flex gap-2"
            >
              <Input
                aria-label="Message to send as the fan"
                value={waInput}
                onChange={(e) => setWaInput(e.target.value)}
                disabled={waBusy}
                placeholder="hi · 1 · 2 · PAY · STATUS"
                className="bg-th-bg border-th-line text-th-ink font-mono h-11 flex-1 min-w-0"
              />
              <Button
                type="submit"
                disabled={waBusy || !waInput.trim()}
                className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11 px-4 shrink-0"
                aria-label="Send WhatsApp message"
              >
                {waBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                Send
              </Button>
            </form>
            <div className="flex flex-wrap gap-1.5" aria-label="Quick replies">
              {WA_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void sendWa(chip)}
                  disabled={waBusy}
                  className="h-11 rounded-full border border-th-line bg-th-bg px-4 text-xs font-mono text-th-soft hover:border-th-gold-fill/50 hover:text-th-ink disabled:opacity-50 transition-colors"
                  aria-label={`Send ${chip}`}
                >
                  {chip}
                </button>
              ))}
            </div>
            {waError && <ErrorBanner>{waError}</ErrorBanner>}
          </CardContent>
        </Card>

        {/* USSD panel */}
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-th-ink flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-th-warn" aria-hidden /> USSD — the feature phone
              </p>
              <Badge variant="outline" className="font-mono text-[9px] bg-th-warn/10 text-th-warn border-th-warn/40">
                {serviceCode}
              </Badge>
            </div>
            <p className="text-[11px] text-th-faint leading-relaxed">
              Dial {serviceCode} like a fan on a feature phone — no data plan. Each reply appends to the dial string
              (*848#*2*1…) and every screen must fit {metrics?.ussd.menu_limit ?? 160} chars.
            </p>
            <div className="flex gap-2">
              <Input
                aria-label="USSD phone number"
                value={ussdPhone}
                onChange={(e) => setUssdPhone(e.target.value)}
                disabled={ussdBusy}
                className="bg-th-bg border-th-line text-th-ink font-mono h-11 flex-1 min-w-0"
              />
              <Button
                onClick={() => void dialUssd()}
                disabled={ussdBusy}
                className="bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold h-11 px-4 shrink-0"
                aria-label={`Dial ${serviceCode}`}
              >
                {ussdBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Smartphone className="h-4 w-4" aria-hidden />}
                Dial {serviceCode}
              </Button>
            </div>

            {/* the screen */}
            <div className="th-photo rounded-lg bg-black/80 border border-th-ok/40 p-4" role="status" aria-label="USSD screen">
              <div ref={ussdScreenRef} className={`max-h-56 overflow-y-auto ${GREEN_SCROLLBAR} pr-1`}>
                <p className="font-mono text-sm text-th-ok whitespace-pre-wrap leading-relaxed">
                  {ussdScreen ?? `— dial ${serviceCode} to reach TicketHive —`}
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-th-ok/25 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[10px]">
                <span className={(ussdChars ?? 0) > (metrics?.ussd.menu_limit ?? 160) ? "text-th-danger" : "text-th-ok/70"}>
                  chars: {ussdChars ?? "—"}/{metrics?.ussd.menu_limit ?? 160}
                </span>
                <span className="text-th-ok/70">resp_type: {ussdRespType ?? "—"}</span>
                <span className="text-th-ok/70">svc: {serviceCode}</span>
              </div>
            </div>

            {ussdEnded && (
              <p className="text-[11px] text-th-warn flex items-center gap-1.5" role="status">
                <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                Session ended — dial again (the next dial starts a fresh session id).
              </p>
            )}

            {/* reply composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void dialUssd(ussdInput);
              }}
              className="flex gap-2"
            >
              <Input
                aria-label="USSD reply number"
                inputMode="numeric"
                value={ussdInput}
                onChange={(e) => setUssdInput(e.target.value)}
                disabled={ussdBusy || !ussdSessionId || ussdEnded}
                placeholder={ussdEnded ? "session ended — dial again" : "reply no. (e.g. 2)"}
                className="bg-th-bg border-th-line text-th-ink font-mono h-11 flex-1 min-w-0"
              />
              <Button
                type="submit"
                disabled={ussdBusy || !ussdSessionId || ussdEnded || !ussdInput.trim()}
                className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-11 px-4 shrink-0"
                aria-label="Send USSD reply"
              >
                {ussdBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                Send
              </Button>
            </form>
            <p className="text-[10px] font-mono text-th-ghost">
              dial string: {ussdDial || "—"} · session {ussdSessionId ? `${ussdSessionId.slice(0, 16)}…` : "—"}
            </p>

            {/* session log */}
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-th-eyebrow">Session log — previous screens</p>
              <div ref={ussdLogRef} aria-label="USSD session log" className={`mt-1.5 max-h-40 overflow-y-auto ${DARK_SCROLLBAR} space-y-1.5 pr-1`}>
                {ussdLog.length === 0 ? (
                  <p className="text-[11px] text-th-ghost font-mono">no screens yet</p>
                ) : (
                  ussdLog.map((entry, i) => (
                    <div key={`${i}-${entry.dial}`} className="rounded-md border border-th-line bg-th-bg px-2.5 py-1.5">
                      <p className="font-mono text-[10px] text-th-soft">
                        {entry.dial} · {entry.resp_type} · {entry.chars}/{metrics?.ussd.menu_limit ?? 160}
                      </p>
                      <p className="font-mono text-[11px] text-th-faint whitespace-pre-wrap leading-snug mt-0.5">{entry.resp}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
            {ussdError && <ErrorBanner>{ussdError}</ErrorBanner>}
          </CardContent>
        </Card>
      </div>

      {/* D. claim widget */}
      <Card ref={claimCardRef} className="border-th-line bg-th-surface">
        <CardContent className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-th-ink flex items-center gap-1.5">
              <TicketCheck className="h-4 w-4 text-th-gold" aria-hidden /> Claim a code — channel orders land here
            </p>
            <span className="font-mono text-[10px] text-th-faint">role: fan · codes are single-use, bound to the ordering phone</span>
          </div>
          <p className="text-[11px] text-th-faint leading-relaxed">
            The pass_delivery WhatsApp template (or the USSD end screen) hands the fan a claim code; the fan redeems it at
            their claim link — the V6 web-first landing at <span className="font-mono">/?claim=&lt;code&gt;</span>. This widget
            is the same redemption driven from the ops side, paste-tolerant: paste the whole message and the code is extracted.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void doClaim();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <ClaimCodeField
              value={claimCode}
              onChange={setClaimCode}
              inputRef={claimCodeRef}
              placeholder="claim code (e.g. FXG86232)"
            />
            <div className="min-w-0 flex-1">
              <Input
                aria-label="Phone number that ordered"
                value={claimPhone}
                onChange={(e) => setClaimPhone(normalizeClaimPhone(e.target.value))}
                type="tel"
                inputMode="tel"
                placeholder="the phone that ordered"
                className="bg-th-bg border-th-line text-th-ink font-mono h-12 w-full"
              />
              <p className="mt-1.5 min-h-[1rem] text-[11px] leading-snug text-th-faint">
                The number that ordered — wrong-number claims are refused.
              </p>
            </div>
            <Button
              type="submit"
              disabled={claimBusy || !claimCode.trim() || !claimPhone.trim()}
              className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold h-12 px-5 shrink-0"
              aria-label="Claim passes"
            >
              {claimBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <TicketCheck className="h-4 w-4" aria-hidden />}
              Claim passes
            </Button>
          </form>
          <button
            type="button"
            onClick={() =>
              window.open(`/?claim=${encodeURIComponent(normalizeClaimCode(claimCode))}`, "_blank", "noopener")
            }
            disabled={!normalizeClaimCode(claimCode)}
            className="inline-flex min-h-11 items-center gap-1.5 self-start text-xs font-semibold text-th-gold hover:text-th-gold-strong disabled:text-th-faint disabled:cursor-not-allowed transition-colors"
            title="Opens /?claim=<code> — the V6 web-first fan landing (what a fan tapping the claim link sees)"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open the fan claim landing — /?claim={normalizeClaimCode(claimCode) || "code"}
          </button>

          {claimError && (
            <div className="rounded-lg border border-th-danger/50 bg-th-danger/10 px-3 py-2" role="alert">
              <p className="text-xs text-th-danger-soft font-semibold">Claim failed — {claimError.code}</p>
              <p className="text-xs text-th-danger-soft/80 mt-0.5">{claimError.message}</p>
            </div>
          )}

          {claimResult && (
            <div className="rounded-xl border border-th-ok/60 bg-th-ok/10 p-4 space-y-3" role="status" aria-live="polite">
              <p className="text-sm text-th-ok font-semibold flex items-center gap-2">
                <TicketCheck className="h-4 w-4 shrink-0" aria-hidden /> {claimResult.message}
              </p>
              <p className="text-[11px] font-mono text-th-soft">
                order {claimResult.order_id} · via {claimResult.channel}
                {claimResult.order ? ` · ${claimResult.order.state} · ${claimResult.order.qty} pass(es)` : ""}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {claimResult.passes.map((p) => (
                  <div key={p.right_id} className="rounded-lg border border-th-line bg-th-bg p-3">
                    <p className="font-mono text-lg tracking-[0.3em] text-th-ink">{p.display?.code}</p>
                    <p className="text-[10px] font-mono text-th-faint mt-1">{p.holder_label} · {p.status}</p>
                    <p className="text-[10px] font-mono text-th-ghost mt-0.5">
                      rotation snapshot at claim: {p.display?.window_remaining}s of the 30s window — the live code re-derives in My passes
                    </p>
                  </div>
                ))}
              </div>
              {onViewPasses && (
                <Button
                  onClick={onViewPasses}
                  className="bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold h-11"
                  aria-label="View the claimed passes in My passes"
                >
                  <TicketCheck className="h-4 w-4" aria-hidden /> View in My passes
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* E. ops sessions list */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-th-ink flex items-center gap-1.5">
              <History className="h-4 w-4 text-th-gold" aria-hidden /> Ops — recent channel sessions
            </p>
            <Badge variant="outline" className="font-mono text-[10px] bg-th-bg text-th-soft border-th-line">
              {sessions.length} of last 40
            </Badge>
          </div>
          <div className={`max-h-96 overflow-y-auto ${DARK_SCROLLBAR} space-y-1.5 pr-1`} aria-label="Recent channel sessions">
            {sessions.length === 0 && !opsBusy && (
              <p className="text-xs text-th-ghost font-mono py-2">no sessions yet — start a chat or dial {serviceCode} above</p>
            )}
            {sessions.map((s) => (
              <div
                key={s.id}
                className="rounded-lg border border-th-line bg-th-bg px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs"
              >
                <ChannelBadge channel={s.channel} />
                <span className="font-mono text-th-soft">{s.phone}</span>
                <span className="font-mono text-[10px] text-th-faint">
                  state <span className="text-th-ink">{s.state}</span>
                </span>
                {s.order_id && (
                  <span className="font-mono text-[10px] text-th-faint">order {s.order_id.slice(0, 14)}…</span>
                )}
                {s.claim_code && <span className="font-mono text-[10px] text-th-ink">claim {s.claim_code}</span>}
                <span className="font-mono text-[10px] text-th-ghost">
                  {s.messages} msg · {fmtTime(s.updated_at)}
                </span>
                {s.channel === "whatsapp" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void openWaSession(s)}
                    disabled={waBusy}
                    className="ml-auto border-th-line text-th-soft hover:bg-th-gold-fill/10 hover:text-th-ink h-8"
                    aria-label={`Open transcript for WhatsApp session ${s.id}`}
                  >
                    Open transcript
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
