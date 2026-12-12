import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listCalendarEvents } from "@/modules/calendar/service";
import {
  listEngineerVisits,
  listServiceTickets,
} from "@/modules/service/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { EngineerWorkspaceClient } from "@/components/modules/service/engineer-workspace-client";

export default async function EngineerWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ visit?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "service", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to access the Engineer Workspace."
      />
    );
  }

  const sp = await searchParams;
  const now = new Date();
  const rangeStart = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const rangeEnd = new Date(now.getTime() + 14 * 24 * 3600 * 1000).toISOString();

  const [visits, tickets, events] = await Promise.all([
    listEngineerVisits(auth, {
      engineerId: auth.employee.id,
      includeCompleted: true,
    }),
    listServiceTickets(auth, { engineerId: auth.employee.id }),
    can(auth, "calendar", "view")
      ? listCalendarEvents(auth, {
          rangeStart,
          rangeEnd,
          employeeId: auth.employee.id,
        })
      : Promise.resolve([]),
  ]);

  return (
    <div>
      <PageHeader
        title="Engineer Field Workspace"
        description="Touch-friendly schedule, visit progression, diagnosis, parts used, photos, and PDF service reports."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Service", href: "/service" },
          { label: "My Day" },
        ]}
      />
      <EngineerWorkspaceClient
        visits={visits}
        tickets={tickets}
        events={events}
        initialVisitId={sp.visit ?? ""}
      />
    </div>
  );
}
