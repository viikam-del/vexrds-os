import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import type { LeaveBalanceRow, LocationCheckpointRow } from "@/core/db/types";
import { listApprovalRequests } from "@/modules/approvals/service";
import {
  getCalendarYear,
  getCompanyLocalDate,
} from "@/modules/attendance/calculations";
import {
  getAttendancePolicy,
  getEmployeeRouteSummary,
  listCompanyHolidays,
  listEmployeeAttendanceProfiles,
  listLeaveBalances,
  listLeaveRequests,
  listMonthMusterRoll,
  listPendingCompOffProposals,
  listTodayBoard,
} from "@/modules/attendance/service";
import {
  AdminAttendanceClient,
  type AdminAttendanceTab,
  type AdminTodayBoardRow,
  type PendingLeaveBalanceInfo,
} from "@/components/modules/attendance/admin-attendance-client";
import type {
  AdminCellDetailView,
  AdminCheckpointView,
} from "@/components/modules/attendance/muster-roll-grid";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";

const MONTH_PARAM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Projects a checkpoint row into a minimal client DTO.
 * - Never sends `selfie_storage_path` to the client under any role.
 * - Includes `hasSelfie` and `distanceFromHomeM` ONLY when `canViewPii` is true.
 */
function toAdminCheckpointView(
  cp: LocationCheckpointRow,
  canViewPii: boolean
): AdminCheckpointView {
  const base: AdminCheckpointView = {
    id: cp.id,
    checkpoint_type: cp.checkpoint_type,
    source: cp.source,
    captured_at: cp.captured_at,
    lat: cp.lat,
    lng: cp.lng,
    accuracy_m: cp.accuracy_m,
    distance_from_office_m: cp.distance_from_office_m,
    matched_customer_id: cp.matched_customer_id,
    matched_customer_location_id: cp.matched_customer_location_id,
    matched_distance_m: cp.matched_distance_m,
    label: cp.label,
    geofence_result: cp.geofence_result,
    flags: cp.flags,
    notes: cp.notes,
  };
  if (canViewPii) {
    base.hasSelfie = Boolean(cp.selfie_storage_path);
    base.distanceFromHomeM = cp.distance_from_home_m;
    base.verificationStatus = cp.verification_status;
    base.verificationScore = cp.verification_score;
  }
  return base;
}

