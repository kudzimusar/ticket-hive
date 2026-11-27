"use client";

/**
 * Back-of-house staff gate — surface separation (2026-11-25).
 *
 * The founder's 2026-11-24 21:50 report, answered structurally: "Are all the
 * features I am seeing in the menu for the general public? … Where is the
 * dashboard to manage the rest of the stakeholders?" Ticketmaster's public
 * menu is consumer-only (their back-of-house — TM1, Host, Archtics-class
 * consoles — sits behind staff sign-in, never in the fan nav). Our build had
 * every stakeholder console welded into the public tab bar, unauthenticated.
 *
 * This module is the correction, mapped to the governing paper:
 * - Master plan view 14 S1: "auth + RBAC roles fan / promoter / staff /
 *   admin" — the engine already enforces the matrix; the UI now surfaces it.
 * - Venture blueprint views 27–31 (capability catalogs) + amendments 01/02:
 *   the consoles themselves; they stay, but gated.
 * - R5 teardown: fan marketplace is the public surface; stakeholder tools
 *   are a separate, authenticated surface.
 *
 * Two exports carry the surface:
 *  1. `StaffSignIn` — validates an access token against the live engine
 *     (GET /api/auth/whoami, 401 on bad token; fan tokens are rejected —
 *     fans have no back-of-house access).
 *  2. `BackOfHouseHome` — the role-scoped stakeholder dashboard: the
 *     "manage the rest of the stakeholders" landing (clients AR, channels,
 *     runway, on-call, platform pulse; promoter sees their events).
 *
 * Known demo caveat (stated honestly, not hidden): the underlying consoles
 * still exercise their seeded demo tokens; per-console session-token
 * plumbing is the next hardening step, filed with this stage's report.
 */

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle, ArrowRight, Building2, Hexagon, Library, Loader2, Lock,
  Megaphone, MessageCircle, RadioTower, ScanLine, ShieldCheck, Webhook,
} from "lucide-react";

import { TicketHiveLogo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { engineFetch, fmtMinor } from "@/lib/engine";
import type { Role } from "@/lib/engine";

/* ---------------- session ---------------- */

export type StaffRole = Extract<Role, "promoter" | "staff" | "admin">;

export interface StaffSession {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  token: string;
  /** LR05 (S04): the stored BOH credential decays — a stale staff entry is
   * dropped on load instead of surviving forever, and the engine revalidates
   * the credential on every restore (whoami). Stamped by saveStaffSession;
   * entries without it (pre-LR05) are treated as expired. */
  expires_at?: string;
}

const SESSION_KEY = "th_boh_session";

/** LR05 (S04): a back-of-house session lives at most 12h in the browser —
 * the server-side revalidation (whoami) remains the authority; this bounds
 * the localStorage lifetime of a staff credential. */
const BOH_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function loadStaffSession(): StaffSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (
      s && typeof s.token === "string" && s.token &&
      (s.role === "promoter" || s.role === "staff" || s.role === "admin")
    ) {
      // LR05 (S04): expiry check — a stored staff credential past its TTL (or
      // a pre-LR05 entry with no expiry stamp) is discarded (signed out)
      // rather than restored, and the engine revalidates the credential on
      // restore (whoami — a credential the engine no longer accepts decays
      // out of storage even if its TTL has not passed).
      if (typeof s.expires_at !== "string" || Date.parse(s.expires_at) <= Date.now()) {
        window.localStorage.removeItem(SESSION_KEY);
        return null;
      }
      // fire-and-forget server revalidation (whoami 401 → the entry decays)
      void fetch("/api/engine/auth/whoami", { headers: { Authorization: `Bearer ${s.token}` } })
        .then((r) => {
          if (!r.ok) window.localStorage.removeItem(SESSION_KEY);
        })
        .catch(() => { /* engine unreachable — keep the entry (offline tolerance) */ });
      return s as StaffSession;
    }
  } catch {
    // corrupt entry — treat as signed out
  }
  return null;
}

export function saveStaffSession(s: StaffSession) {
  // LR05 (S04): stamp the expiry at save time (the load-side check above
  // enforces it; app-shell revalidates against the engine on restore).
  window.localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...s, expires_at: new Date(Date.now() + BOH_SESSION_TTL_MS).toISOString() }),
  );
}

