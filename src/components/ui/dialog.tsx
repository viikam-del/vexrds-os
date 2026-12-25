"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  hasUnsavedChanges?: boolean;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = "max-w-lg",
  hasUnsavedChanges = false,
}: DialogProps) {
  const attemptClose = React.useCallback(() => {
    if (
      hasUnsavedChanges &&
      typeof window !== "undefined" &&
      !window.confirm("Discard unsaved changes?")
    ) {
      return;
    }
    onClose();
  }, [hasUnsavedChanges, onClose]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") attemptClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, attemptClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={attemptClose} />
      <div
        className={cn(
          "relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border-default bg-surface pb-[env(safe-area-inset-bottom)] shadow-lg sm:rounded-xl sm:pb-0",
          maxWidthClass
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-default px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-text-primary">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-xs text-text-secondary">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={attemptClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-subtle hover:text-text-primary sm:h-8 sm:w-8 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
      </div>
    </div>
  );
}
