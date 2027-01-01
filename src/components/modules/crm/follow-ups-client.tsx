"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  Plus,
} from "lucide-react";
import {
  AttendanceStatusBanner,
  type AttendanceStatusBannerData,
} from "@/components/modules/attendance/attendance-status-banner";
import {
  captureAndPinCustomerSite,
  captureAndSyncFieldCheckpoint,
} from "@/components/modules/attendance/visit-sync-client";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type {
  FollowUpView,
  LeadView,
  OpportunityView,
} from "@/modules/crm/service";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  createFollowUpAction,
  setFollowUpStatusAction,
  snoozeFollowUpAction,
} from "@/modules/crm/actions";
import { Badge } from "@/components/ui/badge";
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
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/empty-state";
import {
  FOLLOWUP_PRESET_CHIPS,
  getRelativeDatePreset,
} from "@/lib/form-presets";
import { formatDateTime } from "@/lib/utils";
import { useSyncedState } from "@/lib/use-synced-state";

interface CustomerLocationPinInfo {
  locationId: string;
  locationName: string;
  hasCoords: boolean;
}

interface Props {
  currentEmployeeId: string;
  nowIso?: string;
  followUps: FollowUpView[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  leads: LeadView[];
  opportunities: OpportunityView[];
  canCreate: boolean;
  canEdit: boolean;
  openNewOnLoad?: boolean;
  attendanceStatus?: AttendanceStatusBannerData | null;
  companyTimezone?: string;
  customerLocationMap?: Record<string, CustomerLocationPinInfo>;
  canPunchAttendance?: boolean;
  canPinSite?: boolean;
}

export function FollowUpsClient({
  currentEmployeeId,
  nowIso,
  followUps,
  employees,
  customers,
  leads,
  opportunities,
  canCreate,
  canEdit,
  openNewOnLoad = false,
  attendanceStatus = null,
  companyTimezone = "Asia/Kolkata",
  customerLocationMap = {},
  canPunchAttendance = false,
  canPinSite = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [nowMs] = React.useState(() =>
    nowIso ? new Date(nowIso).getTime() : 0
  );
  const [rows, setRows] = useSyncedState(followUps);

  const [filter, setFilter] = React.useState<"pending" | "overdue" | "completed" | "all">("pending");
  const [ownerFilter, setOwnerFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [snoozingId, setSnoozingId] = React.useState<string | null>(null);
  const [syncingVisitId, setSyncingVisitId] = React.useState<string | null>(null);
  const [arrivedFollowUpIds, setArrivedFollowUpIds] = React.useState<
    Record<string, boolean>
  >({});
  const [pinningCustomerId, setPinningCustomerId] = React.useState<string | null>(
    null
  );
  const [pinnedCustomerIds, setPinnedCustomerIds] = React.useState<
    Record<string, boolean>
  >({});

  const visible = React.useMemo(() => {
    return rows.filter((f) => {
      if (ownerFilter !== "all" && f.assigned_to !== ownerFilter) return false;
      const isOverdue =
        f.status === "pending" && new Date(f.due_at).getTime() < nowMs;
      if (filter === "overdue") return isOverdue;
      if (filter === "pending") return f.status === "pending";
      if (filter === "completed") return f.status === "completed";
      return true;
    });
  }, [rows, filter, ownerFilter, nowMs]);

  const overdueCount = rows.filter(
    (f) => f.status === "pending" && new Date(f.due_at).getTime() < nowMs
  ).length;

  async function toggleFollowUp(item: FollowUpView) {
    const next = item.status === "completed" ? "pending" : "completed";
    setRows((prev) =>
      prev.map((f) => (f.id === item.id ? { ...f, status: next } : f))
    );
    const res = await setFollowUpStatusAction(item.id, next);
    if (!res.ok) {
      setRows((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, status: item.status } : f))
      );
      toast({
        tone: "error",
        title: "Follow-up update failed",
        description: res.error,
      });
      return;
    }
    toast({
      tone: "success",
      title: next === "completed" ? "Follow-up completed" : "Follow-up reopened",
      description: item.title,
    });
    React.startTransition(() => router.refresh());
  }

  async function handleSnooze(item: FollowUpView, days: number) {
    setSnoozingId(item.id);
    const res = await snoozeFollowUpAction(item.id, days);
    setSnoozingId(null);
    if (!res.ok) {
      toast({
        tone: "error",
        title: "Could not snooze follow-up",
        description: res.error,
      });
      return;
    }
    setRows((prev) =>
      prev.map((f) =>
        f.id === item.id ? { ...f, due_at: res.data.dueAt, status: "pending" } : f
      )
    );
    toast({
      tone: "success",
      title: `Snoozed +${days} day${days === 1 ? "" : "s"}`,
      description: `${item.title} · Due ${formatDateTime(res.data.dueAt)}`,
    });
    React.startTransition(() => router.refresh());
  }

  async function handleFieldCheckpoint(
    item: FollowUpView,
    checkpointType: "stop_arrive" | "stop_leave"
  ) {
    setSyncingVisitId(item.id);
    const label =
      item.customer?.business_name ??
      item.lead?.lead_name ??
      item.title;
    const res = await captureAndSyncFieldCheckpoint({
      checkpointType,
      label,
    });
    setSyncingVisitId(null);

    if (!res.ok) {
      toast({
        tone: "error",
        title: "Field checkpoint not logged",
        description: res.error,
      });
      return;
    }

    setArrivedFollowUpIds((prev) => ({
      ...prev,
      [item.id]: checkpointType === "stop_arrive",
    }));
    toast({
      tone: res.queued ? "info" : "success",
      title: res.queued
        ? "Checkpoint saved offline"
        : checkpointType === "stop_arrive"
          ? "Checked in at client stop"
          : "Logged departure from client",
      description: res.queued
        ? `${label} · will auto-sync when connection returns.`
        : `${res.matchedLocationLabel ?? label} · ${res.lat.toFixed(4)}, ${res.lng.toFixed(4)}`,
    });
    React.startTransition(() => router.refresh());
  }

  async function handlePinCustomerSite(
    customerId: string,
    customerName: string,
    loc: CustomerLocationPinInfo
  ) {
    setPinningCustomerId(customerId);
    const res = await captureAndPinCustomerSite({
      locationId: loc.locationId,
    });
    setPinningCustomerId(null);

    if (!res.ok) {
      toast({
        tone: "error",
        title: "Could not save site pin",
        description: res.error,
      });
      return;
    }

    setPinnedCustomerIds((prev) => ({ ...prev, [customerId]: true }));
    toast({
      tone: res.alreadyPinned ? "info" : "success",
      title: res.alreadyPinned ? "Site already pinned" : "Site GPS pin saved",
      description: `${customerName} (${loc.locationName})`,
    });
    React.startTransition(() => router.refresh());
  }

  return (
    <div className="space-y-4">
      {attendanceStatus ? (
        <AttendanceStatusBanner
          attendanceStatus={attendanceStatus}
          companyTimezone={companyTimezone}
        />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full flex-wrap rounded-md border border-border-default bg-surface p-0.5 sm:w-auto">
            {(
              [
                { id: "pending", label: "Pending" },
                { id: "overdue", label: `Overdue (${overdueCount})` },
                { id: "completed", label: "Completed" },
                { id: "all", label: "All" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-10 flex-1 rounded px-2.5 py-1.5 text-xs font-medium cursor-pointer sm:min-h-8 sm:flex-none sm:py-1 ${
                  filter === tab.id
                    ? "bg-subtle text-text-primary"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="w-full sm:w-48"
          >
            <option value="all">All Employees</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.full_name}
              </option>
            ))}
          </Select>
        </div>

        {canCreate ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Follow-up
          </Button>
        ) : null}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No follow-ups in this view"
          description="Schedule sales follow-ups linked to customers, leads, or pipeline opportunities."
        />
      ) : (
        <div className="divide-y divide-border-default rounded-lg border border-border-default bg-surface">
          {visible.map((item) => {
            const isOverdue =
              item.status === "pending" &&
              new Date(item.due_at).getTime() < nowMs;
            const canToggle = canEdit || item.assigned_to === currentEmployeeId;
            const targetHref = item.opportunity
              ? `/crm/pipeline?opp=${item.opportunity.id}`
              : item.lead
                ? `/crm/leads?lead=${item.lead.id}`
                : item.customer
                  ? `/customers/${item.customer.id}`
                  : null;
            return (
              <div
                key={item.id}
                className={`flex min-w-0 flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                  isOverdue ? "bg-red-50/30 dark:bg-red-950/25" : ""
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <button
                    type="button"
                    disabled={!canToggle}
                    aria-label={
                      item.status === "completed"
                        ? `Reopen ${item.title}`
                        : `Mark ${item.title} completed`
                    }
                    onClick={() => toggleFollowUp(item)}
                    className="mt-0.5 shrink-0 text-text-muted hover:text-brand-accent cursor-pointer"
                  >
                    {item.status === "completed" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    {targetHref ? (
                      <Link
                        href={targetHref}
                        className={`block text-sm font-medium hover:text-brand-accent hover:underline ${
                          item.status === "completed"
                            ? "text-text-muted line-through"
                            : "text-text-primary"
                        }`}
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <p
                        className={`text-sm font-medium ${
                          item.status === "completed"
                            ? "text-text-muted line-through"
                            : "text-text-primary"
                        }`}
                      >
                        {item.title}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-secondary">
                      <span>{item.assignee?.full_name}</span>
                      {item.customer ? (
                        <Link
                          href={`/customers/${item.customer.id}`}
                          className="text-brand-accent hover:underline"
                        >
                          {item.customer.business_name}
                        </Link>
                      ) : null}
                      {item.lead ? (
                        <Link
                          href={`/crm/leads?lead=${item.lead.id}`}
                          className="text-brand-accent hover:underline"
                        >
                          {item.lead.lead_name} ({item.lead.lead_code})
                        </Link>
                      ) : null}
                      {item.opportunity ? (
                        <Link
                          href={`/crm/pipeline?opp=${item.opportunity.id}`}
                          className="text-brand-accent hover:underline"
                        >
                          {item.opportunity.opportunity_code} · {item.opportunity.title}
                        </Link>
                      ) : null}
                      <span
                        className={
                          isOverdue
                            ? "inline-flex items-center gap-1 font-semibold text-red-600"
                            : "text-text-muted"
                        }
                      >
                        {isOverdue ? <AlertTriangle className="h-3 w-3" /> : null}
                        Due {formatDateTime(item.due_at)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-center">
                  {canPunchAttendance &&
                  item.status !== "completed" &&
                  (item.assigned_to === currentEmployeeId || canEdit) ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        disabled={syncingVisitId === item.id}
                        onClick={() =>
                          handleFieldCheckpoint(
                            item,
                            arrivedFollowUpIds[item.id]
                              ? "stop_leave"
                              : "stop_arrive"
                          )
                        }
                        className={`inline-flex h-8 items-center gap-1 rounded border px-2 text-[11px] font-medium disabled:opacity-50 cursor-pointer ${
                          arrivedFollowUpIds[item.id]
                            ? "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                            : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                        }`}
                        title={
                          arrivedFollowUpIds[item.id]
                            ? "Record departure GPS checkpoint"
                            : "Record arrival GPS checkpoint at client"
                        }
                      >
                        {syncingVisitId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : arrivedFollowUpIds[item.id] ? (
                          <LogOut className="h-3 w-3" />
                        ) : (
                          <MapPin className="h-3 w-3" />
                        )}
                        {arrivedFollowUpIds[item.id]
                          ? "Leave Stop"
                          : "Arrived"}
                      </button>
                      {canPinSite &&
                      item.customer &&
                      customerLocationMap[item.customer.id] &&
                      !customerLocationMap[item.customer.id].hasCoords &&
                      !pinnedCustomerIds[item.customer.id] ? (
                        <button
                          type="button"
                          disabled={pinningCustomerId === item.customer.id}
                          onClick={() =>
                            handlePinCustomerSite(
                              item.customer!.id,
                              item.customer!.business_name,
                              customerLocationMap[item.customer!.id]
                            )
                          }
                          className="inline-flex h-8 items-center gap-1 rounded border border-border-default bg-canvas px-2 text-[11px] font-medium text-text-secondary hover:bg-subtle hover:text-text-primary disabled:opacity-50 cursor-pointer"
                          title="Save current GPS coordinates as this customer site's location pin"
                        >
                          {pinningCustomerId === item.customer.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <MapPin className="h-3 w-3" />
                          )}
                          Pin Site
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {canToggle && item.status !== "completed" ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={snoozingId === item.id}
                        onClick={() => handleSnooze(item, 1)}
                        className="inline-flex h-8 items-center rounded border border-border-default bg-canvas px-2 text-[11px] font-medium text-text-secondary hover:bg-subtle hover:text-text-primary disabled:opacity-50 cursor-pointer"
                        title="Snooze 1 day"
                      >
                        +1d
                      </button>
                      <button
                        type="button"
                        disabled={snoozingId === item.id}
                        onClick={() => handleSnooze(item, 3)}
                        className="inline-flex h-8 items-center rounded border border-border-default bg-canvas px-2 text-[11px] font-medium text-text-secondary hover:bg-subtle hover:text-text-primary disabled:opacity-50 cursor-pointer"
                        title="Snooze 3 days"
                      >
                        +3d
                      </button>
                      <button
                        type="button"
                        disabled={snoozingId === item.id}
                        onClick={() => handleSnooze(item, 7)}
                        className="inline-flex h-8 items-center rounded border border-border-default bg-canvas px-2 text-[11px] font-medium text-text-secondary hover:bg-subtle hover:text-text-primary disabled:opacity-50 cursor-pointer"
                        title="Snooze 1 week"
                      >
                        +1w
                      </button>
                    </div>
                  ) : null}
                  <Badge
                    tone={isOverdue ? "rose" : item.priority === "high" ? "amber" : "slate"}
                    className="capitalize"
                  >
                    {isOverdue ? "Overdue" : item.priority}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CreateFollowUpDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currentEmployeeId={currentEmployeeId}
        employees={employees}
        customers={customers}
        leads={leads}
        opportunities={opportunities}
        onSaved={() => {
          setCreateOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

function CreateFollowUpDialog({
  open,
  onClose,
  currentEmployeeId,
  employees,
  customers,
  leads,
  opportunities,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  leads: LeadView[];
  opportunities: OpportunityView[];
  onSaved: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assignedTo, setAssignedTo] = React.useState(currentEmployeeId);
  const [dueLocal, setDueLocal] = React.useState("");
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [customerId, setCustomerId] = React.useState("");
  const [leadId, setLeadId] = React.useState("");
  const [opportunityId, setOpportunityId] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createFollowUpAction({
      title,
      description,
      assignedTo,
      dueAt: new Date(dueLocal).toISOString(),
      priority,
      customerId: customerId || null,
      leadId: leadId || null,
      opportunityId: opportunityId || null,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTitle("");
    setDescription("");
    onSaved();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Schedule Sales Follow-up"
      description="Follow-ups automatically appear on Central Calendar and the daily agenda."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Follow-up Action & Timing">
          <FormChipGroup
            label="Common Follow-ups"
            items={FOLLOWUP_PRESET_CHIPS}
            selectedValue={title}
            onSelect={setTitle}
          />
          <FormField label="Follow-up Title" required>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Call client regarding UV printer quote approval"
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Assigned To">
              <Select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Due Date & Time" required>
              <Input
                type="datetime-local"
                required
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
              />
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
          </div>
          <FormChipGroup
            label="Quick Due Time"
            items={[
              {
                label: "Today 5:00 PM",
                value: getRelativeDatePreset(0, 17, 0).dateTime,
              },
              {
                label: "Tomorrow 11:00 AM",
                value: getRelativeDatePreset(1, 11, 0).dateTime,
              },
              {
                label: "+3 Days",
                value: getRelativeDatePreset(3, 11, 0).dateTime,
              },
              {
                label: "+1 Week",
                value: getRelativeDatePreset(7, 11, 0).dateTime,
              },
            ]}
            selectedValue={dueLocal}
            onSelect={setDueLocal}
          />
        </FormSection>

        <FormSection title="2. Linked Record & Context">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Customer">
              <Select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">None</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Lead">
              <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                <option value="">None</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.lead_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Opportunity">
              <Select
                value={opportunityId}
                onChange={(e) => setOpportunityId(e.target.value)}
              >
                <option value="">None</option>
                {opportunities.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="Discussion Notes">
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Pricing options to confirm, sample print feedback, or consumable bundle..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          submitLabel="Schedule Follow-up"
        />
      </form>
    </Dialog>
  );
}
