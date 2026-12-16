import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function SharedReportNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-border-default bg-surface p-6 text-center shadow-xs">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h1 className="mt-3 text-base font-semibold text-text-primary">
          Report Link Expired or Unavailable
        </h1>
        <p className="mt-1.5 text-xs text-text-secondary">
          This customer service report link has expired or could not be found.
          Please contact your service coordinator for a fresh link.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex h-9 items-center rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle"
        >
          Staff Sign In
        </Link>
      </div>
    </div>
  );
}
