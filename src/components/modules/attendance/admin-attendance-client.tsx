"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Route as RouteIcon,
  Search,
  Users,
  XCircle,
} from "lucide-react";
import type {
  AttendanceDayRow,
  AttendancePolicyRow,
  AttendanceStatus,
  CompanyHolidayRow,
  LeaveBalanceRow,
} from "@/core/db/types";
import { decideApprovalRequestAction } from "@/modules/approvals/actions";
import type { ApprovalRequestView } from "@/modules/approvals/service";
import {
  decideCompOffProposalAction,
  decideLeaveRequestAction,
  runAttendanceAlertsAction,
} from "@/modules/attendance/actions";
import type { DailyRouteSummary } from "@/modules/attendance/route-summary";
import type {
  CompOffProposalView,
  LeaveRequestView,
} from "@/modules/attendance/service";
import {
  AttendanceSetupPanel,
  type AdminEmployeeProfileView,
} from "@/components/modules/attendance/attendance-setup-panel";
import {
  MusterRollGrid,
  type AdminCellDetailView,
  type AdminCheckpointView,
  type AdminEmployeeLite,
  type AdminMusterRollView,
} from "@/components/modules/attendance/muster-roll-grid";
import { RouteSummaryPanel } from "@/components/modules/attendance/route-summary-panel";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";

export type AdminAttendanceTab =
  | "today"
  | "muster"
  | "routes"
  | "approvals"
  | "setup";

export interface AdminTodayBoardRow {
  employee: AdminEmployeeLite;
  status: AttendanceStatus | "not_punched";
  day: AttendanceDayRow | null;
  latestCheckpoint: AdminCheckpointView | null;
  checkpointCount: number;
}

export interface PendingLeaveBalanceInfo {
  availableDays: number;
  projectedRemaining: number;
  hasLedgerRow: boolean;
}

interface AdminAttendanceClientProps {
  initialTab: AdminAttendanceTab;
  currentEmployeeId: string;
  companyTimezone: string;
  todayDate: string;
  monthParam: string;
  routeEmployeeId: string;
  routeDate: string;
  selectedCell: { employeeId: string; date: string } | null;
  balanceEmployeeId: string;
  balanceYear: number;
  canViewBoard: boolean;
  canViewPii: boolean;
  canManage: boolean;
  canApprove: boolean;
  canExport: boolean;
  canViewCustomers: boolean;
  isTeamScoped: boolean;
  policy: AttendancePolicyRow;
  todayRows: AdminTodayBoardRow[];
  musterRoll: AdminMusterRollView | null;
  cellDetail: AdminCellDetailView | null;
  routeSummary: DailyRouteSummary | null;
  leaveRequests: LeaveRequestView[];
  regularizationRequests: ApprovalRequestView[];
  compOffProposals?: CompOffProposalView[];
  pendingLeaveBalanceMap: Record<string, PendingLeaveBalanceInfo>;
  holidays: CompanyHolidayRow[];
  employeeProfiles: AdminEmployeeProfileView[];
  selectedEmployeeBalances: LeaveBalanceRow[];
}

const BOARD_STATUS_META: Record<
  AttendanceStatus | "not_punched",
  { label: string; tone: BadgeTone }
> = {
  present: { label: "Present", tone: "emerald" },
  half_day: { label: "Half Day", tone: "amber" },
  absent: { label: "Absent", tone: "rose" },
  paid_leave: { label: "Paid Leave", tone: "sky" },
  unpaid_leave: { label: "Unpaid Leave", tone: "orange" },
  holiday: { label: "Holiday", tone: "indigo" },
  week_off: { label: "Week Off", tone: "slate" },
  not_punched: { label: "Not Punched", tone: "slate" },
};

const LEAVE_TYPE_LABELS: Record<string, string> = {
  casual: "Casual",
  sick: "Sick",
  earned: "Earned",
  comp_off: "Comp Off",
  unpaid: "Unpaid (LOP)",
};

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

function formatDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function formatDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function buildAdminAttendanceUrl(params: {
  tab: AdminAttendanceTab;
  month: string;
  routeEmployeeId?: string;
  routeDate?: string;
  cellEmployeeId?: string;
  cellDate?: string;
  balanceEmployeeId?: string;
  balanceYear?: number;
}): string {
  const qs = new URLSearchParams();
  qs.set("tab", params.tab);
  if (params.month) qs.set("month", params.month);
  if (params.routeEmployeeId) qs.set("routeEmployeeId", params.routeEmployeeId);
  if (params.routeDate) qs.set("routeDate", params.routeDate);
  if (params.cellEmployeeId && params.cellDate) {
    qs.set("cellEmployeeId", params.cellEmployeeId);
    qs.set("cellDate", params.cellDate);
  }
  if (params.balanceEmployeeId) {
    qs.set("balanceEmployeeId", params.balanceEmployeeId);
  }
  if (params.balanceYear) {
    qs.set("balanceYear", String(params.balanceYear));
  }
  return `/admin/attendance?${qs.toString()}`;
}

export function AdminAttendanceClient({
  initialTab,
  currentEmployeeId,
  companyTimezone,
  todayDate,
  monthParam,
  routeEmployeeId,
  routeDate,
  selectedCell,
  balanceEmployeeId,
  balanceYear,
  canViewBoard,
  canViewPii,
  canManage,
  canApprove,
  canExport,
  canViewCustomers,
  isTeamScoped,
  policy,
  todayRows,
  musterRoll,
  cellDetail,
  routeSummary,
  leaveRequests,
  regularizationRequests,
  compOffProposals = [],
  pendingLeaveBalanceMap,
  holidays,
  employeeProfiles,
  selectedEmployeeBalances,
}: AdminAttendanceClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = React.useTransition();
  const [pendingKind, setPendingKind] = React.useState<
    "month" | "cell" | "route" | "balance" | null
  >(null);

  const [tabState, setTabState] = React.useState<{
    base: AdminAttendanceTab;
    value: AdminAttendanceTab;
  }>({ base: initialTab, value: initialTab });
  const activeTab =
    tabState.base === initialTab ? tabState.value : initialTab;

  // Today board filters
  const [todaySearch, setTodaySearch] = React.useState("");
  const [todayStatusFilter, setTodayStatusFilter] = React.useState("all");

  // Approvals state
  const [approvalStatusFilter, setApprovalStatusFilter] =
    React.useState<string>("pending");
  const [noteById, setNoteById] = React.useState<Record<string, string>>({});
  const [decidingLeaveId, setDecidingLeaveId] = React.useState<string | null>(
    null
  );
  const [decidingRegId, setDecidingRegId] = React.useState<string | null>(null);
  const [decidingCompOffId, setDecidingCompOffId] = React.useState<
    string | null
  >(null);
  const [approvalError, setApprovalError] = React.useState<string | null>(null);
  const [runningAlerts, setRunningAlerts] = React.useState(false);

  async function handleDecideCompOff(
    attendanceDayId: string,
    decision: "approve" | "dismiss",
    creditDays?: 0.5 | 1
  ) {
    setApprovalError(null);
    setDecidingCompOffId(attendanceDayId);
    try {
      const res = await decideCompOffProposalAction({
        attendanceDayId,
        decision,
        creditDays,
      });
      if (!res.ok) {
        setApprovalError(res.error);
        return;
      }
      toast({
        tone: res.data.status === "credited" ? "success" : "info",
        title:
          res.data.status === "credited"
            ? `Credited +${res.data.creditDays} Comp-Off day(s)`
            : "Comp-off proposal dismissed",
      });
      router.refresh();
    } catch (err) {
      setApprovalError(
        err instanceof Error
          ? err.message
          : "Failed to process comp-off decision."
      );
    } finally {
      setDecidingCompOffId(null);
    }
  }

  async function handleRunAttendanceAlerts() {
    setRunningAlerts(true);
    try {
      const res = await runAttendanceAlertsAction();
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Could not run attendance alerts",
          description: res.error,
        });
        return;
      }
      const count = res.data.notificationsCreated;
      toast({
        tone: count > 0 ? "success" : "info",
        title:
          count > 0
            ? `Sent ${count} attendance reminder${count === 1 ? "" : "s"}`
            : "All caught up",
        description:
          count > 0
            ? "Missed check-out, flagged punch, and pending leave reminders delivered."
            : res.data.evaluatedCandidates > 0
              ? "Active reminders were already sent within the last 24 hours."
              : "No overdue check-outs, flags, or SLA-overdue leaves right now.",
      });
      router.refresh();
    } catch (err) {
      toast({
        tone: "error",
        title: "Failed to run attendance alerts",
        description:
          err instanceof Error ? err.message : "Unexpected error running alerts.",
      });
    } finally {
      setRunningAlerts(false);
    }
  }

  const pendingLeaveCount = React.useMemo(
    () => leaveRequests.filter((r) => r.status === "pending").length,
    [leaveRequests]
  );
  const pendingRegCount = React.useMemo(
    () => regularizationRequests.filter((r) => r.status === "pending").length,
    [regularizationRequests]
  );
  const totalPendingCount =
    pendingLeaveCount + pendingRegCount + compOffProposals.length;

  const tabs = React.useMemo<TabItem[]>(() => {
    const items: TabItem[] = [];
    if (canViewBoard) {
      items.push({ id: "today", label: "Today / Live Board" });
      items.push({ id: "muster", label: "Muster Roll" });
      items.push({ id: "routes", label: "Field Routes" });
    }
    items.push({
      id: "approvals",
      label: "Leaves & Regularizations",
      count: totalPendingCount,
    });
    if (canManage) {
      items.push({ id: "setup", label: "Setup" });
    }
    return items;
  }, [canViewBoard, canManage, totalPendingCount]);

  function navigateWithTransition(
    kind: "month" | "cell" | "route" | "balance" | null,
    url: string
  ) {
    setPendingKind(kind);
    startTransition(() => {
      router.push(url, { scroll: false });
    });
  }

  function handleTabChange(nextId: string) {
    const nextTab = nextId as AdminAttendanceTab;
    setTabState({ base: initialTab, value: nextTab });
    navigateWithTransition(
      null,
      buildAdminAttendanceUrl({
        tab: nextTab,
        month: monthParam,
        routeEmployeeId,
        routeDate,
        balanceEmployeeId,
        balanceYear,
      })
    );
  }

  // Today board KPIs and filtered rows
  const todayStats = React.useMemo(() => {
    let checkedIn = 0;
    let fieldDuty = 0;
    let late = 0;
    let flagged = 0;
    let notPunched = 0;
    for (const row of todayRows) {
      if (row.day?.check_in_at) checkedIn += 1;
      if (row.day?.is_field_duty) fieldDuty += 1;
      if (row.day?.is_late) late += 1;
      if (row.day?.is_flagged) flagged += 1;
      if (row.status === "not_punched") notPunched += 1;
    }
    return {
      total: todayRows.length,
      checkedIn,
      fieldDuty,
      late,
      flagged,
      notPunched,
    };
  }, [todayRows]);

  const filteredTodayRows = React.useMemo(() => {
    const q = todaySearch.trim().toLowerCase();
    return todayRows.filter((row) => {
      if (todayStatusFilter === "flagged" && !row.day?.is_flagged) return false;
      if (todayStatusFilter === "late" && !row.day?.is_late) return false;
      if (todayStatusFilter === "field" && !row.day?.is_field_duty) return false;
      if (
        !["all", "flagged", "late", "field"].includes(todayStatusFilter) &&
        row.status !== todayStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        row.employee.full_name.toLowerCase().includes(q) ||
        row.employee.employee_code.toLowerCase().includes(q) ||
        row.employee.designation.toLowerCase().includes(q)
      );
    });
  }, [todayRows, todaySearch, todayStatusFilter]);

  const routeEmployees = React.useMemo<AdminEmployeeLite[]>(
    () =>
      musterRoll?.rows.map((r) => r.employee) ??
      todayRows.map((r) => r.employee),
    [musterRoll, todayRows]
  );

  const filteredLeaves = React.useMemo(
    () =>
      leaveRequests.filter(
        (lr) =>
          approvalStatusFilter === "all" || lr.status === approvalStatusFilter
      ),
    [leaveRequests, approvalStatusFilter]
  );

  const filteredRegs = React.useMemo(
    () =>
      regularizationRequests.filter(
        (reg) =>
          approvalStatusFilter === "all" || reg.status === approvalStatusFilter
      ),
    [regularizationRequests, approvalStatusFilter]
  );

  async function handleDecideLeave(
    leaveRequestId: string,
    decision: "approved" | "rejected"
  ) {
    setDecidingLeaveId(leaveRequestId);
    setApprovalError(null);
    try {
      const res = await decideLeaveRequestAction({
        leaveRequestId,
        decision,
        decisionNote: noteById[`leave-${leaveRequestId}`] ?? "",
      });
      if (!res.ok) {
        setApprovalError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: `Leave request ${decision}`,
      });
      router.refresh();
    } catch (err) {
      setApprovalError(
        err instanceof Error ? err.message : "Failed to process leave decision."
      );
    } finally {
      setDecidingLeaveId(null);
    }
  }

  async function handleDecideRegularization(
    approvalId: string,
    decision: "approved" | "rejected"
  ) {
    setDecidingRegId(approvalId);
    setApprovalError(null);
    try {
      const res = await decideApprovalRequestAction({
        id: approvalId,
        decision,
        decisionNote: noteById[`reg-${approvalId}`] ?? "",
      });
      if (!res.ok) {
        setApprovalError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: `Regularization ${decision}`,
      });
      router.refresh();
    } catch (err) {
      setApprovalError(
        err instanceof Error
          ? err.message
          : "Failed to process regularization decision."
      );
    } finally {
      setDecidingRegId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Tabs
            items={tabs}
            activeTab={activeTab}
            onChange={handleTabChange}
          />
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={isTeamScoped || !canViewBoard ? "amber" : "blue"}>
            {isTeamScoped || !canViewBoard
              ? "Direct Reports Scope"
              : "Company-Wide Scope"}
          </Badge>
          {canViewPii ? <Badge tone="indigo">PII / Selfie Access</Badge> : null}
          {canManage || canApprove ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleRunAttendanceAlerts}
              disabled={runningAlerts}
            >
              {runningAlerts ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BellRing className="h-3.5 w-3.5" />
              )}
              Send Alert Reminders
            </Button>
          ) : null}
        </div>
      </div>

      {/* Tab 1: Today / Live Board */}
      {activeTab === "today" && canViewBoard ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Active Staff</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-text-primary">
                  {todayStats.total}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Checked In</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {todayStats.checkedIn}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Field Duty</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                  {todayStats.fieldDuty}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Late</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {todayStats.late}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Flagged</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                  {todayStats.flagged}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Not Punched</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-text-secondary">
                  {todayStats.notPunched}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "All" },
                  { id: "present", label: "Present" },
                  { id: "field", label: "Field Duty" },
                  { id: "late", label: "Late" },
                  { id: "flagged", label: "Flagged" },
                  { id: "not_punched", label: "Not Punched" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTodayStatusFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      todayStatusFilter === f.id
                        ? "bg-brand-primary text-white"
                        : "border border-border-default bg-surface text-text-secondary hover:bg-subtle"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-text-muted sm:top-2.5" />
                <Input
                  value={todaySearch}
                  onChange={(e) => setTodaySearch(e.target.value)}
                  placeholder="Search employees..."
                  className="pl-8"
                />
              </div>
            </CardContent>
          </Card>

          {filteredTodayRows.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No employees match"
              description="Adjust your filters or wait for employees to punch in for today."
            />
          ) : (
            <Card className="overflow-hidden">
              <CardHeader className="py-2.5">
                <CardTitle>Live Attendance Board · {todayDate}</CardTitle>
                <span className="text-[11px] text-text-muted">
                  Timezone: {companyTimezone}
                </span>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-default bg-canvas text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">In / Out</th>
                      <th className="px-3 py-2.5">Worked</th>
                      <th className="px-3 py-2.5">Latest Checkpoint</th>
                      <th className="px-3 py-2.5 text-center">Pings</th>
                      <th className="px-4 py-2.5 text-right">Route</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-default">
                    {filteredTodayRows.map((row) => {
                      const statusMeta = BOARD_STATUS_META[row.status];
                      const cp = row.latestCheckpoint;
                      return (
                        <tr
                          key={row.employee.id}
                          className="hover:bg-subtle/40"
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-text-primary">
                              {row.employee.full_name}
                            </div>
                            <div className="font-mono text-[10px] text-text-muted">
                              {row.employee.employee_code} ·{" "}
                              {row.employee.designation}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge tone={statusMeta.tone}>
                                {statusMeta.label}
                              </Badge>
                              {row.day?.is_late ? (
                                <Badge tone="amber">L</Badge>
                              ) : null}
                              {row.day?.is_field_duty ? (
                                <Badge tone="sky">F</Badge>
                              ) : null}
                              {row.day?.is_flagged ? (
                                <Badge tone="rose">!</Badge>
                              ) : null}
                              {row.day?.is_manual_override ? (
                                <Badge tone="indigo">M</Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-text-secondary">
                            <div>
                              {formatTime(
                                row.day?.check_in_at ?? null,
                                companyTimezone
                              )}
                            </div>
                            <div className="text-[11px] text-text-muted">
                              {formatTime(
                                row.day?.check_out_at ?? null,
                                companyTimezone
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-text-primary">
                            {formatDuration(row.day?.worked_minutes ?? 0)}
                          </td>
                          <td className="px-3 py-3">
                            {cp ? (
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-text-primary capitalize">
                                    {cp.checkpoint_type.replace(/_/g, " ")}
                                  </span>
                                  <span className="font-mono text-[11px] text-text-muted">
                                    {formatTime(cp.captured_at, companyTimezone)}
                                  </span>
                                  {canViewPii && cp.verificationStatus === "verified" ? (
                                    <Badge tone="emerald">
                                      AI Verified
                                      {cp.verificationScore != null
                                        ? ` · ${Math.round(cp.verificationScore * 100)}%`
                                        : ""}
                                    </Badge>
                                  ) : canViewPii && cp.verificationStatus === "mismatch" ? (
                                    <Badge tone="rose">
                                      Selfie Mismatch
                                      {cp.verificationScore != null
                                        ? ` · ${Math.round(cp.verificationScore * 100)}%`
                                        : ""}
                                    </Badge>
                                  ) : canViewPii && cp.verificationStatus === "failed" ? (
                                    <Badge tone="amber">AI Check Failed</Badge>
                                  ) : null}
                                </div>
                                <div className="text-[11px] text-text-muted">
                                  {cp.label ? `${cp.label} · ` : ""}
                                  {cp.distance_from_office_m != null
                                    ? `Office ${formatDistance(cp.distance_from_office_m)}`
                                    : `${cp.lat.toFixed(4)}, ${cp.lng.toFixed(4)}`}
                                </div>
                              </div>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center font-mono text-text-secondary">
                            {row.checkpointCount}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setTabState({
                                  base: initialTab,
                                  value: "routes",
                                });
                                navigateWithTransition(
                                  "route",
                                  buildAdminAttendanceUrl({
                                    tab: "routes",
                                    month: monthParam,
                                    routeEmployeeId: row.employee.id,
                                    routeDate: todayDate,
                                    balanceEmployeeId,
                                    balanceYear,
                                  })
                                );
                              }}
                            >
                              <RouteIcon className="h-3.5 w-3.5" />
                              Route
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      ) : null}

      {/* Tab 2: Muster Roll */}
      {activeTab === "muster" && canViewBoard && musterRoll ? (
        <MusterRollGrid
          musterRoll={musterRoll}
          companyTimezone={companyTimezone}
          canViewPii={canViewPii}
          canManage={canManage}
          canExport={canExport}
          isLoading={isPending && pendingKind === "month"}
          selectedCell={selectedCell}
          cellDetail={cellDetail}
          isCellLoading={isPending && pendingKind === "cell"}
          onMonthChange={(nextMonth) =>
            navigateWithTransition(
              "month",
              buildAdminAttendanceUrl({
                tab: "muster",
                month: nextMonth,
                routeEmployeeId,
                routeDate,
                balanceEmployeeId,
                balanceYear,
              })
            )
          }
          onSelectCell={(employeeId, date) =>
            navigateWithTransition(
              "cell",
              buildAdminAttendanceUrl({
                tab: "muster",
                month: monthParam,
                routeEmployeeId,
                routeDate,
                cellEmployeeId: employeeId,
                cellDate: date,
                balanceEmployeeId,
                balanceYear,
              })
            )
          }
          onCloseCell={() =>
            navigateWithTransition(
              null,
              buildAdminAttendanceUrl({
                tab: "muster",
                month: monthParam,
                routeEmployeeId,
                routeDate,
                balanceEmployeeId,
                balanceYear,
              })
            )
          }
          onOverrideSaved={() => router.refresh()}
        />
      ) : null}

      {/* Tab 3: Field Routes */}
      {activeTab === "routes" && canViewBoard ? (
        <RouteSummaryPanel
          employees={routeEmployees}
          selectedEmployeeId={routeEmployeeId}
          selectedDate={routeDate}
          companyTimezone={companyTimezone}
          summary={routeSummary}
          canViewCustomers={canViewCustomers}
          isLoading={isPending && pendingKind === "route"}
          onSelectionChange={(employeeId, date) =>
            navigateWithTransition(
              "route",
              buildAdminAttendanceUrl({
                tab: "routes",
                month: monthParam,
                routeEmployeeId: employeeId,
                routeDate: date,
                balanceEmployeeId,
                balanceYear,
              })
            )
          }
        />
      ) : null}

      {/* Tab 4: Leaves & Regularizations */}
      {activeTab === "approvals" ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {["pending", "approved", "rejected", "cancelled", "all"].map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setApprovalStatusFilter(st)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                        approvalStatusFilter === st
                          ? "bg-brand-primary text-white"
                          : "border border-border-default bg-surface text-text-secondary hover:bg-subtle"
                      }`}
                    >
                      {st}
                    </button>
                  )
                )}
              </div>
              <span className="text-xs text-text-muted">
                {filteredLeaves.length} leave(s) · {filteredRegs.length}{" "}
                regularization(s)
              </span>
            </CardContent>
          </Card>

          <FormAlert message={approvalError} />

          {canManage && compOffProposals.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-text-muted" />
                  Comp-Off Proposals (Holiday / Week-Off Work)
                </CardTitle>
                <Badge tone="indigo">{compOffProposals.length} pending</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {compOffProposals.map((prop) => (
                  <div
                    key={prop.attendanceDayId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-default bg-surface p-3.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-text-primary">
                          {prop.employee.full_name}
                        </span>
                        <Badge tone="slate">
                          {prop.employee.employee_code}
                        </Badge>
                        <Badge tone="indigo">
                          {prop.attendanceDate}
                          {prop.holidayName ? ` · ${prop.holidayName}` : " · Week Off"}
                        </Badge>
                        <Badge tone="emerald">
                          Suggested +{prop.suggestedDays} Comp-Off
                        </Badge>
                      </div>
                      <p className="text-text-secondary">
                        Worked {formatDuration(prop.workedMinutes)} on non-working day
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={decidingCompOffId === prop.attendanceDayId}
                        onClick={() =>
                          void handleDecideCompOff(
                            prop.attendanceDayId,
                            "approve",
                            prop.suggestedDays
                          )
                        }
                      >
                        {decidingCompOffId === prop.attendanceDayId ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Credit +{prop.suggestedDays}d
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={decidingCompOffId === prop.attendanceDayId}
                        onClick={() =>
                          void handleDecideCompOff(
                            prop.attendanceDayId,
                            "dismiss"
                          )
                        }
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Dismiss
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Leave requests */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-text-muted" />
                Leave Requests
              </CardTitle>
              <Badge tone={pendingLeaveCount > 0 ? "amber" : "slate"}>
                {pendingLeaveCount} pending
              </Badge>
            </CardHeader>
            <CardContent>
              {filteredLeaves.length === 0 ? (
                <p className="py-4 text-center text-xs text-text-muted">
                  No leave requests match this status filter.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredLeaves.map((lr) => {
                    const balInfo = pendingLeaveBalanceMap[lr.id];
                    const isNegativeBalance =
                      lr.status === "pending" &&
                      lr.leave_type !== "unpaid" &&
                      balInfo != null &&
                      balInfo.projectedRemaining < 0;
                    const isSelf = lr.employee_id === currentEmployeeId;
                    const dateRange =
                      lr.end_date !== lr.start_date
                        ? `${lr.start_date} to ${lr.end_date}`
                        : lr.start_date;

                    return (
                      <div
                        key={lr.id}
                        className={`space-y-2.5 rounded-lg border p-3.5 text-xs ${
                          isNegativeBalance
                            ? "border-rose-300 bg-rose-50/40 dark:border-rose-900/70 dark:bg-rose-950/20"
                            : "border-border-default bg-surface"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-text-primary">
                                {lr.employee?.full_name ?? "Employee"}
                              </span>
                              <span className="font-mono text-[11px] text-text-muted">
                                {lr.employee?.employee_code}
                              </span>
                              <Badge tone="sky">
                                {LEAVE_TYPE_LABELS[lr.leave_type] ??
                                  lr.leave_type}
                              </Badge>
                              {isNegativeBalance ? (
                                <Badge tone="rose">
                                  <AlertTriangle className="h-3 w-3" />
                                  Negative balance ({balInfo.availableDays}d
                                  left, needs {lr.days_count}d →{" "}
                                  {balInfo.projectedRemaining}d)
                                </Badge>
                              ) : lr.status === "pending" &&
                                lr.leave_type !== "unpaid" &&
                                balInfo ? (
                                <Badge tone="emerald">
                                  Balance after approval:{" "}
                                  {balInfo.projectedRemaining}d
                                </Badge>
                              ) : null}
                            </div>
                            <p className="font-mono text-[11px] text-text-secondary">
                              {dateRange} · {lr.days_count} working day
                              {Number(lr.days_count) === 1 ? "" : "s"}
                              {lr.is_half_day && lr.half_day_period
                                ? ` (${lr.half_day_period.replace(/_/g, " ")})`
                                : ""}
                            </p>
                            <p className="text-text-primary">{lr.reason}</p>
                          </div>
                          <StatusBadge status={lr.status} />
                        </div>

                        {lr.decision_note ? (
                          <p className="rounded bg-canvas px-2.5 py-1.5 text-[11px] text-text-secondary">
                            <strong>Note:</strong> {lr.decision_note}
                            {lr.decider?.full_name
                              ? ` (${lr.decider.full_name})`
                              : ""}
                          </p>
                        ) : null}

                        {lr.status === "pending" ? (
                          canApprove && !isSelf ? (
                            <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-2.5">
                              <Input
                                value={noteById[`leave-${lr.id}`] ?? ""}
                                onChange={(e) =>
                                  setNoteById((prev) => ({
                                    ...prev,
                                    [`leave-${lr.id}`]: e.target.value,
                                  }))
                                }
                                placeholder="Optional decision note..."
                                className="w-full sm:h-8 sm:max-w-xs sm:text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="accent"
                                disabled={decidingLeaveId === lr.id}
                                onClick={() =>
                                  void handleDecideLeave(lr.id, "approved")
                                }
                              >
                                {decidingLeaveId === lr.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                disabled={decidingLeaveId === lr.id}
                                onClick={() =>
                                  void handleDecideLeave(lr.id, "rejected")
                                }
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </Button>
                            </div>
                          ) : isSelf ? (
                            <p className="text-[11px] text-text-muted">
                              You cannot approve or reject your own leave
                              request.
                            </p>
                          ) : null
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Regularization requests */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-text-muted" />
                Attendance Regularizations
              </CardTitle>
              <Badge tone={pendingRegCount > 0 ? "amber" : "slate"}>
                {pendingRegCount} pending
              </Badge>
            </CardHeader>
            <CardContent>
              {filteredRegs.length === 0 ? (
                <p className="py-4 text-center text-xs text-text-muted">
                  No attendance regularization requests match this status
                  filter.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredRegs.map((reg) => {
                    const isSelf = reg.requested_by === currentEmployeeId;
                    const payloadDate =
                      typeof reg.payload?.attendance_date === "string"
                        ? reg.payload.attendance_date
                        : null;
                    const payloadStatus =
                      typeof reg.payload?.status === "string"
                        ? reg.payload.status.replace(/_/g, " ")
                        : null;

                    return (
                      <div
                        key={reg.id}
                        className="space-y-2.5 rounded-lg border border-border-default bg-surface p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-text-primary">
                                {reg.requester?.full_name ?? "Employee"}
                              </span>
                              {payloadDate ? (
                                <Badge tone="indigo">{payloadDate}</Badge>
                              ) : null}
                              {payloadStatus ? (
                                <Badge tone="blue">
                                  Requested: {payloadStatus}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-text-primary">{reg.reason}</p>
                          </div>
                          <StatusBadge status={reg.status} />
                        </div>

                        {reg.decision_note ? (
                          <p className="rounded bg-canvas px-2.5 py-1.5 text-[11px] text-text-secondary">
                            <strong>Note:</strong> {reg.decision_note}
                            {reg.approver?.full_name
                              ? ` (${reg.approver.full_name})`
                              : ""}
                          </p>
                        ) : null}

                        {reg.status === "pending" ? (
                          canApprove && !isSelf ? (
                            <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-2.5">
                              <Input
                                value={noteById[`reg-${reg.id}`] ?? ""}
                                onChange={(e) =>
                                  setNoteById((prev) => ({
                                    ...prev,
                                    [`reg-${reg.id}`]: e.target.value,
                                  }))
                                }
                                placeholder="Optional decision note..."
                                className="w-full sm:h-8 sm:max-w-xs sm:text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="accent"
                                disabled={decidingRegId === reg.id}
                                onClick={() =>
                                  void handleDecideRegularization(
                                    reg.id,
                                    "approved"
                                  )
                                }
                              >
                                {decidingRegId === reg.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                disabled={decidingRegId === reg.id}
                                onClick={() =>
                                  void handleDecideRegularization(
                                    reg.id,
                                    "rejected"
                                  )
                                }
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </Button>
                            </div>
                          ) : isSelf ? (
                            <p className="text-[11px] text-text-muted">
                              You cannot approve or reject your own
                              regularization request.
                            </p>
                          ) : null
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tab 5: Setup (canManage ONLY) */}
      {activeTab === "setup" && canManage ? (
        <AttendanceSetupPanel
          policy={policy}
          holidays={holidays}
          employeeProfiles={employeeProfiles}
          balanceEmployeeId={balanceEmployeeId}
          balanceYear={balanceYear}
          selectedEmployeeBalances={selectedEmployeeBalances}
          isBalanceLoading={isPending && pendingKind === "balance"}
          onSelectBalanceTarget={(employeeId, year) =>
            navigateWithTransition(
              "balance",
              buildAdminAttendanceUrl({
                tab: "setup",
                month: monthParam,
                routeEmployeeId,
                routeDate,
                balanceEmployeeId: employeeId,
                balanceYear: year,
              })
            )
          }
          onDataChanged={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
