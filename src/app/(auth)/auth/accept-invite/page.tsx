"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";
import { createBrowserSupabaseClient } from "@/core/db/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const OTP_TYPES: ReadonlySet<string> = new Set([
  "invite",
  "recovery",
  "magiclink",
  "email",
  "signup",
  "email_change",
]);

function AcceptInviteForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [checkingSession, setCheckingSession] = React.useState(true);
  const [hasSession, setHasSession] = React.useState(false);
  const [sessionEmail, setSessionEmail] = React.useState<string | null>(null);

  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  React.useEffect(() => {
    let active = true;

    async function establishInviteSession() {
      const supabase = createBrowserSupabaseClient();

      const hashRaw = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(hashRaw);

      const urlErr =
        searchParams.get("error_description") ??
        hashParams.get("error_description") ??
        searchParams.get("error") ??
        hashParams.get("error");

      if (urlErr) {
        if (active) {
          setError(
            "This invitation link is invalid or has expired. Request a new setup link from Sign In or ask your administrator."
          );
          setCheckingSession(false);
        }
        return;
      }

      const code = searchParams.get("code");
      const tokenHash =
        searchParams.get("token_hash") ?? hashParams.get("token_hash");
      const authType =
        searchParams.get("type") ?? hashParams.get("type") ?? "";
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");

      if (code) {
        await supabase.auth.exchangeCodeForSession(code);
      } else if (tokenHash && OTP_TYPES.has(authType)) {
        await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: authType as EmailOtpType,
        });
      } else if (accessToken && refreshToken) {
        await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
      }

      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      if (session?.user) {
        setHasSession(true);
        setSessionEmail(session.user.email ?? null);
      } else {
        setHasSession(false);
        setError(
          "Your invite session could not be verified or has expired. Ask your admin to copy a fresh setup link or use 'First-time / Forgot password' on the sign-in page."
        );
      }
      setCheckingSession(false);
    }

    establishInviteSession().catch(() => {
      if (active) {
        setHasSession(false);
        setError("Could not verify invitation session. Try requesting a fresh setup link.");
        setCheckingSession(false);
      }
    });

    return () => {
      active = false;
    };
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password,
      });

      if (updateErr) {
        setError(updateErr.message);
        return;
      }

      const activateRes = await fetch("/api/auth/activate", {
        method: "POST",
      });
      if (!activateRes.ok) {
        const data = await activateRes.json();
        setError(data.error ?? "Failed to activate employee profile.");
        return;
      }

      setDone(true);
      setTimeout(() => {
        router.replace("/");
        router.refresh();
      }, 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete setup.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-border-default bg-surface p-6 shadow-xs">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-accent text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text-primary">
              Activate Your Account
            </h1>
            <p className="text-xs text-text-secondary">
              {sessionEmail
                ? `Set a password for ${sessionEmail}`
                : "Set a password to join your Company OS workspace"}
            </p>
          </div>
        </div>

        {checkingSession ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-brand-accent" />
            <span>Verifying invitation session...</span>
          </div>
        ) : done ? (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Account activated! Entering workspace...</span>
          </div>
        ) : !hasSession ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <Link
              href="/login?mode=setup"
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-brand-primary px-4 text-sm font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-600"
            >
              Send New Password Setup Link
            </Link>
            <Link
              href="/login"
              className="block text-center text-xs font-medium text-brand-accent hover:underline"
            >
              Back to Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </div>
            ) : null}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-primary">
                New Password
              </label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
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

            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-primary">
                Confirm Password
              </label>
              <Input
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat password"
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Activating..." : "Set Password & Enter Workspace"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-text-muted">
          Loading account setup...
        </div>
      }
    >
      <AcceptInviteForm />
    </React.Suspense>
  );
}
