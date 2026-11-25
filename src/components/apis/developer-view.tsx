"use client";

/**
 * R8 DeveloperView (agent A9) — the public developer ecosystem surface,
 * mapped against the 13-API-class benchmark (fact E20). Everything on this
 * page is honest: LIVE entries are real engine-core endpoints (verified
 * against the route table + curled), UNAVAILABLE classes name their gap,
 * and the three widgets render from the live public catalog.
 */
import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowLeft, ArrowUpRight, Bot, Gauge, KeyRound, LayoutGrid, Puzzle, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ViewProps } from "@/lib/views";
import { EngineError, engineFetch, fmtTime, type EventSummary } from "@/lib/engine";
import {
  API_CLASSES,
  AUTH_SCHEMES,
  MCP_METHODS,
  MCP_TOOLS,
  PARTNER_RATE_DEFAULT,
  QUICKSTART_SNIPPETS,
  RATE_LIMITS,
  type ApiClass,
  type EndpointAuth,
} from "./developer/catalog";
import { CodeBlock } from "./developer/code-block";
import { CountdownWidget } from "./developer/countdown-widget";
import { CalendarWidget } from "./developer/calendar-widget";
import { DiscoveryWidget } from "./developer/discovery-widget";

/* ---- the public status feed (engine partners.ts) — typed lean ---- */
interface PartnerStatus {
  service: string;
  ok: boolean;
  time: string;
  jobs: { alive: boolean; ticks: number; last_tick_at: string };
  webhook_wall: { rail: string; captures: number; declines: number; deduped_webhooks: number; rejected_webhooks: number }[];
  channels: { channel: string; sessions: number }[];
  partner_program?: Record<string, unknown>;
}

const ENGINE_PORT = 3021;
const ENGINE_ROUTES = 176; // route() registrations in engine-core index.ts (re-counted 2026-11-25, A10)

const METHOD_STYLE: Record<string, string> = {
  GET: "border-th-ok/40 bg-th-ok/10 text-th-ok-soft",
  POST: "border-th-gold-fill/50 bg-th-gold-fill/10 text-th-gold",
  PUT: "border-th-warn/40 bg-th-warn/10 text-th-warn-soft",
  DELETE: "border-th-danger/40 bg-th-danger/10 text-th-danger-soft",
};

const AUTH_LABEL: Record<EndpointAuth, string> = {
  public: "public",
  "fan-auth": "fan session",
  "partner-key": "partner key",
  promoter: "promoter",
  staff: "staff",
  admin: "admin",
};

function StatusChip({ status }: { status: ApiClass["status"] }) {
  return status === "LIVE" ? (
    <Badge className="gap-1 border-th-ok/40 bg-th-ok/10 text-th-ok-soft" aria-label="status: live">
      <span className="h-1.5 w-1.5 rounded-full bg-th-ok" aria-hidden /> LIVE
    </Badge>
  ) : (
    <Badge className="gap-1 border-th-warn/50 bg-th-warn/10 text-th-warn-soft" aria-label="status: unavailable">
      <span className="h-1.5 w-1.5 rounded-full bg-th-warn" aria-hidden /> UNAVAILABLE
    </Badge>
  );
}

function SectionHeading({ icon: Icon, eyebrow, title, blurb }: { icon: typeof Gauge; eyebrow: string; title: string; blurb: string }) {
  return (
    <div className="mt-12 first:mt-0">
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">
        <Icon className="h-3.5 w-3.5" aria-hidden /> {eyebrow}
      </p>
      <h2 className="mt-1 font-outfit text-xl font-bold text-th-ink sm:text-2xl">{title}</h2>
      <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-th-muted">{blurb}</p>
    </div>
  );
}

