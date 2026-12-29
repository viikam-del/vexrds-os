"use client";

import * as React from "react";
import { Check, Download, FileSpreadsheet } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FormSection } from "@/components/ui/form-layout";
import {
  DEFAULT_MACHINE_REPORT_FIELDS,
  MACHINE_EXPORT_FORMATS,
  MACHINE_REPORT_FIELDS,
  MACHINE_REPORT_PRESETS,
  type MachineExportFormat,
  type MachineReportFieldGroup,
} from "@/modules/catalog/machine-report-fields";

const FIELD_GROUPS: MachineReportFieldGroup[] = [
  "Machine",
  "Customer & Site",
  "Installation Report",
  "Warranty & Service",
];

interface Props {
  open: boolean;
  onClose: () => void;
  recordCount: number;
  filters?: {
    q?: string;
    status?: string;
    customerId?: string;
    productId?: string;
    machineId?: string;
  };
  title?: string;
}

export function MachineExportDialog({
  open,
  onClose,
  recordCount,
  filters,
  title = "Export Machine Installation Reports",
}: Props) {
  const [format, setFormat] = React.useState<MachineExportFormat>("xlsx");
  const [selectedFields, setSelectedFields] = React.useState<string[]>(
    DEFAULT_MACHINE_REPORT_FIELDS
  );

  function toggleField(key: string) {
    setSelectedFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function buildDownloadUrl(): string {
    const params = new URLSearchParams();
    params.set("format", format);
    if (selectedFields.length > 0) {
      params.set("fields", selectedFields.join(","));
    }
    if (filters?.q?.trim()) params.set("q", filters.q.trim());
    if (filters?.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    if (filters?.customerId) params.set("customerId", filters.customerId);
    if (filters?.productId) params.set("productId", filters.productId);
    if (filters?.machineId) params.set("machineId", filters.machineId);
    return `/api/machines/export?${params.toString()}`;
  }

  function handleDownload() {
    if (selectedFields.length === 0) return;
    const url = buildDownloadUrl();
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={`Choose file format and pick the exact columns to include across ${recordCount} matching record${recordCount === 1 ? "" : "s"}.`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <FormSection title="1. Export Format">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {MACHINE_EXPORT_FORMATS.map((f) => {
              const active = format === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFormat(f.value)}
                  className={`flex min-h-10 items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-brand-accent bg-brand-accent/10 text-brand-accent"
                      : "border-border-default bg-surface text-text-secondary hover:bg-subtle hover:text-text-primary"
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>
        </FormSection>

        <FormSection
          title={`2. Select Fields (${selectedFields.length} of ${MACHINE_REPORT_FIELDS.length})`}
          rightSlot={
            <div className="flex flex-wrap gap-1.5">
              {MACHINE_REPORT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedFields(preset.fields)}
                  className="rounded-full border border-border-default bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text-secondary hover:bg-subtle hover:text-text-primary cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedFields([])}
                className="rounded-full border border-border-default bg-surface px-2.5 py-0.5 text-[11px] text-text-muted hover:bg-subtle cursor-pointer"
              >
                Clear
              </button>
            </div>
          }
        >
          <div className="max-h-[38vh] space-y-3 overflow-y-auto pr-1">
            {FIELD_GROUPS.map((group) => {
              const groupFields = MACHINE_REPORT_FIELDS.filter(
                (f) => f.group === group
              );
              return (
                <div key={group} className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    {group}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {groupFields.map((field) => {
                      const checked = selectedFields.includes(field.key);
                      return (
                        <button
                          key={field.key}
                          type="button"
                          onClick={() => toggleField(field.key)}
                          className={`flex min-h-9 items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                            checked
                              ? "border-brand-accent/60 bg-brand-accent/5 font-medium text-text-primary"
                              : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-brand-accent bg-brand-accent text-white"
                                : "border-border-strong bg-canvas"
                            }`}
                          >
                            {checked ? <Check className="h-3 w-3" /> : null}
                          </span>
                          <span className="truncate">{field.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </FormSection>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-3">
          <span className="text-xs text-text-muted">
            {selectedFields.length === 0
              ? "Select at least 1 field to export."
              : format === "pdf" && selectedFields.length > 7
                ? "PDF will format as detailed report cards for readability."
                : "Ready to download."}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selectedFields.length === 0}
              onClick={handleDownload}
            >
              <Download className="h-3.5 w-3.5" />
              Export {format.toUpperCase()}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
