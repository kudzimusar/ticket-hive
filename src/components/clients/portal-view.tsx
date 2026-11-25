"use client";

/**
 * R8 ClientPortalView (E19, "Account Manager" class) — the per-client branded
 * portal: `/?view=portal&id=<client id>`, a link the account manager delivers
 * out-of-band together with a one-time access code (issued in the BOH clients
 * console, stored only as sha256).
 *
 * One surface, three sections, all on the EXISTING corporate machinery
 * (engine portal.ts, schema v2.11 — no parallel app, no second database):
 *  - Purchasing: a live event + tier picker → POST /api/portal/orders — the
 *    admin console's own creation core with client_id pinned to the session
 *    (atomic seat hold at issue, NET terms, itemized all-in quote persisted).
 *  - My tickets: scoped order detail — held seats while INVOICED, issued
 *    rotating rights + the coordinator claim link once SETTLED — plus the
 *    account-scoped upgrade (a new corporate order for a higher tier,
 *    PO-linked to the original; the original invoice stands as-is).
 *  - Invoices: the AR view (number/PO/terms/due/status) with a settlement
 *    REQUEST action — a client note for the account team. Settlement itself
 *    stays admin + written bank reference (amendment 02): no portal path
 *    moves money, and the UI says so.
 *
 * Session: 30-day portal bearer in localStorage
 * (th_client_portal_<client id> — the staff-gate pattern); sign-out revokes
 * server-side and clears the key. Isolation is engine-enforced: every read is
 * scoped by the session's client, cross-client ids 404, and a suspended
 * client gets an honest banner.
 *
 * Branding: the client's brand_accent hex (admin-set) drives the identity
 * chrome — accent bar, monogram tile, active tab pill, section eyebrows —
 * with luminance-derived ink for AA contrast on arbitrary client colors;
 * clients without an accent fall back to the platform gold. Responsive from
 * 375px, 44px targets, aria labels, keyboard-navigable tabs.
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowUpRight, Building2, Calendar, CheckCircle2, ChevronDown,
  ChevronRight, Copy, Landmark, Loader2, LogOut, Lock, Mail, Phone, RefreshCw, Ticket,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EngineError, engineFetch, fmtDate, fmtMinor, type EventSummary, type Tier } from "@/lib/engine";
import type { ViewProps } from "@/lib/views";

/* ---------------- types (mirror engine portal.ts responses) ---------------- */

interface PortalBrand {
  id: string;
  name: string;
  monogram: string;
  brand_accent: string | null;
  status: string;
  market: string;
  segment: string;
}

interface PortalSessionRecord {
  token: string;
  expires_at: string;
  client_id: string;
}

interface PortalProfile {
  id: string;
  name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  market: string;
  segment: string;
  account_manager: string;
  status: string;
  brand_accent: string | null;
  stats: {
    invoices: number;
    invoiced_minor: number;
    settled_minor: number;
    outstanding_minor: number;
    overdue_minor: number;
    overdue_count: number;
    seats_settled: number;
  };
  active_sessions: number;
}

interface Quote {
  lines: { label: string; amount: number }[];
  total: number;
  ccy: string;
  market: string;
}

interface PortalOrder {
  id: string;
  order_id: string;
  order_state: string;
  invoice_number: string;
  client: { id: string; name: string; contact_name: string; contact_phone: string };
  event: { id: string; title: string; slug: string; market: string };
  tier: { id: string; name: string };
  qty: number;
  po_number: string | null;
  terms_days: number;
  due_date: string;
  amount_minor: number;
  ccy: string;
  status: "INVOICED" | "SETTLED" | "CANCELLED" | "VOID";
  bank_reference: string | null;
  settled_at: string | null;
  cancelled_at: string | null;
  claim_code: string | null;
  claim_url: string | null;
  created_at: string;
  quote: Quote | null;
}

interface PortalRight {
  id: string;
  status: string;
  holder_label: string;
  seat_label: string | null;
  chain_count: number;
  issued_at: string;
}

interface PortalOrderDetail extends PortalOrder {
  rights: PortalRight[];
  held_seats: string[];
  seated: boolean;
  upgradeable: boolean;
}

/* ---------------- constants ---------------- */

const MIN_QTY = 4;
const MAX_QTY = 50;
const TERMS = [7, 14, 30];
const GOLD_FALLBACK = "#f6c453"; // --th-gold-fill: the platform gold

const QUOTE_LABELS: Record<string, string> = {
  face: "Face value",
  promo_discount: "Promo discount",
  fan_fee: "Service fee",
  payment_line: "Payments margin (invoice rail)",
  vat: "VAT",
};

/* ---------------- brand-accent helpers (AA contrast on arbitrary colors) ---------------- */

