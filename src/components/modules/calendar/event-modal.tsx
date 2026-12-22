"use client";

import * as React from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import type { SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { ScheduleConflict } from "@/modules/calendar/conflict-check";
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
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface EventModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  currentEmployeeId: string;
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  canOverrideConflict: boolean;
  defaultCustomerId?: string;
  existingEvent?: CalendarEventView | null;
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
  existingEvent = null,
}: EventModalProps) {
  const isEdit = Boolean(existingEvent);
  const defaultCategory =
    categories.find((c) => c.is_default)?.code ??
    categories[0]?.code ??
    "sales_meeting";

  const [title, setTitle] = React.useState(existingEvent?.title ?? "");
  const [categoryCode, setCategoryCode] = React.useState(
    existingEvent?.category_code ?? defaultCategory
  );
  const [customerId, setCustomerId] = React.useState(
    existingEvent?.customer_id ?? defaultCustomerId
  );
  const [locationText, setLocationText] = React.useState(
    existingEvent?.location_text ?? ""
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

  const [conflicts, setConflicts] = React.useState<ScheduleConflict[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const startIso = React.useMemo(() => {
    const dt = new Date(`${dateStr}T${startTime}:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  }, [dateStr, startTime]);

  const endIso = React.useMemo(() => {
    const dt = new Date(`${dateStr}T${endTime}:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  }, [dateStr, endTime]);

  React.useEffect(() => {
    if (!open || !startIso || !endIso || new Date(endIso) <= new Date(startIso)) {
      return;
    }
    const employeeIds = Array.from(
      new Set([primaryEmployeeId, ...supportingIds])
    );

    const timer = setTimeout(async () => {
      const res = await checkConflictsAction({
        employeeIds,
        startAt: startIso,
        endAt: endIso,
        excludeEventId: existingEvent?.id,
      });
      if (res.ok) {
        setConflicts(res.data);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [
    open,
    startIso,
    endIso,
    primaryEmployeeId,
    supportingIds,
    existingEvent?.id,
  ]);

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
    setError(null);
    if (!startIso || !endIso || new Date(endIso) <= new Date(startIso)) {
      setError("End time must be after start time.");
      return;
    }

    setSaving(true);
    const payload = {
      title,
      categoryCode,
      moduleSource: "calendar" as const,
      description,
      customerId: customerId || null,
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

    const res =
      isEdit && existingEvent
        ? await updateCalendarEventAction({
            ...payload,
            eventId: existingEvent.id,
            status: existingEvent.status,
          })
        : await createCalendarEventAction(payload);

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    onSaved();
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
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}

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
                  {c.title} (
                  {new Date(c.startAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  –{" "}
                  {new Date(c.endAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  )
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

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">
              Event Title *
            </label>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., DTF 60cm Live Demo with Apex Prints"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Category *</label>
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
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              Customer (optional)
            </label>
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
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Date *</label>
            <Input
              type="date"
              required
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Start *</label>
              <Input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">End *</label>
              <Input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              Primary Employee *
            </label>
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
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Location</label>
            <Input
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="Customer plant, showroom, or Google Meet"
            />
          </div>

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

          <div>
            <label className="mb-1 block text-xs font-medium">Reminder</label>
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
          </div>

          {!isEdit ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Recurrence
                </label>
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
              </div>
              {recurrenceRule !== "none" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Repeat Count (2–12)
                  </label>
                  <Input
                    type="number"
                    min="2"
                    max="12"
                    value={recurrenceCount}
                    onChange={(e) => setRecurrenceCount(e.target.value)}
                  />
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium">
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
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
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

        <div>
          <label className="mb-1 block text-xs font-medium">Description</label>
          <Textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Agenda, machine model, or preparation notes..."
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || hasUnresolvedConflict}>
            {saving
              ? "Saving..."
              : isEdit
                ? "Save Changes"
                : "Confirm & Schedule"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
