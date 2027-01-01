import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { getUnreadNotificationCount } from "@/core/notifications/notification-service";
import { getCompanyLocalDate } from "@/modules/attendance/calculations";
import { AppShell } from "@/components/layout/app-shell";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requirePageAuthContext();
  const canViewAttendance = can(auth, "attendance", "view_own");
  const todayDate = getCompanyLocalDate(
    new Date().toISOString(),
    auth.company.timezone
  );

  const [unreadCount, todayDayRes] = await Promise.all([
    getUnreadNotificationCount(auth.employee.id),
    canViewAttendance
      ? createServerSupabaseClient().then((supabase) =>
          supabase
            .from("attendance_days")
            .select("check_in_at, check_out_at")
            .eq("company_id", auth.company.id)
            .eq("employee_id", auth.employee.id)
            .eq("attendance_date", todayDate)
            .maybeSingle<{ check_in_at: string | null; check_out_at: string | null }>()
        )
      : Promise.resolve({ data: null }),
  ]);

  const todayAttendanceStatus = canViewAttendance
    ? todayDayRes.data?.check_out_at
      ? ("checked_out" as const)
      : todayDayRes.data?.check_in_at
        ? ("checked_in" as const)
        : ("not_checked_in" as const)
    : null;

  return (
    <AppShell
      auth={auth}
      initialNotifications={[]}
      initialUnreadCount={unreadCount}
      todayAttendanceStatus={todayAttendanceStatus}
    >
      {children}
    </AppShell>
  );
}
