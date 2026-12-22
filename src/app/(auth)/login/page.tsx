"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
} from "lucide-react";
import { createBrowserSupabaseClient } from "@/core/db/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function LoginForm() {
  const searchParams = useSearchParams();
  const setupParam = searchParams.get("setup");
  const errorParam = searchParams.get("error");
  const modeParam = searchParams.get("mode");
  const nextPath = searchParams.get("next") || "/";
  const safeNext =
    nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";

  const [mode, setMode] = React.useState<"signin" | "setup">(
    modeParam === "setup" || Boolean(errorParam) ? "setup" : "signin"
  );
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [statusLabel, setStatusLabel] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(() => {
    if (!errorParam) return null;
    if (errorParam === "auth_callback_failed") {
      return "Your invite or setup link expired or was already scanned. Enter your work email below to send yourself a fresh password setup link, or ask your admin for a direct setup link.";
    }
    return errorParam;
  });
  const [setupSent, setSetupSent] = React.useState(false);
  const loading = statusLabel !== null;

  React.useEffect(() => {
    let active = true;

    async function handleHashRedirectTokens() {
      if (typeof window === "undefined") return;
      const hashRaw = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      if (!hashRaw) return;

      const hashParams = new URLSearchParams(hashRaw);
      const hashErr =
        hashParams.get("error_description") ?? hashParams.get("error");
      if (hashErr) {
        if (active) {
          setError(
            "This invite link has expired or was already used. Enter your work email below to receive a fresh setup link."
          );
          setMode("setup");
        }
        return;
      }

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      const authType = hashParams.get("type") ?? "";
      if (!accessToken || !refreshToken) return;

      const supabase = createBrowserSupabaseClient();
      const { error: sessionErr } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (!active) return;

      if (!sessionErr) {
        if (authType === "invite" || authType === "recovery") {
          window.location.replace("/auth/accept-invite");
        } else {
          window.location.replace(safeNext);
        }
      } else {
        setError(sessionErr.message);
      }
    }

    handleHashRedirectTokens().catch(() => {});
    return () => {
      active = false;
    };
  }, [safeNext]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusLabel("Verifying credentials...");
    try {
      const supabase = createBrowserSupabaseClient();
      const signInPromise = supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        window.setTimeout(
          () =>
            reject(
              new Error(
                "Sign-in timed out reaching Supabase. Check your network/DNS and try again."
              )
            ),
          15000
        )
      );

      const { data, error: signInError } = await Promise.race([
        signInPromise,
        timeoutPromise,
      ]);

      if (signInError || !data.session) {
        setError(signInError?.message ?? "Unable to establish a session.");
        setStatusLabel(null);
        return;
      }

      setStatusLabel("Opening workspace...");
      window.location.assign(safeNext);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in. Verify Supabase environment configuration."
      );
      setStatusLabel(null);
    }
  }

  async function handleRequestSetupLink(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSetupSent(false);
    setStatusLabel("Sending setup link...");
    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=/auth/accept-invite`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo }
      );
      if (resetErr) {
        setError(resetErr.message);
        setStatusLabel(null);
        return;
      }
      setSetupSent(true);
      setStatusLabel(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send password setup link."
      );
      setStatusLabel(null);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-border-default bg-surface p-6 shadow-xs">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-primary text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text-primary">
              Company OS
            </h1>
            <p className="text-xs text-text-secondary">
              Industrial printing &amp; field operations
            </p>
          </div>
        </div>

        {setupParam === "env_missing" ? (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Supabase not connected yet</p>
              <p className="mt-0.5">
                Configure <code className="font-mono">.env.local</code> with your
                Supabase URL and keys, then restart the server.
              </p>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {setupSent ? (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              If an invited or active account matches{" "}
              <strong className="font-semibold">{email.trim()}</strong>, check
              your inbox for a link to set your password.
            </span>
          </div>
        ) : null}

        {mode === "signin" ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-medium text-text-primary"
              >
                Work Email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="password"
                  className="text-xs font-medium text-text-primary"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSetupSent(false);
                    setMode("setup");
                  }}
                  className="text-xs font-medium text-brand-accent hover:underline cursor-pointer"
                >
                  First time / Set password?
                </button>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-text-muted hover:bg-subtle hover:text-text-primary cursor-pointer sm:right-1 sm:h-7 sm:w-7"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              <Lock className="h-3.5 w-3.5" />
              {statusLabel ?? "Sign In"}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleRequestSetupLink} className="space-y-4">
            <div className="rounded-md border border-border-default bg-subtle/60 p-3 text-xs text-text-secondary">
              Invited employees without a password yet can email themselves a
              one-click setup link here, or ask their admin to copy their setup
              link directly from <span className="font-medium text-text-primary">Employees</span>.
            </div>
            <div>
              <label
                htmlFor="setup-email"
                className="mb-1.5 block text-xs font-medium text-text-primary"
              >
                Invited Work Email
              </label>
              <Input
                id="setup-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              <Mail className="h-3.5 w-3.5" />
              {statusLabel ?? "Email Password Setup Link"}
            </Button>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("signin");
              }}
              className="flex w-full items-center justify-center gap-1.5 py-1 text-xs font-medium text-brand-accent hover:underline cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Back to password sign-in
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-xs text-text-muted">
          Access is invite-only. Contact your administrator if you need an
          employee account.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-text-muted">
          Loading sign-in
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}
