"use client";

/**
 * APIs console (amendment 01, founder sign-off pending) — the partner &
 * platform API program made visible: the public status page (TM parity),
 * partner API keys with per-key rate limits, the API catalog (what the ~99
 * engine endpoints are, grouped, with their auth), OUTBOUND signed webhook
 * subscriptions with delivery log + in-app signature verification, and the
 * MCP agent console — a live JSON-RPC transcript against POST /api/mcp.
 *
 * Management calls ride engineFetch with the staff token; the status page is
 * public (anonymous). Every action is honest about what is sandbox.
 */

import { useCallback, useEffect, useState } from "react";
import { Activity, Copy, KeyRound, Loader2, Plug, RefreshCw, Send, ShieldCheck, Terminal, Webhook, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EngineError, engineFetch, fmtTime } from "@/lib/engine";

interface PartnerStatus {
  ok: boolean;
  service: string;
  time: string;
  jobs: { alive: boolean; ticks: number; last_tick_at: string };
  webhook_wall: { rail: string; captures: number; declines: number; deduped_webhooks: number; rejected_webhooks: number }[];
  channels: { channel: string; sessions: number }[];
  partner_program: {
    keys_total: number;
    keys_active: number;
    key_calls_total: number;
    subscriptions_active: number;
    deliveries_total: number;
    deliveries_delivered: number;
    default_sink_url: string;
    mcp: { endpoint: string; protocol: string; tools: string[] };
    public_api: { method: string; path: string; scope: string }[];
    webhook_events: string[];
  };
}

