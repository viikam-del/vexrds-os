"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[WorkspaceError]", error);
  }, [error]);

  return (
    <div className="mx-auto my-12 max-w-md rounded-xl border border-border-default bg-surface p-6 text-center shadow-xs">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h2 className="mt-3 text-base font-semibold text-text-primary">
        Unable to load this workspace view
      </h2>
      <p className="mt-1.5 text-xs text-text-secondary">
        {error.message || "A temporary data or network error occurred."}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" onClick={reset}>
          <RefreshCw className="h-3.5 w-3.5" />
          Try Again
        </Button>
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
