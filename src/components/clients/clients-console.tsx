"use client";

/**
 * Clients console (amendment 02, founder sign-off pending) — the corporate
 * client administration surface: client accounts + NET-terms invoice orders
 * on the ONE state machine. The admin creates a client, invoices a block of
 * seats (atomic hold, zero oversell), and settles the invoice with the
 * bank reference from the CONFIRMED EFT — which fires the invoice rail
 * through the same verified-capture wall as every channel (ledger + splits
 * + rotating passes + recon rows). Delivery is a claim code bound to the
 * client's contact phone (the existing claim bridge).
 *
 * RBAC: reads = staff; create / settle / cancel = admin (demo tokens).
 * Honest badges name what the sandbox simulates (the bank confirmation)
 * versus what is real (state machine, ledger, issuance, claim).
 */

import { useCallback, useEffect, useState } from "react";
import { Building2, Copy, Landmark, Loader2, Plus, RefreshCw, ShieldCheck, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EngineError, engineFetch, fmtDate, fmtMinor } from "@/lib/engine";

interface ClientStats {
  invoices: number;
  invoiced_minor: number;
  settled_minor: number;
  outstanding_minor: number;
  seats_settled: number;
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
  claim_code: string | null;
  claim_url: string | null;
  created_at: string;
}

interface CorporateMetrics {
  clients: number;
  invoices: number;
  seats: number;
  invoiced_minor: number;
  settled_minor: number;
  outstanding_minor: number;
  seats_settled: number;
  settled_count: number;
  cancelled_count: number;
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

const SEGMENTS = ["CORPORATE", "SCHOOL", "FAITH", "NGO", "GOVERNMENT"];
const TERMS = [7, 14, 30];

function statusBadge(status: CorporateOrder["status"]) {
  if (status === "SETTLED") return <span className="inline-flex items-center rounded-full bg-th-ok/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-ok">SETTLED</span>;
  if (status === "INVOICED") return <span className="inline-flex items-center rounded-full bg-th-warn/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-warn">INVOICED</span>;
  return <span className="inline-flex items-center rounded-full bg-th-sunken px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-th-faint">{status}</span>;
}

export function ClientsConsole() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [orders, setOrders] = useState<CorporateOrder[]>([]);
  const [metrics, setMetrics] = useState<CorporateMetrics | null>(null);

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
  const [lastInvoice, setLastInvoice] = useState<CorporateOrder | null>(null);

  // settle / cancel inline panels
  const [settleFor, setSettleFor] = useState<string | null>(null);
  const [bankRef, setBankRef] = useState("");
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [settledBanner, setSettledBanner] = useState<CorporateOrder | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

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