function hexToRgb(hex: string): [number, number, number] {
  const v = hex.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

/** WCAG relative luminance (0 dark – 1 light). */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function mix(hex: string, target: [number, number, number], t: number): string {
  const [r, g, b] = hexToRgb(hex);
  const m = (c: number, t2: number) => Math.round(c + (t2 - c) * t);
  return `#${[m(r, target[0]), m(g, target[1]), m(b, target[2])].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Ink that stays readable ON the accent fill (dark accents → white). */
function accentInk(hex: string): string {
  return luminance(hex) > 0.45 ? "#0f172a" : "#ffffff";
}

/** Accent-derived text color for use ON light surfaces — very light accents
 * darken, very dark accents lighten, mid-tones pass through. */
function accentDeep(hex: string): string {
  const l = luminance(hex);
  if (l > 0.6) return mix(hex, [15, 23, 42], 0.55);
  if (l < 0.14) return mix(hex, [250, 245, 236], 0.4);
  return hex;
}

function monogramOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  const first = words[0]?.[0] ?? "#";
  const second = words[1]?.[0] ?? words[0]?.[1] ?? "";
  return `${first}${second}`.toUpperCase();
}

const sessionKey = (clientId: string) => `th_client_portal_${clientId}`;

function loadPortalSession(clientId: string): PortalSessionRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(sessionKey(clientId));
    if (!raw) return null;
    const s = JSON.parse(raw) as PortalSessionRecord;
    if (s && typeof s.token === "string" && s.token && s.client_id === clientId) {
      if (new Date(s.expires_at).getTime() > Date.now()) return s;
    }
  } catch {
    // corrupt entry — treat as signed out
  }
  window.localStorage.removeItem(sessionKey(clientId));
  return null;
}

function savePortalSession(clientId: string, s: PortalSessionRecord) {
  window.localStorage.setItem(sessionKey(clientId), JSON.stringify(s));
}

function clearPortalSession(clientId: string) {
  window.localStorage.removeItem(sessionKey(clientId));
}

/* ---------------- small shared pieces ---------------- */

function statusBadge(status: PortalOrder["status"]) {
  if (status === "SETTLED") return <span className="inline-flex items-center rounded-full bg-th-ok/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-ok">SETTLED</span>;
  if (status === "INVOICED") return <span className="inline-flex items-center rounded-full bg-th-warn/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-warn">INVOICED</span>;
  if (status === "CANCELLED") return <span className="inline-flex items-center rounded-full bg-th-sunken px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-faint">CANCELLED</span>;
  return <span className="inline-flex items-center rounded-full bg-th-sunken px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-faint">VOID</span>;
}

/** Days past due for an open invoice (negative = days until due). */
function agingDays(order: PortalOrder): number | null {
  if (order.status !== "INVOICED") return null;
  return Math.floor((Date.now() - new Date(order.due_date).getTime()) / 86_400_000);
}

function agingBadge(order: PortalOrder) {
  const days = agingDays(order);
  if (days === null) return null;
  if (days > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-th-warn/20 px-2 py-0.5 text-[10px] font-semibold text-th-warn">
        <AlertTriangle className="h-3 w-3" aria-hidden /> {days}d overdue
      </span>
    );
  }
  if (days === 0) return <span className="text-[10px] text-th-warn">due today</span>;
  return <span className="text-[10px] text-th-faint">in {-days}d</span>;
}

function Banner({ tone, children, role = "status" }: { tone: "ok" | "warn" | "info"; children: ReactNode; role?: string }) {
  const cls =
    tone === "ok"
      ? "border-th-ok/30 bg-th-ok/10 text-th-ok"
      : tone === "warn"
        ? "border-th-warn/40 bg-th-warn/10 text-th-warn"
        : "border-th-line bg-th-sunken text-th-muted";
  return <div className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${cls}`} role={role}>{children}</div>;
}

/* ---------------- the view ---------------- */

type PortalTab = "purchasing" | "tickets" | "invoices";

