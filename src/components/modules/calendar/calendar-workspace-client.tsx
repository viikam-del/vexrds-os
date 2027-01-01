"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ListTodo,
  Loader2,
  LogOut,
  MapPin,
  PhoneCall,
  Plus,
  Users,
  X,
} from "lucide-react";
import {
  AttendanceStatusBanner,
  type AttendanceStatusBannerData,
} from "@/components/modules/attendance/attendance-status-banner";
import {
  captureAndPinCustomerSite,
  captureAndSyncFieldCheckpoint,
} from "@/components/modules/attendance/visit-sync-client";
import type { EmployeeUnavailabilityRow, SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import {
  matchesOverlayFilters,
  type CalendarOverlayItem,
} from "@/modules/calendar/overlay";
import type { CalendarEventView } from "@/modules/calendar/service";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  createUnavailabilityAction,
  respondEventInviteAction,
  updateCalendarEventAction,
} from "@/modules/calendar/actions";
import { setFollowUpStatusAction } from "@/modules/crm/actions";
import { setTaskStatusAction } from "@/modules/tasks/actions";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatTime, getDateKeyInTimeZone } from "@/lib/utils";
import { EventModal } from "./event-modal";

type ViewMode = "day" | "week" | "month" | "agenda";
type ScopeMode = "personal" | "employee" | "company";

const CATEGORY_BORDER_COLORS: Record<string, string> = {
  blue: "border-l-blue-600 bg-blue-50/70 text-blue-950 dark:bg-blue-950/50 dark:text-blue-200",
  indigo: "border-l-indigo-600 bg-indigo-50/70 text-indigo-950 dark:bg-indigo-950/50 dark:text-indigo-200",
  amber: "border-l-amber-600 bg-amber-50/70 text-amber-950 dark:bg-amber-950/50 dark:text-amber-200",
  rose: "border-l-rose-600 bg-rose-50/70 text-rose-950 dark:bg-rose-950/50 dark:text-rose-200",
  emerald: "border-l-emerald-600 bg-emerald-50/70 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-200",
  teal: "border-l-teal-600 bg-teal-50/70 text-teal-950 dark:bg-teal-950/50 dark:text-teal-200",
  sky: "border-l-sky-600 bg-sky-50/70 text-sky-950 dark:bg-sky-950/50 dark:text-sky-200",
  slate: "border-l-slate-500 bg-slate-100/80 text-slate-900 dark:bg-slate-800/70 dark:text-slate-200",
};

interface CustomerLocationPinInfo {
  locationId: string;
  locationName: string;
  hasCoords: boolean;
}

interface Props {
  currentEmployeeId: string;
  timeZone: string;
  initialNowIso?: string;
  events: CalendarEventView[];
  overlayItems?: CalendarOverlayItem[];
  pendingInvites: CalendarEventView[];
  unavailabilities: Array<
    EmployeeUnavailabilityRow & {
      employee: { id: string; full_name: string } | null;
    }
  >;
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  canCreate: boolean;
  canEdit: boolean;
  canOverrideConflict: boolean;
  canViewTasks?: boolean;
  canViewCrm?: boolean;
  canEditTasks?: boolean;
  canEditCrm?: boolean;
  openNewOnLoad?: boolean;
  defaultCustomerId?: string;
  initialEventId?: string;
  attendanceStatus?: AttendanceStatusBannerData | null;
  customerLocationMap?: Record<string, CustomerLocationPinInfo>;
  canPunchAttendance?: boolean;
  canPinSite?: boolean;
}

function sameTzDay(a: Date | string, b: Date | string, timeZone: string): boolean {
  return getDateKeyInTimeZone(a, timeZone) === getDateKeyInTimeZone(b, timeZone);
}

function dateFromDayKey(dayKey: string): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
}