export function clearStaffSession() {
  window.localStorage.removeItem(SESSION_KEY);
}

/* ---------------- workspace tab catalog ---------------- */

export type WorkspaceTab = "home" | "gate" | "promoter" | "clients" | "catalogue" | "apis" | "channels" | "console";

/** Which destinations a role may open. The engine's REQUIRED_ROLE matrix is
 * the authority — this only mirrors it for the nav (gate/staff ≥ promoter;
 * the ops console is admin). */
export const WORKSPACE_TABS: { id: WorkspaceTab; label: string; icon: React.ReactNode; roles: StaffRole[] }[] = [
  { id: "home", label: "Overview", icon: <ShieldCheck className="h-4 w-4" aria-hidden />, roles: ["promoter", "staff", "admin"] },
  { id: "gate", label: "Gate ops", icon: <ScanLine className="h-4 w-4" aria-hidden />, roles: ["staff", "admin"] },
  { id: "promoter", label: "Promoter", icon: <Megaphone className="h-4 w-4" aria-hidden />, roles: ["promoter", "staff", "admin"] },
  { id: "clients", label: "Clients", icon: <Building2 className="h-4 w-4" aria-hidden />, roles: ["staff", "admin"] },
  { id: "catalogue", label: "Catalogue", icon: <Library className="h-4 w-4" aria-hidden />, roles: ["staff", "admin"] },
  { id: "apis", label: "APIs", icon: <Webhook className="h-4 w-4" aria-hidden />, roles: ["staff", "admin"] },
  { id: "channels", label: "Channels", icon: <MessageCircle className="h-4 w-4" aria-hidden />, roles: ["staff", "admin"] },
  { id: "console", label: "Track A console", icon: <Hexagon className="h-4 w-4" aria-hidden />, roles: ["admin"] },
];

export function workspaceTabsFor(role: StaffRole) {
  return WORKSPACE_TABS.filter((t) => t.roles.includes(role));
}

/* ---------------- sign-in ---------------- */

/** LR05 (S01): the one-click demo cast is a DEVELOPMENT convenience. Next
 * inlines process.env.NODE_ENV at build time — a production build compiles
 * this to an empty list, so the demo credentials never ship in the
 * production client bundle (mirrors the engine's ENGINE_DEMO_TOKENS gate). */
const DEMO_ACCOUNTS: { role: StaffRole; email: string; name: string; token: string; blurb: string }[] =
  process.env.NODE_ENV === "production"
    ? []
    : [
      { role: "admin", email: "admin@tickethive.africa", name: "Thandi (Admin)", token: "demo-admin", blurb: "Full platform: ops console, gates, AR, payouts, drills" },
      { role: "staff", email: "staff@tickethive.africa", name: "Sipho (Gate Staff)", token: "demo-staff", blurb: "Gate ops, channels, clients (read), API keys" },
      { role: "promoter", email: "promoter@tickethive.africa", name: "Kudzai (Promoter)", token: "demo-promoter", blurb: "Own events, allocations, comps, settlement" },
    ];

