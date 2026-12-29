"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function FormSection({
  title,
  description,
  rightSlot,
  children,
}: {
  title: string;
  description?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-border-default bg-canvas/55 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-text-primary">
            {title}
          </h3>
          {description ? (
            <p className="mt-0.5 text-[11px] text-text-muted">{description}</p>
          ) : null}
        </div>
        {rightSlot}
      </div>
      {children}
    </section>
  );
}

export function FormField({
  label,
  required = false,
  hint,
  className = "",
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label className="mb-1 block text-xs font-medium text-text-secondary">
        {label}
        {required ? <span className="ml-0.5 text-red-600">*</span> : null}
      </label>
      {children}
      {hint ? (
        <p className="mt-1 text-[11px] text-text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function FormAlert({
  message,
  tone = "error",
}: {
  message: string | null | undefined;
  tone?: "error" | "warning";
}) {
  if (!message) return null;
  const styles =
    tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
      : "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300";

  return (
    <div
      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${styles}`}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function FormChipGroup({
  label,
  items,
  selectedValue,
  onSelect,
}: {
  label?: string;
  items: ReadonlyArray<{ label: string; value: string }>;
  selectedValue?: string;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      {label ? (
        <p className="text-[11px] font-medium text-text-muted">{label}</p>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const active = selectedValue === item.value;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onSelect(item.value)}
              className={`min-h-9 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer sm:min-h-7 ${
                active
                  ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-200"
                  : "border-border-default bg-surface text-text-secondary hover:bg-subtle hover:text-text-primary"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FormFooter({
  onCancel,
  submitLabel,
  savingLabel = "Saving...",
  saving = false,
  disabled = false,
  leftSlot,
}: {
  onCancel: () => void;
  submitLabel: string;
  savingLabel?: string;
  saving?: boolean;
  disabled?: boolean;
  leftSlot?: React.ReactNode;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-border-default bg-surface/95 px-4 pb-1 pt-3 backdrop-blur sm:-mx-5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="flex items-center">{leftSlot}</div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={saving}
          className="w-full sm:w-auto"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={saving || disabled}
          className="w-full sm:w-auto"
        >
          {saving ? savingLabel : submitLabel}
        </Button>
      </div>
    </div>
  );
}
