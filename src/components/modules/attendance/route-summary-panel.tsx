"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Route as RouteIcon,
} from "lucide-react";
import type {
  DailyRouteSummary,
  RouteStopItem,
} from "@/modules/attendance/route-summary";
import type { AdminEmployeeLite } from "@/components/modules/attendance/muster-roll-grid";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";

interface RouteSummaryPanelProps {
  employees: AdminEmployeeLite[];
  selectedEmployeeId: string;
  selectedDate: string;
  companyTimezone: string;
  summary: DailyRouteSummary | null;
  canViewCustomers: boolean;
  isLoading: boolean;
  onSelectionChange: (employeeId: string, date: string) => void;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const probe = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]) + deltaDays
    )
  );
  const y = String(probe.getUTCFullYear()).padStart(4, "0");
  const m = String(probe.getUTCMonth() + 1).padStart(2, "0");
  const d = String(probe.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTime(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function formatDuration(minutes: number | null): string {
  if (minutes === null || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function isSafeGoogleMapsUrl(url: string): boolean {
  return url.startsWith("https://www.google.com/maps");
}

function getStopMeta(kind: RouteStopItem["kind"]): {
  label: string;
  tone: BadgeTone;
  icon: typeof MapPin;
} {
  switch (kind) {
    case "check_in":
      return { label: "Start", tone: "emerald", icon: LogIn };
    case "check_out":
      return { label: "End", tone: "slate", icon: LogOut };
    case "travel":
      return { label: "Travel", tone: "sky", icon: Navigation };
    case "customer":
      return { label: "Customer", tone: "blue", icon: Building2 };
    case "office":
      return { label: "Office", tone: "indigo", icon: Building2 };
    case "unknown":
    default:
      return { label: "Unknown Stop", tone: "amber", icon: MapPin };
  }
}

export function RouteSummaryPanel({
  employees,
  selectedEmployeeId,
  selectedDate,
  companyTimezone,
  summary,
  canViewCustomers,
  isLoading,
  onSelectionChange,
}: RouteSummaryPanelProps) {
  const unscheduledStops = React.useMemo(
    () => (summary ? summary.stops.filter((s) => s.isUnscheduled) : []),
    [summary]
  );

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId);

  if (employees.length === 0) {
    return (
      <EmptyState
        icon={RouteIcon}
        title="No employees available"
        description="There are no active employees within your current attendance scope."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls */}
      <Card>
        <CardContent className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Employee
              </label>
              <Select
                value={selectedEmployeeId}
                onChange={(e) =>
                  onSelectionChange(e.target.value, selectedDate)
                }
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Date
              </label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label="Previous day"
                  disabled={isLoading}
                  onClick={() =>
                    onSelectionChange(
                      selectedEmployeeId,
                      shiftIsoDate(selectedDate, -1)
                    )
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Input
                  type="date"
                  value={selectedDate}
                  aria-label="Route date"
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                      onSelectionChange(selectedEmployeeId, e.target.value);
                    }
                  }}
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label="Next day"
                  disabled={isLoading}
                  onClick={() =>
                    onSelectionChange(
                      selectedEmployeeId,
                      shiftIsoDate(selectedDate, 1)
                    )
                  }
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading route...
            </div>
          ) : null}
        </CardContent>
      </Card>

      {!summary ? (
        <EmptyState
          icon={RouteIcon}
          title="Select an employee and date"
          description="Pick an employee and date above to inspect their chronological field route."
        />
      ) : (
        <>
          {/* Metrics strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardContent className="py-3.5">
                <p className="text-[11px] font-medium text-text-muted">
                  Distance
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-text-primary">
                  {summary.totalStraightLineKm.toFixed(1)} km
                </p>
                <p className="text-[11px] text-text-muted">
                  approx. straight-line km
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3.5">
                <p className="text-[11px] font-medium text-text-muted">
                  Customer Stops
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-text-primary">
                  {summary.customerStopCount}
                </p>
                <p className="text-[11px] text-text-muted">
                  {unscheduledStops.length} unscheduled
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3.5">
                <p className="text-[11px] font-medium text-text-muted">
                  Unknown Stops (Flagged)
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                    summary.unknownFlaggedStopCount > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-text-primary"
                  }`}
                >
                  {summary.unknownFlaggedStopCount}
                </p>
                <p className="text-[11px] text-text-muted">
                  exceeded stop threshold
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3.5">
                <p className="text-[11px] font-medium text-text-muted">
                  Unvisited Scheduled
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                    summary.unvisitedScheduled.length > 0
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {summary.unvisitedScheduled.length}
                </p>
                <p className="text-[11px] text-text-muted">
                  planned but no matched stop
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Chronological Route Flow */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>
                  Chronological Stops
                  {selectedEmployee ? ` · ${selectedEmployee.full_name}` : ""}
                </CardTitle>
                <span className="font-mono text-[11px] text-text-muted">
                  {selectedDate} · approx. straight-line km:{" "}
                  {summary.totalStraightLineKm.toFixed(1)}
                </span>
              </CardHeader>
              <CardContent>
                {summary.stops.length === 0 ? (
                  <EmptyState
                    icon={RouteIcon}
                    title="No checkpoints recorded"
                    description="No GPS checkpoints were captured for this employee on the selected date."
                  />
                ) : (
                  <div className="space-y-4">
                    {/* Compact inline flow summary */}
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border-default bg-canvas px-3 py-2 text-[11px] text-text-secondary">
                      {summary.stops.map((stop, idx) => {
                        const meta = getStopMeta(stop.kind);
                        const label =
                          stop.kind === "check_in"
                            ? "Start"
                            : stop.kind === "check_out"
                              ? "End"
                              : stop.customerName ||
                                stop.locationName ||
                                stop.label ||
                                meta.label;
                        return (
                          <React.Fragment key={`flow-${stop.id}`}>
                            {idx > 0 ? (
                              <span
                                aria-hidden="true"
                                className="text-text-muted"
                              >
                                →
                              </span>
                            ) : null}
                            <span
                              className={`font-medium ${
                                stop.isFlaggedUnknown
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-text-primary"
                              }`}
                            >
                              {label}
                              {stop.durationMinutes !== null &&
                              stop.durationMinutes > 0
                                ? ` (${formatDuration(stop.durationMinutes)})`
                                : ""}
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </div>

                    <ol className="relative space-y-3 border-l border-border-default pl-5">
                      {summary.stops.map((stop) => {
                        const meta = getStopMeta(stop.kind);
                        const StopIcon = meta.icon;
                        const titleText =
                          stop.customerName ||
                          stop.locationName ||
                          stop.label ||
                          meta.label;
                        const secondaryText =
                          stop.customerName && stop.locationName
                            ? stop.locationName
                            : stop.label && stop.label !== titleText
                              ? stop.label
                              : null;

                        return (
                          <li key={stop.id} className="relative">
                            <span
                              className={`absolute -left-[29px] top-2.5 flex h-4 w-4 items-center justify-center rounded-full border bg-surface ${
                                stop.isFlaggedUnknown
                                  ? "border-amber-400 text-amber-600"
                                  : "border-border-default text-text-muted"
                              }`}
                            >
                              <StopIcon className="h-2.5 w-2.5" />
                            </span>
                            <div
                              className={`rounded-lg border p-3 ${
                                stop.isFlaggedUnknown
                                  ? "border-amber-300 bg-amber-50/50 dark:border-amber-900/70 dark:bg-amber-950/25"
                                  : "border-border-default bg-surface"
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge tone={meta.tone}>{meta.label}</Badge>
                                    {stop.isFlaggedUnknown ? (
                                      <Badge tone="amber">
                                        <AlertTriangle className="h-3 w-3" />
                                        Flagged Unknown Stop
                                      </Badge>
                                    ) : null}
                                    {stop.isUnscheduled ? (
                                      <Badge tone="orange">Unscheduled</Badge>
                                    ) : null}
                                  </div>
                                  <p className="text-sm font-medium text-text-primary">
                                    {stop.customerId &&
                                    stop.customerName &&
                                    canViewCustomers ? (
                                      <Link
                                        href={`/customers/${stop.customerId}`}
                                        className="text-brand-accent hover:underline"
                                      >
                                        {stop.customerName}
                                      </Link>
                                    ) : (
                                      titleText
                                    )}
                                  </p>
                                  {secondaryText ? (
                                    <p className="text-xs text-text-secondary">
                                      {secondaryText}
                                    </p>
                                  ) : null}
                                </div>
                                <div className="shrink-0 text-right font-mono text-xs text-text-secondary">
                                  <div>
                                    {formatTime(stop.startedAt, companyTimezone)}
                                    {stop.endedAt
                                      ? ` – ${formatTime(stop.endedAt, companyTimezone)}`
                                      : ""}
                                  </div>
                                  {stop.durationMinutes !== null ? (
                                    <div className="mt-0.5 text-[11px] font-medium text-text-muted">
                                      {formatDuration(stop.durationMinutes)}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
                                <span className="font-mono">
                                  {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                                </span>
                                {isSafeGoogleMapsUrl(stop.mapsUrl) ? (
                                  <a
                                    href={stop.mapsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline"
                                  >
                                    Open in Google Maps
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : null}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Planned vs Actual */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5">
                  <CalendarClock className="h-4 w-4 text-text-muted" />
                  Planned vs Actual
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-text-primary">
                      Unvisited Scheduled
                    </h4>
                    <Badge
                      tone={
                        summary.unvisitedScheduled.length > 0 ? "rose" : "emerald"
                      }
                    >
                      {summary.unvisitedScheduled.length}
                    </Badge>
                  </div>
                  {summary.unvisitedScheduled.length === 0 ? (
                    <p className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      No missed scheduled visits or meetings.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {summary.unvisitedScheduled.map((item) => (
                        <li
                          key={`${item.source}-${item.id}`}
                          className="rounded-md border border-rose-200 bg-rose-50/60 p-2.5 dark:border-rose-900/60 dark:bg-rose-950/30"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone="rose">
                              {item.source === "service_visit"
                                ? "Service Visit"
                                : "Calendar Event"}
                            </Badge>
                            <span className="font-mono text-[11px] text-rose-800 dark:text-rose-200">
                              {formatTime(item.scheduledAt, companyTimezone)}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-text-primary">
                            {item.customerId &&
                            item.customerName &&
                            canViewCustomers ? (
                              <Link
                                href={`/customers/${item.customerId}`}
                                className="text-brand-accent hover:underline"
                              >
                                {item.customerName}
                              </Link>
                            ) : (
                              item.customerName ?? "Customer"
                            )}
                          </p>
                          <p className="text-[11px] text-text-secondary">
                            {item.title}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2 border-t border-border-default pt-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-text-primary">
                      Unscheduled Visits
                    </h4>
                    <Badge
                      tone={unscheduledStops.length > 0 ? "orange" : "slate"}
                    >
                      {unscheduledStops.length}
                    </Badge>
                  </div>
                  {unscheduledStops.length === 0 ? (
                    <p className="text-text-muted">
                      No unscheduled customer stops recorded.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {unscheduledStops.map((stop) => (
                        <li
                          key={`unsched-${stop.id}`}
                          className="rounded-md border border-orange-200 bg-orange-50/60 p-2.5 dark:border-orange-900/60 dark:bg-orange-950/30"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone="orange">Unscheduled</Badge>
                            <span className="font-mono text-[11px] text-orange-800 dark:text-orange-200">
                              {formatTime(stop.startedAt, companyTimezone)}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-text-primary">
                            {stop.customerName ?? stop.locationName ?? "Customer"}
                          </p>
                          {stop.durationMinutes !== null ? (
                            <p className="text-[11px] text-text-secondary">
                              Duration: {formatDuration(stop.durationMinutes)}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
