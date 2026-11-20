"use client";

/**
 * My passes — rotating pass QR, offline expiry notice + refresh (view 12/13):
 * "Full offline pass display — the core offline promise." Each paid ticket
 * holds an admission_right whose display code rotates every 30s from a
 * per-holder seed; a cached pass proves admission for minutes, not months.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion } from "framer-motion";
import {
  ArrowUpRight, Clock, Loader2, QrCode as QrIcon, RefreshCcw, Ticket, WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { engineFetch, fmtMinor, type DisplayPass, type OrderView } from "@/lib/engine";

function PassCard({ pass, event }: { pass: DisplayPass; event: OrderView["event"] }) {
  const [display, setDisplay] = useState<DisplayPass>(pass);
  const [qr, setQr] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(pass.window_remaining);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await engineFetch<DisplayPass>(`/api/passes/${pass.right_id}/display`);
      setDisplay(data);
      setRemaining(data.window_remaining);
    } catch {
      // offline: keep showing the cached code — it stays valid for the
      // offline validity window (10 min)
    }
  }, [pass.right_id]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(display.code, {
      margin: 1,
      width: 320,
      color: { dark: "#221A12", light: "#FAF5EC" },
      errorCorrectionLevel: "M",
    }).then((url) => {
      if (!cancelled) setQr(url);
    }).catch(() => {
      if (!cancelled) setQr(null);
    });
    return () => { cancelled = true; };
  }, [display.code]);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          void refresh();
          return 30;
        }
        return r - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [refresh]);

  const offlineLeft = Math.max(
    0,
    Math.floor((new Date(display.offline_expires_at).getTime() - Date.now()) / 1000)
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-[#3A2E1E] bg-gradient-to-b from-[#2A2117] to-[#241B12] overflow-hidden"
    >
      <div className="p-4 flex items-center justify-between border-b border-dashed border-[#3A2E1E]">
        <div className="flex items-center gap-3">
            <img src={event.cover} alt="" className="h-10 w-16 object-cover rounded-md" />
          <div>
            <p className="font-outfit font-semibold text-[#FAF5EC] leading-tight">{event.title}</p>
            <p className="text-xs text-[#8A7A5C]">{event.city}</p>
          </div>
        </div>
        <Badge
          variant="outline"
          className={
            display.status === "ACTIVE"
              ? "border-[#2E9C83]/60 text-[#2E9C83]"
              : "border-[#E8505A]/60 text-[#E8505A]"
          }
        >
          {display.status}
        </Badge>
      </div>

      <div className="p-5 flex flex-col sm:flex-row items-center gap-5">
        <div className="relative shrink-0 rounded-xl bg-[#FAF5EC] p-2.5">
          {qr ? (
             
            <img src={qr} alt={`Rotating admission QR code ${display.code}`} className="w-40 h-40" />
          ) : (
            <div className="w-40 h-40 flex items-center justify-center text-[#221A12]">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            </div>
          )}
          <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#221A12] border border-[#F6C453]/50 rounded-full px-3 py-0.5 text-[11px] font-mono text-[#F6C453]">
            {display.code}
          </div>
        </div>

        <div className="flex-1 w-full">
          <p className="text-[11px] uppercase tracking-wider text-[#8A7A5C] mb-2">Rotating admission code</p>
          <div className="mb-3">
            <div className="flex justify-between text-xs text-[#C9B896] mb-1">
              <span>Next rotation</span>
              <span className="font-mono">{remaining}s</span>
            </div>
            <Progress value={(remaining / 30) * 100} className="h-1.5 bg-[#221A12]" />
          </div>
          <div className="rounded-lg border border-[#3A2E1E] bg-[#221A12] p-3 text-xs text-[#A89878] space-y-1.5">
            <p className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#F6C453]" aria-hidden />
              Offline validity: {Math.floor(offlineLeft / 60)}m {offlineLeft % 60}s — a cached pass proves admission for minutes, not months (view 13)
            </p>
            <p className="flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5 text-[#F6C453]" aria-hidden />
              Fully readable with no network — the core offline promise
            </p>
            <p className="flex items-center gap-1.5">
              <Ticket className="h-3.5 w-3.5 text-[#F6C453]" aria-hidden />
              {display.holder_label} · {display.tier_id.replace(/^tier_/, "").replace(/_/g, " ")}
            </p>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="border-[#3A2E1E] text-[#C9B896] hover:bg-[#F6C453]/10"
              onClick={() => void refresh()}
            >
              <RefreshCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Refresh code
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-[#3A2E1E] text-[#6E6148] cursor-not-allowed"
              disabled
              title="Wallet add ships with native apps (P2, Rule R4)"
            >
              <ArrowUpRight className="h-3.5 w-3.5 mr-1.5" aria-hidden /> Add to wallet
            </Button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function PassesView({ refreshKey }: { refreshKey: number }) {
  const [orders, setOrders] = useState<OrderView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await engineFetch<{ orders: OrderView[] }>("/api/orders");
        if (!cancelled) setOrders(data.orders);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load passes");
          setOrders([]);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [refreshKey]);

  if (orders === null) {
    return (
      <div className="rounded-2xl border border-[#3A2E1E] bg-[#2A2117] p-10 flex items-center justify-center text-[#8A7A5C]">
        <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading your passes…
      </div>
    );
  }

  const paid = orders.filter((o) => o.state === "PAID_ISSUED");
  const other = orders.filter((o) => o.state !== "PAID_ISSUED" && o.state !== "EXPIRED");

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {error && (
        <Card className="border-[#E8505A]/40 bg-[#2A2117]">
          <CardContent className="p-4 text-sm text-[#F0A8AC]">{error}</CardContent>
        </Card>
      )}

      {paid.length === 0 && !error && (
        <div className="text-center rounded-2xl border border-dashed border-[#3A2E1E] p-12">
          <QrIcon className="h-10 w-10 text-[#6E6148] mx-auto mb-3" aria-hidden />
          <p className="text-[#C9B896] font-outfit text-lg">No passes yet</p>
          <p className="text-sm text-[#8A7A5C] mt-1">
            Buy a ticket from Discover — your rotating pass appears here instantly after the ledger commits.
          </p>
        </div>
      )}

      {paid.map((order) => (
        <div key={order.order_id} className="space-y-3">
          {order.passes.map((p) => (
            <PassCardLoader key={p.right_id} rightId={p.right_id} event={order.event} />
          ))}
          <div className="flex justify-between items-center text-xs text-[#6E6148] font-mono px-1">
            <span>{order.order_id} · {order.correlation_id}</span>
            <span>{fmtMinor(order.total_minor, order.event.currency)} all-in · {order.updated_at.slice(0, 10)}</span>
          </div>
        </div>
      ))}

      {other.length > 0 && (
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#8A7A5C] mb-2">Other orders</p>
          <div className="space-y-2">
            {other.map((o) => (
              <div key={o.order_id} className="rounded-xl border border-[#3A2E1E] bg-[#2A2117] px-4 py-3 flex items-center justify-between text-sm">
                <span className="text-[#C9B896]">{o.event.title}</span>
                <Badge variant="outline" className="border-[#C9A96A]/50 text-[#C9A96A] font-mono">{o.state}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PassCardLoader({ rightId, event }: { rightId: string; event: OrderView["event"] }) {
  const [pass, setPass] = useState<DisplayPass | null>(null);
  useEffect(() => {
    let cancelled = false;
    engineFetch<DisplayPass>(`/api/passes/${rightId}/display`)
      .then((d) => { if (!cancelled) setPass(d); })
      .catch(() => { if (!cancelled) setPass(null); });
    return () => { cancelled = true; };
  }, [rightId]);

  if (!pass) {
    return (
      <div className="rounded-2xl border border-[#3A2E1E] bg-[#2A2117] p-8 text-center text-[#8A7A5C]">
        <Loader2 className="h-4 w-4 animate-spin inline mr-2" aria-hidden /> Loading pass…
      </div>
    );
  }
  return <PassCard pass={pass} event={event} />;
}
