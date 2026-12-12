import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import {
  listCalendarEvents,
  listPendingEventInvites,
  listUnavailabilities,
} from "@/modules/calendar/service";
import { listCustomers } from "@/modules/customers/service";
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

  // Load +/- 45 days window initially for responsive client switching across Day/Week/Month/Agenda
  const now = new Date();
  const rangeStart = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000).toISOString();
  const rangeEnd = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString();

  const [events, pendingInvites, unavailabilities, categories, employees, customers] =
    await Promise.all([
      listCalendarEvents(auth, { rangeStart, rangeEnd }),
      listPendingEventInvites(auth),
      listUnavailabilities(auth, { rangeStart, rangeEnd }),
      listSystemConfigs(auth.company.id, "event_category"),
      listEmployees(auth.company.id),
      canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
    ]);

  return (
    <div>
      <PageHeader
        title="Central Calendar"
        description="Unified schedule across sales meetings, product demos, engineering service calls, and internal work."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Calendar" }]}
      />
      <CalendarWorkspaceClient
        currentEmployeeId={auth.employee.id}
        timeZone={auth.company.timezone}
        events={events}
        pendingInvites={pendingInvites}
        unavailabilities={unavailabilities}
        categories={categories}
        employees={employees}
        customers={customers}
        canCreate={can(auth, "calendar", "create")}
        canEdit={can(auth, "calendar", "edit")}
        canOverrideConflict={can(auth, "calendar", "override_conflict")}
        openNewOnLoad={sp.new === "1"}
        defaultCustomerId={sp.customerId ?? ""}
        initialEventId={sp.event ?? ""}
      />
    </div>
  );
}
