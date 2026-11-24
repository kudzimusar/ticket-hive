"use client";

/**
 * Wallet dialog — floor row 30, the V6 memo §3 web-first landing
 * (2026-11-24): "server-generated 'Save to Google Wallet' + Safari `.pkpass`
 * links distribute without any store app — no native client required."
 *
 * The engine generates BOTH formats from live data on request:
 *   - Apple: a real .pkpass (signed package) downloaded through the
 *     same-origin engine proxy (`/api/engine/passes/:id/wallet/apple`).
 *   - Google: an ES256-signed save-to-wallet link fetched fresh per open
 *     (the JWT is time-scoped to the pass's offline validity).
 *
 * Honesty in the copy (view 13): the wallet pass is a SNAPSHOT of the
 * rotating credential — it expires with the 10-minute offline validity,
 * exactly like the cached web pass. Sandbox rehearsal: passes are signed
 * with rehearsal keys; live store saves activate with the founder's V6 GO
 * + the owner-side issuer accounts (decision memo 2026-11-24).
 */

import { useEffect, useState } from "react";
import { Apple as AppleMark, BadgeCheck, Loader2, QrCode, ShieldAlert, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { engineFetch, type DisplayPass } from "@/lib/engine";

function detectPlatform(): "apple" | "android" | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua))) return "apple";
  return "other";
}

export function WalletDialog({
  pass,
  eventTitle,
  open,
  onOpenChange,
}: {
  pass: DisplayPass;
  eventTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [googleUrl, setGoogleUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const platform = detectPlatform();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setGoogleUrl(null);
      setError(null);
      try {
        const data = await engineFetch<{ url: string }>(`/api/passes/${pass.right_id}/wallet/google`);
        if (!cancelled) setGoogleUrl(data.url);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Wallet link unavailable");
      }
    })();
    return () => { cancelled = true; };
  }, [open, pass.right_id]);

  const active = pass.status === "ACTIVE";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="th-photo sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-outfit text-th-ink">
            <Wallet className="h-4 w-4 text-th-gold" aria-hidden /> Add to wallet
          </DialogTitle>
          <DialogDescription className="text-th-muted">
            {eventTitle} — {pass.holder_label}
            {pass.seat_label ? ` · ${pass.seat_label}` : ""}
          </DialogDescription>
        </DialogHeader>

        {!active ? (
          <div className="rounded-xl border border-th-danger/40 bg-th-sunken p-4 text-sm text-th-danger-soft flex gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
            <span>
              This pass is <span className="font-mono">{pass.status}</span> — it is not a live credential, so no wallet
              pass is issued (fail-closed, the same rule as the gate).
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-th-muted leading-relaxed">
              The wallet pass carries today&apos;s rotating QR code — it expires with the 10-minute offline validity
              (minutes, not months). Open TicketHive for the live code anytime; the pass is your seat, event and
              admission snapshot in the phone&apos;s wallet.
            </p>

            <div className="grid gap-2.5">
              {platform !== "android" && (
                <Button
                  asChild
                  className="bg-th-ink text-th-bg hover:bg-th-deep font-semibold"
                >
                  <a href={`/api/engine/passes/${pass.right_id}/wallet/apple`} download>
                    <AppleMark className="h-4 w-4 mr-2" aria-hidden />
                    Add to Apple Wallet
                  </a>
                </Button>
              )}

              <Button
                disabled={!googleUrl}
                className="bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
                onClick={() => {
                  if (googleUrl) window.open(googleUrl, "_blank", "noopener,noreferrer");
                }}
              >
                {googleUrl ? (
                  <>
                    <BadgeCheck className="h-4 w-4 mr-2" aria-hidden />
                    Save to Google Wallet
                  </>
                ) : (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden />
                    Signing save link…
                  </>
                )}
              </Button>

              {platform === "android" && (
                <Button
                  asChild
                  variant="outline"
                  className="border-th-line text-th-soft hover:bg-th-gold-fill/10"
                >
                  <a href={`/api/engine/passes/${pass.right_id}/wallet/apple`} download>
                    <AppleMark className="h-4 w-4 mr-2" aria-hidden />
                    Add to Apple Wallet (.pkpass)
                  </a>
                </Button>
              )}
            </div>

            {error && (
              <p className="text-xs text-th-danger-soft flex items-start gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden /> {error}
              </p>
            )}

            <div className="rounded-lg border border-th-line bg-th-sunken p-3 text-[11px] text-th-faint leading-relaxed">
              <p className="flex items-center gap-1.5 mb-1">
                <QrCode className="h-3.5 w-3.5 text-th-gold" aria-hidden />
                <span className="uppercase tracking-wider">Sandbox rehearsal</span>
              </p>
              Passes are generated and signed by the engine with rehearsal keys — the package, signature and QR are
              real; live wallet saves activate with the founder&apos;s V6 GO and the production issuer accounts (decision
              memo 2026-11-24). A revoked or transferred pass is refused here exactly as it is at the gate.
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
