"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Building2, Eye, EyeOff, Lock } from "lucide-react";
import { createBrowserSupabaseClient } from "@/core/db/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function LoginForm() {
  const searchParams = useSearchParams();
  const setupParam = searchParams.get("setup");
  const nextPath = searchParams.get("next") || "/";
  const safeNext =
    nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [statusLabel, setStatusLabel] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const loading = statusLabel !== null;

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
          <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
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
          <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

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
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-medium text-text-primary"
            >
              Password
            </label>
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
