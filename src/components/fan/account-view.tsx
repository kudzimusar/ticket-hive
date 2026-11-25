"use client";

/**
 * R4 AccountView — real Sign In / Create Account (facts E13/E17/E18).
 *
 * Backed by the engine's session endpoints (accounts.ts): POST
 * /api/auth/register | /api/auth/login issue {user, token, expires_at}; the
 * token lands in localStorage via setFanSession and every fan surface then
 * speaks as that fan (fanFetch). Engine refusals render honestly — login
 * failures are ONE generic message engine-side (no user enumeration), and the
 * form layer adds the client-side battery (valid email, ≥8-char password on
 * register, name required).
 */
import { useEffect, useState } from "react";
import { AlertCircle, Loader2, LogIn, ShieldCheck, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EngineError } from "@/lib/engine";
import { fanFetch, getFanSession, setFanSession, type FanSession } from "@/lib/fan-auth";
import type { ViewProps } from "@/lib/views";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/i;

export function AccountView({ navigate }: ViewProps) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // already signed in → straight to the account surface
  useEffect(() => {
    if (getFanSession()) navigate("myaccount");
  }, [navigate]);

  const submit = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    if (mode === "register") {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (!name.trim()) {
        setError("Enter your name.");
        return;
      }
    }
    setBusy(true);
    try {
      const session = await fanFetch<FanSession>(
        mode === "register" ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          body:
            mode === "register"
              ? { email: cleanEmail, password, name: name.trim() }
              : { email: cleanEmail, password },
        },
      );
      setFanSession(session);
      navigate("myaccount");
    } catch (e) {
      // engine messages are already fan-honest (generic for login failures)
      setError(e instanceof EngineError ? e.message : e instanceof Error ? e.message : "Sign-in failed — try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-6 py-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-th-ink">
          {mode === "signin" ? "Sign in" : "Create your account"}
        </h1>
        <p className="mt-1 text-sm text-th-muted">
          {mode === "signin"
            ? "Your tickets, alerts and favorites in one place."
            : "One account for buying, transferring and selling."}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-th-danger/50 bg-th-danger/10 px-4 py-3 text-sm text-th-danger-soft flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <form
        className="rounded-xl border border-th-line bg-th-surface p-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit();
        }}
      >
        {mode === "register" && (
          <div>
            <label htmlFor="acc-name" className="text-xs font-semibold text-th-soft">
              Your name
            </label>
            <Input
              id="acc-name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 bg-th-bg border-th-line text-th-ink h-11"
              placeholder="Tariro Moyo"
            />
          </div>
        )}
        <div>
          <label htmlFor="acc-email" className="text-xs font-semibold text-th-soft">
            Email
          </label>
          <Input
            id="acc-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 bg-th-bg border-th-line text-th-ink h-11"
            placeholder="you@example.com"
          />
        </div>
        <div>
          <label htmlFor="acc-password" className="text-xs font-semibold text-th-soft">
            Password
          </label>
          <Input
            id="acc-password"
            type="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5 bg-th-bg border-th-line text-th-ink h-11"
            placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
          />
        </div>
        <Button
          type="submit"
          disabled={busy}
          className="w-full h-11 bg-th-gold-fill text-th-on-gold hover:bg-th-gold-strong font-semibold"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden />
              {mode === "signin" ? "Signing in…" : "Creating your account…"}
            </>
          ) : mode === "signin" ? (
            <>
              <LogIn className="h-4 w-4 mr-2" aria-hidden /> Sign in
            </>
          ) : (
            <>
              <UserPlus className="h-4 w-4 mr-2" aria-hidden /> Create account
            </>
          )}
        </Button>
        <button
          type="button"
          onClick={() => {
            setMode(mode === "signin" ? "register" : "signin");
            setError(null);
          }}
          className="block w-full text-center text-xs font-semibold text-th-gold-text hover:underline"
        >
          {mode === "signin" ? "Create an account instead" : "I already have an account"}
        </button>
      </form>

      <p className="text-center text-[11px] text-th-faint flex items-center justify-center gap-1.5 px-4">
        <ShieldCheck className="h-3.5 w-3.5 text-th-gold shrink-0" aria-hidden />
        Passwords are hashed (argon2id) engine-side; your session token stays in this browser only.
      </p>

      <button
        onClick={() => navigate("home")}
        className="block w-full text-center text-xs font-semibold text-th-muted hover:text-th-ink"
      >
        Continue browsing without an account
      </button>
    </div>
  );
}
