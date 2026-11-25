"use client";

/**
 * R7 SellerDashboard (agent A6, facts E13/E14) — the seller's control room
 * over the EXISTING resale engine + A4's payout-readiness endpoints:
 *
 *  - the readiness stepper: ADD_BANK → DECLARE_TAX → REQUEST_VERIFICATION →
 *    CONFIRM_DEPOSITS → READY, every transition a REAL PUT/POST against
 *    /api/seller/profile (masked storage server-side, 3 strikes → lock with
 *    cooldown, the two-deposit sandbox statement shown honestly);
 *  - my listings: state/ask/cap/proceeds per listing (proceeds use the
 *    engine's exact bps math), delist riding the existing cancel endpoint;
 *  - the metrics strip: sold GMV, avg ask vs face and platform fees from
 *    GET /api/resale/metrics — the same numbers the landing quotes.
 *
 * Honest states everywhere: signed-out renders "Sign in to sell" (never a
 * fake dashboard), engine refusals render with their named error codes.
 */
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight, BadgeCheck, Banknote, Check, ChevronRight, Coins, FileText, HandCoins,
  Landmark, Loader2, Lock, PiggyBank, TrendingDown, TrendingUp, Wallet,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  EngineError, engineFetch, fmtMinor, type ResaleListing, type ResaleMetrics,
} from "@/lib/engine";
import { fanFetch, getFanSession } from "@/lib/fan-auth";
import type { NavigateFn } from "@/lib/views";

import {
  ErrorBanner, FeeCapNote, ListingStateChip, PayoutChip, READINESS_STEPS, goSignIn,
  policySummary, resaleFeeMinor, sellerProceedsMinor, useFanSignedIn, VERIFY_MAX_ATTEMPTS,
  type SellerChallenge, type SellerProfile, type SellerReadinessStep,
} from "./sell-kit";

const ICONS: Record<SellerReadinessStep, typeof Landmark> = {
  ADD_BANK: Landmark,
  DECLARE_TAX: FileText,
  REQUEST_VERIFICATION: Wallet,
  CONFIRM_DEPOSITS: Coins,
  WAIT_COOLDOWN: Lock,
  READY: BadgeCheck,
};

/** A step is DONE when the engine says the milestone behind it holds. */
function stepDone(profile: SellerProfile, id: SellerReadinessStep): boolean {
  switch (id) {
    case "ADD_BANK":
      return profile.readiness.bank_on_file;
    case "DECLARE_TAX":
      return profile.readiness.tax_declared;
    case "REQUEST_VERIFICATION":
      return (
        profile.readiness.payout_verified ||
        profile.deposit_verify_state === "PENDING" ||
        profile.deposit_verify_state === "FAILED_LOCKED"
      );
    case "CONFIRM_DEPOSITS":
      return profile.readiness.payout_verified;
    case "READY":
      return profile.readiness.payout_verified;
    default:
      return false;
  }
}

