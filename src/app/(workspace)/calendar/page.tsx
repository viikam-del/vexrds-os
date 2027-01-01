import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { getMyAttendanceOverview } from "@/modules/attendance/service";
import {
  listCalendarEvents,
  listPendingEventInvites,
  listUnavailabilities,
} from "@/modules/calendar/service";
import { buildCalendarOverlayItems } from "@/modules/calendar/overlay";
import { listFollowUps } from "@/modules/crm/service";
import { listCustomers } from "@/modules/customers/service";
import { listTasks } from "@/modules/tasks/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CalendarWorkspaceClient } from "@/components/modules/calendar/calendar-workspace-client";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{
    new?: string;
    customerId?: string;
    event?: string;
  }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "calendar", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view the central calendar."
      />
    );
  }

  const sp = await searchParams;
  const canViewCustomers = can(auth, "customers", "view");
  const canViewTasks = can(auth, "tasks", "view");
  const canViewCrm = can(auth, "crm", "view");
  const canViewOwnAttendance = can(auth, "attendance", "view_own");
  const canPunchAttendance = can(auth, "attendance", "punch");

  // Load +/- 45 days window initially for responsive client switching across Day/Week/Month/Agenda
  const now = new Date();
  const rangeStart = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000).toISOString();
  const rangeEnd = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString();

  const [
    events,
    pendingInvites,
    unavailabilities,
    categories,
    employees,
    customers,
    tasks,
    followUps,
    attendanceOverview,
  ] = await Promise.all([
    listCalendarEvents(auth, { rangeStart, rangeEnd }),
    listPendingEventInvites(auth),
    listUnavailabilities(auth, { rangeStart, rangeEnd }),
    listSystemConfigs(auth.company.id, "event_category"),
    listEmployees(auth.company.id),
    canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
    canViewTasks ? listTasks(auth) : Promise.resolve([]),
    canViewCrm ? listFollowUps(auth) : Promise.resolve([]),
    canViewOwnAttendance
      ? getMyAttendanceOverview(auth).catch(() => null)
      : Promise.resolve(null),
  ]);

  const eventCustomerIds = Array.from(
    new Set(
      events
        .map((ev) => ev.customer?.id ?? ev.customer_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const customerLocationMap: Record<
    string,
    { locationId: string; locationName: string; hasCoords: boolean }
  > = {};

  if (eventCustomerIds.length > 0 && canViewCustomers) {
    const supabase = await createServerSupabaseClient();
    const { data: locRows } = await supabase
      .from("customer_locations")
      .select("id, customer_id, location_name, is_primary, lat, lng")
      .eq("company_id", auth.company.id)
      .in("customer_id", eventCustomerIds)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false });

    for (const row of (locRows ?? []) as Array<{
      id: string;
      customer_id: string;
      location_name: string;
      is_primary: boolean;
      lat: number | null;
      lng: number | null;
    }>) {
      if (!customerLocationMap[row.customer_id]) {
        customerLocationMap[row.customer_id] = {
          locationId: row.id,
          locationName: row.location_name,
          hasCoords: row.lat !== null && row.lng !== null,
        };
      }
    }
  }

  const attendanceStatus = attendanceOverview
    ? {
        status: attendanceOverview.todayDay?.check_out_at
          ? ("checked_out" as const)
          : attendanceOverview.todayDay?.check_in_at
            ? ("checked_in" as const)
            : ("not_checked_in" as const),
        checkInAt: attendanceOverview.todayDay?.check_in_at ?? null,
        checkOutAt: attendanceOverview.todayDay?.check_out_at ?? null,
        canPunch: canPunchAttendance,
      }
    : null;

  const rangeStartMs = new Date(rangeStart).getTime();
  const rangeEndMs = new Date(rangeEnd).getTime();
  const overlayItems = buildCalendarOverlayItems(tasks, followUps).filter((item) => {
    const dueMs = new Date(item.dueAt).getTime();
    const inWindow = dueMs >= rangeStartMs && dueMs <= rangeEndMs;
    const isOpen = !item.isCompleted && !item.isCancelled;
    return inWindow || isOpen;
  });

  return (
    <div>
      <PageHeader
        title="Central Calendar"
        description="Unified schedule across sales meetings, product demos, engineering service calls, tasks, and follow-ups."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Calendar" }]}
      />
      <CalendarWorkspaceClient
        currentEmployeeId={auth.employee.id}
        timeZone={auth.company.timezone}
        initialNowIso={now.toISOString()}
        events={events}
        overlayItems={overlayItems}
        pendingInvites={pendingInvites}
        unavailabilities={unavailabilities}
        categories={categories}
        employees={employees}
        customers={customers}
        canCreate={can(auth, "calendar", "create")}
        canEdit={can(auth, "calendar", "edit")}
        canOverrideConflict={can(auth, "calendar", "override_conflict")}
        canViewTasks={canViewTasks}
        canViewCrm={canViewCrm}
        canEditTasks={can(auth, "tasks", "edit")}
        canEditCrm={can(auth, "crm", "edit")}
        openNewOnLoad={sp.new === "1"}
        defaultCustomerId={sp.customerId ?? ""}
        initialEventId={sp.event ?? ""}
        attendanceStatus={attendanceStatus}
        customerLocationMap={customerLocationMap}
        canPunchAttendance={canPunchAttendance}
        canPinSite={can(auth, "customers", "edit")}
      />
    </div>
  );
}
