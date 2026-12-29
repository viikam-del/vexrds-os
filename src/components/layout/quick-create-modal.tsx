"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createLeadAction } from "@/modules/crm/actions";
import { createServiceTicketAction } from "@/modules/service/actions";
import { createTaskAction } from "@/modules/tasks/actions";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormChipGroup,
  FormField,
  FormFooter,
  FormSection,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  getRelativeDatePreset,
  PRINT_INTEREST_CHIPS,
  TASK_PRESET_CHIPS,
  TICKET_SYMPTOM_CHIPS,
} from "@/lib/form-presets";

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
  prefetch = false,
}: {
  mode: QuickCreateMode;
  currentEmployeeId: string;
  onClose: () => void;
  prefetch?: boolean;
}) {
  const [options, setOptions] = React.useState<QuickCreateOptions | null>(null);
  const [optsError, setOptsError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if ((!mode && !prefetch) || options) return;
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
  }, [mode, prefetch, options]);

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
  const [contactPerson, setContactPerson] = React.useState("");
  const [city, setCity] = React.useState("");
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
        contactPerson,
        city,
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
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={optsError} tone="warning" />
        <FormAlert message={error} tone="error" />

        {mode === "ticket" ? (
          <FormSection title="1. Customer & Machine">
            <FormField label="Customer" required>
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
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Service Category">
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
              </FormField>
              <FormField label="Machine / Serial Snapshot">
                <Input
                  value={businessOrSerial}
                  onChange={(e) => setBusinessOrSerial(e.target.value)}
                  placeholder="e.g., DTF-600 · SN-8842"
                />
              </FormField>
            </div>
          </FormSection>
        ) : null}

        <FormSection
          title={
            mode === "task"
              ? "Task Details"
              : mode === "lead"
                ? "Enquiry Basics"
                : "2. Fault & Priority"
          }
        >
          {mode === "ticket" ? (
            <>
              <FormChipGroup
                label="Quick Fault / Scope Tags"
                items={TICKET_SYMPTOM_CHIPS.slice(0, 6)}
                onSelect={(val) =>
                  setTitleOrName((prev) =>
                    prev.trim() ? `${prev.trim()} · ${val}` : val
                  )
                }
              />
              <FormField label="Problem Description" required>
                <Textarea
                  required
                  rows={2}
                  value={titleOrName}
                  onChange={(e) => setTitleOrName(e.target.value)}
                  placeholder="Describe printhead symptoms, error code, or site scope..."
                />
              </FormField>
            </>
          ) : (
            <>
              {mode === "task" ? (
                <FormChipGroup
                  label="Common Actions"
                  items={TASK_PRESET_CHIPS}
                  selectedValue={titleOrName}
                  onSelect={setTitleOrName}
                />
              ) : null}
              <FormField
                label={mode === "task" ? "Task Title" : "Lead Name / Enquiry"}
                required
              >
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
              </FormField>
            </>
          )}

          {mode === "lead" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Business / Print Shop">
                <Input
                  value={businessOrSerial}
                  onChange={(e) => setBusinessOrSerial(e.target.value)}
                  placeholder="e.g., Apex Digital Prints"
                />
              </FormField>
              <FormField label="Contact Person">
                <Input
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Decision maker name"
                />
              </FormField>
              <FormField label="Phone">
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98..."
                />
              </FormField>
              <FormField label="City">
                <Input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g., Surat / Mumbai"
                />
              </FormField>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            {mode === "lead" ? (
              <FormField label="Enquiry Source">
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
              </FormField>
            ) : null}

            {mode === "task" ? (
              <>
                <FormField label="Related Customer">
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
                </FormField>
                <FormField label="Due Date">
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </FormField>
              </>
            ) : null}

            {mode !== "ticket" ? (
              <FormField label="Owner">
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
              </FormField>
            ) : null}

            <FormField label="Priority">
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
            </FormField>
          </div>

          {mode === "task" ? (
            <FormChipGroup
              label="Quick Due Date"
              items={[
                { label: "Today", value: getRelativeDatePreset(0).date },
                { label: "Tomorrow", value: getRelativeDatePreset(1).date },
                { label: "+3 Days", value: getRelativeDatePreset(3).date },
                { label: "+1 Week", value: getRelativeDatePreset(7).date },
              ]}
              selectedValue={dueDate}
              onSelect={setDueDate}
            />
          ) : null}

          {mode === "lead" ? (
            <>
              <FormChipGroup
                label="Quick Product Presets"
                items={PRINT_INTEREST_CHIPS}
                selectedValue={notes}
                onSelect={setNotes}
              />
              <FormField label="Product / Machine Interest">
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., DTF 60cm + Shaker / UV Flatbed"
                />
              </FormField>
            </>
          ) : null}

          {mode === "task" ? (
            <FormField label="Notes">
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional instructions or machine context..."
              />
            </FormField>
          ) : null}
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          submitLabel={
            mode === "task"
              ? "Create Task"
              : mode === "lead"
                ? "Save Lead"
                : "Create Ticket"
          }
          leftSlot={
            <Link
              href={meta.fullHref}
              onClick={onClose}
              className="inline-flex min-h-10 items-center text-xs font-medium text-brand-accent hover:underline sm:min-h-8"
            >
              Open Full Form →
            </Link>
          }
        />
      </form>
    </Dialog>
  );
}
