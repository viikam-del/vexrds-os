"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { Building2, Loader2 } from "lucide-react";
import { createBrowserSupabaseClient } from "@/core/db/client";

const OTP_TYPES: ReadonlySet<string> = new Set([
  "invite",
  "recovery",
  "magiclink",
  "email",
  "signup",
  "email_change",
]);

function safeRelativePath(raw: string | null, fallback = "/"): string {
  if (!raw) return fallback;
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}

function AuthCallbackRunner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = React.useState("Verifying invitation link...");

  React.useEffect(() => {
    let active = true;

    async function completeAuth() {
      const supabase = createBrowserSupabaseClient();

      const hashRaw = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(hashRaw);

      const errorParam =
        searchParams.get("error_description") ??
        hashParams.get("error_description") ??
        searchParams.get("error") ??
        hashParams.get("error");

      if (errorParam) {
        router.replace(`/login?error=${encodeURIComponent(errorParam)}`);
        return;
      }

      const code = searchParams.get("code");
      const tokenHash =
        searchParams.get("token_hash") ?? hashParams.get("token_hash");
      const authType =
        searchParams.get("type") ?? hashParams.get("type") ?? "";
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");

      const defaultTarget =
        authType === "invite" || authType === "recovery"
          ? "/auth/accept-invite"
          : "/";
      const nextTarget = safeRelativePath(
        searchParams.get("next"),
        defaultTarget
      );

      let authenticated = false;

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) authenticated = true;
      } else if (tokenHash && OTP_TYPES.has(authType)) {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: authType as EmailOtpType,
        });
        if (!error) authenticated = true;
      } else if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (!error) authenticated = true;
      } else {
        const { data } = await supabase.auth.getSession();
        if (data.session) authenticated = true;
      }

      if (!active) return;

      if (!authenticated) {
        router.replace("/login?error=auth_callback_failed");
        return;
      }

      setStatus("Redirecting to workspace...");
      const destination =
        authType === "invite" || authType === "recovery"
          ? "/auth/accept-invite"
          : nextTarget;
      window.location.replace(destination);
    }

    completeAuth().catch(() => {
      if (active) {
        router.replace("/login?error=auth_callback_failed");
      }
    });

    return () => {
      active = false;
    };
  }, [router, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-border-default bg-surface p-6 text-center shadow-xs">
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-brand-primary text-white">
          <Building2 className="h-5 w-5" />
        </div>
        <h1 className="text-base font-semibold text-text-primary">
          Company OS
        </h1>
        <p className="mt-2 inline-flex items-center gap-2 text-xs text-text-secondary">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-accent" />
          {status}
        </p>
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-text-muted">
          Verifying authentication link...
        </div>
      }
    >
      <AuthCallbackRunner />
    </React.Suspense>
  );
}