export function StaffSignIn({
  onAuthenticated,
  onCancel,
}: {
  onAuthenticated: (session: StaffSession) => void;
  onCancel: () => void;
}) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = useCallback(
    async (candidateToken: string) => {
      const t = candidateToken.trim();
      if (!t) {
        setError("Enter your staff access token.");
        return;
      }
      setBusy(true);
      setError(null);
      try {
        // the token is the credential — validated against the live engine,
        // never against a client-side list
        const res = await fetch("/api/engine/auth/whoami", {
          headers: { Authorization: `Bearer ${t}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.message === "invalid or missing access token"
            ? "Invalid access token. Check it and try again."
            : (data?.message ?? `Sign-in failed (HTTP ${res.status}).`));
          return;
        }
        const user = data?.user;
        if (!user || !user.role) {
          setError("Sign-in failed — unrecognized response.");
          return;
        }
        if (user.role === "fan") {
          setError("This is a fan account. Fans use the public site — no back-of-house access.");
          return;
        }
        onAuthenticated({
          id: user.id, email: user.email, name: user.name, role: user.role, token: t,
        } satisfies StaffSession);
      } catch {
        setError("Live engine unreachable — sign-in could not be validated. Retry shortly.");
      } finally {
        setBusy(false);
      }
    },
    [onAuthenticated],
  );

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-6 py-8">
      <div className="w-full max-w-md">
        <Card className="border-th-line bg-th-surface">
          <CardHeader className="space-y-3 pb-4">
            <div className="flex items-center justify-between gap-3">
              <TicketHiveLogo variant="auto" />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-sunken px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-th-muted">
                <Lock className="h-3 w-3" aria-hidden /> staff only
              </span>
            </div>
            <div>
              <CardTitle className="text-lg">Back of house</CardTitle>
              <p className="mt-1.5 text-sm text-th-muted">
                Stakeholder operations — promoters, gate staff, client managers,
                platform admins. The public marketplace stays on the fan site.
              </p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void signIn(token);
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="boh-email">Work email</Label>
                <Input
                  id="boh-email"
                  type="email"
                  autoComplete="username"
                  placeholder="you@tickethive.africa"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="boh-token">Access token</Label>
                <Input
                  id="boh-token"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Issued staff token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <p className="text-xs text-th-faint">
                  Tokens are issued per staff account and checked against the
                  live engine — a fan token is refused here.
                </p>
              </div>
              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-th-line bg-th-sunken p-3 text-sm text-th-ink">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-th-gold" aria-hidden />
                  <span>{error}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Button type="submit" disabled={busy} className="flex-1">
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                  {busy ? "Validating…" : "Sign in"}
                </Button>
                <Button type="button" variant="ghost" onClick={onCancel}>
                  Back to fan site
                </Button>
              </div>
            </form>

            {/* sandbox demo access — one-click role entry for founder review.
             * Production replaces this with issued credentials + SSO. */}
            <div className="rounded-lg border border-th-line bg-th-sunken p-3">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">
                Sandbox demo access
              </p>
              <div className="flex flex-col gap-1.5">
                {DEMO_ACCOUNTS.map((a) => (
                  <button
                    key={a.role}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEmail(a.email);
                      setToken(a.token);
                      void signIn(a.token);
                    }}
                    className="group flex min-h-11 items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-sm text-th-muted transition-colors hover:bg-th-surface hover:text-th-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-th-ink">{a.name}</span>
                      <span className="block truncate text-xs text-th-faint">{a.blurb}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-th-faint transition-colors group-hover:text-th-ink" aria-hidden />
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- back-of-house home (stakeholder dashboard) ---------------- */

interface ClientsMetrics {
  clients: number; invoices: number; invoiced_minor: number;
  outstanding_minor: number; overdue_minor: number; overdue_count: number;
}
interface ChannelsMetrics {
  sessions: { total: number; whatsapp: number; ussd: number };
  messages: { total: number; inbound: number; outbound: number };
  orders: { created_via_channel: number; paid_issued: number; conversion_pct: number };
}
interface RunwayState {
  phase: { horizon: string; phase0_opens: string; phase0_status: string; build_lane: string };
  steps: { id: string; title: string; status: string }[];
}
interface OpsStats {
  orders: Record<string, number>;
  holds: Record<string, number>;
}
interface PromoterEventRow {
  title: string; city: string; starts_at: string; tickets_sold: number;
  inventory_remaining: number; capacity: number; status: string;
}
interface Oncall {
  current: { primary_oncall: string; secondary_oncall: string } | null;
  next: { primary_oncall: string; week_start: string } | null;
}

function StatLine({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="min-w-0 truncate text-th-muted">{label}</span>
      <span
        className={`shrink-0 font-mono text-sm tabular-nums ${
          tone === "ok" ? "text-th-ok" : tone === "warn" ? "text-th-gold" : "text-th-ink"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function LinkCard({
  icon, title, children, action, onAction,
}: {
  icon: React.ReactNode; title: string; children?: React.ReactNode;
  action: string; onAction: () => void;
}) {
  return (
    <Card className="border-th-line bg-th-surface">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2.5 text-sm font-semibold text-th-ink">
          <span className="text-th-muted" aria-hidden>{icon}</span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {children}
        <Button variant="outline" size="sm" className="w-full justify-between" onClick={onAction}>
          {action}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Button>
      </CardContent>
    </Card>
  );
}

function CardSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true">
      <div className="h-4 w-full animate-pulse rounded bg-th-sunken" />
      <div className="h-4 w-2/3 animate-pulse rounded bg-th-sunken" />
    </div>
  );
}

export function BackOfHouseHome({
  session,
  onOpen,
  previewMode = false,
}: {
  session: StaffSession;
  onOpen: (tab: WorkspaceTab) => void;
  previewMode?: boolean;
}) {
  const [clients, setClients] = useState<ClientsMetrics | null>(null);
  const [channels, setChannels] = useState<ChannelsMetrics | null>(null);
  const [runway, setRunway] = useState<RunwayState | null>(null);
  const [stats, setStats] = useState<OpsStats | null>(null);
  const [oncall, setOncall] = useState<Oncall | null>(null);
  const [events, setEvents] = useState<PromoterEventRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (previewMode) return;
    let alive = true;
    const calls: Promise<void>[] = [];
    // role-scoped reads — the session token rides every call; the engine's
    // RBAC matrix (view 14 S1) is the authority on what comes back
    if (session.role === "admin") {
      calls.push(
        engineFetch<OpsStats>("/api/ops/stats", { token: session.token })
          .then((d) => { if (alive) setStats(d); })
          .catch(() => { if (alive) setFailed(true); }),
      );
    }
    if (session.role === "staff" || session.role === "admin") {
      calls.push(
        engineFetch<ClientsMetrics>("/api/clients/metrics", { token: session.token })
          .then((d) => { if (alive) setClients(d); })
          .catch(() => { if (alive) setFailed(true); }),
        engineFetch<ChannelsMetrics>("/api/channels/metrics", { token: session.token })
          .then((d) => { if (alive) setChannels(d); })
          .catch(() => { if (alive) setFailed(true); }),
        engineFetch<RunwayState>("/api/runway", { token: session.token })
          .then((d) => { if (alive) setRunway(d); })
          .catch(() => { if (alive) setFailed(true); }),
        engineFetch<Oncall>("/api/ops/oncall", { token: session.token })
          .then((d) => { if (alive) setOncall(d); })
          .catch(() => { if (alive) setFailed(true); }),
      );
    }
    if (session.role === "promoter") {
      calls.push(
        engineFetch<{ events: PromoterEventRow[] }>("/api/promoter/events", { token: session.token })
          .then((d) => { if (alive) setEvents(d.events); })
          .catch(() => { if (alive) setFailed(true); }),
      );
    }
    void Promise.allSettled(calls);
    return () => { alive = false; };
  }, [previewMode, session]);

  const stepStats = runway
    ? `${runway.steps.filter((s) => s.status === "done").length}/${runway.steps.length} steps done`
    : null;

  return (
    <div className="space-y-6">
      {/* greeting strip — who is signed in, at what authority */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-th-line bg-th-surface p-4 sm:p-5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-th-faint">Back of house</p>
          <h1 className="mt-1 truncate text-lg font-semibold text-th-ink sm:text-xl">
            {session.name}
          </h1>
          <p className="mt-0.5 truncate text-sm text-th-muted">{session.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-th-line bg-th-sunken px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-th-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-th-ok" aria-hidden />
            {session.role}
          </span>
          <span className="sr-only">Authority level: {session.role}</span>
        </div>
      </div>

      {previewMode ? (
        <LinkCard icon={<ShieldCheck aria-hidden />} title="Catalogue" action="Open Catalogue" onAction={() => onOpen("catalogue")}>
          <p>Review synthetic public submissions and open Demo Studio.</p>
        </LinkCard>
      ) : <>
      {failed && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-th-line bg-th-sunken p-3 text-sm text-th-muted">
          <RadioTower className="mt-0.5 h-4 w-4 shrink-0 text-th-gold" aria-hidden />
          <span>Some live metrics are unavailable right now (engine read refused or unreachable). Cards below show what loaded.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {session.role === "admin" && (
          <LinkCard icon={<Hexagon aria-hidden />} title="Platform pulse" action="Open Track A console" onAction={() => onOpen("console")}>
            {stats ? (
              <>
                <StatLine label="Orders paid & issued" value={String(stats.orders.PAID_ISSUED ?? 0)} tone="ok" />
                <StatLine label="Holds active" value={String(stats.holds.ACTIVE ?? 0)} />
                <StatLine label="Orders in flight" value={String((stats.orders.HELD ?? 0) + (stats.orders.NEW ?? 0) + (stats.orders.PAYMENT_PENDING ?? 0))} />
              </>
            ) : (
              <CardSkeleton />
            )}
            {runway && <StatLine label="Build runway" value={stepStats ?? "—"} />}
          </LinkCard>
        )}

        {session.role === "promoter" && (
          <LinkCard icon={<Megaphone aria-hidden />} title="Your events" action="Open promoter console" onAction={() => onOpen("promoter")}>
            {events ? (
              <>
                <StatLine label="Events on sale" value={String(events.filter((e) => e.status === "ON_SALE").length)} tone="ok" />
                <StatLine label="Tickets sold" value={String(events.reduce((a, e) => a + e.tickets_sold, 0))} />
                <StatLine label="Next up" value={events[0]?.city ?? "—"} />
              </>
            ) : (
              <CardSkeleton />
            )}
          </LinkCard>
        )}

        {(session.role === "staff" || session.role === "admin") && (
          <>
            <LinkCard icon={<Building2 aria-hidden />} title="Corporate clients — AR" action="Open clients console" onAction={() => onOpen("clients")}>
              {clients ? (
                <>
                  <StatLine label="Accounts" value={String(clients.clients)} />
                  <StatLine label="Invoiced" value={fmtMinor(clients.invoiced_minor)} />
                  <StatLine label="Outstanding" value={fmtMinor(clients.outstanding_minor)} />
                  {clients.overdue_count > 0 && <StatLine label="Overdue invoices" value={String(clients.overdue_count)} tone="warn" />}
                </>
              ) : (
                <CardSkeleton />
              )}
            </LinkCard>

            <LinkCard icon={<MessageCircle aria-hidden />} title="Conversational channels" action="Open channels console" onAction={() => onOpen("channels")}>
              {channels ? (
                <>
                  <StatLine label="WhatsApp / USSD sessions" value={`${channels.sessions.whatsapp} / ${channels.sessions.ussd}`} />
                  <StatLine label="Orders via channel" value={String(channels.orders.created_via_channel)} tone="ok" />
                  <StatLine label="Conversion" value={`${channels.orders.conversion_pct}%`} />
                </>
              ) : (
                <CardSkeleton />
              )}
            </LinkCard>

            <LinkCard icon={<ScanLine aria-hidden />} title="Gate operations" action="Open gate console" onAction={() => onOpen("gate")}>
              <StatLine label="Admission lanes" value="Scan · verify · revoke" />
              <StatLine label="Offline tolerance" value="10-min windows" />
              {oncall?.current && <StatLine label="On-call now" value={oncall.current.primary_oncall.split(" — ")[0] ?? "—"} />}
            </LinkCard>

            <LinkCard icon={<Webhook aria-hidden />} title="API & partner program" action="Open APIs console" onAction={() => onOpen("apis")}>
              <StatLine label="Surface" value="Keys · webhooks · MCP" />
              <StatLine label="Public status page" value="Live" tone="ok" />
            </LinkCard>

            <LinkCard icon={<ShieldCheck aria-hidden />} title="Runway & decisions" action="Open Track A console" onAction={() => onOpen("console")}>
              {runway ? (
                <>
                  <StatLine label="Horizon" value={runway.phase.horizon} />
                  <StatLine label="Phase 0 opens" value={runway.phase.phase0_opens} tone="ok" />
                  <StatLine label="Build lane" value={stepStats ?? "—"} />
                </>
              ) : (
                <CardSkeleton />
              )}
            </LinkCard>
          </>
        )}
      </div>
      </>}
    </div>
  );
}