function startOfWeek(date: Date, timeZone: string): Date {
  const baseKey = getDateKeyInTimeZone(date, timeZone);
  const d = dateFromDayKey(baseKey || "2026-01-01");
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

export function CalendarWorkspaceClient({
  currentEmployeeId,
  timeZone,
  initialNowIso,
  events,
  overlayItems = [],
  pendingInvites,
  unavailabilities,
  categories,
  employees,
  customers,
  canCreate,
  canEdit,
  canOverrideConflict,
  canViewTasks = false,
  canViewCrm = false,
  canEditTasks = false,
  canEditCrm = false,
  openNewOnLoad = false,
  defaultCustomerId = "",
  initialEventId = "",
  attendanceStatus = null,
  customerLocationMap = {},
  canPunchAttendance = false,
  canPinSite = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [viewMode, setViewMode] = React.useState<ViewMode>("week");
  const [scopeMode, setScopeMode] = React.useState<ScopeMode>("personal");
  const [selectedEmployeeId, setSelectedEmployeeId] =
    React.useState(currentEmployeeId);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [customerFilter, setCustomerFilter] = React.useState("all");
  const [showEvents, setShowEvents] = React.useState(true);
  const [showTasks, setShowTasks] = React.useState(true);
  const [showFollowUps, setShowFollowUps] = React.useState(true);
  const [anchorDate, setAnchorDate] = React.useState(() =>
    dateFromDayKey(getDateKeyInTimeZone(initialNowIso ?? new Date(), timeZone))
  );
  const [renderNowMs] = React.useState(() =>
    initialNowIso ? new Date(initialNowIso).getTime() : 0
  );

  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [unavailOpen, setUnavailOpen] = React.useState(false);
  const [selectedEvent, setSelectedEvent] =
    React.useState<CalendarEventView | null>(
      () => events.find((e) => e.id === initialEventId) ?? null
    );
  const [selectedOverlayItem, setSelectedOverlayItem] =
    React.useState<CalendarOverlayItem | null>(null);
  const [updatingOverlayId, setUpdatingOverlayId] = React.useState<
    string | null
  >(null);
  const [editEvent, setEditEvent] = React.useState<CalendarEventView | null>(
    null
  );
  const [suggestEvent, setSuggestEvent] =
    React.useState<CalendarEventView | null>(null);
  const [syncingEventId, setSyncingEventId] = React.useState<string | null>(
    null
  );
  const [arrivedEventIds, setArrivedEventIds] = React.useState<
    Record<string, boolean>
  >({});
  const [pinningCustomerId, setPinningCustomerId] = React.useState<
    string | null
  >(null);
  const [pinnedCustomerIds, setPinnedCustomerIds] = React.useState<
    Record<string, boolean>
  >({});

  const categoryMeta = React.useMemo(() => {
    const map = new Map<string, SystemConfigRow>();
    for (const c of categories) map.set(c.code, c);
    return map;
  }, [categories]);

  const filteredEvents = React.useMemo(() => {
    if (!showEvents) return [];
    return events.filter((ev) => {
      if (categoryFilter !== "all" && ev.category_code !== categoryFilter) {
        return false;
      }
      if (statusFilter !== "all" && ev.status !== statusFilter) {
        return false;
      }
      if (customerFilter !== "all" && ev.customer_id !== customerFilter) {
        return false;
      }
      if (scopeMode === "personal") {
        const involved =
          ev.primary_employee_id === currentEmployeeId ||
          ev.participants.some((p) => p.employee_id === currentEmployeeId);
        if (!involved) return false;
      } else if (scopeMode === "employee") {
        const involved =
          ev.primary_employee_id === selectedEmployeeId ||
          ev.participants.some((p) => p.employee_id === selectedEmployeeId);
        if (!involved) return false;
      }
      return true;
    });
  }, [
    events,
    showEvents,
    categoryFilter,
    statusFilter,
    customerFilter,
    scopeMode,
    currentEmployeeId,
    selectedEmployeeId,
  ]);

  const filteredOverlayItems = React.useMemo(() => {
    return overlayItems.filter((item) =>
      matchesOverlayFilters(item, {
        categoryFilter,
        statusFilter,
        customerFilter,
        scopeMode,
        currentEmployeeId,
        selectedEmployeeId,
        showTasks,
        showFollowUps,
      })
    );
  }, [
    overlayItems,
    categoryFilter,
    statusFilter,
    customerFilter,
    scopeMode,
    currentEmployeeId,
    selectedEmployeeId,
    showTasks,
    showFollowUps,
  ]);

  const overdueOverlayItems = React.useMemo(() => {
    return filteredOverlayItems.filter(
      (item) =>
        !item.isCompleted &&
        !item.isCancelled &&
        new Date(item.dueAt).getTime() < renderNowMs
    );
  }, [filteredOverlayItems, renderNowMs]);

  const visibleUnavailability = React.useMemo(() => {
    if (scopeMode === "personal") {
      return unavailabilities.filter((u) => u.employee_id === currentEmployeeId);
    }
    if (scopeMode === "employee") {
      return unavailabilities.filter((u) => u.employee_id === selectedEmployeeId);
    }
    return unavailabilities;
  }, [unavailabilities, scopeMode, currentEmployeeId, selectedEmployeeId]);

  function stepAnchor(direction: -1 | 1) {
    const next = new Date(anchorDate);
    if (viewMode === "day") next.setUTCDate(next.getUTCDate() + direction);
    else if (viewMode === "week") next.setUTCDate(next.getUTCDate() + direction * 7);
    else if (viewMode === "month") next.setUTCMonth(next.getUTCMonth() + direction);
    else next.setUTCDate(next.getUTCDate() + direction * 14);
    setAnchorDate(next);
  }

  async function quickInviteResponse(
    eventId: string,
    inviteStatus: "accepted" | "declined"
  ) {
    const res = await respondEventInviteAction({
      eventId,
      inviteStatus,
      responseNote: "",
    });
    if (res.ok) router.refresh();
  }

  async function handleEventCheckpoint(
    ev: CalendarEventView,
    checkpointType: "stop_arrive" | "stop_leave"
  ) {
    setSyncingEventId(ev.id);
    const label = ev.customer?.business_name ?? ev.location_text ?? ev.title;
    const res = await captureAndSyncFieldCheckpoint({
      checkpointType,
      label,
      calendarEventId: ev.id,
    });
    setSyncingEventId(null);

    if (!res.ok) {
      toast({
        tone: "error",
        title: "Visit checkpoint not logged",
        description: res.error,
      });
      return;
    }

    setArrivedEventIds((prev) => ({
      ...prev,
      [ev.id]: checkpointType === "stop_arrive",
    }));
    toast({
      tone: res.queued ? "info" : "success",
      title: res.queued
        ? "Checkpoint saved offline"
        : checkpointType === "stop_arrive"
          ? "Checked in at visit"
          : "Logged departure from visit",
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

  async function toggleOverlayCompleted(item: CalendarOverlayItem) {
    setUpdatingOverlayId(item.id);
    try {
      if (item.kind === "task") {
        const nextStatus = item.isCompleted ? "todo" : "done";
        const res = await setTaskStatusAction(item.id, nextStatus);
        if (!res.ok) {
          toast({
            tone: "error",
            title: "Unable to update task",
            description: res.error,
          });
          return;
        }
        toast({
          tone: "success",
          title: item.isCompleted ? "Task reopened" : "Task marked done",
        });
      } else {
        const nextStatus = item.isCompleted ? "pending" : "completed";
        const res = await setFollowUpStatusAction(item.id, nextStatus);
        if (!res.ok) {
          toast({
            tone: "error",
            title: "Unable to update follow-up",
            description: res.error,
          });
          return;
        }
        toast({
          tone: "success",
          title: item.isCompleted
            ? "Follow-up reopened"
            : "Follow-up completed",
        });
      }
      setSelectedOverlayItem(null);
      router.refresh();
    } finally {
      setUpdatingOverlayId(null);
    }
  }

  const weekDays = React.useMemo(() => {
    const start = startOfWeek(anchorDate, timeZone);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + i);
      return d;
    });
  }, [anchorDate, timeZone]);

  const monthDays = React.useMemo(() => {
    const anchorKey = getDateKeyInTimeZone(anchorDate, timeZone);
    const [y, m] = anchorKey.split("-").map(Number);
    const first = new Date(Date.UTC(y || 2026, (m || 1) - 1, 1, 12, 0, 0));
    const gridStart = startOfWeek(first, timeZone);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(gridStart);
      d.setUTCDate(d.getUTCDate() + i);
      return d;
    });
  }, [anchorDate, timeZone]);

  function renderEventPill(ev: CalendarEventView) {
    const cat = categoryMeta.get(ev.category_code);
    const colorClass =
      CATEGORY_BORDER_COLORS[cat?.color ?? "slate"] ??
      CATEGORY_BORDER_COLORS.slate;
    return (
      <button
        key={ev.id}
        type="button"
        onClick={() => setSelectedEvent(ev)}
        className={`w-full overflow-hidden rounded-md border border-border-default border-l-4 px-2 py-1.5 text-left text-xs transition-opacity hover:opacity-90 cursor-pointer ${colorClass} ${
          ev.status === "cancelled" ? "opacity-50 line-through" : ""
        }`}
      >
        <p className="truncate font-semibold">{ev.title}</p>
        <p className="mt-0.5 truncate text-[11px] opacity-80">
          {formatTime(ev.start_at, timeZone)}
          {" · "}
          {ev.primary_employee?.full_name ?? "Team"}
        </p>
      </button>
    );
  }

  function renderOverlayPill(item: CalendarOverlayItem) {
    const overdue =
      !item.isCompleted &&
      !item.isCancelled &&
      new Date(item.dueAt).getTime() < renderNowMs;

    const styleClass = overdue
      ? "border-l-red-600 bg-red-50/75 text-red-950 dark:bg-red-950/45 dark:text-red-200"
      : item.kind === "task"
        ? "border-l-violet-600 bg-violet-50/70 text-violet-950 dark:bg-violet-950/45 dark:text-violet-200"
        : "border-l-amber-600 bg-amber-50/70 text-amber-950 dark:bg-amber-950/45 dark:text-amber-200";

    const done = item.isCompleted || item.isCancelled;

    return (
      <button
        key={`${item.kind}-${item.id}`}
        type="button"
        onClick={() => setSelectedOverlayItem(item)}
        className={`w-full overflow-hidden rounded-md border border-dashed border-border-default border-l-4 px-2 py-1.5 text-left text-xs transition-opacity hover:opacity-90 cursor-pointer ${styleClass} ${
          done ? "opacity-60" : ""
        }`}
      >
        <p className={`truncate font-semibold ${done ? "line-through" : ""}`}>
          {item.title}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] opacity-85">
          <span className="rounded bg-surface/80 px-1 py-0.5 font-medium">
            {item.kind === "task" ? "Task" : "Follow-up"}
          </span>
          {item.isCompleted ? (
            <span className="rounded bg-emerald-100 px-1 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
              Done
            </span>
          ) : null}
          <span className="truncate">
            {overdue ? "Overdue · " : ""}
            {formatTime(item.dueAt, timeZone)}
          </span>
        </div>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      {attendanceStatus ? (
        <AttendanceStatusBanner
          attendanceStatus={attendanceStatus}
          companyTimezone={timeZone}
        />
      ) : null}

      {/* Pending Invitations Strip */}
      {pendingInvites.length > 0 ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
          <p className="text-xs font-semibold text-blue-950 dark:text-blue-200">
            Pending Meeting Invitations ({pendingInvites.length})
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-surface p-3 text-xs dark:border-blue-900/60"
              >
                <div>
                  <p className="font-semibold text-text-primary">{inv.title}</p>
                  <p className="text-text-secondary">
                    {new Date(inv.start_at).toLocaleString([], {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    · Invited by {inv.primary_employee?.full_name}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() => quickInviteResponse(inv.id, "accepted")}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setSuggestEvent(inv)}
                  >
                    Suggest Time
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => quickInviteResponse(inv.id, "declined")}
                  >
                    <X className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Controls Toolbar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border-default bg-surface p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full rounded-md border border-border-default bg-canvas p-0.5 sm:inline-flex sm:w-auto">
            {(["personal", "employee", "company"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScopeMode(s)}
                className={`min-h-10 flex-1 rounded px-2.5 py-1.5 text-xs font-medium capitalize cursor-pointer sm:min-h-8 sm:flex-none sm:py-1 ${
                  scopeMode === s
                    ? "bg-surface text-text-primary shadow-2xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {s === "company"
                  ? "Company-wide"
                  : s === "employee"
                    ? "By Employee"
                    : "My Calendar"}
              </button>
            ))}
          </div>

          {scopeMode === "employee" ? (
            <Select
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="w-full sm:w-48"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </Select>
          ) : null}

          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-44"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.code}>
                {c.label}
              </option>
            ))}
          </Select>

          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-36"
          >
            <option value="all">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="rescheduled">Rescheduled</option>
            <option value="cancelled">Cancelled</option>
          </Select>

          {customers.length > 0 ? (
            <Select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="w-full sm:w-44"
            >
              <option value="all">All Customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name}
                </option>
              ))}
            </Select>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-md border border-border-default px-1 py-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 sm:h-7 sm:w-7"
              onClick={() => stepAnchor(-1)}
              aria-label="Previous period"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <button
              type="button"
              onClick={() =>
                setAnchorDate(
                  dateFromDayKey(getDateKeyInTimeZone(new Date(), timeZone))
                )
              }
              className="min-h-11 px-2.5 text-xs font-medium text-text-primary hover:underline cursor-pointer sm:min-h-7 sm:px-2"
            >
              Today
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 sm:h-7 sm:w-7"
              onClick={() => stepAnchor(1)}
              aria-label="Next period"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex w-full rounded-md border border-border-default bg-canvas p-0.5 sm:inline-flex sm:w-auto">
            {(["day", "week", "month", "agenda"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewMode(v)}
                className={`min-h-11 flex-1 rounded px-2.5 py-1.5 text-xs font-medium capitalize cursor-pointer sm:min-h-8 sm:flex-none sm:py-1 ${
                  viewMode === v
                    ? "bg-surface text-text-primary shadow-2xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setUnavailOpen(true)}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Mark Leave
          </Button>

          {canCreate ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Schedule Event
            </Button>
          ) : null}
        </div>
      </div>

      {/* Unified Layer Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowEvents((v) => !v)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:min-h-8 ${
              showEvents
                ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
                : "border-border-default bg-surface text-text-muted hover:text-text-primary"
            }`}
          >
            <span>Meetings & Visits</span>
            <span className="font-mono text-[11px] opacity-80">
              ({filteredEvents.length})
            </span>
          </button>

          {canViewTasks ? (
            <button
              type="button"
              onClick={() => setShowTasks((v) => !v)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:min-h-8 ${
                showTasks
                  ? "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200"
                  : "border-border-default bg-surface text-text-muted hover:text-text-primary"
              }`}
            >
              <ListTodo className="h-3.5 w-3.5" />
              <span>Tasks</span>
              <span className="font-mono text-[11px] opacity-80">
                (
                {
                  filteredOverlayItems.filter((item) => item.kind === "task")
                    .length
                }
                )
              </span>
            </button>
          ) : null}

          {canViewCrm ? (
            <button
              type="button"
              onClick={() => setShowFollowUps((v) => !v)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:min-h-8 ${
                showFollowUps
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                  : "border-border-default bg-surface text-text-muted hover:text-text-primary"
              }`}
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>Follow-ups</span>
              <span className="font-mono text-[11px] opacity-80">
                (
                {
                  filteredOverlayItems.filter(
                    (item) => item.kind === "follow_up"
                  ).length
                }
                )
              </span>
            </button>
          ) : null}
        </div>

        {overdueOverlayItems.length > 0 ? (
          <button
            type="button"
            onClick={() => setViewMode("agenda")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-100 cursor-pointer dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
          >
            {overdueOverlayItems.length} overdue deadline
            {overdueOverlayItems.length === 1 ? "" : "s"} →
          </button>
        ) : null}
      </div>

      {/* View Content */}
      {viewMode === "day" ? (
        <div className="space-y-3">
          {sameTzDay(anchorDate, new Date(renderNowMs), timeZone) &&
          overdueOverlayItems.length > 0 ? (
            <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5 dark:border-red-900/60 dark:bg-red-950/25">
              <p className="mb-2 text-xs font-semibold text-red-900 dark:text-red-200">
                Overdue Tasks & Follow-ups ({overdueOverlayItems.length})
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {overdueOverlayItems.map((item) => renderOverlayPill(item))}
              </div>
            </div>
          ) : null}

          <div className="rounded-lg border border-border-default bg-surface p-4">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">
              {anchorDate.toLocaleDateString("en-IN", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
                timeZone,
              })}
            </h2>
            <div className="space-y-2">
              {(() => {
                const anchorKey = getDateKeyInTimeZone(anchorDate, timeZone);
                const dayLeaves = visibleUnavailability.filter((u) => {
                  const sKey = getDateKeyInTimeZone(u.start_at, timeZone);
                  const eKey = getDateKeyInTimeZone(u.end_at, timeZone);
                  return sKey <= anchorKey && eKey >= anchorKey;
                });
                const dayEvents = filteredEvents.filter((ev) =>
                  sameTzDay(ev.start_at, anchorDate, timeZone)
                );
                const dayOverlay = filteredOverlayItems.filter((item) =>
                  sameTzDay(item.dueAt, anchorDate, timeZone)
                );
                if (
                  dayLeaves.length === 0 &&
                  dayEvents.length === 0 &&
                  dayOverlay.length === 0
                ) {
                  return (
                    <p className="py-10 text-center text-xs text-text-muted">
                      No events, tasks, leave windows, or follow-ups scheduled for this day.
                    </p>
                  );
                }
                return (
                  <>
                    {dayLeaves.map((lv) => (
                      <div
                        key={lv.id}
                        className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
                      >
                        <span className="font-semibold capitalize">
                          {lv.employee?.full_name ?? "Staff"} · {lv.type}
                        </span>
                        <span className="ml-2 text-amber-800 dark:text-amber-300">
                          {formatTime(lv.start_at, timeZone)} –{" "}
                          {formatTime(lv.end_at, timeZone)}
                        </span>
                        {lv.reason ? (
                          <span className="ml-2 text-amber-900/90 dark:text-amber-200">
                            · {lv.reason}
                          </span>
                        ) : null}
                      </div>
                    ))}
                    {dayEvents.map((ev) => renderEventPill(ev))}
                    {dayOverlay.map((item) => renderOverlayPill(item))}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      ) : null}

      {viewMode === "week" ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays.map((day) => {
            const dayKey = getDateKeyInTimeZone(day, timeZone);
            const isToday = sameTzDay(day, new Date(renderNowMs), timeZone);
            const dayEvents = filteredEvents.filter((ev) =>
              sameTzDay(ev.start_at, day, timeZone)
            );
            const dayOverlay = filteredOverlayItems.filter((item) =>
              sameTzDay(item.dueAt, day, timeZone)
            );
            const dayLeaves = visibleUnavailability.filter((u) => {
              const sKey = getDateKeyInTimeZone(u.start_at, timeZone);
              const eKey = getDateKeyInTimeZone(u.end_at, timeZone);
              return sKey <= dayKey && eKey >= dayKey;
            });

            return (
              <div
                key={dayKey}
                className={`flex min-h-[120px] min-w-0 flex-col rounded-lg border bg-surface p-2.5 md:min-h-[220px] ${
                  isToday ? "border-brand-accent ring-1 ring-brand-accent/20" : "border-border-default"
                }`}
              >
                <div className="mb-2 flex items-center justify-between border-b border-border-default pb-1.5">
                  <span className="text-xs font-medium text-text-secondary">
                    {day.toLocaleDateString("en-IN", {
                      weekday: "short",
                      timeZone,
                    })}
                  </span>
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday
                        ? "bg-brand-accent text-white"
                        : "text-text-primary"
                    }`}
                  >
                    {Number(dayKey.slice(8, 10))}
                  </span>
                </div>
                <div className="min-w-0 space-y-1.5">
                  {dayLeaves.map((lv) => (
                    <div
                      key={lv.id}
                      className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      <p className="truncate font-medium capitalize">
                        {lv.employee?.full_name}: {lv.type}
                      </p>
                      {lv.reason ? (
                        <p className="truncate text-[10px] opacity-85">
                          {lv.reason}
                        </p>
                      ) : null}
                    </div>
                  ))}
                  {dayEvents.map((ev) => renderEventPill(ev))}
                  {dayOverlay.map((item) => renderOverlayPill(item))}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {viewMode === "month" ? (
        <div className="rounded-lg border border-border-default bg-surface p-3">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-text-primary">
              {anchorDate.toLocaleDateString("en-IN", {
                month: "long",
                year: "numeric",
                timeZone,
              })}
            </span>
            <span className="text-[11px] text-text-muted md:hidden">
              Swipe grid →
            </span>
          </div>
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-text-muted">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthDays.map((day) => {
                  const dayKey = getDateKeyInTimeZone(day, timeZone);
                  const anchorMonth = getDateKeyInTimeZone(anchorDate, timeZone).slice(0, 7);
                  const inMonth = dayKey.slice(0, 7) === anchorMonth;
                  const dayEvents = filteredEvents.filter((ev) =>
                    sameTzDay(ev.start_at, day, timeZone)
                  );
                  const dayOverlay = filteredOverlayItems.filter((item) =>
                    sameTzDay(item.dueAt, day, timeZone)
                  );
                  const combined = [
                    ...dayEvents.map((ev) => ({
                      key: ev.id,
                      label: ev.title,
                      tone: "event" as const,
                      completed: ev.status === "cancelled",
                      onClick: () => setSelectedEvent(ev),
                    })),
                    ...dayOverlay.map((item) => ({
                      key: `${item.kind}-${item.id}`,
                      label: item.title,
                      tone: item.kind,
                      completed: item.isCompleted || item.isCancelled,
                      onClick: () => setSelectedOverlayItem(item),
                    })),
                  ];

                  return (
                    <div
                      key={dayKey}
                      className={`min-h-[96px] rounded border p-1.5 ${
                        inMonth
                          ? "border-border-default bg-surface"
                          : "border-transparent bg-canvas/60 opacity-60"
                      }`}
                    >
                      <div className="mb-1 text-right text-[11px] font-medium text-text-secondary">
                        {Number(dayKey.slice(8, 10))}
                      </div>
                      <div className="space-y-1">
                        {combined.slice(0, 3).map((entry) => (
                          <button
                            key={entry.key}
                            type="button"
                            onClick={entry.onClick}
                            className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium cursor-pointer ${
                              entry.tone === "event"
                                ? "bg-blue-50 text-blue-900 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-950"
                                : entry.tone === "task"
                                  ? "bg-violet-50 text-violet-900 hover:bg-violet-100 dark:bg-violet-950/60 dark:text-violet-200 dark:hover:bg-violet-950"
                                  : "bg-amber-50 text-amber-900 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-950"
                            } ${entry.completed ? "opacity-55 line-through" : ""}`}
                          >
                            {entry.label}
                          </button>
                        ))}
                        {combined.length > 3 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAnchorDate(day);
                              setViewMode("day");
                            }}
                            className="block text-[10px] font-medium text-brand-accent hover:underline cursor-pointer"
                          >
                            +{combined.length - 3} more
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {viewMode === "agenda" ? (
        <div className="divide-y divide-border-default rounded-lg border border-border-default bg-surface">
          {(() => {
            const entries = [
              ...filteredEvents.map((ev) => ({
                sortMs: new Date(ev.start_at).getTime(),
                kind: "event" as const,
                ev,
              })),
              ...filteredOverlayItems.map((item) => ({
                sortMs: new Date(item.dueAt).getTime(),
                kind: "overlay" as const,
                item,
              })),
              ...visibleUnavailability.map((lv) => ({
                sortMs: new Date(lv.start_at).getTime(),
                kind: "leave" as const,
                lv,
              })),
            ].sort((a, b) => a.sortMs - b.sortMs);

            if (entries.length === 0) {
              return (
                <p className="py-12 text-center text-xs text-text-muted">
                  No scheduled events, tasks, leave windows, or follow-ups match your filters.
                </p>
              );
            }

            return entries.map((entry) => {
              if (entry.kind === "leave") {
                const lv = entry.lv;
                return (
                  <div
                    key={`lv-${lv.id}`}
                    className="flex flex-col gap-1.5 bg-amber-50/40 px-4 py-3.5 text-left dark:bg-amber-950/20 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-text-primary">
                          {lv.employee?.full_name ?? "Employee"}
                        </span>
                        <Badge tone="amber" className="capitalize">
                          {lv.type}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">
                        {formatDateTime(lv.start_at, timeZone)} –{" "}
                        {formatTime(lv.end_at, timeZone)}
                        {lv.reason ? ` · ${lv.reason}` : ""}
                      </p>
                    </div>
                    <div className="text-xs text-text-muted">Unavailability</div>
                  </div>
                );
              }

              if (entry.kind === "event") {
                const ev = entry.ev;
                const cat = categoryMeta.get(ev.category_code);
                return (
                  <button
                    key={`ev-${ev.id}`}
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="flex w-full flex-col gap-2 px-4 py-3.5 text-left hover:bg-canvas/70 sm:flex-row sm:items-center sm:justify-between sm:px-5 cursor-pointer"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-text-primary">
                          {ev.title}
                        </span>
                        <Badge tone={(cat?.color as BadgeTone) ?? "slate"}>
                          {cat?.label ?? ev.category_code}
                        </Badge>
                        <StatusBadge status={ev.status} />
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">
                        {formatDateTime(ev.start_at, timeZone)}
                        {" · "}Primary: {ev.primary_employee?.full_name}
                        {ev.customer
                          ? ` · Customer: ${ev.customer.business_name}`
                          : ""}
                      </p>
                    </div>
                    <div className="text-xs text-text-muted">
                      {ev.participants.length} participant(s)
                    </div>
                  </button>
                );
              }

              const item = entry.item;
              const isOverdue =
                !item.isCompleted &&
                !item.isCancelled &&
                new Date(item.dueAt).getTime() < renderNowMs;
              return (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => setSelectedOverlayItem(item)}
                  className="flex w-full flex-col gap-2 px-4 py-3.5 text-left hover:bg-canvas/70 sm:flex-row sm:items-center sm:justify-between sm:px-5 cursor-pointer"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-semibold text-text-primary ${
                          item.isCompleted || item.isCancelled
                            ? "line-through opacity-60"
                            : ""
                        }`}
                      >
                        {item.title}
                      </span>
                      <Badge
                        tone={item.kind === "task" ? "blue" : "amber"}
                      >
                        {item.kind === "task" ? "Task" : "Follow-up"}
                      </Badge>
                      <StatusBadge status={item.status} />
                      {isOverdue ? <Badge tone="rose">Overdue</Badge> : null}
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      Due {formatDateTime(item.dueAt, timeZone)}
                      {" · "}Owner: {item.ownerName}
                      {item.customerName
                        ? ` · Customer: ${item.customerName}`
                        : ""}
                    </p>
                  </div>
                  <div className="text-xs capitalize text-text-muted">
                    {item.contextLabel}
                  </div>
                </button>
              );
            });
          })()}
        </div>
      ) : null}

      {/* Create / Edit Modals */}
      <EventModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          setCreateOpen(false);
          React.startTransition(() => router.refresh());
        }}
        currentEmployeeId={currentEmployeeId}
        categories={categories}
        employees={employees}
        customers={customers}
        canOverrideConflict={canOverrideConflict}
        defaultCustomerId={defaultCustomerId}
        existingEvents={events}
        existingUnavailabilities={unavailabilities}
      />

      {editEvent ? (
        <EventModal
          open={Boolean(editEvent)}
          onClose={() => setEditEvent(null)}
          onSaved={() => {
            setEditEvent(null);
            setSelectedEvent(null);
            React.startTransition(() => router.refresh());
          }}
          currentEmployeeId={currentEmployeeId}
          categories={categories}
          employees={employees}
          customers={customers}
          canOverrideConflict={canOverrideConflict}
          existingEvent={editEvent}
          existingEvents={events}
          existingUnavailabilities={unavailabilities}
        />
      ) : null}

      {/* Event Detail Modal */}
      {selectedEvent ? (
        <Dialog
          open={Boolean(selectedEvent)}
          onClose={() => setSelectedEvent(null)}
          title={selectedEvent.title}
          description={
            categoryMeta.get(selectedEvent.category_code)?.label ??
            selectedEvent.category_code
          }
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedEvent.status} />
              <Badge tone="slate" className="capitalize">
                {selectedEvent.priority} priority
              </Badge>
              {selectedEvent.conflict_override_reason ? (
                <Badge tone="amber">Conflict Overridden</Badge>
              ) : null}
            </div>

            <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3 text-xs">
              <div className="flex items-center gap-2 text-text-primary">
                <Clock className="h-3.5 w-3.5 text-text-muted" />
                <span>
                  {formatDateTime(selectedEvent.start_at, timeZone)} –{" "}
                  {formatTime(selectedEvent.end_at, timeZone)}
                </span>
              </div>
              {selectedEvent.location_text ? (
                <div className="flex items-center gap-2 text-text-secondary">
                  <MapPin className="h-3.5 w-3.5 text-text-muted" />
                  <span>{selectedEvent.location_text}</span>
                </div>
              ) : null}
              {selectedEvent.customer ? (
                <div>
                  Customer:{" "}
                  <Link
                    href={`/customers/${selectedEvent.customer.id}`}
                    className="font-medium text-brand-accent hover:underline"
                  >
                    {selectedEvent.customer.business_name}
                  </Link>
                </div>
              ) : null}
            </div>

            {selectedEvent.description ? (
              <p className="whitespace-pre-wrap text-xs text-text-secondary">
                {selectedEvent.description}
              </p>
            ) : null}

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                <Users className="h-3.5 w-3.5 text-text-muted" />
                Participants ({selectedEvent.participants.length})
              </p>
              <div className="space-y-1.5">
                {selectedEvent.participants.map((p) => (
                  <div
                    key={p.employee_id}
                    className="flex items-center justify-between rounded border border-border-default px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-text-primary">
                        {p.employee?.full_name ?? "Employee"}
                      </span>
                      <span className="ml-2 text-text-muted capitalize">
                        ({p.role_type})
                      </span>
                      {p.invite_status === "suggested_reschedule" &&
                      p.suggested_start_at ? (
                        <p className="mt-0.5 text-[11px] text-amber-800">
                          Suggested:{" "}
                          {new Date(p.suggested_start_at).toLocaleString()}
                          {p.response_note ? ` — "${p.response_note}"` : ""}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge status={p.invite_status} />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 border-t border-border-default pt-3">
              {selectedEvent.participants.some(
                (p) =>
                  p.employee_id === currentEmployeeId &&
                  p.role_type === "supporting"
              ) ? (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={async () => {
                      await quickInviteResponse(selectedEvent.id, "accepted");
                      setSelectedEvent(null);
                    }}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setSuggestEvent(selectedEvent);
                      setSelectedEvent(null);
                    }}
                  >
                    Suggest Time
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await quickInviteResponse(selectedEvent.id, "declined");
                      setSelectedEvent(null);
                    }}
                  >
                    Decline
                  </Button>
                </div>
              ) : (
                <div />
              )}

              <div className="flex flex-wrap items-center gap-2">
                {canPunchAttendance &&
                selectedEvent.status === "scheduled" &&
                (selectedEvent.primary_employee_id === currentEmployeeId ||
                  selectedEvent.participants.some(
                    (p) => p.employee_id === currentEmployeeId
                  ) ||
                  canEdit) ? (
                  <>
                    <Button
                      size="sm"
                      variant={
                        arrivedEventIds[selectedEvent.id]
                          ? "secondary"
                          : "accent"
                      }
                      disabled={syncingEventId === selectedEvent.id}
                      onClick={() =>
                        handleEventCheckpoint(
                          selectedEvent,
                          arrivedEventIds[selectedEvent.id]
                            ? "stop_leave"
                            : "stop_arrive"
                        )
                      }
                    >
                      {syncingEventId === selectedEvent.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : arrivedEventIds[selectedEvent.id] ? (
                        <LogOut className="h-3.5 w-3.5" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5" />
                      )}
                      {arrivedEventIds[selectedEvent.id]
                        ? "Leave Stop"
                        : "Check In at Visit"}
                    </Button>
                    {canPinSite &&
                    selectedEvent.customer &&
                    customerLocationMap[selectedEvent.customer.id] &&
                    !customerLocationMap[selectedEvent.customer.id].hasCoords &&
                    !pinnedCustomerIds[selectedEvent.customer.id] ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={
                          pinningCustomerId === selectedEvent.customer.id
                        }
                        onClick={() =>
                          handlePinCustomerSite(
                            selectedEvent.customer!.id,
                            selectedEvent.customer!.business_name,
                            customerLocationMap[selectedEvent.customer!.id]
                          )
                        }
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {pinningCustomerId === selectedEvent.customer.id
                          ? "Pinning..."
                          : "Save Site Pin"}
                      </Button>
                    ) : null}
                  </>
                ) : null}

                {canEdit ||
                selectedEvent.primary_employee_id === currentEmployeeId ? (
                  <>
                    {selectedEvent.status === "scheduled" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await updateCalendarEventAction({
                            eventId: selectedEvent.id,
                            title: selectedEvent.title,
                            categoryCode: selectedEvent.category_code,
                            moduleSource: selectedEvent.module_source,
                            description: selectedEvent.description ?? "",
                            customerId: selectedEvent.customer_id,
                            locationText: selectedEvent.location_text ?? "",
                            startAt: selectedEvent.start_at,
                            endAt: selectedEvent.end_at,
                            primaryEmployeeId: selectedEvent.primary_employee_id,
                            supportingEmployeeIds: selectedEvent.participants
                              .filter((p) => p.role_type === "supporting")
                              .map((p) => p.employee_id),
                            priority: selectedEvent.priority,
                            reminderMinutes: selectedEvent.reminder_minutes,
                            status: "completed",
                            conflictOverrideReason:
                              selectedEvent.conflict_override_reason ?? "",
                          });
                          setSelectedEvent(null);
                          router.refresh();
                        }}
                      >
                        Mark Completed
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditEvent(selectedEvent);
                        setSelectedEvent(null);
                      }}
                    >
                      Edit
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </Dialog>
      ) : null}

      {/* Task / Follow-up Quick Action Modal */}
      {selectedOverlayItem ? (
        <Dialog
          open={Boolean(selectedOverlayItem)}
          onClose={() => setSelectedOverlayItem(null)}
          title={selectedOverlayItem.title}
          description={
            selectedOverlayItem.kind === "task"
              ? "Task Deadline"
              : "CRM Follow-up"
          }
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={selectedOverlayItem.kind === "task" ? "blue" : "amber"}>
                {selectedOverlayItem.kind === "task" ? "Task" : "Follow-up"}
              </Badge>
              <StatusBadge status={selectedOverlayItem.status} />
              <Badge tone="slate" className="capitalize">
                {selectedOverlayItem.priority} priority
              </Badge>
              {!selectedOverlayItem.isCompleted &&
              !selectedOverlayItem.isCancelled &&
              new Date(selectedOverlayItem.dueAt).getTime() < renderNowMs ? (
                <Badge tone="rose">Overdue</Badge>
              ) : null}
            </div>

            <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3 text-xs">
              <div className="flex items-center gap-2 text-text-primary">
                <Clock className="h-3.5 w-3.5 text-text-muted" />
                <span>
                  Due{" "}
                  {new Date(selectedOverlayItem.dueAt).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone,
                  })}
                </span>
              </div>
              <div className="text-text-secondary">
                Owner:{" "}
                <span className="font-medium text-text-primary">
                  {selectedOverlayItem.ownerName}
                </span>
              </div>
              {selectedOverlayItem.customerName &&
              selectedOverlayItem.customerId ? (
                <div>
                  Customer:{" "}
                  <Link
                    href={`/customers/${selectedOverlayItem.customerId}`}
                    className="font-medium text-brand-accent hover:underline"
                  >
                    {selectedOverlayItem.customerName}
                  </Link>
                </div>
              ) : null}
              {selectedOverlayItem.contextLabel ? (
                <div className="text-text-secondary">
                  Context:{" "}
                  <span className="font-medium capitalize text-text-primary">
                    {selectedOverlayItem.contextLabel}
                  </span>
                </div>
              ) : null}
            </div>

            {selectedOverlayItem.description ? (
              <p className="whitespace-pre-wrap text-xs text-text-secondary">
                {selectedOverlayItem.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-3">
              <Link
                href={selectedOverlayItem.href}
                className="inline-flex h-11 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle sm:h-9"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {selectedOverlayItem.kind === "task"
                  ? "Open in Tasks"
                  : "Open Record"}
              </Link>

              {!selectedOverlayItem.isCancelled &&
              (selectedOverlayItem.ownerId === currentEmployeeId ||
                (selectedOverlayItem.kind === "task"
                  ? canEditTasks
                  : canEditCrm)) ? (
                <Button
                  size="sm"
                  variant={selectedOverlayItem.isCompleted ? "secondary" : "accent"}
                  disabled={updatingOverlayId === selectedOverlayItem.id}
                  onClick={() => toggleOverlayCompleted(selectedOverlayItem)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {updatingOverlayId === selectedOverlayItem.id
                    ? "Saving..."
                    : selectedOverlayItem.isCompleted
                      ? "Reopen"
                      : "Mark Done"}
                </Button>
              ) : null}
            </div>
          </div>
        </Dialog>
      ) : null}

      {/* Suggest Another Time Modal */}
      {suggestEvent ? (
        <SuggestTimeDialog
          event={suggestEvent}
          onClose={() => setSuggestEvent(null)}
          onSaved={() => {
            setSuggestEvent(null);
            router.refresh();
          }}
        />
      ) : null}

      {/* Unavailability / Leave Modal */}
      <MarkLeaveDialog
        open={unavailOpen}
        onClose={() => setUnavailOpen(false)}
        currentEmployeeId={currentEmployeeId}
        employees={employees}
        onSaved={() => {
          setUnavailOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

function SuggestTimeDialog({
  event,
  onClose,
  onSaved,
}: {
  event: CalendarEventView;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [dateStr, setDateStr] = React.useState(
    event.start_at.slice(0, 10)
  );
  const [startTime, setStartTime] = React.useState("14:00");
  const [endTime, setEndTime] = React.useState("15:00");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await respondEventInviteAction({
      eventId: event.id,
      inviteStatus: "suggested_reschedule",
      suggestedStartAt: new Date(`${dateStr}T${startTime}:00`).toISOString(),
      suggestedEndAt: new Date(`${dateStr}T${endTime}:00`).toISOString(),
      responseNote: note,
    });
    setSaving(false);
    if (res.ok) onSaved();
  }

  return (
    <Dialog open onClose={onClose} title={`Suggest Time for "${event.title}"`}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium">Preferred Date</label>
          <Input
            type="date"
            required
            value={dateStr}
            onChange={(e) => setDateStr(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Start</label>
            <Input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">End</label>
            <Input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Note</label>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Reason or site constraint..."
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Sending..." : "Send Suggestion"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function MarkLeaveDialog({
  open,
  onClose,
  currentEmployeeId,
  employees,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  employees: EmployeeDirectoryItem[];
  onSaved: () => void;
}) {
  const [employeeId, setEmployeeId] = React.useState(currentEmployeeId);
  const [type, setType] = React.useState<"leave" | "training" | "blocked">(
    "leave"
  );
  const [dateStr, setDateStr] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = React.useState("09:30");
  const [endTime, setEndTime] = React.useState("18:30");
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await createUnavailabilityAction({
      employeeId,
      type,
      startAt: new Date(`${dateStr}T${startTime}:00`).toISOString(),
      endAt: new Date(`${dateStr}T${endTime}:00`).toISOString(),
      reason,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Mark Unavailability / Leave"
      description="Blocked windows trigger conflict warnings during scheduling and dispatch."
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium">Employee</label>
          <Select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.full_name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Type</label>
            <Select
              value={type}
              onChange={(e) =>
                setType(e.target.value as "leave" | "training" | "blocked")
              }
            >
              <option value="leave">Leave</option>
              <option value="training">Training</option>
              <option value="blocked">Blocked</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Date</label>
            <Input
              type="date"
              required
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium">From</label>
            <Input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">To</label>
            <Input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Reason</label>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Optional note"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Window"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
