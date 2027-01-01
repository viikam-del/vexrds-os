import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees } from "@/modules/admin/service";
import {
  listDispatchAttendanceSnapshots,
  type DispatchAttendanceSnapshot,
} from "@/modules/attendance/service";
import { listUnavailabilities } from "@/modules/calendar/service";
import {
  listEngineerVisits,
  listServiceTickets,
} from "@/modules/service/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DispatchBoardClient } from "@/components/modules/service/dispatch-board-client";

export default async function ServiceDispatchPage() {
  const auth = await requirePageAuthContext();
  if (!can(auth, "service", "assign")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="Only authorized dispatchers, Head Engineer, or Management can allocate service calls."
      />
    );
  }

  const now = new Date();
  const rangeStart = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const rangeEnd = new Date(now.getTime() + 14 * 24 * 3600 * 1000).toISOString();

  const [tickets, visits, employees, unavailabilities, attendanceRes] =
    await Promise.all([
      listServiceTickets(auth),
      listEngineerVisits(auth),
      listEmployees(auth.company.id),
      listUnavailabilities(auth, { rangeStart, rangeEnd }),
      listDispatchAttendanceSnapshots(auth).catch(() => ({
        todayDate: now.toISOString().slice(0, 10),
        snapshotsByEmployee: {} as Record<string, DispatchAttendanceSnapshot>,
      })),
    ]);

  const todayIso = now.toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="Engineering Dispatch & Allocation"
        description="Match capabilities, spot scheduling conflicts, and dispatch single or multi-engineer site visits."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Service", href: "/service" },
          { label: "Dispatch Board" },
        ]}
      />
      <DispatchBoardClient
        tickets={tickets}
        visits={visits}
        employees={employees}
        unavailabilities={unavailabilities}
        attendanceByEmployee={attendanceRes.snapshotsByEmployee}
        companyTimezone={auth.company.timezone}
        todayIso={todayIso}
        canOverrideConflict={can(auth, "calendar", "override_conflict")}
      />
    </div>
  );
}
