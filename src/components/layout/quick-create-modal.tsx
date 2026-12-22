"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createLeadAction } from "@/modules/crm/actions";
import { createServiceTicketAction } from "@/modules/service/actions";
import { createTaskAction } from "@/modules/tasks/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

export type QuickCreateMode = "task" | "lead" | "ticket" | null;

interface QuickCreateOptions {
  employees: Array<{ id: string; full_name: string; designation: string }>;
  customers: Array<{ id: string; business_name: string; customer_code: string }>;
  leadSources: Array<{ code: string; label: string }>;
  serviceCategories: Array<{ code: string; label: string }>;
}

const MODE_META: Record<
  Exclude<QuickCreateMode, null>,
  { title: string; subtitle: string; fullHref: string }
> = {
  task: {
    title: "Quick Task",
    subtitle: "Create and assign a task without leaving your current view.",
    fullHref: "/tasks?new=1",
  },
  lead: {
    title: "Quick Lead",
    subtitle: "Capture an enquiry in seconds — enrich details anytime later.",
    fullHref: "/crm/leads?new=1",
  },
  ticket: {
    title: "Quick Service Ticket",
    subtitle: "Open a field service ticket ready for engineer allocation.",
    fullHref: "/service/tickets?new=1",
  },
};

export function QuickCreateModal({
  mode,
  currentEmployeeId,
  onClose,
}: {
  mode: QuickCreateMode;
  currentEmployeeId: string;
  onClose: () => void;
}) {
  const [options, setOptions] = React.useState<QuickCreateOptions | null>(null);
  const [optsError, setOptsError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!mode || options) return;
    let active = true;
    fetch("/api/quick-create-options")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: QuickCreateOptions | null) => {
        if (!active) return;
        if (data) {
          setOptions(data);
          setOptsError(null);
        } else {
          setOptsError("Could not load customers and team options.");
        }
      })
      .catch(() => {
        if (active) setOptsError("Network error loading quick-create options.");
      });
    return () => {
      active = false;
    };
  }, [mode, options]);

  if (!mode) return null;

  return (
    <QuickCreateFormDialog
      key={mode}
      mode={mode}
      currentEmployeeId={currentEmployeeId}
      options={options}
      loadingOpts={!options && !optsError}
      optsError={optsError}
      onClose={onClose}
    />
  );
}

