"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Users,
  X,
} from "lucide-react";
import type { EmployeeUnavailabilityRow, SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { CalendarEventView } from "@/modules/calendar/service";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  createUnavailabilityAction,
  respondEventInviteAction,
  updateCalendarEventAction,
} from "@/modules/calendar/actions";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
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

interface Props {
  currentEmployeeId: string;
  timeZone: string;
  events: CalendarEventView[];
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
  openNewOnLoad?: boolean;
  defaultCustomerId?: string;
  initialEventId?: string;
}

function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function CalendarWorkspaceClient({
  currentEmployeeId,
  timeZone,
  events,
  pendingInvites,
  unavailabilities,
  categories,
  employees,
  customers,
  canCreate,
  canEdit,
  canOverrideConflict,
  openNewOnLoad = false,
  defaultCustomerId = "",
  initialEventId = "",
}: Props) {
  const router = useRouter();
  const [viewMode, setViewMode] = React.useState<ViewMode>("week");
  const [scopeMode, setScopeMode] = React.useState<ScopeMode>("personal");
  const [selectedEmployeeId, setSelectedEmployeeId] =
    React.useState(currentEmployeeId);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [customerFilter, setCustomerFilter] = React.useState("all");
  const [anchorDate, setAnchorDate] = React.useState(() => new Date());

  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [unavailOpen, setUnavailOpen] = React.useState(false);
  const [selectedEvent, setSelectedEvent] =
    React.useState<CalendarEventView | null>(
      () => events.find((e) => e.id === initialEventId) ?? null
    );
  const [editEvent, setEditEvent] = React.useState<CalendarEventView | null>(
    null
  );
  const [suggestEvent, setSuggestEvent] =
    React.useState<CalendarEventView | null>(null);

  const categoryMeta = React.useMemo(() => {
    const map = new Map<string, SystemConfigRow>();
    for (const c of categories) map.set(c.code, c);
    return map;
  }, [categories]);

  const filteredEvents = React.useMemo(() => {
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
    categoryFilter,
    statusFilter,
    customerFilter,
    scopeMode,
    currentEmployeeId,
    selectedEmployeeId,
  ]);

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
    if (viewMode === "day") next.setDate(next.getDate() + direction);
    else if (viewMode === "week") next.setDate(next.getDate() + direction * 7);
    else if (viewMode === "month") next.setMonth(next.getMonth() + direction);
    else next.setDate(next.getDate() + direction * 14);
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

  const weekDays = React.useMemo(() => {
    const start = startOfWeek(anchorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [anchorDate]);

  const monthDays = React.useMemo(() => {
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const gridStart = startOfWeek(first);
    return Array.from({ length: 35 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [anchorDate]);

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
        className={`w-full rounded-md border border-border-default border-l-4 px-2.5 py-1.5 text-left text-xs transition-opacity hover:opacity-90 cursor-pointer ${colorClass} ${
          ev.status === "cancelled" ? "opacity-50 line-through" : ""
        }`}
      >
        <p className="truncate font-semibold">{ev.title}</p>
        <p className="mt-0.5 truncate text-[11px] opacity-80">
          {new Date(ev.start_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
          {" · "}
          {ev.primary_employee?.full_name ?? "Team"}
        </p>
      </button>
    );
  }

  return (
    <div className="space-y-4">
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
              className="h-10 w-10 sm:h-7 sm:w-7"
              onClick={() => stepAnchor(-1)}
              aria-label="Previous period"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="min-h-10 px-2.5 text-xs font-medium text-text-primary hover:underline cursor-pointer sm:min-h-7 sm:px-2"
            >
              Today
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 sm:h-7 sm:w-7"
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
                className={`min-h-10 flex-1 rounded px-2.5 py-1.5 text-xs font-medium capitalize cursor-pointer sm:min-h-8 sm:flex-none sm:py-1 ${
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

      {/* View Content */}
      {viewMode === "day" ? (
        <div className="rounded-lg border border-border-default bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">
            {anchorDate.toLocaleDateString([], {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </h2>
          <div className="space-y-2">
            {filteredEvents
              .filter((ev) => sameLocalDay(new Date(ev.start_at), anchorDate))
              .map((ev) => renderEventPill(ev))}
            {filteredEvents.filter((ev) =>
              sameLocalDay(new Date(ev.start_at), anchorDate)
            ).length === 0 ? (
              <p className="py-10 text-center text-xs text-text-muted">
                No events scheduled for this day.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {viewMode === "week" ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays.map((day) => {
            const isToday = sameLocalDay(day, new Date());
            const dayEvents = filteredEvents.filter((ev) =>
              sameLocalDay(new Date(ev.start_at), day)
            );
            const dayLeaves = visibleUnavailability.filter((u) => {
              const s = new Date(u.start_at);
              const e = new Date(u.end_at);
              const dayStart = new Date(day);
              dayStart.setHours(0, 0, 0, 0);
              const dayEnd = new Date(day);
              dayEnd.setHours(23, 59, 59, 999);
              return s <= dayEnd && e >= dayStart;
            });

            return (
              <div
                key={day.toISOString()}
                className={`flex min-h-[120px] flex-col rounded-lg border bg-surface p-2.5 md:min-h-[220px] ${
                  isToday ? "border-brand-accent ring-1 ring-brand-accent/20" : "border-border-default"
                }`}
              >
                <div className="mb-2 flex items-center justify-between border-b border-border-default pb-1.5">
                  <span className="text-xs font-medium text-text-secondary">
                    {day.toLocaleDateString([], { weekday: "short" })}
                  </span>
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday
                        ? "bg-brand-accent text-white"
                        : "text-text-primary"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {dayLeaves.map((lv) => (
                    <div
                      key={lv.id}
                      className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      {lv.employee?.full_name}: {lv.type}
                    </div>
                  ))}
                  {dayEvents.map((ev) => renderEventPill(ev))}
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
              {anchorDate.toLocaleDateString([], {
                month: "long",
                year: "numeric",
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
                  const inMonth = day.getMonth() === anchorDate.getMonth();
                  const dayEvents = filteredEvents.filter((ev) =>
                    sameLocalDay(new Date(ev.start_at), day)
                  );
                  return (
                    <div
                      key={day.toISOString()}
                      className={`min-h-[96px] rounded border p-1.5 ${
                        inMonth
                          ? "border-border-default bg-surface"
                          : "border-transparent bg-canvas/60 opacity-60"
                      }`}
                    >
                      <div className="mb-1 text-right text-[11px] font-medium text-text-secondary">
                        {day.getDate()}
                      </div>
                      <div className="space-y-1">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setSelectedEvent(ev)}
                            className="block w-full truncate rounded bg-blue-50 px-1.5 py-0.5 text-left text-[10px] font-medium text-blue-900 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-950 cursor-pointer"
                          >
                            {ev.title}
                          </button>
                        ))}
                        {dayEvents.length > 3 ? (
                          <span className="block text-[10px] text-text-muted">
                            +{dayEvents.length - 3} more
                          </span>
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
          {filteredEvents.length === 0 ? (
            <p className="py-12 text-center text-xs text-text-muted">
              No scheduled events match your filters.
            </p>
          ) : (
            filteredEvents.map((ev) => {
              const cat = categoryMeta.get(ev.category_code);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className="flex w-full flex-col gap-2 px-5 py-3.5 text-left hover:bg-canvas/70 sm:flex-row sm:items-center sm:justify-between cursor-pointer"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-text-primary">
                        {ev.title}
                      </span>
                      <Badge tone={(cat?.color as BadgeTone) ?? "slate"}>
                        {cat?.label ?? ev.category_code}
                      </Badge>
                      <StatusBadge status={ev.status} />
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      {new Date(ev.start_at).toLocaleString([], {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone,
                      })}
                      {" · "}Primary: {ev.primary_employee?.full_name}
                      {ev.customer ? ` · Customer: ${ev.customer.business_name}` : ""}
                    </p>
                  </div>
                  <div className="text-xs text-text-muted">
                    {ev.participants.length} participant(s)
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : null}

      {/* Create / Edit Modals */}
      <EventModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          setCreateOpen(false);
          router.refresh();
        }}
        currentEmployeeId={currentEmployeeId}
        categories={categories}
        employees={employees}
        customers={customers}
        canOverrideConflict={canOverrideConflict}
        defaultCustomerId={defaultCustomerId}
      />

      {editEvent ? (
        <EventModal
          open={Boolean(editEvent)}
          onClose={() => setEditEvent(null)}
          onSaved={() => {
            setEditEvent(null);
            setSelectedEvent(null);
            router.refresh();
          }}
          currentEmployeeId={currentEmployeeId}
          categories={categories}
          employees={employees}
          customers={customers}
          canOverrideConflict={canOverrideConflict}
          existingEvent={editEvent}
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
                  {new Date(selectedEvent.start_at).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  –{" "}
                  {new Date(selectedEvent.end_at).toLocaleTimeString([], {
                    timeStyle: "short",
                  })}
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

              {canEdit ||
              selectedEvent.primary_employee_id === currentEmployeeId ? (
                <div className="flex gap-2">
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
                </div>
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