export default async function AdminAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    month?: string;
    routeEmployeeId?: string;
    routeDate?: string;
    cellEmployeeId?: string;
    cellDate?: string;
    balanceEmployeeId?: string;
    balanceYear?: string;
  }>;
}) {
  const auth = await requirePageAuthContext();

  // Compute all access & PII flags strictly on the server
  const canViewTeam = can(auth, "attendance", "view_team");
  const canViewAll = can(auth, "attendance", "view_all");
  const canApprove = can(auth, "attendance", "approve");
  const canManage = can(auth, "attendance", "manage");
  const canViewPii = can(auth, "attendance", "view_pii");
  const canExport = can(auth, "attendance", "export");
  const canViewCustomers = can(auth, "customers", "view");

  const hasAccess = canViewTeam || canViewAll || canApprove || canManage;
  if (!hasAccess) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to access attendance administration."
      />
    );
  }

  const canViewBoard = canViewTeam || canViewAll || canManage;
  const isTeamScoped = canViewTeam && !canViewAll && !canManage;

  const sp = await searchParams;
  const todayDate = getCompanyLocalDate(
    new Date().toISOString(),
    auth.company.timezone
  );
  const currentYear = getCalendarYear(todayDate);
  const defaultMonth = todayDate.slice(0, 7);
  const monthParam =
    typeof sp.month === "string" && MONTH_PARAM_RE.test(sp.month)
      ? sp.month
      : defaultMonth;
  const [yearNum, monthNum] = monthParam.split("-").map(Number);

  const defaultTab: AdminAttendanceTab = canViewBoard ? "today" : "approvals";
  const requestedTab = sp.tab;
  let initialTab: AdminAttendanceTab = defaultTab;
  if (requestedTab === "setup" && canManage) {
    initialTab = "setup";
  } else if (requestedTab === "approvals") {
    initialTab = "approvals";
  } else if (
    (requestedTab === "today" ||
      requestedTab === "muster" ||
      requestedTab === "routes") &&
    canViewBoard
  ) {
    initialTab = requestedTab;
  }

  const routeDate =
    typeof sp.routeDate === "string" && ISO_DATE_RE.test(sp.routeDate)
      ? sp.routeDate
      : todayDate;

  const parsedBalanceYear = Number(sp.balanceYear);
  const balanceYear =
    Number.isInteger(parsedBalanceYear) &&
    parsedBalanceYear >= 2000 &&
    parsedBalanceYear <= 2100
      ? parsedBalanceYear
      : currentYear;

  const leaveScope: "all" | "team" = canViewAll || canManage ? "all" : "team";

  // Critical privacy gate: NEVER call listEmployeeAttendanceProfiles when !canViewPii && !canManage.
  // Because Setup is strictly canManage-only, only load full home-geofence profiles when canManage.
  const [
    policy,
    todayBoard,
    musterRoll,
    leaveRequests,
    approvalRequests,
    holidays,
    employeeProfiles,
    compOffProposals,
  ] = await Promise.all([
    getAttendancePolicy(auth),
    canViewBoard ? listTodayBoard(auth) : Promise.resolve(null),
    canViewBoard
      ? listMonthMusterRoll(auth, { year: yearNum, month: monthNum })
      : Promise.resolve(null),
    listLeaveRequests(auth, { scope: leaveScope }),
    listApprovalRequests(auth),
    canManage ? listCompanyHolidays(auth) : Promise.resolve([]),
    canManage ? listEmployeeAttendanceProfiles(auth) : Promise.resolve([]),
    canManage ? listPendingCompOffProposals(auth) : Promise.resolve([]),
  ]);

  const authorizedEmployeeIds = new Set(
    (musterRoll?.rows ?? []).map((row) => row.employee.id)
  );
  const fallbackRouteEmployeeId =
    musterRoll?.rows[0]?.employee.id ?? todayBoard?.rows[0]?.employee.id ?? "";
  const routeEmployeeId =
    typeof sp.routeEmployeeId === "string" &&
    UUID_RE.test(sp.routeEmployeeId) &&
    authorizedEmployeeIds.has(sp.routeEmployeeId)
      ? sp.routeEmployeeId
      : fallbackRouteEmployeeId;

  const requestedCellEmployeeId =
    typeof sp.cellEmployeeId === "string" &&
    UUID_RE.test(sp.cellEmployeeId) &&
    authorizedEmployeeIds.has(sp.cellEmployeeId)
      ? sp.cellEmployeeId
      : null;
  const requestedCellDate =
    typeof sp.cellDate === "string" && ISO_DATE_RE.test(sp.cellDate)
      ? sp.cellDate
      : null;
  const selectedCell =
    canViewBoard && requestedCellEmployeeId && requestedCellDate
      ? { employeeId: requestedCellEmployeeId, date: requestedCellDate }
      : null;

  const balanceEmployeeId =
    canManage &&
    typeof sp.balanceEmployeeId === "string" &&
    UUID_RE.test(sp.balanceEmployeeId) &&
    employeeProfiles.some((item) => item.employee.id === sp.balanceEmployeeId)
      ? sp.balanceEmployeeId
      : canManage
        ? (employeeProfiles[0]?.employee.id ?? "")
        : "";

  // Collect distinct (employee_id, year) pairs for pending non-unpaid leave requests
  const pendingNonUnpaidLeaves = leaveRequests.filter(
    (lr) => lr.status === "pending" && lr.leave_type !== "unpaid"
  );
  const pendingPairs = Array.from(
    new Map(
      pendingNonUnpaidLeaves.map((lr) => {
        const y = getCalendarYear(lr.start_date);
        return [`${lr.employee_id}:${y}`, { employeeId: lr.employee_id, year: y }];
      })
    ).values()
  );

  const [
    rawRouteResult,
    rawCellResult,
    selectedEmployeeBalances,
    pendingBalanceEntries,
  ] = await Promise.all([
    canViewBoard && routeEmployeeId
      ? getEmployeeRouteSummary(auth, {
          employeeId: routeEmployeeId,
          date: routeDate,
        }).catch(() => null)
      : Promise.resolve(null),
    selectedCell
      ? getEmployeeRouteSummary(auth, {
          employeeId: selectedCell.employeeId,
          date: selectedCell.date,
        }).catch(() => null)
      : Promise.resolve(null),
    canManage && balanceEmployeeId
      ? listLeaveBalances(auth, {
          employeeId: balanceEmployeeId,
          year: balanceYear,
        }).catch((): LeaveBalanceRow[] => [])
      : Promise.resolve([]),
    Promise.all(
      pendingPairs.map(async (pair) => {
        const rows = await listLeaveBalances(auth, {
          employeeId: pair.employeeId,
          year: pair.year,
        }).catch((): LeaveBalanceRow[] => []);
        return [`${pair.employeeId}:${pair.year}`, rows] as const;
      })
    ),
  ]);

  const balanceLookup = new Map<string, LeaveBalanceRow[]>();
  for (const [key, rows] of pendingBalanceEntries) {
    balanceLookup.set(key, rows);
  }

  const pendingLeaveBalanceMap: Record<string, PendingLeaveBalanceInfo> = {};
  for (const lr of pendingNonUnpaidLeaves) {
    const y = getCalendarYear(lr.start_date);
    const rows = balanceLookup.get(`${lr.employee_id}:${y}`) ?? [];
    const match = rows.find((b) => b.leave_type === lr.leave_type);
    const allocated = match
      ? Number(match.allocated_days)
      : Number(policy.default_annual_leave_quota?.[lr.leave_type] ?? 0);
    const carriedForward = match ? Number(match.carried_forward_days) : 0;
    const used = match ? Number(match.used_days) : 0;
    const availableDays = Number((allocated + carriedForward - used).toFixed(1));
    const projectedRemaining = Number(
      (availableDays - Number(lr.days_count)).toFixed(1)
    );
    pendingLeaveBalanceMap[lr.id] = {
      availableDays,
      projectedRemaining,
      hasLedgerRow: Boolean(match),
    };
  }

  const todayRows: AdminTodayBoardRow[] = (todayBoard?.rows ?? []).map(
    (row) => ({
      employee: row.employee,
      status: row.status,
      day: row.day,
      latestCheckpoint: row.latestCheckpoint
        ? toAdminCheckpointView(row.latestCheckpoint, canViewPii)
        : null,
      checkpointCount: row.checkpointCount,
    })
  );

  const cellDetail: AdminCellDetailView | null = rawCellResult
    ? {
        employee: rawCellResult.employee,
        date: rawCellResult.date,
        day: rawCellResult.day,
        checkpoints: rawCellResult.checkpoints.map((cp) =>
          toAdminCheckpointView(cp, canViewPii)
        ),
      }
    : null;

  const regularizationRequests = approvalRequests.filter(
    (req) => req.request_type === "attendance_regularization"
  );

  return (
    <div>
      <PageHeader
        title="Attendance Admin"
        description="Monitor live check-ins, monthly muster roll, field routes, leave & regularization approvals, and company attendance policies."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Administration" },
          { label: "Attendance Admin" },
        ]}
      />
      <AdminAttendanceClient
        initialTab={initialTab}
        currentEmployeeId={auth.employee.id}
        companyTimezone={auth.company.timezone}
        todayDate={todayDate}
        monthParam={monthParam}
        routeEmployeeId={routeEmployeeId}
        routeDate={routeDate}
        selectedCell={selectedCell}
        balanceEmployeeId={balanceEmployeeId}
        balanceYear={balanceYear}
        canViewBoard={canViewBoard}
        canViewPii={canViewPii}
        canManage={canManage}
        canApprove={canApprove}
        canExport={canExport}
        canViewCustomers={canViewCustomers}
        isTeamScoped={isTeamScoped}
        policy={policy}
        todayRows={todayRows}
        musterRoll={musterRoll}
        cellDetail={cellDetail}
        routeSummary={rawRouteResult?.summary ?? null}
        leaveRequests={leaveRequests}
        regularizationRequests={regularizationRequests}
        compOffProposals={compOffProposals}
        pendingLeaveBalanceMap={pendingLeaveBalanceMap}
        holidays={holidays}
        employeeProfiles={canManage ? employeeProfiles : []}
        selectedEmployeeBalances={canManage ? selectedEmployeeBalances : []}
      />
    </div>
  );
}
