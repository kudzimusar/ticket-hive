"use client";

/**
 * Clients console (amendment 02, founder sign-off pending) — the corporate
 * client administration surface, built to a standard corporate AR posture:
 *
 *  - a KPI strip with accounts-receivable aging (outstanding vs overdue)
 *  - a command bar (search across clients/invoices/POs, status chips,
 *    segment + market filters)
 *  - the invoices ledger with expandable rows: the PERSISTED itemized
 *    all-in quote (face + service fee + payments margin + VAT — evidence,
 *    never recomputed), the claim delivery block, and the order's REA
 *    journal slice (hold → commit → capture → accrual)
 *  - client 360 drawer: profile + contact, per-client KPIs, their invoice
 *    history, relationship notes, account lifecycle (ACTIVE/PROSPECT) and
 *    a statement export
 *  - CSV exports: the AR ledger + per-client statements
 *
 * Everything money-side is the real machinery: NET-terms invoice orders on
 * the ONE state machine, seats held atomically at issue (zero oversell),
 * settle = the written bank-reference attestation firing the invoice rail
 * through the same verified-capture wall as every channel (ledger +
 * splits + rotating passes + recon rows), delivery by claim code bound to
 * the client's contact phone.
 *
 * RBAC: reads + notes = staff; create / settle / cancel / status = admin
 * (demo tokens). Honest badges name what the sandbox simulates (the EFT
 * bank confirmation) versus what is real.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowRight, Building2, ChevronDown, ChevronRight, Copy, Download,
  KeyRound, Landmark, Loader2, Mail, Palette, Phone, Plus, RefreshCw, Search, ShieldCheck, StickyNote, X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EngineError, engineFetch, fmtDate, fmtMinor } from "@/lib/engine";

/* ---------------- types ---------------- */

interface ClientStats {
  invoices: number;
  invoiced_minor: number;
  settled_minor: number;
  outstanding_minor: number;
  seats_settled: number;
  overdue_minor: number;
  overdue_count: number;
}

interface ClientRow {
  id: string;
  name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  market: string;
  segment: string;
  account_manager: string;
  status: string;
  created_at: string;
  stats: ClientStats;
}

interface QuoteLine {
  label: string;
  amount: number;
}

interface Quote {
  lines: QuoteLine[];
  total: number;
  ccy: string;
  market: string;
}

interface CorporateOrder {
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

interface CorporateMetrics {
  clients: number;
  prospects: number;
  notes: number;
  invoices: number;
  seats: number;
  invoiced_minor: number;
  settled_minor: number;
  outstanding_minor: number;
  overdue_minor: number;
  overdue_count: number;
  open_count: number;
  seats_settled: number;
  settled_count: number;
  cancelled_count: number;
}

interface ClientNote {
  id: string;
  author_name: string;
  body: string;
  created_at: string;
}

interface ClientDetail {
  client: ClientRow;
  orders: CorporateOrder[];
  notes: ClientNote[];
}

interface JournalPosting {
  account: string;
  dr: number;
  cr: number;
}

interface JournalEvent {
  seq: number;
  event_key: string;
  kind: string;
  payload: Record<string, unknown>;
  postings: JournalPosting[];
  created_at: string;
}

interface EventSlim {
  slug: string;
  title: string;
  market: string;
  city: string;
  status?: string;
}

interface TierSlim {
  id: string;
  name: string;
  price_minor: number;
  remaining: number;
}

/* R8 (v2.11): the per-client branded portal — the admin side lives here. */
interface PortalOverviewRow {
  client_id: string;
  name: string;
  status: string;
  brand_accent: string | null;
  has_code: boolean;
  code_expires_at: string | null;
  active_sessions: number;
  portal_url: string;
}

interface PortalCodeIssued {
  client_id: string;
  client_name: string;
  portal_url: string;
  code: string;
  code_expires_at: string;
  active_sessions: number;
  note: string;
}

/* ---------------- constants + helpers ---------------- */

const SEGMENTS = ["CORPORATE", "SCHOOL", "FAITH", "NGO", "GOVERNMENT"];
const MARKETS = ["ZW", "ZA", "KE", "NG", "GH"];
const TERMS = [7, 14, 30];
const STATUS_FILTERS = ["ALL", "INVOICED", "SETTLED", "CANCELLED", "VOID"] as const;

const QUOTE_LABELS: Record<string, string> = {
  face: "Face value",
  promo_discount: "Promo discount",
  fan_fee: "Service fee",
  payment_line: "Payments margin (invoice rail)",
  vat: "VAT",
};

function statusBadge(status: CorporateOrder["status"]) {
  if (status === "SETTLED") return <span className="inline-flex items-center rounded-full bg-th-ok/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-ok">SETTLED</span>;
  if (status === "INVOICED") return <span className="inline-flex items-center rounded-full bg-th-warn/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-warn">INVOICED</span>;
  if (status === "CANCELLED") return <span className="inline-flex items-center rounded-full bg-th-sunken px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-faint">CANCELLED</span>;
  return <span className="inline-flex items-center rounded-full bg-th-sunken px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-faint">VOID</span>;
}

/** Days past due for an open invoice (negative = days remaining until due). */
function agingDays(order: CorporateOrder): number | null {
  if (order.status !== "INVOICED") return null;
  return Math.floor((Date.now() - new Date(order.due_date).getTime()) / 86400000);
}

function agingBadge(order: CorporateOrder) {
  const days = agingDays(order);
  if (days === null) return null;
  if (days > 0) {
    return (
      <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-th-warn/20 px-2 py-0.5 text-[10px] font-semibold text-th-warn">
        <AlertTriangle className="h-3 w-3" aria-hidden /> {days}d overdue
      </span>
    );
  }
  if (days === 0) return <span className="mt-0.5 block text-[10px] text-th-warn">due today</span>;
  return <span className="mt-0.5 block text-[10px] text-th-faint">in {-days}d</span>;
}

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function arLedgerCsv(orders: CorporateOrder[]) {
  downloadCsv(`tickethive-ar-ledger-${new Date().toISOString().slice(0, 10)}.csv`, [
    ["Invoice", "Client", "Segment", "Market", "Event", "Tier", "Seats", "PO", "Terms", "All-in minor", "CCY", "Issued", "Due", "Aging days", "Status", "Bank ref", "Claim code"],
    ...orders.map((o) => [
      o.invoice_number, o.client.name, "", o.event.market, o.event.title, o.tier.name, o.qty,
      o.po_number, `NET-${o.terms_days}`, o.amount_minor, o.ccy, o.created_at.slice(0, 10),
      o.due_date.slice(0, 10), agingDays(o) ?? "", o.status, o.bank_reference, o.claim_code,
    ]),
  ]);
}

function clientStatementCsv(client: ClientRow, orders: CorporateOrder[]) {
  downloadCsv(`statement-${client.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`, [
    ["TicketHive statement", client.name],
    ["Contact", `${client.contact_name} · ${client.contact_email} · ${client.contact_phone}`],
    ["Market / segment / status", `${client.market} · ${client.segment} · ${client.status}`],
    [],
    ["Invoice", "Event", "Seats", "PO", "Terms", "All-in minor", "CCY", "Issued", "Due", "Status", "Bank ref"],
    ...orders.map((o) => [
      o.invoice_number, o.event.title, o.qty, o.po_number, `NET-${o.terms_days}`, o.amount_minor,
      o.ccy, o.created_at.slice(0, 10), o.due_date.slice(0, 10), o.status, o.bank_reference,
    ]),
    [],
    ["Invoiced minor", client.stats.invoiced_minor],
    ["Settled minor", client.stats.settled_minor],
    ["Outstanding minor", client.stats.outstanding_minor],
    ["Overdue minor", client.stats.overdue_minor],
    ["Seats settled", client.stats.seats_settled],
  ]);
}

/* ---------------- the console ---------------- */

export function ClientsConsole() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [orders, setOrders] = useState<CorporateOrder[]>([]);
  const [metrics, setMetrics] = useState<CorporateMetrics | null>(null);