interface PartnerKey {
  id: string;
  name: string;
  masked_token: string;
  scopes: string[];
  rate_limit_per_min: number;
  calls_total: number;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface IssuedKey {
  id: string;
  name: string;
  token: string;
  scopes: string[];
  rate_limit_per_min: number;
}

interface Subscription {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  masked_secret: string;
  deliveries: number;
  delivered: number;
  created_at: string;
}

interface IssuedSub {
  id: string;
  name: string;
  secret: string;
  events: string[];
}

interface Delivery {
  id: string;
  subscription: string;
  event_type: string;
  status: "PENDING" | "DELIVERED" | "FAILED";
  response_code: number | null;
  signature: string;
  payload: { type?: string; data?: Record<string, unknown> };
  error: string | null;
  created_at: string;
}

interface VerifyResult {
  id: string;
  provided: string;
  expected: string | null;
  match: boolean;
}

interface McpTurn {
  label: string;
  req: unknown;
  res: unknown;
}

const EVENT_TYPES = ["order.paid", "event.published", "corporate.invoice.settled", "webhook.test"];
const RATE_CHOICES = [10, 30, 60, 120, 600];

const API_CATALOG: { group: string; rows: { m: string; p: string; auth: string; note: string }[] }[] = [
  {
    group: "Public · key-gated (discovery scope)",
    rows: [
      { m: "GET", p: "/api/events", auth: "x-api-key · anonymous", note: "the discovery feed — filters ?city= ?category= ?q=" },
      { m: "GET", p: "/api/events/:slug", auth: "x-api-key · anonymous", note: "event detail + live tier inventory" },
      { m: "POST", p: "/api/pricing/preview", auth: "x-api-key · anonymous", note: "all-in itemized quote — anti-drip" },
    ],
  },
  {
    group: "Agentic commerce",
    rows: [{ m: "POST", p: "/api/mcp", auth: "x-api-key · bearer", note: "MCP JSON-RPC 2.0 — search_events · get_event · preview_pricing" }],
  },
  {
    group: "Inbound integration walls (signed)",
    rows: [
      { m: "POST", p: "/api/webhooks/:rail", auth: "per-rail signature", note: "9 PSP rails — verify + dedup + immutable receipts" },
      { m: "POST", p: "/api/channels/whatsapp/webhook", auth: "X-Hub-Signature-256", note: "WhatsApp Cloud API inbound" },
      { m: "POST", p: "/api/channels/ussd", auth: "x-gateway-key", note: "USSD gateway turns (*848#)" },
    ],
  },
  {
    group: "Outbound partner webhooks (signed)",
    rows: [{ m: "—", p: "order.paid · event.published · corporate.invoice.settled · webhook.test", auth: "t/v1 HMAC-SHA256", note: "subscriptions below — Stripe-shaped signatures" }],
  },
  {
    group: "Commerce · channels · resale (the one state machine)",
    rows: [
      { m: "POST", p: "/api/orders · /api/holds · /api/payments/intents", auth: "bearer · captcha", note: "holds are atomic; captures ride the webhook wall" },
      { m: "POST", p: "/api/group/* · /api/resale/* · /api/channels/claim", auth: "bearer · claim token", note: "split-pay groups, capped resale, claim-code redemption" },
    ],
  },
  {
    group: "B2B consoles (RBAC: promoter / staff / admin)",
    rows: [
      { m: "*", p: "/api/promoter/*", auth: "promoter+", note: "self-service events, allocations, comps, door lists, settlement" },
      { m: "*", p: "/api/clients/*", auth: "staff / admin", note: "corporate clients + NET-terms invoice orders" },
      { m: "*", p: "/api/ops/* · /api/admin/* · /api/ledger/*", auth: "admin", note: "drills, recon, journal, payouts, fraud, VERIFY" },
    ],
  },
];

export function ApiConsole() {
  const [status, setStatus] = useState<PartnerStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // keys
  const [keys, setKeys] = useState<PartnerKey[]>([]);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [kName, setKName] = useState("");
  const [kRate, setKRate] = useState(60);
  const [issuedKey, setIssuedKey] = useState<IssuedKey | null>(null);
  const [copied, setCopied] = useState(false);

  // webhooks
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [sinkCaptures, setSinkCaptures] = useState(0);
  const [showSubForm, setShowSubForm] = useState(false);
  const [wName, setWName] = useState("");
  const [wUrl, setWUrl] = useState("");
  const [wEvents, setWEvents] = useState<string[]>(["order.paid", "webhook.test"]);
  const [issuedSub, setIssuedSub] = useState<IssuedSub | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  // MCP agent console
  const [agentQuery, setAgentQuery] = useState("harare");
  const [transcript, setTranscript] = useState<McpTurn[]>([]);
  const [agentBusy, setAgentBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [s, k, w, d] = await Promise.all([
        engineFetch<PartnerStatus>("/api/partners/status", { role: "fan" }),
        engineFetch<{ keys: PartnerKey[] }>("/api/partners/keys", { role: "staff" }),
        engineFetch<{ subscriptions: Subscription[] }>("/api/partners/webhooks/subscriptions", { role: "staff" }),
        engineFetch<{ deliveries: Delivery[]; sink_captures: number }>("/api/partners/webhooks/deliveries?limit=8", { role: "staff" }),
      ]);
      setStatus(s);
      setKeys(k.keys);
      setSubs(w.subscriptions);
      setDeliveries(d.deliveries);
      setSinkCaptures(d.sink_captures);
      setWUrl((prev) => prev || s.partner_program.default_sink_url);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to load the API program surface");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const issueKey = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await engineFetch<{ key: IssuedKey }>("/api/partners/keys", {
        method: "POST",
        role: "staff",
        body: { name: kName, scopes: ["discovery"], rate_limit_per_min: kRate },
      });
      setIssuedKey(res.key);
      setShowKeyForm(false);
      setKName("");
      setNotice(`Key "${res.key.name}" issued — ${res.key.rate_limit_per_min}/min, discovery scope.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "key issuance failed");
    } finally {
      setBusy(false);
    }
  }, [kName, kRate, loadAll]);

  const revokeKey = useCallback(async (id: string) => {
    setBusy(true);
    try {
      await engineFetch(`/api/partners/keys/${id}/revoke`, { method: "POST", role: "staff" });
      setNotice("Key revoked — calls now 401.");
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "revoke failed");
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  const createSub = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await engineFetch<{ subscription: IssuedSub }>("/api/partners/webhooks/subscriptions", {
        method: "POST",
        role: "staff",
        body: { name: wName, url: wUrl, events: wEvents },
      });
      setIssuedSub(res.subscription);
      setShowSubForm(false);
      setWName("");
      setNotice(`Subscription "${res.subscription.name}" live — ${wEvents.join(", ")}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "subscription creation failed");
    } finally {
      setBusy(false);
    }
  }, [wName, wUrl, wEvents, loadAll]);

  const toggleSub = useCallback(async (id: string, active: boolean) => {
    setBusy(true);
    try {
      await engineFetch(`/api/partners/webhooks/subscriptions/${id}/toggle`, { method: "POST", role: "staff", body: { active } });
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "toggle failed");
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  const testSub = useCallback(async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await engineFetch("/api/partners/webhooks/test", { method: "POST", role: "staff", body: { subscription_id: id } });
      setNotice("Signed test event delivered — see the log below.");
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "test send failed");
    } finally {
      setBusy(false);
    }
  }, [loadAll]);

  const verify = useCallback(async (id: string) => {
    setBusy(true);
    try {
      const v = await engineFetch<VerifyResult>(`/api/partners/webhooks/verify/${id}`, { role: "staff" });
      setVerifyResult(v);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "verify failed");
    } finally {
      setBusy(false);
    }
  }, []);

  const mcpCall = useCallback(async (label: string, body: Record<string, unknown>) => {
    setAgentBusy(true);
    try {
      const res = await engineFetch("/api/mcp", { method: "POST", role: "staff", body: { jsonrpc: "2.0", id: Date.now(), ...body } });
      setTranscript((t) => [...t.slice(-5), { label, req: body, res }]);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "MCP call failed");
    } finally {
      setAgentBusy(false);
    }
  }, []);

  const agentSearch = useCallback(async () => {
    await mcpCall(`tools/call · search_events "${agentQuery}"`, { method: "tools/call", params: { name: "search_events", arguments: { q: agentQuery } } });
  }, [agentQuery, mcpCall]);

  const program = status?.partner_program;

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-th-ink">
            <Webhook className="h-5 w-5 text-th-gold" aria-hidden /> API &amp; partners
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-th-soft">
            The partner &amp; platform API program: keys with published quotas, outbound signed webhooks, the MCP agent surface and the public
            status page — blueprint view 27&rsquo;s &ldquo;parity with the TM developer portal&rdquo; row, made executable.
            <span className="ml-1 text-th-faint">Amendment 01 (founder sign-off pending) · platform/ops/blueprint-amendments/amendment-01-partner-platform-api-program.md</span>
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadAll()} className="h-9">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
        </Button>
      </div>

      {(error || notice) && (
        <div className={`rounded-lg border px-3 py-2 text-xs ${error ? "border-th-warn/40 bg-th-warn/10 text-th-warn" : "border-th-ok/30 bg-th-ok/10 text-th-ok"}`} role="status">
          {error ?? notice}
        </div>
      )}

      {/* status page strip (public endpoint) */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-th-ink">
              <span className={`h-2 w-2 rounded-full ${status?.ok ? "bg-th-ok" : "bg-th-warn"}`} aria-hidden />
              {status ? (status.ok ? "All systems operational" : "degraded — check jobs heartbeat") : "loading…"}
            </span>
            <span className="font-mono text-[10px] text-th-faint">GET /api/partners/status — public, poll from your monitor</span>
            {status && (
              <>
                <span className="text-[11px] text-th-muted">jobs 1s-loop: <span className={status.jobs.alive ? "text-th-ok" : "text-th-warn"}>{status.jobs.alive ? "alive" : "stale"}</span> · {status.jobs.ticks} ticks</span>
                <span className="text-[11px] text-th-muted">rails: {status.webhook_wall.reduce((a, r) => a + r.captures, 0)} captures · {status.webhook_wall.reduce((a, r) => a + r.rejected_webhooks, 0)} forged rejected</span>
                <span className="text-[11px] text-th-muted">keys {program?.keys_active}/{program?.keys_total} active · {program?.key_calls_total} calls</span>
                <span className="text-[11px] text-th-muted">webhooks {program?.deliveries_delivered}/{program?.deliveries_total} delivered · sink captures {sinkCaptures}</span>
                <span className="text-[11px] text-th-muted">updated {status.time ? fmtTime(status.time) : ""}</span>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* partner keys + issued banner */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              <KeyRound className="h-4 w-4 text-th-gold" aria-hidden /> Partner API keys
            </p>
            <Button size="sm" className="h-8" onClick={() => setShowKeyForm((v) => !v)}>
              {showKeyForm ? "Close" : "Issue key"}
            </Button>
          </div>

          {issuedKey && (
            <div className="mb-3 rounded-lg border border-th-ok/40 bg-th-ok/5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-th-ok">Key issued — shown once:</p>
                  <p className="mt-0.5 break-all font-mono text-xs text-th-ink">{issuedKey.token}</p>
                  <p className="mt-1 text-[10px] text-th-faint">scope {issuedKey.scopes.join(", ")} · quota {issuedKey.rate_limit_per_min}/min — calls over quota get 429 (the published quota, B17 &ldquo;policy now&rdquo;).</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() => {
                      void navigator.clipboard.writeText(issuedKey.token).then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1600);
                      });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden /> {copied ? "Copied" : "Copy key"}
                  </Button>
                  <Button variant="ghost" size="sm" className="h-8" onClick={() => setIssuedKey(null)} aria-label="Dismiss"><X className="h-4 w-4" aria-hidden /></Button>
                </div>
              </div>
            </div>
          )}

          {showKeyForm && (
            <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs text-th-soft">
                Key name
                <Input value={kName} onChange={(e) => setKName(e.target.value)} placeholder="retail-till-pilot" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Rate limit (published quota)
                <select value={kRate} onChange={(e) => setKRate(Number(e.target.value))} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  {RATE_CHOICES.map((r) => <option key={r} value={r}>{r}/min</option>)}
                </select>
              </label>
              <label className="text-xs text-th-soft">
                Scope
                <select disabled className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-sunken px-2 text-sm text-th-faint">
                  <option>discovery (commerce opens P2)</option>
                </select>
              </label>
              <div className="sm:col-span-3">
                <Button size="sm" className="h-9" disabled={busy || !kName} onClick={() => void issueKey()}>
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Issue
                </Button>
              </div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto thin-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th className="px-2 py-2 font-semibold">Key</th>
                  <th className="px-2 py-2 font-semibold">Token</th>
                  <th className="px-2 py-2 font-semibold">Quota</th>
                  <th className="px-2 py-2 font-semibold">Calls</th>
                  <th className="px-2 py-2 font-semibold">Last used</th>
                  <th className="px-2 py-2 font-semibold">State</th>
                  <th className="px-2 py-2 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {!keys.length && (
                  <tr><td colSpan={7} className="px-2 py-5 text-center text-th-faint">No keys yet — issue the first one.</td></tr>
                )}
                {keys.map((k) => (
                  <tr key={k.id} className="border-t border-th-line">
                    <td className="px-2 py-2 font-medium text-th-ink">{k.name}</td>
                    <td className="px-2 py-2 font-mono text-[10px] text-th-faint">{k.masked_token}</td>
                    <td className="px-2 py-2 font-mono text-th-soft">{k.rate_limit_per_min}/min</td>
                    <td className="px-2 py-2 font-mono text-th-ink">{k.calls_total}</td>
                    <td className="px-2 py-2 text-th-faint">{k.last_used_at ? fmtTime(k.last_used_at) : "—"}</td>
                    <td className="px-2 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${k.revoked_at ? "bg-th-sunken text-th-faint" : "bg-th-ok/15 text-th-ok"}`}>
                        {k.revoked_at ? "revoked" : "active"}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      {!k.revoked_at && (
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-th-warn" disabled={busy} onClick={() => void revokeKey(k.id)}>
                          Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* MCP agent console */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              <Terminal className="h-4 w-4 text-th-gold" aria-hidden /> MCP server — the agentic-commerce surface
            </p>
            <span className="font-mono text-[10px] text-th-faint">
              POST /api/mcp · protocol {program?.mcp.protocol} · tools: {(program?.mcp.tools ?? []).join(" · ")}
            </span>
          </div>
          <p className="mb-3 max-w-3xl text-[11px] leading-relaxed text-th-muted">
            AI agents get the same catalog and all-in pricing through the same gates — no private paths. This is the founder&rsquo;s
            &ldquo;MCP&rdquo; answer made concrete: a clean-room Model Context Protocol endpoint, read-only, key- or bearer-authed.
            Run a live JSON-RPC session below.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="h-8" disabled={agentBusy} onClick={() => void mcpCall("initialize", { method: "initialize", params: {} })}>
              {agentBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} initialize
            </Button>
            <Button size="sm" variant="outline" className="h-8" disabled={agentBusy} onClick={() => void mcpCall("tools/list", { method: "tools/list", params: {} })}>
              tools/list
            </Button>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Input
                value={agentQuery}
                onChange={(e) => setAgentQuery(e.target.value)}
                placeholder="agent query — e.g. harare"
                className="h-8 max-w-xs text-xs"
                aria-label="Agent query"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void agentSearch();
                }}
              />
              <Button size="sm" className="h-8" disabled={agentBusy || !agentQuery} onClick={() => void agentSearch()}>
                <Send className="h-3.5 w-3.5" aria-hidden /> Ask the agent
              </Button>
            </div>
          </div>
          {transcript.length > 0 && (
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto thin-scrollbar">
              {transcript.map((t, i) => (
                <div key={i} className="rounded-md border border-th-line bg-th-sunken p-2.5">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-th-eyebrow">{t.label}</p>
                  <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] leading-relaxed text-th-muted">
{JSON.stringify(t.res, null, 1)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* outbound webhooks */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-th-ink">
              <Activity className="h-4 w-4 text-th-gold" aria-hidden /> Outbound partner webhooks
            </p>
            <Button size="sm" className="h-8" onClick={() => setShowSubForm((v) => !v)}>{showSubForm ? "Close" : "New subscription"}</Button>
          </div>

          {issuedSub && (
            <div className="mb-3 rounded-lg border border-th-ok/40 bg-th-ok/5 p-3">
              <p className="text-[11px] font-semibold text-th-ok">Signing secret — shown once (verify with HMAC-SHA256 over &ldquo;t.body&rdquo;):</p>
              <p className="mt-0.5 break-all font-mono text-xs text-th-ink">{issuedSub.secret}</p>
              <div className="mt-1 flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => {
                    void navigator.clipboard.writeText(issuedSub.secret).then(() => setCopied(true));
                    setTimeout(() => setCopied(false), 1600);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden /> {copied ? "Copied" : "Copy secret"}
                </Button>
                <Button variant="ghost" size="sm" className="h-8" onClick={() => setIssuedSub(null)} aria-label="Dismiss"><X className="h-4 w-4" aria-hidden /></Button>
              </div>
            </div>
          )}

          {showSubForm && (
            <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-th-soft">
                Name
                <Input value={wName} onChange={(e) => setWName(e.target.value)} placeholder="retail till — Harare pilot" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Receiver URL
                <Input value={wUrl} onChange={(e) => setWUrl(e.target.value)} className="mt-1 h-9 font-mono text-[11px]" />
              </label>
              <div className="sm:col-span-2">
                <p className="text-xs text-th-soft">Events</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {EVENT_TYPES.map((ev) => (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => setWEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]))}
                      aria-pressed={wEvents.includes(ev)}
                      className={`rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors ${
                        wEvents.includes(ev) ? "border-th-gold-fill bg-th-pill text-th-ink" : "border-th-line bg-th-sunken text-th-faint"
                      }`}
                    >
                      {ev}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] text-th-faint">
                  The prefilled URL is the sandbox&rsquo;s first-party sink (engine → engine HTTP, real delivery). Production partners point at
                  their own https receivers — unreachable URLs record honest FAILED deliveries, never silent drops.
                </p>
              </div>
              <div className="sm:col-span-2">
                <Button size="sm" className="h-9" disabled={busy || !wName || !wEvents.length} onClick={() => void createSub()}>
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Subscribe
                </Button>
              </div>
            </div>
          )}

          <div className="max-h-56 overflow-y-auto thin-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th className="px-2 py-2 font-semibold">Subscription</th>
                  <th className="px-2 py-2 font-semibold">Events</th>
                  <th className="px-2 py-2 font-semibold">Delivered</th>
                  <th className="px-2 py-2 font-semibold">State</th>
                  <th className="px-2 py-2 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {!subs.length && (
                  <tr><td colSpan={5} className="px-2 py-5 text-center text-th-faint">No subscriptions yet.</td></tr>
                )}
                {subs.map((s) => (
                  <tr key={s.id} className="border-t border-th-line">
                    <td className="px-2 py-2">
                      <span className="font-medium text-th-ink">{s.name}</span>
                      <span className="block max-w-64 truncate font-mono text-[10px] text-th-faint">{s.url}</span>
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-th-soft">{s.events.join(", ")}</td>
                    <td className="px-2 py-2 font-mono text-th-ink">{s.delivered}/{s.deliveries}</td>
                    <td className="px-2 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${s.active ? "bg-th-ok/15 text-th-ok" : "bg-th-sunken text-th-faint"}`}>
                        {s.active ? "active" : "paused"}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex gap-1.5">
                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" disabled={busy || !s.active} onClick={() => void testSub(s.id)}>
                          Test
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" disabled={busy} onClick={() => void toggleSub(s.id, !s.active)}>
                          {s.active ? "Pause" : "Resume"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* delivery log */}
          <div className="mt-4">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-th-eyebrow">Delivery log — signed, recorded, verifiable</p>
            <div className="max-h-64 space-y-1.5 overflow-y-auto thin-scrollbar">
              {!deliveries.length && (
                <p className="px-2 py-4 text-center text-xs text-th-faint">No deliveries yet — fire a test or complete any purchase (order.paid fires on every verified capture).</p>
              )}
              {deliveries.map((d) => (
                <div key={d.id} className="rounded-md border border-th-line bg-th-sunken px-2.5 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-th-ink">
                        <span className="font-mono font-semibold">{d.event_type}</span>
                        <span className="mx-1.5 text-th-faint">→</span>
                        <span className="text-th-soft">{d.subscription}</span>
                        <span className="ml-2 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase" style={{}} aria-hidden={false}>
                          <span className={d.status === "DELIVERED" ? "text-th-ok" : d.status === "FAILED" ? "text-th-warn" : "text-th-faint"}>
                            {d.status}{d.response_code ? ` · ${d.response_code}` : ""}{d.error ? ` · ${d.error.slice(0, 40)}` : ""}
                          </span>
                        </span>
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-th-faint">sig {d.signature.slice(0, 34)}… · {fmtTime(d.created_at)}</p>
                    </div>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" disabled={busy} onClick={() => void verify(d.id)}>
                      <ShieldCheck className="h-3 w-3" aria-hidden /> Verify
                    </Button>
                  </div>
                  {verifyResult?.id === d.id && (
                    <p className={`mt-1.5 rounded px-2 py-1 font-mono text-[10px] ${verifyResult.match ? "bg-th-ok/10 text-th-ok" : "bg-th-warn/10 text-th-warn"}`}>
                      {verifyResult.match ? "signature MATCH — HMAC-SHA256 recomputed over the stored payload equals the delivered header" : "signature MISMATCH"}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* API catalog */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4">
          <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-th-ink">
            <Plug className="h-4 w-4 text-th-gold" aria-hidden /> API catalog
          </p>
          <p className="mb-3 max-w-3xl text-[11px] text-th-muted">
            ~99 engine endpoints behind one same-origin proxy (browser) / direct HTTP (services). The groups below are the program&rsquo;s
            public face; the full inventory lives in the ops corpus. OAuth/SSO, versioning + the commerce scope open at the public P2 launch —
            named, not hand-waved (amendment 01 §2.6).
          </p>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {API_CATALOG.map((g) => (
              <div key={g.group} className="rounded-lg border border-th-line bg-th-sunken p-3">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-th-eyebrow">{g.group}</p>
                <div className="space-y-1.5">
                  {g.rows.map((r) => (
                    <div key={r.p} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${r.m === "GET" ? "bg-th-ok/15 text-th-ok" : r.m === "POST" ? "bg-th-gold/15 text-th-gold" : "bg-th-surface text-th-faint"}`}>{r.m}</span>
                      <span className="font-mono text-[11px] text-th-ink">{r.p}</span>
                      <span className="text-[10px] text-th-faint">{r.auth} — {r.note}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