export function SellerDashboard({
  navigate,
  onViewPasses,
}: {
  navigate?: NavigateFn;
  /** "Open My passes" — the listing flow lives there (SellPassDialog). */
  onViewPasses?: () => void;
}) {
  const session = useFanSignedIn();
  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [metrics, setMetrics] = useState<ResaleMetrics | null>(null);
  const [mine, setMine] = useState<ResaleListing[] | null>(null);
  const [challenge, setChallenge] = useState<SellerChallenge | null>(null);
  const [pageError, setPageError] = useState<{ code: string; message: string } | null>(null);

  // the ADD_BANK form
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [displayName, setDisplayName] = useState("");
  // the DECLARE_TAX form
  const [taxRef, setTaxRef] = useState("");
  // the CONFIRM_DEPOSITS form
  const [amount1, setAmount1] = useState("");
  const [amount2, setAmount2] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<{ code: string; message: string } | null>(null);
  const [justSaved, setJustSaved] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!getFanSession()) return;
    try {
      const d = await fanFetch<{ profile: SellerProfile }>("/api/seller/profile");
      setProfile(d.profile);
      setDisplayName((prev) => prev || d.profile.display_name || "");
      setPageError(null);
    } catch (e) {
      if (e instanceof EngineError) setPageError({ code: e.code, message: e.message });
    }
  }, []);

  useEffect(() => {
    void engineFetch<ResaleMetrics>("/api/resale/metrics")
      .then(setMetrics)
      .catch(() => setMetrics(null));
  }, []);

  // mount loads ride .then callbacks with cancellation (the lint-clean
  // data-load posture; refresh() itself serves the mutation handlers)
  useEffect(() => {
    if (!getFanSession()) return;
    let cancelled = false;
    fanFetch<{ profile: SellerProfile }>("/api/seller/profile")
      .then((d) => {
        if (cancelled) return;
        setProfile(d.profile);
        setDisplayName((prev) => prev || d.profile.display_name || "");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof EngineError) setPageError({ code: e.code, message: e.message });
      });
    fanFetch<{ listings: ResaleListing[] }>("/api/resale/my-listings")
      .then((d) => {
        if (!cancelled) setMine(d.listings);
      })
      .catch(() => {
        if (!cancelled) setMine([]);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setFormError(null);
    setJustSaved(null);
    try {
      await fn();
      setJustSaved(label);
    } catch (e) {
      if (e instanceof EngineError) setFormError({ code: e.code, message: e.message });
      else setFormError({ code: "REQUEST_FAILED", message: e instanceof Error ? e.message : "request failed" });
      // a refusal may still have moved server state (e.g. a wrong deposit
      // pair burns an attempt) — re-read the profile so the stepper and the
      // attempts counter stay honest
      void refresh();
    } finally {
      setBusy(false);
    }
  };

  const putProfile = (label: string, body: Record<string, unknown>) =>
    run(label, async () => {
      const d = await fanFetch<{ profile: SellerProfile }>("/api/seller/profile", { method: "PUT", body });
      setProfile(d.profile);
    });

  const requestVerification = () =>
    run("deposits", async () => {
      const d = await fanFetch<{ profile: SellerProfile; challenge: SellerChallenge }>(
        "/api/seller/profile/request-verification",
        { method: "POST", body: {} },
      );
      setProfile(d.profile);
      setChallenge(d.challenge);
    });

  const confirmDeposits = () =>
    run("verified", async () => {
      const a1 = Math.round(parseFloat(amount1 || "x") * 100);
      const a2 = Math.round(parseFloat(amount2 || "x") * 100);
      const d = await fanFetch<{ profile: SellerProfile }>("/api/seller/profile/confirm-verification", {
        method: "POST",
        body: { amount1: a1, amount2: a2 },
      });
      setProfile(d.profile);
      setChallenge(null);
    });

  const delist = (listingId: string) =>
    run("delisted", async () => {
      await fanFetch(`/api/resale/listings/${listingId}/cancel`, {
        method: "POST",
        body: { reason: "seller delisted from the seller dashboard" },
      });
      try {
        const d = await fanFetch<{ listings: ResaleListing[] }>("/api/resale/my-listings");
        setMine(d.listings);
      } catch {
        setMine([]);
      }
    });

  /* ---------------- render ---------------- */

  if (!session) {
    return (
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-6 sm:p-8 text-center space-y-3">
          <Landmark className="h-10 w-10 mx-auto text-th-gold" aria-hidden />
          <h3 className="font-outfit text-lg font-semibold text-th-ink">Sign in to sell</h3>
          <p className="text-sm text-th-muted max-w-md mx-auto">
            Your seller dashboard — payout readiness, your listings and your proceeds — lives behind your fan
            account. Sign in and everything on this page becomes yours.
          </p>
          <Button
            className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
            onClick={() => goSignIn(navigate)}
          >
            Sign in to sell <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
          </Button>
        </CardContent>
      </Card>
    );
  }

  const policy = metrics ? policySummary(metrics.policy) : null;
  const activeStep: SellerReadinessStep = profile?.readiness.next_step ?? "ADD_BANK";
  const lockedUntil = profile?.verify_locked_until ? new Date(profile.verify_locked_until) : null;
  const locked = !!lockedUntil && lockedUntil.getTime() > Date.now();
  const attemptsLeft = profile ? VERIFY_MAX_ATTEMPTS - profile.verify_attempts : VERIFY_MAX_ATTEMPTS;

  const stepBody = (id: SellerReadinessStep) => {
    if (!profile || busy) return null;
    const isWaiting = locked && (id === "CONFIRM_DEPOSITS" || id === "REQUEST_VERIFICATION");
    if (isWaiting) {
      return (
        <div className="rounded-xl border border-th-warn/40 bg-th-warn/10 p-4 space-y-1.5">
          <p className="text-sm font-semibold text-th-warn-soft flex items-center gap-1.5">
            <Lock className="h-4 w-4" aria-hidden /> Verification locked — too many wrong deposit pairs
          </p>
          <p className="text-xs text-th-muted">
            Three strikes locks the challenge and resets payout setup (the cooldown ends{" "}
            {lockedUntil ? lockedUntil.toLocaleString("en-GB") : "after 24h"}). Bank details and tax declaration stay on
            file — re-request verification once the cooldown clears and a fresh pair of deposits is sent.
          </p>
        </div>
      );
    }
    switch (id) {
      case "ADD_BANK":
        return (
          <form
            className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void putProfile("bank", { bank_name: bankName, account_number: accountNumber, display_name: displayName });
            }}
          >
            <div>
              <label htmlFor="seller-bank" className="text-[11px] uppercase tracking-wider text-th-faint">Bank name</label>
              <Input
                id="seller-bank"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. CBZ Bank"
                className="mt-1.5 h-11 bg-th-deep border-th-line text-th-ink"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="seller-account" className="text-[11px] uppercase tracking-wider text-th-faint">
                Account number (6–34 letters/digits)
              </label>
              <Input
                id="seller-account"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="e.g. 0112345678901"
                inputMode="numeric"
                className="mt-1.5 h-11 bg-th-deep border-th-line text-th-ink font-mono"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="seller-name" className="text-[11px] uppercase tracking-wider text-th-faint">
                Seller display name (shown to buyers — optional)
              </label>
              <Input
                id="seller-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="How buyers see you on listings"
                className="mt-1.5 h-11 bg-th-deep border-th-line text-th-ink"
                autoComplete="off"
              />
            </div>
            <p className="text-[11px] text-th-faint">
              Stored masked — only the bank name and the last four characters of the account survive on the server.
              Changing bank details restarts payout verification (a new account must prove itself again).
            </p>
            <Button
              type="submit"
              disabled={busy || !bankName.trim() || !accountNumber.trim()}
              className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Landmark className="h-4 w-4 mr-1.5" aria-hidden />}
              Save bank details
            </Button>
          </form>
        );
      case "DECLARE_TAX":
        return (
          <form
            className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void putProfile("tax", { tax_reference: taxRef });
            }}
          >
            <div>
              <label htmlFor="seller-tax" className="text-[11px] uppercase tracking-wider text-th-faint">
                Tax reference (4–32 characters)
              </label>
              <Input
                id="seller-tax"
                value={taxRef}
                onChange={(e) => setTaxRef(e.target.value)}
                placeholder="Your tax number with the revenue authority"
                className="mt-1.5 h-11 bg-th-deep border-th-line text-th-ink font-mono"
                autoComplete="off"
              />
            </div>
            <p className="text-[11px] text-th-faint">
              Supplying the reference IS the declaration — status moves to DECLARED and the reference is stored masked
              (last four characters). Seller payouts are tax-reportable, so proceeds release only to a declared seller.
            </p>
            <Button
              type="submit"
              disabled={busy || taxRef.trim().length < 4}
              className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileText className="h-4 w-4 mr-1.5" aria-hidden />}
              Declare tax status
            </Button>
          </form>
        );
      case "REQUEST_VERIFICATION":
        return (
          <div className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3">
            <p className="text-sm text-th-soft">
              We send two small deposits to{" "}
              <strong className="text-th-ink font-mono">
                {profile.bank_name} · {profile.account_masked}
              </strong>{" "}
              — confirm both amounts to prove the account is yours.
            </p>
            <Button
              disabled={busy}
              onClick={() => void requestVerification()}
              className="h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Coins className="h-4 w-4 mr-1.5" aria-hidden />}
              Send the two deposits
            </Button>
            <p className="text-[11px] text-th-faint">
              {VERIFY_MAX_ATTEMPTS} confirm attempts before a 24-hour cooldown lock. Already requested? The next step
              confirms the amounts.
            </p>
          </div>
        );
      case "CONFIRM_DEPOSITS": {
        const showStatement = challenge !== null;
        return (
          <div className="rounded-xl border border-th-line bg-th-bg p-4 space-y-3">
            {showStatement && challenge ? (
              <div className="rounded-lg border border-dashed border-th-gold-fill/60 bg-th-sunken px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wider text-th-eyebrow mb-1">
                  Sandbox bank statement — {profile.bank_name} · {profile.account_masked}
                </p>
                <p className="text-xs text-th-soft">
                  Two deposits received:{" "}
                  <strong className="text-th-ink font-mono">
                    {fmtMinor(challenge.sandbox_statement.deposit1_minor, "USD")}
                  </strong>{" "}
                  and{" "}
                  <strong className="text-th-ink font-mono">
                    {fmtMinor(challenge.sandbox_statement.deposit2_minor, "USD")}
                  </strong>
                </p>
                <p className="mt-1 text-[11px] text-th-faint">
                  Production reads these off your real bank statement — the amounts are never shown by the API there.
                </p>
              </div>
            ) : (
              <p className="text-xs text-th-muted">
                Two deposits were sent to your account. Enter the exact amounts as they appear on your bank statement
                (order matters — first deposit, then second).
              </p>
            )}
            <form
              className="grid grid-cols-2 gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) void confirmDeposits();
              }}
            >
              <div>
                <label htmlFor="dep-1" className="text-[11px] uppercase tracking-wider text-th-faint">Deposit 1</label>
                <Input
                  id="dep-1"
                  value={amount1}
                  onChange={(e) => setAmount1(e.target.value)}
                  inputMode="decimal"
                  placeholder="0.00"
                  className="mt-1.5 h-11 bg-th-deep border-th-line text-th-ink font-mono"
                />
              </div>
              <div>
                <label htmlFor="dep-2" className="text-[11px] uppercase tracking-wider text-th-faint">Deposit 2</label>
                <Input
                  id="dep-2"
                  value={amount2}
                  onChange={(e) => setAmount2(e.target.value)}
                  inputMode="decimal"
                  placeholder="0.00"
                  className="mt-1.5 h-11 bg-th-deep border-th-line text-th-ink font-mono"
                />
              </div>
              <div className="col-span-2 flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  disabled={busy || !amount1 || !amount2}
                  className="h-11 bg-th-ok-fill text-th-on-gold hover:bg-th-ok/90 font-semibold"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <BadgeCheck className="h-4 w-4 mr-1.5" aria-hidden />}
                  Confirm both amounts
                </Button>
                <span className="text-[11px] text-th-faint font-mono">
                  {attemptsLeft} of {VERIFY_MAX_ATTEMPTS} attempts left
                  {profile.verify_attempts > 0 ? ` · ${profile.verify_attempts} wrong` : ""}
                </span>
              </div>
            </form>
            {!showStatement && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void requestVerification()}
                className="h-11 border-th-line text-th-soft hover:bg-th-surface"
              >
                Statement unavailable? Send fresh deposits
              </Button>
            )}
          </div>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      {pageError && <ErrorBanner error={pageError} />}
      {formError && <ErrorBanner error={formError} />}
      {justSaved === "bank" && (
        <p className="text-xs text-th-ok-soft">Bank details saved — masked copy kept, verification starts fresh.</p>
      )}
      {justSaved === "tax" && <p className="text-xs text-th-ok-soft">Tax status declared — reference stored masked.</p>}
      {justSaved === "delisted" && <p className="text-xs text-th-ok-soft">Listing removed — your pass re-admits at the gate.</p>}

      {/* ---------------- the readiness stepper ---------------- */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-outfit text-lg font-semibold text-th-ink">Payout readiness</h3>
              <p className="text-xs text-th-muted mt-0.5">
                Get paid where it counts: verify once, then every sale&apos;s proceeds release to your bank.
              </p>
            </div>
            {profile && <PayoutChip status={profile.payout_status} />}
          </div>

          {profile ? (
            <>
              <Progress
                value={(READINESS_STEPS.filter((s) => stepDone(profile, s.id)).length / READINESS_STEPS.length) * 100}
                className="h-1.5 bg-th-deep"
                aria-label="Payout readiness progress"
              />
              <ol className="space-y-1">
                {READINESS_STEPS.map((step, i) => {
                  const done = stepDone(profile, step.id);
                  const active = !done && step.id === activeStep;
                  const Icon = ICONS[step.id];
                  return (
                    <li key={step.id} className="relative">
                      <div
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${
                          active ? "border border-th-gold-fill/60 bg-th-gold-fill/5" : "border border-transparent"
                        } ${done ? "text-th-muted" : "text-th-ink"}`}
                      >
                        <span
                          aria-hidden
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-mono ${
                            done
                              ? "border-th-ok/50 bg-th-ok/10 text-th-ok"
                              : active
                                ? "border-th-gold-fill bg-th-gold-fill/10 text-th-gold"
                                : "border-th-line bg-th-sunken text-th-faint"
                          }`}
                        >
                          {done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
                        </span>
                        <Icon className={`h-4 w-4 shrink-0 ${done ? "text-th-ok" : active ? "text-th-gold" : "text-th-faint"}`} aria-hidden />
                        <span className={`text-sm flex-1 ${active ? "font-semibold text-th-ink" : done ? "text-th-soft" : "text-th-soft"}`}>
                          {step.label}
                          {active && <span className="sr-only"> (current step)</span>}
                        </span>
                        {active && !locked && (
                          <span className="hidden sm:inline text-[10px] uppercase tracking-[0.14em] font-mono text-th-eyebrow">Next step</span>
                        )}
                        {done && <span className="hidden sm:inline text-[10px] uppercase tracking-[0.14em] font-mono text-th-ok">Done</span>}
                      </div>
                      {active && stepBody(step.id)}
                      {!active && !done && step.id !== activeStep && (
                        <div className="flex items-center gap-1 pl-14 pr-3 py-1 text-[11px] text-th-ghost">
                          <ChevronRight className="h-3 w-3" aria-hidden /> unlocks after {READINESS_STEPS[i - 1]?.label ?? "the previous step"}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              {/* verified end-state */}
              {profile.readiness.payout_verified && (
                <div className="rounded-xl border border-th-ok/40 bg-th-ok/10 p-4 text-sm">
                  <p className="text-th-ok font-semibold flex items-center gap-1.5">
                    <BadgeCheck className="h-4 w-4" aria-hidden /> Payout account verified
                  </p>
                  <p className="mt-1 text-xs text-th-muted">
                    Proceeds from every resale land on your seller payable balance and release to{" "}
                    <span className="font-mono text-th-ink">
                      {profile.bank_name} · {profile.account_masked}
                    </span>{" "}
                    on the settlement run. No further action needed.
                  </p>
                </div>
              )}

              {/* on-file summary */}
              <div className="rounded-xl border border-th-line bg-th-sunken px-4 py-3 grid gap-2 text-xs sm:grid-cols-3">
                <p className="flex items-center gap-1.5 text-th-muted">
                  <Landmark className="h-3.5 w-3.5 text-th-gold" aria-hidden />
                  Bank: <span className="text-th-ink font-mono">{profile.bank_name ? `${profile.bank_name} · ${profile.account_masked}` : "not on file"}</span>
                </p>
                <p className="flex items-center gap-1.5 text-th-muted">
                  <FileText className="h-3.5 w-3.5 text-th-gold" aria-hidden />
                  Tax: <span className="text-th-ink font-mono">{profile.tax_status === "DECLARED" ? `DECLARED · ${profile.tax_reference_masked}` : "UNDECLARED"}</span>
                </p>
                <p className="flex items-center gap-1.5 text-th-muted">
                  <HandCoins className="h-3.5 w-3.5 text-th-gold" aria-hidden />
                  Display name: <span className="text-th-ink">{profile.display_name || "not set (buyer label used)"}</span>
                </p>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center py-8 text-th-faint">
              <Loader2 className="h-5 w-5 animate-spin mr-2" aria-hidden /> Loading your payout profile…
            </div>
          )}
        </CardContent>
      </Card>

      {/* ---------------- my listings ---------------- */}
      <Card className="border-th-line bg-th-surface">
        <CardContent className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-outfit text-lg font-semibold text-th-ink">My listings</h3>
            {policy && <FeeCapNote feePct={policy.feePct} capPct={policy.capPct} />}
          </div>
          {mine === null ? (
            <div className="flex items-center justify-center py-6 text-th-faint">
              <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> Loading your listings…
            </div>
          ) : mine.length === 0 ? (
            <div className="text-center rounded-xl border border-dashed border-th-line px-4 py-8">
              <p className="text-th-soft font-medium">No listings yet</p>
              <p className="mt-1 text-xs text-th-faint max-w-sm mx-auto">
                List a pass from My passes — capped at face, free to list{policy ? `, ${policy.feePct}% fee only when it sells` : ""}.
              </p>
              <Button
                variant="outline"
                className="mt-4 h-11 border-th-line text-th-soft hover:bg-th-gold-fill/10"
                onClick={() => {
                  if (onViewPasses) onViewPasses();
                  else if (navigate) navigate("passes");
                  else window.location.assign("/?view=passes");
                }}
              >
                Open My passes to list <ArrowRight className="h-4 w-4 ml-1.5" aria-hidden />
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-th-line hover:bg-transparent">
                  <TableHead className="text-th-faint">Pass</TableHead>
                  <TableHead className="text-th-faint">State</TableHead>
                  <TableHead className="text-right text-th-faint">Ask</TableHead>
                  <TableHead className="text-right text-th-faint">Cap</TableHead>
                  <TableHead className="text-right text-th-faint">Proceeds</TableHead>
                  <TableHead className="text-right text-th-faint sr-only">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mine.map((l) => {
                  const feeBps = metrics?.policy.resale_fee_bps ?? 500;
                  const proceeds = metrics ? sellerProceedsMinor(l.ask_minor, feeBps) : null;
                  return (
                    <TableRow key={l.listing_id} className="border-th-line">
                      <TableCell className="py-2.5">
                        <p className="text-sm text-th-ink leading-tight">{l.event.title}</p>
                        <p className="text-[11px] text-th-faint font-mono">
                          {l.tier.name} · {l.event.currency} · {l.listed_at.slice(0, 10)}
                        </p>
                      </TableCell>
                      <TableCell className="py-2.5"><ListingStateChip state={l.state} /></TableCell>
                      <TableCell className="py-2.5 text-right font-mono text-sm text-th-ink">
                        {fmtMinor(l.ask_minor, l.event.currency)}
                      </TableCell>
                      <TableCell className="py-2.5 text-right font-mono text-xs text-th-faint">
                        {fmtMinor(l.face_minor, l.event.currency)}
                      </TableCell>
                      <TableCell className="py-2.5 text-right font-mono text-sm text-th-ok-soft">
                        {proceeds === null ? "—" : fmtMinor(proceeds, l.event.currency)}
                        {proceeds !== null && metrics && (
                          <span className="block text-[10px] text-th-faint font-mono">
                            fee {fmtMinor(resaleFeeMinor(l.ask_minor, metrics.policy.resale_fee_bps), l.event.currency)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        {l.state === "LISTED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void delist(l.listing_id)}
                            className="border-th-line text-th-soft hover:bg-th-gold-fill/10 h-11 px-3"
                          >
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null} Delist
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          <p className="text-[11px] text-th-ghost font-mono">
            While LISTED your pass does not admit (fail-closed) · RESERVED holds a buyer for{" "}
            {policy ? policy.ttl : "8:00"} · proceeds credit on capture.
          </p>
        </CardContent>
      </Card>

      {/* ---------------- the metrics strip ---------------- */}
      {metrics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              icon: TrendingUp,
              label: "Sold on resale",
              value: `${metrics.sold_count}`,
              sub: `${metrics.listings.listed} live · ${metrics.listings.reserved} reserved`,
            },
            {
              icon: PiggyBank,
              label: "Sold GMV",
              value: fmtMinor(metrics.sold_gmv_minor, "USD"),
              sub: "marketplace-wide, all markets",
            },
            {
              icon: TrendingDown,
              label: "Avg ask vs face",
              value: `${(metrics.avg_ask_vs_face * 100).toFixed(0)}%`,
              sub: `cap ${Math.round(metrics.policy.cap_bps / 100)}% — never above`,
            },
            {
              icon: Banknote,
              label: "Platform fees",
              value: fmtMinor(metrics.platform_resale_fees_minor, "USD"),
              sub: `seller payables ${fmtMinor(metrics.seller_payables_minor, "USD")}-equiv.`,
            },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-th-line bg-th-surface p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-th-faint">
                <s.icon className="h-3.5 w-3.5 text-th-gold" aria-hidden /> {s.label}
              </p>
              <p className="mt-1 font-outfit text-xl font-bold text-th-ink tabular-nums">{s.value}</p>
              <p className="text-[11px] text-th-ghost font-mono mt-0.5">{s.sub}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
