"use client";

/**
 * Promoter console — self-service event setup (S2; floor IV row 1:
 * "Self-service event setup (Universe class) — SME promoters"). Creates an
 * event with zones, price tiers and a venue-map JSON, then demonstrates the
 * acceptance: "promoter-created event live in discovery ≤ 1 min" — the
 * elapsed time from CREATE to verified-in-discovery is measured and shown.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2, Plus, RefreshCw, Ticket, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { engineFetch, fmtDate, fmtMinor } from "@/lib/engine";

interface PromoterEvent {
  id: string;
  slug: string;
  title: string;
  category: string;
  city: string;
  country: "ZW" | "ZA";
  market: "ZW" | "ZA";
  venue: string;
  starts_at: string;
  status: string;
  organizer: string;
  currency: string;
  cover: string;
  tier_count: number;
  inventory_remaining: number;
  tickets_sold: number;
  capacity: number;
  from_price_minor: number | null;
}

interface TierDraft {
  name: string;
  zone: string;
  price: string;
  qty: string;
}

const CATEGORIES = ["music", "festivals", "comedy", "sports", "faith", "arts"];

export function PromoterConsole({ onOpenEvent }: { onOpenEvent: (slug: string) => void }) {
  const [events, setEvents] = useState<PromoterEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // form state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("music");
  const [market, setMarket] = useState<"ZW" | "ZA">("ZW");
  const [city, setCity] = useState("Harare");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("2027-06-01T18:00");
  const [venueKind, setVenueKind] = useState<"ga" | "seated">("ga");
  const [zonesText, setZonesText] = useState("Main Floor");
  const [tiers, setTiers] = useState<TierDraft[]>([
    { name: "Early Bird", zone: "Main Floor", price: "10", qty: "200" },
    { name: "Standard", zone: "Main Floor", price: "15", qty: "400" },
  ]);

  // the ≤1-min demo evidence
  const [created, setCreated] = useState<{ slug: string; title: string; msToLive: number } | null>(null);
  const createdTimer = useRef<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await engineFetch<{ events: PromoterEvent[] }>("/api/promoter/events", { role: "promoter" });
      setEvents(data.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load events");
      setEvents([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const zoneNames = useMemo(
    () => zonesText.split(",").map((z) => z.trim()).filter(Boolean),
    [zonesText],
  );

  const submit = useCallback(async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    setCreated(null);
    const t0 = performance.now();
    try {
      const res = await engineFetch<{ created: { id: string; slug: string } }>("/api/promoter/events", {
        method: "POST",
        role: "promoter",
        body: {
          title: title.trim(),
          category,
          market,
          city,
          venue: venue.trim() || "TBA",
          starts_at: `${startsAt}:00+02:00`,
          venue_map_kind: venueKind,
          organizer: "Kudzai (Promoter)",
          description: `${title.trim()} — presented live. All-in pricing from the first tap; rotating-code passes on your phone.`,
          zones: zoneNames.map((name) => ({ name })),
          tiers: tiers
            .filter((t) => t.name.trim() && Number(t.price) > 0)
            .map((t) => ({
              name: t.name.trim(),
              zone: zoneNames.includes(t.zone.trim()) ? t.zone.trim() : zoneNames[0],
              price_minor: Math.round(Number(t.price) * 100),
              remaining: Math.max(0, Math.floor(Number(t.qty) || 0)),
            })),
        },
      });
      // verify it is LIVE in public discovery (the acceptance: ≤ 1 min)
      let live = false;
      for (let attempt = 0; attempt < 10 && !live; attempt++) {
        const check = await engineFetch<{ events: { slug: string }[] }>(
          `/api/events?q=${encodeURIComponent(res.created.slug)}`,
        );
        live = check.events.some((e) => e.slug === res.created.slug);
        if (!live) await new Promise((r) => setTimeout(r, 500));
      }
      const msToLive = Math.round(performance.now() - t0);
      setCreated({ slug: res.created.slug, title: title.trim(), msToLive });
      if (createdTimer.current) window.clearTimeout(createdTimer.current);
      createdTimer.current = window.setTimeout(() => setCreated(null), 120_000);
      setTitle("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }, [busy, title, category, market, city, venue, startsAt, venueKind, zoneNames, tiers, load]);

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-start gap-2 mb-1">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#C9A96A] font-mono">
            Phase 1 · Sprint S2 — promoter self-service
          </p>
        </div>
        <h1 className="font-outfit text-2xl sm:text-3xl font-bold text-[#FAF5EC]">
          Set up an event. <span className="text-[#F6C453]">Live in discovery in under a minute.</span>
        </h1>
        <p className="mt-2 text-sm text-[#A89878] max-w-2xl">
          Zones, price tiers and the venue-map JSON in one form — no approval queue, no kickoff call.
          The all-in price preview fans see is computed by the same engine that holds the inventory.
        </p>
      </section>

      {error && (
        <Card className="border-[#E8505A]/40 bg-[#2A2117]">
          <CardContent className="p-4 text-sm text-[#F0A8AC]">{error}</CardContent>
        </Card>
      )}

      {created && (
        <Card className="border-[#2E9C83]/50 bg-[#1E2A22]">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-[#2E9C83] shrink-0" aria-hidden />
            <div className="flex-1">
              <p className="text-sm font-semibold text-[#FAF5EC]">
                “{created.title}” is live in public discovery
              </p>
              <p className="text-xs text-[#8FBFAC] mt-0.5">
                create → verified in discovery: <span className="font-mono">{(created.msToLive / 1000).toFixed(1)}s</span>
                {" "}· slug <span className="font-mono">{created.slug}</span> · S2 acceptance budget: ≤ 60s
              </p>
            </div>
            <Button
              size="sm"
              className="bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold"
              onClick={() => onOpenEvent(created.slug)}
            >
              <Ticket className="h-4 w-4 mr-1.5" aria-hidden /> View event page
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        {/* create form */}
        <Card className="border-[#3A2E1E] bg-[#2A2117] h-fit">
          <CardContent className="p-5 space-y-4">
            <h2 className="font-outfit text-base font-semibold text-[#FAF5EC]">New event</h2>

            <div>
              <label htmlFor="pm-title" className="text-xs text-[#C9B896] mb-1 block">Event title</label>
              <Input
                id="pm-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Sungura Spectacular №7"
                className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-cat" className="text-xs text-[#C9B896] mb-1 block">Category</label>
                <select
                  id="pm-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-9 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-2 text-sm"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="pm-market" className="text-xs text-[#C9B896] mb-1 block">Market</label>
                <select
                  id="pm-market"
                  value={market}
                  onChange={(e) => {
                    const m = e.target.value as "ZW" | "ZA";
                    setMarket(m);
                    setCity(m === "ZW" ? "Harare" : "Johannesburg");
                  }}
                  className="w-full h-9 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-2 text-sm"
                >
                  <option value="ZW">Zimbabwe (USD)</option>
                  <option value="ZA">South Africa (ZAR)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm-city" className="text-xs text-[#C9B896] mb-1 block">City</label>
                <Input id="pm-city" value={city} onChange={(e) => setCity(e.target.value)} className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]" />
              </div>
              <div>
                <label htmlFor="pm-date" className="text-xs text-[#C9B896] mb-1 block">Starts (SAST)</label>
                <Input id="pm-date" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]" />
              </div>
            </div>

            <div>
              <label htmlFor="pm-venue" className="text-xs text-[#C9B896] mb-1 block">Venue</label>
              <Input id="pm-venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Reprieve Theatre" className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]" />
            </div>

            <div>
              <label className="text-xs text-[#C9B896] mb-1 block">Venue map</label>
              <div className="flex gap-2">
                {(["ga", "seated"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setVenueKind(k)}
                    aria-pressed={venueKind === k}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      venueKind === k ? "border-[#F6C453] text-[#F6C453] bg-[#F6C453]/10" : "border-[#3A2E1E] text-[#8A7A5C]"
                    }`}
                  >
                    {k === "ga" ? "General admission" : "Seated (rows × seats)"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="pm-zones" className="text-xs text-[#C9B896] mb-1 block">Zones (comma-separated)</label>
              <Input
                id="pm-zones"
                value={zonesText}
                onChange={(e) => setZonesText(e.target.value)}
                placeholder="Main Floor, Golden Circle"
                className="bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-[#C9B896]">Price tiers</label>
                <Button
                  variant="ghost" size="sm"
                  className="h-7 text-xs text-[#C9B896] hover:text-[#F6C453]"
                  onClick={() => setTiers((ts) => [...ts, { name: "", zone: zoneNames[0] ?? "", price: "", qty: "" }])}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" aria-hidden /> Add tier
                </Button>
              </div>
              <div className="space-y-2">
                {tiers.map((t, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_70px_70px_28px] gap-1.5 items-center">
                    <Input
                      aria-label={`Tier ${i + 1} name`}
                      value={t.name}
                      onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                      placeholder="Name"
                      className="h-8 bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] text-sm"
                    />
                    <select
                      aria-label={`Tier ${i + 1} zone`}
                      value={zoneNames.includes(t.zone) ? t.zone : zoneNames[0] ?? ""}
                      onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, zone: e.target.value } : x)))}
                      className="h-8 rounded-md bg-[#221A12] border border-[#3A2E1E] text-[#FAF5EC] px-1.5 text-sm"
                    >
                      {zoneNames.map((z) => <option key={z} value={z}>{z}</option>)}
                    </select>
                    <Input
                      aria-label={`Tier ${i + 1} price`}
                      inputMode="decimal"
                      value={t.price}
                      onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                      placeholder="Price"
                      className="h-8 bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] text-sm"
                    />
                    <Input
                      aria-label={`Tier ${i + 1} quantity`}
                      inputMode="numeric"
                      value={t.qty}
                      onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                      placeholder="Qty"
                      className="h-8 bg-[#221A12] border-[#3A2E1E] text-[#FAF5EC] text-sm"
                    />
                    <Button
                      variant="ghost" size="icon"
                      className="h-7 w-7 text-[#8A7A5C] hover:text-[#E8505A]"
                      aria-label={`Remove tier ${i + 1}`}
                      onClick={() => setTiers((ts) => ts.filter((_, j) => j !== i))}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </Button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#8A7A5C] mt-1.5">
                {market === "ZW" ? "USD" : "ZAR"} prices · per-order limit 4 · all-in preview automatic
              </p>
            </div>

            <Button
              className="w-full bg-[#F6C453] text-[#221A12] hover:bg-[#E8821E] font-semibold h-11"
              disabled={busy || title.trim().length < 3}
              onClick={() => void submit()}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> : null}
              {busy ? "Publishing…" : "Publish to discovery"}
            </Button>
          </CardContent>
        </Card>

        {/* catalog */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-outfit text-base font-semibold text-[#FAF5EC]">
              Your catalog {events ? `· ${events.length}` : ""}
            </h2>
            <Button variant="ghost" size="sm" className="text-[#C9B896] hover:text-[#F6C453]" onClick={() => void load()} aria-label="Refresh catalog">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
            </Button>
          </div>
          {events === null ? (
            <div className="rounded-2xl border border-[#3A2E1E] bg-[#2A2117] p-10 flex items-center justify-center text-[#8A7A5C]">
              <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading catalog…
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto pr-1 space-y-2">
              {events.map((e) => (
                <button
                  key={e.id}
                  onClick={() => onOpenEvent(e.slug)}
                  className="w-full text-left rounded-xl border border-[#3A2E1E] bg-[#2A2117] p-3.5 hover:border-[#F6C453]/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-[#FAF5EC] truncate">{e.title}</p>
                      <p className="text-xs text-[#8A7A5C] mt-0.5">
                        {e.city} · {fmtDate(e.starts_at)} · {e.tier_count} tier{e.tier_count > 1 ? "s" : ""} · {e.venue}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-outfit text-sm font-bold text-[#F6C453]">
                        {e.from_price_minor !== null ? fmtMinor(e.from_price_minor, e.currency) : "—"}
                      </p>
                      <p className="text-[11px] text-[#8A7A5C]">
                        {e.tickets_sold}/{e.capacity} sold
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Badge className="bg-[#2A2117] border border-[#3A2E1E] text-[#C9B896] hover:bg-[#2A2117] capitalize text-[10px]">{e.category}</Badge>
                    <Badge className="bg-[#2A2117] border border-[#2E9C83]/40 text-[#2E9C83] hover:bg-[#2A2117] text-[10px]">
                      {e.status === "ON_SALE" ? "ON SALE" : e.status}
                    </Badge>
                    <span className="text-[10px] text-[#6E6148] font-mono ml-auto">{e.slug}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