  useEffect(() => {
    void loadAll();
    void engineFetch<{ events: EventSlim[] }>("/api/events", { role: "fan" })
      .then((d) => setEvents(d.events.filter((e) => e.status !== "DRILL").slice(0, 60)))
      .catch(() => {});
  }, [loadAll]);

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
      setLastInvoice(res.order);
      setShowOrderForm(false);
      setOPo("");
      setNotice(`${res.order.invoice_number} issued — ${res.order.qty} seats held, ${fmtMinor(res.order.amount_minor, res.order.ccy)} all-in, NET-${res.order.terms_days}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "invoice creation failed");
    } finally {
      setBusy(false);
    }
  }, [oClient, eventSlug, tierId, oQty, oPo, oTerms, loadAll]);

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
      setNotice(`${res.order.invoice_number} SETTLED on ${res.order.bank_reference} — ${res.order.qty} rotating passes issued.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "settlement failed");
    } finally {
      setBusy(false);
    }
  }, [bankRef, loadAll]);

  const cancel = useCallback(async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await engineFetch(`/api/clients/orders/${id}/cancel`, { method: "POST", role: "admin", body: { reason: cancelReason || "client cancelled" } });
      setCancelFor(null);
      setCancelReason("");
      setNotice("Invoice cancelled — seats returned to the tier.");
      await loadAll();
    } catch (e) {
      setError(e instanceof EngineError ? `${e.code}: ${e.message}` : "cancel failed");
    } finally {
      setBusy(false);
    }
  }, [cancelReason, loadAll]);

  const activeClients = clients.filter((c) => c.status === "ACTIVE");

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
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} className="h-9">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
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
          Real: order state machine, atomic holds, REA ledger + splits, rotating passes, claim delivery, RBAC (create/settle = admin).
          Simulated in sandbox: the EFT bank confirmation itself — the settle records the bank reference as a written attestation, exactly
          the discipline production recon rides ("callbacks, not screenshots").
        </p>
      </div>

      {(error || notice) && (
        <div className={`rounded-lg border px-3 py-2 text-xs ${error ? "border-th-warn/40 bg-th-warn/10 text-th-warn" : "border-th-ok/30 bg-th-ok/10 text-th-ok"}`} role="status">
          {error ?? notice}
        </div>
      )}

      {/* metrics strip */}
      {metrics && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { k: "Clients", v: String(metrics.clients) },
            { k: "Invoices", v: String(metrics.invoices) },
            { k: "Invoiced", v: fmtMinor(metrics.invoiced_minor) },
            { k: "Settled", v: fmtMinor(metrics.settled_minor) },
            { k: "Outstanding", v: fmtMinor(metrics.outstanding_minor) },
            { k: "Seats settled", v: String(metrics.seats_settled) },
          ].map((m) => (
            <Card key={m.k} className="border-th-line bg-th-surface">
              <CardContent className="p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-th-faint">{m.k}</p>
                <p className="mt-0.5 truncate font-mono text-sm text-th-ink">{m.v}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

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
                  {["ZW", "ZA", "KE", "NG", "GH"].map((m) => <option key={m} value={m}>{m}</option>)}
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
            {lastInvoice && (
              <p className="mt-3 rounded-md border border-th-line bg-th-sunken px-3 py-2 font-mono text-[11px] text-th-muted">
                last invoice: {lastInvoice.invoice_number} — {fmtMinor(lastInvoice.amount_minor, lastInvoice.ccy)} all-in (face + service fee + payments margin + VAT), due {fmtDate(lastInvoice.due_date)}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="h-9" disabled={busy || !oClient || !eventSlug || !tierId || oQty < 4} onClick={() => void createInvoice()}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Issue invoice
              </Button>
              <Button variant="ghost" size="sm" className="h-9" onClick={() => setShowOrderForm(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* invoices table */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-0">
          <div className="max-h-96 overflow-y-auto thin-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th className="px-3 py-2 font-semibold">Invoice</th>
                  <th className="px-3 py-2 font-semibold">Client · Event</th>
                  <th className="px-3 py-2 font-semibold">Seats</th>
                  <th className="px-3 py-2 font-semibold">All-in</th>
                  <th className="px-3 py-2 font-semibold">Due</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr><td colSpan={7} className="px-3 py-6 text-center text-th-faint"><Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden /></td></tr>
                )}
                {!loading && !orders.length && (
                  <tr><td colSpan={7} className="px-3 py-6 text-center text-th-faint">No corporate invoices yet — onboard a client and issue the first block booking.</td></tr>
                )}
                {orders.map((o) => (
                  <tr key={o.id} className="border-t border-th-line align-top">
                    <td className="px-3 py-2.5 font-mono text-th-ink">
                      {o.invoice_number}
                      {o.po_number && <span className="block text-[10px] text-th-faint">PO {o.po_number}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-th-soft">
                      <span className="font-medium text-th-ink">{o.client.name}</span>
                      <span className="block text-[10px] text-th-faint">{o.event.title} · {o.tier.name} · NET-{o.terms_days}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-th-ink">{o.qty}</td>
                    <td className="px-3 py-2.5 font-mono text-th-ink">{fmtMinor(o.amount_minor, o.ccy)}</td>
                    <td className="px-3 py-2.5 text-th-soft">{fmtDate(o.due_date)}</td>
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
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* clients table */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-0">
          <div className="max-h-80 overflow-y-auto thin-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-th-sunken text-[10px] uppercase tracking-wide text-th-faint">
                <tr>
                  <th className="px-3 py-2 font-semibold">Client</th>
                  <th className="px-3 py-2 font-semibold">Contact</th>
                  <th className="px-3 py-2 font-semibold">Market · Segment</th>
                  <th className="px-3 py-2 font-semibold">Invoiced</th>
                  <th className="px-3 py-2 font-semibold">Settled</th>
                  <th className="px-3 py-2 font-semibold">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {!loading && !clients.length && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-th-faint">No clients yet.</td></tr>
                )}
                {clients.map((c) => (
                  <tr key={c.id} className="border-t border-th-line">
                    <td className="px-3 py-2.5">
                      <span className="font-medium text-th-ink">{c.name}</span>
                      <Badge variant="outline" className={`ml-1.5 h-4 px-1.5 text-[9px] ${c.status === "ACTIVE" ? "border-th-ok/40 text-th-ok" : "border-th-line text-th-faint"}`}>{c.status}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-th-soft">
                      {c.contact_name}
                      <span className="block text-[10px] text-th-faint">{c.contact_email} · {c.contact_phone}</span>
                    </td>
                    <td className="px-3 py-2.5 text-th-soft">{c.market} · {c.segment}{c.account_manager ? <span className="block text-[10px] text-th-faint">AM: {c.account_manager}</span> : null}</td>
                    <td className="px-3 py-2.5 font-mono text-th-ink">{fmtMinor(c.stats.invoiced_minor)}</td>
                    <td className="px-3 py-2.5 font-mono text-th-ok">{fmtMinor(c.stats.settled_minor)}</td>
                    <td className="px-3 py-2.5 font-mono text-th-warn">{fmtMinor(c.stats.outstanding_minor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