export function ClientPortalView({ params, navigate }: ViewProps) {
  const linkId = params.id ? decodeURIComponent(params.id).trim() : "";

  const [brand, setBrand] = useState<PortalBrand | null>(null);
  const [brandState, setBrandState] = useState<"loading" | "ok" | "missing" | "error">("loading");

  const [session, setSession] = useState<PortalSessionRecord | null>(null);
  const [me, setMe] = useState<PortalProfile | null>(null);
  const [orders, setOrders] = useState<PortalOrder[] | null>(null);
  const [bootState, setBootState] = useState<"idle" | "loading" | "ready" | "suspended">("idle");
  const [suspendedMsg, setSuspendedMsg] = useState<string | null>(null);

  const [tab, setTab] = useState<PortalTab>("tickets");
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signInRate, setSignInRate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /* ---- the branded landing (public: branding only) ---- */
  useEffect(() => {
    if (!linkId) {
      setBrandState("missing");
      return;
    }
    let alive = true;
    setBrandState("loading");
    void engineFetch<PortalBrand>(`/api/portal/brand?id=${encodeURIComponent(linkId)}`, { role: "fan" })
      .then((b) => {
        if (!alive) return;
        setBrand(b);
        setBrandState("ok");
      })
      .catch((e) => {
        if (!alive) return;
        setBrandState(e instanceof EngineError && e.status === 404 ? "missing" : "error");
      });
    return () => {
      alive = false;
    };
  }, [linkId]);

  /* ---- bootstrap: stored session → me + orders (engine-validated) ---- */
  const loadDashboard = useCallback(
    async (s: PortalSessionRecord) => {
      setBootState("loading");
      setError(null);
      setSuspendedMsg(null);
      try {
        const [profile, list] = await Promise.all([
          engineFetch<{ client: PortalProfile }>("/api/portal/me", { token: s.token }),
          engineFetch<{ orders: PortalOrder[] }>("/api/portal/orders", { token: s.token }),
        ]);
        setMe(profile.client);
        setOrders(list.orders);
        setBootState("ready");
      } catch (e) {
        if (e instanceof EngineError && e.status === 401) {
          // expired / signed-out / revoked session — honest reset to sign-in
          clearPortalSession(s.client_id);
          setSession(null);
          setMe(null);
          setOrders(null);
          setBootState("idle");
          return;
        }
        if (e instanceof EngineError && e.status === 403) {
          setSuspendedMsg(e.message);
          setBootState("suspended");
          return;
        }
        setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to load your portal");
        setBootState("ready");
      }
    },
    [],
  );

  useEffect(() => {
    if (!linkId || brandState !== "ok") return;
    const stored = loadPortalSession(linkId);
    if (stored) {
      setSession(stored);
      void loadDashboard(stored);
    }
  }, [linkId, brandState, loadDashboard]);

  /* ---- actions ---- */

  const signIn = useCallback(
    async (code: string) => {
      if (!linkId) return;
      setSigningIn(true);
      setSignInError(null);
      setSignInRate(null);
      try {
        const res = await engineFetch<{ token: string; expires_at: string; client: PortalBrand }>(
          "/api/portal/session",
          { method: "POST", role: "fan", body: { code } },
        );
        if (res.client.id !== linkId) {
          setSignInError(`that access code belongs to ${res.client.name} — use the portal link your account manager sent for that account`);
          return;
        }
        const s: PortalSessionRecord = { token: res.token, expires_at: res.expires_at, client_id: res.client.id };
        savePortalSession(linkId, s);
        setSession(s);
        void loadDashboard(s);
      } catch (e) {
        if (e instanceof EngineError) {
          if (e.status === 429) {
            setSignInRate(e.message);
          } else {
            setSignInError(e.message);
          }
        } else {
          setSignInError("sign-in failed — try again");
        }
      } finally {
        setSigningIn(false);
      }
    },
    [linkId, loadDashboard],
  );

  const signOut = useCallback(async () => {
    const s = session;
    if (s) {
      try {
        await engineFetch("/api/portal/session/end", { method: "POST", token: s.token });
      } catch {
        // the local session clears regardless; a dead token needs no server revoke
      }
      clearPortalSession(s.client_id);
    }
    setSession(null);
    setMe(null);
    setOrders(null);
    setBootState("idle");
    setNotice("Signed out — your portal session was revoked.");
  }, [session]);

  const refresh = useCallback(async () => {
    if (!session) return;
    await loadDashboard(session);
  }, [session, loadDashboard]);

  const purchase = useCallback(
    async (p: { slug: string; tierId: string; qty: number; po: string; terms: number }) => {
      if (!session) return;
      setError(null);
      setNotice(null);
      try {
        const res = await engineFetch<{ order: PortalOrder; quote: Quote }>("/api/portal/orders", {
          method: "POST",
          token: session.token,
          body: { slug: p.slug, tier_id: p.tierId, qty: p.qty, po_number: p.po || undefined, terms_days: p.terms },
        });
        setNotice(
          `${res.order.invoice_number} issued — ${res.order.qty} seats held in ${res.order.tier.name} for ${res.order.event.title}, ${fmtMinor(res.order.amount_minor, res.order.ccy)} all-in on NET-${res.order.terms_days} (due ${fmtDate(res.order.due_date)}). Settlement is by EFT per the invoice terms; rotating passes release when your account team records the bank reference.`,
        );
        await loadDashboard(session);
      } catch (e) {
        setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "purchase request failed");
        throw e;
      }
    },
    [session, loadDashboard],
  );

  const upgrade = useCallback(
    async (orderId: string, p: { tierId: string; qty: number; po: string; terms: number }) => {
      if (!session) return;
      setError(null);
      setNotice(null);
      try {
        const res = await engineFetch<{ order: PortalOrder; quote: Quote }>(`/api/portal/orders/${orderId}/upgrade`, {
          method: "POST",
          token: session.token,
          body: { tier_id: p.tierId, qty: p.qty, po_number: p.po || undefined, terms_days: p.terms },
        });
        setNotice(
          `Upgrade placed — ${res.order.invoice_number} holds ${res.order.qty} seats in ${res.order.tier.name} (${fmtMinor(res.order.amount_minor, res.order.ccy)}, NET-${res.order.terms_days}), referenced to your original booking by PO "${res.order.po_number}". Your account team settles or cancels the original invoice per the account decision.`,
        );
        await loadDashboard(session);
      } catch (e) {
        setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "upgrade request failed");
        throw e;
      }
    },
    [session, loadDashboard],
  );

  const requestSettlement = useCallback(
    async (order: PortalOrder) => {
      if (!session) return;
      setError(null);
      setNotice(null);
      try {
        const res = await engineFetch<{ invoice: string; status: string; note: { body: string; created_at: string } }>(
          `/api/portal/invoices/${order.id}/settle-request`,
          { method: "POST", token: session.token },
        );
        setNotice(
          `Settlement requested for ${res.invoice} — your account team was notified (a note is now on the account record). Send the EFT remittance advice to your account manager; settlement itself is recorded by TicketHive against the confirmed bank reference.`,
        );
      } catch (e) {
        setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "settlement request failed");
        throw e;
      }
    },
    [session],
  );

  /* ---- render ---- */

  if (!linkId) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-10">
        <h1 className="text-2xl font-bold text-th-ink">Client portals</h1>
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-6 text-center">
            <Lock className="mx-auto h-6 w-6 text-th-faint" aria-hidden />
            <p className="mt-3 text-sm text-th-muted leading-relaxed">
              Each corporate client has a dedicated branded portal — a private link issued by your account manager.
              Use the exact <span className="font-mono text-th-ink">/?view=portal&amp;id=…</span> URL that was sent to you.
            </p>
            <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">
              Back to Discover
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (brandState === "missing") {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-10">
        <h1 className="text-2xl font-bold text-th-ink">Client portal</h1>
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-6 text-center">
            <p className="text-sm text-th-muted leading-relaxed">
              No portal exists at this link — it may be mistyped, or the account was removed. Ask your account manager for the current link.
            </p>
            <button onClick={() => navigate("home")} className="mt-4 text-xs font-semibold text-th-gold-text hover:underline">
              Back to Discover
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const accent = brand?.brand_accent ?? GOLD_FALLBACK;
  const aInk = accentInk(accent);
  const aDeep = accentDeep(accent);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 py-6 sm:py-8">
      {/* ---- the identity chrome: brand dash + monogram (in flow — the
          sticky public header owns the top of the viewport) ---- */}
      <div className="flex items-center gap-2" aria-hidden>
        <span className="h-1.5 w-16 rounded-full" style={{ backgroundColor: accent }} />
        <span className="h-1.5 w-4 rounded-full" style={{ backgroundColor: accent, opacity: 0.5 }} />
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent, opacity: 0.3 }} />
      </div>

      {/* ---- branded header ---- */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-base font-bold tracking-wide"
            style={{ backgroundColor: accent, color: aInk }}
            aria-hidden
          >
            {brand?.monogram ?? monogramOf(brand?.name ?? "")}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: aDeep }}>
              TicketHive client portal
            </p>
            <h1 className="truncate text-xl font-bold text-th-ink sm:text-2xl">{brand?.name ?? "…"}</h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-th-faint">
              <span>{brand?.market}</span>·<span>{brand?.segment}</span>
              {brand && brand.status !== "ACTIVE" && (
                <Badge variant="outline" className="h-4 border-th-warn/40 px-1.5 text-[9px] text-th-warn">{brand.status} — access suspended</Badge>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {session && (
            <>
              <Button variant="outline" size="sm" className="h-11" onClick={() => void refresh()} disabled={bootState === "loading"}>
                {bootState === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Refresh
              </Button>
              <Button variant="ghost" size="sm" className="h-11 text-th-soft" onClick={() => void signOut()}>
                <LogOut className="h-3.5 w-3.5" aria-hidden /> Sign out
              </Button>
            </>
          )}
        </div>
      </header>

      {/* ---- landing / sign-in ---- */}
      {!session && (
        <SignInCard
          brand={brand}
          brandState={brandState}
          signingIn={signingIn}
          signInError={signInError}
          signInRate={signInRate}
          onSignIn={signIn}
        />
      )}

      {/* ---- session ---- */}
      {session && (
        <>
          {bootState === "loading" && (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-th-line bg-th-surface py-8 text-xs text-th-faint" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> opening your portal…
            </div>
          )}

          {bootState === "suspended" && suspendedMsg && (
            <Banner tone="warn" role="alert">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden /> {suspendedMsg} — your account team can reactivate the portal.
              <button type="button" onClick={() => void signOut()} className="ml-2 font-semibold underline">
                Sign out
              </button>
            </Banner>
          )}

          {bootState === "ready" && me && (
            <div className="space-y-5">
              {(error || notice) && (
                error ? (
                  <Banner tone="warn" role="alert">{error}</Banner>
                ) : (
                  <Banner tone="ok">{notice}</Banner>
                )
              )}

              {/* account summary — who we are + the AR state */}
              <Card className="border-th-line bg-th-surface">
                <CardContent className="p-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { k: "Open invoices", v: String((orders ?? []).filter((o) => o.status === "INVOICED").length) },
                      { k: "Outstanding", v: fmtMinor(me.stats.outstanding_minor), warn: me.stats.overdue_minor > 0 },
                      { k: "Settled", v: fmtMinor(me.stats.settled_minor) },
                      { k: "Seats settled", v: String(me.stats.seats_settled) },
                    ].map((m) => (
                      <div key={m.k} className="rounded-lg border border-th-line bg-th-bg p-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">{m.k}</p>
                        <p className={`mt-0.5 truncate font-mono text-sm ${m.warn ? "text-th-warn" : "text-th-ink"}`}>{m.v}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-th-muted">
                    <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-th-faint" aria-hidden /> {me.contact_name} · {me.contact_phone}</span>
                    <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-th-faint" aria-hidden /> {me.contact_email}</span>
                    {me.account_manager && <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-th-faint" aria-hidden /> AM: {me.account_manager}</span>}
                  </div>
                  {me.stats.overdue_minor > 0 && (
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-th-warn">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {fmtMinor(me.stats.overdue_minor)} overdue across {me.stats.overdue_count} invoice(s)
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* tabs */}
              <div role="tablist" aria-label="Portal sections" className="flex flex-wrap gap-1.5">
                {([
                  { id: "tickets", label: "My tickets", icon: <Ticket className="h-3.5 w-3.5" aria-hidden /> },
                  { id: "invoices", label: "Invoices", icon: <Landmark className="h-3.5 w-3.5" aria-hidden /> },
                  { id: "purchasing", label: "Buy for the account", icon: <Calendar className="h-3.5 w-3.5" aria-hidden /> },
                ] as { id: PortalTab; label: string; icon: ReactNode }[]).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className="flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-gold-fill"
                    style={tab === t.id ? { backgroundColor: accent, color: aInk } : { backgroundColor: "var(--th-sunken)", color: "var(--th-soft)" }}
                  >
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>

              <div role="tabpanel" aria-label={tab === "tickets" ? "My tickets" : tab === "invoices" ? "Invoices" : "Buy for the account"}>
                {tab === "tickets" && (
                  <TicketsPanel orders={orders} session={session} onUpgrade={upgrade} onNotice={setNotice} onError={setError} />
                )}
                {tab === "invoices" && <InvoicesPanel orders={orders} onRequestSettlement={requestSettlement} />}
                {tab === "purchasing" && <PurchasingPanel onPurchase={purchase} />}
              </div>
            </div>
          )}
        </>
      )}

      <footer className="pt-2 text-center text-[10px] text-th-faint">
        <button type="button" onClick={() => navigate("home")} className="font-semibold text-th-gold-text hover:underline">
          TicketHive
        </button>
        {" · corporate block bookings on NET invoice terms · settlement recorded against a confirmed bank reference (never screenshots)"}
      </footer>
    </div>
  );
}

/* ---------------- sign-in card ---------------- */

function SignInCard({
  brand,
  brandState,
  signingIn,
  signInError,
  signInRate,
  onSignIn,
}: {
  brand: PortalBrand | null;
  brandState: "loading" | "ok" | "error";
  signingIn: boolean;
  signInError: string | null;
  signInRate: string | null;
  onSignIn: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  const accent = brand?.brand_accent ?? GOLD_FALLBACK;
  const aInk = accentInk(accent);
  const suspended = brand?.status !== "ACTIVE";

  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-6">
        <h2 className="text-lg font-semibold text-th-ink">Sign in to the {brand?.name ?? "client"} portal</h2>
        <p className="mt-1 text-xs leading-relaxed text-th-muted">
          Enter the portal access code your account manager issued. Codes are one-time delivery — if yours expired or
          was revoked, ask for a new one.
        </p>

        {brandState === "error" && (
          <div className="mt-3">
            <Banner tone="warn" role="alert">failed to load the portal branding — check your connection and reload</Banner>
          </div>
        )}

        {suspended && (
          <div className="mt-3">
            <Banner tone="warn" role="alert">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden /> portal access for this account is currently suspended ({brand?.status}) — contact your account manager.
            </Banner>
          </div>
        )}

        {signInRate && (
          <div className="mt-3">
            <Banner tone="warn" role="alert">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden /> {signInRate}
            </Banner>
          </div>
        )}

        {signInError && (
          <div className="mt-3">
            <Banner tone="warn" role="alert">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden /> {signInError}
            </Banner>
          </div>
        )}

        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!signingIn && !suspended && code.trim()) onSignIn(code.trim());
          }}
        >
          <label className="flex-1 text-xs text-th-soft">
            Portal access code
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="THV-XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              disabled={suspended}
              className="mt-1 h-11 font-mono uppercase tracking-widest"
              aria-label="Portal access code"
            />
          </label>
          <Button
            type="submit"
            disabled={signingIn || suspended || !code.trim()}
            className="h-11 font-semibold sm:mt-4"
            style={{ backgroundColor: accent, color: aInk }}
          >
            {signingIn ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}
            Sign in
          </Button>
        </form>

        <p className="mt-3 text-[11px] leading-relaxed text-th-faint">
          No code? Contact your account manager — they issue portal access codes from the TicketHive clients console
          and deliver them out-of-band.
        </p>
      </CardContent>
    </Card>
  );
}

/* ---------------- purchasing ---------------- */

function PurchasingPanel({ onPurchase }: { onPurchase: (p: { slug: string; tierId: string; qty: number; po: string; terms: number }) => Promise<void> }) {
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [tierId, setTierId] = useState("");
  const [qty, setQty] = useState(10);
  const [po, setPo] = useState("");
  const [terms, setTerms] = useState(14);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void engineFetch<{ events: EventSummary[] }>("/api/events", { role: "fan" })
      .then((d) => {
        if (!alive) return;
        const live = d.events.filter((e) => e.status !== "DRILL");
        setEvents(live);
        setSlug(live[0]?.slug ?? "");
      })
      .catch((e) => {
        if (alive) setEventsError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to load events");
      });
    return () => {
      alive = false;
    };
  }, []);

  const event = useMemo(() => events?.find((e) => e.slug === slug) ?? null, [events, slug]);
  const tiers: Tier[] = event?.tiers ?? [];
  const tier = useMemo(() => tiers.find((t) => t.id === tierId) ?? null, [tiers, tierId]);
  const face = tier ? tier.price_minor * qty : null;

  useEffect(() => {
    setTierId(tiers[0]?.id ?? "");
  }, [slug, tiers]);

  const place = useCallback(async () => {
    if (!slug || !tierId) return;
    setBusy(true);
    try {
      await onPurchase({ slug, tierId, qty, po, terms });
      setPo("");
    } catch {
      // the banner carries the honest engine message
    } finally {
      setBusy(false);
    }
  }, [slug, tierId, qty, po, terms, onPurchase]);

  if (eventsError) return <Banner tone="warn" role="alert">{eventsError}</Banner>;
  if (!events) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-lg border border-th-line bg-th-surface py-8 text-xs text-th-faint" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> loading live events…
      </div>
    );
  }
  if (!events.length) {
    return <Banner tone="info">No live events right now — your account manager will tell you when booking opens.</Banner>;
  }

  return (
    <Card className="border-th-line bg-th-surface">
      <CardContent className="p-4">
        <p className="text-sm font-semibold text-th-ink">Buy for the account — block booking on NET terms</p>
        <p className="mt-1 text-[11px] leading-relaxed text-th-muted">
          A corporate invoice holds seats atomically the moment it issues (4–50 seats), on NET-7/14/30 terms. The
          invoice amount is the same itemized all-in math fans see, quoted on the invoice rail; payment is by EFT per
          the terms — nothing is charged here.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs text-th-soft">
            Event
            <select value={slug} onChange={(e) => setSlug(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
              {events.map((ev) => (
                <option key={ev.slug} value={ev.slug}>{ev.title} · {ev.city}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-th-soft">
            Price tier (live remaining)
            <select value={tierId} onChange={(e) => setTierId(e.target.value)} disabled={!tiers.length} className="mt-1 h-11 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
              {tiers.map((t) => (
                <option key={t.id} value={t.id}>{t.name} — {fmtMinor(t.price_minor)} · {t.remaining} left</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-th-soft">
            Seats ({MIN_QTY}–{MAX_QTY})
            <Input
              type="number"
              min={MIN_QTY}
              max={MAX_QTY}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="mt-1 h-11"
              aria-label="Seats to book"
            />
          </label>
          <label className="text-xs text-th-soft">
            Terms
            <select value={terms} onChange={(e) => setTerms(Number(e.target.value))} className="mt-1 h-11 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
              {TERMS.map((t) => <option key={t} value={t}>NET-{t}</option>)}
            </select>
          </label>
          <label className="text-xs text-th-soft sm:col-span-2">
            PO number (optional — printed on the invoice)
            <Input value={po} onChange={(e) => setPo(e.target.value)} placeholder="PO-2027-014" className="mt-1 h-11" aria-label="Purchase order number" />
          </label>
        </div>

        {tier && (
          <div className="mt-3 rounded-lg border border-th-line bg-th-sunken px-3 py-2 text-[11px] text-th-muted">
            <span className="font-mono text-th-ink">{qty} × {tier.name}</span> — face {fmtMinor(face ?? 0)} before the invoice quote
            (service fee + VAT added per market at issue; the EFT rail carries no processing cost).
          </div>
        )}

        <div className="mt-3">
          <Button
            size="sm"
            className="h-11 font-semibold"
            disabled={busy || !slug || !tierId || qty < MIN_QTY || qty > MAX_QTY}
            onClick={() => void place()}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Landmark className="h-3.5 w-3.5" aria-hidden />}
            Request invoice — {qty} seats
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------- my tickets ---------------- */

function TicketsPanel({
  orders,
  session,
  onUpgrade,
  onNotice,
  onError,
}: {
  orders: PortalOrder[] | null;
  session: PortalSessionRecord;
  onUpgrade: (orderId: string, p: { tierId: string; qty: number; po: string; terms: number }) => Promise<void>;
  onNotice: (n: string | null) => void;
  onError: (e: string | null) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, PortalOrderDetail>>({});
  const [detailBusy, setDetailBusy] = useState<string | null>(null);
  const [upgradeFor, setUpgradeFor] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (orderId: string) => {
      if (detail[orderId]) return;
      setDetailBusy(orderId);
      try {
        const d = await engineFetch<PortalOrderDetail>(`/api/portal/orders/${orderId}`, { token: session.token });
        setDetail((prev) => ({ ...prev, [orderId]: d }));
      } catch (e) {
        onError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to load the booking detail");
      } finally {
        setDetailBusy(null);
      }
    },
    [detail, session.token, onError],
  );

  if (!orders) return null;
  if (!orders.length) {
    return (
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-6 text-center text-xs text-th-faint">
          No bookings yet — place one from <span className="font-semibold text-th-soft">Buy for the account</span>.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-2.5">
      {orders.map((o) => (
        <Card key={o.id} className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-th-ink">
                  {o.event.title}
                  {statusBadge(o.status)}
                </p>
                <p className="mt-0.5 text-xs text-th-soft">
                  {o.tier.name} · {o.qty} seats · {fmtMinor(o.amount_minor, o.ccy)} · <span className="font-mono">{o.invoice_number}</span> · NET-{o.terms_days}
                </p>
                <p className="mt-0.5 text-[10px] text-th-faint">
                  booked {fmtDate(o.created_at)} · due {fmtDate(o.due_date)}{agingBadge(o) ? " · " : ""}{agingBadge(o)}
                </p>
              </div>
              <button
                type="button"
                aria-label={openId === o.id ? `Collapse ${o.invoice_number}` : `Expand ${o.invoice_number}`}
                aria-expanded={openId === o.id}
                onClick={() => {
                  setOpenId(openId === o.id ? null : o.id);
                  if (openId !== o.id) void loadDetail(o.id);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-th-faint hover:bg-th-sunken hover:text-th-soft"
              >
                {openId === o.id ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}
              </button>
            </div>

            {/* settlement delivery block */}
            {o.status === "SETTLED" && o.claim_url && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-th-ok/30 bg-th-ok/5 px-2.5 py-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden />
                <p className="min-w-0 flex-1 text-[11px] leading-snug text-th-muted">
                  Settled{o.settled_at ? ` ${fmtDate(o.settled_at)}` : ""} — your coordinator redeems the rotating passes with
                  the claim link (claim code <span className="font-mono text-th-ink">{o.claim_code}</span>, bound to the account phone):
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${o.claim_url}`).then(() => onNotice(`Claim link copied — ${o.claim_url}`))}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden /> Copy claim link
                </Button>
              </div>
            )}

            {openId === o.id && (
              <div className="mt-3 rounded-lg border border-th-line bg-th-sunken p-3">
                {detailBusy === o.id && !detail[o.id] ? (
                  <p className="text-[11px] text-th-faint"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden /> loading the booking…</p>
                ) : detail[o.id] ? (
                  <TicketDetail d={detail[o.id]} />
                ) : (
                  <p className="text-[11px] text-th-faint">detail unavailable — try again</p>
                )}

                {detail[o.id]?.upgradeable && (
                  <div className="mt-3 border-t border-th-line pt-3">
                    {upgradeFor === o.id ? (
                      <UpgradePanel
                        order={o}
                        session={session}
                        onUpgrade={onUpgrade}
                        onDone={() => setUpgradeFor(null)}
                      />
                    ) : (
                      <Button variant="outline" size="sm" className="h-11" onClick={() => setUpgradeFor(o.id)}>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> Upgrade this booking
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** The seat/right inventory behind one booking. */
function TicketDetail({ d }: { d: PortalOrderDetail }) {
  return (
    <div className="space-y-2.5 text-[11px]">
      {d.held_seats.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">Seats held for the invoice window ({d.held_seats.length})</p>
          <div className="mt-1 max-h-40 overflow-y-auto thin-scrollbar font-mono text-[11px] leading-relaxed text-th-soft">
            {d.held_seats.map((s, i) => <p key={i}>{s}</p>)}
          </div>
          <p className="mt-1 text-[10px] text-th-faint">Seats return honestly if the invoice lapses (the standing TTL sweep); rotating passes issue at settlement.</p>
        </div>
      )}
      {d.rights.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">Rotating passes issued ({d.rights.length})</p>
          <div className="mt-1 max-h-48 overflow-y-auto thin-scrollbar space-y-1">
            {d.rights.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border border-th-line bg-th-surface px-2 py-1.5">
                <span className="min-w-0 truncate text-th-soft">
                  <span className="font-mono text-[10px] text-th-faint">{r.id.slice(0, 12)}…</span> {r.holder_label}
                </span>
                <span className="flex items-center gap-2">
                  {r.seat_label && <span className="hidden text-[10px] text-th-faint sm:inline">{r.seat_label}</span>}
                  <span className={`text-[10px] font-semibold ${r.status === "ACTIVE" ? "text-th-ok" : "text-th-faint"}`}>{r.status}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {!d.held_seats.length && !d.rights.length && (
        <p className="text-th-faint">
          {d.status === "CANCELLED" || d.status === "VOID"
            ? "This booking was cancelled — the admissions returned to the tier."
            : d.seated
              ? "No seats or passes to show for this booking yet."
              : `General admission — this tier has no seat map, so the hold is qty-based: ${d.qty} admission${d.qty === 1 ? "" : "s"} reserved against the invoice, rotating to passes at settlement.`}
        </p>
      )}
      {d.quote && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">Invoice breakdown (persisted at issue)</p>
          <table className="mt-1 w-full text-[11px]">
            <tbody>
              {d.quote.lines.map((line, i) => (
                <tr key={i} className="border-b border-th-line/60">
                  <td className="py-1 text-th-soft">{QUOTE_LABELS[line.label] ?? line.label}</td>
                  <td className="py-1 text-right font-mono text-th-ink">{fmtMinor(line.amount, d.ccy)}</td>
                </tr>
              ))}
              <tr>
                <td className="py-1 font-semibold text-th-soft">All-in total</td>
                <td className="py-1 text-right font-mono font-semibold text-th-ink">{fmtMinor(d.quote.total, d.ccy)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------------- upgrade panel ---------------- */

function UpgradePanel({
  order,
  session,
  onUpgrade,
  onDone,
}: {
  order: PortalOrder;
  session: PortalSessionRecord;
  onUpgrade: (orderId: string, p: { tierId: string; qty: number; po: string; terms: number }) => Promise<void>;
  onDone: () => void;
}) {
  const [tiers, setTiers] = useState<Tier[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tierId, setTierId] = useState("");
  const [qty, setQty] = useState(order.qty);
  const [po, setPo] = useState("");
  const [terms, setTerms] = useState(order.terms_days);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void engineFetch<{ tiers: Tier[] }>(`/api/events/${order.event.slug}`, { role: "fan" })
      .then((d) => {
        if (!alive) return;
        setTiers(d.tiers);
        const firstUp = d.tiers.find((t) => t.id !== order.tier.id && t.price_minor > (d.tiers.find((x) => x.id === order.tier.id)?.price_minor ?? 0));
        setTierId(firstUp?.id ?? "");
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to load the event tiers");
      });
    return () => {
      alive = false;
    };
  }, [order.event.slug, order.tier.id]);

  const current = tiers?.find((t) => t.id === order.tier.id) ?? null;
  const upgrades = (tiers ?? []).filter((t) => current && t.price_minor > current.price_minor);
  const target = upgrades.find((t) => t.id === tierId) ?? null;

  const place = useCallback(async () => {
    if (!tierId) return;
    setBusy(true);
    try {
      await onUpgrade(order.id, { tierId, qty, po, terms });
      onDone();
    } catch {
      // the banner carries the honest engine message
    } finally {
      setBusy(false);
    }
  }, [tierId, qty, po, terms, order.id, onUpgrade, onDone]);

  return (
    <div className="rounded-lg border border-th-line bg-th-surface p-3">
      <p className="text-xs font-semibold text-th-ink">Upgrade {order.invoice_number}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-th-muted">
        An upgrade places a NEW invoice for the better tier ({order.event.title}) and references this booking by PO —
        your account team then settles or cancels the original per the account decision. Nothing is charged here.
      </p>
      {loadError && <div className="mt-2"><Banner tone="warn" role="alert">{loadError}</Banner></div>}
      {tiers && !upgrades.length && (
        <p className="mt-2 text-[11px] text-th-faint">No higher tier exists on this event — nothing to upgrade to.</p>
      )}
      {tiers && upgrades.length > 0 && (
        <>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs text-th-soft">
              Upgrade to tier
              <select value={tierId} onChange={(e) => setTierId(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                {upgrades.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} — {fmtMinor(t.price_minor)} · {t.remaining} left</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-th-soft">
              Seats ({MIN_QTY}–{MAX_QTY})
              <Input type="number" min={MIN_QTY} max={MAX_QTY} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 h-11" aria-label="Seats for the upgrade" />
            </label>
            <label className="text-xs text-th-soft">
              Terms
              <select value={terms} onChange={(e) => setTerms(Number(e.target.value))} className="mt-1 h-11 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                {TERMS.map((t) => <option key={t} value={t}>NET-{t}</option>)}
              </select>
            </label>
            <label className="text-xs text-th-soft">
              PO (default: &quot;UPGRADE from {order.invoice_number}&quot;)
              <Input value={po} onChange={(e) => setPo(e.target.value)} placeholder="optional" className="mt-1 h-11" aria-label="Upgrade PO number" />
            </label>
          </div>
          {target && (
            <p className="mt-2 text-[11px] text-th-muted">
              <span className="font-mono text-th-ink">{qty} × {target.name}</span> — face {fmtMinor(target.price_minor * qty)} before the invoice quote.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className="h-11 font-semibold" disabled={busy || !tierId || qty < MIN_QTY || qty > MAX_QTY} onClick={() => void place()}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />} Place upgrade
            </Button>
            <Button variant="ghost" size="sm" className="h-11" onClick={onDone}>Cancel</Button>
          </div>
        </>
      )}
      <span className="sr-only">Upgrade targets are restricted to higher-priced tiers of {order.event.title}</span>
    </div>
  );
}

/* ---------------- invoices ---------------- */

function InvoicesPanel({
  orders,
  onRequestSettlement,
}: {
  orders: PortalOrder[] | null;
  onRequestSettlement: (o: PortalOrder) => Promise<void>;
}) {
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!orders) return null;
  if (!orders.length) {
    return (
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-6 text-center text-xs text-th-faint">No invoices yet — bookings appear here the moment they issue.</CardContent>
      </Card>
    );
  }

  const place = async (o: PortalOrder) => {
    setBusy(true);
    try {
      await onRequestSettlement(o);
      setConfirmFor(null);
    } catch {
      // the banner carries the honest engine message
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <Banner tone="info">
        Invoices are settled by EFT against your NET terms. When payment is confirmed, ask here and your account team
        records the bank reference — settlement (and the pass claim link) is issued by TicketHive, never by a screenshot.
      </Banner>
      {orders.map((o) => (
        <Card key={o.id} className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-th-ink">
                  <span className="font-mono">{o.invoice_number}</span>
                  {statusBadge(o.status)}
                  {agingBadge(o)}
                </p>
                <p className="mt-0.5 text-xs text-th-soft">{o.event.title} · {o.tier.name} · {o.qty} seats · {fmtMinor(o.amount_minor, o.ccy)}</p>
                <p className="mt-0.5 text-[10px] text-th-faint">
                  NET-{o.terms_days} · due {fmtDate(o.due_date)}{o.po_number ? ` · PO ${o.po_number}` : ""}
                  {o.bank_reference ? ` · settled on ${o.bank_reference}` : ""}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                {o.status === "INVOICED" && (
                  confirmFor === o.id ? (
                    <div className="w-64 rounded-md border border-th-line bg-th-sunken p-2.5">
                      <p className="text-[11px] leading-snug text-th-muted">
                        Request settlement of {o.invoice_number} ({fmtMinor(o.amount_minor, o.ccy)})? This notifies your
                        account team — it does not pay the invoice.
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" className="h-9" disabled={busy} onClick={() => void place(o)}>
                          {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null} Request settlement
                        </Button>
                        <Button variant="ghost" size="sm" className="h-9" onClick={() => setConfirmFor(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" className="h-11" onClick={() => setConfirmFor(o.id)}>
                      <Landmark className="h-3.5 w-3.5" aria-hidden /> Request settlement
                    </Button>
                  )
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
