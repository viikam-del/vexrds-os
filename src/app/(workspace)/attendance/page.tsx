import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import {
  getEmployeeRouteSummary,
  getMyAttendanceOverview,
  mergeWorkingHours,
  type EmployeeRouteSummaryResult,
} from "@/modules/attendance/service";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { EmployeeAttendanceClient } from "@/components/modules/attendance/employee-attendance-client";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; routeDate?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "attendance", "view_own")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view your attendance workspace."
      />
    );
  }

  const sp = await searchParams;
  const initialTab =
    sp.tab === "history" || sp.tab === "leaves" ? sp.tab : "today";
  const requestedRouteDate =
    typeof sp.routeDate === "string" && ISO_DATE_RE.test(sp.routeDate)
      ? sp.routeDate
      : null;

  const overview = await getMyAttendanceOverview(auth);

  const [todayRouteSummary, requestedRouteSummary] = await Promise.all([
    getEmployeeRouteSummary(auth, {
      employeeId: auth.employee.id,
      date: overview.todayDate,
    }),
    requestedRouteDate && requestedRouteDate !== overview.todayDate
      ? getEmployeeRouteSummary(auth, {
          employeeId: auth.employee.id,
          date: requestedRouteDate,
        }).catch((): EmployeeRouteSummaryResult | null => null)
      : Promise.resolve(null),
  ]);

  const selectedRouteSummary =
    requestedRouteDate === overview.todayDate
      ? todayRouteSummary
      : requestedRouteSummary;

  const workingHours = mergeWorkingHours(
    auth.company.working_hours,
    auth.employee.working_hours_override
  );

  return (
    <div>
      <PageHeader
        title="Attendance"
        description="Check in with live GPS verification, track field stops, review monthly history, and manage leave requests."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Attendance" },
        ]}
      />
      <EmployeeAttendanceClient
        overview={overview}
        todayRouteSummary={todayRouteSummary}
        selectedRouteSummary={selectedRouteSummary}
        selectedRouteDate={requestedRouteDate}
        initialTab={initialTab}
        companyTimezone={auth.company.timezone}
        workingHours={workingHours}
        canPunch={can(auth, "attendance", "punch")}
        canViewCustomers={can(auth, "customers", "view")}
      />
    </div>
  );
}
