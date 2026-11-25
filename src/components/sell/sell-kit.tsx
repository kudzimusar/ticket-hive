"use client";

/**
 * R7 sell-surface shared kit (agent A6, facts E13/E14) — the small pieces
 * every seller surface reuses: the seller-profile engine shape (mirrors
 * engine-core commerce.ts — consumed, never redefined per-file), the
 * engine-exact fee math (the same half-up bps rule as pricing.bps so the
 * proceeds a fan SEES equal the proceeds the ledger PAYS), honest error
 * banners and listing-state chips.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AlertCircle, BadgeCheck, Clock, Tag } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { getFanSession } from "@/lib/fan-auth";
import type { ResaleListing, ResaleMetrics } from "@/lib/engine";
import type { NavigateFn } from "@/lib/views";

/* ---------------- the seller profile (A4's engine contract) ---------------- */

export type SellerReadinessStep =
  | "ADD_BANK"
  | "DECLARE_TAX"
  | "REQUEST_VERIFICATION"
  | "CONFIRM_DEPOSITS"
  | "WAIT_COOLDOWN"
  | "READY";

export interface SellerProfile {
  display_name: string;
  tax_status: "UNDECLARED" | "DECLARED";
  tax_reference_masked: string | null;
  payout_status: "NOT_STARTED" | "PENDING_VERIFY" | "VERIFIED";
  bank_name: string | null;
  account_masked: string | null;
  deposit_verify_state: "NONE" | "PENDING" | "VERIFIED" | "FAILED_LOCKED";
  verify_attempts: number;
  verify_locked_until: string | null;
  updated_at: string;
  readiness: {
    profile_created: true;
    bank_on_file: boolean;
    tax_declared: boolean;
    payout_verified: boolean;
    next_step: SellerReadinessStep;
  };
}

/** The two-deposit challenge response (request-verification) — the sandbox
 * statement stands in for the fan's real bank statement. */
export interface SellerChallenge {
  state: "PENDING";
  deposits_sent: 2;
  sent_at: string;
  attempts_allowed: number;
  attempts_used: number;
  sandbox_statement: { deposit1_minor: number; deposit2_minor: number };
}

/** The ordered readiness path the stepper renders (WAIT_COOLDOWN is a state
 * overlay on CONFIRM_DEPOSITS, not a milestone — excluded from the rail). */
export const READINESS_STEPS: { id: SellerReadinessStep; label: string }[] = [
  { id: "ADD_BANK", label: "Add your bank" },
  { id: "DECLARE_TAX", label: "Declare tax status" },
  { id: "REQUEST_VERIFICATION", label: "Request verification" },
  { id: "CONFIRM_DEPOSITS", label: "Confirm the two deposits" },
  { id: "READY", label: "Payouts ready" },
];

export const VERIFY_MAX_ATTEMPTS = 3;

/* The fan session is external browser state (localStorage) — read through
 * useSyncExternalStore, the sanctioned no-effect pattern: SSR renders the
 * signed-out posture, hydration re-resolves to the real session with a
 * synchronous re-render (no setState-in-effect cascades). */
const sessionSubscribe = () => () => {};
const sessionSnapshot = () => getFanSession() !== null;
const sessionServerSnapshot = () => false;

/** True when a real fan session is live in this tab. */
export function useFanSignedIn(): boolean {
  return useSyncExternalStore(sessionSubscribe, sessionSnapshot, sessionServerSnapshot);
}

/** Engine-exact resale fee (pricing.bps is half-up: floor((m·bps+5000)/10000))
 * — the dashboard must never show a cent the ledger disagrees with. */
export function resaleFeeMinor(askMinor: number, feeBps: number): number {
  return Math.floor((askMinor * feeBps + 5000) / 10000);
}

export function sellerProceedsMinor(askMinor: number, feeBps: number): number {
  return askMinor - resaleFeeMinor(askMinor, feeBps);
}

/** mm:ss for the reserve TTL (480s → "8:00"). */
export function fmtTtl(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** The policy line every sell surface quotes with the REAL engine numbers. */
export function policySummary(policy: ResaleMetrics["policy"] | null): {
  capPct: number;
  feePct: number;
  ttl: string;
  ttlSecs: number;
} {
  return {
    capPct: policy ? Math.round(policy.cap_bps / 100) : 100,
    feePct: policy ? Math.round(policy.resale_fee_bps / 100) : 5,
    ttl: policy ? fmtTtl(policy.reserve_ttl_secs) : "8:00",
    ttlSecs: policy ? policy.reserve_ttl_secs : 480,
  };
}

/* ---------------- shared small components ---------------- */

export function ErrorBanner({ error }: { error: { code: string; message: string } | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3 text-sm text-th-danger-soft">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>
        <span className="font-semibold">{error.code}</span> — {error.message}
      </span>
    </div>
  );
}

export function ListingStateChip({ state }: { state: ResaleListing["state"] }) {
  if (state === "LISTED") return <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">Listed</Badge>;
  if (state === "RESERVED") return <Badge className="border-th-warn/40 bg-th-warn/10 text-th-warn-soft">Reserved</Badge>;
  if (state === "SOLD") return <Badge className="border-th-gold-fill/50 bg-th-gold-fill/10 text-th-gold">Sold</Badge>;
  return <Badge className="border-th-line bg-th-sunken text-th-muted">Delisted</Badge>;
}

/** Payout status chip (NOT_STARTED / PENDING_VERIFY / VERIFIED). */
export function PayoutChip({ status }: { status: SellerProfile["payout_status"] }) {
  if (status === "VERIFIED") {
    return (
      <Badge className="border-th-ok/40 bg-th-ok/10 text-th-ok-soft">
        <BadgeCheck className="h-3 w-3" aria-hidden /> Payouts verified
      </Badge>
    );
  }
  if (status === "PENDING_VERIFY") {
    return (
      <Badge className="border-th-warn/40 bg-th-warn/10 text-th-warn-soft">
        <Clock className="h-3 w-3" aria-hidden /> Verifying
      </Badge>
    );
  }
  return <Badge className="border-th-line bg-th-sunken text-th-muted">Payouts not set up</Badge>;
}

/** The tiny fee/cap footnote quoted on listing rows. */
export function FeeCapNote({ feePct, capPct }: { feePct: number; capPct: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-th-faint font-mono">
      <Tag className="h-3 w-3 text-th-gold" aria-hidden /> fee {feePct}% of the ask · cap {capPct}% of face
    </span>
  );
}

/** Sign-in CTA — navigate() when the host view owns it, a plain deep link
 * (`/?view=account`) when it does not (the resale tab has no navigate prop). */
export function goSignIn(navigate: NavigateFn | undefined) {
  if (navigate) navigate("account");
  else if (typeof window !== "undefined") window.location.assign("/?view=account");
}