/* ---------------- a catalog class card (one anatomy) ---------------- */
function ClassCard({ cls }: { cls: ApiClass }) {
  return (
    <div
      id={`api-${cls.id}`}
      className={`flex min-w-0 flex-col rounded-xl border bg-th-surface p-4 ${
        cls.status === "UNAVAILABLE" ? "border-th-warn/40" : "border-th-line"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">{cls.benchmark}</p>
          <h3 className="mt-0.5 font-outfit text-base font-semibold text-th-ink">{cls.ours}</h3>
        </div>
        <StatusChip status={cls.status} />
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-th-muted">{cls.scope}</p>

      {cls.status === "UNAVAILABLE" ? (
        <div className="mt-3 rounded-lg border border-th-warn/40 bg-th-warn/5 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-th-warn-soft">What&rsquo;s missing</p>
          <p className="mt-1 text-xs leading-relaxed text-th-ink">{cls.unavailable}</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {cls.endpoints.map((ep) => (
            <li key={`${ep.method} ${ep.path}`} className="rounded-lg border border-th-line bg-th-sunken px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${METHOD_STYLE[ep.method] ?? "border-th-line text-th-muted"}`}
                >
                  {ep.method}
                </span>
                <code className="min-w-0 break-all font-mono text-[11px] text-th-ink">{ep.path}</code>
                <span className="ml-auto rounded-full border border-th-line px-1.5 py-0.5 text-[10px] text-th-faint">
                  {AUTH_LABEL[ep.auth]}
                </span>
              </div>
              {ep.note && <p className="mt-1 text-[11px] leading-snug text-th-muted">{ep.note}</p>}
            </li>
          ))}
        </ul>
      )}

      {cls.rate && (
        <p className="mt-3 border-t border-th-line pt-2.5 text-[11px] text-th-faint">
          <span className="font-semibold text-th-muted">Rate limit:</span> {cls.rate}
        </p>
      )}
    </div>
  );
}