  // command bar
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("ALL");
  const [segmentFilter, setSegmentFilter] = useState("ALL");
  const [marketFilter, setMarketFilter] = useState("ALL");

  // invoice expansion + journal slices
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [journal, setJournal] = useState<Record<string, JournalEvent[]>>({});
  const [journalBusy, setJournalBusy] = useState(false);

  // client 360 drawer
  const [detail, setDetail] = useState<ClientDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");

  // new-client form
  const [showClientForm, setShowClientForm] = useState(false);
  const [cName, setCName] = useState("");
  const [cContact, setCContact] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cMarket, setCMarket] = useState("ZW");
  const [cSegment, setCSegment] = useState("CORPORATE");
  const [cManager, setCManager] = useState("");

  // new-invoice form
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [events, setEvents] = useState<EventSlim[]>([]);
  const [eventSlug, setEventSlug] = useState("");
  const [tiers, setTiers] = useState<TierSlim[]>([]);
  const [tierId, setTierId] = useState("");
  const [oClient, setOClient] = useState("");
  const [oQty, setOQty] = useState(10);
  const [oPo, setOPo] = useState("");
  const [oTerms, setOTerms] = useState(14);

  // settle / cancel inline panels
  const [settleFor, setSettleFor] = useState<string | null>(null);
  const [bankRef, setBankRef] = useState("");
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [settledBanner, setSettledBanner] = useState<CorporateOrder | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  // R8: the client-portal panel (admin actions; overview is staff-readable)
  const [portalRows, setPortalRows] = useState<PortalOverviewRow[] | null>(null);
  const [portalCode, setPortalCode] = useState<PortalCodeIssued | null>(null);
  const [accentDrafts, setAccentDrafts] = useState<Record<string, string>>({});
  const [portalBusy, setPortalBusy] = useState<string | null>(null);

  /* ---------------- data loading ---------------- */

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [c, o, m] = await Promise.all([
        engineFetch<{ clients: ClientRow[] }>("/api/clients", { role: "staff" }),
        engineFetch<{ orders: CorporateOrder[] }>("/api/clients/orders", { role: "staff" }),
        engineFetch<CorporateMetrics>("/api/clients/metrics", { role: "staff" }),
      ]);
      setClients(c.clients);
      setOrders(o.orders);
      setMetrics(m);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to load the corporate ledger");
    } finally {
      setLoading(false);
    }
  }, []);

  /** R8: the per-client portal state (code presence/expiry, brand accent,
   * live sessions) — one read for the whole panel. */
  const loadPortalOverview = useCallback(async () => {
    try {
      const d = await engineFetch<{ rows: PortalOverviewRow[] }>("/api/clients/portal-overview", { role: "staff" });
      setPortalRows(d.rows);
    } catch {
      setPortalRows([]); // honest empty: the panel simply shows nothing to act on
    }
  }, []);

  const issuePortalCode = useCallback(async (clientId: string) => {
    setPortalBusy(`code:${clientId}`);
    setError(null);
    try {
      const res = await engineFetch<PortalCodeIssued>(`/api/clients/${clientId}/portal-code`, {
        method: "POST",
        role: "admin",
      });
      setPortalCode(res); // shown ONCE — the raw code is never retrievable again
      await loadPortalOverview();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "portal code issue failed");
    } finally {
      setPortalBusy(null);
    }
  }, [loadPortalOverview]);

  const revokePortalCode = useCallback(async (clientId: string) => {
    setPortalBusy(`revoke:${clientId}`);
    setError(null);
    try {
      const res = await engineFetch<{ revoked: boolean; active_sessions: number; note: string }>(`/api/clients/${clientId}/portal-code`, {
        method: "DELETE",
        role: "admin",
      });
      if (portalCode?.client_id === clientId) setPortalCode(null);
      setNotice(`Portal code revoked — new sign-ins refused. ${res.note}`);
      await loadPortalOverview();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "portal code revoke failed");
    } finally {
      setPortalBusy(null);
    }
  }, [loadPortalOverview, portalCode]);

  const setPortalAccent = useCallback(async (row: PortalOverviewRow, accent: string) => {
    setPortalBusy(`accent:${row.client_id}`);
    setError(null);
    try {
      await engineFetch(`/api/clients/${row.client_id}/brand-accent`, {
        method: "POST",
        role: "admin",
        body: { accent: accent || undefined },
      });
      setNotice(accent
        ? `${row.name} portal accent set to ${accent} — the branded portal restyles on next visit.`
        : `${row.name} portal accent cleared — the portal falls back to the platform gold.`);
      await loadPortalOverview();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "brand accent update failed");
    } finally {
      setPortalBusy(null);
    }
  }, [loadPortalOverview]);

  useEffect(() => {
    void loadAll();
    void engineFetch<{ events: EventSlim[] }>("/api/events", { role: "fan" })
      .then((d) => setEvents(d.events.filter((e) => e.status !== "DRILL").slice(0, 60)))
      .catch(() => {});
    void loadPortalOverview();
  }, [loadAll, loadPortalOverview]);

  // tier picker loads the selected event's live inventory
  useEffect(() => {
    if (!eventSlug) {
      setTiers([]);
      setTierId("");
      return;
    }
    void engineFetch<{ tiers: TierSlim[] }>(`/api/events/${eventSlug}`, { role: "fan" })
      .then((d) => {
        setTiers(d.tiers);
        setTierId(d.tiers[0]?.id ?? "");
      })
      .catch(() => setTiers([]));
  }, [eventSlug]);

  const openDetail = useCallback(async (clientId: string) => {
    setDetailBusy(true);
    setNoteDraft("");
    try {
      const d = await engineFetch<ClientDetail>(`/api/clients?id=${clientId}`, { role: "staff" });
      setDetail(d);
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "failed to open the client record");
    } finally {
      setDetailBusy(false);
    }
  }, []);

  // escape closes the drawer
  useEffect(() => {
    if (!detail) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setDetail(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail]);

  const loadJournal = useCallback(async (orderId: string) => {
    if (journal[orderId]) return;
    setJournalBusy(true);
    try {
      const d = await engineFetch<{ journal: JournalEvent[] }>(`/api/ledger/journal?order_id=${orderId}`, { role: "admin" });
      setJournal((prev) => ({ ...prev, [orderId]: d.journal }));
    } catch {
      setJournal((prev) => ({ ...prev, [orderId]: [] }));
    } finally {
      setJournalBusy(false);
    }
  }, [journal]);

  /* ---------------- actions ---------------- */

  const createClient = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await engineFetch("/api/clients", {
        method: "POST",
        role: "admin",
        body: { name: cName, contact_name: cContact, contact_email: cEmail, contact_phone: cPhone, market: cMarket, segment: cSegment, account_manager: cManager },
      });
      setShowClientForm(false);
      setNotice(`Client onboarded — ${cName} is ACTIVE.`);
      setCName(""); setCContact(""); setCEmail(""); setCPhone(""); setCManager("");
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "client creation failed");
    } finally {
      setBusy(false);
    }
  }, [cName, cContact, cEmail, cPhone, cMarket, cSegment, cManager, loadAll]);

  const createInvoice = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await engineFetch<{ order: CorporateOrder }>("/api/clients/orders", {
        method: "POST",
        role: "admin",
        body: { client_id: oClient, slug: eventSlug, tier_id: tierId, qty: oQty, po_number: oPo || undefined, terms_days: oTerms },
      });
      setShowOrderForm(false);
      setOPo("");
      setExpandedId(res.order.id);
      setNotice(`${res.order.invoice_number} issued — ${res.order.qty} seats held, ${fmtMinor(res.order.amount_minor, res.order.ccy)} all-in, NET-${res.order.terms_days}.`);
      if (detail?.client.id === oClient) await openDetail(oClient);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "invoice creation failed");
    } finally {
      setBusy(false);
    }
  }, [oClient, eventSlug, tierId, oQty, oPo, oTerms, loadAll, detail, openDetail]);

  const settle = useCallback(async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await engineFetch<{ order: CorporateOrder }>(`/api/clients/orders/${id}/settle`, {
        method: "POST",
        role: "admin",
        body: { bank_reference: bankRef },
      });
      setSettledBanner(res.order);
      setSettleFor(null);
      setBankRef("");
      setJournal((prev) => {
        const next = { ...prev };
        delete next[res.order.order_id];
        return next;
      });
      setNotice(`${res.order.invoice_number} SETTLED on ${res.order.bank_reference} — ${res.order.qty} rotating passes issued.`);
      if (detail?.client.id === res.order.client.id) await openDetail(res.order.client.id);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "settlement failed");
    } finally {
      setBusy(false);
    }
  }, [bankRef, loadAll, detail, openDetail]);

  const cancel = useCallback(async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await engineFetch<{ order: CorporateOrder }>(`/api/clients/orders/${id}/cancel`, {
        method: "POST",
        role: "admin",
        body: { reason: cancelReason || "client cancelled" },
      });
      setCancelFor(null);
      setCancelReason("");
      setNotice(`${res.order.invoice_number} cancelled — ${res.order.qty} seats returned to the tier.`);
      if (detail?.client.id === res.order.client.id) await openDetail(res.order.client.id);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "cancel failed");
    } finally {
      setBusy(false);
    }
  }, [cancelReason, loadAll, detail, openDetail]);

  const toggleStatus = useCallback(async (client: ClientRow) => {
    setBusy(true);
    setError(null);
    try {
      const next = client.status === "ACTIVE" ? "PROSPECT" : "ACTIVE";
      await engineFetch("/api/clients/status", { method: "POST", role: "admin", body: { client_id: client.id, status: next } });
      setNotice(`${client.name} is now ${next}${next === "PROSPECT" ? " — invoicing paused until reactivated" : " — eligible for invoicing"}.`);
      if (detail?.client.id === client.id) await openDetail(client.id);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "status change failed");
    } finally {
      setBusy(false);
    }
  }, [loadAll, detail, openDetail]);

  const addNote = useCallback(async () => {
    if (!detail || !noteDraft.trim()) return;
    setBusy(true);
    try {
      const res = await engineFetch<{ notes: ClientNote[] }>("/api/clients/notes", {
        method: "POST",
        role: "staff",
        body: { client_id: detail.client.id, body: noteDraft },
      });
      setDetail({ ...detail, notes: res.notes });
      setNoteDraft("");
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "note failed");
    } finally {
      setBusy(false);
    }
  }, [detail, noteDraft, loadAll]);

  /* ---------------- derived views ---------------- */

  const q = search.trim().toLowerCase();
  const clientById = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c])), [clients]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (segmentFilter !== "ALL" && clientById[o.client.id]?.segment !== segmentFilter) return false;
      if (marketFilter !== "ALL" && o.event.market !== marketFilter) return false;
      if (!q) return true;
      return (
        o.invoice_number.toLowerCase().includes(q) ||
        o.client.name.toLowerCase().includes(q) ||
        o.event.title.toLowerCase().includes(q) ||
        (o.po_number ?? "").toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, segmentFilter, marketFilter, q, clientById]);

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      if (segmentFilter !== "ALL" && c.segment !== segmentFilter) return false;
      if (marketFilter !== "ALL" && c.market !== marketFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.contact_name.toLowerCase().includes(q) ||
        c.contact_email.toLowerCase().includes(q) ||
        (c.account_manager ?? "").toLowerCase().includes(q)
      );
    });
  }, [clients, segmentFilter, marketFilter, q]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: orders.length, INVOICED: 0, SETTLED: 0, CANCELLED: 0, VOID: 0 };
    for (const o of orders) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return counts;
  }, [orders]);

  const activeClients = clients.filter((c) => c.status === "ACTIVE");
  const settlementRate = metrics && metrics.invoices - metrics.cancelled_count > 0
    ? Math.round((metrics.settled_count / (metrics.invoices - metrics.cancelled_count)) * 100)
    : null;

  /* ---------------- render ---------------- */

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-th-ink">
            <Building2 className="h-5 w-5 text-th-gold" aria-hidden /> Corporate clients
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-th-soft">
            Block bookings on NET invoice terms — seats held atomically at issue, settled by a confirmed bank reference through the same
            verified-capture wall as every channel, passes delivered by claim code.
            <span className="ml-1 text-th-faint">
              Amendment 02 (founder sign-off pending) · platform/ops/blueprint-amendments/amendment-02-corporate-client-administration.md
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} className="h-9">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => arLedgerCsv(filteredOrders)} disabled={!filteredOrders.length} className="h-9">
            <Download className="h-3.5 w-3.5" aria-hidden /> Export AR ledger
          </Button>
          <Button size="sm" onClick={() => { setShowClientForm((v) => !v); setShowOrderForm(false); }} className="h-9">
            <Plus className="h-3.5 w-3.5" aria-hidden /> New client
          </Button>
          <Button size="sm" onClick={() => { setShowOrderForm((v) => !v); setShowClientForm(false); }} disabled={!activeClients.length} className="h-9">
            <Landmark className="h-3.5 w-3.5" aria-hidden /> New corporate invoice
          </Button>
        </div>
      </div>

      {/* sandbox honesty */}
      <div className="flex items-start gap-2 rounded-lg border border-th-line bg-th-sunken px-3 py-2">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-th-ok" aria-hidden />
        <p className="text-[11px] leading-relaxed text-th-muted">
          Real: order state machine, atomic holds, REA ledger + splits, rotating passes, claim delivery, persisted itemized quotes, AR aging,
          relationship notes, RBAC (create/settle/status = admin, notes = staff). Simulated in sandbox: the EFT bank confirmation itself — the
          settle records the bank reference as a written attestation, exactly the discipline production recon rides ("callbacks, not screenshots").
        </p>
      </div>

      {(error || notice) && (
        <div className={`rounded-lg border px-3 py-2 text-xs ${error ? "border-th-warn/40 bg-th-warn/10 text-th-warn" : "border-th-ok/30 bg-th-ok/10 text-th-ok"}`} role="status">
          {error ?? notice}
        </div>
      )}

      {/* KPI strip — the AR view */}
      {metrics && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {[
            { k: "Clients", v: String(metrics.clients), sub: metrics.prospects ? `${metrics.prospects} prospect(s)` : "all active" },
            { k: "Open invoices", v: String(metrics.open_count), sub: `${metrics.invoices} lifetime` },
            { k: "Outstanding", v: fmtMinor(metrics.outstanding_minor), sub: "open invoices" },
            { k: "Overdue", v: fmtMinor(metrics.overdue_minor), sub: metrics.overdue_count ? `${metrics.overdue_count} invoice(s) past due` : "nothing past due", warn: metrics.overdue_count > 0 },
            { k: "Settled", v: fmtMinor(metrics.settled_minor), sub: `${metrics.settled_count} invoice(s)` },
            { k: "Settlement rate", v: settlementRate === null ? "—" : `${settlementRate}%`, sub: "settled ÷ non-cancelled" },
            { k: "Seats settled", v: String(metrics.seats_settled), sub: "rotating passes live" },
          ].map((m) => (
            <Card key={m.k} className={`border-th-line bg-th-surface ${m.warn ? "ring-1 ring-th-warn/40" : ""}`}>
              <CardContent className="p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">{m.k}</p>
                <p className={`mt-0.5 truncate font-mono text-sm ${m.warn ? "text-th-warn" : "text-th-ink"}`}>{m.v}</p>
                <p className="mt-0.5 truncate text-[10px] text-th-faint">{m.sub}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* command bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-th-faint" aria-hidden />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients, invoices, POs, events…"
            className="h-9 pl-8 text-xs"
            aria-label="Search the corporate book"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter invoices by status">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              aria-pressed={statusFilter === s}
              className={`h-8 rounded-full border px-2.5 text-[10px] font-semibold uppercase tracking-wide transition-colors ${
                statusFilter === s
                  ? "border-th-gold/60 bg-th-gold/15 text-th-gold"
                  : "border-th-line bg-th-surface text-th-faint hover:text-th-soft"
              }`}
            >
              {s === "ALL" ? "All" : s} <span className="ml-1 font-mono">{statusCounts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <select value={segmentFilter} onChange={(e) => setSegmentFilter(e.target.value)} aria-label="Filter by segment" className="h-9 rounded-md border border-th-line bg-th-bg px-2 text-xs text-th-ink">
          <option value="ALL">All segments</option>
          {SEGMENTS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={marketFilter} onChange={(e) => setMarketFilter(e.target.value)} aria-label="Filter by market" className="h-9 rounded-md border border-th-line bg-th-bg px-2 text-xs text-th-ink">
          <option value="ALL">All markets</option>
          {MARKETS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      {/* settled banner: the claim code delivery */}
      {settledBanner && settledBanner.claim_url && (
        <Card className="border-th-ok/40 bg-th-ok/5">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-th-ok">
                  {settledBanner.invoice_number} settled — {settledBanner.qty} rotating passes issued to {settledBanner.client.name}
                </p>
                <p className="mt-1 text-[11px] text-th-muted">
                  Send the coordinator this claim link — they redeem with the client phone ({settledBanner.client.contact_phone}):
                </p>
                <p className="mt-1 font-mono text-xs text-th-ink">{settledBanner.claim_url}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    void navigator.clipboard.writeText(settledBanner.claim_url ?? "").then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden /> {copied ? "Copied" : "Copy claim link"}
                </Button>
                <Button variant="ghost" size="sm" className="h-9" onClick={() => setSettledBanner(null)} aria-label="Dismiss">
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* new client form */}
      {showClientForm && (
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <p className="mb-3 text-sm font-semibold text-th-ink">Onboard a corporate client</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs text-th-soft">
                Company name
                <Input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Kudzi Logistics Group" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Contact person
                <Input value={cContact} onChange={(e) => setCContact(e.target.value)} placeholder="Tendai Moyo" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Contact email
                <Input value={cEmail} onChange={(e) => setCEmail(e.target.value)} type="email" placeholder="tendai@company.co.zw" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Contact phone (claim binding)
                <Input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="+263…" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Market
                <select value={cMarket} onChange={(e) => setCMarket(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  {MARKETS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="text-xs text-th-soft">
                Segment
                <select value={cSegment} onChange={(e) => setCSegment(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  {SEGMENTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="text-xs text-th-soft">
                Account manager
                <Input value={cManager} onChange={(e) => setCManager(e.target.value)} placeholder="optional" className="mt-1 h-9" />
              </label>
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="h-9" disabled={busy || !cName || !cContact || !cEmail || !cPhone} onClick={() => void createClient()}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Create client
              </Button>
              <Button variant="ghost" size="sm" className="h-9" onClick={() => setShowClientForm(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* new corporate invoice form */}
      {showOrderForm && (
        <Card className="border-th-line bg-th-surface">
          <CardContent className="p-4">
            <p className="mb-3 text-sm font-semibold text-th-ink">New corporate invoice — block booking on NET terms</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs text-th-soft">
                Client
                <select value={oClient} onChange={(e) => setOClient(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  <option value="">select client…</option>
                  {activeClients.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.market})</option>)}
                </select>
              </label>
              <label className="text-xs text-th-soft">
                Event
                <select value={eventSlug} onChange={(e) => setEventSlug(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  <option value="">select event…</option>
                  {events.map((ev) => <option key={ev.slug} value={ev.slug}>{ev.title} · {ev.city}</option>)}
                </select>
              </label>
              <label className="text-xs text-th-soft">
                Tier (live remaining)
                <select value={tierId} onChange={(e) => setTierId(e.target.value)} disabled={!tiers.length} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} — {fmtMinor(t.price_minor)} · {t.remaining} left</option>)}
                </select>
              </label>
              <label className="text-xs text-th-soft">
                Seats (4–50)
                <Input type="number" min={4} max={50} value={oQty} onChange={(e) => setOQty(Number(e.target.value))} className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                PO number (optional)
                <Input value={oPo} onChange={(e) => setOPo(e.target.value)} placeholder="PO-2027-014" className="mt-1 h-9" />
              </label>
              <label className="text-xs text-th-soft">
                Terms
                <select value={oTerms} onChange={(e) => setOTerms(Number(e.target.value))} className="mt-1 h-9 w-full rounded-md border border-th-line bg-th-bg px-2 text-sm text-th-ink">
                  {TERMS.map((t) => <option key={t} value={t}>NET-{t}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="h-9" disabled={busy || !oClient || !eventSlug || !tierId || oQty < 4} onClick={() => void createInvoice()}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Issue invoice
              </Button>
              <Button variant="ghost" size="sm" className="h-9" onClick={() => setShowOrderForm(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* invoices ledger */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b border-th-line px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-th-faint">Invoices — {filteredOrders.length} shown</p>
            <p className="text-[10px] text-th-faint">expand a row for the itemized all-in quote + the REA journal slice</p>
          </div>
          <div className="max-h-[30rem] overflow-auto thin-scrollbar">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th scope="col" className="w-8 px-2 py-2" aria-label="Expand" />
                  <th scope="col" className="px-3 py-2 font-semibold">Invoice</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Client · Event</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Seats</th>
                  <th scope="col" className="px-3 py-2 font-semibold">All-in</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Due</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={8} className="px-3 py-6 text-center text-th-faint"><Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden /></td></tr>
                )}
                {!loading && !filteredOrders.length && (
                  <tr><td colSpan={8} className="px-3 py-6 text-center text-th-faint">No invoices match the current filters.</td></tr>
                )}
                {filteredOrders.map((o) => (
                  <Fragment key={o.id}>
                    <tr key={o.id} className={`border-t border-th-line align-top ${expandedId === o.id ? "bg-th-sunken/50" : ""}`}>
                      <td className="px-2 py-2.5">
                        <button
                          type="button"
                          aria-label={expandedId === o.id ? `Collapse ${o.invoice_number}` : `Expand ${o.invoice_number}`}
                          aria-expanded={expandedId === o.id}
                          onClick={() => {
                            setExpandedId(expandedId === o.id ? null : o.id);
                            if (expandedId !== o.id) void loadJournal(o.order_id);
                          }}
                          className="rounded p-1 text-th-faint hover:bg-th-sunken hover:text-th-soft"
                        >
                          {expandedId === o.id ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-th-ink">
                        {o.invoice_number}
                        {o.po_number && <span className="block text-[10px] text-th-faint">PO {o.po_number}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-th-soft">
                        <button
                          type="button"
                          className="font-medium text-th-ink underline decoration-th-line underline-offset-2 hover:decoration-th-gold"
                          onClick={() => void openDetail(o.client.id)}
                        >
                          {o.client.name}
                        </button>
                        <span className="block text-[10px] text-th-faint">{o.event.title} · {o.tier.name} · NET-{o.terms_days}</span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-th-ink">{o.qty}</td>
                      <td className="px-3 py-2.5 font-mono text-th-ink">{fmtMinor(o.amount_minor, o.ccy)}</td>
                      <td className="px-3 py-2.5 text-th-soft">
                        {fmtDate(o.due_date)}
                        {agingBadge(o)}
                      </td>
                      <td className="px-3 py-2.5">
                        {statusBadge(o.status)}
                        {o.status === "SETTLED" && o.claim_code && (
                          <span className="mt-0.5 block font-mono text-[10px] text-th-faint">claim {o.claim_code}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {o.status === "INVOICED" && (
                          <div className="flex flex-wrap gap-1.5">
                            <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={() => { setSettleFor(settleFor === o.id ? null : o.id); setCancelFor(null); }}>
                              Settle
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] text-th-warn" onClick={() => { setCancelFor(cancelFor === o.id ? null : o.id); setSettleFor(null); }}>
                              Cancel
                            </Button>
                          </div>
                        )}
                        {settleFor === o.id && (
                          <div className="mt-2 w-56 space-y-1.5 rounded-md border border-th-line bg-th-sunken p-2">
                            <Input
                              value={bankRef}
                              onChange={(e) => setBankRef(e.target.value)}
                              placeholder="bank reference (≥6 chars)"
                              className="h-8 text-[11px]"
                              aria-label="Bank reference from the confirmed EFT"
                            />
                            <p className="text-[10px] leading-snug text-th-faint">From the CONFIRMED EFT — screenshots never issue admission rights.</p>
                            <Button size="sm" className="h-7 w-full text-[11px]" disabled={busy || bankRef.trim().length < 6} onClick={() => void settle(o.id)}>
                              {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null} Mark settled
                            </Button>
                          </div>
                        )}
                        {cancelFor === o.id && (
                          <div className="mt-2 w-56 space-y-1.5 rounded-md border border-th-line bg-th-sunken p-2">
                            <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="reason (recorded)" className="h-8 text-[11px]" aria-label="Cancellation reason" />
                            <Button size="sm" variant="outline" className="h-7 w-full text-[11px] text-th-warn" disabled={busy} onClick={() => void cancel(o.id)}>
                              Confirm cancel — seats return
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                    {expandedId === o.id && (
                      <tr key={`${o.id}-detail`} className="border-t border-th-line bg-th-sunken/50">
                        <td colSpan={8} className="px-4 py-4">
                          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            {/* the persisted itemized quote */}
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">Itemized all-in quote (persisted at issue)</p>
                              {o.quote ? (
                                <table className="mt-2 w-full text-xs">
                                  <tbody>
                                    {o.quote.lines.map((line, i) => (
                                      <tr key={i} className="border-b border-th-line/60">
                                        <td className="py-1.5 text-th-soft">{QUOTE_LABELS[line.label] ?? line.label}</td>
                                        <td className="py-1.5 text-right font-mono text-th-ink">{fmtMinor(line.amount, o.ccy)}</td>
                                      </tr>
                                    ))}
                                    <tr>
                                      <td className="py-1.5 font-semibold text-th-soft">All-in total</td>
                                      <td className="py-1.5 text-right font-mono font-semibold text-th-ink">{fmtMinor(o.quote.total, o.ccy)}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              ) : (
                                <p className="mt-2 text-[11px] text-th-faint">Issued before the v2.4 quote-persistence migration — the breakdown lives in the REA journal below.</p>
                              )}
                              <div className="mt-3 space-y-1 text-[11px] text-th-muted">
                                <p>Order <span className="font-mono text-th-ink">{o.order_id}</span> · state <span className="font-mono text-th-ink">{o.order_state}</span> · issued {fmtDate(o.created_at)}</p>
                                {o.bank_reference && <p>Settled on bank ref <span className="font-mono text-th-ok">{o.bank_reference}</span>{o.settled_at ? ` · ${fmtDate(o.settled_at)}` : ""}</p>}
                                {o.claim_url && (
                                  <p className="flex flex-wrap items-center gap-2">
                                    Claim delivery: <span className="font-mono text-th-ink">{o.claim_url}</span>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-6 px-2 text-[10px]"
                                      onClick={() => void navigator.clipboard.writeText(o.claim_url ?? "")}
                                    >
                                      <Copy className="h-3 w-3" aria-hidden /> Copy
                                    </Button>
                                  </p>
                                )}
                                {o.status === "CANCELLED" && <p className="text-th-faint">Cancelled{o.cancelled_at ? ` · ${fmtDate(o.cancelled_at)}` : ""} — seats returned to the tier.</p>}
                              </div>
                            </div>
                            {/* the REA journal slice */}
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">REA journal slice (hold → commit → capture → accrual)</p>
                              {journalBusy && !journal[o.order_id] ? (
                                <p className="mt-2 text-[11px] text-th-faint"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden /> loading the journal…</p>
                              ) : (journal[o.order_id] ?? []).length ? (
                                <ol className="mt-2 max-h-56 space-y-1.5 overflow-y-auto thin-scrollbar pr-1">
                                  {[...(journal[o.order_id] ?? [])].reverse().map((ev) => (
                                    <li key={ev.seq} className="rounded-md border border-th-line bg-th-surface px-2.5 py-1.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[10px] text-th-faint">#{ev.seq}</span>
                                        <span className="text-[11px] font-semibold text-th-ink">{ev.kind}</span>
                                        <span className="text-[10px] text-th-faint">{new Date(ev.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                                      </div>
                                      {ev.postings.length > 0 && (
                                        <p className="mt-1 font-mono text-[10px] leading-relaxed text-th-muted">
                                          {ev.postings.filter((p) => p.dr > 0).map((p) => p.account).join(", ")}
                                          {" → "}
                                          {ev.postings.filter((p) => p.cr > 0).map((p) => p.account).join(", ")}
                                        </p>
                                      )}
                                    </li>
                                  ))}
                                </ol>
                              ) : (
                                <p className="mt-2 text-[11px] text-th-faint">No journal events for this order yet — the hold posts at issue; capture + accrual post at settlement.</p>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* clients table */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b border-th-line px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-th-faint">Client accounts — {filteredClients.length} shown</p>
            <p className="text-[10px] text-th-faint">open a client for the 360 record (orders, notes, statement)</p>
          </div>
          <div className="max-h-80 overflow-auto thin-scrollbar">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">Client</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Contact</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Market · Segment</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Invoiced</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Settled</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Outstanding</th>
                  <th scope="col" className="w-10 px-3 py-2" aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {!loading && !filteredClients.length && (
                  <tr><td colSpan={7} className="px-3 py-6 text-center text-th-faint">No clients match the current filters.</td></tr>
                )}
                {filteredClients.map((c) => (
                  <tr
                    key={c.id}
                    className="cursor-pointer border-t border-th-line hover:bg-th-sunken/50"
                    onClick={() => void openDetail(c.id)}
                  >
                    <td className="px-3 py-2.5">
                      <span className="font-medium text-th-ink">{c.name}</span>
                      <Badge variant="outline" className={`ml-1.5 h-4 px-1.5 text-[9px] ${c.status === "ACTIVE" ? "border-th-ok/40 text-th-ok" : "border-th-line text-th-faint"}`}>{c.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-th-soft">
                      {c.contact_name}
                      <span className="block text-[10px] text-th-faint">{c.contact_email} · {c.contact_phone}</span>
                    </td>
                    <td className="px-3 py-2.5 text-th-soft">
                      {c.market} · {c.segment}
                      {c.account_manager ? <span className="block text-[10px] text-th-faint">AM: {c.account_manager}</span> : null}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-th-ink">{fmtMinor(c.stats.invoiced_minor)}</td>
                    <td className="px-3 py-2.5 font-mono text-th-ok">{fmtMinor(c.stats.settled_minor)}</td>
                    <td className="px-3 py-2.5 font-mono">
                      <span className="text-th-warn">{fmtMinor(c.stats.outstanding_minor)}</span>
                      {c.stats.overdue_count > 0 && (
                        <span className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-th-warn">
                          <AlertTriangle className="h-3 w-3" aria-hidden /> {fmtMinor(c.stats.overdue_minor)} overdue
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-th-faint">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* R8 (v2.11): the per-client branded portals — admin side. The raw
          access code is shown ONCE at issue (the engine stores only its
          sha256); the overview (code state, brand accent, live sessions) is
          staff-readable, issue/revoke/accent are admin. */}
      {portalCode && (
        <Card className="border-th-gold/50 bg-th-gold/5">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-th-ink">
                  Portal access code issued — {portalCode.client_name}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-th-muted">
                  Shown once, never again (the engine stores only the hash). Deliver out-of-band with the portal link
                  below — expires {fmtDate(portalCode.code_expires_at)}.
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-th-line bg-th-bg px-2 py-1 font-mono text-sm font-semibold tracking-widest text-th-ink">
                    {portalCode.code}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9"
                    onClick={() => void navigator.clipboard.writeText(portalCode.code).then(() => setCopied(true)).then(() => setTimeout(() => setCopied(false), 1600))}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden /> {copied ? "Copied" : "Copy code"}
                  </Button>
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-th-muted">
                  Portal link: <span className="font-mono text-th-ink">{portalCode.portal_url}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[10px]"
                    onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${portalCode.portal_url}`)}
                  >
                    <Copy className="h-3 w-3" aria-hidden /> Copy full URL
                  </Button>
                </p>
                <p className="mt-1 text-[10px] text-th-faint">{portalCode.note}</p>
              </div>
              <Button variant="ghost" size="sm" className="h-9" onClick={() => setPortalCode(null)} aria-label="Dismiss code banner">
                <X className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b border-th-line px-3 py-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-th-faint">
              <KeyRound className="h-3.5 w-3.5" aria-hidden /> Client portals — {portalRows?.length ?? "…"} account(s)
            </p>
            <p className="text-[10px] text-th-faint">branded portal link + one-time access code per client (issue/revoke/accent = admin)</p>
          </div>
          <div className="max-h-80 overflow-auto thin-scrollbar">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">Client</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Portal link</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Access code</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Sessions</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Brand accent</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {!portalRows && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-th-faint"><Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden /></td></tr>
                )}
                {portalRows && !portalRows.length && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-th-faint">No clients yet — onboard one above to issue its portal.</td></tr>
                )}
                {portalRows?.map((r) => (
                  <tr key={r.client_id} className="border-t border-th-line align-middle">
                    <td className="px-3 py-2.5">
                      <span className="font-medium text-th-ink">{r.name}</span>
                      {r.status !== "ACTIVE" && (
                        <Badge variant="outline" className="ml-1.5 h-4 border-th-warn/40 px-1.5 text-[9px] text-th-warn">{r.status}</Badge>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-th-soft">{r.portal_url}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5"
                          aria-label={`Copy the portal link for ${r.name}`}
                          onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${r.portal_url}`).then(() => setNotice(`Portal link copied — ${r.portal_url}`))}
                        >
                          <Copy className="h-3 w-3" aria-hidden />
                        </Button>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-th-soft">
                      {r.has_code ? (
                        <span className="text-th-ok">active · expires {fmtDate(r.code_expires_at ?? "")}</span>
                      ) : (
                        <span className="text-th-faint">none issued</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-th-ink">{r.active_sessions}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-4 w-4 shrink-0 rounded border border-th-line"
                          style={{ backgroundColor: r.brand_accent ?? "var(--th-gold-fill)" }}
                          aria-hidden
                        />
                        <input
                          type="color"
                          value={accentDrafts[r.client_id] ?? r.brand_accent ?? "#f6c453"}
                          onChange={(e) => setAccentDrafts((prev) => ({ ...prev, [r.client_id]: e.target.value }))}
                          aria-label={`Brand accent color for ${r.name}`}
                          className="h-8 w-10 cursor-pointer rounded border border-th-line bg-th-bg p-0.5"
                        />
                        <Input
                          value={accentDrafts[r.client_id] ?? r.brand_accent ?? ""}
                          onChange={(e) => setAccentDrafts((prev) => ({ ...prev, [r.client_id]: e.target.value }))}
                          placeholder="#f6c453"
                          className="h-8 w-24 font-mono text-[11px]"
                          aria-label={`Brand accent hex for ${r.name}`}
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          disabled={portalBusy === `accent:${r.client_id}`}
                          onClick={() => void setPortalAccent(r, (accentDrafts[r.client_id] ?? "").trim())}
                        >
                          {portalBusy === `accent:${r.client_id}` ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Palette className="h-3 w-3" aria-hidden />} Set
                        </Button>
                        {r.brand_accent && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-[10px] text-th-faint"
                            disabled={portalBusy === `accent:${r.client_id}`}
                            onClick={() => {
                              setAccentDrafts((prev) => ({ ...prev, [r.client_id]: "" }));
                              void setPortalAccent(r, "");
                            }}
                          >
                            Clear
                          </Button>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="flex flex-wrap gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          disabled={portalBusy === `code:${r.client_id}`}
                          onClick={() => void issuePortalCode(r.client_id)}
                          title={r.has_code ? "Regenerate — replaces the previous code (raw code shown once)" : "Issue a portal access code (raw code shown once)"}
                        >
                          {portalBusy === `code:${r.client_id}` ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <KeyRound className="h-3 w-3" aria-hidden />}
                          {r.has_code ? "Regenerate code" : "Issue code"}
                        </Button>
                        {r.has_code && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-[11px] text-th-warn"
                            disabled={portalBusy === `revoke:${r.client_id}`}
                            onClick={() => void revokePortalCode(r.client_id)}
                          >
                            Revoke
                          </Button>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* client 360 drawer */}
      {detail && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Client record — ${detail.client.name}`}>
          <button type="button" aria-label="Close client record" className="absolute inset-0 bg-black/40" onClick={() => setDetail(null)} />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-lg flex-col border-l border-th-line bg-th-bg shadow-xl">
            {/* drawer header */}
            <div className="flex items-start justify-between gap-2 border-b border-th-line px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-th-ink">{detail.client.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="h-5 px-1.5 text-[9px] text-th-soft">{detail.client.market}</Badge>
                  <Badge variant="outline" className="h-5 px-1.5 text-[9px] text-th-soft">{detail.client.segment}</Badge>
                  <Badge variant="outline" className={`h-5 px-1.5 text-[9px] ${detail.client.status === "ACTIVE" ? "border-th-ok/40 text-th-ok" : "border-th-line text-th-faint"}`}>{detail.client.status}</Badge>
                </div>
              </div>
              <Button variant="ghost" size="sm" className="h-8" onClick={() => setDetail(null)} aria-label="Close">
                <X className="h-4 w-4" aria-hidden />
              </Button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto thin-scrollbar px-4 py-4">
              {/* contact card */}
              <div className="rounded-lg border border-th-line bg-th-surface p-3 text-xs text-th-soft">
                <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-th-faint" aria-hidden /> {detail.client.contact_name} · {detail.client.contact_phone}</p>
                <p className="mt-1 flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-th-faint" aria-hidden /> {detail.client.contact_email}</p>
                {detail.client.account_manager && <p className="mt-1 text-[11px] text-th-faint">Account manager: {detail.client.account_manager}</p>}
                <p className="mt-1 text-[10px] text-th-faint">The contact phone is the claim binding — the coordinator redeems settled invoices with it.</p>
              </div>

              {/* per-client KPIs */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { k: "Invoiced", v: fmtMinor(detail.client.stats.invoiced_minor) },
                  { k: "Settled", v: fmtMinor(detail.client.stats.settled_minor) },
                  { k: "Outstanding", v: fmtMinor(detail.client.stats.outstanding_minor), warn: detail.client.stats.overdue_minor > 0 },
                ].map((m) => (
                  <div key={m.k} className="rounded-lg border border-th-line bg-th-surface p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">{m.k}</p>
                    <p className={`mt-0.5 truncate font-mono text-xs ${m.warn ? "text-th-warn" : "text-th-ink"}`}>{m.v}</p>
                  </div>
                ))}
              </div>
              {detail.client.stats.overdue_minor > 0 && (
                <p className="flex items-center gap-1.5 rounded-lg border border-th-warn/40 bg-th-warn/10 px-3 py-2 text-[11px] font-semibold text-th-warn">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {fmtMinor(detail.client.stats.overdue_minor)} overdue across {detail.client.stats.overdue_count} invoice(s)
                </p>
              )}

              {/* their invoices */}
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">Invoices — {detail.orders.length}</p>
                <div className="mt-2 space-y-1.5">
                  {!detail.orders.length && <p className="text-[11px] text-th-faint">No invoices yet for this client.</p>}
                  {detail.orders.map((o) => (
                    <div key={o.id} className="rounded-lg border border-th-line bg-th-surface p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono text-[11px] text-th-ink">{o.invoice_number}</span>
                        {statusBadge(o.status)}
                      </div>
                      <p className="mt-1 text-[11px] text-th-soft">{o.event.title} · {o.tier.name} · {o.qty} seats · {fmtMinor(o.amount_minor, o.ccy)} · NET-{o.terms_days}</p>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-th-faint">
                        <span>due {fmtDate(o.due_date)}</span>
                        {agingBadge(o)}
                      </div>
                      {o.status === "INVOICED" && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Button variant="outline" size="sm" className="h-7 px-2 text-[10px]" onClick={() => { setSettleFor(settleFor === o.id ? null : o.id); setCancelFor(null); }}>
                            Settle
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px] text-th-warn" onClick={() => { setCancelFor(cancelFor === o.id ? null : o.id); setSettleFor(null); }}>
                            Cancel
                          </Button>
                        </div>
                      )}
                      {settleFor === o.id && (
                        <div className="mt-2 space-y-1.5 rounded-md border border-th-line bg-th-sunken p-2">
                          <Input
                            value={bankRef}
                            onChange={(e) => setBankRef(e.target.value)}
                            placeholder="bank reference (≥6 chars)"
                            className="h-8 text-[11px]"
                            aria-label={`Bank reference for ${o.invoice_number}`}
                          />
                          <Button size="sm" className="h-7 w-full text-[10px]" disabled={busy || bankRef.trim().length < 6} onClick={() => void settle(o.id)}>
                            {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null} Mark settled
                          </Button>
                        </div>
                      )}
                      {cancelFor === o.id && (
                        <div className="mt-2 space-y-1.5 rounded-md border border-th-line bg-th-sunken p-2">
                          <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="reason (recorded)" className="h-8 text-[11px]" aria-label={`Cancellation reason for ${o.invoice_number}`} />
                          <Button size="sm" variant="outline" className="h-7 w-full text-[10px] text-th-warn" disabled={busy} onClick={() => void cancel(o.id)}>
                            Confirm cancel — seats return
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* relationship notes */}
              <div>
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-th-faint">
                  <StickyNote className="h-3.5 w-3.5" aria-hidden /> Relationship notes — {detail.notes.length}
                </p>
                <div className="mt-2 space-y-1.5">
                  {!detail.notes.length && <p className="text-[11px] text-th-faint">No notes yet — the account history lives here.</p>}
                  {detail.notes.map((n) => (
                    <div key={n.id} className="rounded-lg border border-th-line bg-th-surface p-2.5">
                      <p className="text-[11px] leading-relaxed text-th-soft">{n.body}</p>
                      <p className="mt-1 text-[10px] text-th-faint">{n.author_name} · {new Date(n.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1.5">
                  <textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add a note — conversations, terms decisions, chase history…"
                    rows={2}
                    aria-label="New relationship note"
                    className="w-full rounded-md border border-th-line bg-th-bg px-2.5 py-2 text-xs text-th-ink placeholder:text-th-faint focus:outline-none focus:ring-1 focus:ring-th-gold/50"
                  />
                  <Button size="sm" className="h-8 text-[11px]" disabled={busy || !noteDraft.trim()} onClick={() => void addNote()}>
                    {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null} Add note
                  </Button>
                </div>
              </div>
            </div>

            {/* drawer actions */}
            <div className="flex flex-wrap items-center gap-2 border-t border-th-line px-4 py-3">
              <Button
                size="sm"
                className="h-9"
                onClick={() => {
                  setOClient(detail.client.id);
                  setShowOrderForm(true);
                  setShowClientForm(false);
                  setDetail(null);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                disabled={detail.client.status !== "ACTIVE"}
              >
                <Landmark className="h-3.5 w-3.5" aria-hidden /> New invoice for this client
              </Button>
              <Button variant="outline" size="sm" className="h-9" onClick={() => clientStatementCsv(detail.client, detail.orders)} disabled={!detail.orders.length}>
                <Download className="h-3.5 w-3.5" aria-hidden /> Export statement
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                disabled={busy}
                onClick={() => void toggleStatus(detail.client)}
                title={detail.client.status === "ACTIVE" ? "Pause invoicing eligibility (PROSPECT)" : "Reactivate for invoicing (ACTIVE)"}
              >
                {detail.client.status === "ACTIVE" ? "Set PROSPECT" : "Reactivate"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {detailBusy && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-th-line bg-th-surface px-3 py-1.5 text-[11px] text-th-soft shadow-lg" role="status">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> opening client record…
        </div>
      )}
    </div>
  );
}