function QuickCreateFormDialog({
  mode,
  currentEmployeeId,
  options,
  loadingOpts,
  optsError,
  onClose,
}: {
  mode: Exclude<QuickCreateMode, null>;
  currentEmployeeId: string;
  options: QuickCreateOptions | null;
  loadingOpts: boolean;
  optsError: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const meta = MODE_META[mode];

  const [titleOrName, setTitleOrName] = React.useState("");
  const [businessOrSerial, setBusinessOrSerial] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [customerId, setCustomerId] = React.useState("");
  const [assigneeId, setAssigneeId] = React.useState(currentEmployeeId);
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [categoryOrSource, setCategoryOrSource] = React.useState(
    mode === "lead" ? "manual" : "breakdown"
  );
  const [dueDate, setDueDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    if (mode === "task") {
      const res = await createTaskAction({
        title: titleOrName,
        description: notes,
        ownerId: assigneeId || currentEmployeeId,
        priority,
        status: "todo",
        entityType: customerId ? "customer" : "internal",
        entityId: customerId || null,
        customerId: customerId || null,
        dueAt: dueDate ? new Date(`${dueDate}T18:00:00`).toISOString() : null,
        supportingEmployeeIds: [],
      });
      setSaving(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Task created",
        description: titleOrName,
        href: `/tasks?task=${res.data.id}`,
      });
    } else if (mode === "lead") {
      const res = await createLeadAction({
        leadName: titleOrName,
        businessName: businessOrSerial,
        phone,
        sourceCode: categoryOrSource || "manual",
        priority,
        assignedTo: assigneeId || currentEmployeeId,
        productInterest: notes,
        supportingEmployeeIds: [],
      });
      setSaving(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Lead captured",
        description: titleOrName,
        href: `/crm/leads?lead=${res.data.id}`,
      });
    } else {
      const res = await createServiceTicketAction({
        customerId,
        machineSerialSnapshot: businessOrSerial,
        serviceCategoryCode: categoryOrSource || "breakdown",
        priority,
        problemDescription: titleOrName,
        internalNotes: notes,
        supportingEngineerIds: [],
      });
      setSaving(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: `Ticket ${res.data.ticketNumber} created`,
        href: `/service/tickets?ticket=${res.data.id}`,
      });
    }

    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={meta.title}
      description={meta.subtitle}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {optsError ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
            {optsError}
          </div>
        ) : null}
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}

        {mode === "ticket" ? (
          <div>
            <label className="mb-1 block text-xs font-medium">Customer *</label>
            <Select
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">
                {loadingOpts ? "Loading customers..." : "Select customer..."}
              </option>
              {(options?.customers ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        <div>
          <label className="mb-1 block text-xs font-medium">
            {mode === "task"
              ? "Task Title *"
              : mode === "lead"
                ? "Lead Name / Enquiry *"
                : "Problem Description *"}
          </label>
          {mode === "ticket" ? (
            <Textarea
              required
              rows={2}
              value={titleOrName}
              onChange={(e) => setTitleOrName(e.target.value)}
              placeholder="Describe the machine fault, error code, or request..."
            />
          ) : (
            <Input
              required
              value={titleOrName}
              onChange={(e) => setTitleOrName(e.target.value)}
              placeholder={
                mode === "task"
                  ? "e.g., Send DTF ink quote to ColorMax"
                  : "e.g., Apex Signage — 60cm DTF Enquiry"
              }
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {mode === "lead" ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Company Name
                </label>
                <Input
                  value={businessOrSerial}
                  onChange={(e) => setBusinessOrSerial(e.target.value)}
                  placeholder="Optional business name"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone</label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 ..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Source</label>
                <Select
                  value={categoryOrSource}
                  onChange={(e) => setCategoryOrSource(e.target.value)}
                >
                  {(options?.leadSources ?? [{ code: "manual", label: "Manual" }]).map(
                    (s) => (
                      <option key={s.code} value={s.code}>
                        {s.label}
                      </option>
                    )
                  )}
                </Select>
              </div>
            </>
          ) : null}

          {mode === "task" ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Related Customer
                </label>
                <Select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                >
                  <option value="">Internal / No Customer</option>
                  {(options?.customers ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.business_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Due Date</label>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </>
          ) : null}

          {mode === "ticket" ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Category
                </label>
                <Select
                  value={categoryOrSource}
                  onChange={(e) => setCategoryOrSource(e.target.value)}
                >
                  {(
                    options?.serviceCategories ?? [
                      { code: "breakdown", label: "Breakdown" },
                      { code: "installation", label: "Installation" },
                      { code: "maintenance", label: "Maintenance" },
                    ]
                  ).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Serial Number
                </label>
                <Input
                  value={businessOrSerial}
                  onChange={(e) => setBusinessOrSerial(e.target.value)}
                  placeholder="Optional serial snapshot"
                />
              </div>
            </>
          ) : null}

          {mode !== "ticket" ? (
            <div>
              <label className="mb-1 block text-xs font-medium">Owner</label>
              <Select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value={currentEmployeeId}>Assign to Me</option>
                {(options?.employees ?? [])
                  .filter((e) => e.id !== currentEmployeeId)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name}
                    </option>
                  ))}
              </Select>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium">Priority</label>
            <Select
              value={priority}
              onChange={(e) =>
                setPriority(e.target.value as "low" | "medium" | "high" | "urgent")
              }
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
        </div>

        {mode !== "ticket" ? (
          <div>
            <label className="mb-1 block text-xs font-medium">
              {mode === "lead" ? "Product / Machine Interest" : "Notes"}
            </label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === "lead"
                  ? "e.g., DTF 60cm + Shaker / UV Flatbed"
                  : "Optional instructions..."
              }
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Link
            href={meta.fullHref}
            onClick={onClose}
            className="text-xs font-medium text-brand-accent hover:underline"
          >
            Open Full Form →
          </Link>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