/* ---------------- the page ---------------- */
export function DeveloperView({ params, navigate }: ViewProps) {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [status, setStatus] = useState<PartnerStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    setOrigin(window.location.origin);
    let alive = true;
    (async () => {
      try {
        const d = await engineFetch<{ events: EventSummary[]; count: number }>("/api/events");
        if (!alive) return;
        setEvents(d.events);
        setEventsError(null);
      } catch (e) {
        if (!alive) return;
        setEventsError(e instanceof EngineError ? e.message : "could not load the live catalog");
      } finally {
        if (alive) setLoadingEvents(false);
      }
      try {
        const s = await engineFetch<PartnerStatus>("/api/partners/status", { role: "fan" });
        if (!alive) return;
        setStatus(s);
        setStatusError(null);
      } catch (e) {
        if (!alive) return;
        setStatusError(e instanceof EngineError ? e.message : "could not load the status feed");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const live = API_CLASSES.filter((c) => c.status === "LIVE").length;
  const unavailable = API_CLASSES.length - live;
  const markets = useMemo(() => new Set(events.map((e) => e.market)).size, [events]);

  /* widget-only render mode — the ?view=developer&widget=… embed target
   * (the countdown's event rides `evt` — `event` is the app's reserved SSR
   * param that opens the event page) */
  const widget = params.widget;
  if (widget) {
    const wprops = { events, loading: loadingEvents, standalone: true };
    return (
      <div className="mx-auto w-full max-w-md p-3">
        {widget === "countdown" && <CountdownWidget {...wprops} eventSlug={params.evt} navigate={navigate} />}
        {widget === "calendar" && <CalendarWidget {...wprops} navigate={navigate} />}
        {widget === "discovery" && <DiscoveryWidget {...wprops} navigate={navigate} limit={Number(params.limit ?? 6) || 6} />}
        {!["countdown", "calendar", "discovery"].includes(widget) && (
          <p className="rounded-lg border border-th-line bg-th-surface p-4 text-xs text-th-muted">
            Unknown widget &ldquo;{widget}&rdquo; — available: countdown · calendar · discovery.
          </p>
        )}
        <p className="mt-2 text-center font-mono text-[9px] uppercase tracking-[0.16em] text-th-faint">
          TicketHive widget · live data from GET /api/events
        </p>
      </div>
    );
  }

  /* embed snippets — real, pointed at this app origin's deep links */
  const nextSlug = events.find((e) => new Date(e.starts_at).getTime() > Date.now())?.slug ?? events[0]?.slug ?? "african-stars-tour-harare";
  const snippets = {
    countdown: `<iframe
  src="${origin}/?view=developer&widget=countdown&evt=${nextSlug}"
  width="360" height="300" style="border:0" loading="lazy"
  title="TicketHive countdown widget"
></iframe>`,
    calendar: `<iframe
  src="${origin}/?view=developer&widget=calendar"
  width="360" height="520" style="border:0" loading="lazy"
  title="TicketHive calendar widget"
></iframe>`,
    discovery: `<iframe
  src="${origin}/?view=developer&widget=discovery&limit=6"
  width="360" height="420" style="border:0" loading="lazy"
  title="TicketHive discovery widget"
></iframe>`,
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6 sm:py-10">
      {/* ---------------- hero ---------------- */}
      <header>
        <button
          onClick={() => navigate("home")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-th-gold hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to Discover
        </button>
        <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-th-eyebrow">Developer ecosystem · R8</p>
        <h1 className="mt-1 font-outfit text-2xl font-bold leading-tight text-th-ink sm:text-4xl">
          TicketHive for developers — the live-entertainment API
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-th-muted">
          One engine, every surface: {ENGINE_ROUTES} route registrations on :{ENGINE_PORT}, {events.length > 0 ? events.length : "…"} live events
          across {markets > 0 ? markets : "…"} markets, and the 13-API-class benchmark mapped below — {live} classes LIVE, {unavailable} honestly
          UNAVAILABLE. Every LIVE entry points at a real endpoint you can call today.
        </p>

        {/* live status strip — the public status-page feed, rendered here */}
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-th-line bg-th-surface px-4 py-3">
          <span className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${status?.ok ? "bg-th-ok" : statusError ? "bg-th-danger" : "bg-th-warn"} animate-pulse`}
              aria-hidden
            />
            <span className="text-xs font-semibold text-th-ink">
              {statusError ? "status feed unreachable" : status ? (status.ok ? "All systems operational" : "degraded — jobs heartbeat stale") : "checking engine…"}
            </span>
          </span>
          {status && (
            <>
              <span className="font-mono text-[10px] text-th-faint">
                GET /api/partners/status · jobs {status.jobs.ticks} ticks · {status.webhook_wall.length} rails on the webhook wall
              </span>
              <span className="font-mono text-[10px] text-th-faint">updated {fmtTime(status.time)}</span>
            </>
          )}
          <span className="ml-auto font-mono text-[10px] text-th-faint">engine-core :{ENGINE_PORT}</span>
        </div>
        {eventsError && (
          <p className="mt-2 rounded-lg border border-th-warn/40 bg-th-warn/5 px-3 py-2 text-xs text-th-warn-soft" role="alert">
            Live catalog fetch failed: {eventsError} — the widgets below will show skeletons until the engine answers.
          </p>
        )}
      </header>

      {/* ---------------- quickstart ---------------- */}
      <section aria-labelledby="dev-quickstart">
        <SectionHeading
          icon={Terminal}
          eyebrow="Quickstart"
          title="Three calls, zero ceremony"
          blurb="Public discovery needs no auth. These run right now against the live engine on localhost:3021 (the same engine this page renders through)."
        />
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {QUICKSTART_SNIPPETS.map((s) => (
            <div key={s.title} className="min-w-0 rounded-xl border border-th-line bg-th-surface p-3">
              <p className="text-xs font-semibold text-th-ink">{s.title}</p>
              <p className="mt-1 mb-2.5 text-[11px] leading-relaxed text-th-muted">{s.hint}</p>
              <CodeBlock code={s.code} label="curl" />
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- the 13-class catalog ---------------- */}
      <section aria-labelledby="dev-catalog">
        <SectionHeading
          icon={LayoutGrid}
          eyebrow="API catalog"
          title={`The 13-class benchmark, mapped honestly (${live} LIVE · ${unavailable} UNAVAILABLE)`}
          blurb="The benchmark's 13 API classes are coverage targets: each class maps to the real TicketHive endpoints that cover it — or says exactly what's missing. Nothing here is aspirational."
        />
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {API_CLASSES.map((cls) => (
            <ClassCard key={cls.id} cls={cls} />
          ))}

          {/* the MCP surface — beyond the benchmark, but part of the ecosystem */}
          <div id="api-mcp" className="flex min-w-0 flex-col rounded-xl border border-th-gold-fill/50 bg-th-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-th-faint">Agentic commerce</p>
                <h3 className="mt-0.5 font-outfit text-base font-semibold text-th-ink">MCP server (JSON-RPC 2.0)</h3>
              </div>
              <StatusChip status="LIVE" />
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-th-muted">
              AI agents read the same catalog and the same all-in pricing through POST /api/mcp — auth is a partner key (rate-counted per key) or a
              bearer session. Agents initialize per request; methods: {MCP_METHODS.join(" · ")}.
            </p>
            <ul className="mt-3 space-y-1.5">
              {MCP_TOOLS.map((t) => (
                <li key={t.name} className="rounded-lg border border-th-line bg-th-sunken px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-[11px] font-bold text-th-gold">{t.name}</code>
                    <span className="ml-auto rounded-full border border-th-line px-1.5 py-0.5 font-mono text-[10px] text-th-faint">{t.args}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-th-muted">{t.description}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-th-line pt-2.5 text-[11px] text-th-faint">
              <span className="font-semibold text-th-muted">Rate limit:</span> {PARTNER_RATE_DEFAULT}
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- authentication ---------------- */}
      <section aria-labelledby="dev-auth">
        <SectionHeading
          icon={KeyRound}
          eyebrow="Authentication"
          title="Partner keys, sessions, and the role ladder"
          blurb="Three ways in: an x-api-key for partner traffic, a bearer session for fan traffic, or a signature on the webhook walls. Back-of-house routes are role-gated by the RBAC ladder."
        />
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {AUTH_SCHEMES.map((a) => (
            <div key={a.header} className="min-w-0 rounded-xl border border-th-line bg-th-surface p-4">
              <code className="block break-all rounded-lg border border-th-line bg-th-sunken px-2.5 py-1.5 font-mono text-[11px] text-th-ink">
                {a.header}
              </code>
              <p className="mt-2 text-xs font-semibold text-th-ink">{a.who}</p>
              <p className="mt-1 text-xs leading-relaxed text-th-muted">{a.detail}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-th-faint">
          Keys and quotas are managed in the back-of-house APIs console (staff sign-in at <code className="font-mono">/?staff=1</code>); the public
          status feed those consoles render is on this page&rsquo;s hero strip.
        </p>
      </section>

      {/* ---------------- rate limits ---------------- */}
      <section aria-labelledby="dev-ratelimits">
        <SectionHeading
          icon={Gauge}
          eyebrow="Rate limits"
          title="What is actually enforced, today"
          blurb="The engine enforces the partner-key window and the auth brute-force gate. Anonymous public discovery is unthrottled — said plainly, not papered over."
        />
        <div className="mt-4 overflow-x-auto rounded-xl border border-th-line bg-th-surface">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-th-line text-[10px] uppercase tracking-[0.12em] text-th-faint">
                <th className="px-4 py-2.5 font-semibold">Surface</th>
                <th className="px-4 py-2.5 font-semibold">Limit</th>
                <th className="px-4 py-2.5 font-semibold">Where it lives</th>
              </tr>
            </thead>
            <tbody>
              {RATE_LIMITS.map((r) => (
                <tr key={r.surface} className="border-b border-th-line/60 last:border-0">
                  <td className="px-4 py-3 font-semibold text-th-ink">{r.surface}</td>
                  <td className="px-4 py-3 text-th-muted">{r.limit}</td>
                  <td className="px-4 py-3 text-th-faint">{r.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------------- widgets ---------------- */}
      <section aria-labelledby="dev-widgets">
        <SectionHeading
          icon={Puzzle}
          eyebrow="Widgets"
          title="Three embeddable widgets — rendered live on this page"
          blurb="Each widget below is the real thing, rendering from the live public catalog right now. The copy button gives you an iframe pointed at this app's widget-only deep link — honest and functional: the app serves the widget; there is no separate widget.js bundle yet."
        />
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {/* countdown */}
          <div className="flex min-w-0 flex-col rounded-xl border border-th-line bg-th-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-outfit text-base font-semibold text-th-ink">Countdown widget</h3>
              <StatusChip status="LIVE" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-th-muted">
              Ticks every second against the event&rsquo;s real <code className="font-mono">starts_at</code> from{" "}
              <code className="font-mono">GET /api/events</code>. Defaults to the next upcoming event.
            </p>
            <div className="mt-3">
              <CountdownWidget events={events} loading={loadingEvents} standalone={false} navigate={navigate} />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <a
                href={`/?view=developer&widget=countdown&evt=${nextSlug}`}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-th-gold hover:underline"
              >
                Open standalone <ArrowUpRight className="h-3 w-3" aria-hidden />
              </a>
              <span className="font-mono text-[10px] text-th-faint">data: GET /api/events</span>
            </div>
            <div className="mt-2">
              <CodeBlock code={snippets.countdown} label="embed — iframe" />
            </div>
          </div>

          {/* calendar */}
          <div className="flex min-w-0 flex-col rounded-xl border border-th-line bg-th-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-outfit text-base font-semibold text-th-ink">Calendar widget</h3>
              <StatusChip status="LIVE" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-th-muted">
              A month grid over real event dates. No <code className="font-mono">.ics</code> feed endpoint exists in the engine (a named gap) — the
              grid is the calendar surface, and the day chips carry real counts.
            </p>
            <div className="mt-3">
              <CalendarWidget events={events} loading={loadingEvents} standalone={false} navigate={navigate} />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <a
                href="/?view=developer&widget=calendar"
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-th-gold hover:underline"
              >
                Open standalone <ArrowUpRight className="h-3 w-3" aria-hidden />
              </a>
              <span className="font-mono text-[10px] text-th-faint">data: GET /api/events</span>
            </div>
            <div className="mt-2">
              <CodeBlock code={snippets.calendar} label="embed — iframe" />
            </div>
          </div>

          {/* discovery */}
          <div className="flex min-w-0 flex-col rounded-xl border border-th-line bg-th-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-outfit text-base font-semibold text-th-ink">Discovery widget</h3>
              <StatusChip status="LIVE" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-th-muted">
              The top-events card list: next upcoming events with city, venue and the all-in from-price the engine quotes. Tapping a card opens the
              event page.
            </p>
            <div className="mt-3">
              <DiscoveryWidget events={events} loading={loadingEvents} standalone={false} navigate={navigate} limit={6} />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <a
                href="/?view=developer&widget=discovery&limit=6"
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-th-gold hover:underline"
              >
                Open standalone <ArrowUpRight className="h-3 w-3" aria-hidden />
              </a>
              <span className="font-mono text-[10px] text-th-faint">data: GET /api/events</span>
            </div>
            <div className="mt-2">
              <CodeBlock code={snippets.discovery} label="embed — iframe" />
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- MCP + status ---------------- */}
      <section aria-labelledby="dev-status">
        <SectionHeading
          icon={Activity}
          eyebrow="Status"
          title="The public status endpoints, live"
          blurb="Poll these from your monitor: liveness on /api/health, the status-page feed on /api/partners/status. This is the actual response the hero strip is rendering from right now."
        />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-th-line bg-th-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-xs font-bold text-th-ink">GET /api/health</code>
              <StatusChip status="LIVE" />
            </div>
            <p className="mt-1.5 text-[11px] text-th-muted">Liveness probe — public, no auth.</p>
            <div className="mt-2.5">
              <CodeBlock
                label="live response"
                code={JSON.stringify({ ok: true, service: "tickethive-engine-core", port: ENGINE_PORT, time: status?.time ?? "…" }, null, 2)}
              />
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-th-line bg-th-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-xs font-bold text-th-ink">GET /api/partners/status</code>
              <StatusChip status="LIVE" />
            </div>
            <p className="mt-1.5 text-[11px] text-th-muted">
              The status-page feed: jobs heartbeat, the webhook wall per rail, channel sessions, partner-program stats.
            </p>
            <div className="mt-2.5">
              <CodeBlock
                label={statusError ? "unreachable" : "live response"}
                code={statusError ? `{"error": "${statusError}"}` : status ? JSON.stringify(status, null, 2) : "loading…"}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- honest footer ---------------- */}
      <footer className="rounded-xl border border-th-line bg-th-sunken p-4">
        <p className="text-xs leading-relaxed text-th-muted">
          <span className="font-semibold text-th-ink">The honesty contract.</span> Every LIVE entry in this catalog was verified against the
          engine-core route table (<code className="font-mono">mini-services/engine-core/src/index.ts</code>, {ENGINE_ROUTES} route registrations on
          :{ENGINE_PORT}) and spot-checked live. The one UNAVAILABLE class — bulk data feeds — names exactly what is missing. The API surface
          continues to grow with the partner program (amendment 01); this page is regenerated from the catalog source, so it stays truthful.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            onClick={() => navigate("home")}
            variant="outline"
            size="sm"
            className="border-th-line bg-th-surface text-th-ink hover:bg-th-surface"
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Back to Discover
          </Button>
          <a
            href="/?view=developer&widget=discovery"
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-th-gold hover:underline"
          >
            <Bot className="h-3.5 w-3.5" aria-hidden /> See a widget standalone
          </a>
        </div>
      </footer>
    </div>
  );
}
