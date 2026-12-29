"use client";

import * as React from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import type { SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import {
  detectScheduleOverlaps,
  type ExistingEventSlot,
  type ExistingUnavailabilitySlot,
  type ScheduleConflict,
} from "@/modules/calendar/conflict-check";
import type { CalendarEventView } from "@/modules/calendar/service";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  checkConflictsAction,
  createCalendarEventAction,
  updateCalendarEventAction,
} from "@/modules/calendar/actions";
import { createApprovalRequestAction } from "@/modules/approvals/actions";
import { Button } from "@/components/ui/button";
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
import {
  addMinutesToTimeString,
  EVENT_DURATION_CHIPS,
} from "@/lib/form-presets";
import { formatTime } from "@/lib/utils";

interface EventModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (saved?: {
    title: string;
    startAt: string;
    categoryCode: string;
  }) => void;
  currentEmployeeId: string;
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  canOverrideConflict: boolean;
  defaultCustomerId?: string;
  defaultTitle?: string;
  defaultCategoryCode?: string;
  defaultLocation?: string;
  defaultOpportunityId?: string | null;
  defaultModuleSource?: "calendar" | "crm";
  existingEvent?: CalendarEventView | null;
  existingEvents?: ExistingEventSlot[];
  existingUnavailabilities?: ExistingUnavailabilitySlot[];
}

function toLocalDateInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalTimeInput(iso?: string, fallback = "10:00"): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventModal({
  open,
  onClose,
  onSaved,
  currentEmployeeId,
  categories,
  employees,
  customers,
  canOverrideConflict,
  defaultCustomerId = "",
  defaultTitle = "",
  defaultCategoryCode = "",
  defaultLocation = "",
  defaultOpportunityId = null,
  defaultModuleSource = "calendar",
  existingEvent = null,
  existingEvents = [],
  existingUnavailabilities = [],
}: EventModalProps) {
  const isEdit = Boolean(existingEvent);
  const defaultCategory =
    defaultCategoryCode ||
    categories.find((c) => c.is_default)?.code ||
    categories[0]?.code ||
    "sales_meeting";

  const [title, setTitle] = React.useState(
    existingEvent?.title ?? defaultTitle
  );
  const [categoryCode, setCategoryCode] = React.useState(
    existingEvent?.category_code ?? defaultCategory
  );
  const [customerId, setCustomerId] = React.useState(
    existingEvent?.customer_id ?? defaultCustomerId
  );
  const [locationText, setLocationText] = React.useState(
    existingEvent?.location_text ?? defaultLocation
  );
  const [dateStr, setDateStr] = React.useState(
    toLocalDateInput(existingEvent?.start_at)
  );
  const [startTime, setStartTime] = React.useState(
    toLocalTimeInput(existingEvent?.start_at, "10:00")
  );
  const [endTime, setEndTime] = React.useState(
    toLocalTimeInput(existingEvent?.end_at, "11:00")
  );
  const [primaryEmployeeId, setPrimaryEmployeeId] = React.useState(
    existingEvent?.primary_employee_id ?? currentEmployeeId
  );
  const [supportingIds, setSupportingIds] = React.useState<string[]>(
    existingEvent?.participants
      .filter((p) => p.role_type === "supporting")
      .map((p) => p.employee_id) ?? []
  );
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >(existingEvent?.priority ?? "medium");
  const [reminderMinutes, setReminderMinutes] = React.useState<number>(
    existingEvent?.reminder_minutes ?? 30
  );
  const [description, setDescription] = React.useState(
    existingEvent?.description ?? ""
  );
  const [overrideReason, setOverrideReason] = React.useState(
    existingEvent?.conflict_override_reason ?? ""
  );
  const [recurrenceRule, setRecurrenceRule] = React.useState<
    "none" | "weekly" | "monthly"
  >("none");
  const [recurrenceCount, setRecurrenceCount] = React.useState("4");
  const [overrideEscalationReason, setOverrideEscalationReason] =
    React.useState("");
  const [submittingOverrideReq, setSubmittingOverrideReq] =
    React.useState(false);
  const [overrideReqSent, setOverrideReqSent] = React.useState(false);

  const [remoteConflictState, setRemoteConflictState] = React.useState<{
    key: string;
    items: ScheduleConflict[];
  } | null>(null);
  const [saving, setSaving] = React.useState(false);
  const submittingRef = React.useRef(false);
  const [error, setError] = React.useState<string | null>(null);

  const employeeNameMap = React.useMemo(
    () => new Map(employees.map((emp) => [emp.id, emp.full_name])),
    [employees]
  );

  const startIso = React.useMemo(() => {
    if (!dateStr || !startTime) return "";
    const dt = new Date(`${dateStr}T${startTime}:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  }, [dateStr, startTime]);

  const endIso = React.useMemo(() => {
    if (!dateStr || !endTime) return "";
    const dt = new Date(`${dateStr}T${endTime}:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  }, [dateStr, endTime]);

  const isInvalidInterval =
    !startIso || !endIso || new Date(endIso) <= new Date(startIso);

  const conflictEmployeeIds = React.useMemo(
    () => Array.from(new Set([primaryEmployeeId, ...supportingIds])),
    [primaryEmployeeId, supportingIds]
  );

  const conflictKey =
    open && !isInvalidInterval
      ? `${startIso}:${endIso}:${conflictEmployeeIds.join(",")}:${existingEvent?.id ?? ""}`
      : "";

  const localConflicts = React.useMemo(() => {
    if (
      !conflictKey ||
      (existingEvents.length === 0 && existingUnavailabilities.length === 0)
    ) {
      return [];
    }
    return detectScheduleOverlaps({
      startAt: startIso,
      endAt: endIso,
      employeeIds: conflictEmployeeIds,
      employeeNames: employeeNameMap,
      existingEvents,
      unavailabilities: existingUnavailabilities,
      excludeEventId: existingEvent?.id,
    });
  }, [
    conflictKey,
    startIso,
    endIso,
    conflictEmployeeIds,
    employeeNameMap,
    existingEvents,
    existingUnavailabilities,
    existingEvent?.id,
  ]);

  const conflicts = !conflictKey
    ? []
    : remoteConflictState?.key === conflictKey
      ? remoteConflictState.items
      : localConflicts;

  React.useEffect(() => {
    if (!conflictKey) return;

    let active = true;
    const timer = setTimeout(async () => {
      const res = await checkConflictsAction({
        employeeIds: conflictEmployeeIds,
        startAt: startIso,
        endAt: endIso,
        excludeEventId: existingEvent?.id,
      });
      if (active && res.ok) {
        setRemoteConflictState({ key: conflictKey, items: res.data });
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [conflictKey, conflictEmployeeIds, startIso, endIso, existingEvent?.id]);

  function toggleSupporter(empId: string) {
    setSupportingIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  }

  async function handleRequestOverrideApproval() {
    if (!overrideEscalationReason.trim() || overrideEscalationReason.trim().length < 5) {
      setError("Enter a brief justification (at least 5 characters) to request conflict override.");
      return;
    }
    setSubmittingOverrideReq(true);
    setError(null);
    const res = await createApprovalRequestAction({
      requestType: "conflict_override",
      entityType: "calendar_event",
      entityId: existingEvent?.id ?? crypto.randomUUID(),
      reason: overrideEscalationReason.trim(),
      payload: {
        title: title || "Scheduled Event",
        categoryCode,
        customerId: customerId || null,
        locationText: locationText || null,
        description: description || null,
        priority,
        reminderMinutes,
        startAt: startIso,
        endAt: endIso,
        primaryEmployeeId,
        supportingIds,
        conflicts,
      },
    });
    setSubmittingOverrideReq(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOverrideReqSent(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || saving) return;
    setError(null);
    if (!startIso || !endIso || new Date(endIso) <= new Date(startIso)) {
      setError("End time must be after start time.");
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    const payload = {
      title,
      categoryCode,
      moduleSource: existingEvent?.module_source ?? defaultModuleSource,
      description,
      customerId: customerId || null,
      opportunityId: existingEvent?.opportunity_id ?? defaultOpportunityId ?? null,
      locationText,
      startAt: startIso,
      endAt: endIso,
      primaryEmployeeId,
      supportingEmployeeIds: supportingIds,
      priority,
      reminderMinutes,
      conflictOverrideReason: overrideReason,
      recurrenceRule: isEdit ? ("none" as const) : recurrenceRule,
      recurrenceCount:
        isEdit || recurrenceRule === "none" ? 1 : Number(recurrenceCount || 1),
    };

    try {
      const res =
        isEdit && existingEvent
          ? await updateCalendarEventAction({
              ...payload,
              eventId: existingEvent.id,
              status: existingEvent.status,
            })
          : await createCalendarEventAction(payload);

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onSaved({ title, startAt: startIso, categoryCode });
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  const hasUnresolvedConflict =
    conflicts.length > 0 && (!canOverrideConflict || !overrideReason.trim());

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Calendar Event" : "Schedule Event"}
      description="Multi-employee scheduling automatically checks overlapping events and leave blocks."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        {conflicts.length > 0 ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
              Schedule Conflict Detected ({conflicts.length})
            </div>
            <ul className="mt-2 space-y-1">
              {conflicts.map((c) => (
                <li
                  key={`${c.kind}-${c.conflictId}-${c.employeeId}`}
                  className="rounded bg-white/80 px-2.5 py-1.5 dark:bg-surface/80"
                >
                  <span className="font-semibold">{c.employeeName}</span>:{" "}
                  {c.title} ({formatTime(c.startAt)} – {formatTime(c.endAt)})
                </li>
              ))}
            </ul>
            {canOverrideConflict ? (
              <div className="mt-2.5">
                <label className="mb-1 flex items-center gap-1.5 font-medium text-amber-950 dark:text-amber-200">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Manager Conflict Override Reason (required to proceed)
                </label>
                <Input
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Explain why this overlapping assignment is approved..."
                />
              </div>
            ) : (
              <div className="mt-2.5 space-y-2 border-t border-amber-200 pt-2 dark:border-amber-900/60">
                <p className="font-medium text-red-800 dark:text-red-300">
                  Choose a non-conflicting slot or escalate to Management / Head
                  Engineer for conflict override approval:
                </p>
                {overrideReqSent ? (
                  <div className="rounded bg-emerald-100 px-2.5 py-1.5 font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Override approval request sent to Management! You will be
                    notified once reviewed.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Input
                      className="flex-1 bg-surface"
                      value={overrideEscalationReason}
                      onChange={(e) => setOverrideEscalationReason(e.target.value)}
                      placeholder="Urgency justification for conflict override..."
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={submittingOverrideReq}
                      onClick={handleRequestOverrideApproval}
                    >
                      {submittingOverrideReq
                        ? "Sending..."
                        : "Request Conflict Override"}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}

        <FormSection title="1. Event & Customer">
          <FormField label="Event Title" required>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., DTF 60cm Live Demo with Apex Prints"
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Category" required>
              <Select
                value={categoryCode}
                onChange={(e) => setCategoryCode(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Customer (optional)">
              <Select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Internal / No customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. Date, Time & Venue">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Date" required>
              <Input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
              />
            </FormField>

            <div className="grid grid-cols-2 gap-2">
              <FormField label="Start" required>
                <Input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </FormField>
              <FormField label="End" required>
                <Input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </FormField>
            </div>
          </div>

          <FormChipGroup
            label="Quick Duration"
            items={EVENT_DURATION_CHIPS}
            onSelect={(mins) =>
              setEndTime(addMinutesToTimeString(startTime, Number(mins)))
            }
          />

          <FormField label="Location / Plant / Meet Link">
            <Input
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="Customer plant, demo showroom, or Google Meet link"
            />
          </FormField>
        </FormSection>

        <FormSection title="3. Team, Priority & Recurrence">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Primary Employee" required>
              <Select
                value={primaryEmployeeId}
                onChange={(e) => setPrimaryEmployeeId(e.target.value)}
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.designation})
                  </option>
                ))}
              </Select>
            </FormField>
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
            <FormField label="Reminder">
              <Select
                value={String(reminderMinutes)}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
              >
                <option value="0">At time of event</option>
                <option value="15">15 minutes before</option>
                <option value="30">30 minutes before</option>
                <option value="60">1 hour before</option>
                <option value="1440">1 day before</option>
              </Select>
            </FormField>

            {!isEdit ? (
              <FormField label="Recurrence">
                <Select
                  value={recurrenceRule}
                  onChange={(e) =>
                    setRecurrenceRule(
                      e.target.value as "none" | "weekly" | "monthly"
                    )
                  }
                >
                  <option value="none">One-time event</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </Select>
              </FormField>
            ) : null}

            {!isEdit && recurrenceRule !== "none" ? (
              <FormField label="Repeat Count (2–12)">
                <Input
                  type="number"
                  min="2"
                  max="12"
                  value={recurrenceCount}
                  onChange={(e) => setRecurrenceCount(e.target.value)}
                />
              </FormField>
            ) : null}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              Invite Supporting Employees (e.g., Engineer for Technical Demo)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {employees
                .filter((emp) => emp.id !== primaryEmployeeId)
                .map((emp) => {
                  const selected = supportingIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => toggleSupporter(emp.id)}
                      className={`min-h-10 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer sm:min-h-8 ${
                        selected
                          ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
                      }`}
                    >
                      {emp.full_name}
                      {emp.capabilities.length > 0
                        ? ` · ${emp.capabilities[0].name}`
                        : ""}
                    </button>
                  );
                })}
            </div>
          </div>

          <FormField label="Agenda & Machine Prep Notes">
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Media samples to bring, machine model, or technical focus..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          disabled={hasUnresolvedConflict}
          submitLabel={isEdit ? "Save Changes" : "Confirm & Schedule"}
        />
      </form>
    </Dialog>
  );
}
